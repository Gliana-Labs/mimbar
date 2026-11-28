/**
 * The voice studio (ElevenLabs "Create Voices"): an optional, paid voice of your own.
 *
 *   My voice  clone YOUR OWN voice. The server gives a sentence with a fresh code; you read it aloud and keep
 *            talking for 30+ seconds; ElevenLabs speech-to-text must hear the code before anything is cloned. The
 *            recording is sent once and never stored. Only your own agent ever speaks with it.
 *   Design    describe a voice; ElevenLabs designs three; you pick one.
 *
 * Either way the wallet registers the voice on-chain (a hash of its id, never the id) and pays the fee there in
 * USDC: 0.50 for a designed voice, 1 for a clone (it costs us ElevenLabs credits). SKR is for stakes and bets. Unpaid voices are not used in shows. House
 * voices on the character screen are free. The wallet can delete its voice any time.
 */
import { useEffect, useState } from 'react'
import { ActivityIndicator, Pressable, ScrollView, Text, TextInput, View } from 'react-native'
import { router } from 'expo-router'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useQueryClient, useQuery } from '@tanstack/react-query'
import { File, Paths } from 'expo-file-system'
import {
  createAudioPlayer,
  RecordingPresets,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioRecorder,
  useAudioRecorderState,
  type AudioPlayer,
} from 'expo-audio'
import { useMobileWallet } from '@wallet-ui/react-native-kit'
import * as api from '../features/mimbar/data-access/mimbar-api'
import { friendlyError } from '../features/mimbar/data-access/mimbar-chain'
import { useMimbarConfig, useMyLook, useMyProfile, useSession, useUsdc } from '../features/mimbar/data-access/use-mimbar-queries'
import { useMimbarProgram } from '../features/mimbar/data-access/use-mimbar-program'
import { Blob } from '../features/mimbar/ui/blob'
import { Body, Card, Chip, GameButton, Label, Small, s } from '../features/mimbar/ui/kit'
import { c, colorFor, f } from '../features/mimbar/ui/theme'


const EXAMPLES = ['A calm British professor, warm, a little sarcastic', 'An excited sports commentator, fast and loud', 'A wise old Javanese storyteller, deep and slow', 'A confident young founder, crisp and upbeat']

export default function VoiceStudio() {
  const insets = useSafeAreaInsets()
  const { account, connect } = useMobileWallet()
  const config = useMimbarConfig()
  const { token, signIn } = useSession()
  const qc = useQueryClient()
  const program = useMimbarProgram()
  const [mode, setMode] = useState<'clone' | 'design'>('clone')
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const voice = useQuery({ enabled: !!token, queryKey: ['mimbar', 'myvoice', token], queryFn: () => api.myVoice(token!) })

  const profile = useMyProfile()
  const usdc = useUsdc()
  const look = useMyLook()
  // The program's fees (VOICE_FEE_DESIGNED / VOICE_FEE_CLONE), served by /api/config in whole USDC.
  const fees = config.data?.voiceFees ?? { designed: 0.5, clone: 1 }
  const usd = (n: number) => `${n.toFixed(2)} USDC`
  const [paying, setPaying] = useState(false)
  // Active = the voice the server holds is the one paid for on-chain.
  const active = !!voice.data && profile.data?.voice?.voiceHash === voice.data.voiceHash
  const feeOf = (kind: 'clone' | 'designed') => (kind === 'clone' ? fees.clone : fees.designed)
  const canAfford = (kind: 'clone' | 'designed') => (usdc.data ?? 0) >= feeOf(kind)

  // After a failure, re-read the config: if ElevenLabs refused for plan reasons the studio shows "off for now".
  const onPanelError = (t: string) => {
    setMsg({ ok: false, text: t })
    void qc.invalidateQueries({ queryKey: ['mimbar'] })
  }
  const registered = async (v: api.MyVoice) => {
    await qc.invalidateQueries({ queryKey: ['mimbar'] })
    if (!config.data) return
    setPaying(true)
    try {
      await program.registerVoice.mutateAsync({ kind: v.kind, name: v.name, voiceHash: v.voiceHash, mint: config.data.usdcMint })
      setMsg({ ok: true, text: `Paid ${usd(feeOf(v.kind))} and registered on Solana 🎉 Your agent speaks with it in your next debate.` })
    } catch (e) {
      setMsg({ ok: false, text: `Voice made, but not paid yet: ${friendlyError(e)}. Tap “Activate” to try again; until then your agent uses its house voice.` })
    } finally {
      setPaying(false)
      void profile.refetch()
    }
  }
  const remove = async () => {
    if (!token) return
    try {
      await api.deleteVoice(token)
      await program.closeVoice.mutateAsync(undefined).catch(() => undefined)
      await qc.invalidateQueries({ queryKey: ['mimbar'] })
      setMsg({ ok: true, text: 'Deleted at ElevenLabs and here. Back to a house voice.' })
    } catch (e) {
      setMsg({ ok: false, text: friendlyError(e) })
    }
  }

  return (
    <ScrollView contentContainerStyle={{ padding: 16, paddingTop: insets.top + 10, gap: 14, paddingBottom: 60 }} keyboardShouldPersistTaps="handled">
      <Pressable onPress={() => router.back()} hitSlop={12} accessibilityRole="button" accessibilityLabel="Back">
        <Text style={{ fontFamily: f.black, fontSize: 28, color: c.ink }}>‹</Text>
      </Pressable>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Blob color={look.data?.color ?? (account ? colorFor(account.address) : c.host)} hat={look.data?.hat} skin={look.data?.skin} eyes={look.data?.eyes} effect={look.data?.effect} size={72} mood="talk" />
        <View style={{ flex: 1 }}>
          <Text style={{ fontFamily: f.black, fontSize: 30, color: c.ink }}>Voice studio</Text>
          <Small>Give your debate agent a voice. Powered by ElevenLabs.</Small>
        </View>
      </View>

      {!account || !token ? (
        <Card style={{ gap: 12, backgroundColor: c.hostSoft, borderColor: c.host }}>
          <Body>Sign in with your wallet: one signed message, no transaction, no fee.</Body>
          <GameButton label={account ? 'Sign in with wallet' : 'Connect wallet'} busy={signIn.isPending} onPress={() => (account ? signIn.mutate() : void connect().catch(() => undefined))} />
          {signIn.isError ? <Body style={{ color: c.red }}>{friendlyError(signIn.error)}</Body> : null}
        </Card>
      ) : (
        <>
          {config.data && !config.data.voices ? (
            <Card style={{ backgroundColor: c.goldSoft, borderColor: c.gold }}>
              <Body>Custom voices are switched off for now. Your agent still speaks with a free house voice: pick one on your character page.</Body>
            </Card>
          ) : null}
          {voice.data ? (
            <Card style={{ gap: 8, borderColor: c.mint, backgroundColor: '#E9FBF3' }}>
              <Label>Your agent's voice</Label>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Text style={{ fontFamily: f.bold, fontSize: 20, color: c.ink, flex: 1 }}>{voice.data.name}</Text>
                <Chip label={voice.data.kind === 'clone' ? '🎙 YOUR VOICE' : '🎨 DESIGNED'} color="#fff" bg={c.mintDeep} />
              </View>
              {active ? (
                <Small>✓ Paid and active on Solana.</Small>
              ) : (
                <GameButton
                  label={`Activate · ${usd(feeOf(voice.data.kind))}`}
                  color={c.gold}
                  deep={c.goldDeep}
                  textColor={c.ink}
                  busy={paying}
                  disabled={!canAfford(voice.data.kind)}
                  onPress={() => void registered(voice.data!)}
                />
              )}
              {!active && !canAfford(voice.data.kind) ? <Small>Not enough USDC: tap the coin at the top for 1 free devnet USDC, or get more at faucet.circle.com (Solana devnet).</Small> : null}
              <GameButton small label="Delete this voice" color="#fff" deep={c.line} textColor={c.red} onPress={remove} />
              <Small>Making a new one replaces it.</Small>
            </Card>
          ) : null}

          <View style={{ flexDirection: 'row', gap: 10 }}>
            {(
              [
                ['clone', 'My voice', 'clone your own', '🎙'],
                ['design', 'Design', 'from a description', '🎨'],
              ] as const
            ).map(([k, title, sub, icon]) => {
              const on = mode === k
              return (
                <Pressable key={k} onPress={() => setMode(k)} accessibilityRole="tab" accessibilityState={{ selected: on }} style={{ flex: 1, padding: 14, borderRadius: 22, borderWidth: 3, borderColor: on ? c.host : c.line, backgroundColor: on ? c.hostSoft : '#fff', gap: 2 }}>
                  <Text style={{ fontSize: 24 }}>{icon}</Text>
                  <Text style={{ fontFamily: f.black, fontSize: 18, color: on ? c.hostDeep : c.ink2 }}>{title}</Text>
                  <Small>{sub}</Small>
                  <Chip label={`💵 ${usd(k === 'clone' ? fees.clone : fees.designed)}`} color={c.ink} bg={c.goldSoft} style={{ alignSelf: 'flex-start', marginTop: 4 }} />
                </Pressable>
              )
            })}
          </View>
          {!canAfford(mode === 'clone' ? 'clone' : 'designed') ? (
            <Card style={{ backgroundColor: c.goldSoft, borderColor: c.gold }}>
              <Body>
                {mode === 'clone' ? 'Cloning' : 'Designing'} a voice costs {usd(mode === 'clone' ? fees.clone : fees.designed)}, paid on Solana when you save it. You have {usd(usdc.data ?? 0)}. Tap the coin at the top for 1 free devnet USDC, get more at faucet.circle.com (Solana devnet), or pick a free house voice on your character page.
              </Body>
            </Card>
          ) : null}
          {mode === 'clone' ? <ClonePanel token={token} canPay={canAfford('clone') && config.data?.voices !== false} onDone={registered} onError={onPanelError} /> : <DesignPanel token={token} canPay={canAfford('designed') && config.data?.voices !== false} onDone={registered} onError={onPanelError} />}
        </>
      )}
      {msg ? <Body style={{ color: msg.ok ? c.mintDeep : c.red }}>{msg.text}</Body> : null}
    </ScrollView>
  )
}

function ClonePanel({ token, canPay, onDone, onError }: { token: string; canPay: boolean; onDone: (v: api.MyVoice) => Promise<void>; onError: (t: string) => void }) {
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY)
  const rec = useAudioRecorderState(recorder, 250)
  const [consent, setConsent] = useState<{ code: string; sentence: string; after: string } | null>(null)
  const [agree, setAgree] = useState(false)
  const [uri, setUri] = useState<string | null>(null)
  const [name, setName] = useState('My voice')
  const [busy, setBusy] = useState(false)
  const secs = Math.floor((rec.durationMillis ?? 0) / 1000)

  const start = async () => {
    try {
      const perm = await requestRecordingPermissionsAsync()
      if (!perm.granted) return onError('Microphone permission is needed to clone your voice.')
      setConsent(await api.consentCode(token))
      setUri(null)
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true })
      await recorder.prepareToRecordAsync()
      recorder.record()
    } catch (e) {
      onError(friendlyError(e))
    }
  }
  const stop = async () => {
    await recorder.stop()
    await setAudioModeAsync({ allowsRecording: false })
    setUri(recorder.uri)
  }
  const upload = async () => {
    if (!uri) return
    setBusy(true)
    try {
      const v = await api.cloneVoice(token, uri, name.trim() || 'My voice')
      // The recording leaves the phone too: it was only ever for the clone.
      try {
        new File(uri).delete()
      } catch {
        /* already gone */
      }
      setUri(null)
      setConsent(null)
      await onDone(v)
    } catch (e) {
      onError(friendlyError(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card style={{ gap: 12 }}>
      <Label>Clone your own voice</Label>
      <Small>
        Only your own voice. You read a consent sentence with a one-time code, and ElevenLabs must hear that code before anything is cloned. The recording is sent once and not stored; delete the clone any time. It only ever speaks for your own agent, labelled “AI voice”.
      </Small>
      <Pressable onPress={() => setAgree(!agree)} style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }} accessibilityRole="checkbox" accessibilityState={{ checked: agree }}>
        <View style={{ width: 28, height: 28, borderRadius: 9, borderWidth: 3, borderColor: agree ? c.host : c.muted, backgroundColor: agree ? c.host : '#fff', alignItems: 'center', justifyContent: 'center' }}>
          {agree ? <Text style={{ color: '#fff', fontFamily: f.black }}>✓</Text> : null}
        </View>
        <Body style={{ flex: 1 }}>This is my own voice and I agree to it being cloned for my Mimbar agent.</Body>
      </Pressable>
      {rec.isRecording && consent ? (
        <View style={{ backgroundColor: c.contraSoft, borderRadius: 22, borderWidth: 3, borderColor: c.contra, padding: 14, gap: 8 }}>
          <Text style={{ fontFamily: f.black, color: c.contraDeep, letterSpacing: 1.2 }}>● REC {secs}s</Text>
          <Text style={{ fontFamily: f.bold, fontSize: 20, color: c.ink, lineHeight: 28 }}>“{consent.sentence}”</Text>
          <Small>{consent.after}</Small>
          <GameButton label={secs < 30 ? `Keep talking… ${30 - secs}s` : 'Stop recording'} onPress={stop} disabled={secs < 30} color={c.contra} deep={c.contraDeep} />
        </View>
      ) : uri ? (
        <View style={{ gap: 10 }}>
          <Body>Recorded {secs}s 🎉</Body>
          <TextInput value={name} onChangeText={setName} maxLength={40} placeholder="Voice name" placeholderTextColor={c.muted} style={s.input} />
          <GameButton label="Clone my voice" onPress={upload} busy={busy} />
          <GameButton small label="Record again" color="#fff" deep={c.line} textColor={c.ink2} onPress={start} />
        </View>
      ) : (
        <GameButton label="🎙  Start recording" onPress={start} disabled={!agree || !canPay} color={c.contra} deep={c.contraDeep} />
      )}
    </Card>
  )
}

function DesignPanel({ token, canPay, onDone, onError }: { token: string; canPay: boolean; onDone: (v: api.MyVoice) => Promise<void>; onError: (t: string) => void }) {
  const [description, setDescription] = useState('')
  const [previews, setPreviews] = useState<api.VoicePreview[] | null>(null)
  const [chosen, setChosen] = useState<string | null>(null)
  const [name, setName] = useState('')
  const [busy, setBusy] = useState<string | null>(null)
  const [player, setPlayer] = useState<AudioPlayer | null>(null)
  useEffect(() => () => player?.remove(), [player])

  const design = async () => {
    setBusy('design')
    setPreviews(null)
    setChosen(null)
    try {
      setPreviews((await api.designVoice(token, description.trim())).previews)
    } catch (e) {
      onError(friendlyError(e))
    } finally {
      setBusy(null)
    }
  }
  const play = async (p: api.VoicePreview) => {
    setChosen(p.generatedVoiceId)
    try {
      const file = new File(Paths.cache, `mimbar-preview-${p.generatedVoiceId}.mp3`)
      if (!file.exists) file.write(p.audioBase64, { encoding: 'base64' })
      player?.remove()
      await setAudioModeAsync({ playsInSilentMode: true })
      const pl = createAudioPlayer({ uri: file.uri })
      setPlayer(pl)
      pl.play()
    } catch (e) {
      onError(friendlyError(e))
    }
  }
  const save = async () => {
    if (!chosen) return
    setBusy('save')
    try {
      const v = await api.saveVoice(token, chosen, name.trim() || description.trim().slice(0, 30), description.trim())
      setPreviews(null)
      await onDone(v)
    } catch (e) {
      onError(friendlyError(e))
    } finally {
      setBusy(null)
    }
  }

  return (
    <Card style={{ gap: 12 }}>
      <Label>Describe a voice</Label>
      <TextInput value={description} onChangeText={setDescription} multiline maxLength={400} placeholder="Who is speaking? Age, accent, mood, pace…" placeholderTextColor={c.muted} style={[s.input, { minHeight: 86, textAlignVertical: 'top' }]} />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
        {EXAMPLES.map((e) => (
          <Pressable key={e} onPress={() => setDescription(e)} style={{ borderRadius: 999, borderWidth: 2, borderColor: c.line, paddingHorizontal: 10, paddingVertical: 6, backgroundColor: '#fff' }}>
            <Text style={{ fontFamily: f.medium, fontSize: 12, color: c.ink2 }}>{e}</Text>
          </Pressable>
        ))}
      </View>
      <GameButton label="🎨  Design 3 voices" onPress={design} busy={busy === 'design'} disabled={description.trim().length < 12 || !canPay} />
      {busy === 'design' ? <Small style={{ textAlign: 'center' }}>Mixing voices… about 10 seconds</Small> : null}
      {previews ? (
        <View style={{ gap: 8 }}>
          <Label>Tap to listen, then keep one</Label>
          {previews.map((p, i) => {
            const on = chosen === p.generatedVoiceId
            return (
              <Pressable key={p.generatedVoiceId} onPress={() => void play(p)} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: 20, borderWidth: 3, borderColor: on ? c.host : c.line, backgroundColor: on ? c.hostSoft : '#fff' }}>
                <Blob color={[c.pro, c.contra, c.gold][i % 3]} size={40} mood={on ? 'talk' : 'happy'} bounce={on} />
                <Text style={{ fontFamily: f.bold, fontSize: 16, color: c.ink, flex: 1 }}>▶ Voice {i + 1}</Text>
                {on ? <Chip label="CHOSEN" color="#fff" bg={c.host} /> : null}
              </Pressable>
            )
          })}
          <TextInput value={name} onChangeText={setName} maxLength={40} placeholder="Name this voice" placeholderTextColor={c.muted} style={s.input} />
          {busy === 'save' ? <ActivityIndicator color={c.host} /> : <GameButton label="Keep this voice" onPress={save} disabled={!chosen} color={c.mint} deep={c.mintDeep} />}
        </View>
      ) : null}
    </Card>
  )
}
