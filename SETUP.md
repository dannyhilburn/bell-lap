# Setup steps only you can do

Do steps 1 to 3 in order. Steps 4 and 5 are optional. Console labels can change, so look for the nearest match.

## 1. Publish the Firestore rules (before merging)

The live app keeps working under these rules. That was tested in the emulator.

1. Open <https://console.firebase.google.com> and click **bell-lap-a44c7**.
2. In the left menu open **Firestore Database**, then the **Rules** tab.
3. Copy the rules showing there into a file on your computer. That is your way back.
4. Replace everything in the editor with the contents of `firestore.rules` from this branch.
5. Click **Publish**.
6. Open the live app, sign in and press **Build my season**. "Settings saved" means it worked. If it fails, paste the old rules back and publish.

## 2. Merge the pull request

1. In the repo, open **Settings > Pages** and note which branch it publishes. It should be `main`.
2. Open the pull request, click **Merge pull request**, then **Confirm merge**.
3. Wait a minute or two, then refresh the live app.

## 3. Check it with your own account

1. On your phone, sign in with Google, build a season and mark a session done.
2. Open the app on a computer, sign in, and check that the tick is there.
3. Press **Sign out** and check that the ticks are gone from the screen.

The Google pop-up could not be tested against the emulator, so this step matters.

## 4. Optional: Microsoft sign-in

1. Open <https://entra.microsoft.com> and sign in. **Stop if it asks for a card or a paid plan.**
2. Go to **App registrations > New registration**. Name it `Bell Lap`.
3. Under supported account types, pick the option with **any organizational directory and personal Microsoft accounts**.
4. Under Redirect URI pick **Web** and enter `https://bell-lap-a44c7.firebaseapp.com/__/auth/handler`. Click **Register**.
5. Copy the **Application (client) ID**.
6. Go to **Certificates & secrets > New client secret**, click **Add**, and copy the **Value** now. Note when it expires.
7. In the Firebase console open **Authentication > Sign-in method > Add new provider > Microsoft**. Turn it on, paste the ID and secret, and click **Save**.
8. In `js/config.js` set `microsoftSignIn: true`, commit and merge.

School accounts may need their school's approval. Never put the secret in the repo.

## 5. Optional: Strava

Read the Strava part of `DECISIONS.md` first. You need a paid Strava subscription, and a new app starts with only you as a user.

**A. Create the Strava app**

1. Open <https://www.strava.com/settings/api>, read the terms and create an app.
2. Set **Website** to `https://dannyhilburn.github.io/bell-lap/` and **Authorization Callback Domain** to `dannyhilburn.github.io`.
3. Keep the page open. You need its **Client ID** and **Client Secret**.

**B. Create the server function**

1. Sign up at <https://dash.cloudflare.com> on the Free plan. No card is needed.
2. Open **Workers & Pages**, create a Worker from the "Hello World" starter, name it `bell-lap-strava`, and click **Deploy**.
3. Click **Edit code**, replace everything with `strava-worker/worker.js`, and click **Deploy**.
4. Open the Worker's **Settings > Variables and Secrets** and add:

   | Type | Name | Value |
   |---|---|---|
   | Text | `STRAVA_CLIENT_ID` | from Strava |
   | Secret | `STRAVA_CLIENT_SECRET` | from Strava |
   | Secret | `SESSION_KEY` | 40 or more random characters from a password manager |
   | Text | `ALLOWED_ORIGIN` | `https://dannyhilburn.github.io` |

5. Click **Deploy** and copy the Worker's address, which ends in `.workers.dev`.

**C. Turn it on**

1. In `js/config.js` set `strava: { enabled: true, clientId: 'your ID', functionUrl: 'https://your-worker-address' }`. The client ID is public. The secret never goes here.
2. Replace the plain "Connect with Strava" button with Strava's official button, and add their "Powered by Strava" mark. Check their brand guidelines for the current rules.
3. Commit, merge, and connect your own account to test.
4. To let up to 10 people connect, use the upgrade option on your Strava API settings page.

Strava plans to change its API address by June 2027. When it does, add a Text variable named `STRAVA_API` with the new address.

## Running the tests

Needs Node 22 and Java 21 or newer.

```
npm install
npx playwright install chromium
npm run test:all
```
