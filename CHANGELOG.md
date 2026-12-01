# Changelog

All notable changes to Talerz are documented here.
Format: [Keep a Changelog](https://keepachangelog.com/en/1.1.0/). Versioning: [SemVer](https://semver.org/).

## [Unreleased]

### Added
- Barcode scanner: live camera scanning (needs HTTPS), photo fallback that also works on plain http, or type the number. Known foods are picked in one step; new ones are looked up on Open Food Facts and saved with their barcode.
- "Scan a barcode" in the Log food menu, and a scan button in every food search.
- Two-person tracking with a "Who's eating?" picker remembered per phone.
- Cooked dish flow: pot ingredients, cooked weight (with optional pot tare), per-person plate weights, extras.
- Shared meal flow: per-person grams for each ingredient, extras, quick add.
- Leftovers: pots stay open with the remaining weight until finished.
- Dish templates ("Our usual dishes"), created from a meal or by hand.
- Foods library with ~30 Polish staples, Open Food Facts search and barcode lookup,
  optional AI estimate, label entry with a calories-vs-macros sanity check.
- Editing a food or a pot recalculates everything already logged with it.
- Today view with calorie ring, protein/fat/carbs/fiber bars, partner summary.
- Progress view: daily calories vs goal (7/14/30 days), macro averages, table view.
- Settings: names, faces, colours and daily goals per person; JSON export; PIN lock.
- Installable PWA (home-screen icon, standalone mode, light and dark themes).
- Docker image, docker compose, and bash scripts for setup, dev, test, backup, deploy and release.
- CI on GitHub Actions: API tests, web build, Docker build.

### Fixed
- `npm start` and `npm run dev -w server` now read settings from `.env` (e.g. APP_PIN).
- The "Scan a barcode" option in the Log food menu now shows its icon.
