/**
 * Top of Today: the fastest way in for someone new (a judge, a friend). With no test tokens yet, one tap fills the
 * wallet (the faucet); when a show is on air or taking bets, one tap opens it on the stage.
 */
import { Pressable, Text, View } from 'react-native'
import { router } from 'expo-router'
import { useMobileWallet } from '@wallet-ui/react-native-kit'
import { friendlyError } from '../data-access/mimbar-chain'
import { useFaucet, useMimbarConfig, useRooms, useTskr } from '../data-access/use-mimbar-queries'
import { Body, Card, GameButton, Small } from './kit'
import { c, f } from './theme'

export function QuickStart() {
  const { account } = useMobileWallet()
  const tskr = useTskr()
  const faucet = useFaucet()
  const config = useMimbarConfig()
  const live = useRooms('live')
  const betting = useRooms('betting')
  const show = live.data?.[0] ?? betting.data?.[0]
  const onAir = !!live.data?.[0]
  const needTokens = !!account && tskr.isSuccess && !tskr.data && !faucet.isSuccess
  if (!show && !needTokens) return null
  const md = config.data?.modes?.find((m) => m.id === (show?.mode ?? 'debate'))
  return (
    <Card style={{ gap: 10, borderColor: onAir ? c.red : c.gold }}>
      {needTokens ? (
        <View style={{ gap: 6 }}>
          <Body style={{ fontFamily: f.bold }}>New here? Get free test tokens to stake, bet and vote.</Body>
          <GameButton small label={faucet.isPending ? 'Sending…' : '🪙 Get 100 test SKR'} busy={faucet.isPending} color={c.gold} deep={c.goldDeep} textColor={c.ink} onPress={() => faucet.mutate()} />
          {faucet.isError ? <Small style={{ color: c.red }}>{friendlyError(faucet.error)}</Small> : null}
        </View>
      ) : null}
      {show ? (
        <Pressable onPress={() => router.push(`/room/${show.room}`)} accessibilityRole="button" style={{ gap: 6 }}>
          <Text style={{ fontFamily: f.black, color: onAir ? c.red : c.goldDeep, letterSpacing: 1 }}>{onAir ? '● ON AIR NOW' : '⏳ BETS OPEN'}</Text>
          <Body style={{ fontFamily: f.bold }}>{`${md?.emoji ?? '🎙'} ${show.topic}`}</Body>
          <GameButton small label={onAir ? '▶ Watch it live' : '🎲 Watch and bet'} color={c.host} deep={c.hostDeep} onPress={() => router.push(`/room/${show.room}`)} />
        </Pressable>
      ) : null}
    </Card>
  )
}
