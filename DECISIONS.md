# Decisions

Choices made while building, each the simplest one that can be undone.

## Training logic that looks wrong (not changed)

Standard mode's plans are exactly as they were, apart from the fixed item. The rest need a decision from Dan. Item 2 matters most.

1. **Fixed at Dan's request: a 5K XC time was read as an 8000 m time.** The race list had one option labelled "5K XC / 8000m" that used 8000 m. A 19:00 5K gave a VDOT of 94.7 instead of 52.9, so every pace was far too fast. There are now two options, "5000m / 5K XC" and "8000m / 8K XC". Anyone who saved a 5K under the old option must pick 5000m and rebuild.
2. **A Monday start with a Saturday championship adds a week after the championship.** The championship then falls in the first taper week at about 75% of peak miles, not the 55% the app describes. Week count is rounded where it should be rounded down.
3. **"Train through" meets do not replace a workout.** The app says one is removed. In a normal Daniels week with a C meet, both workouts stay.
4. **Meets are always drawn on Saturday.** The calendar, print view and Today card use the real date and swap the two days. The plan is unchanged.
5. **Two meets in one week:** only the first appears. Meets outside the season are dropped without a message.
6. **The second event changes nothing** except a line of text, though the form says it rebalances the plan.
7. **A locked method stays selected** if miles or days drop below its minimum after it was picked.
8. **The default start date uses UTC,** so on a US evening it shows tomorrow.

## Check-off and saving

- **Ticks belong to a calendar date.** Rebuilding after a new race time keeps them. Endurance Mode ticks are kept apart from Standard ones.
- **Progress is sessions done out of sessions planned.** One tick covers a whole day, including a double-threshold day.
- **The plan is not stored.** Setup inputs are, and the same inputs always rebuild the same plan. It keeps stored data small.
- **After a refresh the app still opens on Setup,** now with the Today card and the saved season loaded.
- **Meet names are escaped** before display, because a restored backup could otherwise run code in the page.

## Export and share

- **PDF uses the browser's own print dialog.** No PDF library to load.
- **Calendar events are all-day.** The app does not know practice times.
- **Restore replaces, after a confirmation, with an Undo.**
- **No public share links.** They would put athletes' data at a web address. The PDF, files and week text do the job.

## Firebase

- **Same document as before,** `athletes/{uid}`, with three new fields: `settingsT`, `others`, `checks`. The version live today can still read and write it.
- **At sign-in the account's season stays in use.** A different signed-out season is set aside with a Switch button. Up to five are kept. A tick on either side stays a tick.
- **Between devices, the latest action on each date wins.**
- **If the live rules refuse the new fields,** Setup inputs still save the way they do today and ticks stay in the browser.
- **Signing out clears that athlete's data** from the browser once it is synced, because school computers are shared.
- **Never stored in Firestore:** name, email, photo. The rules reject any unlisted field.
- **Microsoft sign-in** is behind `microsoftSignIn`, off.
- **Apple sign-in is left out.** It needs Apple Developer Program membership, US$99 a year. Firebase says only members can set it up. The price is from general knowledge, since Apple's page would not load, so check it at developer.apple.com/programs.

## Strava

- **Matching rule:** runs on the same date must add up to at least half the planned miles. A race counts with any run. A day you un-ticked stays un-ticked. A workout done a day late is not matched.
- **Nothing from Strava is stored except the tick.** The server function returns only dates and distances. Strava limits caching to seven days and requires that data be shown only to the athlete it belongs to.
- **Tokens are encrypted by the function and kept in the athlete's browser.** That avoids a database of tokens.

| Host | Free allowance | Card needed | Verdict |
|---|---|---|---|
| **Cloudflare Workers** | 100,000 requests a day, 10 ms CPU each | No | **Chosen.** Stops at the limit, one file to paste |
| Vercel Hobby | 1M function calls a month | No | Personal, non-commercial use only |
| Netlify Free | 300 credits a month, shared with deploys | No | All sites pause when credits run out |
| Deno Deploy | 1M requests a month | For full limits | One source says it closes in April 2027 |
| Firebase Functions | None on Spark | Yes | **Requires the paid Blaze plan** |

**Strava's own limits decide whether this is worth turning on.** Since June 2026 a developer on the standard tier needs a paid Strava subscription. A new app can connect only its owner, then 10 athletes after a self-service upgrade. More than that needs review. That suits a family, not a team.

Sources, read 26 Dec 2026: [Firebase plans](https://firebase.google.com/docs/projects/billing/firebase-pricing-plans), [Cloudflare limits](https://developers.cloudflare.com/workers/platform/limits/), [free tier comparison](https://flaviocopes.com/hosting-free-tiers/), [Strava program update](https://communityhub.strava.com/insider-journal-9/an-update-to-our-developer-program-13428), [Strava rate limits](https://developers.strava.com/docs/rate-limits/), [Strava API policy](https://www.strava.com/legal/api_policy), [Strava sign-in](https://developers.strava.com/docs/authentication/), [Firebase Apple sign-in](https://firebase.google.com/docs/auth/web/apple).

## Added on Dan's follow-up

- **Endurance Mode, 10K to 50 mile.** A separate planner in `js/endurance.js`. "How it works" section 8 lists its rules. The long-run caps, back-to-back split and ultra time estimate are judgment calls to review.
- **It assumes no fitness gain.** Standard mode projects improvement. For adults the plan holds today's fitness until a new race is entered.
- **Marathon predictions from a shorter race are slowed 5%.** One study found the usual formula 10 minutes too fast for the median recreational runner.
- **Endurance Mode is labelled for adults.** Marathon and ultra plans are not aimed at high school runners.
- **Goals in Standard mode compare, they do not steer.** A goal is checked against today's fitness and the plan's projection. Within 2% of the projection counts as a stretch. Workouts and paces ignore it, so an ambitious goal cannot make training too hard.
- **Plain words on every training screen.** Coaching shorthand such as "E", "CV", "VO₂max" and "VDOT" is spelled out, and small text is larger. Coaching terms stay in How it works. The original plan files changed in wording only: `tests/golden/numbers.json` holds the original dates, miles, reps, paces and rests, and every plan still matches it.
- **Easy pace now respects a typed threshold pace.** Before, easy came only from the race time and heart rate, so a slower typed threshold left easy pace too fast. Now easy slows by the same percentage. A faster typed threshold never speeds easy up.
- **Steady pace is no longer typed in.** Only the Norwegian and Double Threshold methods use it. It follows threshold, and its card shows only for those methods. Fast steady sits between threshold and hard interval, and shows only for Lydiard and Tinman.
- **The easy card shows the middle of the range,** with the range under it. It used to show the fast end. Cool-down jogs show the middle too.
- **New look, December 2026.** The dark purple theme with neon colors, boxed cards, tiny capital labels and system fonts read as AI-made. It is now white with flat school purple, ruled rows and the Barlow typeface, which is stored in `fonts/` so no visitor data goes to a font service. Barlow is free under the SIL Open Font License.
- **Effort and phase colors run light to dark:** the darker, the harder. Red-orange is kept for races and race pace, green for done. This replaces six unrelated bright colors.
- **One light theme.** There is no dark version. It is easier to read outdoors.
- **Workout variety, Standard mode only.** `js/variety.js` splits each hard session a different way each week: reps of another length, a ladder, or one nonstop run. The method still sets the purpose, pace, amount and day. Fast running stays within 10% under and 8% over, weekly miles are identical, and rest scales with rep length. The split choices are judgment calls to review.
- **Variety reaches seasons already in progress.** Plans are rebuilt from Setup each time, so past weeks show the new splits too. Check-offs are stored by date and stay.
- **Easy heart rate is the first heart rate question** and works on its own. Before, it was ignored unless threshold heart rate was also entered. Alone, it shows a limit on easy days and does not change any pace.
- **Race comparisons beside typed paces.** Threshold is described as between 10K and half marathon race pace, hard interval as 3200 to 5K, speed as mile.
- **Small extras:** Today card, share a week as text, home screen icon, user guide.
- **No offline mode.** It needs a service worker, which can leave people on an old version.

Sources: [Vickers and Vertosick 2016](https://pmc.ncbi.nlm.nih.gov/articles/PMC5000509), [single-run injury study 2025](https://pmc.ncbi.nlm.nih.gov/articles/PMC12421110), [taper review 2023](https://pmc.ncbi.nlm.nih.gov/articles/PMC10171681/).
