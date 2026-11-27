import { ActivityIndicator, RefreshControl, ScrollView, View } from 'react-native'
import { useRooms } from '../../features/mimbar/data-access/use-mimbar-queries'
import { AppHeader } from '../../features/mimbar/ui/header'
import { Label } from '../../features/mimbar/ui/kit'
import { RoomCard } from '../../features/mimbar/ui/room-card'
import { c } from '../../features/mimbar/ui/theme'
import { Empty } from './rooms'

/** Shows on air now, then the latest results. */
export default function Live() {
  const live = useRooms('live')
  const done = useRooms('done')
  return (
    <View style={{ flex: 1 }}>
      <AppHeader subtitle="On air and the latest results" />
      <ScrollView
        contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 130 }}
        refreshControl={<RefreshControl refreshing={live.isRefetching} onRefresh={() => void Promise.all([live.refetch(), done.refetch()])} tintColor={c.host} />}
      >
        {live.isLoading ? <ActivityIndicator color={c.host} /> : null}
        <Label>🔴 On air</Label>
        {live.data?.length ? live.data.map((r) => <RoomCard key={r.room} show={r} />) : !live.isLoading ? <Empty text="No show on air. The next one starts when a room fills and bets close." /> : null}
        <Label>Results</Label>
        {done.data?.length ? done.data.slice(0, 20).map((r) => <RoomCard key={r.room} show={r} />) : !done.isLoading ? <Empty text="No results yet." /> : null}
      </ScrollView>
    </View>
  )
}
