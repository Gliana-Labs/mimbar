import { useEffect, useRef } from 'react'
import { Animated, Easing } from 'react-native'
import Svg, { Circle, Ellipse, G, Path, Rect } from 'react-native-svg'

export type Mood = 'happy' | 'talk' | 'wow' | 'sad' | 'sleep'

/**
 * The Mimbar blob: a round little debater with big eyes and pink cheeks. Same character as the 3D stage, drawn in
 * SVG for avatars, cards and empty states. `bounce` makes it breathe like an idle game character.
 */
export function Blob({
  color,
  size = 72,
  mood = 'happy',
  mic = false,
  crown = false,
  bounce = true,
}: {
  color: string
  size?: number
  mood?: Mood
  mic?: boolean
  crown?: boolean
  bounce?: boolean
}) {
  const t = useRef(new Animated.Value(0)).current
  useEffect(() => {
    if (!bounce) return
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(t, { toValue: 1, duration: 900, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
        Animated.timing(t, { toValue: 0, duration: 900, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      ]),
    )
    loop.start()
    return () => loop.stop()
  }, [bounce, t])
  const translateY = t.interpolate({ inputRange: [0, 1], outputRange: [0, -size * 0.05] })
  const scaleY = t.interpolate({ inputRange: [0, 1], outputRange: [1, 1.03] })

  const eyeY = mood === 'sleep' ? 50 : 46
  return (
    <Animated.View style={{ width: size, height: size, transform: [{ translateY }, { scaleY }] }}>
      <Svg width={size} height={size} viewBox="0 0 100 100">
        <Ellipse cx="50" cy="94" rx="28" ry="4" fill="#000" opacity={0.08} />
        <Path d="M50 12 C76 12 90 32 90 58 C90 82 72 92 50 92 C28 92 10 82 10 58 C10 32 24 12 50 12 Z" fill={color} />
        <Path d="M30 24 C38 18 48 17 56 18" stroke="#fff" strokeWidth="5" strokeLinecap="round" opacity={0.45} fill="none" />
        {mood === 'sleep' ? (
          <G stroke="#2D2150" strokeWidth="4" strokeLinecap="round" fill="none">
            <Path d="M30 50 Q36 54 42 50" />
            <Path d="M58 50 Q64 54 70 50" />
          </G>
        ) : (
          <G>
            <Ellipse cx="36" cy={eyeY} rx={mood === 'wow' ? 8 : 7} ry={mood === 'wow' ? 10 : 9} fill="#2D2150" />
            <Ellipse cx="64" cy={eyeY} rx={mood === 'wow' ? 8 : 7} ry={mood === 'wow' ? 10 : 9} fill="#2D2150" />
            <Circle cx="38.5" cy={eyeY - 3} r="2.6" fill="#fff" />
            <Circle cx="66.5" cy={eyeY - 3} r="2.6" fill="#fff" />
          </G>
        )}
        <Ellipse cx="25" cy="60" rx="7" ry="4.5" fill="#FF7BA5" opacity={0.55} />
        <Ellipse cx="75" cy="60" rx="7" ry="4.5" fill="#FF7BA5" opacity={0.55} />
        {mood === 'happy' && <Path d="M42 62 Q50 70 58 62" stroke="#2D2150" strokeWidth="4" strokeLinecap="round" fill="none" />}
        {mood === 'talk' && <Ellipse cx="50" cy="65" rx="7" ry="6" fill="#2D2150" />}
        {mood === 'wow' && <Circle cx="50" cy="66" r="5" fill="#2D2150" />}
        {mood === 'sad' && <Path d="M42 68 Q50 61 58 68" stroke="#2D2150" strokeWidth="4" strokeLinecap="round" fill="none" />}
        {mood === 'sleep' && <Path d="M45 64 Q50 66 55 64" stroke="#2D2150" strokeWidth="3" strokeLinecap="round" fill="none" />}
        {mic && (
          <G>
            <Rect x="74" y="66" width="6" height="18" rx="3" fill="#5B4F7E" />
            <Circle cx="77" cy="64" r="7" fill="#2D2150" />
          </G>
        )}
        {crown && <Path d="M34 14 L40 2 L50 10 L60 2 L66 14 Z" fill="#FFC93C" stroke="#E0A20E" strokeWidth="2" strokeLinejoin="round" />}
      </Svg>
    </Animated.View>
  )
}
