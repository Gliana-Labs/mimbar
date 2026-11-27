import { address, getAddressEncoder } from '@solana/kit';
import type { Env } from './env';
import type { Store } from './store';
import { base64Bytes, sha256 } from './chain';

/**
 * Wallet sign-in for the endpoints that spend our money (voice design and clone): the app signs one message with
 * the wallet through Mobile Wallet Adapter, and gets a session token for a day. Rooms, reasons and bets need no
 * sign-in: they are transactions, and the chain already knows who signed them.
 */
const SESSION_SECONDS = 24 * 3600;

export const signInMessage = (wallet: string, nonce: string) => `Mimbar sign-in\nWallet: ${wallet}\nNonce: ${nonce}`;

export async function challenge(store: Store, wallet: string): Promise<{ nonce: string; message: string }> {
  address(wallet); // throws on a malformed address
  const nonce = crypto.randomUUID();
  await store.putKey(`nonce:${wallet}`, nonce, 300);
  return { nonce, message: signInMessage(wallet, nonce) };
}

/** `signature` is base64 (what MWA signMessages returns). The nonce is single-use. */
export async function verify(env: Env, store: Store, wallet: string, signatureB64: string): Promise<string | null> {
  const nonce = await store.getKey(`nonce:${wallet}`);
  if (!nonce) return null;
  await store.putKey(`nonce:${wallet}`, '', 1);
  const message = new TextEncoder().encode(signInMessage(wallet, nonce));
  let sig = base64Bytes(signatureB64);
  // MWA signMessages returns the message with the signature appended (message + 64 bytes); the wallet adapter
  // takes the last 64 bytes, and so do we. A bare 64-byte signature passes through.
  if (sig.length > 64) sig = sig.slice(sig.length - 64);
  const pub = new Uint8Array(getAddressEncoder().encode(address(wallet)));
  const key = await crypto.subtle.importKey('raw', pub, { name: 'Ed25519' }, false, ['verify']);
  const ok = await crypto.subtle.verify({ name: 'Ed25519' }, key, sig, message);
  return ok ? session(env, wallet) : null;
}

async function hmacKey(env: Env) {
  const secret = env.SESSION_SECRET ?? (env.HOST_KEY ? [...(await sha256(`session:${env.HOST_KEY}`))].join(',') : 'dev-only-secret');
  return crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}

const b64url = (b: Uint8Array) => btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const fromB64url = (s: string) => base64Bytes(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4));

async function session(env: Env, wallet: string): Promise<string> {
  const body = b64url(new TextEncoder().encode(JSON.stringify({ w: wallet, exp: Date.now() + SESSION_SECONDS * 1000 })));
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC', await hmacKey(env), new TextEncoder().encode(body)));
  return `${body}.${b64url(mac)}`;
}

/** The wallet a session token belongs to, or null. */
export async function walletOf(env: Env, token: string | undefined | null): Promise<string | null> {
  if (!token) return null;
  const [body, mac] = token.replace(/^Bearer\s+/i, '').split('.');
  if (!body || !mac) return null;
  const ok = await crypto.subtle.verify('HMAC', await hmacKey(env), fromB64url(mac), new TextEncoder().encode(body));
  if (!ok) return null;
  const { w, exp } = JSON.parse(new TextDecoder().decode(fromB64url(body))) as { w: string; exp: number };
  return exp > Date.now() ? w : null;
}

/** "four eight two one" → "4821", so a spoken code matches whatever way the transcript writes it. */
export function digitsOf(text: string): string {
  const words: Record<string, string> = {
    zero: '0', oh: '0', one: '1', two: '2', three: '3', four: '4', five: '5', six: '6', seven: '7', eight: '8', nine: '9',
    nol: '0', kosong: '0', satu: '1', dua: '2', tiga: '3', empat: '4', lima: '5', enam: '6', tujuh: '7', delapan: '8', sembilan: '9',
  };
  return text
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .map((w) => (words[w] ?? w.replace(/\D/g, '')))
    .join('');
}
