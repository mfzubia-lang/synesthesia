// Draggable progress / seek bar. Tap to jump, or drag to scrub forward/back.
// Uses react-native-gesture-handler (the app's gesture system) for reliable
// dragging in Expo Go and on web. Reports the fraction live while dragging
// (onScrub) and commits the seek on release (onSeek).

import React, { useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import { runOnJS } from "react-native-reanimated";

import { radius } from "@/constants/theme";

type Props = {
  /** current playback fraction 0..1 */
  progress: number;
  accent: string;
  /** called continuously while dragging (preview) */
  onScrub?: (fraction: number) => void;
  /** called once on release (commit the seek) */
  onSeek: (fraction: number) => void;
  disabled?: boolean;
};

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

export function SeekBar({ progress, accent, onScrub, onSeek, disabled = false }: Props) {
  const widthRef = useRef(1);
  const lastFracRef = useRef(0);
  const [drag, setDrag] = useState<number | null>(null);
  const shown = drag ?? clamp01(progress);

  const fracFromX = (x: number) => clamp01(x / (widthRef.current || 1));

  const begin = (x: number) => {
    const f = fracFromX(x);
    lastFracRef.current = f;
    setDrag(f);
    onScrub?.(f);
  };
  const move = (x: number) => {
    const f = fracFromX(x);
    lastFracRef.current = f;
    setDrag(f);
    onScrub?.(f);
  };
  // Commit using the last fraction tracked during the drag — onEnd's own
  // coordinate can be stale/0 on some platforms, which sent the seek to the start.
  const end = () => {
    setDrag(null);
    onSeek(lastFracRef.current);
  };

  // minDistance(0) so a plain tap also activates (tap-to-jump), not just a drag.
  const gesture = Gesture.Pan()
    .enabled(!disabled)
    .minDistance(0)
    .onBegin((e) => runOnJS(begin)(e.x))
    .onUpdate((e) => runOnJS(move)(e.x))
    .onEnd(() => runOnJS(end)())
    .onFinalize(() => runOnJS(setDrag)(null));

  return (
    <GestureDetector gesture={gesture}>
      <View
        style={styles.hit}
        onLayout={(ev) => (widthRef.current = ev.nativeEvent.layout.width)}
      >
        <View style={styles.track}>
          <View style={[styles.fill, { width: `${shown * 100}%`, backgroundColor: accent }]} />
        </View>
        <View
          style={[
            styles.thumb,
            { left: `${shown * 100}%`, backgroundColor: accent, opacity: disabled ? 0.4 : 1 },
            drag != null && styles.thumbActive,
          ]}
        />
      </View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  // generous vertical hit area so the thin track is easy to grab
  hit: { height: 34, justifyContent: "center" },
  track: {
    height: 6,
    borderRadius: radius.pill,
    backgroundColor: "rgba(255,255,255,0.18)",
    overflow: "hidden",
  },
  fill: { height: 6, borderRadius: radius.pill },
  thumb: {
    position: "absolute",
    width: 18,
    height: 18,
    borderRadius: 9,
    marginLeft: -9, // center on the position
    borderWidth: 2,
    borderColor: "rgba(255,255,255,0.95)",
  },
  thumbActive: { transform: [{ scale: 1.3 }] },
});
