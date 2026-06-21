// Reusable pressable with real touch feedback (scale + dim on press) and crisp
// vector icons instead of emojis. Two variants: a prominent `primary` (the
// transport play button) and a `ghost` chip for the secondary controls. The
// `active` state tints with the song's mood accent so toggles read clearly
// (the old smallBtnOn was nearly invisible).

import { Ionicons } from "@expo/vector-icons";
import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { font, radius, shadow } from "@/constants/theme";

type IconName = React.ComponentProps<typeof Ionicons>["name"];

type Props = {
  icon: IconName;
  onPress: () => void;
  accent: string;
  variant?: "primary" | "ghost";
  active?: boolean;
  disabled?: boolean;
  label?: string;
  accessibilityLabel?: string;
};

export function IconButton({
  icon,
  onPress,
  accent,
  variant = "ghost",
  active = false,
  disabled = false,
  label,
  accessibilityLabel,
}: Props) {
  const primary = variant === "primary";
  const fg = primary ? "#fff" : active ? accent : "#e5e7eb";

  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityState={{ disabled, selected: active }}
      accessibilityLabel={accessibilityLabel ?? label ?? icon}
      style={({ pressed }) => [
        styles.base,
        primary ? styles.primary : styles.ghost,
        active && !primary && {
          backgroundColor: "rgba(255,255,255,0.16)",
          borderColor: accent,
        },
        primary && { backgroundColor: accent, ...shadow.soft, shadowColor: accent },
        {
          opacity: disabled ? 0.4 : pressed ? 0.85 : 1,
          transform: [{ scale: pressed ? 0.96 : 1 }],
        },
      ]}
    >
      <View style={styles.row}>
        <Ionicons name={icon} size={primary ? 22 : 20} color={fg} />
        {label ? <Text style={[styles.label, { color: fg }]}>{label}</Text> : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.pill,
  },
  row: { flexDirection: "row", alignItems: "center", gap: 8 },
  primary: {
    flex: 1,
    paddingVertical: 16,
    paddingHorizontal: 20,
  },
  ghost: {
    width: 52,
    height: 52,
    backgroundColor: "rgba(255,255,255,0.06)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.10)",
  },
  label: { fontFamily: font.bold, fontSize: 17 },
});
