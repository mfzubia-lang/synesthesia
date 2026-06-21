import { useGetLyrics } from "@workspace/api-client-react";
import type { LyricsLine } from "@workspace/api-client-react";
import { BlurView } from "expo-blur";
import {
  setAudioModeAsync,
  useAudioPlayer,
  useAudioPlayerStatus,
} from "expo-audio";
import * as Haptics from "expo-haptics";
import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import {
  cancelAnimation,
  useSharedValue,
  withSequence,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { GalaxyBackground } from "@/components/GalaxyBackground";
import { IconButton } from "@/components/IconButton";
import { ParticleLine, type WordPiece } from "@/components/ParticleLine";
import { PlainLine } from "@/components/PlainLine";
import { SeekBar } from "@/components/SeekBar";
import {
  moodGradient,
  moodToColors,
  paletteAt,
  type MoodScores,
} from "@/constants/moodColors";
import { SONG_SEGMENTS } from "@/constants/songSegments";
import {
  duration,
  font,
  ink,
  monoFont,
  radius,
  shadow,
  spacing,
} from "@/constants/theme";

// Demo library — all tracks by Josh Woodward, licensed Creative Commons
// Attribution 4.0 (CC BY 4.0): free for commercial use with credit (see CREDITS.md).
// Musixmatch has synced lyrics for each. `mood`/`valence`/`arousal`/`bpm` are
// Cyanite audio analysis (our derived style data, precomputed offline). `audio` is
// the bundled MP3 driving real playback; the lyrics clock follows currentTime.
// All three have word-level RichSync on Musixmatch, so the word-by-word highlight
// (and word-mode haptics) are real, not estimated. mood/valence/arousal/bpm are
// Cyanite AudioAnalysisV7 of the exact bundled recordings (see scripts/gen-tracks.mjs),
// and SONG_SEGMENTS carries the per-segment color timeline. beatOffset is the
// measured leading silence; both offsets are tunable live via Settings ▸ Sync.
const SONGS = [
  {
    title: "She Dreams In Blue",
    artist: "Josh Woodward",
    label: "She Dreams",
    audio: require("../assets/audio/she-dreams-in-blue.mp3"),
    mood: { sad: 0.798, romantic: 0.587, chilled: 0.506, calm: 0.428, ethereal: 0.113 } as MoodScores,
    valence: -0.723,
    arousal: -0.407,
    bpm: 90,
    beatOffset: 0.21,
    lyricOffset: 0, // seconds; +advance lyrics earlier if they highlight late
  },
  {
    title: "Coffee",
    artist: "Josh Woodward",
    label: "Coffee",
    audio: require("../assets/audio/coffee.mp3"),
    mood: { happy: 0.84, chilled: 0.555, uplifting: 0.278, romantic: 0.277, energetic: 0.168, sad: 0.166 } as MoodScores,
    valence: 0.681,
    arousal: 0.145,
    bpm: 97,
    beatOffset: 0.1,
    lyricOffset: 0,
  },
  {
    title: "Gravity",
    artist: "Josh Woodward",
    label: "Gravity",
    audio: require("../assets/audio/gravity.mp3"),
    mood: { sad: 0.627, romantic: 0.54, chilled: 0.39, calm: 0.254, uplifting: 0.184, happy: 0.152 } as MoodScores,
    valence: -0.225,
    arousal: -0.126,
    bpm: 146,
    beatOffset: 0.24,
    lyricOffset: 0,
  },
] as const;

const TICK_MS = 50;
const BEAT_TICK_MS = 25; // finer poll so fast tempos (174 BPM ≈ 345ms/beat) stay tight

// Haptics modes: pulse on every beat (the song's BPM), buzz on every sung word,
// or off. "beat" is the default — it's the most "feel the music" experience.
type HapticMode = "beat" | "word" | "off";
const HAPTIC_NEXT: Record<HapticMode, HapticMode> = { beat: "word", word: "off", off: "beat" };
const HAPTIC_ICON: Record<HapticMode, React.ComponentProps<typeof IconButton>["icon"]> = {
  beat: "pulse",
  word: "text",
  off: "volume-mute",
};

// Lyric display style — how the active line is rendered.
type LyricStyle = "particles" | "clean" | "karaoke";
// Active-line font size presets.
type TextSize = "S" | "M" | "L";
const SIZE_PX: Record<TextSize, number> = { S: 24, M: 33, L: 46 };

type FlatWord = { time: number; text: string; lineIndex: number };

// --- small UI helpers for the settings sheet ---------------------------------

function Segmented<T extends string>({
  options,
  value,
  onChange,
  accent,
}: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
  accent: string;
}) {
  return (
    <View style={styles.segment}>
      {options.map((opt) => {
        const selected = opt.value === value;
        return (
          <Pressable
            key={opt.value}
            onPress={() => onChange(opt.value)}
            style={({ pressed }) => [
              styles.segItem,
              selected && { backgroundColor: "rgba(255,255,255,0.18)", borderColor: accent },
              { opacity: pressed ? 0.85 : 1 },
            ]}
          >
            <Text style={[styles.segText, selected && { color: "#fff", fontFamily: font.bold }]} numberOfLines={1}>
              {opt.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function ToggleRow({
  label,
  value,
  onChange,
  accent,
}: {
  label: string;
  value: boolean;
  onChange: (v: boolean) => void;
  accent: string;
}) {
  return (
    <Pressable style={styles.settingRow} onPress={() => onChange(!value)}>
      <Text style={styles.settingLabel}>{label}</Text>
      <View style={[styles.switch, value && { backgroundColor: accent, borderColor: accent }]}>
        <View style={[styles.knob, value && styles.knobOn]} />
      </View>
    </Pressable>
  );
}

export default function Index() {
  const insets = useSafeAreaInsets();
  const [song, setSong] = useState<(typeof SONGS)[number]>(SONGS[0]);
  const [hapticMode, setHapticMode] = useState<HapticMode>("beat");

  // Display preferences — how the lyrics are shown.
  const [lyricStyle, setLyricStyle] = useState<LyricStyle>("particles");
  const [textSize, setTextSize] = useState<TextSize>("M");
  const [showSurrounding, setShowSurrounding] = useState(true);
  const [uppercase, setUppercase] = useState(false);

  // Settings sheet (display options + haptics + advanced sync) visibility.
  const [showSettings, setShowSettings] = useState(false);

  // Live sync offsets start from each song's baked-in values and can be nudged
  // on-device while a song plays (Sync · advanced section of the settings sheet).
  const [lyricOffset, setLyricOffset] = useState<number>(song.lyricOffset);
  const [beatOffset, setBeatOffset] = useState<number>(song.beatOffset);

  // Cyanite per-segment analysis -> the song's color timeline (precompute each
  // segment's palette once). Falls back to a single static palette if a song
  // has no segment data.
  const stops = useMemo(() => {
    const segs = SONG_SEGMENTS[song.title];
    if (!segs?.length) return null;
    return segs.map((s) => ({
      t: s.t,
      palette: moodToColors(s.mood, { valence: s.valence, arousal: s.arousal }),
    }));
  }, [song]);

  const { data, isLoading, isError, error } = useGetLyrics({
    track: song.title,
    artist: song.artist,
  });

  // Real audio playback (expo-audio). Passing song.audio re-loads the source
  // (paused, at 0) whenever the selected song changes.
  const player = useAudioPlayer(song.audio);
  const status = useAudioPlayerStatus(player);
  const playing = status.playing;

  // Track the last word/line and beat we fired a haptic for, to avoid repeats.
  const lastHapticRef = useRef(-1);
  const lastBeatRef = useRef(-1);
  // While the user is dragging the seek bar, we drive `elapsed` ourselves and
  // throttle the live audio seeks; the guard stops the player-clock mirror from
  // fighting the drag.
  const seekingRef = useRef(false);
  const seekTargetRef = useRef<number | null>(null);
  const guardUntilRef = useRef(0);

  // Visible-beat driver: animated 0 -> peak -> 0 on each beat (downbeat = bigger
  // peak). The galactic core reads this and flares. Written by the beat loop.
  const pulse = useSharedValue(0);
  // Incremented on every downbeat — the galaxy fires a shooting star.
  const downbeat = useSharedValue(0);

  // Let audio play even with the iOS ring/silent switch on, so the demo sounds.
  useEffect(() => {
    setAudioModeAsync({ playsInSilentMode: true }).catch(() => {});
  }, []);

  // Mirror the player clock into state at TICK_MS for smooth word highlighting.
  const [elapsed, setElapsed] = useState(0);
  useEffect(() => {
    if (!playing) return;
    const id = setInterval(() => {
      const ct = player.currentTime;
      if (seekingRef.current) {
        const tgt = seekTargetRef.current;
        // Hold the seeked position until the audio actually reaches it (so the
        // thumb doesn't snap back), with a safety timeout.
        if (tgt == null || Math.abs(ct - tgt) < 0.4 || Date.now() > guardUntilRef.current) {
          seekingRef.current = false;
          seekTargetRef.current = null;
          setElapsed(ct);
        }
      } else {
        setElapsed(ct);
      }
    }, TICK_MS);
    return () => clearInterval(id);
  }, [playing, player]);

  // The "synesthesia" layer: color evolves with playback across Cyanite segments
  // (intro -> drop -> outro). Static palette when a song has no segment data.
  const colors = useMemo(
    () =>
      stops
        ? paletteAt(stops, elapsed)
        : moodToColors(song.mood, { valence: song.valence, arousal: song.arousal }),
    [stops, elapsed, song],
  );

  // The galaxy's deep-space base — three gradient stops derived from the live
  // mood palette, so the nebula is "born" in the song's color.
  const gradient = useMemo(() => moodGradient(colors), [colors]);

  // Reset the lyrics clock when the song (and audio source) changes.
  useEffect(() => {
    setElapsed(0);
    lastHapticRef.current = -1;
    lastBeatRef.current = -1;
    pulse.value = 0;
    setLyricOffset(song.lyricOffset);
    setBeatOffset(song.beatOffset);
  }, [song, pulse]);

  // Lyrics clock = audio clock shifted by the lyric offset. Positive offset makes
  // words highlight earlier (use it when Musixmatch timings lag the bundled MP3).
  const lyricClock = elapsed + lyricOffset;

  const lines: LyricsLine[] = data?.lines ?? [];
  const isWordLevel = data?.source === "richsync";

  const flatWords: FlatWord[] = useMemo(() => {
    if (!isWordLevel) return [];
    const out: FlatWord[] = [];
    lines.forEach((line, lineIndex) => {
      (line.words ?? []).forEach((w) =>
        out.push({ time: w.time, text: w.text, lineIndex }),
      );
    });
    return out;
  }, [lines, isWordLevel]);

  // Current active indices based on the clock.
  const activeWordIndex = useMemo(() => {
    if (!isWordLevel) return -1;
    let idx = -1;
    for (let i = 0; i < flatWords.length; i++) {
      if (flatWords[i].time <= lyricClock) idx = i;
      else break;
    }
    return idx;
  }, [flatWords, lyricClock, isWordLevel]);

  const activeLineIndex = useMemo(() => {
    if (isWordLevel) {
      return activeWordIndex >= 0 ? flatWords[activeWordIndex].lineIndex : -1;
    }
    let idx = -1;
    for (let i = 0; i < lines.length; i++) {
      if (lines[i].time <= lyricClock) idx = i;
      else break;
    }
    return idx;
  }, [isWordLevel, activeWordIndex, flatWords, lines, lyricClock]);

  // The active line, split into words with their sung state — fed to the renderer.
  const currentWords: WordPiece[] = useMemo(() => {
    if (activeLineIndex < 0 || !lines[activeLineIndex]) return [];
    const line = lines[activeLineIndex];
    if (isWordLevel && line.words?.length) {
      return line.words.map((w) => {
        const gi = flatWords.findIndex(
          (fw) => fw.lineIndex === activeLineIndex && fw.time === w.time && fw.text === w.text,
        );
        return { text: w.text, sung: gi >= 0 && gi <= activeWordIndex };
      });
    }
    // Line-level (subtitle, e.g. Crazy Glue): Musixmatch gives no per-word
    // timing, so estimate it — spread the words evenly across the line's on-screen
    // duration so the highlight still flows word by word (approximate, not ms-exact).
    const toks = line.text.split(/\s+/).filter(Boolean);
    const start = line.time;
    const end = lines[activeLineIndex + 1]?.time ?? start + 4;
    const rawSpan = Math.max(0.5, end - start);
    // Cap the active singing window to a natural pace (~0.42s/word) so words don't
    // crawl across an instrumental gap before the next line; they finish on time
    // and hold, instead of lagging behind the voice.
    const span = Math.min(rawSpan, Math.max(1.2, toks.length * 0.42));
    return toks.map((t, i) => ({
      text: t,
      sung: start + (i / toks.length) * span <= lyricClock,
    }));
  }, [activeLineIndex, activeWordIndex, isWordLevel, lines, flatWords, lyricClock]);

  // Apply the uppercase preference for display (kept out of the timing logic).
  const displayWords = useMemo(
    () => (uppercase ? currentWords.map((w) => ({ ...w, text: w.text.toUpperCase() })) : currentWords),
    [currentWords, uppercase],
  );
  const sizePx = SIZE_PX[textSize];

  const fmt = (t: string | null | undefined) =>
    t ? (uppercase ? t.toUpperCase() : t) : "";

  const prevText = activeLineIndex > 0 ? lines[activeLineIndex - 1]?.text : null;
  const nextText =
    activeLineIndex >= 0
      ? lines[activeLineIndex + 1]?.text ?? null
      : lines[0]?.text ?? null; // before the first lyric, show line 1 as a hint

  // Word mode: fire a light impact each time the active word advances. For
  // line-level (subtitle) tracks there's no real per-word index, so use the
  // estimated word progress within the active line (the same estimate that drives
  // the highlight) — otherwise word-mode haptics would only buzz once per line.
  const sungWordCount = isWordLevel
    ? 0
    : currentWords.reduce((n, w) => n + (w.sung ? 1 : 0), 0);
  useEffect(() => {
    if (!playing || hapticMode !== "word") return;
    const marker = isWordLevel
      ? activeWordIndex
      : activeLineIndex >= 0
        ? activeLineIndex * 1000 + sungWordCount
        : -1;
    if (marker >= 0 && marker !== lastHapticRef.current) {
      lastHapticRef.current = marker;
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    }
  }, [
    activeWordIndex,
    activeLineIndex,
    sungWordCount,
    isWordLevel,
    playing,
    hapticMode,
  ]);

  // Beat grid (Cyanite BPM). The galactic core flares whenever a song plays so
  // the rhythm is always seen; the haptic fires only in beat mode. beatOffset
  // shifts the grid to the first downbeat; a stronger hit lands on each downbeat
  // (every 4th beat, assuming 4/4).
  useEffect(() => {
    if (!playing) return;
    const beatSec = 60 / song.bpm;
    const id = setInterval(() => {
      const t = player.currentTime - beatOffset;
      if (t < 0) return;
      const beat = Math.floor(t / beatSec);
      if (beat !== lastBeatRef.current) {
        lastBeatRef.current = beat;

        // Flare the galactic core — fast rise, decay over most of the beat.
        const isDown = beat % 4 === 0;
        cancelAnimation(pulse);
        pulse.value = withSequence(
          withTiming(isDown ? 1 : 0.5, { duration: duration.beat }),
          withTiming(0, { duration: Math.max(140, beatSec * 1000 * 0.6) }),
        );
        if (isDown) downbeat.value = downbeat.value + 1; // fire a shooting star

        if (hapticMode === "beat") {
          Haptics.impactAsync(
            isDown
              ? Haptics.ImpactFeedbackStyle.Medium
              : Haptics.ImpactFeedbackStyle.Light,
          ).catch(() => {});
        }
      }
    }, BEAT_TICK_MS);
    return () => clearInterval(id);
  }, [playing, hapticMode, song, player, beatOffset, pulse]);

  function togglePlay() {
    if (playing) player.pause();
    else player.play();
  }

  function restart() {
    player.seekTo(0);
    setElapsed(0);
    lastHapticRef.current = -1;
    lastBeatRef.current = -1;
    pulse.value = withTiming(0, { duration: 120 });
  }

  const totalDuration = status.duration ?? 0;
  const progress = totalDuration > 0 ? elapsed / totalDuration : 0;

  // While dragging: move the lyric clock + the audio in real time (throttled so
  // we don't spam seekTo). The guard keeps the player-clock mirror from snapping
  // the thumb back to the old position mid-drag.
  function scrubPreview(frac: number) {
    if (totalDuration <= 0) return;
    // Visual-only preview while dragging (lyrics + color follow the thumb). The
    // actual audio seek happens once, on release — seeking on every move event
    // left the native iOS player in a bad state (jumping to the start).
    seekingRef.current = true;
    seekTargetRef.current = frac * totalDuration;
    guardUntilRef.current = Date.now() + 4000;
    setElapsed(frac * totalDuration);
  }
  // On release: commit the final position and re-arm the beat/haptic trackers.
  function seekToFraction(frac: number) {
    if (totalDuration <= 0) {
      seekingRef.current = false;
      return;
    }
    const target = frac * totalDuration;
    seekingRef.current = true;
    seekTargetRef.current = target;
    guardUntilRef.current = Date.now() + 2000;
    setElapsed(target);
    player.seekTo(target);
    lastHapticRef.current = -1;
    lastBeatRef.current = -1;
    pulse.value = withTiming(0, { duration: 120 });
  }

  const fmtTime = (s: number) => {
    const v = Number.isFinite(s) && s > 0 ? s : 0;
    const m = Math.floor(v / 60);
    const ss = Math.floor(v % 60).toString().padStart(2, "0");
    return `${m}:${ss}`;
  };

  const topMood = Object.entries(song.mood).sort((a, b) => (b[1] ?? 0) - (a[1] ?? 0))[0]?.[0];

  // Render the active line in the chosen style.
  const renderActiveLine = () => {
    if (lyricStyle === "particles") {
      return <ParticleLine key={`p-${activeLineIndex}`} words={displayWords} accent={colors.accent} size={sizePx} />;
    }
    return (
      <PlainLine
        key={`${lyricStyle}-${activeLineIndex}`}
        words={displayWords}
        accent={colors.accent}
        size={sizePx}
        glow={lyricStyle === "clean"}
      />
    );
  };

  return (
    <View style={styles.root}>
      {/* The galaxy: nebula born in the mood color, spinning starfield, a core
          that flares on the beat. */}
      <GalaxyBackground gradient={gradient} accent={colors.accent} pulse={pulse} downbeat={downbeat} />

      <View style={[styles.container, { paddingTop: insets.top + spacing[2] }]}>
        <Text style={styles.appTitle}>Synesthesia</Text>

        {/* Song selector */}
        <View style={styles.songRow}>
          {SONGS.map((s) => {
            const selected = s.title === song.title;
            return (
              <Pressable
                key={s.title}
                onPress={() => setSong(s)}
                style={({ pressed }) => [
                  styles.songChip,
                  selected && { backgroundColor: "rgba(255,255,255,0.16)", borderColor: colors.accent },
                  { transform: [{ scale: pressed ? 0.97 : 1 }] },
                ]}
              >
                <Text
                  style={[styles.songChipText, selected && { color: "#fff", fontFamily: font.bold }]}
                  numberOfLines={1}
                >
                  {s.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {/* Mood (Cyanite) + sync source badges */}
        <View style={styles.badgeRow}>
          <Text style={[styles.moodBadge, { color: colors.accent, borderColor: colors.accent }]}>
            {topMood} · {song.bpm} BPM
          </Text>
          {data && (
            <Text style={styles.badge}>
              {data.source === "richsync"
                ? "● word-by-word"
                : data.source === "subtitle"
                  ? "● line-by-line"
                  : "○ instrumental"}
            </Text>
          )}
        </View>

        {/* Lyrics stage — the current line, center stage, with the neighbours
            drifting faintly in the void. */}
        <View style={styles.stage}>
          {isLoading && (
            <View style={styles.center}>
              <ActivityIndicator color={colors.accent} />
              <Text style={styles.dim}>Fetching lyrics live…</Text>
            </View>
          )}
          {isError && (
            <View style={styles.center}>
              <Text style={styles.errTitle}>Couldn’t load the lyrics</Text>
              <Text style={styles.dim}>{String((error as Error)?.message ?? error)}</Text>
              <Text style={styles.hint}>
                Is the lyrics API reachable from this device?
              </Text>
            </View>
          )}
          {!isLoading && !isError && lines.length === 0 && (
            <View style={styles.center}>
              <Text style={styles.instrumentalMark}>♪</Text>
              <Text style={styles.dim}>Instrumental — feel the rhythm</Text>
            </View>
          )}
          {!isLoading && !isError && lines.length > 0 && (
            <>
              {showSurrounding && (
                <Text style={styles.ghost} numberOfLines={2}>
                  {fmt(prevText)}
                </Text>
              )}
              <View style={styles.current}>
                {displayWords.length > 0 ? (
                  renderActiveLine()
                ) : (
                  <Text style={styles.waiting}>♪</Text>
                )}
              </View>
              {showSurrounding && (
                <Text style={styles.ghost} numberOfLines={2}>
                  {fmt(nextText)}
                </Text>
              )}
            </>
          )}
        </View>

        {/* Settings sheet — display options, haptics, and advanced sync. Overlay
            so it never disturbs the lyrics layout regardless of how many options. */}
        {showSettings && (
          <BlurView intensity={50} tint="dark" style={[styles.sheet, { top: insets.top + spacing[2], bottom: insets.bottom + spacing[2] }]}>
            <View style={styles.sheetHeader}>
              <Text style={styles.sheetTitle}>Settings</Text>
              <IconButton
                icon="close"
                onPress={() => setShowSettings(false)}
                accent={colors.accent}
                accessibilityLabel="Close settings"
              />
            </View>
            <ScrollView contentContainerStyle={styles.sheetBody} showsVerticalScrollIndicator={false}>
              <Text style={styles.sheetSection}>Lyrics</Text>

              <Text style={styles.settingLabel}>Display style</Text>
              <Segmented
                accent={colors.accent}
                value={lyricStyle}
                onChange={setLyricStyle}
                options={[
                  { value: "particles", label: "Particles" },
                  { value: "clean", label: "Clean" },
                  { value: "karaoke", label: "Karaoke" },
                ]}
              />

              <Text style={[styles.settingLabel, { marginTop: spacing[3] }]}>Text size</Text>
              <Segmented
                accent={colors.accent}
                value={textSize}
                onChange={setTextSize}
                options={[
                  { value: "S", label: "Small" },
                  { value: "M", label: "Medium" },
                  { value: "L", label: "Large" },
                ]}
              />

              <ToggleRow
                label="Show surrounding lines"
                value={showSurrounding}
                onChange={setShowSurrounding}
                accent={colors.accent}
              />
              <ToggleRow
                label="Uppercase lyrics"
                value={uppercase}
                onChange={setUppercase}
                accent={colors.accent}
              />

              <Text style={[styles.sheetSection, { marginTop: spacing[4] }]}>Haptics</Text>
              <Text style={styles.settingLabel}>Feedback mode</Text>
              <Segmented
                accent={colors.accent}
                value={hapticMode}
                onChange={setHapticMode}
                options={[
                  { value: "beat", label: "Beat" },
                  { value: "word", label: "Word" },
                  { value: "off", label: "Off" },
                ]}
              />

              <Text style={[styles.sheetSection, { marginTop: spacing[4] }]}>Sync · advanced</Text>
              <View style={styles.calibRow}>
                <Text style={styles.calibLabel}>Lyrics</Text>
                <Pressable onPress={() => setLyricOffset((v) => Math.round((v - 0.1) * 100) / 100)} style={styles.calibBtn}>
                  <Text style={styles.calibBtnText}>−</Text>
                </Pressable>
                <Text style={styles.calibVal}>{lyricOffset >= 0 ? "+" : ""}{lyricOffset.toFixed(2)}s</Text>
                <Pressable onPress={() => setLyricOffset((v) => Math.round((v + 0.1) * 100) / 100)} style={styles.calibBtn}>
                  <Text style={styles.calibBtnText}>+</Text>
                </Pressable>
              </View>
              <View style={styles.calibRow}>
                <Text style={styles.calibLabel}>Beat</Text>
                <Pressable onPress={() => setBeatOffset((v) => Math.round((v - 0.02) * 100) / 100)} style={styles.calibBtn}>
                  <Text style={styles.calibBtnText}>−</Text>
                </Pressable>
                <Text style={styles.calibVal}>{beatOffset >= 0 ? "+" : ""}{beatOffset.toFixed(2)}s</Text>
                <Pressable onPress={() => setBeatOffset((v) => Math.round((v + 0.02) * 100) / 100)} style={styles.calibBtn}>
                  <Text style={styles.calibBtnText}>+</Text>
                </Pressable>
              </View>
            </ScrollView>
          </BlurView>
        )}

        {/* Transport controls — frosted-glass bar floating over the galaxy. */}
        <BlurView intensity={40} tint="dark" style={[styles.controls, { marginBottom: insets.bottom + spacing[2] }]}>
          {/* Seek bar: tap or drag to choose what part of the song to play. */}
          <View style={styles.seekRow}>
            <Text style={styles.time}>{fmtTime(elapsed)}</Text>
            <View style={styles.seekBarWrap}>
              <SeekBar
                progress={progress}
                accent={colors.accent}
                onScrub={scrubPreview}
                onSeek={seekToFraction}
                disabled={!status.isLoaded || totalDuration <= 0}
              />
            </View>
            <Text style={styles.time}>{fmtTime(totalDuration)}</Text>
          </View>

          <View style={styles.buttonsRow}>
            <IconButton
              icon={!status.isLoaded ? "hourglass" : playing ? "pause" : "play"}
              onPress={togglePlay}
              accent={colors.accent}
              variant="primary"
              disabled={!status.isLoaded}
              accessibilityLabel={!status.isLoaded ? "Loading" : playing ? "Pause" : "Play"}
            />
            <IconButton icon="play-skip-back" onPress={restart} accent={colors.accent} accessibilityLabel="Restart" />
            <IconButton
              icon={HAPTIC_ICON[hapticMode]}
              onPress={() => setHapticMode((m) => HAPTIC_NEXT[m])}
              accent={colors.accent}
              active={hapticMode !== "off"}
              accessibilityLabel="Haptics mode"
            />
            <IconButton
              icon="settings-sharp"
              onPress={() => setShowSettings((c) => !c)}
              accent={colors.accent}
              active={showSettings}
              accessibilityLabel="Settings"
            />
          </View>
        </BlurView>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#05060d" },
  container: { flex: 1, paddingHorizontal: spacing[4] },
  appTitle: {
    color: ink.textHi,
    fontSize: 26,
    fontFamily: font.bold,
    letterSpacing: 0.3,
    marginBottom: spacing[3],
    textShadowColor: "rgba(124,58,237,0.6)",
    textShadowOffset: { width: 0, height: 0 },
    textShadowRadius: 16,
  },
  songRow: { flexDirection: "row", gap: spacing[2], marginBottom: spacing[3] },
  songChip: {
    flex: 1,
    backgroundColor: ink.surface,
    borderWidth: 1,
    borderColor: ink.border,
    borderRadius: radius.pill,
    paddingVertical: spacing[2] + 2,
    paddingHorizontal: spacing[2],
  },
  songChipText: { color: ink.textMid, fontSize: 12, fontFamily: font.semibold, textAlign: "center" },
  badgeRow: { flexDirection: "row", alignItems: "center", gap: spacing[2], marginBottom: spacing[2] },
  badge: { color: ink.textMid, fontSize: 12, fontFamily: font.semibold },
  moodBadge: {
    fontSize: 12,
    fontFamily: font.bold,
    borderWidth: 1,
    borderRadius: radius.pill,
    paddingHorizontal: spacing[3],
    paddingVertical: 3,
    textTransform: "capitalize",
    overflow: "hidden",
  },
  stage: { flex: 1, alignItems: "center", justifyContent: "center", gap: spacing[5] },
  current: { alignItems: "center", justifyContent: "center", paddingHorizontal: spacing[2] },
  ghost: {
    color: "rgba(148,163,184,0.5)",
    fontSize: 17,
    fontFamily: font.medium,
    textAlign: "center",
    paddingHorizontal: spacing[4],
  },
  waiting: { color: "rgba(255,255,255,0.5)", fontSize: 34 },
  instrumentalMark: { color: ink.textHi, fontSize: 48, fontFamily: font.bold },
  center: { flex: 1, alignItems: "center", justifyContent: "center", gap: spacing[3] },
  dim: { color: ink.textMid, fontSize: 14, fontFamily: font.regular, textAlign: "center" },
  hint: { color: ink.textLow, fontSize: 12, fontFamily: font.regular, textAlign: "center", marginTop: spacing[2] },
  errTitle: { color: ink.danger, fontSize: 16, fontFamily: font.bold },
  controls: {
    paddingVertical: spacing[3],
    paddingHorizontal: spacing[3],
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: ink.border,
    overflow: "hidden",
    gap: spacing[2],
    ...shadow.soft,
  },
  seekRow: { flexDirection: "row", alignItems: "center", gap: spacing[2] },
  seekBarWrap: { flex: 1 },
  buttonsRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing[2],
  },
  time: {
    color: ink.textMid,
    fontSize: 11,
    fontFamily: monoFont,
    width: 38,
    textAlign: "center",
    fontVariant: ["tabular-nums"],
  },

  // Settings sheet
  sheet: {
    position: "absolute",
    left: spacing[3],
    right: spacing[3],
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: ink.border,
    overflow: "hidden",
    padding: spacing[4],
    ...shadow.soft,
  },
  sheetHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: spacing[2] },
  sheetTitle: { color: ink.textHi, fontSize: 20, fontFamily: font.bold },
  sheetBody: { paddingBottom: spacing[4], gap: spacing[2] },
  sheetSection: {
    color: ink.textMid,
    fontSize: 12,
    fontFamily: font.bold,
    letterSpacing: 1,
    textTransform: "uppercase",
    marginBottom: spacing[1],
  },
  settingLabel: { color: ink.textHi, fontSize: 14, fontFamily: font.semibold },

  // Segmented control
  segment: {
    flexDirection: "row",
    gap: spacing[2],
    marginTop: spacing[1],
  },
  segItem: {
    flex: 1,
    backgroundColor: ink.surface,
    borderWidth: 1,
    borderColor: ink.border,
    borderRadius: radius.md,
    paddingVertical: spacing[2] + 2,
    paddingHorizontal: spacing[2],
    alignItems: "center",
  },
  segText: { color: ink.textMid, fontSize: 13, fontFamily: font.semibold },

  // Toggle row
  settingRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: spacing[2] + 2,
  },
  switch: {
    width: 46,
    height: 28,
    borderRadius: 14,
    backgroundColor: ink.surfaceStrong,
    borderWidth: 1,
    borderColor: ink.border,
    padding: 3,
    justifyContent: "center",
  },
  knob: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: "#fff",
  },
  knobOn: { transform: [{ translateX: 18 }] },

  // Advanced sync rows
  calibRow: { flexDirection: "row", alignItems: "center", gap: spacing[3], marginTop: spacing[1] },
  calibLabel: { color: ink.textMid, fontSize: 13, fontFamily: font.bold, width: 52 },
  calibBtn: {
    backgroundColor: ink.surfaceStrong,
    borderRadius: radius.md,
    width: 40,
    height: 36,
    alignItems: "center",
    justifyContent: "center",
  },
  calibBtnText: { color: ink.textHi, fontSize: 20, fontFamily: font.bold },
  calibVal: {
    color: ink.textHi,
    fontSize: 15,
    fontFamily: font.bold,
    width: 64,
    textAlign: "center",
    fontVariant: ["tabular-nums"],
  },
});
