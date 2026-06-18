import { useGetLyrics } from "@workspace/api-client-react";
import type { LyricsLine } from "@workspace/api-client-react";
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
import Animated, {
  useAnimatedStyle,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { moodToColors, paletteAt, type MoodScores } from "@/constants/moodColors";
import { SONG_SEGMENTS } from "@/constants/songSegments";

// Demo library — royalty-free (NCS / Creative Commons) tracks that Musixmatch
// has synced lyrics for. `mood`/`valence`/`bpm` are cached Cyanite audio-analysis
// (our derived style data). `audio` is the bundled MP3 driving real playback;
// the lyrics clock follows the player's currentTime.
const SONGS = [
  {
    title: "On & On",
    artist: "Cartoon",
    label: "🚀 On & On",
    audio: require("../assets/audio/on-and-on.mp3"),
    mood: { happy: 0.6, uplifting: 0.6, energetic: 0.42, chilled: 0.39, romantic: 0.32, sexy: 0.32 } as MoodScores,
    valence: 0.654,
    arousal: 0.169,
    bpm: 174,
    beatOffset: 0, // seconds; shift the beat grid to the first downbeat
    lyricOffset: 0, // seconds; +advance lyrics earlier if they highlight late
  },
  {
    title: "Shop Vac",
    artist: "Jonathan Coulton",
    label: "✍️ Shop Vac",
    audio: require("../assets/audio/shop-vac.mp3"),
    mood: { romantic: 0.51, chilled: 0.36, happy: 0.36, uplifting: 0.34, sad: 0.28 } as MoodScores,
    valence: 0.135,
    arousal: 0.19,
    bpm: 75,
    beatOffset: 0,
    lyricOffset: 0,
  },
  {
    title: "I'm Your Moon",
    artist: "Jonathan Coulton",
    label: "🌙 I'm Your Moon",
    audio: require("../assets/audio/im-your-moon.mp3"),
    mood: { sad: 0.65, romantic: 0.63, chilled: 0.39, happy: 0.28, uplifting: 0.12 } as MoodScores,
    valence: -0.196,
    arousal: -0.135,
    bpm: 120,
    beatOffset: 0,
    lyricOffset: 0,
  },
] as const;

const TICK_MS = 50;
const BEAT_TICK_MS = 25; // finer poll so fast tempos (174 BPM ≈ 345ms/beat) stay tight

// Haptics modes: pulse on every beat (the song's BPM), buzz on every sung word,
// or off. "beat" is the default — it's the most "feel the music" experience.
type HapticMode = "beat" | "word" | "off";
const HAPTIC_NEXT: Record<HapticMode, HapticMode> = { beat: "word", word: "off", off: "beat" };
const HAPTIC_ICON: Record<HapticMode, string> = { beat: "🥁", word: "✍️", off: "🔇" };

type FlatWord = { time: number; text: string; lineIndex: number };

export default function Index() {
  const insets = useSafeAreaInsets();
  const [song, setSong] = useState<(typeof SONGS)[number]>(SONGS[0]);
  const [hapticMode, setHapticMode] = useState<HapticMode>("beat");

  // Day-5 sync calibration. Live offsets start from each song's baked-in values
  // and can be nudged on-device while a song plays; read the value that feels
  // tight and bake it into SONGS. `calibrate` toggles the tuning panel (hidden
  // during the demo).
  const [calibrate, setCalibrate] = useState(false);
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

  // Let audio play even with the iOS ring/silent switch on, so the demo sounds.
  useEffect(() => {
    setAudioModeAsync({ playsInSilentMode: true }).catch(() => {});
  }, []);

  // Mirror the player clock into state at TICK_MS for smooth word highlighting.
  const [elapsed, setElapsed] = useState(0);
  useEffect(() => {
    if (!playing) return;
    const id = setInterval(() => setElapsed(player.currentTime), TICK_MS);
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

  // Smoothly track the live color (fades song-change jumps and segment steps).
  const bgStyle = useAnimatedStyle(() => ({
    backgroundColor: withTiming(colors.bg, { duration: 400 }),
  }));

  // Reset the lyrics clock when the song (and audio source) changes.
  useEffect(() => {
    setElapsed(0);
    lastHapticRef.current = -1;
    lastBeatRef.current = -1;
    setLyricOffset(song.lyricOffset);
    setBeatOffset(song.beatOffset);
  }, [song]);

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

  // Word mode: fire a light impact each time the active word (or line) advances.
  useEffect(() => {
    if (!playing || hapticMode !== "word") return;
    const marker = isWordLevel ? activeWordIndex : activeLineIndex;
    if (marker >= 0 && marker !== lastHapticRef.current) {
      lastHapticRef.current = marker;
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    }
  }, [activeWordIndex, activeLineIndex, isWordLevel, playing, hapticMode]);

  // Beat mode: pulse on the song's BPM grid (Cyanite), a stronger hit on each
  // downbeat (every 4th beat, assuming 4/4). beatOffset shifts the grid to line
  // up with the first downbeat; tune per song if the pulse feels off.
  useEffect(() => {
    if (!playing || hapticMode !== "beat") return;
    const beatSec = 60 / song.bpm;
    const id = setInterval(() => {
      const t = player.currentTime - beatOffset;
      if (t < 0) return;
      const beat = Math.floor(t / beatSec);
      if (beat !== lastBeatRef.current) {
        lastBeatRef.current = beat;
        const downbeat = beat % 4 === 0;
        Haptics.impactAsync(
          downbeat
            ? Haptics.ImpactFeedbackStyle.Medium
            : Haptics.ImpactFeedbackStyle.Light,
        ).catch(() => {});
      }
    }, BEAT_TICK_MS);
    return () => clearInterval(id);
  }, [playing, hapticMode, song, player, beatOffset]);

  // Auto-scroll the active line into view.
  const scrollRef = useRef<ScrollView>(null);
  const lineYs = useRef<Record<number, number>>({});
  useEffect(() => {
    const y = lineYs.current[activeLineIndex];
    if (y != null) scrollRef.current?.scrollTo({ y: Math.max(0, y - 160), animated: true });
  }, [activeLineIndex]);

  function togglePlay() {
    if (playing) player.pause();
    else player.play();
  }

  function restart() {
    player.seekTo(0);
    setElapsed(0);
    lastHapticRef.current = -1;
    lastBeatRef.current = -1;
  }

  return (
    <Animated.View style={[styles.container, { paddingTop: insets.top + 8 }, bgStyle]}>
      <Text style={styles.appTitle}>🎵 Musication</Text>

      {/* Song selector */}
      <View style={styles.songRow}>
        {SONGS.map((s) => (
          <Pressable
            key={s.title}
            onPress={() => setSong(s)}
            style={[styles.songChip, s.title === song.title && styles.songChipActive]}
          >
            <Text
              style={[
                styles.songChipText,
                s.title === song.title && styles.songChipTextActive,
              ]}
              numberOfLines={1}
            >
              {s.label}
            </Text>
          </Pressable>
        ))}
      </View>

      {/* Mood (Cyanite) + sync source badges */}
      <View style={styles.badgeRow}>
        <Text style={[styles.moodBadge, { color: colors.accent, borderColor: colors.accent }]}>
          {Object.entries(song.mood).sort((a, b) => (b[1] ?? 0) - (a[1] ?? 0))[0]?.[0]} · {song.bpm} BPM
        </Text>
        {data && (
          <Text style={styles.badge}>
            {data.source === "richsync"
              ? "● palabra-por-palabra"
              : data.source === "subtitle"
                ? "● línea-por-línea"
                : "○ sin sync"}
          </Text>
        )}
      </View>

      {/* Lyrics area */}
      <View style={styles.lyricsBox}>
        {isLoading && (
          <View style={styles.center}>
            <ActivityIndicator color="#a78bfa" />
            <Text style={styles.dim}>Trayendo la letra en vivo…</Text>
          </View>
        )}
        {isError && (
          <View style={styles.center}>
            <Text style={styles.errTitle}>No se pudo traer la letra</Text>
            <Text style={styles.dim}>{String((error as Error)?.message ?? error)}</Text>
            <Text style={styles.hint}>
              ¿Está seteado EXPO_PUBLIC_API_URL y el api-server público?
            </Text>
          </View>
        )}
        {!isLoading && !isError && lines.length === 0 && (
          <View style={styles.center}>
            <Text style={styles.dim}>Esta canción no tiene letra sincronizada.</Text>
          </View>
        )}
        {!isLoading && !isError && lines.length > 0 && (
          <ScrollView ref={scrollRef} contentContainerStyle={styles.lyricsContent}>
            {lines.map((line, li) => {
              const isActiveLine = li === activeLineIndex;
              const isPast = li < activeLineIndex;
              return (
                <View
                  key={li}
                  onLayout={(e) => (lineYs.current[li] = e.nativeEvent.layout.y)}
                  style={styles.lineWrap}
                >
                  {isWordLevel && isActiveLine ? (
                    <Text style={styles.lineActive}>
                      {(line.words ?? []).map((w, wi) => {
                        // global index of this word
                        const gi = flatWords.findIndex(
                          (fw) => fw.lineIndex === li && fw.time === w.time && fw.text === w.text,
                        );
                        const sung = gi >= 0 && gi <= activeWordIndex;
                        return (
                          <Text
                            key={wi}
                            style={sung ? [styles.wordSung, { color: colors.accent }] : styles.wordPending}
                          >
                            {w.text}{" "}
                          </Text>
                        );
                      })}
                    </Text>
                  ) : (
                    <Text
                      style={[
                        styles.line,
                        isActiveLine && styles.lineActive,
                        isPast && styles.linePast,
                      ]}
                    >
                      {line.text}
                    </Text>
                  )}
                </View>
              );
            })}
            <View style={{ height: 240 }} />
          </ScrollView>
        )}
      </View>

      {/* Sync calibration panel (Day 5) — nudge offsets live, then bake the
          values into SONGS. Hidden unless the ⚙️ toggle is on. */}
      {calibrate && (
        <View style={styles.calib}>
          <View style={styles.calibRow}>
            <Text style={styles.calibLabel}>Letra</Text>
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
          <Text style={styles.calibHint}>
            Horneá en SONGS["{song.title}"]: lyricOffset {lyricOffset.toFixed(2)} · beatOffset {beatOffset.toFixed(2)}
          </Text>
        </View>
      )}

      {/* Transport controls */}
      <View style={[styles.controls, { paddingBottom: insets.bottom + 12 }]}>
        <Text style={styles.clock}>
          {elapsed.toFixed(1)}
          {status.duration ? ` / ${status.duration.toFixed(0)}s` : "s"}
        </Text>
        <Pressable onPress={togglePlay} style={styles.playBtn} disabled={!status.isLoaded}>
          <Text style={styles.playBtnText}>
            {!status.isLoaded ? "Cargando…" : playing ? "⏸ Pausa" : "▶ Play"}
          </Text>
        </Pressable>
        <Pressable onPress={restart} style={styles.smallBtn}>
          <Text style={styles.smallBtnText}>↺</Text>
        </Pressable>
        <Pressable
          onPress={() => setHapticMode((m) => HAPTIC_NEXT[m])}
          style={[styles.smallBtn, hapticMode !== "off" && styles.smallBtnOn]}
        >
          <Text style={styles.smallBtnText}>{HAPTIC_ICON[hapticMode]}</Text>
        </Pressable>
        <Pressable
          onPress={() => setCalibrate((c) => !c)}
          style={[styles.smallBtn, calibrate && styles.smallBtnOn]}
        >
          <Text style={styles.smallBtnText}>⚙️</Text>
        </Pressable>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#0b0b12", paddingHorizontal: 16 },
  appTitle: { color: "#fff", fontSize: 24, fontWeight: "800", marginBottom: 12 },
  songRow: { flexDirection: "row", gap: 8, marginBottom: 10 },
  songChip: {
    flex: 1,
    backgroundColor: "#1a1a26",
    borderRadius: 12,
    paddingVertical: 8,
    paddingHorizontal: 8,
  },
  songChipActive: { backgroundColor: "#6d28d9" },
  songChipText: { color: "#9ca3af", fontSize: 11, fontWeight: "600", textAlign: "center" },
  songChipTextActive: { color: "#fff" },
  badgeRow: { flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 6 },
  badge: { color: "#9ca3af", fontSize: 12, fontWeight: "600" },
  moodBadge: {
    fontSize: 12,
    fontWeight: "800",
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 2,
    textTransform: "capitalize",
  },
  lyricsBox: { flex: 1 },
  lyricsContent: { paddingVertical: 12 },
  lineWrap: { marginVertical: 8 },
  line: { color: "#4b5563", fontSize: 22, fontWeight: "700", lineHeight: 30 },
  linePast: { color: "#374151" },
  lineActive: { color: "#fff", fontSize: 28, fontWeight: "800", lineHeight: 38 },
  wordSung: { color: "#a78bfa", fontSize: 28, fontWeight: "800" },
  wordPending: { color: "#6b7280", fontSize: 28, fontWeight: "800" },
  center: { flex: 1, alignItems: "center", justifyContent: "center", gap: 10, paddingTop: 60 },
  dim: { color: "#9ca3af", fontSize: 14, textAlign: "center" },
  hint: { color: "#6b7280", fontSize: 12, textAlign: "center", marginTop: 6 },
  errTitle: { color: "#f87171", fontSize: 16, fontWeight: "700" },
  controls: { flexDirection: "row", alignItems: "center", gap: 12, paddingTop: 8 },
  clock: { color: "#6b7280", fontSize: 12, width: 78, fontVariant: ["tabular-nums"] },
  playBtn: {
    flex: 1,
    backgroundColor: "#6d28d9",
    borderRadius: 14,
    paddingVertical: 16,
    alignItems: "center",
  },
  playBtnText: { color: "#fff", fontSize: 18, fontWeight: "800" },
  smallBtn: {
    backgroundColor: "#1a1a26",
    borderRadius: 14,
    paddingVertical: 14,
    paddingHorizontal: 16,
  },
  smallBtnOn: { backgroundColor: "#3b2a63" },
  smallBtnText: { color: "#fff", fontSize: 18 },
  calib: {
    backgroundColor: "#15151f",
    borderRadius: 14,
    padding: 12,
    gap: 8,
    marginBottom: 4,
  },
  calibRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  calibLabel: { color: "#9ca3af", fontSize: 13, fontWeight: "700", width: 48 },
  calibBtn: {
    backgroundColor: "#2a2a3a",
    borderRadius: 10,
    width: 40,
    height: 36,
    alignItems: "center",
    justifyContent: "center",
  },
  calibBtnText: { color: "#fff", fontSize: 20, fontWeight: "800" },
  calibVal: {
    color: "#fff",
    fontSize: 15,
    fontWeight: "800",
    width: 64,
    textAlign: "center",
    fontVariant: ["tabular-nums"],
  },
  calibHint: { color: "#6b7280", fontSize: 11 },
});
