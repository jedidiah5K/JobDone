# Exercise library plan and pop-up break test (11 Dec 2026)

Nothing changed yet. This is the plan to approve first.

## Where the library stands

137 lifts in 13 muscle groups:

| Group | Lifts | Group | Lifts |
|---|---|---|---|
| Back | 23 | Abs | 15 |
| Chest | 18 | Triceps | 11 |
| Quads | 17 | Biceps | 10 |
| Shoulders | 16 | Hamstrings | 8 |
| Glutes | 6 | Calves | 6 |
| Forearms | 4 | Adductors | 2 |
| Other | 1 (Burpee) | | |

## What's messy (fix before adding)

1. **The same lift appears under several names.** The app already lets you switch equipment on any lift, but the list still has separate entries for some of them:
   - Pec Deck = Chest Fly on a machine
   - Dumbbell Lateral Raise and Machine Lateral Raise = Lateral Raise
   - Rope Pushdown = Tricep Pushdown with the rope attachment
   - Smith Squat = Back Squat on a Smith
   - Smith Bench Press = Bench Press on a Smith
   - Reverse Pec Deck = Rear Delt Fly
   - Standing Calf Raise = Calf Raise

   **Fix:** hide these from the picker, the way Single-Arm Pulldown is hidden already. Searching "pec deck" still finds Chest Fly. Old logs keep their names and history, and nothing gets renamed.
2. **Some lifts sit in the wrong group.**
   - Shrug is under Back.
   - Deadlift, Rack Pull, Back Extension and Good Morning are split between Back and Hamstrings.
   - Burpee is alone under "Other", and Mountain Climber is under Abs.

   **Fix:** add three groups: **Traps**, **Lower back** and **Full body**. Move Shrug to Traps, Back Extension and Good Morning to Lower back, and Burpee and Mountain Climber to Full body. Deadlift stays under Back.

   Note: the per-muscle charts in Me → Volume will start counting shrugs under Traps instead of Back. That applies to old workouts too.
3. **Missing equipment.** There are no kettlebell or band lifts at all, and the picker's equipment filter has no Kettlebell or Band button. **Fix:** add both buttons, plus the lifts below.

## New lifts (about 70), by group

Each new lift gets its equipment options and search nicknames (RDL, OHP, SLDL and so on). None of them replace Job's foundation lifts. The preset plans stay the same.

- **Chest (+5):** Landmine Press, Cable Chest Press, Floor Press, Dumbbell Pullover, Svend Press
- **Back (+7):** Meadows Row, Seal Row, Cable Pullover, Sumo Deadlift, Trap Bar Deadlift, Renegade Row, Neutral-Grip Pull-Up
- **Shoulders (+6):** Cable Rear Delt Fly, Y-Raise, Lu Raise, Push Press, Z Press, Landmine Lateral Raise
- **Biceps (+4):** Drag Curl, Zottman Curl, Cross-Body Hammer Curl, Machine Curl
- **Triceps (+4):** JM Press, Tate Press, Cable Kickback (Tricep), Dumbbell Overhead Extension
- **Forearms (+4):** Reverse Wrist Curl, Behind-the-Back Wrist Curl, Dead Hang, Plate Pinch
- **Abs (+8):** Sit-Up, Decline Crunch, Reverse Crunch, Bicycle Crunch, Dead Bug, Side Plank, V-Up, Lying Leg Raise
- **Quads (+7):** Belt Squat, Reverse Lunge, Cossack Squat, Zercher Squat, Spanish Squat, Box Squat, Box Jump
- **Hamstrings (+4):** Glute-Ham Raise, Single-Leg RDL, Standing Leg Curl, Kettlebell RDL
- **Glutes (+6):** Cable Pull-Through, Frog Pump, B-Stance Hip Thrust, Curtsy Lunge, Reverse Hyper, Kas Glute Bridge
- **Adductors (+3):** Cable Hip Adduction, Sumo Goblet Squat, Side Lunge
- **Calves (+2):** Tibialis Raise, Smith Calf Raise
- **Traps (new, +3):** Shrug (moved), Cable Shrug, Farmer's Carry (moved; it's grip and traps)
- **Lower back (new, +4):** Back Extension and Good Morning (moved), Superman, Bird Dog
- **Full body (new, +8):** Burpee and Mountain Climber (moved), Kettlebell Swing, Turkish Get-Up, Thruster, Power Clean, Sled Push, Man Maker

Left out on purpose:
- Cardio machines (treadmill, bike, rower), because the log is weight × reps, not time or distance.
- Neck work.
- Exercise pictures.

## Pop-up and message break test

Tested at 320 px wide with large text, in all four themes. I also ran 400 random taps.

**Broke:**
1. **The Undo button gets cut off.** On a small phone with large text, a long message pushes Undo past the screen edge, and you can't tap it. Screenshot: `docs/drafts/break-toast-undo.jpg`. **Fix:** the message wraps and Undo always keeps its own space.
2. **Undo disappears without warning.** If any other message shows before you tap Undo (delete a set, then anything else that shows a message), the Undo is gone. **Fix:** the Undo message stays put, and the other message waits until it's gone.
3. **The Android back button ignores pop-ups.** With a pop-up open, back doesn't close it. In the Play Store app it would leave the page or close the app. **Fix:** back closes the top pop-up first.

**Checked and fine:**
- 400 random taps: no errors, never two messages or two pop-ups at once, nothing off screen.
- Long messages wrap.
- Friends' names in messages are safe.
- A double tap can't open a pop-up twice.
- Confirm boxes sit over the pop-up that asked.
- Escape closes pop-ups.
- "Exercise done" and an Undo message don't overlap (one is at the top, the other at the bottom).

## Questions

1. OK to hide the duplicate names (section 1)?
2. OK to add Traps, Lower back and Full body, knowing shrugs move out of Back in your charts?
3. Is the new lift list right? Anything to add or drop?
