# Credits & Licenses

Synesthesia is a Musicathon 2026 submission. This file documents the licensing of
every third-party asset bundled or shown in the project, as required by the
Contest Rules (IP warranty) and by each asset's own license terms.

## Bundled music

All demo tracks are by **Josh Woodward** and licensed under
**Creative Commons Attribution 4.0 (CC BY 4.0)** — free for commercial use **with
attribution**. Source and downloads: <https://www.joshwoodward.com/>

> Attribution (per the author's requested format):
> Music — *"<title>"* by **Josh Woodward**. Free download: https://www.joshwoodward.com/

| Track | Author | License | Source |
|---|---|---|---|
| Crazy Glue | Josh Woodward | CC BY 4.0 | https://www.joshwoodward.com/song/CrazyGlue |
| Already There | Josh Woodward | CC BY 4.0 | https://www.joshwoodward.com/song/AlreadyThere |
| Swansong | Josh Woodward | CC BY 4.0 | https://www.joshwoodward.com/song/Swansong |

> Bundled MP3s are the same studio recordings Musixmatch has synced lyrics for
> (durations match to the second), so the lyric timings line up.
> License text: <https://creativecommons.org/licenses/by/4.0/>

**No modifications** were made to the audio recordings; they are bundled as-is.

## Lyrics & audio analysis (APIs — not redistributed)

- **Lyrics + timings:** fetched live from the **Musixmatch Pro API** at runtime and
  shown only during playback. Musixmatch content is **never persisted or
  redistributed** — in compliance with the Musixmatch API terms and the Contest's
  Content Usage Restrictions.
- **Mood / valence / arousal / BPM:** derived from **Cyanite** audio analysis,
  precomputed offline. Only our own derived style data (a color-per-timestamp map)
  is stored; no Cyanite-proprietary payloads are redistributed.

## Code & libraries

Open-source dependencies are listed in each `package.json` and retain their
respective licenses (Expo, React Native, Express, react-native-reanimated,
expo-haptics, and others).
