/**
 * The shop: cosmetics for your blob, paid in SKR (tSKR on devnet). Buying signs one transaction (buy_item): the price
 * goes to the treasury wallet and an on-chain Item record proves you own it. Owned items can be worn right here (it
 * saves your character) or picked on the character screen. The catalog and prices come from the server (look.ts
 * SHOP), which a test keeps equal to the program's ITEM_PRICES.
 */
import { useState } from 'react'
import { ActivityIndicator, Pressable, ScrollView, Text, View } from 'react-native'
import { router } from 'expo-router'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useQueryClient } from '@tanstack/react-query'
import { useMobileWallet } from '@wallet-ui/react-native-kit'
import * as api from '../features/mimbar/data-access/mimbar-api'
import { friendlyError } from '../features/mimbar/data-access/mimbar-chain'
import { useMimbarProgram } from '../features/mimbar/data-access/use-mimbar-program'
import {
  useLookOptions,
  useMimbarConfig,
  useMyLook,
  useOwnedItems,
  useSession,
  useTskr,
} from '../features/mimbar/data-access/use-mimbar-queries'
import { Blob } from '../features/mimbar/ui/blob'
import { Confetti } from '../features/mimbar/ui/confetti'
import { StageBadge } from '../features/mimbar/ui/stage-badge'
import { Body, Card, GameButton, Label, Small } from '../features/mimbar/ui/kit'
import { c, colorFor, f } from '../features/mimbar/ui/theme'

const SECTIONS: { slot: api.ShopSlot; title: string; blurb: string }[] = [
  { slot: 'skin', title: 'Skins', blurb: 'A whole new body.' },
  { slot: 'eyes', title: 'Eyes', blurb: 'Look at me when I argue.' },
  { slot: 'effect', title: 'Effects', blurb: 'Something floats around you on stage.' },
  { slot: 'hat', title: 'Headwear', blurb: 'The crown is still for winners only.' },
]

export default function ShopScreen() {
  const insets = useSafeAreaInsets()
  const { account, connect } = useMobileWallet()
  const config = useMimbarConfig()
  const options = useLookOptions()
  const owned = useOwnedItems()
  const look = useMyLook()
  const tskr = useTskr()
  const program = useMimbarProgram()
  const { token, signIn } = useSession()
  const qc = useQueryClient()
  const [busy, setBusy] = useState<string | null>(null)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const [party, setParty] = useState(0)

  const color = look.data?.color ?? (account ? colorFor(account.address) : c.host)
  const ownedSet = new Set(owned.data ?? [])
  const wearing = (x: api.ShopItem) => {
    const l = look.data
    if (!l) return false
    return x.slot === 'skin'
      ? l.skin === x.id
      : x.slot === 'eyes'
        ? l.eyes === x.id
        : x.slot === 'effect'
          ? l.effect === x.id
          : l.hat === x.id
  }

  const buy = async (x: api.ShopItem) => {
    if (!account) return void connect().catch(() => undefined)
    if (!config.data) return
    setBusy(x.id)
    setMsg(null)
    try {
      await program.buyItem.mutateAsync({ itemId: x.itemId, mint: config.data.mint })
      await qc.invalidateQueries({ queryKey: ['mimbar', 'owned'] })
      setParty((p) => p + 1)
      setMsg({ ok: true, text: `${x.name} is yours! Tap “Wear it” to put it on.` })
    } catch (e) {
      setMsg({ ok: false, text: friendlyError(e) })
    } finally {
      setBusy(null)
    }
  }

  // Wearing saves the character with this item in its slot (the server checks the on-chain record).
  const wear = async (x: api.ShopItem) => {
    if (!account) return
    setBusy(x.id)
    setMsg(null)
    const patch: Partial<api.Look> = x.slot === 'hat' ? { hat: x.id as api.Hat } : { [x.slot]: x.id }
    try {
      let t = token ?? (await signIn.mutateAsync())
      try {
        await api.saveLook(t, { ...look.data, ...patch })
      } catch (e) {
        if (!(e instanceof api.MimbarError) || e.code !== 'sign_in') throw e
        t = await signIn.mutateAsync()
        await api.saveLook(t, { ...look.data, ...patch })
      }
      await qc.invalidateQueries({ queryKey: ['mimbar', 'look'] })
      setMsg({ ok: true, text: `Wearing ${x.name}. It shows on stage in your next debate.` })
    } catch (e) {
      setMsg({ ok: false, text: friendlyError(e) })
    } finally {
      setBusy(null)
    }
  }

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <ScrollView contentContainerStyle={{ padding: 16, paddingTop: insets.top + 10, gap: 14, paddingBottom: 60 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <Pressable onPress={() => router.back()} hitSlop={12} accessibilityRole="button" accessibilityLabel="Back">
            <Text style={{ fontFamily: f.black, fontSize: 28, color: c.ink }}>‹</Text>
          </Pressable>
          {account ? (
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 6,
                backgroundColor: c.goldSoft,
                borderRadius: 999,
                borderWidth: 3,
                borderColor: c.gold,
                paddingVertical: 6,
                paddingHorizontal: 14,
              }}
            >
              <Text style={{ fontSize: 16 }}>🪙</Text>
              <Text style={{ fontFamily: f.black, fontSize: 16, color: c.goldDeep }}>
                {tskr.data === undefined ? '…' : Math.floor(tskr.data)} tSKR
              </Text>
            </View>
          ) : null}
        </View>

        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <Blob
            color={color}
            size={78}
            hat={look.data?.hat}
            skin={look.data?.skin}
            eyes={look.data?.eyes}
            effect={look.data?.effect}
          />
          <View style={{ flex: 1 }}>
            <Text style={{ fontFamily: f.black, fontSize: 30, color: c.ink }}>Shop</Text>
            <Small>Style for your blob, paid in SKR. Every item you buy is yours on Solana.</Small>
          </View>
        </View>

        {!account ? (
          <Card style={{ gap: 10 }}>
            <Body>Connect your wallet to shop.</Body>
            <GameButton label="Connect wallet" onPress={() => void connect().catch(() => undefined)} />
          </Card>
        ) : null}
        {msg ? <Body style={{ color: msg.ok ? c.mintDeep : c.red, textAlign: 'center' }}>{msg.text}</Body> : null}
        {options.isLoading ? <ActivityIndicator color={c.host} /> : null}

        {SECTIONS.map((sec) => {
          // Cheapest first within a section, so the priciest item (Galaxy) closes the row.
          const items = (options.data?.shop ?? []).filter((x) => x.slot === sec.slot).sort((a, b) => a.price - b.price)
          if (!items.length) return null
          return (
            <View key={sec.slot} style={{ gap: 8 }}>
              <Label>{sec.title}</Label>
              <Small>{sec.blurb}</Small>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
                {items.map((x) => {
                  const have = ownedSet.has(x.itemId)
                  const on = wearing(x)
                  const short = !have && (tskr.data ?? 0) < x.price
                  return (
                    <Card
                      key={x.id}
                      style={{
                        width: '48%',
                        alignItems: 'center',
                        gap: 6,
                        paddingVertical: 14,
                        borderColor: on ? c.mint : have ? c.host : c.line,
                      }}
                    >
                      {sec.slot === 'stage' ? (
                        <StageBadge id={x.id} width={136} height={104} />
                      ) : (
                        <View style={{ height: 104, justifyContent: 'flex-end' }}>
                          <Blob
                            color={color}
                            size={80}
                            bounce={on}
                            skin={sec.slot === 'skin' ? x.id : look.data?.skin}
                            eyes={sec.slot === 'eyes' ? x.id : 'none'}
                            effect={sec.slot === 'effect' ? x.id : 'none'}
                            hat={sec.slot === 'hat' ? x.id : 'none'}
                          />
                        </View>
                      )}
                      <Text style={{ fontFamily: f.bold, fontSize: 16, color: c.ink, textAlign: 'center' }}>
                        {x.name}
                      </Text>
                      {have && sec.slot === 'stage' ? (
                        <Text style={{ fontFamily: f.black, color: c.mintDeep, textAlign: 'center' }}>
                          ✓ Yours: pick it when you open a room
                        </Text>
                      ) : have ? (
                        on ? (
                          <Text style={{ fontFamily: f.black, color: c.mintDeep }}>✓ Wearing</Text>
                        ) : (
                          <GameButton
                            small
                            label="Wear it"
                            busy={busy === x.id}
                            color={c.host}
                            deep={c.hostDeep}
                            onPress={() => void wear(x)}
                            style={{ alignSelf: 'stretch' }}
                          />
                        )
                      ) : (
                        <GameButton
                          small
                          label={`🪙 ${x.price}`}
                          busy={busy === x.id}
                          disabled={short || !!busy}
                          color={c.gold}
                          deep={c.goldDeep}
                          textColor={c.ink}
                          onPress={() => void buy(x)}
                          style={{ alignSelf: 'stretch' }}
                        />
                      )}
                      {short ? (
                        <Small style={{ textAlign: 'center' }}>Need {x.price - Math.floor(tskr.data ?? 0)} more</Small>
                      ) : null}
                    </Card>
                  )
                })}
              </View>
            </View>
          )
        })}
        <Small style={{ textAlign: 'center' }}>
          Devnet: tSKR is a test token with no value. Free tSKR every day from the coin at the top of the app.
        </Small>
      </ScrollView>
      {party ? <Confetti key={party} /> : null}
    </View>
  )
}
