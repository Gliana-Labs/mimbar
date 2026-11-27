use anchor_lang::prelude::*;
use anchor_spl::token::{Token, TokenAccount};

use super::token::pay_in;
use crate::{constants::*, error::MimbarError, state::{Bet, Room, Vote}};

#[derive(Accounts)]
pub struct PlaceBet<'info> {
    #[account(mut)]
    pub bettor: Signer<'info>,
    #[account(mut, seeds = [ROOM_SEED, room.creator.as_ref(), &room.room_id.to_le_bytes()], bump = room.bump)]
    pub room: Account<'info, Room>,
    #[account(init_if_needed, payer = bettor, space = 8 + Bet::INIT_SPACE, seeds = [BET_SEED, room.key().as_ref(), bettor.key().as_ref()], bump)]
    pub bet: Account<'info, Bet>,
    #[account(mut, seeds = [VAULT_SEED, room.key().as_ref()], bump = room.vault_bump)]
    pub vault: Account<'info, TokenAccount>,
    #[account(mut, token::mint = room.mint, token::authority = bettor)]
    pub bettor_token: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct CastVote<'info> {
    #[account(mut)]
    pub voter: Signer<'info>,
    #[account(mut, seeds = [ROOM_SEED, room.creator.as_ref(), &room.room_id.to_le_bytes()], bump = room.bump)]
    pub room: Account<'info, Room>,
    /// `init` (not if-needed): the account existing is what makes a second vote fail.
    #[account(init, payer = voter, space = 8 + Vote::INIT_SPACE, seeds = [VOTE_SEED, room.key().as_ref(), voter.key().as_ref()], bump)]
    pub vote: Account<'info, Vote>,
    pub system_program: Program<'info, System>,
}

pub fn handle_place_bet(ctx: Context<PlaceBet>, side: u8, amount: u64) -> Result<()> {
    require!(side == PRO || side == CONTRA, MimbarError::BadSide);
    require!(amount > 0, MimbarError::ZeroAmount);
    let r = &mut ctx.accounts.room;
    require!(r.status == READY, MimbarError::BetsClosed);
    let b = &mut ctx.accounts.bet;
    if b.amount == 0 {
        b.room = r.key();
        b.bettor = ctx.accounts.bettor.key();
        b.side = side;
        b.bump = ctx.bumps.bet;
        r.bettors = r.bettors.checked_add(1).ok_or(MimbarError::Overflow)?;
    } else {
        require!(b.side == side, MimbarError::OtherSide);
    }
    b.amount = b.amount.checked_add(amount).ok_or(MimbarError::Overflow)?;
    if side == PRO {
        r.pool_pro = r.pool_pro.checked_add(amount).ok_or(MimbarError::Overflow)?;
    } else {
        r.pool_contra = r.pool_contra.checked_add(amount).ok_or(MimbarError::Overflow)?;
    }
    pay_in(&ctx.accounts.token_program, &ctx.accounts.bettor_token, &ctx.accounts.vault, &ctx.accounts.bettor, amount)
}

pub fn handle_cast_vote(ctx: Context<CastVote>, side: u8) -> Result<()> {
    require!(side == PRO || side == CONTRA, MimbarError::BadSide);
    let r = &mut ctx.accounts.room;
    require!(r.status == READY || r.status == LIVE, MimbarError::VotingClosed);
    let v = &mut ctx.accounts.vote;
    v.room = r.key();
    v.voter = ctx.accounts.voter.key();
    v.side = side;
    v.bump = ctx.bumps.vote;
    if side == PRO {
        r.votes_pro = r.votes_pro.checked_add(1).ok_or(MimbarError::Overflow)?;
    } else {
        r.votes_contra = r.votes_contra.checked_add(1).ok_or(MimbarError::Overflow)?;
    }
    Ok(())
}
