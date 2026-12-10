# Deslop report: Me screen (v252), 10 Dec 2026

Audited in Agent at 375 px with demo data. Nothing changed yet.

## Screen decisions (worst first)
1. [visual] Me: **Edit card is the biggest, reddest button on the screen.** People rarely edit their card, so it shouldn't be the main action. → Make it a small text link on the line under the card.
2. [visual] Me: **"Add photo" and "Edit card" are two links for the same card.** → Merge them into one: "Edit card".
3. [copy] Me: **The name shows twice** (page title and ID card), and so does the workout count ("45 workouts" on the card, "45 workouts logged" under it). → Drop the "Profile" label above the name and the duplicate count. Keep BMI.
4. [visual] Measurements card: **an empty card on every visit** ("No measurements yet." plus two equal red links). It's a mild nag for people who don't measure. → When empty, show one quiet row: "Measurements and photos ›".
5. [screen] History tab: **its "Training days" heat map now repeats the new calendar.** → Remove the heat map. The workout list and monthly reports stay.

## Small things
6. [copy] Streak card: the "This month ›" link opens a calendar. → Rename it "Calendar ›".
7. [visual] Calendar sheet: "your streak" and "days trained" are lowercase labels, while the rest of the app uses uppercase labels. → Make them match the app's label style.
8. [visual] Red text links stack up down the page (Add photo, All weight entries, Add measurements, Progress photos). After fixes 2 and 4 there are only two left, which is fine.

## Checked and fine
Spacing on the 4/8 scale, card corners, contrast in all four themes, 320 px with large text, empty account, one main colour per theme, no gradients, emoji or purple.

## Question
- On #3: keep your name as the page title, or let the ID card be the top of the page with no title? I'd keep the name. It's the quickest way to see which account you're signed into.
