/**
 * Sponsors (from Me): who is advertising on every Mimbar stage right now, as a list: the paid ads first (boosted on
 * top), then Gliana Labs' own products. Tapping a sponsor opens its link. The same list as mimbar.glianalabs.com/sponsors.
 */
import { useState } from 'react'
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, Text, View } from 'react-native'
import { router } from 'expo-router'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useQuery } from '@tanstack/react-query'
import * as api from '../features/mimbar/data-access/mimbar-api'
import { Body, Chip, GameButton, Small } from '../features/mimbar/ui/kit'
import { c, f } from '../features/mimbar/ui/theme'
import { RankBadge } from '../features/mimbar/ui/rank'

export default function SponsorsScreen() {
  const insets = useSafeAreaInsets()
  const promos = useQuery({ queryKey: ['mimbar', 'promos'], queryFn: api.listPromos })
  // For "hours left"; read once so render stays pure.
  const [now] = useState(() => Date.now())
  const ads = promos.data?.ads ?? []
  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <ScrollView
        contentContainerStyle={{ padding: 16, paddingTop: insets.top + 10, gap: 14, paddingBottom: 60 }}
        refreshControl={<RefreshControl refreshing={promos.isRefetching} onRefresh={() => void promos.refetch()} tintColor={c.host} />}
      >
        <Pressable onPress={() => router.back()} hitSlop={12} accessibilityRole="button" accessibilityLabel="Back">
          <Text style={{ fontFamily: f.black, fontSize: 28, color: c.ink }}>‹</Text>
        </Pressable>
        <Text style={{ fontFamily: f.black, fontSize: 28, color: c.ink }}>📣 Sponsors</Text>
        <Body>Projects backing Mimbar, ranked by total paid. Sponsors stay listed here; those with shows left appear on the banners of rooms going on air.</Body>
        {promos.isLoading ? <ActivityIndicator color={c.host} /> : null}
        {ads.length ? (
          <View style={{ borderRadius: 22, borderWidth: 3, borderColor: c.line, overflow: 'hidden', backgroundColor: '#fff' }}>
            {ads.map((a, i) => {
              const featured = (a.featuredUntil ?? 0) > now
              return (
                <Pressable key={a.id} onPress={() => router.push(`/sponsor/${a.id}`)} accessibilityRole="button">
                  {({ pressed }) => (
                    <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center', padding: 14, backgroundColor: pressed ? c.goldSoft : featured ? '#FFF3CC' : i % 2 ? '#FFFBEA' : '#fff', borderLeftWidth: featured ? 6 : 0, borderLeftColor: c.gold }}>
                    <View style={{ width: 40, alignItems: 'center' }}><RankBadge rank={a.rank} /></View>
                    <View style={{ flex: 1, gap: 4 }}>
                      <Small style={{ fontFamily: f.bold }}>{a.by}</Small>
                      <Text style={{ fontFamily: f.bold, fontSize: 16, color: c.ink, lineHeight: 21 }}>{a.text}</Text>
                      {featured ? <Chip label={`⚡ ${((a.boost ?? 0) / 1e6).toFixed(2)} boosted`} color={c.ink} bg={c.gold} /> : null}
                      {a.link ? <Small style={{ color: c.hostDeep, fontFamily: f.bold }}>{a.link.replace(/^https:\/\//, '').replace(/\/$/, '')}</Small> : null}
                    </View>
                    <Text style={{ fontFamily: f.black, color: c.goldDeep, fontSize: 18 }}>›</Text>
                    </View>
                  )}
                </Pressable>
              )
            })}
          </View>
        ) : !promos.isLoading ? (
          <Body style={{ color: c.muted }}>No sponsors right now.</Body>
        ) : null}
        <GameButton label="📣 Become a sponsor" color={c.host} deep={c.hostDeep} onPress={() => router.push('/promote')} />
      </ScrollView>
    </View>
  )
}
