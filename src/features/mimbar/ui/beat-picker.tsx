/**
 * Rap rooms: pick the beat under the verses. The studio's three (free), beats other players shared (free), your own,
 * or make a new one: pay 0.50 USDC on Solana (buy_beat), ElevenLabs Music makes it, and you can share it with
 * everyone. Previews play through the app's one shared player (ui/sound.ts).
 */
import { useState } from 'react'
import { ActivityIndicator, Pressable, Switch, Text, TextInput, View } from 'react-native'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useMobileWallet } from '@wallet-ui/react-native-kit'
import * as api from '../data-access/mimbar-api'
import { friendlyError } from '../data-access/mimbar-chain'
import { useMimbarProgram } from '../data-access/use-mimbar-program'
import { useMimbarConfig, useSession, useUsdc } from '../data-access/use-mimbar-queries'
import { Body, Card, Chip, GameButton, Label, Small, s } from './kit'
import { playSound, stopSound } from './sound'
import { c, f } from './theme'

const randomHex = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('')

export function BeatPicker({ value, onChange }: { value: string | null; onChange: (id: string) => void }) {
  const { account } = useMobileWallet()
  const config = useMimbarConfig()
  const usdc = useUsdc()
  const program = useMimbarProgram()
  const { token, signIn } = useSession()
  const qc = useQueryClient()
  const beats = useQuery({ queryKey: ['mimbar', 'beats', account?.address], queryFn: () => api.listBeats(account?.address) })
  const [playing, setPlaying] = useState<string | null>(null)
  const [making, setMaking] = useState(false)
  const [prompt, setPrompt] = useState('')
  const [title, setTitle] = useState('')
  const [share, setShare] = useState(true)
  const [busy, setBusy] = useState<string | null>(null)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const fee = beats.data?.fee ?? 0.5

  const play = async (b: api.BeatInfo) => {
    onChange(b.id)
    if (playing === b.id) {
      stopSound()
      setPlaying(null)
      return
    }
    setPlaying(b.id)
    await playSound(b.url, () => setPlaying((p) => (p === b.id ? null : p))).catch(() => setPlaying(null))
  }

  const withToken = async () => token ?? (await signIn.mutateAsync())
  const make = async () => {
    if (!config.data) return
    setMsg(null)
    const id = randomHex()
    try {
      setBusy('pay')
      await program.buyBeat.mutateAsync({ beatIdHex: id, usdcMint: config.data.usdcMint })
      setBusy('make')
      const t = await withToken()
      const b = await api.makeBeat(t, { beatId: id, prompt: prompt.trim(), title: title.trim(), share })
      await qc.invalidateQueries({ queryKey: ['mimbar', 'beats'] })
      onChange(b.id)
      setMaking(false)
      setPrompt('')
      setTitle('')
      setMsg({ ok: true, text: share ? 'Your beat is ready and shared with everyone 🎶' : 'Your beat is ready 🎶' })
    } catch (e) {
      setMsg({ ok: false, text: friendlyError(e) })
    } finally {
      setBusy(null)
    }
  }
  const toggleShare = async (b: api.BeatInfo) => {
    try {
      const t = await withToken()
      await api.shareBeat(t, b.id, !b.shared)
      await qc.invalidateQueries({ queryKey: ['mimbar', 'beats'] })
    } catch (e) {
      setMsg({ ok: false, text: friendlyError(e) })
    }
  }

  const row = (b: api.BeatInfo, own = false) => {
    const on = value === b.id
    return (
      <Pressable key={b.id} onPress={() => void play(b)} accessibilityRole="radio" accessibilityState={{ selected: on }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 10, borderRadius: 16, borderWidth: 3, borderColor: on ? c.host : c.line, backgroundColor: on ? c.hostSoft : '#fff' }}>
          <Text style={{ fontSize: 20 }}>{playing === b.id ? '🔊' : '▶️'}</Text>
          <Text style={{ flex: 1, fontFamily: f.bold, color: c.ink }}>{b.title}</Text>
          {own ? (
            <Pressable onPress={() => void toggleShare(b)} hitSlop={8} accessibilityRole="switch" accessibilityState={{ checked: b.shared }}>
              <Chip label={b.shared ? '🌍 Shared' : 'Share'} color={b.shared ? '#fff' : c.ink2} bg={b.shared ? c.mintDeep : c.line} />
            </Pressable>
          ) : null}
          {on ? <Text style={{ fontFamily: f.black, color: c.host }}>✓</Text> : null}
        </View>
      </Pressable>
    )
  }

  return (
    <View style={{ gap: 8 }}>
      <Label>Beat</Label>
      {beats.isLoading ? <ActivityIndicator color={c.host} /> : null}
      {beats.data?.studio.map((b) => row(b))}
      {beats.data?.mine.length ? <Small style={{ fontFamily: f.bold }}>Your beats</Small> : null}
      {beats.data?.mine.map((b) => row(b, true))}
      {beats.data?.shared.filter((b) => b.by !== account?.address).length ? <Small style={{ fontFamily: f.bold }}>Shared by players</Small> : null}
      {beats.data?.shared.filter((b) => b.by !== account?.address).map((b) => row(b))}
      {making ? (
        <Card style={{ gap: 8, borderColor: c.gold, backgroundColor: c.goldSoft }}>
          <Label>{`Make a new beat · ${fee.toFixed(2)} USDC`}</Label>
          <TextInput value={prompt} onChangeText={setPrompt} maxLength={200} placeholder="e.g. dark trap beat with heavy 808s" placeholderTextColor={c.muted} style={s.input} />
          <TextInput value={title} onChangeText={setTitle} maxLength={30} placeholder="Name it (optional)" placeholderTextColor={c.muted} style={s.input} />
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <Switch value={share} onValueChange={setShare} />
            <Body style={{ flex: 1 }}>Share it so everyone can use it for free</Body>
          </View>
          <GameButton label={busy === 'pay' ? 'Approve in your wallet…' : busy === 'make' ? 'Making your beat…' : `Pay ${fee.toFixed(2)} USDC & make it`} busy={!!busy} disabled={prompt.trim().length < 4 || (usdc.data ?? 0) < fee || !account} color={c.gold} deep={c.goldDeep} textColor={c.ink} onPress={() => void make()} />
          {(usdc.data ?? 0) < fee ? <Small>You need {fee.toFixed(2)} USDC: tap the coin at the top for 1 free devnet USDC.</Small> : <Small>Made by ElevenLabs Music in about a minute.</Small>}
        </Card>
      ) : (
        <GameButton small label={`＋ Make a new beat · ${fee.toFixed(2)} USDC`} color="#fff" deep={c.line} textColor={c.ink} onPress={() => setMaking(true)} />
      )}
      {msg ? <Body style={{ color: msg.ok ? c.mintDeep : c.red }}>{msg.text}</Body> : null}
    </View>
  )
}
