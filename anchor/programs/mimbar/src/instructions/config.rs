use anchor_lang::prelude::*;

use crate::{constants::*, error::MimbarError, state::Config};

#[derive(Accounts)]
pub struct InitConfig<'info> {
    #[account(mut)]
    pub admin: Signer<'info>,
    #[account(init, payer = admin, space = 8 + Config::INIT_SPACE, seeds = [CONFIG_SEED], bump)]
    pub config: Account<'info, Config>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct SetConfig<'info> {
    pub admin: Signer<'info>,
    #[account(mut, seeds = [CONFIG_SEED], bump = config.bump, has_one = admin @ MimbarError::NotAdmin)]
    pub config: Account<'info, Config>,
}

fn write(c: &mut Config, host: Pubkey, mints: Vec<Pubkey>, min_bet_window: i64) -> Result<()> {
    require!(!mints.is_empty() && mints.len() <= MAX_MINTS, MimbarError::BadMints);
    require!(min_bet_window >= 0, MimbarError::BadWindow);
    c.host = host;
    c.mints = [Pubkey::default(); MAX_MINTS];
    c.mints[..mints.len()].copy_from_slice(&mints);
    c.mint_count = mints.len() as u8;
    c.min_bet_window = min_bet_window;
    Ok(())
}

pub fn handle_init_config(ctx: Context<InitConfig>, host: Pubkey, mints: Vec<Pubkey>, min_bet_window: i64) -> Result<()> {
    let c = &mut ctx.accounts.config;
    c.admin = ctx.accounts.admin.key();
    c.bump = ctx.bumps.config;
    write(c, host, mints, min_bet_window)
}

pub fn handle_set_config(ctx: Context<SetConfig>, host: Pubkey, mints: Vec<Pubkey>, min_bet_window: i64) -> Result<()> {
    write(&mut ctx.accounts.config, host, mints, min_bet_window)
}
