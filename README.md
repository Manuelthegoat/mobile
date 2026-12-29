# Fitcheck for iPhone and Android

Expo (React Native) app with a Supabase backend: accounts, database, photo storage and every game rule.

## 1. Create the backend

1. Make a new, empty project at [supabase.com](https://supabase.com/dashboard).
2. Open **SQL Editor**, paste all of `supabase/migrations/20261227000000_fitcheck.sql` and run it once. Then do the same with `supabase/migrations/20261228000000_irl.sql`. If the first one is already in place, run only the second: it adds to what you have and deletes nothing. Then run `supabase/migrations/20261229000000_verified.sql` and `supabase/migrations/20261230000000_admin.sql`, in that order. Both only add.
3. Optional: do the same with `supabase/seed.sql` for a sample community of 10 labelled accounts, so the app isn't empty. To remove them and everything they made, run `delete from auth.users where email like '%@sample.invalid';` in the SQL Editor.

If you use the Supabase CLI, `npx supabase init`, `npx supabase link` and `npx supabase db push` do step 2 for you.

## 2. Connect the app

Copy `.env.example` to `.env` and fill in the project URL and **publishable** key from the project's **Connect** button. Never put a secret key in the app.

## 3. Run it on your phone

    npm install
    npm start

Install **Expo Go** from the App Store or Play Store, then scan the code in the terminal. The phone and computer need to be on the same Wi-Fi. Expo Go supports one Expo SDK version at a time (this app uses SDK 58); if it says the version doesn't match, make a development build with `npx expo run:android` or EAS.

## 4. Email codes

New accounts confirm their email, and password resets use a code typed into the app. Both need the templates below, because the app expects a code and not a link.

1. Connect your own email sender under **Authentication > Emails > SMTP Settings**. Free projects created on or after June 3, 2026 can't edit templates until you do this. Supabase's built-in sender is only meant for testing anyway.
2. In **Authentication > Email Templates**, set each subject and replace the whole body with the contents of the file:

| Template | Subject | Body |
| --- | --- | --- |
| Confirm signup | `{{ .Token }} is your Fitcheck code` | `supabase/templates/confirm-signup.html` |
| Reset password | `{{ .Token }} is your Fitcheck reset code` | `supabase/templates/reset-password.html` |

The emails have no link on purpose: some email scanners open links and use up the code before the person sees it.

To test without email, turn off **Confirm email** under **Authentication > Sign In / Providers**. Password resets still need the steps above.

## 5. Fitcheck IRL and the team desk

Join in the app first, then make yourself the owner in the SQL Editor, with your own username:

    insert into public.team select id, 'owner' from public.profiles where username = 'your_username';

**Team desk** then appears on your **You** tab. From there you add scouts and editors, so this is the only time you need SQL.

| Role | Can do |
| --- | --- |
| Scout | Add up to 50 photos at a time, see only their own, send people their photo code |
| Editor | All of that, plus run events, choose photos, make the Fitcheck pick, choose Fit of the Day, handle reports, verify accounts |
| Owner | All of that, plus change the team |

An event goes: draft, listed, voting, finished.

1. Create the event and list it. Guests can say they're going, and check in with the door code on the night.
2. Scouts add photos. Each one needs a tick for "they said yes" and "18 or older", or it can't be sent.
3. Editors approve photos and open voting for 24, 48 or 72 hours.
4. When time runs out, an editor confirms the results. Winners get points, badges and a passport stamp.

How it stays fair: one final vote per award, hidden names and a different photo order on the ballot, and sealed counts. Editors and owners can see the count, so they can't vote. Nobody can vote for themselves or for a photo they took.

How consent works: permission is stored apart from the photo, with brand use as its own question. A scout can say who is in a photo, but the name only shows once that person agrees. Anyone photographed can take the photo down from the app or with their code, without an account. That removes the votes and deletes the file. Copies already held by the network can take up to an hour to clear. What scouts tick is their word, so train them, and get local legal advice on photographing people at events.

## 6. Verified accounts

Anyone can ask from **Edit profile > Get verified**. They get a code, put it in the bio of an account or website they already run, and send the link. An editor opens the link in **Team desk > Verify**, checks that the code is there and that the account matches the person, then says yes or no.

The code only proves they control that page. Whether the page itself is the real one is the editor's call: look at its age, followers and posts. No identity documents are collected. Changing a display name removes the tick until it's checked again.

## 7. The admin site and phone notifications

The admin site is in `../admin` and has its own README. Owners and editors log in with their Fitcheck account.

Notifications always reach **Activity** in the app. To reach phones too:

1. Make a free account at [expo.dev](https://expo.dev), then run `npx eas-cli@latest init` here. It adds a project ID to `app.json`, which the app needs to get a phone's address.
2. iPhone: join the Apple Developer Program. EAS sets up the push key during the first `npx eas-cli@latest build -p ios`.
3. Android: make a Firebase project, add `google-services.json`, and upload the FCM V1 key, as [Expo's guide](https://docs.expo.dev/push-notifications/push-notifications-setup/) describes.
4. Install that build on a phone and turn notifications on in **Edit profile**. Expo Go can't receive them, so the button is hidden there.

The database sends them itself, once a minute, through the `pg_net` and `pg_cron` extensions the migration turns on. It sends up to 600 a minute. Don't turn on "enhanced push security" in Expo, because these requests carry no access token.

## Try it with no Supabase account

    node supabase/tests/fake-supabase.mjs

This runs the real database code in memory. Set `OWNER=some_username` before it to make that person the team owner when they join. Set `EXPO_PUBLIC_SUPABASE_URL=http://localhost:54399` (on a phone, use your computer's Wi-Fi address) and any text as the key. Data disappears when it stops.

## Photos on the sign-in screen

`assets/looks/` holds three CC0 photos from StockSnap: [1](https://stocksnap.io/photo/people-man-Q8Z3OWJ9TK), [2](https://stocksnap.io/photo/woman-model-YIRJON82L8), [3](https://stocksnap.io/photo/people-man-FHQXYGYJJJ). CC0 covers the photographer's copyright, not the consent of the people pictured, so swap in your own photos before launch. Keep the same file names and a 3:4 shape.

## Layout

| Where | What |
| --- | --- |
| `src/app/` | One file per screen (Expo Router) |
| `src/ui.tsx`, `src/profile.tsx`, `src/irl.tsx` | Shared interface: battles, cards, buttons, profile, events |
| `src/app/desk/` | The team desk |
| `src/lib/shared.js` | Points, Style Score, badges, briefs, themes shown in the app |
| `src/lib/fitart.js` | Draws outfits |
| `supabase/migrations/` | Tables, security and game rules |
| `supabase/tests/` | Database tests: `npm test` |

Points, badges, awards, themes and styles exist in both `shared.js` and the migration. Change both; the tests check that the badges, daily briefs, and win, loss, fit and brief points match.

## Security model

Every table is locked. The app can only call the functions listed at the end of each migration, and each one checks who is calling. That is what keeps vote counts sealed and stops anyone paying themselves points. Photos sit in a public bucket, so anyone with a photo's address can open it.

## Before the app stores

- Privacy policy, terms, an age rule and a support contact. Both stores ask for these.
- Someone has to check **Team desk > Reports** every day.
- Change `com.fitcheck.app` in `app.json` to an ID you own. It can't be changed after release.
- Build and submit with `npx eas-cli@latest build` and `submit` (needs Apple and Google developer accounts).
- Not built yet: notifications for likes, comments and challenges (only messages sent from the admin site reach phones), direct messages, stories, wardrobe, AI stylist, marketplace, community groups, nearby feed, creator analytics, payments.
