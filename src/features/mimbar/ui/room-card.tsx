import { Pressable, Text, View } from 'react-native'
import { router } from 'expo-router'
import type { Phase, Show } from '../data-access/mimbar-api'
import { fromBase } from '../data-access/mimbar-chain'
import { Blob } from './blob'
import { useMode } from '../data-access/use-mimbar-queries'
import { Chip } from './kit'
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

/** Each format's colour, as on the website: the stripe at the left of its row. */
const FORMAT_COLOR: Record<string, string> = { debate: '#7C3AED', roast: '#FF5C8A', court: '#FFC93C', pitch: '#34D399', rap: '#38BDF8', forecast: '#2D2150' }

/** One room as a list row: status, the prompt, who is on stage, the stake. */
function RoomRow({ show, even }: { show: Show; even: boolean }) {
  const ph = PHASE[show.phase]
  const md = useMode(show.mode)
  const pro = show.scores.filter((x) => x === 1).length
  const con = show.scores.filter((x) => x === 2).length
  const pp = fromBase(show.pools.pro)
  const pc = fromBase(show.pools.contra)
  return (
    <Pressable onPress={() => router.push(`/room/${show.room}`)} accessibilityRole="button" accessibilityLabel={`${ph.label}: ${show.topic}`}>
      {({ pressed }) => (
        <View style={{ flexDirection: 'row', backgroundColor: pressed ? c.line : (show.featuredUntil ?? 0) > 0 ? c.goldSoft : even ? '#FBF8FF' : '#fff' }}>
          <View style={{ width: 8, backgroundColor: (show.featuredUntil ?? 0) > 0 ? c.gold : (FORMAT_COLOR[show.mode ?? 'debate'] ?? c.host) }} />
          <View style={{ flex: 1, paddingVertical: 12, paddingHorizontal: 14, gap: 6 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
              <Chip label={ph.label} color={ph.color} bg={ph.bg} />
              {(show.featuredUntil ?? 0) > 0 ? <Chip label={`⚡ ${((show.boostAmount ?? 0) / 1e6).toFixed(2)} boosted`} color={c.ink} bg={c.gold} /> : null}
              {show.house ? <Chip label="HOUSE" /> : null}
              <View style={{ flex: 1 }} />
              <Text style={{ fontFamily: f.black, color: c.goldDeep, fontSize: 14 }}>🪙 {fromBase(show.stake) || 'Free'}</Text>
            </View>
            <Text style={{ fontFamily: f.bold, fontSize: 16, color: c.ink, lineHeight: 21 }} numberOfLines={2}>{`${md.emoji} ${show.topic}`}</Text>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Blob color={show.pro ? (show.pro.look?.color ?? colorFor(show.pro.wallet)) : c.line} size={22} bounce={false} mood="happy" crown={show.winner === 1} />
              <Text style={{ fontFamily: f.bold, color: c.proDeep, fontSize: 13, flexShrink: 1 }} numberOfLines={1}>{show.pro?.name ?? 'Open seat'}</Text>
              <Text style={{ fontFamily: f.black, color: c.ink, fontSize: 13 }}>{show.phase === 'over' ? `${pro}–${con}` : 'vs'}</Text>
              <Text style={{ fontFamily: f.bold, color: c.contraDeep, fontSize: 13, flexShrink: 1 }} numberOfLines={1}>{show.contra?.name ?? 'Open seat'}</Text>
              <Blob color={show.contra ? (show.contra.look?.color ?? colorFor(show.contra.wallet)) : c.line} size={22} bounce={false} mood="happy" crown={show.winner === 2} />
              <View style={{ flex: 1 }} />
              {pp + pc > 0 ? <Text style={{ fontFamily: f.medium, fontSize: 12, color: c.muted }}>{`${pp + pc} bet`}</Text> : null}
            </View>
          </View>
        </View>
      )}
    </Pressable>
  )
}

/** Rooms as one list (not a stack of cards): rows on alternating tints inside one panel. */
export function RoomList({ rooms }: { rooms: Show[] }) {
  return (
    <View style={{ borderRadius: 22, borderWidth: 3, borderColor: c.line, overflow: 'hidden', backgroundColor: '#fff' }}>
      {rooms.map((r, i) => (
        <RoomRow key={r.room} show={r} even={i % 2 === 1} />
      ))}
    </View>
  )
}
