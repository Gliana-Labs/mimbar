use anchor_lang::prelude::*;
use anchor_spl::token::{self, Token, TokenAccount, Transfer};

use crate::constants::ROOM_SEED;

/// Moves tokens from a player into a room's vault (signed by the player). Zero is a no-op (free rooms).
pub fn pay_in<'info>(
    token_program: &Program<'info, Token>,
    from: &Account<'info, TokenAccount>,
    vault: &Account<'info, TokenAccount>,
    authority: &Signer<'info>,
    amount: u64,
) -> Result<()> {
    if amount == 0 {
        return Ok(());
    }
    token::transfer(
        CpiContext::new(
            token_program.key(),
            Transfer { from: from.to_account_info(), to: vault.to_account_info(), authority: authority.to_account_info() },
        ),
        amount,
    )
}

/// Moves tokens out of a room's vault, signed by the room PDA. Only the claims call this.
#[allow(clippy::too_many_arguments)]
pub fn pay_out<'info>(
    token_program: &Program<'info, Token>,
    vault: &Account<'info, TokenAccount>,
    to: &Account<'info, TokenAccount>,
    room: AccountInfo<'info>,
    creator: Pubkey,
    room_id: u64,
    bump: u8,
    amount: u64,
) -> Result<()> {
    if amount == 0 {
        return Ok(());
    }
    let id = room_id.to_le_bytes();
    let seeds: &[&[u8]] = &[ROOM_SEED, creator.as_ref(), &id, &[bump]];
    token::transfer(
        CpiContext::new_with_signer(
            token_program.key(),
            Transfer { from: vault.to_account_info(), to: to.to_account_info(), authority: room },
            &[seeds],
        ),
        amount,
    )
}
