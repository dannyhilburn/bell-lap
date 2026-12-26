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

## What was stored where, before this work

| Data | Where | Notes |
|---|---|---|
| Setup inputs, method, meets | Firestore `athletes/{uid}`, fields `settings` and `updatedAt` | Saved on each build when signed in, loaded at sign-in |
| Name, email, photo | Firebase Authentication only | From Google sign-in. Never written to Firestore |
| Season, weeks, workouts | Nowhere | Regenerated from the inputs |
| Anything when signed out | Nowhere | A refresh lost it |

No security rules file was in the repo. The live rules can only be seen in the Firebase console.
