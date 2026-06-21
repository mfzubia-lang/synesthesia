// Design tokens — single source of truth for spacing, radii, typography, shadow
// and motion. Created to kill the inconsistencies the UI grew (radii 10/12/14,
// ad-hoc spacing) and, importantly, to actually *use* the Inter fonts that
// `app/_layout.tsx` loads but the styles never referenced (text was silently
// falling back to the system font).

import { Platform, type TextStyle, type ViewStyle } from "react-native";

// 4-pt spacing scale.
export const spacing = {
  1: 4,
  2: 8,
  3: 12,
  4: 16,
  5: 20,
  6: 24,
  8: 32,
} as const;

// One radius language. `pill` for chips/round buttons, `md`/`lg` for cards.
export const radius = {
  md: 16,
  lg: 20,
  pill: 999,
} as const;

// Inter family names — these are the exact faces loaded in app/_layout.tsx.
// Use `font.bold` as a `fontFamily` instead of `fontWeight: "700"` so the
// loaded Inter face is rendered (RN does not synthesize weight from family).
export const font = {
  regular: "Inter_400Regular",
  medium: "Inter_500Medium",
  semibold: "Inter_600SemiBold",
  bold: "Inter_700Bold",
} as const;

// Motion durations (ms). `bg` matches the existing background fade so the
// gradient transition stays consistent with what the app already did.
export const duration = {
  bg: 400,
  press: 120,
  beat: 90,
} as const;

// Reusable soft shadow (mirrors the preset already in components/ErrorFallback.tsx,
// promoted here so buttons/cards share one depth language across iOS + Android).
export const shadow = {
  soft: {
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.3,
    shadowRadius: 12,
    elevation: 6,
  } satisfies ViewStyle,
  // A colored glow — pass the accent color in at the call site:
  //   { ...shadow.glow, shadowColor: colors.accent }
  glow: {
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.6,
    shadowRadius: 16,
    elevation: 8,
  } satisfies ViewStyle,
} as const;

// Base palette constants that are not mood-derived (the dark canvas + neutrals).
export const ink = {
  bg: "#0b0b12",
  textHi: "#ffffff",
  textMid: "#cbd5e1", // slate-300 — readable secondary (was #9ca3af)
  textLow: "#94a3b8", // slate-400 — pending lyrics (was a too-dark #6b7280)
  textFaint: "#64748b", // slate-500 — past lyrics (was an invisible #374151)
  surface: "rgba(255,255,255,0.06)",
  surfaceStrong: "rgba(255,255,255,0.12)",
  border: "rgba(255,255,255,0.10)",
  danger: "#f87171",
} as const;

// Monospace face for the tabular clock readout.
export const monoFont = Platform.select({
  ios: "Menlo",
  android: "monospace",
  default: "monospace",
}) as string;

// A focused glow for active lyric text (accent color applied at call site).
export function textGlow(color: string): TextStyle {
  return {
    textShadowColor: color,
    textShadowOffset: { width: 0, height: 0 },
    textShadowRadius: 18,
  };
}
