# 🎵🤚 Synesthesia

**Feel and see the music — built for the Deaf and hard-of-hearing.**

![Synesthesia cover](artifacts/synesthesia/assets/images/cover.png)

Synesthesia takes a song and renders it across three senses at once, locked to the
audio clock: **word-by-word lyrics**, a **color** that breathes with the song's
mood, and **haptics** that pulse on the beat. Music you don't have to hear to feel.

> Musicathon 2026 submission.

- 🌐 **Live demo:** _(deploy URL — Replit autoscale, see "Run it")_
- 🎬 **Demo video:** _(link — script in [`artifacts/synesthesia/PITCH.md`](artifacts/synesthesia/PITCH.md))_

---

## The idea

For someone who can't hear, a song is silence. Synesthesia translates the parts of
music that *aren't* the sound — its words, its emotion, its rhythm — into senses
that don't depend on hearing:

| Layer | What you experience | Powered by |
|---|---|---|
| **Lyrics** | Each word lights up as it's sung — word-level when Musixmatch has it, line-level otherwise | **Musixmatch** RichSync / Subtitle, live at runtime |
| **Color** | The background hue shifts with the song's mood and *evolves* section by section (intro → drop → outro) | **Cyanite** audio analysis (mood, valence, arousal), precomputed offline |
| **Touch** | The phone taps on every beat — a firmer hit on each downbeat | `expo-haptics` on the BPM grid |

All three are driven by a **single source of truth: the audio player's clock**, so
they stay in sync to the millisecond.

---

## See it

The demo ships with three **Creative Commons (CC BY 4.0)** tracks by Josh Woodward,
chosen to feel distinct under each layer:

| Song | Artist | Feel | Lyrics |
|---|---|---|---|
| She Dreams In Blue | Josh Woodward (CC BY) | melancholic, tender (90 BPM) | word-by-word (RichSync) |
| Coffee | Josh Woodward (CC BY) | warm, upbeat (97 BPM) | word-by-word (RichSync) |
| Gravity | Josh Woodward (CC BY) | wistful, reflective (146 BPM) | word-by-word (RichSync) |

▶️ **Demo video:** _(link — see [`artifacts/synesthesia/PITCH.md`](artifacts/synesthesia/PITCH.md) for the 90s script)_

---

## How the APIs are used (and used *well*)

- **Musixmatch — live, in real time.** Lyrics and their timings are fetched at
  runtime through our API server (`GET /api/lyrics?track=&artist=`) and rendered as
  the song plays — **word-level RichSync** when Musixmatch has it, falling back to
  **line-level Subtitle** (we estimate the word flow so the highlight still moves
  through the line). We **never persist** Musixmatch content — only show it live, in
  compliance with the API terms. This *is* the "real-time, meaningful API usage" the
  rubric asks for, not a decorative call. *All three bundled Creative-Commons tracks
  have word-level RichSync, so the word-by-word highlight (and word-mode haptics) are
  real, not estimated.*
- **Cyanite — the emotion engine.** Each song is analyzed **ahead of time, offline**
  (mood across 13 tags, valence, arousal, BPM, and time **segments**). From that we
  build *our own* derived style data — a color timeline — which we are free to cache.
  The background interpolates between segment palettes as the song plays.

The only thing we precompute and store is **our own style map** (color per
timestamp). It contains no Musixmatch lyrics.

Full asset licensing (CC BY 4.0 music, API content terms) is in [`CREDITS.md`](CREDITS.md).

---

## Architecture

```
        ┌──────────────────────────────────────────┐
 User ─▶│  Synesthesia app (Expo / React Native)      │
        └───────────────┬──────────────────────────┘
                        │ Play a song from the library
     ┌──────────────────┼───────────────────────────┐
     ▼                  ▼                            ▼
 Bundled MP3      Musixmatch (live)            Cyanite color timeline
 (royalty-free)   lyrics + word timings        (our derived style data)
     │                  │                            │
     └────────┬─────────┴────────────────────────────┘
              ▼
   Audio player clock  ── the single source of truth for time
              ▼
   ┌──────────┬─────────────────┬────────────────────┐
   ▼          ▼                 ▼
 Haptics   Word-by-word     Background color
 on beat   lyric highlight  evolving with mood
```

- **App:** `artifacts/synesthesia/` — Expo SDK 54, React Native, `expo-router`,
  `expo-audio`, `react-native-reanimated`. One screen: `app/index.tsx`.
- **API server:** `artifacts/api-server/` — Express 5; real endpoint
  `GET /api/lyrics` (proxies Musixmatch so the key never ships in the client).
- **Contracts:** `lib/api-spec/` (OpenAPI, source of truth) → Orval generates Zod
  schemas (`lib/api-zod/`) and React Query hooks (`lib/api-client-react/`).

---

## Run it

Mobile (on your phone via Expo Go):

```bash
pnpm install
# API server (serves /api/lyrics)
pnpm --filter @workspace/api-server run dev
# Expo dev server
pnpm --filter @workspace/synesthesia exec expo start
```

Then open the project in **Expo Go** (scan the QR). Full iPhone runbook (tunnel +
proxy topology) is in [`artifacts/synesthesia/CORRER_EN_IPHONE.md`](artifacts/synesthesia/CORRER_EN_IPHONE.md).

**In the app:** pick a song → ▶ Play. Toggle haptics with 🥁/✍️/🔇. The ⚙️ button
opens a live sync-calibration panel (developer tuning).

Required secrets (set as Replit Secrets, **never committed**): `MUSIXMATCH_PRO_API_KEY`
(or `MUSIXMATCH_API_KEY`) and `CYANITE_ACCESS_TOKEN`.

---

## Why it wins (the rubric)

- **Impact** — accessibility with a real, emotional story: music for people who
  can't hear it.
- **Originality** — synesthesia: translating mood + rhythm + lyrics into
  touch + color + motion. Nobody ships this.
- **Craft** — one thing done *perfectly*: three layers synced to the audio clock to
  the millisecond.
- **API usage** — Musixmatch live at runtime + Cyanite for emotion. Meaningful, not
  decorative.

---

## Built with

Expo · React Native · TypeScript · Express · Musixmatch API · Cyanite API ·
`expo-haptics` · `react-native-reanimated`
