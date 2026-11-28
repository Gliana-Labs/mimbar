import { useEffect, useId, useState } from 'react'
import { Animated, Easing } from 'react-native'
import Svg, { Circle, Defs, Ellipse, G, LinearGradient, Path, RadialGradient, Rect, Stop, Text as SvgText } from 'react-native-svg'

export type Mood = 'happy' | 'talk' | 'wow' | 'sad' | 'sleep'
/** Same hats as the 3D stage (server/src/look.ts HATS). The crown is separate: only winners wear it. */
export type HatKind = 'none' | 'party' | 'beret' | 'headphones' | 'bow' | 'shades' | 'chef' | 'cap' | 'halo' | 'tiara'
/** Shop items (server/src/look.ts SHOP), drawn here and on the 3D stage. */
export type SkinKind = 'none' | 'glitter' | 'rainbow' | 'galaxy' | 'gold'
export type EyesKind = 'none' | 'sparkle' | 'heart' | 'star' | 'anime'
export type EffectKind = 'none' | 'sparkles' | 'hearts' | 'notes' | 'raincloud'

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
  skin = 'none',
  eyes = 'none',
  effect = 'none',
}: {
  color: string
  size?: number
  mood?: Mood
  mic?: boolean
  crown?: boolean
  bounce?: boolean
  hat?: HatKind | string
  skin?: SkinKind | string
  eyes?: EyesKind | string
  effect?: EffectKind | string
}) {
  // Gradient ids must be unique per blob on a screen; useId has colons, which url(#…) does not accept.
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '')
  const [t] = useState(() => new Animated.Value(0))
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
  const top = effect === 'raincloud' ? 30 : (!crown && (hat === 'party' || hat === 'chef')) || hat === 'halo' ? 16 : 0
  const fill = skin === 'rainbow' || skin === 'galaxy' || skin === 'gold' ? `url(#skin${uid})` : color
  const fancyEyes = mood !== 'sleep' && eyes !== 'none'
  return (
    <Animated.View style={{ width: size, height: size * (1 + top / 100), transform: [{ translateY }, { scaleY }] }}>
      <Svg width={size} height={size * (1 + top / 100)} viewBox={`0 ${-top} 100 ${100 + top}`}>
        <Ellipse cx="50" cy="94" rx="28" ry="4" fill="#000" opacity={0.08} />
        <SkinDefs id={`skin${uid}`} skin={skin} />
        {effect === 'raincloud' ? <RainCloud /> : null}
        <Path d="M50 12 C76 12 90 32 90 58 C90 82 72 92 50 92 C28 92 10 82 10 58 C10 32 24 12 50 12 Z" fill={fill} />
        {skin === 'glitter' || skin === 'galaxy' ? <Glitter dense={skin === 'galaxy'} /> : null}
        {skin === 'gold' ? <GoldShine /> : null}
        <Path d="M30 24 C38 18 48 17 56 18" stroke="#fff" strokeWidth="5" strokeLinecap="round" opacity={0.45} fill="none" />
        {mood === 'sleep' ? (
          <G stroke="#2D2150" strokeWidth="4" strokeLinecap="round" fill="none">
            <Path d="M30 50 Q36 54 42 50" />
            <Path d="M58 50 Q64 54 70 50" />
          </G>
        ) : fancyEyes ? (
          <FancyEyes kind={eyes} y={eyeY} />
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
        {crown && (hat === 'shades' || hat === 'headphones' || hat === 'halo') ? <HatSvg kind={hat} /> : null}
        {effect !== 'none' && effect !== 'raincloud' ? <EffectSvg kind={effect} /> : null}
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
    case 'halo':
      return <Ellipse cx="50" cy="-4" rx="20" ry="5" fill="none" stroke="#FFD54A" strokeWidth="4" />
    case 'tiara':
      return (
        <G>
          <Path d="M32 16 L36 6 L42 13 L50 2 L58 13 L64 6 L68 16 Z" fill="#FFD54A" stroke="#E0A20E" strokeWidth="1.5" strokeLinejoin="round" />
          <Circle cx="50" cy="11" r="3" fill="#F472B6" />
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

function SkinDefs({ id, skin }: { id: string; skin: string }) {
  if (skin === 'rainbow')
    return (
      <Defs>
        <LinearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          {['#FF5C8A', '#FB923C', '#FFC93C', '#34D399', '#38BDF8', '#8B5CF6'].map((c, i) => (
            <Stop key={c} offset={i / 5} stopColor={c} />
          ))}
        </LinearGradient>
      </Defs>
    )
  if (skin === 'galaxy')
    return (
      <Defs>
        <RadialGradient id={id} cx="0.38" cy="0.35" r="0.75">
          <Stop offset="0" stopColor="#7C3AED" />
          <Stop offset="0.55" stopColor="#3B1C7A" />
          <Stop offset="1" stopColor="#130A33" />
        </RadialGradient>
      </Defs>
    )
  // Gold reads as metal only with contrast: dark bronze bands between bright bands (plus the glints in GoldShine).
  if (skin === 'gold')
    return (
      <Defs>
        <LinearGradient id={id} x1="0.1" y1="0" x2="0.9" y2="1">
          <Stop offset="0" stopColor="#FFF6C2" />
          <Stop offset="0.16" stopColor="#FFD54A" />
          <Stop offset="0.34" stopColor="#9A6A00" />
          <Stop offset="0.5" stopColor="#FFE680" />
          <Stop offset="0.66" stopColor="#C68E00" />
          <Stop offset="0.82" stopColor="#7A5200" />
          <Stop offset="1" stopColor="#E8B520" />
        </LinearGradient>
      </Defs>
    )
  return null
}

// Fixed sparkle dots (no randomness, so a blob looks the same on every render).
const DOTS = [
  [28, 30, 1.6], [44, 22, 1.2], [62, 28, 1.8], [74, 40, 1.2], [20, 50, 1.4], [80, 58, 1.6], [30, 74, 1.2], [46, 82, 1.6],
  [66, 76, 1.3], [56, 40, 1], [36, 40, 1], [70, 66, 1], [24, 64, 1], [52, 70, 1.1], [40, 58, 0.9], [60, 54, 0.9],
] as const
function Glitter({ dense }: { dense: boolean }) {
  return (
    <G>
      {DOTS.map(([x, y, r], i) => (
        <Circle key={i} cx={x} cy={y} r={r * (dense ? 0.8 : 1)} fill={dense ? (i % 5 ? '#FFFFFF' : '#FFD6F5') : ['#FFFFFF', '#FFF6C8', '#E9F7FF'][i % 3]} opacity={dense ? 0.9 : 0.8} />
      ))}
    </G>
  )
}

const star = (cx: number, cy: number, r: number, pts = 5) =>
  Array.from({ length: pts * 2 }, (_, i) => {
    const rr = i % 2 ? r * 0.45 : r
    const a = (i / (pts * 2)) * Math.PI * 2 - Math.PI / 2
    return `${i ? 'L' : 'M'}${(cx + Math.cos(a) * rr).toFixed(1)} ${(cy + Math.sin(a) * rr).toFixed(1)}`
  }).join(' ') + ' Z'
const heart = (cx: number, cy: number, s: number) =>
  `M${cx} ${cy + s * 0.9} C${cx - s * 1.3} ${cy} ${cx - s * 0.7} ${cy - s} ${cx} ${cy - s * 0.35} C${cx + s * 0.7} ${cy - s} ${cx + s * 1.3} ${cy} ${cx} ${cy + s * 0.9} Z`

function FancyEyes({ kind, y }: { kind: string; y: number }) {
  if (kind === 'heart')
    return (
      <G>
        <Path d={heart(36, y, 8)} fill="#F43F5E" />
        <Path d={heart(64, y, 8)} fill="#F43F5E" />
      </G>
    )
  if (kind === 'star')
    return (
      <G>
        <Path d={star(36, y, 9)} fill="#FFC93C" stroke="#2D2150" strokeWidth="2" strokeLinejoin="round" />
        <Path d={star(64, y, 9)} fill="#FFC93C" stroke="#2D2150" strokeWidth="2" strokeLinejoin="round" />
      </G>
    )
  const big = kind === 'anime'
  return (
    <G>
      {[36, 64].map((x) => (
        <G key={x}>
          <Ellipse cx={x} cy={y} rx={big ? 9 : 7} ry={big ? 11 : 9} fill="#2D2150" />
          {big ? <Ellipse cx={x} cy={y + 3} rx="6" ry="6" fill="#6D28D9" /> : null}
          <Circle cx={x + 2.5} cy={y - 3.5} r={big ? 3.4 : 2.6} fill="#fff" />
          <Circle cx={x - 3} cy={y + 3} r="1.5" fill="#fff" />
          {kind === 'sparkle' ? <Path d={star(x + 4, y - 7, 3.2, 4)} fill="#fff" /> : null}
        </G>
      ))}
    </G>
  )
}

function EffectSvg({ kind }: { kind: string }) {
  if (kind === 'sparkles')
    return (
      <G>
        <Path d={star(10, 30, 5, 4)} fill="#FFE27A" />
        <Path d={star(90, 24, 4, 4)} fill="#FFFFFF" stroke="#FFC93C" strokeWidth="0.8" />
        <Path d={star(92, 72, 5, 4)} fill="#FFB3DA" />
        <Path d={star(6, 70, 3.5, 4)} fill="#FFFFFF" stroke="#FFC93C" strokeWidth="0.8" />
      </G>
    )
  if (kind === 'hearts')
    return (
      <G>
        <Path d={heart(88, 20, 5)} fill="#FF5C8A" />
        <Path d={heart(10, 34, 4)} fill="#FF7BA5" />
        <Path d={heart(94, 50, 3.5)} fill="#FF5C8A" opacity={0.8} />
      </G>
    )
  if (kind === 'notes')
    return (
      <G>
        <SvgText x="84" y="26" fontSize="16" fontWeight="bold" fill="#FF5C8A" stroke="#fff" strokeWidth="0.8">
          ♪
        </SvgText>
        <SvgText x="2" y="40" fontSize="13" fontWeight="bold" fill="#8B5CF6" stroke="#fff" strokeWidth="0.8">
          ♫
        </SvgText>
      </G>
    )
  return null
}

function RainCloud() {
  return (
    <G>
      <Circle cx="40" cy="-18" r="9" fill="#9CA3AF" />
      <Circle cx="52" cy="-22" r="11" fill="#9CA3AF" />
      <Circle cx="63" cy="-17" r="8" fill="#9CA3AF" />
      <Rect x="34" y="-18" width="34" height="9" rx="4.5" fill="#9CA3AF" />
      {[38, 48, 58, 66].map((x, i) => (
        <Path key={x} d={`M${x} ${-4 + (i % 2) * 4} l-2 6`} stroke="#38BDF8" strokeWidth="2.4" strokeLinecap="round" />
      ))}
    </G>
  )
}

/** Metal glints for the gold skin: a hard white streak, a darker rim and two twinkles. */
function GoldShine() {
  return (
    <G>
      <Path d="M50 12 C76 12 90 32 90 58 C90 82 72 92 50 92 C28 92 10 82 10 58 C10 32 24 12 50 12 Z" fill="none" stroke="#6B4600" strokeWidth="2.5" opacity={0.6} />
      <Path d="M24 40 C26 28 36 19 48 17" stroke="#FFFFFF" strokeWidth="6" strokeLinecap="round" fill="none" opacity={0.85} />
      <Path d="M70 78 C78 72 83 64 84 56" stroke="#FFF6C2" strokeWidth="3" strokeLinecap="round" fill="none" opacity={0.7} />
      <Path d={star(74, 26, 5, 4)} fill="#FFFFFF" />
      <Path d={star(20, 66, 3.5, 4)} fill="#FFFFFF" opacity={0.9} />
    </G>
  )
}
