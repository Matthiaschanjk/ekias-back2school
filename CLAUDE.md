# EKIAS in EKEA: Back 2 School

A live trivia party game for a university hall block in Singapore. The full brief is
`ekias-back2school-prompt.md` in this folder. It is ignored by git because this repo is public.
Read it before changing how the game plays, scores or looks.

## Rules that must not change

1. **The server decides everything that scores.** It checks answers, points and time. A phone gets a question only when its player reaches it, and never gets the answer list before the round is closed.
2. **Answers stay out of the repo and out of `site/`.** Free GitHub Pages needs a public repo, so anyone could read them there. Put `question-bank.csv`, `server/questions.json` and the prompt file in `.gitignore` before the first commit. Commit `server/questions.example.json` with one sample question instead. Before the first push, list the tracked files and show the owner that none of the three is there.
3. **The host PIN is a Worker secret** called `HOST_PIN`. It never appears in the repo or in the site's code.
4. **Never limit, block or de-duplicate players by IP address.** Everyone will be on the same hall Wi-Fi and will share one address.
5. **Leaderboard updates go out at most once a second** and contain only the rows that changed. Send the full list only when someone joins or reconnects.
6. **A dropped phone loses nothing.** It reconnects to the same question, with the same score and whatever time is left.
7. **No question comes back until the whole bank has been used,** unless the host pins it. The list of used questions survives a new game, a restart and a redeploy.

## Agreed with the owner on 23 December 2026

- The repo is `ekias-back2school`, renamed from `eblockkrillion`. Don't use Krillion's name, art or text anywhere.
- Tests that contain real questions and answers live in `server/test/private/`, which git ignores. Committed tests use the sample question only.
- Rooms are created with `locationHint: "apac-se"`, the region around Singapore, not the brief's `apac`.
- While a phone is disconnected, the clock of its current question keeps running, but no new question starts until it is back.
- `server/src/game-rules.ts` is supplied, tested code. Use it as it is.

## Things to know

- `wrangler` is pinned to 4.172.1, the last version that runs on Node 22.14. Newer ones need Node 22.19.
- Everything stays on free plans. If a step asks for payment, stop and tell the owner.
- Cloudflare's daily free allowances reset at 08:00 Singapore time.
