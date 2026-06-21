// Particle lyrics — each glyph is a particle. When a line becomes active its
// characters fly in from scattered points in space and coalesce into the words
// (compose); when the line leaves, they scatter back into the void (decompose).
// The parent remounts this with a key per line, so Reanimated's entering/exiting
// layout animations fire the assemble/scatter automatically. Expo Go friendly.

import React, { useMemo } from "react";
import { StyleSheet, View } from "react-native";
import Animated, {
  Easing,
  withDelay,
  withTiming,
} from "react-native-reanimated";

import { font, textGlow } from "@/constants/theme";

export type WordPiece = { text: string; sung: boolean };

type Props = {
  /** the line, split into words with their sung state */
  words: WordPiece[];
  /** mood accent for sung words + glow */
  accent: string;
  /** font size of the active line */
  size?: number;
};

const SCATTER = 150; // px reach a particle flies in from / out to
const STAGGER = 22; // ms between consecutive glyphs

// Assemble: glyph starts scattered + tiny + invisible, then springs into place.
function makeEntering(dx: number, dy: number, delay: number) {
  return () => {
    "worklet";
    return {
      initialValues: {
        opacity: 0,
        transform: [{ translateX: dx }, { translateY: dy }, { scale: 0.2 }],
      },
      animations: {
        opacity: withDelay(delay, withTiming(1, { duration: 420 })),
        transform: [
          { translateX: withDelay(delay, withTiming(0, { duration: 680, easing: Easing.out(Easing.cubic) })) },
          { translateY: withDelay(delay, withTiming(0, { duration: 680, easing: Easing.out(Easing.cubic) })) },
          { scale: withDelay(delay, withTiming(1, { duration: 680, easing: Easing.out(Easing.back(1.5)) })) },
        ],
      },
    };
  };
}

// Decompose: glyph flies outward and shrinks away.
function makeExiting(dx: number, dy: number, delay: number) {
  return () => {
    "worklet";
    return {
      initialValues: {
        opacity: 1,
        transform: [{ translateX: 0 }, { translateY: 0 }, { scale: 1 }],
      },
      animations: {
        opacity: withDelay(delay, withTiming(0, { duration: 380 })),
        transform: [
          { translateX: withDelay(delay, withTiming(dx, { duration: 460, easing: Easing.in(Easing.cubic) })) },
          { translateY: withDelay(delay, withTiming(dy, { duration: 460, easing: Easing.in(Easing.cubic) })) },
          { scale: withDelay(delay, withTiming(0.2, { duration: 460 })) },
        ],
      },
    };
  };
}

export function ParticleLine({ words, accent, size = 30 }: Props) {
  // Stardust: accent dots that converge onto the line as it forms (enter from
  // the void) and scatter when it leaves. Behind the glyphs.
  const dots = useMemo(() => {
    const n = 14;
    return Array.from({ length: n }, () => {
      const ang = Math.random() * Math.PI * 2;
      const reach = SCATTER * (0.6 + Math.random() * 0.6);
      return {
        left: 20 + Math.random() * 280,
        top: 12 + Math.random() * 100,
        size: 2 + Math.random() * 3,
        dx: Math.cos(ang) * reach,
        dy: Math.sin(ang) * reach,
        delay: Math.floor(Math.random() * 220),
      };
    });
  }, [words]);

  // Precompute a stable scatter vector per glyph (origin in the void) + stagger.
  const glyphs = useMemo(() => {
    let gi = 0;
    return words.map((w) =>
      [...w.text].map((ch) => {
        const ang = Math.random() * Math.PI * 2;
        const reach = SCATTER * (0.5 + Math.random() * 0.5);
        const v = {
          ch,
          sung: w.sung,
          dx: Math.cos(ang) * reach,
          dy: Math.sin(ang) * reach,
          ex: Math.cos(ang + 0.6) * reach, // exit a touch rotated
          ey: Math.sin(ang + 0.6) * reach,
          delay: gi * STAGGER,
        };
        gi += 1;
        return v;
      }),
    );
  }, [words]);

  return (
    <View style={styles.wrap}>
      <View pointerEvents="none" style={styles.dotLayer}>
        {dots.map((d, i) => (
          <Animated.View
            key={i}
            entering={makeEntering(d.dx, d.dy, d.delay)}
            exiting={makeExiting(d.dx, d.dy, d.delay)}
            style={{
              position: "absolute",
              left: d.left,
              top: d.top,
              width: d.size,
              height: d.size,
              borderRadius: d.size / 2,
              backgroundColor: accent,
              opacity: 0.7,
            }}
          />
        ))}
      </View>
      <View style={styles.row}>
        {glyphs.map((word, wi) => (
        <View key={wi} style={styles.word}>
          {word.map((g, ci) => (
            <Animated.Text
              key={ci}
              entering={makeEntering(g.dx, g.dy, g.delay)}
              exiting={makeExiting(g.ex, g.ey, g.delay)}
              style={[
                styles.char,
                { fontSize: size, lineHeight: size * 1.25 },
                g.sung ? [{ color: accent }, textGlow(accent)] : styles.pending,
              ]}
            >
              {g.ch}
            </Animated.Text>
          ))}
        </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: "center", justifyContent: "center" },
  dotLayer: {
    position: "absolute",
    width: 320,
    height: 130,
    left: "50%",
    top: "50%",
    marginLeft: -160,
    marginTop: -65,
  },
  row: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "center",
    alignItems: "flex-end",
  },
  word: { flexDirection: "row", marginHorizontal: 7, marginVertical: 3 },
  char: { fontFamily: font.bold, color: "#fff" },
  pending: { color: "rgba(226,232,240,0.92)" },
});
