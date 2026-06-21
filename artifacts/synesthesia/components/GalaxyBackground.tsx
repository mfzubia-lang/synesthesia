// Galaxy background — a living spiral galaxy. Layers, back to front:
//   1. deep-space base gradient (mood-tinted)
//   2. FAR layer (slow spin + beat "breathing"): nebula clouds + spiral arms
//      (a disk of stars on two logarithmic arms) + faint distant stars
//   3. NEAR layer (faster spin): brighter foreground stars → parallax depth
//   4. galactic core: flares on every beat (driven by `pulse`)
//   5. shooting stars: a streak fired across the sky on every downbeat
// Expo Go friendly (Reanimated + react-native-svg + expo-linear-gradient, no Skia).

import { LinearGradient } from "expo-linear-gradient";
import React, { useEffect, useMemo } from "react";
import { StyleSheet, useWindowDimensions, View } from "react-native";
import Animated, {
  Easing,
  useAnimatedReaction,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withTiming,
  type SharedValue,
} from "react-native-reanimated";
import Svg, { Defs, RadialGradient, Rect, Stop } from "react-native-svg";

type Props = {
  gradient: readonly [string, string, string];
  accent: string;
  /** 0..1 beat driver — core flare + galaxy breathing */
  pulse: SharedValue<number>;
  /** increments on every downbeat — fires a shooting star */
  downbeat: SharedValue<number>;
};

type Star = { x: number; y: number; r: number; base: number; dur: number; delay: number; tinted: boolean };
type Dot = { x: number; y: number; r: number; o: number; tinted: boolean };

function Twinkle({ s, accent }: { s: Star; accent: string }) {
  const o = useSharedValue(s.base);
  useEffect(() => {
    o.value = withDelay(s.delay, withRepeat(withTiming(1, { duration: s.dur }), -1, true));
  }, [o, s.delay, s.dur]);
  const st = useAnimatedStyle(() => ({ opacity: o.value }));
  return (
    <Animated.View
      style={[
        { position: "absolute", left: s.x, top: s.y, width: s.r, height: s.r, borderRadius: s.r / 2, backgroundColor: s.tinted ? accent : "#fff" },
        st,
      ]}
    />
  );
}

function makeStars(n: number, field: number, sizeMin: number, sizeMax: number, opMin: number): Star[] {
  const out: Star[] = [];
  for (let i = 0; i < n; i++) {
    out.push({
      x: Math.random() * field,
      y: Math.random() * field,
      r: sizeMin + Math.random() * (sizeMax - sizeMin),
      base: opMin + Math.random() * 0.4,
      dur: 1200 + Math.random() * 2600,
      delay: Math.random() * 2200,
      tinted: Math.random() < 0.25,
    });
  }
  return out;
}

// Two logarithmic spiral arms made of dots → the galaxy's disk.
function makeSpiral(field: number): Dot[] {
  const cx = field / 2;
  const cy = field / 2;
  const out: Dot[] = [];
  const perArm = 60;
  for (let arm = 0; arm < 2; arm++) {
    const phase = arm * Math.PI;
    for (let i = 0; i < perArm; i++) {
      const theta = i * 0.28;
      const r = 18 + 10 * theta; // open the arm outward
      const jitter = (Math.random() - 0.5) * 26;
      const a = theta + phase;
      const x = cx + (r + jitter) * Math.cos(a);
      const y = cy + (r + jitter) * Math.sin(a) * 0.62; // flatten → disk seen at a tilt
      const falloff = Math.max(0.12, 1 - i / perArm);
      out.push({
        x,
        y,
        r: 1 + Math.random() * 2.2,
        o: 0.15 + falloff * 0.55,
        tinted: Math.random() < 0.4,
      });
    }
  }
  return out;
}

export function GalaxyBackground({ gradient, accent, pulse, downbeat }: Props) {
  const { width, height } = useWindowDimensions();
  const field = Math.max(width, height) * 1.7;
  const offX = (width - field) / 2;
  const offY = (height - field) / 2;

  const farStars = useMemo(() => makeStars(34, field, 1, 2.2, 0.15), [field]);
  const nearStars = useMemo(() => makeStars(20, field, 1.8, 3.6, 0.35), [field]);
  const spiral = useMemo(() => makeSpiral(field), [field]);

  // Two spin speeds → parallax depth.
  const spinFar = useSharedValue(0);
  const spinNear = useSharedValue(0);
  useEffect(() => {
    spinFar.value = withRepeat(withTiming(1, { duration: 180000, easing: Easing.linear }), -1, false);
    spinNear.value = withRepeat(withTiming(1, { duration: 95000, easing: Easing.linear }), -1, false);
  }, [spinFar, spinNear]);

  // Far layer also breathes with the beat.
  const farStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${spinFar.value * 360}deg` }, { scale: 1 + pulse.value * 0.035 }],
  }));
  const nearStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${-spinNear.value * 360}deg` }, { scale: 1 + pulse.value * 0.02 }],
  }));

  const coreStyle = useAnimatedStyle(() => ({
    opacity: 0.32 + pulse.value * 0.5,
    transform: [{ scale: 0.82 + pulse.value * 0.75 }],
  }));
  const coreSize = Math.min(width, height) * 0.62;

  // Shooting stars — precomputed diagonal trajectories, cycled on each downbeat.
  const trajs = useMemo(() => {
    const list: { x0: number; y0: number; x1: number; y1: number; angle: number }[] = [];
    for (let i = 0; i < 5; i++) {
      const x0 = width * (0.1 + Math.random() * 0.8);
      const y0 = -40 - Math.random() * 60;
      const x1 = x0 - (120 + Math.random() * 160);
      const y1 = y0 + (260 + Math.random() * 260);
      const angle = (Math.atan2(y1 - y0, x1 - x0) * 180) / Math.PI;
      list.push({ x0, y0, x1, y1, angle });
    }
    return list;
  }, [width]);

  const meteorProg = useSharedValue(0);
  const meteorIdx = useSharedValue(0);
  useAnimatedReaction(
    () => downbeat.value,
    (cur, prev) => {
      if (prev === null || cur === prev) return;
      meteorIdx.value = Math.floor(cur) % trajs.length;
      meteorProg.value = 0;
      meteorProg.value = withTiming(1, { duration: 850, easing: Easing.in(Easing.quad) });
    },
    [trajs],
  );
  const meteorStyle = useAnimatedStyle(() => {
    const t = trajs[meteorIdx.value];
    if (!t) return { opacity: 0 };
    const p = meteorProg.value;
    const x = t.x0 + (t.x1 - t.x0) * p;
    const y = t.y0 + (t.y1 - t.y0) * p;
    const op = p === 0 ? 0 : p < 0.15 ? p / 0.15 : 1 - (p - 0.15) / 0.85;
    return { opacity: op, transform: [{ translateX: x }, { translateY: y }, { rotate: `${t.angle}deg` }] };
  });

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      {/* 1. deep-space base */}
      <LinearGradient colors={["#05060d", gradient[1], "#04040a"]} start={{ x: 0.2, y: 0 }} end={{ x: 0.8, y: 1 }} style={StyleSheet.absoluteFill} />

      {/* 2. FAR layer: nebula + spiral arms + distant stars */}
      <Animated.View style={[{ position: "absolute", width: field, height: field, left: offX, top: offY }, farStyle]}>
        <Svg width={field} height={field} style={StyleSheet.absoluteFill}>
          <Defs>
            <RadialGradient id="neb1" cx="42%" cy="46%" r="42%">
              <Stop offset="0" stopColor={accent} stopOpacity="0.5" />
              <Stop offset="1" stopColor={accent} stopOpacity="0" />
            </RadialGradient>
            <RadialGradient id="neb2" cx="60%" cy="56%" r="40%">
              <Stop offset="0" stopColor="#7c3aed" stopOpacity="0.4" />
              <Stop offset="1" stopColor="#7c3aed" stopOpacity="0" />
            </RadialGradient>
            <RadialGradient id="neb3" cx="52%" cy="40%" r="30%">
              <Stop offset="0" stopColor="#22d3ee" stopOpacity="0.22" />
              <Stop offset="1" stopColor="#22d3ee" stopOpacity="0" />
            </RadialGradient>
          </Defs>
          <Rect x="0" y="0" width={field} height={field} fill="url(#neb1)" />
          <Rect x="0" y="0" width={field} height={field} fill="url(#neb2)" />
          <Rect x="0" y="0" width={field} height={field} fill="url(#neb3)" />
        </Svg>
        {spiral.map((d, i) => (
          <View
            key={`sp${i}`}
            style={{ position: "absolute", left: d.x, top: d.y, width: d.r, height: d.r, borderRadius: d.r / 2, opacity: d.o, backgroundColor: d.tinted ? accent : "#fff" }}
          />
        ))}
        {farStars.map((s, i) => (
          <Twinkle key={`f${i}`} s={s} accent={accent} />
        ))}
      </Animated.View>

      {/* 3. NEAR layer: foreground stars (counter-rotating, parallax) */}
      <Animated.View style={[{ position: "absolute", width: field, height: field, left: offX, top: offY }, nearStyle]}>
        {nearStars.map((s, i) => (
          <Twinkle key={`n${i}`} s={s} accent={accent} />
        ))}
      </Animated.View>

      {/* 4. galactic core — beat-reactive flare */}
      <Animated.View style={[{ position: "absolute", left: width / 2 - coreSize / 2, top: height / 2 - coreSize / 2, width: coreSize, height: coreSize }, coreStyle]}>
        <Svg width={coreSize} height={coreSize}>
          <Defs>
            <RadialGradient id="core" cx="50%" cy="50%" r="50%">
              <Stop offset="0" stopColor="#ffffff" stopOpacity="0.9" />
              <Stop offset="0.25" stopColor={accent} stopOpacity="0.55" />
              <Stop offset="1" stopColor={accent} stopOpacity="0" />
            </RadialGradient>
          </Defs>
          <Rect x="0" y="0" width={coreSize} height={coreSize} fill="url(#core)" />
        </Svg>
      </Animated.View>

      {/* 5. shooting star — fired on each downbeat */}
      <Animated.View style={[styles.meteor, meteorStyle]}>
        <LinearGradient colors={["rgba(255,255,255,0)", "#ffffff"]} start={{ x: 0, y: 0.5 }} end={{ x: 1, y: 0.5 }} style={styles.meteorStreak} />
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  meteor: { position: "absolute", left: 0, top: 0, width: 110, height: 2 },
  meteorStreak: { width: 110, height: 2, borderRadius: 2 },
});
