/**
 * Promote (from Me, or "Boost this room" on a room you opened): paid promotion in USDC, on Solana, to the Mimbar
 * treasury.
 *  - Your rooms: each open or live room has ⚡ Boost (buy_boost, an amount you pick): on top of every room list for an
 *    hour, the biggest boost first.
 *  - Become a sponsor (buy_promo kind 1, 2 USDC): listed forever on Sponsors, and your banner on the next 10 shows.
 *  - Your listings: shows left (only you see them), Top up (+10 shows, 2 USDC) and ⚡ Boost (adds to the total that ranks you, banner first for an hour; the
 *    amount also counts toward your rank).
 * Every ⚡ Boost opens the boost sheet, so the amount is picked next to what is boosted. The payment goes first; if
 * the server cannot apply it right away, the paid id is kept and the button retries without paying twice.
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
import { Body, Card, Chip, GameButton, Label, Small, s } from '../features/mimbar/ui/kit'
import { BoostSheet, ConfirmSheet, confirmBoost } from '../features/mimbar/ui/boost-amount'
import { c, f } from '../features/mimbar/ui/theme'

const randomHex = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('')
const ACTIVE = ['waiting', 'betting', 'opening', 'question', 'answers', 'closing']

/** What a payment is for: kept with its id so a retry applies the same payment to the same thing. */
type Target = { kind: 'room'; room: string } | { kind: 'adBoost'; ad: string } | { kind: 'topup'; ad: string } | { kind: 'listing' }
const sameTarget = (a: Target | null, b: Target) => !!a && JSON.stringify(a) === JSON.stringify(b)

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
  const myListings = (promos.data?.ads ?? []).filter((a) => account && a.owner === account.address)
  const [text, setText] = useState('')
  const [link, setLink] = useState('')
  const [about, setAbout] = useState('')
  const [busy, setBusy] = useState<Target | null>(null)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  // A payment the server has not applied yet: retried, never paid twice.
  const [pending, setPending] = useState<{ target: Target; id: string } | null>(null)
  // The boost sheet: what it boosts (null = closed). Opens on its own for the room passed in (Boost this room).
  const [sheet, setSheet] = useState<{ target: Target; title: string } | null>(params.room ? { target: { kind: 'room', room: params.room }, title: 'Your room' } : null)
  // For "is the boost still running"; read once so render stays pure.
  const [now] = useState(() => Date.now())
  const fees = promos.data?.fees ?? { boost: 0.5, ad: 2 }
  const balance = usdc.data ?? 0

  const withToken = async () => token ?? (await signIn.mutateAsync())
  const pay = async (target: Target, amount?: number) => {
    if (!account) return void connect().catch(() => undefined)
    if (!config.data) return
    const retry = pending && sameTarget(pending.target, target)
    const id = retry ? pending.id : randomHex()
    setBusy(target)
    setMsg(null)
    try {
      if (!retry) {
        if (target.kind === 'room' || target.kind === 'adBoost') {
          if (!(await confirmBoost(amount ?? 0.5))) return
          await program.buyBoost.mutateAsync({ promoIdHex: id, usdcMint: config.data.usdcMint, amountUsdc: amount ?? 0.5 })
        } else {
          await program.buyPromo.mutateAsync({ kind: 1, promoIdHex: id, usdcMint: config.data.usdcMint })
        }
        setPending({ target, id })
      }
      const t = await withToken()
      if (target.kind === 'room') {
        await api.applyPromo(t, { kind: 'boost', promoId: id, room: target.room })
        setMsg({ ok: true, text: 'Boosted! Your room is on top of every room list for the next hour ⚡' })
      } else if (target.kind === 'adBoost') {
        await api.applyPromo(t, { kind: 'boost', promoId: id, ad: target.ad })
        setMsg({ ok: true, text: 'Boosted! It adds to your total (your rank), and your banner goes first on the next rooms for an hour ⚡' })
      } else if (target.kind === 'topup') {
        await api.applyPromo(t, { kind: 'ad', promoId: id, ad: target.ad })
        setMsg({ ok: true, text: 'Topped up: 10 more shows with your banner 📣' })
      } else {
        await api.applyPromo(t, { kind: 'ad', promoId: id, text: text.trim(), link: link.trim() || undefined, about: about.trim() || undefined, name: look.data?.name })
        setMsg({ ok: true, text: "You're a sponsor! Listed forever, and your banner is on the next 10 shows 📣" })
        setText('')
        setLink('')
        setAbout('')
      }
      setPending(null)
      setSheet(null)
      void qc.invalidateQueries({ queryKey: ['mimbar', 'rooms'] })
      void qc.invalidateQueries({ queryKey: ['mimbar', 'promos'] })
      void qc.invalidateQueries({ queryKey: ['mimbar', 'usdc'] })
    } catch (e) {
      setMsg({ ok: false, text: friendlyError(e) })
    } finally {
      setBusy(null)
    }
  }
  // Taking a listing down: confirmed in a sheet first (no refund; its shows and rank are gone).
  const [downing, setDowning] = useState<api.Ad | null>(null)
  const [downBusy, setDownBusy] = useState(false)
  const takeDown = async () => {
    if (!downing) return
    setDownBusy(true)
    try {
      await api.removeSponsor(await withToken(), downing.id)
      setMsg({ ok: true, text: 'Your listing is down.' })
      void qc.invalidateQueries({ queryKey: ['mimbar', 'promos'] })
      setDowning(null)
    } catch (e) {
      setMsg({ ok: false, text: friendlyError(e) })
    } finally {
      setDownBusy(false)
    }
  }
  const isBusy = (t: Target) => sameTarget(busy, t)
  const isPending = (t: Target) => !!pending && sameTarget(pending.target, t)
  const listing: Target = { kind: 'listing' }

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <KeyboardAwareScrollView bottomOffset={24} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, paddingTop: insets.top + 10, gap: 14, paddingBottom: 60 }}>
        <Pressable onPress={() => router.back()} hitSlop={12} accessibilityRole="button" accessibilityLabel="Back">
          <Text style={{ fontFamily: f.black, fontSize: 28, color: c.ink }}>‹</Text>
        </Pressable>
        <Text style={{ fontFamily: f.black, fontSize: 28, color: c.ink }}>📣 Promote</Text>
        <Small>Paid in USDC on Solana. You have {balance.toFixed(2)} USDC{balance < fees.boost ? ' (tap the coin at the top of Today for 1 free devnet USDC)' : ''}.</Small>
        {msg ? <Body style={{ color: msg.ok ? c.mintDeep : c.red }}>{msg.text}</Body> : null}

        <Label>Your rooms</Label>
        {mine.isLoading ? <ActivityIndicator color={c.host} /> : null}
        {myRooms.length ? (
          <View style={{ borderRadius: 22, borderWidth: 3, borderColor: c.line, overflow: 'hidden', backgroundColor: '#fff' }}>
            {myRooms.map((r, i) => {
              const target: Target = { kind: 'room', room: r.room }
              const boosted = (r.featuredUntil ?? 0) > 0
              return (
                <View key={r.room} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, backgroundColor: boosted ? c.goldSoft : i % 2 ? '#FBF8FF' : '#fff', borderLeftWidth: boosted ? 6 : 0, borderLeftColor: c.gold }}>
                  <View style={{ flex: 1, gap: 4 }}>
                    <Text style={{ fontFamily: f.bold, color: c.ink }} numberOfLines={2}>{r.topic}</Text>
                    {boosted ? <Chip label={`⚡ ${((r.boostAmount ?? 0) / 1e6).toFixed(2)} boosted`} color={c.ink} bg={c.gold} /> : null}
                  </View>
                  <GameButton small label={isPending(target) ? 'Send again' : '⚡ Boost'} busy={isBusy(target)} color={c.gold} deep={c.goldDeep} textColor={c.ink} onPress={() => setSheet({ target, title: r.topic })} />
                </View>
              )
            })}
          </View>
        ) : !mine.isLoading ? (
          <Small>No open or live room. Open one from Today (you can boost it right there too).</Small>
        ) : null}

        <Card style={{ gap: 10 }}>
          <Label>{`📣 Become a sponsor · ${fees.ad.toFixed(2)} USDC`}</Label>
          <Body>Listed forever on the Sponsors page, and your banner on the stage of the next 10 shows. Promote your project, product or channel.</Body>
          <TextInput value={text} onChangeText={setText} maxLength={80} placeholder="Your message (up to 80 characters)" placeholderTextColor={c.muted} style={s.input} />
          <TextInput value={link} onChangeText={setLink} maxLength={200} autoCapitalize="none" keyboardType="url" placeholder="https://your-link (optional)" placeholderTextColor={c.muted} style={s.input} />
          <TextInput value={about} onChangeText={setAbout} maxLength={400} multiline placeholder="About your project, for your sponsor page (optional)" placeholderTextColor={c.muted} style={[s.input, { minHeight: 80, textAlignVertical: 'top' }]} />
          {text.trim() ? (
            <View style={{ padding: 10, borderRadius: 14, borderWidth: 3, borderColor: c.gold, backgroundColor: '#fff' }}>
              <Text style={{ fontFamily: f.bold, fontSize: 11, color: c.muted }}>{`📣 SPONSOR · ${look.data?.name ?? 'you'}`}</Text>
              <Text style={{ fontFamily: f.bold, color: c.ink }}>{text.trim()}</Text>
            </View>
          ) : null}
          <Small>Sponsors pass a content check. Links must start with https://.</Small>
          <GameButton
            label={isBusy(listing) ? 'Working…' : isPending(listing) ? 'Send again (already paid)' : `Pay ${fees.ad.toFixed(2)} USDC`}
            busy={isBusy(listing)}
            disabled={text.trim().length < 4 || (balance < fees.ad && !isPending(listing))}
            color={c.host}
            deep={c.hostDeep}
            onPress={() => void pay(listing)}
          />
        </Card>

        {myListings.length ? <Label>Your listings</Label> : null}
        {myListings.map((a) => {
          const boosted = (a.featuredUntil ?? 0) > now
          const topup: Target = { kind: 'topup', ad: a.id }
          const boost: Target = { kind: 'adBoost', ad: a.id }
          return (
            <Card key={a.id} style={{ gap: 8, borderColor: boosted ? c.gold : c.line, backgroundColor: boosted ? c.goldSoft : '#fff' }}>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                {a.rank ? <Chip label={`#${a.rank} on Sponsors`} color={c.hostDeep} bg={c.hostSoft} /> : null}
                <Chip label={`📺 ${a.quota ?? 0} shows left`} />
                {boosted ? <Chip label={`⚡ ${((a.boost ?? 0) / 1e6).toFixed(2)} boosted`} color={c.ink} bg={c.gold} /> : null}
              </View>
              <Body style={{ fontFamily: f.bold }}>{a.text}</Body>
              {a.link ? <Small style={{ color: c.hostDeep }}>{a.link.replace(/^https:\/\//, '')}</Small> : null}
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <View style={{ flex: 1 }}>
                  <GameButton small label={isBusy(topup) ? 'Working…' : isPending(topup) ? 'Send again' : `➕ 10 shows · ${fees.ad.toFixed(2)}`} busy={isBusy(topup)} disabled={balance < fees.ad && !isPending(topup)} color={c.host} deep={c.hostDeep} onPress={() => void pay(topup)} />
                </View>
                <View style={{ flex: 1 }}>
                  <GameButton small label={isPending(boost) ? 'Send again' : '⚡ Boost'} busy={isBusy(boost)} color={c.gold} deep={c.goldDeep} textColor={c.ink} onPress={() => setSheet({ target: boost, title: a.text })} />
                </View>
              </View>
              <Pressable onPress={() => setDowning(a)} hitSlop={8} accessibilityRole="button">
                <Text style={{ fontFamily: f.bold, color: c.red, textAlign: 'center', paddingTop: 4 }}>Take down</Text>
              </Pressable>
            </Card>
          )
        })}

        <Pressable onPress={() => router.push('/sponsors')} accessibilityRole="link">
          <Text style={{ fontFamily: f.black, color: c.host, textAlign: 'center', paddingVertical: 8 }}>See all sponsors ›</Text>
        </Pressable>
      </KeyboardAwareScrollView>

      <ConfirmSheet
        open={!!downing}
        title="Take down your listing?"
        body={downing ? `"${downing.text}" leaves Sponsors and the room banners. There is no refund, and its ${downing.quota ?? 0} remaining shows and its rank are lost.` : ''}
        confirmLabel="Take it down"
        danger
        busy={downBusy}
        onConfirm={() => void takeDown()}
        onClose={() => setDowning(null)}
      />
      <BoostSheet
        title={sheet?.title ?? null}
        note={sheet?.target.kind === 'adBoost' ? 'Adds to your total, which ranks the sponsor list; your banner goes first on the next rooms for an hour.' : undefined}
        balance={balance}
        busy={!!sheet && isBusy(sheet.target)}
        retry={!!sheet && isPending(sheet.target)}
        onClose={() => setSheet(null)}
        onBoost={(amount) => sheet && void pay(sheet.target, amount)}
      />
    </View>
  )
}
