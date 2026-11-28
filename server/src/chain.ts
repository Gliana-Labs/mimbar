import {
  AccountRole,
  address,
  appendTransactionMessageInstructions,
  createKeyPairSignerFromBytes,
  createKeyPairSignerFromPrivateKeyBytes,
  createSolanaRpc,
  createTransactionMessage,
  getAddressEncoder,
  getBase64EncodedWireTransaction,
  getProgramDerivedAddress,
  getSignatureFromTransaction,
  pipe,
  setTransactionMessageFeePayerSigner,
  setTransactionMessageLifetimeUsingBlockhash,
  signTransactionMessageWithSigners,
  type Address,
  type Instruction,
  type KeyPairSigner,
} from '@solana/kit';
import type { Env } from './env';
import {
  findRoomPda,
  findVaultPda,
  findVoicePda,
  findItemPda,
  findBeatPda,
  getVoiceDecoder,
  USDC_MINT,
  getCreateRoomInstructionAsync,
  getJoinRoomInstructionAsync,
  getRoomDecoder,
  getSettleInstructionAsync,
  getStartShowInstructionAsync,
  type Room,
} from './generated';

/** Room.status values (program/mimbar). */
export const STATUS = { OPEN: 0, READY: 1, LIVE: 2, SETTLED: 3, CANCELLED: 4 } as const;

export const TOKEN_PROGRAM = address('TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA');
export const ATA_PROGRAM = address('ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL');
export const SYSTEM_PROGRAM = address('11111111111111111111111111111111');

export const rpcFor = (env: Env) => createSolanaRpc(env.SOLANA_RPC || env.RPC_URL);

export async function sha256(data: string | Uint8Array): Promise<Uint8Array> {
  const bytes = typeof data === 'string' ? new TextEncoder().encode(data) : data;
  return new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
}
export const hex = (b: Uint8Array) => [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
export const sameBytes = (a: ArrayLike<number>, b: ArrayLike<number>) => a.length === b.length && Array.from(a).every((x, i) => x === b[i]);

export async function readRoom(env: Env, room: string): Promise<Room | null> {
  const { value } = await rpcFor(env).getAccountInfo(address(room), { encoding: 'base64' }).send();
  if (!value) return null;
  try {
    return getRoomDecoder().decode(base64Bytes(value.data[0]));
  } catch {
    return null;
  }
}

/** The voice hash a wallet paid to register on-chain (register_voice takes the fee), or null when it never did. */
export async function readVoiceHash(env: Env, wallet: string): Promise<Uint8Array | null> {
  const [pda] = await findVoicePda({ owner: address(wallet) });
  const { value } = await rpcFor(env).getAccountInfo(pda, { encoding: 'base64' }).send();
  if (!value) return null;
  try {
    return Uint8Array.from(getVoiceDecoder().decode(base64Bytes(value.data[0])).voiceHash);
  } catch {
    return null;
  }
}

export function base64Bytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

// ── signers ──────────────────────────────────────────────────────────────────

let hostCache: { raw: string; signer: KeyPairSigner } | null = null;

/** The host authority, from the HOST_KEY secret (a solana-keygen JSON array). */
export async function hostSigner(env: Env): Promise<KeyPairSigner> {
  if (!env.HOST_KEY) throw new Error('HOST_KEY is not set');
  if (hostCache?.raw === env.HOST_KEY) return hostCache.signer;
  const signer = await createKeyPairSignerFromBytes(Uint8Array.from(JSON.parse(env.HOST_KEY) as number[]));
  hostCache = { raw: env.HOST_KEY, signer };
  return signer;
}

/**
 * The two house debaters, derived from the host key so there is no third secret: seed = sha256(host secret || label).
 * They only ever play stake-0 rooms, so Byte always has a show to host when no players are waiting.
 */
export async function houseSigner(env: Env, side: 'pro' | 'contra'): Promise<KeyPairSigner> {
  if (!env.HOST_KEY) throw new Error('HOST_KEY is not set');
  const secret = Uint8Array.from(JSON.parse(env.HOST_KEY) as number[]).slice(0, 32);
  const label = new TextEncoder().encode(`mimbar-house-${side}`);
  const seed = await sha256(new Uint8Array([...secret, ...label]));
  return createKeyPairSignerFromPrivateKeyBytes(seed);
}

// ── sending ──────────────────────────────────────────────────────────────────

/** Build, sign with every signer the instructions name, send, and wait for confirmation. */
export async function send(env: Env, feePayer: KeyPairSigner, instructions: Instruction[]): Promise<string> {
  const rpc = rpcFor(env);
  const { value: blockhash } = await rpc.getLatestBlockhash().send();
  const message = pipe(
    createTransactionMessage({ version: 0 }),
    (m) => setTransactionMessageFeePayerSigner(feePayer, m),
    (m) => setTransactionMessageLifetimeUsingBlockhash(blockhash, m),
    (m) => appendTransactionMessageInstructions(instructions, m),
  );
  const signed = await signTransactionMessageWithSigners(message);
  const signature = getSignatureFromTransaction(signed);
  let sendError: unknown = null;
  try {
    await rpc.sendTransaction(getBase64EncodedWireTransaction(signed), { encoding: 'base64', preflightCommitment: 'confirmed' }).send();
  } catch (err) {
    sendError = err;
  }
  // The send is not the source of truth (a duplicate send errors for a transaction that landed): the status is.
  for (let i = 0; i < 30; i++) {
    let s: Awaited<ReturnType<ReturnType<typeof rpc.getSignatureStatuses>['send']>>['value'][number] = null;
    try {
      s = (await rpc.getSignatureStatuses([signature]).send()).value[0];
    } catch {
      // A rate-limited status read (public devnet answers 429 under load, seen 2026-11-27) says nothing about the
      // transaction: keep polling instead of reporting a landed transaction as failed.
    }
    if (s?.err) throw new Error(`transaction failed: ${JSON.stringify(s.err)}`);
    if (s?.confirmationStatus === 'confirmed' || s?.confirmationStatus === 'finalized') return signature;
    if (sendError && i > 5) break;
    await new Promise((r) => setTimeout(r, 1000));
  }
  throw sendError instanceof Error ? sendError : new Error('transaction did not confirm');
}

// ── host instructions ────────────────────────────────────────────────────────

export async function startShow(env: Env, room: string): Promise<string> {
  const host = await hostSigner(env);
  return send(env, host, [(await getStartShowInstructionAsync({ host, room: address(room) })) as Instruction]);
}

export async function statsAddress(player: Address): Promise<Address> {
  const [pda] = await getProgramDerivedAddress({
    programAddress: PROGRAM,
    seeds: [new TextEncoder().encode('stats'), getAddressEncoder().encode(player)],
  });
  return pda;
}
const PROGRAM = address('EEyrv4My7kSgbn9Ta9e3GwGzVJL7Wz3oEhHB2FDZCPfo');

export async function settle(env: Env, room: string, pro: Address, contra: Address, roundWinners: number[], recordHash: Uint8Array) {
  const host = await hostSigner(env);
  const ix = await getSettleInstructionAsync({
    host,
    room: address(room),
    proStats: await statsAddress(pro),
    contraStats: await statsAddress(contra),
    roundWinners: Uint8Array.from(roundWinners),
    recordHash,
  });
  return send(env, host, [ix as Instruction]);
}

// ── tokens and SOL (faucet, house) ───────────────────────────────────────────

export async function ataOf(owner: Address, mint: Address): Promise<Address> {
  const enc = getAddressEncoder();
  const [ata] = await getProgramDerivedAddress({ programAddress: ATA_PROGRAM, seeds: [enc.encode(owner), enc.encode(TOKEN_PROGRAM), enc.encode(mint)] });
  return ata;
}

function u64le(n: bigint) {
  const b = new Uint8Array(8);
  new DataView(b.buffer).setBigUint64(0, n, true);
  return b;
}

export function createAtaIdempotentIx(payer: KeyPairSigner, ata: Address, owner: Address, mint: Address): Instruction {
  return {
    programAddress: ATA_PROGRAM,
    accounts: [
      { address: payer.address, role: AccountRole.WRITABLE_SIGNER, signer: payer },
      { address: ata, role: AccountRole.WRITABLE },
      { address: owner, role: AccountRole.READONLY },
      { address: mint, role: AccountRole.READONLY },
      { address: SYSTEM_PROGRAM, role: AccountRole.READONLY },
      { address: TOKEN_PROGRAM, role: AccountRole.READONLY },
    ],
    data: new Uint8Array([1]),
  } as Instruction;
}

export function mintToIx(mint: Address, dest: Address, authority: KeyPairSigner, amount: bigint): Instruction {
  return {
    programAddress: TOKEN_PROGRAM,
    accounts: [
      { address: mint, role: AccountRole.WRITABLE },
      { address: dest, role: AccountRole.WRITABLE },
      { address: authority.address, role: AccountRole.READONLY_SIGNER, signer: authority },
    ],
    data: new Uint8Array([7, ...u64le(amount)]),
  } as Instruction;
}

export function transferSolIx(from: KeyPairSigner, to: Address, lamports: bigint): Instruction {
  const data = new Uint8Array(12);
  new DataView(data.buffer).setUint32(0, 2, true);
  data.set(u64le(lamports), 4);
  return {
    programAddress: SYSTEM_PROGRAM,
    accounts: [
      { address: from.address, role: AccountRole.WRITABLE_SIGNER, signer: from },
      { address: to, role: AccountRole.WRITABLE },
    ],
    data,
  } as Instruction;
}

export const FAUCET_TOKENS = 100_000_000n; // 100 tSKR (6 decimals)
/** 1 devnet USDC per wallet (one clone or two designed voices), sent from the host's own USDC while it lasts. */
export const FAUCET_USDC = 1_000_000n;
export const FAUCET_LAMPORTS = 20_000_000n; // 0.02 SOL: enough for a few rooms, bets and votes on devnet

/**
 * 100 tSKR and a little devnet SOL, so a new wallet can play, plus 1 devnet USDC for a custom voice while the host
 * has some (it is not the USDC mint authority: the operator tops the host up from Circle's faucet). The host is the
 * test SKR mint's authority.
 */
export async function faucet(env: Env, wallet: string): Promise<{ signature: string; usdc: number }> {
  const host = await hostSigner(env);
  const owner = address(wallet);
  const mint = address(env.MINT);
  const ata = await ataOf(owner, mint);
  const ixs: Instruction[] = [createAtaIdempotentIx(host, ata, owner, mint), mintToIx(mint, ata, host, FAUCET_TOKENS), transferSolIx(host, owner, FAUCET_LAMPORTS)];
  let usdc = 0;
  const hostUsdc = await ataOf(host.address, USDC_MINT);
  const bal = await rpcFor(env).getTokenAccountBalance(hostUsdc).send().catch(() => null);
  if (bal && BigInt(bal.value.amount) >= FAUCET_USDC) {
    const dest = await ataOf(owner, USDC_MINT);
    ixs.push(createAtaIdempotentIx(host, dest, owner, USDC_MINT), transferCheckedIx(hostUsdc, USDC_MINT, dest, host, FAUCET_USDC, 6));
    usdc = 1;
  }
  return { signature: await send(env, host, ixs), usdc };
}

/** A wallet's USDC in base units (0 when it has no USDC account). */
export async function usdcBalance(env: Env, wallet: string): Promise<bigint> {
  const ata = await ataOf(address(wallet), USDC_MINT);
  const bal = await rpcFor(env).getTokenAccountBalance(ata).send().catch(() => null);
  return bal ? BigInt(bal.value.amount) : 0n;
}

/** The shop item ids a wallet owns: one getMultipleAccounts over its Item records (shop.rs). */
export async function ownedItems(env: Env, wallet: string, count: number): Promise<Set<number>> {
  const pdas = await Promise.all(Array.from({ length: count }, async (_, i) => (await findItemPda({ buyer: address(wallet), itemId: i }))[0]));
  const { value } = await rpcFor(env).getMultipleAccounts(pdas, { encoding: 'base64' }).send();
  return new Set(value.map((a, i) => (a ? i : -1)).filter((i) => i >= 0));
}

/** True when the wallet has the Item record for this shop item (bought it). */
export async function ownsItem(env: Env, wallet: string, itemId: number): Promise<boolean> {
  const [pda] = await findItemPda({ buyer: address(wallet), itemId });
  const { value } = await rpcFor(env).getAccountInfo(pda, { encoding: 'base64' }).send();
  return value !== null;
}

/** True when the wallet paid for this beat id (its on-chain Beat record exists, music.rs). */
export async function ownsBeat(env: Env, wallet: string, beatId: Uint8Array): Promise<boolean> {
  const [pda] = await findBeatPda({ buyer: address(wallet), beatId });
  const { value } = await rpcFor(env).getAccountInfo(pda, { encoding: 'base64' }).send();
  return value !== null;
}

/** SPL Token TransferChecked (instruction 12). */
export function transferCheckedIx(source: Address, mint: Address, dest: Address, authority: KeyPairSigner, amount: bigint, decimals: number): Instruction {
  return {
    programAddress: TOKEN_PROGRAM,
    accounts: [
      { address: source, role: AccountRole.WRITABLE },
      { address: mint, role: AccountRole.READONLY },
      { address: dest, role: AccountRole.WRITABLE },
      { address: authority.address, role: AccountRole.READONLY_SIGNER, signer: authority },
    ],
    data: new Uint8Array([12, ...u64le(amount), decimals]),
  } as Instruction;
}

/**
 * The house takes the open seat of a player's FREE room (the player asked for an AI opponent because nobody joined).
 * Stake-0 only, checked on-chain by the caller, so the house never puts tokens at risk; the host pays the fees.
 */
export async function houseJoin(env: Env, room: string, side: 'pro' | 'contra', reason: string): Promise<string> {
  const host = await hostSigner(env);
  const h = await houseSigner(env, side);
  const mint = address(env.MINT);
  const setup: Instruction[] = [];
  const { value } = await rpcFor(env).getBalance(h.address).send();
  if (value < 10_000_000n) setup.push(transferSolIx(host, h.address, 30_000_000n));
  setup.push(createAtaIdempotentIx(host, await ataOf(h.address, mint), h.address, mint));
  await send(env, host, setup);
  const join = await getJoinRoomInstructionAsync({
    joiner: h,
    room: address(room),
    vault: (await findVaultPda({ room: address(room) }))[0],
    joinerToken: await ataOf(h.address, mint),
    reasonHash: await sha256(reason),
  });
  return send(env, host, [join as Instruction]);
}

/**
 * A stake-0 room between the two house debaters, so Byte has a show to host when no players are waiting. Two
 * transactions (create by house PRO, join by house CONTRA); the host pays the fees and tops the house wallets up.
 */
export async function createHouseRoom(env: Env, topic: string, proReason: string, contraReason: string): Promise<{ room: string; roomId: bigint }> {
  const host = await hostSigner(env);
  const a = await houseSigner(env, 'pro');
  const b = await houseSigner(env, 'contra');
  const mint = address(env.MINT);
  const rpc = rpcFor(env);
  const setup: Instruction[] = [];
  for (const h of [a, b]) {
    const { value } = await rpc.getBalance(h.address).send();
    if (value < 10_000_000n) setup.push(transferSolIx(host, h.address, 30_000_000n));
    setup.push(createAtaIdempotentIx(host, await ataOf(h.address, mint), h.address, mint));
  }
  await send(env, host, setup);

  const roomId = BigInt(Date.now()) * 1000n + BigInt(Math.floor(Math.random() * 1000));
  const [room] = await findRoomPda({ creator: a.address, roomId });
  const [vault] = await findVaultPda({ room });
  const create = await getCreateRoomInstructionAsync({
    creator: a,
    mint,
    room,
    vault,
    creatorToken: await ataOf(a.address, mint),
    roomId,
    topicHash: await sha256(topic),
    side: 1,
    reasonHash: await sha256(proReason),
    stake: 0n,
  });
  await send(env, host, [create as Instruction]);
  const join = await getJoinRoomInstructionAsync({
    joiner: b,
    room,
    vault,
    joinerToken: await ataOf(b.address, mint),
    reasonHash: await sha256(contraReason),
  });
  await send(env, host, [join as Instruction]);
  return { room, roomId };
}
