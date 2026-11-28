/**
 * My character: the blob that stands on your podium. Colour (a rainbow bar), hat, stage name and a voice, all free. The lists come
 * from the server (GET /api/look) so the app and the 3D stage always offer the same things. Saving needs the
 * wallet sign-in (one signed message, no transaction, no fee). A voice of your own (designed or cloned) is the
 * paid, optional extra in the voice studio.
 */
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller'
import { useCallback, useEffect, useState } from 'react'
import { ActivityIndicator, Pressable, Text, TextInput, View } from 'react-native'
import { router, useFocusEffect } from 'expo-router'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useQueryClient } from '@tanstack/react-query'
import * as Haptics from 'expo-haptics'
import { useMobileWallet } from '@wallet-ui/react-native-kit'
import * as api from '../features/mimbar/data-access/mimbar-api'
import { friendlyError } from '../features/mimbar/data-access/mimbar-chain'
import { useLookOptions, useMyLook, useMyProfile, useOwnedItems, useSession } from '../features/mimbar/data-access/use-mimbar-queries'
import { Blob, type HatKind } from '../features/mimbar/ui/blob'
import { Confetti } from '../features/mimbar/ui/confetti'
import { HueBar } from '../features/mimbar/ui/hue-bar'
import { playSound, stopSound } from '../features/mimbar/ui/sound'
import { Body, Card, GameButton, Label, Small, s } from '../features/mimbar/ui/kit'
import { c, colorFor, f } from '../features/mimbar/ui/theme'

const HAT_LABEL: Record<string, string> = {
  halo: 'Halo',
  tiara: 'Tiara',
  none: 'None',
  party: 'Party',
  beret: 'Beret',
  headphones: 'Headphones',
  bow: 'Bow',
  shades: 'Shades',
  chef: 'Chef',
  cap: 'Cap',
}

export default function CharacterScreen() {
  const insets = useSafeAreaInsets()
  const { account, connect } = useMobileWallet()
  const options = useLookOptions()
  const mine = useMyLook()
  const { token, signIn } = useSession()
  const qc = useQueryClient()
  const [name, setName] = useState('')
  const [color, setColor] = useState<string | null>(null)
  const [hat, setHat] = useState<HatKind>('none')
  const [voice, setVoice] = useState('professor')
  // A paid voice of the player's own (on-chain) is what speaks in shows; the house voice is only its backup.
  const profile = useMyProfile()
  const own = profile.data?.voice ?? null
  // With a voice of their own, the player still picks: their own (default) or any house voice.
  const [useHouse, setUseHouse] = useState(false)
  const [skin, setSkin] = useState('none')
  const [eyes, setEyes] = useState('none')
  const [effect, setEffect] = useState('none')
  const owned = useOwnedItems()
  const [loaded, setLoaded] = useState(false)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const [party, setParty] = useState(0)
  const [playing, setPlaying] = useState<string | null>(null)

  // Start from the saved character once it loads (or the wallet's default colour for a first-timer).
  useEffect(() => {
    if (loaded || !account || mine.isLoading) return
    const l = mine.data
    // Seeding the form once from the saved character (loaded is the guard), not a render loop.
    /* eslint-disable react-hooks/set-state-in-effect */
    setName(l?.name ?? '')
    setColor(l?.color ?? null)
    setHat((l?.hat as HatKind) ?? 'none')
    setVoice(l?.voice ?? 'professor')
    setUseHouse(Boolean(l?.useHouse))
    /* eslint-enable react-hooks/set-state-in-effect */
    setSkin(l?.skin ?? 'none')
    setEyes(l?.eyes ?? 'none')
    setEffect(l?.effect ?? 'none')
    setLoaded(true)
  }, [account, loaded, mine.data, mine.isLoading])

  // Leaving the screen stops a preview.
  useFocusEffect(useCallback(() => () => stopSound(), []))

  const blobColor = color ?? (account ? colorFor(account.address) : c.host)
  // Shop items this wallet owns, by slot (premium hats join the hat grid; skins, eyes and effects get their row).
  const ownedSet = new Set(owned.data ?? [])
  const mineIn = (slot: api.ShopSlot) => (options.data?.shop ?? []).filter((x) => x.slot === slot && ownedSet.has(x.itemId))
  const hatChoices = (options.data?.hats ?? []).filter((h) => !(options.data?.premiumHats ?? []).includes(h) || mineIn('hat').some((x) => x.id === h))

  // Tapping a voice selects it and plays its preview; tapping the one that is playing stops it. One shared player
  // (ui/sound.ts), so previews never overlap.
  const preview = async (id: string, url: string | null) => {
    void Haptics.selectionAsync()
    if (playing === id) {
      stopSound()
      setPlaying(null)
      return
    }
    setVoice(id)
    setUseHouse(true)
    if (!url) return
    try {
      setPlaying(id)
      await playSound(url, () => setPlaying((p) => (p === id ? null : p)))
    } catch {
      setPlaying(null)
    }
  }

  const save = async () => {
    if (!account) return void connect().catch(() => undefined)
    setBusy(true)
    setMsg(null)
    const look = { name: name.trim(), color: blobColor, hat, voice, skin, eyes, effect, useHouse: own ? useHouse : false }
    try {
      let t = token ?? (await signIn.mutateAsync())
      try {
        await api.saveLook(t, look)
      } catch (e) {
        // A day-old session: sign in again once and retry.
        if (!(e instanceof api.MimbarError) || e.code !== 'sign_in') throw e
        t = await signIn.mutateAsync()
        await api.saveLook(t, look)
      }
      await qc.invalidateQueries({ queryKey: ['mimbar', 'look'] })
      setParty((p) => p + 1)
      setMsg({ ok: true, text: 'Saved! Your blob wears this on stage in your next debate.' })
    } catch (e) {
      setMsg({ ok: false, text: friendlyError(e) })
    } finally {
      setBusy(false)
    }
  }

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <KeyboardAwareScrollView bottomOffset={24} contentContainerStyle={{ padding: 16, paddingTop: insets.top + 10, gap: 14, paddingBottom: 60 }} keyboardShouldPersistTaps="handled">
        <Pressable onPress={() => router.back()} hitSlop={12} accessibilityRole="button" accessibilityLabel="Back">
          <Text style={{ fontFamily: f.black, fontSize: 28, color: c.ink }}>‹</Text>
        </Pressable>

        {/* The preview: what stands on your podium */}
        <Card style={{ alignItems: 'center', gap: 8, paddingVertical: 22, backgroundColor: c.hostSoft, borderColor: c.host }}>
          <Blob color={blobColor} size={128} mood={playing ? 'talk' : 'happy'} hat={hat} skin={skin} eyes={eyes} effect={effect} />
          <Text style={{ fontFamily: f.black, fontSize: 26, color: c.ink }}>{name.trim() || 'Your name'}</Text>
          <Small>{own && !useHouse ? `${own.name} · your own voice` : (options.data?.voices.find((v) => v.id === voice)?.name ?? '')}</Small>
        </Card>

        {!account ? (
          <Card style={{ gap: 12 }}>
            <Body>Connect your wallet to make your character.</Body>
            <GameButton label="Connect wallet" onPress={() => void connect().catch(() => undefined)} />
          </Card>
        ) : null}

        <Label>Stage name</Label>
        <TextInput
          value={name}
          onChangeText={(t) => setName(t.slice(0, 20))}
          placeholder="e.g. Cocoanut"
          placeholderTextColor={c.muted}
          style={[s.input, { fontSize: 18 }]}
          maxLength={20}
          accessibilityLabel="Stage name"
        />

        <Label>Colour</Label>
        <HueBar value={blobColor} onChange={setColor} />
        <Small>Slide along the rainbow.</Small>

        <Label>Hat</Label>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
          {hatChoices.map((h) => {
            const on = h === hat
            return (
              <Pressable
                key={h}
                onPress={() => {
                  setHat(h)
                  void Haptics.selectionAsync()
                }}
                accessibilityRole="radio"
                accessibilityState={{ selected: on }}
                accessibilityLabel={`Hat: ${HAT_LABEL[h] ?? h}`}
                style={{ width: '22%', alignItems: 'center', paddingVertical: 8, borderRadius: 20, borderWidth: 3, borderColor: on ? c.host : c.line, backgroundColor: on ? c.hostSoft : '#fff' }}
              >
                {/* Fixed height, bottom-aligned: tall hats grow the blob's canvas upwards, so rows stay level. */}
                <View style={{ height: 52, justifyContent: 'flex-end' }}>
                  <Blob color={blobColor} size={44} hat={h} skin={skin} bounce={false} />
                </View>
                <Text style={{ fontFamily: f.bold, fontSize: 12, color: on ? c.hostDeep : c.ink2 }}>{HAT_LABEL[h] ?? h}</Text>
              </Pressable>
            )
          })}
        </View>
        <Small>The crown is not for sale: you win it on stage.</Small>

        <Label>Style · from the shop</Label>
        {(['skin', 'eyes', 'effect'] as const).map((slot) => {
          const items = mineIn(slot)
          const cur = slot === 'skin' ? skin : slot === 'eyes' ? eyes : effect
          const set = slot === 'skin' ? setSkin : slot === 'eyes' ? setEyes : setEffect
          return (
            <View key={slot} style={{ gap: 6 }}>
              <Small style={{ fontFamily: f.bold, color: c.ink2 }}>{slot === 'skin' ? 'Skin' : slot === 'eyes' ? 'Eyes' : 'Effect'}</Small>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {[{ id: 'none', name: 'None' }, ...items].map((x) => {
                  const on = cur === x.id
                  return (
                    <Pressable
                      key={x.id}
                      onPress={() => {
                        set(x.id)
                        void Haptics.selectionAsync()
                      }}
                      accessibilityRole="radio"
                      accessibilityState={{ selected: on }}
                      style={{ alignItems: 'center', paddingVertical: 6, paddingHorizontal: 10, borderRadius: 18, borderWidth: 3, borderColor: on ? c.host : c.line, backgroundColor: on ? c.hostSoft : '#fff' }}
                    >
                      <View style={{ height: 50, justifyContent: 'flex-end' }}>
                        <Blob color={blobColor} size={40} bounce={false} skin={slot === 'skin' ? x.id : skin} eyes={slot === 'eyes' ? x.id : 'none'} effect={slot === 'effect' ? x.id : 'none'} />
                      </View>
                      <Text style={{ fontFamily: f.bold, fontSize: 12, color: on ? c.hostDeep : c.ink2 }}>{x.name}</Text>
                    </Pressable>
                  )
                })}
              </View>
            </View>
          )
        })}
        <Pressable onPress={() => router.push('/shop')} accessibilityRole="button">
          <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: c.goldSoft, borderColor: c.gold }}>
            <Text style={{ fontSize: 28 }}>🛍</Text>
            <View style={{ flex: 1 }}>
              <Text style={{ fontFamily: f.bold, fontSize: 16, color: c.ink }}>Shop</Text>
              <Small>Glitter and galaxy skins, heart eyes, sparkle auras, a halo… paid in SKR.</Small>
            </View>
            <Text style={{ fontFamily: f.black, color: c.goldDeep, fontSize: 18 }}>›</Text>
          </Card>
        </Pressable>

        <Label>{own ? 'Voice' : 'Voice · free'}</Label>
        {own ? (
          <Pressable onPress={() => setUseHouse(false)} accessibilityRole="radio" accessibilityState={{ selected: !useHouse }}>
            <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, borderColor: !useHouse ? c.host : c.line, backgroundColor: !useHouse ? c.hostSoft : '#fff' }}>
              <Text style={{ fontSize: 22 }}>🎙</Text>
              <View style={{ flex: 1 }}>
                <Text style={{ fontFamily: f.bold, fontSize: 16, color: c.ink }}>{own.name}</Text>
                <Small>{`Your own voice (${own.kind === 'clone' ? 'AI clone' : 'designed'})`}</Small>
              </View>
              {!useHouse ? <Text style={{ fontFamily: f.black, color: c.host, fontSize: 18 }}>✓</Text> : null}
              <Pressable onPress={() => router.push('/voice')} hitSlop={10} accessibilityRole="button">
                <Text style={{ fontFamily: f.black, color: c.host, fontSize: 15 }}>Manage ›</Text>
              </Pressable>
            </Card>
          </Pressable>
        ) : null}
        {own ? <Small>Or pick a free house voice instead:</Small> : null}
        {options.isLoading ? <ActivityIndicator color={c.host} /> : null}
        {(options.data?.voices ?? []).map((v) => {
          const on = v.id === voice && (!own || useHouse)
          return (
            <Pressable key={v.id} onPress={() => void preview(v.id, v.preview)} accessibilityRole="radio" accessibilityState={{ selected: on }}>
              <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, borderColor: on ? c.host : c.line, backgroundColor: on ? c.hostSoft : '#fff' }}>
                <Text style={{ fontSize: 22 }}>{playing === v.id ? '🔊' : '▶️'}</Text>
                <View style={{ flex: 1 }}>
                  <Text style={{ fontFamily: f.bold, fontSize: 16, color: c.ink }}>{v.name}</Text>
                  <Small>{v.vibe}</Small>
                </View>
                {on ? <Text style={{ fontFamily: f.black, color: c.host, fontSize: 18 }}>✓</Text> : null}
              </Card>
            </Pressable>
          )
        })}

        {own ? null : (
        <Pressable onPress={() => router.push('/voice')} accessibilityRole="button">
          <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 12, borderStyle: 'dashed' }}>
            <Text style={{ fontSize: 28 }}>✨</Text>
            <View style={{ flex: 1 }}>
              <Text style={{ fontFamily: f.bold, fontSize: 16, color: c.ink }}>A voice of your own</Text>
              <Small>Design one from a description (0.50 USDC) or clone your own voice (1 USDC). Optional.</Small>
            </View>
            <Text style={{ fontFamily: f.black, color: c.host, fontSize: 18 }}>›</Text>
          </Card>
        </Pressable>
        )}

        <GameButton label={token ? 'Save my character' : 'Sign in & save'} busy={busy} onPress={save} />
        <Small style={{ textAlign: 'center' }}>Saving signs one message with your wallet: no transaction, no fee.</Small>
        {msg ? <Body style={{ color: msg.ok ? c.mintDeep : c.red, textAlign: 'center' }}>{msg.text}</Body> : null}
      </KeyboardAwareScrollView>
      {party ? <Confetti key={party} /> : null}
    </View>
  )
}
