/**
 * Reads from the Mimbar program (rooms, bets, votes, stats, voices) and small helpers, with the template's Codama
 * client (`@project/anchor`). Writes are in use-mimbar-program.ts.
 */
import {
  address,
  getAddressEncoder,
  getProgramDerivedAddress,
  type Address,
  type GetAccountInfoApi,
  type GetTokenAccountBalanceApi,
  type Rpc,
} from '@solana/kit'
import { sha256 as nobleSha256 } from '@noble/hashes/sha2'
import { fetchMaybeBet, fetchMaybeRoom, fetchMaybeStats, fetchMaybeVoice, findBetPda, findVoicePda, findVotePda, MIMBAR_PROGRAM_ADDRESS } from '@project/anchor'

type R = Rpc<GetAccountInfoApi & GetTokenAccountBalanceApi>

export const DECIMALS = 6
export const TOKEN_PROGRAM = address('TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA')
const ATA_PROGRAM = address('ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL')

export const sha256 = (text: string) => nobleSha256(new TextEncoder().encode(text))
export const hexToBytes = (hex: string) => Uint8Array.from(hex.match(/../g)?.map((h) => parseInt(h, 16)) ?? [])
export const toBase = (tokens: number) => BigInt(Math.round(tokens * 10 ** DECIMALS))
export const fromBase = (base: bigint | string | number) => Number(BigInt(base)) / 10 ** DECIMALS
export const short = (a: string) => `${a.slice(0, 4)}…${a.slice(-4)}`

export async function ataOf(owner: Address, mint: Address): Promise<Address> {
  const enc = getAddressEncoder()
  const [ata] = await getProgramDerivedAddress({ programAddress: ATA_PROGRAM, seeds: [enc.encode(owner), enc.encode(TOKEN_PROGRAM), enc.encode(mint)] })
  return ata
}

export async function statsPda(player: Address): Promise<Address> {
  const [pda] = await getProgramDerivedAddress({
    programAddress: MIMBAR_PROGRAM_ADDRESS,
    seeds: [new TextEncoder().encode('stats'), getAddressEncoder().encode(player)],
  })
  return pda
}

export async function readRoom(rpc: R, room: string) {
  const a = await fetchMaybeRoom(rpc, address(room))
  return a.exists ? a.data : null
}

export async function readMyBet(rpc: R, room: string, owner: Address) {
  const [pda] = await findBetPda({ room: address(room), owner })
  const a = await fetchMaybeBet(rpc, pda)
  return a.exists ? a.data : null
}

export async function hasVoted(rpc: R, room: string, voter: Address) {
  const [pda] = await findVotePda({ room: address(room), voter })
  const { value } = await rpc.getAccountInfo(pda, { encoding: 'base64' }).send()
  return value !== null
}

export async function readStats(rpc: R, player: Address) {
  const a = await fetchMaybeStats(rpc, await statsPda(player))
  return a.exists ? a.data : null
}

export async function readVoice(rpc: R, owner: Address) {
  const [pda] = await findVoicePda({ owner })
  const a = await fetchMaybeVoice(rpc, pda)
  if (!a.exists) return null
  const bytes = Uint8Array.from(a.data.callsign)
  const end = bytes.indexOf(0)
  return {
    kind: a.data.kind === 1 ? ('clone' as const) : ('designed' as const),
    name: new TextDecoder().decode(end >= 0 ? bytes.slice(0, end) : bytes),
    /** Hex sha256 of the voice id that was paid for; compare with the server's to know the voice is active. */
    voiceHash: [...a.data.voiceHash].map((x) => x.toString(16).padStart(2, '0')).join(''),
  }
}

export async function tokenBalance(rpc: R, owner: Address, mint: string): Promise<number> {
  try {
    const { value } = await rpc.getTokenAccountBalance(await ataOf(owner, address(mint))).send()
    return Number(value.amount) / 10 ** DECIMALS
  } catch {
    return 0
  }
}

/** Program errors (MimbarError, Anchor adds 6000) in words a player understands. */
const ERRORS: Record<number, string> = {
  6004: 'This token is not accepted.',
  6005: 'The room is no longer open.',
  6006: 'The room expired.',
  6007: 'You cannot join your own room.',
  6009: 'Bets are closed: the show has started.',
  6010: 'You already bet on the other side.',
  6011: 'Voting is closed for this room.',
  6017: 'Nothing to claim here.',
  6018: 'The room has not finished yet.',
  6019: 'Already claimed.',
}
export function friendlyError(err: unknown): string {
  const raw = err instanceof Error ? `${err.message} ${String((err as { cause?: unknown }).cause ?? '')}` : String(err)
  const hex = raw.match(/custom program error: 0x([0-9a-f]+)/i)
  const dec = raw.match(/"Custom":\s*(\d+)/) ?? raw.match(/code:\s*(\d{4})/)
  const code = hex ? parseInt(hex[1], 16) : dec ? Number(dec[1]) : NaN
  if (ERRORS[code]) return ERRORS[code]
  if (/insufficient|0x1\b/i.test(raw)) return 'Not enough tSKR or SOL. Tap the coin to get test tokens.'
  if (/declined|reject|cancel/i.test(raw)) return 'Cancelled in your wallet. Nothing happened.'
  return raw.slice(0, 160)
}
