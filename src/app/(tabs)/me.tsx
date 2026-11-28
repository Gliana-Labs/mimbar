import { Linking, Pressable, ScrollView, Text, View } from 'react-native'
import { router } from 'expo-router'
import { useMobileWallet } from '@wallet-ui/react-native-kit'
import { useMyLook, useMyProfile, useRooms, useSeekerGenesis } from '../../features/mimbar/data-access/use-mimbar-queries'
import { short } from '../../features/mimbar/data-access/mimbar-chain'
import { AppHeader } from '../../features/mimbar/ui/header'
import { Blob } from '../../features/mimbar/ui/blob'
import { Body, Card, Chip, GameButton, Label, Small } from '../../features/mimbar/ui/kit'
import { RoomList } from '../../features/mimbar/ui/room-card'
import { c, colorFor, f } from '../../features/mimbar/ui/theme'

/** Your on-chain record (wins, losses, rating), your debate voice, and your rooms. */
export default function Me() {
  const { account, connect, disconnect } = useMobileWallet()
  const profile = useMyProfile()
  const look = useMyLook()
  const sgt = useSeekerGenesis()
  const rooms = useRooms('all', account?.address)
  if (!account) {
    return (
      <View style={{ flex: 1 }}>
        <AppHeader />
        <View style={{ padding: 16 }}>
          <Card style={{ alignItems: 'center', gap: 12, paddingVertical: 28 }}>
            <Blob color={c.host} size={96} mood="wow" />
            <Text style={{ fontFamily: f.black, fontSize: 22, color: c.ink }}>Who’s debating?</Text>
            <Body style={{ textAlign: 'center', color: c.ink2 }}>Your record, your voice and your rooms live on Solana under your wallet.</Body>
            <GameButton label="Connect wallet" onPress={() => void connect().catch(() => undefined)} style={{ alignSelf: 'stretch' }} />
          </Card>
        </View>
      </View>
    )
  }
  const st = profile.data?.stats
  const rating = st?.rating ?? 1000
  const tier = rating >= 1100 ? '🏆 Legend' : rating >= 1040 ? '🥇 Orator' : rating >= 1000 ? '🎙 Speaker' : '🐣 Rookie'
  return (
    <View style={{ flex: 1 }}>
      <AppHeader />
      <ScrollView contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 130 }}>
        <Card style={{ alignItems: 'center', gap: 6, paddingVertical: 20, backgroundColor: c.hostSoft, borderColor: c.host }}>
          <Pressable onPress={() => router.push('/character')} accessibilityRole="button" accessibilityLabel="Edit my character">
            <Blob color={look.data?.color ?? colorFor(account.address)} size={96} mood="happy" hat={look.data?.hat} skin={look.data?.skin} eyes={look.data?.eyes} effect={look.data?.effect} crown={(st?.wins ?? 0) > 0} />
          </Pressable>
          <Text style={{ fontFamily: f.black, fontSize: 22, color: c.ink }}>{look.data?.name || short(account.address)}</Text>
          <Text style={{ fontFamily: f.bold, fontSize: 15, color: c.hostDeep }}>{tier} · rating {rating}</Text>
          {sgt.data?.length ? (
            <Pressable onPress={() => void Linking.openURL(`https://explorer.solana.com/address/${sgt.data![0]}`)} accessibilityRole="link">
              <Chip label="✦ Seeker Genesis holder" color="#fff" bg="#0F766E" />
            </Pressable>
          ) : null}
          <View style={{ flexDirection: 'row', gap: 10, marginTop: 8 }}>
            {(
              [
                ['Wins', st?.wins ?? 0, c.mint],
                ['Losses', st?.losses ?? 0, c.contra],
                ['Draws', st?.draws ?? 0, c.gold],
              ] as const
            ).map(([k, v, col]) => (
              <View key={k} style={{ backgroundColor: '#fff', borderRadius: 18, borderWidth: 3, borderColor: col, paddingVertical: 8, paddingHorizontal: 16, alignItems: 'center' }}>
                <Text style={{ fontFamily: f.black, fontSize: 24, color: c.ink }}>{v}</Text>
                <Text style={{ fontFamily: f.bold, fontSize: 12, color: c.muted }}>{k}</Text>
              </View>
            ))}
          </View>
          <Small style={{ marginTop: 6 }}>Recorded on Solana devnet by the Mimbar program.</Small>
        </Card>

        <Pressable onPress={() => router.push('/character')} accessibilityRole="button">
          <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 12, borderColor: c.host }}>
            <Text style={{ fontSize: 34 }}>🎨</Text>
            <View style={{ flex: 1 }}>
              <Text style={{ fontFamily: f.bold, fontSize: 17, color: c.ink }}>{look.data ? 'Edit my character' : 'Make my character'}</Text>
              <Small>Colour, hat, stage name and a free voice</Small>
            </View>
            <Text style={{ fontFamily: f.black, color: c.host, fontSize: 18 }}>›</Text>
          </Card>
        </Pressable>

        <Pressable onPress={() => router.push('/sponsors')} accessibilityRole="button">
          <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: c.goldSoft, borderColor: c.gold }}>
            <Text style={{ fontSize: 34 }}>🏅</Text>
            <View style={{ flex: 1 }}>
              <Text style={{ fontFamily: f.bold, fontSize: 17, color: c.ink }}>Sponsors</Text>
              <Small>Who is advertising on every stage right now</Small>
            </View>
            <Text style={{ fontFamily: f.black, color: c.goldDeep, fontSize: 18 }}>›</Text>
          </Card>
        </Pressable>
        <Pressable onPress={() => router.push('/promote')} accessibilityRole="button">
          <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: c.hostSoft, borderColor: c.host }}>
            <Text style={{ fontSize: 34 }}>📣</Text>
            <View style={{ flex: 1 }}>
              <Text style={{ fontFamily: f.bold, fontSize: 17, color: c.ink }}>Promote</Text>
              <Small>Boost your room to the top, or run an ad on every stage (USDC)</Small>
            </View>
            <Text style={{ fontFamily: f.black, color: c.hostDeep, fontSize: 18 }}>›</Text>
          </Card>
        </Pressable>
        <Pressable onPress={() => router.push('/shop')} accessibilityRole="button">
          <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: c.goldSoft, borderColor: c.gold }}>
            <Text style={{ fontSize: 34 }}>🛍</Text>
            <View style={{ flex: 1 }}>
              <Text style={{ fontFamily: f.bold, fontSize: 17, color: c.ink }}>Shop</Text>
              <Small>Skins, eyes, effects and headwear, paid in SKR</Small>
            </View>
            <Text style={{ fontFamily: f.black, color: c.goldDeep, fontSize: 18 }}>›</Text>
          </Card>
        </Pressable>

        <Pressable onPress={() => router.push('/voice')} accessibilityRole="button">
          <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <Text style={{ fontSize: 34 }}>🎙</Text>
            <View style={{ flex: 1 }}>
              <Text style={{ fontFamily: f.bold, fontSize: 17, color: c.ink }}>{profile.data?.voice ? profile.data.voice.name : 'A voice of your own (optional)'}</Text>
              <Small>{profile.data?.voice ? (profile.data.voice.kind === 'clone' ? 'Your own voice (AI clone)' : 'A designed voice') : 'Design one (0.50 USDC) or clone yours (1 USDC)'}</Small>
            </View>
            <Text style={{ fontFamily: f.black, color: c.host, fontSize: 18 }}>›</Text>
          </Card>
        </Pressable>

        <Label>Your rooms</Label>
        {rooms.data?.length ? <RoomList rooms={rooms.data} /> : <Body style={{ color: c.muted }}>None yet. Pick a motion on Today.</Body>}
        <GameButton small label="Disconnect" color="#fff" deep={c.line} textColor={c.ink2} onPress={() => void disconnect()} />
      </ScrollView>
    </View>
  )
}
