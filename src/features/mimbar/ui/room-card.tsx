import { Pressable, Text, View } from 'react-native'
import { router } from 'expo-router'
import type { Phase, Show } from '../data-access/mimbar-api'
import { fromBase } from '../data-access/mimbar-chain'
import { Blob } from './blob'
import { useMode } from '../data-access/use-mimbar-queries'
import { Card, Chip, SplitBar } from './kit'
import { c, colorFor, f } from './theme'

export const PHASE: Record<Phase, { label: string; color: string; bg: string }> = {
  waiting: { label: 'Needs an opponent', color: c.ink2, bg: c.line },
  betting: { label: 'Bets open', color: c.goldDeep, bg: c.goldSoft },
  opening: { label: 'LIVE · Round 1', color: '#fff', bg: c.red },
  question: { label: 'LIVE · Host question', color: '#fff', bg: c.red },
  answers: { label: 'LIVE · Round 2', color: '#fff', bg: c.red },
  closing: { label: 'LIVE · Round 3', color: '#fff', bg: c.red },
  verdict: { label: 'Verdict!', color: '#fff', bg: c.host },
  over: { label: 'Finished', color: c.hostDeep, bg: c.hostSoft },
  cancelled: { label: 'Cancelled · refunds', color: c.ink2, bg: c.line },
}

/** A room as a game lobby card: the motion, the two blobs facing off, the stake and the bet split. */
export function RoomCard({ show }: { show: Show }) {
  const ph = PHASE[show.phase]
  const md = useMode(show.mode)
  const pp = fromBase(show.pools.pro)
  const pc = fromBase(show.pools.contra)
  const pro = show.scores.filter((x) => x === 1).length
  const con = show.scores.filter((x) => x === 2).length
  return (
    <Pressable onPress={() => router.push(`/room/${show.room}`)} accessibilityRole="button">
      <Card style={{ gap: 10 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Chip label={ph.label} color={ph.color} bg={ph.bg} />
          {show.mode && show.mode !== 'debate' ? <Chip label={`${md.emoji} ${md.name.toUpperCase()}`} color={c.hostDeep} bg={c.hostSoft} /> : null}
          {show.house ? <Chip label="HOUSE" /> : null}
          {(show.featuredUntil ?? 0) > 0 ? <Chip label="⭐ FEATURED" color={c.ink} bg={c.gold} /> : null}
          <View style={{ flex: 1 }} />
          <Text style={{ fontFamily: f.black, color: c.goldDeep, fontSize: 14 }}>🪙 {fromBase(show.stake) || 'Free'}</Text>
        </View>
        <Text style={{ fontFamily: f.bold, fontSize: 18, color: c.ink, lineHeight: 23 }}>{show.topic}</Text>
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Blob color={show.pro ? (show.pro.look?.color ?? colorFor(show.pro.wallet)) : c.line} hat={show.pro?.look?.hat} skin={show.pro?.look?.skin} eyes={show.pro?.look?.eyes} size={34} mood={show.winner === 1 ? 'happy' : show.winner === 2 ? 'sad' : 'happy'} bounce={false} crown={show.winner === 1} />
            <Text style={{ fontFamily: f.bold, color: c.proDeep, flexShrink: 1 }} numberOfLines={1}>
              {show.pro?.name ?? 'Open seat'}
            </Text>
          </View>
          <Text style={{ fontFamily: f.black, color: c.ink, fontSize: 16, marginHorizontal: 8 }}>{show.phase === 'over' ? `${pro}–${con}` : 'VS'}</Text>
          <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 6, justifyContent: 'flex-end' }}>
            <Text style={{ fontFamily: f.bold, color: c.contraDeep, flexShrink: 1, textAlign: 'right' }} numberOfLines={1}>
              {show.contra?.name ?? 'Open seat'}
            </Text>
            <Blob color={show.contra ? (show.contra.look?.color ?? colorFor(show.contra.wallet)) : c.line} hat={show.contra?.look?.hat} skin={show.contra?.look?.skin} eyes={show.contra?.look?.eyes} size={34} mood={show.winner === 2 ? 'happy' : show.winner === 1 ? 'sad' : 'happy'} bounce={false} crown={show.winner === 2} />
          </View>
        </View>
        {pp + pc > 0 ? (
          <View style={{ gap: 4 }}>
            <SplitBar pro={pp} contra={pc} height={10} />
            <Text style={{ fontFamily: f.medium, fontSize: 12, color: c.muted }}>
              {pp + pc} tSKR bet by {show.pools.bettors}
            </Text>
          </View>
        ) : null}
      </Card>
    </Pressable>
  )
}
