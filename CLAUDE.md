# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

```bash
npm run dev      # dev server at http://localhost:3000
npm run build    # production build
npm run start    # serve production build
```

No test suite or linter is configured.

For microphone testing in dev, use Chrome or Safari. iOS Safari requires HTTPS in production (use the Vercel deployment or ngrok for device testing).

## Architecture

This is a single-page Next.js 14 App Router app. There are only two source files that matter:

- [app/page.tsx](app/page.tsx) — the entire client-side UI and audio analysis logic
- [app/api/coach/route.ts](app/api/coach/route.ts) — the only server-side route; calls Claude API

### Data flow

1. User records audio → Web Audio API (`AudioContext` + `AnalyserNode`) runs in a `requestAnimationFrame` loop inside `page.tsx`
2. On stop, metrics are computed client-side (avgVol, avgPitch via autocorrelation, stability via pitch variance, depth via FFT low-frequency ratio) and saved to `localStorage`
3. `page.tsx` POSTs to `/api/coach` with `{ kind, session | sessions }`
4. The route builds a Spanish-language prompt and calls `claude-sonnet-4-6` with `max_tokens: 600`
5. Response text is rendered directly in the UI

### Three request kinds to `/api/coach`

| `kind` | Trigger | Data sent |
|--------|---------|-----------|
| `session` | After every recording | Single session metrics |
| `daily` | "Pedir coaching" button in Plan tab | Last 10 sessions |
| `progress` | "Analizar mi progreso" button in Progress tab | Last 20 sessions |

### State and persistence

All persistence is `localStorage`-only — no backend database:
- `vc-sessions` — array of `Session` objects (capped at 100)
- `vc-daily-<DateString>` — array of completed exercise IDs for that day

### Audio metrics

- **Volumen (0–100)**: RMS → dB → scaled with `(dB + 60) * 1.7`; target 40–65
- **Pitch (Hz)**: autocorrelation on 2048-sample buffer; only captures 60–500 Hz (voice range)
- **Estabilidad (%)**: `(1 - CV * 4) * 100` where CV = std/mean of pitch samples; >70% is good
- **Profundidad (%)**: ratio of FFT energy below 500 Hz to total; >55% indicates chest resonance

`AudioContext` is created inside the button click handler (user gesture) to satisfy iOS Safari's autoplay policy.

## Design system

Custom Tailwind colors defined in [tailwind.config.js](tailwind.config.js):
- `ink` (#0a0a0a), `paper` (#fafaf9), `muted` (#737373), `line` (#e5e5e5)
- `good` (#0f6e56), `warn` (#854f0b), `bad` (#a32d2d), `accent` (#1d4ed8)

## Environment

Single required env var: `ANTHROPIC_API_KEY`. Copy `.env.example` to `.env.local` for local dev.

## Rules
- Do NOT create AGENTS.md
- Do NOT read files inside node_modules/
- Do NOT add @AGENTS.md reference to this file
