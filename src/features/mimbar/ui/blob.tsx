import { useEffect, useRef } from 'react'
import { Animated, Easing } from 'react-native'
import Svg, { Circle, Ellipse, G, Path, Rect } from 'react-native-svg'

export type Mood = 'happy' | 'talk' | 'wow' | 'sad' | 'sleep'
/** Same hats as the 3D stage (server/src/look.ts HATS). The crown is separate: only winners wear it. */
export type HatKind = 'none' | 'party' | 'beret' | 'headphones' | 'bow' | 'shades' | 'chef' | 'cap'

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
  hat = 'none',
}: {
  color: string
  size?: number
  mood?: Mood
  mic?: boolean
  crown?: boolean
  bounce?: boolean
  hat?: HatKind | string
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
  // Tall hats poke above the head: grow the canvas upwards so the body stays the same size.
  const top = !crown && (hat === 'party' || hat === 'chef') ? 16 : 0
  return (
    <Animated.View style={{ width: size, height: size * (1 + top / 100), transform: [{ translateY }, { scaleY }] }}>
      <Svg width={size} height={size * (1 + top / 100)} viewBox={`0 ${-top} 100 ${100 + top}`}>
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
        {!crown && hat !== 'none' ? <HatSvg kind={hat} /> : null}
        {crown && (hat === 'shades' || hat === 'headphones') ? <HatSvg kind={hat} /> : null}
        {crown && <Path d="M34 14 L40 2 L50 10 L60 2 L66 14 Z" fill="#FFC93C" stroke="#E0A20E" strokeWidth="2" strokeLinejoin="round" />}
      </Svg>
    </Animated.View>
  )
}

function HatSvg({ kind }: { kind: string }) {
  switch (kind) {
    case 'party':
      return (
        <G>
          <Path d="M44 16 L56 -12 L66 16 Z" fill="#FF5C8A" />
          <Path d="M48 8 L63 8 M51 0 L60 0" stroke="#FFC93C" strokeWidth="3" strokeLinecap="round" />
          <Circle cx="56" cy="-12" r="4" fill="#fff" />
        </G>
      )
    case 'beret':
      return (
        <G>
          <Ellipse cx="44" cy="15" rx="26" ry="8" fill="#E11D48" />
          <Rect x="42" y="4" width="3" height="5" rx="1.5" fill="#E11D48" />
        </G>
      )
    case 'headphones':
      return (
        <G>
          <Path d="M14 52 C14 14 86 14 86 52" stroke="#2D2150" strokeWidth="6" fill="none" strokeLinecap="round" />
          <Rect x="6" y="44" width="12" height="22" rx="6" fill="#FF5C8A" />
          <Rect x="82" y="44" width="12" height="22" rx="6" fill="#FF5C8A" />
        </G>
      )
    case 'bow':
      return (
        <G>
          <Path d="M64 16 L52 8 L54 24 Z" fill="#F472B6" />
          <Path d="M64 16 L76 8 L74 24 Z" fill="#F472B6" />
          <Circle cx="64" cy="16" r="4" fill="#DB2777" />
        </G>
      )
    case 'shades':
      return (
        <G>
          <Rect x="24" y="40" width="22" height="13" rx="4" fill="#2D2150" />
          <Rect x="54" y="40" width="22" height="13" rx="4" fill="#2D2150" />
          <Rect x="45" y="43" width="10" height="3" fill="#2D2150" />
        </G>
      )
    case 'chef':
      return (
        <G>
          {/* Outlined, so the white hat still reads on white cards. */}
          <Circle cx="38" cy="2" r="9" fill="#fff" stroke="#C9C2DE" strokeWidth="2" />
          <Circle cx="62" cy="2" r="9" fill="#fff" stroke="#C9C2DE" strokeWidth="2" />
          <Circle cx="50" cy="-3" r="10" fill="#fff" stroke="#C9C2DE" strokeWidth="2" />
          <Rect x="34" y="6" width="32" height="12" rx="3" fill="#fff" stroke="#C9C2DE" strokeWidth="2" />
        </G>
      )
    case 'cap':
      return (
        <G>
          <Path d="M24 22 C26 4 74 4 76 22 Z" fill="#38BDF8" />
          <Path d="M50 22 L86 22 C86 27 70 28 50 25 Z" fill="#0EA5E9" />
        </G>
      )
    default:
      return null
  }
}
