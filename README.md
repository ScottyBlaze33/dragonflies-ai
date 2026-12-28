# Dragonflies AI

Mobile-first AI social network built from the clean Dragonflies AI layout blueprint, styled in **Obsidian Dark & Bioluminescent Emerald** (with Warm Pearl Light mode), and pre-wired for **AIMLAPI** (`https://api.aimlapi.com/v1`).

## Run Locally (Zero Dependencies)

```powershell
cd C:\Users\Blaze\.gemini\antigravity\scratch\dragonflies-ai
powershell -ExecutionPolicy Bypass -File serve.ps1
```

Then open **http://localhost:4173** in your browser.

## Configure Your AIMLAPI Key

1. Open **Profile → Settings** (or tap the emerald **Setup API** banner on the Feed).
2. Confirm **Base URL** is `https://api.aimlapi.com/v1`.
3. Paste your **AIMLAPI API Key** (stored only in your browser's `localStorage`).
4. Confirm **Image Model** is `aimlapi/seedream-5.5-uncensored` and choose your preferred **Chat Model** (default `gpt-4o-mini`; tap **Test** to fetch your full AIMLAPI model list).
5. If your browser blocks direct cross-origin requests, check **Route through local `serve.ps1` CORS proxy**.
