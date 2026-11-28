use anchor_lang::prelude::*;
use anchor_spl::token::{Mint, Token, TokenAccount};

use super::token::pay_in;
use crate::{constants::*, error::MimbarError, state::Promo};

/// Paid promotion, in USDC to TREASURY_WALLET: kind PROMO_BOOST pins a room at the top of every list for an hour,
/// kind PROMO_AD runs a short sponsored message on every stage for a day. The Promo record (one per buyer and id) is
/// what the server checks before it shows anything, so nothing is shown unpaid and one payment shows once.
#[derive(Accounts)]
#[instruction(kind: u8, promo_id: [u8; 16])]
pub struct BuyPromo<'info> {
    #[account(mut)]
    pub buyer: Signer<'info>,
    #[account(address = USDC_MINT @ MimbarError::NotUsdc)]
    pub mint: Account<'info, Mint>,
    #[account(init, payer = buyer, space = 8 + Promo::INIT_SPACE, seeds = [PROMO_SEED, buyer.key().as_ref(), &promo_id], bump)]
    pub promo: Account<'info, Promo>,
    #[account(mut, token::mint = mint, token::authority = buyer)]
    pub buyer_token: Account<'info, TokenAccount>,
    #[account(mut, token::mint = mint, constraint = treasury.owner == TREASURY_WALLET @ MimbarError::NotTreasury)]
    pub treasury: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}

pub fn handle_buy_promo(ctx: Context<BuyPromo>, kind: u8, promo_id: [u8; 16]) -> Result<()> {
    let fee = match kind {
        PROMO_BOOST => PROMO_BOOST_FEE,
        PROMO_AD => PROMO_AD_FEE,
        _ => return err!(MimbarError::NoSuchPromo),
    };
    pay_in(&ctx.accounts.token_program, &ctx.accounts.buyer_token, &ctx.accounts.treasury, &ctx.accounts.buyer, fee)?;
    let p = &mut ctx.accounts.promo;
    p.owner = ctx.accounts.buyer.key();
    p.kind = kind;
    p.promo_id = promo_id;
    p.price = fee;
    p.bought_at = Clock::get()?.unix_timestamp;
    p.bump = ctx.bumps.promo;
    Ok(())
}

/// A boost of the buyer's own amount (at least PROMO_BOOST_FEE, no upper limit: the app asks before a big one), in USDC to TREASURY_WALLET. The
/// Promo record (kind PROMO_BID, price = the amount) is what the server reads: boosted rooms and sponsors are ordered
/// by how much was boosted.
pub fn handle_buy_boost(ctx: Context<BuyBoost>, promo_id: [u8; 16], amount: u64) -> Result<()> {
    require!(amount >= PROMO_BOOST_FEE, MimbarError::BadBoost);
    pay_in(&ctx.accounts.token_program, &ctx.accounts.buyer_token, &ctx.accounts.treasury, &ctx.accounts.buyer, amount)?;
    let p = &mut ctx.accounts.promo;
    p.owner = ctx.accounts.buyer.key();
    p.kind = PROMO_BID;
    p.promo_id = promo_id;
    p.price = amount;
    p.bought_at = Clock::get()?.unix_timestamp;
    p.bump = ctx.bumps.promo;
    Ok(())
}

/// Accounts for buy_boost: the same as BuyPromo, keyed by promo id alone (buy_boost takes no kind).
#[derive(Accounts)]
#[instruction(promo_id: [u8; 16])]
pub struct BuyBoost<'info> {
    #[account(mut)]
    pub buyer: Signer<'info>,
    #[account(address = USDC_MINT @ MimbarError::NotUsdc)]
    pub mint: Account<'info, Mint>,
    #[account(init, payer = buyer, space = 8 + Promo::INIT_SPACE, seeds = [PROMO_SEED, buyer.key().as_ref(), &promo_id], bump)]
    pub promo: Account<'info, Promo>,
    #[account(mut, token::mint = mint, token::authority = buyer)]
    pub buyer_token: Account<'info, TokenAccount>,
    #[account(mut, token::mint = mint, constraint = treasury.owner == TREASURY_WALLET @ MimbarError::NotTreasury)]
    pub treasury: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}
