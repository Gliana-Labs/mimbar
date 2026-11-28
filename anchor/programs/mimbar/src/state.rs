use anchor_lang::prelude::*;

use crate::constants::*;

#[account]
#[derive(InitSpace)]
pub struct Config {
    pub admin: Pubkey,
    pub host: Pubkey,
    pub mints: [Pubkey; MAX_MINTS],
    pub mint_count: u8,
    pub min_bet_window: i64,
    pub bump: u8,
}

#[account]
#[derive(InitSpace)]
pub struct Voice {
    pub owner: Pubkey,
    /// 0 = designed from a description, 1 = a clone of the owner's own voice.
    pub kind: u8,
    /// Display name, UTF-8, zero-padded.
    pub callsign: [u8; 32],
    /// sha256 of the ElevenLabs voice id.
    pub voice_hash: [u8; 32],
    pub updated_at: i64,
    pub bump: u8,
}

#[account]
#[derive(InitSpace)]
pub struct Room {
    pub creator: Pubkey,
    pub room_id: u64,
    pub mint: Pubkey,
    pub stake: u64,
    /// sha256 of the topic text.
    pub topic_hash: [u8; 32],
    pub pro: Pubkey,
    pub contra: Pubkey,
    /// sha256 of each side's reason.
    pub pro_reason: [u8; 32],
    pub contra_reason: [u8; 32],
    pub status: u8,
    pub created_at: i64,
    pub ready_at: i64,
    pub started_at: i64,
    pub settled_at: i64,
    pub pool_pro: u64,
    pub pool_contra: u64,
    pub bettors: u32,
    pub votes_pro: u32,
    pub votes_contra: u32,
    pub round_winners: [u8; ROUNDS],
    pub winner: u8,
    /// sha256 of the published show record (speeches, question, score reasons).
    pub record_hash: [u8; 32],
    pub pro_claimed: bool,
    pub contra_claimed: bool,
    pub bump: u8,
    pub vault_bump: u8,
}

#[account]
#[derive(InitSpace)]
pub struct Bet {
    pub room: Pubkey,
    pub bettor: Pubkey,
    pub side: u8,
    pub amount: u64,
    pub claimed: bool,
    pub bump: u8,
}

#[account]
#[derive(InitSpace)]
pub struct Vote {
    pub room: Pubkey,
    pub voter: Pubkey,
    pub side: u8,
    pub bump: u8,
}

#[account]
#[derive(InitSpace)]
pub struct Stats {
    pub player: Pubkey,
    pub wins: u32,
    pub losses: u32,
    pub draws: u32,
    pub rating: i32,
    pub bump: u8,
}

/// One cosmetic a wallet bought (shop.rs). Its existence is the ownership.
#[account]
#[derive(InitSpace)]
pub struct Item {
    pub owner: Pubkey,
    pub item_id: u16,
    /// What was paid, in SKR base units (prices can change; this keeps the receipt).
    pub price: u64,
    pub bought_at: i64,
    pub bump: u8,
}

/// A paid-for rap beat (music.rs): its existence lets the server make the beat once for this id.
#[account]
#[derive(InitSpace)]
pub struct Beat {
    pub owner: Pubkey,
    pub beat_id: [u8; 16],
    pub bought_at: i64,
    pub bump: u8,
}

/// A paid promotion (promote.rs): a room boost or a stage ad; the server shows it only while this record exists.
#[account]
#[derive(InitSpace)]
pub struct Promo {
    pub owner: Pubkey,
    pub kind: u8,
    pub promo_id: [u8; 16],
    pub price: u64,
    pub bought_at: i64,
    pub bump: u8,
}
