# 75 Hard

A 75 Hard checklist and food tracker for iPhone that installs to the Home Screen and works offline.
Everything you log stays on your phone, and there are no accounts. Searching for packaged
foods sends only the search words, to Open Food Facts.

**Use it:** open <https://carterlo2.github.io/75-hard/> in Safari, tap Share, then
Add to Home Screen.

The full plan is in [SPEC.md](SPEC.md). Phases 1 (checklist), 2 (food) and 3 (food search)
are built.

## Working on it

Plain HTML, CSS and JavaScript with no build step.

| File | What it does |
| --- | --- |
| `js/logic.js` | Day, reset and Day 75 rules. No screens or storage. |
| `js/food.js` | Food, saved foods, totals and targets. No screens or storage. |
| `js/food-search.js` | Finding basic and packaged foods, and scaling them to a serving |
| `data/basic-foods.json` | Basic foods, built by `tools/make-basic-foods.py` |
| `js/backup.js` | Backup file format and checks |
| `js/db.js` | On-device storage and database upgrades |
| `js/screens.js`, `js/food-screens.js`, `js/dom.js` | What each screen shows |
| `js/app.js` | Connects everything |
| `sw.js` | Offline copy and update prompt |

- **Run the tests (macOS, nothing to install):** `tests/run.sh`. For the storage tests
  as well, serve the folder and open `/tests/` in a browser.
- **Run locally:** `python3 -m http.server`, then open `http://localhost:8000/?dev`.
  `?dev` skips the install screen, and `&now=2027-01-05T01:00` sets the clock. Both
  work on localhost only.
- **Release:** raise the version in both `sw.js` and `js/version.js`, run the tests, then
  push to `main`. Phones then show "Update available, tap to refresh".
- **Change stored data:** never edit a shipped migration. Raise `SCHEMA_VERSION` in
  `js/backup.js`, then add a migration in `js/db.js` and a matching backup upgrade.
- **Never commit exported backups.** They are personal data.

## Food data

Basic foods are from [USDA FoodData Central](https://fdc.nal.usda.gov/) (SR Legacy).
Packaged foods are from [Open Food Facts](https://openfoodfacts.org/), available under the
Open Database License.
