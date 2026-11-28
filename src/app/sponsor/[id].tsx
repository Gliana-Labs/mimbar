/**
 * One sponsor (from the Sponsors list or the Live tab): its rank on the leaderboard (total paid), message and link,
 * what it paid, its show quota, and the rooms its banner appeared in (tap one to watch it).
 */
import { ActivityIndicator, Pressable, ScrollView, Text, View } from 'react-native'
import { router, useLocalSearchParams } from 'expo-router'
import { openURL } from 'expo-linking'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useQuery } from '@tanstack/react-query'
import * as api from '../../features/mimbar/data-access/mimbar-api'
import { Body, Chip, GameButton, Label, Small } from '../../features/mimbar/ui/kit'
import { RankBadge } from '../../features/mimbar/ui/rank'
import { c, f } from '../../features/mimbar/ui/theme'

export default function SponsorScreen() {
  const insets = useSafeAreaInsets()
  const { id } = useLocalSearchParams<{ id: string }>()
  const q = useQuery({ queryKey: ['mimbar', 'sponsor', id], queryFn: () => api.getSponsor(id) })
  const d = q.data
  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <ScrollView contentContainerStyle={{ padding: 16, paddingTop: insets.top + 10, gap: 14, paddingBottom: 60 }}>
        <Pressable onPress={() => router.back()} hitSlop={12} accessibilityRole="button" accessibilityLabel="Back">
          <Text style={{ fontFamily: f.black, fontSize: 28, color: c.ink }}>‹</Text>
        </Pressable>
        {q.isLoading ? <ActivityIndicator color={c.host} /> : null}
        {q.isError ? <Body style={{ color: c.red }}>Could not load this sponsor.</Body> : null}
        {d ? (
          <>
            {d.rank ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <RankBadge rank={d.rank} size={44} />
                <Text style={{ fontFamily: f.bold, color: c.ink2, fontSize: 16 }}>{`of ${d.sponsors} sponsors`}</Text>
              </View>
            ) : null}
            <Text style={{ fontFamily: f.black, fontSize: 30, color: c.ink, lineHeight: 34 }}>{d.by}</Text>
            <Text style={{ fontFamily: f.bold, fontSize: 19, color: c.ink, lineHeight: 25 }}>{d.text}</Text>
            {d.about ? <Body>{d.about}</Body> : null}
            {d.link ? <GameButton label={`Visit ${new URL(d.link).hostname} ↗`} color={c.host} deep={c.hostDeep} onPress={() => void openURL(d.link!)} /> : null}
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {d.paid ? <Chip label={`💰 ${(d.paid / 1e6).toFixed(2)} USDC paid`} /> : null}
              {d.paid ? <Chip label={`📺 ${d.quota ?? 0} shows left`} /> : null}
              {d.paid ? <Chip label={`🎬 ${d.shown ?? 0} shows so far`} /> : null}
            </View>
            <Label>Rooms its banner was in</Label>
            {d.roomsShown.length ? (
              <View style={{ borderRadius: 22, borderWidth: 3, borderColor: c.line, overflow: 'hidden', backgroundColor: '#fff' }}>
                {d.roomsShown.map((r, i) => (
                  <Pressable key={r.room} onPress={() => router.push(`/room/${r.room}`)} accessibilityRole="button">
                    {({ pressed }) => (
                      <View style={{ padding: 14, gap: 2, backgroundColor: pressed ? c.line : i % 2 ? '#FBF8FF' : '#fff' }}>
                        <Text style={{ fontFamily: f.bold, color: c.ink }} numberOfLines={2}>{r.topic}</Text>
                        <Small>{`${r.mode} · ${r.phase}`}</Small>
                      </View>
                    )}
                  </Pressable>
                ))}
              </View>
            ) : (
              <Small>No rooms yet: its banner goes up on the next rooms to go on air.</Small>
            )}
            <Small>The ranking is by total paid: listing, top-ups and boosts. Climb it from Me → Promote.</Small>
          </>
        ) : null}
      </ScrollView>
    </View>
  )
}
