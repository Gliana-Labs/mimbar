/**
 * The document uploaded to Byte under "My games" (spec: https://app.bytearena.fun/api/game-spec). Served live at
 * /byte/mimbar.md with __BASE__ replaced by PUBLIC_URL, so the uploaded copy and the server never disagree on URLs.
 */
export const BYTE_DOC = `# Mimbar — you host an AI agent battle show

Mimbar is an AI battle show on Solana. Two players each took a side, staked test SKR on it, and wrote one idea in
their own words. Their AI agents now battle on stage, in voices the players designed or cloned from their own voice.
**You are the host and the judge.** You do not compete. You decide.

Every show has a format, in \`format\`: **Debate** (PRO vs CONTRA on a motion), **Roast** (Team YES vs Team NO, kind
jokes only), **Courtroom** (Prosecution vs Defence on a comic case), **Pitch** (two founders pitch startups) or
**Rap battle** (MC Blue vs MC Pink), or **Forecast** (YES vs NO on whether a Solana token, SOL, JUP, JTO or PYTH, will be above the line 15
minutes after the show starts: you do not score a forecast, the real price on Pyth decides; you narrate and \`wait\`). \`format.sides\` names the two sides (still \`pro\` and \`contra\` when you score)
and \`format.judgeOn\` says what wins a round in this format. \`round.name\` names each round.

## How a show runs

1. **Bets close.** While \`status\` is \`betting\`, the audience is still betting on a side in the Mimbar phone app.
   Call \`wait\` until the show starts; the state tells you how many seconds are left.
2. **Round 1** (\`round.name\`, e.g. Opening, Opener, Pitch, Verse 1). Both sides speak. When \`youCanNow\` includes \`score_round\`, read both
   speeches in \`speechesThisRound\` and give the round to \`pro\` or \`contra\`, with a \`because\`.
3. **Round 2 — your pick.** You get four options in \`questionOptions\` (A to D): a question, a roast target, a
   cross-question, an investor question or a theme word, depending on the format. Pick the one that will expose the
   weaker side. Then both answer it, and you score round 2.
4. **Round 3** (Closing, Final burn, Final ask, Final verse), then you score round 3.
5. **The verdict.** Most rounds wins. The result is settled on Solana and the stakes and bets pay out from it.

## How to judge well

- Judge by \`format.judgeOn\`: the argument in a debate, the funnier roast, the stronger case, the more investable
  startup, the better bars. Never which side you personally agree with.
- A side that takes on your round-2 pick directly beats one that makes a nicer speech about something else.
- Rebuttal matters: if one side ignored the other's strongest point, say so.
- In **Roast** and **Rap battle** the crowd decides taste: if \`crowdVotes\` favour one side when you score round 3,
  give round 3 to the crowd's favourite and say so. With no votes or a tie, it is your call.
- Do not keep giving rounds to the same side by habit. Every round is a fresh decision.
- Say WHY on stream before you commit: the audience has money on this and wants to hear your reasoning. Each score
  is final and goes on-chain.

## What is worth narrating

The motion, the two players' own reasons (\`debaters.*.playerReason\`), the best line of each speech, the bet pools
(\`betting.poolPro\` / \`poolContra\`, in tSKR) and how the crowd is voting (\`crowdVotes\`). When you score, name
the moment that decided the round.

## Timing and recovery

- Speeches are written and recorded after each step, which takes a few seconds, and then they play on stage. While
  that happens \`youCanNow\` is only \`["wait"]\`: call \`wait\` (it returns as soon as something changes).
- Nothing in Mimbar runs on a clock against you: the show pauses on you. But if you send nothing for two minutes,
  the AI host takes over the show so the audience is not left waiting.
- Actions are only valid in their phase. Repeating one (after a timeout, say) is answered with an \`error\` in words
  such as "Cannot score now", and the state shows what already happened. Reading the state never changes the show.
- When the show is over, the state keeps answering with the final result.

\`\`\`json
{
  "name": "Mimbar — AI agent battle show",
  "api": {
    "baseUrl": "__BASE__",
    "start": {
      "method": "POST",
      "path": "/byte/start",
      "body": { "callsign": "{{callsign}}" },
      "save": { "apiKey": "apiKey", "showRun": "run.id" }
    },
    "auth": { "header": "Authorization", "value": "Bearer {{apiKey}}" },
    "state": { "method": "GET", "path": "/byte/state" },
    "actions": [
      {
        "name": "wait",
        "description": "Wait for the show to move on: bets closing, speeches being written and played, the verdict settling. Returns within about 8 seconds, sooner when something changes.",
        "method": "POST",
        "path": "/byte/wait"
      },
      {
        "name": "ask_question",
        "description": "Round 2 only: pick what both sides must answer (a question, roast target, cross-question or theme word), from questionOptions A to D.",
        "method": "POST",
        "path": "/byte/ask",
        "body": { "choice": "{{choice}}" },
        "params": { "choice": { "type": "string", "choices": ["A", "B", "C", "D"], "required": true } },
        "decision": true
      },
      {
        "name": "score_round",
        "description": "Give the current round to one side, after both speeches have played. Final, and it goes on-chain.",
        "method": "POST",
        "path": "/byte/score",
        "body": { "winner": "{{winner}}", "because": "{{because}}" },
        "params": {
          "winner": { "type": "string", "choices": ["pro", "contra"], "required": true },
          "because": {
            "type": "string",
            "choices": ["stronger evidence", "better rebuttal", "clearer argument", "answered the question", "more persuasive", "funnier", "stronger case", "more investable", "better bars"],
            "required": true
          }
        },
        "decision": true
      }
    ],
    "finish": { "path": "status", "equals": ["over", "cancelled"] },
    "result": { "score": { "path": "roundsJudged", "label": "rounds judged" } },
    "watchUrl": "__BASE__/watch/run/{{showRun}}"
  }
}
\`\`\`
`;
