use anchor_lang::prelude::*;

#[error_code]
pub enum MimbarError {
    #[msg("Between 1 and 4 token mints")]
    BadMints,
    #[msg("The betting window cannot be negative")]
    BadWindow,
    #[msg("Voice kind is 0 (designed) or 1 (clone)")]
    BadKind,
    #[msg("Side is 1 (PRO) or 2 (CONTRA)")]
    BadSide,
    #[msg("This token is not accepted")]
    MintNotAllowed,
    #[msg("The room is not open")]
    NotOpen,
    #[msg("The room expired")]
    Expired,
    #[msg("You cannot join your own room")]
    OwnRoom,
    #[msg("Amount must be above zero")]
    ZeroAmount,
    #[msg("Bets are closed for this room")]
    BetsClosed,
    #[msg("You already bet on the other side")]
    OtherSide,
    #[msg("Voting is closed for this room")]
    VotingClosed,
    #[msg("The room is not filled yet, or already started")]
    NotReady,
    #[msg("The betting window has not passed yet")]
    TooEarly,
    #[msg("The show is not live")]
    NotLive,
    #[msg("This room cannot be cancelled yet")]
    CannotCancel,
    #[msg("Only the debaters claim stakes")]
    NotADebater,
    #[msg("Nothing to claim")]
    NothingToClaim,
    #[msg("The room has not finished")]
    NotFinished,
    #[msg("Already claimed")]
    AlreadyClaimed,
    #[msg("Not your bet")]
    NotYourBet,
    #[msg("Only the admin can do this")]
    NotAdmin,
    #[msg("Only the host can do this")]
    NotHost,
    #[msg("Arithmetic overflow")]
    Overflow,
    #[msg("The fee must go to the treasury's USDC account")]
    NotTreasury,
    #[msg("Voices are paid in USDC")]
    NotUsdc,
    #[msg("No such shop item")]
    NoSuchItem,
    #[msg("No such promotion")]
    NoSuchPromo,
    #[msg("A boost is at least 0.50 USDC")]
    BadBoost,
}
