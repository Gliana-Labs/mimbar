import { KeyboardAwareScrollView } from 'react-native-keyboard-controller'
import { useEffect, useMemo, useState } from 'react'
import { ActivityIndicator, Pressable, Switch, Text, TextInput, View } from 'react-native'
import { router, useLocalSearchParams } from 'expo-router'
import { openURL } from 'expo-linking'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useMobileWallet } from '@wallet-ui/react-native-kit'
import * as api from '../../features/mimbar/data-access/mimbar-api'
import { friendlyError, fromBase } from '../../features/mimbar/data-access/mimbar-chain'
import { useMimbarConfig, useMode, useMyRoomState, useSession, useShow, useUsdc } from '../../features/mimbar/data-access/use-mimbar-queries'
import { BoostAmount, confirmBoost } from '../../features/mimbar/ui/boost-amount'
import { useMimbarProgram } from '../../features/mimbar/data-access/use-mimbar-program'
import { Blob } from '../../features/mimbar/ui/blob'
import { Confetti } from '../../features/mimbar/ui/confetti'
import { MeOnStage } from '../../features/mimbar/ui/me-row'
import { Body, Card, Chip, GameButton, Label, Small, SplitBar, s } from '../../features/mimbar/ui/kit'
import { PHASE } from '../../features/mimbar/ui/room-card'
import { c, colorFor, f, sideColor, sideDeep, sideSoft, type Side } from '../../features/mimbar/ui/theme'

const LIVE: api.Phase[] = ['opening', 'question', 'answers', 'closing', 'verdict']
const explorerTx = (sig: string) => `https://explorer.solana.com/tx/${sig}?cluster=devnet`

/** A room: who's debating, bets and votes, the live transcript, and the claims at the end. */
/** A price with the digits that make it meaningful: $70.89, $2.037, $0.2416, $0.04643 (server forecast.ts). */
const usd = (u: number) => `$${u.toFixed(u >= 10 ? 2 : u >= 1 ? 3 : u >= 0.1 ? 4 : 5)}`

export default function RoomScreen() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const insets = useSafeAreaInsets()
  const { account, connect } = useMobileWallet()
  const showQ = useShow(id)
  const mine = useMyRoomState(id)
  // Side names follow the show's format (Debate PRO/CONTRA, Courtroom Prosecution/Defence…).
  const md = useMode(showQ.data?.mode)
  const sideName = (k: Side) => md.sides[k]
  const program = useMimbarProgram()
  const [now, setNow] = useState(() => Date.now())
  const [reason, setReason] = useState('')
  // Boost while joining (like when opening a room): paid right after the join; a failed boost never blocks it.
  const [joinBoost, setJoinBoost] = useState(false)
  const [joinBoostAmt, setJoinBoostAmt] = useState(0.5)
  const usdc = useUsdc()
  const config = useMimbarConfig()
  const [betSide, setBetSide] = useState<Side>('pro')
  const [betAmt, setBetAmt] = useState(5)
  const [busy, setBusy] = useState<string | null>(null)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const [party, setParty] = useState(0)

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(t)
  }, [])

  const show = showQ.data
  const me = account?.address
  const mySide: Side | null = show && me ? (show.pro?.wallet === me ? 'pro' : show.contra?.wallet === me ? 'contra' : null) : null
  const freeSide: Side | null = show ? (!show.pro ? 'pro' : !show.contra ? 'contra' : null) : null
  // Claims: the chain's flags, so the button turns into a tick once the claim lands (the show does not carry them).
  const chainRoom = mine.data?.room ?? null
  const myBet = mine.data?.bet ?? null
  const refundAll = show?.phase === 'cancelled' || show?.winner === 3
  const stakeClaimed = !!chainRoom && (mySide === 'pro' ? chainRoom.proClaimed : mySide === 'contra' ? chainRoom.contraClaimed : false)
  const stakeWon = refundAll || (mySide === 'pro' && show?.winner === 1) || (mySide === 'contra' && show?.winner === 2)
  const betWon = refundAll || (!!myBet && myBet.side === show?.winner)
  const speeches = useMemo(() => (show?.speeches ?? []).slice().sort((a, b) => a.round - b.round || (a.side === 'pro' ? -1 : 1)), [show])

  // Sign-in for the house AI opponent (one signed message, kept for the session).
  const { token, signIn } = useSession()
  const act = async (label: string, fn: () => Promise<unknown>, done: string, celebrate = false) => {
    if (!account) return void connect().catch(() => undefined)
    setBusy(label)
    setMsg(null)
    try {
      await fn()
      await api.syncRoom({ room: id }).catch(() => undefined)
      setMsg({ ok: true, text: done })
      if (celebrate) setParty((p) => p + 1)
      void showQ.refetch()
      void mine.refetch()
    } catch (e) {
      setMsg({ ok: false, text: friendlyError(e) })
    } finally {
      setBusy(null)
    }
  }

  if (!show) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12 }}>
        {showQ.isError ? <Body>Could not load this room.</Body> : <ActivityIndicator color={c.host} />}
      </View>
    )
  }
  const live = LIVE.includes(show.phase)
  const stake = fromBase(show.stake)
  const pp = fromBase(show.pools.pro)
  const pc = fromBase(show.pools.contra)
  const proRounds = show.scores.filter((x) => x === 1).length
  const conRounds = show.scores.filter((x) => x === 2).length
  const winSide: Side | null = show.winner === 1 ? 'pro' : show.winner === 2 ? 'contra' : null

  return (
    <View style={{ flex: 1 }}>
      <KeyboardAwareScrollView bottomOffset={24} contentContainerStyle={{ padding: 16, paddingTop: insets.top + 10, gap: 14, paddingBottom: 60 }} keyboardShouldPersistTaps="handled">
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <Pressable onPress={() => router.back()} hitSlop={12} accessibilityRole="button" accessibilityLabel="Back">
            <Text style={{ fontFamily: f.black, fontSize: 28, color: c.ink }}>‹</Text>
          </Pressable>
          <Chip label={PHASE[show.phase].label} color={PHASE[show.phase].color} bg={PHASE[show.phase].bg} />
          <View style={{ flex: 1 }} />
          <Text style={{ fontFamily: f.black, color: c.goldDeep }}>{stake ? `🪙 ${stake} each` : 'Free room'}</Text>
        </View>

        <Text style={{ fontFamily: f.bold, fontSize: 22, color: c.ink, lineHeight: 28 }}>{show.topic}</Text>

        {/* A boosted room says so: who sees it knows it is a featured show; its creator can boost it more. */}
        {(show.featuredUntil ?? 0) > now ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: 18, backgroundColor: c.goldSoft, borderWidth: 3, borderColor: c.gold }}>
            <Text style={{ fontSize: 22 }}>⚡</Text>
            <View style={{ flex: 1 }}>
              <Text style={{ fontFamily: f.black, color: c.ink }}>{`Boosted · ${((show.boostAmount ?? 0) / 1e6).toFixed(2)} USDC`}</Text>
              <Small>{`On top of every room list for ${Math.max(1, Math.ceil(((show.featuredUntil ?? 0) - now) / 60000))} more min`}</Small>
            </View>
            {me && (me === show.creator || me === show.pro?.wallet || me === show.contra?.wallet) ? (
              <Pressable onPress={() => router.push({ pathname: '/promote', params: { room: id } })} hitSlop={8} accessibilityRole="button">
                <Text style={{ fontFamily: f.black, color: c.goldDeep }}>Boost more ›</Text>
              </Pressable>
            ) : null}
          </View>
        ) : me && (me === show.creator || me === show.pro?.wallet || me === show.contra?.wallet) && ['waiting', 'betting', 'opening', 'question', 'answers', 'closing'].includes(show.phase) ? (
          // Not boosted yet: either player can boost (more viewers, more bets for both).
          <Pressable onPress={() => router.push({ pathname: '/promote', params: { room: id } })} accessibilityRole="button">
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: 18, backgroundColor: '#fff', borderWidth: 3, borderColor: c.gold, borderStyle: 'dashed' }}>
              <Text style={{ fontSize: 22 }}>⚡</Text>
              <View style={{ flex: 1 }}>
                <Text style={{ fontFamily: f.black, color: c.ink }}>Boost this room</Text>
                <Small>On top of every room list for an hour: more viewers, more bets</Small>
              </View>
              <Text style={{ fontFamily: f.black, color: c.goldDeep }}>Boost ›</Text>
            </View>
          </Pressable>
        ) : null}

        {/* The face-off */}
        <Card style={{ paddingVertical: 18 }}>
          <View style={{ flexDirection: 'row', alignItems: 'flex-start' }}>
            {(['pro', 'contra'] as Side[]).map((k, i) => {
              const d = show[k]
              const won = winSide === k
              const lost = winSide && winSide !== k
              const speaking = live && speeches.length && speeches[speeches.length - 1].side === k
              return (
                <View key={k} style={{ flex: 1, alignItems: 'center', gap: 4, paddingHorizontal: i === 0 ? 0 : 0 }}>
                  <Blob color={d ? (d.look?.color ?? colorFor(d.wallet)) : c.line} hat={d?.look?.hat} skin={d?.look?.skin} eyes={d?.look?.eyes} effect={d?.look?.effect} size={84} mood={won ? 'happy' : lost ? 'sad' : speaking ? 'talk' : d ? 'happy' : 'sleep'} crown={won} mic={!!speaking} />
                  <Text style={{ fontFamily: f.black, color: sideDeep(k), letterSpacing: 1.5 }}>{sideName(k)}</Text>
                  <Text style={{ fontFamily: f.bold, color: c.ink, fontSize: 16 }} numberOfLines={1}>
                    {d?.name ?? 'Open seat'}
                  </Text>
                  <Small numberOfLines={3} style={{ textAlign: 'center' }}>
                    {d ? (d.reasonHidden ? '(reason hidden)' : `“${d.reason}”`) : 'Take it below!'}
                  </Small>
                  {d ? <Chip label={d.voiceKind === 'clone' ? '🎙 own voice' : d.voiceKind === 'designed' ? '🎨 designed voice' : '🔈 house voice'} bg={sideSoft(k)} color={sideDeep(k)} style={{ alignSelf: 'center' }} /> : null}
                </View>
              )
            })}
          </View>
          <View style={{ position: 'absolute', top: 40, left: 0, right: 0, alignItems: 'center' }} pointerEvents="none">
            <View style={{ backgroundColor: c.gold, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6, borderBottomWidth: 4, borderBottomColor: c.goldDeep }}>
              <Text style={{ fontFamily: f.black, fontSize: 18, color: c.ink }}>{show.scores.some(Boolean) ? `${proRounds} – ${conRounds}` : 'VS'}</Text>
            </View>
          </View>
        </Card>

        {show.phase !== 'waiting' && show.phase !== 'cancelled' ? (
          show.phase === 'over' ? (
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <GameButton label="▶  Replay the show" onPress={() => router.push(`/stage/${id}?replay=1`)} color={c.host} deep={c.hostDeep} style={{ flex: 1 }} />
            </View>
          ) : (
            <GameButton label={live ? '📺  Watch live in 3D' : '📺  Open the 3D stage'} onPress={() => router.push(`/stage/${id}`)} color={c.host} deep={c.hostDeep} />
          )
        ) : null}

        {/* Join */}
        {show.phase === 'waiting' && freeSide && me !== show.creator ? (
          <Card style={{ gap: 10, borderColor: sideColor(freeSide), backgroundColor: sideSoft(freeSide) }}>
            <Label>
              Take the {sideName(freeSide)} seat · stake 🪙 {stake}
            </Label>
            <TextInput value={reason} onChangeText={setReason} multiline maxLength={280} placeholder={md.reasonHint} placeholderTextColor={c.muted} style={[s.input, { minHeight: 86, textAlignVertical: 'top' }]} />
            <MeOnStage />
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 10, borderRadius: 16, borderWidth: 3, borderColor: c.gold, backgroundColor: joinBoost ? c.goldSoft : '#fff' }}>
              <Text style={{ fontSize: 22 }}>⚡</Text>
              <View style={{ flex: 1 }}>
                <Body style={{ fontFamily: f.bold }}>{`Boost to the top${joinBoost ? ` · ${joinBoostAmt.toFixed(2)} USDC` : ''}`}</Body>
                <Small>{(usdc.data ?? 0) < 0.5 ? 'Needs 0.50 USDC (free devnet USDC: the coin on Today).' : 'More viewers and bets for this show.'}</Small>
              </View>
              <Switch value={joinBoost} onValueChange={setJoinBoost} disabled={(usdc.data ?? 0) < 0.5} accessibilityLabel="Boost this room" />
            </View>
            {joinBoost ? <BoostAmount value={joinBoostAmt} onChange={setJoinBoostAmt} /> : null}
            <GameButton
              label={`Join as ${sideName(freeSide)}${joinBoost ? ' + boost' : ''}`}
              color={sideColor(freeSide)}
              deep={sideDeep(freeSide)}
              busy={busy === 'join'}
              disabled={reason.trim().length < 10}
              onPress={() =>
                act(
                  'join',
                  async () => {
                    if (joinBoost && !(await confirmBoost(joinBoostAmt))) return
                    await program.joinRoom.mutateAsync({ room: id, mint: show.mint, reason: reason.trim() })
                    await api.syncRoom({ room: id, side: freeSide, reason: reason.trim() })
                    if (joinBoost && config.data) {
                      try {
                        const promoId = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('')
                        await program.buyBoost.mutateAsync({ promoIdHex: promoId, usdcMint: config.data.usdcMint, amountUsdc: joinBoostAmt })
                        const t = token ?? (await signIn.mutateAsync())
                        for (let i = 0; i < 3; i++) {
                          try {
                            await api.applyPromo(t, { kind: 'boost', promoId, room: id })
                            break
                          } catch (e) {
                            if (i === 2) throw e
                            await new Promise((r) => setTimeout(r, 1500))
                          }
                        }
                      } catch {
                        /* joined; the boost can be retried from the room's Boost card */
                      }
                    }
                  },
                  "You're in! Bets are open; the show starts when they close.",
                  true,
                )
              }
            />
          </Card>
        ) : null}
        {show.phase === 'waiting' && me === show.creator ? (
          <Card style={{ alignItems: 'center', gap: 10 }}>
            <Blob color={c.line} size={60} mood="sleep" />
            <Body style={{ textAlign: 'center' }}>Waiting for someone to take the other side…</Body>
            {stake === 0 ? (
              <GameButton
                label="🤖 Battle the house AI"
                busy={busy === 'house'}
                color={c.host}
                deep={c.hostDeep}
                onPress={() => act('house', async () => api.houseOpponent(token ?? (await signIn.mutateAsync()), id), 'The house AI took the other side. Bets open, then the show starts!')}
              />
            ) : (
              <Small style={{ textAlign: 'center' }}>Free rooms can call in the house AI as an opponent.</Small>
            )}
            <GameButton small label="Cancel & refund" color="#fff" deep={c.line} textColor={c.red} busy={busy === 'cancel'} onPress={() => act('cancel', () => program.cancelRoom.mutateAsync(id), 'Cancelled. Claim your refund below.')} />
          </Card>
        ) : null}

        {/* Bets */}
        {show.phase === 'betting' || pp + pc > 0 ? (
          <Card style={{ gap: 10 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <Label>🪙 Bets</Label>
              <View style={{ flex: 1 }} />
              {show.phase === 'betting' && show.startsAt ? (
                <Chip label={`closes in ${Math.max(0, Math.ceil((show.startsAt - now) / 1000))}s`} color={c.goldDeep} bg={c.goldSoft} />
              ) : null}
            </View>
            <SplitBar pro={pp} contra={pc} height={14} />
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <Text style={{ fontFamily: f.black, color: c.proDeep }}>PRO {pp}</Text>
              <Small>{show.pools.bettors} bettors</Small>
              <Text style={{ fontFamily: f.black, color: c.contraDeep }}>{pc} CONTRA</Text>
            </View>
            {myBet ? <Body>Your bet: 🪙 {fromBase(myBet.amount)} on {sideName(myBet.side === 1 ? 'pro' : 'contra')}</Body> : null}
            {show.phase === 'betting' ? (
              <>
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  {(['pro', 'contra'] as Side[]).map((k) => {
                    const locked = !!myBet && myBet.side !== (k === 'pro' ? 1 : 2)
                    const on = betSide === k
                    return (
                      <Pressable key={k} disabled={locked} onPress={() => setBetSide(k)} style={{ flex: 1, alignItems: 'center', paddingVertical: 10, borderRadius: 18, borderWidth: 3, borderColor: on ? sideColor(k) : c.line, backgroundColor: on ? sideSoft(k) : '#fff', opacity: locked ? 0.4 : 1 }}>
                        <Text style={{ fontFamily: f.black, color: sideDeep(k), fontSize: 16 }}>{sideName(k)}</Text>
                      </Pressable>
                    )
                  })}
                </View>
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  {[1, 5, 10, 25].map((v) => (
                    <Pressable key={v} onPress={() => setBetAmt(v)} style={{ flex: 1, alignItems: 'center', paddingVertical: 8, borderRadius: 16, borderWidth: 3, borderColor: betAmt === v ? c.gold : c.line, backgroundColor: betAmt === v ? c.goldSoft : '#fff' }}>
                      <Text style={{ fontFamily: f.black, color: betAmt === v ? c.goldDeep : c.ink2 }}>{v}</Text>
                    </Pressable>
                  ))}
                </View>
                <GameButton label={`Bet 🪙 ${betAmt} on ${sideName(betSide)}`} color={sideColor(betSide)} deep={sideDeep(betSide)} busy={busy === 'bet'} onPress={() => act('bet', () => program.placeBet.mutateAsync({ room: id, mint: show.mint, side: betSide, tokens: betAmt }), 'Bet placed on Solana! 🎲')} />
                <Small>Winners split the losing side’s pool by how much they bet. A draw refunds everyone.</Small>
              </>
            ) : null}
          </Card>
        ) : null}

        {/* Crowd vote */}
        {(show.phase === 'betting' || live) && mine.data && !mine.data.voted ? (
          <Card style={{ gap: 10 }}>
            <Label>💖 Crowd favourite · free, one vote</Label>
            {md.crowdDecides ? <Small>In a {md.name.toLowerCase()} the crowd decides: your vote picks who takes round 3.</Small> : null}
            <View style={{ flexDirection: 'row', gap: 8 }}>
              {(['pro', 'contra'] as Side[]).map((k) => (
                <GameButton key={k} small label={`${sideName(k)} · ${k === 'pro' ? show.crowd.pro : show.crowd.contra}`} color={sideColor(k)} deep={sideDeep(k)} busy={busy === `vote-${k}`} onPress={() => act(`vote-${k}`, () => program.castVote.mutateAsync({ room: id, side: k }), 'Vote counted 💖')} style={{ flex: 1 }} />
              ))}
            </View>
          </Card>
        ) : null}

        {show.forecast ? (
          <Card style={{ gap: 4, backgroundColor: c.hostSoft, borderColor: c.host }}>
            <Label>🔮 The real price decides</Label>
            <Body>
              {show.forecast.micro || show.forecast.cents
                ? `Line: ${show.forecast.asset ?? 'SOL'} ${usd(show.forecast.micro ? show.forecast.micro / 1e6 : (show.forecast.cents ?? 0) / 100)} on Pyth. `
                : show.forecast.startMicro
                  ? `${show.forecast.asset ?? 'SOL'} started at ${usd(show.forecast.startMicro / 1e6)} on Pyth. Higher in 15 minutes = 🟢 UP, otherwise 🔴 DOWN. `
                  : `${show.forecast.asset ?? 'SOL'} on Pyth: higher 15 minutes after the start = 🟢 UP, otherwise 🔴 DOWN. `}
              {show.forecast.price !== undefined
                ? `It was ${usd(show.forecast.price)}: ${show.winner === 1 ? md.sides.pro : md.sides.contra} called it.`
                : show.forecast.resolveAt
                  ? `Outcome at ${new Date(show.forecast.resolveAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}.`
                  : 'The 15-minute timer starts with the show.'}
            </Body>
          </Card>
        ) : null}

        {/* Result + claims */}
        {show.phase === 'over' || show.phase === 'cancelled' ? (
          <Card style={{ gap: 10, alignItems: 'center', backgroundColor: c.goldSoft, borderColor: c.gold }}>
            <Text style={{ fontSize: 40 }}>{show.phase === 'cancelled' ? '🔄' : winSide ? '🏆' : '🤝'}</Text>
            <Text style={{ fontFamily: f.black, fontSize: 24, color: c.ink, textAlign: 'center' }}>
              {show.phase === 'cancelled' ? 'Cancelled — everything is refundable' : winSide ? `${sideName(winSide)} wins!` : 'A draw — everyone is refunded'}
            </Text>
            {show.txs.settle ? (
              <Pressable onPress={() => void openURL(explorerTx(show.txs.settle!))}>
                <Text style={{ fontFamily: f.bold, color: c.hostDeep, textDecorationLine: 'underline' }}>Settled on Solana ↗</Text>
              </Pressable>
            ) : null}
            {mySide && stakeClaimed ? <Chip label="✓ Stake claimed" color={c.mintDeep} /> : null}
            {/* A free room (stake 0) has nothing to claim. */}
            {mySide && !stakeClaimed && stakeWon && Number(show.stake) > 0 ? <GameButton label="Claim my stake" color={c.gold} deep={c.goldDeep} textColor={c.ink} busy={busy === 'stake'} onPress={() => act('stake', () => program.claimStake.mutateAsync({ room: id, mint: show.mint }), 'Claimed! 🎉', true)} style={{ alignSelf: 'stretch' }} /> : null}
            {mySide && !stakeClaimed && !stakeWon ? <Body style={{ textAlign: 'center' }}>Your opponent takes the stake this time. Rematch?</Body> : null}
            {myBet?.claimed ? <Chip label="✓ Bet claimed" color={c.mintDeep} /> : null}
            {myBet && !myBet.claimed && betWon ? <GameButton label="Claim my bet" color={c.gold} deep={c.goldDeep} textColor={c.ink} busy={busy === 'betc'} onPress={() => act('betc', () => program.claimBet.mutateAsync({ room: id, mint: show.mint }), 'Claimed! 🎉', true)} style={{ alignSelf: 'stretch' }} /> : null}
          </Card>
        ) : null}

        {msg ? <Body style={{ color: msg.ok ? c.mintDeep : c.red, textAlign: 'center' }}>{msg.text}</Body> : null}

        {/* Transcript */}
        {show.question ? (
          <Card style={{ backgroundColor: c.hostSoft, borderColor: c.host }}>
            <Label>🎤 The host asked</Label>
            <Body>{show.question}</Body>
          </Card>
        ) : null}
        {speeches.length ? <Label>Transcript</Label> : null}
        {speeches.map((sp) => (
          <View key={sp.id} style={{ flexDirection: sp.side === 'pro' ? 'row' : 'row-reverse', gap: 8, alignItems: 'flex-end' }}>
            <Blob color={show[sp.side] ? (show[sp.side]!.look?.color ?? colorFor(show[sp.side]!.wallet)) : sideColor(sp.side)} hat={show[sp.side]?.look?.hat} skin={show[sp.side]?.look?.skin} eyes={show[sp.side]?.look?.eyes} size={36} mood="talk" bounce={false} />
            <View style={{ flex: 1, backgroundColor: sideSoft(sp.side), borderRadius: 22, borderWidth: 3, borderColor: sideColor(sp.side), padding: 12, gap: 4 }}>
              <Text style={{ fontFamily: f.black, fontSize: 11, color: sideDeep(sp.side), letterSpacing: 1.2 }}>
                {sideName(sp.side)} · ROUND {sp.round} · AI VOICE
              </Text>
              <Body>{sp.text}</Body>
              {show.scores[sp.round - 1] && sp.side === 'contra' ? (
                <Text style={{ fontFamily: f.bold, color: c.hostDeep, marginTop: 4 }}>
                  🎤 {show.host?.name ?? 'Host'}: round {sp.round} to {sideName(show.scores[sp.round - 1] === 1 ? 'pro' : 'contra')} — {show.reasons[sp.round - 1]}
                </Text>
              ) : null}
            </View>
          </View>
        ))}
        {live && show.error ? <Small style={{ textAlign: 'center' }}>The studio hit a glitch and is retrying…</Small> : null}
      </KeyboardAwareScrollView>
      {party ? <Confetti key={party} /> : null}
    </View>
  )
}
