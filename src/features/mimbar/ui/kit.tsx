import * as Haptics from 'expo-haptics'
import { useState, type ReactNode } from 'react'
import { ActivityIndicator, Animated, Pressable, StyleSheet, Text, View, type StyleProp, type TextStyle, type ViewStyle } from 'react-native'
import { c, f } from './theme'

/**
 * Game-style building blocks. Buttons sit on a darker "ledge" and sink into it when pressed (with a haptic tick),
 * cards are thick and rounded, chips are candy pills.
 */
export function GameButton({
  label,
  onPress,
  color = c.host,
  deep = c.hostDeep,
  textColor = '#fff',
  busy,
  disabled,
  small,
  icon,
  style,
}: {
  label: string
  onPress: () => void
  color?: string
  deep?: string
  textColor?: string
  busy?: boolean
  disabled?: boolean
  small?: boolean
  icon?: ReactNode
  style?: StyleProp<ViewStyle>
}) {
  const [press] = useState(() => new Animated.Value(0))
  const off = disabled || busy
  const ledge = small ? 4 : 6
  const to = (v: number) => Animated.spring(press, { toValue: v, useNativeDriver: true, speed: 40, bounciness: 6 }).start()
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !!off, busy: !!busy }}
      onPressIn={() => !off && to(1)}
      onPressOut={() => to(0)}
      onPress={() => {
        if (off) return
        void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)
        onPress()
      }}
      style={[{ opacity: off ? 0.5 : 1 }, style]}
    >
      <View style={{ borderRadius: small ? 16 : 22, backgroundColor: deep, paddingBottom: ledge }}>
        <Animated.View
          style={[
            s.btn,
            small && s.btnSmall,
            { backgroundColor: color, transform: [{ translateY: press.interpolate({ inputRange: [0, 1], outputRange: [0, ledge] }) }] },
          ]}
        >
          {busy ? (
            <ActivityIndicator color={textColor} />
          ) : (
            <>
              {icon}
              <Text style={[s.btnText, small && { fontSize: 15 }, { color: textColor }]}>{label}</Text>
            </>
          )}
        </Animated.View>
      </View>
    </Pressable>
  )
}

export function Card({ children, style, tint }: { children: ReactNode; style?: StyleProp<ViewStyle>; tint?: string }) {
  return <View style={[s.card, tint ? { borderColor: tint } : null, style]}>{children}</View>
}

export function Chip({ label, color = c.ink2, bg = c.line, style }: { label: string; color?: string; bg?: string; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[s.chip, { backgroundColor: bg }, style]}>
      <Text style={[s.chipText, { color }]}>{label}</Text>
    </View>
  )
}

export function Title({ children, style }: { children: ReactNode; style?: StyleProp<TextStyle> }) {
  return <Text style={[s.title, style]}>{children}</Text>
}
export function H2({ children, style, numberOfLines }: { children: ReactNode; style?: StyleProp<TextStyle>; numberOfLines?: number }) {
  return (
    <Text style={[s.h2, style]} numberOfLines={numberOfLines}>
      {children}
    </Text>
  )
}
export function Body({ children, style, numberOfLines }: { children: ReactNode; style?: StyleProp<TextStyle>; numberOfLines?: number }) {
  return (
    <Text style={[s.body, style]} numberOfLines={numberOfLines}>
      {children}
    </Text>
  )
}
export function Small({ children, style, numberOfLines }: { children: ReactNode; style?: StyleProp<TextStyle>; numberOfLines?: number }) {
  return (
    <Text style={[s.small, style]} numberOfLines={numberOfLines}>
      {children}
    </Text>
  )
}
export function Label({ children }: { children: ReactNode }) {
  return <Text style={s.label}>{children}</Text>
}

/** PRO vs CONTRA split, as a chunky two-colour bar. */
export function SplitBar({ pro, contra, height = 12 }: { pro: number; contra: number; height?: number }) {
  const total = pro + contra
  const p = total ? pro / total : 0.5
  return (
    <View style={{ flexDirection: 'row', height, borderRadius: height, overflow: 'hidden', backgroundColor: c.line }}>
      <View style={{ flex: Math.max(p, 0.0001), backgroundColor: c.pro }} />
      <View style={{ flex: Math.max(1 - p, 0.0001), backgroundColor: c.contra }} />
    </View>
  )
}

export const s = StyleSheet.create({
  btn: { minHeight: 54, borderRadius: 22, paddingHorizontal: 22, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 8 },
  btnSmall: { minHeight: 40, borderRadius: 16, paddingHorizontal: 14 },
  btnText: { fontFamily: f.black, fontSize: 18, letterSpacing: 0.3 },
  card: { backgroundColor: c.card, borderRadius: 26, borderWidth: 3, borderColor: c.line, padding: 16 },
  chip: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4, alignSelf: 'flex-start' },
  chipText: { fontFamily: f.bold, fontSize: 12, letterSpacing: 0.4 },
  title: { fontFamily: f.black, fontSize: 32, color: c.ink, letterSpacing: -0.5 },
  h2: { fontFamily: f.bold, fontSize: 20, color: c.ink, lineHeight: 26 },
  body: { fontFamily: f.regular, fontSize: 16, color: c.ink, lineHeight: 23 },
  small: { fontFamily: f.medium, fontSize: 13, color: c.muted, lineHeight: 18 },
  label: { fontFamily: f.bold, fontSize: 12, color: c.muted, letterSpacing: 1.4, textTransform: 'uppercase', marginBottom: 8 },
  input: {
    backgroundColor: '#fff',
    borderWidth: 3,
    borderColor: c.line,
    borderRadius: 20,
    color: c.ink,
    paddingHorizontal: 16,
    paddingVertical: 12,
    fontSize: 16,
    fontFamily: f.medium,
  },
})
