use anchor_lang::prelude::*;
use anchor_spl::token::{Token, TokenAccount};

use super::token::pay_out;
use crate::{constants::*, error::MimbarError, state::{Bet, Room}};

#[derive(Accounts)]
pub struct ClaimStake<'info> {
    pub owner: Signer<'info>,
    #[account(mut, seeds = [ROOM_SEED, room.creator.as_ref(), &room.room_id.to_le_bytes()], bump = room.bump)]
    pub room: Account<'info, Room>,
    #[account(mut, seeds = [VAULT_SEED, room.key().as_ref()], bump = room.vault_bump)]
    pub vault: Account<'info, TokenAccount>,
    #[account(mut, token::mint = room.mint, token::authority = owner)]
    pub owner_token: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
}

#[derive(Accounts)]
pub struct ClaimBet<'info> {
    pub owner: Signer<'info>,
    #[account(seeds = [ROOM_SEED, room.creator.as_ref(), &room.room_id.to_le_bytes()], bump = room.bump)]
    pub room: Account<'info, Room>,
    #[account(mut, seeds = [BET_SEED, room.key().as_ref(), owner.key().as_ref()], bump = bet.bump, constraint = bet.bettor == owner.key() @ MimbarError::NotYourBet)]
    pub bet: Account<'info, Bet>,
    #[account(mut, seeds = [VAULT_SEED, room.key().as_ref()], bump = room.vault_bump)]
    pub vault: Account<'info, TokenAccount>,
    #[account(mut, token::mint = room.mint, token::authority = owner)]
    pub owner_token: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
}

pub fn handle_claim_stake(ctx: Context<ClaimStake>) -> Result<()> {
    let me = ctx.accounts.owner.key();
    let r = &mut ctx.accounts.room;
    let side = if me == r.pro && r.pro != Pubkey::default() {
        PRO
    } else if me == r.contra && r.contra != Pubkey::default() {
        CONTRA
    } else {
        return err!(MimbarError::NotADebater);
    };
    let amount = match r.status {
        CANCELLED => r.stake,
        SETTLED if r.winner == DRAW => r.stake,
        SETTLED if r.winner == side => r.stake.checked_mul(2).ok_or(MimbarError::Overflow)?,
        SETTLED => return err!(MimbarError::NothingToClaim),
        _ => return err!(MimbarError::NotFinished),
    };
    if side == PRO {
        require!(!r.pro_claimed, MimbarError::AlreadyClaimed);
        r.pro_claimed = true;
    } else {
        require!(!r.contra_claimed, MimbarError::AlreadyClaimed);
        r.contra_claimed = true;
    }
    let room = r.to_account_info();
    let (creator, id, bump) = (r.creator, r.room_id, r.bump);
    pay_out(&ctx.accounts.token_program, &ctx.accounts.vault, &ctx.accounts.owner_token, room, creator, id, bump, amount)
}

pub fn handle_claim_bet(ctx: Context<ClaimBet>) -> Result<()> {
    let r = &ctx.accounts.room;
    let b = &mut ctx.accounts.bet;
    require!(!b.claimed, MimbarError::AlreadyClaimed);
    let (win_pool, lose_pool) = match r.winner {
        PRO => (r.pool_pro, r.pool_contra),
        CONTRA => (r.pool_contra, r.pool_pro),
        _ => (0, 0),
    };
    let amount = match r.status {
        CANCELLED => b.amount,
        SETTLED if r.winner == DRAW || win_pool == 0 || lose_pool == 0 => b.amount,
        SETTLED if b.side == r.winner => {
            let share = (b.amount as u128).checked_mul(lose_pool as u128).ok_or(MimbarError::Overflow)? / (win_pool as u128);
            b.amount.checked_add(share as u64).ok_or(MimbarError::Overflow)?
        }
        SETTLED => return err!(MimbarError::NothingToClaim),
        _ => return err!(MimbarError::NotFinished),
    };
    b.claimed = true;
    let room = r.to_account_info();
    let (creator, id, bump) = (r.creator, r.room_id, r.bump);
    pay_out(&ctx.accounts.token_program, &ctx.accounts.vault, &ctx.accounts.owner_token, room, creator, id, bump, amount)
}
