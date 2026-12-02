# Spawnpoint

My own Roblox dev toolkit. It runs on GitHub Pages and has no accounts, credits or paid plans.

## What's in it

- **Find a game idea.** Trending game types and genres from the Roblox charts, with how crowded each one is, then AI-written game ideas you can save as plans.
- **Charts.** Every front-page row (Top Trending, Up-and-Coming, Most Engaging and so on), with player counts, likes and growth.
- **Game pages.** Players, visits, likes, server size, an hourly player chart (once it's been tracked for a while), thumbnails and a description.
- **My game.** Pin your own game and it shows up at the top of the home page with live numbers.
- **Plans.** AI game plans with checklists, saved in your browser.
- **Icon Maker.** AI images, your Roblox avatar, uploads and text, put together in layers. Exports icons and thumbnails.
- **Front Page Test.** Puts your icon in a real front-page row next to the games already there, and scores how much it stands out.
- **Game Doctor.** Checks a game against bigger games in its genre, picks the one thing to fix first, and can write a full fix plan.
- **Earnings guess.** A rough Robux and DevEx estimate from player counts. You can change the rates in Settings.

## How the data works

A GitHub Action (`.github/workflows/update.yml`) runs every hour. It:

1. pulls the Roblox front-page sorts,
2. adds a point to each game's player history,
3. publishes the site and the new data to GitHub Pages.

The history is stored on the deployed site (`data/state.json`), so nothing gets committed back to the repo. Each run downloads the last copy, adds to it and publishes it again.

Want hourly charts for a game that isn't on the front page, like your own? Add its universe or place ID to `config/tracked.json`:

```json
{ "games": [1234567890] }
```

## AI

- Writing and pictures both use [AI Horde](https://aihorde.net) by default. It's a free network of volunteer computers, with no sign-up, but you can wait in line. A plan takes about 20 to 90 seconds, a picture 1 to 5 minutes. A free Horde key moves you up the line.
- In Settings you can switch either one to Pollinations (free key from enter.pollinations.ai) or your own OpenAI-compatible API.
- Keys stay in your browser's localStorage. They are never sent to this repo.

## Running it on your computer

```
node scripts/serve.mjs
```

Then open http://localhost:5180.

To build fresh data locally:

```
node scripts/fetch-data.mjs
```

## Your stuff

Plans, icons, settings and your pinned game live in this browser only. Settings → Your stuff can back them up to a file and restore them.
