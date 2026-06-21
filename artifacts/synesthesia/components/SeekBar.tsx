// Draggable progress / seek bar. Tap or drag anywhere on the track to scrub.
// Uses PanResponder (built into RN) so there's no extra native dependency and it
// works in Expo Go and on web. While dragging it reports the fraction live
// (onScrub) and commits the seek on release (onSeek).

import React, { useRef, useState } from "react";
import { PanResponder, StyleSheet, View } from "react-native";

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
  const [drag, setDrag] = useState<number | null>(null);
  const shown = drag ?? clamp01(progress);

  const fracFromX = (x: number) => clamp01(x / (widthRef.current || 1));

  const pan = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => !disabled,
      onMoveShouldSetPanResponder: () => !disabled,
      onPanResponderGrant: (e) => {
        const f = fracFromX(e.nativeEvent.locationX);
        setDrag(f);
        onScrub?.(f);
      },
      onPanResponderMove: (e) => {
        const f = fracFromX(e.nativeEvent.locationX);
        setDrag(f);
        onScrub?.(f);
      },
      onPanResponderRelease: (e) => {
        const f = fracFromX(e.nativeEvent.locationX);
        setDrag(null);
        onSeek(f);
      },
      onPanResponderTerminate: () => setDrag(null),
    }),
  ).current;

  return (
    <View
      style={styles.hit}
      onLayout={(ev) => (widthRef.current = ev.nativeEvent.layout.width)}
      {...pan.panHandlers}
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
  );
}

const styles = StyleSheet.create({
  // generous vertical hit area so the thin track is easy to grab
  hit: { height: 28, justifyContent: "center" },
  track: {
    height: 5,
    borderRadius: radius.pill,
    backgroundColor: "rgba(255,255,255,0.16)",
    overflow: "hidden",
  },
  fill: { height: 5, borderRadius: radius.pill },
  thumb: {
    position: "absolute",
    width: 16,
    height: 16,
    borderRadius: 8,
    marginLeft: -8, // center on the position
    borderWidth: 2,
    borderColor: "rgba(255,255,255,0.9)",
  },
  thumbActive: { transform: [{ scale: 1.25 }] },
});
