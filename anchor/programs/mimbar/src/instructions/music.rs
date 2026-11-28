use anchor_lang::prelude::*;
use anchor_spl::token::{Mint, Token, TokenAccount};

use super::token::pay_in;
use crate::{constants::*, error::MimbarError, state::Beat};

/// Paying for a new rap beat (made by ElevenLabs Music on the server): BEAT_FEE in USDC to TREASURY_WALLET, and a
/// Beat record for this beat id. The server makes the beat only when the record exists, once per id.
#[derive(Accounts)]
#[instruction(beat_id: [u8; 16])]
pub struct BuyBeat<'info> {
    #[account(mut)]
    pub buyer: Signer<'info>,
    #[account(address = USDC_MINT @ MimbarError::NotUsdc)]
    pub mint: Account<'info, Mint>,
    #[account(init, payer = buyer, space = 8 + Beat::INIT_SPACE, seeds = [BEAT_SEED, buyer.key().as_ref(), &beat_id], bump)]
    pub beat: Account<'info, Beat>,
    #[account(mut, token::mint = mint, token::authority = buyer)]
    pub buyer_token: Account<'info, TokenAccount>,
    #[account(mut, token::mint = mint, constraint = treasury.owner == TREASURY_WALLET @ MimbarError::NotTreasury)]
    pub treasury: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}

pub fn handle_buy_beat(ctx: Context<BuyBeat>, beat_id: [u8; 16]) -> Result<()> {
    pay_in(&ctx.accounts.token_program, &ctx.accounts.buyer_token, &ctx.accounts.treasury, &ctx.accounts.buyer, BEAT_FEE)?;
    let b = &mut ctx.accounts.beat;
    b.owner = ctx.accounts.buyer.key();
    b.beat_id = beat_id;
    b.bought_at = Clock::get()?.unix_timestamp;
    b.bump = ctx.bumps.beat;
    Ok(())
}
