/**
 * Promote (from Me, or "Boost this room" on a room you opened): paid promotion in USDC, on Solana, to the Mimbar
 * treasury (program: buy_promo).
 *  - Boost a room: pinned first in every room list with a ⭐ Featured badge for an hour.
 *  - Stage ad: a short message (and an optional https link) on every stage and on mimbar.glianalabs.com/sponsors
 *    for 24 hours.
 * The payment goes first; if the server cannot apply it right away (content check, network), the paid id is kept on
 * screen and "Send again" retries without paying twice.
 */
import { useState } from 'react'
import { ActivityIndicator, Pressable, Text, TextInput, View } from 'react-native'
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller'
import { router, useLocalSearchParams } from 'expo-router'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useMobileWallet } from '@wallet-ui/react-native-kit'
import * as api from '../features/mimbar/data-access/mimbar-api'
import { friendlyError } from '../features/mimbar/data-access/mimbar-chain'
import { useMimbarProgram } from '../features/mimbar/data-access/use-mimbar-program'
import { useMimbarConfig, useMyLook, useRooms, useSession, useUsdc } from '../features/mimbar/data-access/use-mimbar-queries'
import { Body, Card, GameButton, Label, Small, s } from '../features/mimbar/ui/kit'
import { BoostAmount, confirmBoost } from '../features/mimbar/ui/boost-amount'
import { c, f } from '../features/mimbar/ui/theme'

const randomHex = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('')
const ACTIVE = ['waiting', 'betting', 'opening', 'question', 'answers', 'closing']

export default function PromoteScreen() {
  const insets = useSafeAreaInsets()
  const params = useLocalSearchParams<{ room?: string }>()
  const { account, connect } = useMobileWallet()
  const config = useMimbarConfig()
  const usdc = useUsdc()
  const look = useMyLook()
  const program = useMimbarProgram()
  const { token, signIn } = useSession()
  const qc = useQueryClient()
  const promos = useQuery({ queryKey: ['mimbar', 'promos'], queryFn: api.listPromos })
  const mine = useRooms('all', account?.address)
  const myRooms = (mine.data ?? []).filter((r) => ACTIVE.includes(r.phase))
  const [room, setRoom] = useState<string | null>(params.room ?? null)
  const [text, setText] = useState('')
  const [link, setLink] = useState('')
  const [about, setAbout] = useState('')
  const [busy, setBusy] = useState<string | null>(null)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  // A payment the server has not applied yet: retried with "Send again", never paid twice.
  const [pending, setPending] = useState<{ kind: 'boost' | 'ad'; id: string } | null>(null)
  // Boosting one of your own ads instead of a room (same 0.50 USDC boost).
  const [adTarget, setAdTarget] = useState<string | null>(null)
  // How much to boost (rooms and listings are ordered by the amount boosted).
  const [boostAmt, setBoostAmt] = useState(0.5)
  // For the "hours left" labels; read once (render must stay pure).
  const [now] = useState(() => Date.now())
  const fees = promos.data?.fees ?? { boost: 0.5, ad: 2 }
  const balance = usdc.data ?? 0

  const withToken = async () => token ?? (await signIn.mutateAsync())
  const run = async (kind: 'boost' | 'ad', ad?: string) => {
    if (!account) return void connect().catch(() => undefined)
    if (!config.data) return
    setBusy(kind)
    setMsg(null)
    const id = pending?.kind === kind ? pending.id : randomHex()
    try {
      if (pending?.kind !== kind) {
        if (kind === 'boost') {
          if (!(await confirmBoost(boostAmt))) return
          await program.buyBoost.mutateAsync({ promoIdHex: id, usdcMint: config.data.usdcMint, amountUsdc: boostAmt })
        }
        else await program.buyPromo.mutateAsync({ kind: 1, promoIdHex: id, usdcMint: config.data.usdcMint })
        setPending({ kind, id })
      }
      const t = await withToken()
      if (kind === 'boost' && ad) {
        await api.applyPromo(t, { kind, promoId: id, ad })
        setMsg({ ok: true, text: 'Boosted! Your listing is first on Sponsors and goes on air first for an hour ⭐' })
      } else if (kind === 'boost') {
        await api.applyPromo(t, { kind, promoId: id, room: room! })
        setMsg({ ok: true, text: 'Boosted! Your room is first in every list for the next hour ⭐' })
      } else if (ad) {
        await api.applyPromo(t, { kind, promoId: id, ad })
        setMsg({ ok: true, text: 'Topped up: 10 more shows with your banner 📣' })
      } else {
        await api.applyPromo(t, { kind, promoId: id, text: text.trim(), link: link.trim() || undefined, about: about.trim() || undefined, name: look.data?.name })
        setMsg({ ok: true, text: "You're a sponsor! Listed forever, and your banner is on the next 10 shows 📣" })
        setText('')
        setLink('')
        setAbout('')
      }
      setPending(null)
      setAdTarget(null)
      void qc.invalidateQueries({ queryKey: ['mimbar', 'rooms'] })
      void qc.invalidateQueries({ queryKey: ['mimbar', 'promos'] })
      void qc.invalidateQueries({ queryKey: ['mimbar', 'usdc'] })
    } catch (e) {
      setMsg({ ok: false, text: friendlyError(e) })
    } finally {
      setBusy(null)
    }
  }

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <KeyboardAwareScrollView bottomOffset={24} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, paddingTop: insets.top + 10, gap: 14, paddingBottom: 60 }}>
        <Pressable onPress={() => router.back()} hitSlop={12} accessibilityRole="button" accessibilityLabel="Back">
          <Text style={{ fontFamily: f.black, fontSize: 28, color: c.ink }}>‹</Text>
        </Pressable>
        <Text style={{ fontFamily: f.black, fontSize: 28, color: c.ink }}>📣 Promote</Text>
        <Small>Paid in USDC on Solana. You have {balance.toFixed(2)} USDC{balance < fees.boost ? ' (tap the coin at the top of Today for 1 free devnet USDC)' : ''}.</Small>

        <Card style={{ gap: 10, borderColor: c.gold, backgroundColor: c.goldSoft }}>
          <Label>⚡ Boost</Label>
          <BoostAmount value={boostAmt} onChange={setBoostAmt} />
          <Small>Boosted rooms and sponsors sit on top for an hour, the biggest boost first.</Small>
          <Label>A room</Label>
          <Body>Pinned first in every room list, in the app and on the web, with a Featured badge, for an hour. More eyes, faster opponents, more bets.</Body>
          {mine.isLoading ? <ActivityIndicator color={c.host} /> : null}
          {myRooms.length ? (
            myRooms.map((r) => {
              const on = room === r.room
              return (
                <Pressable key={r.room} onPress={() => setRoom(r.room)} accessibilityRole="radio" accessibilityState={{ selected: on }}>
                  <View style={{ padding: 10, borderRadius: 14, borderWidth: 3, borderColor: on ? c.host : c.line, backgroundColor: '#fff' }}>
                    <Text style={{ fontFamily: f.bold, color: c.ink }}>{`${(r.featuredUntil ?? 0) > 0 ? '⭐ ' : ''}${r.topic}`}</Text>
                  </View>
                </Pressable>
              )
            })
          ) : !mine.isLoading ? (
            <Small>You have no open or live room. Open one from Today first.</Small>
          ) : null}
          <GameButton label={busy === 'boost' && !adTarget ? 'Working…' : pending?.kind === 'boost' && !adTarget ? 'Send again (already paid)' : `Boost this room · ${boostAmt.toFixed(2)} USDC`} busy={busy === 'boost' && !adTarget} disabled={!room || (balance < boostAmt && pending?.kind !== 'boost')} color={c.gold} deep={c.goldDeep} textColor={c.ink} onPress={() => void run('boost')} />
        </Card>

        <Card style={{ gap: 10 }}>
          <Label>{`📣 Become a sponsor · ${fees.ad.toFixed(2)} USDC`}</Label>
          <Body>Listed forever on the Sponsors page, and your banner on the stage of the next 10 shows. Top up anytime for 10 more. Promote your project, product or channel.</Body>
          <TextInput value={text} onChangeText={setText} maxLength={80} placeholder="Your message (up to 80 characters)" placeholderTextColor={c.muted} style={s.input} />
          <TextInput value={link} onChangeText={setLink} maxLength={200} autoCapitalize="none" keyboardType="url" placeholder="https://your-link (optional)" placeholderTextColor={c.muted} style={s.input} />
          <TextInput value={about} onChangeText={setAbout} maxLength={400} multiline placeholder="About your project, for your sponsor page (optional)" placeholderTextColor={c.muted} style={[s.input, { minHeight: 80, textAlignVertical: 'top' }]} />
          {text.trim() ? (
            <View style={{ padding: 10, borderRadius: 14, borderWidth: 3, borderColor: c.gold, backgroundColor: '#fff' }}>
              <Text style={{ fontFamily: f.bold, fontSize: 10, color: c.muted, letterSpacing: 1 }}>{`📣 SPONSORED · ${look.data?.name ?? 'you'}`}</Text>
              <Text style={{ fontFamily: f.bold, color: c.ink }}>{text.trim()}</Text>
            </View>
          ) : null}
          <Small>Sponsors pass a content check. Links must start with https://.</Small>
          <GameButton label={busy === 'ad' && !adTarget ? 'Working…' : pending?.kind === 'ad' && !adTarget ? 'Send again (already paid)' : `Pay ${fees.ad.toFixed(2)} USDC`} busy={busy === 'ad' && !adTarget} disabled={text.trim().length < 4 || (balance < fees.ad && pending?.kind !== 'ad')} color={c.host} deep={c.hostDeep} onPress={() => void run('ad')} />
        </Card>

        {msg ? <Body style={{ color: msg.ok ? c.mintDeep : c.red }}>{msg.text}</Body> : null}

        {promos.data?.ads.length ? <Label>Sponsors</Label> : null}
        {promos.data?.ads.length ? (
        <View style={{ borderRadius: 22, borderWidth: 3, borderColor: c.line, overflow: 'hidden', backgroundColor: '#fff' }}>
        {promos.data.ads.map((a, i) => (
          <View key={a.id} style={{ gap: 4, padding: 14, backgroundColor: i % 2 ? '#FFFBEA' : '#fff' }}>
            <Small style={{ fontFamily: f.bold }}>{`📣 ${a.by}${!a.owner ? '' : (a.quota ?? 0) > 0 ? ` · on air: ${a.quota} show${a.quota === 1 ? '' : 's'} left` : ' · listed (no shows left)'}`}</Small>
            <Body>{a.text}</Body>
            {a.link ? <Small style={{ color: c.hostDeep }}>{a.link.replace(/^https:\/\//, '')}</Small> : null}
            {(a.featuredUntil ?? 0) > now ? <Small style={{ fontFamily: f.bold, color: c.goldDeep }}>⭐ Featured</Small> : null}
            {account && a.owner === account.address ? (
              <GameButton
                small
                label={busy === 'ad' && adTarget === a.id ? 'Working…' : pending?.kind === 'ad' && adTarget === a.id ? 'Send again (already paid)' : `➕ Top up 10 shows · ${fees.ad.toFixed(2)} USDC`}
                busy={busy === 'ad' && adTarget === a.id}
                disabled={balance < fees.ad && !(pending?.kind === 'ad' && adTarget === a.id)}
                color={c.host}
                deep={c.hostDeep}
                onPress={() => {
                  setAdTarget(a.id)
                  void run('ad', a.id)
                }}
              />
            ) : null}
            {account && a.owner === account.address ? (
              <GameButton
                small
                label={busy === 'boost' && adTarget === a.id ? 'Working…' : pending?.kind === 'boost' && adTarget === a.id ? 'Send again (already paid)' : `⚡ Boost · ${boostAmt.toFixed(2)} USDC (amount set above)`}
                busy={busy === 'boost' && adTarget === a.id}
                disabled={balance < boostAmt && !(pending?.kind === 'boost' && adTarget === a.id)}
                color={c.gold}
                deep={c.goldDeep}
                textColor={c.ink}
                onPress={() => {
                  setAdTarget(a.id)
                  void run('boost', a.id)
                }}
              />
            ) : null}
          </View>
        ))}
        </View>
        ) : null}
      </KeyboardAwareScrollView>
    </View>
  )
}
