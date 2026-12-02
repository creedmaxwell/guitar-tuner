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
- **iPhone-Ready Audio**: Bandpass-filtered Web Audio mic capture (`echoCancellation`, `noiseSuppression`, and `autoGainControl` disabled) with software preamp, YIN pitch detection + octave-error guarding, Screen Wake Lock, and full lock/unlock session recovery.
- **Gemini Song Tuning Lookup**: Search any song & artist using the official `@google/genai` SDK (`gemini-4-hydrogen` + Google Search grounding + structured JSON output) to get the verified studio tuning, capo, non-440 A4 pitch notes, alternate versions, and cited web sources — then tap **Save Song & Tune Now**.

## Running Locally

```bash
npm install
npm run dev
```

### Enabling Gemini Song Tuning Lookup

Get a free Gemini API key from [Google AI Studio](https://aistudio.google.com/apikey), then choose either:

1. **Recommended (local server `.env.local` or `.env`)**:
   ```bash
   cp .env.example .env.local
   # Add GEMINI_API_KEY=your_key_here to .env.local, then restart npm run dev
   ```
   - **Web-verified tunings on Gemini Free Tier**: Gemini's built-in Google Search grounding requires a Paid Tier project (which includes 5,000 free Google Search requests/month). If you're on the Gemini Free Tier, you can optionally add a free no-card `SERPER_API_KEY` ([serper.dev](https://serper.dev), 2,500 free Google searches) or `TAVILY_API_KEY` ([tavily.com](https://tavily.com), 1,000 free/month) to `.env.local` so StageTune grounds Gemini with live Google/web results automatically.
2. **Or directly in the app (great for static PWA deployments)**: Open **Settings → Gemini Song Lookup** on your iPhone and paste your key (stored only in your device's `localStorage` and excluded from JSON backups).

### Testing on iPhone (HTTPS Required for Mic)

iOS Safari requires **HTTPS** for microphone access (`getUserMedia`):

- **From WSL2 / Local PC (easiest)**: Run `npm run dev` in Terminal 1, and in Terminal 2 run:
  ```bash
  npx cloudflared tunnel --url http://localhost:5173
  ```
  Open the printed `https://...trycloudflare.com` URL in iPhone Safari.
- **Direct LAN HTTPS**: Run `npm run dev:https` and open `https://<your-lan-ip>:5173`.

### Installing on iPhone Home Screen (Offline PWA)

Build the static bundle with `npm run build` and deploy `dist/` to Cloudflare Pages, GitHub Pages, or Vercel, then tap **Share → Add to Home Screen** in Safari.

## Scripts

- `npm run dev` — Start Vite dev server with built-in `/api/song-tuning` Gemini middleware
- `npm run dev:https` — Start Vite dev server with self-signed HTTPS (`https://`)
- `npm run build` — Type-check and build production PWA into `dist/`
- `npm run preview` — Preview production build (also serves `/api/song-tuning`)
- `npm test` — Run unit tests (pitch math, YIN detector, string matcher, tuning parser, Gemini tuning parser)
