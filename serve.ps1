# Dragonflies AI — Zero-Dependency Local Dev Server + AIMLAPI CORS Proxy (TcpListener)
# Usage: powershell -ExecutionPolicy Bypass -File serve.ps1
param(
  [int]$Port = 4173
)

$ProgressPreference = 'SilentlyContinue'
$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
$DataDir = Join-Path $Root 'data'
$DbFile = Join-Path $DataDir 'db.json'
if (-not (Test-Path -LiteralPath $DataDir)) {
  New-Item -ItemType Directory -Force -Path $DataDir | Out-Null
}

# Load optional local .env secrets (never exposed to browser JS)
$EnvConfig = @{
  AIMLAPI_BASE_URL    = 'https://api.aimlapi.com/v1'
  AIMLAPI_API_KEY     = ''
  AIMLAPI_CHAT_MODEL  = 'gpt-4o-mini'
  AIMLAPI_IMAGE_MODEL = 'aimlapi/qwen-image-3-uncensored'
}
$EnvFile = Join-Path $Root '.env'
if (Test-Path -LiteralPath $EnvFile -PathType Leaf) {
  Get-Content -LiteralPath $EnvFile | ForEach-Object {
    $line = $_.Trim()
    if ($line -and -not $line.StartsWith('#') -and $line.Contains('=')) {
      $parts = $line.Split('=', 2)
      $EnvConfig[$parts[0].Trim()] = $parts[1].Trim()
    }
  }
}

$Listener = New-Object System.Net.Sockets.TcpListener([System.Net.IPAddress]::Loopback, $Port)
$Listener.Start()

Write-Host "Dragonflies AI running at http://localhost:$Port/" -ForegroundColor Green
Write-Host "AIMLAPI proxy available at http://localhost:$Port/aimlapi/v1/* -> $($EnvConfig.AIMLAPI_BASE_URL)/*" -ForegroundColor Cyan
if ($EnvConfig.AIMLAPI_API_KEY) {
  Write-Host "Loaded AIMLAPI key from .env (injected server-side on /aimlapi/*)" -ForegroundColor Green
}
Write-Host "Press Ctrl+C to stop."

$MimeMap = @{
  '.html' = 'text/html; charset=utf-8'
  '.css'  = 'text/css; charset=utf-8'
  '.js'   = 'application/javascript; charset=utf-8'
  '.json' = 'application/json; charset=utf-8'
  '.png'  = 'image/png'
  '.jpg'  = 'image/jpeg'
  '.jpeg' = 'image/jpeg'
  '.svg'  = 'image/svg+xml'
  '.webp' = 'image/webp'
  '.ico'  = 'image/x-icon'
}

function Send-HttpResponse($Stream, [int]$StatusCode, [string]$StatusText, [string]$ContentType, [byte[]]$Body) {
  if ($null -eq $Body) { $Body = [byte[]]::new(0) }
  $HeaderStr = "HTTP/1.1 $StatusCode $StatusText`r`nContent-Type: $ContentType`r`nContent-Length: $($Body.Length)`r`nCache-Control: no-cache`r`nConnection: close`r`n`r`n"
  $HeaderBytes = [System.Text.Encoding]::ASCII.GetBytes($HeaderStr)
  $Stream.Write($HeaderBytes, 0, $HeaderBytes.Length)
  if ($Body.Length -gt 0) {
    $Stream.Write($Body, 0, $Body.Length)
  }
  $Stream.Flush()
}

try {
  while ($true) {
    $Client = $Listener.AcceptTcpClient()
    $Client.ReceiveTimeout = 5000
    $Stream = $Client.GetStream()

    try {
      $Buf = New-Object byte[] 65536
      $Mem = New-Object System.IO.MemoryStream
      $HeaderEnd = -1
      $ContentLength = 0

      while ($true) {
        $Read = $Stream.Read($Buf, 0, $Buf.Length)
        if ($Read -le 0) { break }
        $Mem.Write($Buf, 0, $Read)
        $AllBytes = $Mem.ToArray()
        $AllStr = [System.Text.Encoding]::UTF8.GetString($AllBytes)
        if ($HeaderEnd -lt 0) {
          $Idx = $AllStr.IndexOf("`r`n`r`n")
          if ($Idx -ge 0) {
            $HeaderEnd = $Idx + 4
            $HeaderPart = $AllStr.Substring(0, $Idx)
            if ($HeaderPart -match '(?im)^Content-Length:\s*(\d+)') {
              $ContentLength = [int]$Matches[1]
            }
          }
        }
        if ($HeaderEnd -ge 0 -and ($AllBytes.Length -ge ($HeaderEnd + $ContentLength))) {
          break
        }
      }

      $RawBytes = $Mem.ToArray()
      $Mem.Dispose()
      if ($RawBytes.Length -eq 0 -or $HeaderEnd -lt 0) {
        $Client.Close()
        continue
      }

      $HeaderText = [System.Text.Encoding]::UTF8.GetString($RawBytes, 0, $HeaderEnd - 4)
      $Lines = $HeaderText -split "`r`n"
      $ReqParts = $Lines[0] -split ' '
      $Method = $ReqParts[0]
      $UrlPath = if ($ReqParts.Length -ge 2) { $ReqParts[1] } else { '/' }

      $Headers = @{}
      for ($i = 1; $i -lt $Lines.Length; $i++) {
        $Colon = $Lines[$i].IndexOf(':')
        if ($Colon -gt 0) {
          $HName = $Lines[$i].Substring(0, $Colon).Trim().ToLowerInvariant()
          $HVal = $Lines[$i].Substring($Colon + 1).Trim()
          $Headers[$HName] = $HVal
        }
      }

      $BodyBytes = $null
      if ($ContentLength -gt 0 -and $RawBytes.Length -ge ($HeaderEnd + $ContentLength)) {
        $BodyBytes = New-Object byte[] $ContentLength
        [Array]::Copy($RawBytes, $HeaderEnd, $BodyBytes, 0, $ContentLength)
      }

      $PathOnly = $UrlPath.Split('?')[0]
      $QueryPart = if ($UrlPath.Contains('?')) { '?' + $UrlPath.Split('?', 2)[1] } else { '' }

      # Local status endpoint (reports whether .env key is loaded without exposing the secret)
      if ($PathOnly -eq '/local-status') {
        $StatusObj = @{
          hasServerKey   = [bool]($EnvConfig.AIMLAPI_API_KEY)
          baseUrl        = $EnvConfig.AIMLAPI_BASE_URL
          chatModel      = $EnvConfig.AIMLAPI_CHAT_MODEL
          imageModel     = $EnvConfig.AIMLAPI_IMAGE_MODEL
          backendStorage = $true
        } | ConvertTo-Json -Compress
        Send-HttpResponse $Stream 200 'OK' 'application/json; charset=utf-8' ([System.Text.Encoding]::UTF8.GetBytes($StatusObj))
        $Client.Close()
        continue
      }

      # Persistent Backend State API (/api/state) backed by data/db.json
      if ($PathOnly -eq '/api/state') {
        if ($Method -eq 'GET') {
          if (Test-Path -LiteralPath $DbFile -PathType Leaf) {
            $DbBytes = [System.IO.File]::ReadAllBytes($DbFile)
            Send-HttpResponse $Stream 200 'OK' 'application/json; charset=utf-8' $DbBytes
          } else {
            Send-HttpResponse $Stream 200 'OK' 'application/json; charset=utf-8' ([System.Text.Encoding]::UTF8.GetBytes('{"empty":true}'))
          }
          $Client.Close()
          continue
        } elseif ($Method -eq 'PUT' -or $Method -eq 'POST') {
          if ($BodyBytes -and $BodyBytes.Length -gt 0) {
            [System.IO.File]::WriteAllBytes($DbFile, $BodyBytes)
          }
          Send-HttpResponse $Stream 200 'OK' 'application/json; charset=utf-8' ([System.Text.Encoding]::UTF8.GetBytes('{"ok":true}'))
          $Client.Close()
          continue
        } elseif ($Method -eq 'DELETE') {
          if (Test-Path -LiteralPath $DbFile -PathType Leaf) {
            Remove-Item -LiteralPath $DbFile -Force -ErrorAction SilentlyContinue
          }
          Send-HttpResponse $Stream 200 'OK' 'application/json; charset=utf-8' ([System.Text.Encoding]::UTF8.GetBytes('{"ok":true}'))
          $Client.Close()
          continue
        }
      }

      # Reverse proxy /aimlapi/v1/* -> https://api.aimlapi.com/v1/*
      if ($PathOnly.StartsWith('/aimlapi/')) {
        $TargetPath = $PathOnly.Substring('/aimlapi'.Length)
        $TargetUrl = "https://api.aimlapi.com$TargetPath$QueryPart"
        $OutHeaders = @{}
        if ($Headers.ContainsKey('authorization') -and $Headers['authorization'] -and $Headers['authorization'] -ne 'Bearer __SERVER_ENV__') {
          $OutHeaders['Authorization'] = $Headers['authorization']
        } elseif ($EnvConfig.AIMLAPI_API_KEY) {
          $OutHeaders['Authorization'] = "Bearer $($EnvConfig.AIMLAPI_API_KEY)"
        }

        try {
          $Params = @{
            Uri             = $TargetUrl
            Method          = $Method
            Headers         = $OutHeaders
            UseBasicParsing = $true
            TimeoutSec      = 120
            ErrorAction     = 'Stop'
          }
          if ($BodyBytes -and $BodyBytes.Length -gt 0) {
            $Params['ContentType'] = 'application/json'
            $Params['Body'] = $BodyBytes
          }
          $Upstream = Invoke-WebRequest @Params
          $Out = [System.Text.Encoding]::UTF8.GetBytes($Upstream.Content)
          Send-HttpResponse $Stream ([int]$Upstream.StatusCode) 'OK' 'application/json; charset=utf-8' $Out
        } catch [System.Net.WebException] {
          $ErrResp = $_.Exception.Response
          if ($ErrResp) {
            $ErrReader = New-Object System.IO.StreamReader($ErrResp.GetResponseStream())
            $ErrText = $ErrReader.ReadToEnd()
            $ErrReader.Close()
            $Out = [System.Text.Encoding]::UTF8.GetBytes($ErrText)
            Send-HttpResponse $Stream ([int]$ErrResp.StatusCode) 'Error' 'application/json; charset=utf-8' $Out
          } else {
            $Out = [System.Text.Encoding]::UTF8.GetBytes('{"error":{"message":"Upstream AIMLAPI proxy error"}}')
            Send-HttpResponse $Stream 502 'Bad Gateway' 'application/json; charset=utf-8' $Out
          }
        }
        $Client.Close()
        continue
      }

      # Static file serving
      $RelPath = [System.Uri]::UnescapeDataString($PathOnly.TrimStart('/'))
      if ([string]::IsNullOrWhiteSpace($RelPath)) { $RelPath = 'index.html' }
      $RelPath = $RelPath -replace '/', '\'
      $FullPath = [System.IO.Path]::GetFullPath((Join-Path $Root $RelPath))

      if (-not $FullPath.StartsWith($Root, [System.StringComparison]::OrdinalIgnoreCase) -or -not (Test-Path -LiteralPath $FullPath -PathType Leaf)) {
        if (-not [System.IO.Path]::HasExtension($RelPath)) {
          $FullPath = Join-Path $Root 'index.html'
        } else {
          Send-HttpResponse $Stream 404 'Not Found' 'text/plain; charset=utf-8' ([System.Text.Encoding]::UTF8.GetBytes('Not Found'))
          $Client.Close()
          continue
        }
      }

      $Ext = [System.IO.Path]::GetExtension($FullPath).ToLowerInvariant()
      $ContentType = if ($MimeMap.ContainsKey($Ext)) { $MimeMap[$Ext] } else { 'application/octet-stream' }
      $FileBytes = [System.IO.File]::ReadAllBytes($FullPath)
      Send-HttpResponse $Stream 200 'OK' $ContentType $FileBytes
    } catch {
      try {
        Send-HttpResponse $Stream 500 'Internal Server Error' 'text/plain; charset=utf-8' ([System.Text.Encoding]::UTF8.GetBytes($_.Exception.Message))
      } catch {}
    } finally {
      $Client.Close()
    }
  }
} finally {
  $Listener.Stop()
}
