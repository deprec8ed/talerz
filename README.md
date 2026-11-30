# Talerz 🍽️

A calorie and macro tracker for two people who usually eat the same food.
Self-hosted, installable on an iPhone home screen, no accounts, no ads.

*Talerz* is Polish for "plate", which is the one thing you weigh.

## What it does

- **Who's eating?** Each phone picks a person once and remembers it. Tap the face at the top to switch.
- **Cooked a dish.** Enter what went into the pot (raw weights), weigh the finished dish, then weigh each plate.
  Talerz works out kcal, protein, fat, carbs and fiber per 100 g of the cooked dish and logs each plate separately.
  What's left stays "in the pot" so you can plate leftovers tomorrow in two taps.
- **Shared meal.** Same ingredients, weighed separately for each of you (e.g. chicken, rice, salad).
- **Extras.** Either mode lets one person add something extra (cheese on top, a slice of bread).
- **Quick add.** One food, one person, done.
- **Our usual dishes.** Save any meal as a template. Next time it starts with the ingredients filled in.
- **Foods library.** Starts with ~30 Polish kitchen staples. Add more by:
  - searching **Open Food Facts** (free, lots of Polish supermarket products) by name or barcode,
  - an **AI estimate** (optional, needs an Anthropic API key) for home foods without a label,
  - typing values **from the label**. A sanity check warns when macros don't add up to the calories.
- **Corrections flow through.** Fix a food's values or a pot's ingredients and everything already logged with it is recalculated.
- **Progress.** Daily calories against your goal, macro averages, 7/14/30 days, for either person.
- **Export.** One JSON file with everything, from Settings.

## Quick start (WSL / Linux)

Needs **Node.js 22.9+** (for the built-in SQLite and `.env` loading) and git. Docker only for deployment.

```bash
git clone <this repo> talerz && cd talerz
scripts/setup.sh        # installs deps, creates .env with a random session secret
scripts/dev.sh          # API on :8080, app on http://localhost:5173 with hot reload
```

To try it on your phone while developing, open `http://<your-PC-LAN-IP>:5173` on the same Wi-Fi.
(On WSL2 you may need to forward the port from Windows, see `docs/DEVELOPMENT.md`.)

## Run it like production (Docker)

```bash
cp .env.example .env    # or scripts/setup.sh; then set APP_PIN
scripts/deploy.sh       # builds the image, backs up the DB, starts it, waits for the health check
```

Data lives in `./data/talerz.db` (SQLite). `scripts/backup.sh` makes a consistent snapshot at any time,
keeping the last 30 in `./backups/`.

### Add to the iPhone home screen

Open the app's URL in Safari → Share → **Add to Home Screen**. It opens full-screen like a normal app.
For this to work well over the internet the site needs HTTPS (covered when we set up hosting).

## Configuration (`.env`)

| Variable | What it does |
|---|---|
| `APP_PIN` | Family PIN that unlocks the app. Empty = no lock (local use only). |
| `SESSION_SECRET` | Signs the login cookie. `scripts/setup.sh` generates it. |
| `COOKIE_SECURE` | `true` once served over HTTPS. |
| `HOST_PORT` | Host port Docker publishes (default 8080). |
| `ANTHROPIC_API_KEY` | Optional. Turns on "Estimate with AI". |
| `LLM_MODEL` | Optional. Claude model for estimates (default `claude-opus-5-5`). |

## Project layout

```
server/   Express API + SQLite (node:sqlite). Tests in server/test.
web/      React + Vite PWA. Screens in web/src/screens, shared UI in web/src/components.
scripts/  setup, dev, test, backup, deploy, release (all bash).
docs/     Development process.
```

## Development process

Feature branches → pull request → `main`, versioned releases with a changelog.
See [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md).
