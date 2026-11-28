import * as Haptics from 'expo-haptics'
import { ActivityIndicator, Pressable, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useMobileWallet } from '@wallet-ui/react-native-kit'
import { router } from 'expo-router'
import { useFaucet, useMyLook, useTskr } from '../data-access/use-mimbar-queries'
import { friendlyError } from '../data-access/mimbar-chain'
import { Blob } from './blob'
import { c, colorFor, f } from './theme'

/**
 * The top bar on every tab: the Mimbar wordmark with its blob, a gold coin pill with the wallet's test SKR (tap it
 * for the daily faucet: 100 tSKR, a little devnet SOL and 1 devnet USDC while the host has some), and the wallet blob (tap to connect).
 */
export function AppHeader({ subtitle }: { subtitle?: string }) {
  const insets = useSafeAreaInsets()
  const { account, connect } = useMobileWallet()
  const tskr = useTskr()
  const faucet = useFaucet()
  const look = useMyLook()
  return (
    <View style={{ paddingTop: insets.top + 8, paddingHorizontal: 18, paddingBottom: 6 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <Blob color={c.host} size={40} mood="happy" mic />
        <View style={{ flex: 1 }}>
          <Text style={{ fontFamily: f.black, fontSize: 26, color: c.ink, letterSpacing: -0.5 }}>Mimbar</Text>
          <Text style={{ fontFamily: f.medium, fontSize: 12, color: c.muted }}>{subtitle ?? 'AI agent battles · devnet'}</Text>
        </View>
        {account ? (
          <>
            <Pressable
              onPress={() => {
                void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium)
                faucet.mutate()
              }}
              accessibilityRole="button"
              accessibilityLabel="Get test SKR"
              style={{ flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: c.goldSoft, borderWidth: 3, borderColor: c.gold, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 }}
            >
              <Text style={{ fontSize: 16 }}>🪙</Text>
              {faucet.isPending ? (
                <ActivityIndicator size="small" color={c.goldDeep} />
              ) : (
                <Text style={{ fontFamily: f.black, fontSize: 15, color: c.goldDeep }}>{tskr.data === undefined ? '…' : Math.floor(tskr.data)}</Text>
              )}
              <Text style={{ fontFamily: f.black, fontSize: 15, color: c.goldDeep }}>＋</Text>
            </Pressable>
            <Pressable onPress={() => router.push('/character')} accessibilityRole="button" accessibilityLabel="My character" hitSlop={8}>
              <Blob color={look.data?.color ?? colorFor(account.address)} size={38} mood="happy" hat={look.data?.hat} skin={look.data?.skin} eyes={look.data?.eyes} effect={look.data?.effect} bounce={false} />
            </Pressable>
          </>
        ) : (
          <Pressable
            onPress={() => void connect().catch(() => undefined)}
            accessibilityRole="button"
            style={{ backgroundColor: c.host, borderRadius: 999, paddingHorizontal: 16, paddingVertical: 8, borderBottomWidth: 4, borderBottomColor: c.hostDeep }}
          >
            <Text style={{ fontFamily: f.black, color: '#fff', fontSize: 15 }}>Connect</Text>
          </Pressable>
        )}
      </View>
      {faucet.isError ? <Text style={{ fontFamily: f.medium, color: c.red, fontSize: 12, marginTop: 4, textAlign: 'right' }}>{friendlyError(faucet.error)}</Text> : null}
      {faucet.isSuccess ? <Text style={{ fontFamily: f.medium, color: c.mintDeep, fontSize: 12, marginTop: 4, textAlign: 'right' }}>{faucet.data?.usdc ? '+100 tSKR and +1 USDC on the way 🎉' : '+100 tSKR on the way 🎉'}</Text> : null}
    </View>
  )
}
