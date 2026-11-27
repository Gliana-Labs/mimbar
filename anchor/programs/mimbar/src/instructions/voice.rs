use anchor_lang::prelude::*;

use crate::{constants::*, error::MimbarError, state::Voice};

#[derive(Accounts)]
pub struct RegisterVoice<'info> {
    #[account(mut)]
    pub owner: Signer<'info>,
    #[account(init_if_needed, payer = owner, space = 8 + Voice::INIT_SPACE, seeds = [VOICE_SEED, owner.key().as_ref()], bump)]
    pub voice: Account<'info, Voice>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct CloseVoice<'info> {
    #[account(mut)]
    pub owner: Signer<'info>,
    #[account(mut, close = owner, seeds = [VOICE_SEED, owner.key().as_ref()], bump = voice.bump, has_one = owner)]
    pub voice: Account<'info, Voice>,
}

/// One voice per wallet; registering again replaces it.
pub fn handle_register_voice(ctx: Context<RegisterVoice>, kind: u8, callsign: [u8; 32], voice_hash: [u8; 32]) -> Result<()> {
    require!(kind <= 1, MimbarError::BadKind);
    let v = &mut ctx.accounts.voice;
    v.owner = ctx.accounts.owner.key();
    v.kind = kind;
    v.callsign = callsign;
    v.voice_hash = voice_hash;
    v.updated_at = Clock::get()?.unix_timestamp;
    v.bump = ctx.bumps.voice;
    Ok(())
}
