import { describe, expect, it } from 'vitest';
import { generateKeyPairSigner, getAddressEncoder } from '@solana/kit';
import { challenge, digitsOf, verify, walletOf } from '../src/auth';
import { MemoryStore } from '../src/store';
import type { Env } from '../src/env';

const env = { SESSION_SECRET: 'test-secret' } as Env;

async function signedBy() {
  const kp = (await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify'])) as CryptoKeyPair;
  const raw = new Uint8Array((await crypto.subtle.exportKey('raw', kp.publicKey)) as ArrayBuffer);
  const { getAddressDecoder } = await import('@solana/kit');
  const wallet = getAddressDecoder().decode(raw);
  return { kp, wallet };
}
const b64 = (b: Uint8Array) => btoa(String.fromCharCode(...b));

describe('wallet sign-in', () => {
  it('a signature over the latest challenge gives a session for that wallet, once', async () => {
    const store = new MemoryStore();
    const { kp, wallet } = await signedBy();
    const { message } = await challenge(store, wallet);
    const sig = new Uint8Array(await crypto.subtle.sign({ name: 'Ed25519' }, kp.privateKey, new TextEncoder().encode(message)));
    const token = await verify(env, store, wallet, b64(sig));
    expect(token).toBeTruthy();
    expect(await walletOf(env, `Bearer ${token}`)).toBe(wallet);
    // The nonce is single-use.
    expect(await verify(env, store, wallet, b64(sig))).toBeNull();
  });

  it('refuses another wallet signature and a tampered token', async () => {
    const store = new MemoryStore();
    const a = await signedBy();
    const b = await signedBy();
    const { message } = await challenge(store, a.wallet);
    const sig = new Uint8Array(await crypto.subtle.sign({ name: 'Ed25519' }, b.kp.privateKey, new TextEncoder().encode(message)));
    expect(await verify(env, store, a.wallet, b64(sig))).toBeNull();
    expect(await walletOf(env, 'abc.def')).toBeNull();
    void generateKeyPairSigner;
    void getAddressEncoder;
  });
});

describe('spoken consent code', () => {
  it('reads digits however the transcript writes them', () => {
    expect(digitsOf('My code is four eight two one.')).toContain('4821');
    expect(digitsOf('my code is 4 8 2 1')).toContain('4821');
    expect(digitsOf('kode saya empat delapan dua satu')).toContain('4821');
  });
});

import { cleanSpeech } from '../src/llm';
describe('speech cleanup', () => {
  it('drops leaked notes and markdown, and ends on a full sentence', () => {
    const leaked = 'Check again:** * No markdown formatting anywhere.\n* First person.\nI oppose this ban. Phones are tools. Teach judgment and';
    expect(cleanSpeech(leaked)).toBe('I oppose this ban. Phones are tools.');
    expect(cleanSpeech('**Bold** claim here. Another one!')).toBe('Bold claim here. Another one!');
  });
});
