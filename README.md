# StageTune — Guitar & Ukulele Tuner PWA

A Fender Tune–inspired dark stage Progressive Web App (PWA) built with **React + TypeScript + Tailwind CSS + Vite**, engineered for iPhone Home Screen installation and offline use.

## Features

- **Instruments**: Electric Guitar (6-in-line headstock), Acoustic Guitar (3+3 headstock), and Ukulele (2+2 headstock) with matched plucked-string reference tones and instrument-aware pitch detection bounds.
- **Modes**:
  - **Auto** — Automatically identifies the closest string, lights up its headstock peg, and checks it off green when steady within ±3¢ for 0.4s.
  - **Manual** — Tap any peg to hear a Karplus-Strong plucked reference tone (with optional **Loop** and automatic mic feedback suppression) while locking the live meter strictly to that string.
  - **Chromatic** — Free 12-note detection across all octaves for capos and intonation checks.
- **Reference Pitch & Notation**: Adjustable A4 calibration (`415–465 Hz` in `1 Hz` steps + `432 / 440 / 442 / 444 Hz` quick chips) and Auto / Sharps / Flats accidental display.
- **Presets & Custom Tunings**: 17 Guitar presets + 6 Ukulele presets with search, category filters, Favorites pinning, full custom tuning editor (with per-string tone preview & transpose-all helper), and JSON export/import backup.
- **iPhone-Ready Audio**: Raw Web Audio mic capture (`echoCancellation`, `noiseSuppression`, and `autoGainControl` disabled), YIN pitch detection with harmonic octave-error protection, Screen Wake Lock, and automatic iOS background-resume recovery.
- **Song Tuning Import (Ultimate API)**: Search songs by title/artist or paste any `tabs.ultimate-guitar.com` URL to fetch the exact tuning & capo metadata, preview every string, and save/activate it straight into the tuner. Works automatically via Vite's built-in `/api/ultimate` middleware during `npm run dev` or via the standalone zero-dependency Python 3 server ([api/ultimate_api.py](api/ultimate_api.py)).

## Running Locally

```bash
npm install
npm run dev
```

### Testing on iPhone over Local Wi-Fi (HTTPS Required)

iOS Safari requires **HTTPS** to grant microphone access (`getUserMedia`):

```bash
npm run dev:https
```

Open the `https://<your-lan-ip>:5173` URL printed by Vite on your iPhone (accept the self-signed dev certificate prompt once), or expose `npm run dev` through **Tailscale HTTPS** (`tailscale serve`).

### Installing on iPhone Home Screen (Zero-Server Offline PWA)

Build the static bundle with:

```bash
npm run build
```

Deploy the `dist/` folder to any free static HTTPS host (GitHub Pages, Cloudflare Pages, or Vercel), open it in Safari on iPhone, tap **Share → Add to Home Screen**, and it will launch fullscreen and work offline with no server running.

## Scripts

- `npm run dev` — Start Vite dev server on LAN (`http://`) with built-in `/api/ultimate` song-tuning endpoints
- `npm run dev:https` — Start Vite dev server with self-signed HTTPS (`https://`) for iPhone LAN testing
- `npm run build` — Type-check and build production PWA into `dist/`
- `npm run preview` — Preview production build (also serves `/api/ultimate`)
- `npm test` — Run unit tests (pitch math, YIN detector, string matcher, tuning parser, Ultimate Guitar parser)

## Standalone Python Ultimate API (Optional)

If you deploy the frontend statically or prefer running the Python backend separately (zero `pip` installs needed — Python 3.10+ stdlib only):

```bash
python3 api/ultimate_api.py
```

- Exposes `GET /search?q=<song>&instrument=guitar|ukulele`, `GET /tab?url=<ug_tab_url>`, and `GET /health` on port `5000`.
- Point Vite to it with `ULTIMATE_API_URL=http://127.0.0.1:5000 npm run dev`, or set its URL under **Settings → Ultimate API Server** in the app.
