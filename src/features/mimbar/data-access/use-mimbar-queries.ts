import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useMobileWallet } from '@wallet-ui/react-native-kit'
import AsyncStorage from '@react-native-async-storage/async-storage'
import { useCallback, useEffect, useState } from 'react'
import { address, createSolanaRpc } from '@solana/kit'
import { getSeekerGenesisTokens } from '@solana-mobile/skr-genesis-token'
import * as api from './mimbar-api'
import { hasVoted, readMyBet, readRoom, readStats, readVoice, tokenBalance } from './mimbar-chain'

/** Server config (mint, betting window, whether voices are on). Cached for the session. */
export function useMimbarConfig() {
  return useQuery({ queryKey: ['mimbar', 'config'], queryFn: api.getConfig, staleTime: 10 * 60_000 })
}

export function useTopics() {
  return useQuery({ queryKey: ['mimbar', 'topics'], queryFn: api.getTopics, staleTime: 60_000 })
}

export function useRooms(phase: 'open' | 'betting' | 'live' | 'done' | 'all', wallet?: string) {
  return useQuery({ queryKey: ['mimbar', 'rooms', phase, wallet], queryFn: () => api.listRooms(phase, wallet), refetchInterval: 8000 })
}

/** One show, polled every 2.5 s while the screen is open: speeches, scores and pools move live. */
export function useShow(room: string) {
  return useQuery({ queryKey: ['mimbar', 'show', room], queryFn: () => api.getShow(room), refetchInterval: 2500 })
}

/** The connected wallet's own state in one room: its bet and whether it voted. */
export function useMyRoomState(room: string) {
  const { account, client } = useMobileWallet()
  return useQuery({
    enabled: !!account,
    queryKey: ['mimbar', 'mine', room, account?.address],
    queryFn: async () => ({
      bet: await readMyBet(client.rpc, room, account!.address),
      voted: await hasVoted(client.rpc, room, account!.address),
      // The claim flags live on the room account; the server's show does not carry them.
      room: await readRoom(client.rpc, room),
    }),
    refetchInterval: 5000,
  })
}

export function useTskr() {
  const { account, client } = useMobileWallet()
  const config = useMimbarConfig()
  return useQuery({
    enabled: !!account && !!config.data,
    queryKey: ['mimbar', 'tskr', account?.address],
    queryFn: () => tokenBalance(client.rpc, account!.address, config.data!.mint),
    refetchInterval: 15000,
  })
}

export function useFaucet() {
  const { account } = useMobileWallet()
  const qc = useQueryClient()
  return useMutation({
    mutationFn: () => api.useFaucet(account!.address),
    onSuccess: () =>
      setTimeout(() => {
        void qc.invalidateQueries({ queryKey: ['mimbar', 'tskr'] })
        void qc.invalidateQueries({ queryKey: ['mimbar', 'usdc'] })
      }, 2500),
  })
}

export function useMyProfile() {
  const { account, client } = useMobileWallet()
  return useQuery({
    enabled: !!account,
    queryKey: ['mimbar', 'profile', account?.address],
    queryFn: async () => ({ stats: await readStats(client.rpc, account!.address), voice: await readVoice(client.rpc, account!.address) }),
  })
}

/**
 * Wallet sign-in for the voice studio: one signed message (no transaction, no fee) for a day-long session, kept per
 * wallet on the device.
 */
export function useSession() {
  const { account, signMessage } = useMobileWallet()
  const key = account ? `mimbar:session:${account.address}` : null
  const [token, setToken] = useState<string | null>(null)
  useEffect(() => {
    // A different wallet: forget the old session before reading this wallet's (an external store, not derived state).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setToken(null)
    if (key) void AsyncStorage.getItem(key).then(setToken)
  }, [key])
  const signIn = useMutation({
    mutationFn: async () => {
      if (!account || !key) throw new Error('Connect your wallet first')
      const { message } = await api.authChallenge(account.address)
      const signed = await signMessage(new TextEncoder().encode(message))
      // MWA returns the message with the signature appended; the server takes the last 64 bytes.
      const b64 = btoa(String.fromCharCode(...signed))
      const { token: t } = await api.authVerify(account.address, b64)
      await AsyncStorage.setItem(key, t)
      setToken(t)
      return t
    },
  })
  const signOut = useCallback(async () => {
    if (key) await AsyncStorage.removeItem(key)
    setToken(null)
  }, [key])
  return { token, signIn, signOut }
}

/** The character choices (colours, hats, house voices with previews), from the server: one list for app and stage. */
export function useLookOptions() {
  return useQuery({ queryKey: ['mimbar', 'look-options'], queryFn: api.lookOptions, staleTime: 3600_000 })
}

/** The connected wallet's character, or null before they make one. */
export function useMyLook() {
  const { account } = useMobileWallet()
  return useQuery({ enabled: !!account, queryKey: ['mimbar', 'look', account?.address], queryFn: () => api.getLook(account!.address) })
}

/**
 * Seeker Genesis Token: the soulbound-ish NFT every Seeker phone mints. It only exists on MAINNET, so this is a
 * read-only check there (Solana Mobile's own package, which verifies group membership), separate from the devnet
 * game. Holders get the Seeker badge.
 */
const MAINNET_RPC = 'https://api.mainnet-beta.solana.com'
export function useSeekerGenesis() {
  const { account } = useMobileWallet()
  return useQuery({
    enabled: !!account,
    queryKey: ['seeker-genesis', account?.address],
    queryFn: async () => (await getSeekerGenesisTokens(createSolanaRpc(MAINNET_RPC), address(account!.address))).map((t) => String(t.mint)),
    staleTime: 3600_000,
    retry: 1,
  })
}

/** The wallet's devnet USDC: custom voices are paid in it. */
export function useUsdc() {
  const { account, client } = useMobileWallet()
  const config = useMimbarConfig()
  return useQuery({
    enabled: !!account && !!config.data?.usdcMint,
    queryKey: ['mimbar', 'usdc', account?.address],
    queryFn: () => tokenBalance(client.rpc, account!.address, config.data!.usdcMint),
    refetchInterval: 15000,
  })
}

/** Shop item ids the connected wallet owns (its on-chain Item records, read by the server). */
export function useOwnedItems() {
  const { account } = useMobileWallet()
  return useQuery({ enabled: !!account, queryKey: ['mimbar', 'owned', account?.address], queryFn: () => api.ownedItems(account!.address) })
}

/** A show format's names (sides, rounds…) from the server; debate until the config loads or for an unknown id. */
export function useMode(id: string | undefined | null): api.ModeInfo {
  const config = useMimbarConfig()
  return config.data?.modes?.find((m) => m.id === (id || 'debate')) ?? api.DEBATE
}
