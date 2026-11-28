/**
 * Mimbar program tests, on LiteSVM (no validator, so the clock can be moved to test the 24 h / 48 h / betting-window
 * rules) with the Codama client the app uses.
 *
 * What is tested is the money: every payout path, that the vault always covers what it owes, that bets close when the
 * show starts, that only the host settles, that one wallet votes once, and that a room can never be stuck.
 *
 *   npx vitest run anchor/tests      (after `npm run anchor:build`)
 */
import { describe, it, expect, beforeEach } from 'vitest'
import { Clock, FailedTransactionMetadata, LiteSVM } from 'litesvm'
import {
  appendTransactionMessageInstructions,
  createTransactionMessage,
  generateKeyPairSigner,
  getAddressEncoder,
  getProgramDerivedAddress,
  lamports,
  pipe,
  setTransactionMessageFeePayerSigner,
  signTransactionMessageWithSigners,
  type Address,
  type Instruction,
  type KeyPairSigner,
} from '@solana/kit'
import { getMintEncoder, getTokenDecoder, getTokenEncoder, TOKEN_PROGRAM_ADDRESS, AccountState } from '@solana-program/token'
import {
  MIMBAR_PROGRAM_ADDRESS,
  findBetPda,
  findConfigPda,
  findRoomPda,
  findVaultPda,
  findVoicePda,
  findItemPda,
  findBeatPda,
  getBuyBeatInstructionAsync,
  findPromoPda,
  getBuyPromoInstructionAsync,
  getBuyBoostInstructionAsync,
  getBuyItemInstructionAsync,
  getItemDecoder,
  USDC_MINT,
  TREASURY_WALLET,
  findVotePda,
  getCancelRoomInstruction,
  getCastVoteInstructionAsync,
  getClaimBetInstructionAsync,
  getClaimStakeInstructionAsync,
  getCloseVoiceInstructionAsync,
  getCreateRoomInstructionAsync,
  getInitConfigInstructionAsync,
  getJoinRoomInstructionAsync,
  getPlaceBetInstructionAsync,
  getRegisterVoiceInstructionAsync,
  getRoomDecoder,
  getSettleInstructionAsync,
  getStartShowInstructionAsync,
  getStatsDecoder,
  getVoiceDecoder,
} from '../src'

const SO = new URL('../target/deploy/mimbar.so', import.meta.url).pathname
const SKR = (n: number) => BigInt(n) * 1_000_000n
const HOUR = 3600
const BET_WINDOW = 120
const PRO = 1
const CONTRA = 2

let svm: LiteSVM
let admin: KeyPairSigner
let host: KeyPairSigner
let mint: Address

// ── helpers ────────────────────────────────────────────────────────────────

async function send(payer: KeyPairSigner, ixs: Instruction[]) {
  // A retried identical transaction is "already processed" before the program runs; a fresh blockhash each time.
  svm.expireBlockhash()
  const message = pipe(
    createTransactionMessage({ version: 0 }),
    (m) => setTransactionMessageFeePayerSigner(payer, m),
    (m) => svm.setTransactionMessageLifetimeUsingLatestBlockhash(m),
    (m) => appendTransactionMessageInstructions(ixs, m),
  )
  const tx = await signTransactionMessageWithSigners(message)
  const res = svm.sendTransaction(tx)
  if (res instanceof FailedTransactionMetadata) throw new Error(`${res.toString()}\n${res.meta().logs().join('\n')}`)
  return res
}

async function putMint(authority: Address, at?: Address): Promise<Address> {
  const key = at ?? (await generateKeyPairSigner()).address
  const data = getMintEncoder().encode({ mintAuthority: authority, supply: 0n, decimals: 6, isInitialized: true, freezeAuthority: null })
  svm.setAccount({ address: key, data: new Uint8Array(data), executable: false, lamports: lamports(1_000_000_000n), programAddress: TOKEN_PROGRAM_ADDRESS, space: BigInt(data.length) })
  return key
}

async function putTokenAccount(owner: Address, amount: bigint, forMint = mint): Promise<Address> {
  const key = (await generateKeyPairSigner()).address
  const data = getTokenEncoder().encode({
    mint: forMint,
    owner,
    amount,
    delegate: null,
    state: AccountState.Initialized,
    isNative: null,
    delegatedAmount: 0n,
    closeAuthority: null,
  })
  svm.setAccount({ address: key, data: new Uint8Array(data), executable: false, lamports: lamports(1_000_000_000n), programAddress: TOKEN_PROGRAM_ADDRESS, space: BigInt(data.length) })
  return key
}

const balance = (acct: Address) => {
  const a = svm.getAccount(acct)
  if (!a.exists) throw new Error('no token account')
  return getTokenDecoder().decode(a.data).amount
}
const room = (r: Address) => {
  const a = svm.getAccount(r)
  if (!a.exists) throw new Error('no room')
  return getRoomDecoder().decode(a.data)
}
async function statsPda(player: Address): Promise<Address> {
  const [pda] = await getProgramDerivedAddress({
    programAddress: MIMBAR_PROGRAM_ADDRESS,
    seeds: [new TextEncoder().encode('stats'), getAddressEncoder().encode(player)],
  })
  return pda
}
const stats = async (player: Address) => {
  const a = svm.getAccount(await statsPda(player))
  if (!a.exists) throw new Error('no stats')
  return getStatsDecoder().decode(a.data)
}
async function sha(s: string) {
  return new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))
}
function skip(seconds: number) {
  const c = svm.getClock()
  svm.setClock(new Clock(c.slot + 1n, c.epochStartTimestamp, c.epoch, c.leaderScheduleEpoch, c.unixTimestamp + BigInt(seconds)))
}

type Player = { kp: KeyPairSigner; ata: Address }
async function player(tokens = SKR(1000)): Promise<Player> {
  const kp = await generateKeyPairSigner()
  svm.airdrop(kp.address, lamports(10_000_000_000n))
  return { kp, ata: await putTokenAccount(kp.address, tokens) }
}

async function createRoom(creator: Player, side = PRO, stake = SKR(10), roomId = BigInt(Math.floor(Math.random() * 1e12))) {
  const [r] = await findRoomPda({ creator: creator.kp.address, roomId })
  const [vault] = await findVaultPda({ room: r })
  await send(creator.kp, [
    await getCreateRoomInstructionAsync({
      creator: creator.kp,
      mint,
      room: r,
      vault,
      creatorToken: creator.ata,
      roomId,
      topicHash: await sha('Should under-16s be banned from social media?'),
      side,
      reasonHash: await sha('kids need sleep'),
      stake,
    }),
  ])
  return r
}
const join = async (r: Address, p: Player) =>
  send(p.kp, [await getJoinRoomInstructionAsync({ joiner: p.kp, room: r, vault: (await findVaultPda({ room: r }))[0], joinerToken: p.ata, reasonHash: await sha('parents decide') })])
const bet = async (r: Address, p: Player, side: number, amount: bigint) =>
  send(p.kp, [
    await getPlaceBetInstructionAsync({ bettor: p.kp, room: r, bet: (await findBetPda({ room: r, owner: p.kp.address }))[0], vault: (await findVaultPda({ room: r }))[0], bettorToken: p.ata, side, amount }),
  ])
const vote = async (r: Address, p: Player, side: number) =>
  send(p.kp, [await getCastVoteInstructionAsync({ voter: p.kp, room: r, vote: (await findVotePda({ room: r, voter: p.kp.address }))[0], side })])
const start = async (r: Address, by = host) => send(by, [await getStartShowInstructionAsync({ host: by, room: r })])
const settle = async (r: Address, rounds: number[], by = host) => {
  const acc = room(r)
  return send(by, [
    await getSettleInstructionAsync({ host: by, room: r, proStats: await statsPda(acc.pro), contraStats: await statsPda(acc.contra), roundWinners: Uint8Array.from(rounds), recordHash: await sha('record') }),
  ])
}
const cancel = async (r: Address, by: KeyPairSigner) => send(by, [getCancelRoomInstruction({ caller: by, room: r })])
const claimStake = async (r: Address, p: Player) =>
  send(p.kp, [await getClaimStakeInstructionAsync({ owner: p.kp, room: r, vault: (await findVaultPda({ room: r }))[0], ownerToken: p.ata })])
const claimBet = async (r: Address, p: Player) =>
  send(p.kp, [
    await getClaimBetInstructionAsync({ owner: p.kp, room: r, bet: (await findBetPda({ room: r, owner: p.kp.address }))[0], vault: (await findVaultPda({ room: r }))[0], ownerToken: p.ata }),
  ])

async function liveRoom(stake = SKR(10)) {
  const a = await player()
  const b = await player()
  const r = await createRoom(a, PRO, stake)
  await join(r, b)
  return { a, b, r }
}
const vaultOf = async (r: Address) => (await findVaultPda({ room: r }))[0]

beforeEach(async () => {
  svm = new LiteSVM()
  svm.addProgramFromFile(MIMBAR_PROGRAM_ADDRESS, SO)
  admin = await generateKeyPairSigner()
  host = await generateKeyPairSigner()
  svm.airdrop(admin.address, lamports(10_000_000_000n))
  svm.airdrop(host.address, lamports(10_000_000_000n))
  mint = await putMint(admin.address)
  const [config] = await findConfigPda()
  await send(admin, [await getInitConfigInstructionAsync({ admin, config, host: host.address, mints: [mint], minBetWindow: BigInt(BET_WINDOW) })])
})

// ── tests ──────────────────────────────────────────────────────────────────

describe('rooms and stakes', () => {
  it('puts the stake in a vault owned by the room', async () => {
    const a = await player()
    const r = await createRoom(a)
    expect(balance(await vaultOf(r))).toBe(SKR(10))
    expect(balance(a.ata)).toBe(SKR(990))
    const v = svm.getAccount(await vaultOf(r))
    expect(v.exists && getTokenDecoder().decode(v.data).owner).toBe(r)
  })

  it('refuses a token that is not on the list', async () => {
    const a = await player()
    const other = await putMint(admin.address)
    const ata = await putTokenAccount(a.kp.address, SKR(10), other)
    const roomId = 7n
    const [r] = await findRoomPda({ creator: a.kp.address, roomId })
    await expect(
      send(a.kp, [
        await getCreateRoomInstructionAsync({ creator: a.kp, mint: other, room: r, vault: await vaultOf(r), creatorToken: ata, roomId, topicHash: await sha('t'), side: PRO, reasonHash: await sha('r'), stake: 1n }),
      ]),
    ).rejects.toThrow(/MintNotAllowed/)
  })

  it('joining takes the other side and matches the stake; you cannot join your own room', async () => {
    const a = await player()
    const b = await player()
    const r = await createRoom(a, CONTRA)
    await expect(join(r, a)).rejects.toThrow(/OwnRoom/)
    await join(r, b)
    const acc = room(r)
    expect(acc.contra).toBe(a.kp.address)
    expect(acc.pro).toBe(b.kp.address)
    expect(acc.status).toBe(1)
    expect(balance(await vaultOf(r))).toBe(SKR(20))
    await expect(join(r, await player())).rejects.toThrow(/NotOpen/)
  })

  it('a room nobody joins: the creator cancels any time, anyone after 24 h, and gets the stake back', async () => {
    const a = await player()
    const r = await createRoom(a)
    const stranger = await player()
    await expect(cancel(r, stranger.kp)).rejects.toThrow(/CannotCancel/)
    skip(24 * HOUR + 1)
    await expect(join(r, await player())).rejects.toThrow(/Expired/)
    await cancel(r, stranger.kp)
    await claimStake(r, a)
    expect(balance(a.ata)).toBe(SKR(1000))
    await expect(claimStake(r, a)).rejects.toThrow(/AlreadyClaimed/)
  })
})

describe('bets and votes', () => {
  it('bets only while filled and before the show; same side only', async () => {
    const a = await player()
    const r = await createRoom(a)
    const fan = await player()
    await expect(bet(r, fan, PRO, SKR(5))).rejects.toThrow(/BetsClosed/)
    await join(r, await player())
    await bet(r, fan, PRO, SKR(5))
    await bet(r, fan, PRO, SKR(3))
    await expect(bet(r, fan, CONTRA, SKR(1))).rejects.toThrow(/OtherSide/)
    await expect(bet(r, fan, PRO, 0n)).rejects.toThrow(/ZeroAmount/)
    expect(room(r).poolPro).toBe(SKR(8))
    expect(room(r).bettors).toBe(1)
    skip(BET_WINDOW)
    await start(r)
    await expect(bet(r, await player(), CONTRA, SKR(1))).rejects.toThrow(/BetsClosed/)
  })

  it('one vote per wallet, and votes never decide the winner', async () => {
    const { a, b, r } = await liveRoom()
    const v = await player()
    await vote(r, v, CONTRA)
    await expect(vote(r, v, CONTRA)).rejects.toThrow()
    for (let i = 0; i < 3; i++) await vote(r, await player(), CONTRA)
    skip(BET_WINDOW)
    await start(r)
    await settle(r, [PRO, PRO, CONTRA])
    expect(room(r).votesContra).toBe(4)
    expect(room(r).winner).toBe(PRO)
    await claimStake(r, a)
    expect(balance(a.ata)).toBe(SKR(1010))
    await expect(claimStake(r, b)).rejects.toThrow(/NothingToClaim/)
  })
})

describe('the host', () => {
  it('cannot start before the betting window; only the host starts or settles; settle is once', async () => {
    const { r } = await liveRoom()
    await expect(start(r)).rejects.toThrow(/TooEarly/)
    skip(BET_WINDOW)
    const impostor = await generateKeyPairSigner()
    svm.airdrop(impostor.address, lamports(10_000_000_000n))
    await expect(start(r, impostor)).rejects.toThrow(/NotHost/)
    await start(r)
    await expect(settle(r, [PRO, PRO, PRO], impostor)).rejects.toThrow(/NotHost/)
    await settle(r, [PRO, PRO, PRO])
    await expect(settle(r, [CONTRA, CONTRA, CONTRA])).rejects.toThrow(/NotLive/)
  })
})

describe('payouts', () => {
  it('winner takes both stakes; winning bettors split the losing pool pro rata; the vault never goes short', async () => {
    const { a, b, r } = await liveRoom()
    const x = await player()
    const y = await player()
    const z = await player()
    await bet(r, x, CONTRA, SKR(30))
    await bet(r, y, CONTRA, SKR(10))
    await bet(r, z, PRO, SKR(20))
    skip(BET_WINDOW)
    await start(r)
    await settle(r, [CONTRA, PRO, CONTRA])
    await claimStake(r, b)
    expect(balance(b.ata)).toBe(SKR(1010))
    await expect(claimStake(r, a)).rejects.toThrow(/NothingToClaim/)
    await claimBet(r, x)
    await claimBet(r, y)
    expect(balance(x.ata)).toBe(SKR(1015)) // 30 back + 30/40 of 20
    expect(balance(y.ata)).toBe(SKR(1005)) // 10 back + 10/40 of 20
    await expect(claimBet(r, z)).rejects.toThrow(/NothingToClaim/)
    await expect(claimBet(r, x)).rejects.toThrow(/AlreadyClaimed/)
    expect(balance(await vaultOf(r))).toBe(0n)
  })

  it('a draw refunds every stake and bet', async () => {
    const { a, b, r } = await liveRoom()
    const x = await player()
    await bet(r, x, PRO, SKR(7))
    skip(BET_WINDOW)
    await start(r)
    await settle(r, [PRO, CONTRA, 0])
    expect(room(r).winner).toBe(3)
    await claimStake(r, a)
    await claimStake(r, b)
    await claimBet(r, x)
    for (const p of [a, b, x]) expect(balance(p.ata)).toBe(SKR(1000))
    expect(balance(await vaultOf(r))).toBe(0n)
  })

  it('nobody bet on the winner: the losing side gets its money back', async () => {
    const { r } = await liveRoom()
    const x = await player()
    await bet(r, x, CONTRA, SKR(9))
    skip(BET_WINDOW)
    await start(r)
    await settle(r, [PRO, PRO, PRO])
    await claimBet(r, x)
    expect(balance(x.ata)).toBe(SKR(1000))
  })

  it('rounding never pays out more than the vault holds', async () => {
    const { a, r } = await liveRoom(SKR(1))
    const winners = [await player(), await player(), await player()]
    for (const w of winners) await bet(r, w, PRO, 3n)
    await bet(r, await player(), CONTRA, 10n)
    skip(BET_WINDOW)
    await start(r)
    await settle(r, [PRO, PRO, 0])
    await claimStake(r, a)
    for (const w of winners) await claimBet(r, w)
    expect(balance(winners[0].ata)).toBe(SKR(1000) + 3n) // 3 + floor(3*10/9) = 6 back for 3 bet
    expect(balance(await vaultOf(r))).toBe(1n) // one base unit of dust stays
  })

  it('a filled room the host never settles can be cancelled by anyone after 48 h, and refunds everything', async () => {
    const { a, b, r } = await liveRoom()
    const x = await player()
    await bet(r, x, CONTRA, SKR(4))
    skip(BET_WINDOW)
    await start(r)
    const stranger = await player()
    await expect(cancel(r, stranger.kp)).rejects.toThrow(/CannotCancel/)
    skip(48 * HOUR)
    await cancel(r, stranger.kp)
    await claimStake(r, a)
    await claimStake(r, b)
    await claimBet(r, x)
    for (const p of [a, b, x]) expect(balance(p.ata)).toBe(SKR(1000))
    await expect(settle(r, [PRO, PRO, PRO])).rejects.toThrow(/NotLive/)
  })

  it('settles stats: wins, losses and rating', async () => {
    const { a, b, r } = await liveRoom()
    skip(BET_WINDOW)
    await start(r)
    await settle(r, [PRO, PRO, CONTRA])
    const sa = await stats(a.kp.address)
    const sb = await stats(b.kp.address)
    expect([sa.wins, sa.losses, sa.rating]).toEqual([1, 0, 1016])
    expect([sb.wins, sb.losses, sb.rating]).toEqual([0, 1, 984])
  })
})

describe('voices', () => {
  it('one voice per wallet, paid in USDC (0.50 designed / 1 cloned, to TREASURY_WALLET), replaceable and closable', async () => {
    const usdc = await putMint(admin.address, USDC_MINT)
    const p = await player()
    const pUsdc = await putTokenAccount(p.kp.address, 5_000_000n, usdc)
    const callsign = new Uint8Array(32)
    callsign.set(new TextEncoder().encode('cocoanut'))
    const [voice] = await findVoicePda({ owner: p.kp.address })
    const treasury = await putTokenAccount(TREASURY_WALLET, 0n, usdc)
    const reg = async (kind: number, id: string, to = treasury, from = pUsdc, feeMint: Address = usdc) =>
      send(p.kp, [await getRegisterVoiceInstructionAsync({ owner: p.kp, voice, mint: feeMint, ownerToken: from, treasury: to, kind, callsign, voiceHash: await sha(id) })])
    await reg(1, 'voice-a')
    expect(balance(treasury)).toBe(1_000_000n)
    await reg(0, 'voice-b')
    expect(balance(treasury)).toBe(1_500_000n)
    expect(balance(pUsdc)).toBe(3_500_000n)
    const v = svm.getAccount(voice)
    expect(v.exists && getVoiceDecoder().decode(v.data).kind).toBe(0)
    await expect(reg(2, 'x')).rejects.toThrow(/BadKind/)
    // Not in SKR: stakes and bets use SKR, voices use USDC.
    await expect(reg(0, 'skr', await putTokenAccount(TREASURY_WALLET, 0n), p.ata, mint)).rejects.toThrow(/NotUsdc/)
    // Not to the admin either: only the fixed treasury wallet.
    await expect(reg(0, 'adm', await putTokenAccount(admin.address, 0n, usdc))).rejects.toThrow(/NotTreasury/)
    // The fee cannot be sent to the player's own account.
    await expect(reg(0, 'y', await putTokenAccount(p.kp.address, 0n, usdc))).rejects.toThrow(/NotTreasury/)
    // Too poor to pay: no voice change.
    const poor = await player()
    const poorUsdc = await putTokenAccount(poor.kp.address, 400_000n, usdc)
    const [pv] = await findVoicePda({ owner: poor.kp.address })
    await expect(send(poor.kp, [await getRegisterVoiceInstructionAsync({ owner: poor.kp, voice: pv, mint: usdc, ownerToken: poorUsdc, treasury, kind: 0, callsign, voiceHash: await sha('z') })])).rejects.toThrow(/insufficient funds/)
    expect(svm.getAccount(pv).exists).toBe(false)
    await send(p.kp, [await getCloseVoiceInstructionAsync({ owner: p.kp, voice })])
    expect(svm.getAccount(voice).exists).toBe(false)
  })
})

describe('shop', () => {
  // Same order and prices as program constants ITEM_PRICES and server/src/look.ts SHOP.
  const PRICES = [40, 60, 120, 80, 15, 20, 20, 25, 30, 30, 25, 20, 50, 60].map((n) => SKR(n))
  const buy = async (p: Player, itemId: number, treasury: Address, from = p.ata, payMint: Address = mint) =>
    send(p.kp, [
      await getBuyItemInstructionAsync({ buyer: p.kp, mint: payMint, item: (await findItemPda({ buyer: p.kp.address, itemId }))[0], buyerToken: from, treasury, itemId }),
    ])

  it('sells each item once for its SKR price, paid to TREASURY_WALLET', async () => {
    const p = await player()
    const treasury = await putTokenAccount(TREASURY_WALLET, 0n)
    await buy(p, 0, treasury)
    await buy(p, 13, treasury)
    expect(balance(treasury)).toBe(PRICES[0] + PRICES[13])
    expect(balance(p.ata)).toBe(SKR(1000) - PRICES[0] - PRICES[13])
    const [rec] = await findItemPda({ buyer: p.kp.address, itemId: 13 })
    const a = svm.getAccount(rec)
    const it = a.exists ? getItemDecoder().decode(a.data) : null
    expect([it?.owner, it?.itemId, it?.price]).toEqual([p.kp.address, 13, PRICES[13]])
    // Twice: the record already exists, nothing is paid again.
    await expect(buy(p, 0, treasury)).rejects.toThrow(/already in use/)
    expect(balance(treasury)).toBe(PRICES[0] + PRICES[13])
  })

  it('refuses unknown items, the wrong treasury, a mint the config does not allow, and a buyer who cannot pay', async () => {
    const p = await player()
    const treasury = await putTokenAccount(TREASURY_WALLET, 0n)
    await expect(buy(p, 14, treasury)).rejects.toThrow(/NoSuchItem/)
    await expect(buy(p, 1, await putTokenAccount(admin.address, 0n))).rejects.toThrow(/NotTreasury/)
    const other = await putMint(admin.address)
    await expect(buy(p, 1, await putTokenAccount(TREASURY_WALLET, 0n, other), await putTokenAccount(p.kp.address, SKR(500), other), other)).rejects.toThrow(/MintNotAllowed/)
    const poor = await player(SKR(10))
    await expect(buy(poor, 3, treasury)).rejects.toThrow(/insufficient funds/)
    expect(svm.getAccount((await findItemPda({ buyer: poor.kp.address, itemId: 3 }))[0]).exists).toBe(false)
  })
})

describe('beats', () => {
  it('a new beat costs 0.50 USDC to TREASURY_WALLET, once per beat id; never in SKR', async () => {
    const usdc = await putMint(admin.address, USDC_MINT)
    const p = await player()
    const pUsdc = await putTokenAccount(p.kp.address, 2_000_000n, usdc)
    const treasury = await putTokenAccount(TREASURY_WALLET, 0n, usdc)
    const id = new Uint8Array(16).fill(7)
    const buy = async (beatId: Uint8Array, payMint: Address = usdc, from = pUsdc, to = treasury) =>
      send(p.kp, [await getBuyBeatInstructionAsync({ buyer: p.kp, mint: payMint, beat: (await findBeatPda({ buyer: p.kp.address, beatId }))[0], buyerToken: from, treasury: to, beatId })])
    await buy(id)
    expect(balance(treasury)).toBe(500_000n)
    await expect(buy(id)).rejects.toThrow(/already in use/)
    await expect(buy(new Uint8Array(16).fill(8), mint, p.ata, await putTokenAccount(TREASURY_WALLET, 0n))).rejects.toThrow(/NotUsdc/)
    await expect(buy(new Uint8Array(16).fill(9), usdc, pUsdc, await putTokenAccount(admin.address, 0n, usdc))).rejects.toThrow(/NotTreasury/)
    expect(balance(pUsdc)).toBe(1_500_000n)
  })
})

describe('promotions', () => {
  it('a boost is 0.50 USDC and an ad 2 USDC, to TREASURY_WALLET, once per id; unknown kinds fail', async () => {
    const usdc = await putMint(admin.address, USDC_MINT)
    const p = await player()
    const pUsdc = await putTokenAccount(p.kp.address, 5_000_000n, usdc)
    const treasury = await putTokenAccount(TREASURY_WALLET, 0n, usdc)
    const buy = async (kind: number, fill: number) => {
      const promoId = new Uint8Array(16).fill(fill)
      return send(p.kp, [await getBuyPromoInstructionAsync({ buyer: p.kp, mint: usdc, promo: (await findPromoPda({ buyer: p.kp.address, promoId }))[0], buyerToken: pUsdc, treasury, kind, promoId })])
    }
    await buy(0, 1)
    expect(balance(treasury)).toBe(500_000n)
    await buy(1, 2)
    expect(balance(treasury)).toBe(2_500_000n)
    await expect(buy(0, 1)).rejects.toThrow(/already in use/)
    await expect(buy(7, 3)).rejects.toThrow(/NoSuchPromo/)
    expect(balance(pUsdc)).toBe(2_500_000n)
  })
})

describe('custom boosts', () => {
  it('a boost of any amount from 0.50 USDC up goes to TREASURY_WALLET and records the amount', async () => {
    const usdc = await putMint(admin.address, USDC_MINT)
    const p = await player()
    const pUsdc = await putTokenAccount(p.kp.address, 3_010_000_000n, usdc)
    const treasury = await putTokenAccount(TREASURY_WALLET, 0n, usdc)
    const boost = async (amount: bigint, fill: number) => {
      const promoId = new Uint8Array(16).fill(fill)
      return send(p.kp, [await getBuyBoostInstructionAsync({ buyer: p.kp, mint: usdc, promo: (await findPromoPda({ buyer: p.kp.address, promoId }))[0], buyerToken: pUsdc, treasury, promoId, amount })])
    }
    await boost(2_500_000n, 1)
    expect(balance(treasury)).toBe(2_500_000n)
    await expect(boost(100_000n, 2)).rejects.toThrow(/BadBoost/) // under 0.50
    await boost(3_000_000_000n, 3) // no upper limit: 3000 USDC is fine
    expect(balance(treasury)).toBe(3_002_500_000n)
    await expect(boost(1_000_000n, 1)).rejects.toThrow(/already in use/)
    expect(balance(pUsdc)).toBe(7_500_000n)
  })
})
