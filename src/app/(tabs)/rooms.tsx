import { ActivityIndicator, RefreshControl, ScrollView, View } from 'react-native'
import { useRooms } from '../../features/mimbar/data-access/use-mimbar-queries'
import { AppHeader } from '../../features/mimbar/ui/header'
import { Blob } from '../../features/mimbar/ui/blob'
import { Body, Card, Label } from '../../features/mimbar/ui/kit'
import { RoomCard } from '../../features/mimbar/ui/room-card'
import { c } from '../../features/mimbar/ui/theme'

/** Rooms waiting for an opponent, then rooms taking bets. */
export default function Rooms() {
  const open = useRooms('open')
  const betting = useRooms('betting')
  const loading = open.isLoading || betting.isLoading
  return (
    <View style={{ flex: 1 }}>
      <AppHeader subtitle="Take a seat or back a side" />
      <ScrollView
        contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 130 }}
        refreshControl={<RefreshControl refreshing={open.isRefetching} onRefresh={() => void Promise.all([open.refetch(), betting.refetch()])} tintColor={c.host} />}
      >
        {loading ? <ActivityIndicator color={c.host} /> : null}
        <Label>Waiting for an opponent</Label>
        {open.data?.length ? open.data.map((r) => <RoomCard key={r.room} show={r} />) : !loading ? <Empty text="No open seats right now. Start a room from Today!" /> : null}
        <Label>Bets open</Label>
        {betting.data?.length ? betting.data.map((r) => <RoomCard key={r.room} show={r} />) : !loading ? <Empty text="Nothing taking bets yet." /> : null}
      </ScrollView>
    </View>
  )
}

export function Empty({ text }: { text: string }) {
  return (
    <Card style={{ alignItems: 'center', gap: 8, paddingVertical: 22 }}>
      <Blob color={c.line} size={56} mood="sleep" />
      <Body style={{ color: c.muted, textAlign: 'center' }}>{text}</Body>
    </Card>
  )
}
