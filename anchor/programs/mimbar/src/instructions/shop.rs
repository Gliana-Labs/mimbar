use anchor_lang::prelude::*;
use anchor_spl::token::{Mint, Token, TokenAccount};

use super::token::pay_in;
use crate::{constants::*, error::MimbarError, state::{Config, Item}};

/// Buying a cosmetic: the price (in SKR, from ITEM_PRICES) goes to TREASURY_WALLET and the buyer gets an Item record
/// for that item id. The record is the ownership: the server only lets a character wear items whose record exists.
/// Buying twice fails (the record already exists), so nobody pays twice for the same thing.
#[derive(Accounts)]
#[instruction(item_id: u16)]
pub struct BuyItem<'info> {
    #[account(mut)]
    pub buyer: Signer<'info>,
    #[account(seeds = [CONFIG_SEED], bump = config.bump)]
    pub config: Account<'info, Config>,
    /// SKR (tSKR on devnet): one of the config's mints, the same money as stakes and bets.
    pub mint: Account<'info, Mint>,
    #[account(init, payer = buyer, space = 8 + Item::INIT_SPACE, seeds = [ITEM_SEED, buyer.key().as_ref(), &item_id.to_le_bytes()], bump)]
    pub item: Account<'info, Item>,
    #[account(mut, token::mint = mint, token::authority = buyer)]
    pub buyer_token: Account<'info, TokenAccount>,
    #[account(mut, token::mint = mint, constraint = treasury.owner == TREASURY_WALLET @ MimbarError::NotTreasury)]
    pub treasury: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}

pub fn handle_buy_item(ctx: Context<BuyItem>, item_id: u16) -> Result<()> {
    let price = *ITEM_PRICES.get(item_id as usize).ok_or(MimbarError::NoSuchItem)?;
    let cfg = &ctx.accounts.config;
    require!(cfg.mints[..cfg.mint_count as usize].contains(&ctx.accounts.mint.key()), MimbarError::MintNotAllowed);
    pay_in(&ctx.accounts.token_program, &ctx.accounts.buyer_token, &ctx.accounts.treasury, &ctx.accounts.buyer, price)?;
    let it = &mut ctx.accounts.item;
    it.owner = ctx.accounts.buyer.key();
    it.item_id = item_id;
    it.price = price;
    it.bought_at = Clock::get()?.unix_timestamp;
    it.bump = ctx.bumps.item;
    Ok(())
}
