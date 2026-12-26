# 75 Hard

A 75 Hard checklist and food tracker for iPhone that installs to the Home Screen and works offline.
Everything you log stays on your phone, and there are no accounts. Looking up brands
sends only the search words or barcode number, to Open Food Facts and the USDA. If you add
an AI key, foods that can't be found are sent, as typed, to Google or Anthropic.

**Use it:** open <https://carterlo2.github.io/75-hard/> in Safari, tap Share, then
Add to Home Screen.

The full plan is in [SPEC.md](SPEC.md). Phases 1 (checklist), 2 (food), 3 (food search),
4 (food camera), 5 (redesign), 6 (one search) and
7 (AI estimates) are built. 8 to 10 are planned.

## Working on it

Plain HTML, CSS and JavaScript with no build step.

| File | What it does |
| --- | --- |
| `js/logic.js` | Day, reset and Day 75 rules. No screens or storage. |
| `js/food.js` | Food, the food library and My foods, totals and targets. No screens or storage. |
| `js/food-search.js` | Finding foods on this phone, and scaling them to a serving |
| `js/brands.js` | Searching the two brand databases, and merging what they find |
| `js/match.js` | Comparing food names: plurals, other spellings and typos |
| `js/meal.js` | Turning a typed meal into foods, amounts and macros |
| `js/themes.js` | Names of the color choices. The colors are in `css/style.css`. |
| `js/barcode.js`, `js/scanner.js` | Checking barcode numbers, and the camera |
| `js/ai.js` | AI estimates with your own Gemini or Claude key. Model names are at the top. |
| `js/ask-ai.js` | The question to copy to an AI app without a key, and reading its answer |
| `vendor/zxing-wasm/` | Barcode reader, unmodified files from zxing-wasm 3.1.9 (MIT, contains Apache-2.0 zxing-cpp) |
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
- **Never commit exported backups or API keys.** Keys are stored apart from everything
  else on the phone and are never in a backup.

## Food data

Basic foods are from [USDA FoodData Central](https://fdc.nal.usda.gov/) (SR Legacy).
Brands are from FoodData Central (Branded Foods) and
[Open Food Facts](https://openfoodfacts.org/), available under the Open Database License.
