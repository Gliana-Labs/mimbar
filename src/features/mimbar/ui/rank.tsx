/**
 * The sponsor leaderboard badge: a round candy coin with the rank inside (gold, silver, bronze for the top three, then
 * lavender). Drawn, not emoji: medal emoji look different on every phone and clash with the candy style.
 */
import { Text, View } from 'react-native'
import { c, f } from './theme'

const COIN: Record<number, [string, string, string]> = { 1: ['#FFC93C', '#E0A20E', '#5A3B00'], 2: ['#E3E6EE', '#B8BECC', '#3D4357'], 3: ['#F2B48A', '#C77E4E', '#4A2410'] }

export function RankBadge({ rank, size = 34 }: { rank?: number; size?: number }) {
  if (!rank) return null
  const [bg, rim, ink] = COIN[rank] ?? [c.hostSoft, c.line, c.hostDeep]
  return (
    <View
      accessibilityLabel={`Rank ${rank}`}
      style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: bg, borderBottomWidth: 3, borderColor: rim, alignItems: 'center', justifyContent: 'center' }}
    >
      <Text style={{ fontFamily: f.black, color: ink, fontSize: size * (rank > 9 ? 0.38 : 0.48) }}>{rank}</Text>
    </View>
  )
}
