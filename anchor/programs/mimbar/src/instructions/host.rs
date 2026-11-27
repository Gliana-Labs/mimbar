use anchor_lang::prelude::*;

use crate::{constants::*, error::MimbarError, state::{Config, Room, Stats}};

#[derive(Accounts)]
pub struct HostRoom<'info> {
    pub host: Signer<'info>,
    #[account(seeds = [CONFIG_SEED], bump = config.bump, has_one = host @ MimbarError::NotHost)]
    pub config: Account<'info, Config>,
    #[account(mut, seeds = [ROOM_SEED, room.creator.as_ref(), &room.room_id.to_le_bytes()], bump = room.bump)]
    pub room: Account<'info, Room>,
}

#[derive(Accounts)]
pub struct Settle<'info> {
    #[account(mut)]
    pub host: Signer<'info>,
    #[account(seeds = [CONFIG_SEED], bump = config.bump, has_one = host @ MimbarError::NotHost)]
    pub config: Account<'info, Config>,
    #[account(mut, seeds = [ROOM_SEED, room.creator.as_ref(), &room.room_id.to_le_bytes()], bump = room.bump)]
    pub room: Account<'info, Room>,
    #[account(init_if_needed, payer = host, space = 8 + Stats::INIT_SPACE, seeds = [STATS_SEED, room.pro.as_ref()], bump)]
    pub pro_stats: Account<'info, Stats>,
    #[account(init_if_needed, payer = host, space = 8 + Stats::INIT_SPACE, seeds = [STATS_SEED, room.contra.as_ref()], bump)]
    pub contra_stats: Account<'info, Stats>,
    pub system_program: Program<'info, System>,
}

pub fn handle_start_show(ctx: Context<HostRoom>) -> Result<()> {
    let now = Clock::get()?.unix_timestamp;
    let min = ctx.accounts.config.min_bet_window;
    let r = &mut ctx.accounts.room;
    require!(r.status == READY, MimbarError::NotReady);
    require!(now >= r.ready_at + min, MimbarError::TooEarly);
    r.status = LIVE;
    r.started_at = now;
    Ok(())
}

pub fn handle_settle(ctx: Context<Settle>, round_winners: [u8; ROUNDS], record_hash: [u8; 32]) -> Result<()> {
    let now = Clock::get()?.unix_timestamp;
    let r = &mut ctx.accounts.room;
    require!(r.status == LIVE, MimbarError::NotLive);
    let (mut p, mut c) = (0u8, 0u8);
    for w in round_winners {
        match w {
            0 => {}
            PRO => p += 1,
            CONTRA => c += 1,
            _ => return err!(MimbarError::BadSide),
        }
    }
    r.winner = if p > c { PRO } else if c > p { CONTRA } else { DRAW };
    r.round_winners = round_winners;
    r.record_hash = record_hash;
    r.status = SETTLED;
    r.settled_at = now;

    let (winner, pro_key, contra_key) = (r.winner, r.pro, r.contra);
    let ps = &mut ctx.accounts.pro_stats;
    let cs = &mut ctx.accounts.contra_stats;
    init_stats(ps, pro_key, ctx.bumps.pro_stats);
    init_stats(cs, contra_key, ctx.bumps.contra_stats);
    match winner {
        PRO => rate_win(ps, cs),
        CONTRA => rate_win(cs, ps),
        _ => rate_draw(ps, cs),
    }
    Ok(())
}

fn init_stats(s: &mut Account<Stats>, player: Pubkey, bump: u8) {
    if s.player == Pubkey::default() {
        s.player = player;
        s.rating = START_RATING;
        s.bump = bump;
    }
}

/// A simple integer Elo: a win is worth 16 points, more when the winner was rated lower, clamped to 4..=28.
fn rate_win(w: &mut Account<Stats>, l: &mut Account<Stats>) {
    let d = (16 + (l.rating - w.rating) / 25).clamp(4, 28);
    w.wins += 1;
    l.losses += 1;
    w.rating += d;
    l.rating -= d;
}

fn rate_draw(a: &mut Account<Stats>, b: &mut Account<Stats>) {
    let d = ((b.rating - a.rating) / 50).clamp(-8, 8);
    a.draws += 1;
    b.draws += 1;
    a.rating += d;
    b.rating -= d;
}
