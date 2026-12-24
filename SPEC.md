# 75 Hard + Macro Tracker: Build Spec

A free, installable web app (PWA) for iPhone that puts a 75 Hard checklist and a
calorie/protein tracker in one place. Two people will use it, each on their own
phone with their own private data.

## Ground rules

- Plain HTML, CSS and JavaScript (ES modules). No framework and no build step.
- No accounts, backend, analytics or syncing between users.
- All personal data stays on the phone, in IndexedDB. Never commit personal data.
- Hosted as static files on GitHub Pages from a public repo. The site lives under
  a subpath (`/75-hard/`), so use relative paths everywhere, including the manifest
  and service worker.
- Must work offline once installed. Food search is the only online feature.
- Build one phase at a time. Stop at the end of each phase so it can be tested on
  a real iPhone before starting the next.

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

- A Food tab: calories and protein are always visible. Carbs and fat are optional,
  and their daily totals are collapsed. Today shows a one-line total that opens it.
- Each person sets their own daily calorie and protein targets. New targets apply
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

## Phase 3: Workouts

- A Workouts tab with a simple log: type, minutes, indoors or outdoors, notes.
- Sets, reps and weight for each exercise, showing what was lifted last time.
- Saved routines that can be reused.
- A 45-minute timer that stays correct after the phone locks. It cannot alert while locked.
- Details to be planned before building.

## Phase 4: Progress photos

- Store progress photos in the app (resized, kept on the phone, included in export).

## Phase 5: Food search

- Start with Open Food Facts, which needs no API key.
- Search only when the user submits, not on every keystroke.
- Pick a result, set the serving size, and review the numbers before saving.
- Missing nutrition values show as blank, never as 0.
- If offline or the search fails, fall back to manual entry without losing input.
- USDA FoodData Central is a possible second source. It needs an API key, and a key
  in a public static site is visible to everyone, so never commit one. If added,
  each user pastes their own key in Settings and it stays on their phone.

## Later, only if wanted after real use

- Barcode scanning
- Weekly summary and charts

## Not building

Accounts, syncing, a partner view, Apple Health, push notifications, App Store release.

## Tests

Automated tests for the day and reset logic at minimum: the cutoff time, daylight
saving changes, several unlogged days, resets, Day 75, and export/import round trips.
Keep this logic in its own module, separate from the screens.
