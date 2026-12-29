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
  ADMIN_EMAILS        = ''
  ADMIN_PASSCODE      = ''
  SUPPORT_EMAIL       = 'WonderfullyEpicGames@gmail.com'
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

$AdminSessions = @{}

function Save-EnvFile {
  $orderedKeys = @(
    'AIMLAPI_BASE_URL',
    'AIMLAPI_API_KEY',
    'AIMLAPI_CHAT_MODEL',
    'AIMLAPI_IMAGE_MODEL',
    'ADMIN_EMAILS',
    'ADMIN_PASSCODE',
    'SUPPORT_EMAIL'
  )
  $outLines = @()
  foreach ($k in $orderedKeys) {
    $outLines += "$k=$($EnvConfig[$k])"
  }
  [System.IO.File]::WriteAllLines($EnvFile, $outLines, [System.Text.UTF8Encoding]::new($false))
}

function Get-MaskedKey([string]$Key) {
  if ([string]::IsNullOrWhiteSpace($Key)) { return 'Not set' }
  if ($Key.Length -le 8) { return '••••••••' }
  return "$($Key.Substring(0,4))••••$($Key.Substring($Key.Length - 4))"
}

function Test-IsAdminEmail([string]$Email) {
  if ([string]::IsNullOrWhiteSpace($Email)) { return $false }
  $norm = $Email.Trim().ToLowerInvariant()
  $list = ($EnvConfig.ADMIN_EMAILS -split ',') | ForEach-Object { $_.Trim().ToLowerInvariant() } | Where-Object { $_ }
  return $list -contains $norm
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

      # Local status endpoint (public-safe metadata; never exposes API key or admin secrets)
      if ($PathOnly -eq '/local-status') {
        $PrimaryAdmin = (($EnvConfig.ADMIN_EMAILS -split ',')[0]).Trim()
        $StatusObj = @{
          hasServerKey   = [bool]($EnvConfig.AIMLAPI_API_KEY)
          baseUrl        = $EnvConfig.AIMLAPI_BASE_URL
          chatModel      = $EnvConfig.AIMLAPI_CHAT_MODEL
          imageModel     = $EnvConfig.AIMLAPI_IMAGE_MODEL
          backendStorage = $true
          supportEmail   = $EnvConfig.SUPPORT_EMAIL
          localAdminHint = $PrimaryAdmin
        } | ConvertTo-Json -Compress
        Send-HttpResponse $Stream 200 'OK' 'application/json; charset=utf-8' ([System.Text.Encoding]::UTF8.GetBytes($StatusObj))
        $Client.Close()
        continue
      }

      # Auth login endpoint (/api/auth/login) — checks Admin email & issues server-verified adminToken
      if ($PathOnly -eq '/api/auth/login' -and $Method -eq 'POST') {
        $BodyJson = if ($BodyBytes) { [System.Text.Encoding]::UTF8.GetString($BodyBytes) | ConvertFrom-Json } else { $null }
        $Email = if ($BodyJson -and $BodyJson.email) { [string]$BodyJson.email } else { '' }
        $Passcode = if ($BodyJson -and $BodyJson.passcode) { [string]$BodyJson.passcode } else { '' }
        $AutoLocal = [bool]($BodyJson -and $BodyJson.autoLocal)

        if ([string]::IsNullOrWhiteSpace($Email)) {
          $Err = '{"error":"Please enter an email address."}'
          Send-HttpResponse $Stream 400 'Bad Request' 'application/json; charset=utf-8' ([System.Text.Encoding]::UTF8.GetBytes($Err))
          $Client.Close()
          continue
        }

        $IsAdmin = Test-IsAdminEmail $Email
        if ($IsAdmin) {
          # Allow seamless unlock on local loopback auto-boot OR matching passcode
          $PassOk = $AutoLocal -or [string]::IsNullOrWhiteSpace($EnvConfig.ADMIN_PASSCODE) -or ($Passcode -eq $EnvConfig.ADMIN_PASSCODE)
          if (-not $PassOk) {
            $Err = '{"error":"Invalid administrator passcode.","requirePasscode":true}'
            Send-HttpResponse $Stream 401 'Unauthorized' 'application/json; charset=utf-8' ([System.Text.Encoding]::UTF8.GetBytes($Err))
            $Client.Close()
            continue
          }
          $Token = [Guid]::NewGuid().ToString('N')
          $AdminSessions[$Token] = $Email.Trim()
          $Resp = @{
            ok         = $true
            email      = $Email.Trim()
            role       = 'admin'
            isAdmin    = $true
            adminToken = $Token
            config     = @{
              baseUrl    = $EnvConfig.AIMLAPI_BASE_URL
              chatModel  = $EnvConfig.AIMLAPI_CHAT_MODEL
              imageModel = $EnvConfig.AIMLAPI_IMAGE_MODEL
              keyPreview = Get-MaskedKey $EnvConfig.AIMLAPI_API_KEY
            }
          } | ConvertTo-Json -Depth 4 -Compress
          Send-HttpResponse $Stream 200 'OK' 'application/json; charset=utf-8' ([System.Text.Encoding]::UTF8.GetBytes($Resp))
          $Client.Close()
          continue
        }

        $UserResp = @{
          ok      = $true
          email   = $Email.Trim()
          role    = 'user'
          isAdmin = $false
        } | ConvertTo-Json -Compress
        Send-HttpResponse $Stream 200 'OK' 'application/json; charset=utf-8' ([System.Text.Encoding]::UTF8.GetBytes($UserResp))
        $Client.Close()
        continue
      }

      # Admin-only live API configuration update (/api/admin/config)
      if ($PathOnly -eq '/api/admin/config' -and ($Method -eq 'POST' -or $Method -eq 'PUT')) {
        $AdmTok = if ($Headers.ContainsKey('x-admin-token')) { $Headers['x-admin-token'] } else { '' }
        if (-not $AdmTok -or -not $AdminSessions.ContainsKey($AdmTok)) {
          $Err = '{"error":"Administrator authorization required."}'
          Send-HttpResponse $Stream 403 'Forbidden' 'application/json; charset=utf-8' ([System.Text.Encoding]::UTF8.GetBytes($Err))
          $Client.Close()
          continue
        }
        $BodyJson = if ($BodyBytes) { [System.Text.Encoding]::UTF8.GetString($BodyBytes) | ConvertFrom-Json } else { $null }
        if ($BodyJson) {
          if ($BodyJson.baseUrl) { $EnvConfig.AIMLAPI_BASE_URL = ([string]$BodyJson.baseUrl).Trim() }
          if ($BodyJson.apiKey -and -not [string]::IsNullOrWhiteSpace([string]$BodyJson.apiKey)) {
            $EnvConfig.AIMLAPI_API_KEY = ([string]$BodyJson.apiKey).Trim()
          }
          if ($BodyJson.chatModel) { $EnvConfig.AIMLAPI_CHAT_MODEL = ([string]$BodyJson.chatModel).Trim() }
          if ($BodyJson.imageModel) { $EnvConfig.AIMLAPI_IMAGE_MODEL = ([string]$BodyJson.imageModel).Trim() }
          Save-EnvFile
        }
        $Resp = @{
          ok     = $true
          config = @{
            baseUrl    = $EnvConfig.AIMLAPI_BASE_URL
            chatModel  = $EnvConfig.AIMLAPI_CHAT_MODEL
            imageModel = $EnvConfig.AIMLAPI_IMAGE_MODEL
            keyPreview = Get-MaskedKey $EnvConfig.AIMLAPI_API_KEY
          }
        } | ConvertTo-Json -Depth 4 -Compress
        Send-HttpResponse $Stream 200 'OK' 'application/json; charset=utf-8' ([System.Text.Encoding]::UTF8.GetBytes($Resp))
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
