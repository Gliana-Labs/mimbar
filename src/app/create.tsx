import { KeyboardAwareScrollView } from 'react-native-keyboard-controller'
import { useEffect, useState } from 'react'
import { Pressable, Text, TextInput, View } from 'react-native'
import { router, useLocalSearchParams } from 'expo-router'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useMobileWallet } from '@wallet-ui/react-native-kit'
import * as api from '../features/mimbar/data-access/mimbar-api'
import { friendlyError } from '../features/mimbar/data-access/mimbar-chain'
import { useMimbarConfig, useMyLook, useTskr } from '../features/mimbar/data-access/use-mimbar-queries'
import { StageBadge, STAGES } from '../features/mimbar/ui/stage-badge'
import { useMimbarProgram } from '../features/mimbar/data-access/use-mimbar-program'
import { Blob } from '../features/mimbar/ui/blob'
import { Body, Card, GameButton, Label, Small, s } from '../features/mimbar/ui/kit'
import { c, colorFor, f, sideColor, sideDeep, sideName, sideSoft, type Side } from '../features/mimbar/ui/theme'

const STAKES = [0, 10, 25, 50, 100]

/** Open a room: pick a side, say why, choose a stake. The reason's hash goes on-chain; the agent argues from it. */
export default function Create() {
  const insets = useSafeAreaInsets()
  const { topic = '', topicId } = useLocalSearchParams<{ topic: string; topicId?: string }>()
  const { account, connect } = useMobileWallet()
  const config = useMimbarConfig()
  const tskr = useTskr()
  const program = useMimbarProgram()
  const [side, setSide] = useState<Side>('pro')
  const [reason, setReason] = useState('')
  const [name, setName] = useState('')
  const look = useMyLook()
  // Your character's stage name, unless you already typed one.
  useEffect(() => {
    if (look.data?.name) setName((n) => n || look.data!.name)
  }, [look.data])
  const [stake, setStake] = useState(10)
  // The stage (debate background): free, the creator's pick (server/src/look.ts THEMES).
  const [theme, setTheme] = useState('candy')
  const [step, setStep] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const open = async () => {
    if (!account) return void connect().catch(() => undefined)
    if (!config.data) return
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
      await api.syncRoom({ room, topic, topicId, theme })
      await api.syncRoom({ room, side, reason: reason.trim(), name: name.trim() || undefined })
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
        <Label>The motion</Label>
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
                <Small>{k === 'pro' ? 'For the motion' : 'Against it'}</Small>
              </Pressable>
            )
          })}
        </View>
      </View>

      <View>
        <Label>Why? Your agent builds on this</Label>
        <TextInput
          value={reason}
          onChangeText={setReason}
          multiline
          maxLength={280}
          placeholder="One reason, in your own words"
          placeholderTextColor={c.muted}
          style={[s.input, { minHeight: 100, textAlignVertical: 'top' }]}
        />
        <Small style={{ textAlign: 'right', marginTop: 4 }}>{reason.length}/280 · its fingerprint goes on-chain</Small>
      </View>

      <View>
        <Label>Your name on stage</Label>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          {account ? (
            <Blob
              color={look.data?.color ?? colorFor(account.address)}
              size={44}
              hat={look.data?.hat}
              skin={look.data?.skin}
              eyes={look.data?.eyes}
              effect={look.data?.effect}
              bounce={false}
            />
          ) : null}
          <TextInput
            value={name}
            onChangeText={setName}
            maxLength={24}
            placeholder="e.g. Cocoanut"
            placeholderTextColor={c.muted}
            style={[s.input, { flex: 1 }]}
          />
        </View>
      </View>

      <View>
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

      <Pressable onPress={() => router.push('/voice')} accessibilityRole="button">
        <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <Text style={{ fontSize: 26 }}>🎙</Text>
          <Body style={{ flex: 1 }}>Your agent uses a house voice unless you make your own.</Body>
          <Text style={{ fontFamily: f.black, color: c.host }}>Studio ›</Text>
        </Card>
      </Pressable>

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
