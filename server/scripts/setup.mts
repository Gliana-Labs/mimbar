/**
 * One-time chain setup for a cluster: the tSKR test mint (the host is its mint authority, so the faucet can mint),
 * the program's Config (host authority, allowed mints, betting window), and some SOL for the host.
 *
 *   npx tsx scripts/setup.mts --rpc https://api.devnet.solana.com --window 60
 *   npx tsx scripts/setup.mts --rpc http://127.0.0.1:8899 --window 10      (local validator)
 *
 * Keys are read from files and never printed: the admin (default ~/.config/solana/id.json, pays and owns Config),
 * the host (~/.config/solana/mimbar-host-devnet.json), and the mint keypair (created on first run).
 * Prints the mint address to put in wrangler.jsonc (MINT).
 */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { homedir } from 'node:os';
import {
  AccountRole,
  address,
  createKeyPairSignerFromBytes,
  createSolanaRpc,
  getAddressEncoder,
  type Instruction,
  type KeyPairSigner,
} from '@solana/kit';
import { send, transferSolIx, TOKEN_PROGRAM, SYSTEM_PROGRAM } from '../src/chain.ts';
import { getInitConfigInstructionAsync, getSetConfigInstructionAsync, findConfigPda } from '../src/generated/index.ts';
import type { Env } from '../src/env.ts';

const arg = (name: string, dflt: string) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : dflt;
};
const HOME = homedir();
const rpcUrl = arg('rpc', 'https://api.devnet.solana.com');
const local = rpcUrl.includes('127.0.0.1') || rpcUrl.includes('localhost');
const tag = local ? 'local' : 'devnet';
const windowSeconds = BigInt(arg('window', '60'));
const load = async (path: string) => createKeyPairSignerFromBytes(Uint8Array.from(JSON.parse(readFileSync(path, 'utf8')) as number[]));

const admin = await load(arg('admin', `${HOME}/.config/solana/id.json`));
const host = await load(arg('host', `${HOME}/.config/solana/mimbar-host-devnet.json`));
const mintPath = arg('mint-keypair', `${HOME}/.config/solana/mimbar-tskr-${tag}.json`);
if (!existsSync(mintPath)) {
  // A fresh ed25519 keypair in the solana-keygen file format (64 bytes: secret then public).
  const kp = (await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify'])) as CryptoKeyPair;
  const pkcs8 = new Uint8Array(await crypto.subtle.exportKey('pkcs8', kp.privateKey));
  const pub = new Uint8Array(await crypto.subtle.exportKey('raw', kp.publicKey));
  writeFileSync(mintPath, JSON.stringify([...pkcs8.slice(-32), ...pub]), { mode: 0o600 });
}
const mint = await load(mintPath);
const env = { RPC_URL: rpcUrl } as Env;
const rpc = createSolanaRpc(rpcUrl);

console.log(`cluster ${tag}  admin ${admin.address}  host ${host.address}`);

// SOL for the host: it pays for starting and settling shows, house rooms, and the faucet.
const hostBal = (await rpc.getBalance(host.address).send()).value;
if (hostBal < 500_000_000n) {
  if (local) {
    await rpc.requestAirdrop(host.address, 10_000_000_000n as never).send();
    await rpc.requestAirdrop(admin.address, 10_000_000_000n as never).send();
    await new Promise((r) => setTimeout(r, 1500));
  } else {
    const adminBal = (await rpc.getBalance(admin.address).send()).value;
    const give = adminBal > 600_000_000n ? 500_000_000n : adminBal / 2n;
    if (give > 50_000_000n) await send(env, admin, [transferSolIx(admin, host.address, give)]);
  }
}
console.log(`host SOL ${Number((await rpc.getBalance(host.address).send()).value) / 1e9}`);

// The test mint: 6 decimals like SKR, mint authority = host, no freeze authority.
if (!(await rpc.getAccountInfo(mint.address, { encoding: 'base64' }).send()).value) {
  const space = 82n;
  const lamports = await rpc.getMinimumBalanceForRentExemption(space).send();
  const create = new Uint8Array(4 + 8 + 8 + 32);
  const dv = new DataView(create.buffer);
  dv.setUint32(0, 0, true);
  dv.setBigUint64(4, BigInt(lamports), true);
  dv.setBigUint64(12, space, true);
  create.set(getAddressEncoder().encode(TOKEN_PROGRAM), 20);
  const init = new Uint8Array([20, 6, ...getAddressEncoder().encode(host.address), 0]);
  const ixs: Instruction[] = [
    {
      programAddress: SYSTEM_PROGRAM,
      accounts: [
        { address: admin.address, role: AccountRole.WRITABLE_SIGNER, signer: admin },
        { address: mint.address, role: AccountRole.WRITABLE_SIGNER, signer: mint },
      ],
      data: create,
    } as Instruction,
    { programAddress: TOKEN_PROGRAM, accounts: [{ address: mint.address, role: AccountRole.WRITABLE }], data: init } as Instruction,
  ];
  await send(env, admin, ixs);
  console.log(`created tSKR mint ${mint.address}`);
} else console.log(`tSKR mint ${mint.address} exists`);

// The program's Config.
const [config] = await findConfigPda();
const exists = (await rpc.getAccountInfo(config, { encoding: 'base64' }).send()).value;
const args = { admin, host: host.address, mints: [mint.address], minBetWindow: windowSeconds };
const ix = exists ? await getSetConfigInstructionAsync(args) : await getInitConfigInstructionAsync(args);
await send(env, admin as KeyPairSigner, [ix as Instruction]);
console.log(`${exists ? 'updated' : 'created'} config ${config}: host ${host.address}, bet window ${windowSeconds}s`);
console.log(`\nMINT=${mint.address}`);
void address;
