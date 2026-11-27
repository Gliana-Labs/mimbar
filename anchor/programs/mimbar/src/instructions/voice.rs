use anchor_lang::prelude::*;
use anchor_spl::token::{Mint, Token, TokenAccount};

use super::token::pay_in;
use crate::{constants::*, error::MimbarError, state::{Config, Voice}};

#[derive(Accounts)]
pub struct RegisterVoice<'info> {
    #[account(mut)]
    pub owner: Signer<'info>,
    #[account(init_if_needed, payer = owner, space = 8 + Voice::INIT_SPACE, seeds = [VOICE_SEED, owner.key().as_ref()], bump)]
    pub voice: Account<'info, Voice>,
    #[account(seeds = [CONFIG_SEED], bump = config.bump)]
    pub config: Account<'info, Config>,
    /// The token the fee is paid in: one the config allows (SKR, or tSKR on devnet).
    pub mint: Account<'info, Mint>,
    #[account(mut, token::mint = mint, token::authority = owner)]
    pub owner_token: Account<'info, TokenAccount>,
    /// The fee goes to the admin's token account. Checked by owner, so any account of the admin's works.
    #[account(mut, token::mint = mint, constraint = treasury.owner == config.admin @ MimbarError::NotTreasury)]
    pub treasury: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct CloseVoice<'info> {
    #[account(mut)]
    pub owner: Signer<'info>,
    #[account(mut, close = owner, seeds = [VOICE_SEED, owner.key().as_ref()], bump = voice.bump, has_one = owner)]
    pub voice: Account<'info, Voice>,
}

/// One voice per wallet; registering again replaces it and pays again. House voices are free and never come here:
/// the fee is for a voice of your own (designed 10, cloned 25 whole tokens), which costs us ElevenLabs credits.
pub fn handle_register_voice(ctx: Context<RegisterVoice>, kind: u8, callsign: [u8; 32], voice_hash: [u8; 32]) -> Result<()> {
    require!(kind <= 1, MimbarError::BadKind);
    let cfg = &ctx.accounts.config;
    let mint = ctx.accounts.mint.key();
    require!(cfg.mints[..cfg.mint_count as usize].contains(&mint), MimbarError::MintNotAllowed);
    let whole = if kind == 1 { VOICE_FEE_CLONE } else { VOICE_FEE_DESIGNED };
    let unit = 10u64.checked_pow(ctx.accounts.mint.decimals as u32).ok_or(MimbarError::Overflow)?;
    let fee = whole.checked_mul(unit).ok_or(MimbarError::Overflow)?;
    pay_in(&ctx.accounts.token_program, &ctx.accounts.owner_token, &ctx.accounts.treasury, &ctx.accounts.owner, fee)?;

    let v = &mut ctx.accounts.voice;
    v.owner = ctx.accounts.owner.key();
    v.kind = kind;
    v.callsign = callsign;
    v.voice_hash = voice_hash;
    v.updated_at = Clock::get()?.unix_timestamp;
    v.bump = ctx.bumps.voice;
    Ok(())
}
