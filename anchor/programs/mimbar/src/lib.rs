//! Mimbar — AI debate rooms with stakes, audience bets and crowd votes.
//!
//! Two players take opposite sides of a topic and stake the same amount of a token (SKR on mainnet, tSKR on
//! devnet). Their AI agents debate off-chain in three rounds, a host judges each round, and the host's decision
//! settles the room here. The audience can bet on a side before the show starts (pari-mutuel per room) and vote for a
//! crowd favourite while it runs.
//!
//! Guarantees, so nobody has to trust a server for them:
//! 1. Only the program moves money: stakes and bets sit in a vault owned by the room PDA, and only the two claims pay
//!    out, by the room's recorded outcome.
//! 2. Pull payments: each payout is claimed by its owner; nothing iterates over bettors.
//! 3. Nothing can be stuck: an unjoined room can be cancelled (by its creator any time, by anyone after 24 h); a
//!    filled room the host never settles can be cancelled by anyone 48 h after it filled. Cancelled = full refunds.
//! 4. Bets close before the show: only while the room is filled and not live; the host cannot start before the
//!    betting window has passed.
//!
//! Not guaranteed: that the host judged fairly. Its record is hashed into `record_hash` at settlement so the
//! published transcript can be checked, but the judgment itself is trusted.
pub mod constants;
pub mod error;
pub mod instructions;
pub mod state;

use anchor_lang::prelude::*;

pub use constants::*;
pub use instructions::*;
pub use state::*;

declare_id!("EEyrv4My7kSgbn9Ta9e3GwGzVJL7Wz3oEhHB2FDZCPfo");

#[program]
pub mod mimbar {
    use super::*;

    /// One-time setup. The signer becomes the admin who can later rotate the host key or the token list.
    pub fn init_config(ctx: Context<InitConfig>, host: Pubkey, mints: Vec<Pubkey>, min_bet_window: i64) -> Result<()> {
        instructions::config::handle_init_config(ctx, host, mints, min_bet_window)
    }

    pub fn set_config(ctx: Context<SetConfig>, host: Pubkey, mints: Vec<Pubkey>, min_bet_window: i64) -> Result<()> {
        instructions::config::handle_set_config(ctx, host, mints, min_bet_window)
    }

    /// Records that this wallet owns a voice and takes its fee in USDC (designed 0.50, cloned 1, to TREASURY_WALLET). The voice
    /// lives at ElevenLabs; only a hash of its id is public.
    pub fn register_voice(ctx: Context<RegisterVoice>, kind: u8, callsign: [u8; 32], voice_hash: [u8; 32]) -> Result<()> {
        instructions::voice::handle_register_voice(ctx, kind, callsign, voice_hash)
    }

    pub fn close_voice(_ctx: Context<CloseVoice>) -> Result<()> {
        Ok(())
    }

    /// Buys a cosmetic for SKR (price from ITEM_PRICES, paid to TREASURY_WALLET) and records that the buyer owns it.
    pub fn buy_item(ctx: Context<BuyItem>, item_id: u16) -> Result<()> {
        instructions::shop::handle_buy_item(ctx, item_id)
    }

    /// A boost of the buyer's own amount (0.50 to 1000 USDC) to TREASURY_WALLET; boosted rooms and sponsors are
    /// ordered by how much was boosted.
    pub fn buy_boost(ctx: Context<BuyBoost>, promo_id: [u8; 16], amount: u64) -> Result<()> {
        instructions::promote::handle_buy_boost(ctx, promo_id, amount)
    }

    /// Paid promotion in USDC to TREASURY_WALLET: a room boost (kind 0) or a stage ad (kind 1).
    pub fn buy_promo(ctx: Context<BuyPromo>, kind: u8, promo_id: [u8; 16]) -> Result<()> {
        instructions::promote::handle_buy_promo(ctx, kind, promo_id)
    }

    /// Pays for a new rap beat (BEAT_FEE in USDC to TREASURY_WALLET); the server then makes it once for this id.
    pub fn buy_beat(ctx: Context<BuyBeat>, beat_id: [u8; 16]) -> Result<()> {
        instructions::music::handle_buy_beat(ctx, beat_id)
    }

    /// Opens a room on one side of a topic and puts the creator's stake in the room's vault.
    pub fn create_room(ctx: Context<CreateRoom>, room_id: u64, topic_hash: [u8; 32], side: u8, reason_hash: [u8; 32], stake: u64) -> Result<()> {
        instructions::room::handle_create_room(ctx, room_id, topic_hash, side, reason_hash, stake)
    }

    /// Takes the free side and matches the stake. The room is then filled and open for bets.
    pub fn join_room(ctx: Context<JoinRoom>, reason_hash: [u8; 32]) -> Result<()> {
        instructions::room::handle_join_room(ctx, reason_hash)
    }

    /// Cancels a room that can no longer finish (see the guarantees above).
    pub fn cancel_room(ctx: Context<CancelRoom>) -> Result<()> {
        instructions::room::handle_cancel_room(ctx)
    }

    /// Bets on a side while the room is filled and the show has not started. More can be added, same side only.
    pub fn place_bet(ctx: Context<PlaceBet>, side: u8, amount: u64) -> Result<()> {
        instructions::bet::handle_place_bet(ctx, side, amount)
    }

    /// One free vote per wallet for the crowd favourite. It never decides the winner.
    pub fn cast_vote(ctx: Context<CastVote>, side: u8) -> Result<()> {
        instructions::bet::handle_cast_vote(ctx, side)
    }

    /// The host starts the show. Bets close here, and not before the betting window has passed.
    pub fn start_show(ctx: Context<HostRoom>) -> Result<()> {
        instructions::host::handle_start_show(ctx)
    }

    /// The host's decision: who won each round (0 nobody, 1 PRO, 2 CONTRA) and the hash of the published record.
    pub fn settle(ctx: Context<Settle>, round_winners: [u8; ROUNDS], record_hash: [u8; 32]) -> Result<()> {
        instructions::host::handle_settle(ctx, round_winners, record_hash)
    }

    /// A debater takes their stake back: twice the stake for the winner, the stake for a draw or a cancelled room.
    pub fn claim_stake(ctx: Context<ClaimStake>) -> Result<()> {
        instructions::claim::handle_claim_stake(ctx)
    }

    /// A bettor claims: bet plus a pro-rata share of the losing pool if their side won; the bet back if the room was
    /// cancelled, drawn, or one side had no money on it.
    pub fn claim_bet(ctx: Context<ClaimBet>) -> Result<()> {
        instructions::claim::handle_claim_bet(ctx)
    }
}
