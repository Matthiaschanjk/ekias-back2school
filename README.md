# EKIAS in EKEA: Back 2 School

A live trivia party game for a university hall block. Everyone plays on their own phone, with a leaderboard on the projector.
Each question asks for one thing. Any correct answer counts, and rarer answers score more and take you deeper into the bag.

| Page | Address |
|---|---|
| Players | `https://matthiaschanjk.github.io/ekias-back2school/#/EKEA` |
| Projector | `https://matthiaschanjk.github.io/ekias-back2school/#/screen` |
| Host | `https://matthiaschanjk.github.io/ekias-back2school/#/host` |

Put a room code at the end for another room, such as `#/screen/TEST`. Use the room `TEST` for rehearsals: every room has its own questions, settings and list of used questions.

## How it fits together

- `site/` is what players see: Vite, TypeScript and Preact. A push to `main` publishes it to GitHub Pages.
- `server/` is one Cloudflare Worker with one Durable Object per room. It checks every answer and keeps every score. Deploy it from the owner's computer with `npx wrangler deploy`.
- `shared/` is used by both: message types, leaderboard order, bell curve, settings and the CSV format.

The questions and answers aren't in this repo, because anyone could read them here. `server/questions.example.json` shows the format.

## Work on it

Needs Node 22.12 or later.

```
npm install
npm run import        # question-bank.csv -> server/questions.json
npm run dev:server    # the game server, on this computer
npm run dev:site      # the site, at http://localhost:5173/ekias-back2school/
```

Local PINs go in `.dev.vars`, which git ignores:

```
HOST_PIN=...
TEST_PIN=...          # only opens the room TEST; the load test uses it
```

| Command | What it checks |
|---|---|
| `npm test` | Rules, rounds, the draw, scoring, storage and what each phone shows |
| `npm run bots -- 150` | A whole round with 150 players, 30 of whom drop out and come back |
| `npm run check:door` | That strangers, wrong PINs and nosy players get nothing |
| `npm run check:game` | A full game with one host and three players in real browsers, with pictures in `output/game/` |
| `npm run check:leaks` | That no answers or PINs are in the repo or the built site. Run it before every push |

Add `-- --live` to `bots`, `check:door` or `check:game` to run them against the real server, in the room `TEST`.

The seed file only fills a room the first time it opens. After that, change questions on the host page, one by one or by importing a CSV.
