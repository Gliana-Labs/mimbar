import { Text, View } from 'react-native'
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg'
import { f } from './theme'

/** The three stages (server/src/look.ts THEMES): a small sky-coloured card with an emoji, for pickers and the shop. */
export const STAGES: Record<string, { name: string; emoji: string; sky: [string, string]; ink: string }> = {
  candy: { name: 'Candy Studio', emoji: '🍭', sky: ['#C9B8FF', '#FFE4EE'], ink: '#2D2150' },
  agora: { name: 'Greek Agora', emoji: '🏛️', sky: ['#8CC8FF', '#FFF4D6'], ink: '#2D2150' },
  keraton: { name: 'Javanese Keraton', emoji: '🛕', sky: ['#5B3FA8', '#FFB37A'], ink: '#FFFFFF' },
}

export function StageBadge({ id, width = 140, height = 86 }: { id: string; width?: number; height?: number }) {
  const st = STAGES[id] ?? STAGES.candy
  return (
    <View style={{ width, height, borderRadius: 18, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={width} height={height} style={{ position: 'absolute' }}>
        <Defs>
          <LinearGradient id={`sky-${id}`} x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={st.sky[0]} />
            <Stop offset="1" stopColor={st.sky[1]} />
          </LinearGradient>
        </Defs>
        <Rect x="0" y="0" width={width} height={height} fill={`url(#sky-${id})`} />
      </Svg>
      <Text style={{ fontSize: height * 0.42 }}>{st.emoji}</Text>
      <Text style={{ fontFamily: f.bold, fontSize: 11, color: st.ink }}>{st.name}</Text>
    </View>
  )
}
