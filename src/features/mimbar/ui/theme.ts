/**
 * Mimbar's look: a cosy game show. Cream paper, candy colours, chunky buttons that press down, and Fredoka for
 * every word. PRO is sky blue, CONTRA is bubblegum pink, the host is grape, money is sunshine gold. The 3D stage
 * (server/src/watch.ts) uses the same five colours so a side reads the same everywhere.
 */
export const c = {
  bg: '#FFF6E9',
  bg2: '#FDEBD3',
  card: '#FFFFFF',
  ink: '#2D2150',
  ink2: '#5B4F7E',
  muted: '#9A8FB8',
  line: '#EFE4FF',
  pro: '#38BDF8',
  proDeep: '#0E8FCB',
  proSoft: '#DDF4FF',
  contra: '#FF5C8A',
  contraDeep: '#D63A68',
  contraSoft: '#FFE1EA',
  host: '#8B5CF6',
  hostDeep: '#6D3FD9',
  hostSoft: '#EEE5FF',
  gold: '#FFC93C',
  goldDeep: '#E0A20E',
  goldSoft: '#FFF3CC',
  mint: '#34D399',
  mintDeep: '#0FA874',
  red: '#F43F5E',
}

export const f = {
  regular: 'Fredoka_400Regular',
  medium: 'Fredoka_500Medium',
  bold: 'Fredoka_600SemiBold',
  black: 'Fredoka_700Bold',
}

export type Side = 'pro' | 'contra'
export const sideColor = (s: Side) => (s === 'pro' ? c.pro : c.contra)
export const sideDeep = (s: Side) => (s === 'pro' ? c.proDeep : c.contraDeep)
export const sideSoft = (s: Side) => (s === 'pro' ? c.proSoft : c.contraSoft)
export const sideName = (s: Side) => (s === 'pro' ? 'PRO' : 'CONTRA')

/** A stable cute colour for any wallet, for its blob avatar. */
const AVATAR = ['#38BDF8', '#FF5C8A', '#8B5CF6', '#34D399', '#FFC93C', '#FB923C', '#22D3EE', '#F472B6']
export function colorFor(seed: string): string {
  let h = 0
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0
  return AVATAR[h % AVATAR.length]
}
