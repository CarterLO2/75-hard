# 75 Hard + Macro Tracker: Build Spec

A free, installable web app (PWA) for iPhone that puts a 75 Hard checklist and a
calorie/protein tracker in one place. Two people will use it, each on their own
phone with their own private data.

## Ground rules

- Plain HTML, CSS and JavaScript (ES modules). No framework and no build step.
- No accounts, backend, analytics or syncing between users. Each phone is separate.
- All personal data stays on the phone, in IndexedDB. Never commit personal data.
- Hosted as static files on GitHub Pages from a public repo. The site lives under
  a subpath (`/75-hard/`), so use relative paths everywhere, including the manifest
  and service worker.
- Must work offline once installed. Only these may go online:
  - Brand search and barcode lookup (Open Food Facts and USDA FoodData Central). They
    send only the words or the barcode number, plus the USDA key.
  - From Phase 7, AI estimates, which send typed food text to the chosen provider with the
    user's own key. From Phase 8 they can also send a meal photo the user chose to send.
  - Progress photos and logged history are never sent anywhere.
  If any of these fail, keep what was typed and offer manual entry.
- Build one phase at a time. Stop at the end of each phase so it can be tested on
  a real iPhone before starting the next.

## Rules for every phase

- Never lose data. Never edit a shipped migration. For stored-data changes, raise
  `SCHEMA_VERSION` in `js/backup.js`, add the next migration in `js/db.js`, add the matching
  backup upgrade, and update `readState` so new fields are validated and survive an
  export/import round trip. Test upgrading from every earlier version, 5 included.
- `index.html` has a strict Content-Security-Policy. Add only the exact hosts and sources a
  phase needs, or requests will be silently blocked.
- API keys are secrets. Keep them in their own IndexedDB store, outside `state`, so they can
  never reach `createBackup`. Restoring a backup leaves this phone's keys alone. Never log
  them, put them in a URL if a header works, or commit them.
- Unknown nutrition is null, never 0. Nothing is logged without the user confirming it.
- Tap targets at least 44px, light and dark mode, all six themes, iPhone safe areas.
- Existing style: plain ES modules, no framework, no build step, small pure functions with
  tests.
- Finishing a phase: add tests, run `tests/run.sh`, raise the version in both `sw.js` and
  `js/version.js`, add new files to `FILES` in `sw.js`, mark the phase built here, update
  README.md, and commit. Do NOT push until the user says so: pushing to main releases it.
  Then give a short iPhone test checklist.
- If this spec conflicts with the code, or an API behaves differently than described, tell
  the user instead of guessing.

## Phase 1: Checklist (usable app)

Daily tasks:
1. Workout 1, 45 minutes
2. Workout 2, 45 minutes (at least one of the two must be outdoors)
3. Followed diet, no cheat meals, no alcohol
4. Water, with quick-add buttons and an adjustable goal (default 1 gallon)
5. Read 10 pages of nonfiction
6. Progress photo taken (a checkbox only in this phase)

Screens:
- **Today:** "Day X of 75", the task list, and how many are left.
- **History:** a calendar of complete, failed and unconfirmed days. Tap a day for details.
- **Settings:** start date, water goal, day cutoff time, export, import.

Day and reset rules:
- A day is complete when every task is checked.
- Days use the phone's local date, never UTC. The day ends at an adjustable cutoff
  (default 3:00 AM) so late-night check-offs count for the right day.
- When a day ends incomplete, do NOT reset automatically. On next open, show the
  missed items and ask: "I did it, forgot to log" or "I missed it".
- "I missed it" ends the attempt and starts a new one at Day 1.
- If several days were unlogged, resolve them in order, oldest first.
- A reset never deletes anything. Past attempts stay in History.
- Finishing Day 75 shows a completion screen.

Data safety:
- Export all data to a JSON file, and import it back. Confirm before overwriting.
- Show the date of the last backup and remind after 7 days without one.
- Call `navigator.storage.persist()` on launch.
- Version the database schema. Every later change needs a migration that preserves
  existing data, because the app will be updated in the middle of a challenge.

PWA:
- Manifest with name, icons and `display: standalone`, plus an apple-touch-icon.
- Service worker caches the app files. When a new version is ready, show
  "Update available, tap to refresh" so phones do not get stuck on old code.
- Opened in Safari rather than from the home screen, show Add to Home Screen
  instructions BEFORE any data can be entered.
- Respect the iPhone safe areas. Tap targets at least 44px. Light and dark mode.

Done when: it installs on an iPhone, works in airplane mode, keeps its data after
a force-quit, and an export can be imported into a fresh install.

## Phase 2: Calories and macros, manual entry

- A Food tab with the day's calories, protein, carbs and fat at the top. Today shows a
  one-line total that opens it.
- Each person sets their own daily targets for any of the four. New targets apply
  from that day on. Past days keep the targets they had.
- Add, edit and delete food entries in one simple list. Show the running total
  against the target. Only a name and calories are required.
- Enter numbers for one serving, plus how many servings (default 1).
- Save foods for one-tap re-adding, and show recent foods first. Typing a saved
  food's name offers to fill in its numbers.
- Missing nutrition values show as blank, never as 0.
- Food on past days can be added or changed. It never changes whether a day passed.
- Daily totals appear in History.
- Hitting a calorie target does not automatically check off "Followed diet".
- Calories burned are not tracked or added to the target.

## Phase 3: Food search

- Search from the Add food form. Saved foods are still offered first, while typing.
- Search only when the user submits, not on every keystroke.
- Basic foods come from a USDA list built into the app, so they work offline.
- Packaged foods come from Open Food Facts, which is free and needs no API key. Only
  the search words are sent.
- Pick a result, choose a serving size or grams, and review the numbers before saving.
- Missing nutrition values show as blank, never as 0.
- If offline or the search fails, basic foods and manual entry still work, and nothing
  typed is lost.

## Phase 4: Food camera (free only)

- Scan a barcode, or type its number, to look up a packaged food in Open Food Facts.
  The picture is read on the phone and never saved or sent.
- Ask an AI about a meal photo, using an AI app the user already has. Claude is the
  default, with ChatGPT and Gemini as options. The app copies a question to the
  clipboard, and reads the answer pasted back. The app never contacts an AI itself, so
  there is no key and no cost.
- Results always fill in the form for review. Nothing is logged automatically.

## Phase 5: Redesign (free only)

- Type a whole meal, such as "2 eggs, toast with butter", and the app finds each food.
  This happens on the phone, works offline, and uses saved foods first.
- Every meal is shown to be checked before it is added. Foods or amounts the app isn't
  sure of are marked, and one it can't find is never guessed or skipped.
- Foods typed together show as one meal, which can be opened, edited or deleted.
- Scan, Photo, My foods and Manual are buttons on the Food tab. Number boxes stay closed
  until they are needed.
- Each workout is checked off as Indoor or Outdoor. One must be outdoors.
- Six color choices in Settings, each with light and dark. Ember is the default.

## Phase 6: One search that finds things (built, 1.5.0)

Goal: the "What did you eat?" box handles nearly everything, with no second search needed.

### A. Food library and My foods

- The `foods` store is a hidden library of everything logged. "My foods" shows only the
  foods the user starred.
- Each food also has: `starred` (boolean), `source` (`manual`, `usda`, `off` or `ai`),
  `barcode` (or null), and `aliases` (normalized phrases the user typed that led to it).
- Existing foods migrate as `starred: true`, so nothing seems to disappear. New foods start
  as `starred: false`. There is an easy star/unstar button.
- All confirmed foods save to the library automatically. Library foods show up in normal
  search results, offline. If the user corrects a food's numbers, their version replaces the
  old one. Past entries don't change.

### B. Search order

1. Starred foods, then the rest of the library (names and aliases)
2. Built-in basic foods
3. Brand databases
4. AI estimate (Phase 7; Phase 6 leaves a clean place for it)

- Steps 1 and 2 show results while typing.
- Brand search runs only when the user taps Find foods or Search, never while typing. Open
  Food Facts allows about 10 searches a minute and blocks search-as-you-type. Results are
  cached for the session.
- When a typed food has no confident local match, Find foods checks the brand databases
  automatically and shows candidates on the check screen. Only the first 4 such foods in a
  meal are searched by themselves, to stay under the limit. The rest get a Search brands button.

### C. Typo tolerance

- Small, dependency-free fuzzy matching (edit distance, stricter for short words) plus
  spelling variants such as yoghurt/yogurt. Exact and prefix matches always rank first. A
  fuzzy match is marked "Check this one".

### D. Typed macros, with no AI

- "protein shake (80g protein, 10g fat, 0g carbs)" is one entry: 80 P, 0 C, 10 F, 410 cal.
- Calories = 4 x protein + 4 x carbs + 9 x fat. Typed calories win.
- A missing macro stays null. Calories come from the ones given, and the check screen marks
  them as a minimum.
- Also accepted: "80p 10f 0c", "80g protein 10g fat", "(250 cal, 30g protein)", in any
  order, with or without parentheses.
- Numbers are per item: "2 protein shakes (80g protein, 10g fat, 0g carbs)" is 2 servings,
  820 cal in total.
- Macros are read BEFORE splitting on commas, "and" or "with". One line can mix foods:
  "2 eggs, protein shake (30g protein, 3g fat, 5g carbs), banana".
- Foods are not mistaken for macros: "30g protein powder", "protein bar", "fat free milk"
  and "40g oats" are foods.

### E. Brand databases, merged

- Open Food Facts, plus USDA FoodData Central search
  (`https://api.nal.usda.gov/fdc/v1/foods/search`, dataType Branded). `DEMO_KEY` by default,
  with an optional free key in Settings for higher limits.
  - Checked against the live service in December 2026: browsers may not send it an
    `X-Api-Key` header, so the key goes in an `Authorization: Basic` header instead, which
    also keeps it out of the URL. `DEMO_KEY` allowed only 10 requests before a 429.
  - Some serving units are mistakes ("MG" on a candy bar). Only grams and milliliters are
    used, and anything else falls back to 100 g.
- Both are asked at once. If one fails, the other's results still show.
- Duplicates merge in this order:
  1. Same barcode, after normalizing with `js/barcode.js` and leading zeros: one product.
     Keep the newest complete record and fill its missing values from the other.
  2. No barcode match: merge only if normalized brand, normalized name AND macros per 100 g
     all match, allowing for label rounding. Compare per 100 g, not per serving.
  3. Same name but different macros: keep both and show what differs.
  Never merge on macros alone.
- Barcode scans check the library first, then Open Food Facts, then USDA.

### F. Known failures, each now a test

- "bannana", "brocolli", "greek yoghurt" and "chiken breast" find the food.
- "8 chicken nuggets" is not 8 chicken tenders marked sure. It uses a real nugget, or is
  marked to check.
- "caesar salad" is not caesar dressing. A dish never matches a dressing, sauce or seasoning.
- "jasmine rice 1 cup", "ramen", "sushi", "turkey sandwich" and "protein shake" find sensible
  matches where the USDA data has them. Numbers are never invented. It has no sushi, so that
  goes to the brand search. Jasmine rice uses plain white rice and "protein shake" uses the
  nearest shake it has, both marked to check.
- "quest bar", "cheerios", "core power" and "celsius" reach the brand search from the main box.

## Phase 7: AI estimates (built, 1.6.0)

- New module `js/ai.js` with one interface and two providers: Gemini (default) and Claude.
  Settings gets a provider choice, a key field for each, a Test key button and a Remove key
  button.
- Gemini: POST `https://generativelanguage.googleapis.com/v1beta/models/MODEL:generateContent`
  with the `x-goog-api-key` header and structured JSON output. Use `gemini-3.5-flash-lite`
  for text and `gemini-3.8-flash` for photos.
- Claude: POST `https://api.anthropic.com/v1/messages` with `x-api-key`, `anthropic-version`
  and `anthropic-dangerous-direct-browser-access: true`. Use `claude-haiku-5-5`.
- Keep model names in one constant. Check them and the request formats against current
  official docs before coding.
  - Checked in December 2026. Google now calls `generateContent` legacy but fully supported.
    Its JSON settings are `generationConfig.responseFormat.text`. Claude uses
    `anthropic-version: 2026-10-21` and `output_config.format`. Both allow browser requests.
  - The chosen provider is kept in the `keys` store, so it is per phone and not in backups.
- Call AI only for foods the library, basics and brand databases couldn't match confidently,
  sent together in one request. By itself, it is asked only about foods with nothing found, or
  only brands that lack some of the typed words. Other unsure foods get a button. Also offer "Estimate with AI" on any item. Never call it
  while the user is typing.
- Ask for a JSON list of foods: name, amount, servings, calories, protein, carbs, fat,
  confidence and a short assumption such as "assumes 2 tbsp dressing". Allow null. Treat the
  reply as untrusted: validate with the limits in `js/food.js`, render as text only, and flag
  calories far from 4P + 4C + 9F.
- Show results on the existing check screen, labeled "AI estimate" with the assumption. When
  confirmed, save to the library with what was typed as an alias, so the same meal never
  needs AI again.
- Give a clear message for: no key, bad key, daily limit reached, offline, timeout and
  unreadable reply. Never retry in a loop. When the limit is hit, everything else keeps
  working.
- By the Gemini key field, say that Google may use free-tier text and photos to improve its
  products.
- Keep the copy-and-paste AI flow as a fallback when there's no key.

## Phase 8: One live camera (not started)

- Replace Scan and Photo with one Camera button that opens a live view inside the app. Build
  on `js/scanner.js`.
- It looks for barcodes continuously, as it does now. When it finds one, look it up.
- A large shutter button captures the plate. Freeze the frame, offer Retake or Use photo plus
  an optional note ("cooked in butter"), then send it to the AI provider and show the check
  screen.
- Shrink photos to about 1024px on the long side as JPEG before sending. Send one frame per
  tap, never video. Don't store meal photos.
- Also offer "Choose a photo" and "Type the barcode number".
- With no AI key, barcodes still work and the shutter explains how to add a key.
- Stop the camera when the view closes or the app goes to the background.

## Phase 9: Faster logging (not started)

- On the Food tab, show recent foods as one-tap add buttons, with Undo in the toast.
- Add "Copy yesterday": list yesterday's foods and meals, all ticked, let the user untick
  some, then add them to the day being viewed. Keep meal grouping and never change yesterday.

## Phase 10: Progress photos (not started)

- From the "Progress photo taken" task, open a camera with the last photo as a faint overlay,
  an opacity slider, front/back switch and a timer. Saving checks off the task. Checking it
  off without a photo must still work.
- Add a simple gallery by day with side-by-side compare, and a delete option.
- Resize photos and store them as Blobs in their own store, loaded only when needed. Don't
  put them in `state`: `saveState` clears and rewrites whole stores.
- Photos never leave the phone except in a backup. Never send them to AI. Let the user choose
  whether an export includes photos, show the size, and include them in restore.

## Not building

Workout timer, weekly averages or charts, accounts, syncing, a server, a partner view, Apple Health, push notifications, App Store release.

## Tests

Automated tests for the day and reset logic at minimum: the cutoff time, daylight
saving changes, several unlogged days, resets, Day 75, and export/import round trips.
Keep this logic in its own module, separate from the screens.
