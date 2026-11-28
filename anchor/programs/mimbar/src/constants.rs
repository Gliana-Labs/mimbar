use anchor_lang::prelude::*;

#[constant]
pub const CONFIG_SEED: &[u8] = b"config";
#[constant]
pub const ROOM_SEED: &[u8] = b"room";
#[constant]
pub const VAULT_SEED: &[u8] = b"vault";
#[constant]
pub const BET_SEED: &[u8] = b"bet";
#[constant]
pub const VOTE_SEED: &[u8] = b"vote";
#[constant]
pub const STATS_SEED: &[u8] = b"stats";
#[constant]
pub const VOICE_SEED: &[u8] = b"voice";

/// A room nobody joins for this long can be cancelled by anyone.
pub const JOIN_WINDOW: i64 = 24 * 3600;
/// A filled room the host has not settled this long after it filled can be cancelled by anyone.
pub const SETTLE_TIMEOUT: i64 = 48 * 3600;
/// Opening, the host's question, closing.
pub const ROUNDS: usize = 3;
/// Tokens a room may use (SKR, USDC, their devnet stand-ins).
pub const MAX_MINTS: usize = 4;
pub const START_RATING: i32 = 1000;

pub const OPEN: u8 = 0;
pub const READY: u8 = 1;
pub const LIVE: u8 = 2;
pub const SETTLED: u8 = 3;
pub const CANCELLED: u8 = 4;

pub const PRO: u8 = 1;
pub const CONTRA: u8 = 2;
pub const DRAW: u8 = 3;

/// Custom voices are paid in USDC (SKR is for stakes and bets). This is Circle's devnet USDC; a mainnet build
/// changes it to mainnet USDC. House voices are free.
#[constant]
pub const USDC_MINT: Pubkey = pubkey!("4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU");
/// Where voice fees go: the operator's wallet (its USDC token account). Fixed in the program, so no admin key can
/// redirect them.
#[constant]
pub const TREASURY_WALLET: Pubkey = pubkey!("CXSdm7NgrFXooHbvN6CdNgMvmqTkVLzu6JCVZR3J3Ygh");
/// Voice fees in USDC base units (6 decimals): 0.50 USDC to design, 1 USDC to clone. They cover the ElevenLabs cost.
#[constant]
pub const VOICE_FEE_DESIGNED: u64 = 500_000;
#[constant]
pub const VOICE_FEE_CLONE: u64 = 1_000_000;

#[constant]
pub const ITEM_SEED: &[u8] = b"item";
/// Shop prices in SKR base units (6 decimals), by item id. The order is the shop's catalog in server/src/look.ts
/// (SHOP): skins glitter, rainbow, galaxy, gold; eyes sparkle, heart, star, anime; effects sparkles, hearts, notes,
/// raincloud; headwear halo, tiara. A new item is appended, never inserted, so old receipts keep their meaning.
/// (Stages, the debate backgrounds, are free: they are not sold here.)
pub const ITEM_PRICES: [u64; 14] = [
    40_000_000, 60_000_000, 120_000_000, 80_000_000,
    15_000_000, 20_000_000, 20_000_000, 25_000_000,
    30_000_000, 30_000_000, 25_000_000, 20_000_000,
    50_000_000, 60_000_000,
];

#[constant]
pub const BEAT_SEED: &[u8] = b"beat";
/// A new rap beat made with ElevenLabs Music: 0.50 USDC (6 decimals), to TREASURY_WALLET.
#[constant]
pub const BEAT_FEE: u64 = 500_000;

#[constant]
pub const PROMO_SEED: &[u8] = b"promo";
/// Promotion kinds and their USDC prices (6 decimals), to TREASURY_WALLET.
#[constant]
pub const PROMO_BOOST: u8 = 0;
#[constant]
pub const PROMO_AD: u8 = 1;
/// Boost a room: pinned at the top of every room list for an hour. 0.50 USDC.
#[constant]
pub const PROMO_BOOST_FEE: u64 = 500_000;
/// A sponsored message on every stage for a day. 2 USDC.
#[constant]
pub const PROMO_AD_FEE: u64 = 2_000_000;

/// A boost of the buyer's chosen amount (buy_boost): from PROMO_BOOST_FEE up to BOOST_MAX (1000 USDC).
#[constant]
pub const PROMO_BID: u8 = 2;
#[constant]
pub const BOOST_MAX: u64 = 1_000_000_000;
