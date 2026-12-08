# Job's Done: notes for Claude Code

Job is the owner (GitHub jedidiah5K), lives in UTC+8, uses Windows, tests on an iPhone.

## What the app is
Job's Done is an iPhone-first workout tracker website that installs to the Home Screen (a PWA). Vanilla JS, no framework. Splits, two-tap set logging, last-session comparisons, PRs, plate loader, rest timer, body weight, steps, progress charts, recap share cards, four themes. Friends use it as an "early beta" (never say "soft launch"). User-facing name is "Job's Done" with the apostrophe; repo, Vercel and Supabase names stay "JobDone"/"jobdone".

## Repo layout (branch main)
| Path | What |
|---|---|
| app.js, styles.css | The whole app (~380 KB JS) |
| web-src/ | Website shell (index-shell.html), sw.js offline worker, manifest, icons, fonts, vendored supabase-js 2.45.4, privacy/terms/about/404 pages |
| web/ | Built output that Vercel serves as-is. Don't hand-edit except web/config.js |
| web/config.js | Supabase URL + anon key (public by design; never overwritten by the build) |
| build.py | Rebuilds web/ from source, injects CSP script hashes |
| schema.sql | Tables + row-level security |
| supabase/functions/ | Edge functions: signup, delete-account, steps, rest-push |
| themes-art/ | Wallpaper sources |
| shell.html | Shell for the old single-file Claude artifact build |

## Build and run
```
npm i esbuild@0.23.1
$env:JOBDONE_ESBUILD = "$PWD\node_modules\@esbuild\win32-x64\esbuild.exe"
python build.py
cd web; python -m http.server 8000      # open http://localhost:8000
```
Always build with esbuild set: web/index.html is minified, and building without it makes a huge diff. Bump the service worker version in web-src/sw.js when shipping so phones pick up the update.

## Hosting
- Vercel project jobdone, live at https://jobdone-peach.vercel.app, auto-deploys on every push to main. Root vercel.json serves web/ and sets security headers. Vercel tools only work without a teamId.
- Supabase project jobdone (ref xvyibgnjibzopwtxajin, Singapore, free plan). Main table jobdone_docs (RLS "Own data only"), plus jobdone_sync_keys, jobdone_feedback, jobdone_push_subs, jobdone_rest_alerts, jobdone_private (service-role only), jobdone_backups (daily, 14 days kept). pg_cron runs rest pushes every 5 s. Job's other Supabase project "JobDone" (xgmwqpasogwlvtjaapwo) is unused; ignore it.
- Never put secrets (service-role key, VAPID private key, cron key) in the repo. The anon key in config.js is fine.
- Pushing to main is a live change. Work on a branch and ask Job before merging.

## Standing rules from Job
- Nothing paid until the store release (1 Jan 2027), except the Apple ($99/yr) and Google Play ($25) developer accounts, approved by Job 14 Nov 2026. After release Job will pay for essential services (security and the usual production stack); suggest them then. Launch plan: docs/launch-plan.md.
- Job wants the simplest setup and hates multi-step chores. Do things for them; ask before installing tools.
- Job changes direction often: always show screenshots of UI changes before calling them done (Playwright works). When Job sends a design for one theme, change ONLY that theme.
- Copy: plain and human. No AI-sounding writing (stock words, "not X but Y", forced lists of three, filler). Don't make copy about Job; new users get generic wording.
- Never: calorie or protein tracking; plateau alerts or advice telling Job to change weight/reps; exercise pictures (keep muscle map, steps, equipment rules, rep range); anything that pauses music (sounds mix over music and follow the silent switch); a welcome screen; the demo account; Google sign-in or email codes; lime green; nagging about measurements/photos.
- Sign-in is email + password only, stays signed in. No custom SMTP, so password-reset emails don't send.
- Haptics and Dynamic Island aren't possible from a website on iOS. No native app planned.
- Before shipping anything that touches user data, check the security basics: HTTPS/HSTS, RLS, rate limits, no user enumeration, input size limits, security headers, backups, privacy page kept current.

## Users and defaults
- New accounts: count the bar (20 kg), 2:00 rest, per-exercise rest via the workout's ⋯ menu, "Steps from Apple Health".
- Job's own account (legacy, profile.owner): plates only (no bar), 5:00 rest, QWatch step sync, feedback inbox, owner-only Skyline blazer icon.
- Onboarding (v158, Job 12 Nov): runs before any account exists. 12 steps: opener "Stop guessing what to do at the gym" (with "I already have an account"), About you, days, experience, where you train (gym/home/dumbbells/bodyweight/travel/HIIT, v167), what gets in the way, How you train, Building your plan → plan, theme, sounds, what you get (slides), Save your plan (account, last). Answers wait in localStorage jd-ob, then go into the new account; Home Screen guide shows right after. v242 (Job, 8 Dec, from an onboarding reel): gender first, then name/units, main goal and why, then the rest; one-tap questions move on by themselves. The account step has "Not now, keep it on this phone": the log lives under localStorage jobdone.v1:guest (jd-guest flag), Friends and Me show "Make a free account", and making one moves the log in (guestMove). Calm dark style. Phones that had an account before open on sign-in instead.

## Design
Four themes, same layout and identical heights across all of them, uppercase labels:
- Agent (default, listed first; key mono): obsidian wallpaper, red glow at top, sniper-scope day dots, Bond-style lines. No suit-and-tie art, no laser/gun barrel/blinds/casino/silk.
- Summit (key cliffs): whole-screen sky that follows the clock (day/dusk/night), ridges with pines, rock day dots; labels have no chip.
- Boulder (key climb): the classic pre-v7 look Job loves. Cream panels, boxed kg/reps cells, purple rope, chalk wall. (Since v133 every theme has the same flat tab bar and the same big + in its own colour; no floating bar.) Don't iOS-ify it.
- Skyline (key spidey): night city, uniform yet asymmetrical, taller on the right, every third building lit, one web line, cobwebs at bottom corners only, no Spider-Man figure, all split colours red.

Signed-out screens always use Agent. Detailed, not busy. Keep the solid status bar at the top (a translucent one triggers an iOS 26 Home Screen bug).
Share cards and finish pages differ per theme (drawShare/drawBam in app.js) but are all the same size; Post 1080x1350, Story 1080x1920. "That's like…" volume lines are theme-voiced and short (HEAVY in app.js).
App icon: flat black, white shirt and tie, gold ribbon and medal with a check. A new icon needs the Home Screen app removed and re-added.

## Training content
- Presets are built only from Job's foundation lifts: Chest Fly (machine = pec dec), Incline Press (machine default, Smith via swap), Lat Pulldown, Wide-Grip Row (+ Close-Grip Row on back days), Shoulder Press, Lateral Raise, Preacher Curl, Tricep Pushdown, Overhead Tricep, Leg Extension, Leg Curl, Leg Press (no squats), Adductor/Abductor, SLDL, Calf Raise. Reuse existing exercises with an equipment default instead of adding duplicates.
- 10+ preset plans (PPL, UL, Full body A/B, Anterior/Posterior, Torso/Limbs, PHUL, PPL+UL, Arnold, Bro). Splits share by link.
- Rotation: next up is the split after the last one done; saving the rotation restarts it from the first split.
- Plate loader opens first on every kg box (machines too), with a Dial/keypad switch.
- After the last set of each lift, the "Exercise done" pop-up adds a theme-voiced wipe-down line (4 s, tap to close; v178: one pop-up or toast at a time, cleared on page change, toasts max 4 s unless Undo).

## Game layer (v162–v165, Job 13 Nov)
GAME_ON in app.js turns it all off (Job plans to drop it from the App Store build). XP/tiers/stamps/lift cards/golden set/seasons are computed on the phone; friend features ride on jobdone_cards.stat.g and stat.lv (train together); gym board, gym vs gym and crews use supabase/gym_game.sql. No purple anywhere in game UI (Boulder uses gold via --gm-acc).

## Steps
QWatch Pro (not Apple Watch) → Apple Health → "JobDone Steps" Shortcut (daily 9:30 PM, last 3 days) → edge function steps with a per-user sync key (Me → Steps from QWatch). Working.

## Open work (as of 25 Oct 2026)
- Daily workout reminders are live (Me → Daily workout reminder; jobdone-remind cron + rest-push). Branch claude/project-thread-nxnuq7 is a stale copy; ignore it.
- Reports inbox (supabase/reports.sql): live (functions confirmed in the database 14 Nov).
- Today tidied (v179) and milestone moments added (v177).
- Job's optional free to-dos: GitHub Dependabot/secret scanning, UptimeRobot, Vercel Web Analytics, Cloudflare Turnstile.
- Files only in the online Claude project (not in GitHub): build prompt, May–Oct workout log CSV, jobdone-backup.json, screenshots, notes/feature-ideas.md, private personal/ seed folder.

## Working with Job
- Job reads replies on their phone, so keep them short and lead with the result.
- When unsure which of two readings Job means, start on the likelier one and say which you picked.
