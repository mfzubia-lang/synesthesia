// Non-particle lyric line for the "Clean" and "Karaoke" display styles.
// Words highlight in the mood accent as they're sung; pending words stay muted.
// "Clean" adds a soft glow on sung words and a gentle fade-in; "Karaoke" is a
// flat, glow-free color fill (classic karaoke bar). Expo Go friendly.

import React from "react";
import { StyleSheet } from "react-native";
import Animated, { FadeIn, FadeOut } from "react-native-reanimated";

import { font, textGlow } from "@/constants/theme";
import type { WordPiece } from "./ParticleLine";

type Props = {
  /** the line, split into words with their sung state */
  words: WordPiece[];
  /** mood accent for sung words */
  accent: string;
  /** font size of the active line */
  size?: number;
  /** add a glow halo on sung words (Clean style); off for Karaoke */
  glow?: boolean;
};

export function PlainLine({ words, accent, size = 32, glow = true }: Props) {
  return (
    <Animated.View
      entering={FadeIn.duration(380)}
      exiting={FadeOut.duration(220)}
      style={styles.row}
    >
      {words.map((w, i) => (
        <Animated.Text
          key={i}
          style={[
            styles.word,
            { fontSize: size, lineHeight: size * 1.25 },
            w.sung
              ? [{ color: accent }, glow ? textGlow(accent) : null]
              : styles.pending,
          ]}
        >
          {w.text}
        </Animated.Text>
      ))}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "center",
    alignItems: "flex-end",
  },
  word: { fontFamily: font.bold, color: "#fff", marginHorizontal: 6, marginVertical: 3 },
  pending: { color: "rgba(226,232,240,0.55)" },
});
