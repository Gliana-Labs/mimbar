import { ActivityIndicator, Pressable, RefreshControl, ScrollView, Text, View } from 'react-native'
import { router } from 'expo-router'
import { useInfiniteQuery, useQuery } from '@tanstack/react-query'
import * as api from '../../features/mimbar/data-access/mimbar-api'
import { useRooms } from '../../features/mimbar/data-access/use-mimbar-queries'
import { AppHeader } from '../../features/mimbar/ui/header'
import { GameButton, Label, Small } from '../../features/mimbar/ui/kit'
import { RoomList } from '../../features/mimbar/ui/room-card'
import { c, f } from '../../features/mimbar/ui/theme'
import { RankBadge } from '../../features/mimbar/ui/rank'
import { Empty } from './rooms'

/** Shows on air now, then the latest results. */
export default function Live() {
  const live = useRooms('live')
  // Results page by page (20 at a time, newest first), so a long history never loads at once.
  const done = useInfiniteQuery({
    queryKey: ['mimbar', 'rooms', 'done', 'pages'],
    queryFn: ({ pageParam }) => api.listRoomsPage('done', pageParam),
    initialPageParam: null as number | null,
    getNextPageParam: (last) => last.next,
  })
  const results = done.data?.pages.flatMap((p) => p.rooms) ?? []
  const promos = useQuery({ queryKey: ['mimbar', 'promos'], queryFn: api.listPromos })
  return (
    <View style={{ flex: 1 }}>
      <AppHeader subtitle="On air and the latest results" />
      <ScrollView
        contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 130 }}
        refreshControl={<RefreshControl refreshing={live.isRefetching} onRefresh={() => void Promise.all([live.refetch(), done.refetch()])} tintColor={c.host} />}
      >
        {live.isLoading ? <ActivityIndicator color={c.host} /> : null}
        {/* Sponsors, where people watch: the top three, tap to open; the full list one tap away. */}
        {promos.data?.ads.length ? (
          <View style={{ borderRadius: 22, borderWidth: 3, borderColor: c.gold, overflow: 'hidden', backgroundColor: c.goldSoft }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, paddingTop: 12, paddingBottom: 6 }}>
              <Text style={{ fontFamily: f.black, fontSize: 17, color: c.ink, flex: 1 }}>📣 Sponsors</Text>
              <Pressable onPress={() => router.push('/sponsors')} hitSlop={10} accessibilityRole="link">
                <Text style={{ fontFamily: f.bold, color: c.goldDeep }}>See all ›</Text>
              </Pressable>
            </View>
            {promos.data.ads.slice(0, 3).map((a) => (
              <Pressable key={a.id} onPress={() => router.push(`/sponsor/${a.id}`)} accessibilityRole="button">
                {({ pressed }) => (
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingVertical: 8, backgroundColor: pressed ? '#FFF3CC' : 'transparent' }}>
                    <RankBadge rank={a.rank} size={28} />
                    <View style={{ flex: 1 }}>
                    <Text style={{ fontFamily: f.bold, color: c.ink }} numberOfLines={1}>{a.text}</Text>
                    <Small>{`${a.by}${a.link ? ' · ' + a.link.replace(/^https:\/\//, '').replace(/\/$/, '') : ''}`}</Small>
                    </View>
                  </View>
                )}
              </Pressable>
            ))}
            <View style={{ height: 6 }} />
          </View>
        ) : null}
        <Label>🔴 On air</Label>
        {live.data?.length ? <RoomList rooms={live.data} /> : !live.isLoading ? <Empty text="No show on air. The next one starts when a room fills and bets close." /> : null}
        <Label>Results</Label>
        {results.length ? <RoomList rooms={results} /> : !done.isLoading ? <Empty text="No results yet." /> : null}
        {done.hasNextPage ? <GameButton small label={done.isFetchingNextPage ? 'Loading…' : 'Load more results'} busy={done.isFetchingNextPage} color="#fff" deep={c.line} textColor={c.ink} onPress={() => void done.fetchNextPage()} /> : null}
      </ScrollView>
    </View>
  )
}
