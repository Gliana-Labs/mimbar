import {
  appendTransactionMessageInstructions,
  assertIsTransactionMessageWithSingleSendingSigner,
  createTransactionMessage,
  getBase58Decoder,
  pipe,
  setTransactionMessageFeePayerSigner,
  setTransactionMessageLifetimeUsingBlockhash,
  signAndSendTransactionMessageWithSigners,
  signature,
  address,
  type Instruction,
  type TransactionSigner,
} from '@solana/kit'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useMobileWallet } from '@wallet-ui/react-native-kit'
import { AppState } from 'react-native'
import { createRecentSignatureConfirmationPromiseFactory, getTimeoutPromise, waitForRecentTransactionConfirmationUntilTimeout } from '@solana/transaction-confirmation'
import {
  findRoomPda,
  findVaultPda,
  findVoicePda,
  getCancelRoomInstruction,
  getCastVoteInstructionAsync,
  getClaimBetInstructionAsync,
  getClaimStakeInstructionAsync,
  getCloseVoiceInstructionAsync,
  getCreateRoomInstructionAsync,
  getJoinRoomInstructionAsync,
  getPlaceBetInstructionAsync,
  getRegisterVoiceInstructionAsync,
  TREASURY_WALLET,
  findItemPda,
  getBuyItemInstructionAsync,
  findBeatPda,
  getBuyBeatInstructionAsync,
  findPromoPda,
  getBuyPromoInstructionAsync,
  getBuyBoostInstructionAsync,
} from '@project/anchor'
import { ataOf, hexToBytes, sha256, toBase } from './mimbar-chain'
import type { Side } from './mimbar-api'

const side = (s: Side) => (s === 'pro' ? 1 : 2)

/**
 * Every Mimbar transaction a player signs, sent through the wallet with Mobile Wallet Adapter (the template's
 * pattern: the wallet's sending signer is the only signer and the fee payer; wait for the app to be in front again,
 * then for the cluster to confirm). Each mutation refreshes the Mimbar queries when it settles, success or not: the
 * wallet may have submitted after the app stopped waiting.
 */
export function useMimbarProgram() {
  const { account, chain, client, getTransactionSigner } = useMobileWallet()
  const queryClient = useQueryClient()

  async function send(build: (signer: TransactionSigner) => Promise<Instruction[]>) {
    if (!account) throw new Error('Connect your wallet first')
    const {
      context: { slot: minContextSlot },
      value: latestBlockhash,
    } = await client.rpc.getLatestBlockhash().send()
    const signer = getTransactionSigner(account.address, minContextSlot)
    const instructions = await build(signer)
    const message = pipe(
      createTransactionMessage({ version: 0 }),
      (m) => setTransactionMessageFeePayerSigner(signer, m),
      (m) => setTransactionMessageLifetimeUsingBlockhash(latestBlockhash, m),
      (m) => appendTransactionMessageInstructions(instructions, m),
    )
    assertIsTransactionMessageWithSingleSendingSigner(message)
    const bytes = await signAndSendTransactionMessageWithSigners(message)
    const sig = signature(getBase58Decoder().decode(bytes))
    // Android blocks network access while the wallet is in front, so wait until this app is back.
    if (AppState.currentState !== 'active') {
      await new Promise<void>((resolve) => {
        const sub = AppState.addEventListener('change', (state) => {
          if (state === 'active') {
            sub.remove()
            resolve()
          }
        })
      })
    }
    await waitForRecentTransactionConfirmationUntilTimeout({
      commitment: 'confirmed',
      getRecentSignatureConfirmationPromise: createRecentSignatureConfirmationPromiseFactory(client),
      getTimeoutPromise,
      signature: sig,
    })
    return sig
  }

  const onSettled = () => queryClient.invalidateQueries({ queryKey: ['mimbar'] })
  const useM = <A,>(fn: (a: A) => Promise<unknown>) => useMutation({ mutationFn: fn, onSettled })

  return {
    chain,
    createRoom: useM(async (a: { mint: string; topic: string; side: Side; reason: string; stakeTokens: number }) => {
      let room = ''
      await send(async (signer) => {
        const mint = address(a.mint)
        const roomId = BigInt(Date.now()) * 1000n + BigInt(Math.floor(Math.random() * 1000))
        const [r] = await findRoomPda({ creator: signer.address, roomId })
        const [vault] = await findVaultPda({ room: r })
        room = r
        return [
          await getCreateRoomInstructionAsync({
            creator: signer,
            mint,
            room: r,
            vault,
            creatorToken: await ataOf(signer.address, mint),
            roomId,
            topicHash: sha256(a.topic),
            side: side(a.side),
            reasonHash: sha256(a.reason),
            stake: toBase(a.stakeTokens),
          }),
        ]
      })
      return room
    }),
    joinRoom: useM((a: { room: string; mint: string; reason: string }) =>
      send(async (signer) => {
        const room = address(a.room)
        return [
          await getJoinRoomInstructionAsync({
            joiner: signer,
            room,
            vault: (await findVaultPda({ room }))[0],
            joinerToken: await ataOf(signer.address, address(a.mint)),
            reasonHash: sha256(a.reason),
          }),
        ]
      }),
    ),
    placeBet: useM((a: { room: string; mint: string; side: Side; tokens: number }) =>
      send(async (signer) => {
        const room = address(a.room)
        return [
          await getPlaceBetInstructionAsync({
            bettor: signer,
            room,
            vault: (await findVaultPda({ room }))[0],
            bettorToken: await ataOf(signer.address, address(a.mint)),
            side: side(a.side),
            amount: toBase(a.tokens),
          }),
        ]
      }),
    ),
    castVote: useM((a: { room: string; side: Side }) => send(async (signer) => [await getCastVoteInstructionAsync({ voter: signer, room: address(a.room), side: side(a.side) })])),
    claimStake: useM((a: { room: string; mint: string }) =>
      send(async (signer) => {
        const room = address(a.room)
        return [await getClaimStakeInstructionAsync({ owner: signer, room, vault: (await findVaultPda({ room }))[0], ownerToken: await ataOf(signer.address, address(a.mint)) })]
      }),
    ),
    claimBet: useM((a: { room: string; mint: string }) =>
      send(async (signer) => {
        const room = address(a.room)
        return [await getClaimBetInstructionAsync({ owner: signer, room, vault: (await findVaultPda({ room }))[0], ownerToken: await ataOf(signer.address, address(a.mint)) })]
      }),
    ),
    cancelRoom: useM((room: string) => send(async (signer) => [getCancelRoomInstruction({ caller: signer, room: address(room) })])),
    // Pays the voice fee in USDC (VOICE_FEE_DESIGNED / VOICE_FEE_CLONE base units) to TREASURY_WALLET's USDC account
    // and records the voice's hash. The server only speaks with a player's own voice once this is on-chain.
    registerVoice: useM((a: { kind: 'clone' | 'designed'; name: string; voiceHash: string; mint: string }) =>
      send(async (signer) => {
        const callsign = new Uint8Array(32)
        callsign.set(new TextEncoder().encode(a.name).slice(0, 32))
        const mint = address(a.mint)
        const [voice] = await findVoicePda({ owner: signer.address })
        return [
          await getRegisterVoiceInstructionAsync({
            owner: signer,
            voice,
            mint,
            ownerToken: await ataOf(signer.address, mint),
            treasury: await ataOf(TREASURY_WALLET, mint),
            kind: a.kind === 'clone' ? 1 : 0,
            callsign,
            voiceHash: hexToBytes(a.voiceHash),
          }),
        ]
      }),
    ),
    // Buys a shop cosmetic: pays its SKR price (program constant ITEM_PRICES) to TREASURY_WALLET and creates the Item
    // record that proves ownership.
    buyItem: useM((a: { itemId: number; mint: string }) =>
      send(async (signer) => {
        const mint = address(a.mint)
        return [
          await getBuyItemInstructionAsync({
            buyer: signer,
            mint,
            item: (await findItemPda({ buyer: signer.address, itemId: a.itemId }))[0],
            buyerToken: await ataOf(signer.address, mint),
            treasury: await ataOf(TREASURY_WALLET, mint),
            itemId: a.itemId,
          }),
        ]
      }),
    ),
    // A boost of a chosen amount (buy_boost, 0.50 to 1000 USDC to TREASURY_WALLET); boosts are ordered by amount.
    buyBoost: useM((a: { promoIdHex: string; usdcMint: string; amountUsdc: number }) =>
      send(async (signer) => {
        const mint = address(a.usdcMint)
        const promoId = hexToBytes(a.promoIdHex)
        return [
          await getBuyBoostInstructionAsync({
            buyer: signer,
            mint,
            promo: (await findPromoPda({ buyer: signer.address, promoId }))[0],
            buyerToken: await ataOf(signer.address, mint),
            treasury: await ataOf(TREASURY_WALLET, mint),
            promoId,
            amount: BigInt(Math.round(a.amountUsdc * 1e6)),
          }),
        ]
      }),
    ),
    // Paid promotion (PROMO_BOOST_FEE / PROMO_AD_FEE in USDC to TREASURY_WALLET); the server then shows it.
    buyPromo: useM((a: { kind: number; promoIdHex: string; usdcMint: string }) =>
      send(async (signer) => {
        const mint = address(a.usdcMint)
        const promoId = hexToBytes(a.promoIdHex)
        return [
          await getBuyPromoInstructionAsync({
            buyer: signer,
            mint,
            promo: (await findPromoPda({ buyer: signer.address, promoId }))[0],
            buyerToken: await ataOf(signer.address, mint),
            treasury: await ataOf(TREASURY_WALLET, mint),
            kind: a.kind,
            promoId,
          }),
        ]
      }),
    ),
    // Pays for a new rap beat (BEAT_FEE in USDC to TREASURY_WALLET); the server then makes it once for this id.
    buyBeat: useM((a: { beatIdHex: string; usdcMint: string }) =>
      send(async (signer) => {
        const mint = address(a.usdcMint)
        const beatId = hexToBytes(a.beatIdHex)
        return [
          await getBuyBeatInstructionAsync({
            buyer: signer,
            mint,
            beat: (await findBeatPda({ buyer: signer.address, beatId }))[0],
            buyerToken: await ataOf(signer.address, mint),
            treasury: await ataOf(TREASURY_WALLET, mint),
            beatId,
          }),
        ]
      }),
    ),
    closeVoice: useM(() =>
      send(async (signer) => {
        const [voice] = await findVoicePda({ owner: signer.address })
        return [await getCloseVoiceInstructionAsync({ owner: signer, voice })]
      }),
    ),
  }
}
