use anchor_lang::prelude::*;
use anchor_spl::token::{Mint, Token, TokenAccount};

use super::token::pay_in;
use crate::{constants::*, error::MimbarError, state::{Config, Room}};

#[derive(Accounts)]
#[instruction(room_id: u64)]
pub struct CreateRoom<'info> {
    #[account(mut)]
    pub creator: Signer<'info>,
    #[account(seeds = [CONFIG_SEED], bump = config.bump)]
    pub config: Account<'info, Config>,
    pub mint: Account<'info, Mint>,
    #[account(init, payer = creator, space = 8 + Room::INIT_SPACE, seeds = [ROOM_SEED, creator.key().as_ref(), &room_id.to_le_bytes()], bump)]
    pub room: Account<'info, Room>,
    #[account(init, payer = creator, seeds = [VAULT_SEED, room.key().as_ref()], bump, token::mint = mint, token::authority = room)]
    pub vault: Account<'info, TokenAccount>,
    #[account(mut, token::mint = mint, token::authority = creator)]
    pub creator_token: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct JoinRoom<'info> {
    #[account(mut)]
    pub joiner: Signer<'info>,
    #[account(mut, seeds = [ROOM_SEED, room.creator.as_ref(), &room.room_id.to_le_bytes()], bump = room.bump)]
    pub room: Account<'info, Room>,
    #[account(mut, seeds = [VAULT_SEED, room.key().as_ref()], bump = room.vault_bump)]
    pub vault: Account<'info, TokenAccount>,
    #[account(mut, token::mint = room.mint, token::authority = joiner)]
    pub joiner_token: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
}

#[derive(Accounts)]
pub struct CancelRoom<'info> {
    pub caller: Signer<'info>,
    #[account(mut, seeds = [ROOM_SEED, room.creator.as_ref(), &room.room_id.to_le_bytes()], bump = room.bump)]
    pub room: Account<'info, Room>,
}

pub fn handle_create_room(ctx: Context<CreateRoom>, room_id: u64, topic_hash: [u8; 32], side: u8, reason_hash: [u8; 32], stake: u64) -> Result<()> {
    require!(side == PRO || side == CONTRA, MimbarError::BadSide);
    let cfg = &ctx.accounts.config;
    let mint = ctx.accounts.mint.key();
    require!(cfg.mints[..cfg.mint_count as usize].contains(&mint), MimbarError::MintNotAllowed);

    let now = Clock::get()?.unix_timestamp;
    let creator = ctx.accounts.creator.key();
    let r = &mut ctx.accounts.room;
    r.creator = creator;
    r.room_id = room_id;
    r.mint = mint;
    r.stake = stake;
    r.topic_hash = topic_hash;
    r.status = OPEN;
    r.created_at = now;
    r.bump = ctx.bumps.room;
    r.vault_bump = ctx.bumps.vault;
    if side == PRO {
        r.pro = creator;
        r.pro_reason = reason_hash;
    } else {
        r.contra = creator;
        r.contra_reason = reason_hash;
    }
    pay_in(&ctx.accounts.token_program, &ctx.accounts.creator_token, &ctx.accounts.vault, &ctx.accounts.creator, stake)
}

pub fn handle_join_room(ctx: Context<JoinRoom>, reason_hash: [u8; 32]) -> Result<()> {
    let now = Clock::get()?.unix_timestamp;
    let joiner = ctx.accounts.joiner.key();
    let r = &mut ctx.accounts.room;
    require!(r.status == OPEN, MimbarError::NotOpen);
    require!(now <= r.created_at + JOIN_WINDOW, MimbarError::Expired);
    require_keys_neq!(joiner, r.creator, MimbarError::OwnRoom);
    if r.pro == Pubkey::default() {
        r.pro = joiner;
        r.pro_reason = reason_hash;
    } else {
        r.contra = joiner;
        r.contra_reason = reason_hash;
    }
    r.status = READY;
    r.ready_at = now;
    let stake = r.stake;
    pay_in(&ctx.accounts.token_program, &ctx.accounts.joiner_token, &ctx.accounts.vault, &ctx.accounts.joiner, stake)
}

/// Creator: an unjoined room any time. Anyone: an unjoined room after JOIN_WINDOW, a filled unsettled room
/// SETTLE_TIMEOUT after it filled. Cancelled rooms refund every stake and bet through the claims.
pub fn handle_cancel_room(ctx: Context<CancelRoom>) -> Result<()> {
    let now = Clock::get()?.unix_timestamp;
    let r = &mut ctx.accounts.room;
    let by_creator = ctx.accounts.caller.key() == r.creator;
    let ok = match r.status {
        OPEN => by_creator || now > r.created_at + JOIN_WINDOW,
        READY | LIVE => now > r.ready_at + SETTLE_TIMEOUT,
        _ => false,
    };
    require!(ok, MimbarError::CannotCancel);
    r.status = CANCELLED;
    r.settled_at = now;
    Ok(())
}
