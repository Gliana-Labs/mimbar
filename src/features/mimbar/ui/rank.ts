/** The sponsor leaderboard badge: medals for the top three, then #n; nothing for house sponsors. */
export const rankBadge = (r?: number) => (r === 1 ? '🥇' : r === 2 ? '🥈' : r === 3 ? '🥉' : r ? `#${r}` : '')
