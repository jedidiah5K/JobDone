# Lift Card (Joe Chen) vs Job's Done

Checked 7 Dec 2026. Sources: App Store id6449883528, liftcard.app, TikTok @joechenn (video 7656170763027762445).

## Facts
- iOS app live since July 2023, version 4.0.3 (1 Dec 2026), 4.6★ from 1,182 ratings, needs iOS 18.
- Claims 150,000+ lifters. Android "coming January 2027" (same month as our store launch).
- TikTok: 24 videos, about 2.9M views. Hits: 985k (Jan 2026), 765k (Jul 2023), 623k (Jun 2026), all founder-to-camera plus screen recording.
  Six posts since 24 Nov 2026 got only 520–2,500 views each.
- Money: Lift Card Plus $4.99/mo or $49.99/yr (AI food logging, nutrition insights, training reviews, muscle recovery).
  Programs shop: $4.99 each (PPL 3/6 day, Upper/Lower, 5x5, Bodyweight, Lean Physique, Autoregulated Hypertrophy).
- Privacy label: data linked to you used for third-party advertising (name, device ID, usage, ad data), even though his videos say "I don't sell your data".

## Where he beats us
1. Native app: Apple Watch app, Apple Health saving, Lock Screen and Dynamic Island live workout, native notifications.
2. Audience and network effect: users already there for friends and partner matching.
3. Discover: matches strangers by training style and schedule (swipe cards with photos).
4. Richer posts: photo and video posts, status and discussion posts, progress photo gallery, drawings of each exercise, share to Instagram Story and iMessage.
5. Already earning: subscription plus a programs shop.
6. Small things: track without an account, one-tap gym check-in, graphs (e1RM, volume, time, reps, sets, by equipment, left/right), browsable routine library with "save a copy", barcode food tracking (on our never list).
7. Updates every 1–3 weeks; reviewers name Joe for listening.

## Where we're ahead
- No ads or ad tracking.
- Live training with friends: parties, spot me, rest countdowns, team cards.
- Lifting tools: plate loader, rest-pause and cluster sets, deload weeks, Pick muscles, Strava export.
- Four themes and theme-specific share cards (his app is one dark look).
- Game layer: XP, tiers, stamps, seasons, gym vs gym.
- His release notes keep fixing serious bugs: workouts finishing at random, Watch sync, lost notes, wrong old kg weights.
- Works on Android today as a web app.

## Worth taking
1. Founder-to-camera TikTok in his format, with our own hook.
2. Tracking without an account.
3. Partner matching once we have enough users.
4. Apple Watch app after the move to Capacitor.

## Built in v239 (7 Dec)
- Gym check-in: + → Gym check-in. Counts the day for the week, streak, badges and friends. Doesn't move the rotation. Undo in the toast. Tags your gym if you're at one.
- Reps and Sets graphs on every exercise, next to e1RM, Top set and Volume.

## Already had (no work needed)
- Warning before finishing with unticked sets; edit a finished workout's length; sound on/off in the workout menu;
  share links that add a copy of a split; per-exercise left/right and per-gym graphs; monthly report; photo stories with a caption.

## Next, each needs Job's yes
1. Text posts and questions in the feed (small SQL: allow a 'text' kind in jobdone_posts, 280 characters, friends only).
   Better than his: a post can attach your last set of a lift, so "form check?" or "is this a PR?" shows the numbers.
2. Copy a friend's split (SQL: a "Let friends copy my splits" switch, off by default, plus one read function).
   Better than his: "Train it with them" starts a party on that split.
3. Gym partner matching (SQL, opt-in, off by default). Only people at your own gym, matched by the hours you usually train
   (from workout start times) and the splits you run. No photos, no strangers' cards, 18+ only, report and block from day one.
4. Track without an account (no SQL, touches sign-up). Use the app on the phone only, then "Save your progress" after the first
   workout moves everything into a new account. Risk: data is lost if the phone is wiped before then, so the nudge must be clear.
5. After Capacitor: Apple Watch, Lock Screen rest timer, native notifications.
6. Parked by Job: exercise pictures; paid tier and program shop wait for the store release.
