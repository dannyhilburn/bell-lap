# Bell Lap architecture

Bell Lap is a static site. GitHub Pages serves the files exactly as they are in the repo. There is no build step. `package.json` exists only for tests.

## How a plan is made

Everything below lives in the main script in `index.html`.

1. **Setup form to state.** `build()` reads the form into `S` (inputs) and `PLAN` (results). Nothing is random, so the same inputs always give the same plan.
2. **Fitness.** `vdot()` turns the seed race into a VDOT. `seasonGain()` and `gainCurve()` project it upward on an S-curve, one value per week.
3. **Phases.** `phasesFor()` allocates taper, then specific, then support, and base takes what is left. Labels depend on the training method.
4. **Volume.** `volumeCurve()` ramps weekly miles to the ceiling, with a down week every fourth week and a taper.
5. **Sessions.** `sessionsFor()` picks workouts by method, phase and event. `progressSets()` grows them week to week. `capToTime()` trims reps to fit a time limit.
6. **Days.** `buildWeek(i)` places sessions, race, easy days and long run on Mon to Sun and shares out the miles. It runs on demand and is not stored.
7. **Easy pace.** `hrModel()` sets an easy band from heart rate. Without heart rate, easy pace is 70% of VDOT.
8. **Screens.** `renderSeason()`, `openWeek()`, `openWorkout()` and `go()` draw the five tabs.

Endurance Mode has its own planner, `buildEndurance()` in `js/endurance.js`. It uses the same pace engine and fills the same `PLAN` shape, with every week's days laid out up front.

## Files

| File | Job |
|---|---|
| `index.html` | Look, screens, Standard plans, sign-in and Firestore sync |
| `js/config.js` | Feature flags. Public, never holds a secret |
| `js/progress-data.js` | Shape of saved progress, cleaning and merging. No page code |
| `js/season.js` | Browser storage, dates, check-off, progress, Today card |
| `js/goals.js` | Goal times and how they compare with the plan. Never changes a workout |
| `js/export.js` | Print, calendar file, backup and restore, week as text |
| `js/endurance.js` | Endurance Mode |
| `js/strava.js` | Strava connect and matching. Idle while its flag is off |
| `strava-worker/worker.js` | Server function for Strava. Not deployed |
| `firestore.rules`, `firebase.json` | Security rules and emulator settings |
| `js/variety.js` | Splits each Standard hard session a new way each week, after the method has set its pace and amount |
| `fonts/` | Barlow typeface and its license |
| `guide.html`, `guide/` | User guide |

## What is stored where

| Data | Where |
|---|---|
| Setup inputs, meets or races, check-offs | Browser `localStorage`, key `bellLap.v1.anon`, or `bellLap.v1.<uid>` when signed in |
| The same, when signed in | Firestore `athletes/{uid}`: `settings`, `settingsT`, `others`, `checks`, `updatedAt` |
| Name, email, photo | Firebase Authentication only |
| Strava connection | Browser only, as text encrypted by the server function |
| Season, weeks, workouts | Nowhere. Rebuilt from the inputs |

The browser copy always comes first. Sync reads the cloud copy, merges by latest action for each date, and writes back in one transaction. If sync fails, ticks stay in the browser and are sent later.

## Before this work

Only `settings` and `updatedAt` were stored, on each build while signed in. A refresh lost everything when signed out. No rules file was in the repo, so the live rules can only be seen in the Firebase console.

## Tests

`npm test` covers plans, features and pages in a real browser. `npm run test:cloud` runs the rules and sync tests in the Firebase emulator. `tests/golden/` holds the Standard plans captured before any feature work.
