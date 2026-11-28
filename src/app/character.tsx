/**
 * My character: the blob that stands on your podium. Colour, hat, stage name and a voice, all free. The lists come
 * from the server (GET /api/look) so the app and the 3D stage always offer the same things. Saving needs the
 * wallet sign-in (one signed message, no transaction, no fee). A voice of your own (designed or cloned) is the
 * paid, optional extra in the voice studio.
 */
import { useEffect, useRef, useState } from 'react'
import { ActivityIndicator, Pressable, ScrollView, Text, TextInput, View } from 'react-native'
import { router } from 'expo-router'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useQueryClient } from '@tanstack/react-query'
import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio'
import * as Haptics from 'expo-haptics'
import { useMobileWallet } from '@wallet-ui/react-native-kit'
import * as api from '../features/mimbar/data-access/mimbar-api'
import { friendlyError } from '../features/mimbar/data-access/mimbar-chain'
import { useLookOptions, useMyLook, useSession } from '../features/mimbar/data-access/use-mimbar-queries'
import { Blob, type HatKind } from '../features/mimbar/ui/blob'
import { Confetti } from '../features/mimbar/ui/confetti'
import { Body, Card, GameButton, Label, Small, s } from '../features/mimbar/ui/kit'
import { c, colorFor, f } from '../features/mimbar/ui/theme'

const HAT_LABEL: Record<string, string> = {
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
  const [loaded, setLoaded] = useState(false)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const [party, setParty] = useState(0)
  const [playing, setPlaying] = useState<string | null>(null)
  const player = useRef<AudioPlayer | null>(null)

  // Start from the saved character once it loads (or the wallet's default colour for a first-timer).
  useEffect(() => {
    if (loaded || !account || mine.isLoading) return
    const l = mine.data
    setName(l?.name ?? '')
    setColor(l?.color ?? null)
    setHat((l?.hat as HatKind) ?? 'none')
    setVoice(l?.voice ?? 'professor')
    setLoaded(true)
  }, [account, loaded, mine.data, mine.isLoading])

  useEffect(() => () => player.current?.remove(), [])

  const blobColor = color ?? (account ? colorFor(account.address) : c.host)

  const preview = async (id: string, url: string | null) => {
    setVoice(id)
    void Haptics.selectionAsync()
    if (!url) return
    try {
      player.current?.remove()
      await setAudioModeAsync({ playsInSilentMode: true })
      const pl = createAudioPlayer({ uri: url })
      player.current = pl
      setPlaying(id)
      pl.addListener('playbackStatusUpdate', (st) => {
        if (st.didJustFinish) setPlaying(null)
      })
      pl.play()
    } catch {
      setPlaying(null)
    }
  }

  const save = async () => {
    if (!account) return void connect().catch(() => undefined)
    setBusy(true)
    setMsg(null)
    const look = { name: name.trim(), color: blobColor, hat, voice }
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
      <ScrollView contentContainerStyle={{ padding: 16, paddingTop: insets.top + 10, gap: 14, paddingBottom: 60 }} keyboardShouldPersistTaps="handled">
        <Pressable onPress={() => router.back()} hitSlop={12} accessibilityRole="button" accessibilityLabel="Back">
          <Text style={{ fontFamily: f.black, fontSize: 28, color: c.ink }}>‹</Text>
        </Pressable>

        {/* The preview: what stands on your podium */}
        <Card style={{ alignItems: 'center', gap: 8, paddingVertical: 22, backgroundColor: c.hostSoft, borderColor: c.host }}>
          <Blob color={blobColor} size={128} mood={playing ? 'talk' : 'happy'} hat={hat} />
          <Text style={{ fontFamily: f.black, fontSize: 26, color: c.ink }}>{name.trim() || 'Your name'}</Text>
          <Small>{options.data?.voices.find((v) => v.id === voice)?.name ?? ''}</Small>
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
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
          {(options.data?.colors ?? []).map((col) => {
            const on = col === blobColor
            return (
              <Pressable
                key={col}
                onPress={() => {
                  setColor(col)
                  void Haptics.selectionAsync()
                }}
                accessibilityRole="radio"
                accessibilityState={{ selected: on }}
                accessibilityLabel={`Colour ${col}`}
                style={{ width: 48, height: 48, borderRadius: 24, backgroundColor: col, borderWidth: on ? 4 : 0, borderColor: c.ink, alignItems: 'center', justifyContent: 'center' }}
              >
                {on ? <Text style={{ color: '#fff', fontFamily: f.black, fontSize: 20 }}>✓</Text> : null}
              </Pressable>
            )
          })}
        </View>

        <Label>Hat</Label>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
          {(options.data?.hats ?? []).map((h) => {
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
                  <Blob color={blobColor} size={44} hat={h} bounce={false} />
                </View>
                <Text style={{ fontFamily: f.bold, fontSize: 12, color: on ? c.hostDeep : c.ink2 }}>{HAT_LABEL[h] ?? h}</Text>
              </Pressable>
            )
          })}
        </View>
        <Small>The crown is not for sale: you win it on stage.</Small>

        <Label>Voice · free</Label>
        {options.isLoading ? <ActivityIndicator color={c.host} /> : null}
        {(options.data?.voices ?? []).map((v) => {
          const on = v.id === voice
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

        <Pressable onPress={() => router.push('/voice')} accessibilityRole="button">
          <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 12, borderStyle: 'dashed' }}>
            <Text style={{ fontSize: 28 }}>✨</Text>
            <View style={{ flex: 1 }}>
              <Text style={{ fontFamily: f.bold, fontSize: 16, color: c.ink }}>A voice of your own</Text>
              <Small>Design one from a description (10 tSKR) or clone your own voice (25 tSKR). Optional.</Small>
            </View>
            <Text style={{ fontFamily: f.black, color: c.host, fontSize: 18 }}>›</Text>
          </Card>
        </Pressable>

        <GameButton label={token ? 'Save my character' : 'Sign in & save'} busy={busy} onPress={save} />
        <Small style={{ textAlign: 'center' }}>Saving signs one message with your wallet: no transaction, no fee.</Small>
        {msg ? <Body style={{ color: msg.ok ? c.mintDeep : c.red, textAlign: 'center' }}>{msg.text}</Body> : null}
      </ScrollView>
      {party ? <Confetti key={party} /> : null}
    </View>
  )
}
