import { KeyboardAwareScrollView } from 'react-native-keyboard-controller'
import { useState } from 'react'
import { Pressable, Switch, Text, TextInput, View } from 'react-native'
import { router, useLocalSearchParams } from 'expo-router'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useMobileWallet } from '@wallet-ui/react-native-kit'
import * as api from '../features/mimbar/data-access/mimbar-api'
import { friendlyError } from '../features/mimbar/data-access/mimbar-chain'
import { useLookOptions, useMimbarConfig, useMode, useMyLook, useMyProfile, useSession, useTskr, useUsdc } from '../features/mimbar/data-access/use-mimbar-queries'
import { StageBadge, STAGES } from '../features/mimbar/ui/stage-badge'
import { MeOnStage } from '../features/mimbar/ui/me-row'
import { BeatPicker } from '../features/mimbar/ui/beat-picker'
import { BoostAmount, confirmBoost } from '../features/mimbar/ui/boost-amount'
import { playSound, stopSound } from '../features/mimbar/ui/sound'
import { useMimbarProgram } from '../features/mimbar/data-access/use-mimbar-program'
import { Blob } from '../features/mimbar/ui/blob'
import { Body, Card, GameButton, Label, Small, s } from '../features/mimbar/ui/kit'
import { c, f, sideColor, sideDeep, sideSoft, type Side } from '../features/mimbar/ui/theme'

const STAKES = [0, 10, 25, 50, 100]

/** Open a room: pick a side, say why, choose a stake. The reason's hash goes on-chain; the agent argues from it. */
export default function Create() {
  const insets = useSafeAreaInsets()
  const { topic = '', topicId, mode = 'debate', side: sideParam } = useLocalSearchParams<{ topic: string; topicId?: string; mode?: string; side?: Side }>()
  // The show format decides the side names and what the player writes (server modes.ts).
  const md = useMode(mode)
  const sideName = (k: Side) => md.sides[k]
  const { account, connect } = useMobileWallet()
  const config = useMimbarConfig()
  const tskr = useTskr()
  const program = useMimbarProgram()
  const [side, setSide] = useState<Side>(sideParam === 'contra' ? 'contra' : 'pro')
  const [reason, setReason] = useState('')
  const [stake, setStake] = useState(10)
  // The stage (debate background): free, the creator's pick (server/src/look.ts THEMES).
  const [theme, setTheme] = useState('candy')
  // Rap rooms: the beat under the verses (studio, shared or your own; null = a studio beat picked for the room).
  const [beat, setBeat] = useState<string | null>(null)
  const [step, setStep] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  // Boost at creation: pinned first in every room list for an hour, paid right after the room opens (0.50 USDC).
  const [boost, setBoost] = useState(false)
  const [boostAmt, setBoostAmt] = useState(0.5)
  // How long bets stay open after an opponent joins, so the creator can gather a crowd (server: env.ts WAIT_CHOICES_S).
  const [wait, setWait] = useState(60)
  // The voice that will speak (ElevenLabs): their own unless they picked a house voice in their character; "Hear it"
  // plays a short sample (house voices: the cached preview; their own: a sample made once and cached).
  const profile = useMyProfile()
  const look = useMyLook()
  const options = useLookOptions()
  const ownVoice = profile.data?.voice && !look.data?.useHouse ? profile.data.voice : null
  const houseVoice = options.data?.voices.find((v) => v.id === look.data?.voice) ?? options.data?.voices[0]
  const [hearing, setHearing] = useState(false)
  const hear = async () => {
    if (hearing) return void (stopSound(), setHearing(false))
    try {
      const url = ownVoice && account ? (await api.voiceSample(account.address)).url : houseVoice?.preview
      if (!url) return
      setHearing(true)
      await playSound(url, () => setHearing(false))
    } catch {
      setHearing(false)
    }
  }
  const usdc = useUsdc()
  const { token, signIn } = useSession()

  const open = async () => {
    if (!account) return void connect().catch(() => undefined)
    if (!config.data) return
    // Ask about a big boost before anything is signed (the room and the boost follow each other).
    if (boost && !(await confirmBoost(boostAmt))) return
    setError(null)
    try {
      setStep('Approve in your wallet…')
      const room = (await program.createRoom.mutateAsync({
        mint: config.data.mint,
        topic,
        side,
        reason: reason.trim(),
        stakeTokens: stake,
      })) as string
      setStep('Telling the studio…')
      await api.syncRoom({ room, topic, topicId, theme, mode: md.id, wait, ...(beat ? { beat } : {}) })
      await api.syncRoom({ room, side, reason: reason.trim() })
      if (boost) {
        // Paid after the room exists; a failed boost never blocks the room (it can be boosted again from the room).
        try {
          setStep('Boosting: approve in your wallet…')
          const promoId = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('')
          await program.buyBoost.mutateAsync({ promoIdHex: promoId, usdcMint: config.data.usdcMint, amountUsdc: boostAmt })
          const t = token ?? (await signIn.mutateAsync())
          for (let i = 0; i < 3; i++) {
            try {
              await api.applyPromo(t, { kind: 'boost', promoId, room })
              break
            } catch (e) {
              if (i === 2) throw e
              await new Promise((r) => setTimeout(r, 1500))
            }
          }
        } catch {
          /* the room is open; the creator can boost it from the room */
        }
      }
      router.replace(`/room/${room}`)
    } catch (e) {
      setError(friendlyError(e))
    } finally {
      setStep(null)
    }
  }

  const notEnough = stake > 0 && tskr.data !== undefined && tskr.data < stake
  return (
    <KeyboardAwareScrollView
      bottomOffset={24}
      contentContainerStyle={{ padding: 16, paddingTop: insets.top + 10, gap: 16, paddingBottom: 60 }}
      keyboardShouldPersistTaps="handled"
    >
      <Pressable onPress={() => router.back()} hitSlop={12} accessibilityRole="button" accessibilityLabel="Back">
        <Text style={{ fontFamily: f.black, fontSize: 28, color: c.ink }}>‹</Text>
      </Pressable>
      <Card style={{ backgroundColor: c.hostSoft, borderColor: c.host, gap: 6 }}>
        <Label>{`${md.emoji} ${md.name} · the ${md.noun}`}</Label>
        <Text style={{ fontFamily: f.bold, fontSize: 22, color: c.ink, lineHeight: 28 }}>{topic}</Text>
      </Card>

      <View>
        <Label>Your side</Label>
        <View style={{ flexDirection: 'row', gap: 12 }}>
          {(['pro', 'contra'] as Side[]).map((k) => {
            const on = side === k
            return (
              <Pressable
                key={k}
                onPress={() => setSide(k)}
                accessibilityRole="radio"
                accessibilityState={{ selected: on }}
                style={{
                  flex: 1,
                  alignItems: 'center',
                  gap: 6,
                  paddingVertical: 16,
                  borderRadius: 26,
                  borderWidth: 4,
                  borderColor: on ? sideColor(k) : c.line,
                  backgroundColor: on ? sideSoft(k) : '#fff',
                  transform: [{ scale: on ? 1.02 : 1 }],
                }}
              >
                <Blob color={sideColor(k)} size={on ? 74 : 60} mood={on ? 'talk' : 'happy'} mic={on} bounce={on} />
                <Text style={{ fontFamily: f.black, fontSize: 22, color: sideDeep(k), letterSpacing: 1.5 }}>
                  {sideName(k)}
                </Text>
                <Small>{md.id === 'debate' ? (k === 'pro' ? 'For the motion' : 'Against it') : md.id === 'court' ? (k === 'pro' ? 'Guilty' : 'Not guilty') : md.id === 'roast' ? (k === 'pro' ? 'Loves it' : 'Roasts it') : 'Your agent'}</Small>
              </Pressable>
            )
          })}
        </View>
      </View>

      <View>
        <Label>{md.id === 'debate' ? 'Why? Your agent builds on this' : 'Your idea · your agent builds on it'}</Label>
        <TextInput
          value={reason}
          onChangeText={setReason}
          multiline
          maxLength={280}
          placeholder={md.reasonHint}
          placeholderTextColor={c.muted}
          style={[s.input, { minHeight: 100, textAlignVertical: 'top' }]}
        />
        <Small style={{ textAlign: 'right', marginTop: 4 }}>{reason.length}/280 · its fingerprint goes on-chain</Small>
      </View>

      <View>
        <Label>You on stage</Label>
        <MeOnStage />
      </View>

      <View>
        {md.id === 'rap' ? <BeatPicker value={beat} onChange={setBeat} /> : null}

        <Label>Start the show</Label>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {[[60, '1 min'], [300, '5 min'], [900, '15 min']].map(([v, label]) => {
            const on = wait === v
            return (
              <Pressable key={v} onPress={() => setWait(Number(v))} accessibilityRole="radio" accessibilityState={{ selected: on }} style={{ flex: 1 }}>
                <View style={{ paddingVertical: 12, borderRadius: 16, borderWidth: 3, alignItems: 'center', borderColor: on ? c.host : c.line, backgroundColor: on ? c.hostSoft : '#fff' }}>
                  <Text style={{ fontFamily: f.bold, color: on ? c.hostDeep : c.ink2 }}>{label}</Text>
                </View>
              </Pressable>
            )
          })}
        </View>
        <Small>After someone joins, bets stay open this long: time to share the room and gather a crowd.</Small>

        <Label>Stage</Label>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
          {Object.keys(STAGES).map((id) => {
            const on = theme === id
            return (
              <Pressable
                key={id}
                onPress={() => setTheme(id)}
                accessibilityRole="radio"
                accessibilityState={{ selected: on }}
                accessibilityLabel={STAGES[id].name}
                style={{ padding: 4, borderRadius: 22, borderWidth: 3, borderColor: on ? c.host : 'transparent' }}
              >
                <StageBadge id={id} width={100} height={70} />
                <Small style={{ textAlign: 'center', marginTop: 2 }}>{on ? '✓ chosen' : 'tap to pick'}</Small>
              </Pressable>
            )
          })}
        </View>

        <Label>Stake · the winner takes both</Label>
        <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
          {STAKES.map((v) => {
            const on = stake === v
            return (
              <Pressable
                key={v}
                onPress={() => setStake(v)}
                accessibilityRole="radio"
                accessibilityState={{ selected: on }}
                style={{
                  paddingHorizontal: 16,
                  paddingVertical: 10,
                  borderRadius: 18,
                  borderWidth: 3,
                  borderColor: on ? c.gold : c.line,
                  backgroundColor: on ? c.goldSoft : '#fff',
                }}
              >
                <Text style={{ fontFamily: f.black, fontSize: 16, color: on ? c.goldDeep : c.ink2 }}>
                  {v === 0 ? 'Free' : `🪙 ${v}`}
                </Text>
              </Pressable>
            )
          })}
        </View>
        {notEnough ? (
          <Small style={{ color: c.red, marginTop: 6 }}>
            You have {Math.floor(tskr.data ?? 0)} tSKR. Tap the coin at the top for 100 more.
          </Small>
        ) : null}
      </View>


      <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <Text style={{ fontSize: 26 }}>🎙</Text>
        <View style={{ flex: 1 }}>
          <Body style={{ fontFamily: f.bold }}>{`Your agent's voice: ${ownVoice ? ownVoice.name : (houseVoice?.name ?? 'house voice')}`}</Body>
          <Small>{`${ownVoice ? (ownVoice.kind === 'clone' ? 'Your cloned voice' : 'Your designed voice') : 'Free house voice'} · ElevenLabs`}</Small>
        </View>
        <Pressable onPress={() => void hear()} hitSlop={8} accessibilityRole="button" accessibilityLabel="Hear the voice">
          <Text style={{ fontFamily: f.black, color: c.host }}>{hearing ? '■ Stop' : '▶ Hear it'}</Text>
        </Pressable>
        <Pressable onPress={() => router.push('/character')} hitSlop={8} accessibilityRole="button" accessibilityLabel="Change the voice">
          <Text style={{ fontFamily: f.black, color: c.host }}>Change ›</Text>
        </Pressable>
      </Card>

      <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 10, borderColor: c.gold, backgroundColor: boost ? c.goldSoft : '#fff' }}>
        <Text style={{ fontSize: 26 }}>⭐</Text>
        <View style={{ flex: 1 }}>
          <Body style={{ fontFamily: f.bold }}>{`Boost to the top${boost ? ` · ${boostAmt.toFixed(2)} USDC` : ''}`}</Body>
          <Small>{(usdc.data ?? 0) < 0.5 ? 'You need 0.50 USDC: tap the coin on Today for 1 free devnet USDC.' : 'First in every room list for an hour: more opponents, more bets.'}</Small>
        </View>
        <Switch value={boost} onValueChange={setBoost} disabled={(usdc.data ?? 0) < 0.5} accessibilityLabel="Boost this room" />
      </Card>
      {boost ? <BoostAmount value={boostAmt} onChange={setBoostAmt} /> : null}

      {error ? <Body style={{ color: c.red }}>{error}</Body> : null}
      <GameButton
        label={step ?? (account ? `Open the room${stake ? ` · 🪙 ${stake}` : ''}` : 'Connect wallet')}
        onPress={open}
        busy={!!step}
        disabled={account ? reason.trim().length < 10 || !config.data || notEnough : false}
        color={sideColor(side)}
        deep={sideDeep(side)}
      />
      <Small style={{ textAlign: 'center' }}>
        Test tokens on devnet only. A room nobody joins can be cancelled for a full refund.
      </Small>
    </KeyboardAwareScrollView>
  )
}
