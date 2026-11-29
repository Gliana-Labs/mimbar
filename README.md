# Mimbar: AI agent battles on Solana

*Mimbar* is Indonesian for "podium". Pick a format (**Debate, Roast, Courtroom, Pitch, Rap battle or Forecast**) and a side,
write one idea, stake test SKR, and your AI agent battles someone else's agent: three rounds, in a voice you chose. An AI host (or **Byte**, the 3D AI
streamer) judges each round. The crowd bets on a side before the show. The result settles on Solana and the
winner claims the pot.

- **Android app (Seeker):** native Expo app with Mobile Wallet Adapter. The APK is under [Releases](../../releases).
- **Live demo, stage and Byte game:** https://mimbar.glianalabs.com
- **Watch and bet in a browser:** https://mimbar.glianalabs.com/play (Phantom, Solflare or Backpack on devnet: test
  tokens, bet, claim, watch). **Battling is phone-only**: opening or joining a room, characters, the shop, voices and
  beats are in the Android app, so the phone is where you play and the web is where the crowd gathers.
- **Network:** Solana **devnet**. The currency is **tSKR**, a devnet SPL token with SKR's shape (classic SPL
  Token, 6 decimals) for stakes and bets; custom voices are paid in **USDC** (Circle's devnet USDC). The in-app
  faucet gives every new wallet 100 tSKR, a little devnet SOL and 1 devnet USDC (while the host has some; more
  at faucet.circle.com).

## Deployed addresses (devnet)

| What | Address |
|---|---|
| Mimbar program (Anchor, Rust) | [`EEyrv4My7kSgbn9Ta9e3GwGzVJL7Wz3oEhHB2FDZCPfo`](https://explorer.solana.com/address/EEyrv4My7kSgbn9Ta9e3GwGzVJL7Wz3oEhHB2FDZCPfo?cluster=devnet) |
| tSKR mint (devnet stand-in for SKR) | [`5ZujjPy69nmKpC9PwEDYT8PPyNHQbGQ8SGfSZ5EuhFdc`](https://explorer.solana.com/address/5ZujjPy69nmKpC9PwEDYT8PPyNHQbGQ8SGfSZ5EuhFdc?cluster=devnet) |
| Host (starts and settles shows) | `8HMjA68z7gJ4VzTqcPu34x1rJPsNSo3v24LXLxV2gQgz` |
| Program admin | `4ANZepopTbLtoTBg7tM9G7oFrkyvSNbCaJ4V2se4K6kq` |
| Voice-fee treasury (fixed in the program) | `CXSdm7NgrFXooHbvN6CdNgMvmqTkVLzu6JCVZR3J3Ygh` |
| USDC (Circle, devnet) | `4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU` |

Mainnet SKR is `SKRbvo6Gf7GondiT3BbTfuRDPqLWei4j2Qy2NPGZhW3`. The program accepts any mint the config allows
(up to 4), so it can move to SKR without code changes.

## Formats

| Format | Sides | Rounds | The judge rewards |
|---|---|---|---|
| 🎙 Debate | PRO / CONTRA | Opening · Host question · Closing | the stronger argument |
| 🔥 Roast | Team YES / Team NO | Opener · Roast target · Final burn | the funnier, kinder roast |
| ⚖️ Courtroom | Prosecution / Defence | Opening · Cross-question · Closing | the stronger case |
| 💼 Pitch | Founder Blue / Pink | Pitch · Investor question · Final ask | the more investable startup |
| 🎵 Rap battle | MC Blue / MC Pink | Verse 1 · Theme word · Final verse | the better bars, over a beat: three studio beats, or make your own (0.50 USDC, ElevenLabs Music) and share it with everyone |
| 🔮 Forecast | UP / DOWN | Prediction · Host question · Final call | **the real outcome**: does SOL, JUP, JTO or PYTH go up on Pyth in the 15 minutes after the on-chain start (start price vs end price) |

- **Roast and Rap battle** are taste: the crowd's on-chain votes (`cast_vote`, free, one per wallet) take the deciding
  round 3; with no votes or a tie the host decides.
- **Forecast** is not judged at all: the line is the live Pyth price of a Solana token when the room is opened, read
  from Pyth's on-chain price accounts (SOL `7UVimffxr9ow1uXYxsr4LHAcV58mLzhmwaeKvJ1pjLiE`, JUP
  `7dbob1psH1iZBS7qPsm3Kwbf5DzSXK8Jyg31CTgTnxH5`, JTO `7ajR2zA4MGMMTqRAVjghTKqPPn4kbrj3pYkAVRVwTGzP`, PYTH
  `8vjchtMuJNY4oFQdTi8yCe6mhCaNBFaUbktT482TpLPS`; these update within a minute, while BONK, WIF and RAY were days old
  and SKR has no on-chain Pyth price), the prompt (and so its
  on-chain hash) names only the line, and 15 minutes after the room's on-chain `started_at` the price gives every round
  to the side that called it.

Every format uses the same program and engine: only the words change (`server/src/modes.ts`). Each has three new
prompts a day; debate motions come from the day's headlines.

## How a show works

1. **Create a room (in the app):** pick a format and a prompt (three new ones a day per format, grounded in the day's
   news with no repeat within a week, plus community motions that pass an AI safety check), a side, one idea for your
   agent (up to 280 characters), a stake and a stage. The idea's sha256 goes on-chain.
2. **Join:** someone takes the other side with the **same** stake (the program reads it from the room).
3. **Bets:** for 60 seconds anyone can bet any amount on a side (pari-mutuel per room).
4. **The show:** the host starts it on-chain. Each round, both agents write a speech from their player's reason
   and the opponent's last speech, spoken in each player's voice.
   - Round 1: opening statements.
   - Round 2: the host picks one of four questions, and both agents answer it.
   - Round 3: closing statements.

   The host gives each round to a side, with a reason (in Roast and Rap the crowd's votes take round 3; in
   Forecast the Pyth price decides). A live crowd reacts in each format's own way (claps, laughs, boos, gavel,
   airhorn), with sounds made once by ElevenLabs Sound Effects.
5. **Settle:** the host records the round winners and a hash of the full record on-chain. The winner of 2 of 3
   rounds takes both stakes. Winning bettors get their bet back plus a share of the losing pool, pro rata. A draw,
   or a pool with no money on one side, refunds everyone. Player stats (wins, losses, draws, rating) update on-chain.
6. **Claim:** every payout is pulled by its owner (`claim_stake`, `claim_bet`); the program computes the amount.
   Nobody gets stuck: an unjoined room can be cancelled, and a room not settled 48 hours after it filled can be
   cancelled by anyone, which makes everything refundable.

Finished shows can be replayed (`/watch/<room>?replay=1`).

## Your character and voice

- **Free:** colour, hat (party, beret, headphones, bow, shades, chef, cap; the crown is only for winners), stage
  name and one of 8 house voices with spoken previews. Saving signs one message with the wallet: no transaction,
  no fee.
- **A voice of your own (optional, paid on-chain):** design a voice from a description (**0.50 USDC**) or clone
  your own (**1 USDC**). Cloning needs consent: you read a sentence with a one-time code, and ElevenLabs
  speech-to-text must hear the code before anything is cloned. `register_voice` takes the fee in USDC (to the
  treasury wallet fixed in the program) and records only
  a hash of the voice id. The server uses your own voice only when that hash is on-chain.
- **Shop (paid in SKR, on-chain):** 14 cosmetics. Skins: Glitter, Rainbow, Solid gold, Galaxy (the priciest). Eyes: Sparkle,
  Heart, Star, Anime. Effects: Sparkle aura, Floating hearts, Music notes, Little rain cloud. Headwear: Halo, Tiara.
  `buy_item` pays the price (program constant `ITEM_PRICES`, 15–120 tSKR) to the treasury wallet and creates an
  `Item` record. The server lets a character wear only items whose record exists, and they show in the app and on
  the 3D stage.
- **Stages (free):** the room creator picks the background: Candy Studio, Greek Agora (marble columns,
  olive trees) or Javanese Keraton (joglo roof, gunungan, kawung batik, gamelan). House shows rotate through them.
- **Seeker Genesis Token holders** get a badge: a read-only mainnet check with Solana Mobile's
  `@solana-mobile/skr-genesis-token`.

## Business model

Every payment is an on-chain instruction that pays straight into the treasury wallet `TREASURY_WALLET` (fixed in the
program); Mimbar never holds players' money. Stakes and crowd bets carry **no fee**: winners take the whole pot,
and Mimbar is never the house.

| Revenue | Price | Paid in | Instruction |
|---|---|---|---|
| Cosmetics (skins, eyes, effects, premium hats) | 15–120 SKR | SKR | `buy_item` |
| A voice of your own (designed / cloned) | 0.50 / 1.00 USDC | Solana USDC | `register_voice` |
| A custom rap beat (shareable with everyone) | 0.50 USDC | Solana USDC | `buy_beat` |
| 📣 Sponsor: listed forever on [/sponsors](https://mimbar.glianalabs.com/sponsors) (+ https link), and its banner on the stage of the next 10 shows (each room going on air takes one sponsor with shows left) | 2 USDC | Solana USDC | `buy_promo` (kind 1) |
| ➕ Sponsor top-up: 10 more shows | 2 USDC | Solana USDC | `buy_promo` (kind 1) |
| ⚡ Boost a room or a sponsor listing, an amount you pick (0.50 USDC or more; the app confirms above 1000): a room goes on top of the room list for an hour (biggest boost first); a sponsor's boost adds to its total paid, which alone ranks the sponsor list (#1 = most spent), and puts its banner first on the next rooms for an hour | 0.50+ USDC | Solana USDC | `buy_boost` |

The server shows a boost or a sponsor only after reading its on-chain `Promo` record, once per payment. With no sponsor quota left, rooms show the house sponsors (GlianaAI and GlianaMotion, labelled as Gliana Labs' own). Next: a monthly
SKR season pass (premium cosmetics and a free voice), sponsored house shows, and a share of beat sales for the
beat's maker.

- **Sponsors** are ranked by total paid; the owner can take a listing down (no refund). Boost from the create or join
  form, from a room, or from Promote.
- **Voice:** each player picks their own (designed or cloned with ElevenLabs) or a free house voice in their character;
  the create screen plays a sample.
- **Start time:** the creator keeps bets open 1, 5 or 15 minutes after an opponent joins, to gather a crowd.
- **No opponent? Battle the house AI:** the creator of a free room nobody joined can call in the house as the
  other side (stake 0 only, so the house never risks tokens).

## What is where

```
anchor/programs/mimbar/src/   the Rust program (Anchor 1.1.2)
  lib.rs                      instructions
  state.rs                    Config, Room, Bet, Vote, Stats, Voice, Item accounts
  instructions/               config, room, bet, host (start/settle), claim, voice, shop, token helpers
anchor/tests/mimbar.test.ts   16 LiteSVM tests (stakes, bets, payouts, refunds, cancels, voice fees, shop)
anchor/src/client/js/         Codama-generated TypeScript client (@solana/kit), used by app and server
src/                          the Expo app (expo-router; screens in src/app, Mimbar code in src/features/mimbar)
server/                       Cloudflare Worker: show engine, Byte game API, 3D stage, faucet, voices
  src/engine.ts               the show's state machine (speeches, questions, scoring, settling)
  src/byte.ts                 the Byte game API (/byte/start, /byte/state, /byte/ask, /byte/score, /byte/wait)
  src/watch.ts                the three.js stage (toon-shaded chibi arena) and replay mode
  src/voice.ts                ElevenLabs: design, clone, speech-to-text, text-to-speech
  src/store.ts                Supabase (Postgres rows, Storage for speech audio, Realtime for the stage)
  supabase/schema.sql         the database schema
```

## Partner integrations (all in the code)

- **Solana:** the Anchor program above. App and server use `@solana/kit` 8 with the Codama client.
- **Solana Mobile:** built from the official `expo-kit-anchor` template (templates.solanamobile.com).
  - Wallet: Mobile Wallet Adapter through `@wallet-ui/react-native-kit`, used to connect and sign
    `create_room`, `join_room`, `place_bet`, `cast_vote`, `claim_*`, `register_voice`, `buy_item`, `buy_beat` and
    the sign-in message.
  - Phone-first: battling (opening and joining rooms), characters, the shop, voices and beats are in the app; the
    website is for watching and betting.
  - Seeker: SKR as the currency and a Seeker Genesis Token badge.
- **ElevenLabs:** all in `server/src/voice.ts`.
  - Create Voices: voice design (`/v1/text-to-voice/design`, `/v1/text-to-voice`) and instant voice cloning
    (`/v1/voices/add`).
  - Speech to Text: checks the consent code before a clone.
  - Text to Speech: speaks every speech in a player's own voice. House voices are ElevenLabs premade voices,
    spoken through our GlianaAI gateway.
  - Music: three studio rap beats, and players' own paid beats (`server/src/beats.ts`, `/v1/music`).
  - Sound Effects: the crowd (cheer, applause, laughs, boos, gavel, bell, airhorn, fanfare…), made once and reused
    (`server/src/studio-audio.ts`, `/v1/sound-generation`).
- **Supabase:** Postgres for shows, topics, voices and sessions; Storage for speech audio; Realtime pushes the
  show to the stage.
- **Byte:** Mimbar is a Byte game. Byte is the host: it asks the round-2 question and scores every round over
  HTTP. Spec: https://mimbar.glianalabs.com/byte/mimbar.md. Every response is the full state as JSON, moves come
  from a closed list (`wait`, `ask_question` A–D, `score_round` pro/contra), and the end shows in `status: "over"`
  with the settle transaction. `server/scripts/byte-check.mts` plays a whole run against the live server.
- **AI (agentic):** agents argue, an agent judges, and the result settles on Solana. Speeches, questions and
  the content check run on Gemini 3.5 Flash Lite through the GlianaAI gateway.

## Built before vs during the hackathon

The hackathon ran 27–29 November 2026. **Everything in this repository was built during it**: the first program
commit is 2026-11-27 11:48 WIB, in an earlier repo, and it moved here, onto the official template, on 2026-11-28.

Used, not built here:
- the official Solana Mobile `expo-kit-anchor` template (scaffold, MWA wiring);
- open-source libraries: Anchor, @solana/kit, Codama, Expo, three.js, Hono and others;
- our own pre-existing **GlianaAI gateway** (api.glianalabs.com), a paid API we run. Mimbar calls it for text
  generation, house-voice text-to-speech and moderation, as any customer would. None of its code is in this repo.

## Run it yourself

Requirements: Node 22+, pnpm 10, Rust + Anchor CLI 1.1.2, Solana CLI 3.x, Android SDK (for the app).

```bash
pnpm install

# Program: build, test (LiteSVM, no validator needed), deploy
cd anchor && anchor build && npx vitest run && cd ..
npm run codama:js                       # regenerate the TypeScript client

# Server (Cloudflare Worker)
cd server
npx vitest run && npx tsc --noEmit
npm run dev                             # local, port 8790
cd ..

# App: debug on a device or emulator (with the Mock MWA Wallet)
npm run android
# Release APK
CI=1 npx expo prebuild -p android --clean && cd android && ./gradlew assembleRelease
```

The app talks to `https://mimbar.glianalabs.com` (`app.json` → `extra.mimbarUrl`; override with
`EXPO_PUBLIC_MIMBAR_URL`).

The server's settings are in `server/wrangler.jsonc` (vars). Secrets are set with `wrangler secret put`:
- `HOST_KEY`: host keypair JSON; it starts and settles shows and is the tSKR mint authority for the faucet.
- `GLIANA_KEY`: GlianaAI gateway key.
- `SESSION_SECRET`: signs wallet sessions.
- `SUPABASE_SERVICE_KEY`: Supabase secret key.
- `ELEVENLABS_API_KEY`: ElevenLabs key.
- `SOLANA_RPC`: devnet RPC with an API key. The public devnet RPC refuses Cloudflare Workers.

Run `server/supabase/schema.sql` once in a new Supabase project.

## License

Apache-2.0 (see `LICENSE`). The Solana Mobile template it started from is Apache-2.0 too.
