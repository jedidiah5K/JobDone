'use strict';
/* JobDone: single-user strength + body tracker. Vanilla JS, no build step.
   Data lives in the artifact's db (synced to Job's claude.ai account) with a localStorage cache. */

// ---------- utils ----------
const $ = (s, el = document) => el.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const clone = o => JSON.parse(JSON.stringify(o));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const pad2 = n => String(n).padStart(2, '0');
const ymd = d => d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
const parseYmd = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const addDays = (s, n) => { const d = parseYmd(s); d.setDate(d.getDate() + n); return ymd(d); };
const today = () => ymd(new Date());
const ts = s => parseYmd(s).getTime();
const DAY = 864e5;
const daysBetween = (a, b) => Math.round((ts(b) - ts(a)) / DAY);
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const fmtDate = (s, o = {}) => { const d = parseYmd(s); return (o.wd ? WD[d.getDay()] + ' ' : '') + d.getDate() + ' ' + MON[d.getMonth()] + (o.y ? ' ' + d.getFullYear() : ''); };
const mondayOf = s => { const d = parseYmd(s); const k = (d.getDay() + 6) % 7; d.setDate(d.getDate() - k); return ymd(d); };
const relDay = s => { const n = daysBetween(s, today()); return n === 0 ? 'today' : n === 1 ? 'yesterday' : n < 7 ? n + ' days ago' : fmtDate(s, { wd: true }); };
const fmtDur = ms => { const m = Math.max(0, Math.floor(ms / 6e4)); if (m < 1) return '<1 min'; return m >= 60 ? Math.floor(m / 60) + 'h ' + pad2(m % 60) + 'm' : m + ' min'; };
const clock = s => Math.floor(s / 60) + ':' + pad2(Math.floor(s % 60));
// Wall-clock time like 3:00 pm (start of a workout, end of a rest).
const hm = t => { const d = new Date(t); let h = d.getHours(); const ap = h < 12 ? 'am' : 'pm'; h = h % 12 || 12; return h + ':' + pad2(d.getMinutes()) + ' ' + ap; };
const plural = (n, w, ws) => n + ' ' + (n === 1 ? w : (ws || w + 's'));
const fmtRest = v => Math.floor(v / 60) + ':' + String(v % 60).padStart(2, '0');
const REST_OPTS_X = v => v && ![60, 90, 120, 150, 180, 240, 300, 360, 420, 480, 600].includes(v) ? [v] : [];
const n0 = v => Math.round(v).toLocaleString('en-US');
const IOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
let hapEl = null;
// Android vibrates; iPhone (iOS 18+) gives a light tap when a hidden switch is toggled.
const buzz = ms => {
  try {
    if (navigator.vibrate) { navigator.vibrate(ms); return; }
    if (!IOS) return;
    if (!hapEl) { hapEl = document.createElement('label'); hapEl.setAttribute('aria-hidden', 'true'); hapEl.style.cssText = 'position:fixed;left:-200px;top:0;opacity:0;pointer-events:none'; hapEl.innerHTML = '<input type="checkbox" switch tabindex="-1">'; document.body.appendChild(hapEl); }
    hapEl.click();
  } catch (e) {}
};

// ---------- exercise library ----------
const LIB_RAW = `Chest Fly|Chest|machine;Incline Press|Chest|machine;Bench Press|Chest|barbell;Incline Bench Press|Chest|barbell;Decline Bench Press|Chest|barbell;Dumbbell Bench Press|Chest|dumbbell;Incline Dumbbell Press|Chest|dumbbell;Chest Press|Chest|machine;Smith Bench Press|Chest|smith;Cable Crossover|Chest|cable;Low-to-High Cable Fly|Chest|cable;Dumbbell Fly|Chest|dumbbell;Pec Deck|Chest|machine;Push-Up|Chest|bodyweight;Dip|Chest|bodyweight;
Lat Pulldown|Back|cable;Wide-Grip Row|Back|cable;Close-Grip Row|Back|cable;Seated Cable Row|Back|cable;Barbell Row|Back|barbell;Pendlay Row|Back|barbell;Dumbbell Row|Back|dumbbell;Chest-Supported Row|Back|machine;T-Bar Row|Back|machine;Machine Row|Back|machine;Pull-Up|Back|bodyweight;Chin-Up|Back|bodyweight;Assisted Pull-Up|Back|machine;Straight-Arm Pulldown|Back|cable;Single-Arm Pulldown|Back|cable;Deadlift|Back|barbell;Rack Pull|Back|barbell;Back Extension|Lower back|bodyweight;Shrug|Traps|dumbbell;Face Pull|Shoulders|cable;
Shoulder Press|Shoulders|machine;Overhead Press|Shoulders|barbell;Dumbbell Shoulder Press|Shoulders|dumbbell;Arnold Press|Shoulders|dumbbell;Lateral Raise|Shoulders|cable;Dumbbell Lateral Raise|Shoulders|dumbbell;Machine Lateral Raise|Shoulders|machine;Front Raise|Shoulders|dumbbell;Rear Delt Fly|Shoulders|machine;Reverse Pec Deck|Shoulders|machine;Upright Row|Shoulders|cable;
Preacher Curl|Biceps|ez;Hammer Curl|Biceps|dumbbell;Barbell Curl|Biceps|barbell;EZ-Bar Curl|Biceps|ez;Dumbbell Curl|Biceps|dumbbell;Incline Dumbbell Curl|Biceps|dumbbell;Cable Curl|Biceps|cable;Bayesian Curl|Biceps|cable;Concentration Curl|Biceps|dumbbell;Spider Curl|Biceps|dumbbell;Forearm Curl|Forearms|cable;Reverse Curl|Forearms|barbell;Wrist Curl|Forearms|dumbbell;Farmer's Carry|Traps|dumbbell;
Single-Arm Tricep|Triceps|cable;Tricep Bar|Triceps|cable;Tricep Pushdown|Triceps|cable;Rope Pushdown|Triceps|cable;Overhead Tricep Extension|Triceps|cable;Skull Crusher|Triceps|ez;Close-Grip Bench Press|Triceps|barbell;Dumbbell Kickback|Triceps|dumbbell;Tricep Dip Machine|Triceps|machine;
Cable Crunch|Abs|cable;Oblique Crunch|Abs|cable;Hanging Leg Raise|Abs|bodyweight;Ab Wheel|Abs|bodyweight;Crunch Machine|Abs|machine;Plank|Abs|bodyweight;Russian Twist|Abs|bodyweight;Pallof Press|Abs|cable;Woodchopper|Abs|cable;
Leg Press|Quads|machine;Leg Extension|Quads|machine;Back Squat|Quads|barbell;Front Squat|Quads|barbell;Hack Squat|Quads|machine;Smith Squat|Quads|smith;Goblet Squat|Quads|dumbbell;Bulgarian Split Squat|Quads|dumbbell;Walking Lunge|Quads|dumbbell;Pendulum Squat|Quads|machine;Step-Up|Quads|dumbbell;Sissy Squat|Quads|bodyweight;
Stiff-Leg Deadlift|Hamstrings|barbell;Romanian Deadlift|Hamstrings|barbell;Dumbbell RDL|Hamstrings|dumbbell;Leg Curl|Hamstrings|machine;Seated Leg Curl|Hamstrings|machine;Lying Leg Curl|Hamstrings|machine;Nordic Curl|Hamstrings|bodyweight;Good Morning|Lower back|barbell;
Hip Thrust|Glutes|barbell;Glute Bridge|Glutes|barbell;Cable Kickback|Glutes|cable;Abductor|Glutes|machine;Glute Drive|Glutes|machine;Adductor|Adductors|machine;Copenhagen Plank|Adductors|bodyweight;
Calf Raise|Calves|machine;Seated Calf Raise|Calves|machine;Standing Calf Raise|Calves|machine;Leg Press Calf Raise|Calves|machine;Donkey Calf Raise|Calves|machine;Diamond Push-Up|Triceps|bodyweight;Decline Push-Up|Chest|bodyweight;Incline Push-Up|Chest|bodyweight;Archer Push-Up|Chest|bodyweight;Pike Push-Up|Shoulders|bodyweight;Handstand Push-Up|Shoulders|bodyweight;Handstand Hold|Shoulders|bodyweight;Planche Lean|Shoulders|bodyweight;Muscle-Up|Back|bodyweight;Inverted Row|Back|bodyweight;Scapula Pull-Up|Back|bodyweight;Front Lever|Back|bodyweight;Bench Dip|Triceps|bodyweight;L-Sit|Abs|bodyweight;Hollow Hold|Abs|bodyweight;Dragon Flag|Abs|bodyweight;Toes to Bar|Abs|bodyweight;Hanging Knee Raise|Abs|bodyweight;Mountain Climber|Full body|bodyweight;Bodyweight Squat|Quads|bodyweight;Pistol Squat|Quads|bodyweight;Jump Squat|Quads|bodyweight;Bodyweight Lunge|Quads|bodyweight;Wall Sit|Quads|bodyweight;Single-Leg Glute Bridge|Glutes|bodyweight;Single-Leg Calf Raise|Calves|bodyweight;Burpee|Full body|bodyweight;
Landmine Press|Chest|barbell;Cable Chest Press|Chest|cable;Floor Press|Chest|barbell;Dumbbell Pullover|Chest|dumbbell;Squeeze Press|Chest|dumbbell;Meadows Row|Back|barbell;Seal Row|Back|barbell;Cable Pullover|Back|cable;Sumo Deadlift|Back|barbell;High Row|Back|machine;Renegade Row|Back|dumbbell;Y-Raise|Shoulders|dumbbell;Lu Raise|Shoulders|dumbbell;Push Press|Shoulders|barbell;Z Press|Shoulders|barbell;Landmine Lateral Raise|Shoulders|barbell;Drag Curl|Biceps|barbell;Zottman Curl|Biceps|dumbbell;Cross-Body Hammer Curl|Biceps|dumbbell;Waiter Curl|Biceps|dumbbell;JM Press|Triceps|barbell;Tate Press|Triceps|dumbbell;Cable Tricep Kickback|Triceps|cable;Cross-Body Cable Extension|Triceps|cable;Reverse Wrist Curl|Forearms|dumbbell;Behind-the-Back Wrist Curl|Forearms|barbell;Dead Hang|Forearms|bodyweight;Sit-Up|Abs|bodyweight;Decline Crunch|Abs|bodyweight;Reverse Crunch|Abs|bodyweight;Bicycle Crunch|Abs|bodyweight;Dead Bug|Abs|bodyweight;Side Plank|Abs|bodyweight;V-Up|Abs|bodyweight;Lying Leg Raise|Abs|bodyweight;Belt Squat|Quads|machine;Reverse Lunge|Quads|dumbbell;Cossack Squat|Quads|bodyweight;Zercher Squat|Quads|barbell;Spanish Squat|Quads|band;Box Squat|Quads|barbell;Box Jump|Quads|bodyweight;Glute-Ham Raise|Hamstrings|machine;Single-Leg RDL|Hamstrings|dumbbell;Standing Leg Curl|Hamstrings|machine;Kettlebell RDL|Hamstrings|kettlebell;Cable Pull-Through|Glutes|cable;Frog Pump|Glutes|bodyweight;B-Stance Hip Thrust|Glutes|barbell;Curtsy Lunge|Glutes|dumbbell;Reverse Hyper|Glutes|machine;Kas Glute Bridge|Glutes|barbell;Sumo Goblet Squat|Adductors|dumbbell;Side Lunge|Adductors|bodyweight;Tibialis Raise|Calves|bodyweight;Overhead Carry|Traps|dumbbell;Superman|Lower back|bodyweight;Bird Dog|Lower back|bodyweight;Kettlebell Swing|Full body|kettlebell;Turkish Get-Up|Full body|kettlebell;Thruster|Full body|barbell;Power Clean|Full body|barbell;Clean and Press|Full body|barbell;Man Maker|Full body|dumbbell`;
const LIB = LIB_RAW.split(';').map(s => s.trim()).filter(Boolean).map(s => { const [name, muscle, equip] = s.split('|'); return { name, muscle, equip }; });
// Equipment each built-in lift can really be done with (b barbell, d dumbbell, m machine, c cable, s smith, w bodyweight, n band, k kettlebell).
// Built-in lifts keep their muscle group; only custom exercises can be re-grouped (Job, 16 Oct).
const EQ_CODE = { e: 'ez', t: 'trap', b: 'barbell', d: 'dumbbell', m: 'machine', c: 'cable', s: 'smith', w: 'bodyweight', n: 'band', k: 'kettlebell' };
const EQ_OK = Object.fromEntries(`Chest Fly:mcd;Incline Press:mbds;Bench Press:bs;Incline Bench Press:bs;Decline Bench Press:bs;Dumbbell Bench Press:d;Incline Dumbbell Press:d;Chest Press:m;Smith Bench Press:s;Cable Crossover:c;Low-to-High Cable Fly:c;Dumbbell Fly:d;Pec Deck:m;Push-Up:w;Dip:wm;
Lat Pulldown:cm;Wide-Grip Row:cm;Close-Grip Row:cm;Seated Cable Row:c;Barbell Row:bs;Pendlay Row:b;Dumbbell Row:dk;Chest-Supported Row:md;T-Bar Row:mb;Machine Row:m;Pull-Up:w;Chin-Up:w;Assisted Pull-Up:mn;Straight-Arm Pulldown:c;Single-Arm Pulldown:cm;Deadlift:bt;Rack Pull:b;Back Extension:wm;Shrug:dbtsmc;Face Pull:cn;
Shoulder Press:msdb;Overhead Press:bsd;Dumbbell Shoulder Press:d;Arnold Press:d;Lateral Raise:cdmn;Dumbbell Lateral Raise:d;Machine Lateral Raise:m;Front Raise:dcbn;Rear Delt Fly:mcd;Reverse Pec Deck:m;Upright Row:cbds;
Preacher Curl:ebmdc;Hammer Curl:dc;Barbell Curl:b;EZ-Bar Curl:e;Dumbbell Curl:d;Incline Dumbbell Curl:d;Cable Curl:c;Bayesian Curl:c;Concentration Curl:d;Spider Curl:dbe;Forearm Curl:cdb;Reverse Curl:bdc;Wrist Curl:dbc;Farmer's Carry:dk;
Single-Arm Tricep:c;Tricep Bar:c;Tricep Pushdown:c;Rope Pushdown:c;Overhead Tricep Extension:cde;Skull Crusher:ebd;Close-Grip Bench Press:bs;Dumbbell Kickback:d;Tricep Dip Machine:m;
Cable Crunch:c;Oblique Crunch:cw;Hanging Leg Raise:w;Ab Wheel:w;Crunch Machine:m;Plank:w;Russian Twist:wdk;Pallof Press:cn;Woodchopper:cn;
Leg Press:m;Leg Extension:mcn;Back Squat:bs;Front Squat:bs;Hack Squat:ms;Smith Squat:s;Goblet Squat:dk;Bulgarian Split Squat:dbsw;Walking Lunge:dbw;Pendulum Squat:m;Step-Up:dbw;Sissy Squat:wm;
Stiff-Leg Deadlift:bdsk;Romanian Deadlift:bds;Dumbbell RDL:d;Leg Curl:mcdn;Seated Leg Curl:m;Lying Leg Curl:m;Nordic Curl:w;Good Morning:bs;
Hip Thrust:bms;Glute Bridge:bwd;Cable Kickback:c;Abductor:mcn;Glute Drive:m;Adductor:mcn;Copenhagen Plank:w;
Calf Raise:msdw;Seated Calf Raise:m;Standing Calf Raise:ms;Leg Press Calf Raise:m;Donkey Calf Raise:mw;
Landmine Press:b;Cable Chest Press:c;Floor Press:bd;Dumbbell Pullover:d;Squeeze Press:d;Meadows Row:b;Seal Row:bd;Cable Pullover:c;Sumo Deadlift:bk;High Row:mc;Renegade Row:dk;Y-Raise:dc;Lu Raise:d;Push Press:bd;Z Press:bd;Landmine Lateral Raise:b;Drag Curl:be;Zottman Curl:d;Cross-Body Hammer Curl:d;Waiter Curl:d;JM Press:bse;Tate Press:d;Cable Tricep Kickback:c;Cross-Body Cable Extension:c;Reverse Wrist Curl:dbc;Behind-the-Back Wrist Curl:bc;Dead Hang:w;Sit-Up:wd;Decline Crunch:wd;Reverse Crunch:w;Bicycle Crunch:w;Dead Bug:w;Side Plank:w;V-Up:w;Lying Leg Raise:w;Belt Squat:m;Reverse Lunge:dbswk;Cossack Squat:wdk;Zercher Squat:b;Spanish Squat:nw;Box Squat:bs;Box Jump:w;Glute-Ham Raise:mw;Single-Leg RDL:dkb;Standing Leg Curl:m;Kettlebell RDL:k;Cable Pull-Through:cn;Frog Pump:wd;B-Stance Hip Thrust:bmsd;Curtsy Lunge:dwk;Reverse Hyper:mw;Kas Glute Bridge:bms;Sumo Goblet Squat:dk;Side Lunge:wdk;Tibialis Raise:wdm;Overhead Carry:dk;Superman:w;Bird Dog:w;Kettlebell Swing:kd;Turkish Get-Up:kd;Thruster:bdk;Power Clean:b;Clean and Press:bdk;Man Maker:d`.split(';').map(s => s.trim()).filter(Boolean).map(s => { const i = s.lastIndexOf(':'); return [s.slice(0, i), [...s.slice(i + 1)].map(c => EQ_CODE[c])]; }));
// Equipment variants (Job, 23 Nov): one lift, its own history per equipment. The name carries it like a side does:
// "Incline Press (Smith)", "Incline Press (Smith) (L)". The plain name is the lift's usual equipment, so old history stays put.
// Plate-loaded vs pin-stack machines (Job, 23 Nov): the same lift on each keeps its own numbers.
const EQ_LBL = { machine: 'Machine', plate: 'Plate-loaded', smith: 'Smith', barbell: 'Barbell', ez: 'EZ curl bar', trap: 'Trap bar', dumbbell: 'Dumbbell', cable: 'Cable', bodyweight: 'Bodyweight', band: 'Band', kettlebell: 'Kettlebell' };
// What people read: the name tag stays short, the label says it in full.
const eqTxt = q => ({ machine: 'Pin-loaded machine', plate: 'Plate-loaded machine' })[q] || EQ_LBL[q];
const VAR_RE = /\s*\((EZ curl bar|Trap bar|Machine|Plate-loaded|Smith|Barbell|Dumbbell|Cable|Bodyweight|Band|Kettlebell)\)$/;
// Attachments (Job, 23 Nov): which handle or bar is on the cable, or which bar for barbell lifts. Own history each, like equipment.
// Name order: lift, equipment, attachment, side: "Tricep Pushdown (Rope) (L)", "Lateral Raise (Cable) (Cuff)". Dumbbell versions have none.
const ATT_LBL = { rope: 'Rope', bar: 'Straight bar', vbar: 'V-bar', ez: 'EZ bar', single: 'Single handle', cuff: 'Cuff', wide: 'Wide bar', close: 'Close-grip bar', vhandle: 'V-handle', neutral: 'Neutral grip', olympic: 'Olympic bar' };
const ATT_RE = new RegExp('\\s*\\((' + Object.values(ATT_LBL).join('|') + ')\\)$');
const ATT_FOR = {
  'Tricep Pushdown': { cable: ['rope', 'bar', 'vbar', 'single'] }, 'Overhead Tricep Extension': { cable: ['rope', 'bar', 'single'] },
  'Lat Pulldown': { cable: ['wide', 'close', 'vhandle', 'neutral', 'single'], machine: ['wide', 'close', 'vhandle', 'neutral'] },
  'Wide-Grip Row': { cable: ['wide', 'neutral'], machine: ['wide', 'neutral'] }, 'Close-Grip Row': { cable: ['vhandle', 'close', 'single'], machine: ['vhandle', 'close'] },
  'Seated Cable Row': { cable: ['vhandle', 'wide', 'single'] }, 'Straight-Arm Pulldown': { cable: ['bar', 'rope'] }, 'Face Pull': { cable: ['rope'] }, 'Cable Crunch': { cable: ['rope'] },
  'Cable Curl': { cable: ['bar', 'ez', 'rope', 'single'] }, 'Preacher Curl': { barbell: ['ez', 'olympic'], cable: ['ez', 'bar', 'single'] }, 'Barbell Curl': { barbell: ['olympic', 'ez'] },
  'Hammer Curl': { cable: ['rope'] }, 'Bayesian Curl': { cable: ['single', 'cuff'] }, 'Reverse Curl': { barbell: ['olympic', 'ez'], cable: ['bar', 'ez'] },
  'Lateral Raise': { cable: ['single', 'cuff'] }, 'Rear Delt Fly': { cable: ['single', 'cuff'] }, 'Front Raise': { cable: ['rope', 'bar', 'single'], barbell: ['olympic', 'ez'] },
  'Upright Row': { cable: ['bar', 'rope'], barbell: ['olympic', 'ez'] }, 'Chest Fly': { cable: ['single', 'cuff'] }, 'Skull Crusher': { barbell: ['ez', 'olympic'] },
  'Cable Kickback': { cable: ['cuff', 'single'] }, 'Abductor': { cable: ['cuff'] }, 'Adductor': { cable: ['cuff'] },
  'Stiff-Leg Deadlift': { barbell: ['olympic', 'trap'] }, 'Romanian Deadlift': { barbell: ['olympic', 'trap'] },
};
// EZ curl bar and trap bar are their own equipment (Job, 24 Nov), not barbell attachments: lifts that offered them get them as equipment.
for (const [l, m] of Object.entries(ATT_FOR)) if (m.barbell) { const o = EQ_OK[l]; if (o) {
  if (m.barbell.includes('ez') && !o.includes('ez')) o.splice(o.indexOf('barbell') + 1, 0, 'ez');
  if (m.barbell.includes('trap') && !o.includes('trap')) o.splice(o.indexOf('barbell') + 1, 0, 'trap');
  }
  m.barbell = m.barbell.filter(a => !['ez', 'olympic', 'trap'].includes(a)); if (!m.barbell.length) delete m.barbell; }
const noSide = n => n.replace(/\s*\((L|R)\)$/, '');
const liftName = n => noSide(n).replace(ATT_RE, '').replace(VAR_RE, '');
const libEx = n => LIB.find(e => e.name === n) || (n !== liftName(n) ? LIB.find(e => e.name === liftName(n)) : undefined);
const eqOf = n => { const m = noSide(n).replace(ATT_RE, '').match(VAR_RE); return m ? Object.keys(EQ_LBL).find(k => EQ_LBL[k] === m[1]) : null; };
const attOf = n => { const m = noSide(n).match(ATT_RE); return m ? Object.keys(ATT_LBL).find(k => ATT_LBL[k] === m[1]) : null; };
const attOpts = (n, eq) => ((ATT_FOR[liftName(n)] || {})[eq || exInfo(n).equip] || []);
const mkName = (l, eq, att, sd) => l + (eq && eq !== eqDefault(l) && EQ_LBL[eq] ? ' (' + EQ_LBL[eq] + ')' : '') + (att && ATT_LBL[att] ? ' (' + ATT_LBL[att] + ')' : '') + (sd ? ' (' + sd + ')' : '');
const withAtt = (n, att) => mkName(liftName(n), eqOf(n) || eqDefault(n), att, sideOf(n));
// What the line under the name says: "Cable · Rope".
const eqLine = n => { const q = exInfo(n).equip, a = attOf(n); return (eqTxt(q) || 'Equipment') + (a ? ' · ' + ATT_LBL[a] : ''); };
const eqDefault = n => { const l = liftName(n), c = (S.customEx || []).find(e => e.name === l), x = libEx(l); return x ? (c && eqOptions(l).includes(c.equip) ? c.equip : x.equip) : (c ? c.equip : 'other'); };
// Every lift gets the chip (Job, 23 Nov "do for all lifts"). The usual equipment for the lift comes first, the rest under Other equipment.
const hasVariants = n => !!n;
const eqFit = n => { const l = liftName(n); return (LIB.find(e => e.name === l) ? eqOptions(l) : [eqDefault(l)]).filter(q => EQ_LBL[q]); };
// Options worth showing up front: the usual ones, the one in use, and any with history.
const eqMain = (n, h = ix().hist) => { const l = liftName(n), cur = exInfo(n).equip; return Object.keys(EQ_LBL).filter(q => eqFit(l).includes(q) || q === cur || h[withEq(l, q)] || h[withEq(l, q) + ' (L)']); };
function withEq(n, eq) { const l = liftName(n), a = attOf(n); return mkName(l, EQ_LBL[eq] ? eq : null, a && attOpts(l, eq).includes(a) ? a : null, sideOf(n)); }
// A new workout picks the equipment you used last time for that lift.
const eqPref = n => { const q = ((S.profile || {}).eqLast || {})[liftName(n)]; let r = q && !eqOf(n) && EQ_LBL[q] ? withEq(n, q) : n; return attPref(r); };
// ...and the attachment you used last time on that equipment.
const attPref = n => { if (attOf(n)) return n; const q = exInfo(n).equip, a = ((S.profile || {}).attLast || {})[liftName(n) + '|' + q]; return a && attOpts(n, q).includes(a) ? withAtt(n, a) : n; };
const eqOptions = n => { if (!libEx(n)) return EQUIP; const o = EQ_OK[n] || [libEx(n).equip]; return o.includes('machine') ? o.flatMap(q => q === 'machine' ? ['machine', 'plate'] : [q]) : o; };
const EQUIP = ['barbell', 'ez', 'trap', 'dumbbell', 'machine', 'plate', 'cable', 'smith', 'bodyweight', 'band', 'kettlebell', 'other'];
const MUSCLES = ['Chest', 'Back', 'Traps', 'Lower back', 'Shoulders', 'Biceps', 'Triceps', 'Forearms', 'Abs', 'Quads', 'Hamstrings', 'Glutes', 'Adductors', 'Calves', 'Full body', 'Other'];
const baseName = n => n.replace(/\s*\((L|R)\)$/, '');
// Left and right versions of one lift (unilateral) are shown together as one row (Job, 15 Oct).
// rows: [{ name, sets: [...] }] -> [{ name, txt }] where txt joins both sides.
function mergeLR(rows, fmt) {
  const out = [];
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i], nx = rows[i + 1];
    if (sideOf(r.name) === 'L' && nx && sideOf(nx.name) === 'R' && baseName(nx.name) === baseName(r.name)) {
      const a = fmt(r), b = fmt(nx);
      out.push({ name: baseName(r.name), txt: a === b ? a + ' each side' : 'L ' + a + ' · R ' + b, uni: true }); i++;
    } else out.push({ name: r.name, txt: fmt(r) });
  }
  return out;
}
const sideOf = n => (n.match(/\((L|R)\)$/) || [])[1] || null;
// The plate loader only makes sense where you slide plates onto a bar.
// Plate loader opens first for anything loaded with plates (Job's machines are plate-loaded); dumbbells, cables and bodyweight go straight to the dial.
// Job's existing Shortcut is called JobDone steps; everyone else gets the app's real name.
const SC_NAME = () => S && S.profile && S.profile.owner ? 'JobDone steps' : 'Job’s Done steps';
// Rest: one default in Me, with an optional override per exercise (from its ⋯ menu).
const restFor = name => ((S.profile.restBy || {})[liftName(name)]) || S.profile.defaultRest || 120;
const usesPlates = name => !['dumbbell', 'cable', 'bodyweight', 'kettlebell', 'band'].includes(exInfo(name).equip);
function exInfo(name) {
  const b = baseName(name), v = eqOf(b), own = (S.customEx || []).find(e => e.name === b);
  if (v && !own) { const l = liftName(b), lx = LIB.find(e => e.name === l), cx = (S.customEx || []).find(e => e.name === l); if (lx || cx) return { name: b, muscle: (lx || cx).muscle, equip: v }; }
  const c = (S.customEx || []).find(e => e.name === b || e.name === liftName(b)), l = libEx(b);
  if (l) return c && eqOptions(liftName(b)).includes(c.equip) ? { name: b, muscle: l.muscle, equip: c.equip } : l;
  return c || { name: b, muscle: 'Other', equip: 'other' };
}

// ---------- seed data (section 4 + section 10 of the build prompt) ----------
// Personal seed (Job’s log and profile notes) is injected only into the Claude version at build time.
const SEED = /*SEED*/{ log: [], weights: [], moved: [], noname: null, assumptions: [], today: null, profile: {} };
const SEED_LOG = SEED.log;
// The public website build ships without Job's personal log; data arrives by restoring a backup instead.
const PUBLIC = SEED_LOG.length === 0;
const SPLIT_COLORS = { Push: '#FF8A5C', Pull: '#5CB8FF', Upper: '#B38CFF', Legs: '#3DDC97', Anterior: '#FFC94D', Posterior: '#FF6FA8' };
const PALETTE = ['#FF8A5C', '#5CB8FF', '#B38CFF', '#3DDC97', '#FFC94D', '#FF6FA8', '#7EE0E0', '#A1A1AA'];
const SEED_WEIGHTS = SEED.weights, MOVED = SEED.moved, NONAME = SEED.noname, ASSUMPTIONS = SEED.assumptions;

// ---------- state ----------
let LS_KEY = 'jobdone.v1';
// Hosted version (own website): config.js sets window.JOBDONE_CONFIG with Supabase keys.
const CFG = window.JOBDONE_CONFIG || null;
const APP_VER = '2026.10.17';
const HOSTED = !!(CFG && CFG.supabaseUrl && CFG.supabaseAnonKey && window.supabase);
let SB = null, USER = null;
// Rest-done notifications (Web Push, Home Screen app only). The server sends the push when rest ends, even with the phone locked.
const pushReady = () => HOSTED && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window && location.protocol === 'https:';
async function restFn(body) {
  try {
    const { data } = await SB.auth.getSession(); const tok = data && data.session && data.session.access_token; if (!tok) return null;
    const r = await fetch(CFG.supabaseUrl.replace(/\/$/, '') + '/functions/v1/rest-push', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + tok, apikey: CFG.supabaseAnonKey }, body: JSON.stringify(body) });
    return await r.json().catch(() => null);
  } catch (e) { return null; }
}
const b64u = s => { const b = atob((s + '='.repeat((4 - s.length % 4) % 4)).replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from(b, c => c.charCodeAt(0)); };
async function pushOn() {
  try {
    const perm = await Notification.requestPermission();
    if (perm !== 'granted') { toast('Notifications are off for Job’s Done. Turn them on in Settings, Notifications, Job’s Done.'); return false; }
    const reg = await navigator.serviceWorker.ready;
    const k = await restFn({ action: 'key' }); if (!k || !k.key) { toast('Couldn’t reach the server. Try again.'); return false; }
    let sub = await reg.pushManager.getSubscription();
    if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64u(k.key) });
    const r = await restFn({ action: 'sub', sub: sub.toJSON() }); return !!(r && r.ok);
  } catch (e) { toast('Couldn’t turn on notifications on this phone.'); return false; }
}
// Sign-out and account delete: this phone stops getting the old account's pushes (rest alerts, reminders, friends' nudges).
async function pushForget(tellServer) { try { const reg = 'serviceWorker' in navigator && await navigator.serviceWorker.getRegistration(); const sub = reg && reg.pushManager && await reg.pushManager.getSubscription(); if (sub) { if (tellServer) await restFn({ action: 'unsub', endpoint: sub.endpoint }); await sub.unsubscribe(); } } catch (e) {} }
// What this phone keeps for whoever is signed in, outside LS_KEY. The next account on the phone must see none of it.
function forgetShared() {
  try { for (const k of ['jd-idphoto', 'jd-idcode', 'jd-gym', 'jd-hidepost', 'jd-nav', 'jd-owner-icon', 'jobdone-theme']) localStorage.removeItem(k); } catch (e) {}
  ID_PHOTO = null; ID_CODE = ''; ID_SENT = ''; idFetched = false; STAT_SENT = ''; FRIENDS = null; REQS = null; FEED = null; PHOTOS = null; INBOX_ON = false; INBOX_SEEN = null; clearTimeout(INBOX_T); GYM = {}; VIEWDAY = null; CLOUD_AT = null; FR_AT = 0;
  for (const k in NUDGED) delete NUDGED[k];
  NAV = { tab: 'today', stack: [], prog: 'body', range: '6M' };
}
const forgetAccount = () => { try { for (const k of [LS_KEY, LS_KEY + ':a', LS_KEY + ':rest', LS_KEY + ':pending', LS_KEY + ':tomb', LS_KEY + ':nomerge']) localStorage.removeItem(k); } catch (e) {} forgetShared(); };
async function pushOff() { if (S && S.profile && (S.profile.restPush || (S.profile.remind && S.profile.remind.on))) return; try { const reg = await navigator.serviceWorker.ready; const sub = await reg.pushManager.getSubscription(); if (sub) { restFn({ action: 'unsub', endpoint: sub.endpoint }); await sub.unsubscribe(); } } catch (e) {} }
// Clear delivered rest alerts when the app comes back, so the lock screen doesn't fill up (each alert has its own tag now).
document.addEventListener('visibilitychange', () => { if (!document.hidden && 'serviceWorker' in navigator) navigator.serviceWorker.ready.then(r => r.getNotifications()).then(ns => ns.forEach(n => /^rest/.test(n.tag) && n.close())).catch(() => {}); });
let restPushSent = 0;
function syncRestPush() {
  if (!HOSTED || !S || !S.profile || !S.profile.restPush || (A && A.practice)) return;
  const due = A && REST && !REST.paused ? Math.round(REST.end / 1000) * 1000 : 0;
  if (due === restPushSent) return;
  const was = restPushSent; restPushSent = due;
  if (due) { const ex = A.ex && A.ex.find(e => e.sets && e.sets.some(x => !x.done)); restFn({ action: 'at', due, title: 'Rest done', body: ex ? 'Next set: ' + ex.name : 'Time for your next set.' }).then(r => { if (!r && restPushSent === due) restPushSent = 0; }); } // no signal: book it again later
  else if (was && Date.now() < was - 1500) restFn({ action: 'cancel' });
}
addEventListener('online', () => setTimeout(() => { if (ready) syncRestPush(); }, 1500)); // back online: re-book a rest alert that didn't go through
// Daily workout reminder (24 Oct): pick a time and days; a once-a-minute server job pings only if nothing is logged that day.
// It reads profile.remind {on, at 'HH:MM', days [0-6, Sunday 0], tz} from jd/meta and skips rest weeks and workouts in progress.
const REMIND_DAYS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'], REMIND_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const myTz = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch (e) { return ''; } };
const remindOn = () => !!(S && S.profile && S.profile.remind && S.profile.remind.on);
const hm12 = t => { const [h, m] = t.split(':').map(Number); return (h % 12 || 12) + ':' + String(m).padStart(2, '0') + (h < 12 ? ' AM' : ' PM'); };
function remindRows(p) {
  const r = p.remind || {}, on = !!r.on && pushReady(), days = r.days || [0, 1, 2, 3, 4, 5, 6];
  if (!pushReady()) return a2hsRow();
  const row = srow('Daily workout reminder', swi(on, 'remind'), on ? 'Only on days you haven’t trained by then. Never on a rest week' : 'A ping at your time if you haven’t trained that day');
  if (!on) return row;
  return row + `<label class="xr"><span class="grow">Gym bag</span><input class="xr-in" id="set-bag" data-in="remindBag" maxlength="60" placeholder="Shoes, towel, belt" value="${esc(r.bag || '')}"></label><label class="xr"><span class="grow">Remind me at</span><input class="xr-in" type="time" id="set-remind" data-in="remindAt" value="${esc(r.at || '18:00')}"></label>
    <div class="xr remind-days"><span class="grow">Days</span><div class="rdays">${REMIND_DAYS.map((d, i) => `<button class="rday ${days.includes(i) ? 'on' : ''}" data-a="remindDay" data-k="${i}" aria-pressed="${days.includes(i)}" aria-label="${REMIND_NAMES[i]}">${d}</button>`).join('')}</div></div>`;
}
let S = null;        // persisted app state
let A = null;        // active workout in progress
let UI = { lastPrompt: null };
// Reopen on the screen you left (Job, 4 Nov). A bad saved screen falls back to Today in render().
let NAV = (() => { try { const n = JSON.parse(localStorage.getItem('jd-nav')); if (n && typeof n.tab === 'string' && Array.isArray(n.stack)) return { prog: 'body', range: '6M', ...n }; } catch (e) {} return { tab: 'today', stack: [], prog: 'body', range: '6M' }; })();
let IX = null;
let DB = null, DL = null;
let mode = 'pending'; // cloud | local
let syncState = 'ok';
let ready = false;
let REST = null;      // {end, total}
let welcomeOv = {};
let DEMO = false;     // sample account in memory for screenshots only (no button since Job removed it 15 Oct), nothing saved   // assumption overrides on the welcome screen

function freshState() {
  return {
    v: 1,
    profile: Object.assign({ name: firstName(), heightCm: null, unit: 'kg', stepGoal: 10000, weeklyTarget: 4, defaultRest: 300, sound: true }, SEED.profile),
    splits: [], rotation: [], customEx: [], setup: {}, weights: {}, steps: {}, workouts: {}, imported: false, created: Date.now(),
  };
}
const invalidate = () => { IX = null; };

// ---------- storage ----------
// The workout in progress has its own key, so a set tap writes a few KB instead of the whole history.
function lsLoad() { try { const s = localStorage.getItem(LS_KEY), o = s ? JSON.parse(s) : null, a = localStorage.getItem(LS_KEY + ':a'); if (o && a) o.A = JSON.parse(a).A; return o; } catch (e) { return null; } }
function lsSave(onlyA) {
  if (DEMO) return; const a = A && A.practice ? null : A;
  const put = () => { if (onlyA) { localStorage.setItem(LS_KEY + ':a', JSON.stringify({ A: a })); return; } localStorage.setItem(LS_KEY, JSON.stringify({ S, A: a, UI })); localStorage.removeItem(LS_KEY + ':a'); };
  try { put(); } catch (e) {
    if (!/quota/i.test(e && e.name || '') && !(e && (e.code === 22 || e.code === 1014))) return;
    // Phone storage is full: drop the gym cache (the server has it) and try again, then at least keep the workout in progress.
    try { localStorage.removeItem('jd-gym'); put(); return; } catch (e2) {}
    try { localStorage.setItem(LS_KEY + ':a', JSON.stringify({ A: a })); } catch (e3) {}
    if (!lsSave.warned) { lsSave.warned = true; toast(isGuest() ? 'This phone is out of space for Job’s Done. Make a free account in Me so your log is backed up.' : 'This phone is out of space for Job’s Done. Get signal so your sets reach your account.', 5000); reportError('localStorage full', LS_KEY); }
  }
}
const dirty = new Set(), inflight = new Set();
let flushT = null, retryT = null;
// Paths saved on this phone but not yet in the account. Kept in localStorage so they survive closing the app.
function pend() {
  if (pend.k !== LS_KEY) { pend.k = LS_KEY; try { pend.s = new Set(JSON.parse(localStorage.getItem(LS_KEY + ':pending') || '[]')); } catch (e) { pend.s = new Set(); } }
  return pend.s;
}
function pendSave() { try { localStorage.setItem(LS_KEY + ':pending', JSON.stringify([...pend()])); } catch (e) {} }
// Two phones on one account (7 Nov): months, weights and steps are merged with the server copy before each save, so a
// phone with an old copy can't wipe what another phone logged. Deletes are remembered as tombstones (per path, id → time)
// and saved in the doc as "x" so the other phone drops them too. A replace-everything import skips the merge once.
// ponytail: read-then-write, so two saves of the same month in the same second can still lose one; add a version check if that ever happens.
const MERGED = p => p.startsWith('months/') || p === 'jd/weights' || p === 'jd/steps';
function lsSet(k, o) { try { localStorage.setItem(LS_KEY + k, JSON.stringify(o)); } catch (e) {} }
function lsGet(k, d) { try { return JSON.parse(localStorage.getItem(LS_KEY + k)) || d; } catch (e) { return d; } }
function tombs() { if (tombs.k !== LS_KEY) { tombs.k = LS_KEY; tombs.o = lsGet(':tomb', {}); } return tombs.o; }
function tomb(p, id) { const t = tombs(); (t[p] = t[p] || {})[id] = Date.now(); lsSet(':tomb', t); }
function noMerge() { if (noMerge.k !== LS_KEY) { noMerge.k = LS_KEY; noMerge.s = new Set(lsGet(':nomerge', [])); } return noMerge.s; }
function replaceAll(paths) { paths.forEach(p => noMerge().add(p)); lsSet(':nomerge', [...noMerge()]); }
async function mergeServer(p, body) {
  const snap = await DB.doc(p).get(); if (!snap.exists) return body;
  const sd = snap.data() || {}, key = p.startsWith('months/') ? 'w' : 'e', srv = sd[key] || {}, loc = (body && body[key]) || {};
  const lt = tombs()[p] || {}, st = sd.x && typeof sd.x === 'object' ? sd.x : {}, out = {};
  for (const [k, v] of Object.entries(srv)) if (!(k in lt) && !(k in st)) out[k] = v;
  // This phone's copy wins, except a workout another phone deleted (workout ids are never reused; a date's weight can be).
  for (const [k, v] of Object.entries(loc)) if (key !== 'w' || !(k in st)) out[k] = v;
  const old = Date.now() - 60 * 864e5, x = {}; for (const [k, t] of Object.entries({ ...st, ...lt })) if (t > old) x[k] = t;
  // Bring the other phone's changes into this one.
  let ch = 0;
  if (key === 'w') { for (const [k, v] of Object.entries(out)) if (!S.workouts[k]) { S.workouts[k] = v; ch++; } for (const k in st) if (S.workouts[k]) { delete S.workouts[k]; ch++; } }
  else { const tgt = p === 'jd/weights' ? S.weights : S.steps; for (const [k, v] of Object.entries(out)) if (!(k in tgt)) { tgt[k] = v; ch++; } }
  if (ch) { invalidate(); lsSave(); if (typeof rerender === 'function') rerender(); }
  return Object.keys(out).length || Object.keys(x).length ? { [key]: out, ...(Object.keys(x).length ? { x } : {}) } : null;
}
function persist(...paths) {
  if (DEMO) return;
  if (A && A.practice) { paths = paths.filter(p => p !== 'jd/active'); if (!paths.length) return; }
  paths.forEach(p => pend().add(p)); pendSave();
  lsSave(paths.every(p => p === 'jd/active'));
  if (!DB || !S) return;
  paths.forEach(p => dirty.add(p));
  clearTimeout(flushT); flushT = setTimeout(flush, 450);
}
function retrySoon(ms = 15000) { clearTimeout(retryT); retryT = setTimeout(() => { if (DB && S) { pend().forEach(p => dirty.add(p)); flush(); } }, ms); }
addEventListener('online', () => retrySoon(300));
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && pend().size) retrySoon(500); });
const monthPath = date => 'months/' + date.slice(0, 7);
function flush() {
  for (const p of [...dirty]) {
    if (inflight.has(p)) continue;
    dirty.delete(p); inflight.add(p);
    writeDoc(p).finally(() => { inflight.delete(p); if (dirty.has(p)) { clearTimeout(flushT); flushT = setTimeout(flush, 250); } });
  }
}
async function flushNow() { clearTimeout(flushT); for (const p of [...dirty]) { dirty.delete(p); try { await writeDoc(p); } catch (e) {} } }
function docBody(p) {
  if (p === 'jd/meta') return { v: S.v, profile: S.profile, splits: S.splits, rotation: S.rotation, customEx: S.customEx, setup: S.setup || {}, meas: S.meas || {}, imported: S.imported, created: S.created, updated: Date.now() };
  if (p === 'jd/weights') return { e: S.weights };
  if (p === 'jd/steps') return { e: S.steps };
  if (p === 'jd/active') return { a: A && !A.practice ? A : null, t: Date.now() };
  if (p.startsWith('months/')) {
    const m = p.slice(7), w = {};
    for (const x of Object.values(S.workouts)) if (x.date.slice(0, 7) === m) w[x.id] = x;
    return Object.keys(w).length ? { w } : null;
  }
  return null;
}
async function writeDoc(p, attempt = 0) {
  try {
    let body = docBody(p); const nm = noMerge().has(p);
    if (MERGED(p) && !nm) body = await mergeServer(p, body);
    if (body) await DB.doc(p).set(body); else await DB.doc(p).delete();
    if (nm) { noMerge().delete(p); lsSet(':nomerge', [...noMerge()]); }
    if (MERGED(p) && tombs()[p]) { delete tombs()[p]; lsSet(':tomb', tombs()); } // the server has them in x now
    if (!dirty.has(p)) { pend().delete(p); pendSave(); }
    if (!dirty.size) setSync('ok');
  } catch (e) {
    const code = e && e.code;
    if (code !== 'quota_exceeded' && navigator.onLine !== false && attempt < 3) { await sleep(700 * 2 ** attempt + Math.random() * 400); return writeDoc(p, attempt + 1); }
    retrySoon();
    setSync(code === 'quota_exceeded' ? 'err' : 'offline', code);
  }
}
function setSync(s, code) {
  const was = syncState; syncState = s;
  if (s === 'offline') { if (was !== 'offline') toast('No signal. Your sets are saved and will sync later.', 3000); return; }
  if (s === 'ok' && was === 'offline') toast('Back online. Everything is synced.');
  if (s === 'err') toast(code === 'quota_exceeded' ? 'Storage is full. Export your data, then delete old workouts.' : 'Couldn’t save to your account. Your data is kept on this device and will retry.');
}
function allPaths() {
  const months = new Set(Object.values(S.workouts).map(w => monthPath(w.date)));
  return ['jd/meta', 'jd/weights', 'jd/steps', 'jd/active', ...months];
}
async function loadCloud() {
  const [m, w, s, a, months] = await Promise.all([DB.doc('jd/meta').get(), DB.doc('jd/weights').get(), DB.doc('jd/steps').get(), DB.doc('jd/active').get(), DB.collection('months').get()]);
  if (!m.exists) return false;
  const md = clone(m.data());
  const ns = Object.assign(freshState(), { v: md.v, profile: Object.assign(freshState().profile, md.profile), splits: md.splits || [], rotation: md.rotation || [], customEx: md.customEx || [], setup: md.setup || {}, meas: md.meas || {}, imported: md.imported, created: md.created });
  ns.weights = w.exists ? clone(w.data().e || {}) : {};
  ns.steps = s.exists ? clone(s.data().e || {}) : {};
  ns.workouts = {};
  for (const d of months.docs) Object.assign(ns.workouts, clone(d.data().w || {}));
  const ca = a.exists ? clone(a.data().a || null) : null;
  // Anything saved on this phone but not yet in the account wins over the cloud copy (offline sets, edits made while this load ran).
  const mine = new Set([...pend(), ...dirty, ...inflight]);
  if (S) for (const p of mine) {
    if (p === 'jd/meta') for (const k of ['v', 'profile', 'splits', 'rotation', 'customEx', 'setup', 'meas', 'imported', 'created']) ns[k] = S[k];
    // Merged like a save (two phones): the cloud's other entries stay unless this phone deleted them or a replace is pending.
    else if (p === 'jd/weights' || p === 'jd/steps') { const k = p === 'jd/weights' ? 'weights' : 'steps', lt = tombs()[p] || {};
      if (noMerge().has(p)) ns[k] = S[k]; else { for (const d in lt) delete ns[k][d]; Object.assign(ns[k], S[k]); } }
    else if (p.startsWith('months/')) {
      const m = p.slice(7), lt = tombs()[p] || {}, nm = noMerge().has(p);
      for (const [id, w] of Object.entries(ns.workouts)) if (w.date.slice(0, 7) === m && (nm || id in lt)) delete ns.workouts[id];
      for (const w of Object.values(S.workouts)) if (w.date.slice(0, 7) === m) ns.workouts[w.id] = w;
    }
  }
  // keep whichever in-progress workout was touched last (and never replace one that hasn't synced yet)
  if (mine.has('jd/active')) { /* local A wins */ }
  else if (!A || (ca && (ca.touched || 0) > (A.touched || 0))) A = ca;
  else if (A && !ca && a.exists && (a.data().t || 0) > (A.touched || 0)) A = null;
  S = ns; if (renameLifts(S, A)) { invalidate(); persist(...allPaths()); }
  invalidate();
  return true;
}

// Lifts that were renamed or merged (Job, 16 Oct: Tricep Vulken is the same lift as Single-Arm Tricep, the one-arm cable pushdown).
// Runs on every load; the old name is kept on the entry as "was".
// 2 Nov: Job folded Single-Arm Tricep into Tricep Pushdown (one arm = Tricep Pushdown split into Left and Right), history and all.
const RENAMED = { 'Tricep Vulken': 'Tricep Pushdown', 'Single-Arm Tricep': 'Tricep Pushdown' };
function renameLifts(st, act) {
  if (!st || !(st.profile && st.profile.owner)) return false; // Job's own lifts only
  let n = 0;
  const fix = e => { if (!e || !e.name) return; const b = baseName(e.name), to = RENAMED[b]; if (!to) return; e.was = e.was || b; e.name = to + e.name.slice(b.length); n++; };
  for (const w of Object.values(st.workouts || {})) (w.ex || []).forEach(fix);
  for (const sp of st.splits || []) { const c = n; (sp.ex || []).forEach(fix); if (n > c) { const seen = new Set(); sp.ex = sp.ex.filter(e => !seen.has(e.name) && seen.add(e.name)); } }
  if (act) (act.ex || []).forEach(fix);
  for (const [from, to] of Object.entries(RENAMED)) {
    if (st.customEx) st.customEx = st.customEx.filter(e => e.name !== from);
    for (const k of ['setup']) if (st[k] && st[k][from] && !st[k][to]) { st[k][to] = st[k][from]; delete st[k][from]; n++; }
    const rb = st.profile && st.profile.restBy; if (rb && rb[from] != null) { if (rb[to] == null) rb[to] = rb[from]; delete rb[from]; n++; }
  }
  // 23 Nov (Job): Lateral Raise is done on the cable, not a band; Incline Press history is the machine. Old global equipment picks fixed once.
  if (!st.profile.eqFix1) {
    st.profile.eqFix1 = 1; n++;
    const lr = (st.customEx || []).find(e => e.name === 'Lateral Raise'); if (lr && lr.equip === 'band') lr.equip = 'cable';
    if (st.customEx) st.customEx = st.customEx.filter(e => !(e.name === 'Incline Press' && e.equip !== 'machine'));
  }
  // 23 Nov (Job): all Leg Press history is the plate-loaded machine, so that becomes the usual equipment for it.
  if (!st.profile.eqFix2) {
    st.profile.eqFix2 = 1; n++; st.customEx = (st.customEx || []).filter(e => e.name !== 'Leg Press'); st.customEx.push({ name: 'Leg Press', muscle: 'Quads', equip: 'plate' });
  }
  // 23 Nov (Job): Leg Press logged as the pin-loaded machine counts as plate-loaded too.
  if (!st.profile.eqFix3) {
    st.profile.eqFix3 = 1; n++;
    const lp = e => { if (e && e.name && liftName(e.name) === 'Leg Press' && eqOf(e.name) === 'machine') e.name = withEq(e.name, 'plate'); };
    for (const w of Object.values(st.workouts || {})) (w.ex || []).forEach(lp);
    if (act) (act.ex || []).forEach(lp);
    if (st.profile.eqLast && st.profile.eqLast['Leg Press'] === 'machine') delete st.profile.eqLast['Leg Press'];
  }
  // 24 Nov (Job): back to plates only on Job's account; Job ticks "Include the bar" per lift. Undoes the short-lived barFix1.
  if (st.profile.barFix1 && !st.profile.barFix2) { st.profile.barFix2 = 1; n++; if (st.profile.barW === 20) st.profile.barW = 0; }
  // 24 Nov (Job): EZ curl bar and trap bar became equipment; sessions logged with them as a barbell attachment move with them.
  if (!st.profile.eqFix4) {
    st.profile.eqFix4 = 1; n++;
    const bars = e => { if (!e || !e.name) return; const m = noSide(e.name).match(/^(.*?)(\s*\(Barbell\))?\s*\((EZ bar|Trap bar|Olympic bar)\)$/); if (!m) return;
      if (!m[2] && (/\)$/.test(m[1]) || !['barbell', 'ez', 'trap'].includes(eqDefault(m[1])))) return; // a cable's EZ bar handle stays an attachment
      const sd = e.name.slice(noSide(e.name).length), q = { 'EZ bar': 'ez', 'Trap bar': 'trap' }[m[3]];
      e.name = (q ? m[1] + ' (' + EQ_LBL[q] + ')' : m[1] + (m[2] ? ' (Barbell)' : '')) + sd; };
    for (const w of Object.values(st.workouts || {})) (w.ex || []).forEach(bars);
    if (act) (act.ex || []).forEach(bars);
    for (const k of ['barBy', 'eqLast', 'attLast']) { const o = st.profile[k]; if (!o) continue; for (const x of Object.keys(o)) if (/\((EZ bar|Trap bar|Olympic bar)\)/.test(x) || /\|barbell$/.test(x) && ['ez', 'olympic', 'trap'].includes(o[x])) delete o[x]; }
  }
  // 24 Nov (Job): every Preacher Curl session before today was on the pin-loaded machine.
  if (!st.profile.eqFix5) {
    st.profile.eqFix5 = 1; n++;
    for (const w of Object.values(st.workouts || {})) if (w.date < '2026-11-24') (w.ex || []).forEach(e => { if (e && e.name && liftName(e.name) === 'Preacher Curl') e.name = mkName('Preacher Curl', 'machine', null, sideOf(e.name)); });
  }
  // 26 Nov (Job): Incline Press before 25 Nov was on the Smith machine; 25 and 26 Nov were the plate-loaded machine.
  if (!st.profile.eqFix6) {
    st.profile.eqFix6 = 1; n++;
    const ip = (e, d) => { if (!e || !e.name || liftName(e.name) !== 'Incline Press') return; if (['dumbbell', 'barbell'].includes(eqOf(e.name))) return; // plain = the machine
      e.name = mkName('Incline Press', d < '2026-11-25' ? 'smith' : 'plate', null, sideOf(e.name)); };
    for (const w of Object.values(st.workouts || {})) if (w.date <= '2026-11-26') (w.ex || []).forEach(e => ip(e, w.date));
    if (act && (!act.date || act.date >= '2026-11-25')) (act.ex || []).forEach(e => ip(e, act.date || '2026-11-26'));
    st.profile.eqLast = { ...(st.profile.eqLast || {}), 'Incline Press': 'plate' };
  }
  // 26 Nov (Job): correction, the Smith never went past 60 kg; the 23 Nov session (90 kg) was the plate-loaded machine too.
  if (!st.profile.eqFix7) {
    st.profile.eqFix7 = 1; n++;
    for (const w of Object.values(st.workouts || {})) if (w.date >= '2026-11-21' && w.date <= '2026-11-26') (w.ex || []).forEach(e => { if (e && e.name && liftName(e.name) === 'Incline Press' && eqOf(e.name) === 'smith') e.name = mkName('Incline Press', 'plate', null, sideOf(e.name)); });
  }
  // A variant that matches the lift's usual equipment is just the plain lift.
  const plain = e => { if (!e || !e.name) return; const q = eqOf(e.name); if (q && q === eqDefault(e.name)) { e.name = withEq(e.name, q); n++; } };
  for (const w of Object.values(st.workouts || {})) (w.ex || []).forEach(plain);
  if (act) (act.ex || []).forEach(plain);
  return n > 0;
}
// ---------- derived index ----------
const e1 = s => s.w * (1 + s.r / 30);
const validSet = s => s && s.w != null && s.r != null && s.r > 0 && s.t !== 'warm';
const setVol = s => (s.w != null && s.r != null && s.t !== 'warm') ? s.w * s.r : 0;
const exVol = sets => sets.reduce((a, s) => a + setVol(s), 0);
function topSet(sets) { let b = null; for (const s of sets) if (validSet(s) && (!b || s.w > b.w || (s.w === b.w && s.r > b.r))) b = s; return b; }
function maxE1(sets) { let m = 0; for (const s of sets) if (validSet(s)) m = Math.max(m, e1(s)); return m; }
// pr:start
const emptyBest = () => ({ maxW: 0, e1: 0, vol: 0, rep: {}, n: 0 });
function prTypes(s, b) {
  if (!validSet(s) || s.sp || !b || b.n === 0) return []; // spotted sets (v189) aren't clean PRs
  const t = [];
  if (s.w > b.maxW + 1e-9 && s.r >= (b.rep[b.maxW] || 0)) t.push('Heaviest'); // heavier AND at least as many reps as your old heaviest set
  if (e1(s) > b.e1 + 0.05) t.push('e1RM');
  if (b.rep[s.w] != null && s.r > b.rep[s.w]) t.push('Reps');
  return t;
}
function applyBest(s, b) {
  if (!validSet(s) || s.sp) return;
  b.maxW = Math.max(b.maxW, s.w); b.e1 = Math.max(b.e1, e1(s)); b.vol = Math.max(b.vol, s.w * s.r);
  b.rep[s.w] = Math.max(b.rep[s.w] || 0, s.r);
}
// pr:end
const sortW = (a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : (a.start || 0) - (b.start || 0);
function ix() {
  if (IX) return IX;
  const ws = Object.values(S.workouts).sort(sortW);
  const hist = {}, best = {}, prs = [];
  // One PR per exercise per session: left and right sides count as one lift, and only the strongest kind is kept.
  const RANK = { Heaviest: 3, e1RM: 2, Reps: 1 };
  for (const w of ws) {
    if (w.skipped) continue;
    const cand = {};
    for (const e of w.ex) {
      const b = best[e.name] || (best[e.name] = emptyBest());
      (hist[e.name] || (hist[e.name] = [])).push({ date: w.date, wid: w.id, sets: e.sets, note: e.note, top: topSet(e.sets), vol: exVol(e.sets), e1: maxE1(e.sets) });
      const types = new Set(); let star = null;
      for (const s of e.sets) { const t = prTypes(s, b); if (t.length) { t.forEach(x => types.add(x)); if (!star || e1(s) > e1(star)) star = s; } }
      if (types.size) {
        const top = [...types].sort((x, y) => RANK[y] - RANK[x])[0], k = baseName(e.name), c = cand[k];
        if (!c || RANK[top] > RANK[c.types[0]] || (RANK[top] === RANK[c.types[0]] && e1(star) > e1(c.set))) cand[k] = { date: w.date, wid: w.id, ex: e.name, set: star, types: [top] };
      }
      e.sets.forEach(s => applyBest(s, b));
      b.n++;
    }
    prs.push(...Object.values(cand));
  }
  IX = { ws, hist, best, prs };
  return IX;
}
// During a workout, last time = last time at this gym (Job, 23 Nov). At another gym: your last session there, else your main gym.
// At your main gym, other gyms never move your numbers. Sessions with no gym count as the main gym.
const gymBucket = wid => { const w = S.workouts[wid], m = gymMainId(); return w && w.gym && w.gym !== m ? w.gym : 'main'; };
const curBucket = () => { if (!A || !A.gym) return 'main'; const m = gymMainId(); return m && A.gym !== m ? A.gym : 'main'; };
// Sessions in a deload week never become "last time", so a light week doesn't drag your numbers down (GymMane idea, Job 5 Dec).
const isDeload = date => (S.profile.deloadWeeks || []).includes(mondayOf(date));
const lastSession = name => {
  let h = ix().hist[name]; if (!h || !h.length) return null;
  if ((S.profile.deloadWeeks || []).length) { const n = h.filter(x => !isDeload(x.date)); if (n.length) h = n; }
  if (!A || !(S.workouts && Object.values(S.workouts).some(w => w.gym))) return h[h.length - 1];
  const b = curBucket(), at = k => { for (let i = h.length - 1; i >= 0; i--) if (gymBucket(h[i].wid) === k) return h[i]; return null; };
  return at(b) || (b !== 'main' && at('main')) || h[h.length - 1];
};
// "Remember for this gym": a starting weight you saved for a lift at a gym that isn't your main one.
const gymPin = name => { const b = curBucket(); return b === 'main' ? null : ((S.profile.gymW || {})[b] || {})[baseName(name)] || null; };
const splitById = id => S.splits.find(s => s.id === id);
const wSplit = w => (w.splitId && splitById(w.splitId)) || S.splits.find(s => s.name === w.splitName);
function lastOfSplit(sp) { const ws = ix().ws; for (let i = ws.length - 1; i >= 0; i--) { const w = ws[i]; if (!w.skipped && (w.splitId === sp.id || (!w.splitId && w.splitName === sp.name))) return w; } return null; }
const wVol = w => w.ex.reduce((a, e) => a + exVol(e.sets), 0);
const wSets = w => w.ex.reduce((a, e) => a + e.sets.filter(s => s.t !== 'warm').length, 0);
function nextSplit() {
  const order = S.rotation.map(splitById).filter(s => s && !s.archived);
  if (!order.length) return S.splits.find(s => !s.archived) || null;
  const ws = ix().ws, reset = S.profile.rotReset;
  for (let i = ws.length - 1; i >= 0; i--) {
    const w = ws[i]; if (w.skipped) continue;
    if (reset && w.id === reset) return order[0]; // rotation was re-ordered after this workout (Job, 19 Oct): start from the top
    const k = order.findIndex(s => s.id === w.splitId || (!w.splitId && s.name === w.splitName));
    if (k >= 0) return order[(k + 1) % order.length];
  }
  return order[0];
}

// ---------- weights ----------
const weightList = () => Object.entries(S.weights).map(([d, e]) => ({ d, w: e.w, src: e.src })).sort((a, b) => a.d < b.d ? -1 : 1);
const bwRaw = v => (v < 0 ? '−' : '') + Math.abs(v).toFixed(1);
function firstWeight() { const l = weightList(); return l.length ? l[0] : null; }
function latestWeight() { const l = weightList(); return l.length ? l[l.length - 1] : null; }
function weightOn(date) { let r = null; for (const e of weightList()) { if (e.d <= date) r = e; else break; } return r; }
function avg7(date = today()) {
  const l = weightList().filter(e => e.d <= date && daysBetween(e.d, date) < 7);
  return l.length ? l.reduce((a, e) => a + e.w, 0) / l.length : null;
}
function trendSeries(list) {
  const out = []; let t = null, pd = null;
  for (const e of list) {
    if (t == null) t = e.w; else { const k = 1 - Math.exp(-Math.max(1, daysBetween(pd, e.d)) / 10); t = t + k * (e.w - t); }
    pd = e.d; out.push({ x: ts(e.d), y: t });
  }
  return out;
}

// ---------- units ----------
const LB = 2.20462;
const U = () => S.profile.unit;
const trim = v => String(+(+v).toFixed(2));
function dw(kg) { if (kg == null) return '?'; return U() === 'lb' ? trim(Math.round(kg * LB * 10) / 10) : trim(Math.round(kg * 100) / 100); }
const toKg = v => U() === 'lb' ? v / LB : v;
const dvol = kg => n0(U() === 'lb' ? kg * LB : kg);
const setStr = s => s ? dw(s.w) + '×' + (s.r == null ? '?' : s.r) : '—';
function delta(a, b, fmt = v => trim(v), unit = '') {
  if (a == null || b == null) return '';
  const d = a - b;
  if (Math.abs(d) < 1e-6) return `<span class="neu">same</span>`;
  return `<span class="${d > 0 ? 'pos' : 'neg'}">${d > 0 ? '▲' : '▼'} ${fmt(Math.abs(d))}${unit}</span>`;
}
const fmtW = v => dw(v);
// body weight: always one decimal, real minus sign
function bw(kg, signed) { if (kg == null) return '—'; const v = U() === 'lb' ? kg * LB : kg; const t = Math.abs(v).toFixed(1); return (v < -0.05 ? '−' : signed && v > 0.05 ? '+' : '') + t; }
const e1f = kg => kg ? trim(Math.round((U() === 'lb' ? kg * LB : kg) * 10) / 10) : '—';
function wdelta(a, b) { if (a == null || b == null) return ''; const d = a - b; if (Math.abs(d) < 0.05) return '<span class="neu">= 0.0</span>'; return `<span class="sec">${d > 0 ? '▲' : '▼'} ${bw(Math.abs(d))}</span>`; }

// ---------- icons ----------
const I = {
  swap: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M7 4L3 8l4 4M3 8h14M17 20l4-4-4-4M21 16H7"/></svg>',
  wrench: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0"/><circle cx="16" cy="6" r="2"/><circle cx="10" cy="12" r="2"/><circle cx="18" cy="18" r="2"/></svg>',
  today: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z"/></svg>',
  splits: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M6.5 6.5v11M17.5 6.5v11M3 9.5v5M21 9.5v5M6.5 12h11"/></svg>',
  plus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
  play: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.5-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5z"/></svg>',
  progress: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 17l5-5 4 4 8-9"/><path d="M15 7h5v5"/></svg>',
  friends: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c1-3.6 3.6-5.5 6.5-5.5s5.5 1.9 6.5 5.5"/><path d="M16 4.6a3.5 3.5 0 0 1 0 6.8M18.5 14.8c1.5.8 2.5 2.5 3 5.2"/></svg>',
  me: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/></svg>',
  check: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
  right: '<svg class="chev" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M9 6l6 6-6 6"/></svg>',
  left: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M15 6l-6 6 6 6"/></svg>',
  down: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 9l6 6 6-6"/></svg>',
  more: '<svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor"><circle cx="5" cy="12" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="19" cy="12" r="1.8"/></svg>',
  grip: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M5 8h14M5 12h14M5 16h14"/></svg>',
  up1: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 15l6-6 6 6"/></svg>',
  dn1: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 9l6 6 6-6"/></svg>',
  x: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>',
};

// ---------- charts ----------
let chartSeq = 0;
const CH = {};
const chartW = () => Math.max(260, Math.min(528, ($('#screen') || document.body).clientWidth - 2 * 16 - 34));
function niceTicks(lo, hi, n = 3) {
  const span = hi - lo || 1, raw = span / n, mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map(m => m * mag).find(s => s >= raw) || raw;
  const out = []; for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) out.push(+v.toFixed(6));
  return out;
}
// Theme art in the gap between two lines (Job, 8 Nov): Skyline web, Agent scan lines, Summit ridges, Boulder wall with holds.
// Seeded so it doesn't jump on every redraw. Faded from the top line down.
function themeArt(W, h, hubs) {
  let n = 7; const R = (a, b) => { n = (n * 9301 + 49297) % 233280; return a + n / 233280 * (b - a); };
  const t = theme(); let f = '';
  if (t === 'spidey') {
    // one web per gap between the lines, centred where that gap is widest, on its lower edge, fanning up into it
    hubs.forEach(([cx, by, up]) => { const sp = [...Array(11)].map((_, i) => (up ? Math.PI : 0) + i * Math.PI / 10);
      sp.forEach(a => { f += `<path d="M${cx.toFixed(1)},${by.toFixed(1)} L${(cx + 600 * Math.cos(a)).toFixed(1)},${(by + 600 * Math.sin(a)).toFixed(1)}"/>`; });
      for (let k = 1; k <= 14; k++) { const r = k * 26; let d = ''; sp.forEach((a, i) => { const x = cx + r * Math.cos(a), y = by + r * Math.sin(a); if (!i) d = `M${x.toFixed(1)},${y.toFixed(1)}`; else { const m = (a + sp[i - 1]) / 2, q = r * .93; d += ` Q${(cx + q * Math.cos(m)).toFixed(1)},${(by + q * Math.sin(m)).toFixed(1)} ${x.toFixed(1)},${y.toFixed(1)}`; } }); f += `<path d="${d}"/>`; } });
    return [`<g stroke="#fff" stroke-width=".7" fill="none" opacity=".5">${f}</g>`, 0];
  }
  if (t === 'mono') { for (let y = 0; y < h; y += 4) f += `<rect x="0" y="${y}" width="${W}" height="1.6"/>`; return [`<rect width="${W}" height="${h}" fill="#8E1222" opacity=".28"/><g fill="#C42035" opacity=".45">${f}</g>`, 0]; }
  if (t === 'cliffs') {
    const ridge = (y0, amp, seed, c) => { let d = `M0,${h} L0,${y0}`; for (let x = 0; x <= W; x += 8) d += ` L${x},${(y0 - amp * Math.abs(Math.sin((x + seed) / 38)) - amp * .35 * Math.sin((x + seed) / 13)).toFixed(1)}`; return `<path d="${d} L${W},${h} Z" fill="${c}"/>`; };
    return [`<g opacity=".7"><rect width="${W}" height="${h}" fill="#A9C6DA"/>${ridge(h * .45, 22, 0, '#8FA9BC')}${ridge(h * .62, 18, 60, '#7A8F9D')}${ridge(h * .8, 14, 20, '#8A5A40')}</g>`, 0];
  }
  // Boulder: an off-white wall with a grid of bolt holes, a few holds scattered unevenly
  let holes = ''; for (let y = 6; y < h; y += 14) for (let x = 6 + (y / 14 % 2) * 7; x < W; x += 14) holes += `<circle cx="${x}" cy="${y}" r=".9"/>`;
  const cols = ['#E8A23B', '#4BA3C7', '#D9534F', '#6C3FD6', '#3E9E6A', '#E84F8A'];
  for (let gy = 16, r = 0; gy < h; gy += 26, r++) for (let gx = 12 + (r % 2) * 19; gx < W; gx += 38) {
    if (R(0, 1) < .2) continue; // spread out, not a grid
    const x = gx + R(-17, 17), y = gy + R(-11, 11), c = cols[Math.floor(R(0, cols.length))], z = R(3, 5.5), rot = R(-35, 35).toFixed(0), kind = Math.floor(R(0, 6));
    // jug, crimp, sloper, pinch, pocket, undercling
    const shape = [
      `<path d="M${-z},0 Q${-z},${-z * 1.1} 0,${-z * 1.1} Q${z},${-z * 1.1} ${z},0 Q${z * .4},${-z * .35} 0,${-z * .3} Q${-z * .4},${-z * .35} ${-z},0 Z"/>`,
      `<path d="M${-z * 1.3},0 L${z * 1.3},${-z * .15} L${z * 1.1},${z * .35} L${-z * 1.2},${z * .4} Z"/>`,
      `<ellipse rx="${z * 1.15}" ry="${z * .8}"/>`,
      `<path d="M0,${-z * 1.3} Q${z * .7},0 0,${z * 1.3} Q${-z * .7},0 0,${-z * 1.3} Z"/>`,
      `<circle r="${z * .85}"/><circle r="${z * .35}" fill="#3A332C" opacity=".55"/>`,
      `<path d="M${-z},0 Q${-z},${z * 1.1} 0,${z * 1.1} Q${z},${z * 1.1} ${z},0 Q${z * .4},${z * .35} 0,${z * .3} Q${-z * .4},${z * .35} ${-z},0 Z"/>`][kind];
    f += `<g transform="translate(${x.toFixed(1)},${y.toFixed(1)}) rotate(${rot})" fill="${c}" stroke="${c}" stroke-width="1.5" stroke-linejoin="round">${shape}${kind === 4 ? '' : '<circle r="1.2" fill="#3A332C" stroke="none" opacity=".6"/>'}</g>`;
  }
  return [`<rect width="${W}" height="${h}" fill="#E6E0D4"/><g fill="#6B6157" opacity=".55">${holes}</g><defs><linearGradient id="hfG" gradientUnits="userSpaceOnUse" x1="0" y1="${hubs[0][1] - 110}" x2="0" y2="${hubs[0][1]}"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient><mask id="hfM"><rect width="${W}" height="${h}" fill="url(#hfG)"/></mask></defs><g opacity=".65" mask="url(#hfM)">${f}</g>`, .85];
}
function lineChart({ series, h = 170, yfmt = v => trim(v), xfmt = t => fmtDate(ymd(new Date(t))), area = true, w, art }) {
  const W = w || chartW(), id = 'c' + (++chartSeq);
  const all = series.flatMap(s => s.pts);
  if (all.length === 0) return '<div class="empty">Nothing logged in this range yet.</div>';
  let x0 = Math.min(...all.map(p => p.x)), x1 = Math.max(...all.map(p => p.x));
  let y0 = Math.min(...all.map(p => p.y)), y1 = Math.max(...all.map(p => p.y));
  if (x1 === x0) { x0 -= DAY; x1 += DAY; }
  const yp = (y1 - y0) * 0.12 || Math.max(1, y1 * 0.05); y0 -= yp; y1 += yp;
  const pl = 4, pr = 34, pt = 10, pb = 22;
  const X = t => pl + (t - x0) / (x1 - x0) * (W - pl - pr), Y = v => pt + (1 - (v - y0) / (y1 - y0)) * (h - pt - pb);
  let g = '';
  for (const v of niceTicks(y0, y1)) g += `<line x1="${pl}" x2="${W - pr}" y1="${Y(v)}" y2="${Y(v)}" stroke="var(--border)" stroke-width="1" stroke-dasharray="2 4"/><text x="${W - pr + 6}" y="${Y(v) + 3}">${esc(yfmt(v))}</text>`;
  const xt = [x0, (x0 + x1) / 2, x1];
  xt.forEach((t, i) => { g += `<text x="${X(t)}" y="${h - 6}" text-anchor="${i === 0 ? 'start' : i === 2 ? 'end' : 'middle'}">${esc(xfmt(t))}</text>`; });
  let body = '', defs = '';
  const mapped = series.map((s, si) => {
    const pts = s.pts.slice().sort((a, b) => a.x - b.x).map(p => ({ ...p, px: X(p.x), py: Y(p.y) }));
    if (!pts.length) return { ...s, pts };
    const d = pts.map((p, i) => (i ? 'L' : 'M') + p.px.toFixed(1) + ' ' + p.py.toFixed(1)).join(' ');
    if (area && !art && si === 0 && !s.noArea) {
      defs += `<linearGradient id="${id}g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${s.color}" stop-opacity=".28"/><stop offset="1" stop-color="${s.color}" stop-opacity="0"/></linearGradient>`;
      body += `<path d="${d} L${pts[pts.length - 1].px} ${h - pb} L${pts[0].px} ${h - pb} Z" fill="url(#${id}g)" stroke="none"/>`;
    }
    if (!s.dotsOnly) body += `<path ${s.dash ? '' : 'class="draw" pathLength="1"'} d="${d}" fill="none" stroke="${s.color}" stroke-width="${s.width || 2}" stroke-linejoin="round" stroke-linecap="round" ${s.dash ? 'stroke-dasharray="4 4"' : ''} opacity="${s.opacity || 1}"/>`;
    if (s.dots) for (const p of pts) body += p.hollow ? `<circle cx="${p.px}" cy="${p.py}" r="3" fill="var(--surface)" stroke="${s.color}" stroke-width="1.5"/>` : `<circle cx="${p.px}" cy="${p.py}" r="2.6" fill="${s.color}" stroke="none"/>`;
    const L = pts[pts.length - 1];
    if (!s.noEnd) body += `<circle cx="${L.px}" cy="${L.py}" r="4.5" fill="${s.color}" stroke="var(--surface)" stroke-width="2"/>`;
    return { ...s, pts };
  });
  // art: fill the gap below the last series and above the first one, nothing outside it
  if (art && mapped[mapped.length - 1].pts.length > 1 && (art === 'base' || (mapped.length > 1 && mapped[0].pts.length > 1))) {
    const top = mapped[mapped.length - 1].pts, bot = art === 'base' ? [{ px: top[0].px, py: h - pb }, { px: top[top.length - 1].px, py: h - pb }] : mapped[0].pts, pd = a => a.map((p, i) => (i ? 'L' : 'M') + p.px.toFixed(1) + ' ' + p.py.toFixed(1)).join(' ');
    // gaps between the lines: split where they cross, and centre a hub in the middle of each gap on its lower line
    const yb = x => { for (let i = 1; i < bot.length; i++) if (x <= bot[i].px) { const a = bot[i - 1], b = bot[i]; return a.py + (b.py - a.py) * (x - a.px) / ((b.px - a.px) || 1); } return bot[bot.length - 1].py; };
    const runs = []; top.forEach(p => { const up = yb(p.px) - p.py >= 0, r = runs[runs.length - 1]; if (!r || r.up !== up) runs.push({ up, ps: [p] }); else r.ps.push(p); });
    // a gap only gets its own web if it's roomy; small ones just show part of a neighbour's web (Job, 8 Nov)
    runs.forEach(r => { r.gap = Math.max(...r.ps.map(p => Math.abs(yb(p.px) - p.py))); });
    const big = Math.max(...runs.map(r => r.gap));
    const hubs = runs.filter(r => r.ps.length > 1 && (r.gap >= 45 || r.gap === big)).map(r => { const x = (r.ps[0].px + r.ps[r.ps.length - 1].px) / 2, p = r.ps.reduce((a, b) => Math.abs(b.px - x) < Math.abs(a.px - x) ? b : a); return [p.px, Math.max(yb(p.px), p.py), true]; });
    const [fill, end] = themeArt(W, h, hubs.filter(Boolean).length ? hubs.filter(Boolean) : [[W / 2, h - pb, true]]), ty = Math.min(...top.map(p => p.py), ...bot.map(p => p.py)), byy = Math.max(...top.map(p => p.py), ...bot.map(p => p.py));
    // the band between the two lines, whichever is on top (Job, 8 Nov: keep it when they cross)
    const back = bot.slice().reverse().map(p => 'L' + p.px.toFixed(1) + ' ' + p.py.toFixed(1)).join(' ');
    defs += `<clipPath id="${id}u"><path d="${pd(top)} ${back} Z"/></clipPath>
      <linearGradient id="${id}f" gradientUnits="userSpaceOnUse" x1="0" y1="${ty}" x2="0" y2="${byy}"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#fff" stop-opacity="${end}"/></linearGradient><mask id="${id}m"><rect width="${W}" height="${h}" fill="url(#${id}f)"/></mask>`;
    body = `<g clip-path="url(#${id}u)"><g mask="url(#${id}m)">${fill}</g></g>` + body;
  }
  CH[id] = { W, h, pt, pb, series: mapped, yfmt, xfmt };
  return `<div class="chart" data-chart="${id}"><svg viewBox="0 0 ${W} ${h}" height="${h}" role="img" aria-label="Chart"><defs>${defs}</defs>${g}${body}<line class="scrub" x1="0" x2="0" y1="${pt}" y2="${h - pb}" stroke="var(--text2)" stroke-width="1" opacity="0"/></svg><div class="tip" hidden></div></div>`;
}
function barChart({ bars, h = 150, yfmt = v => n0(v), line, color = 'var(--text2)', hiColor = 'var(--text)', w }) {
  const W = w || chartW(), id = 'c' + (++chartSeq);
  if (!bars.length) return '<div class="empty">Nothing logged in this range yet.</div>';
  const max = Math.max(1, ...bars.map(b => b.v), ...(line || []).filter(v => v != null)) * 1.1;
  const pl = 2, pr = 34, pt = 10, pb = 22, bw = (W - pl - pr) / bars.length;
  const Y = v => pt + (1 - v / max) * (h - pt - pb);
  let g = '';
  for (const v of niceTicks(0, max)) g += `<line x1="${pl}" x2="${W - pr}" y1="${Y(v)}" y2="${Y(v)}" stroke="var(--border)" stroke-dasharray="2 4"/><text x="${W - pr + 6}" y="${Y(v) + 3}">${esc(yfmt(v))}</text>`;
  let body = '';
  const pts = bars.map((b, i) => {
    const x = pl + i * bw + bw * 0.18, wd = Math.max(2, bw * 0.64), y = Y(b.v);
    body += `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${wd.toFixed(1)}" height="${Math.max(0, h - pb - y).toFixed(1)}" rx="${Math.min(4, wd / 2)}" fill="${b.hi ? hiColor : color}" opacity="${b.hi ? 1 : .55}"/>`;
    return { px: x + wd / 2, py: y, x: i, y: b.v, label: b.label, tip: b.tip };
  });
  const step = Math.ceil(bars.length / 4);
  bars.forEach((b, i) => { if (b.label && (i % step === 0 || i === bars.length - 1) && (i === bars.length - 1 || bars.length - 1 - i >= step / 2 || i % step === 0)) g += `<text x="${pts[i].px}" y="${h - 6}" text-anchor="middle">${esc(b.label)}</text>`; });
  if (line) {
    const lp = line.map((v, i) => v == null ? null : [pts[i].px, Y(v)]).filter(Boolean);
    if (lp.length > 1) body += `<path d="${lp.map((p, i) => (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join(' ')}" fill="none" stroke="var(--accent)" stroke-width="2" stroke-linejoin="round"/>`;
  }
  CH[id] = { W, h, pt, pb, bars: pts, yfmt };
  return `<div class="chart" data-chart="${id}"><svg viewBox="0 0 ${W} ${h}" height="${h}" role="img" aria-label="Bar chart">${g}${body}<line class="scrub" x1="0" x2="0" y1="${pt}" y2="${h - pb}" stroke="var(--text2)" stroke-width="1" opacity="0"/></svg><div class="tip" hidden></div></div>`;
}
let lastScrubIdx = null;
function scrub(el, clientX) {
  const c = CH[el.dataset.chart]; if (!c) return;
  const r = el.getBoundingClientRect(); const x = (clientX - r.left) / r.width * c.W;
  let best = null, html = '';
  if (c.bars) {
    for (const p of c.bars) if (!best || Math.abs(p.px - x) < Math.abs(best.px - x)) best = p;
    html = esc(best.tip || ((best.label ? best.label + ' · ' : '') + c.yfmt(best.y)));
  } else {
    for (const s of c.series) for (const p of s.pts) if (!best || Math.abs(p.px - x) < Math.abs(best.px - x)) best = p;
    if (!best) return;
    html = esc(c.xfmt(best.x)) + c.series.filter(s => !s.noTip).map(s => {
      let q = null; for (const p of s.pts) if (!q || Math.abs(p.px - best.px) < Math.abs(q.px - best.px)) q = p;
      return q && Math.abs(q.px - best.px) < 6 ? ` · <span style="color:${s.color}">${esc(c.yfmt(q.y))}${q.hollow ? ' est.' : ''}</span>` : '';
    }).join('');
  }
  const ln = el.querySelector('.scrub'); ln.setAttribute('x1', best.px); ln.setAttribute('x2', best.px); ln.setAttribute('opacity', '.6');
  const tip = el.querySelector('.tip'); tip.hidden = false; tip.innerHTML = html;
  const pct = best.px / c.W * 100; tip.style.left = Math.min(82, Math.max(18, pct)) + '%';
  const key = el.dataset.chart + ':' + best.px; if (key !== lastScrubIdx) { lastScrubIdx = key; buzz(4); }
}
function endScrub(el) { const ln = el.querySelector('.scrub'); if (ln) ln.setAttribute('opacity', '0'); const t = el.querySelector('.tip'); if (t) t.hidden = true; }

// ---------- toast & sheets ----------
let toastT = null;
let SCR_KEY = '';
function screenChanged() { const top = NAV.stack[NAV.stack.length - 1], k = (top ? top.v : NAV.tab) + '|' + (A && A.open ? (A.view || 'log') : ''); if (k !== SCR_KEY) { SCR_KEY = k; document.querySelectorAll('.toast, .cele, #coach').forEach(t => t.remove()); } }
// undo: optional function; adds an Undo button and keeps the toast up longer (deleting is forgiving, like Mail and Photos)
let TOAST_HOLD = 0; // a message that must not be covered by the caller's generic error right after it
function toast(html, ms = 2600, undo) {
  if (Date.now() < TOAST_HOLD) return;
  if (!undo && document.querySelector('.toast.has-undo')) return toastLater(html, ms); // never wipe an Undo before it can be tapped
  document.querySelectorAll('.toast, .cele').forEach(t => t.remove()); // one message at a time, newest wins (v178)
  if (!undo) ms = Math.min(ms, 4000);
  const t = document.createElement('div'); t.className = 'toast' + (undo ? ' has-undo' : ''); t.setAttribute('role', 'status'); t.innerHTML = undo ? `<span class="toast-msg">${html}</span>` : html;
  t.onclick = e => { if (!e.target.closest('.toast-undo')) t.remove(); };
  if (undo) { ms = Math.max(ms, 6000); const b = document.createElement('button'); b.className = 'toast-undo'; b.textContent = 'Undo'; b.onclick = () => { t.remove(); undo(); }; t.appendChild(b); }
  document.body.appendChild(t); clearTimeout(toastT); toastT = setTimeout(() => t.remove(), ms);
}
const SHEETS = [];
// Messages nobody tapped for (a friend's invite, a reaction, someone leaving) wait until the screen is clear: no pop-up,
// no other message, no tour or camera (Job, 9 Dec: pop-ups piling up). Only the newest waiting one is kept.
const busy = () => SHEETS.length || document.querySelector('.toast, .cele, #tour, #composer, #cropper, .cam, .idv');
let LATER = null;
// A pop-up nobody asked for opens only once the screen is clear, instead of closing what's there (tries for ~40 s).
const whenClear = (fn, wait = 700, k = 0) => setTimeout(() => { if (busy()) return k < 25 && whenClear(fn, 1500, k + 1); fn(); }, wait);
// One-time tips for gestures nobody would find, each shown once, at the moment it's useful.
function tipOnce(id, text) { const p = S && S.profile; if (!p || TOUR || (p.tips || {})[id]) return; p.tips = { ...(p.tips || {}), [id]: 1 }; persist('jd/meta'); toastLater(text, 4000); }
function toastLater(html, ms = 3000) {
  const first = !LATER; LATER = { html, ms, until: Date.now() + 20000 };
  if (!first) return;
  const tick = () => { const x = LATER; if (!x) return; if (Date.now() > x.until) { LATER = null; return; } if (busy()) return setTimeout(tick, 1200); LATER = null; toast(x.html, x.ms); };
  tick();
}
// Screen readers: every on/off switch is named after the text in its row (22 Oct a11y pass), wherever it is drawn
function nameSwitches(root) { root.querySelectorAll && root.querySelectorAll('[role="switch"]:not([aria-label])').forEach(b => { const r = b.closest('.xr, .row, label, li'); const g = r && r.querySelector('.grow'); const t = g ? (g.firstChild && g.firstChild.nodeType === 3 ? g.firstChild.textContent : g.textContent) : ''; if (t.trim()) b.setAttribute('aria-label', t.trim()); }); }
try { new MutationObserver(ms => ms.forEach(m => m.addedNodes.forEach(n => { if (n.nodeType === 1) nameSwitches(n.parentNode || n); }))).observe(document.documentElement, { childList: true, subtree: true }); } catch (e) {}
// One-tap Update (Job, 23 Oct): when a newer version has installed in the background, a small bar offers to load it.
// The open workout is saved locally, so reloading never loses sets. Checks again whenever the app comes back to the front.
let SW_REG = null;
function swRegister() {
  if (SW_REG) return; const had = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register('sw.js').then(r => { SW_REG = r; document.addEventListener('visibilitychange', () => { if (!document.hidden) r.update().catch(() => {}); }); setInterval(() => r.update().catch(() => {}), 30 * 60 * 1000); }).catch(() => {});
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (had) showUpdateBar(); });
}
function showUpdateBar() {
  if (document.getElementById('upd')) return;
  const el = document.createElement('div'); el.id = 'upd'; el.setAttribute('role', 'status');
  el.innerHTML = `<span>A new version of Job’s Done is ready.</span><button class="upd-go">Update</button><button class="upd-x" aria-label="Later">${I.x}</button>`;
  document.body.appendChild(el);
  el.querySelector('.upd-go').onclick = () => { try { lsSave(); } catch (e) {} location.reload(); };
  el.querySelector('.upd-x').onclick = () => el.remove();
}
let SH_HIST = false, SH_SKIP = 0, SH_T = 0;
// iPhone has no back button, and history entries switch on its own edge swipe, which fights ours and leaves a half-faded snapshot on screen (Job, 11 Dec). Android only.
const NO_HIST = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const shHist = () => { if (NO_HIST) return; clearTimeout(SH_T); SH_T = setTimeout(() => { try {
  const can = SHEETS.length || (A && A.open) || NAV.stack.length; // one spare history entry while there is somewhere to go back to, so Android back steps back
  if (can && !SH_HIST) { history.pushState({ jdSheet: 1 }, ''); SH_HIST = true; }
  else if (!can && SH_HIST) { SH_HIST = false; SH_SKIP++; history.back(); } } catch (e) {} }, 60); };
addEventListener('popstate', () => { if (SH_SKIP) { SH_SKIP--; return; } if (!SH_HIST) return; SH_HIST = false; if (SHEETS.length) closeSheet(); else if (A && A.open) minimizeWk(); else if (NAV.stack.length) back(); });
function openSheet(html, opts = {}) {
  const root = $('#sheets');
  // One pop-up at a time (Job, 23 Nov): a new sheet closes what's on screen. Confirm boxes sit over the sheet that asked.
  document.querySelectorAll('.toast, .cele').forEach(t => t.remove());
  if (!opts.over) SHEETS.slice().forEach(x => closeSheet(x));
  const wrap = document.createElement('div'); wrap.className = 'sheet-wrap';
  wrap.innerHTML = `<div class="scrim" data-a="closeSheet"></div><div class="sheet" role="dialog" aria-modal="true" aria-label="${esc(opts.label || 'Sheet')}"><div class="grab"></div><div class="sheet-body">${html}</div></div>`;
  root.appendChild(wrap);
  const sh = { el: wrap, opts, from: document.activeElement }; SHEETS.push(sh);
  dragToDismiss(sh);
  if (opts.mount) opts.mount(wrap.querySelector('.sheet-body'), sh);
  labelIcons(wrap);
  sheetInert(); shHist();
  const box = wrap.querySelector('.sheet'); box.tabIndex = -1;
  if (!wrap.contains(document.activeElement)) box.focus({ preventScroll: true }); // a mount that focuses its own input keeps it
  return sh;
}
// Only the top sheet is reachable: the page, the workout and sheets under it go inert (VoiceOver and Tab stay inside).
function sheetInert() {
  const top = SHEETS[SHEETS.length - 1];
  for (const id of ['app', 'wk']) { const n = document.getElementById(id); if (n) n.inert = !!top; }
  for (const s of SHEETS) s.el.inert = s !== top;
}
// Pull a sheet down to close it, like iOS sheets.
function dragToDismiss(sh) {
  const el = sh.el.querySelector('.sheet'); let y0 = null, x0 = 0, dy = 0, on = false;
  el.addEventListener('touchstart', e => { if (el.scrollTop > 0 || e.target.closest('.ruler, textarea, input, .plate-tray, .bar-wrap, .ph-crop')) { y0 = null; return; } y0 = e.touches[0].clientY; x0 = e.touches[0].clientX; dy = 0; on = false; }, { passive: true });
  el.addEventListener('touchmove', e => {
    if (y0 == null) return; const t = e.touches[0]; dy = t.clientY - y0;
    if (!on && (dy < 8 || Math.abs(t.clientX - x0) > dy)) { if (dy < -4) y0 = null; return; }
    on = true; el.style.transition = 'none'; el.style.transform = `translateY(${Math.max(0, dy)}px)`; if (e.cancelable) e.preventDefault();
  }, { passive: false });
  el.addEventListener('touchend', () => {
    if (!on) { y0 = null; return; }
    el.style.transition = 'transform .25s cubic-bezier(.2,.9,.25,1)';
    if (dy > 110) { el.style.transform = 'translateY(100%)'; setTimeout(() => closeSheet(sh), 200); } else el.style.transform = '';
    y0 = null; on = false;
  });
}
function closeSheet(sh) {
  sh = sh || SHEETS[SHEETS.length - 1]; if (!sh) return;
  const i = SHEETS.indexOf(sh); if (i < 0) return;
  SHEETS.splice(i, 1); sheetInert(); shHist();
  // Slide down for .15 s, then go (Reduce Motion: at once). The closing sheet takes no taps meanwhile.
  const el = sh.el; el.inert = true; el.classList.add('out');
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) el.remove(); else setTimeout(() => el.remove(), 150);
  const f = sh.from; if (!SHEETS.length && f && f.isConnected && f.focus) f.focus({ preventScroll: true });
  if (sh.opts.onClose) sh.opts.onClose();
}
function setSheet(sh, html) { const b = sh.el.querySelector('.sheet-body'); b.innerHTML = html; if (sh.opts.mount) sh.opts.mount(b, sh); }
// Swipe a split card left to reveal Delete (Job, 15 Oct)
function wireSwipe() {
  document.querySelectorAll('.swipe:not([data-w])').forEach(w => {
    w.dataset.w = 1; const c = w.querySelector('.card'); let x0 = null, y0 = 0, dx = 0, open = false, moved = false;
    c.addEventListener('touchstart', e => { x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; dx = open ? -96 : 0; moved = false; c.style.transition = 'none'; }, { passive: true });
    c.addEventListener('touchmove', e => {
      if (x0 == null) return; const mx = e.touches[0].clientX - x0, my = e.touches[0].clientY - y0;
      if (!moved && Math.abs(my) > Math.abs(mx) && Math.abs(my) > 6) { x0 = null; c.style.transition = ''; return; }
      if (Math.abs(mx) > 6) { moved = true; w.classList.add('sw'); }
      if (moved) { dx = Math.min(0, Math.max(-140, (open ? -96 : 0) + mx)); c.style.transform = `translateX(${dx}px)`; }
    }, { passive: true });
    c.addEventListener('touchend', () => { x0 = null; c.style.transition = ''; if (!moved) return; open = dx < -48; c.style.transform = open ? 'translateX(-96px)' : ''; w.classList.toggle('sw', open); });
    c.addEventListener('click', e => { if (moved || open) { e.stopPropagation(); e.preventDefault(); if (!moved) { open = false; c.style.transform = ''; w.classList.remove('sw'); } moved = false; } }, true);
  });
}
// Share a split by link (Job, 15 Oct): the split rides in the link itself, nothing is uploaded.
const toB64u = str => btoa(String.fromCharCode(...new TextEncoder().encode(str))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const fromB64u = t => new TextDecoder().decode(b64u(t));
function shareSplit(sp) {
  if (!sp) return;
  const tok = toB64u(JSON.stringify({ n: sp.name, c: sp.color, x: sp.ex.map(e => [e.name, e.sets, e.repMin, e.repMax, e.rest]) }));
  const url = location.origin + location.pathname + '#split=' + tok;
  if (navigator.share) return navigator.share({ title: sp.name + ' on Job’s Done', text: sp.name + ': ' + sp.ex.map(e => baseName(e.name)).join(', '), url }).catch(() => {});
  (navigator.clipboard ? navigator.clipboard.writeText(url) : Promise.reject()).then(() => toast('Link copied. Anyone with Job’s Done can add ' + esc(sp.name) + ' from it.'), () => openSheet(`<div class="stack"><h2>Share ${esc(sp.name)}</h2><p class="cap">Copy this link and send it.</p><textarea class="input" rows="4" readonly>${esc(url)}</textarea><button class="btn block" data-a="closeSheet">Done</button></div>`, { label: 'Share split' }));
}
const SHARED_SPLIT = (() => { try { const m = location.hash.match(/^#split=([\w-]{4,6000})$/); if (m) { sessionStorage.setItem('jd-split', m[1]); history.replaceState(null, '', location.pathname + location.search); } return sessionStorage.getItem('jd-split'); } catch (e) { return null; } })();
function maybeImportSplit() {
  const tok = (() => { try { return sessionStorage.getItem('jd-split'); } catch (e) { return SHARED_SPLIT; } })();
  if (!tok || !S) return false;
  try { sessionStorage.removeItem('jd-split'); } catch (e) {}
  let d; try { d = JSON.parse(fromB64u(tok)); } catch (e) { toast('That split link is broken.'); return false; }
  if (!d || typeof d.n !== 'string' || !Array.isArray(d.x) || !d.x.length) return false;
  const name = d.n.replace(/\s+/g, ' ').trim().slice(0, 40) || 'Shared split', clamp = (v, lo, hi, df) => Number.isFinite(+v) ? Math.min(hi, Math.max(lo, Math.round(+v))) : df;
  const ex = d.x.slice(0, 30).filter(r => Array.isArray(r) && typeof r[0] === 'string').filter(r => r[0].trim()).map(r => ({ name: r[0].replace(/\s+/g, ' ').trim().slice(0, 40), sets: clamp(r[1], 1, 10, 3), repMin: clamp(r[2], 1, 50, 6), repMax: clamp(r[3], 1, 50, 10), rest: clamp(r[4], 15, 900, 120), note: '' }));
  if (!ex.length) return false;
  const color = /^#[0-9a-fA-F]{6}$/.test(d.c) ? d.c : PALETTE[S.splits.length % PALETTE.length];
  setTimeout(() => confirmSheet({ title: 'Add ' + name + ' to your splits?', body: 'Someone shared this split with you: ' + esc(ex.map(e => baseName(e.name)).join(', ')) + '.', ok: 'Add split', key: false, onOk: () => { const id = 'sp-' + uid(); S.splits.push({ id, name, color, archived: false, ex }); S.rotation.push(id); persist('jd/meta'); NAV.tab = 'splits'; NAV.stack = []; render(); toast(esc(name) + ' added to your splits'); } }), 400);
  return true;
}
// Routines by where you train (Job, 13 Nov, after Hevy's Explore tab): a tile with a line icon for each place.
// Gym keeps the foundation-lift presets; the others use the library's dumbbell and bodyweight lifts. Icons: Lucide (ISC licence).
const RC_IC = {
  gym: '<path d="M6 22V4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v18Z"/><path d="M6 12H4a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h2"/><path d="M18 9h2a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-2"/><path d="M10 6h4M10 10h4M10 14h4M10 18h4"/>',
  home: '<path d="M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8"/><path d="M3 10a2 2 0 0 1 .709-1.528l7-5.999a2 2 0 0 1 2.582 0l7 5.999A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
  db: '<path d="M14.4 14.4 9.6 9.6"/><path d="M18.657 21.485a2 2 0 1 1-2.829-2.828l-1.767 1.768a2 2 0 1 1-2.829-2.829l6.364-6.364a2 2 0 1 1 2.829 2.829l-1.768 1.767a2 2 0 1 1 2.828 2.829z"/><path d="m21.5 21.5-1.4-1.4M3.9 3.9 2.5 2.5"/><path d="M6.404 12.768a2 2 0 1 1-2.829-2.829l1.768-1.767a2 2 0 1 1-2.828-2.829l2.828-2.828a2 2 0 1 1 2.829 2.828l1.767-1.768a2 2 0 1 1 2.829 2.829z"/>',
  bw: '<circle cx="12" cy="5" r="1"/><path d="m9 20 3-6 3 6"/><path d="m6 8 6 2 6-2"/><path d="M12 10v4"/>',
  travel: '<path d="M6 20a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2"/><path d="M8 18V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v14"/><path d="M10 20h4"/><circle cx="16" cy="20" r="2"/><circle cx="8" cy="20" r="2"/>',
  hiit: '<path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"/><path d="M3.22 12H9.5l.5-1 2 4.5 2-7 1.5 3.5h5.27"/>',
};
const rcIcon = k => `<svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${RC_IC[k]}</svg>`;
const ROUTINES = {
  home: { n: 'At home', d: 'Dumbbells and the floor', p: [
    ['Home full body', 'Two workouts you alternate', [['Full body A', ['Push-Up', 'Goblet Squat', 'Dumbbell Row', 'Dumbbell Shoulder Press', 'Dumbbell RDL', 'Plank']], ['Full body B', ['Incline Push-Up', 'Bulgarian Split Squat', 'Dumbbell Row', 'Dumbbell Lateral Raise', 'Hammer Curl', 'Hollow Hold']]]],
    ['Home upper / lower', 'Four days a week', [['Home upper', ['Push-Up', 'Dumbbell Row', 'Dumbbell Shoulder Press', 'Dumbbell Fly', 'Dumbbell Curl', 'Dumbbell Kickback']], ['Home lower', ['Goblet Squat', 'Dumbbell RDL', 'Walking Lunge', 'Single-Leg Glute Bridge', 'Single-Leg Calf Raise']]]]] },
  db: { n: 'Dumbbells only', d: 'Everything with one pair', p: [
    ['Dumbbell push / pull / legs', 'Three workouts you rotate', [['DB push', ['Dumbbell Bench Press', 'Incline Dumbbell Press', 'Dumbbell Shoulder Press', 'Dumbbell Lateral Raise', 'Dumbbell Kickback']], ['DB pull', ['Dumbbell Row', 'Shrug', 'Dumbbell Curl', 'Hammer Curl', 'Concentration Curl']], ['DB legs', ['Goblet Squat', 'Dumbbell RDL', 'Bulgarian Split Squat', 'Step-Up', 'Single-Leg Calf Raise']]]],
    ['Dumbbell full body', 'One workout, 2 to 3 days a week', [['DB full body', ['Dumbbell Bench Press', 'Dumbbell Row', 'Goblet Squat', 'Dumbbell RDL', 'Arnold Press', 'Hammer Curl']]]]] },
  bw: { n: 'Bodyweight', d: 'A pull-up bar helps', p: [
    ['Bodyweight push / pull / legs', 'Three workouts you rotate', [['BW push', ['Push-Up', 'Pike Push-Up', 'Dip', 'Diamond Push-Up', 'Decline Push-Up']], ['BW pull', ['Pull-Up', 'Inverted Row', 'Chin-Up', 'Hanging Knee Raise', 'Hollow Hold']], ['BW legs', ['Bodyweight Squat', 'Bodyweight Lunge', 'Single-Leg Glute Bridge', 'Wall Sit', 'Single-Leg Calf Raise']]]],
    ['Calisthenics skills', 'Strength and skill work', [['Skills', ['Handstand Hold', 'Pike Push-Up', 'Pull-Up', 'L-Sit', 'Pistol Squat', 'Dragon Flag']]]]] },
  travel: { n: 'Travel', d: 'A hotel room, no kit', p: [
    ['Hotel room full body', 'About 30 minutes', [['Hotel full body', ['Push-Up', 'Bodyweight Squat', 'Bench Dip', 'Bodyweight Lunge', 'Pike Push-Up', 'Plank']]]],
    ['Quick 20', 'When there’s barely time', [['Quick 20', ['Burpee', 'Jump Squat', 'Push-Up', 'Mountain Climber']]]]] },
  hiit: { n: 'Cardio & HIIT', d: 'Short and sweaty', p: [
    ['HIIT circuit', 'Go round 3 times', [['HIIT circuit', ['Burpee', 'Jump Squat', 'Mountain Climber', 'Push-Up', 'Bodyweight Lunge']]]],
    ['Core finisher', 'Add after any workout', [['Core finisher', ['Mountain Climber', 'Russian Twist', 'Hollow Hold', 'Plank']]]]] },
};
function openNewSplit() {
  const seen = new Set(), one = [];
  for (const t of Object.values(TEMPLATES)) for (const [n, ex] of t.s) if (!seen.has(n)) { seen.add(n); one.push([n, ex]); }
  const tiles = [['gym', 'Gym', 'Machines and free weights'], ...Object.entries(ROUTINES).map(([k, r]) => [k, r.n, r.d])];
  const home = () => `<div class="stack rc-view"><h2>New split</h2>
    <section><div class="sgh">Where are you training?</div><div class="rc-grid">${tiles.map(([k, n, d]) => `<button class="rc-tile" data-rc="${k}"><span class="rc-t"><b>${esc(n)}</b><span class="cap">${esc(d)}</span></span><span class="rc-ic">${rcIcon(k)}</span></button>`).join('')}</div></section>
    <button class="btn block" data-a="newBlankSplit">Start from blank</button></div>`;
  const gym = () => `<div class="stack rc-view"><button class="back rc-back" data-rc="back" aria-label="Back">${I.left}</button><h2>Gym</h2>
    <section><div class="sgh">Ready-made plans</div><div class="tmpl">${Object.entries(TEMPLATES).filter(([, t]) => t.s.length).map(([k, t]) => `<button data-np="${k}"><b>${esc(t.n)}</b><span>${esc(t.d)}</span></button>`).join('')}</div></section>
    <section><div class="sgh">Or one split</div><div class="tmpl">${one.map(([n, ex], i) => `<button data-ns="${i}"><b>${esc(n)}</b><span>${esc(ex.join(', '))}</span></button>`).join('')}</div></section></div>`;
  const cat = k => { const r = ROUTINES[k]; return `<div class="stack rc-view"><button class="back rc-back" data-rc="back" aria-label="Back">${I.left}</button><div class="row g3"><span class="rc-ic">${rcIcon(k)}</span><h2>${esc(r.n)}</h2></div>
    <div class="tmpl">${r.p.map(([n, d, list], i) => `<button data-rp="${k}:${i}"><b>${esc(n)}</b><span>${esc(d)}</span><span>${esc(list.flatMap(x => x[1]).filter((v, j, a) => a.indexOf(v) === j).slice(0, 7).join(', '))}</span></button>`).join('')}</div></div>`; };
  const sh = openSheet(home(), { label: 'New split' });
  const add = list => { const ids = []; for (const [name, ex] of list) { const id = 'sp-' + uid(); const r = S.profile.exp && OB_EXP[S.profile.exp] ? OB_EXP[S.profile.exp] : [0, 0, 6, 10]; S.splits.push({ id, name, color: SPLIT_COLORS[name] || PALETTE[S.splits.length % PALETTE.length], archived: false, ex: ex.map(n => ({ name: n, sets: 3, repMin: r[2], repMax: r[3], rest: S.profile.defaultRest || 120, note: '' })) }); S.rotation.push(id); ids.push(id); } persist('jd/meta'); closeSheet(sh); NAV.tab = 'splits'; NAV.stack = []; render(); toast(list.length > 1 ? list.length + ' splits added to your rotation' : list[0][0] + ' added to your rotation'); };
  sh.el.addEventListener('click', e => {
    const t = e.target.closest('[data-rc],[data-np],[data-ns],[data-rp]'); if (!t) return;
    if (t.dataset.rc) { const v = sh.el.querySelector('.rc-view'); v.outerHTML = t.dataset.rc === 'back' ? home() : t.dataset.rc === 'gym' ? gym() : cat(t.dataset.rc); return; }
    if (t.dataset.np) return add(TEMPLATES[t.dataset.np].s);
    if (t.dataset.ns) return add([one[+t.dataset.ns]]);
    if (t.dataset.rp) { const [k, i] = t.dataset.rp.split(':'); return add(ROUTINES[k].p[+i][2]); }
  });
}
// "Don't ask again" (Job, 4 Nov): ticking it remembers Yes for that pop-up (and No too when noToo is set).
// key: false keeps asking every time (permanent deletes). Me → Workouts → Pop-ups brings them all back.
function confirmSheet({ title, body = '', ok = 'Confirm', no = 'Cancel', danger = false, onOk, onNo, key = ok, noToo = false }) {
  const sk = key && S && S.profile.skipAsk || {};
  if (key && sk[key] === 'y') return onOk();
  if (key && sk[key] === 'n') return;
  const sh = openSheet(`<div class="stack"><h2>${esc(title)}</h2>${body ? `<p class="m0 sec">${body}</p>` : ''}
    <button class="btn block ${danger ? 'danger-fill' : 'primary'}" id="cf-ok">${esc(ok)}</button><button class="btn block ghost" id="cf-no">${esc(no)}</button>
    ${key ? `<label class="row cf-skip"><input type="checkbox" class="cbox" id="cf-skip"><span class="sec">Don’t ask again</span></label>` : ''}</div>`, { label: title, over: true });
  const keep = v => { if (key && sh.el.querySelector('#cf-skip').checked) { S.profile.skipAsk = { ...S.profile.skipAsk, [key]: v }; persist('jd/meta'); } };
  sh.el.querySelector('#cf-ok').onclick = () => { keep('y'); closeSheet(sh); onOk(); };
  sh.el.querySelector('#cf-no').onclick = () => { if (noToo) keep('n'); closeSheet(sh); if (onNo) onNo(); };
}

// ---------- render shell ----------
// Home Screen shortcuts (v191): long-press the icon for Start workout or Log weight (manifest "shortcuts", ?go=).
let GO = (() => { try { const g = new URLSearchParams(location.search).get('go'); if (g) history.replaceState(null, '', location.pathname); return g === 'start' || g === 'weigh' ? g : null; } catch (e) { return null; } })();
function goShortcut() {
  if (!GO || !ready || !S || !S.profile || !S.profile.onboarded || DEMO) return;
  const g = GO; GO = null;
  setTimeout(() => { if (g === 'start') { if (A) openWk(); else openStart(); } else openWeighIn(today()); }, 400);
}
// Tab bar icons drawn to one optical size (Job, 11 Dec: the gear looked bigger). The gear's ink filled 22 of 24 units while
// the house, people and person are about 17 tall, so it's drawn smaller, with a thicker line to keep the same stroke on screen.
const tabGear = () => IC.gear.replace('viewBox="0 0 24 24"', 'viewBox="-2.67 -3.17 29.33 29.33"').replace('stroke-width="1.8"', 'stroke-width="2.2"');
function render() {
  addFromLink(); goShortcut();
  if (!ready) return;
  syncRestPush();
  { const z = myTz(); if (z && S.profile.tz !== z && !DEMO) { S.profile.tz = z; persist('jd/meta'); } } // comeback nudges go out at 6 pm your time
  // Oct 2026: Job made Cliffs the default look; switch everyone over once, then their own pick sticks.
  // Oct 2026: Job removed the Miles theme; anyone on it moves to Cliffs.
  if (S && S.profile && S.profile.theme === 'miles') { S.profile.theme = 'cliffs'; persist('jd/meta'); }
  if (S && S.profile && !S.profile.cliffs1) { S.profile.theme = S.profile.theme || 'mono'; S.profile.cliffs1 = true; persist('jd/meta'); }
  if ((document.documentElement.dataset.theme || 'climb') !== theme()) applyTheme();
  if (remindOn() && myTz() && S.profile.remind.tz !== myTz()) { S.profile.remind.tz = myTz(); persist('jd/meta'); }
  // Oct 2026: rest timer default went from 2 to 5 minutes (Job's ask); move the old default over once.
  // Accounts from before the friends launch (Oct 15 2026) keep their owner's setup: QWatch steps, plates-only loading.
  if (S && S.profile && S.profile.legacy == null) { const old = (S.created || Date.now()) < Date.UTC(2026, 9, 15, 6); S.profile.legacy = old ? 1 : 0; if (old) { if (S.profile.barW == null) S.profile.barW = 0; if (!S.profile.stepSrc) S.profile.stepSrc = 'QWatch Pro'; S.profile.owner = true; } persist('jd/meta'); }
  // Job's own Home Screen icon (Skyline blazer, 16 Oct): only on the owner account; iOS reads it when Add to Home Screen is tapped.
  if (S && S.profile && S.profile.owner) { const ic = document.querySelector('link[rel="apple-touch-icon"]'); if (ic && !/job-skyline/.test(ic.href)) ic.href = 'icons/job-skyline-180.png?v=2'; try { localStorage.setItem('jd-owner-icon', '1'); } catch (e) {} }
  // Job (15 Oct): sounds AND music together, like Jedris. 'Play when on silent' paused music, so it is retired for everyone.
  if (S && S.profile && (!S.profile.musicOk || !S.profile.music2)) { S.profile.soundSilent = false; S.profile.musicOk = true; S.profile.music2 = true; persist('jd/meta'); }
  if (S && S.profile && !S.profile.rest5) { if (!S.profile.defaultRest || S.profile.defaultRest === 120) S.profile.defaultRest = 300; S.profile.rest5 = true; persist('jd/meta'); }
  const app = $('#app');
  if (!S || !S.imported && !S.splits.length) { renderWelcome(); return; }
  document.documentElement.classList.remove('ob-on'); // the intro's dark look never carries into the app (e.g. after "I already have an account")
  if (!$('#screen') || !$('#tabs')) {
    app.innerHTML = `<main id="screen" tabindex="-1"></main><nav id="tabs" aria-label="Tabs"></nav>`;
  }
  NAV.stack = NAV.stack.filter(t => t && (t.v === 'workout' ? S.workouts[t.id] : t.v === 'split' || t.v === 'splitEdit' ? splitById(t.id) : true));
  const top = NAV.stack[NAV.stack.length - 1];
  const scr = $('#screen'); const keep = scr.scrollTop;
  let html;
  const view = () => viewHTML(top);
  try { html = view(); } catch (e) { if (!top && NAV.tab === 'today') throw e; console.error(e); reportError('Page crashed: ' + (e && e.message), (top ? top.v : NAV.tab) + ' ' + String(e && e.stack || '').slice(0, 240)); NAV = { tab: 'today', stack: [], prog: 'body', range: '6M' }; return render(); }
  try { localStorage.setItem('jd-nav', JSON.stringify(NAV)); } catch (e) {}
  scr.innerHTML = resolveVars(html);
  if (!NAV.keepScroll) enter(scr);
  if (NAV.keepScroll) scr.scrollTop = keep; else scr.scrollTop = 0;
  NAV.keepScroll = false;
  const tab = (k, label, ic) => `<button class="tab ${NAV.tab === k ? 'on' : ''}" data-a="tab" data-k="${k}" aria-label="${label}" ${NAV.tab === k ? 'aria-current="page"' : ''}>${ic}<span>${label}</span></button>`;
  $('#tabs').innerHTML = tab('today', 'Today', I.today) + frTab() +
    tabStartHTML() +
    tab('progress', 'Me', I.me) + tab('me', 'Settings', tabGear()); // Job 10 Dec: Progress became Me, Me became Settings (keys kept)
  renderWorkout();
  screenChanged(); wireSwipe(); shHist(); if (document.querySelector('.app-v')) showVer(); coach(); tourAuto(); whatsNew(); idSync(); labelIcons(document);
}
function viewHTML(top) { return top ? ({ split: viewSplit, splitEdit: viewSplitEdit, exercise: viewExercise, compare: viewCompare, workout: viewWorkout, weights: viewWeights, report: viewReport, gym: viewGym, idcard: viewIdCard, rewards: viewRewards, friends: viewFriends, set: viewSet, admin: viewAdmin })[top.v](top) : ({ today: viewToday, splits: viewSplits, friends: viewFriends, progress: viewProgress, me: viewMe })[NAV.tab](); }
// Copy buttons say "Copied ✓" on themselves for a moment instead of a toast far away.
// The card you tapped grows into the workout screen (only when the workout actually opened).
function growFrom(el, fn) {
  const c = el && (el.closest('.card') || el), r = c && c.getBoundingClientRect(), out = fn(), wk = $('#wk');
  if (r && r.width && wk && !wk.hidden && A && A.open && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    const w = wk.getBoundingClientRect(), cl = `inset(${Math.max(0, r.top - w.top)}px ${Math.max(0, w.right - r.right)}px ${Math.max(0, w.bottom - r.bottom)}px ${Math.max(0, r.left - w.left)}px round 20px)`;
    try { wk.animate([{ clipPath: cl, opacity: .5 }, { clipPath: 'inset(0px 0px 0px 0px round 0px)', opacity: 1 }], { duration: 340, easing: 'cubic-bezier(.2,.8,.2,1)' }); } catch (e) {}
  }
  return out;
}
function copiedBtn(b, msg = 'Copied') { if (!b || !b.isConnected || b.dataset.was != null) { if (!b || !b.isConnected) toast(msg); return; } b.dataset.was = b.innerHTML; b.style.minWidth = b.offsetWidth + 'px'; b.textContent = msg + ' ✓'; b.classList.add('copied'); setTimeout(() => { if (b.dataset.was != null) b.innerHTML = b.dataset.was; delete b.dataset.was; b.classList.remove('copied'); }, 1400); }
function labelIcons(root) { root.querySelectorAll('button[aria-label]:not([title])').forEach(b => { if (!b.textContent.trim()) b.title = b.getAttribute('aria-label'); }); }
const smooth = () => matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'; // JS scrolls follow Reduce Motion too
document.addEventListener('focusin', e => { const f = e.target; if (f.matches && f.matches('input, textarea, select') && f.closest('.sheet')) setTimeout(() => f.scrollIntoView({ block: 'center', behavior: smooth() }), 300); });
// ---------- My Gym (beta), Job 4 Nov 2026 ----------
// Pick your gym branch, add its machines (AI scan or the list), and get a workout built from what's there.
// Shared data lives in Supabase behind security-definer functions (supabase/gym.sql). The main lifts are Job's.
// gym-builder:start (pure, checked by tests/gym_check.js)
const GYM_MOVES = [
  { k: 'incline', n: 'Incline press', part: 'upper', lifts: ['Incline Press', 'Incline Dumbbell Press', 'Incline Bench Press'] },
  { k: 'fly', n: 'Pec dec fly', part: 'upper', lifts: ['Chest Fly', 'Cable Crossover', 'Dumbbell Fly'] },
  { k: 'press', n: 'Shoulder press', part: 'upper', lifts: ['Shoulder Press', 'Dumbbell Shoulder Press', 'Overhead Press'] },
  { k: 'lateral', n: 'Lateral raise', part: 'upper', lifts: ['Lateral Raise', 'Machine Lateral Raise', 'Dumbbell Lateral Raise'] },
  { k: 'curl', n: 'Preacher curl', part: 'upper', lifts: ['Preacher Curl', 'EZ-Bar Curl', 'Dumbbell Curl'] },
  { k: 'pushdown', n: 'Tricep pushdown', part: 'upper', lifts: ['Tricep Pushdown', 'Rope Pushdown', 'Tricep Dip Machine'] },
  { k: 'legext', n: 'Leg extension', part: 'lower', lifts: ['Leg Extension'] },
  { k: 'legcurl', n: 'Leg curl', part: 'lower', lifts: ['Leg Curl'] },
  { k: 'squat', n: 'Squat', part: 'lower', lifts: ['Leg Press', 'Hack Squat', 'Pendulum Squat', 'Smith Squat'] },
  { k: 'hinge', n: 'Hip hinge', part: 'lower', lifts: ['Stiff-Leg Deadlift', 'Romanian Deadlift', 'Dumbbell RDL', 'Back Extension'] },
  { k: 'calf', n: 'Calf raise', part: 'lower', lifts: ['Calf Raise', 'Seated Calf Raise', 'Leg Press Calf Raise'] },
];
const GYM_EXTRAS = ['Back', 'Chest', 'Shoulders', 'Biceps', 'Triceps', 'Abs', 'Quads', 'Hamstrings', 'Glutes', 'Calves', 'Forearms'];
// A machine counts for you once 2 people say it's here (or you did), and it isn't voted out.
const gymUsable = r => r.my_vote !== -1 && r.nots <= r.here && (r.here >= 2 || r.my_vote === 1);
// Every lift the usable machines make possible.
function gymLifts(rows, types) {
  const by = {}; for (const t of types) by[t.key] = t; const out = new Set();
  for (const r of rows) if (gymUsable(r) && by[r.type_key]) for (const l of by[r.type_key].lifts) out.add(l);
  return out;
}
// focus: 'upper' | 'lower' | 'all'. last(name) → date string of the last time you did it ('' = never).
// Each movement takes Job's main lift when the gym has it (list order); swap[k] moves to the next way. Extras rotate by least recent.
// extra(muscle) → lift names for that muscle. Returns { list: [{k, n, lift, opts}], missing: [movement names] }.
function gymBuild({ focus, have, last, swap = {}, extras = [], extra = () => [] }) {
  const list = [], missing = [], used = new Set();
  for (const m of GYM_MOVES) {
    if (focus !== 'all' && m.part !== focus) continue;
    const opts = m.lifts.filter(l => have.has(l)); // Job (4 Nov): default is the main lift, e.g. pec dec before cable crossover
    if (!opts.length) { missing.push(m.n); continue; }
    const lift = opts[(swap[m.k] || 0) % opts.length]; used.add(lift); list.push({ k: m.k, n: m.n, lift, opts });
  }
  for (const mu of extras) {
    const opts = extra(mu).filter(l => !used.has(l)).map((l, i) => ({ l, i, d: last(l) || '' })).sort((a, b) => a.d < b.d ? -1 : a.d > b.d ? 1 : a.i - b.i).map(x => x.l);
    const k = 'x-' + mu, s = swap[k] || 0;
    for (let j = 0; j < Math.min(2, opts.length); j++) { const lift = opts[(s + j) % opts.length]; if (used.has(lift)) continue; used.add(lift); list.push({ k: j ? k + '2' : k, n: mu, lift, opts, extra: true }); }
  }
  return { list, missing };
}
// Machine taken (Job, 5 Nov): lifts that work the same thing on a different machine at your gym.
// Same movement first (Job's list order), then the same muscle. The busy machine's other lifts are left out too.
function gymTaken(name, rows, types, sameMuscle = []) {
  // ponytail: a lift on two machine types (Lateral Raise: cables + dumbbells) marks both busy; pick by equipment if that bites
  const busy = new Set(types.filter(t => t.lifts.includes(name)).map(t => t.key));
  const have = gymLifts(rows.filter(r => !busy.has(r.type_key)), types);
  const mv = GYM_MOVES.find(m => m.lifts.includes(name));
  return [...new Set([...(mv ? mv.lifts : []), ...sameMuscle])].filter(l => l !== name && have.has(l));
}
// gym-builder:end

// Usual machines per chain (Job, 11 Dec): a starting list for the first person at a branch, ticked already, so they only untick what isn't there.
// Typical kits, not checked branch by branch. Others only see a machine once 2 people confirm it (gymUsable), so a wrong guess stays private.
const KIT_FULL = ['dumbbells', 'barbell', 'bench_press', 'squat_rack', 'smith_machine', 'cable_stack', 'lat_pulldown', 'seated_row', 'chest_press_machine', 'pec_dec', 'shoulder_press_machine', 'leg_press', 'leg_extension', 'seated_leg_curl', 'hip_adduction', 'standing_calf', 'preacher_curl', 'assisted_pullup'];
const KIT_BIG = [...KIT_FULL, 'incline_press_machine', 'hack_squat', 'lying_leg_curl', 'seated_calf', 'row_machine', 't_bar_row', 'lateral_raise_machine', 'back_extension', 'ez_bar'];
const KIT_SMALL = ['dumbbells', 'barbell', 'bench_press', 'squat_rack', 'smith_machine', 'cable_stack', 'lat_pulldown', 'seated_row', 'chest_press_machine', 'leg_press', 'leg_extension', 'seated_leg_curl'];
const KIT_PF = ['dumbbells', 'smith_machine', 'cable_stack', 'lat_pulldown', 'seated_row', 'chest_press_machine', 'pec_dec', 'shoulder_press_machine', 'leg_press', 'leg_extension', 'seated_leg_curl', 'hip_adduction', 'standing_calf', 'assisted_pullup', 'ab_crunch_machine', 'back_extension'];
const GYM_CHAINS = ['Anytime Fitness', 'Fitness First', "Gold's Gym", 'Snap Fitness', 'Celebrity Fitness', 'Planet Fitness', '24 Hour Fitness', 'PureGym', 'Jetts Fitness', 'Crunch Fitness', 'World Gym', 'Evolve'];
const chainKit = brand => { const b = String(brand || '').toLowerCase(); return b === 'club pilates' ? [] : b === 'planet fitness' ? KIT_PF : /^(activesg gym|jetts fitness|snap fitness|anytime fitness|the gym group|puregym|basic-fit|mcfit|fitness park)$/.test(b) ? KIT_FULL : /^(gold's gym|equinox|virgin active|fitness first|celebrity fitness|24 hour fitness|la fitness|crunch fitness|world gym|eos fitness|chuze fitness|genesis health clubs|evolve|ufit|ritual gym|pure fitness|fitness time|jd gyms|gymm boxx)$/.test(b) ? KIT_BIG : null; };
const GYM_GENERIC = ['dumbbells', 'cable_stack', 'smith_machine', 'leg_press', 'leg_extension', 'seated_leg_curl', 'lat_pulldown', 'seated_row', 'pec_dec', 'shoulder_press_machine', 'preacher_curl', 'standing_calf'];
let GYM = (() => { try { return JSON.parse(localStorage.getItem('jd-gym')) || {}; } catch (e) { return {}; } })();
const gymSave = () => { try { localStorage.setItem('jd-gym', JSON.stringify(GYM)); } catch (e) {} };
const gymOn = () => !!(HOSTED && USER && SB && S && S.profile && (S.profile.gymBeta != null ? S.profile.gymBeta : true)); // on for everyone since 5 Nov (Job); Me → Beta turns it off
const gymType = k => (GYM.types || []).find(t => t.key === k);
// Main gym (Job, 23 Nov): charts and PRs on the exercise page can show just this gym. Falls back to the gym marked home, or your only gym.
const gymMainId = () => { const m = GYM.mine || []; return (S.profile.gymMain && (!m.length || m.some(x => x.gym_id === S.profile.gymMain)) ? S.profile.gymMain : null) || ((m.find(x => x.is_home) || {}).gym_id) || (m.length === 1 ? m[0].gym_id : null) || gymMost(); };
// No main gym picked yet: the one you've trained at most.
const gymMost = () => { const c = {}; for (const w of Object.values(S.workouts || {})) if (w.gym) c[w.gym] = (c[w.gym] || 0) + 1; return Object.keys(c).sort((x, y) => c[y] - c[x])[0] || null; };
const gymCur = () => { const m = GYM.mine || []; return m.find(x => x.gym_id === S.profile.gymAt) || m[0] || null; };
const gymTitle = m => m ? (m.independent ? m.brand : m.brand + ' · ' + m.branch) : '';
const gymMsg = e => { const m = (e && e.message) || ''; return !m || /fetch|network|load failed|jwt|pgrst|syntax|violates|function|permission|column|relation|typeerror/i.test(m) ? 'That didn’t work. Check your connection and try again.' : m; };
const gymErr = e => toast(esc(gymMsg(e)));
// 15 s cap: iOS can freeze a request when the app goes to the background, and a stalled call left skeletons up forever (v185).
async function gymRpc(fn, args) { if (isGuest()) throw new Error('No account'); let tm; const { data, error } = await Promise.race([SB.rpc(fn, args || {}), new Promise(ok => { tm = setTimeout(() => ok({ error: { message: 'Timed out' } }), 15000); })]).finally(() => clearTimeout(tm));
  if (error && error.message === 'Suspended') { toast('Your account can’t post or comment for now.', 4000); TOAST_HOLD = Date.now() + 4000; }
  if (error) throw new Error(error.message); return data; }
let gymBusy = null;
function gymRefresh(force) {
  if (!gymOn()) return Promise.resolve();
  if (gymBusy && !force) return gymBusy;
  gymBusy = (async () => {
    const [types, mine] = await Promise.all([
      GYM.types && GYM.types.length && !force ? GYM.types : SB.from('jobdone_equipment_types').select('key,name,nicknames,lifts,sort').order('sort').then(r => { if (r.error) throw r.error; return r.data; }),
      gymRpc('jobdone_gym_mine')]);
    GYM.types = types; GYM.mine = mine || []; // never null, or Today asks again on every redraw
    if (S.profile.gymWant && !GYM.mine.length) { const g = await gymWantJoin(S.profile.gymWant); delete S.profile.gymWant; persist('jd/meta'); if (g) { S.profile.gymAt = g; GYM.mine = await gymRpc('jobdone_gym_mine') || []; } }
    const c = gymCur(); if (c) GYM.eq = { ...(GYM.eq || {}), [c.gym_id]: await gymRpc('jobdone_gym_equipment_list', { g: c.gym_id }) };
    GYM.at = Date.now(); GYM.failAt = 0; gymSave();
  })().catch(() => { GYM.failAt = Date.now(); }).finally(() => { gymBusy = null; if (ready) rerender(); });
  return gymBusy;
}
// The gym picked in the intro: join that branch if it exists, otherwise add it. Same calls as Find your gym.
async function gymWantJoin(w) {
  try {
    const rows = await gymRpc('jobdone_gym_search', { q: w.b }) || [], same = x => String(x || '').trim().toLowerCase();
    const br = rows.filter(r => same(r.brand) === same(w.b) && !!r.independent === !!w.ind), hit = br.find(r => r.gym_id && same(r.branch) === same(w.a));
    if (hit) { await gymRpc('jobdone_gym_join', { g: hit.gym_id }); return hit.gym_id; }
    return await gymRpc('jobdone_gym_add_branch', { p_brand: br.length ? br[0].brand_id : null, p_branch: w.a, p_name: br.length ? null : w.b });
  } catch (e) { return null; }
}
async function gymLoadEq(g) { GYM.eq = { ...(GYM.eq || {}), [g]: await gymRpc('jobdone_gym_equipment_list', { g }) }; gymSave(); }
const gymBeta = '<span class="pill gym-beta">Beta</span>';

// Today card: one main button.
function gymCardHTML() {
  if (!gymOn()) return '';
  // a failed load (offline, server down) waits a minute before trying again instead of looping
  if (!GYM.mine && GYM.failAt && Date.now() - GYM.failAt < 60e3) return `<div class="card"><div class="eyebrow">My Gym ${gymBeta}</div><p class="cap mt1">Couldn’t load your gym right now.</p><button class="mt2 btn block" data-a="gymRetry">Try again</button></div>`;
  if (!GYM.mine) { gymRefresh(); return `<div class="card"><div class="eyebrow">My Gym ${gymBeta}</div><div class="gym-sk mt2" style="height:22px;width:60%"></div><div class="gym-sk mt2" style="height:44px"></div></div>`; }
  if (Date.now() - (GYM.at || 0) > 5 * 60e3 && Date.now() - (GYM.failAt || 0) > 60e3) gymRefresh();
  const c = gymCur();
  if (!c) return `<div class="card"><div class="eyebrow">My Gym ${gymBeta}</div><h3 class="mt1">Workouts built from your gym’s machines</h3><p class="cap">Pick your gym, add what it has, and get a session that fits.</p><button class="btn block mt2" data-a="gymFind">Find your gym</button></div>`;
  const rows = (GYM.eq || {})[c.gym_id] || [], n = rows.filter(gymUsable).length;
  // One compact row (5 Nov, less crowded Today): Start in Next up stays the only big button on the screen.
  return `<div class="card row between g3"><button class="tl grow gym-row" data-a="gymOpen" title="${esc(gymTitle(c))}"><div class="eyebrow">My Gym ${gymBeta}</div>
    <div class="mt1 mid gym-1l">${esc(c.brand)}</div><div class="cap gym-1l">${c.independent ? '' : esc(c.branch) + ' · '}${n ? plural(n, 'machine') : 'no machines yet'}</div></button>
    <button class="btn sm" data-a="${n ? 'gymBuild' : 'gymOpen'}">${n ? 'Build workout' : 'Add machines'}</button></div>`;
}

// Gym page (a screen of its own).
function viewGym() {
  const c = gymCur();
  if (!c) return `<div class="stack">${backBtn()}<div class="top pt0"><div><div class="eyebrow">My Gym ${gymBeta}</div><h1>Find your gym</h1></div></div><button class="btn block primary" data-a="gymFind">Find your gym</button></div>`;
  const rows = ((GYM.eq || {})[c.gym_id] || []).slice().sort((a, b) => ((gymType(a.type_key) || {}).sort || 999) - ((gymType(b.type_key) || {}).sort || 999));
  const live = rows.filter(r => r.nots <= r.here), usable = live.filter(gymUsable).length;
  const row = r => {
    const t = gymType(r.type_key) || { name: r.type_key, lifts: [] }, mineWait = r.my_vote === 1 && r.here < 2, confirm = r.my_vote == null && r.here < 2;
    const sub = mineWait ? 'Only you so far · waiting for 1 more person' : confirm ? 'Someone added it · is it here?' : plural(t.lifts.length, 'lift');
    const right = confirm ? `<button class="btn sm" data-a="gymVote" data-e="${r.id}" data-v="1">It’s here</button>` : `<span class="cap">${r.here >= 2 ? plural(r.here, 'person', 'people') : ''}</span>`;
    return `<div class="li ${mineWait ? 'gym-wait' : ''}" data-a="gymMachine" data-e="${r.id}"><div class="grow"><div class="t">${esc(t.name)}</div><div class="s">${sub}</div></div>${right}</div>`;
  };
  const others = (GYM.mine || []).filter(m => m.gym_id !== c.gym_id);
  return `<div class="stack">${backBtn()}
    <div class="top pt0"><div class="gym-top"><div class="eyebrow">My Gym ${gymBeta}</div><h1 class="gym-h1" title="${esc(c.brand)}">${esc(c.brand)}</h1>${c.independent ? `<div class="cap gym-1l">${esc(c.branch)}</div>` : `<button class="cap daychip gym-1l" data-a="gymSwitch" title="${esc(c.branch)}">Training at: ${esc(c.branch)} ▾</button>`}</div></div>
    <button class="btn block primary" data-a="gymBuild" ${usable ? '' : 'disabled'}>${usable ? 'Build today’s workout' : 'Add a machine first'}</button>
    ${gymGameHTML()}
    ${rows.length ? '' : gymStarterHTML(c)}
    <div class="card"><div class="card-h"><span class="eyebrow">Equipment · ${usable}</span><button class="cap link" data-a="gymPick">+ Add</button></div>
      ${live.length ? `<div class="list">${live.map(row).join('')}</div>` : '<div class="empty">Nothing added yet.</div>'}</div>
    <div class="card"><div class="card-h"><span class="eyebrow">Your gyms</span><button class="cap link" data-a="gymFind">+ Add another</button></div><div class="list">
      ${[c, ...others].map(m => { const main = m.gym_id === gymMainId(); return `<div class="li gym-li"><button class="grow tl" data-a="gymUse" data-g="${m.gym_id}"><div class="t">${esc(gymTitle(m))}</div><div class="s">${main ? 'Main gym' : 'Last used ' + esc(fmtDate(ymd(new Date(m.last_used))))}${m.gym_id === c.gym_id ? ' · training here' : ''}</div></button>${main ? `<span class="mi-v gym-main" aria-label="Main gym">${I.check}</span>` : `<button class="btn sm" data-a="gymMain" data-g="${m.gym_id}">Make main</button>`}</div>`; }).join('')}</div></div>
    <button class="self-c c-neg link" data-a="gymLeave">Leave this gym</button></div>`;
}
// A brand-new branch starts from what most of the chain's other branches have (or a general list).
function gymStarterHTML(c) {
  const st = GYM.starter && GYM.starter[c.gym_id];
  if (!st) { gymRpc('jobdone_gym_starter', { g: c.gym_id }).then(k => { GYM.starter = { ...(GYM.starter || {}), [c.gym_id]: k && k.length ? k : chainKit(c.brand) || GYM_GENERIC }; rerender(); }).catch(() => { GYM.starter = { ...(GYM.starter || {}), [c.gym_id]: chainKit(c.brand) || GYM_GENERIC }; rerender(); }); return ''; }
  const fromBrand = st !== GYM_GENERIC, ks = st.filter(k => !GYM.types || !GYM.types.length || gymType(k)); if (!ks.length) return '';
  return `<div class="card"><div class="eyebrow mb1">${fromBrand ? 'Usually at ' + esc(c.brand) : 'Most gyms have these'}</div><div class="cap mb1">${fromBrand ? 'Untick anything your branch doesn’t have, then save.' : 'Tick what you can see. It takes a minute and helps everyone here.'}</div>
    <div class="list" id="gym-st">${ks.map(k => `<label class="li"><div class="grow"><div class="t">${esc((gymType(k) || { name: k }).name)}</div></div><input type="checkbox" class="cbox" value="${esc(k)}" ${fromBrand ? 'checked' : ''}></label>`).join('')}</div>
    <button class="btn block primary mt2" data-a="gymStarterSave">Save the ticked machines</button></div>`;
}

// Find your gym: chains show once with their branches under them.
function gymFind() {
  const sh = openSheet(`<div class="stack"><div><h2>Find your gym</h2></div>
    <input class="input" id="gf-q" placeholder="Gym or chain, e.g. Anytime Fitness" maxlength="60" autocomplete="off">
    <div id="gf-r" class="cap">Type at least 2 letters.</div></div>`, { label: 'Find your gym', mount: b => {
    const q = b.querySelector('#gf-q'), out = b.querySelector('#gf-r'); let t = 0, n = 0;
    const draw = (rows, txt) => {
      if (!rows.length) { out.innerHTML = `<div class="card"><div class="cap mb1">No gym called “${esc(txt)}” yet.</div><button class="btn block" data-new="">Add “${esc(txt)}” as a new gym</button><button class="link mt2" data-a="feedback">Is it a chain with many branches? Tell us</button></div>`; return; }
      const brands = []; for (const r of rows) { let x = brands.find(y => y.id === r.brand_id); if (!x) brands.push(x = { id: r.brand_id, name: r.brand, ind: r.independent, br: [] }); if (r.gym_id) x.br.push(r); }
      out.innerHTML = brands.map(x => `<div class="card"><div class="eyebrow mb1">${esc(x.name)}${x.br.length > 1 ? ' · ' + x.br.length + ' branches' : ''}</div><div class="list">
        ${x.br.map(r => `<button class="li" data-join="${r.gym_id}"><div class="grow"><div class="t">${esc(x.ind ? r.branch : r.branch)}</div><div class="s">${plural(r.machines, 'machine')} · ${plural(r.people, 'person', 'people')}${r.mine ? ' · you’re in' : ''}</div></div>${I.right}</button>`).join('')}
        ${x.ind ? '' : `<button class="li" data-nb="${x.id}" data-bn="${esc(x.name)}"><div class="grow"><div class="t">My branch isn’t here</div><div class="s">Add it by its area</div></div>${I.plus.replace('<svg', '<svg width="18" height="18"')}</button>`}</div></div>`).join('')
        + `<button class="link" data-new="">Not one of these? Add a new gym</button>`;
    };
    q.oninput = () => { clearTimeout(t); const v = q.value.trim(); if (v.length < 2) { out.textContent = 'Type at least 2 letters.'; return; }
      t = setTimeout(async () => { const my = ++n; out.innerHTML = skRows(3); try { let rows = await gymRpc('jobdone_gym_search', { q: v }) || [], guess = false;
          // No hit? Typo (Job, 5 Nov): "anytme fitnes" → search by the first letters, keep the close matches
          if (!rows.length && v.length >= 4) { const w = fzWords(v).sort((a, b) => b.length - a.length)[0] || ''; if (w.length >= 3) { rows = (await gymRpc('jobdone_gym_search', { q: w.slice(0, 3) }) || []).filter(r => fuzzy(r.brand + ' ' + (r.branch || ''), v)); guess = rows.length > 0; } }
          if (my === n) { draw(rows, v); if (guess) out.insertAdjacentHTML('afterbegin', '<div class="grp">Did you mean</div>'); } } catch (e) { if (my === n) out.textContent = 'Couldn’t search. Check your connection.'; } }, 250); };
    const joined = async g => { S.profile.gymAt = g; persist('jd/meta'); closeSheet(sh); await gymRefresh(true); NAV.stack = [{ v: 'gym' }]; render(); };
    out.onclick = async ev => {
      const j = ev.target.closest('[data-join]'), nb = ev.target.closest('[data-nb]'), nw = ev.target.closest('[data-new]');
      if (j) { j.disabled = true; try { await gymRpc('jobdone_gym_join', { g: j.dataset.join }); toast('You’re in'); await joined(j.dataset.join); } catch (e) { j.disabled = false; gymErr(e); } }
      if (nb || nw) gymNewBranch(nb ? { id: nb.dataset.nb, name: nb.dataset.bn } : { id: null, name: q.value.trim() }, joined);
    };
    setTimeout(() => q.focus(), 300);
  } });
}
function gymNewBranch(brand, done) {
  const ind = !brand.id;
  const sh = openSheet(`<div class="stack"><h2>${ind ? 'Add a new gym' : 'Add a ' + esc(brand.name) + ' branch'}</h2>
    ${ind ? `<label class="cap">Gym name<input class="input mt1" id="nb-n" maxlength="60" value="${esc(brand.name)}"></label>` : ''}
    <label class="cap">${ind ? 'Area (optional if it has one place)' : 'Branch area'}<input class="input mt1" id="nb-b" maxlength="60" placeholder="e.g. Tampines Central"></label>
    <button class="btn block primary" id="nb-go">Add it</button></div>`, { label: 'Add a gym', mount: b => {
    const go = b.querySelector('#nb-go');
    go.onclick = async () => {
      const nm = ind ? b.querySelector('#nb-n').value.trim() : null, br = b.querySelector('#nb-b').value.trim() || (ind ? nm : '');
      if (br.length < 2 || (ind && nm.length < 2)) { toast('Give it a name and an area.'); return; }
      go.disabled = true;
      try { const g = await gymRpc('jobdone_gym_add_branch', { p_brand: brand.id, p_branch: br, p_name: nm }); closeSheet(sh); toast('Added. Now add its machines.'); await done(g); }
      catch (e) { go.disabled = false; gymErr(e); }
    };
  } });
}
function gymSwitch() {
  const c = gymCur(), sh = openSheet(`<div class="stack"><h2>Where are you training?</h2><div class="list">${(GYM.mine || []).map(m => `<button class="li ${m.gym_id === c.gym_id ? 'on' : ''}" data-g="${m.gym_id}"><div class="grow"><div class="t">${esc(gymTitle(m))}</div><div class="s">${m.is_home ? 'Home' : ''}</div></div></button>`).join('')}</div>
    <button class="btn block" data-a="gymFind">Add another gym</button>${(GYM.mine || []).length > 1 && !c.is_home ? '<button class="link" id="gs-home">Make this my home gym</button>' : ''}</div>`, { label: 'Where are you training?', mount: b => {
    b.onclick = async ev => {
      const x = ev.target.closest('[data-g]'); if (x) { closeSheet(sh); gymUse(x.dataset.g); }
      if (ev.target.id === 'gs-home') { closeSheet(sh); try { await gymRpc('jobdone_gym_use', { g: c.gym_id, home: true }); await gymRefresh(true); toast('Home gym set'); } catch (e) { gymErr(e); } }
    };
  } });
}
async function gymUse(g) {
  S.profile.gymAt = g; persist('jd/meta'); rerender();
  try { if (!(GYM.eq || {})[g]) await gymLoadEq(g); rerender(); gymRpc('jobdone_gym_use', { g }).catch(() => {}); } catch (e) { gymErr(e); }
}

// Add machines from the fixed list. Search matches names and nicknames, so names stay the same for everyone.
function gymPick(preset) {
  const c = gymCur(); if (!c) return;
  const have = new Set(((GYM.eq || {})[c.gym_id] || []).filter(r => r.my_vote === 1).map(r => r.type_key)), pick = new Set(preset || []);
  const types = GYM.types || [];
  const sh = openSheet(`<div class="stack"><div><div class="eyebrow">${esc(gymTitle(c))}</div><h2>Add machines</h2></div>
    <input class="input" id="gp-q" placeholder="Search, e.g. pec dec, cable, leg press" maxlength="60" autocomplete="off">
    <div class="list" id="gp-l"></div>
    <button class="btn block primary" id="gp-go" disabled>Pick a machine first</button>
    <button class="link" data-a="feedback">Can’t find a machine? Send us its name</button></div>`, { label: 'Add machines', mount: b => {
    const l = b.querySelector('#gp-l'), q = b.querySelector('#gp-q'), go = b.querySelector('#gp-go');
    const sc = (t, v) => { if (!v) return 1; v = v.toLowerCase(); const hit = s => s.toLowerCase().includes(v); return hit(t.name) ? 3 : t.nicknames.some(hit) ? 2 : t.lifts.some(hit) ? 1 : fuzzy([t.name, ...t.nicknames, ...t.lifts].join(' '), v) ? 0.5 : 0; }; // last: typos
    const draw = () => {
      const v = q.value.trim(), list = types.map(t => ({ t, s: sc(t, v) })).filter(x => x.s > 0).sort((a, b) => b.s - a.s || a.t.sort - b.t.sort);
      l.innerHTML = list.map(({ t }) => `<label class="li"><div class="grow"><div class="t">${esc(t.name)}</div><div class="s">${have.has(t.key) ? 'Already added' : esc(t.lifts.slice(0, 3).join(', '))}</div></div><input type="checkbox" class="cbox" value="${t.key}" ${pick.has(t.key) || have.has(t.key) ? 'checked' : ''} ${have.has(t.key) ? 'disabled' : ''}></label>`).join('') || `<div class="empty">No machine called “${esc(v)}”. Send us its name below and we’ll add it.</div>`;
      go.disabled = !pick.size; go.textContent = pick.size ? 'Add ' + plural(pick.size, 'machine') : 'Pick a machine first';
    };
    q.oninput = draw;
    l.onchange = ev => { const x = ev.target; if (!x.value) return; x.checked ? pick.add(x.value) : pick.delete(x.value); go.disabled = !pick.size; go.textContent = pick.size ? 'Add ' + plural(pick.size, 'machine') : 'Pick a machine first'; };
    go.onclick = () => { closeSheet(sh); gymAdd([...pick], 'list'); };
    draw();
  } });
}
async function gymAdd(keys, via) {
  const c = gymCur(); if (!c || !keys.length) return;
  try { const n = await gymRpc('jobdone_gym_add', { g: c.gym_id, keys, via }); await gymLoadEq(c.gym_id); rerender(); toast(plural(n, 'machine') + ' added. Others here see them once 1 more person confirms.'); }
  catch (e) { gymErr(e); }
}
function gymMachine(id) {
  const c = gymCur(), r = ((GYM.eq || {})[c.gym_id] || []).find(x => x.id === id); if (!r) return;
  const t = gymType(r.type_key) || { name: r.type_key, lifts: [] };
  const sh = openSheet(`<div class="stack"><h2>${esc(t.name)}</h2><p class="cap m0">${r.here ? plural(r.here, 'person', 'people') + ' say it’s here' : 'Nobody has confirmed it yet'}${r.nots ? ' · ' + r.nots + ' say it isn’t' : ''}</p>
    <div class="cap">Lifts it gives you: ${esc(t.lifts.join(', '))}</div>
    ${r.my_vote === 1 ? '' : '<button class="btn block primary" data-v="1">It’s here</button>'}
    ${r.my_vote === -1 ? '' : '<button class="btn block" data-v="-1">Not at this gym</button>'}
    ${r.my_vote ? '<button class="link" data-v="0">Take my answer back</button>' : ''}</div>`, { label: t.name, mount: b => {
    b.onclick = ev => { const x = ev.target.closest('[data-v]'); if (!x) return; closeSheet(sh); gymVote(id, +x.dataset.v); };
  } });
}
async function gymVote(e, v) {
  const c = gymCur(); if (!c) return;
  const r = ((GYM.eq || {})[c.gym_id] || []).find(x => x.id === e);
  if (r) { const was = r.my_vote; r.here += (v === 1) - (was === 1); r.nots += (v === -1) - (was === -1); r.my_vote = v || null; rerender(); } // optimistic
  try { await gymRpc('jobdone_gym_vote', { e, v }); await gymLoadEq(c.gym_id); rerender(); } catch (err) { gymErr(err); gymLoadEq(c.gym_id).then(rerender).catch(() => {}); }
}

// Build today: Job's main lifts (upper or lower half), optional extras by muscle, a swap per lift.
function gymBuildSheet() {
  const c = gymCur(); if (!c) return;
  if (A) { toast('Finish or discard the workout you have open first.'); openWk(); return; }
  const have = gymLifts((GYM.eq || {})[c.gym_id] || [], GYM.types || []);
  const last = n => { const s = lastSession(n); return s ? s.date : ''; };
  const needs = new Set((GYM.types || []).flatMap(t => t.lifts)); // pull-ups, dips etc. need a machine even though they're bodyweight
  const extra = mu => LIB.map(e => e.name).filter(n => exInfo(n).muscle === mu && (have.has(n) || (exInfo(n).equip === 'bodyweight' && !needs.has(n))) && !PICK_HIDE.has(n));
  const st = { focus: S.profile.gymFocus === 'upper' ? 'lower' : 'upper', extras: [], swap: {} };
  const rowsU = ((GYM.eq || {})[c.gym_id] || []).filter(gymUsable).map(r => r.type_key);
  const on = l => { const t = (GYM.types || []).find(x => rowsU.includes(x.key) && x.lifts.includes(l)); return t ? t.name : ''; };
  const sh = openSheet('', { label: 'Build today’s workout', mount: b => {
    b.onclick = ev => {
      const f = ev.target.closest('[data-f]'), x = ev.target.closest('[data-x]'), s = ev.target.closest('[data-sw]');
      if (f) { st.focus = f.dataset.f; st.swap = {}; }
      if (x) { const m = x.dataset.x; st.extras = st.extras.includes(m) ? st.extras.filter(y => y !== m) : [...st.extras, m]; }
      if (s) st.swap[s.dataset.sw] = (st.swap[s.dataset.sw] || 0) + 1;
      if (ev.target.closest('#gb-go')) { const r = gymBuild({ ...st, have, last, extra }); closeSheet(sh); gymStart(c, st.focus, r.list.map(i => i.lift)); return; }
      if (f || x || s) draw();
    };
  } });
  const draw = () => {
    const r = gymBuild({ ...st, have, last, extra });
    setSheet(sh, `<div class="stack"><div><div class="eyebrow">Today at ${esc(gymTitle(c))}</div><h2>${st.focus === 'upper' ? 'Upper body' : st.focus === 'lower' ? 'Lower body' : 'Everything'}</h2><div class="cap">Your main lifts, on this gym’s machines.</div></div>
      <div class="seg">${[['upper', 'Upper'], ['lower', 'Lower'], ['all', 'Everything']].map(([k, n]) => `<button data-f="${k}" class="${st.focus === k ? 'on' : ''}">${n}</button>`).join('')}</div>
      <div class="card"><div class="list">${r.list.map(i => `<div class="li"><div class="grow"><div class="t">${esc(i.lift)}</div><div class="s">${esc([i.extra ? 'Extra · ' + i.n : '', on(i.lift) && on(i.lift).toLowerCase() !== i.lift.toLowerCase() ? on(i.lift) : '', last(i.lift) ? '' : 'new for you'].filter(Boolean).join(' · '))}</div></div>${i.opts.length > 1 ? `<button class="icon-btn" data-sw="${i.k}" aria-label="Do ${esc(i.n)} another way">${I.swap}</button>` : ''}</div>`).join('') || '<div class="empty">None of these lifts fit the machines added so far.</div>'}</div>
        ${r.missing.length ? `<div class="cap mt2">Not at this gym yet: ${esc(r.missing.join(', '))}. Add the machine and it shows up here.</div>` : ''}</div>
      <div><div class="eyebrow mb1">Want extra?</div><div class="chips gym-chips">${GYM_EXTRAS.map(m => `<button class="chip ${st.extras.includes(m) ? 'on' : ''}" data-x="${m}">${m}</button>`).join('')}</div></div>
      <button class="btn block primary" id="gb-go" ${r.list.length ? '' : 'disabled'}>Start workout · ${plural(r.list.length, 'lift')}</button></div>`);
  };
  draw();
}
function gymStart(c, focus, lifts) {
  if (!lifts.length || A) return;
  S.profile.gymFocus = focus; persist('jd/meta');
  const name = 'My Gym · ' + (focus === 'upper' ? 'Upper' : focus === 'lower' ? 'Lower' : 'Full body');
  A = { id: uid(), splitId: null, splitName: name, start: Date.now(), touched: Date.now(), ex: lifts.map(n => newExEntry(n, 3)), orig: lifts.slice(), view: 'log', gym: c.gym_id };
  persist('jd/active'); openWk();
  gymRpc('jobdone_gym_use', { g: c.gym_id }).catch(() => {});
}

// ---------- Tour of the whole app (Job, 4 Nov) ----------
// New accounts get it once after setup; Me → Help → Take the tour replays it. The workout part runs on a practice
// workout (nothing saved, no rest alerts) unless a workout is already open or they pick Start for real.
let TOUR = null;
const tq = (q, txt) => [...document.querySelectorAll(q)].find(e => !txt || e.textContent.includes(txt));
const TOUR_STEPS = [ // short on purpose (Job, 22 Nov): four stops, the intro already had them log a set
  { tab: 'today', el: () => tq('#screen .card.nextup'), t: 'Your next workout', d: 'Your plan in order. Train this one and the next moves up.' },
  { tab: 'today', el: () => tq('#screen .wk-card'), t: 'Your week', d: 'Every day you train gets marked. Hit your weekly target to keep the streak.' },
  { tab: 'friends', el: () => tq('#screen [data-a="partyAdd"]') || tq('#screen [data-a="frAddSheet"]'), t: () => tq('#screen [data-a="partyAdd"]') ? 'Train together' : 'Add friends',
    d: () => tq('#screen [data-a="partyAdd"]') ? 'Start a party and see each other’s sets live.' : 'Add a friend with a code or QR. You’ll see when they train and can train together.' },
  { tab: 'today', el: () => tq('.tab-start'), t: 'Start', d: 'At the gym, tap here. Your next workout opens with the weights to beat.', last: true },
];
let PRACTICE_W = null; // the sample workout's finish page; kept in memory only, removed when the tour ends
function tourGo() {
  while (SHEETS.length) closeSheet();
  const p = S && S.profile; if (p) { p.tour1 = true; p.hint1 = true; persist('jd/meta'); }
  TOUR = { i: 0 }; document.getElementById('coach')?.remove(); tourShow();
}
function tourEnd() {
  const pr = A && A.practice; TOUR = null; tourClear();
  if (PRACTICE_W) { delete S.workouts[PRACTICE_W]; PRACTICE_W = null; document.getElementById('recap')?.remove(); invalidate(); }
  if (pr) { A = null; REST = null; persist('jd/active'); }
  if (A) A.open = true; else { NAV.tab = 'today'; NAV.stack = []; }
  render();
}
function tourClear() { document.getElementById('tour')?.remove(); document.querySelectorAll('.tour-hl').forEach(e => e.classList.remove('tour-hl')); }
function tourPractice() { // one plate-loaded lift, so the plate loader step always has plates to show
  startWorkout(null, null, true); while (SHEETS.length) closeSheet();
  A.splitName = 'Sample workout'; A.ex = [newExEntry('Incline Press', 2)];
  touchA(); TOUR.i++; tourShow();
}
function tourShow() {
  tourClear(); if (!TOUR) return;
  const st = TOUR_STEPS[TOUR.i]; if (!st) return tourEnd();
  if (st.tab) { if (A) A.open = false; NAV.tab = st.tab; NAV.stack = []; render(); }
  if (st.wk && A && !A.open) { A.open = true; renderWorkout(); }
  const el = st.el();
  if (!el) { TOUR.i += TOUR.back ? -1 : 1; if (TOUR.i < 0) TOUR.i = 0; return tourShow(); }
  TOUR.back = false;
  el.scrollIntoView({ block: 'center' });
  el.classList.add('tour-hl');
  const b = document.createElement('div'); b.id = 'tour'; b.setAttribute('role', 'dialog'); b.setAttribute('aria-label', 'Tour');
  const n = TOUR_STEPS.length, d = typeof st.d === 'function' ? st.d() : st.d;
  const btns = st.pick && !A ? `<button class="btn sm primary" data-tr="practice">Try a sample workout</button>`
    : `${TOUR.i ? '<button class="btn sm ghost" data-tr="back">Back</button>' : ''}<button class="btn sm primary" data-tr="next">${st.last ? 'Done' : 'Next'}</button>`;
  b.innerHTML = `<div class="tour-n" aria-label="Step ${TOUR.i + 1} of ${n}">${TOUR_STEPS.map((_, k) => `<i class="${k < TOUR.i ? 'done' : k === TOUR.i ? 'cur' : ''}"></i>`).join('')}</div><b>${esc(typeof st.t === 'function' ? st.t() : st.t)}</b><span>${esc(d)}</span><div class="tour-btns"><button class="link" data-tr="skip">Skip tour</button><i class="grow"></i>${btns}</div>`;
  document.body.appendChild(b);
  b.onclick = ev => {
    const k = ev.target.closest('[data-tr]'); if (!k) return; const a = k.dataset.tr;
    if (a === 'skip') return tourEnd();
    if (a === 'practice') return tourPractice();
    if (a === 'back') { TOUR.i--; TOUR.back = true; return tourShow(); }
    if (st.last) return tourEnd();
    if (st.plates && A && A.ex[0] && A.ex[0].sets[0].w == null && !SHEETS.length) { // didn't try it: open it for them, move on once it's closed
      openSetPlates(0, 0); const t = setInterval(() => { if (!TOUR) return clearInterval(t); if (!SHEETS.length) { clearInterval(t); TOUR.i++; tourShow(); } }, 300); return; }
    if (st.go) st.go();
    TOUR.i++; setTimeout(() => { while (SHEETS.length) closeSheet(); tourShow(); }, st.go ? 800 : 0);
  };
  tourPlace(); setTimeout(tourPlace, 350); setTimeout(tourPlace, 900); // panels that slide in move after the first measure
}
function tourPlace() {
  const b = document.getElementById('tour'); if (!b || !TOUR) return;
  let el = document.querySelector('.tour-hl');
  if (!el) { const st = TOUR_STEPS[TOUR.i]; el = st && st.el(); if (!el) return; el.classList.add('tour-hl'); } // the workout redraws its panel
  const r = el.getBoundingClientRect(), h = b.offsetHeight, up = r.top + r.height / 2 > innerHeight / 2;
  b.classList.toggle('below', !up);
  b.style.top = (up ? Math.max(8, r.top - h - 12) : Math.min(innerHeight - h - 8, r.bottom + 12)) + 'px';
  b.style.setProperty('--ax', Math.round(Math.min(innerWidth - 40, Math.max(40, r.left + r.width / 2))) + 'px');
}
addEventListener('scroll', () => { if (TOUR) requestAnimationFrame(tourPlace); }, true);
addEventListener('resize', () => { if (TOUR) tourPlace(); });
function tourAuto() {
  const p = S && S.profile;
  if (!p || p.tour1 || !p.onboarded || TOUR || A || (DEMO && !TESTER) || ix().ws.length || SHEETS.length || NAV.stack.length) return;
  setTimeout(() => { if (!TOUR && !A && !SHEETS.length && S.profile && !S.profile.tour1) tourGo(); }, 900);
}
// What's new (Job, 5 Nov): after an update, people who already train with the app get one sheet listing what changed.
// Shown once per account (saved in the profile, so it syncs). Brand-new accounts skip it; they get the tour instead.
// To announce the next update: change NEWS_ID and the NEWS lines.
const NEWS_ID = '2026-12-v265';
// Only the big things (Job, 15 Nov): a long list nobody reads.
const NEWS = [
  ['Settings, tidied', 'Workout settings are grouped into Rest timer, Targets and Extras. Help rows open with one tap, Help shows which version you’re on, and Erase all data sits on its own. Gyms with only one place don’t need an area any more.'],
  ['Your gym, faster', 'Pick your gym chain and the usual machines come ticked. Untick what your branch doesn’t have and save. New members can pick their gym while setting up, or skip it if they train at home.'],
  ['Smoother moves', 'Swipe in from the left edge and the page follows your finger, with the page before it sliding in underneath. A quick flick works too, and it also takes you out of a workout. Hold Finish to end a workout, so a stray tap can’t. Copy buttons say Copied, greyed-out buttons say what they need, and the Android back button steps back a page.'],
  ['64 new exercises', 'The library has 64 more lifts, each with a how-to. New groups for Traps, Lower back and Full body, and Kettlebell and Band in the equipment filter. Repeat names like Pec Deck are tucked away, and searching for them finds the main lift.'],
  ['Me, tidied', 'Me opens on your card. Everything below it is evenly spaced, the Boulder card is cleaner, and every box in the app now has the same look as the cards. The tab icons are the same size too.'],
  ['Friends, tidied', 'Friends training now show as training, not “Nothing yet today”. Names sit under faces, a green dot means someone is training, and long names stay on one line. What friends see moved to Settings, next to a new Updates check.'],
  ['Monthly report, redone', 'Each month now opens as its own page with clear sections: at a glance, volume, records, muscles and body. Your year card got the same look as the other share cards, and every theme now lines up to the pixel.'],
  ['Me and Settings', 'Your ID card, streak and progress charts now live together under Me. Tap the streak to see a calendar of every day you trained. All the settings moved to their own Settings tab.'],
  ['Fits small phones', 'On small screens with large text, the tick button, Progress tabs and Rewards stamps stay on screen. Split settings and step counts only take sensible numbers, and the greeting uses your first name.'],
  ['Sturdier logging', 'A typo can’t log 99,999 kg any more, and 57,5 on a comma keyboard saves as 57.5. Imports and backups skip broken rows instead of breaking the app, and long workout names fit on share cards.'],
  ['Party fixes', 'Joining a second party asks before you leave the first. Friends who were invited but never joined aren’t on your card or post, and can’t end up running the party.'],
  ['One post per party', 'When you train together, the feed shows one card for the whole party, with everyone’s final numbers. Tap under it to see each person’s own post. Friends who finish first, or only do bodyweight moves, stay on your team card.'],
  ['Tidier screens', 'Spacing and corners are more even on every page. The intro asks one thing per screen and only asks your name when you save your plan.'],
  ['Calmer parties', 'If you leave a party, a friend has to invite you again. Pop-ups and messages now wait their turn instead of piling up. Team cards fit everyone, up to six, in every theme, including friends who left partway.'],
  ['Start without an account', 'New people can try Job’s Done before making an account. Their log stays on the phone, and a free account later backs it up and moves everything over. The intro also asks about your goal and the reason behind it.'],
  ['Smoother parties', 'Training together is steadier. Turns match on both phones, long exercise names come through in full, a friend who finishes shows as finished, and a party ends with that workout instead of following you into the next one.'],
  ['Cleaner share cards', 'Boulder cards sit straight with matching tape, less chalk and numbers that line up. On Summit, the team rows no longer bump into the stats above them.'],
  ['Posts', 'Ask your friends something or share a thought from the top of Friends. You can attach one of your latest sets, so a question like “is this a PR?” comes with the numbers.'],
  ['Gym check-in', 'Went to the gym but don’t want to log? Tap + and pick Gym check-in. The day still counts for your week and your friends see it.'],
  ['Reps and sets graphs', 'Each exercise’s graph can now show total reps or sets per workout, next to e1RM, top set and volume.'],
  ['Tidier pages', 'Titles, section labels, text sizes, corners and spacing now match across the app.'],
  ['Pick muscles', 'Start a workout by tapping the muscles you want to train. You get a workout from the lifts you already do for them.'],
  ['Deload week', 'Taking a lighter week? Turn on Deload week in Settings, Workouts. Those sessions won’t change your last-time numbers.'],
  ['Rest-pause and cluster sets', 'Two new set types. Tap a set number to pick one.'],
  ['Save for Strava', 'Tap ⋯ on a workout and pick Save for Strava, then upload the file on strava.com.'],
  ['Shorter tour', 'The tour is down to four stops. New people now log their first set during sign-up instead.'],
  ['Sign-up check', 'New accounts get a quick, mostly invisible check that keeps bots out. New people also get a few friendly nudges in their first two weeks if they go quiet, and can turn them off in Settings.'],
  ['Party extras', 'Send a 👊 or 🔥 to a friend, ask for a spot, and see their rest count down. If a friend just did the lift you’re on, their set shows under it, with a heads-up when you can leave the plates on. If whoever started the party leaves, someone else takes over.'],
  ['Target line off', 'The “Target:” line under each lift is off now. Turn it back on in Settings → Workouts.'],
  ['Team card', 'After a party workout, pick Team on the share card to show everyone’s kg and who lifted most. Posts to your feed show the team too.'],
  ['Compare with any date', 'Me → Compare puts you on any past day next to you now: weight, measurements, the top set of every lift and how much you trained.'],
  ['Friends in comments', 'Tap a friend’s face or name in the comments to see their card.'],
  ['Party tweaks', 'Take turns is on when a party starts. Invite friends from the button next to the gear. When someone leaves or finishes, everyone sees it straight away.'],
  ['Recovery code', 'Save the code we show you. If you forget your password, tap Forgot password on the sign-in screen and use it to set a new one. Make a new code any time in Settings → Account.'],
  ['Train with friends', 'Start a party from Friends or the workout gear. Take turns tells you whose set is next, and Party settings has No rush, Same rest, Wait for me, Nudge and a party code for gym buddies who aren’t friends yet.'],
  ['Match your friend', 'Join a party and the app offers to match their sets and rest. If they move on to the next lift before you, you’ll see it.'],
  ['Faster invites', 'Invites, friend requests and “Your turn” arrive straight away. With the app open, the Join button shows up the moment you’re invited.'],
  ['Pick your bar', 'The plate loader can count the bar: Olympic, women’s, EZ curl or trap bar, each with a weight you can change. Untick plates your gym doesn’t have.'],
  ['Same as last time', 'One tap fills a lift with last session’s numbers. Tap a set number to add a note or mark it spotted.'],
  ['Workout settings', 'The gear in a workout has invite friends, Big view, text size and targets.'],
  ['Big view', 'Turn your phone sideways for one huge set at a time.'],
  ['Scan a friend', 'Friends → Add a friend → Scan their QR, right in the app.'],
  ['Locker note and gym bag', 'Write your locker number at the top of a workout; it’s cleared when you finish. Add a gym bag list to your daily reminder.'],
  ['Wrapped', 'From 26 December, Today has your year in one picture to share.'],
];
function whatsNew() {
  const p = S && S.profile;
  if (!p || !p.onboarded || p.news === NEWS_ID || DEMO || TOUR || A || SHEETS.length) return;
  p.news = NEWS_ID; persist('jd/meta');
  if (!ix().ws.length) return;
  setTimeout(() => { if (!TOUR && !A && !SHEETS.length) newsSheet(); }, 700);
}
function newsSheet() { // also opened from Me → Help
  const sh = openSheet(`<div class="stack"><div><div class="eyebrow">Updated</div><h2>What’s new</h2></div>
    <ul class="news">${NEWS.map(([t, d]) => `<li><b>${esc(t)}</b><span class="sec">${esc(d)}</span></li>`).join('')}</ul>
    <button class="btn block primary" id="news-ok">Got it</button></div>`, { label: 'What’s new' });
  sh.el.querySelector('#news-ok').onclick = () => closeSheet(sh);
}
// ---------- ID card and friends (Job, 5 Nov) ----------
// A landscape ID card like a real one: photo, name, level in the theme's words and stats on the front; lifts, split, gym and body on the back.
// Opening it blurs the screen behind, it tilts with the phone and flips on a tap. Friends are added only by typing a code (no links).
// Each line can be shown or hidden; body weight and height start hidden. Lifts can be typed in by hand; ones logged in the app get a ✓.
// idcard:start (pure, checked by tests/idcard_check.js)
const ID_LEVELS = { mono: ['Recruit', 'Field agent', 'Double-oh'], spidey: ['Low-level crook', 'Rooftop runner', 'City legend'], climb: ['Fresh chalk', 'Crazy sender', 'Send specialist'], cliffs: ['Base camp', 'Ridge walker', 'Summit veteran'] };
const ID_PLAIN = ['Beginner', 'Intermediate', 'Advanced'];
// Time training comes from the month you started (Job, 8 Nov): the card shows whole years only
// and moves to the next year by itself on the anniversary. Old cards with a picked year keep it until a month is set.
function idYears(o) {
  const m = /^(\d{4})-(\d{2})$/.exec(o.start || ''); if (!m) return o.yr ? +o.yr : 0;
  const d = new Date(), mo = (d.getFullYear() - +m[1]) * 12 + d.getMonth() + 1 - +m[2];
  return mo < 0 ? 0 : mo < 12 ? 0.5 : Math.floor(mo / 12);
}
const idYearsLabel = y => !y ? '' : y < 1 ? 'Under a year' : y === 1 ? '1 year' : y + ' years';
const ID_FIELDS = [['lv', 'Level', true], ['yr', 'Time training', true], ['wk', 'Workouts logged', true], ['since', 'Member since', true], ['prs', 'Top lifts', true], ['sp', 'Your split', true], ['gym', 'Home gym', true], ['bw', 'Body weight', false], ['ht', 'Height', false],
  ['st', 'Current streak', true], ['fav', 'Favourite lift', false], ['life', 'Lifetime kg lifted', true], ['prc', 'PR count', true], ['mon', 'Workouts this month', false], ['bdg', 'Badges', false], ['motto', 'Motto', false]];
// Where each line goes when you haven't chosen (Job, 5 Nov: people pick front, back or off). c.pl carries your choice to friends.
const ID_SIDE = { lv: 'f', yr: 'f', wk: 'f', since: 'f', prs: 'b', sp: 'f', gym: 'b', bw: 'b', ht: 'b', st: 'f', fav: 'b', life: 'b', prc: 'b', mon: 'b', bdg: 'b', motto: 'b' };
// Level, time training, workouts and member since always sit on the front (Job, 5 Nov); the rest can move or hide.
const ID_FIXED = ['lv', 'yr', 'wk', 'since'], ID_FRONT_MAX = 3; // body weight and height share one spot
const idBackMax = liftsOnBack => liftsOnBack ? 4 : 8; // what fits without crowding the code strip
const idSide = (c, k) => ID_FIXED.includes(k) ? 'f' : (c.pl && (c.pl[k] === 'f' || c.pl[k] === 'b') ? c.pl[k] : ID_SIDE[k]);
// The app's pick goes by time training and workouts logged, never by how much you lift.
const idAutoLevel = (years, workouts) => years >= 3 || workouts >= 300 ? 2 : years >= 1 || workouts >= 80 ? 1 : 0;
// Random codes show as JD-XXXXXX; a custom one (only Job's, JEDIDIAH) shows on its own (Job, 5 Nov).
const idCode = c => !c ? 'JD-······' : c.length === 6 ? 'JD-' + c : c;
const idPhotoOk = p => typeof p === 'string' && p.length < 90000 && /^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/.test(p);
// Same layout for all four themes; only colours, words and art change.
const ID_LOOK = {
  mono: { bg: '#0B0B0E', ink: '#F2F2F4', dim: 'rgba(242,242,244,.6)', acc: '#E0303C', band: 'rgba(0,0,0,.45)', fade: '#0B0B0E', ph: '#1C1C22', font: '-apple-system, system-ui, sans-serif', tag: 'AGENT DOSSIER' },
  spidey: { bg: '#0D1A45', ink: '#FFFFFF', dim: 'rgba(255,255,255,.64)', acc: '#E2231A', band: 'rgba(0,0,0,.35)', fade: '#0D1A45', ph: '#22347A', font: '-apple-system, system-ui, sans-serif', tag: 'CITY ID' },
  climb: { bg: '#EFEBE5', ink: '#2A2230', dim: '#776B62', acc: '#6C3FD6', band: 'rgba(42,34,48,.08)', fade: '#F6F3EE', ph: '#D9D1C6', font: '-apple-system, system-ui, sans-serif', tag: 'CLIMBER ID' },
  cliffs: { bg: '#DCEEF6', ink: '#10324A', dim: 'rgba(16,50,74,.64)', acc: '#1F7A99', band: 'rgba(16,50,74,.1)', fade: '#EEF6FA', ph: '#BFD9E6', font: '-apple-system, system-ui, sans-serif', tag: 'EXPEDITION PASS' },
};
function idArt(t, L) { // 856 × 540 scenes, the busy part on the right so text on the left stays clear
  if (t === 'spidey') {
    const b = [[520, 170], [600, 230], [680, 200], [760, 290], [840, 250]];
    let s = '';
    b.forEach(([x, h], i) => { const w = (b[i + 1] ? b[i + 1][0] : 940) - x - 6; s += `<rect x="${x}" y="${540 - h}" width="${w}" height="${h}" fill="#0A1336"/>`;
      for (let r = 0; r < Math.floor(h / 40); r++) for (let c = 0; c < Math.floor((w - 8) / 24); c++) if ((r * 7 + c + i) % 3 === 0) s += `<rect x="${x + 8 + c * 24}" y="${540 - h + 14 + r * 40}" width="9" height="13" fill="#F6C65B" opacity=".6"/>`; });
    return s + `<path d="M856 76 Q 640 200 560 540" stroke="#fff" stroke-width="2" fill="none" opacity=".35"/>`;
  }
  if (t === 'climb') {
    let s = '';
    for (let y = 120; y < 470; y += 90) for (let x = 60; x < 856; x += 90) s += `<circle cx="${x}" cy="${y}" r="4" fill="#C9C0B4"/>`;
    return s;
  }
  if (t === 'cliffs') {
    let s = `<defs><linearGradient id="idsky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#6FB3E6"/><stop offset="1" stop-color="#DCEEF6"/></linearGradient></defs><rect width="856" height="540" fill="url(#idsky)"/><circle cx="740" cy="170" r="40" fill="#FFF4D6" opacity=".95"/>`;
    s += `<path d="M380 470 L520 300 L620 380 L720 250 L856 360 L856 540 L380 540Z" fill="#8A5A40" opacity=".75"/><path d="M420 520 L560 430 L700 480 L856 420 L856 540 L420 540Z" fill="#5E3E2E"/>`;
    [[600, 500], [640, 510], [800, 470], [840, 480]].forEach(([x, y]) => { s += `<path d="M${x} ${y - 54} L${x - 20} ${y} L${x + 20} ${y}Z" fill="#1F4A3A"/>`; });
    return s;
  }
  return `<defs><radialGradient id="idglow" cx=".85" cy="0" r=".9"><stop offset="0" stop-color="#7A1420"/><stop offset="1" stop-color="#0B0B0E"/></radialGradient></defs><rect width="856" height="540" fill="url(#idglow)"/>`
    + `<g stroke="rgba(255,255,255,.14)" stroke-width="2" fill="none"><circle cx="700" cy="300" r="150"/><circle cx="700" cy="300" r="92"/><path d="M500 300 H668 M732 300 H900 M700 120 V268 M700 332 V480"/></g><circle cx="700" cy="300" r="7" fill="${L.acc}" opacity=".7"/>`;
}
const idEsc = s => String(s == null ? '' : s).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
function idParts(c, unit) {
  c = c || {};
  const t = ID_LOOK[c.t] ? c.t : 'mono', L = ID_LOOK[t];
  const cut = (s, n) => { s = String(s == null ? '' : s); return s.length > n ? s.slice(0, n - 1) + '…' : s; };
  const kg = w => { const v = unit === 'lb' ? Math.round(+w * 2.20462 * 10) / 10 : Math.round(+w * 100) / 100; return String(isFinite(v) ? v : 0); };
  const T = (x, y, s, sz, wt = 600, fill = L.ink, extra = '') => `<text x="${x}" y="${y}" font-family="${L.font}" font-size="${sz}" font-weight="${wt}" fill="${fill}" ${extra}>${idEsc(s)}</text>`;
  const open = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 856 540" width="856" height="540"><rect width="856" height="540" fill="${L.bg}"/>`;
  const band = label => `<rect width="856" height="76" fill="${L.band}"/>` + T(40, 49, label, 22, 800, L.ink, 'letter-spacing="5"') + T(816, 49, 'JOB’S DONE', 22, 800, L.acc, 'text-anchor="end" letter-spacing="3"');
  return { t, L, cut, kg, T, open, band };
}
// Badges (Job, 5 Nov: real icons, not a gold circle with text). One line drawing per kind; the colour is the tier.
const BADGE_NS = { w: [1, 10, 25, 50, 100, 150, 200, 300], s: [4, 8, 12, 26, 52], h: [60, 80, 100, 120, 150], v: [10, 100, 500, 1000], p: [10, 50, 100, 250], b: [5, 10, 15], st: [7] };
const BADGE_IC = {
  w: '<path d="M6.5 6.5l11 11M21 21l-1-1M3 3l1 1M18 22l4-4M2 6l4-4M3 10l7-7M14 21l7-7"/>', // dumbbell
  s: '<path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.4-.5-2-1-3-1.1-2.1-.2-4.1 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.2.4-2.3 1-3a2.5 2.5 0 0 0 2.5 2.5z"/>', // flame
  h: '<path d="M9 7.5a3 3 0 0 1 6 0"/><path d="M8.4 7.5h7.2l1.9 3.3A6.2 6.2 0 1 1 6.5 10.8z"/>', // kettlebell
  v: '<rect x="3" y="15" width="18" height="5" rx="1.5"/><rect x="5" y="10" width="14" height="5" rx="1.5"/><rect x="7" y="5" width="10" height="5" rx="1.5"/>', // stacked plates
  p: '<path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6M18 9h1.5a2.5 2.5 0 0 0 0-5H18M4 22h16M10 14.7V17c0 .6-.5 1-1 1.2C7.9 18.8 7 20.2 7 22M14 14.7V17c0 .6.5 1 1 1.2 1.1.6 2 2 2 3.8M18 2H6v7a6 6 0 0 0 12 0z"/>', // trophy
  b: '<path d="M12 3v13M6.5 10.5 12 16l5.5-5.5M5 21h14"/>', // kg down
  st: '<path d="M7 16.5c-1.6 0-2.6-1.6-2.6-4.2S5.6 5 7.6 5s2.6 2.2 2.6 5.2-1.6 6.3-3.2 6.3zM5.6 19.5h3M17 12.5c1.6 0 2.6-1.6 2.6-4.2S18.4 1 16.4 1s-2.6 2.2-2.6 5.2 1.6 6.3 3.2 6.3zM15.4 15.5h3"/>', // footprints
};
// key like 'w50' → { g: 'w', n: 50, tier: 0 bronze / 1 silver / 2 gold }, or null for anything else
function badgeOf(k) {
  const m = /^(st|[wshvpb])(\d+)$/.exec(String(k)); if (!m || !BADGE_NS[m[1]]) return null;
  const ns = BADGE_NS[m[1]], i = ns.indexOf(+m[2]); if (i < 0) return null;
  return { g: m[1], n: +m[2], tier: ns.length < 3 ? 2 : i < ns.length / 3 ? 0 : i < ns.length * 2 / 3 ? 1 : 2 };
}
const BADGE_TIER = [['#E8A877', '#B8682F', '#4A2410'], ['#E9EEF4', '#A9B4C2', '#26303C'], ['#FFE08A', '#E0A526', '#3A2A06']];
// A small round badge as SVG at (x, y) with radius r, for the ID card.
function badgeSVG(k, x, y, r) {
  const b = badgeOf(k); if (!b) return ''; const [hi, lo, ink] = BADGE_TIER[b.tier], id = 'bg' + k + Math.round(x);
  return `<defs><linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${hi}"/><stop offset="1" stop-color="${lo}"/></linearGradient></defs>`
    + `<circle cx="${x}" cy="${y}" r="${r}" fill="url(#${id})"/><circle cx="${x}" cy="${y}" r="${r - 3}" fill="none" stroke="#fff" stroke-opacity=".45" stroke-width="1.5"/>`
    + `<g transform="translate(${x - r * .55} ${y - r * .55}) scale(${(r * 1.1 / 24).toFixed(3)})" fill="none" stroke="${ink}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">${BADGE_IC[b.g]}</g>`;
}
// Long values wrap onto a second line instead of being cut (Job, 5 Nov: a long motto didn't show).
function idWrap(t, n) {
  t = String(t == null ? '' : t); if (t.length <= n) return [t];
  let a = t.lastIndexOf(' ', n); if (a < n * .5) a = n; const l1 = t.slice(0, a).trimEnd(), rest = t.slice(a).trimStart();
  return [l1, rest.length > n ? rest.slice(0, n - 1).trimEnd() + '…' : rest];
}
// Big weights read short: 1.2M kg, 89k kg.
const idBig = (w, unit) => { const v = unit === 'lb' ? +w * 2.20462 : +w; if (!(v > 0)) return '0 ' + unit; return (v >= 1e6 ? (v / 1e6).toFixed(1).replace(/\.0$/, '') + 'M' : v >= 1e4 ? Math.round(v / 1000) + 'k' : String(Math.round(v))) + ' ' + unit; };
// Every movable line as [label, value, highlight] for one side. Body weight and height share one spot.
function idCells(c, side, unit) {
  const S1 = k => idSide(c, k) === side, cut = (t, n) => { t = String(t == null ? '' : t); return t.length > n ? t.slice(0, n - 1) + '…' : t; };
  const kgv = w => { const v = unit === 'lb' ? Math.round(+w * 2.20462 * 10) / 10 : Math.round(+w * 100) / 100; return String(isFinite(v) ? v : 0); };
  const n = v => Math.max(0, Math.floor(+v) || 0);
  const top = side === 'f' && Array.isArray(c.prs) && Array.isArray(c.prs[0]) && S1('prs') ? c.prs[0] : null;
  const body = [c.bw > 0 && S1('bw') ? kgv(c.bw) + ' ' + unit : '', c.ht > 0 && S1('ht') ? Math.round(+c.ht) + ' cm' : ''].filter(Boolean).join(' · ');
  return [top ? ['TOP LIFT', cut(top[0], 14) + ' · ' + kgv(top[1]) + ' ' + unit + ' × ' + (n(top[2]) || 1), 1] : null,
    c.sp && S1('sp') ? ['SPLIT', String(c.sp).split(' · ')[0]] : null, c.gym && S1('gym') ? ['HOME GYM', c.gym] : null, body ? ['BODY', body] : null,
    c.st != null && S1('st') ? ['STREAK', n(c.st) + (n(c.st) === 1 ? ' week' : ' weeks'), n(c.st) >= 4] : null, c.fav && S1('fav') ? ['FAVOURITE LIFT', c.fav] : null,
    c.life != null && S1('life') ? ['LIFTED', idBig(c.life, unit)] : null, c.prc != null && S1('prc') ? ['PRS', String(n(c.prc))] : null,
    c.mon != null && S1('mon') ? ['THIS MONTH', n(c.mon) + (n(c.mon) === 1 ? ' workout' : ' workouts')] : null,
    Array.isArray(c.bdg) && c.bdg.some(badgeOf) && S1('bdg') ? ['BADGES', { badges: c.bdg.filter(badgeOf).slice(0, 3) }] : null, c.motto && S1('motto') ? ['MOTTO', '“' + c.motto + '”'] : null].filter(Boolean);
}
// Front: photo, name, level, stats. photo is a data:image/jpeg URL or null (a silhouette stands in).
// climbing holds sit on top of the left-side fade so they don't look washed out
// climbing holds sit on top of the left-side fade. Matte, lumpy shapes like the Boulder wallpaper (not glossy ovals).
function idHolds(below = 540) { // holds lower than `below` are left off so they don't sit under the extra front lines
  // a lumpy blob: points round an ellipse with set bumps, smoothed through midpoints
  const blob = (x, y, rx, ry, r, seed) => { const n = 5 + seed % 2, p = [];
    for (let i = 0; i < n; i++) { const a = r * Math.PI / 180 + i / n * Math.PI * 2, k = .66 + ((seed * (i + 3) * 37) % 23) / 23 * .5; p.push([x + Math.cos(a) * rx * k, y + Math.sin(a) * ry * k]); }
    const m = i => { const a = p[i % n], b = p[(i + 1) % n]; return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; }, f = v => v.toFixed(1);
    let d = `M${f(m(0)[0])} ${f(m(0)[1])}`; for (let i = 1; i <= n; i++) d += `Q${f(p[i % n][0])} ${f(p[i % n][1])} ${f(m(i)[0])} ${f(m(i)[1])}`; return d + 'Z'; };
  let s = '<g opacity=".5">'; // faded into the wall like the Boulder wallpaper
  [[790, 170, 40, 27, 12, '#EEC64A'], [720, 268, 18, 13, -25, '#E58BB0']]
    .filter(([, y, , ry]) => y + ry < below).forEach(([x, y, rx, ry, r, c], i) => { const d = blob(x, y, rx, ry, r, i + 2);
      s += `<path d="${blob(x + 4, y + 6, rx, ry, r, i + 2)}" fill="#6B5E50" opacity=".28"/><path d="${d}" fill="${c}"/><path d="${blob(x - rx * .12, y - ry * .18, rx * .62, ry * .5, r, i + 2)}" fill="#fff" opacity=".14"/><circle cx="${x + rx * .08}" cy="${y - ry * .1}" r="${rx > 28 ? 4 : 3}" fill="#4A4038" opacity=".55"/>`; });
  return s + '</g>';
}
function idFront(c, code, unit = 'kg', photo = null, foot = 'Tap to flip') { // code false = no friend code on it
  c = c || {}; const { t, L, cut, kg, T, open, band } = idParts(c, unit), lv = Math.max(0, Math.min(2, Math.floor(+c.lv) || 0));
  // Layout (Job, 5 Nov: front felt empty): photo 104 to 304; name level with its top, stats level with its bottom;
  // then a strip with the top lift and the split (or home gym), so the front has the good stuff too.
  const PY = 104, PS = 200;
  let s = open + idArt(t, L) + `<defs><linearGradient id="idfade" x1="0" y1="0" x2="1" y2="0"><stop offset=".5" stop-color="${L.fade}" stop-opacity=".96"/><stop offset=".85" stop-color="${L.fade}" stop-opacity=".2"/></linearGradient><clipPath id="idph"><rect x="40" y="${PY}" width="${PS}" height="${PS}" rx="16"/></clipPath></defs><rect width="856" height="540" fill="url(#idfade)"/>` + (t === 'climb' ? idHolds(idCells(c, 'f', unit).length ? PY + PS + 22 : 540) : '') + band(ID_LOOK[t].tag);
  s += `<rect x="40" y="${PY}" width="${PS}" height="${PS}" rx="16" fill="${L.ph}"/>`;
  s += idPhotoOk(photo) ? `<image href="${photo}" x="40" y="${PY}" width="${PS}" height="${PS}" preserveAspectRatio="xMidYMid slice" clip-path="url(#idph)"/>`
    : `<g clip-path="url(#idph)"><circle cx="140" cy="${PY + 78}" r="42" fill="${L.dim}" opacity=".7"/><path d="M62 ${PY + PS} C 66 ${PY + 134}, 214 ${PY + 134}, 218 ${PY + PS}Z" fill="${L.dim}" opacity=".7"/></g>`;
  s += `<rect x="40" y="${PY}" width="${PS}" height="${PS}" rx="16" fill="none" stroke="${L.ink}" stroke-opacity=".25" stroke-width="3"/>`;
  const X = 272;
  s += T(X, PY + 40, cut(c.n || 'Lifter', 16), 46, 800);
  if (c.lv != null && idSide(c, 'lv') === 'f') { const lvl = (ID_LEVELS[t] || ID_LEVELS.mono)[lv], pw = Math.min(330, 36 + lvl.length * 15);
    s += `<rect x="${X}" y="${PY + 62}" width="${pw}" height="40" rx="20" fill="${L.acc}"/>` + T(X + pw / 2, PY + 89, lvl.toUpperCase(), 19, 800, '#fff', 'text-anchor="middle" letter-spacing="1.5"') + T(X + pw + 14, PY + 89, ID_PLAIN[lv], 19, 600, L.dim); }
  const wk = Math.max(0, Math.floor(+c.wk) || 0);
  [c.yr && idSide(c, 'yr') === 'f' ? [c.yr === 'Under a year' ? '< 1 year' : c.yr, 'of training'] : null, c.wk != null && idSide(c, 'wk') === 'f' ? [String(wk), wk === 1 ? 'workout' : 'workouts'] : null, c.since && idSide(c, 'since') === 'f' ? [c.since, 'member since'] : null].filter(Boolean)
    .forEach(([v, k], i) => { const x = X + i * 176; s += T(x, PY + PS - 24, cut(v, 10), 30, 800) + T(x, PY + PS, k, 17, 500, L.dim); });
  // strip under the photo: two of top lift, split, home gym
  const cells = idCells(c, 'f', unit).slice(0, 3);
  if (cells.length) { s += `<line x1="40" y1="${PY + PS + 26}" x2="816" y2="${PY + PS + 26}" stroke="${L.ink}" stroke-opacity=".12" stroke-width="2"/>`;
    const cw = 776 / cells.length, n = cells.length === 3 ? 22 : 32, fs = cells.length === 3 ? 20 : 23;
    cells.forEach(([k, v, hot], i) => { const x = 40 + i * cw; s += T(x, PY + PS + 60, k, 15, 800, L.dim, 'letter-spacing="3"') + (v && v.badges ? v.badges.map((b, m) => badgeSVG(b, x + 20 + m * 50, PY + PS + 92, 19)).join('') : idWrap(v, n).map((ln, j) => T(x, PY + PS + 92 + j * (fs + 4), ln, fs, 700, hot ? L.acc : L.ink)).join('')); }); }
  s += `<rect y="470" width="856" height="70" fill="${L.acc}" opacity=".14"/>` + (code === false ? T(40, 516, 'JOB’S DONE', 26, 800, L.acc, 'letter-spacing="4"') : T(40, 515, idCode(code), 26, 800, L.acc, 'letter-spacing="3"')) + T(816, 514, foot, 18, 600, L.dim, 'text-anchor="end"');
  return s + '</svg>';
}
// Back: top lifts (✓ = logged in Job's Done, no mark = typed in), then split, home gym, body.
function idBack(c, code, unit = 'kg') {
  c = c || {}; const { L, cut, kg, T, open, band } = idParts(c, unit);
  const backLifts = Array.isArray(c.prs) && idSide(c, 'prs') === 'b';
  let s = open + band(backLifts ? 'TOP LIFTS' : 'ABOUT'), y = 136;
  if (backLifts) {
    const prs = c.prs.slice(0, 3).filter(x => Array.isArray(x));
    if (!prs.length) { s += T(40, y, 'No lifts picked yet', 26, 500, L.dim); y += 52; }
    prs.forEach(([l, w, r, ok]) => { s += T(40, y, cut(l, 22), 25, 600).replace('</text>', ok ? `<tspan dx="10" font-size="18" font-weight="800" fill="${L.acc}">✓</tspan></text>` : '</text>') + T(816, y, `${kg(w)} ${unit} × ${Math.floor(+r) || 1}`, 25, 800, L.acc, 'text-anchor="end"');
      s += `<line x1="40" y1="${y + 16}" x2="816" y2="${y + 16}" stroke="${L.ink}" stroke-opacity=".1" stroke-width="2"/>`; y += 50; });
    if (prs.some(x => x[3])) { s += T(40, y - 6, '✓ logged in Job’s Done', 16, 600, L.dim); y += 20; }
    y += 22;
  }
  // two columns; 4 fit under the lifts, 10 without them
  const rows = idCells(c, 'b', unit).slice(0, backLifts ? 4 : 10);
  if (!backLifts) y = 128;
  // rows grow when a value needs two lines; anything that would run into the code strip is left off
  let ry = y;
  for (let i = 0; i < rows.length; i += 2) {
    const pair = rows.slice(i, i + 2).map(r => [r, r[1] && r[1].badges ? r[1] : idWrap(r[1], 32)]), h = pair.some(([, w]) => w.length > 1) ? 88 : 64;
    if (ry + h - 10 > 470) break; // keep a gap above the code strip
    pair.forEach(([[k, , hot], w], j) => { const x = 40 + j * 400; s += T(x, ry, k, 15, 800, L.dim, 'letter-spacing="3"') + (w.badges ? w.badges.map((b, m) => badgeSVG(b, x + 20 + m * 52, ry + 32, 19)).join('') : w.map((ln, m) => T(x, ry + 30 + m * 26, ln, 24, 700, hot ? L.acc : L.ink)).join('')); });
    ry += h;
  }
  if (!backLifts && !rows.length) s += T(40, y, 'Nothing on the back yet', 26, 500, L.dim);
  s += `<rect y="470" width="856" height="70" fill="${L.acc}" opacity=".14"/>` + T(40, 515, idCode(code), 26, 800, L.acc, 'letter-spacing="3"') + T(816, 514, 'Add me: Friends → Add a friend', 18, 600, L.dim, 'text-anchor="end"');
  return s + '</svg>';
}
// idcard:end
// 'f', 'b' or '' (off). Older saves only had on/off; those keep their default side.
const idWhere = k => { const o = S.profile.id || {}, w = o.w || {}, f = o.f || {}, d = ID_FIELDS.find(x => x[0] === k);
  if (ID_FIXED.includes(k)) return 'f';
  if (k in w) return w[k]; if (k in f) return f[k] ? ID_SIDE[k] : ''; return d && d[2] ? ID_SIDE[k] : ''; };
const idOn = k => !!idWhere(k);
function idCard(forFriends) {
  const p = S.profile, o = p.id || {}, ws = ix().ws.filter(w => !w.skipped), best = ix().best, hist = ix().hist;
  const logged = Object.keys(best).filter(n => best[n].maxW > 0 && !/ \((L|R)\)$/.test(n));
  // picks: names of logged lifts, or typed-in ones saved as [name, kg, reps]
  const own = (o.own || []).filter(x => Array.isArray(x) && x[0]);
  let picks = o.prs && o.prs.length ? o.prs : logged.slice().sort((a, b) => (hist[b] || []).length - (hist[a] || []).length).slice(0, 3);
  const prs = picks.map(n => { const m = own.find(x => x[0] === n); if (m) return [String(m[0]).slice(0, 40), +m[1], +m[2] || 1, 0]; const b = best[n]; return b && b.maxW > 0 ? [n.slice(0, 40), b.maxW, b.rep[b.maxW] || 1, 1] : null; }).filter(Boolean).slice(0, 3);
  const lv = [0, 1, 2].includes(o.lv) ? o.lv : idAutoLevel(idYears(o), ws.length);
  const created = USER && USER.created_at ? new Date(USER.created_at) : (ws[0] ? parseYmd(ws[0].date) : new Date());
  const rot = S.rotation.map(splitById).filter(Boolean).map(s => s.name), g = gymOn() ? gymCur() : null, lw = latestWeight();
  const c = { v: 2, n: (p.name || '').slice(0, 40), t: theme() };
  if (o.hidden && forFriends) return { ...c, hidden: true }; // friends see only your name; you still see the whole card
  if (idOn('lv')) c.lv = lv;
  if (idOn('yr')) c.yr = idYearsLabel(idYears(o));
  if (idOn('wk')) c.wk = ws.length;
  if (idOn('since')) c.since = created.toLocaleDateString('en-GB', { month: 'short', year: 'numeric' });
  if (idOn('prs')) c.prs = prs;
  if (idOn('sp') && rot.length) c.sp = rot.join(' / ').slice(0, 40) + ' · ' + plural(p.weeklyTarget || 4, 'day') + ' a week';
  if (idOn('gym') && g) c.gym = (g.brand + (g.independent ? '' : ' · ' + g.branch)).slice(0, 60);
  if (idOn('bw') && (lw || o.bw > 0)) c.bw = Math.round((lw ? lw.w : +o.bw) * 10) / 10;
  if (idOn('ht') && p.heightCm) c.ht = p.heightCm;
  if (idOn('st')) c.st = parseInt(streakText(), 10) || 0;
  if (idOn('fav')) { const f = o.fav || logged.slice().sort((a, b) => (hist[b] || []).length - (hist[a] || []).length)[0]; if (f) c.fav = String(f).slice(0, 40); } // your pick, else the lift you log most
  if (idOn('life')) c.life = Math.round(ws.reduce((a, w) => a + wVol(w), 0));
  if (idOn('prc')) c.prc = ix().prs.length;
  if (idOn('mon')) c.mon = ws.filter(w => ymOf(w.date) === ymOf(today())).length;
  if (idOn('bdg')) c.bdg = badgeList().filter(b => b.at).sort((a, b) => a.at < b.at ? 1 : -1).slice(0, 3).map(b => b.k);
  if (idOn('motto') && o.motto) c.motto = String(o.motto).slice(0, 40);
  c.pl = {}; for (const [k] of ID_FIELDS) if (idOn(k)) c.pl[k] = idWhere(k);
  return c;
}
// The card is saved for friends only after you open it once (profile.id.on). Sent again when something on it changes.
let ID_SENT = '', ID_CODE = '', ID_PHOTO = null;
try { ID_CODE = localStorage.getItem('jd-idcode') || ''; ID_PHOTO = localStorage.getItem('jd-idphoto') || null; } catch (e) {}
let idFetched = false;
async function idSync(force) {
  if (!HOSTED || !SB || !USER || DEMO || !S || !(S.profile.id || {}).on) return;
  if (!idFetched) { idFetched = true; try { const r = await gymRpc('jobdone_card_get'); if (r) { ID_PHOTO = idPhotoOk(r.photo) ? r.photo : null; try { ID_PHOTO ? localStorage.setItem('jd-idphoto', ID_PHOTO) : localStorage.removeItem('jd-idphoto'); } catch (e) {} } } catch (e) { idFetched = false; } }
  const j = JSON.stringify(idCard(true)); if (j === ID_SENT && !force) return; ID_SENT = j;
  try { const code = await gymRpc('jobdone_card_save', { p: JSON.parse(j) }); if (code && code !== ID_CODE) { ID_CODE = code; try { localStorage.setItem('jd-idcode', code); } catch (e) {} rerender(); } } catch (e) { ID_SENT = ''; }
}
const idSrc = svg => 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
// The viewer: blurs the screen behind, a drag tilts the card, a tap flips it.
// Viewer icons (Lucide, ISC licence)
const IV_IC = { cmp: '<path d="M3 3v16a2 2 0 0 0 2 2h16"/><path d="M18 17V9M13 17V5M8 17v-3"/>', qr: '<rect width="5" height="5" x="3" y="3" rx="1"/><rect width="5" height="5" x="16" y="3" rx="1"/><rect width="5" height="5" x="3" y="16" rx="1"/><path d="M21 16h-3a2 2 0 0 0-2 2v3M21 21v.01M12 7v3a2 2 0 0 1-2 2H7M3 12h.01M12 3h.01M12 16v.01M16 12h1M21 12v.01M12 21v-1"/>', more: '<circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/><circle cx="5" cy="12" r="1"/>', x: '<path d="M18 6 6 18M6 6l12 12"/>', share: '<path d="M12 2v13M16 6l-4-4-4 4"/><path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8"/>' };
const IVI = k => `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${IV_IC[k] || RC_IC[k] || ''}</svg>`;
function idView(c, code, photo, o = {}) {
  document.getElementById('idv')?.remove();
  const el = document.createElement('div'); el.id = 'idv'; el.className = 'idv'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', 'ID card for ' + (c.n || 'you'));
  el.innerHTML = `<div class="idv-in"><div class="idv-card" tabindex="0" aria-label="Tap to flip"><img class="idv-f" alt="Front of the card" src="${idSrc(idFront(c, code, U(), photo))}"><img class="idv-b" alt="Back of the card" src="${idSrc(idBack(c, code, U()))}"></div>
    <p class="idv-hint">Drag the card to tilt it. Tap to flip.</p>
    <div class="idv-acts">${o.train ? `<button class="idv-r" data-v="train"><span class="idv-ic main">${IVI('db')}</span>Train together</button>` : ''}${o.share ? `<button class="idv-r" data-v="share"><span class="idv-ic main">${IVI('share')}</span>Share</button>` : ''}${o.duo ? `<button class="idv-r" data-v="duo"><span class="idv-ic">${IVI('cmp')}</span>Compare</button>` : ''}${o.share ? `<button class="idv-r" data-v="qr"><span class="idv-ic">${IVI('qr')}</span>QR code</button>` : ''}${o.remove || o.block ? `<button class="idv-r" data-v="more" aria-expanded="false"><span class="idv-ic">${IVI('more')}</span>More</button>` : ''}
      ${o.remove || o.block ? `<div class="idv-more" hidden>${o.remove ? '<button data-v="rm">Remove friend</button>' : ''}${o.block ? '<button data-v="block">Block</button>' : ''}</div>` : ''}</div></div>
    <button class="idv-x" data-v="close" aria-label="Close">${IVI('x')}</button>`;
  document.body.appendChild(el);
  const card = el.querySelector('.idv-card'), MAX = 16, still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let flip = false, drag = null, moved = 0; // phone-motion tilt removed (Job, 5 Nov: glitchy); drag still tilts
  const tilt = (x, y) => { x = Math.max(-1, Math.min(1, x)); y = Math.max(-1, Math.min(1, y)); card.style.setProperty('--ry', (x * MAX).toFixed(2) + 'deg'); card.style.setProperty('--rx', (-y * MAX).toFixed(2) + 'deg'); card.style.setProperty('--sx', (x * 30 - 10).toFixed(1) + '%'); card.style.setProperty('--sy', (y * 30).toFixed(1) + '%'); };
  const close = () => { el.classList.add('out'); setTimeout(() => el.remove(), 180); };
  card.addEventListener('pointerdown', e => { drag = card.getBoundingClientRect(); moved = 0; card.classList.add('live'); try { card.setPointerCapture(e.pointerId); } catch (x) {} });
  card.addEventListener('pointermove', e => { if (!drag || still) return; moved++; tilt(((e.clientX - drag.left) / drag.width - .5) * 2, ((e.clientY - drag.top) / drag.height - .5) * 2); });
  card.addEventListener('pointerup', () => { card.classList.remove('live'); if (moved < 4) { flip = !flip; card.style.setProperty('--flip', flip ? '180deg' : '0deg'); } drag = null; tilt(0, 0); });
  card.addEventListener('pointercancel', () => { drag = null; card.classList.remove('live'); tilt(0, 0); });
  card.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); flip = !flip; card.style.setProperty('--flip', flip ? '180deg' : '0deg'); } });
  el.addEventListener('click', e => { const v = e.target.closest('[data-v]'); if (e.target === el || (v && v.dataset.v === 'close')) close(); if (v && v.dataset.v === 'share') idShare(); if (v && v.dataset.v === 'qr') { close(); qrSheet(); } if (v && v.dataset.v === 'duo') { close(); o.duo(); } if (v && v.dataset.v === 'train') { close(); o.train(); } if (v && v.dataset.v === 'rm') { close(); o.remove(); } if (v && v.dataset.v === 'block') { close(); o.block(); } if (v && v.dataset.v === 'more') { const m = el.querySelector('.idv-more'); m.hidden = !m.hidden; v.setAttribute('aria-expanded', String(!m.hidden)); } });
  addEventListener('keydown', function esc(e) { if (e.key === 'Escape') { close(); removeEventListener('keydown', esc); } });
  setTimeout(() => card.focus(), 50);
}
// Me: the ID card itself sits at the top (Job, 5 Nov). Tap it to enlarge and flip; Edit card changes what's on it.
// Friend requests (Job, 6 Nov): a red dot on the Friends button when someone has asked. Checked once per app open.
const frTab = () => { if (HOSTED) { frBtn(); inboxStart(); } const n = HOSTED ? (REQS || []).filter(r => r.dir === 'in').length : 0;
  return `<button class="tab ${NAV.tab === 'friends' ? 'on' : ''}${n ? ' has-dot' : ''}" data-a="tab" data-k="friends" aria-label="Friends${n ? ', ' + n + ' new' : ''}" ${NAV.tab === 'friends' ? 'aria-current="page"' : ''}>${I.friends.replace('viewBox="0 0 24 24"', 'viewBox="0 -.75 24 24"')}<span>Friends</span></button>`; };
const frBtn = () => { if (!HOSTED) return ''; if (REQS === null) reqsLoad(); if (FRIENDS === null && USER) { FRIENDS = undefined; friendsLoad(true); } statSync(); const n = (REQS || []).filter(r => r.dir === 'in').length;
  return `<button class="btn sm top-ic${n ? ' has-dot' : ''}" data-a="friends" aria-label="Friends${n ? ', ' + n + ' new' : ''}" title="Friends">${I.friends}</button>`; };
function meCard() {
  const lw = latestWeight(), p = S.profile;
  return `<div class="stack g1"><button class="idc-prev" data-a="idOpen" aria-label="Open your ID card"><img class="idc" alt="" src="${idSrc(idFront(idCard(), ID_CODE, U(), ID_PHOTO, 'Tap to open'))}"></button>
    <div class="row between g3"><span class="cap">${lw && p.heightCm ? 'BMI ' + (lw.w / (p.heightCm / 100) ** 2).toFixed(1) : ''}</span><button class="link" data-a="idCard">Edit card</button></div></div>`;
}
// Card editor, grouped (Job, 5 Nov): About you, What's on the card (front / back / off, with each line's own input right under it), Sharing.
const idSeg = (k, t) => srow(t, `<div class="seg id-seg">${[['f', 'Front'], ['b', 'Back'], ['', 'Off']].map(([v, l]) => `<button class="${idWhere(k) === v ? 'on' : ''}" data-a="idWhere" data-k="${k}" data-v="${v}">${l}</button>`).join('')}</div>`);
function viewIdCard() {
  const o = S.profile.id || {}, c = idCard(), auto = ![0, 1, 2].includes(o.lv), names = ID_LEVELS[c.t] || ID_LEVELS.mono;
  if (!o.on) { S.profile.id = { ...o, on: true }; persist('jd/meta'); setTimeout(() => idSync(true), 0); }
  const lw = latestWeight(), seg = k => { const f = ID_FIELDS.find(x => x[0] === k); return f && (k !== 'gym' || gymOn()) ? idSeg(k, f[1]) : ''; };
  return `<div class="stack">${backBtn('Me')}<div class="top pt0"><div><div class="eyebrow">Profile</div><h1>Your ID card</h1></div></div>
  <button class="idc-prev" data-a="idOpen" aria-label="Open your ID card"><img class="idc" alt="" src="${idSrc(idFront(c, ID_CODE, U(), ID_PHOTO, 'Tap to open'))}"></button>
  <button class="btn block primary" data-a="idOpen">View card</button>
  <section><div class="sgh">About you</div><div class="sgrp">
    <div class="xr"><span class="grow">Photo<span class="s">Only friends you’ve added by code see it</span></span><label class="btn sm">${ID_PHOTO ? 'Change' : 'Add'}<input type="file" accept="image/*" id="id-photo" hidden></label>${ID_PHOTO ? '<button class="btn sm ghost" data-a="idPhotoRm">Remove</button>' : ''}</div>
    <div class="xr xr-col"><span class="grow">Level<span class="s">${auto ? 'Picked from how long you’ve trained and how many workouts you’ve logged' : 'You picked this'}</span></span>
      <div class="chips wrap mt2">${['auto', 0, 1, 2].map(k => `<button class="chip ${(auto ? 'auto' : o.lv) === k ? 'on' : ''}" data-a="idLevel" data-k="${k}">${k === 'auto' ? 'Let the app pick' : esc(names[k])}</button>`).join('')}</div></div>
    <label class="xr"><span class="grow">Started training<span class="cap" style="display:block">${idYearsLabel(idYears(o)) || 'Pick the month you started'}</span></span><input class="xr-in" type="month" id="id-start" max="${today().slice(0, 7)}" value="${o.start || ''}"></label>
  </div><div class="sgf">Level, time training, workouts and member since are always on the front.</div></section>
  <section><div class="sgh">Your training</div><div class="sgrp">
    ${seg('prs')}
    ${idOn('prs') ? `<button class="xr" data-a="idLifts"><span class="grow">Pick your top lifts<span class="s">${c.prs && c.prs.length ? esc(c.prs.map(x => x[0] + (x[3] ? ' ✓' : '')).join(', ')) : 'Pick from your lifts or type one in'}</span></span>${I.right}</button>` : ''}
    ${seg('sp')}${seg('gym')}${seg('fav')}${idOn('fav') ? `<button class="xr" data-a="idFav"><span class="grow">Pick your favourite lift<span class="s">${o.fav ? esc(o.fav) : 'The one you log most: ' + esc(c.fav || 'none yet')}</span></span>${I.right}</button>` : ''}${seg('prc')}${seg('life')}${seg('st')}${seg('mon')}${seg('bdg')}
  </div></section>
  <section><div class="sgh">About your body</div><div class="sgrp">
    ${seg('bw')}
    ${idOn('bw') && !lw ? `<label class="xr"><span class="grow">Body weight for the card<span class="s">Or log a weigh-in and it’s used instead</span></span><input class="xr-in" id="id-bw" inputmode="decimal" value="${o.bw ? dw(o.bw) : ''}" placeholder="${U()}"></label>` : ''}
    ${seg('ht')}
    ${idOn('ht') && !S.profile.heightCm ? snum('Height', 'set-h', 'heightCm', '', 'Add', 'cm') : ''}
  </div></section>
  <section><div class="sgh">Your words</div><div class="sgrp">
    ${seg('motto')}
    ${idOn('motto') ? `<label class="xr"><span class="grow">Motto<span class="s">One line, up to 40 letters. Only friends see it.</span></span><input class="xr-in" id="id-motto" maxlength="40" value="${esc(o.motto || '')}" placeholder="Earn it"></label>` : ''}
  </div><div class="sgf">The front fits ${ID_FRONT_MAX} of these and the back fits ${idBackMax(idWhere('prs') === 'b')}.</div></section>
  <section><div class="sgh">Sharing</div><div class="sgrp">
    ${srow('Show my card to friends', swi(!o.hidden, 'idHide'), o.hidden ? 'Hidden. Friends only see your name.' : 'Turn off to hide it. Friends will only see your name.')}
    ${srow(`<span class="num f22">${esc(idCode(ID_CODE))}</span>`, `<button class="btn sm" data-a="idCopy" ${ID_CODE ? '' : 'disabled'}>Copy</button>`, 'Friends type this in Friends → Add a friend to send you a request. There are no invite links.')}
    ${srow('Friend code on shared picture', swi(!o.shareNoCode, 'idShareCode'), o.shareNoCode ? 'Left off when you share your card' : 'Turn off to share your card without it')}
    ${slink('Friends', 'friends')}
  </div><div class="sgf">Only friends you’ve added by code see your card. Sharing makes a picture of the front only.</div></section></div>`;
}
// Opening the card or Friends gives you a code (your card is then saved for friends to see).
function idTurnOn() { const o = S.profile.id || {}; if (o.on) return; S.profile.id = { ...o, on: true }; persist('jd/meta'); idSync(true); }
// At the gym (Job, 5 Nov): when a workout starts, ask once whether to tell friends ("Don't ask again" remembers the answer).
// Friends see it until you finish, or for 3 hours at most. No general online status.
const atGymWhere = () => { const g = gymOn() ? gymCur() : null; return g ? g.brand + (g.independent ? '' : ' · ' + g.branch) : 'the gym'; };
const atGymCan = () => HOSTED && SB && USER && !DEMO && S && (S.profile.id || {}).on;
async function atGymSet(on) {
  if (!atGymCan()) return;
  try { await gymRpc('jobdone_at_gym', { p_gym: on ? atGymWhere() : null }); if (A && on) { A.atGym = true; touchA(); } if (on) toast('Friends can see you’re at ' + esc(atGymWhere())); }
  catch (e) { if (on) toast('Couldn’t tell your friends. Check your connection.'); }
}
function atGymAsk() {
  if (!atGymCan() || !A || A.practice || A.atGym) return;
  whenClear(() => { if (!A || A.atGym || A.view === 'summary') return; confirmSheet({ title: 'Tell friends you’re at the gym?', body: `They see “At ${esc(atGymWhere())}” until you finish.`, ok: 'Tell them', no: 'Not now', key: 'atGym', noToo: true, onOk: () => atGymSet(true) }); });
}
const atGymAgo = t => { const m = Math.max(1, Math.round((Date.now() - new Date(t).getTime()) / 60000)); return m < 60 ? m + ' min' : Math.floor(m / 60) + ' h ' + (m % 60) + ' min'; };
let FRIENDS = null, REQS = null;
// Friend requests and party invites (Job, 13 Nov: "I can't see them"). Shown on top of Today and of both Friends tabs.
function reqsCard() {
  const rin = HOSTED && USER ? (REQS || []).filter(r => r.dir === 'in') : []; if (!rin.length) return '';
  return `<div class="card inbox-card"><div class="eyebrow">${rin.length > 1 ? rin.length + ' friend requests' : 'Friend request'}</div><div class="list">${rin.map(r => `<div class="li fr-req">${face(r.n || '?', null, 'mono')}<div class="grow"><div class="t ell">${esc(r.n || 'Someone')}</div><div class="s">wants to be friends</div><div class="row g2 mt2"><button class="btn sm primary" data-a="frYes" data-k="${esc(r.id)}">Accept</button><button class="btn sm ghost" data-a="frNo" data-k="${esc(r.id)}">Decline</button></div></div></div>`).join('')}</div></div>`;
}
// Bell on Today (Job, 13 Nov): friend requests and party invites in one place, with a count.
// v186: reactions and comments on your posts (last 48 h) also land in the bell. Seen keys are kept on the phone.
let ACTS = [], ACT_AT = 0;
const actSeen = () => new Set(lsGet('acts', []));
const actNew = () => { const s = actSeen(); return (ACTS || []).filter(a => !s.has(a.k)); };
const actMarkSeen = () => { if (actNew().length) { lsSet('acts', (ACTS || []).map(a => a.k)); rerender(); } };
const actLine = a => a.kind === 'react' ? `reacted ${esc(a.r || '')} to your workout` : `commented: “${esc(a.body || '')}”`;
function actsCard() {
  if (!ACTS || !ACTS.length) return ''; const fresh = new Set(actNew().map(a => a.k));
  return `<div class="card inbox-card"><div class="eyebrow">On your posts</div><div class="list">${ACTS.slice(0, 20).map(a => `<div class="li${fresh.has(a.k) ? ' act-new' : ''}">${face(a.n || '?', null, 'mono')}<div class="grow"><div class="t ell">${esc(a.n || 'A friend')}</div><div class="s">${actLine(a)}</div></div></div>`).join('')}</div></div>`;
}
const inboxCount = () => !HOSTED || !USER ? 0 : (REQS || []).filter(r => r.dir === 'in').length + (GAME_ON && joinBanner() ? 1 : 0) + actNew().length;
const bellBtn = () => { if (!HOSTED || !USER || DEMO) return ''; const n = inboxCount();
  return `<button class="icon-btn bell-btn" data-a="inbox" aria-label="Notifications${n ? ', ' + n + ' new' : ''}" title="Notifications">${IC.bell}${n ? `<b class="bell-n num">${n > 9 ? '9+' : n}</b>` : ''}</button>`; };
function inboxSheet() {
  const body = inboxHTML(); setTimeout(actMarkSeen, 0);
  openSheet(`<div class="stack inbox-sh"><h2>Notifications</h2>${body || '<div class="empty">Nothing new. Friend requests, party invites and reactions to your posts show up here.</div>'}</div>`, { label: 'Notifications', mount: (b, sh) => {
    b.addEventListener('click', e => { if (e.target.closest('[data-a="frYes"],[data-a="frNo"],[data-a="joinFriend"]')) setTimeout(() => closeSheet(sh), 0); });
  } });
}
const inboxHTML = () => (GAME_ON ? joinBanner() : '') + reqsCard() + actsCard();
// Check for new requests and party invites every minute while the app is open, and right away when it comes back
// to the front. Two small calls; stops when signed out or in the background. New ones get a toast once.
// v180: the refresh uses jobdone_friends_live (no photos, a few KB); names and photos reload every 10 minutes or when
// someone is added or removed. Every 15 s while you're in a party or invited to one, every minute otherwise.
let INBOX_ON = false, INBOX_T = 0, INBOX_SEEN = null, FR_FULL_AT = 0, STAT_AT = 0;
const inboxSig = () => JSON.stringify([(FRIENDS || []).map(x => [x.id, x.stat, x.at_gym, x.nudged_me, !!x.photo, x.card]), REQS, (ACTS || []).map(a => a.k)]);
const partyLive = () => partyIds().length > 0 || (Array.isArray(FRIENDS) && !!USER && FRIENDS.some(x => { const l = liveOf(x); return l && lvParty(l).includes(USER.id); }));
async function inboxPoll() {
  clearTimeout(INBOX_T); if (!HOSTED || !USER || document.hidden) return;
  const full = !Array.isArray(FRIENDS) || Date.now() - FR_FULL_AT > 600e3, was = inboxSig();
  const actDue = Date.now() - ACT_AT > 55e3; // once a minute even when the party poll runs faster
  const [f, r, ac] = await Promise.allSettled([gymRpc(full ? 'jobdone_friends_list' : 'jobdone_friends_live'), gymRpc('jobdone_friend_requests'), actDue ? gymRpc('jobdone_activity') : Promise.resolve(null)]);
  if (actDue && ac.status === 'fulfilled') { ACTS = ac.value || []; ACT_AT = Date.now(); }
  if (f.status === 'fulfilled') { const rows = f.value || [];
    if (full) { FRIENDS = rows; FR_FULL_AT = Date.now(); }
    else { const by = new Map((FRIENDS || []).map(x => [x.id, x])); if (rows.length !== by.size || rows.some(x => !by.has(x.id))) FR_FULL_AT = 0; // someone added or removed: full reload next
      FRIENDS = rows.filter(x => by.has(x.id)).map(x => ({ ...by.get(x.id), ...x })); } }
  if (r.status === 'fulfilled') REQS = r.value || [];
  if (partyIds().length && Date.now() - STAT_AT > 5 * 6e4) statSync(); // still here: keeps the party alive through a long break
  const now = [];
  (REQS || []).filter(x => x.dir === 'in').forEach(x => now.push(['r' + x.id, `${x.n || 'Someone'} sent you a friend request`]));
  if (GAME_ON) (FRIENDS || []).forEach(x => { const l = liveOf(x); if (l && lvParty(l).includes(USER.id) && !partyIds().includes(x.id) && !ptHidden(x.id, l)) now.push(['p' + x.id + (+l.pt || ''), `${((x.card || {}).n || 'A friend').split(' ')[0]} invited you to train together`]); });
  actNew().forEach(a => now.push([a.k, `${a.n || 'A friend'} ${a.kind === 'react' ? 'reacted to your workout' : 'commented on your workout'}`]));
  const fresh = INBOX_SEEN ? now.filter(([k]) => !INBOX_SEEN.has(k)) : [];
  INBOX_SEEN = new Set(now.map(([k]) => k));
  if (fresh.length) toastLater(esc(fresh[0][1]) + (fresh.length > 1 ? ` and ${fresh.length - 1} more` : ''), 4000);
  if (inboxSig() !== was) rerender(); // nothing new, no redraw
  if (A && partyIds().length) partyPrune();
  if (A && A.turns) turnWatch();
  if (A) partyEvents();
  if (A && A.open && partyIds().length && inboxSig() !== was) renderWorkout(); // faces, last sets and turns stay current
  rtSync();
  INBOX_T = setTimeout(inboxPoll, FR_FULL_AT === 0 ? 1000 : A && A.turns ? 5000 : partyLive() ? 15000 : 60000);
}
const inboxStart = () => { if (!INBOX_ON && HOSTED && USER) { INBOX_ON = true; inboxPoll(); rtMe(); setTimeout(recoveryCheck, 4000); } };
document.addEventListener('visibilitychange', () => { if (!document.hidden && INBOX_ON) inboxPoll(); });
async function reqsLoad() { REQS = undefined; try { REQS = await gymRpc('jobdone_friend_requests') || []; } catch (e) { REQS = []; } rerender(); }
async function friendsLoad(quiet) { reqsLoad(); try { FRIENDS = await gymRpc('jobdone_friends_list') || []; FR_FULL_AT = Date.now(); } catch (e) { FRIENDS = []; if (!quiet) toast('Couldn’t load your friends. Check your connection.'); } rerender(); }
// ---------- Friends today (Job, 6 Nov) ----------
// Each friend's status for today (at the gym, trained, rest day, nothing yet), Done Stamps and snaps that last 24 hours,
// three reactions, a once-a-day nudge, and weekly streaks you keep with each friend: weeks in a row you both hit your own number.
const SO = () => S.profile.so || {};
const autoOn = w => !!SO().autoPost && !(w && (SO().noAutoSp || []).includes(w.splitId)); // Post every workout, minus the splits you left out
const soOn = () => HOSTED && SB && USER && !DEMO && !!(S.profile.id || {}).on && !SO().off;
// Posting turns the friend card on by itself; only the Share my training switch can stop it.
const soReady = () => { if (!soOn() && HOSTED && SB && USER && !DEMO && !SO().off) idTurnOn(); return soOn(); };
// The card must stay under the database's 2 KB cap (about 1.45 bytes stored per character). At 880 characters a
// friend joining a 9-lift Anterior got only the first 2 lifts (Job, 8 Dec); 1300 fits 10 lifts and a full party.
function myStat() {
  const T = today(), ws = ix().ws.filter(w => !w.skipped), m = mondayOf(T), goal = S.profile.weeklyTarget || 3;
  const per = {}; ws.forEach(w => { const k = mondayOf(w.date); per[k] = (per[k] || 0) + 1; }); const rw = new Set(S.profile.restWeeks || []);
  let k = 0, x = (per[m] || 0) >= goal ? m : addDays(m, -7); // this week counts once it's hit
  while ((per[x] || 0) >= goal || rw.has(x)) { if ((per[x] || 0) >= goal) k++; x = addDays(x, -7); }
  const s = { d: T, w: m, tr: ws.filter(w => w.date === T).map(w => String(w.splitName || 'Workout').slice(0, 30)).slice(0, 3), rest: S.profile.restDay === T ? 1 : 0, wd: per[m] || 0, wg: goal, k, o: -new Date().getTimezoneOffset() };
  if (SO().nn) s.nn = true; const gs = myGameStat(); if (gs) s.g = gs; const pf = S.profile.pf; if (pf && pf.d === T && Date.now() - pf.at < 6 * 36e5) s.pf = pf;
  const lv = GAME_ON && liveStat(); if (lv) { s.lv = lv; if (s.pf && JSON.stringify(s).length > 1300) delete s.pf; /* a live party gets every lift first */ while (lv.xs.length && JSON.stringify(s).length > 1300) { lv.xs.pop(); lv.ss.length = lv.xs.length; } } return s;
}
let STAT_SENT = '';
function statSync() {
  if (!HOSTED || !SB || !USER || DEMO || !(S.profile.id || {}).on) return;
  const s = SO().off ? 'null' : JSON.stringify(myStat()); if (s === STAT_SENT) return; STAT_SENT = s;
  STAT_AT = Date.now(); rtSync(); gymRpc('jobdone_stat', { p: JSON.parse(s) }).then(() => { rtPoke(); invitePoke(); const o = RT_OLD; RT_OLD = null; if (o) try { o.send({ type: 'broadcast', event: 'poke', payload: {} }).finally(() => { try { SB.removeChannel(o); } catch (e) {} }); } catch (e) {} }).catch(() => { STAT_SENT = ''; });
}
// Live party updates (v192, Job 14 Nov): a Supabase Realtime broadcast "poke" on a channel per party. It carries no
// data, it only tells the others to refresh now through the normal checked call, so someone who guesses the channel
// name can't change anything. Falls back to the 5–60 s refresh if the socket drops.
let RT = null, RT_KEY = '', RT_T = 0, RT_OLD = null;
function rtSync() {
  const key = HOSTED && SB && USER && !DEMO && A && !A.practice && partyIds().length ? 'jd-party-' + (A.partyHost || USER.id) : '';
  if (key === RT_KEY) return;
  if (RT_OLD) try { SB.removeChannel(RT_OLD); } catch (e) {}
  RT_OLD = RT; RT = null; // kept until statSync pokes it: you left or finished, so the party refreshes now
  RT_KEY = key; if (!key) return;
  try { RT = SB.channel(key, { config: { broadcast: { self: false } } }).on('broadcast', { event: 'poke' }, () => { clearTimeout(RT_T); RT_T = setTimeout(() => { if (INBOX_ON) inboxPoll(); }, 250); }).subscribe(); } catch (e) { RT = null; }
}
// Your own channel (v195): a friend who invites you pokes it, so the Join banner shows at once while the app is open.
// Same rule as the party channel: the poke carries nothing and only triggers the normal checked refresh.
let RT_ME = null, RT_ME_ID = '';
function rtMe() {
  const id = HOSTED && SB && USER && !DEMO ? USER.id : '';
  if (id === RT_ME_ID) return;
  if (RT_ME) { try { SB.removeChannel(RT_ME); } catch (e) {} RT_ME = null; }
  RT_ME_ID = id; if (!id) return;
  try { RT_ME = SB.channel('jd-user-' + id).on('broadcast', { event: 'poke' }, () => { clearTimeout(RT_T); RT_T = setTimeout(() => { inboxPoll(); }, 250); }).subscribe(); } catch (e) { RT_ME = null; }
}
const POKED = new Set();
function invitePoke() {
  const ids = partyIds(); for (const id of [...POKED]) if (!ids.includes(id)) POKED.delete(id); // a later party pokes them again
  for (const id of ids) {
    if (POKED.has(id)) continue; POKED.add(id);
    try { const ch = SB.channel('jd-user-' + id); ch.send({ type: 'broadcast', event: 'poke', payload: {} }).finally(() => { try { SB.removeChannel(ch); } catch (e) {} }); } catch (e) {}
  }
}
const rtPoke = () => { if (RT) try { RT.send({ type: 'broadcast', event: 'poke', payload: {} }); } catch (e) {} };
// A friend's today and week by their own clock (stat.o = their minutes ahead of UTC), so someone abroad who trained
// this morning doesn't show "Nothing yet today". Old stats without o use this phone's date.
const frToday = s => s && Number.isFinite(+s.o) && Math.abs(+s.o) <= 900 ? new Date(Date.now() + s.o * 6e4).toISOString().slice(0, 10) : today();
const frWeek = s => s && s.w === mondayOf(frToday(s)) ? `${s.wd} of ${s.wg} this week` : '';
function frStatus(f) {
  const s = f.stat, T = frToday(s), wk = frWeek(s), plus = t => t + (wk ? ' · ' + wk : '');
  if (f.at_gym) return { c: 'gym', t: `At ${f.at_gym} · ${atGymAgo(f.at_since)}` };
  if (!s) return { c: '', t: '' };
  if (s.lv && Date.now() - (+s.lv.at || 0) < 45 * 6e4) return { c: 'gym', t: 'Training now · ' + String(s.lv.sp || 'Workout') }; // live: never 'Nothing yet' + Nudge
  if (s.d === T && Array.isArray(s.tr) && s.tr.length) return { c: 'done', t: plus('Trained · ' + s.tr.map(String).join(', ')) };
  if (s.d === T && s.rest) return { c: 'rest', t: plus('Rest day') };
  if (wk && s.wd >= s.wg) return { c: 'rest', t: 'Week done · ' + wk };
  return { c: 'none', t: plus('Nothing yet today'), nudge: !s.nn };
}
// Weeks in a row you've both hit your own number. Their count is only trusted if they've opened the app since last week.
const frStreak = f => { const s = f.stat; return s && s.w >= addDays(mondayOf(frToday(s)), -7) ? Math.min(myStat().k, +s.k || 0) : 0; };
// Skeletons (v177): grey shapes that match what's coming, so nothing jumps when it lands.
const skLine = (w = '100%', h = 12) => `<i class="sk" style="width:${w};height:${h}px"></i>`;
const skRows = n => Array.from({ length: n }, (_, i) => `<div class="sk-row"><i class="sk sk-dot"></i><span class="grow">${skLine(['55%', '42%', '64%'][i % 3])}${skLine('32%', 10)}</span></div>`).join('');
const skCard = (n = 3) => `<div class="card" aria-busy="true" aria-label="Loading">${skLine('28%', 10)}${skRows(n)}</div>`;
const skPost = () => `<div class="card" aria-busy="true" aria-label="Loading">${skRows(1)}<i class="sk" style="height:200px;margin-top:8px"></i></div>`;
let FEED = null, FR_AT = 0; const NUDGED = {};
// Tab taps reuse friends and feed for 2 minutes (each load is every friend's photo); pull-down and Refresh always reload.
const frExpire = () => { if (Date.now() - FR_AT > 120e3) { FR_AT = Date.now(); FEED = null; if (!INBOX_ON) FRIENDS = null; } };
async function feedLoad() { FEED = undefined; try { FEED = await gymRpc('jobdone_feed') || []; spotSeen(FEED); } catch (e) { FEED = []; } rerender(); }
const postHidden = () => { try { return JSON.parse(localStorage.getItem('jd-hidepost') || '[]'); } catch (e) { return []; } };
function frRow(f) {
  const c = f.card || {}, t = ID_LEVELS[c.t] ? c.t : 'mono', st = frStatus(f), k = frStreak(f);
  const sub = [st.t || ((c.lv != null ? ID_LEVELS[t][Math.max(0, Math.min(2, Math.floor(+c.lv) || 0))] + ' · ' : '') + plural(Math.floor(+c.wk) || 0, 'workout')), k ? plural(k, 'week') + ' together' : '', f.nudged_me ? 'Nudged you' : ''].filter(Boolean);
  return `<div class="li fr-row"><button class="fr-open" data-a="friendOpen" data-k="${esc(f.id)}"><span class="fring sm ${st.c || 'none'}">${face(c.n, c.hidden ? null : f.photo, c.t)}</span><span class="grow"><span class="t">${esc(c.n || 'Friend')}</span><span class="s">${st.c === 'gym' ? '<span class="live-txt">' + esc(sub[0]) + '</span>' + (sub.length > 1 ? ' · ' + esc(sub.slice(1).join(' · ')) : '') : esc(sub.join(' · '))}</span></span></button>${st.nudge && soOn() ? `<button class="btn sm ghost" data-a="nudge" data-k="${esc(f.id)}" ${NUDGED[f.id] ? 'disabled' : ''}>${NUDGED[f.id] ? 'Nudged' : 'Nudge'}</button>` : I.right}</div>`;
}
// Friends page v2 (Job, 6 Nov: "looks like HTML", "separate things"): two tabs, Feed and Friends, laid out like a social app.
// Feed: a row of friends' faces with today's status rings, a "Share a snap" bar, then posts with a header (face, name, time),
// the photo edge to edge, Strava-style stats, emoji reactions (one per person) and comments. Add-a-friend and settings move into sheets.
const REACTS = ['🔥', '💪', '👏', '😂', '😮', '❤️'];
const IC = {
  expand: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M14 4h6v6M10 20H4v-6M20 4l-7 7M4 20l7-7"/></svg>',
  key: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="8" cy="15" r="4"/><path d="M11 12l9-9M16 7l3 3M14 9l2 2"/></svg>',
  bell: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 16V11a6 6 0 1 1 12 0v5l1.5 2h-15z"/><path d="M10 20.5a2 2 0 0 0 4 0"/></svg>',
  eq_machine: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="3" width="14" height="18" rx="2"/><path d="M9 7h6M9 10.5h6M9 14h6M12 17.5v.01"/></svg>',
  eq_barbell: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12h20"/><rect x="4" y="8" width="2.5" height="8" rx="1"/><rect x="17.5" y="8" width="2.5" height="8" rx="1"/></svg>',
  eq_dumbbell: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 12h8"/><rect x="3" y="8.5" width="5" height="7" rx="1.5"/><rect x="16" y="8.5" width="5" height="7" rx="1.5"/></svg>',
  eq_cable: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="5" r="2.2"/><path d="M12 7.2V16"/><path d="M8.5 16h7l-1 4h-5z"/></svg>',
  eq_smith: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 3v18M19 3v18M3 10h18"/><rect x="2" y="8.5" width="2" height="3" rx=".5"/><rect x="20" y="8.5" width="2" height="3" rx=".5"/></svg>',
  eq_bodyweight: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="4.5" r="2"/><path d="M5 9l7 1.5L19 9M12 10.5V15l-3 6M12 15l3 6"/></svg>',
  me_profile: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="8" r="3.5"/><path d="M5 20c0-3.9 3.1-7 7-7s7 3.1 7 7"/></svg>',
  me_workouts: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6.5 6.5v11M17.5 6.5v11M3.5 9v6M20.5 9v6M6.5 12h11"/></svg>',
  me_alerts: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 16V11a6 6 0 1 1 12 0v5l1.5 2h-15z"/><path d="M10 20.5a2 2 0 0 0 4 0"/></svg>',
  me_look: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><path d="M12 3.5a8.5 8.5 0 0 0 0 17c1.4 0 1.6-1.2.9-2-.8-.9-.3-2.5 1.1-2.5H17a3.5 3.5 0 0 0 3.5-3.5"/><circle cx="8" cy="10" r=".9"/><circle cx="11.5" cy="7.5" r=".9"/><circle cx="15.5" cy="8.5" r=".9"/></svg>',
  me_steps: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 3.5c1.7 0 2.7 1.9 2.7 4.3 0 2-1 3.2-1 4.7H6.3c0-1.5-1-2.7-1-4.7 0-2.4 1-4.3 2.7-4.3zM6.4 15h3.3v1.6a1.65 1.65 0 0 1-3.3 0zM16 7.5c1.7 0 2.7 1.9 2.7 4.3 0 2-1 3.2-1 4.7h-3.4c0-1.5-1-2.7-1-4.7 0-2.4 1-4.3 2.7-4.3zM14.4 19h3.3v.6a1.65 1.65 0 0 1-3.3 0z"/></svg>',
  me_account: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><ellipse cx="12" cy="6" rx="7.5" ry="2.8"/><path d="M4.5 6v6c0 1.5 3.4 2.8 7.5 2.8s7.5-1.3 7.5-2.8V6M4.5 12v6c0 1.5 3.4 2.8 7.5 2.8s7.5-1.3 7.5-2.8v-6"/></svg>',
  me_help: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><path d="M9.6 9.3a2.5 2.5 0 0 1 4.8.9c0 1.7-2.4 2.2-2.4 3.6M12 16.8v.01"/></svg>',
  team: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="9" cy="8" r="3.2"/><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6"/><circle cx="17" cy="9" r="2.6"/><path d="M16.5 14.1c2.6.3 4.5 2.5 4.5 5.1"/></svg>',
  share: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12"/><path d="M7.5 7.5 12 3l4.5 4.5"/><path d="M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7"/></svg>',
  cam: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z"/><circle cx="12" cy="13" r="3.6"/></svg>',
  add: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c1-3.6 3.6-5.5 6.5-5.5s5.5 1.9 6.5 5.5M19 8v6M16 11h6"/></svg>',
  gear: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>',
  smile: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M8.5 14.5c.9 1.2 2.1 1.8 3.5 1.8s2.6-.6 3.5-1.8"/><path d="M9 9.5h.01M15 9.5h.01"/></svg>',
  rf: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M20 11a8 8 0 0 0-14.6-4.5L4 8"/><path d="M4 3v5h5"/><path d="M4 13a8 8 0 0 0 14.6 4.5L20 16"/><path d="M20 21v-5h-5"/></svg>',
  chat: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M20 12a8 8 0 0 1-11.6 7.1L4 20l1-4A8 8 0 1 1 20 12z"/></svg>',
  dl: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4v11"/><path d="m7 10 5 5 5-5"/><path d="M5 19h14"/></svg>',
  trash: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16"/><path d="M10 11v6M14 11v6"/><path d="M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12"/><path d="M9 7V4h6v3"/></svg>',
  hide: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 3l18 18"/><path d="M10.6 5.1A10 10 0 0 1 12 5c6 0 9.5 7 9.5 7a17 17 0 0 1-3 3.8M6.6 6.6A17 17 0 0 0 2.5 12s3.5 7 9.5 7a9.6 9.6 0 0 0 5.4-1.6"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/></svg>',
  flag: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M5 21V4"/><path d="M5 4h11l-2 4 2 4H5"/></svg>',
  block: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M5.6 5.6l12.8 12.8"/></svg>',
};
// A round face: their card photo, or their first letter on their theme colour.
function face(name, photo, t, cls = '') {
  return idPhotoOk(photo) ? `<img class="av ${cls}" alt="" src="${photo}">` : `<span class="av av-l ${cls}" style="--avc:${(ID_LOOK[ID_LEVELS[t] ? t : 'mono'] || ID_LOOK.mono).acc}">${pInit(name)}</span>`;
}
const myFace = (cls = '') => face(S.profile.name || 'You', ID_PHOTO, theme(), cls);
const agoShort = t => { const m = Math.max(1, Math.round((Date.now() - new Date(t).getTime()) / 60000)); return m < 60 ? m + 'm' : Math.floor(m / 60) + 'h'; };
// Feed posts show 3 lifts and fold the rest, like Hevy (Job, 13 Nov) so one post doesn't fill the screen; open ones stay open when the feed redraws.
const PO_OPEN = new Set();
document.addEventListener('toggle', e => { const d = e.target; if (d.classList && (d.classList.contains('po-dd') || d.classList.contains('po-also'))) d.open ? PO_OPEN.add(d.dataset.po) : PO_OPEN.delete(d.dataset.po); }, true);
// One team post (Job, 9 Dec): a party's workout posts fold into one card. The last one posted is on top, since it has
// everyone's final numbers; the others open underneath.
const piOf = p => p.kind === 'stamp' && p.body && Array.isArray(p.body.pi) ? p.body.pi : null;
const poWin = p => { const e = new Date(p.at).getTime(); return [+p.body.s0 || e - 3 * 36e5, e]; }; // workout start to post time
function feedHTML(posts) {
  const used = new Set();
  // one odd post from a friend's app must not blank the whole feed (break test, 9 Dec)
  const postHTML = p => { try { return postOne(p); } catch (e) { reportError('post render', e && e.message); return ''; } };
  return posts.map(p => {
    if (used.has(p)) return ''; const pi = piOf(p); if (!pi) return postHTML(p);
    const [a0, a1] = poWin(p), g = posts.filter(q => { if (used.has(q) || !piOf(q) || !pi.includes(q.user_id) || !piOf(q).includes(p.user_id)) return false; const [b0, b1] = poWin(q); return a0 <= b1 && b0 <= a1; }); // same people, workouts that overlapped
    g.forEach(q => used.add(q)); if (g.length < 2) return postHTML(p);
    const main = g.slice().sort((a, b) => new Date(b.at) - new Date(a.at))[0], rest = g.filter(q => q !== main), k = 'g' + main.id;
    const lbl = rest.length > 1 ? `See everyone’s posts (${rest.length})` : USER && rest[0].user_id === USER.id ? 'See your post' : `See ${esc(String(rest[0].n || 'Friend').split(' ')[0])}’s post`;
    return `<div class="po-group">${postHTML(main)}<details class="po-also" data-po="${k}" ${PO_OPEN.has(k) ? 'open' : ''}><summary class="link"><span class="po-see">${lbl}</span><span class="po-hide">Hide</span></summary><div class="stack">${rest.map(postHTML).join('')}</div></details></div>`;
  }).join('');
}
function postHTML(p) { return postOne(p); }
function postOne(p) {
  const b = p.body || {}, mine = USER && p.user_id === USER.id, rc = p.reacts || {}, cm = p.comments || [], fr = (FRIENDS || []).find(f => f.id === p.user_id), t = fr ? (fr.card || {}).t : theme();
  const who = mine ? 'You' : p.n || 'Friend', story = p.kind === 'snap', said = p.kind === 'text';
  const left = Math.max(1, Math.round((new Date(p.at).getTime() + 864e5 - Date.now()) / 36e5));
  const sub = (story ? 'Story' : said ? 'Post' : 'Finished a workout') + ' · ' + agoShort(p.at);
  const ph = p.photo && /^data:image\/jpeg;base64,/.test(p.photo) ? `<div class="po-media" data-dbl="${p.id}"><img alt="${story ? 'Story' : 'Workout photo'} from ${esc(who)}" src="${p.photo}">${story ? `<span class="po-badge">${left}h left</span>` : ''}<i class="po-burst" aria-hidden="true"></i></div>` : '';
  const nLifts = Array.isArray(b.ex) && b.ex.length ? b.ex.length : String(b.l || '').replace(/\D/g, '') || '—';
  const wk = p.kind === 'stamp' ? `<section class="po-wk"><div class="po-wk-h"><b>${esc(b.sp || 'Workout')}</b>${+b.pr > 0 ? `<span class="pill pr">${Math.floor(+b.pr)} PR${+b.pr > 1 ? 's' : ''}</span>` : ''}</div>
    <div class="po-stats${b.v ? '' : ' po-st2'}">${b.v ? `<div><span>Volume</span><b class="num">${esc(b.v)}</b></div>` : ''}<div><span>Time</span><b class="num">${esc(b.t || '—')}</b></div><div><span>Lifts</span><b class="num">${esc(String(nLifts))}</b></div></div>
    ${Array.isArray(b.ex) && b.ex.length ? (() => { const L = b.ex.slice(0, 10).map(x => Array.isArray(x) ? x : [x]), row = x => `<div><span>${esc(String(x[0] || ''))}</span><b class="num">${esc(String(x[1] || ''))}</b></div>`;
      // one Show lifts button, all lifts in one list (Job, 15 Nov: "see 3 more" split the list)
      return `<details class="po-dd" data-po="${esc(String(p.id))}" ${PO_OPEN.has(String(p.id)) ? 'open' : ''}><summary><span class="po-see">Show lifts</span><span class="po-hide">Hide lifts</span></summary><div class="po-lifts">${L.map(row).join('')}</div></details>`; })() : ''}
    ${Array.isArray(b.pt) && b.pt.length ? `<div class="po-team"><div class="po-team-h"><span>Trained as a team</span><b class="num">${esc(String(b.tv || ''))}</b></div><div class="po-lifts">${b.pt.slice(0, 6).map((x, i) => `<div><span>${esc(String(x[0] || who))}${i === 0 && b.pt.length > 1 ? ' <i class="pill pr">MVP</i>' : ''}</span><b class="num">${esc(String(x[1] || ''))}</b></div>`).join('')}</div></div>` : ''}
    ${b.h ? `<p class="po-line">${esc(b.h)}</p>` : ''}</section>` : '';
  const cap = (b.c ? `<p class="po-cap">${esc(b.c)}</p>` : '') + (said && Array.isArray(b.s) && b.s[0] ? `<div class="po-lifts"><div><span>${esc(String(b.s[0]))}</span><b class="num">${esc(String(b.s[1] || ''))}</b></div></div>` : '');
  const sum = REACTS.filter(e => rc[e]).map(e => `<span class="po-rx${p.mine === e ? ' on' : ''}">${e}<b class="num">${rc[e]}</b></span>`).join('');
  const last = cm.slice(-2).map(c => { const own = USER && c.u === USER.id, cf = (FRIENDS || []).find(f => f.id === c.u); // faces beside names (Job, 15 Nov)
    const who = x => cf && !own ? `<button class="cm-who" data-a="friendOpen" data-k="${esc(c.u)}" aria-label="${esc(c.n || 'Friend')}’s card">${x}</button>` : x;
    return `<p class="po-cm">${who(own ? myFace('xs') : face(c.n, cf && !(cf.card || {}).hidden ? cf.photo : null, cf ? (cf.card || {}).t : 'mono', 'xs'))}<span>${who(`<b>${esc(own ? 'You' : c.n || 'Friend')}</b>`)} ${esc(c.b)}</span></p>`; }).join('');
  const ph2 = new Date(p.at); const tod = todOf(ph2.getHours() + ph2.getMinutes() / 60); // Summit cards take the sky of when it was posted
  const pth = THEMES.some(x => x.k === b.th) ? b.th : mine ? theme() : (THEMES.some(x => x.k === t) ? t : theme());
  return `<article class="card po po2 po-t-${pth} po-${tod}${p.kind === 'stamp' ? ' po-stamp' : ''}${said ? ' po-said' : ''}">
    <header class="po-h">${mine ? myFace() : face(p.n, p.ph || (fr && !(fr.card || {}).hidden ? fr.photo : null), t)}<div class="grow"><b class="ell">${esc(who)}</b><span>${sub}</span></div><button class="icon-btn po-more" data-a="postMenu" data-k="${p.id}" aria-label="More" title="More">${I.more || '···'}</button></header>
    ${ph}<div class="po-b">${wk}${cap}</div>
    <footer class="po-f"><div class="po-acts"><button class="po-act${p.mine ? ' on' : ''}" data-a="postRxOpen" data-k="${p.id}" aria-label="React" title="React">${p.mine ? `<span class="po-mine">${p.mine}</span>` : IC.smile}</button><button class="po-act" data-a="postComments" data-k="${p.id}" aria-label="Comments" title="Comments">${IC.chat}${cm.length ? `<b class="num">${cm.length}</b>` : ''}</button><button class="po-act" data-a="postShare" data-k="${p.id}" aria-label="Share" title="Share">${IC.share}</button><span class="grow"></span>${sum}</div>
    ${UI.rxOpen === p.id ? `<div class="po-pick" role="group" aria-label="Pick a reaction">${REACTS.map(e => `<button class="${p.mine === e ? 'on' : ''}" data-a="postReact" data-k="${p.id}" data-v="${e}" aria-label="React ${e}">${e}</button>`).join('')}</div>` : ''}
    ${mine && p.who && p.who.length ? `<p class="po-who">${esc(p.who.map(w => w[1] + ' ' + (w[0] || 'Friend')).join(' · '))}</p>` : ''}
    ${last ? `<div class="po-cms">${last}` : ''}${cm.length > 2 ? `<button class="link po-all" data-a="postComments" data-k="${p.id}">View all ${cm.length} comments</button>` : ''}${last ? '</div>' : ''}
    </footer></article>`;
}
// Faces row: everyone, with a ring for today's status (green at the gym, accent trained, dashed resting).
function frFaces(list) {
  return `<div class="fr-faces" role="list">${list.map(f => { const c = f.card || {}, st = frStatus(f);
    return `<button class="fr-face" role="listitem" data-a="friendOpen" data-k="${esc(f.id)}" aria-label="${esc((c.n || 'Friend').split(' ')[0])}, ${st.c === 'gym' ? 'at the gym' : st.c === 'done' ? 'trained today' : st.c === 'rest' ? 'resting' : 'offline'}"><span class="fring ${st.c || 'none'}">${face(c.n, c.hidden ? null : f.photo, c.t)}</span><b class="fr-tag">${esc((c.n || 'Friend').split(' ')[0])}</b></button>`; }).join('')}</div>`;
}
// Refresh (Job, 6 Nov): the button, or pull down at the top of Friends. Friends, requests and the feed load side by side,
// and what's on screen stays until the new data arrives (no blank flash).
let FR_BUSY = false;
async function frRefresh() {
  if (FR_BUSY || !HOSTED) return; FR_BUSY = true; rerender();
  const [f, r, p] = await Promise.allSettled([gymRpc('jobdone_friends_list'), gymRpc('jobdone_friend_requests'), gymRpc('jobdone_feed')]);
  if (f.status === 'fulfilled') FRIENDS = f.value || []; if (r.status === 'fulfilled') REQS = r.value || []; if (p.status === 'fulfilled') { FEED = p.value || []; spotSeen(FEED); }
  FR_BUSY = false; rerender();
  toast([f, r, p].some(x => x.status === 'rejected') ? 'Couldn’t refresh everything. Check your connection.' : 'Up to date');
}
// Pull to refresh: drag down 70 px from the very top of the Friends page.
{ let y0 = null, pulled = 0;
  const onFriends = () => NAV.stack.length && NAV.stack[NAV.stack.length - 1].v === 'friends' && !SHEETS.length;
  addEventListener('touchstart', e => { y0 = onFriends() && (document.scrollingElement.scrollTop <= 0) ? e.touches[0].clientY : null; pulled = 0; }, { passive: true });
  addEventListener('touchmove', e => { if (y0 == null) return; pulled = Math.max(0, e.touches[0].clientY - y0); const ind = document.getElementById('fr-pull'); if (ind) { const k = Math.min(1, pulled / 70); ind.style.visibility = pulled > 4 ? 'visible' : ''; ind.style.opacity = k; ind.style.transform = `translateY(${Math.min(pulled, 90) * .5}px) rotate(${k * 270}deg)`; } }, { passive: true });
  addEventListener('touchend', () => { const ind = document.getElementById('fr-pull'); if (ind) { ind.style.opacity = ''; ind.style.transform = ''; ind.style.visibility = ''; } if (y0 != null && pulled > 70) frRefresh(); y0 = null; pulled = 0; }, { passive: true });
}
function viewFriends() {
  if (isGuest()) return `<div class="stack"><div class="top"><div><h1>Friends</h1></div></div><div class="card stack"><h2 class="m0">Train with friends</h2><p class="m0 sec">Add friends with a code, see each other’s workouts, post, and train together live. It needs a free account, which also backs up your log.</p><button class="btn primary block" data-a="guestSave">Make a free account</button></div></div>`;
  if (FRIENDS === null) { FRIENDS = undefined; friendsLoad(); }
  if (FEED === null && HOSTED) feedLoad();
  statSync();
  const rank = f => ({ gym: 0, done: 1, rest: 2 })[frStatus(f).c] ?? 3; // green-dot friends first (Job, 15 Nov); sort is stable
  const list = (FRIENDS || []).slice().sort((x, y) => rank(x) - rank(y)), rin = (REQS || []).filter(r => r.dir === 'in'), rout = (REQS || []).filter(r => r.dir === 'out'), hid = postHidden(), posts = (FEED || []).filter(p => !hid.includes(p.id));
  const tab = UI.frTab || (list.length ? 'feed' : 'friends');
  const frSwap = () => `<div class="empty fr-empty">Swap codes with a friend to see each other’s workouts.${ID_CODE ? `<br>Your code: <b class="num">${esc(idCode(ID_CODE))}</b> <button class="btn sm" data-a="idCopy">Copy</button>` : ''}<br><button class="btn primary mt3" data-a="frAddSheet">Add a friend</button></div>`;
  // Request rows (review 2): the letter sits on a theme colour like friends' faces (it was white on cream in Boulder),
  // the name is one line, and the buttons go on their own row so long names don't break mid-word.
  const req = (r, btns) => `<div class="li fr-req">${face(r.n || '?', null, 'mono')}<div class="grow"><div class="t ell">${esc(r.n || 'Someone')}</div><div class="s">${r.code ? esc(idCode(r.code)) + ' · ' : ''}${esc(fmtDate(String(r.at).slice(0, 10)))}</div>${btns}</div></div>`;
  // Refresh is the pull-down at the top (review 2), so the header keeps two buttons on a plate that reads on any wallpaper.
  const head = `<div class="stack"><i class="fr-pull${FR_BUSY ? ' spin' : ''}" id="fr-pull" aria-hidden="true">${IC.rf}</i><div class="top fr-top"><div><h1>Friends</h1></div><div class="row g2">${GAME_ON && list.length ? `<button class="icon-btn" data-a="partyAdd" aria-label="Train together" title="Train together">${IC.team}</button>` : ''}<button class="icon-btn" data-a="frAddSheet" aria-label="Add a friend" title="Add a friend">${IC.add}</button></div></div>
    <div class="seg fr-seg"><button class="${tab === 'feed' ? 'on' : ''}" data-a="frTab" data-k="feed">Feed</button><button class="${tab === 'friends' ? 'on' : ''}" data-a="frTab" data-k="friends">Friends${rin.length ? ` <i class="seg-n">${rin.length}</i>` : ''}</button></div>`;
  if (tab === 'feed') return `${head}
    ${inboxHTML()}
    ${list.length ? frFaces(list) : ''}
    ${HOSTED && USER && !DEMO && !SO().off ? `<div class="card fr-share">${myFace()}<button class="grow fr-say" data-a="textPost">Ask or share something</button><button class="fr-cam" data-a="snap" aria-label="Share a story" title="Share a story">${IC.cam}</button></div>` : ''}
    ${FEED === undefined ? skPost() + skPost() : posts.length ? feedHTML(posts) : list.length ? '<div class="empty fr-empty">Nothing from the last 24 hours yet. Finish a workout and it shows up here.</div>' : frSwap()}
  </div>`;
  return `${head}
    ${inboxHTML()}
    ${A && !A.practice && list.length ? (A.atGym ? `<div class="card row between g3"><span class="row g2"><i class="live-dot"></i><span>Friends can see you’re at ${esc(atGymWhere())}</span></span><button class="btn sm" data-a="atGymOff">Stop</button></div>`
      : `<button class="btn block" data-a="atGymOn">Tell friends I’m at the gym</button>`) : ''}
    ${FRIENDS === undefined ? skCard(3) : list.length ? `<div class="card"><div class="eyebrow">Today</div><div class="list">${list.map(frRow).join('')}</div></div>` : frSwap()}
    ${GAME_ON && list.length ? crewsHTML() : ''}
    ${rout.length ? `<div class="card"><div class="eyebrow">Waiting for them</div><div class="list">${rout.map(r => req(r, `<button class="btn sm ghost" data-a="frCancel" data-k="${esc(r.id)}">Cancel</button>`)).join('')}</div></div>` : ''}
  </div>`;
}
// Friend QR (Job, 13 Nov): a link with your code. The iPhone Camera opens it, Job's Done fills in the code, they tap Send.
const ADD_URL = c => 'https://jobdone-peach.vercel.app/?add=' + encodeURIComponent(c);
function qrSVG(text, px = 220) {
  if (typeof qrcode !== 'function') return '';
  try { const q = qrcode(0, 'M'); q.addData(text); q.make(); const n = q.getModuleCount(), m = 2, size = n + m * 2; let d = '';
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (q.isDark(r, c)) d += `M${c + m} ${r + m}h1v1h-1z`;
    return `<svg class="qr" viewBox="0 0 ${size} ${size}" width="${px}" height="${px}" shape-rendering="crispEdges" role="img" aria-label="QR code with your friend code"><rect width="${size}" height="${size}" fill="#fff"/><path d="${d}" fill="#000"/></svg>`; } catch (e) { return ''; }
}
function qrSheet() {
  if (!ID_CODE) return toast('Your code shows once your card is saved. Try again in a moment.');
  openSheet(`<div class="stack tc"><h2>Your friend code</h2><div class="qr-box">${qrSVG(ADD_URL(ID_CODE), 240)}</div><b class="num">${esc(idCode(ID_CODE))}</b><p class="cap m0">Tell your friends to scan this with their camera.</p><button class="btn block" data-a="closeSheet">Done</button></div>`, { label: 'Your friend code' });
}
// The Camera opens links in Safari, which on iPhone doesn't share the Home Screen app's sign-in, so the code is kept for a day too.
let ADD_PENDING = (() => { try { const v = new URLSearchParams(location.search).get('add'); if (v) history.replaceState(null, '', location.pathname);
  if (v && /^[A-Za-z0-9-]{4,12}$/.test(v)) { localStorage.setItem('jd-add', JSON.stringify({ v, t: Date.now() })); return v; }
  const k = JSON.parse(localStorage.getItem('jd-add') || 'null'); return k && Date.now() - k.t < 864e5 ? k.v : null; } catch (e) { return null; } })();
let ADD_NOTE = false;
function addFromLink() {
  if (!ADD_PENDING || !HOSTED || DEMO) return;
  if (!USER || !S) { if (!ADD_NOTE) { ADD_NOTE = true; const v = ADD_PENDING; setTimeout(() => { if (!USER) toast(`Friend code <b>${esc(idCode(v))}</b>. Sign in here to add them, or open Job’s Done from your Home Screen: Friends → Add a friend.`, 9000); }, 1500); } return; }
  const v = ADD_PENDING; ADD_PENDING = null; try { localStorage.removeItem('jd-add'); } catch (e) {}
  setTimeout(() => { frAddSheet(v); }, 600);
}
function frAddSheet(pre) {
  const qr = ID_CODE && typeof qrcode === 'function' ? qrSVG(ADD_URL(ID_CODE), 112) : '';
  const sh = openSheet(`<div class="stack af"><h2>Add a friend</h2>
    <div class="af-me">${qr ? `<button class="af-qr" data-a="idQR" aria-label="Show my QR code bigger">${qr}</button>` : ''}<div class="af-code"><span class="eyebrow">Your code</span><b class="num">${esc(idCode(ID_CODE)) || '—'}</b><span class="cap">${qr ? 'Tell your friends to scan this with their camera.' : 'Share it so friends can add you.'}</span><button class="btn sm" data-a="idCopy" ${ID_CODE ? '' : 'disabled'}>Copy code</button></div></div>
    <div><label class="eyebrow" for="fr-code">Their code</label><div class="row g2 mt1"><input class="input grow num af-in" id="fr-code" value="${pre ? esc(pre) : ''}" placeholder="JD-XXXXXX or party code" maxlength="12" autocapitalize="characters" autocomplete="off" spellcheck="false"><button class="btn primary" id="fr-go">Send</button></div>
    <button class="btn block mt2 af-scan" id="fr-scan">${IC.cam}Scan their QR</button>
    <p class="cap mt1 m0">They get a request to accept.</p></div></div>`, { label: 'Add a friend', mount: b => {
    const go = b.querySelector('#fr-go'); go.onclick = async () => { if (go.disabled) return; go.disabled = true; await friendAdd(); go.disabled = false; if (!b.querySelector('#fr-code').value) closeSheet(sh); };
    b.querySelector('#fr-scan').onclick = () => frScan(code => { b.querySelector('#fr-code').value = code; go.click(); });
    if (pre) setTimeout(() => b.querySelector('#fr-code').focus(), 250); } });
}
// Scan a friend's QR inside the app (Job, 14 Nov). Safari has no QR reader for web pages, so jsQR (vendored,
// Apache-2.0) loads on the first tap only. The camera stops as soon as a code is read or the sheet closes.
const loadJsQR = () => window.jsQR ? Promise.resolve() : new Promise((ok, no) => { const el = document.createElement('script'); el.src = 'vendor/jsqr.js'; el.onload = ok; el.onerror = no; document.head.appendChild(el); });
const scanCode = txt => { let v = txt.trim(); try { v = new URL(v).searchParams.get('add') || ''; } catch (e) {} return /^[A-Za-z0-9-]{4,12}$/.test(v) ? v : null; };
async function frScan(done) {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return toast('This browser can’t open the camera. Type their code instead.');
  let stream;
  try { await loadJsQR(); } catch (e) { return toast('Couldn’t load the scanner. Check your connection.'); }
  try { stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false }); }
  catch (e) { return toast(e && e.name === 'NotAllowedError' ? 'Camera is blocked. Allow it for Job’s Done in Settings, or type their code.' : 'Couldn’t open the camera. Type their code instead.'); }
  const stop = () => stream.getTracks().forEach(t => t.stop());
  const sh = openSheet(`<div class="stack tc"><h2>Scan their QR</h2><div class="scan-box"><video playsinline muted autoplay></video><i class="scan-frame" aria-hidden="true"></i></div><p class="cap m0">Point at the QR on your friend’s Add a friend screen.</p><button class="btn block" data-a="closeSheet">Cancel</button></div>`, { label: 'Scan their QR', mount: b => {
    let warned = false; const vid = b.querySelector('video'), cv = document.createElement('canvas'), cx = cv.getContext('2d', { willReadFrequently: true });
    vid.srcObject = stream; vid.play().catch(() => {});
    const tick = () => {
      if (!vid.isConnected) return stop(); // sheet closed
      if (vid.readyState >= 2 && vid.videoWidth) {
        const k = Math.min(1, 480 / vid.videoWidth); cv.width = Math.round(vid.videoWidth * k); cv.height = Math.round(vid.videoHeight * k);
        cx.drawImage(vid, 0, 0, cv.width, cv.height);
        const hit = window.jsQR(cx.getImageData(0, 0, cv.width, cv.height).data, cv.width, cv.height, { inversionAttempts: 'dontInvert' });
        const code = hit && scanCode(hit.data);
        if (code) { stop(); closeSheet(sh); return done(code); }
        if (hit && !warned) { warned = true; toast('That QR isn’t a Job’s Done friend code.', 2500); }
      }
      setTimeout(() => requestAnimationFrame(tick), 120);
    };
    tick();
  } });
}

function frSettings() {
  const body = () => { const o = SO(); return `<div class="stack"><h2>What friends see</h2><div class="sgrp">
    ${srow('Share my training', swi(!o.off, 'soShare'), o.off ? 'Off. Friends only see your card.' : 'If you trained or rested today, your Done Stamps and your weekly count')}
    ${o.off ? '' : srow('Post every workout', swi(!!o.autoPost, 'soAuto'), o.autoPost ? 'Your Done Stamp goes up as soon as you finish' : 'Off: you choose on the finish page') + (o.autoPost ? `<div class="srow-x"><div class="cap">Post these splits on their own</div><div class="chips wrap mt2">${S.splits.filter(x => !x.archived).map(x => `<button class="chip${(o.noAutoSp || []).includes(x.id) ? '' : ' on'}" data-a="soAutoSp" data-k="${x.id}">${esc(x.name)}</button>`).join('')}</div></div>` : '') + srow('Show my weights', swi(!o.noW, 'soW'), o.noW ? 'Off: friends see your lifts and time, no numbers' : 'Volume and your top set for each lift') + srow('Ask for a story during workouts', swi(!o.noSnap, 'soSnap'), 'Once a workout, at a random set') + srow('Friends can nudge me', swi(!o.nn, 'soNudge'), 'A “Training today?” ping, once a day at most')}
    </div><p class="cap m0">Posts disappear after 24 hours.</p><button class="link" data-a="blockedList">Blocked people</button><button class="btn block" data-a="closeSheet">Done</button></div>`; };
  const sh = openSheet(body(), { label: 'What friends see', mount: b => { b.addEventListener('click', () => setTimeout(() => { if (b.isConnected) b.innerHTML = body(); }, 0)); } });
}
// Blocked people, with Unblock. Unblocking doesn't make you friends again; they'd need your code.
async function blockedList() {
  let list = null;
  const html = () => `<div class="stack"><h2>Blocked people</h2>${list === null ? skRows(2) : list === false ? '<p class="cap m0">Couldn’t load the list. Check your connection.</p>' : list.length ? `<div class="list">${list.map(x => `<div class="li"><div class="grow"><div class="t ell">${esc(x.n || 'Someone')}</div><div class="s">Blocked ${esc(fmtDate(String(x.at).slice(0, 10)))}</div></div><button class="btn sm" data-ub="${esc(x.id)}">Unblock</button></div>`).join('')}</div>` : '<p class="cap m0">You haven’t blocked anyone.</p>'}
    <p class="cap m0">Unblocking doesn’t add them back. They’d need your code again.</p><button class="btn block" data-a="closeSheet">Done</button></div>`;
  const sh = openSheet(html(), { label: 'Blocked people', mount: b => {
    const wire = () => b.querySelectorAll('[data-ub]').forEach(x => x.onclick = async () => { x.disabled = true;
      try { await gymRpc('jobdone_unblock', { p_user: x.dataset.ub }); list = list.filter(y => y.id !== x.dataset.ub); b.innerHTML = html(); wire(); toast('Unblocked'); }
      catch (e) { x.disabled = false; toast('Couldn’t unblock. Try again later.'); } });
    gymRpc('jobdone_blocks_list', {}).then(r => { list = r || []; }, () => { list = false; }).then(() => { if (b.isConnected) { b.innerHTML = html(); wire(); } });
  } });
}
function postComments(id) {
  const p = (FEED || []).find(x => x.id === +id); if (!p) return;
  const row = c => { const own = USER && c.u === USER.id, can = own || (USER && p.user_id === USER.id), fr = (FRIENDS || []).find(f => f.id === c.u);
    const who = x => fr && !own ? `<button class="cm-who" data-cu="${esc(c.u)}" aria-label="${esc(c.n || 'Friend')}’s card">${x}</button>` : x;
    return `<div class="cm-row">${who(own ? myFace('sm') : face(c.n, fr && !(fr.card || {}).hidden ? fr.photo : null, fr ? (fr.card || {}).t : 'mono', 'sm'))}<div class="grow"><p>${who(`<b>${esc(own ? 'You' : c.n || 'Friend')}</b>`)} ${esc(c.b)}</p><span class="cap">${agoShort(c.at)}${can ? ` · <button class="link cm-del" data-cid="${c.id}">Delete</button>` : ''}${own ? '' : ` · <button class="link cm-rep" data-cid="${c.id}">Report</button>`}</span></div></div>`; };
  const html = () => `<div class="stack"><h2>Comments</h2><div class="cm-list">${(p.comments || []).length ? p.comments.map(row).join('') : '<p class="cap m0">No comments yet. Say something nice.</p>'}</div>
    <div class="row g2 cm-in">${myFace('sm')}<input class="input grow" id="cm-t" maxlength="200" placeholder="Add a comment" autocomplete="off" enterkeyhint="send"><button class="btn primary" id="cm-go">Post</button></div></div>`;
  const sh = openSheet(html(), { label: 'Comments', mount: b => {
    const wire = () => {
      const t = b.querySelector('#cm-t'), go = b.querySelector('#cm-go');
      const send = async () => { const v = t.value.trim(); if (!v || go.disabled) return; go.disabled = true;
        try { const cid = await gymRpc('jobdone_comment', { p_id: p.id, p_body: v }); p.comments = [...(p.comments || []), { id: cid, u: USER.id, n: S.profile.name, b: v, at: new Date().toISOString() }]; b.innerHTML = html(); wire(); rerender(); }
        catch (e) { go.disabled = false; toast(/Too many/.test(e.message) ? 'That’s enough comments for today.' : 'Couldn’t post it. Check your connection.'); } };
      b.querySelectorAll('.cm-who').forEach(x => x.onclick = () => { closeSheet(sh); friendOpen(x.dataset.cu); });
      go.onclick = send; t.onkeydown = ev => { if (ev.key === 'Enter') { ev.preventDefault(); send(); } };
      b.querySelectorAll('.cm-rep').forEach(x => x.onclick = () => { const c = (p.comments || []).find(y => y.id === +x.dataset.cid); if (!c) return;
        confirmSheet({ title: 'Report this comment?', body: 'A copy goes to Job’s Done to look at.', ok: 'Report it', danger: true, key: false,
          onOk: () => sendReport({ p_post: null, p_comment: c.id }, `comment ${c.id} on ${p.kind} post ${p.id}`, c.u, c.n, c.b) }); });
      b.querySelectorAll('.cm-del').forEach(x => x.onclick = async () => { const cid = +x.dataset.cid; x.disabled = true;
        try { await gymRpc('jobdone_comment_delete', { p_cid: cid }); p.comments = p.comments.filter(c => c.id !== cid); b.innerHTML = html(); wire(); rerender(); } catch (e) { x.disabled = false; toast('Couldn’t delete it. Try again.'); } });
    }; wire(); } });
}
// Small strip on Today: who's at the gym, who trained, who's resting, and who nudged you. Tap for Friends.
function frStrip() {
  if (!HOSTED || !(FRIENDS && FRIENDS.length)) return '';
  const live = FRIENDS.map(f => ({ f, st: frStatus(f) })).filter(x => (x.st.c && x.st.c !== 'none') || x.f.nudged_me).slice(0, 3);
  if (!live.length) return '';
  return `<button class="card fr-strip" data-a="friends"><div class="row between"><span class="eyebrow">Friends today</span>${I.right}</div>${live.map(({ f, st }) => `<div class="fr-sl"><i class="fr-st ${st.c || 'none'}"></i><b>${esc((f.card || {}).n || 'Friend')}</b><span class="cap">${f.nudged_me && st.c !== 'gym' && st.c !== 'done' ? 'asked if you’re training today' : esc(st.t.split(' · ').slice(0, st.c === 'gym' ? 1 : 2).join(' · '))}</span></div>`).join('')}</button>`;
}
function restDayLine(T, trained) {
  if (A || trained || !soOn() || !(FRIENDS && FRIENDS.length)) return '';
  return S.profile.restDay === T ? `<div class="row between mt2 cap rest-line"><span>Rest day. Friends can see it.</span><button class="link" data-a="restDay">Undo</button></div>`
    : `<div class="row between mt2 cap rest-line"><span>Not training today?</span><button class="link" data-a="restDay">Mark a rest day</button></div>`;
}
// Photos for stamps and snaps: cropped to 4:5, 1080 × 1350 JPEG, under 230 KB (server cap 250 KB since 8 Nov), made on the phone.
const PW = 1080, PH = 1350, PK = PW / 720, PMAX = 230000;
// ponytail: photos live in the database row; move to a Storage bucket if posts ever get busy.
async function postPhoto(file) {
  if (!file || !/^image\//.test(file.type)) { toast('Pick a photo'); return null; }
  const url = URL.createObjectURL(file), im = await new Promise(r => { const i = new Image(); i.onload = () => r(i); i.onerror = () => r(null); i.src = url; }); URL.revokeObjectURL(url);
  if (!im) { toast('Couldn’t open that photo'); return null; }
  const cv = await cropPhoto(im, PW, PH); if (!cv) return null;
  return jpegFit(cv);
}
// Crop before posting (Job, 12 Nov): drag to move, pinch or slider to zoom, inside the post's 4:5 frame. Full screen so it sits above the composer.
function cropPhoto(im, W, H) {
  return new Promise(done => {
    const iw = im.naturalWidth, ih = im.naturalHeight, base = Math.max(W / iw, H / ih);
    let z = 1, cx = 0, cy = 0;
    const clamp = () => { const s = base * z, mx = Math.max(0, (iw * s - W) / 2), my = Math.max(0, (ih * s - H) / 2); cx = Math.max(-mx, Math.min(mx, cx)); cy = Math.max(-my, Math.min(my, cy)); };
    const paint = cv => { const g = cv.getContext('2d'), s = base * z, k = cv.width / W; g.fillStyle = '#000'; g.fillRect(0, 0, cv.width, cv.height); g.drawImage(im, (W / 2 + cx - iw * s / 2) * k, (H / 2 + cy - ih * s / 2) * k, iw * s * k, ih * s * k); };
    const el = document.createElement('div'); el.id = 'cropper'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', 'Crop photo');
    el.innerHTML = `<div class="cp-top"><button class="btn sm" id="cr-x">Cancel</button><b>Crop photo</b><button class="btn sm primary" id="cr-ok">Use</button></div>
      <div class="cr-body"><div class="cr-frame"><canvas width="${W / 2}" height="${H / 2}"></canvas></div><p class="cap m0">Drag to move it. Pinch or use the slider to zoom.</p>
      <label class="row g3 cr-z"><span class="cap">Zoom</span><input type="range" min="1" max="4" step="0.01" value="1" class="grow"></label></div>`;
    document.body.appendChild(el); requestAnimationFrame(() => el.classList.add('in'));
    const cv = el.querySelector('canvas'), zr = el.querySelector('input');
    const draw = () => { clamp(); paint(cv); };
    const end = r => { el.classList.remove('in'); setTimeout(() => el.remove(), 250); done(r); };
    zr.oninput = () => { z = +zr.value; draw(); };
    const pts = new Map(); let last = null, pinch = null;
    cv.addEventListener('pointerdown', e => { cv.setPointerCapture(e.pointerId); pts.set(e.pointerId, e); last = e; if (pts.size === 2) { const [p, q] = [...pts.values()]; pinch = { d: Math.hypot(p.clientX - q.clientX, p.clientY - q.clientY), z }; } });
    cv.addEventListener('pointermove', e => { if (!pts.has(e.pointerId)) return; pts.set(e.pointerId, e); const k = W / cv.getBoundingClientRect().width;
      if (pts.size === 2 && pinch) { const [p, q] = [...pts.values()]; z = Math.max(1, Math.min(4, pinch.z * Math.hypot(p.clientX - q.clientX, p.clientY - q.clientY) / pinch.d)); zr.value = z; }
      else if (last) { cx += (e.clientX - last.clientX) * k; cy += (e.clientY - last.clientY) * k; }
      last = e; draw(); });
    const up = e => { pts.delete(e.pointerId); pinch = null; last = pts.size ? [...pts.values()][0] : null; };
    cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
    el.querySelector('#cr-x').onclick = () => end(null);
    el.querySelector('#cr-ok').onclick = () => { const o = document.createElement('canvas'); o.width = W; o.height = H; paint(o); end(o); };
    draw();
  });
}
// Watermark on every photo taken or posted in the app (Job, 16 Nov): the app icon and "Job's Done",
// bottom right, white and grey only, 30% see-through.
const WM_ICON = typeof Image !== 'undefined' && HOSTED ? Object.assign(new Image(), { src: 'icons/apple-touch-icon.png?v=7' }) : null;
function stampMark(src) {
  const c = document.createElement('canvas'); c.width = src.width; c.height = src.height;
  const x = c.getContext('2d'); x.drawImage(src, 0, 0);
  const u = c.width / 1080, pad = 36 * u, h = 34 * u, gap = 12 * u;
  x.save(); x.globalAlpha = .3; x.font = `800 ${30 * u}px -apple-system, "SF Pro Display", system-ui, sans-serif`; x.textBaseline = 'middle';
  const label = 'Job’s Done', tw = x.measureText(label).width, ok = WM_ICON && WM_ICON.complete && WM_ICON.naturalWidth;
  const y = c.height - pad - h / 2, tx = c.width - pad - tw;
  x.shadowColor = 'rgba(0,0,0,.6)'; x.shadowBlur = 6 * u; x.fillStyle = '#fff'; x.fillText(label, tx, y);
  if (ok) { x.shadowBlur = 0; x.filter = 'grayscale(1)'; const ix = tx - gap - h; x.beginPath(); x.roundRect(ix, y - h / 2, h, h, 8 * u); x.clip(); x.drawImage(WM_ICON, ix, y - h / 2, h, h); }
  x.restore(); return c;
}
function jpegFit(cv) {
  cv = stampMark(cv);
  // best quality that fits: start high, step down gently (Job, 8 Nov: photos looked soft)
  const fit = c => { let q = .92, d = c.toDataURL('image/jpeg', q); while (d.length >= PMAX && q > .3) { q -= .04; d = c.toDataURL('image/jpeg', q); } return d; };
  let d = fit(cv);
  if (d.length >= PMAX) { const s = document.createElement('canvas'); s.width = 864; s.height = 1080; s.getContext('2d').drawImage(cv, 0, 0, 864, 1080); d = fit(s); } // very grainy photo: a smaller size
  if (d.length >= PMAX) { toast('That photo is too big. Try another.'); return null; }
  return d;
}
// Story camera: back photo, then a 3-second countdown and the selfie (an iPhone website can't run both cameras at once).
// Then a review: swap which photo is big, save it to the phone, retake, or use it. Falls back to the photo picker if the camera is blocked.
// The page's security rules block fetch() on data: images, so the photo becomes a file directly (and the share sheet opens inside the tap, as iPhone needs).
function dataFile(d, name) { const [h, b] = d.split(','), s = atob(b); return new File([Uint8Array.from(s, c => c.charCodeAt(0))], name, { type: h.slice(5, h.indexOf(';')) }); }
let SHARING = false;
function shareFiles(o, onFail) {
  if (SHARING) return; SHARING = true;
  navigator.share(o).catch(e => { if (e.name !== 'AbortError' && onFail) onFail(); }).finally(() => { SHARING = false; });
}
// Save to the phone: iPhone's share sheet has Save Image. Where files can't be shared, press and hold the photo instead.
function savePhoto(d, name = 'jobs-done-story.jpg', onFail = () => holdToSave(d)) {
  const f = dataFile(d, name);
  if (navigator.canShare && navigator.canShare({ files: [f] })) return shareFiles({ files: [f] }, onFail);
  if (/iP(hone|ad|od)/.test(navigator.userAgent)) return onFail();
  const a = document.createElement('a'); a.href = d; a.download = name; document.body.append(a); a.click(); a.remove();
}
function holdToSave(d) { openSheet(`<div class="stack"><h2>Save photo</h2><img class="po-ph" src="${d}" alt="Your photo"><p class="cap m0">Press and hold the photo, then tap Save to Photos.</p><button class="btn block" data-a="closeSheet">Done</button></div>`, { label: 'Save photo' }); }
// One line at the top of the story camera, in the theme's voice (Job, 8 Nov)
const CAM_LINE = { mono: ['Smile for the file', 'Look sharp, agent'], cliffs: ['Smile from the top', 'Say summit'], climb: ['Chalk up and smile', 'Say send it'], spidey: ['Smile for the front page', 'Say city lights'] };
async function dualShot(cb) {
  if (!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia)) return pickPhoto(cb);
  const ov = document.createElement('div'); ov.className = 'cam'; ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-label', 'Story camera');
  ov.innerHTML = `<video playsinline muted autoplay></video><img class="cam-in" alt="" hidden><p class="cam-hint">${esc(pick(CAM_LINE[theme()] || CAM_LINE.mono))}</p><b class="cam-count" hidden></b><div class="cam-bar"><button class="link cam-x" type="button">Cancel</button><button class="cam-go" type="button" aria-label="Take photo"></button><button class="link cam-lib" type="button">Photos</button></div>`;
  document.body.append(ov);
  const v = ov.querySelector('video'), go = ov.querySelector('.cam-go'), inset = ov.querySelector('.cam-in'), cnt = ov.querySelector('.cam-count');
  let st = null, first = 'environment';
  const stop = () => { if (st) st.getTracks().forEach(t => t.stop()); st = null; };
  const close = () => { stop(); ov.remove(); };
  const open = async face => { stop(); st = await navigator.mediaDevices.getUserMedia({ video: { facingMode: face, width: { ideal: 1920 }, height: { ideal: 1440 } }, audio: false }); /* the sensor's own 4:3; asking for 4:5 made Safari crop the sensor, so it looked zoomed in */ v.srcObject = st; await v.play(); ov.classList.toggle('front', face === 'user'); };
  const grab = mirror => { const W = PW, H = PH, c = document.createElement('canvas'), x = c.getContext('2d'), vw = v.videoWidth, vh = v.videoHeight, k = Math.max(W / vw, H / vh); c.width = W; c.height = H;
    if (mirror) { x.translate(W, 0); x.scale(-1, 1); } x.drawImage(v, (W - vw * k) / 2, (H - vh * k) / 2, vw * k, vh * k); return c; };
  // big photo full size, the other one small in the top-left corner
  const compose = (big, small) => { const c = document.createElement('canvas'); c.width = PW; c.height = PH; const x = c.getContext('2d'); x.drawImage(big, 0, 0);
    if (small) { x.save(); x.beginPath(); x.roundRect(24 * PK, 24 * PK, 216 * PK, 270 * PK, 18 * PK); x.clip(); x.drawImage(small, 24 * PK, 24 * PK, 216 * PK, 270 * PK); x.restore(); x.lineWidth = 4 * PK; x.strokeStyle = '#000'; x.beginPath(); x.roundRect(24 * PK, 24 * PK, 216 * PK, 270 * PK, 18 * PK); x.stroke(); }
    return c; };
  const review = (back, front) => {
    stop(); let swap = false, d = null;
    const draw = () => { const c = front ? compose(swap ? front : back, swap ? back : front) : back; d = jpegFit(c); ov.querySelector('.cam-rv').src = d || ''; };
    ov.classList.remove('front'); ov.classList.add('rv');
    // Laid out like a phone camera: the photo edge to edge with close and save on it, Retake and Next underneath.
    ov.innerHTML = `<div class="cam-pic"><img class="cam-rv" alt="Your story photo">
        <button class="cam-ic cam-x" type="button" aria-label="Cancel" title="Cancel">${I.x}</button>
        <button class="cam-ic cam-sv" type="button" aria-label="Save to your phone" title="Save to your phone">${IC.dl}</button>
        ${front ? `<button class="cam-ic cam-sw" type="button" aria-label="Swap the photos" title="Swap the photos">${I.swap}</button>` : ''}</div>
      <p class="cam-msg" hidden>Press and hold the photo, then tap Save to Photos.</p>
      <div class="cam-foot"><button class="cam-re" type="button">Retake</button><button class="cam-ok" type="button">Next${I.right || ''}</button></div>`;
    draw();
    const q = c => ov.querySelector(c), flip = () => { swap = !swap; draw(); };
    if (front) {
      q('.cam-sw').onclick = flip;
      // tapping the small photo swaps too (it sits in the top-left 240 × 294 of the 720 × 900 picture)
      q('.cam-rv').onclick = ev => { const r = ev.currentTarget.getBoundingClientRect(); if ((ev.clientX - r.left) / r.width * 720 < 250 && (ev.clientY - r.top) / r.height * 900 < 305) flip(); };
    }
    q('.cam-sv').onclick = () => { if (d) savePhoto(d, undefined, () => { q('.cam-msg').hidden = false; }); };
    q('.cam-x').onclick = close;
    q('.cam-re').onclick = () => { close(); dualShot(cb); };
    q('.cam-ok').onclick = () => { close(); if (d) cb(d); };
  };
  ov.querySelector('.cam-x').onclick = close;
  ov.querySelector('.cam-lib').onclick = () => { close(); pickPhoto(cb); };
  try { await open(first); } catch (e) { close(); toast('No camera access, so pick a photo instead.'); return pickPhoto(cb); }
  // Tap the picture to start with the other camera (Job, 8 Nov). The first shot is the big one, the second goes in the corner.
  v.onclick = async () => { if (go.disabled) return; const was = first; first = first === 'user' ? 'environment' : 'user'; try { await open(first); } catch (e) { first = was; try { await open(first); } catch (e2) {} } };
  go.onclick = async () => {
    go.disabled = true; const back = grab(first === 'user');
    inset.src = back.toDataURL('image/jpeg', .6); inset.hidden = false;
    try { await open(first === 'user' ? 'environment' : 'user'); } catch (e) { return review(back, null); }
    cnt.hidden = false;
    for (const n of [3, 2, 1]) { if (!ov.isConnected) return; cnt.textContent = n; await new Promise(r => setTimeout(r, 1000)); }
    if (!ov.isConnected) return;
    review(back, grab(first !== 'user'));
  };
}
function pickPhoto(cb) { const i = document.createElement('input'); i.type = 'file'; i.accept = 'image/*'; i.onchange = async () => { const d = await postPhoto(i.files && i.files[0]); if (d) cb(d); }; i.click(); }
const postErr = e => toast(/Too many/.test(e.message) ? 'That’s enough posts for today.' : 'Couldn’t send it. Check your connection.');
function snapStart() {
  if (!soReady()) return toast(DEMO ? 'Posting is off in this run.' : 'Turn on Share my training in Settings → Account and data first.');
  dualShot(d => { const sh = openSheet(`<div class="stack"><h2>Story</h2><img class="po-ph" src="${d}" alt="Your story"><input class="input" id="sn-c" maxlength="60" placeholder="Say something (optional)" autocomplete="off"><button class="btn block primary" id="sn-ok">Post story</button><p class="cap m0">Friends see it for 24 hours.</p></div>`, { label: 'Story', mount: b => {
    const ok = b.querySelector('#sn-ok'); ok.onclick = async () => { ok.disabled = true;
      try { await gymRpc('jobdone_post', { p_kind: 'snap', p_body: { th: theme(), c: b.querySelector('#sn-c').value.trim().slice(0, 60) }, p_photo: d }); closeSheet(sh); toast('Story posted'); FEED = null; rerender(); }
      catch (e) { ok.disabled = false; postErr(e); } }; } }); });
}
// Text posts (from Lift Card, Job 7 Dec): ask friends something or share a thought, up to 280 characters.
// Better than his: attach one of your latest sets, so "is this a PR?" or "form check?" comes with the numbers.
function textPostStart() {
  if (!soReady()) return toast(DEMO ? 'Posting is off in this run.' : 'Turn on Share my training in Settings → Account and data first.');
  const last = ix().ws.filter(w => !w.skipped && w.ex.length).sort(sortW).pop(), H = ix().hist;
  const sets = last ? last.ex.map(e => { const h = (H[e.name] || []).find(x => x.wid === last.id), t = h && h.top; return t ? [baseName(e.name), t.w > 0 ? `${dw(t.w)} ${U()} × ${t.r}` : plural(t.r, 'rep')] : null; }).filter(Boolean).slice(0, 8) : [];
  let pick = -1;
  const sh = openSheet(`<div class="stack"><h2>Post</h2>
    <textarea class="input" id="tp-t" rows="4" maxlength="280" placeholder="Ask your friends or share something"></textarea>
    ${sets.length ? `<div class="sgh">Attach a set from ${esc(relDay(last.date))}</div><div class="chips wrap">${sets.map((x, i) => `<button class="chip" data-tp="${i}">${esc(x[0])} · ${esc(x[1])}</button>`).join('')}</div>` : ''}
    <button class="btn block primary" id="tp-ok">Post</button><p class="cap m0">Friends see it for 24 hours.</p></div>`, { label: 'Post', mount: b => {
    b.onclick = ev => { const c = ev.target.closest('[data-tp]'); if (!c) return; pick = pick === +c.dataset.tp ? -1 : +c.dataset.tp; b.querySelectorAll('[data-tp]').forEach(x => x.classList.toggle('on', +x.dataset.tp === pick)); };
    const ok = b.querySelector('#tp-ok'); ok.onclick = async () => {
      const t = b.querySelector('#tp-t').value.trim().slice(0, 280); if (!t) return toast('Write something first.');
      ok.disabled = true;
      try { await gymRpc('jobdone_post', { p_kind: 'text', p_body: { th: theme(), c: t, ...(pick >= 0 ? { s: sets[pick] } : {}) }, p_photo: null }); closeSheet(sh); toast('Posted'); FEED = null; rerender(); }
      catch (e) { ok.disabled = false; postErr(e); } }; } });
}
// Once a workout, after a random 3rd to 8th working set, ask for a snap. Skipped in practice runs and when you have no friends.
// 26 Nov (Job didn't get one): the friends list is dropped every 2 min and only reloads on the Friends screens, so mid-workout
// it was usually empty and the ask never came. Remember that you have friends, reload quietly, and wait for a free moment to ask.
let FR_HAS = false;
function snapMaybe() {
  if (FRIENDS && FRIENDS.length) FR_HAS = true;
  if (!A || A.practice || A.snapAsked || !soOn() || SO().noSnap) return;
  if (!FR_HAS) { if (FRIENDS == null && USER) { FRIENDS = undefined; friendsLoad(true); } return; } // checked again on the next set
  if (!A.snapAt) A.snapAt = 3 + Math.floor(Math.random() * 6);
  const n = A.ex.reduce((a, e) => a + e.sets.filter(s => s.done && s.t !== 'warm').length, 0); if (n < A.snapAt) return;
  A.snapAsked = true; persist('jd/active');
  const ask = k => { if (!A || A.view === 'summary') return; if (busy()) return k < 40 && setTimeout(() => ask(k + 1), 3000); // a pop-up is open: try again shortly
    confirmSheet({ title: 'Quick story?', body: 'Friends see it for 24 hours. You can turn this off in Friends.', ok: 'Take one', no: 'Not now', key: false, onOk: snapStart }); };
  setTimeout(() => ask(0), 2500);
}
// Done Stamp: sent to friends when you save a workout (if sharing is on). The photo is optional and can be added on the finish page.
const STAMP = {};
// Share to your feed (Job, 6 Nov): on the finish page you choose to post, add a line, show every lift, and add a photo.
// "Post every workout" in What friends see skips the choice and posts the plain stamp straight away.
function stampBody(id, o = {}) {
  const d = recapData(id); if (!d.w) return null;
  const body = { w: String(id).slice(0, 40), th: theme(), sp: String(d.w.splitName || 'Workout').slice(0, 30), v: dvol(d.vol) + ' ' + U(), t: d.dur ? (m => m >= 60 ? Math.floor(m / 60) + ':' + pad2(m % 60) : fmtDur(d.dur))(Math.floor(d.dur / 6e4)) : '', l: plural(d.w.ex.length, 'lift'), pr: d.prs.length, h: String(d.heavy || '').slice(0, 90) };
  if (o.c) body.c = String(o.c).slice(0, 80);
  const noW = !!SO().noW; if (noW) { delete body.v; delete body.h; } // Show my weights off: just the workout
  const tm = !noW && teamRows(d.w, d.vol); if (tm) { body.pt = tm.rows.slice(0, 6).map(r => [r.n === 'You' ? '' : r.n.slice(0, 20), r.v ? dvol(r.v) + ' ' + U() : plural(r.s, 'set')]); body.tv = dvol(tm.tot) + ' ' + U(); }
  if (d.w.party && d.w.party.length && USER) { body.pi = [USER.id, ...d.w.party.map(x => x.id)].slice(0, 7); body.s0 = +d.w.start || 0; } // lets the feed fold a party's posts into one // party post (Job, 21 Nov)
  if (o.ex) body.ex = d.w.ex.slice(0, 10).map(e => { const t = topSet(e.sets); return [String(e.name).slice(0, 32), t && !noW ? setStr(t) : '']; });
  return body;
}
// One post per workout (Job, 24 Nov): posting again, by hand or automatically, replaces the earlier post of that workout.
const STAMP_P = {};
async function stampPost(id, o = {}) {
  while (STAMP_P[id]) await STAMP_P[id].catch(() => {}); // an auto-post still on its way: wait, then replace it
  const run = stampPost0(id, o); STAMP_P[id] = run; try { return await run; } finally { if (STAMP_P[id] === run) delete STAMP_P[id]; }
}
async function stampOld(id) { // your earlier posts of this workout, also ones made before the app was reopened
  const ids = STAMP[id] ? [STAMP[id]] : [];
  try { const f = await gymRpc('jobdone_feed') || []; f.forEach(p => { if (USER && p.user_id === USER.id && p.kind === 'stamp' && p.body && p.body.w === String(id) && !ids.includes(p.id)) ids.push(p.id); }); } catch (e) {}
  return ids;
}
async function stampPost0(id, o) {
  statSync(); if (!soReady()) return false;
  const body = stampBody(id, o); if (!body) return false;
  if (o.auto && STAMP[id]) return true; // already posted by hand
  try { for (const pid of await stampOld(id)) await gymRpc('jobdone_post_delete', { p_id: pid }); delete STAMP[id]; } catch (e) { postErr(e); return false; }
  try { STAMP[id] = await gymRpc('jobdone_post', { p_kind: 'stamp', p_body: body, p_photo: o.photo || null }); FEED = null; const el = document.getElementById('rc-feed'); if (el) el.innerHTML = stampDone(!!o.photo); return true; }
  catch (e) { postErr(e); return false; }
}
// New post (Job, 8 Nov): Post on the finish page opens this. The live preview is the real feed card; the caption,
// photo and "Show every lift" sit in one box underneath. Posting again replaces an earlier post of this workout.
function openComposer(id, after) {
  if (id === PRACTICE_W) return toast('This was a sample workout, so nothing is posted.');
  if (!soReady()) return toast(DEMO ? 'Posting is off in this run.' : 'Turn on Share my training in Settings → Account and data first.');
  const st = { c: '', ex: true, photo: null }, el = document.createElement('div'); el.id = 'composer'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', 'New post');
  el.innerHTML = `<div class="cp-top"><button class="icon-btn" id="cp-x" aria-label="Close">${I.x}</button><b>New post</b><button class="btn sm primary" id="cp-go">Post</button></div>
    <div class="stack cp-body"><div class="eyebrow">How friends will see it</div><div id="cp-prev" aria-hidden="true"></div>
      <div class="card stack g2 cp-edit"><textarea class="input" id="cp-c" rows="2" maxlength="80" placeholder="Add a caption, if you like"></textarea>
        <div class="row g2"><button class="btn sm" id="cp-ph">${IC.cam}<span>Add photo</span></button><label class="row g2 cap cp-ex">Show every lift <input type="checkbox" class="cbox" id="cp-ex" checked></label></div></div></div>`;
  document.body.appendChild(el); requestAnimationFrame(() => el.classList.add('in'));
  const q = s => el.querySelector(s), draw = () => { const body = stampBody(id, st) || {}; q('#cp-prev').innerHTML = postHTML({ id: 0, user_id: USER && USER.id, n: 'You', kind: 'stamp', at: new Date().toISOString(), reacts: {}, comments: [], photo: st.photo, body }); };
  const close = () => { el.classList.remove('in'); setTimeout(() => el.remove(), 250); };
  draw();
  q('#cp-x').onclick = close;
  q('#cp-c').oninput = e => { st.c = e.target.value.trim(); draw(); };
  q('#cp-ex').onchange = e => { st.ex = e.target.checked; draw(); };
  q('#cp-ph').onclick = () => pickPhoto(d => { st.photo = d; q('#cp-ph span').textContent = 'Change photo'; draw(); });
  q('#cp-go').onclick = async ev => { const b = ev.currentTarget; b.disabled = true;
    if (await stampPost(id, st)) { toast('Posted to your feed'); close(); if (after) after(); } else b.disabled = false; };
}
// Finish page feed row (Job, 8 Nov): a "Share with friends" tick and a camera beside it. Ticked = on the feed.
const stampDone = ph => stampRow(true, ph);
const stampAsk = () => stampRow(false, false);
const stampRow = (on, ph) => `<div class="row g2"><label class="grow rc-share" for="rc-on">Post to feed</label><input type="checkbox" class="cbox rc-tick" id="rc-on" aria-label="Post to feed" ${on ? 'checked' : ''}><button class="icon-btn rc-cam ${ph ? 'has' : ''}" id="rc-ph" aria-label="${ph ? 'Change photo' : 'Add a photo'}" title="${ph ? 'Change photo' : 'Add a photo'}">${IC.cam}</button></div>`;
function stampWire(el, id) {
  const box = el.querySelector('#rc-feed'); if (!box) return;
  let busy = false, ph = false;
  const draw = () => { box.innerHTML = stampRow(!!STAMP[id], ph); wire(); };
  const wire = () => {
    const on = box.querySelector('#rc-on'), cam = box.querySelector('#rc-ph'); if (!on) return;
    on.onchange = async () => { if (busy) { on.checked = !on.checked; return; } busy = true; on.disabled = true;
      if (on.checked) { const ok = await stampPost(id, { ex: true, photo: null }); if (ok) toast('Posted to your feed'); else on.checked = false; }
      else { try { await gymRpc('jobdone_post_delete', { p_id: STAMP[id] }); delete STAMP[id]; ph = false; FEED = null; toast('Taken down'); } catch (e) { on.checked = true; toast('Couldn’t take it down. Try again.'); } }
      busy = false; draw(); };
    cam.onclick = () => pickPhoto(async d => { if (busy) return; busy = true;
      try { if (STAMP[id]) { await gymRpc('jobdone_post_photo', { p_id: STAMP[id], p_photo: d }); FEED = null; } else if (!(await stampPost(id, { ex: true, photo: d }))) { busy = false; return; } ph = true; toast('Photo added'); } catch (e) { postErr(e); }
      busy = false; draw(); });
  };
  if (STAMP[id] || !box.textContent.includes('Posting')) draw(); // still auto-posting: stampPost swaps the row in when done
  // posted automatically while the page was opening: stampPost swaps the row in, so wire it again
  new MutationObserver(() => { if (box.querySelector('#rc-on') && !box.querySelector('#rc-on').onchange) wire(); }).observe(box, { childList: true });
}
async function nudge(id) {
  const n = esc(((FRIENDS || []).find(x => x.id === id) || { card: {} }).card.n || 'them');
  try { const r = await gymRpc('jobdone_nudge', { p_friend: id }) || {};
    if (r.ok) { NUDGED[id] = 1; rerender(); return toast('Nudge sent to ' + n); }
    if (r.done) { NUDGED[id] = 1; rerender(); }
    toast(r.off ? n + ' has nudges turned off.' : r.done ? 'You already nudged ' + n + ' today.' : r.many ? 'That’s enough nudges for today.' : 'Couldn’t send it.');
  } catch (e) { toast('Couldn’t send it. Check your connection.'); }
}
async function postReact(id, r) {
  const p = (FEED || []).find(x => x.id === +id); if (!p) return;
  const was = p.mine, rc = p.reacts = { ...(p.reacts || {}) }, nx = was === r ? null : r;
  if (was) rc[was] = Math.max(0, (rc[was] || 1) - 1); if (nx) rc[nx] = (rc[nx] || 0) + 1; p.mine = nx; UI.rxOpen = null; rerender();
  try { await gymRpc('jobdone_react', { p_id: p.id, p_r: nx }); } catch (e) { toast('Couldn’t send that. Check your connection.'); feedLoad(); }
}
// Double-tap a photo for a 🔥 (like Instagram's heart).
let dblAt = 0, dblId = null;
document.addEventListener('click', ev => { const m = ev.target.closest('[data-dbl]'); if (!m) return; const id = m.dataset.dbl, now = Date.now();
  if (dblId === id && now - dblAt < 320) { dblAt = 0; const b = m.querySelector('.po-burst'); if (b) { b.classList.remove('go'); void b.offsetWidth; b.classList.add('go'); } const p = (FEED || []).find(x => x.id === +id); if (p && p.mine !== '🔥' && !(USER && p.user_id === USER.id)) postReact(id, '🔥'); }
  else { dblAt = now; dblId = id; } });

function postShare(id) {
  const p = (FEED || []).find(x => x.id === +id || x.id === id); if (!p) return;
  const b = p.body || {}, who = USER && p.user_id === USER.id ? 'Me' : p.n || 'A friend';
  const text = p.kind === 'stamp' ? `${who} finished ${b.sp || 'a workout'}${b.v ? ' · ' + b.v : ''}${b.t ? ' · ' + b.t : ''}${b.pr ? ' · ' + b.pr + ' PR' + (b.pr > 1 ? 's' : '') : ''}${b.c ? '\n' + b.c : ''}` : `${who} on Job’s Done${b.c ? ': ' + b.c : ''}`;
  const files = postPhotoOk(p) ? [dataFile(p.photo, 'jobs-done-post.jpg')] : null;
  if (files && navigator.canShare && navigator.canShare({ files })) shareFiles({ files, text });
  else if (navigator.share) shareFiles({ text });
  else if (navigator.clipboard) navigator.clipboard.writeText(text).then(() => toast('Copied'), () => {});
}
const postPhotoOk = p => !!p.photo && /^data:image\/jpeg;base64,/.test(p.photo);
// ⋯ on a post: your own posts can be saved, shared or taken down; friends' posts can be saved, shared, hidden or reported.
function postMenu(id) {
  const p = (FEED || []).find(x => x.id === +id); if (!p) return;
  const mine = USER && p.user_id === USER.id;
  const row = (m, ic, t, bad) => `<button class="li po-mi${bad ? ' bad' : ''}" data-m="${m}" type="button"><i>${ic}</i><span class="t">${t}</span></button>`;
  const hide = () => { try { localStorage.setItem('jd-hidepost', JSON.stringify([...postHidden(), p.id].slice(-200))); } catch (e) {} rerender(); };
  const sh = openSheet(`<div class="stack"><div class="list">${postPhotoOk(p) ? row('save', IC.dl, 'Save photo') : ''}${row('share', IC.share, 'Share')}${mine ? row('rm', IC.trash, 'Take it down', 1) : row('hide', IC.hide, 'Hide this post') + row('report', IC.flag, 'Report it', 1) + row('block', IC.block, 'Block ' + esc((p.n || 'them').split(' ')[0]), 1)}</div><button class="btn block" data-a="closeSheet">Cancel</button></div>`, {
    label: 'Post options',
    mount: b => { b.onclick = ev => {
      const x = ev.target.closest('[data-m]'); if (!x) return; const m = x.dataset.m;
      if (m === 'save') savePhoto(p.photo, 'jobs-done-post.jpg'); // before closing: the share sheet has to open inside the tap
      if (m === 'share') postShare(p.id);
      closeSheet(sh);
      if (m === 'rm') confirmSheet({ title: 'Take this down?', body: 'Friends won’t see it any more.', ok: 'Take it down', danger: true, key: false,
        onOk: async () => { try { await gymRpc('jobdone_post_delete', { p_id: p.id }); FEED = FEED.filter(y => y !== p); rerender(); } catch (e) { toast('Couldn’t take it down. Try again.'); } } });
      if (m === 'hide') { hide(); toast('Hidden. Only you stop seeing it.'); }
      if (m === 'report') confirmSheet({ title: 'Report this post?', body: 'It’s hidden for you and sent to Job’s Done to look at.', ok: 'Report it', danger: true, key: false,
        onOk: () => { hide(); const b = p.body || {}; sendReport({ p_post: p.id, p_comment: null }, `${p.kind} post ${p.id} from ${p.at}`, p.user_id, p.n, [b.sp, b.c, b.h].filter(Boolean).join(' · ') || '(no text)'); } });
      if (m === 'block') blockUser(p.user_id, p.n);
    }; },
  });
}
// Share picture: both sides of the card on one Post-size image (1080 × 1350).
// Share picture (Job, 5 Nov): only the front of the card, centred on the theme colour. The friend code can be left off.
async function idShare() {
  const c = idCard(), code = (S.profile.id || {}).shareNoCode ? false : ID_CODE;
  const f = await new Promise(r => { const i = new Image(); i.onload = () => r(i); i.onerror = () => r(null); i.src = idSrc(idFront(c, code, U(), ID_PHOTO, code === false ? '' : 'Add me: Friends → Add a friend')); });
  if (!f) return toast('Couldn’t make the picture. Try again.');
  // just the card, no backdrop (Job, 6 Nov); corners stay see-through
  const w = 1712, h = 1080, cv = document.createElement('canvas'); cv.width = w; cv.height = h; const g = cv.getContext('2d');
  g.beginPath(); g.roundRect(0, 0, w, h, 56); g.clip(); g.drawImage(f, 0, 0, w, h);
  const blob = await new Promise(r => cv.toBlob(r, 'image/png')); if (!blob) return;
  const file = new File([blob], 'jobdone-id.png', { type: 'image/png' });
  try { if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share(code === false ? { files: [file], title: 'My Job’s Done ID' } : { files: [file], title: 'My Job’s Done ID', text: 'Add me on Job’s Done: ' + idCode(ID_CODE) }); return; } } catch (e) { if (e && e.name === 'AbortError') return; }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = file.name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}
// Photo: cropped square and shrunk on the phone to 320 × 320 JPEG (about 20 KB) before it leaves.
// Photo editor (Job, 5 Nov): drag to move, slider or pinch to zoom, and the card updates as you go. Saved as a 320 × 320 JPEG.
async function idPhotoPick(file) {
  if (!file || !/^image\//.test(file.type)) return toast('Pick a photo');
  const url = URL.createObjectURL(file), im = await new Promise(r => { const i = new Image(); i.onload = () => r(i); i.onerror = () => r(null); i.src = url; }); URL.revokeObjectURL(url);
  if (!im) return toast('Couldn’t open that photo');
  const N = 320, iw = im.naturalWidth, ih = im.naturalHeight, base = Math.max(N / iw, N / ih);
  let z = 1, cx = 0, cy = 0; // zoom on top of "fill the square", and the offset of the photo's centre in square pixels
  const clamp = () => { const s = base * z, mx = Math.max(0, (iw * s - N) / 2), my = Math.max(0, (ih * s - N) / 2); cx = Math.max(-mx, Math.min(mx, cx)); cy = Math.max(-my, Math.min(my, cy)); };
  const paint = cv => { const g = cv.getContext('2d'), s = base * z, k = cv.width / N; g.fillStyle = '#000'; g.fillRect(0, 0, cv.width, cv.height); g.drawImage(im, (N / 2 + cx - iw * s / 2) * k, (N / 2 + cy - ih * s / 2) * k, iw * s * k, ih * s * k); };
  const sh = openSheet(`<div class="stack"><div><h2>Your photo</h2><p class="cap m0">Drag to move it. Use the slider to zoom.</p></div>
    <div class="ph-crop"><canvas id="ph-cv" width="640" height="640"></canvas></div>
    <label class="row g3"><span class="cap">Zoom</span><input type="range" id="ph-z" min="1" max="4" step="0.01" value="1" class="grow"></label>
    <img id="ph-card" class="idc" alt="How your card will look">
    <button class="btn block primary" id="ph-ok">Use photo</button></div>`, { label: 'Your photo', mount: b => {
    const cv = b.querySelector('#ph-cv'), zr = b.querySelector('#ph-z'), card = b.querySelector('#ph-card'); let t = 0;
    const out = () => { const o = document.createElement('canvas'); o.width = o.height = N; paint(o); let q = .82, d = o.toDataURL('image/jpeg', q); while (d.length >= 88000 && q > .4) { q -= .12; d = o.toDataURL('image/jpeg', q); } return d; };
    const preview = () => { clearTimeout(t); t = setTimeout(() => { card.src = idSrc(idFront(idCard(), ID_CODE, U(), out(), 'Tap to open')); }, 120); };
    const draw = () => { clamp(); paint(cv); preview(); };
    zr.oninput = () => { z = +zr.value; draw(); };
    const pts = new Map(); let last = null, pinch = null;
    cv.addEventListener('pointerdown', e => { cv.setPointerCapture(e.pointerId); pts.set(e.pointerId, e); last = e; if (pts.size === 2) { const [p, q] = [...pts.values()]; pinch = { d: Math.hypot(p.clientX - q.clientX, p.clientY - q.clientY), z }; } });
    cv.addEventListener('pointermove', e => { if (!pts.has(e.pointerId)) return; pts.set(e.pointerId, e); const k = N / cv.getBoundingClientRect().width;
      if (pts.size === 2 && pinch) { const [p, q] = [...pts.values()]; z = Math.max(1, Math.min(4, pinch.z * Math.hypot(p.clientX - q.clientX, p.clientY - q.clientY) / pinch.d)); zr.value = z; }
      else if (last) { cx += (e.clientX - last.clientX) * k; cy += (e.clientY - last.clientY) * k; }
      last = e; draw(); });
    const up = e => { pts.delete(e.pointerId); pinch = null; last = pts.size ? [...pts.values()][0] : null; };
    cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
    b.querySelector('#ph-ok').onclick = async () => { const d = out(); closeSheet(sh); await idPhotoSave(d); };
    draw();
  } });
  const inp = document.getElementById('id-photo'); if (inp) inp.value = ''; // picking the same photo again still opens the editor
}
async function idPhotoSave(d) {
  if (d && !idPhotoOk(d)) return toast('That photo is too big. Try another.');
  try { if (HOSTED && SB && USER && !DEMO) await gymRpc('jobdone_card_photo', { p_photo: d }); ID_PHOTO = d; try { d ? localStorage.setItem('jd-idphoto', d) : localStorage.removeItem('jd-idphoto'); } catch (e) {} rerender(); toast(d ? 'Photo added' : 'Photo removed'); }
  catch (e) { toast('Couldn’t save the photo. Check your connection.'); }
}
function idLiftsSheet() {
  const best = ix().best, hist = ix().hist, o = S.profile.id || {}, own = (o.own || []).filter(x => Array.isArray(x) && x[0]);
  const cur = new Set((idCard().prs || []).map(x => x[0]));
  const all = Object.keys(best).filter(n => best[n].maxW > 0 && !/ \((L|R)\)$/.test(n)).sort((a, b) => (hist[b] || []).length - (hist[a] || []).length);
  const row = (n, sub) => `<label class="li"><div class="grow"><div class="t">${esc(n)}</div><div class="s">${sub}</div></div><input type="checkbox" class="cbox" value="${esc(n)}" ${cur.has(n) ? 'checked' : ''}></label>`;
  const sh = openSheet(`<div class="stack"><div><h2>Top lifts</h2><p class="cap m0">Pick up to 3. Lifts you logged in Job’s Done get a ✓ on the card.</p></div>
    <div class="list">${own.map(x => row(x[0], `${dw(+x[1])} ${U()} × ${+x[2] || 1} · typed in`)).join('')}${all.slice(0, 40).map(n => row(n, `${dw(best[n].maxW)} ${U()} × ${best[n].rep[best[n].maxW] || 1} ✓`)).join('')}</div>
    <div class="card stack"><div class="eyebrow">Add one that isn’t logged</div><input class="input" id="idl-n" placeholder="Lift, e.g. Chest Fly" maxlength="40" autocomplete="off">
      <div class="row g2"><input class="input grow" id="idl-w" inputmode="decimal" placeholder="${U()}"><input class="input grow" id="idl-r" inputmode="numeric" placeholder="reps"><button class="btn" id="idl-add">Add</button></div></div>
    <div class="sheet-foot"><button class="btn block primary" id="idl-ok">Done · ${cur.size} of 3</button></div></div>`, { label: 'Top lifts', mount: b => {
    // Each tick saves straight away, and Done stays pinned to the bottom (Job, 8 Nov: nobody scrolls down to Save)
    const save = extra => { const picks = [...b.querySelectorAll('.cbox:checked')].map(x => x.value); S.profile.id = { ...(S.profile.id || {}), prs: picks, own: extra || own }; persist('jd/meta'); b.querySelector('#idl-ok').textContent = `Done · ${picks.length} of 3`; };
    b.onchange = ev => { if (!ev.target.classList.contains('cbox')) return; if (b.querySelectorAll('.cbox:checked').length > 3) { ev.target.checked = false; toast('Up to 3 lifts'); return; } save(); idSync(); };
    b.querySelector('#idl-add').onclick = () => {
      let n = b.querySelector('#idl-n').value.trim().replace(/\s+/g, ' '); const w = parseFloat(b.querySelector('#idl-w').value), r = parseInt(b.querySelector('#idl-r').value, 10);
      if (!n || !(w > 0) || !(r > 0)) return toast('Add the lift, the weight and the reps');
      const g = LIB.some(e => e.name.toLowerCase() === n.toLowerCase()) ? null : fzBest(n, LIB.map(e => e.name), x => [x, ...(NICK[x] || [])].join(' ')); if (g) n = g; // typos land on the real name
      const kgv = U() === 'lb' ? w / LB : w, next = [[n.slice(0, 40), Math.round(kgv * 100) / 100, Math.min(r, 100)], ...own.filter(x => x[0] !== n)].slice(0, 10);
      const picks = [...b.querySelectorAll('.cbox:checked')].map(x => x.value).filter(x => x !== n); if (picks.length < 3) picks.push(n);
      S.profile.id = { ...(S.profile.id || {}), prs: picks.slice(0, 3), own: next }; persist('jd/meta'); closeSheet(sh); rerender(); idSync(); idLiftsSheet();
    };
    b.querySelector('#idl-ok').onclick = () => { closeSheet(sh); rerender(); };
  } });
}
async function friendAdd() {
  const el = document.getElementById('fr-code'), v = (el && el.value || '').trim();
  if (/^[a-z]{4}$/i.test(v)) { try { el.value = ''; await partyCodeUse(v); } catch (e) { toast(/Too many/.test(e.message) ? 'Too many tries. Wait an hour.' : 'Couldn’t join. Check your connection.'); } return; } if (v.replace(/[^a-z0-9]/gi, '').length < 4) return toast('Type their friend code');
  try { const r = await gymRpc('jobdone_friend_request', { p_code: v }) || {}, n = esc(r.n || 'They');
    if (r.none) return toast('No one has that code. Check the letters.'); if (r.self) return toast('That’s your own code.'); if (r.full) return toast('You have 200 friends already.');
    if (r.many) return toast('You have 50 requests waiting. Cancel some first.'); if (r.already) return toast(n + ' is already your friend.');
    el.value = ''; toast(r.friends ? n + ' asked you too. You’re friends now.' : 'Request sent. ' + n + ' needs to accept.'); await friendsLoad();
  } catch (e) { toast(/Too many/.test(e.message) ? 'Too many tries. Wait an hour.' : 'Couldn’t send it. Check your connection.'); }
}
async function friendAnswer(id, ok) {
  REQS = (REQS || []).filter(r => !(r.id === id && r.dir === 'in')); rerender();
  try { await gymRpc('jobdone_friend_answer', { p_from: id, p_ok: ok }); if (ok) { toast('Friend added'); await friendsLoad(); } }
  catch (e) { toast('Couldn’t do that. Check your connection.'); reqsLoad(); }
}
async function friendCancel(id) {
  REQS = (REQS || []).filter(r => !(r.id === id && r.dir === 'out')); rerender();
  try { await gymRpc('jobdone_friend_remove', { p_friend: id }); } catch (e) { toast('Couldn’t cancel it. Check your connection.'); reqsLoad(); }
}
function friendOpen(id) {
  const f = (FRIENDS || []).find(x => x.id === id); if (!f) return;
  if ((f.card || {}).hidden) return confirmSheet({ title: ((f.card || {}).n || 'This friend') + ' has hidden their card', body: 'You’re still friends. Their card shows again when they turn it back on.', ok: 'OK', no: 'Remove friend', key: false, onOk: () => {}, onNo: () => friendOpenRemove(id, f) });
  idView(f.card || {}, f.code, idPhotoOk(f.photo) ? f.photo : null, { duo: GAME_ON ? () => duoSheet(f) : null, train: GAME_ON && !DEMO ? () => trainWith(f) : null, remove: () => friendOpenRemove(id, f), block: () => blockUser(id, (f.card || {}).n) });
}
// Reports go to the reports inbox (supabase/reports.sql): the server keeps a copy of the text, since posts and
// comments delete themselves within 48 hours, and hides it for everyone once two people report it. Photos aren't copied.
// If that isn't set up yet, the report goes to the feedback inbox as before.
async function sendReport(ids, what, uid, n, text) {
  try { await gymRpc('jobdone_report', ids); toast('Reported. Thanks.'); return; }
  catch (e) { if (/Too many/.test(e.message)) return toast('That’s enough reports for today.'); }
  try {
    const { error } = await SB.from('jobdone_feedback').insert({ user_id: USER.id, email: USER.email || null, body: `Report: ${what} by ${n || '?'} (${uid})
${String(text || '')}`.slice(0, 2000) });
    if (error) throw error; toast('Reported. Thanks.');
  } catch (e) { toast('Couldn’t send the report. Try again.'); }
}
// Block (supabase/block.sql): ends the friendship both ways and stops their requests. They aren't told.
function blockUser(uid, n) {
  const who = n || 'this person';
  confirmSheet({ title: 'Block ' + who + '?', body: 'You won’t be friends any more, and they can’t send you a request again. They aren’t told.', ok: 'Block', danger: true, key: false,
    onOk: async () => { try { await gymRpc('jobdone_block', { p_user: uid }); FRIENDS = (FRIENDS || []).filter(x => x.id !== uid); if (FEED) FEED = FEED.filter(y => y.user_id !== uid); rerender(); toast('Blocked ' + esc(who) + '.'); } catch (e) { toast('Couldn’t block. Try again later.'); } } });
}
function friendOpenRemove(id, f) {
  confirmSheet({ title: 'Remove ' + ((f.card || {}).n || 'this friend') + '?', body: 'You’ll both drop off each other’s list.', ok: 'Remove', danger: true, key: false,
    onOk: async () => { try { await gymRpc('jobdone_friend_remove', { p_friend: id }); FRIENDS = FRIENDS.filter(x => x.id !== id); rerender(); } catch (e) { toast('Couldn’t remove them. Try again.'); } } });
}
document.addEventListener('change', ev => { const t = ev.target; if (!t) return;
  if (t.id === 'id-start') { const v = t.value; if (v && !(/^\d{4}-\d{2}$/.test(v) && v <= today().slice(0, 7))) return; const id = { ...(S.profile.id || {}) }; if (v) { id.start = v; delete id.yr; } else delete id.start; S.profile.id = id; persist('jd/meta'); rerender(); idSync(); }
  if (t.id === 'id-yr') { S.profile.id = { ...(S.profile.id || {}), yr: t.value }; persist('jd/meta'); rerender(); }
  if (t.id === 'id-bw') { const v = parseFloat(t.value); S.profile.id = { ...(S.profile.id || {}), bw: v > 0 ? Math.round((U() === 'lb' ? v / LB : v) * 10) / 10 : null }; persist('jd/meta'); rerender(); }
  if (t.id === 'id-photo') idPhotoPick(t.files && t.files[0]);
  if (t.id === 'id-motto') { S.profile.id = { ...(S.profile.id || {}), motto: t.value.trim().replace(/\s+/g, ' ').slice(0, 40) }; persist('jd/meta'); rerender(); idSync(); } });
// First-run hint (Job, 23 Oct): a brand-new account sees one bubble pointing at Start until they start or close it.
function coach() {
  const old = document.getElementById('coach'); if (old) old.remove();
  const p = S && S.profile; if (!p || p.hint1 || p.tour1 || TOUR || !p.onboarded || A || (DEMO && !TESTER) || NAV.tab !== 'today' || NAV.stack.length || ix().ws.length || SHEETS.length) return;
  const st = document.querySelector('.tab-start'); if (!st) return;
  const el = document.createElement('div'); el.id = 'coach'; el.setAttribute('role', 'status');
  el.innerHTML = `<div class="grow"><b>Start here</b><span>Tap Start to open your first workout. Log each set as you go.</span></div><button class="coach-x" aria-label="Got it">${I.x || '×'}</button>`;
  document.body.appendChild(el);
  const r = st.getBoundingClientRect(); el.style.setProperty('--ax', Math.round(r.left + r.width / 2) + 'px'); el.style.bottom = Math.round(innerHeight - r.top + 10) + 'px';
  el.querySelector('.coach-x').onclick = () => { p.hint1 = true; persist('jd/meta'); el.remove(); };
}
// Screen entrance: panels rise in, charts draw, headline numbers count up.
// Looks Job can pick under Me. The choice is saved with the profile (so it follows the account)
// and in localStorage (so the right colours show before the data loads).
const THEMES = [
  { k: 'mono', name: 'Agent', desc: 'Dark and sharp with a red glow, and spy-style messages.', bar: '#121216', sw: 'linear-gradient(180deg, #121216 0.0% 33.3%, #F2F2F4 33.3% 66.7%, #C8102E 66.7% 100.0%)' },
  { k: 'cliffs', name: 'Summit', desc: 'A mountain sky that changes with the time of day.', bar: '#6FB3E6', sw: 'linear-gradient(180deg, #6FB3E6 0.0% 33.3%, #8A5A40 33.3% 66.7%, #1F7A99 66.7% 100.0%)' },
  { k: 'climb', name: 'Boulder', desc: 'A light look on a chalky climbing wall.', bar: '#EFEBE5', sw: 'linear-gradient(180deg, #EFEBE5 0.0% 33.3%, #6C3FD6 33.3% 66.7%, #F4B728 66.7% 100.0%)' },
  { k: 'spidey', name: 'Skyline', desc: 'A city at night, with webs and comic-book wins.', bar: '#0D1A45', sw: 'linear-gradient(180deg, #0D1A45 0.0% 33.3%, #E2231A 33.3% 66.7%, #FFFFFF 66.7% 100.0%)' },
];
const theme = () => (S && S.profile && S.profile.theme) || (() => { try { return localStorage.getItem('jobdone-theme'); } catch (e) { return null; } })() || 'mono';
// Cliffs sky follows the local clock: night, sunrise, day, sunset. Colours blend between these stops.
const SKY = [
  [0, '#070B1E', '#121A3A', '#1E2A50', [10, 16, 48, .62], 1],
  [5, '#1B1F4A', '#5B4F7E', '#E59A7A', [60, 40, 110, .35], .4],
  [6.5, '#7FB2DE', '#F6C9A8', '#F7A982', [255, 150, 90, .14], 0],
  [9, '#6FB3E6', '#A9D4EE', '#DCEEF6', [255, 255, 255, 0], 0],
  [16.5, '#6FB3E6', '#A9D4EE', '#E7F0EE', [255, 255, 255, 0], 0],
  [18, '#3E5C9A', '#F08E5C', '#FBC47A', [230, 110, 60, .22], 0],
  [19.5, '#1A2152', '#6A3E78', '#C0607A', [50, 25, 85, .42], .3],
  [21, '#070B1E', '#121A3A', '#1E2A50', [10, 16, 48, .62], 1],
  [24, '#070B1E', '#121A3A', '#1E2A50', [10, 16, 48, .62], 1],
];
function skyNow(h) {
  let i = 0; while (i < SKY.length - 2 && SKY[i + 1][0] <= h) i++;
  const a = SKY[i], b = SKY[i + 1], f = (h - a[0]) / (b[0] - a[0]);
  const hx = x => [1, 3, 5].map(j => parseInt(x.substr(j, 2), 16));
  const mix = (p, q) => p.map((v, j) => v + (q[j] - v) * f);
  const col = (p, q) => '#' + mix(hx(p), hx(q)).map(v => Math.round(v).toString(16).padStart(2, '0')).join('');
  const t = mix(a[4], b[4]);
  return { s1: col(a[1], b[1]), s2: col(a[2], b[2]), s3: col(a[3], b[3]), tint: `rgba(${t.slice(0, 3).map(Math.round).join(',')},${t[3].toFixed(2)})`, stars: a[5] + (b[5] - a[5]) * f };
}
// The sky at the hour a workout finished (Job, 16 Oct: Summit finish page and card follow when you trained, not now).
// Owner-only (Job, 12 Nov): pin Summit's sky to one time of day instead of following the clock.
const SKY_LOCKS = [['auto', 'Auto', null], ['dawn', 'Sunrise', 6.6], ['day', 'Day', 12], ['dusk', 'Sunset', 18.2], ['eve', 'Twilight', 19.6], ['night', 'Night', 23]];
const skyLockH = () => { const k = S && S.profile && S.profile.owner && S.profile.skyLock, x = k && SKY_LOCKS.find(l => l[0] === k); return x ? x[2] : null; };
const todOf = h => h >= 19.5 || h < 5.5 ? 'night' : h < 8 || h >= 17 ? 'dusk' : 'day';
function skyOfW(w) { const t = new Date(w && (w.end || w.start) || Date.now()), L = skyLockH(), h = L != null ? L : t.getHours() + t.getMinutes() / 60; return Object.assign(skyNow(h), { tod: todOf(h) }); }
function applySky() {
  const R = document.documentElement;
  if (R.dataset.theme !== 'cliffs') { delete R.dataset.tod; return; }
  const n = new Date(), L = skyLockH(), h = L != null ? L : n.getHours() + n.getMinutes() / 60, k = skyNow(h), st = R.style;
  st.setProperty('--sky1', k.s1); st.setProperty('--sky2', k.s2); st.setProperty('--sky3', k.s3); st.setProperty('--tint', k.tint); st.setProperty('--stars', k.stars.toFixed(2));
  const day = h >= 6 && h < 19, p = day ? (h - 6) / 13 : ((h + 24 - 19) % 24) / 11;
  st.setProperty('--sunx', (10 + p * 80).toFixed(1) + '%'); st.setProperty('--suny', (58 - Math.sin(Math.PI * p) * 46).toFixed(1) + '%');
  const sun = document.querySelector('#bg .sky-sun'); if (sun) sun.classList.toggle('moon', !day);
  // Cards follow the sky (Job, 16 Oct): dusky glass at sunrise and sunset, sky-tinted light by day, dark at night.
  R.dataset.tod = todOf(h);
  setBar(k.s1);
  clearTimeout(applySky.t); applySky.t = setTimeout(applySky, 5 * 60e3);
}
// The status bar stays solid (iOS 26 bug with a see-through one), so the top of the wallpaper fades into the bar's colour
// and the edge between them disappears (Job, 5 Nov).
function setBar(col) {
  const m = document.querySelector('meta[name=theme-color]'); if (m) m.content = col;
  document.documentElement.style.setProperty('--barc', col);
  const bg = document.getElementById('bg'); if (bg && !bg.querySelector('.topfade')) { const f = document.createElement('div'); f.className = 'topfade'; bg.appendChild(f); }
}
function applyTheme(k = theme()) {
  applyTextSize();
  const t = THEMES.find(x => x.k === k) || THEMES[0];
  if (t.k === 'climb') delete document.documentElement.dataset.theme; else document.documentElement.dataset.theme = t.k;
  setBar(t.bar);
  applySky();
  try { localStorage.setItem('jobdone-theme', t.k); } catch (e) {}
  for (const v in VARC) delete VARC[v];
}
// Dark or white text, whichever reads better on a split's colour.
function inkOn(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || ''); if (!m) return '#fff';
  const n = parseInt(m[1], 16), lin = c => { c /= 255; return c <= .03928 ? c / 12.92 : Math.pow((c + .055) / 1.055, 2.4); };
  const L = .2126 * lin(n >> 16 & 255) + .7152 * lin(n >> 8 & 255) + .0722 * lin(n & 255);
  return L > .36 ? '#221E2B' : '#fff';
}
// A burst of hold-coloured confetti for PRs and finished workouts.
// Numbers roll up from zero instead of appearing (Job, 6 Nov). Skipped when Reduce Motion is on.
function rollNums(root) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  root.querySelectorAll('[data-roll]').forEach(el => {
    const txt = el.textContent, to = parseFloat(txt.replace(/,/g, '')); if (!(to > 0)) return;
    const dec = (txt.split('.')[1] || '').length, t0 = performance.now(), ms = 700;
    const fmt = v => v.toLocaleString('en-GB', { minimumFractionDigits: dec, maximumFractionDigits: dec });
    const step = t => { const k = Math.min(1, (t - t0) / ms), e = 1 - Math.pow(1 - k, 3); el.textContent = k < 1 ? fmt(to * e) : txt; if (k < 1) requestAnimationFrame(step); };
    el.textContent = fmt(0); requestAnimationFrame(step);
  });
}
function confetti(n = 60) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches || S.profile.noConfetti) return;
  n = Math.min(40, Math.round(n * .4)); // brief and subtle since the Oct 2026 redesign
  const cols = ({ mono: ['#F4F5FA', '#C8102E', '#1C1D26'], spidey: ['#E2231A', '#FFFFFF', '#5B8CFF'], miles: ['#E3262E', '#FFE94D', '#FFFFFF', '#7FD8FF'], cliffs: ['#1F7A99', '#F2A93B', '#D2553A', '#3F8F5A', '#FFFFFF'] })[document.documentElement.dataset.theme] || ['#6C3FD6', '#F4B728', '#2E8B4E', '#E0412F', '#4A78E0'], box = document.createElement('div'); box.className = 'confetti';
  for (let i = 0; i < n; i++) { const e = document.createElement('i'); e.style.cssText = `left:${Math.random() * 100}%;background:${cols[i % cols.length]};--x:${(Math.random() - .5) * 160}px;--r:${(Math.random() - .5) * 900}deg;--d:${1.1 + Math.random() * .9}s;animation-delay:${Math.random() * .25}s;transform:scale(${.7 + Math.random() * .8})`; box.appendChild(e); }
  document.body.appendChild(box); setTimeout(() => box.remove(), 2600);
}
function enter(scr) {
  scr.classList.remove('enter'); void scr.offsetWidth; scr.classList.add('enter');
  clearTimeout(enter.t); enter.t = setTimeout(() => scr.classList.remove('enter'), 700);
}
const VARC = {};
function resolveVars(html) {
  return html.replace(/(fill|stroke|stop-color)="var\((--[a-z0-9-]+)\)"/g, (m, a, v) => {
    if (!(v in VARC)) VARC[v] = getComputedStyle(document.documentElement).getPropertyValue(v).trim();
    return VARC[v] ? `${a}="${VARC[v]}"` : m;
  });
}
const rerender = () => { NAV.keepScroll = true; render(); };
function go(v) { NAV.stack.push(v); render(); if (ix().ws.length && matchMedia('(pointer: coarse)').matches) tipOnce('back', 'Tip: swipe in from the left edge to go back.'); }
function back() { NAV.stack.pop(); render(); }
const backBtn = (label = 'Back') => `<button class="back" data-a="back" aria-label="Back to ${esc(label)}">${I.left}</button>`; // round arrow on every screen and theme (Job, 24 Nov)

// ---------- Today ----------
// The name is optional since v246: no name means no "Evening, " with a dangling comma.
const myName = () => { const n = String(S.profile.name || '').trim(); return n === 'there' ? '' : n; };
function greeting() { const h = new Date().getHours(); return h < 12 ? 'Morning' : h < 18 ? 'Afternoon' : 'Evening'; }
// The Today screen can show any past day (Job: tap a day and see it like a normal day). null = today.
let VIEWDAY = null;
function setViewDay(d) {
  const t = today();
  if (d && d > t) { toast('That day hasn’t happened yet'); return; }
  VIEWDAY = d && d !== t ? d : null; render(); window.scrollTo({ top: 0, behavior: smooth() });
}
const longDay = d => fmtDate(d, { wd: true }).replace(/^(\w+) /, (m, x) => ({ Sun: 'Sunday', Mon: 'Monday', Tue: 'Tuesday', Wed: 'Wednesday', Thu: 'Thursday', Fri: 'Friday', Sat: 'Saturday' }[x] + ', '));
const datePick = d => `<label class="cap datepick">${esc(d === today() ? 'Today, ' + fmtDate(d) : fmtDate(d, { wd: true }))} ▾<input type="date" data-in="viewDay" value="${d}" max="${today()}" aria-label="Pick a day"></label>`;
// What was trained on a past day, or buttons to log it.
// Exercise lists on Today fold away so the cards stay short (Job, 15 Oct).
const foldList = (n, inner) => `<details class="fold"><summary class="fold-s"><span>${n === 1 ? 'Show 1 exercise' : `Show ${n} exercises`}</span><svg viewBox="0 0 12 12" width="12" height="12"><path d="M3 4.5l3 3 3-3" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg></summary><div class="list nextlist">${inner}</div></details>`;
function dayWorkoutCard(d, label) {
  const ws = Object.values(S.workouts).filter(w => w.date === d && !w.skipped), sk = Object.values(S.workouts).some(w => w.date === d && w.skipped);
  const log = A ? `<div class="mt3 cap">Finish the workout in progress to log another one.</div>` : `<div class="mt4 cap">${ws.length ? 'Log another workout' : 'Log a workout for this day'}</div><div class="mt2 chips wrap">${S.splits.filter(x => !x.archived).map(sp => `<button class="chip" data-a="logDay" data-id="${sp.id}" data-k="${d}"><i class="sdot" style="background:${sp.color}"></i>${esc(sp.name)}</button>`).join('')}<button class="chip" data-a="logDay" data-id="" data-k="${d}">Empty</button></div>`;
  if (!ws.length) return `<div class="card"><div class="card-h"><span class="eyebrow">Workout</span></div><div class="mt2 mid">${sk ? 'Skipped' : 'Rest day'}</div><div class="cap">Nothing logged ${esc(relDay(d))}.</div>${log}</div>`;
  return ws.map(w => { const sp = wSplit(w), c = sp ? sp.color : 'var(--accent)', sets = w.ex.reduce((a, e) => a + e.sets.filter(x => x.done !== false && x.t !== 'warm').length, 0);
    return `<div class="card nextup" style="--split:${c};--ink:${sp ? inkOn(sp.color) : '#fff'}">
    <div class="card-h"><span class="eyebrow">${esc(label || 'Workout')}</span><span class="cap">${w.end && w.start && w.end - w.start >= 6e4 ? fmtDur(w.end - w.start) : ''}</span></div>
    <div class="hero"><i class="sdot" style="background:${c}"></i>${esc(w.splitName)}</div>
    <div class="mt3 cap">${plural(w.ex.length, 'exercise')} · ${plural(sets, 'set')} · ${n0(wVol(w))} ${U()} lifted</div>
    <div class="mt4 g2 row"><button class="btn grow" data-a="openW" data-id="${w.id}">Open and edit</button><button class="btn" data-a="recap" data-id="${w.id}">Recap</button></div>
    ${(() => { const m = mergeLR(w.ex, e => e.sets.filter(x => x.w != null || x.r != null).map(setStr).join(', ') || '—'); return foldList(m.length, m.map(r => `<div class="row between"><span class="sec">${esc(r.name)}</span><span class="num muted">${esc(r.txt)}</span></div>`).join('')); })()}</div>`; }).join('');
}
function viewToday() {
  if (VIEWDAY && VIEWDAY >= today()) VIEWDAY = null;
  const T = today(), t = VIEWDAY || T, past = !!VIEWDAY, lw = past ? weightOn(t) : latestWeight(), a7 = avg7(t);
  const p = S.profile, fw = firstWeight(), since = lw && fw ? lw.w - fw.w : null;
  const loggedToday = S.weights[t];
  const recent = weightList().filter(e => e.d <= t && daysBetween(e.d, t) <= 120);
  const nx = nextSplit();
  const lastNx = nx && lastOfSplit(nx);
  const steps = S.steps[t] || 0, goal = p.stepGoal || 10000, frac = Math.min(1, steps / goal);
  const ws = mondayOf(t); let done = 0;
  const strip = [0, 1, 2, 3, 4, 5, 6].map(i => {
    const d = addDays(ws, i); const wk = Object.values(S.workouts).filter(w => w.date === d);
    const trained = wk.some(w => !w.skipped), skipped = wk.some(w => w.skipped);
    if (trained) done++;
    const cls = (trained ? 'done' : skipped ? 'miss' : d > T ? 'future' : d === T ? 'today' : '') + (past && d === t ? ' sel' : '');
    const sp = wk.find(w => !w.skipped);
    return `<button class="d" data-a="day" data-k="${d}" aria-label="${esc(fmtDate(d, { wd: true }))}"><span>${WD[parseYmd(d).getDay()].slice(0, 1)}</span><span class="dot ${cls}" ${sp && wSplit(sp) ? `style="background:${wSplit(sp).color};border-color:${wSplit(sp).color};color:${inkOn(wSplit(sp).color)}"` : ''} title="${esc(fmtDate(d, { wd: true }))}${sp ? ': ' + esc(sp.splitName) : skipped ? ': skipped' : ''}">${sp ? (sp.checkin ? '✓' : esc(splitTag(sp.splitName))) : skipped ? '×' : ''}</span></button>`;
  }).join('');
  const prs = past ? ix().prs.filter(x => x.date === t) : ix().prs.slice(-3).reverse();
  return `<div class="stack">
  ${past ? `<div class="top"><div><div class="eyebrow">${esc(longDay(t).split(',')[0])} · ${esc((n => n === 1 ? 'Yesterday' : n + ' days ago')(daysBetween(t, T)))}</div><h1>${esc(fmtDate(t))}</h1></div><button class="btn sm" data-a="viewDay" data-k="">Today</button></div>` : `<div class="top"><div class="grow"><div class="eyebrow">${esc(longDay(t))}</div><h1 class="hi-h">${greeting()}${myName() ? ', ' + esc(myName().split(' ')[0]) : ''}</h1></div>${bellBtn()}</div>`}
  ${A ? `<button class="tl card row between" data-a="resume" style="border-color:var(--text2)"><div><div class="eyebrow">In progress</div><h3 class="mt1">${esc(A.splitName)} · started ${hm(A.start)} · <span class="num" data-elapsed>${fmtDur(Date.now() - A.start)}</span></h3></div><span class="btn sm primary">Resume</span></button>` : ''}
  ${past ? `<div class="card"><div class="card-h"><span class="eyebrow">${ws === mondayOf(T) ? 'This week' : 'That week'}</span>${datePick(t)}</div>
    <div class="row between mt1"><div><span class="mid">${done}</span><span class="unit">/ ${p.weeklyTarget} workouts</span></div><span class="cap">week of ${esc(fmtDate(ws))}</span></div><div class="week">${strip}</div></div>` : ''}
  ${past ? '' : GAME_ON ? joinBanner() : ''}
  ${past ? dayWorkoutCard(t) : `<div class="card nextup" style="--split:${nx ? nx.color : 'var(--accent)'};--ink:${nx ? inkOn(nx.color) : '#fff'}">
    <div class="wk-card wk-in"><div class="card-h"><span class="eyebrow">This week</span><span class="cap wk-sum"><b class="c-text num">${done} of ${p.weeklyTarget}</b> · ${esc(streakText())}</span></div>
    <div class="week">${strip}</div>${restWeekLine(ws, done) + restDayLine(T, Object.values(S.workouts).some(w => w.date === T && !w.skipped))}</div>
    ${(() => { const rot = S.rotation.map(splitById).filter(Boolean), ri = nx ? rot.indexOf(nx) : -1; // review 2: lifts in one line, a rotation strip, "Start workout"
      return `<div class="card-h"><span class="eyebrow nx-lbl">${nextLbl()} ${infoBtn('rotation')}</span></div>
    ${nx ? `<div class="hero nx-name"><i class="sdot" style="background:${nx.color}"></i>${esc(nx.name)}</div><div class="mt1 cap">${plural(nx.ex.length, 'exercise')} · ${lastNx ? 'last done ' + relDay(lastNx.date) : ix().ws.length ? 'not done yet' : 'your plan is ready'}</div>
      ${rot.length > 1 ? `<button class="nx-strip" data-a="tab" data-k="splits" aria-label="Rotation: ${esc(rot.map(s => s.name).join(', '))}. Open splits">${rot.map((s, i) => `<span class="ell${i < ri ? ' done' : i === ri ? ' cur' : ''}"><b></b>${esc(s.name)}</span>`).join('')}</button>` : ''}
      ${A && A.splitId === nx.id ? `<button class="mt4 btn primary block" data-a="resume">Resume workout</button>` : `<button class="mt4 btn primary block" data-a="startSplit" data-id="${nx.id}" ${A ? 'disabled' : ''}>${ix().ws.length ? 'Start workout' : 'Start your first workout'}</button>`}`
      : `<div class="empty">No splits yet.</div><button class="mt3 btn primary block" data-a="tab" data-k="splits">Make a split</button>`}`; })()}
  </div>`}
  ${past ? '' : frStrip()}
  ${past ? '' : gymCardHTML()}
  <div class="card grp bw2"><button class="tl grp-a" data-a="weigh" data-k="${t}" aria-label="Body weight${lw ? ' ' + bw(lw.w) + ' ' + U() : ''}. ${past ? 'Tap to add' : loggedToday ? 'Logged today' : 'Tap to weigh in'}">
    <div class="card-h"><span class="eyebrow">Body weight</span><span class="cap">${loggedToday ? (past ? 'that day' : 'today') : lw ? (past ? esc(fmtDate(lw.d)) : relDay(lw.d)) : 'tap to add'}</span></div>
    <div class="big">${lw ? bw(lw.w) : '—'}<span class="unit">${U()}</span></div>
    <div class="cap num ell">${[a7 && (!lw || bw(a7) !== bw(lw.w)) ? 'Avg ' + bw(a7) : '', since == null ? '' : bw(since, true) + ' since ' + (fw ? esc(fmtDate(fw.d).replace(/^\d+\s/, '')) : 'start')].filter(Boolean).join(' · ') || 'Weigh in to see your trend'}</div>
    ${(() => { const v = recent.slice(-30).map(e => e.w); if (v.length < 2) return ''; const mx = Math.max(...v), mn = Math.min(...v); // tiny trend line, no axes (review 2)
      return `<svg class="bw-spark" viewBox="0 0 200 34" preserveAspectRatio="none" aria-hidden="true"><path d="${v.map((y, i) => (i ? 'L' : 'M') + (i / (v.length - 1) * 200).toFixed(1) + ' ' + (4 + (1 - (y - mn) / ((mx - mn) || 1)) * 26).toFixed(1)).join(' ')}" fill="none" stroke="var(--accent)" stroke-width="2" vector-effect="non-scaling-stroke" stroke-linejoin="round"/></svg>`; })()}
  </button><button class="tl grp-b" data-a="steps" data-k="${t}" aria-label="Steps ${n0(steps)} of ${n0(goal)}. Tap to ${steps ? 'edit' : 'add'}">
    <span class="eyebrow">Steps</span>
    <div class="ring sm"><svg viewBox="0 0 84 84"><circle cx="42" cy="42" r="36" fill="none" stroke="var(--raised)" stroke-width="9"/>${frac > 0 ? `<circle class="${frac >= 1 ? 'ring-done' : ''}" cx="42" cy="42" r="36" fill="none" stroke="${frac >= 1 ? 'var(--pos)' : 'var(--text)'}" stroke-width="9" stroke-linecap="round" stroke-dasharray="${(2 * Math.PI * 36 * frac).toFixed(1)} 999"/>` : ''}</svg><div class="c">${Math.round(frac * 100)}%</div></div>
    <b class="num st-n">${n0(steps)}</b><span class="cap">of ${n0(goal)}</span>
  </button>
  </div>
  ${past ? '' : (() => { const lsHTML = (() => { const tw = Object.values(S.workouts).filter(w => w.date === T && !w.skipped && !w.checkin).sort(sortW).pop(), lw2 = tw || Object.values(S.workouts).filter(w => !w.skipped && !w.checkin && w.date < T).sort(sortW).pop(); if (!lw2) return '';
    // Last session as one row (review 2): tap for the recap. Editing it lives on that day (tap its mark in the week).
    const sp = wSplit(lw2), sets = lw2.ex.reduce((a, e) => a + e.sets.filter(x => x.done !== false && x.t !== 'warm').length, 0);
    return `<div class="last-row lr-in"><button class="lr-main" data-a="recap" data-id="${lw2.id}" aria-label="Open the recap"><div class="grow"><div class="cap">${tw ? 'Today’s session' : 'Last session · ' + relDay(lw2.date)}</div><div class="lr-n ell">${esc(lw2.splitName)}</div><div class="cap num ell">${[plural(lw2.ex.length, 'lift'), n0(wVol(lw2)) + ' ' + U(), lw2.end && lw2.start && lw2.end - lw2.start >= 6e4 ? fmtDur(lw2.end - lw2.start) : plural(sets, 'set')].join(' · ')}</div></div>${I.right}</button><button class="icon-btn lr-more" data-a="lastMenu" data-id="${lw2.id}" aria-label="More for this workout">${I.more || '⋯'}</button></div>`; })();
    const rpt = reportRow(), ago = agoRows();
    if (!lsHTML && !prs.length && !rpt && !ago) return '';
    return `<div class="card recent-card"><div class="card-h"><span class="eyebrow">Recently</span>${prs.length ? '<button class="mh32 cap" data-a="prog" data-k="strength">All PRs</button>' : ''}</div>${lsHTML}${rpt}${prs.slice(0, 2).map(prRow).join('')}${ago}</div>`; })()}
  ${past ? '' : newYearCards() + goalsCard()}
  ${past && prs.length ? `<div class="card"><div class="card-h"><span class="eyebrow">PRs that day</span><button class="mh32 cap" data-a="prog" data-k="strength">All PRs</button></div>${prs.map(prRow).join('')}</div>` : ''}
</div>`;
}
// Rest week (23 Oct): sick or away, the weekly streak holds. Apple added Pause Rings and Duolingo has streak freezes for the same reason.
// Offered from Friday, only once a streak exists and this week has no workout yet; a rest week neither adds to nor breaks the streak.
function restWeekLine(ws, done) {
  if (isDeload(today())) return `<div class="row between mt2 cap rest-line"><span>Deload week. Light sessions won’t change your numbers.</span><button class="link" data-a="deload">Undo</button></div>`;
  const on = (S.profile.restWeeks || []).includes(ws);
  if (on) return `<div class="row between mt2 cap rest-line"><span>Rest week. Your streak is safe.</span><button class="link" data-a="restWeek" data-k="${ws}">Undo</button></div>`;
  if (done || daysBetween(ws, today()) < 4 || !ix().ws.some(w => !w.skipped && mondayOf(w.date) === addDays(ws, -7))) return '';
  if (GAME_ON && !game().tokens) return `<div class="mt2 cap rest-line">No rest weeks banked. You get one for every 4 full weeks.</div>`;
  return `<div class="row between mt2 cap rest-line"><span>Sick or away this week?</span><button class="link" data-a="restWeek" data-k="${ws}">Take a rest week</button></div>`;
}
function ratePerMonth() {
  const l = weightList(); if (l.length < 2) return null;
  const a = l[0], b = l[l.length - 1]; const d = daysBetween(a.d, b.d); if (d < 14) return null;
  return (b.w - a.w) / d * 30.44;
}
function streakInfo() {
  const ws = ix().ws.filter(w => !w.skipped), weeks = new Set(ws.map(w => mondayOf(w.date))), rest = new Set(S.profile.restWeeks || []);
  let k = 0, m = mondayOf(today());
  if (!weeks.has(m)) m = addDays(m, -7);
  while (weeks.has(m) || rest.has(m)) { if (weeks.has(m)) k++; m = addDays(m, -7); }
  return { k, n: ws.length, weeks, rest };
}
function streakText() {
  const { k, n } = streakInfo(); if (!n) return 'No workouts yet';
  return k ? `${k}-week streak` : 'Train this week to start a streak';
}
// ---------- Streak card and training calendar (Job, 10 Dec, from a running app's You page) ----------
const DB_IC = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M6.5 7v10M17.5 7v10M3.5 9.5v5M20.5 9.5v5M6.5 12h11"/></svg>';
function calDays() { const m = {}; for (const w of ix().ws) if (!w.skipped && !m[w.date]) m[w.date] = w.id; return m; } // shortcut: first workout of the day opens; fine until people log two a day often
function calMonth(ym) { // weeks Mon-Sun covering the month
  const first = ym + '-01', last = addDays(ymOf(addDays(first, 31)) + '-01', -1), out = [];
  for (let m = mondayOf(first); m <= last; m = addDays(m, 7)) out.push(Array.from({ length: 7 }, (_, i) => addDays(m, i)));
  return out;
}
function streakCard() {
  const { k, n } = streakInfo(), days = calDays(), ym = ymOf(today()), t = today();
  const dots = calMonth(ym).map(wk => wk.map(d => `<i class="${d.slice(0, 7) !== ym ? 'x' : days[d] ? 'on' : d === t ? 'now' : d > t ? 'fut' : ''}"></i>`).join('')).join('');
  return `<button class="card st-card" data-a="cal" aria-label="Streak ${k} weeks. Open your training calendar"><div class="row between"><span class="eyebrow">Streak</span><span class="cap">Calendar ${I.right}</span></div>
  <div class="st-row"><div class="st-n"><b class="num">${k}</b><span>${k ? (k === 1 ? 'week' : 'weeks') + ' in a row' : 'Train this week to start one'}</span></div><div class="cal-mini">${['M', 'T', 'W', 'T', 'F', 'S', 'S'].map(d => `<em>${d}</em>`).join('')}${dots}</div></div>
  ${n ? '' : '<div class="cap">Log a workout and it shows up here.</div>'}</button>`;
}
function calHTML(ym) {
  const { k, weeks, rest } = streakInfo(), days = calDays(), t = today(), now = ymOf(t);
  const nMonth = Object.keys(days).filter(d => d.slice(0, 7) === ym).length, firstEver = Object.keys(days).sort()[0] || t;
  const prev = ymOf(addDays(ym + '-01', -1)), next = ymOf(addDays(ym + '-01', 31));
  const cells = calMonth(ym).map(wk => {
    const m = wk[0], on = weeks.has(m), rs = rest.has(m), cur = m === mondayOf(t), prevOn = weeks.has(addDays(m, -7)) || rest.has(addDays(m, -7));
    return wk.map(d => { const id = days[d], out = d.slice(0, 7) !== ym, n = +d.slice(8);
      if (out) return `<span class="cd x">${n}</span>`;
      if (id) return `<button class="cd on" data-a="calDay" data-id="${id}" aria-label="${esc(fmtDate(d, { wd: true }))}, trained">${DB_IC}</button>`;
      return `<span class="cd${d === t ? ' now' : d > t ? ' fut' : ''}">${n}</span>`; }).join('')
      + `<span class="cw${on || rs ? ' on' : ''}${(on || rs) && prevOn ? ' join' : ''}${cur ? ' cur' : ''}" aria-label="${on ? 'Streak week' : rs ? 'Rest week' : 'No workout this week'}">${cur && on ? `<b class="num">${k}</b>` : on ? I.check || '' : rs ? 'R' : ''}</span>`;
  }).join('');
  return `<div class="cal"><div class="row between"><h2>${esc(monthName(ym))}</h2><div class="row g2"><button class="btn sm icon" data-a="calM" data-k="${prev}" aria-label="Previous month" ${prev < ymOf(firstEver) ? 'disabled' : ''}>${I.left}</button><button class="btn sm icon" data-a="calM" data-k="${next}" aria-label="Next month" ${ym >= now ? 'disabled' : ''}>${I.right}</button></div></div>
  <div class="kpis cal-k"><div class="kpi"><b class="num">${plural(k, 'week')}</b><span>your streak</span></div><div class="kpi"><b class="num">${nMonth}</b><span>${nMonth === 1 ? 'day' : 'days'} trained</span></div></div>
  <div class="cal-g">${['M', 'T', 'W', 'T', 'F', 'S', 'S'].map(d => `<span class="ch">${d}</span>`).join('')}<span class="ch"></span>${cells}</div></div>`;
}
function prRow(p) {
  return `<button class="li" data-a="openEx" data-name="${esc(p.ex)}"><div class="grow"><div class="t">${esc(p.ex)}</div><div class="s">${esc(fmtDate(p.date, { wd: true }))} · ${p.types.map(t => esc(t)).join(', ')}</div></div><span class="fw6 num">${setStr(p.set)}</span><span class="pill pr">PR</span></button>`;
}

// ---------- Splits ----------
// The muscle groups a split hits most, as small labels.
function splitMuscles(sp, n = 3) {
  const c = {}; for (const e of sp.ex) { const m = exInfo(e.name).muscle; if (m !== 'Other') c[m] = (c[m] || 0) + (e.sets || 1); }
  const top = Object.keys(c).sort((a, b) => c[b] - c[a]).slice(0, n);
  return top.length ? `<div class="mt1 cap ell">${top.map(esc).join(' · ')}</div>` : ''; // one plain line, no pills (review 2)
}
function viewSplits() {
  const rk = sp => { const i = S.rotation.indexOf(sp.id); return i < 0 ? 1e3 : i; };
  const act = S.splits.filter(s => !s.archived).map((s, i) => [s, i]).sort((a, b) => rk(a[0]) - rk(b[0]) || a[1] - b[1]).map(x => x[0]), arc = S.splits.filter(s => s.archived);
  const nx = nextSplit();
  const card = sp => {
    const l = lastOfSplit(sp);
    return `<div class="swipe"><button class="swipe-del" data-a="spDelete" data-id="${sp.id}" tabindex="-1">Delete</button><button class="card split" data-a="openSplit" data-id="${sp.id}" style="--split:${sp.color}"><span class="tag" style="background:${sp.color}"></span><div class="grow"><div class="g2 row"><h3>${esc(sp.name)}</h3>${nx && nx.id === sp.id ? '<span class="pill">Next up</span>' : ''}</div><div class="mt1 cap">${plural(sp.ex.length, 'exercise')} · ${l ? relDay(l.date) : 'not done yet'}</div>${splitMuscles(sp)}</div>${I.right}</button></div>`;
  };
  return `<div class="stack">
  <button class="back" data-a="tab" data-k="today" aria-label="Back to Today">${I.left}</button>
  <div class="top pt0"><div><div class="eyebrow">Training</div><h1>Splits</h1></div><button class="btn sm" data-a="newSplit">New split</button></div>
  <button class="tl card tight row between" data-a="rotation"><div><div class="eyebrow">Rotation</div><div class="mt1 fw6">${esc(S.rotation.map(splitById).filter(Boolean).map(s => s.name).join(' → ') || 'Not set')}</div><div class="mt1 cap">Next up is the split after your last one.</div></div><span class="cap">Edit</span></button>
  ${act.map(card).join('')}
  ${arc.length ? `<details><summary class="link">Archived (${arc.length})</summary><div class="mt2 stack">${arc.map(card).join('')}</div></details>` : ''}
</div>`;
}
const targetStr = e => `${plural(e.sets, 'set')} × ${e.repMin}${plural(e.repMax !== e.repMin ? '–' + e.repMax : '', 'rep')}`;
function viewSplit({ id }) {
  const sp = splitById(id); if (!sp) return backBtn();
  const l = lastOfSplit(sp);
  return `<div class="stack">${backBtn('Splits')}
  <div class="pt0 top"><div class="grow"><div class="eyebrow" style="color:${sp.color}">Split</div><h1>${esc(sp.name)}</h1><div class="mt2 cap">${plural(sp.ex.length, 'exercise')} · ${l ? 'last done ' + fmtDate(l.date, { wd: true }) : 'not done yet'}</div></div></div>
  <div class="row">${A && A.splitId === sp.id ? `<button class="btn primary grow" data-a="resume">Resume ${esc(sp.name)}</button>` : `<button class="btn primary grow" data-a="startSplit" data-id="${sp.id}" ${A ? 'disabled' : ''}>${A ? 'Workout in progress' : 'Start ' + esc(sp.name)}</button>`}<button class="btn" data-a="editSplit" data-id="${sp.id}">Edit</button></div>
  <div class="card"><div class="list">${sp.ex.map(e => { const ls = lastSession(e.name); return `<button class="li" data-a="openEx" data-name="${esc(e.name)}"><div class="grow"><div class="t">${esc(e.name)}</div><div class="s">${targetStr(e)}</div><div class="mt1 s num">Last time: ${ls ? ls.sets.map(setStr).join(', ') + ' · ' + relDay(ls.date) : '—'}</div>${e.note ? `<div class="it s">${esc(e.note)}</div>` : ''}</div>${I.right}</button>`; }).join('') || '<div class="empty">No exercises yet. Tap Edit to add some.</div>'}</div></div>
<button class="btn block" data-a="spShare" data-id="${sp.id}">Share this split</button>
<button class="btn block danger-fill" data-a="spDelete" data-id="${sp.id}">Delete split</button>
</div>`;
}
function viewSplitEdit({ id }) {
  const sp = splitById(id); if (!sp) return backBtn();
  return `<div class="stack">${backBtn('Split')}<div class="top pt0"><div><div class="eyebrow">Split</div><h1>Edit split</h1></div><button class="btn sm primary" data-a="back">Done</button></div>
  <div class="field"><label for="sp-name">Name</label><input class="input" id="sp-name" data-in="spName" data-id="${sp.id}" value="${esc(sp.name)}" maxlength="30"></div>
  <div class="field"><span class="lbl">Colour</span><div class="chips">${PALETTE.map(c => `<button class="chip ${sp.color === c ? 'on' : ''}" data-a="spColor" data-id="${sp.id}" data-c="${c}" aria-label="Colour ${c}"><span style="width:14px;height:14px;border-radius:50%;background:${c};display:inline-block"></span></button>`).join('')}</div></div>
  <h2>Exercises</h2>
  <div class="stack dsort" data-sort="split" data-id="${sp.id}">${sp.ex.map((e, i) => `<div class="g2 card tight stack" data-dragitem>
    <div class="row"><button class="drag-h" data-drag aria-label="Drag to move ${esc(e.name)}">${I.grip}</button><div class="f17 grow ex-name">${esc(e.name)}</div>
      <button class="icon-btn" data-a="spRemove" data-id="${sp.id}" data-i="${i}" aria-label="Remove ${esc(e.name)}">${I.x}</button></div>
    <div class="g2 row wrap">
      <label class="g2 row cap">Sets <input class="input sm num" style="width:52px" inputmode="numeric" id="se-${i}-sets" data-in="spEx" data-id="${sp.id}" data-i="${i}" data-f="sets" value="${e.sets}"></label>
      <label class="g2 row cap">Reps <input class="input sm num" style="width:48px" inputmode="numeric" id="se-${i}-min" data-in="spEx" data-id="${sp.id}" data-i="${i}" data-f="repMin" value="${e.repMin}">–<input class="input sm num" style="width:48px" inputmode="numeric" id="se-${i}-max" data-in="spEx" data-id="${sp.id}" data-i="${i}" data-f="repMax" value="${e.repMax}"></label>
    </div>
    <input class="input sm" placeholder="Note: seat height, grip, cue" id="se-${i}-note" data-in="spEx" data-id="${sp.id}" data-i="${i}" data-f="note" value="${esc(e.note || '')}">
  </div>`).join('')}</div>
  <button class="btn block" data-a="spAdd" data-id="${sp.id}">Add exercise</button>
  <div class="row"><button class="btn grow" data-a="spDup" data-id="${sp.id}">Duplicate</button><button class="btn grow" data-a="spArchive" data-id="${sp.id}">${sp.archived ? 'Unarchive' : 'Archive'}</button></div>
  <button class="btn block danger-fill" data-a="spDelete" data-id="${sp.id}">Delete split</button>
</div>`;
}

// ---------- Progress ----------
function viewProgress() {
  const segs = [['body', 'Body'], ['strength', 'Strength'], ['volume', 'Volume'], ['insights', 'Insights'], ['history', 'History']];
  const inner = ({ body: progBody, strength: progStrength, volume: progVolume, insights: progInsights, history: progHistory })[NAV.prog]();
  const p = S.profile, lw = latestWeight();
  return `<div class="stack me-pg">${isGuest() ? `<button class="card gs-card" data-a="guestSave"><span class="grow"><b>Your log is only on this phone</b><span class="cap">Make a free account to back it up and add friends</span></span>${I.right}</button>` : ''}
  <div class="stack g2">${(HOSTED && !isGuest()) || DEMO ? meCard() : `<div class="card"><div class="kpis"><div class="kpi"><b>${p.heightCm ? p.heightCm + ' cm' : '—'}</b><span>height</span></div><div class="kpi"><b>${lw ? bw(lw.w) + ' ' + U() : '—'}</b><span>current</span></div><div class="kpi"><b>${plural(ix().ws.filter(w => !w.skipped).length, 'workout')}</b><span>logged</span></div></div></div>`}
  ${GAME_ON ? `<div class="sgrp card">${gameRow()}</div>` : ''}</div>
  ${streakCard()}
  <div class="row between pg-h"><h2>Progress</h2><button class="btn sm" data-a="compare">Compare</button></div>
  <div class="seg" role="tablist">${segs.map(([k, l]) => `<button role="tab" class="${NAV.prog === k ? 'on' : ''}" aria-selected="${NAV.prog === k}" data-a="prog" data-k="${k}">${l}</button>`).join('')}</div>${inner}</div>`;
}
function progBody() {
  const ranges = { '1M': 31, '3M': 92, '6M': 183, 'YTD': daysBetween(today().slice(0, 4) + '-01-01', today()), 'All': 1e5 };
  const lim = ranges[NAV.range] || 183;
  const all = weightList(), list = all.filter(e => daysBetween(e.d, today()) <= lim);
  const trend = trendSeries(all).filter(p => (Date.now() - p.x) / DAY <= lim + 1);
  const p = S.profile, lw = latestWeight(), fw = firstWeight();
  const bmi = w => p.heightCm ? (w / ((p.heightCm / 100) ** 2)).toFixed(1) : '—';
  const st = steps30();
  return `<div class="card"><div class="card-h"><span class="eyebrow">Body weight</span><span class="cap">${U()}</span></div>
    <div class="mb3 seg rng">${Object.keys(ranges).map(k => `<button class="${NAV.range === k ? 'on' : ''}" data-a="range" data-k="${k}">${k}</button>`).join('')}</div>
    ${lineChart({ series: [{ pts: list.map(e => ({ x: ts(e.d), y: e.w, hollow: e.src === 'estimated' })), color: 'var(--text2)', dots: true, dotsOnly: list.length > 1, noArea: true, noEnd: true }, { pts: trend, color: 'var(--accent)', width: 2.6 }], h: 190, yfmt: v => bw(v) })}
    <div class="mt2 legend"><span><i style="background:var(--accent)"></i>Trend</span><span><i style="background:var(--text2);width:6px;height:6px;border-radius:50%"></i>Logged</span><span><i style="background:transparent;border:1.5px solid var(--text2);width:7px;height:7px;border-radius:50%"></i>Estimated</span></div>
  </div>
  <div class="card"><div class="kpis"><div class="kpi"><b>${fw ? bw(fw.w) : '—'}</b><span>${fw ? esc(fmtDate(fw.d)) + (fw.src === 'estimated' ? ' (est.)' : '') : 'start'}</span></div><div class="kpi"><b>${lw ? bw(lw.w) : '—'}</b><span>now</span></div><div class="kpi"><b>${lw && fw ? bw(lw.w - fw.w, true) : '—'}</b><span>total change</span></div></div>
    <div class="mt3 cap">${p.heightCm && fw ? `BMI ${bmi(fw.w)} → ${lw ? bmi(lw.w) : '—'} · ` : ''}${(() => { const r = ratePerMonth(); return r == null ? '' : 'about ' + bw(Math.abs(r)) + ' ' + U() + (r < 0 ? ' down' : ' up') + ' per month'; })()}</div>
    <button class="link" data-a="weights">All weight entries</button></div>
  ${measCard()}
  <div class="card"><div class="card-h"><span class="eyebrow">Steps · last 30 days</span><button class="mh32 cap" data-a="steps">Add</button></div>
    ${st.any ? barChart({ bars: st.bars, line: st.avg, h: 140 }) + '<div class="mt2 legend"><span><i style="background:var(--text2)"></i>Daily</span><span><i style="background:var(--accent)"></i>7-day average</span></div>' : '<div class="empty">No steps logged yet. Tap Add, or set up the evening shortcut in Settings → Steps.</div>'}
  </div>`;
}
function steps30() {
  const t = today(), days = []; for (let i = 29; i >= 0; i--) days.push(addDays(t, -i));
  const vals = days.map(d => S.steps[d] || 0);
  const avg = vals.map((_, i) => { const w = vals.slice(Math.max(0, i - 6), i + 1).filter(v => v > 0); return w.length ? w.reduce((a, b) => a + b, 0) / w.length : null; });
  return { any: vals.some(v => v > 0), bars: days.map((d, i) => ({ v: vals[i], label: fmtDate(d), tip: fmtDate(d, { wd: true }) + ' · ' + n0(vals[i]) + ' steps', hi: d === t })), avg };
}
function viewWeights() {
  const l = weightList().reverse();
  return `<div class="stack">${backBtn('Me')}<div class="pt0 top"><div><div class="eyebrow">Me</div><h1>Weight log</h1></div><button class="btn sm" data-a="weighDate">Add entry</button></div>
  ${l.some(e => e.src === 'estimated') ? `<div class="card est-note"><b>${plural(l.filter(e => e.src === 'estimated').length, 'entry is an estimate', 'entries are estimates')}</b><span>They were filled in from your starting numbers, not weighed. They show as hollow points, are marked Estimated below, and never count toward badges. Tap one to replace it with a real weigh-in.</span></div>` : ''}
  <div class="card"><div class="list">${l.map(e => `<button class="li" data-a="weighDate" data-d="${e.d}"><div class="grow"><div class="t">${esc(fmtDate(e.d, { wd: true, y: true }))}</div><div class="s">${e.src === 'estimated' ? '<span class="est-tag">Estimated</span>' : e.src === 'import' ? 'Imported' : 'Logged'}</div></div><span class="fw6 num">${bw(e.w)} ${U()}</span>${I.right}</button>`).join('')}</div></div></div>`;
}
// Compare (Job, 20 Nov): you on any past date next to you now. Weight, measurements, each lift's top set, last 4 weeks of training.
function viewCompare(v) {
  const t = today(), w0 = ix().ws.length ? ix().ws[0].date : t;
  if (!v.d) v.d = [addDays(t, -91), w0].sort()[1];
  const d = v.d, h = ix().hist, U_ = U();
  const lastOn = (a, day) => { let r = null; for (const x of a) if (x.date <= day) r = x; return r; };
  const row = (n, a, b, fmt, unit) => `<tr><td>${n}</td><td class="r num sec">${a == null ? '—' : fmt(a)}</td><td class="r num">${b == null ? '—' : fmt(b)}</td><td class="r num">${a != null && b != null ? delta(b, a, fmt) : ''}</td></tr>`;
  const head = `<tr><th></th><th class="r">${esc(fmtDate(d))}</th><th class="r">Now</th><th class="r">Change</th></tr>`;
  const wt = weightOn(d), wn = latestWeight();
  const ms = Object.keys(S.meas || {}).sort(), mThen = lastOn(ms.map(x => ({ date: x })), d), mNow = ms[ms.length - 1];
  const mRows = MEAS.map(([k, n]) => { const a = mThen && S.meas[mThen.date][k], b = mNow && S.meas[mNow][k]; return a || b ? row(n + ' (cm)', a || null, b || null, x => trim(Math.round(x * 10) / 10)) : ''; }).join('');
  const lifts = exerciseGroups().map(g => { const n = g.names.find(x => sideOf(x) === 'R') || g.names[0], a = lastOn(h[n] || [], d), b = (h[n] || [])[(h[n] || []).length - 1];
    return a && b && a.top && b.top && b.date > d ? { b: g.b, a, z: b } : null; }).filter(Boolean);
  const win = day => ix().ws.filter(w => !w.skipped && w.date <= day && daysBetween(w.date, day) < 28);
  const wa = win(d), wb = win(t);
  return `<div class="stack">${backBtn('Me')}<div class="pt0 top"><div><div class="eyebrow">Me</div><h1>Compare</h1></div></div>
  <div class="card"><div class="field"><label for="cmp-d">You on</label><input class="input" type="date" id="cmp-d" data-in="cmpDate" value="${d}" max="${addDays(t, -1)}"></div>
    <div class="mt2 row g2 wrap">${[[30, '1 month'], [91, '3 months'], [182, '6 months'], [365, '1 year']].map(([k, l]) => `<button class="btn sm${daysBetween(d, t) === k ? ' on' : ''}" data-a="cmpAgo" data-k="${k}">${l} ago</button>`).join('')}</div></div>
  <div class="card"><div class="card-h"><span class="eyebrow">Body</span></div><table class="tbl">${head}${row('Weight (' + U_ + ')', wt ? wt.w : null, wn ? wn.w : null, x => bw(x))}${mRows}</table>
    ${wt && wt.d !== d ? `<div class="mt2 cap">Weight from your entry on ${esc(fmtDate(wt.d))}.</div>` : ''}</div>
  <div class="card"><div class="card-h"><span class="eyebrow">Lifts · top set</span><span class="cap">${plural(lifts.length, 'lift')}</span></div>
    ${lifts.length ? `<div class="list">${lifts.map(l => `<button class="li" data-a="openEx" data-name="${esc(l.b)}"><div class="grow"><div class="t">${esc(l.b)}</div><div class="s num">${setStr(l.a.top)} → ${setStr(l.z.top)}</div></div><span class="num">${delta(l.z.top.w, l.a.top.w, x => dw(x))}</span></button>`).join('')}</div>` : '<div class="empty">No lift you did on or before that date and again since. Pick an earlier date.</div>'}</div>
  <div class="card"><div class="card-h"><span class="eyebrow">Training · 4 weeks before</span></div><table class="tbl">${head}${row('Workouts', wa.length, wb.length, x => n0(x))}${row('Volume (' + U_ + ')', wa.reduce((s, w) => s + wVol(w), 0), wb.reduce((s, w) => s + wVol(w), 0), x => dvol(x))}</table></div>
</div>`;
}
function exerciseGroups() {
  const h = ix().hist, groups = {};
  for (const n of Object.keys(h)) { const b = baseName(n); (groups[b] || (groups[b] = [])).push(n); }
  return Object.entries(groups).map(([b, names]) => {
    const sessions = names.flatMap(n => h[n]);
    const last = sessions.reduce((a, s) => s.date > a ? s.date : a, '');
    return { b, names, n: Math.max(...names.map(n => h[n].length)), last };
  }).sort((a, b) => a.last < b.last ? 1 : a.last > b.last ? -1 : a.b.localeCompare(b.b));
}
// Weight and strength as % of where each started, week by week, so a cut that keeps strength is visible.
function cutData() {
  const ws = weightList(); if (ws.length < 2) return null;
  const h = ix().hist, base = {}, weeks = {};
  for (const [n, ss] of Object.entries(h)) {
    const v = ss.filter(x => x.e1 > 0); if (v.length < 3) continue;
    base[n] = Math.max(...v.slice(0, 2).map(x => x.e1));
    for (const x of v) { const m = mondayOf(x.date); (weeks[m] || (weeks[m] = {}))[n] = Math.max((weeks[m] || {})[n] || 0, x.e1); }
  }
  const med = a => { const b = a.slice().sort((x, y) => x - y), k = b.length >> 1; return b.length % 2 ? b[k] : (b[k - 1] + b[k]) / 2; };
  // strength: carry each lift's latest best forward so a week with only one split still reflects every lift
  const cur = {}, str = [];
  for (const m of Object.keys(weeks).sort()) { Object.assign(cur, weeks[m]); const r = Object.entries(cur).map(([n, v]) => v / base[n]); if (r.length >= 3) str.push({ x: ts(m), y: Math.round(med(r) * 1000) / 10 }); }
  const w0 = ws[0].w, wk = {};
  for (const e of ws) { const m = mondayOf(e.d); (wk[m] || (wk[m] = [])).push(e.w); }
  const wt = Object.keys(wk).sort().map(m => ({ x: ts(m), y: Math.round(wk[m].reduce((a, b) => a + b, 0) / wk[m].length / w0 * 1000) / 10 }));
  if (str.length < 2) return null;
  // Both lines start at 100% in the same week, so "% of where you started" is literally true for each.
  let i0 = 0; for (let i = 0; i < wt.length; i++) if (wt[i].x <= str[0].x) i0 = i;
  const wt2 = wt.slice(i0); if (wt2.length < 2) return null;
  const rb = (a, x0) => a.map((p, i) => ({ x: i === 0 ? x0 : p.x, y: Math.round(p.y / a[0].y * 1000) / 10 }));
  const S2 = rb(str, str[0].x), W2 = rb(wt2, str[0].x);
  return { str: S2, wt: W2, sNow: S2[S2.length - 1].y, wNow: W2[W2.length - 1].y, w0, from: ymd(new Date(str[0].x)) };
}
function cutCard() {
  const c = cutData(); if (!c) return '';
  const ds = c.sNow - 100, dwt = c.wNow - 100;
  return `<div class="card"><div class="card-h"><span class="eyebrow">Weight vs strength ${infoBtn('strength')}</span><span class="cap">since ${esc(fmtDate(c.from))} = 100%</span></div>
    <div class="mb3 kpis"><div class="kpi"><b class="${dwt < 0 ? '' : ''}">${dwt > 0 ? '+' : ''}${dwt.toFixed(1)}%</b><span>body weight</span></div><div class="kpi"><b class="${ds >= -1 ? 'c-pos' : 'c-neg'}">${ds > 0 ? '+' : ''}${ds.toFixed(1)}%</b><span>strength</span></div></div>
    ${lineChart({ series: [{ pts: c.wt, color: 'var(--text2)', noArea: true }, { pts: c.str, color: 'var(--accent)', width: 2.6, noArea: true }], h: 180, yfmt: v => Math.round(v) + '%', art: true })}
    <div class="mt2 legend"><span><i style="background:var(--accent)"></i>Strength (median e1RM)</span><span><i style="background:var(--text2)"></i>Body weight</span></div>
    <div class="mt3 cap">${ds >= -1 ? `Since ${esc(fmtDate(c.from))} you've ${dwt <= 0 ? 'lost' : 'gained'} ${Math.abs(dwt).toFixed(0)}% body weight and kept your strength${ds > 1 ? `, even gaining ${ds.toFixed(0)}%` : ''}. The cut is taking fat, not muscle.` : `Strength is down ${Math.abs(ds).toFixed(0)}% while weight is down ${Math.abs(dwt).toFixed(0)}%. Check sleep and recovery, and keep lifting heavy.`}</div></div>`;
}
function progStrength() {
  const prs = ix().prs.slice(-10).reverse();
  const groups = exerciseGroups();
  return `${cutCard()}<div class="card"><div class="card-h"><span class="eyebrow">PR wall ${infoBtn('pr')}</span><span class="cap">${plural(ix().prs.length, 'PR')}${ix().ws.length ? ' since ' + esc(fmtDate(ix().ws[0].date)) : ''}</span></div>${prs.map(prRow).join('') || '<div class="empty">PRs appear here as you beat your bests.</div>'}</div>
  <div class="card"><div class="card-h"><span class="eyebrow">Exercises</span><span class="cap">best e1RM ${infoBtn('e1rm')}</span></div><div class="list">${groups.map(g => {
    const n = g.names.find(x => sideOf(x) === 'R') || g.names[0];
    const h = ix().hist[n]; const cur = ix().best[n] ? ix().best[n].e1 : 0;
    const old = h.filter(s => daysBetween(s.date, today()) >= 28 && s.e1 > 0).map(s => s.e1);
    const prev = old.length ? Math.max(...old) : null;
    return `<button class="li" data-a="openEx" data-name="${esc(g.names[0])}"><div class="grow"><div class="t">${esc(g.b)}${g.names.length > 1 ? ' <span class="cap">L / R</span>' : ''}</div><div class="s">${plural(g.n, 'session')} · last ${relDay(g.last)}</div></div><div class="tr"><div class="fw6 num">${e1f(cur)}</div><div class="cap">${prev && cur ? delta(cur, prev, v => e1f(v)) + ' vs 4 wk' : ''}</div></div>${I.right}</button>`;
  }).join('')}</div></div>`;
}
function weekKey(d) { return mondayOf(d); }
function progVolume() {
  const t = today(), m0 = mondayOf(t);
  const weeks = []; for (let i = 11; i >= 0; i--) weeks.push(addDays(m0, -7 * i));
  const vol = {}, setsBy = {};
  for (const w of ix().ws) {
    if (w.skipped) continue; const k = weekKey(w.date); vol[k] = (vol[k] || 0) + wVol(w);
    for (const e of w.ex) { const mu = exInfo(e.name).muscle; const n = e.sets.filter(s => s.t !== 'warm').length * (sideOf(e.name) ? 0.5 : 1); const o = setsBy[k] || (setsBy[k] = {}); o[mu] = (o[mu] || 0) + n; }
  }
  const conv = v => U() === 'lb' ? v * LB : v;
  const bars = weeks.map(k => ({ v: conv(vol[k] || 0), label: fmtDate(k).replace(/ \w+$/, m => ''), tip: 'Week of ' + fmtDate(k) + ' · ' + n0(conv(vol[k] || 0)) + ' ' + U(), hi: k === m0 }));
  bars.forEach((b, i) => { b.label = i % 3 === 0 || i === bars.length - 1 ? fmtDate(weeks[i]) : ''; });
  const cur = setsBy[m0] || {}, prev4 = {};
  for (let i = 1; i <= 4; i++) { const o = setsBy[addDays(m0, -7 * i)] || {}; for (const [k, v] of Object.entries(o)) prev4[k] = (prev4[k] || 0) + v / 4; }
  const musc = MUSCLES.filter(m => (cur[m] || 0) + (prev4[m] || 0) > 0);
  const mx = Math.max(1, ...musc.map(m => Math.max(cur[m] || 0, prev4[m] || 0)));
  const zero = ['Chest', 'Back', 'Shoulders', 'Quads', 'Hamstrings'].filter(m => !(cur[m] > 0));
  const vals = musc.map(m => cur[m] || 0).filter(v => v > 0);
  let note = '';
  if (vals.length >= 2) {
    const hi = musc.reduce((a, m) => (cur[m] || 0) > (cur[a] || 0) ? m : a, musc[0]);
    note = `This week: ${esc(hi)} leads with ${plural(trim(cur[hi]), 'set')}.` + (zero.length ? ` No sets yet for ${esc(zero.join(', '))}.` : '');
  }
  return `<div class="card"><div class="card-h"><span class="eyebrow">Weekly volume</span><span class="cap">${U()} lifted, last 12 weeks</span></div>${barChart({ bars, h: 160, yfmt: v => v >= 1000 ? trim(v / 1000) + 'k' : n0(v) })}</div>
  <div class="card"><div class="card-h"><span class="eyebrow">Sets per muscle ${infoBtn('muscle')}</span><span class="cap">this week · <span style="color:var(--muted)">▮</span> 4-week avg</span></div>
    <div class="g2 stack">${musc.map(m => `<div class="hbar"><span class="sec">${m}</span><div class="rel b"><i style="width:${(cur[m] || 0) / mx * 100}%;background:var(--text)"></i><span style="position:absolute;top:-2px;bottom:-2px;width:2px;background:var(--muted);left:${(prev4[m] || 0) / mx * 100}%"></span></div><span class="tr num">${trim(cur[m] || 0)}</span></div>`).join('') || '<div class="empty">No sets this week yet.</div>'}</div>
    ${note ? `<div class="mt3 note">${note}</div>` : ''}
    <div class="mt3 cap">Left and right sides of one exercise count as half a set each.</div></div>`;
}
// ---------- insights (Nov 2026, Job: "whatever Hevy and the others have, but better") ----------
// Everything here describes what happened; nothing tells you to change weight or reps (Job's rule).
const IRANGES = { '4W': 28, '3M': 91, '6M': 182, '1Y': 365, 'All': 0 };
const MU_SLUG = { Chest: ['chest'], Back: ['upper-back'], Traps: ['trapezius'], 'Lower back': ['lower-back'], 'Full body': ['chest', 'deltoids', 'upper-back', 'abs', 'quadriceps', 'gluteal', 'hamstring'], Shoulders: ['deltoids'], Biceps: ['biceps'], Triceps: ['triceps'], Forearms: ['forearm'], Abs: ['abs', 'obliques'], Quads: ['quadriceps'], Hamstrings: ['hamstring'], Glutes: ['gluteal'], Adductors: ['adductors'], Calves: ['calves'] };
const MU_GROUP = { Chest: 'Push', Shoulders: 'Push', Triceps: 'Push', Back: 'Pull', Traps: 'Pull', 'Lower back': 'Core', Biceps: 'Pull', Forearms: 'Pull', Quads: 'Legs', Hamstrings: 'Legs', Glutes: 'Legs', Adductors: 'Legs', Calves: 'Legs', Abs: 'Core' };
function insWindow(from, to) { // workouts and totals from `from` (inclusive) to `to` (exclusive)
  const ws = ix().ws.filter(w => !w.skipped && w.date >= from && w.date < to);
  const mus = {}, mins = []; let sets = 0, vol = 0;
  const prs = ix().prs.filter(p => p.date >= from && p.date < to).length;
  for (const w of ws) {
    vol += wVol(w); if (w.start && w.end && w.end > w.start) mins.push((w.end - w.start) / 60000);
    for (const e of w.ex) { const n = e.sets.filter(s => s.t !== 'warm' && validSet(s)).length * (sideOf(e.name) ? 0.5 : 1); sets += n; const m = exInfo(e.name).muscle; mus[m] = (mus[m] || 0) + n; }
  }
  return { ws, sets, vol, prs, mus, mins: mins.filter(m => m > 5 && m < 300) };
}
function progInsights() {
  howtoFor(''); // loads the body map outlines once
  const all = ix().ws.filter(w => !w.skipped); if (!all.length) return '<div class="card"><div class="empty">Insights appear after your first workout.</div><button class="mt3 btn primary block" data-a="start">Start a workout</button></div>';
  const t = today(), end = addDays(t, 1), key = IRANGES[NAV.irange] != null ? NAV.irange : '3M', len = IRANGES[key] || Math.max(7, daysBetween(all[0].date, t) + 1);
  const from = addDays(end, -len), cur = insWindow(from, end), prev = IRANGES[key] ? (p => p.ws.length ? p : null)(insWindow(addDays(from, -len), from)) : null, wk = len / 7; // no earlier workouts: no comparison
  const avgMin = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : null;
  const r1 = v => trim(Math.round(v * 10) / 10);
  const dl = (a, b, f = v => trim(v)) => prev ? `<span class="cap">${delta(a, b, f) || ''}</span>` : '';
  const kpi = (v, l, d) => `<div class="kpi"><b>${v}</b><span>${l}</span>${d || ''}</div>`;
  const cm = avgMin(cur.mins), pm = prev && avgMin(prev.mins);
  const summary = `<div class="card"><div class="card-h"><span class="eyebrow">Overview</span><span class="cap">${prev ? 'vs the ' + len + ' days before' : IRANGES[key] ? 'last ' + len + ' days' : 'since ' + esc(fmtDate(all[0].date))}</span></div>
    <div class="kpis ins-k">${kpi(cur.ws.length, 'workouts', dl(cur.ws.length, prev && prev.ws.length))}${kpi(r1(cur.ws.length / wk), 'per week', dl(cur.ws.length / wk, prev && prev.ws.length / wk, r1))}${kpi(n0(cur.sets), 'sets', dl(cur.sets, prev && prev.sets, n0))}
    ${kpi(dvol(cur.vol), U() + ' lifted', dl(cur.vol, prev && prev.vol, dvol))}${kpi(cm ? Math.round(cm) + ' min' : '—', 'per workout', cm && pm ? dl(cm, pm, v => Math.round(v) + ' min') : '')}${kpi(cur.prs, cur.prs === 1 ? 'PR' : 'PRs', dl(cur.prs, prev && prev.prs))}</div></div>`;
  // muscles: heat map + sets per week, with change vs the period before
  const ms = MUSCLES.filter(m => m !== 'Other' && ((cur.mus[m] || 0) + ((prev && prev.mus[m]) || 0)) > 0).sort((a, b) => (cur.mus[b] || 0) - (cur.mus[a] || 0));
  const mx = Math.max(1, ...ms.map(m => cur.mus[m] || 0)), slugHeat = {};
  for (const m of ms) for (const s of MU_SLUG[m] || []) slugHeat[s] = Math.max(slugHeat[s] || 0, (cur.mus[m] || 0) / mx);
  const fig = (parts, outline, vb) => `<svg class="bm" viewBox="${vb}" aria-hidden="true"><path class="bm-o" d="${outline}"/>${parts.map(p => { const v = slugHeat[p.s] || 0; return ['l', 'r'].map(sd => p[sd].map(d => `<path class="${v ? 'bm-h' : 'bm-n'}"${v ? ` style="fill-opacity:${(0.18 + v * 0.82).toFixed(2)}"` : ''} d="${d}"/>`).join('')).join(''); }).join('')}</svg>`;
  const heat = BODY ? `<div class="bm-row ins-bm">${fig(BODY.f, BODY.of, '0 0 724 1448')}${fig(BODY.b, BODY.ob, '724 0 724 1448')}</div>` : '';
  const muscles = `<div class="card"><div class="card-h"><span class="eyebrow">Muscles ${infoBtn('muscle')}</span><span class="cap">sets per week</span></div>${heat}
    <div class="g2 stack mt3 ins-mu">${ms.map(m => { const c = (cur.mus[m] || 0) / wk, p = prev ? (prev.mus[m] || 0) / wk : null; return `<div class="hbar"><span class="sec">${m}</span><div class="rel b"><i style="width:${(cur.mus[m] || 0) / mx * 100}%;background:var(--accent)"></i></div><span class="tr num">${r1(c)}${p != null ? ' ' + delta(c, p, r1) : ''}</span></div>`; }).join('') || '<div class="empty">No sets in this range.</div>'}</div>
    <div class="mt3 cap">Brighter means more sets. Left and right sides count as half a set each.</div></div>`;
  // balance: push / pull / legs / core share of sets
  const g = {}; let gt = 0; for (const m of ms) { const k = MU_GROUP[m]; if (k) { g[k] = (g[k] || 0) + (cur.mus[m] || 0); gt += cur.mus[m] || 0; } }
  const GC = { Push: 'var(--accent)', Pull: 'var(--blue)', Legs: 'var(--green)', Core: 'var(--yellow)' }, GK = ['Push', 'Pull', 'Legs', 'Core'].filter(k => g[k]);
  const pc = v => Math.round((v || 0) / gt * 100);
  const balance = gt ? `<div class="card"><div class="card-h"><span class="eyebrow">Balance</span><span class="cap">share of sets</span></div>
    <div class="ins-stack">${GK.map(k => `<i style="flex:${g[k]};background:${GC[k]}"></i>`).join('')}</div>
    <div class="mt2 legend">${GK.map(k => `<span><i style="background:${GC[k]}"></i>${k} ${pc(g[k])}%</span>`).join('')}</div>
    <div class="mt3 cap">${[['Upper body', (g.Push || 0) + (g.Pull || 0)], ['legs', g.Legs], ['core', g.Core]].filter(([, v]) => v).map(([k, v]) => k + ' ' + pc(v) + '%').join(' · ')}</div></div>` : '';
  // strength: best e1RM in range vs where each lift stood when the range began, for the lifts done most
  const lw = latestWeight(), h = ix().hist;
  const lifts = Object.keys(h).map(n => { const ss = h[n].filter(s => s.e1 > 0), inR = ss.filter(s => s.date >= from); if (inR.length < 2) return null; const before = ss.filter(s => s.date < from), start = before.length ? before[before.length - 1].e1 : inR[0].e1, best = Math.max(...inR.map(s => s.e1)); return { n, best, k: inR.length, pct: (best - start) / start * 100 }; }).filter(Boolean).sort((a, b) => b.k - a.k).slice(0, 8);
  const strength = lifts.length ? `<div class="card"><div class="card-h"><span class="eyebrow">Strength ${infoBtn('e1rm')}</span><span class="cap">best e1RM · change</span></div><div class="list">${lifts.map(l => `<button class="li" data-a="openEx" data-name="${esc(l.n)}"><div class="grow"><div class="t">${esc(l.n)}</div><div class="s">${plural(l.k, 'session')}${lw ? ' · ' + trim(Math.round(l.best / lw.w * 100) / 100) + '× body weight' : ''}</div></div><div class="tr"><div class="fw6 num">${e1f(l.best)} ${U()}</div><div class="cap"><span class="${l.pct > 0.5 ? 'pos' : l.pct < -0.5 ? 'neg' : 'neu'}">${l.pct > 0 ? '+' : ''}${r1(l.pct)}%</span></div></div>${I.right}</button>`).join('')}</div></div>` : '';
  // workout length per week
  const m0 = mondayOf(t), nW = Math.min(12, Math.max(4, Math.ceil(len / 7))), weeks = []; for (let i = nW - 1; i >= 0; i--) weeks.push(addDays(m0, -7 * i));
  const pool = cur.ws.concat(prev ? prev.ws : []);
  const lenBars = weeks.map((k, i) => { const xs = pool.filter(w => mondayOf(w.date) === k && w.start && w.end).map(w => (w.end - w.start) / 60000).filter(m => m > 5 && m < 300); const v = xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0; return { v, label: i % 3 === 0 || i === weeks.length - 1 ? fmtDate(k) : '', tip: 'Week of ' + fmtDate(k) + (v ? ' · ' + Math.round(v) + ' min average' : ' · no workouts'), hi: k === m0 }; });
  const length = cur.mins.length ? `<div class="card"><div class="card-h"><span class="eyebrow">Workout length</span><span class="cap">average per week · minutes</span></div>${barChart({ bars: lenBars, h: 130, yfmt: v => Math.round(v) })}
    <div class="mt3 cap">Shortest ${Math.round(Math.min(...cur.mins))} min · longest ${Math.round(Math.max(...cur.mins))} min</div></div>` : '';
  // when you train: days of the week and time of day
  const dow = [0, 0, 0, 0, 0, 0, 0], tod = { Morning: 0, Afternoon: 0, Evening: 0 };
  for (const w of cur.ws) { dow[(parseYmd(w.date).getDay() + 6) % 7]++; if (w.start) { const hr = new Date(w.start).getHours(); tod[hr < 12 ? 'Morning' : hr < 17 ? 'Afternoon' : 'Evening']++; } }
  const dmx = Math.max(1, ...dow), todT = tod.Morning + tod.Afternoon + tod.Evening;
  const when = `<div class="card"><div class="card-h"><span class="eyebrow">When you train</span><span class="cap">${plural(cur.ws.length, 'workout')}</span></div>
    <div class="ins-dow">${['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d, i) => `<div><b>${dow[i] || ''}</b><i style="height:${Math.round(dow[i] / dmx * 100)}%"></i><span>${d}</span></div>`).join('')}</div>
    ${todT ? `<div class="mt3 cap">${Object.entries(tod).filter(([, v]) => v).map(([k, v]) => `${k} ${Math.round(v / todT * 100)}%`).join(' · ')}</div>` : ''}</div>`;
  // Placeholder (Job, 12 Nov): the AI coach launches with the App Store release; nothing calls an AI yet.
  const coach = `<div class="card ins-coach"><div class="card-h"><span class="eyebrow">Coach</span><span class="ins-soon">Coming soon</span></div><p class="m0 sec">A coach that reads your training and talks it through with you: what changed this week, what’s working, and answers to your questions. Arrives with the official release.</p></div>`;
  return `<div class="seg rng">${Object.keys(IRANGES).map(k => `<button class="${key === k ? 'on' : ''}" data-a="irange" data-k="${k}">${k}</button>`).join('')}</div>${summary}${coach}${muscles}${balance}${strength}${length}${when}`;
}
function progHistory() {
  const ws = ix().ws.slice().reverse();
  let lastM = '', list = '';
  for (const w of ws) {
    const m = w.date.slice(0, 7);
    if (m !== lastM) { list += `${lastM ? '</div></div>' : ''}<div class="card"><div class="card-h"><span class="eyebrow">${MON[+m.slice(5) - 1]} ${m.slice(0, 4)}</span></div><div class="list">`; lastM = m; }
    const sp = wSplit(w);
    list += `<button class="li" data-a="openWk" data-id="${w.id}"><span class="tag" style="width:6px;height:32px;border-radius:3px;background:${sp ? sp.color : 'var(--muted)'};flex:none"></span><div class="grow"><div class="t">${esc(w.splitName || 'Workout')}${w.skipped ? ' <span class="c-neg pill">Skipped</span>' : ''}</div><div class="s">${esc(fmtDate(w.date, { wd: true }))}${w.skipped || w.checkin ? '' : ' · ' + w.ex.length + ' exercises · ' + wSets(w) + ' sets'}${w.end && w.start && !w.checkin ? ' · ' + fmtDur(w.end - w.start) : ''}</div></div><span class="num sec">${w.skipped || w.checkin ? '' : dvol(wVol(w))}</span>${I.right}</button>`;
  }
  if (lastM) list += '</div></div>';
  const rm = reportMonths();
  return `${badgesCard()}
  <div class="card"><div class="card-h"><span class="eyebrow">Monthly reports</span><span class="cap">tap to open and share</span></div><div class="list">${rm.slice(0, 6).map(m => `<button class="li" data-a="month" data-k="${m}"><div class="grow"><div class="t">${esc(monthName(m))}</div><div class="s">${plural(ix().ws.filter(w => !w.skipped && ymOf(w.date) === m).length, 'workout')}</div></div>${I.right}</button>`).join('')}</div></div>
  ${list || '<div class="card"><div class="empty">No workouts yet. Each one you finish lands here.</div><button class="mt3 btn primary block" data-a="start">Start a workout</button></div>'}`;
}

// ---------- exercise detail ----------
// How-to pictures (Job, 16 Oct): Everkinetic line drawings (CC BY-SA 4.0) in one style, recoloured by the theme, plus a
// body map that lights up the muscles worked. One-side lifts ("X (L)") use a one-arm/one-leg drawing when there is one.
let HOWTO = null, HOWTO_LOADING = false, BODY = null;
const HT_SVG = {};
function howtoFor(name) {
  if (!HOWTO && !HOWTO_LOADING && HOSTED) {
    HOWTO_LOADING = true;
    Promise.all([fetch('ex/index.json').then(r => r.ok ? r.json() : {}), fetch('ex/body.json').then(r => r.ok ? r.json() : null)])
      .then(([j, b]) => { HOWTO = j || {}; BODY = b; rerender(); }).catch(() => { HOWTO = {}; });
  }
  return HOWTO && HOWTO[baseName(name)];
}
// Front and back body outlines with worked muscles filled: p = main, q = helping. side 'L'/'R' lights one side only.
function bodyMapHTML(p, q, side) {
  if (!BODY) return '';
  const k = side === 'L' ? ['l'] : side === 'R' ? ['r'] : ['l', 'r'];
  const fig = (parts, outline, vb) => `<svg class="bm" viewBox="${vb}" aria-hidden="true"><path class="bm-o" d="${outline}"/>${parts.map(m => {
    const c = p.includes(m.s) ? 'bm-p' : q.includes(m.s) ? 'bm-q' : '';
    return ['l', 'r'].map(sd => m[sd].map(d => `<path class="${c && k.includes(sd) ? c : 'bm-n'}" d="${d}"/>`).join('')).join('');
  }).join('')}</svg>`;
  return `<div class="bm-row">${fig(BODY.f, BODY.of, '0 0 724 1448')}${fig(BODY.b, BODY.ob, '724 0 724 1448')}</div>`;
}
const MUSCLE_NAMES = { chest: 'Chest', abs: 'Abs', obliques: 'Obliques', biceps: 'Biceps', triceps: 'Triceps', deltoids: 'Shoulders', trapezius: 'Traps', 'upper-back': 'Upper back', 'lower-back': 'Lower back', forearm: 'Forearms', gluteal: 'Glutes', adductors: 'Inner thighs', quadriceps: 'Quads', hamstring: 'Hamstrings', calves: 'Calves', tibialis: 'Shins' };
function howtoHTML(name, open) {
  const h = howtoFor(name); if (!h) return '';
  // No exercise pictures (Job, 16 Oct: too much). Muscle map and steps for the equipment you picked.
  const eq = exInfo(name).equip, side = sideOf(name);
  const mn = a => a.map(m => MUSCLE_NAMES[m] || m).join(', ');
  const base = (h.x && h.x[eq]) || h.s, steps = side ? ['Work one side at a time: do all your reps on one side, then switch.', ...base] : base;
  return `<div class="card howto">${side ? '<div class="ht-tag">One side at a time</div>' : ''}
  <div class="ht-mus">${bodyMapHTML(h.p, h.q, side)}<div class="grow"><div class="eyebrow">Muscles worked</div><div class="ht-ml"><i class="bm-key p"></i>${esc(mn(h.p))}</div>${h.q.length ? `<div class="ht-ml sec"><i class="bm-key q"></i>${esc(mn(h.q))}</div>` : ''}</div></div>
  <details ${open ? 'open' : ''}><summary class="eyebrow">How to do it</summary><ol class="ht-steps">${steps.map(x => `<li>${esc(x)}</li>`).join('')}</ol><p class="cap ht-cr">Body map: react-muscle-highlighter, MIT.</p></details></div>`;
}
// Drawings are inline SVG so they take the theme's colours; fetch each once and drop it in when a card appears.
function htHydrate(root) {
  for (const el of root.querySelectorAll('.ht-fr[data-src]:not([data-done])')) {
    el.dataset.done = '1'; const src = el.dataset.src;
    (HT_SVG[src] = HT_SVG[src] || fetch(src).then(r => r.ok ? r.text() : '').catch(() => '')).then(t => { if (/^<svg[\s>]/.test(t)) el.innerHTML = t; });
  }
}
if (typeof MutationObserver !== 'undefined') new MutationObserver(() => { if (document.querySelector('.ht-fr[data-src]:not([data-done])')) htHydrate(document); }).observe(document.documentElement, { childList: true, subtree: true });
function openHowto(name) {
  const h = howtoFor(name);
  if (!h) return toast(HOWTO ? 'No how-to pictures for this one yet.' : 'Loading pictures, try again in a second.');
  openSheet(`<div class="stack"><h2>${esc(baseName(name))}</h2>${howtoHTML(name, true)}<button class="btn block" data-a="closeSheet">Done</button></div>`, { label: 'How to do ' + baseName(name) });
}
// Lift goals (23 Oct): the top request on the Hevy subreddit. A goal is a weight for at least N reps, e.g. 100 kg × 5.
// Progress is the heaviest set you've logged with at least those reps. Facts only: no advice on how to get there.
const goalsOf = () => S.profile.goals || {};
function goalBest(name, r) { let best = null; for (const x of ix().hist[name] || []) for (const st of x.sets) if (validSet(st) && st.r >= r && (!best || st.w > best.w)) best = { w: st.w, r: st.r, date: x.date }; return best; }
function goalState(name) {
  const g = goalsOf()[name]; if (!g) return null;
  const best = goalBest(name, g.r), hit = best && best.w >= g.w - 0.01 ? (() => { for (const x of ix().hist[name] || []) if (x.sets.some(st => validSet(st) && st.r >= g.r && st.w >= g.w - 0.01)) return x.date; })() : null;
  return { ...g, name, best, hit, p: Math.min(1, best ? best.w / g.w : 0) };
}
function goalRow(G, link) {
  const tgt = `${dw(G.w)} ${U()} × ${G.r}`;
  const sub = G.hit ? `Reached ${esc(fmtDate(G.hit))}` : G.best ? `Best ${esc(dw(G.best.w))} ${U()} × ${G.best.r} · ${esc(dw(G.w - G.best.w))} ${U()} to go` : `No set of ${G.r}+ reps yet`;
  return `<${link ? `button class="goal li" data-a="openEx" data-name="${esc(G.name)}"` : 'div class="goal"'}><div class="row between"><span class="t">${link ? esc(G.name) : 'Goal'}</span><span class="num fw6">${tgt}</span></div>
    <i class="goal-bar ${G.hit ? 'hit' : ''}"><b style="width:${Math.round(G.p * 100)}%"></b></i><div class="cap">${sub}</div></${link ? 'button' : 'div'}>`;
}
function goalsCard() {
  const gs = Object.keys(goalsOf()).map(goalState).filter(Boolean); if (!gs.length) return '';
  gs.sort((a, b) => (!!a.hit - !!b.hit) || b.p - a.p);
  return `<div class="card"><div class="card-h"><span class="eyebrow">Goals</span><span class="cap">${gs.filter(g => g.hit).length} of ${gs.length} reached</span></div><div class="list">${gs.slice(0, 4).map(g => goalRow(g, true)).join('')}</div></div>`;
}
function openGoal(name) {
  const g = goalsOf()[name] || {}, best = goalBest(name, 1);
  const sh = openSheet(`<div class="stack"><h2>Goal for ${esc(name)}</h2>
    <p class="m0 sec">${best ? `Heaviest so far: ${esc(dw(best.w))} ${U()} × ${best.r}.` : 'No sets logged yet.'}</p>
    <div class="grid2"><div class="field"><label for="gl-w">Weight (${U()})</label><input class="input num" id="gl-w" inputmode="decimal" value="${g.w ? dw(g.w) : ''}" placeholder="${best ? dw(Math.ceil(best.w * 1.1 / 2.5) * 2.5) : ''}"></div>
    <div class="field"><label for="gl-r">Reps</label><select class="input" id="gl-r">${[1, 2, 3, 5, 8, 10, 12, 15].map(n => `<option ${n === (g.r || 5) ? 'selected' : ''}>${n}</option>`).join('')}</select></div></div>
    <button class="btn block primary" id="gl-ok">Save goal</button>${g.w ? '<button class="btn block ghost c-neg" id="gl-del">Remove goal</button>' : '<button class="btn block ghost" data-a="closeSheet">Cancel</button>'}</div>`, { label: 'Goal' });
  sh.el.querySelector('#gl-ok').onclick = () => { const w = parseFloat(String(sh.el.querySelector('#gl-w').value).replace(',', '.')); if (!(w > 0)) { sh.el.querySelector('#gl-w').focus(); return; }
    S.profile.goals = { ...goalsOf(), [name]: { w: Math.round(toKg(w) * 100) / 100, r: +sh.el.querySelector('#gl-r').value, set: today() } }; persist('jd/meta'); closeSheet(sh); rerender(); toast('Goal saved'); };
  const d = sh.el.querySelector('#gl-del'); if (d) d.onclick = () => { const o = { ...goalsOf() }; delete o[name]; S.profile.goals = o; persist('jd/meta'); closeSheet(sh); rerender(); toast('Goal removed', 0, () => { S.profile.goals = { ...goalsOf(), [name]: g }; persist('jd/meta'); rerender(); }); };
}
function viewExercise(v) {
  const b = baseName(v.name), h0 = ix().hist;
  // Per-gym view (Job, 23 Nov): Main gym or one of your other gyms. Sessions with no gym tag count as the main gym.
  const gMain = gymMainId(), gOf = s => { const w = S.workouts[s.wid]; return w && w.gym && w.gym !== gMain ? w.gym : 'main'; };
  const mine = [b, b + ' (L)', b + ' (R)'].flatMap(n => h0[n] || []), gyms = [...new Set(mine.map(gOf))].sort((x, y) => (y === 'main') - (x === 'main'));
  if (gyms.length < 2) delete v.gym; else if (!v.gym || !gyms.includes(v.gym)) v.gym = gyms.includes('main') ? 'main' : gyms[0];
  const h = v.gym ? Object.fromEntries(Object.entries(h0).map(([k, a]) => [k, a.filter(x => gOf(x) === v.gym)]).filter(([, a]) => a.length)) : h0;
  const gymName = g => { if (g === 'main') return 'Main gym'; const m = (GYM.mine || []).find(x => x.gym_id === g); return m ? m.brand + (m.independent ? '' : ' ' + m.branch) : 'Other gym'; };
  const sides = ['L', 'R'].filter(s => h[`${b} (${s})`]);
  const hasPlain = !!h[b];
  const opts = [...(hasPlain ? [b] : []), ...sides.map(s => `${b} (${s})`)];
  if (!v.sel) v.sel = sides.length === 2 && !hasPlain ? 'both' : v.name;
  if (!v.metric) v.metric = 'e1';
  const sel = v.sel === 'both' ? sides.map(s => `${b} (${s})`) : [v.sel];
  const colors = ['var(--text)', 'var(--accent)'];
  const metricOf = s => v.metric === 'e1' ? s.e1 : v.metric === 'top' ? (s.top ? s.top.w : 0) : v.metric === 'reps' ? s.sets.filter(validSet).reduce((a, x) => a + x.r, 0) : v.metric === 'sets' ? s.sets.filter(validSet).length : s.vol;
  const plain = v.metric === 'reps' || v.metric === 'sets'; // counts, not weights: no lb conversion
  const series = sel.map((n, i) => ({ name: n, pts: (h[n] || []).filter(s => metricOf(s) > 0).map(s => ({ x: ts(s.date), y: U() === 'lb' && !plain ? metricOf(s) * LB : metricOf(s) })), color: colors[i], dots: true, noArea: sel.length > 1 }));
  const main = sel[sel.length - 1];
  const B = v.gym ? (h[main] || []).reduce((o, x) => { for (const t of x.sets) if (validSet(t)) { o.maxW = Math.max(o.maxW, t.w); o.e1 = Math.max(o.e1, e1(t)); o.vol = Math.max(o.vol, setVol(t)); } return o; }, emptyBest()) : (ix().best[main] || emptyBest());
  const sessions = (h[main] || []);
  const allSets = sessions.flatMap(s => s.sets.filter(validSet).map(x => ({ ...x, date: s.date })));
  const bestFor = n => { let r = null; for (const s of allSets) if (s.r >= n && (!r || s.w > r.w || (s.w === r.w && s.r > r.r))) r = s; return r; };
  const bw = latestWeight();
  const histSessions = sel.flatMap(n => (h[n] || []).map(s => ({ ...s, n }))).sort((a, b) => a.date < b.date ? 1 : a.date > b.date ? -1 : a.n < b.n ? -1 : 1);
  const info = exInfo(b);
  return `<div class="stack">${backBtn()}
  ${hasVariants(b) ? `<div class="pt0 top"><div><div class="mh28 eyebrow">${esc(info.muscle)}</div><h1>${esc(liftName(b))}</h1></div></div>
  ${exFiltRow(b, info, h0)}` : `<div class="pt0 top"><div><button class="mh28 eyebrow" data-a="exCat" data-k="${esc(b)}">${esc(info.muscle)} · ${esc(info.equip)} ▾</button><h1>${esc(b)}</h1></div></div>`}
  ${opts.length > 1 ? `<div class="seg">${opts.map(o => `<button class="${v.sel === o ? 'on' : ''}" data-a="exSel" data-k="${esc(o)}">${sideOf(o) ? (sideOf(o) === 'L' ? 'Left' : 'Right') : opts.length > 2 ? 'Two-arm' : 'Both'}</button>`).join('')}${sides.length === 2 ? `<button class="${v.sel === 'both' ? 'on' : ''}" data-a="exSel" data-k="both">L + R</button>` : ''}</div>` : ''}
  ${v.gym ? `<div class="seg gym-seg" role="group" aria-label="Gym">${gyms.map(g => `<button class="${v.gym === g ? 'on' : ''}" data-a="exGym" data-k="${esc(g)}" aria-pressed="${v.gym === g}">${esc(gymName(g))}</button>`).join('')}</div>` : ''}
  ${setupHTML(b)}${howtoHTML(main)}
  <div class="card"><div class="kpis"><div class="kpi"><b>${e1f(B.e1)}</b><span>best e1RM ${infoBtn('e1rm')}</span></div><div class="kpi"><b>${B.maxW ? dw(B.maxW) : '—'}</b><span>heaviest</span></div><div class="kpi"><b>${B.vol ? dvol(B.vol) : '—'}</b><span>best set (${U()}) ${infoBtn('volume')}</span></div></div>
  ${bw && B.e1 && ['barbell', 'dumbbell', 'smith'].includes(exInfo(main).equip) ? `<div class="mt3 cap">Strength-to-weight: e1RM is <b class="c-text num">${(B.e1 / bw.w).toFixed(2)}×</b> your body weight${(() => { const old = sessions.filter(s => daysBetween(s.date, today()) >= 60 && s.e1 > 0); if (!old.length) return ''; const o = old[old.length - 1]; const ow = weightOn(o.date); return ow ? ` (was ${(Math.max(...old.map(s => s.e1)) / ow.w).toFixed(2)}× two months ago)` : ''; })()}.</div>` : ''}</div>
  ${(G => G ? `<div class="card">${goalRow(G)}<button class="mt2 link cap" data-a="goal" data-k="${esc(main)}">Edit goal</button></div>` : `<button class="card tight row between" data-a="goal" data-k="${esc(main)}"><span>Set a goal</span><span class="cap">e.g. ${esc(dw(Math.ceil(((B.maxW || 20) * 1.1) / 2.5) * 2.5))} ${U()} × 5</span></button>`)(goalState(main))}
  <div class="card"><div class="mb3 seg">${[['e1', 'e1RM'], ['top', 'Top set'], ['vol', 'Volume'], ['reps', 'Reps'], ['sets', 'Sets']].map(([k, l]) => `<button class="${v.metric === k ? 'on' : ''}" data-a="exMetric" data-k="${k}">${l}</button>`).join('')}</div>
    ${lineChart({ series, h: 180, yfmt: x => v.metric === 'vol' || plain ? n0(x) : trim(Math.round(x * 10) / 10), art: 'base' })}
    ${sel.length > 1 ? `<div class="mt2 legend">${sel.map((n, i) => `<span><i style="background:${colors[i]}"></i>${sideOf(n) === 'L' ? 'Left' : 'Right'}</span>`).join('')}</div>` : ''}
  </div>
  <div class="card"><div class="card-h"><span class="eyebrow">Best sets${sel.length > 1 ? ' · right side' : ''}</span><span class="cap">heaviest weight for at least N reps</span></div>
    <table class="tbl"><tr><th>Reps</th><th class="r">Weight</th><th class="r">Set</th><th class="r">Date</th></tr>${[1, 3, 5, 8, 10, 12].map(n => { const s = bestFor(n); return `<tr><td>${n}+</td><td class="r num">${s ? dw(s.w) + ' ' + U() : '—'}</td><td class="r num sec">${s ? setStr(s) : ''}</td><td class="r sec">${s ? fmtDate(s.date) : ''}</td></tr>`; }).join('')}</table></div>
  <div class="card"><div class="card-h"><span class="eyebrow">History</span><span class="cap">${plural(sessions.length, 'session')}</span></div><div class="list">${histSessions.map(s => `<button class="li" data-a="openWk" data-id="${s.wid}"><div class="grow"><div class="t">${esc(fmtDate(s.date, { wd: true }))}${sel.length > 1 ? ` <span class="cap">${sideOf(s.n)}</span>` : ''}</div><div class="s num">${s.sets.map(setStr).join(', ')}${s.note ? ' · ' + esc(s.note) : ''}</div></div><span class="num sec">${s.vol ? dvol(s.vol) : ''}</span></button>`).join('')}</div></div>
</div>`;
}

// Exercise page filters (Job, 24 Nov: cleaner screens): one pill for equipment, one for attachment, each opens a short list.
function exFiltRow(b, info, h) {
  const eqs = eqMain(b, h), ao = attOpts(b, info.equip), ca = attOf(b);
  if (eqs.length < 2 && !ao.length) return '';
  const chev = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>';
  return `<div class="ex-filt">${eqs.length > 1 ? `<button class="pl-chip" data-a="exFilt" data-k="eq" data-n="${esc(b)}">${esc(eqTxt(info.equip))}${chev}</button>` : ''}${ao.length ? `<button class="pl-chip${ca ? '' : ' off'}" data-a="exFilt" data-k="att" data-n="${esc(b)}">${ca ? esc(ATT_LBL[ca]) : 'Any attachment'}${chev}</button>` : ''}</div>`;
}
function openExFilt(b, kind) {
  const h = ix().hist, info = exInfo(b), cnt = n => (h[n] || []).length + (h[n + ' (L)'] || []).length;
  const lift = liftName(b), base = mkName(lift, info.equip, null, null);
  const items = kind === 'eq' ? eqMain(b, h).map(q => [withEq(b, q), eqTxt(q), q === info.equip])
    : ['', ...attOpts(b, info.equip)].map(a => [a ? mkName(lift, info.equip, a, null) : base, a ? ATT_LBL[a] : 'Any attachment', (attOf(b) || '') === a]);
  const sh = openSheet(`<div class="exm"><h2 class="exm-h">${esc(lift)}</h2><div class="cap">${kind === 'eq' ? 'Show the history for' : 'Attachment'}</div><div class="mgrp mt3">${items.map(([n, l, on]) => `<button class="mi eqp ${on ? 'on' : ''}" data-n="${esc(n)}" aria-pressed="${on}"><span class="grow"><b>${esc(l)}</b><span class="cap">${cnt(n) ? plural(cnt(n), 'session') : 'Nothing logged yet'}</span></span>${on ? `<span class="mi-v">${I.check}</span>` : ''}</button>`).join('')}</div></div>`, {
    label: kind === 'eq' ? 'Equipment' : 'Attachment',
    mount: el => { el.onclick = ev => { const x = ev.target.closest('[data-n]'); if (!x) return; closeSheet(sh); const t = NAV.stack[NAV.stack.length - 1]; if (t) { t.name = x.dataset.n; delete t.sel; rerender(); } }; },
  });
}
// ---------- workout detail (history) ----------
function viewWorkout(v) {
  const w = S.workouts[v.id]; if (!w) return backBtn();
  const pr = new Map(ix().prs.filter(p => p.wid === w.id).map(p => [p.ex, p]));
  const ed = !!v.edit;
  return `<div class="stack"><div class="row between">${backBtn()}<div class="g2 row">${!ed && !w.skipped && !w.checkin ? '<button class="btn sm" data-a="repeatWk">Do again</button><button class="btn sm" data-a="recap">Recap</button>' : ''}<button class="btn sm" data-a="wkEdit">${ed ? 'Done' : 'Edit'}</button></div></div>
  <div class="pt0 top"><div><div class="eyebrow">${esc(fmtDate(w.date, { wd: true, y: true }))}${w.src === 'import' ? ' · imported' : ''}</div><h1>${esc(w.splitName || 'Workout')}</h1></div></div>
  ${ed ? `<div class="grid2"><div class="field"><label for="wk-date">Date</label><input class="input" type="date" id="wk-date" data-in="wkDate" value="${w.date}"></div><div class="field"><label for="wk-split">Split</label><select class="input" id="wk-split" data-in="wkSplit">${S.splits.map(s => `<option value="${s.id}" ${wSplit(w) === s ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}</select></div></div>` : ''}
  ${w.skipped ? `<div class="card"><div class="empty">This session was skipped.</div></div>` : w.checkin ? `<div class="card"><div class="empty">Checked in at ${esc(hm(w.start))}. No sets logged.</div></div>` : `<div class="card"><div class="kpis"><div class="kpi"><b>${dvol(wVol(w))}</b><span>${U()} volume</span></div><div class="kpi"><b>${wSets(w)}</b><span>sets</span></div><div class="kpi"><b>${w.end && w.start ? fmtDur(w.end - w.start) : '—'}</b><span>duration</span></div></div>${w.energy ? `<div class="mt3 cap">Energy ${w.energy}/5</div>` : ''}${w.note ? `<div class="mt3 note">${esc(w.note)}</div>` : ''}</div>`}
  ${w.ex.map((e, ei) => `<div class="card tight"><div class="row between"><button class="f17 ex-name" data-a="openEx" data-name="${esc(e.name)}">${esc(liftName(e.name) + (sideOf(e.name) ? ` (${sideOf(e.name)})` : ''))}</button>${pr.has(e.name) ? `<span class="pill pr">PR · ${esc(pr.get(e.name).types[0])}</span>` : ''}</div>
    ${ed ? `<button class="eq-chip" data-a="wkEq" data-e="${ei}">${esc(eqLine(e.name))} ▾</button>` : `<div class="eq-chip eq-ro">${esc(eqLine(e.name))}</div>`}
    ${e.note ? `<div class="mt1 cap">${esc(e.note)}</div>` : ''}
    ${ed ? `<div class="g2 mt2 stack">${e.sets.map((s, si) => `<div class="g2 row"><span class="cap" style="width:22px">${si + 1}</span><input class="input sm num" style="width:84px" inputmode="decimal" id="ws-${ei}-${si}-w" data-in="wsSet" data-e="${ei}" data-s="${si}" data-f="w" value="${s.w == null ? '' : dw(s.w)}" aria-label="Weight"><span class="cap">${U()} ×</span><input class="input sm num" style="width:60px" inputmode="numeric" id="ws-${ei}-${si}-r" data-in="wsSet" data-e="${ei}" data-s="${si}" data-f="r" value="${s.r == null ? '' : s.r}" aria-label="Reps"><button class="icon-btn" data-a="wsDel" data-e="${ei}" data-s="${si}" aria-label="Delete set">${I.x}</button></div>`).join('')}<div class="row between"><button class="link cap" data-a="wkAddSet" data-e="${ei}">+ Add set</button><button class="link cap c-neg" data-a="wkRmEx" data-e="${ei}">Remove lift</button></div></div>`
      : `<div class="mt2 f15 num sec">${e.sets.map(setStr).join('  ·  ')}</div>`}
  </div>`).join('')}
  ${ed ? `<button class="btn block" data-a="wkAddLift">Add exercise</button><div class="field"><label for="wk-dur">Duration in minutes</label><input class="input num" inputmode="numeric" id="wk-dur" data-in="wkDur" value="${w.end && w.start ? Math.round((w.end - w.start) / 6e4) : ''}"></div>` : ''}
  ${ed ? `<div class="field"><label for="wk-note">Note</label><textarea class="input" id="wk-note" data-in="wkNote">${esc(w.note || '')}</textarea></div>` : ''}
  ${ed ? `<div class="wk-bar"><button class="btn danger" data-a="wkDelete">Delete</button><button class="btn primary grow" data-a="wkEdit">Save workout</button></div>` : `<button class="btn block danger" data-a="wkDelete">Delete this workout</button>`}
</div>`;
}

// ---------- Me ----------
// iOS-style settings rows: one group per topic, hairlines between rows.
const swi = (on, a, extra = '') => `<button class="xsw ${on ? 'on' : ''}" role="switch" aria-checked="${on}" data-a="${a}" ${extra}></button>`;
const srow = (t, right, sub) => `<div class="xr"><span class="grow">${t}${sub ? `<span class="s">${sub}</span>` : ''}</span>${right}</div>`;
const snum = (t, id, f, v, ph, unit) => `<label class="xr"><span class="grow">${t}</span><input class="xr-in ${f === 'name' ? '' : 'num'}" inputmode="${f === 'name' ? 'text' : 'decimal'}" id="${id}" data-in="${f === 'name' ? 'profT' : f === 'goalW' ? 'profW' : 'prof'}" data-f="${f}" value="${v == null ? '' : v}" placeholder="${ph || ''}">${unit ? `<span class="xr-u">${unit}</span>` : ''}</label>`;
const a2hsRow = () => `<button class="xr" data-a="a2hs"><span class="grow">Add to Home Screen to turn on alerts<span class="s">Reminders and rest alerts need the app on your Home Screen</span></span>${I.right}</button>`;
const hrow = (t, a, sub) => `<button class="xr" data-a="${a}"><span class="grow">${t}<span class="s">${sub}</span></span>${I.right}</button>`;
const slink = (t, a, cls = '', extra = '') => `<button class="xr ${cls}" data-a="${a}" ${extra}><span class="grow">${t}</span>${cls ? '' : I.right}</button>`;
// Rep range picker: two numbers, "from" and "to". Either can be left on Skip.
function repPick(lo, hi, where) {
  const opt = (v, cur) => `<option value="${v}" ${v === cur ? 'selected' : ''}>${v || 'Auto'}</option>`, nums = [0, ...Array.from({ length: 29 }, (_, i) => i + 1)];
  const at = where === 'ob' ? 'data-rr' : 'data-in="repR" data-rr';
  if (where === 'me' && !lo && !hi) return `<div class="row rr"><select class="input rr-s" ${at}="0" aria-label="Lowest reps">${nums.map(v => opt(v, 0)).join('')}</select></div>`; // Settings: "Auto to Auto reps" read oddly
  return `<div class="row rr"><select class="input rr-s" ${at}="0" aria-label="Lowest reps">${nums.map(v => opt(v, lo || 0)).join('')}</select><span class="sec">to</span><select class="input rr-s" ${at}="1" aria-label="Highest reps">${nums.map(v => opt(v, hi || 0)).join('')}</select><span class="sec">reps</span></div>`;
}
// If both numbers are set the wrong way round, swap them.
function fixRR(o, a, b) { if (o[a] && o[b] && o[a] > o[b]) [o[a], o[b]] = [o[b], o[a]]; if (o[a] && o[a] === o[b]) o[b] = o[a] + 1; }
function repRangeRow() {
  const r = S.profile.repRange || [], set = r[0] && r[1];
  return `<div class="xr rr-row"><span class="grow">Rep range<span class="s">${set ? `Move up a weight once you hit ${r[1]} reps, then start again at ${r[0]}` : 'Auto uses each plan’s range'}</span></span>${repPick(r[0], r[1], 'me')}</div>`;
}
// Me is a short hub (Job, 5 Nov: organise the settings): your ID card, then one row per group. Each group is its own page.
const ME_GROUPS = [
  ['profile', 'Profile and goals', 'Name, height, goals, units'],
  ['workouts', 'Workouts', 'Rest, targets, rep range, your exercises'],
  ['alerts', 'Reminders and sounds', 'Workout reminder, weigh-in, sounds'],
  ['look', 'Theme', 'Theme and text size'],
  ['steps', 'Steps', 'From your phone or watch'],
  ['account', 'Account and data', 'Sign-in, backups, import and export'],
  ['help', 'Help and about', 'Tour, feedback, privacy']
];
function meParts() {
  const p = S.profile, lw = latestWeight(), fw = firstWeight(), on = f => !p[f];
  const goal = p.goalW ? `${bw(Math.abs(lw ? lw.w - p.goalW : 0))} ${U()} to your goal of ${bw(p.goalW)} ${U()}` : '';
    return {
    profile: `
  <section><div class="sgh">You</div><div class="sgrp">
    ${snum('Name', 'set-name', 'name', esc(p.name || ''), 'Your name')}
    ${snum('Height', 'set-h', 'heightCm', p.heightCm || '', 'Add', 'cm')}
    ${snum('Goal weight', 'set-goal', 'goalW', p.goalW ? bw(p.goalW) : '', 'Not set', U())}
    ${srow('Units', `<div class="seg w140"><button class="${U() === 'kg' ? 'on' : ''}" data-a="unit" data-k="kg">kg</button><button class="${U() === 'lb' ? 'on' : ''}" data-a="unit" data-k="lb">lb</button></div>`)}
  </div></section>
  <section><div class="sgh">Goals</div><div class="sgrp">
    ${snum('Daily steps', 'set-steps', 'stepGoal', p.stepGoal, '10000')}
    ${snum('Workouts per week', 'set-week', 'weeklyTarget', p.weeklyTarget, '4')}
  </div></section>
`,
    workouts: `
  <section><div class="sgh">Rest timer</div><div class="sgrp">
    <label class="xr"><span class="grow">Rest between sets<span class="s">Change one lift from its ⋯ menu</span></span><select class="xr-in" id="set-rest" data-in="prof" data-f="defaultRest">${[60, 90, 120, 150, 180, 240, 300, 360, 420, 480, 600].concat(REST_OPTS_X(p.defaultRest)).sort((a, b) => a - b).map(v => `<option value="${v}" ${v === (p.defaultRest || 300) ? 'selected' : ''}>${clock(v)}</option>`).join('')}</select></label>
    <label class="xr"><span class="grow">Rest between sides<span class="s">Left to right on one-side lifts</span></span><select class="xr-in" id="set-unirest" data-in="uniRest">${[...new Set(UNI_OPTS.map(([v]) => v).concat(p.uniRest == null ? [] : [p.uniRest]))].sort((x, y) => x - y).map(v => `<option value="${v}" ${v === (p.uniRest == null ? 30 : p.uniRest) ? 'selected' : ''}>${v ? clock(v) : 'No timer'}</option>`).join('')}</select></label>
    ${srow('Start rest automatically', swi(on('noAutoRest'), 'pset', 'data-f="noAutoRest"'))}
    ${HOSTED ? (pushReady() ? srow('Notify when rest ends', swi(!!p.restPush, 'restPush'), 'Even with your phone locked') : a2hsRow()) : ''}
    ${srow('Keep screen awake', swi(on('noWake'), 'pset', 'data-f="noWake"'), 'While a workout is open')}
  </div></section>
  <section><div class="sgh">Targets</div><div class="sgrp">
    ${srow("Today's targets", swi(on('noTargets'), 'pset', 'data-f="noTargets"'), 'Adds weight or a rep from last time')}
    ${p.noTargets ? '' : srow('Show the target line', swi(!!p.tgtLine, 'pset', 'data-f="tgtLine"'), 'A line under each lift saying what to aim for')}
    ${repRangeRow()}
    ${srow('Deload week', swi(isDeload(today()), 'deload'), 'Lighter week. Doesn’t change your last-time numbers')}
  </div></section>
  <section><div class="sgh">Extras</div><div class="sgrp">
    ${srow('Log how hard sets felt (RPE)', swi(!!p.rpe, 'pset', 'data-f="rpe"'), 'Tap 6 to 10 after each working set')}
    ${srow('Confetti', swi(on('noConfetti'), 'pset', 'data-f="noConfetti"'), 'For PRs and finished workouts')}
    ${Object.keys(p.skipAsk || {}).length ? srow('Pop-ups you turned off', '<button class="btn sm" data-a="askAgain">Ask again</button>', plural(Object.keys(p.skipAsk).length, 'pop-up') + ' set to don’t ask again') : ''}
    ${slink('My exercises and muscle groups', 'myEx')}
  </div></section>
`,
    alerts: `
  <section><div class="sgh">Reminders</div><div class="sgrp">
    ${HOSTED ? remindRows(p) : ''}
    ${HOSTED && pushReady() ? srow('Nudges in your first two weeks', swi(!p.noNudge, 'pset', 'data-f="noNudge"'), 'A ping now and then if you haven’t trained for a few days') : ''}
    ${srow('Daily weigh-in', swi(on('noWeighPrompt'), 'pset', 'data-f="noWeighPrompt"'), 'Asks once a day until you log a weight')}
  </div></section>
  <section><div class="sgh">Sounds</div><div class="sgrp">
    ${srow('Sounds', swi(p.sound !== false, 'soundToggle'))}
    ${slink('Play a test sound', 'soundTest', 'act')}
  </div><div class="sgf">Sounds play over your music without pausing it. No sound? Your phone is on silent, which mutes websites.</div></section>
`,
    look: `
  <section><div class="sgh">Text size</div><div class="sgrp">${srow('', textSizeSeg(), 'Makes all the writing in the app bigger')}</div></section>
  <section><div class="sgh">Theme</div><div class="sgrp pad">
    <div class="themes">${THEMES.map(t => `<button class="theme-opt ${theme() === t.k ? 'on' : ''}" data-a="theme" data-k="${t.k}"><i style="background:${t.sw}"></i>${t.name}</button>`).join('')}</div>
  </div></section>
  ${p.owner && theme() === 'cliffs' ? `<section><div class="sgh">Summit sky</div><div class="sgrp pad">
    <div class="themes">${SKY_LOCKS.map(([k, n, h]) => { const c = skyNow(h == null ? new Date().getHours() + new Date().getMinutes() / 60 : h); return `<button class="theme-opt ${(p.skyLock || 'auto') === k ? 'on' : ''}" data-a="skyLock" data-k="${k}"><i style="background:linear-gradient(180deg, ${c.s1}, ${c.s2} 55%, ${c.s3})"></i>${n}</button>`; }).join('')}</div>
  </div><div class="sgf">Only you see this. Auto follows the clock.</div></section>` : ''}
`,
    steps: `
  <section><div class="sgh">${p.stepSrc ? 'Steps from ' + esc(p.stepSrc) : 'Steps'}</div><div class="sgrp">
    ${HOSTED && USER ? `<p class="xr-p">${p.stepSrc ? esc(p.stepSrc) + ' sends your steps to your phone’s health app' : 'Your phone, and any watch that syncs to it, counts your steps'}, and an evening shortcut sends them on to Job’s Done. It needs a sync key, made once here. On Android, add steps by hand below.</p>
    ${slink('Create sync key', 'syncKey', 'act')}
    <details class="xr-d"><summary class="xr act"><span class="grow">Set up the evening Shortcut</span></summary>
      <ol class="f15 m0 sec xr-ol">
        <li>Make a sync key above and copy it.</li>
        <li>Open Shortcuts, tap +, and name it “${SC_NAME()}”.</li>
        <li>Add <b>Find Health Samples</b>: Type is Steps, Start Date is in the last 3 days, Group By Day.</li>
        <li>Add <b>Repeat with Each</b>. Inside it, add <b>Text</b> containing the item’s Start Date (format: Custom, <span class="num">yyyy-MM-dd</span>), a space, then the item’s Value.</li>
        <li>After the repeat, add <b>Combine Text</b> with New Lines.</li>
        <li>Add <b>Get Contents of URL</b> with the address shown with your key. Method POST. Header <b>Authorization</b> = <span class="num">Bearer</span>, a space, then your key. Request Body JSON with one Text field <b>text</b> set to Combined Text.</li>
        <li>Optional: add <b>Show Notification</b> with Contents of URL, so you see “Saved…”.</li>
        <li>Run it once. Then in the Automation tab add a daily Time of Day automation at 9:30 PM, set to Run Immediately, that runs “${SC_NAME()}”.</li>
      </ol></details>` : `<p class="xr-p">Your phone counts your steps. Type them on Today, or paste them here. Sign in on the Job’s Done website to have a shortcut send them every evening.</p>`}
    ${slink('Add or paste steps by hand', 'steps', 'act')}
  </div></section>
`,
    account: `
  ${HOSTED && USER ? `<section><div class="sgh">Friends</div><div class="sgrp">${slink('What friends see', 'frSettings')}</div></section>` : ''}
  ${HOSTED && USER ? `<section><div class="sgh">Account</div><div class="sgrp">
    ${srow('Signed in as', `<span class="xr-v">${esc(USER.email || 'your account')}</span>`)}
    ${slink('Change password', 'setPassword')}
    ${slink('New recovery code', 'recoveryNew')}
    ${slink(`Two-step sign-in${MFA_ON ? ' · On' : ''}`, 'mfa')}
    ${slink(DEMO ? 'Leave the demo' : 'Sign out', 'signOut', 'acc')}
  </div></section>` : isGuest() ? `<section><div class="sgh">Account</div><div class="sgrp">${slink('Make a free account', 'guestSave')}</div></section>` : ''}
  <section><div class="sgh">Your data</div><div class="sgrp">
    <label class="xr" for="csv-file"><span class="grow">Import workouts from CSV</span>${I.right}</label><input type="file" id="csv-file" accept=".csv,text/csv" data-in="csvFile" hidden>
    <label class="xr" for="bk-file"><span class="grow">Restore from a backup</span>${I.right}</label><input type="file" id="bk-file" accept=".json,application/json" data-in="bkFile" hidden>
    <button class="xr" data-a="export" data-k="json"><span class="grow">Save a backup<span class="s">A JSON file you can restore later</span></span>${I.right}</button>
    <button class="xr" data-a="export" data-k="csv"><span class="grow">Save as spreadsheet<span class="s">A CSV file of every set</span></span>${I.right}</button>
  </div><div class="sgf">${pend().size && mode === 'cloud' && syncState === 'offline' ? `${pend().size} change${pend().size > 1 ? 's' : ''} saved on this phone, waiting for signal to sync. ` : ''}${HOSTED ? (mode === 'cloud' ? 'Saved to your Job’s Done account. Sign in on any device and your log is there.' : 'Not signed in. Changes are kept on this device until you sign in.') : mode === 'cloud' ? 'Saved to your account. Sign in on any device and your log is there.' : 'Saved on this phone only. Sign in to keep it in your account.'}</div></section>
  <section class="sg-danger"><div class="sgrp">${slink('Erase all data', 'reset', 'danger')}</div></section>
`,
    help: `
  ${HOSTED && USER ? `<section><div class="sgh">Beta</div><div class="sgrp">
    ${srow('My Gym', swi(gymOn(), 'gymToggle'), 'Workouts built from your gym’s machines. Gym lists are shared with others at that gym')}
  </div></section>` : ''}
  <section><div class="sgh">Help</div><div class="sgrp">
    ${hrow('Take the tour', 'tourGo', 'A quick walk through the app and a practice workout')}
    ${S.profile.owner && !DEMO ? hrow('Try as a new user', 'testerGo', 'Only you see this. A fresh account from the first screen. Nothing is saved, and your account comes back when you leave.') : ''}
    ${hrow('What’s new', 'newsSheet', 'What changed in the latest update')}
    ${hrow('Check for updates', 'updCheck', '<span class="app-v" data-pre="You’re on ">Tap to check</span>')}
    ${slink(isStandalone() ? 'Home Screen app: installed' : 'Add Job’s Done to your Home Screen', 'a2hs')}
  </div></section>
  <section><div class="sgh">About</div><div class="sgrp">
    ${slink('Send feedback or report a bug', 'feedback')}
    ${p.owner && HOSTED && USER ? slink('Admin', 'admin') + slink('Inbox', 'fbInbox') : ''}
    <a class="xr" href="privacy.html" target="_blank" rel="noopener"><span class="grow">Privacy Policy</span>${I.right}</a>
    <a class="xr" href="terms.html" target="_blank" rel="noopener"><span class="grow">Terms of Use</span>${I.right}</a>
    ${HOSTED && USER ? slink('Delete account', 'delAccount', 'danger') : ''}
  </div></section>
`
  };
}
function viewMe() { // Settings tab (Job, 10 Dec): the profile and ID card moved to the Me tab
  const p = S.profile;
  const sub = { look: (THEMES.find(t => t.k === theme()) || THEMES[0]).name, account: HOSTED && USER ? esc(USER.email || 'Your account') : isGuest() ? 'On this phone only' : 'Backups, import and export', steps: p.stepSrc ? 'From ' + esc(p.stepSrc) : 'From your phone' };
  return `<div class="stack"><div class="top"><h1>Settings</h1></div>
  <div class="sgrp">
    ${ME_GROUPS.map(([k, t, d]) => `<button class="xr me-xr" data-a="meGroup" data-k="${k}"><i class="me-ic">${IC['me_' + k] || ''}</i><span class="grow">${t}<span class="s">${sub[k] || d}</span></span>${I.right}</button>`).join('')}
  </div>
  <p class="tc cap beta-foot">Early beta<span class="app-v"></span></p>
</div>`;
}
// The version shown in Settings comes from the offline cache name (sw.js CACHE), so it's bumped once per release in one place.
const appVer = () => (window.caches ? caches.keys() : Promise.resolve([])).then(k => { const n = Math.max(0, ...k.map(x => +((x.match(/^jobdone-v(\d+)$/) || [])[1] || 0))); return n ? 'v' + n : ''; }).catch(() => '');
function showVer() { appVer().then(v => { if (v) document.querySelectorAll('.app-v').forEach(e => { e.textContent = (e.dataset.pre != null ? e.dataset.pre : ' · ') + v; }); }); }
function viewSet(top) {
  const g = ME_GROUPS.find(x => x[0] === top.k) || ME_GROUPS[0];
  return `<div class="stack">${backBtn('Settings')}<div class="top pt0"><div><div class="eyebrow">Settings</div><h1>${g[1]}</h1></div></div>
${(h => (h.match(/class="sgh"/g) || []).length === 1 ? h.replace(/<div class="sgh">[^<]*(<[^>]+>[^<]*)*?<\/div>/, '') : h)(meParts()[g[0]])}
</div>`; // one section: its heading would repeat the page title
}

// ---------- Game layer (Job, 13 Nov): XP, card tiers, streak edge, passport stamps, lift cards, golden set, ghost race,
// comeback boost, banked rest weeks, posters, before and after, Wrapped. All worked out from your own workouts on the phone.
// GAME_ON = false hides every bit of it (Job plans to leave it out of the App Store build).
const GAME_ON = true;
const TIERS = [{ k: 'bronze', n: 'Bronze', xp: 0 }, { k: 'silver', n: 'Silver', xp: 5000 }, { k: 'gold', n: 'Gold', xp: 15000 }, { k: 'holo', n: 'Holo', xp: 40000 }, { k: 'black', n: 'Black card', xp: null }];
const STAMPS = [
  ['first', 'First workout'], ['pr1', 'First PR'], ['w10', '10 workouts'], ['w50', '50 workouts'], ['w100', '100 workouts'],
  ['am5', '5 AM club'], ['owl', 'Night owl'], ['wknd', 'Weekend warrior'], ['full', 'Full week'], ['back', 'Comeback'],
  ['gold', 'Golden set'], ['ton', '100 kg set'], ['year', 'One year in'], ['coop', 'Co-op mission'], ['spot', 'Good spotter'], ['duo', 'Trained together'], ['legend', 'Local Legend'],
];
const RARITY = [['Common', 0], ['Rare', .05], ['Epic', .15], ['Legendary', .3]];
const hourOf = w => w.start ? new Date(w.start).getHours() + new Date(w.start).getMinutes() / 60 : null;
let GAME = null, GAME_IX = null;
function game() {
  const X = ix(); if (GAME && GAME_IX === X && GAME.n === (S.profile.gold || []).length + ':' + (S.profile.restWeeks || []).length + ':' + spotXP()) return GAME;
  const ws = X.ws.filter(w => !w.skipped), target = S.profile.weeklyTarget || 4, st = {}, hit = (k, d) => { if (!st[k]) st[k] = d; };
  const prBy = {}; X.prs.forEach(p => { prBy[p.wid] = (prBy[p.wid] || 0) + 1; });
  let xp = 0, prev = null, backs = 0;
  const perWeek = {};
  ws.forEach((w, i) => {
    const sets = w.ex.reduce((a, e) => a + e.sets.filter(s => validSet(s) && s.done !== false).length, 0);
    xp += sets * 10 + (prBy[w.id] || 0) * 50;
    (perWeek[mondayOf(w.date)] = perWeek[mondayOf(w.date)] || []).push(w);
    if (prev && daysBetween(prev.date, w.date) >= 14) { xp += 150; backs++; hit('back', w.date); }
    const h = hourOf(w); if (h != null && h < 6) hit('am5', w.date); if (h != null && h >= 22) hit('owl', w.date);
    for (const e of w.ex) for (const s of e.sets) if (validSet(s) && s.w >= 100) hit('ton', w.date);
    if (i === 0) hit('first', w.date); if (i === 9) hit('w10', w.date); if (i === 49) hit('w50', w.date); if (i === 99) hit('w100', w.date);
    prev = w;
  });
  if (X.prs.length) hit('pr1', X.prs[0].date);
  let full = 0;
  for (const [m, l] of Object.entries(perWeek)) {
    if (new Set(l.map(w => w.date)).size >= target) { full++; xp += 100; hit('full', l[l.length - 1].date); }
    const days = new Set(l.map(w => parseYmd(w.date).getDay())); if (days.has(6) && days.has(0)) hit('wknd', l[l.length - 1].date);
  }
  const gold = S.profile.gold || []; xp += gold.length * 100; if (gold.length) hit('gold', gold[0]);
  const coop = Object.keys(S.profile.coop || {}).sort(); xp += coop.length * 200; if (coop.length) hit('coop', coop[0].slice(0, 10)); if (spotXP() >= 100) hit('spot', today());
  const jt = S.profile.joint || []; xp += jt.length * 100; if (jt.length) hit('duo', jt[0]);
  { const gc = gymOn() && gymCur(); if (gc && gymRegular(gc.gym_id).lc >= 8) hit('legend', today()); }
  const first = ws[0], span = first ? daysBetween(first.date, today()) : 0;
  if (span >= 365) hit('year', addDays(first.date, 365));
  const streak = parseInt(streakText(), 10) || 0;
  let tier = TIERS.filter(t => t.xp != null && xp >= t.xp).pop();
  if (span >= 365 && Object.keys(perWeek).length >= 40) tier = TIERS[4];
  const ti = TIERS.indexOf(tier), nextT = ti < 3 ? TIERS[ti + 1] : null;
  // Rest weeks: everyone starts with one, then one more for every 4 full weeks, up to 3 banked.
  const used = (S.profile.restWeeks || []).length, tokens = Math.max(0, Math.min(3, 1 + Math.floor(full / 4) - used));
  // Lift cards: lifts logged in 3+ sessions; rarity rises with how far the best estimated max has come since the first session.
  const deck = Object.keys(X.hist).filter(n => !/ \((L|R)\)$/.test(n) && X.hist[n].length >= 3).map(n => {
    const h = X.hist[n].filter(x => x.e1 > 0); if (h.length < 3) return null;
    const best = h.reduce((a, x) => x.e1 > a.e1 ? x : a), gain = best.e1 / h[0].e1 - 1, r = RARITY.filter(x => gain >= x[1]).pop()[0];
    const top = h.reduce((a, x) => x.top && (!a || x.top.w > a.w || (x.top.w === a.w && x.top.r > a.r)) ? x.top : a, null);
    return { n, e1: best.e1, gain, r, top, s: h.length };
  }).filter(Boolean).sort((a, b) => b.s - a.s).slice(0, 12);
  return (GAME_IX = X, GAME = { n: gold.length + ':' + used + ':' + spotXP(), xp: Math.round(xp + spotXP()), tier, nextT, streak, heat: Math.min(1, streak / 12), stamps: STAMPS.map(([k, t]) => ({ k, t, at: st[k] || null })), deck, tokens, full, backs, ws });
}
// The golden set: one random work set each week (the 3rd to 14th you log), the same pick all week.
function goldenNo(week) { let h = 7; for (const c of week + (USER && USER.id || S.profile.name || '')) h = (h * 31 + c.charCodeAt(0)) >>> 0; return 3 + h % 12; }
function goldenCheck(s) {
  if (!GAME_ON || !A || s.t === 'warm') return;
  const wk = mondayOf(today()), gold = S.profile.gold || []; if (gold.some(d => mondayOf(d) === wk)) return;
  let n = 0; for (const w of Object.values(S.workouts)) if (!w.skipped && mondayOf(w.date) === wk && w.id !== A.id) for (const e of w.ex) n += e.sets.filter(x => validSet(x) && x.done !== false).length;
  for (const e of A.ex) n += e.sets.filter(x => x.done && x.t !== 'warm').length;
  if (n !== goldenNo(wk)) return;
  S.profile.gold = [...gold, today()]; persist('jd/meta');
  setTimeout(() => celebrate({ k: 'amazing', title: 'Golden set', sub: 'This week’s lucky set. +100 XP', note: 'One set a week is golden. You found it.', bits: 60, ms: 4000 }), 900);
}
// Ghost race: beat the same set from last time and you pass your ghost.
function ghostCheck(e, si, s) {
  if (!GAME_ON || s.t === 'warm') return false;
  const l = lastSession(e.name), g = l && l.sets.filter(x => x.t !== 'warm')[e.sets.filter(x => x.t !== 'warm').indexOf(s)];
  if (!g || !validSet(g) || !validSet(s)) return false;
  if (s.w > g.w || (s.w === g.w && s.r > g.r)) { toast(`<b>Passed your ghost</b> · last time ${esc(setStr(g))}`, 2400); return true; }
  return false;
}
function comebackNote(w) {
  if (!GAME_ON || !w) return '';
  const ws = ix().ws.filter(x => !x.skipped), i = ws.findIndex(x => x.id === w.id), p = i > 0 ? ws[i - 1] : null;
  return p && daysBetween(p.date, w.date) >= 14 ? 'Welcome back. +150 XP' : '';
}
const tierCls = g => `tier-${g.tier.k}`;
function tierLine(g) { return g.nextT ? `${n0(g.xp)} XP · ${n0(g.nextT.xp - g.xp)} to ${g.nextT.n}` : g.tier.k === 'black' ? `${n0(g.xp)} XP · a year of training` : `${n0(g.xp)} XP · Black card after a year of training`; }
function gameRow() {
  if (!GAME_ON) return '';
  const g = game();
  return `<button class="xr gm-row" data-a="rewards"><i class="gm-chip ${tierCls(g)}"></i><span class="grow">Card and rewards<span class="s">${g.tier.n} · ${tierLine(g)}</span></span>${I.right}</button>`;
}
function viewRewards() {
  const g = game(), c = idCard(), ti = TIERS.indexOf(g.tier), lo = g.tier.xp || 0, frac = g.nextT ? (g.xp - lo) / (g.nextT.xp - lo) : 1;
  const got = g.stamps.filter(s => s.at).length, U0 = U();
  const posters = [[10, 'w'], [25, 'w'], [50, 'w'], [100, 'w'], [250, 'w'], [100000, 'v'], [1000000, 'v']].map(([n, k]) => {
    const tot = k === 'w' ? g.ws.length : g.ws.reduce((a, w) => a + wVol(w), 0); return tot >= n ? { n, k, t: k === 'w' ? n + ' workouts' : n0(n) + ' kg lifted' } : null; }).filter(Boolean);
  return `<div class="stack">${backBtn('Me')}<div class="top pt0"><div><div class="eyebrow">Profile</div><h1>Card and rewards</h1></div></div>
  <div class="gm-card ${tierCls(g)}" style="--heat:${g.heat.toFixed(2)}"><img class="idc" alt="Your ID card" src="${idSrc(idFront(c, ID_CODE, U0, ID_PHOTO, g.tier.n.toUpperCase()))}"></div>
  <div class="card"><div class="row between"><b>${g.tier.n}</b><span class="cap num">${n0(g.xp)} XP</span></div>
    <div class="gm-bar"><i style="width:${(frac * 100).toFixed(1)}%"></i></div>
    <div class="cap mt2">${g.nextT ? `${n0(g.nextT.xp - g.xp)} XP to ${g.nextT.n}.` : g.tier.k === 'black' ? 'Black card: a year of training.' : 'Train for a year to get the Black card.'} ${g.streak ? `${plural(g.streak, 'week')} in a row: the edge of your card glows brighter each week.` : 'Train weeks in a row and the edge of your card starts to glow.'}</div>
    <div class="gm-tiers">${TIERS.map((t, i) => `<span class="${i <= ti ? 'on' : ''}"><i class="gm-chip tier-${t.k}"></i>${t.n.replace(' card', '')}</span>`).join('')}</div>
    <div class="cap mt2">Sets 10 XP · PRs 50 · full weeks 100 · golden set 100 · coming back after a break 150 · co-op mission 200 · training with a friend 100 · each friend who cheers your post 5</div></div>
  ${(() => { const se = seasonNow(), sx = xpBetween(se.start, today()), fr = (FRIENDS || []).filter(f => f.stat && f.stat.g && +f.stat.g.sk === se.i).map(f => ({ n: ((f.card || {}).n || 'Friend').split(' ')[0], x: +f.stat.g.sx || 0 })), all = [{ n: 'You', x: sx, me: 1 }, ...fr].sort((a, b) => b.x - a.x);
    return `<section><div class="sgh">Season ${se.i + 1} · ${esc(se.name)}</div><div class="card"><div class="row between"><b>${n0(sx)} XP this season</b><span class="cap">${plural(se.left, 'day')} left</span></div><div class="cap mt1">8-week seasons. Everyone starts from zero together.</div>${all.length > 1 ? all.slice(0, 6).map((r, i) => `<div class="row between gm-lb ${r.me ? 'me' : ''}"><span>${i + 1}. ${esc(r.n)}</span><b class="num">${n0(r.x)}</b></div>`).join('') : ''}</div></section>`; })()}
  <section><div class="sgh">Passport · ${got} of ${g.stamps.length}</div><div class="card"><div class="gm-stamps">${g.stamps.map(s => `<div class="gm-stamp ${s.at ? 'on' : ''}"><b>${esc(s.t)}</b><span>${s.at ? esc(fmtDate(s.at, { y: true })) : 'Not yet'}</span></div>`).join('')}</div></div></section>
  <section><div class="sgh">Your deck · ${g.deck.length} lift cards</div>${g.deck.length ? `<div class="gm-deck">${g.deck.map((d, i) => `<button class="gm-lc r-${d.r.toLowerCase()}" data-a="liftCard" data-k="${i}"><span class="gm-r">${d.r}</span><b>${esc(d.n)}</b><span class="num">${d.top ? esc(setStr(d.top)) : ''}</span><span class="cap">Best est. max ${n0(d.e1)} ${U0}</span><span class="cap">${d.gain > 0 ? '+' + Math.round(d.gain * 100) + '% since your first session' : 'First sessions logged'}</span></button>`).join('')}</div><div class="cap mt2">Tap a card to share it. Rarity goes up as your best lift grows.</div>` : '<div class="card cap">Log a lift in 3 sessions to get its card.</div>'}</section>
  <section><div class="sgh">Rest weeks</div><div class="card"><b>${plural(g.tokens, 'rest week')} banked</b><div class="cap mt1">Sick or away? A rest week keeps your streak safe. You get one more for every 4 full weeks, up to 3.</div></div></section>
  <section><div class="sgh">Share</div><div class="sgrp">
    <button class="xr" data-a="wrapped"><span class="grow">Your year so far<span class="s">Top lift, total lifted, busiest month. Updates every week.</span></span>${I.right}</button>
    <button class="xr" data-a="beforeAfter"><span class="grow">Before and after<span class="s">Your first month next to your last 30 days</span></span>${I.right}</button>
    ${posters.map(p => `<button class="xr" data-a="poster" data-k="${p.k}${p.n}"><span class="grow">Milestone poster<span class="s">${esc(p.t)}</span></span>${I.right}</button>`).join('')}
  </div>${posters.length ? '' : '<div class="sgf">Milestone posters unlock at 10 workouts.</div>'}</section>
</div>`;
}
// Story-sized pictures (1080 × 1920) in the theme's colours.
async function gameCanvas(title, kicker, rows) {
  const W = 1080, H = 1920, { c, g, k, F, RR, sp, mark, S0 } = await shareStage(W, H, title), { fam, ink, dim, acc, card, line } = S0;
  const fitF = (t, wt, px, max, min = 28) => { for (; px > min; px -= 4) { g.font = F(wt, px, fam); if (g.measureText(t).width <= max) break; } return px; };
  mark(72, 128, ink, .9);
  g.font = F(900, 150, fam); const lines = wrapCanvas(g, String(title), W - 144).slice(0, 3), lh = lines.length > 2 ? 124 : 160;
  const tw = (W - 144 - 24) / 2, th = 250, nr = Math.ceil(Math.min(4, rows.length) / 2), block = 60 + lines.length * lh + 56 + nr * th + (nr - 1) * 24;
  let y = Math.max(240, 200 + (H - 160 - 200 - block) / 2); // centre the block between the logo and the footer
  g.fillStyle = acc; g.font = F(800, 30, fam); g.fillText(sp(String(kicker).toUpperCase(), 6), 72, y + 30); g.letterSpacing = '0px'; y += 60 + lh - 30;
  g.fillStyle = ink; for (const ln of lines) { fitF(ln, 900, lines.length > 2 ? 112 : 150, W - 144, 60); g.fillText(ln, 64, y); y += lh; }
  // stats as 2 × 2 tiles, the same tiles as the monthly report
  const top = y - lh + 86;
  rows.slice(0, 4).forEach(([lab, val], i) => { const x = 72 + (i % 2) * (tw + 24), ty = top + Math.floor(i / 2) * (th + 24), v = String(val);
    g.fillStyle = card; RR(x, ty, tw, th, 28); g.fill(); g.strokeStyle = line; g.lineWidth = 2; g.stroke();
    if (S0.tape) { g.fillStyle = 'rgba(244,183,40,.55)'; g.fillRect(x + tw / 2 - 44, ty - 14, 88, 30); }
    g.fillStyle = i === 0 ? acc : ink; fitF(v, 800, 72, tw - 56); g.fillText(v, x + 28, ty + 130);
    g.fillStyle = dim; fitF(lab, 600, 28, tw - 56, 20); g.fillText(lab, x + 28, ty + 190); });
  g.fillStyle = dim; g.font = F(600, 26, fam); g.textAlign = 'center'; g.fillText(sp(S0.foot, k === 'mono' ? 2 : 0), W / 2, H - 64); g.textAlign = 'left'; g.letterSpacing = '0px';
  return c;
}
function wrapCanvas(g, s, max) { const out = []; let ln = ''; for (const w of String(s).split(' ')) { const t = ln ? ln + ' ' + w : w; if (g.measureText(t).width > max && ln) { out.push(ln); ln = w; } else ln = t; } if (ln) out.push(ln); return out; }
async function shareCanvas(c, name) {
  const blob = await new Promise(r => c.toBlob(r, 'image/png')); if (!blob) return;
  const file = new File([blob], name, { type: 'image/png' });
  try { if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file] }); return; } } catch (e) { if (e && e.name === 'AbortError') return; }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}
function previewShare(c, name, label) {
  const sh = openSheet(`<div class="stack"><img class="sh-prev story" src="${c.toDataURL('image/jpeg', .85)}" alt="${esc(label)}"><button class="btn primary block" id="gm-go">Share</button></div>`, { label, mount: b => { b.querySelector('#gm-go').onclick = () => { closeSheet(sh); shareCanvas(c, name); }; } });
}
function wrappedData(year = today().slice(0, 4)) {
  const ws = ix().ws.filter(w => !w.skipped && w.date.startsWith(year)); if (!ws.length) return null;
  const vol = ws.reduce((a, w) => a + wVol(w), 0), cnt = {}, mon = {}, day = {};
  let heavy = null;
  ws.forEach(w => { mon[w.date.slice(5, 7)] = (mon[w.date.slice(5, 7)] || 0) + 1; const d = parseYmd(w.date).getDay(); day[d] = (day[d] || 0) + 1;
    for (const e of w.ex) { const b = baseName(e.name); cnt[b] = (cnt[b] || 0) + 1; for (const s of e.sets) if (validSet(s) && (!heavy || s.w > heavy.s.w)) heavy = { s, n: b }; } });
  const top = Object.entries(cnt).sort((a, b) => b[1] - a[1])[0], bm = Object.entries(mon).sort((a, b) => b[1] - a[1])[0], bd = Object.entries(day).sort((a, b) => b[1] - a[1])[0];
  const prs = ix().prs.filter(p => p.date.startsWith(year)).length;
  const days = new Set(ws.map(w => w.date)), wk = [...new Set(ws.map(w => mondayOf(w.date)))].sort(), rest = new Set(S.profile.restWeeks || []);
  let best = 0, run = 0, prev = null; // longest run of weeks with a workout (rest weeks bridge, like the streak)
  for (const m of wk) { if (prev) { let q = addDays(prev, 7); while (q < m && rest.has(q)) q = addDays(q, 7); run = q === m ? run + 1 : 1; } else run = 1; best = Math.max(best, run); prev = m; }
  return { year, n: ws.length, vol, top: top && top[0], topN: top && top[1], heavy, month: MON[+bm[0] - 1], monthN: bm[1], day: WD[bd[0]], prs, days, streak: best };
}
// Wrapped (v191, Job 14 Nov): the year as one Story picture in the theme's colours: big numbers in two columns and a
// grid of every day you trained. Shows on Today from 26 December to 7 January, and any time under Rewards → Share.
const wrapYear = (t = today()) => t.slice(5) >= '12-26' ? t.slice(0, 4) : t.slice(5) <= '01-07' ? String(+t.slice(0, 4) - 1) : t.slice(0, 4);
// Year card on the theme's share art, like every other card (Job, 11 Dec: the flat one was plain)
async function wrappedCanvas(d, done) {
  const W = 1080, H = 1920, { c, g, k, F, RR, sp, mark, S0 } = await shareStage(W, H, String(d.year)), { fam, ink, dim, acc, card, line } = S0;
  const fitF = (t, wt, px, max, min = 28) => { for (; px > min; px -= 4) { g.font = F(wt, px, fam); if (g.measureText(t).width <= max) break; } return px; };
  const box = (x, y, w, h) => { g.fillStyle = card; RR(x, y, w, h, 28); g.fill(); g.strokeStyle = line; g.lineWidth = 2; g.stroke(); if (S0.tape) { g.fillStyle = 'rgba(244,183,40,.55)'; g.fillRect(x + w / 2 - 44, y - 14, 88, 30); } };
  mark(72, 128, ink, .9);
  const cs = 13, gap = 2.6, gw = 53 * (cs + gap), gh = 7 * (cs + gap); g.font = F(700, 38, fam);
  const hl = wrapCanvas(g, heavyLine(d.vol), W - 144).slice(0, 2), block = 250 + 3 * 190 + 48 + 24 + (d.heavy ? 154 : 0) + gh + 176 + hl.length * 50;
  const o = Math.max(0, (H - 160 - 200 - block) / 2) - 60; // centre between the logo and the footer
  g.fillStyle = acc; g.font = F(800, 30, fam); g.fillText(sp((done ? 'Your year in the gym' : 'Your year so far').toUpperCase(), 6), 72, 290 + o); g.letterSpacing = '0px';
  g.fillStyle = ink; const title = done ? `Your ${d.year}` : `${d.year} so far`; fitF(title, 900, 150, W - 144, 80); g.fillText(title, 64, 440 + o);
  // six stats as 2 × 3 tiles
  const stats = [['Workouts', n0(d.n)], ['Lifted', `${n0(d.vol)} ${U()}`], ['Longest streak', plural(d.streak, 'week')], ['PRs', n0(d.prs)], ['Top lift', d.top || '—'], ['Favourite day', d.day]];
  const tw = (W - 144 - 24) / 2, th = 190, t0 = 510 + o;
  stats.forEach(([lab, v], i) => { const x = 72 + (i % 2) * (tw + 24), y = t0 + Math.floor(i / 2) * (th + 24); box(x, y, tw, th);
    g.fillStyle = i === 0 ? acc : ink; fitF(String(v), 800, 64, tw - 56); g.fillText(String(v), x + 28, y + 100); g.fillStyle = dim; g.font = F(600, 28, fam); g.fillText(lab, x + 28, y + 152); });
  let y = t0 + 3 * th + 2 * 24 + 24;
  if (d.heavy) { box(72, y, W - 144, 130); g.fillStyle = dim; g.font = F(600, 28, fam); g.fillText('Heaviest set', 100, y + 54); const t = `${d.heavy.n} · ${setStr(d.heavy.s)}`; g.fillStyle = ink; fitF(t, 800, 44, W - 200); g.fillText(t, 100, y + 106); y += 130 + 24; }
  // every day of the year: 53 columns of weeks, Monday on top
  box(72, y, W - 144, gh + 120);
  const x0 = (W - gw) / 2, y0 = y + 36, m0 = mondayOf(d.year + '-01-01');
  for (let i = 0; i < 53 * 7; i++) { const day = addDays(m0, i); if (!day.startsWith(d.year)) continue; const on = d.days.has(day);
    g.fillStyle = on ? acc : line; RR(x0 + Math.floor(i / 7) * (cs + gap), y0 + (i % 7) * (cs + gap), cs, cs, 3); g.fill(); }
  g.fillStyle = dim; g.font = F(600, 28, fam); g.fillText(`${plural(d.days.size, 'day')} trained`, x0, y0 + gh + 56); y += gh + 120 + 56;
  g.fillStyle = ink; g.font = F(700, 38, fam); hl.forEach((ln, i) => g.fillText(ln, 72, y + i * 50));
  g.fillStyle = dim; g.font = F(600, 26, fam); g.textAlign = 'center'; g.fillText(sp(S0.foot, k === 'mono' ? 2 : 0), W / 2, H - 64); g.textAlign = 'left'; g.letterSpacing = '0px';
  return c;
}
function openWrapped(year) {
  const y = year || wrapYear(), d = wrappedData(y); if (!d) return toast('Log a workout this year first.');
  const done = y < today().slice(0, 4) || today().slice(5) >= '12-26';
  wrappedCanvas(d, done).then(c => previewShare(c, `jobdone-${y}.png`, done ? `Your ${y}` : 'Your year so far'));
}
// Resolution tracker (v191): all of January, how the new year is going against your weekly target. Quitter's Day
// (the second Friday of January) gets its own line. Counts only; no advice.
const quitDay = y => { const d = parseYmd(y + '-01-01'); const k = (5 - d.getDay() + 7) % 7; return addDays(y + '-01-01', k + 7); };
function newYearCards(t = today()) {
  let out = '';
  const wy = wrapYear(t);
  if ((t.slice(5) >= '12-26' || t.slice(5) <= '01-07') && wrappedData(wy)) out += `<button class="card tl ny-card" data-a="wrapped" data-k="${wy}"><div class="row between"><div><div class="eyebrow">Wrapped</div><div class="mt1 f17 fw6">Your ${wy} in the gym</div><div class="cap">Workouts, kg lifted, your streak and every day you trained</div></div>${I.right}</div></button>`;
  if (t.slice(5, 7) === '01') {
    const y = t.slice(0, 4), n = ix().ws.filter(w => !w.skipped && w.date.startsWith(y) && w.date <= t).length, day = daysBetween(y + '-01-01', t) + 1;
    const plan = Math.max(1, Math.round((S.profile.weeklyTarget || 4) * day / 7));
    const line = t === quitDay(y) ? (n ? 'Still going. Today is the day most people quit.' : 'Today is the day most people quit. One workout and you’re not most people.') : n >= plan ? 'Right on track.' : `Day ${day} of ${y}.`;
    out += `<div class="card ny-card"><div class="eyebrow">${y} so far</div><div class="row between mt1"><div><span class="mid num">${n}</span><span class="unit">/ ${plan} planned</span></div><span class="cap">${plural(S.profile.weeklyTarget || 4, 'workout')} a week</span></div><div class="cap mt1">${line}</div></div>`;
  }
  return out;
}
function openBeforeAfter() {
  const ws = ix().ws.filter(w => !w.skipped); if (ws.length < 4) return toast('Log a few more workouts first.');
  const f0 = ws[0].date, m1 = ws.filter(w => daysBetween(f0, w.date) < 30), l30 = ws.filter(w => daysBetween(w.date, today()) < 30);
  if (daysBetween(f0, today()) < 45) return toast('Come back after your second month.');
  const st = l => ({ n: l.length, vol: l.reduce((a, w) => a + wVol(w), 0), best: l.reduce((a, w) => Math.max(a, ...w.ex.map(e => maxE1(e.sets))), 0) });
  const a = st(m1), b = st(l30), g = game();
  gameCanvas('Then and now', `${fmtDate(f0, { y: true })} → today`, [['Workouts in a month', `${a.n} → ${b.n}`], ['Lifted in a month', `${n0(a.vol)} → ${n0(b.vol)} ${U()}`], ['Best estimated max', `${n0(a.best)} → ${n0(b.best)} ${U()}`], ['Card', `Bronze → ${g.tier.n}`]]).then(cv => previewShare(cv, 'jobdone-then-now.png', 'Before and after'));
}
function openPoster(k) {
  const n = +k.slice(1), w = k[0] === 'w', g = game();
  const tot = w ? `${n} workouts` : `${n0(n)} ${U()} lifted`;
  gameCanvas(tot, 'Milestone', [['Card', g.tier.n], ['Workouts so far', g.ws.length], ['Week streak', g.streak], w ? ['Total lifted', `${n0(g.ws.reduce((a, x) => a + wVol(x), 0))} ${U()}`] : ['That’s like', heavyLine(n)]]).then(cv => previewShare(cv, `jobdone-${k}.png`, 'Milestone poster'));
}
function openLiftCard(i) {
  const d = game().deck[+i]; if (!d) return;
  gameCanvas(d.n, `${d.r} lift card`, [['Best set', d.top ? setStr(d.top) : '—'], ['Best estimated max', `${n0(d.e1)} ${U()}`], ['Progress', d.gain > 0 ? `+${Math.round(d.gain * 100)}% since the first session` : 'Just getting started'], ['Sessions', d.s]]).then(cv => previewShare(cv, 'jobdone-lift-card.png', 'Lift card'));
}

// ---------- Game layer batch 2 (Job, 13 Nov): friends. Rides on the stat friends already get (jobdone_stat), so no new tables.
// g.xp / g.t = XP and tier, g.wb = weeks trained (newest first, 26), g.ss = sets this week, g.mu = push/pull/legs/core share, g.dw = days a week.
function myGameStat() {
  if (!GAME_ON) return null;
  const G = game(), m = mondayOf(today()), weeks = new Set(G.ws.map(w => mondayOf(w.date))), rw = new Set(S.profile.restWeeks || []);
  let wb = ''; for (let i = 0, x = m; i < 26; i++, x = addDays(x, -7)) wb += weeks.has(x) ? '1' : rw.has(x) ? 'r' : '0';
  const ss = G.ws.filter(w => mondayOf(w.date) === m).reduce((a, w) => a + w.ex.reduce((b, e) => b + e.sets.filter(s => validSet(s) && s.done !== false).length, 0), 0);
  const mu = { Push: 0, Pull: 0, Legs: 0, Core: 0 }; let t = 0;
  G.ws.filter(w => daysBetween(w.date, today()) < 28).forEach(w => w.ex.forEach(e => { const k = MU_GROUP[exInfo(e.name).muscle]; if (k) { const n = e.sets.filter(validSet).length; mu[k] += n; t += n; } }));
  for (const k in mu) mu[k] = t ? Math.round(mu[k] / t * 100) : 0;
  const se = seasonNow(), T0 = today();
  return { xp: G.xp, t: G.tier.k, wb, ss, mu, dw: S.profile.weeklyTarget || 3, mo: G.ws.filter(w => ymOf(w.date) === ymOf(T0)).length,
    wx: xpBetween(m, T0), mx: xpBetween(T0.slice(0, 8) + '01', T0), mk: T0.slice(0, 7), sk: se.i, sx: xpBetween(se.start, T0), ...gymStatBits() };
}
// Spotter points: 5 XP for every friend who reacts to or comments on your posts. Posts vanish after a day or two,
// so each post's count is kept on the phone (best seen), and the total only goes up.
function spotSeen(feed) {
  if (!GAME_ON || !USER || !Array.isArray(feed)) return;
  const sp = S.profile.spot = S.profile.spot || {}; let ch = false;
  for (const p of feed) if (p.user_id === USER.id) {
    const n = Math.max(0, Object.values(p.reacts || {}).reduce((a, v) => a + (+v || 0), 0) - (p.mine ? 1 : 0)) + (p.comments || []).filter(c => c.u !== USER.id).length;
    if (n > (sp[p.id] || 0)) { sp[p.id] = Math.min(50, n); ch = true; }
  }
  const keys = Object.keys(sp); if (keys.length > 400) { const old = keys.slice(0, keys.length - 400), tot = old.reduce((a, k) => a + sp[k], 0); old.forEach(k => delete sp[k]); sp._old = (sp._old || 0) + tot; } // keep it small, keep the total
  if (ch) { GAME = null; persist('jd/meta'); }
}
const spotXP = () => { const sp = S.profile.spot || {}; return Object.values(sp).reduce((a, v) => a + (+v || 0), 0) * 5; };
// Duo streak: weeks in a row you both trained (a rest week counts for whoever took it).
function duoStreak(a, b) { let k = 0; const on = c => c === '1' || c === 'r'; let i = a[0] === '1' && b[0] === '1' ? 0 : 1; for (; i < Math.min(a.length, b.length); i++) { if (!on(a[i]) || !on(b[i])) break; if (a[i] === '1' && b[i] === '1') k++; } return k; }
// Training match: how alike your muscle mix and days a week are, as a percentage.
function trainMatch(a, b) {
  const K = ['Push', 'Pull', 'Legs', 'Core'], dot = K.reduce((s, k) => s + (a.mu[k] || 0) * (b.mu[k] || 0), 0), na = Math.hypot(...K.map(k => a.mu[k] || 0)), nb = Math.hypot(...K.map(k => b.mu[k] || 0));
  if (!na || !nb) return null;
  const mix = dot / na / nb, days = 1 - Math.min(1, Math.abs((a.dw || 3) - (b.dw || 3)) / 4);
  return Math.round((mix * .75 + days * .25) * 100);
}
const COOP_GOAL = 30;
function duoSheet(f) {
  const me = myGameStat(), them = f.stat && f.stat.g, n = esc(((f.card || {}).n || 'Your friend').split(' ')[0]);
  if (!them) return confirmSheet({ title: `${n} hasn’t updated yet`, body: `Once ${n} opens the newest version of Job’s Done, you’ll see your duo streak, a shared mission and how you compare.`, ok: 'OK', key: false });
  const sameWeek = f.stat.w === mondayOf(today()), ts = sameWeek ? +them.ss || 0 : 0, together = me.ss + ts, done = together >= COOP_GOAL, duo = duoStreak(me.wb, them.wb || ''), match = trainMatch(me, them);
  if (done) { const c = S.profile.coop = S.profile.coop || {}; const k = mondayOf(today()) + ':' + f.id; if (!c[k]) { c[k] = 1; persist('jd/meta'); } }
  const coopN = Object.keys(S.profile.coop || {}).filter(k => k.endsWith(':' + f.id)).length;
  const rows = [['Workouts this month', me.mo, +them.mo || 0], ['Week streak', parseInt(streakText(), 10) || 0, +f.stat.k || 0], ['Sets this week', me.ss, ts], ['XP', me.xp, +them.xp || 0]];
  const wins = rows.reduce((a, r) => a + (r[1] > r[2] ? 1 : r[1] < r[2] ? -1 : 0), 0);
  const tn = (TIERS.find(t => t.k === them.t) || TIERS[0]).n;
  openSheet(`<div class="stack"><div><div class="eyebrow">You and ${n}</div><h2 class="mt1">${duo ? `${plural(duo, 'week')} together` : 'Start a duo streak'}</h2>
    <div class="cap mt1">${duo ? 'Weeks in a row you both trained. Miss a week and you both lose it.' : 'Both train this week and your duo streak starts.'}</div></div>
    <div class="card"><div class="row between"><b>This week’s mission</b><span class="cap num">${done ? `${together} sets · goal ${COOP_GOAL}` : `${together} of ${COOP_GOAL} sets`}</span></div>
      <div class="gm-bar"><i style="width:${Math.min(100, together / COOP_GOAL * 100).toFixed(1)}%"></i></div>
      <div class="cap mt2">${done ? `Done. You both get the co-op badge${coopN > 1 ? ` (${coopN} so far)` : ''}.` : `${COOP_GOAL} sets between you this week. You’ve done ${me.ss}, ${n} has done ${ts}.`}</div></div>
    <div class="card"><div class="row between"><b>Face-off</b><span class="cap">${wins > 0 ? 'You’re ahead' : wins < 0 ? n + ' is ahead' : 'Dead even'}</span></div>
      <div class="gm-vs"><span></span><b>You</b><b>${n}</b>${rows.map(([k, a, b]) => `<span class="cap">${k}</span><b class="num ${a > b ? 'win' : ''}">${n0(a)}</b><b class="num ${b > a ? 'win' : ''}">${n0(b)}</b>`).join('')}
      <span class="cap">Card</span><b>${esc(game().tier.n)}</b><b>${esc(tn)}</b></div></div>
    ${match != null ? `<div class="card"><div class="row between"><b>Training match</b><b class="num gm-match">${match}%</b></div><div class="cap mt1">How alike your last 4 weeks look: push, pull, legs and core, and days a week.${match >= 70 ? ' You’d make good gym partners.' : ''}</div></div>` : ''}
    <button class="btn block" data-a="closeSheet">Close</button></div>`, { label: 'You and ' + n });
}

// ---------- Game layer batch 3 (Job, 13 Nov): train together, seasons, gym Regulars, gym board, gym vs gym, crews ----------
// Train together: tap Train together on a friend's card (or Join on their invite). Both phones share live progress through
// the stat friends already get (stat.lv), so it needs no new tables. The friend sees "Sam is training with you · Join".
// Parties (Job, 13 Nov): train with up to 5 friends at once. A.party = [{ id, n }]. Everyone's phone shares stat.lv.party,
// so anyone invited sees the whole group and can join; joining brings in the others you're friends with.
const PARTY_MAX = 5;
let PARTY_NEXT = (() => { try { const p = JSON.parse(localStorage.getItem('jd-party') || 'null'); return p && Date.now() - p.t < 4 * 36e5 && Array.isArray(p.list) ? p.list : null; } catch (e) { return null; } })();
let PARTY_HOST_NEXT = null; // who invited you, for the workout that's about to start
function setPartyNext(list) { PARTY_NEXT = list; try { list ? localStorage.setItem('jd-party', JSON.stringify({ list, t: Date.now() })) : localStorage.removeItem('jd-party'); } catch (e) {} }
const partyIds = () => A && Array.isArray(A.party) ? A.party.map(x => x.id) : [];
// Everyone you trained with: the party now plus friends who left partway with sets logged (they're on the team card too)
const partyAll = () => A ? [...(A.party || []), ...(A.gone || []).filter(g => g.s && !(A.party || []).some(p => p.id === g.id))] : [];
const pName = f => ({ id: f.id, n: ((f.card || {}).n || 'Friend').split(' ')[0].slice(0, 20) });
function mergeParty(a, b) { const out = [...(a || [])]; for (const x of b) if (!out.some(y => y.id === x.id) && (!USER || x.id !== USER.id)) out.push(x); return out.slice(0, PARTY_MAX); }
function trainWith(f, also = [], host) {
  const add = [f, ...also].filter(Boolean).map(pName), names = add.map(x => x.n).join(', ');
  const xs = host && Array.isArray(host.xs) ? host.xs.map(String).filter(Boolean) : [];
  const canSwap = !A || !A.ex.some(e => e.sets.some(x => x.done)); // nothing ticked yet, so switching loses nothing
  if (A) { A.party = mergeParty(A.party, add); if (!A.partyHost) A.partyHost = host ? f.id : USER && USER.id; if (A.turns == null) A.turns = true; } // turns on by default (Job, 15 Nov)
  else { setPartyNext(mergeParty([], add)); PARTY_HOST_NEXT = host ? f.id : null; const sp = nextSplit(); startWorkout(xs.length ? null : sp ? sp.id : null); if (xs.length && SHEETS.length) closeSheet(); } // close the empty-workout exercise picker
  if (xs.length && canSwap) useHostWorkout(host, xs);
  else if (xs.length) toast('You’ve already logged sets, so you keep your own workout.');
  if (A && !host) A.ptAt = Date.now(); // a fresh invite: shows again to someone who left earlier
  if (A) { touchA(); statSync(); openWk(); }
  if (A && host && Array.isArray(host.ss)) whenClear(() => A && A.view !== 'summary' && syncAsk(f, host), 1500);
  if (A && A.gone) A.gone = A.gone.filter(g => !add.some(x => x.id === g.id));
  if (INBOX_ON) { clearTimeout(INBOX_T); INBOX_T = setTimeout(inboxPoll, 15000); }
  toast(host ? `Joined ${esc(add[0].n)}’s party` : `Training with ${esc(names)}. They can join from their app.`);
}
// Match the friend you joined (Job, 15 Nov): their set count per lift and their rest, for this workout only.
function syncAsk(f, l) {
  if (!A) return;
  const n = esc(((f.card || {}).n || 'Your friend').split(' ')[0]), ss = l.ss || [], diffs = [];
  (l.xs || []).forEach((x, i) => { const t = +ss[i], e = A.ex.find(y => baseName(y.name).slice(0, 26) === x); if (!e || !t) return; const w = e.sets.filter(z => z.t !== 'warm').length; if (w !== t) diffs.push([e, t, w]); });
  const rs = +l.rs || 0, myRs = A.restAll || restFor((curLift() || A.ex[0] || {}).name || ''), restDiff = rs > 0 && rs !== myRs;
  if (!diffs.length && !restDiff) return;
  const same = a => a.every(x => x === a[0]), t = diffs.map(d => d[1]), w = diffs.map(d => d[2]);
  // a small table, not sentences (Job, 15 Nov)
  const rows = [...(!diffs.length ? [] : same(t) && same(w) ? [['Sets per lift', w[0], t[0]]] : diffs.slice(0, 5).map(([e, c, m]) => [esc(baseName(e.name)), m, c])),
    ...(restDiff ? [['Rest', fmtRest(myRs), fmtRest(rs)]] : [])];
  const body = `<span class="mt-tbl"><span></span><b>You</b><b>${n}</b>${rows.map(([k, me, them]) => `<span>${k}</span><span class="num">${me}</span><span class="num">${them}</span>`).join('')}</span><span class="mt-note">Applies to this workout only. Your plan is unchanged.</span>`;
  confirmSheet({ title: `Match ${n}?`, body, ok: `Match ${n}`, no: 'Keep mine', key: null,
    onOk: () => { if (!A) return; diffs.forEach(([e, c]) => setCount(e, c)); if (restDiff) A.restAll = rs; touchA(); statSync(); openWk(); toast(`Matched ${n}`); } });
}
// Adds sets copied from the last one, or drops sets you haven't ticked from the end. Ticked sets are never removed.
function setCount(e, t) {
  const w = () => e.sets.filter(x => x.t !== 'warm');
  while (w().length < t) { const p = e.sets[e.sets.length - 1] || {}; e.sets.push({ w: p.w ?? null, r: p.r ?? null, t: 'work', done: false }); }
  while (w().length > t) { const i = e.sets.map(x => x.t !== 'warm' && !x.done).lastIndexOf(true); if (i < 0) break; e.sets.splice(i, 1); }
}
// Same rest: the host's rest time for everyone. Otherwise a rest you matched when you joined.
function partyRest() {
  if (!A || !USER) return 0;
  const h = partyHostId();
  if (h !== USER.id && partyIds().includes(h)) { const l = liveOf((FRIENDS || []).find(x => x.id === h)); if (l && l.sr && +l.rs) return +l.rs; }
  return A.restAll || 0;
}
// A friend has moved on to a later lift while you still have sets left on yours (Job, 15 Nov).
function catchUp() {
  const me = curLift(); if (!me || !A.party) return '';
  const myI = A.ex.indexOf(me), mine = baseName(me.name).slice(0, 26);
  for (const m of A.party) {
    const l = liveOf((FRIENDS || []).find(x => x.id === m.id)); if (!l || !lvParty(l).includes(USER.id) || !l.cur || l.cur === mine) continue;
    const ti = A.ex.findIndex(e => baseName(e.name).slice(0, 26) === l.cur); if (ti <= myI) continue;
    const k = m.id + '|' + l.cur; if (A.cuOff === k) continue;
    const left = me.sets.filter(x => !x.done && x.t !== 'warm').length, n = esc(String(m.n || 'Friend').split(' ')[0]);
    return `<div class="pt-catch"><div class="cap"><b>${n}’s on ${esc(l.cur)}.</b> You have ${plural(left, 'set')} of ${esc(baseName(me.name))} left.</div><div class="pt-acts"><button class="pt-pill" data-a="cuGo" data-i="${ti}">Do ${esc(l.cur)} now</button><button class="pt-pill quiet" data-a="cuOff" data-k="${esc(k)}">Keep going</button></div></div>`;
  }
  return '';
}
// Their last set in your row (Job, 21 Nov): what a friend in the party just did on this lift, and if their weight is
// the same as your next set, the plates can stay on.
function ptLastSet(e) {
  if (!A || !A.party || !USER) return '';
  const nm = baseName(e.name).slice(0, 26), nx = e.sets.find(x => !x.done && x.t !== 'warm');
  return A.party.map(m => { const l = liveOf((FRIENDS || []).find(x => x.id === m.id)); if (!l || !lvParty(l).includes(USER.id) || l.ex !== nm || !l.last) return '';
    const same = nx && nx.w != null && l.lw != null && +l.lw === +nx.w;
    return `<div class="pt-last cap"><span class="pt-av live">${pInit(m.n)}</span><span class="ell">${esc(String(m.n || 'Friend').split(' ')[0])}: <b class="num">${esc(l.last)}</b>${same ? ' · same weight, leave the plates on' : ''}</span></div>`; }).join('');
}
// Spot me and reactions (Job, 21 Nov) ride on your live stat like the rest of the party, so the server checks who sees them.
const PT_SEEN = {}, PT_RX = ['👊', '🔥'];
function partyEvents() {
  if (!A || !A.party || !USER) return;
  const fresh = t => t && Math.abs(Date.now() - t) < 3 * 6e4;
  for (const m of A.party) {
    const l = liveOf((FRIENDS || []).find(x => x.id === m.id)); if (!l || !lvParty(l).includes(USER.id)) continue;
    const n = esc(String(m.n || 'Friend').split(' ')[0]);
    const rx = l.rx; if (rx && rx.to === USER.id && fresh(+rx.at) && PT_SEEN[m.id + 'r'] !== +rx.at) { PT_SEEN[m.id + 'r'] = +rx.at; toastLater(`${n} sent you ${PT_RX.includes(rx.e) ? rx.e : '👊'}`); }
    if (fresh(+l.sm) && PT_SEEN[m.id + 's'] !== +l.sm) { PT_SEEN[m.id + 's'] = +l.sm; buzz([60, 40, 60]); try { SOUNDS.rest(); } catch (e) {} toastLater(`${n} needs a spot`, 4000); } // last, so it wins over a reaction
  }
}
// Party streak (Job, 21 Nov): workouts together and weeks in a row with each friend, from your own history.
function partyStreak(id) {
  const ws = ix().ws.filter(w => !w.skipped && (w.party || []).some(p => p.id === id));
  const wk = new Set(ws.map(w => mondayOf(w.date))); let k = 0, m = mondayOf(today());
  if (!wk.has(m)) m = addDays(m, -7); while (wk.has(m)) { k++; m = addDays(m, -7); }
  return { n: ws.length, k };
}
// Party next to your totals on the finish page; their numbers are the last ones their phone sent.
function partySum(d) {
  const P = partyAll();
  if (!P.length) return '';
  const rows = P.map(m => { const f = (FRIENDS || []).find(x => x.id === m.id), l = liveOf(f), pf = pfOf(f); return l && lvParty(l).includes(USER.id) ? [m.n, +l.v || 0, +l.n || 0, l.xs || [], m.id] : pf ? [m.n, +pf.v || 0, +pf.n || 0, [], m.id] : m.s ? [m.n, m.v || 0, m.s, [], m.id] : null; }).filter(Boolean);
  if (!rows.length) return '';
  const both = [...new Set(A.ex.filter(e => e.sets.some(x => x.done)).map(e => baseName(e.name)))].filter(x => rows.some(r => r[3].includes(x.slice(0, 26))));
  const li = (n, v, c, id) => { const st = id ? partyStreak(id) : null; return `<div class="li"><div class="grow"><div class="t ell">${esc(n)}</div>${st && st.n > 1 ? `<div class="s cap">${st.n} workouts together${st.k > 1 ? ` · ${st.k} weeks in a row` : ''}</div>` : ''}</div><span class="num cap">${dvol(v)} ${U()} · ${plural(c, 'set')}</span></div>`; };
  return `<div class="card"><div class="card-h"><span class="eyebrow">Party</span></div><div class="list">${li('You', d.vol, d.sets)}${rows.map(r => li(String(r[0] || 'Friend').split(' ')[0], r[1], r[2], r[4])).join('')}</div>${both.length ? `<div class="cap mt2">Together: ${esc(both.slice(0, 4).join(', '))}${both.length > 4 ? ` +${both.length - 4}` : ''}</div>` : ''}</div>`;
}
// Same split as the friend who invited you (Job, 13 Nov: Mikey joined a Pull and got his own Full body).
const short26 = n => baseName(n).slice(0, 26);
function exFull(x) { // the live stat cuts names at 26 characters; find the real exercise so history and muscles line up
  if (x.length < 26) return x;
  return [...(S.customEx || []).map(e => e.name), ...Object.keys(ix().hist).map(baseName), ...LIB.map(e => e.name)].find(n => short26(n) === x) || x;
}
function useHostWorkout(host, xs) {
  const mine = S.splits.find(sp => sp.name.toLowerCase() === String(host.sp || '').toLowerCase());
  A.splitId = mine ? mine.id : null; A.splitName = String(host.sp || 'Workout').slice(0, 40);
  A.ex = xs.flatMap(n => { const m = mine ? mine.ex.filter(e => short26(e.name) === n) : []; // both sides of a one-arm lift
    return m.length ? m.map(e => newExEntry(eqPref(e.name), e.sets, e.rest, e.note, mine)) : [newExEntry(eqPref(exFull(n)))]; });
  A.orig = A.ex.map(e => e.name);
}
function liveStat() {
  const ids = partyIds(); if (!ids.length || A.practice) return null;
  const done = A.ex.flatMap(e => e.sets.filter(s => s.done && s.t !== 'warm').map(s => ({ e: e.name, s, at: s.at || 0 }))).sort((a, b) => b.at - a.at)[0];
  const xs = A.ex.map(e => baseName(e.name).slice(0, 26)).filter((x, i, a) => a.indexOf(x) === i).slice(0, 10);
  const ti = myTurnInfo();
  const wk = e => e.sets.filter(s => s.t !== 'warm'), ss = xs.map(x => { const e = A.ex.find(y => baseName(y.name).slice(0, 26) === x); return e ? wk(e).length : 0; });
  const v = Math.round(A.ex.reduce((a, e) => a + exVol(e.sets.filter(s => s.done && s.t !== 'warm')), 0));
  return { party: ids, with: ids[0], xs, ss, rs: A.restAll || restFor((curLift() || A.ex[0] || {}).name || ''), sr: A.sameRest ? 1 : 0, wt: A.wait ? 1 : 0, pr: A.goFirst || 0, v, tt: A.turns ? 1 : 0, nr: A.turns && A.calm ? 1 : 0, h: A.partyHost || (USER && USER.id), pt: A.ptAt || 0, cur: ti ? ti.cur : '', c: ti ? ti.c : 0, t: ti ? ti.t : 0, n: A.ex.reduce((a, e) => a + e.sets.filter(s => s.done && s.t !== 'warm').length, 0), sp: String(A.splitName || '').slice(0, 30), ex: done ? baseName(done.e).slice(0, 30) : '', last: done ? setStr(done.s) : '', lw: done && done.s.w != null ? +done.s.w : null, re: REST && !REST.paused && REST.end > Date.now() ? Math.round(REST.end) : 0, sm: A.sm || 0, rx: A.rx || null, at: Date.now() };
}
// ---------- Taking turns (v181, Job 14 Nov) ----------
// Everyone in the party with Taking turns on who is on the same lift goes in order: the host first, then the rest.
// Whose turn = whoever has ticked the fewest work sets on that lift (ties go in order); anyone who has done all their
// sets on it drops out, so different set counts just work. Undo moves the turn back by itself, and someone who leaves
// or goes quiet drops out. Skip only changes this phone: it counts the person whose turn it is as having gone.
const curLift = () => (A && A.ex.find(x => x.sets.some(y => !y.done && y.t !== 'warm'))) || null;
function myTurnInfo() { const e = curLift(); if (!e) return null; const w = e.sets.filter(x => x.t !== 'warm'); return { cur: baseName(e.name).slice(0, 26), c: w.filter(x => x.done).length, t: w.length }; }
function turnPick(ppl) { const left = ppl.filter(x => x.c < x.t); if (!left.length) return null; const m = Math.min(...left.map(x => x.c)); return left.find(x => x.c === m); }
function turnState() {
  if (!A || !A.turns || !USER || !Array.isArray(A.party) || !A.party.length) return null;
  const me = myTurnInfo(); if (!me) return null;
  const hs = [A.partyHost || USER.id], sk = A.turnSkip && A.turnSkip.cur === me.cur ? A.turnSkip.k : {};
  const ppl = [{ id: USER.id, n: 'You', c: A.wait ? me.t : me.c, t: me.t, pr: A.goFirst || 0 }];
  for (const m of A.party) { const l = liveOf((FRIENDS || []).find(x => x.id === m.id)); if (l && lvParty(l).includes(USER.id) && l.h) hs.push(String(l.h)); if (l && l.tt && !l.wt && l.cur === me.cur && lvParty(l).includes(USER.id)) ppl.push({ id: m.id, n: m.n, c: +l.c || 0, t: +l.t || 0, pr: +l.pr || 0 }); }
  const host = hs.sort()[0]; // two people who invited each other both think they're host: every phone picks the same one, so turns agree
  if (ppl.length < 2) return { lift: me.cur, waiting: true };
  ppl.forEach(x => { x.c += sk[x.id] || 0; });
  ppl.sort((a, b) => (b.pr || 0) - (a.pr || 0) || (a.id === host ? -1 : b.id === host ? 1 : a.id < b.id ? -1 : 1));
  const now = turnPick(ppl); if (!now) return null;
  const next = turnPick(ppl.map(x => x === now ? { ...x, c: x.c + 1 } : x));
  return { lift: me.cur, now, next: next && next.id !== now.id ? next : null, mine: now.id === USER.id, ppl };
}
// No rush (Job, 14 Nov): for a joint session where you talk between sets. Whoever started the party sets it and
// everyone follows: no rest timer, no buzz, pop-up or push when it's your turn, just one soft sound and the bar.
const partyHostId = () => A && (A.partyHost || (USER && USER.id));
function noRush() {
  if (!A || !A.turns || !USER) return false;
  if (partyHostId() === USER.id) return !!A.calm;
  const l = liveOf((FRIENDS || []).find(x => x.id === A.partyHost)); return !!(l && l.nr);
}
let TURN_WAS = null;
// Called after every refresh and every tick: says "Your turn" when it comes back to you, and pings the next person.
function turnWatch(ticked) {
  const ts = turnState(), was = TURN_WAS; TURN_WAS = ts && ts.now ? { id: ts.now.id, lift: ts.lift } : null;
  if (!ts || !ts.now) return;
  if (ts.mine && was && was.id !== USER.id && was.lift === ts.lift) {
    REST = null; try { SOUNDS.rest(); } catch (e) {}
    if (!noRush()) { buzz([30, 60, 30]); if (!(A && A.open)) toast(`Your turn · ${esc(ts.lift)}`); } // the bar at the bottom already says it
    if (A && A.open) renderWorkout();
  }
  if (ticked && !ts.mine && !noRush() && HOSTED && USER && !DEMO) gymRpc('jobdone_turn_ping', { p_to: ts.now.id }).catch(() => {}); // a push for a locked phone
}
// The order from whoever is up now: pick, count their set, pick again (so set counts and ties play out the same way)
function turnQueue(ts) { let ppl = ts.ppl.map(x => ({ ...x })); const out = []; for (let i = 0; i < ppl.length * 2 && out.length < ppl.length; i++) { const n = turnPick(ppl); if (!n) break; if (!out.some(x => x.id === n.id)) out.push(n); n.c++; } return out; }
// First letter, digit or emoji (Job, 9 Dec sim): a name like "<Zoë>" showed "<", and an emoji was cut in half.
function pInit(n) { const m = String(n || '').match(/\p{L}|\p{N}|\p{Extended_Pictographic}/u); return esc(m ? m[0].toUpperCase() : '?'); }
// The turn sits in a bar at the bottom of the workout (Job, 14 Nov), above the rest timer when one is running.
function turnDock() {
  if (!A || !A.turns) return '';
  const ts = turnState(); if (!ts || ts.waiting || !ts.now) return '';
  const q = turnQueue(ts), me = ts.ppl.find(x => x.id === USER.id), setNo = me ? Math.min(me.c + 1, me.t) : 0;
  const after = q.slice(1).map(x => x.id === USER.id ? 'you' : esc(x.n));
  return `<div class="pt-dock${ts.mine ? ' me' : ''}${REST ? ' up' : ''}" role="status"><span class="pt-av now big">${ts.mine ? 'You' : pInit(ts.now.n)}</span><span class="t"><b>${ts.mine ? 'Your turn' : esc(ts.now.n) + '’s turn'}</b><span class="cap">${noRush() ? 'No rush · ' : ''}${esc(ts.lift)}${ts.mine && me ? ` · set ${setNo} of ${me.t}` : ''}${after.length ? ' · then ' + after.join(', ') : ''}</span></span>${ts.mine ? '' : `<button class="btn sm" data-a="turnSkip" data-id="${esc(ts.now.id)}">Skip</button>`}</div>`;
}
const liveOf = f => { const l = f && f.stat && f.stat.lv; return l && (l.party || l.with) && Date.now() - (+l.at || 0) < 45 * 6e4 ? l : null; };
const lvParty = l => Array.isArray(l.party) ? l.party : [l.with];
const pfOf = f => { const x = f && f.stat && f.stat.pf; return x && A && USER && Array.isArray(x.p) && x.p.includes(USER.id) && +x.at > (A.start || 0) ? x : null; }; // a friend's finished party numbers
// Leaving a party (Job, 9 Dec): no Rejoin. Their invite stays hidden until they invite you again (stat.lv.pt moves on).
const ptLeft = () => { try { return JSON.parse(localStorage.getItem('jd-ptleft') || '[]').filter(x => x && x.id); } catch (e) { return []; } };
// Finishing or discarding counts as leaving: friends still training list you for a moment, and that isn't an invite.
function ptLeave() { if (!A) return; const ids = [...partyIds(), ...(A.gone || []).map(g => g.id)]; if (!ids.length) return; const at = Date.now();
  try { localStorage.setItem('jd-ptleft', JSON.stringify([...ptLeft().filter(x => !ids.includes(x.id)), ...ids.map(id => ({ id, at }))])); } catch (e) {} }
const ptHidden = (id, l, left = ptLeft()) => left.some(x => x.id === id && x.at >= (+l.pt || 0));
// Someone started a party with you in it and you haven't joined yet.
function joinBanner() {
  if (!GAME_ON || !HOSTED || !USER || !Array.isArray(FRIENDS)) return '';
  const left = ptLeft(), still = left.filter(x => { const l = liveOf(FRIENDS.find(f => f.id === x.id)); return l && lvParty(l).includes(USER.id); }); // forget once their party ends
  if (still.length !== left.length) try { localStorage.setItem('jd-ptleft', JSON.stringify(still)); } catch (e) {}
  const mine = partyIds(), f = FRIENDS.find(x => { const l = liveOf(x); return l && lvParty(l).includes(USER.id) && !mine.includes(x.id) && !ptHidden(x.id, l, still); }); if (!f) return '';
  const n = esc(((f.card || {}).n || 'A friend').split(' ')[0]), l = liveOf(f), size = lvParty(l).length + 1;
  return `<div class="card row between g3 join-card"><span class="row g2"><i class="live-dot"></i><span><b>${n} invited you to train</b><span class="cap" style="display:block">${esc(l.sp || 'Workout')}${size > 2 ? ` · ${size} people` : ''} · ${plural(+l.n || 0, 'set')} so far</span></span></span><button class="btn sm primary" data-a="joinFriend" data-id="${esc(f.id)}">Join</button></div>`;
}
// Party in the workout header (Job, 14 Nov): one small line of faces; tap it to open each friend's last set and the buttons.
function partnerStrip() {
  const P = A && Array.isArray(A.party) ? A.party : []; if (!P.length) return '';
  const info = P.map(m => { const f = (FRIENDS || []).find(x => x.id === m.id), l = liveOf(f); return { m, l, joined: !!(l && USER && lvParty(l).includes(USER.id)) }; });
  const ts = A.turns ? turnState() : null;
  const faces = info.slice(0, 4).map(x => `<span class="pt-av${x.joined ? ' live' : ''}">${pInit(x.m.n)}</span>`).join('');
  const sum = `Party of ${P.length + 1}${A.turns ? ts && ts.waiting ? ' · turns on, waiting' : noRush() ? ' · turns, no rush' : ' · turns on' : ''}`;
  const open = A.partyOpen ? `<div class="pt-open"><div class="pt-chips">${info.map(x => `<span class="pt-chip2"><span class="pt-av${x.joined ? ' live' : ''}">${pInit(x.m.n)}</span>${esc(x.m.n)} ${x.joined ? (x.l.last ? `<b class="num">${esc(x.l.last)}</b>` : `<span class="cap">${plural(+x.l.n || 0, 'set')}</span>`) + (+x.l.re > Date.now() ? ` <span class="cap pt-rest">resting <span class="num" data-left="${+x.l.re}">${fmtRest(Math.round((+x.l.re - Date.now()) / 1000))}</span></span>` : '') + PT_RX.map(e => `<button class="pt-rx" data-a="ptReact" data-id="${esc(x.m.id)}" data-k="${e}" aria-label="Send ${e} to ${esc(x.m.n)}">${e}</button>`).join('') : '<span class="cap">invited</span>'}</span>`).join('')}</div>
    ${ts && ts.waiting ? `<div class="cap pt-wait">Turns start when a friend with turns on is on ${esc(ts.lift)} too.</div>` : ''}
    <div class="pt-acts"><button class="pt-pill${A.turns ? ' on' : ''}" data-a="turnsToggle" aria-pressed="${A.turns ? 'true' : 'false'}">Take turns</button><button class="pt-pill" data-a="spotMe">Spot me</button><button class="pt-pill" data-a="partySet">${I.dots || '⋯'} Party settings</button></div></div>` : '';
  return `<div class="partner"><button class="pt-sum" data-a="partyFold" aria-expanded="${A.partyOpen ? 'true' : 'false'}"><span class="pt-faces">${faces}</span><span class="cap">${sum}</span><i class="pt-chev">${I.down}</i></button>${open}${catchUp()}</div>`;
}
const PARTY_VOICE = { mono: ['Assemble the team', 'Pick who’s in on this one.'], cliffs: ['Rope up', 'Pick who climbs with you today.'], climb: ['Who’s spotting you?', 'Pick your gym buddies for today.'], spidey: ['Call in backup', 'Pick who’s on patrol with you.'] };
function partyAddSheet() {
  const have = partyIds(), room = PARTY_MAX - have.length, fr = (FRIENDS || []).filter(f => !have.includes(f.id) && !(f.card || {}).hidden);
  if (!fr.length) return toast(FRIENDS && FRIENDS.length ? 'All your friends are in already.' : 'Add a friend first.');
  if (room <= 0) return toast(`A party fits ${PARTY_MAX + 1} people.`);
  const pick = [], [title, sub] = A ? ['Add to your party', 'They get a Join button in their app.'] : (PARTY_VOICE[theme()] || PARTY_VOICE.mono);
  const first = f => esc(((f.card || {}).n || 'Friend').split(' ')[0]);
  const goTxt = () => { const n = pick.map(id => first(fr.find(f => f.id === id))); const w = n.length > 2 ? `${n[0]}, ${n[1]} +${n.length - 2}` : n.join(' and ');
    return n.length ? `${A ? 'Add' : 'Start with'} ${w}` : 'Pick at least one'; };
  // you plus every slot left in the party: picked faces fill in from the left
  const lineup = () => myFace('pt-me') + [...Array(have.length)].map(() => '<i class="pt-slot on"></i>').join('') + pick.map(id => { const f = fr.find(x => x.id === id), c = f.card || {}; return face(c.n, c.hidden ? null : f.photo, c.t); }).join('') + [...Array(room - pick.length)].map(() => '<i class="pt-slot"></i>').join('');
  const sh = openSheet(`<div class="pt-sheet"><div class="pt-hd"><div><h2>${esc(title)}</h2><p class="cap m0">${esc(sub)}</p></div><span class="pt-count num" id="pt-count">${have.length + 1} of ${PARTY_MAX + 1}</span></div>
    <div class="pt-line" id="pt-line" aria-hidden="true">${lineup()}</div>
    <div class="pt-grid" role="group" aria-label="Friends">${fr.map(f => { const c = f.card || {}, st = frStatus(f), on = ['gym', 'done', 'rest'].includes(st.c);
      return `<button class="pt-pick" data-pa="${esc(f.id)}" aria-pressed="false"><span class="pt-pav">${face(c.n, c.hidden ? null : f.photo, c.t)}<i class="pt-ok" aria-hidden="true"></i>${on ? `<i class="pt-st ${st.c}" aria-hidden="true"></i>` : ''}</span><b>${first(f)}</b>${on ? `<span class="cap">${st.c === 'gym' ? 'At the gym' : st.c === 'done' ? 'Trained' : 'Resting'}</span>` : ''}</button>`; }).join('')}</div>
    <button class="btn primary block" id="pa-go" disabled>Pick at least one</button></div>`, { label: title, mount: b => {
    const go = b.querySelector('#pa-go'), line = b.querySelector('#pt-line'), cnt = b.querySelector('#pt-count');
    b.addEventListener('click', e => {
      if (e.target.closest('#pa-go')) { if (!pick.length || go.disabled) return; go.disabled = true; const sel = pick.map(id => fr.find(f => f.id === id)); closeSheet(sh); trainWith(sel[0], sel.slice(1)); return; }
      const x = e.target.closest('[data-pa]'); if (!x) return; const id = x.dataset.pa, i = pick.indexOf(id);
      if (i >= 0) pick.splice(i, 1); else if (pick.length < room) pick.push(id); else return toast(`The party’s full at ${PARTY_MAX + 1}.`);
      x.setAttribute('aria-pressed', i < 0); go.disabled = !pick.length; go.textContent = goTxt();
      line.innerHTML = lineup(); cnt.textContent = `${have.length + pick.length + 1} of ${PARTY_MAX + 1}`;
    });
  } });
}
// Someone who joined and then left (Job, 15 Nov): their stat stops listing you, so drop them instead of showing them forever.
function partyPrune() {
  if (!A || !Array.isArray(A.party) || !Array.isArray(FRIENDS)) return;
  const gone = [], fin = [], came = [];
  A.party = A.party.filter(p => { const f = FRIENDS.find(x => x.id === p.id), l = liveOf(f), inIt = l && lvParty(l).includes(USER.id);
    if (inIt) { if (!p.in) came.push(p.n || 'A friend'); p.in = 1; p.v = +l.v || 0; p.s = +l.n || 0; p.sp = l.sp || ''; return true; } const pf = pfOf(f); if ((p.in || pf) && f && f.stat) { if (pf) { p.v = +pf.v || 0; p.s = +pf.n || 0; } gone.push(p.n || 'A friend'); if (pf || (p.sp && (f.stat.tr || []).includes(p.sp))) fin.push(p.n || 'A friend'); A.gone = [...(A.gone || []).filter(g => g.id !== p.id), p]; return false; } return true; });
  const back = FRIENDS.filter(f => { const l = liveOf(f); return l && lvParty(l).includes(USER.id) && !partyIds().includes(f.id) && !(A.gone || []).some(g => g.id === f.id) && (A.pcodeUntil || 0) > Date.now(); }); // party code only: someone who left needs a new invite
  if (back.length && A.party.length < PARTY_MAX) { A.party = mergeParty(A.party, back.map(pName)); A.gone = (A.gone || []).filter(g => !back.some(f => f.id === g.id)); touchA(); statSync(); toastLater(`${esc(pName(back[0]).n.split(' ')[0])} joined`); }
  if (came.length && !gone.length) { touchA(); if (partyHostId() === USER.id) toastLater(`${esc(String(came[0]).split(' ')[0])}${came.length > 1 ? ` and ${came.length - 1} more` : ''} joined`); } // the host hears who's in
  if (!gone.length) return;
  if (A.party.length && !A.party.some(p => p.id === A.partyHost) && A.partyHost !== USER.id) { A.partyHost = [USER.id, ...A.party.filter(p => p.in).map(p => p.id)].sort()[0]; if (A.partyHost === USER.id) toastLater('You’re running the party now'); } // the host left: lowest id of those who joined takes over (someone only invited can't run it)
  if (!A.party.length) { delete A.party; delete A.partyHost; delete A.turns; delete A.turnSkip; }
  touchA(); statSync(); toastLater(`${esc(String(gone[0]).split(' ')[0])}${gone.length > 1 ? ` and ${gone.length - 1} more` : ''} ${fin.length === gone.length ? (gone.length > 1 ? 'finished' : 'finished their workout') : 'left the party'}`);
}
const NUDGE_AT = {};
// Everything but Take turns lives here (Job, 15 Nov: too many buttons on top). Each row does its thing and closes the sheet.
function partySetSheet() {
  if (!A) return;
  const host = partyHostId() === USER.id, ts = turnState(), P = A.party || [];
  const row = (a, t, d, on, extra = '') => `<button class="li pt-row" data-ps="${a}" ${extra}><div class="grow"><div class="t">${t}</div><div class="s cap">${d}</div></div>${on === undefined ? '' : `<span class="cap${on ? ' acc' : ''}">${on ? 'On' : 'Off'}</span>`}</button>`;
  const rows = [
    P.length < PARTY_MAX ? row('partyAdd', 'Add a friend', 'They get a Join button in their app.') : '',
    P.length < PARTY_MAX && HOSTED && !DEMO ? row('partyCode', 'Party code', '4 letters for a gym buddy who isn’t your friend yet.') : '',
    A.turns && host ? row('noRush', 'No rush', 'No rest timer or buzz. Everyone follows.', !!A.calm) : '',
    host ? row('sameRest', 'Same rest', 'Everyone uses your rest time.', !!A.sameRest) : '',
    A.turns ? row('waitMe', 'Wait for me', 'Turns skip you until you’re back.', !!A.wait) : '',
    A.turns ? row('goFirst', 'Go first', 'You take the next set.') : '',
    ts && ts.now && !ts.mine && !ts.waiting ? row('nudge', `Nudge ${esc(String(ts.now.n).split(' ')[0])}`, 'A ping saying it’s their turn.', undefined, `data-id="${esc(ts.now.id)}"`) : '',
    row('partnerEnd', 'Leave party', 'Your sets stay in this workout.')].join('');
  const sh = openSheet(`<div class="stack"><h2>Party settings</h2><div class="list">${rows}</div></div>`, { label: 'Party settings', mount: b => {
    b.querySelectorAll('[data-ps]').forEach(el => el.onclick = () => { closeSheet(sh); setTimeout(() => ACT[el.dataset.ps](el), 50); }); } });
}
// Party code (Job, 15 Nov): 4 letters that work for 2 hours. Typing it in Add a friend makes you friends and joins the party.
async function partyCodeSheet() {
  if (!A) return;
  let c; try { c = await gymRpc('jobdone_party_code_make'); } catch (e) { return toast('Couldn’t make a code. Check your connection.'); }
  A.pcodeUntil = Date.now() + 2 * 3600e3; touchA(); if (INBOX_ON) inboxPoll();
  openSheet(`<div class="stack"><h2>Party code</h2><b class="num" style="font-size:56px;letter-spacing:.12em">${esc(c)}</b><p class="m0 sec">Your gym buddy types this in Add a friend. You become friends and they join this workout. It works for 2 hours.</p><button class="btn block primary" data-a="closeSheet">Done</button></div>`, { label: 'Party code' });
}
async function partyCodeUse(v) {
  const r = await gymRpc('jobdone_party_code_use', { p_code: v }) || {};
  if (r.none) return toast('That party code didn’t work. It may have run out.'); if (r.self) return toast('That’s your own party code.'); if (r.full) return toast('You have 200 friends already.');
  await friendsLoad(true); const f = (FRIENDS || []).find(x => x.id === r.host);
  if (!f) return toast(`You and ${esc(r.n || 'your friend')} are friends now.`);
  ACT.joinFriend({ dataset: { id: f.id } });
}
// ---------- Seasons: 8 weeks each, starting Monday 2 Nov 2026. XP earned in the season; everyone starts at zero together.
const SEASON0 = '2026-11-02', SEASON_NAMES = ['Winter Arc', 'Spring Build', 'Summer Cut', 'Iron Autumn', 'New Year Grind', 'Base Camp'];
function seasonNow(d = today()) {
  const i = Math.max(0, Math.floor(daysBetween(SEASON0, d) / 56)), start = addDays(SEASON0, i * 56), end = addDays(start, 55);
  return { i, name: SEASON_NAMES[i % SEASON_NAMES.length], start, end, left: daysBetween(d, end) + 1 };
}
function xpBetween(a, b) { // sets and PRs in a date range
  const X = ix(), prBy = {}; X.prs.forEach(p => { prBy[p.wid] = (prBy[p.wid] || 0) + 1; });
  return X.ws.filter(w => !w.skipped && w.date >= a && w.date <= b).reduce((t, w) => t + w.ex.reduce((s, e) => s + e.sets.filter(x => validSet(x) && x.done !== false).length, 0) * 10 + (prBy[w.id] || 0) * 50, 0);
}
// Regular: 3+ sessions at your home gym this week. Local Legend: 3+ a week for 8 weeks in a row.
function gymRegular(gid) {
  if (!gid) return { lc: 0, label: '' };
  const per = {}; ix().ws.filter(w => !w.skipped && w.gym === gid).forEach(w => { const k = mondayOf(w.date); per[k] = (per[k] || new Set()).add(w.date); });
  let lc = 0, m = mondayOf(today()); if (!(per[m] && per[m].size >= 3)) m = addDays(m, -7);
  while (per[m] && per[m].size >= 3) { lc++; m = addDays(m, -7); }
  return { lc, label: lc >= 8 ? 'Local Legend' : lc >= 1 ? 'Regular' : '' };
}
function gymStatBits() {
  const g = gymOn() && gymCur(); if (!g) return {};
  const gid = g.gym_id, mc = {};
  ix().ws.filter(w => !w.skipped && w.gym === gid && daysBetween(w.date, today()) < 90).forEach(w => new Set(w.ex.map(e => baseName(e.name))).forEach(n => { mc[n] = (mc[n] || 0) + 1; }));
  const top = Object.fromEntries(Object.entries(mc).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([k, v]) => [k.slice(0, 24), v]));
  return { gym: gid, lc: gymRegular(gid).lc, mc: top, gb: !!S.profile.gymBoard };
}
// ---------- Gym page: king or queen of the week, Regulars, machine owners, gym vs gym. Needs supabase/gym_game.sql.
let GBOARD = null, GRANKS = null, GBOARD_GYM = null;
async function gymBoardLoad(gid) {
  GBOARD = undefined; GRANKS = undefined; GBOARD_GYM = gid;
  const [b, r] = await Promise.allSettled([gymRpc('jobdone_gym_board', { g: gid }), gymRpc('jobdone_gym_ranks')]);
  if (GBOARD_GYM !== gid) return; // switched branch while this was loading
  GBOARD = b.status === 'fulfilled' ? b.value || [] : 'off'; GRANKS = r.status === 'fulfilled' ? r.value || [] : 'off';
  if (GBOARD === 'off') setTimeout(() => { if (GBOARD === 'off' && GBOARD_GYM === gid) GBOARD = null; }, 60000); // try again next time the page draws
  rerender();
}
const ROYAL = { mono: ['Top agent', 'Top agent'], cliffs: ['King of the hill', 'Queen of the hill'], climb: ['Wall king', 'Wall queen'], spidey: ['King of the city', 'Queen of the city'] };
function gymGameHTML() {
  if (!GAME_ON || !gymOn()) return '';
  const g = gymCur(); if (!g) return '';
  if (GBOARD === null || GBOARD_GYM !== g.gym_id) { gymBoardLoad(g.gym_id); return skCard(4); }
  if (GBOARD === undefined) return skCard(4);
  if (GBOARD === 'off') return '';
  const rows = GBOARD.filter(r => r.wx > 0), top = rows[0], who = r => r.n ? esc(r.n) : 'A member';
  const own = {}; for (const r of GBOARD) if (r.n && r.mc) for (const [k, v] of Object.entries(r.mc)) if (+v >= 3 && (!own[k] || +v > own[k].v)) own[k] = { v: +v, n: r.n };
  const owned = Object.entries(own).sort((a, b) => b[1].v - a[1].v).slice(0, 6);
  const me = GBOARD.find(r => r.mine), reg = gymRegular(g.gym_id);
  const ranks = Array.isArray(GRANKS) ? GRANKS : [], myRank = ranks.findIndex(r => r.gym_id === g.gym_id);
  const crown = (ROYAL[theme()] || ROYAL.mono)[0];
  return `<div class="card"><div class="card-h"><span class="eyebrow">This week at ${esc(g.brand)}</span><span class="cap">resets Monday</span></div>
    ${top ? `<div class="row g3 gm-king"><span class="gm-crown" aria-hidden="true">${embSVG('crown', 26)}</span><div class="grow"><b>${who(top)}</b><div class="cap">${esc(crown)}${top.lc >= 8 ? ' · Local Legend' : top.lc >= 1 ? ' · Regular' : ''} · ${n0(top.wx)} XP this week</div></div></div>` : '<div class="cap">No XP at this gym yet this week. First set takes the crown.</div>'}
    ${rows.slice(1, 5).map((r, i) => `<div class="row between gm-lb ${r.mine ? 'me' : ''}"><span>${i + 2}. ${who(r)}${r.lc >= 8 ? ' · Local Legend' : r.lc >= 1 ? ' · Regular' : ''}</span><b class="num">${n0(r.wx)}</b></div>`).join('')}
    ${me ? `<div class="cap mt2">You: ${n0(me.wx)} XP this week${reg.label ? ' · ' + reg.label : ''}.</div>` : ''}
    <label class="row between mt2 cap"><span>Show my name on this board</span><input type="checkbox" class="cbox" data-a="gymBoardOn" ${S.profile.gymBoard ? 'checked' : ''}></label></div>
  ${owned.length ? `<div class="card"><div class="card-h"><span class="eyebrow">Machine owners</span><span class="cap">most sessions, 90 days</span></div>${owned.map(([k, o]) => `<div class="row between gm-lb"><span>${esc(k)}</span><span class="cap">owned by <b>${esc(o.n)}</b> · ${o.v}</span></div>`).join('')}</div>` : ''}
  ${ranks.length ? `<div class="card"><div class="card-h"><span class="eyebrow">Gym vs gym · ${esc(MON[new Date().getMonth()])}</span><span class="cap">${myRank >= 0 ? `you’re #${myRank + 1}` : 'top 20'}</span></div>${ranks.slice(0, 5).map((r, i) => `<div class="row between gm-lb ${r.gym_id === g.gym_id ? 'me' : ''}"><span>${i + 1}. ${esc(r.name)}</span><span class="cap num">${n0(r.xp)} XP · ${plural(r.people, 'member')}</span></div>`).join('')}
    ${myRank >= 5 ? `<div class="row between gm-lb me"><span>${myRank + 1}. ${esc(ranks[myRank].name)}</span><span class="cap num">${n0(ranks[myRank].xp)} XP</span></div>` : ''}</div>` : ''}`;
}
// ---------- Crews: 3 to 6 friends, a name and an emblem; the crew card adds up everyone's week.
let CREWS = null;
const CREW_EMB = { bolt: 'M13 2L4 14h6l-1 8 9-12h-6z', peak: 'M3 20l6-10 4 6 2-3 6 7z', crown: 'M3 18h18l-2-10-4 4-3-6-3 6-4-4z', star: 'M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z', flame: 'M12 3c1 4 5 5 5 10a5 5 0 01-10 0c0-2 1-3 2-4 0 2 1 3 2 3 0-3-1-5 1-9z', shield: 'M12 3l8 3v6c0 5-4 8-8 9-4-1-8-4-8-9V6z' };
const embSVG = (k, s = 22) => `<svg viewBox="0 0 24 24" width="${s}" height="${s}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="${CREW_EMB[k] || CREW_EMB.bolt}"/></svg>`;
async function crewsLoad() { CREWS = undefined; try { CREWS = await gymRpc('jobdone_crew_mine') || []; } catch (e) { CREWS = 'off'; } rerender(); }
function crewsHTML() {
  if (!GAME_ON || !HOSTED || !USER) return '';
  if (CREWS === null) { crewsLoad(); return skCard(1); }
  if (CREWS === undefined) return skCard(1);
  if (CREWS === 'off') return '';
  const wk = mondayOf(today());
  if (!CREWS.length) return `<button class="card xr cr-start" data-a="crewNew"><span class="grow">Start a crew</span>${I.right}</button>`; // one row until there's a crew (Job, 11 Dec)
  return `<div class="card"><div class="card-h"><span class="eyebrow">Crews</span><button class="cap mh32" data-a="crewNew">New crew</button></div>
    ${CREWS.length ? CREWS.map(c => { const ms = c.members || [], inn = ms.filter(m => m.in), sets = inn.reduce((a, m) => a + (m.w === wk && m.g ? +m.g.ss || 0 : 0), 0), xp = inn.reduce((a, m) => a + (m.g ? +m.g.wx || 0 : 0), 0);
      return c.accepted ? `<div class="crew"><span class="crew-emb">${embSVG(c.emblem)}</span><div class="grow"><b>${esc(c.name)}</b><div class="cap">${inn.map(m => esc(m.n)).join(', ')} · ${plural(sets, 'set')} this week · ${n0(xp)} XP</div></div><button class="link cap" data-a="crewLeave" data-id="${esc(c.crew_id)}">Leave</button></div>`
        : `<div class="crew"><span class="crew-emb">${embSVG(c.emblem)}</span><div class="grow"><b>${esc(c.name)}</b><div class="cap">Invite from your friends</div></div><button class="btn sm primary" data-a="crewYes" data-id="${esc(c.crew_id)}">Join</button><button class="btn sm ghost" data-a="crewNo" data-id="${esc(c.crew_id)}">No</button></div>`; }).join('')
      : '<div class="cap">Start a crew with 2 to 5 friends. Your crew card adds up everyone’s week.</div>'}</div>`;
}
function crewNewSheet() {
  const fr = (FRIENDS || []).filter(f => !(f.card || {}).hidden); if (fr.length < 2) return toast('Add at least 2 friends first.');
  let emb = 'bolt'; const pick = new Set();
  const sh = openSheet(`<div class="stack"><h2>New crew</h2><input class="input" id="cr-n" maxlength="30" placeholder="Crew name">
    <div class="chips wrap">${Object.keys(CREW_EMB).map(k => `<button class="chip ${k === emb ? 'on' : ''}" data-emb="${k}" aria-label="${k}">${embSVG(k, 20)}</button>`).join('')}</div>
    <div class="cap">Pick 2 to 5 friends</div><div class="list">${fr.map(f => `<label class="li"><div class="grow t">${esc((f.card || {}).n || 'Friend')}</div><input type="checkbox" class="cbox" data-cf="${esc(f.id)}"></label>`).join('')}</div>
    <button class="btn primary block" id="cr-go">Send invites</button></div>`, { label: 'New crew', mount: b => {
    b.addEventListener('click', e => { const x = e.target.closest('[data-emb]'); if (x) { emb = x.dataset.emb; b.querySelectorAll('[data-emb]').forEach(y => y.classList.toggle('on', y === x)); } });
    b.addEventListener('change', e => { const x = e.target.closest('[data-cf]'); if (x) x.checked ? pick.add(x.dataset.cf) : pick.delete(x.dataset.cf); });
    const go = b.querySelector('#cr-go'); go.onclick = async () => { const n = b.querySelector('#cr-n').value.trim(); if (n.length < 2) return toast('Give your crew a name'); if (pick.size < 2 || pick.size > 5) return toast('Pick 2 to 5 friends');
      go.disabled = true; try { await gymRpc('jobdone_crew_create', { p_name: n, p_emblem: emb, p_members: [...pick] }); closeSheet(sh); toast('Invites sent'); crewsLoad(); } catch (e) { go.disabled = false; toast(/up to 3|Too many|3 to 6/.test(e.message) ? esc(e.message) : 'Couldn’t make the crew. Try again.'); } };
  } });
}

// ---------- active workout ----------
// Today's target for a set, from the same set last time, using the rep tiers:
// Reaching the top of your rep range means add weight (aim for the bottom), anything less means same weight, one more rep.
// Rep range (Job, 16 Oct; fixed 7 Nov): the one set in Me wins, then the plan's range for that lift,
// then the range for the experience picked in the intro, then 6 to 9 (the original tiers).
// sp: the split to look in; leave it out to use the workout in progress.
function repRange(name, sp) {
  const r = S.profile.repRange; if (r && r[0] && r[1] > r[0]) return r;
  if (sp === undefined) sp = A && A.splitId && splitById(A.splitId);
  const e = sp && name && sp.ex.find(x => x.name === name);
  if (e && e.repMin > 0 && e.repMax >= e.repMin) return [e.repMin, e.repMax];
  const x = OB_EXP[S.profile.exp]; return x ? [x[2], x[3]] : [6, 9];
}
const TGT_UP = () => U() === 'lb' ? 5 / LB : 2.5;
function targetOf(p, rr = repRange()) {
  if (!p || p.w == null || p.r == null || p.t === 'warm' || S.profile.noTargets) return p ? { w: p.w, r: p.r } : null;
  const [lo, hi] = rr;
  if (p.r >= hi) return { w: Math.round((p.w + TGT_UP()) * 1000) / 1000, r: lo, up: true };
  return { w: p.w, r: p.r + 1 };
}
function newExEntry(name, nSets, rest, tip, sp) {
  // A new attachment starts from the same lift's untagged numbers, so you don't type them in again.
  const last = lastSession(name) || (attOf(name) ? lastSession(withAtt(name, null)) : null), rr = repRange(name, sp);
  const src = last ? last.sets : [];
  const n = Math.max(nSets || 0, src.length) || 2;
  const sets = [];
  for (let i = 0; i < n; i++) {
    const p = src[i] || src[src.length - 1], t = targetOf(p, rr);
    sets.push({ w: t ? t.w : null, r: t ? t.r : null, t: p && p.t === 'warm' ? 'warm' : 'work', done: false, ...(t && (t.up || t.r !== p.r) ? { tg: 1 } : {}) });
  }
  const pin = gymPin(name); if (pin) sets.forEach(t => { if (t.t !== 'warm') { t.w = pin; delete t.tg; } });
  return { name, rest: rest || S.profile.defaultRest, tip: tip || '', note: '', sets, key: uid() };
}
function startWorkout(splitId, date, practice, lifts, title) {
  if (A) { openWk(); return; }
  const sp = splitId ? splitById(splitId) : null;
  A = { id: uid(), splitId: sp ? sp.id : null, splitName: sp ? sp.name : 'Workout', start: Date.now(), touched: Date.now(), ex: sp ? sp.ex.map(e => newExEntry(eqPref(e.name), e.sets, e.rest, e.note, sp)) : [], orig: sp ? sp.ex.map(e => e.name) : [], view: 'log', ...(practice ? { practice: true } : {}) };
  if (date && date !== today()) A.date = date;
  if (GAME_ON && !practice) { const gc = gymOn() && gymCur(); if (gc) A.gym = gc.gym_id; if (sp && curBucket() !== 'main') A.ex = sp.ex.map(e => newExEntry(eqPref(e.name), e.sets, e.rest, e.note, sp)); if (PARTY_NEXT) { A.party = PARTY_NEXT.slice(0, PARTY_MAX); A.partyHost = PARTY_HOST_NEXT || (USER && USER.id); PARTY_HOST_NEXT = null; A.turns = true; setPartyNext(null); } } // used once (8 Dec: it stuck for 4 hours, so the next solo workout became a party)
  persist('jd/active'); openWk(); if (!practice) atGymAsk();
  if (lifts) { A.ex = lifts.map(n => newExEntry(eqPref(n), 3)); A.splitName = title || 'Workout'; touchA(); }
  else if (!sp) pickExercise(name => { A.ex.push(newExEntry(eqPref(name))); touchA(); });
}
// Pick muscles (GymMane idea, Job 5 Dec): tap muscles on the body map, get a workout of lifts you already do for them,
// then Job's foundation lifts, then the rest of the library. Bodyweight-only moves only if you've done them before.
const musOf = x => (Object.entries(PK_MUS).find(([, v]) => v.slice(1).includes(x)) || [''])[0]; // PK_MUS is defined further down
const FOUND = ['Chest Fly', 'Incline Press', 'Lat Pulldown', 'Wide-Grip Row', 'Close-Grip Row', 'Shoulder Press', 'Lateral Raise', 'Preacher Curl', 'Tricep Pushdown', 'Overhead Tricep Extension', 'Leg Press', 'Leg Extension', 'Leg Curl', 'Stiff-Leg Deadlift', 'Adductor', 'Abductor', 'Calf Raise'];
function musclePlan(groups) {
  const used = {}; for (const [n, h] of Object.entries(ix().hist)) { const b = baseName(n); used[b] = (used[b] || 0) + h.length; }
  const per = groups.length === 1 ? 4 : groups.length === 2 ? 3 : Math.max(1, Math.floor(8 / groups.length));
  const out = [];
  for (const g of groups) {
    const ok = n => exInfo(n).muscle === g && !out.includes(n);
    const mine = Object.keys(used).filter(ok).sort((a, b) => used[b] - used[a]);
    const rest = [...FOUND, ...LIB.filter(e => e.equip !== 'bodyweight').map(e => e.name)].filter(n => ok(n) && !mine.includes(n));
    out.push(...[...new Set([...mine, ...rest])].slice(0, per));
  }
  return out.slice(0, 8);
}
function openMusclePick() {
  if (!BODY) { howtoFor(''); return toast('Loading the body map, try again in a second.'); }
  const sel = new Set();
  const fig = (parts, outline, vb) => `<svg class="bm mp-fig" viewBox="${vb}"><path class="bm-o" d="${outline}"/>${parts.map(m => ['l', 'r'].map(sd => m[sd].map(d => `<path class="${musOf(m.s) ? 'bm-n mp-tap' : 'bm-n'}" ${musOf(m.s) ? `data-mg="${musOf(m.s)}"` : ''} d="${d}"/>`).join('')).join('')).join('')}</svg>`;
  const sh = openSheet(`<div class="stack"><h2>Pick muscles</h2><div class="cap">Tap the front or back. Tap again to unpick.</div>
    <div class="bm-row mp-row">${fig(BODY.f, BODY.of, '0 0 724 1448')}${fig(BODY.b, BODY.ob, '724 0 724 1448')}</div>
    <div class="mp-chips" id="mp-chips"></div><div class="cap" id="mp-list"></div>
    <button class="btn primary block" id="mp-go" disabled>Tap a muscle first</button></div>`, { label: 'Pick muscles', mount: b => {
    const draw = () => {
      b.querySelectorAll('[data-mg]').forEach(p => p.classList.toggle('bm-p', sel.has(p.dataset.mg)));
      const gs = Object.keys(PK_MUS).filter(g => sel.has(g)), plan = musclePlan(gs);
      b.querySelector('#mp-chips').innerHTML = gs.map(g => `<button class="pill" data-mg="${g}">${g} ✕</button>`).join('');
      b.querySelector('#mp-list').textContent = plan.length ? plan.join(' · ') : '';
      { const g = b.querySelector('#mp-go'); g.disabled = !plan.length; g.textContent = plan.length ? 'Start workout' : gs.length ? 'No lifts for that yet' : 'Tap a muscle first'; }
    };
    b.onclick = ev => {
      const m = ev.target.closest('[data-mg]'); if (m) { const g = m.dataset.mg; if (sel.has(g)) sel.delete(g); else sel.add(g); return draw(); }
      if (ev.target.closest('#mp-go')) {
        const gs = Object.keys(PK_MUS).filter(g => sel.has(g)), plan = musclePlan(gs); if (!plan.length) return;
        closeSheet(sh); startWorkout(null, null, false, plan, gs.join(' + '));
      }
    };
  } });
}
// Tap a day: open what was logged that day, or log a workout for it.
function openDay(d) {
  const t = today();
  if (d && d > t) { toast('That day hasn’t happened yet'); return; }
  const wk = d ? Object.values(S.workouts).filter(w => w.date === d && !w.skipped) : [];
  if (wk.length === 1) { go({ v: 'workout', id: wk[0].id }); return; }
  d = d || addDays(t, -1);
  const sh = openSheet(`<div class="stack"><h2>Log or edit a day</h2>
    <input class="input" type="date" id="dy-date" value="${d}" max="${t}">
    <div id="dy-list"></div></div>`, { label: 'Pick a day', mount: b => {
    const list = () => {
      const v = b.querySelector('#dy-date').value; if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return;
      const ws = Object.values(S.workouts).filter(w => w.date === v && !w.skipped);
      b.querySelector('#dy-list').innerHTML = `<div class="g3 stack">
        ${ws.length ? `<div class="cap">Logged on ${esc(relDay(v))}</div>` + ws.map(w => `<button class="btn block" data-dw="${w.id}">Edit ${esc(w.splitName)}</button>`).join('') : `<div class="cap">Nothing logged ${v === t ? 'today' : 'on ' + esc(fmtDate(v, { wd: true }))} yet.</div>`}
        ${A ? `<div class="cap">Finish or discard the workout in progress to log another one.</div>` : S.splits.map(sp => `<button class="btn ${ws.length ? '' : 'primary'} block" data-ds="${sp.id}">Log ${esc(sp.name)} for ${esc(relDay(v))}</button>`).join('') + `<button class="btn ghost block" data-ds="">Log an empty workout</button>`}</div>`;
    };
    b.querySelector('#dy-date').onchange = list; list();
    b.onclick = ev => {
      const w = ev.target.closest('[data-dw]'), s2 = ev.target.closest('[data-ds]');
      if (w) { closeSheet(sh); go({ v: 'workout', id: w.dataset.dw }); }
      else if (s2) { const v = b.querySelector('#dy-date').value; closeSheet(sh); startWorkout(s2.dataset.ds || null, v); }
    };
  } });
}
// Change which day the workout in progress counts for.
function openWkDay() {
  const t = today(), cur = A.date || t;
  const sh = openSheet(`<div class="stack"><h2>Which day is this workout for?</h2>
    <div class="seg"><button data-dd="${t}" class="${cur === t ? 'on' : ''}">Today</button><button data-dd="${addDays(t, -1)}" class="${cur === addDays(t, -1) ? 'on' : ''}">Yesterday</button><button data-dd="${addDays(t, -2)}" class="${cur === addDays(t, -2) ? 'on' : ''}">2 days ago</button></div>
    <input class="input" type="date" id="wd-date" value="${cur}" max="${t}">
    <button class="btn primary block" id="wd-ok">Done</button></div>`, { label: 'Workout day', mount: b => {
    const set = v => { if (!/^\d{4}-\d{2}-\d{2}$/.test(v) || v > t) return; if (v === t) delete A.date; else A.date = v; touchA(); };
    b.querySelectorAll('[data-dd]').forEach(x => x.onclick = () => { set(x.dataset.dd); closeSheet(sh); });
    b.querySelector('#wd-ok').onclick = () => { set(b.querySelector('#wd-date').value); closeSheet(sh); };
  } });
}
// Set types (Job, 8 Nov): the i next to SET explains them; tapping a set number picks one here, or removes the set
const SET_TYPES = [['warm', 'W', 'Warm-up', 'A lighter set to get ready. It isn’t counted in your volume or PRs.'], ['work', '1', 'Working set', 'A normal set. These count towards everything.'], ['fail', 'F', 'To failure', 'You kept going until you couldn’t do another rep.'], ['drop', 'D', 'Drop set', 'Straight after a set, lower the weight and keep going.'], ['rp', 'R', 'Rest-pause', 'Rest 10 to 20 seconds, then get a few more reps with the same weight. Log all the reps as one set.'], ['cl', 'C', 'Cluster', 'Short breaks of 10 to 30 seconds inside the set. Log all the reps together.']];
const ST_LBL = Object.fromEntries(SET_TYPES.map(x => [x[0], x[1]])), ST_NAME = Object.fromEntries(SET_TYPES.map(x => [x[0], x[2].toLowerCase()]));
function setTypeSheet(ei, si) {
  const pick = ei != null && A && A.ex[ei] && A.ex[ei].sets[si], e = pick && A.ex[ei], cur = pick ? A.ex[ei].sets[si].t || 'work' : null;
  const sh = openSheet(`<div class="stack"><h2>${pick ? 'Set type' : 'Set types'}</h2><div class="list st-list">${SET_TYPES.map(([k, l, n, d]) => `<${pick ? 'button' : 'div'} class="li st-row${cur === k ? ' on' : ''}" ${pick ? `data-st="${k}"` : ''}><b class="setno ${k}">${k === 'work' && pick ? si + 1 - e.sets.slice(0, si).filter(x => x.t === 'warm').length : l}</b><div class="grow"><div class="t">${n}</div><div class="s">${d}</div></div>${cur === k ? I.check : ''}</${pick ? 'button' : 'div'}>`).join('')}
    ${pick ? `<div class="li st-note"><label class="grow"><span class="t">Note for this set</span><input class="input mt1" id="st-note" maxlength="40" placeholder="Seat 4 · left shoulder tight" value="${esc(e.sets[si].n || '')}" autocomplete="off"></label></div>` : ''}
    ${pick ? `<button class="li st-row${e.sets[si].sp ? ' on' : ''}" data-st="sp"><b class="setno sp">S</b><div class="grow"><div class="t">Spotted</div><div class="s">A friend helped with the last reps. It counts in your volume, not as a PR.</div></div>${e.sets[si].sp ? I.check : ''}</button>` : `<div class="li st-row"><b class="setno sp">S</b><div class="grow"><div class="t">Spotted</div><div class="s">Tap a set number and pick Spotted when a friend helped. It counts in your volume, not as a PR.</div></div></div>`}
    ${pick && e.sets.length > 1 ? `<button class="li st-row st-del" data-st="del"><b class="setno">${I.x}</b><div class="grow"><div class="t">Remove set</div></div></button>` : ''}</div></div>`, { label: 'Set types', mount: b => {
    if (!pick) return;
    const ni = b.querySelector('#st-note'); ni.onchange = () => { const st = A.ex[ei] && A.ex[ei].sets[si]; if (!st) return; const v = ni.value.trim().replace(/\s+/g, ' ').slice(0, 40); if (v) st.n = v; else delete st.n; touchA(); };
    ni.onkeydown = ev => { if (ev.key === 'Enter') { ni.blur(); closeSheet(sh); } };
    b.onclick = ev => { if (ev.target.closest('.st-note')) return; const r = ev.target.closest('[data-st]'); if (!r) return; closeSheet(sh);
      if (r.dataset.st === 'del') return ACT.delSet({ dataset: { e: ei, s: si } });
      if (r.dataset.st === 'sp') { const st = A.ex[ei].sets[si]; if (st.sp) delete st.sp; else st.sp = 1; return touchA(); }
      A.ex[ei].sets[si].t = r.dataset.st; touchA(); };
  } });
}
function touchA() { A.touched = Date.now(); persist('jd/active'); renderWorkout(); }
let wakeLock = null;
async function openWk() {
  A.open = true; renderWorkout();
  try { if (navigator.wakeLock && !wakeLock && !S.profile.noWake) { wakeLock = await navigator.wakeLock.request('screen'); wakeLock.addEventListener('release', () => { wakeLock = null; }); } } catch (e) {}
}
function minimizeWk() { if (A) A.open = false; if (wakeLock) { wakeLock.release().catch(() => {}); wakeLock = null; } render(); }
function ghostVol() {
  if (!A || !A.splitId) return 0;
  const sp = splitById(A.splitId); const l = sp && lastOfSplit(sp); return l ? wVol(l) : 0;
}
const doneVol = () => A.ex.reduce((a, e) => a + exVol(e.sets.filter(s => s.done)), 0);
function livePR(e) {
  const b = clone(ix().best[e.name] || emptyBest()); const out = [];
  for (const s of e.sets) { if (!s.done) { out.push([]); continue; } out.push(prTypes(s, b)); applyBest(s, b); }
  return out;
}
const restSave = () => { try { localStorage.setItem(LS_KEY + ':rest', JSON.stringify(A ? REST : null)); } catch (e) {} };
const restLoad = () => { try { const r = JSON.parse(localStorage.getItem(LS_KEY + ':rest')); return A && r && (r.paused || r.end > Date.now()) ? r : null; } catch (e) { return null; } };
function renderWorkout() {
  syncRestPush(); restSave(); screenChanged(); shHist();
  const el = $('#wk'); if (!el) return;
  if (!A || !A.open) { el.hidden = true; el.innerHTML = ''; return; }
  el.hidden = false;
  if (A.view === 'summary') { el.innerHTML = summaryHTML(); return; }
  const body = el.querySelector('.wk-body'); const keep = body ? body.scrollTop : 0;
  const hadPop = !!el.querySelector('.restbar') && el._rest === REST; // −30, +30, Pause redraw the timer; only a new rest slides up
  el._rest = REST;
  UPNEXT = upNext();
  const gv = ghostVol(), dv = doneVol(), totalSets = A.ex.reduce((a, e) => a + e.sets.length, 0), doneSets = A.ex.reduce((a, e) => a + e.sets.filter(s => s.done).length, 0);
  const scale = Math.max(gv, dv, 1);
  // One-line header (review 2): title with an ellipsis, then sets · kg · time, and a quiet Finish until every set is ticked.
  const allIn = totalSets && doneSets === totalSets;
  el.innerHTML = resolveVars(`<div class="wk-head"><div class="row wk-top"><button class="icon-btn" data-a="minWk" aria-label="Minimise workout">${I.down}</button>
      <div class="grow wk-t"><div class="wkname ell">${esc(A.splitName)}</div><div class="cap num ell wk-meta">${A.date ? `<button class="cap daychip" data-a="wkDay">${esc(fmtDate(A.date, { wd: true }))} ▾</button> · ` : `<span data-elapsed>${fmtDur(Date.now() - A.start)}</span> · `}${doneSets} of ${plural(totalSets, 'set')} · <span data-roll="${dv}">${dvol(dv)}</span> ${U()}${gv ? ` · <span class="${dv >= gv ? 'pos' : ''}">${dv >= gv ? 'past last time' : dvol(gv - dv) + ' ' + U() + ' to match last time'}</span>` : ''}</div></div>
      ${GAME_ON && !A.practice && (FRIENDS || []).length ? `<button class="icon-btn far-btn" data-a="partyAdd" aria-label="Invite friends" title="Invite friends">${IC.team}</button>` : ''}<button class="icon-btn far-btn" data-a="wkSettings" aria-label="Workout settings" title="Workout settings">${IC.gear}</button><button class="btn sm hold ${allIn ? 'primary' : 'wk-fin'}" data-a="finish" aria-label="Hold to finish the workout">Finish</button></div>
    ${A.locker ? `<button class="wk-note on" data-a="lockerNote">${IC.key}<span class="ell">${esc(A.locker)}</span></button>` : ''}
    ${gv ? `<div class="race" aria-hidden="true"><i class="ghost" style="width:${gv / scale * 100}%"></i><i class="me ${dv >= gv ? 'ahead' : ''}" style="width:${dv / scale * 100}%"></i></div>` : ''}
    ${GAME_ON ? partnerStrip() : ''}
  </div>
  <div class="wk-body">${A.ex.map(exCardHTML).join('')}
    <button class="btn block" data-a="wkAddEx">Add exercise</button>
    <button class="btn block hold ${allIn ? 'primary' : ''}" data-a="finish">Finish workout</button>
    <button class="self-c c-neg link" data-a="wkDiscard">Discard workout</button>
    ${GAME_ON && A.turns ? '<div class="pt-dock-space"></div>' : ''}
  </div>
  ${REST ? restHTML() : ''}${GAME_ON ? turnDock() : ''}${farHTML()}`);
  el.classList.toggle('far', FAR);
  const nb = el.querySelector('.wk-body'); if (nb) nb.scrollTop = keep;
  const rl = el.querySelector('[data-roll]'); if (rl) { const to = +rl.dataset.roll, from = ROLL_FROM; ROLL_FROM = to; if (from != null && from !== to && !reduceMotion()) rollNum(rl, from, to, dvol); }
  const rp = hadPop && el.querySelector('.restbar'); if (rp) rp.style.animation = 'none';
}
// This day last month and last year (v189, Job 14 Nov). Only shows on days with a match; tap for that workout's recap.
function agoDate(t, months) {
  const [y, m, d] = t.split('-').map(Number), dt = new Date(Date.UTC(y, m - 1 - months, 1)), last = new Date(Date.UTC(dt.getUTCFullYear(), dt.getUTCMonth() + 1, 0)).getUTCDate();
  return d > last ? null : `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`; // 31st with no 31st: skip
}
function agoRows() { // plain rows inside Recently (deslop, 10 Dec)
  const T = today(), rows = [[12, 'A year ago today'], [1, 'A month ago today']].map(([n, l]) => { const d = agoDate(T, n), w = d && Object.values(S.workouts).filter(x => x.date === d && !x.skipped).sort(sortW).pop(); return w ? [l, w] : null; }).filter(Boolean);
  if (!rows.length) return '';
  return rows.map(([l, w]) => { const sp = wSplit(w), sets = w.ex.reduce((a, e) => a + e.sets.filter(x => x.t !== 'warm').length, 0);
    return `<button class="li" data-a="recap" data-id="${w.id}"><div class="grow"><div class="t ell">${esc(w.splitName || (sp && sp.name) || 'Workout')}</div><div class="s num ell">${l} · ${plural(sets, 'set')} · ${dvol(wVol(w))} ${U()}</div></div>${I.right}</button>`; }).join('');
}
// Across-the-room view (v189, Job 14 Nov): one giant number you can read from the bench. Shows by itself when the
// phone is turned sideways, or with the Big view button. Rest time, else whose turn it is, else your next set.
// Tap anywhere to go back. Each theme dresses it its own way in styles.css (.far-*).
let FAR = false;
function farHTML() {
  if (!A) return '';
  const ts = GAME_ON && A.turns ? turnState() : null, nx = UPNEXT || (curLift() && curLift().sets.find(x => !x.done));
  const ne = nx && A.ex.find(e => e.sets.includes(nx));
  let lbl, big, sub, cls = '';
  if (REST) { const left = restLeft(); lbl = REST.paused ? 'Paused' : 'Rest'; big = `<span data-far-clock>${clock(left)}</span>`; sub = ne ? 'Next: ' + esc(baseName(ne.name)) : ''; cls = left <= 10 ? ' soon' : ''; }
  else if (ts && ts.now && !ts.waiting) { lbl = ts.mine ? 'Your turn' : esc(ts.now.n) + '’s turn'; big = ts.mine ? 'GO' : pInit(ts.now.n); sub = esc(ts.lift); cls = ts.mine ? ' mine' : ''; }
  else if (ne) { lbl = esc(baseName(ne.name)); big = `${nx.w == null ? '–' : dw(nx.w)}<small>${U()}</small> × ${nx.r == null ? '–' : nx.r}`; sub = 'Set ' + (ne.sets.filter(x => x.t !== 'warm').indexOf(nx) + 1 || 'W') + ' of ' + ne.sets.filter(x => x.t !== 'warm').length;  cls = ' nxset'; }
  else { lbl = 'All sets done'; big = '✓'; sub = 'Tap Finish when you’re ready'; }
  return `<button class="far-view${cls}" data-a="farView" aria-label="Back to your workout"><span class="far-in"><span class="far-lbl">${lbl}</span><span class="far-big num">${big}</span>${sub ? `<span class="far-sub">${sub}</span>` : ''}${A.locker ? `<span class="far-note">${esc(A.locker)}</span>` : ''}</span></button>`;
}
// Workout settings (v190, Job 14 Nov): what you'd change mid-workout without leaving it. The rarer ones sit under More.
const TEXT_SIZES = [[1, 'Normal'], [1.12, 'Large'], [1.25, 'Larger']];
const textSizeSeg = () => `<div class="seg">${TEXT_SIZES.map(([v, n]) => `<button class="${(S.profile.ts || 1) === v ? 'on' : ''}" data-a="textSize" data-k="${v}">${n}</button>`).join('')}</div>`;
function wkSettings() {
  const body = () => { const p = S.profile, rest = p.defaultRest || 300;
    return `<div class="stack"><h2>Workout settings</h2><button class="btn block far-open" data-a="farOpen">${IC.expand}Big view<span class="cap">Giant numbers you can read from the bench. Or turn your phone sideways.</span></button>${GAME_ON && HOSTED && USER && !DEMO && A && !A.practice ? (() => { const n = partyIds().length; return (FRIENDS || []).length
      ? (n < PARTY_MAX ? `<div class="sgrp"><button class="xr" data-a="partyAdd"><span class="grow">${n ? 'Invite more friends' : 'Invite friends'}<span class="s">${n ? 'Your party has ' + plural(n + 1, 'person', 'people') : 'Train together and see each other’s sets live'}</span></span>${I.right}</button></div>` : '')
      : `<div class="sgrp"><button class="xr" data-a="frAddSheet"><span class="grow">Invite friends<span class="s">Add a friend first, then train together</span></span>${I.right}</button></div>`; })() : ''}<div class="sgrp">
    ${srow('Sounds', swi(p.sound !== false, 'soundToggle'))}
    <label class="xr"><span class="grow">Rest between sets<span class="s">Lifts with their own rest keep it</span></span><select class="xr-in" data-in="prof" data-f="defaultRest">${[60, 90, 120, 150, 180, 240, 300, 360, 420, 480, 600].concat(REST_OPTS_X(rest)).sort((a, b) => a - b).map(v => `<option value="${v}" ${v === rest ? 'selected' : ''}>${clock(v)}</option>`).join('')}</select></label>
    ${srow('Start rest automatically', swi(!p.noAutoRest, 'pset', 'data-f="noAutoRest"'))}
    ${HOSTED ? srow('Notify when rest ends', swi(!!p.restPush && pushReady(), 'restPush')) : ''}
    ${srow('Units', `<div class="seg w140"><button class="${U() === 'kg' ? 'on' : ''}" data-a="unit" data-k="kg">kg</button><button class="${U() === 'lb' ? 'on' : ''}" data-a="unit" data-k="lb">lb</button></div>`)}
    ${srow('Keep screen awake', swi(!p.noWake, 'pset', 'data-f="noWake"'))}
    <button class="xr" data-a="lockerNote"><span class="grow">Locker or parking note<span class="s">${A && A.locker ? esc(A.locker) : 'Deleted when you finish'}</span></span>${I.right}</button>
    </div><details class="wks-more"><summary>More</summary><div class="sgrp">
    ${srow('Today’s targets', swi(!p.noTargets, 'pset', 'data-f="noTargets"'))}
    ${srow('Log how hard sets felt (RPE)', swi(!!p.rpe, 'pset', 'data-f="rpe"'))}
    ${srow('Tap kg to open', `<div class="seg"><button class="${UI.kgPad ? '' : 'on'}" data-a="kgPadSet" data-k="0">Plates</button><button class="${UI.kgPad ? 'on' : ''}" data-a="kgPadSet" data-k="1">Keypad</button></div>`)}
    ${srow('Text size', textSizeSeg())}
    </div></details><button class="btn block" data-a="closeSheet">Done</button></div>`; };
  openSheet(body(), { label: 'Workout settings', mount: b => {
    b.addEventListener('click', ev => { if (ev.target.closest('[data-a="lockerNote"],[data-a="closeSheet"],[data-a="farOpen"],[data-a="partyAdd"],[data-a="frAddSheet"],summary')) return;
      setTimeout(() => { if (S.profile.noWake && wakeLock) { wakeLock.release().catch(() => {}); wakeLock = null; }
        if (!b.isConnected) return; const open = b.querySelector('details').open; b.innerHTML = body(); b.querySelector('details').open = open; }, 0); });
  } });
}
const applyTextSize = () => document.documentElement.style.setProperty('--ts', String((S && S.profile && S.profile.ts) || 1));
function lockerSheet() {
  if (!A) return;
  const sh = openSheet(`<div class="stack"><h2>Locker or parking note</h2><input class="input" id="lk-in" maxlength="40" placeholder="Locker 112 · P2 blue" value="${esc(A.locker || '')}" autocomplete="off"><p class="cap m0">Shows at the top of this workout. It’s deleted when you finish.</p><button class="btn primary block" id="lk-ok">Save</button>${A.locker ? '<button class="btn ghost block" id="lk-del">Clear</button>' : ''}</div>`, { label: 'Locker or parking note', mount: b => {
    const inp = b.querySelector('#lk-in'), save = v => { if (!A) return; const t = v.trim().replace(/\s+/g, ' ').slice(0, 40); if (t) A.locker = t; else delete A.locker; touchA(); closeSheet(sh); };
    b.querySelector('#lk-ok').onclick = () => save(inp.value); inp.onkeydown = ev => { if (ev.key === 'Enter') save(inp.value); };
    const d = b.querySelector('#lk-del'); if (d) d.onclick = () => save('');
    setTimeout(() => inp.focus(), 250);
  } });
}
// Same as last time (v191): one tap fills every set with last session's numbers (warm-ups with warm-ups).
const lastRows = last => last.sets.filter(x => x.w != null || x.r != null);
const sameDiff = (e, last) => { const ls = lastRows(last); return ls.length && (ls.length !== e.sets.length || ls.some((x, i) => !e.sets[i] || e.sets[i].w !== x.w || e.sets[i].r !== x.r)); };
function sameAsLast(ei) {
  const e = A.ex[ei], last = lastSession(e.name); if (!last) return;
  const ls = lastRows(last); if (!ls.length || e.sets.some(x => x.done)) return;
  e.sets = ls.map((x, i) => ({ ...(e.sets[i] || {}), w: x.w, r: x.r, t: x.t || 'work', done: false, ed: true, tg: false }));
  touchA(); toast('Filled in from last time');
}
// Time per lift on the finish page (v191): from the end of the previous lift to the last set of this one, plus your average rest.
function liftTimes() {
  const done = A.ex.map(e => ({ n: e.name, at: e.sets.filter(x => x.done && x.at).map(x => x.at) })).filter(x => x.at.length);
  if (!done.length) return null;
  let prev = A.start; const rows = done.sort((a, b) => Math.max(...a.at) - Math.max(...b.at)).map(x => { const end = Math.max(...x.at), m = Math.max(1, Math.round((end - prev) / 6e4)); prev = end; return [baseName(x.n), m]; });
  const gaps = done.flatMap(x => x.at.sort((a, b) => a - b).slice(1).map((t, i) => t - x.at[i])).filter(g => g > 5e3 && g < 20 * 6e4);
  return { rows, rest: gaps.length ? Math.round(gaps.reduce((a, b) => a + b, 0) / gaps.length / 1000) : 0 };
}
// Rolling numbers (v191): a changed value counts to its new number instead of jumping.
let ROLL_FROM = null;
const reduceMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
function rollNum(el, from, to, fmt, ms = 220) { const t0 = performance.now(); const step = now => { const k = Math.min(1, (now - t0) / ms), e = 1 - Math.pow(1 - k, 3); if (!el.isConnected) return; el.textContent = fmt(from + (to - from) * e); if (k < 1) requestAnimationFrame(step); }; requestAnimationFrame(step); }
// The set to do next gets a ring on its tick (Job, 4 Nov): the next one in the lift you just ticked, else the next lift with sets left.
let UPNEXT = null;
function upNext() {
  let li = -1, at = 0; A.ex.forEach((e, i) => e.sets.forEach(s => { if (s.done && s.at > at) { at = s.at; li = i; } }));
  if (li < 0) return null;
  for (const e of A.ex.slice(li).concat(A.ex.slice(0, li))) { const s = e.sets.find(x => !x.done); if (s) return s; }
  return null;
}
function exCardHTML(e, ei) {
  const last = lastSession(e.name);
  const prs = livePR(e);
  const sp = A.splitId && splitById(A.splitId); const tgt = sp && sp.ex.find(x => x.name === e.name);
  let sugg = '';
  if (last && !S.profile.noTargets && S.profile.tgtLine) { // the line is opt-in (Job, 21 Nov); targets still fill the boxes
    const hi = repRange(e.name, sp || null)[1], ws = last.sets.filter(validSet), up = ws.filter(x => x.r >= hi).length;
    if (ws.length) sugg = up ? `Target: +${dw(TGT_UP())} ${U()} on ${up === ws.length ? 'every set' : up + ' set' + (up > 1 ? 's' : '')} (you hit ${hi}+ reps last time).` : 'Target: same weight, one more rep.';
  }
  const dsets = e.sets.filter(s => s.done);
  const cmp = dsets.length && last ? `<div class="cmp"><span class="sec">vs last ${infoBtn('volume')}</span><span>heaviest ${delta(topSet(dsets) ? topSet(dsets).w : null, last.top ? last.top.w : null, v => dw(v), ' ' + U())}</span><span>volume ${delta(exVol(dsets), exVol(last.sets.slice(0, dsets.length)), v => dvol(v), ' ' + U())}</span>${dsets.length < last.sets.length ? `<span class="sec">(${plural(dsets.length, 'set')})</span>` : ''}</div>` : '';
  const side = sideOf(e.name), pair = side === 'L' ? A.ex[ei + 1] : side === 'R' ? A.ex[ei - 1] : null;
  const uni = pair && baseName(pair.name) === baseName(e.name) && sideOf(pair.name) === (side === 'L' ? 'R' : 'L') ? side : '';
  // Fold a finished exercise down to one line (Job, 19 Oct); the chevron opens it again
  const allDone = e.sets.length && e.sets.every(x => x.done), asking = A.rpeAsk && A.rpeAsk[0] === ei;
  const fold = e.fold === true || (allDone && e.fold !== false);
  // One ⋯ per card (review 2) so long names get the width; swap lives in the menu. The fold chevron shows once every set is in.
  const foldBtn = allDone || e.fold === true ? `<button class="icon-btn fold-btn ${fold ? 'shut' : ''}" data-a="foldEx" data-e="${ei}" aria-label="${fold ? 'Show sets' : 'Hide sets'}" aria-expanded="${!fold}">${I.down}</button>` : '';
  return `<section class="card tight ${uni ? 'uni uni-' + uni.toLowerCase() : ''} ${fold ? 'folded' : ''}" id="ex-${ei}" aria-label="${esc(e.name)}">
    ${uni === 'R' ? '' : `<div class="row between"><div class="grow">${hasVariants(e.name) ? '<div class="ex-nm">' : ''}<div class="ex-name">${esc(hasVariants(e.name) ? liftName(e.name) : uni ? baseName(e.name) : e.name)}</div>${hasVariants(e.name) ? `<button class="eq-chip" data-a="exEq" data-e="${ei}" aria-label="Equipment: ${esc(eqLine(e.name))}. Change">${esc(eqLine(e.name))} <span aria-hidden="true">▾</span></button></div>` : ''}${uni ? '<div class="cap">One side at a time</div>' : ''}`}${uni === 'R' ? `<div class="row between"><div class="grow"><div class="uni-lbl">Right</div>` : ''}${e.tip ? `<div class="cap">${esc(e.tip)}</div>` : ''}${uni === 'L' ? '<div class="uni-lbl">Left</div>' : ''}</div>${foldBtn}<button class="icon-btn" data-a="exMenu" data-e="${ei}" aria-label="Options for ${esc(e.name)}">${I.more}</button></div>
    ${fold ? `<button class="fold-sum" data-a="foldEx" data-e="${ei}"><span class="fold-ck">${I.check}</span><span class="grow">${dsets.length === e.sets.length ? 'Done' : plural(dsets.length, 'set') + ' done'} · ${e.sets.filter(x => x.done && x.t !== 'warm').map(setStr).join(', ') || plural(e.sets.length, 'set')}</span><span class="sec">Show</span></button>${asking && S.profile.rpe ? (() => { const si = A.rpeAsk[1], st = e.sets[si]; return st ? `<div class="rpe mt2"><span class="cap">How hard? ${infoBtn('rpe')}</span>${[6, 7, 8, 9, 10].map(n => `<button class="${st.rpe === n ? 'on' : ''}" data-a="rpe" data-e="${ei}" data-s="${si}" data-k="${n}">${n}</button>`).join('')}</div>` : ''; })() : ''}${cmp}` : `
    ${setupHTML(e.name)}${GAME_ON ? ptLastSet(e) : ''}${sugg ? `<div class="tgt-line"><span class="ell">${esc(sugg)}</span>${infoBtn('target')}</div>` : ''}
    ${e.note ? `<div class="it cap">${esc(e.note)}</div>` : ''}${e.ss && A.ex[ei + 1] ? `<div class="ss-line">Superset with ${esc(baseName(A.ex[ei + 1].name))} ${infoBtn('ss')}</div>` : ''}${ei && A.ex[ei - 1].ss ? `<div class="ss-line">Superset with ${esc(baseName(A.ex[ei - 1].name))}. Rest starts after this one</div>` : ''}
    <table class="mt2 sets"><thead><tr><th>Set<button class="set-i" data-a="setInfo" aria-label="What the set types mean">i</button></th><th>Previous</th><th>${U()}</th><th>Reps</th><th><span class="sr" style="position:absolute;left:-9999px">Done</span></th></tr></thead><tbody>
    ${e.sets.map((s, si) => { const lw = last && last.sets.filter(x => x.t !== 'warm'), pv = s.t === 'warm' ? (last && last.sets.filter(x => x.t === 'warm')[e.sets.slice(0, si).filter(x => x.t === 'warm').length]) : lw && lw[si - e.sets.slice(0, si).filter(x => x.t === 'warm').length]; const pr = prs[si] || []; const lbl = s.t && s.t !== 'work' && ST_LBL[s.t] ? ST_LBL[s.t] : si + 1 - e.sets.slice(0, si).filter(x => x.t === 'warm').length; return `<tr class="${s.done ? 'done' : ''}${s === UPNEXT ? ' upnext' : ''}" id="row-${ei}-${si}">
      <td><button class="setno ${s.t}" data-a="setType" data-e="${ei}" data-s="${si}" aria-label="Set ${si + 1}, ${ST_NAME[s.t] || 'working set'}. Tap to change type">${lbl}</button></td>
      <td class="prev">${pv ? setStr(pv) : '—'}${pv && pv.n ? `<small class="pv-n ell">${esc(pv.n)}</small>` : ''}${s.n ? `<small class="pv-n me ell">${esc(s.n)}</small>` : ''}${pr.length ? ' <span class="pill pr" title="' + esc(pr.join(', ')) + '">PR</span>' : ''}</td>
      <td><button class="cell ${s.ed || s.done ? 'edited' : ''} ${s.tg && !s.ed && !s.done ? 'tgt' : ''}" data-a="key" data-e="${ei}" data-s="${si}" data-f="w" aria-label="Weight, set ${lbl}: ${s.w == null ? 'empty' : dw(s.w) + ' ' + U()}">${s.w == null ? '–' : dw(s.w)}</button></td>
      <td><button class="cell ${s.ed || s.done ? 'edited' : ''} ${s.tg && !s.ed && !s.done ? 'tgt' : ''}" data-a="key" data-e="${ei}" data-s="${si}" data-f="r" aria-label="Reps, set ${lbl}: ${s.r == null ? 'empty' : s.r}">${s.r == null ? '–' : s.r}${s.rpe ? `<small class="rpe-v">@${s.rpe}</small>` : ''}${s.sp ? '<small class="sp-v">spotted</small>' : ''}</button></td>
      <td><button class="check" data-a="done" data-e="${ei}" data-s="${si}" aria-label="${s.done ? 'Undo' : 'Log'} ${esc(baseName(e.name))} set ${lbl}${s.w != null ? ', ' + dw(s.w) + ' ' + U() : ''}${s.r != null ? ', ' + s.r + ' reps' : ''}" aria-pressed="${s.done}">${I.check}</button>${e.sets.length > 1 ? `<button class="set-del" data-a="delSet" data-e="${ei}" data-s="${si}" tabindex="-1" aria-label="Delete set">${IC.trash}<span>Delete</span></button>` : ''}</td></tr>${S.profile.rpe && s.done && s.t !== 'warm' && A.rpeAsk && A.rpeAsk[0] === ei && A.rpeAsk[1] === si ? `<tr class="rpe-row"><td colspan="5"><div class="rpe"><span class="cap">How hard? ${infoBtn('rpe')}</span>${[6, 7, 8, 9, 10].map(n => `<button class="${s.rpe === n ? 'on' : ''}" data-a="rpe" data-e="${ei}" data-s="${si}" data-k="${n}">${n}</button>`).join('')}</div></td></tr>` : ''}`; }).join('')}
    </tbody></table>
    <div class="mt2 row between"><button class="link add-set" data-a="addSet" data-e="${ei}">+ Add set</button>${last && !dsets.length && sameDiff(e, last) ? `<button class="link add-set" data-a="sameLast" data-e="${ei}">Same as last time</button>` : ''}${e.sets.length > 1 && ix().ws.length < 5 ? `<span class="cap sw-hint">Swipe a set left to remove it</span>` : ''}</div>
    ${gymRemRow(e, ei)}${cmp}`}
  </section>`;
}
const restMsg = m => m ? `<b>${esc(m.title)}${/[.!?…]$/.test(m.title) ? '' : '.'}</b> ${esc(m.sub)}` : '';
// The big tab button: Start, Resume, or while resting the rest time with a ring that runs down (Job, 8 Nov, concept B: time only, the button keeps its colour, last 10 s turns the theme colour).
function tabStartHTML() {
  if (A && REST) { const left = restLeft(), p = 1 - left / REST.total;
    return `<button class="tab-start live resting ${left <= 10 ? 'soon' : ''}" data-a="start" aria-label="Rest ${clock(left)}. Back to workout" style="--p:${p.toFixed(3)}"><i class="ts-in"><b class="num" data-rest-tab>${clock(left)}</b></i></button>`; }
  return `<button class="tab-start ${A ? 'live' : ''}" data-a="start" aria-label="${A ? 'Resume workout' : 'Start workout'}">${A ? I.play : I.plus}<span>${A ? 'Resume' : 'Start'}</span></button>`;
}
function syncTabStart() {
  const b = $('.tab-start'); if (!b) return;
  if (b.classList.contains('resting') !== !!(A && REST)) { b.outerHTML = tabStartHTML(); return; }
  if (!(A && REST)) return; const left = restLeft();
  b.style.setProperty('--p', (1 - left / REST.total).toFixed(3)); b.classList.toggle('soon', left <= 10);
  const t = b.querySelector('[data-rest-tab]'); if (t) t.textContent = clock(left); b.setAttribute('aria-label', `Rest ${clock(left)}. Back to workout`);
}
function restLeft() { return REST ? Math.max(0, REST.paused ? REST.left : (REST.end - Date.now()) / 1000) : 0; }
function restHTML() {
  const left = restLeft(), p = 1 - left / REST.total;
  // Slim rest bar (review 2, Job approved): the set's verdict, then REST, the time with the hourglass beside it, −30 / +30 / Skip
  // and a line that runs down. Tap the time or the hourglass to pause.
  const m = REST.msg;
  return `<div class="restbar ${REST.paused ? 'paused' : ''}" role="timer" aria-label="Rest timer">
    <div class="rb-msg ell" data-rest-msg>${restMsg(m)}</div>
    <div class="rb-row"><button class="rb-time grow" data-a="restPause" aria-label="${REST.paused ? 'Resume rest' : 'Pause rest'}"><span class="eyebrow">${REST.paused ? 'Paused' : 'Rest'}</span><span class="rb-clock"><span class="t num" data-rest>${clock(left)}</span><span class="hg-mini">${hourglass(p, REST.paused)}</span></span></button>
      <button class="rb-b" data-a="rest" data-d="-30" aria-label="30 seconds less">−30</button><button class="rb-b" data-a="rest" data-d="30" aria-label="30 seconds more">+30</button><button class="rb-b rb-skip" data-a="rest" data-d="0">Skip</button></div>
    <div class="rb-line"><i data-rest-line style="transform:scale(${(1 - p).toFixed(4)}, 1)"></i></div>
  </div>`;
}
// Sand drains from the top bulb into the bottom one as the rest runs out.
function hourglass(p, paused) {
  const top = 46 * (1 - p), bot = 46 * p;
  return `<svg viewBox="0 0 80 120" aria-hidden="true"><defs><clipPath id="hgT"><path d="M14 12h52c0 22-18 32-24 46h-4C32 44 14 34 14 12z"/></clipPath><clipPath id="hgB"><path d="M38 62h4c6 14 24 24 24 46H14c0-22 18-32 24-46z"/></clipPath></defs>
    <rect x="8" y="4" width="64" height="8" rx="4" class="hg-cap"/><rect x="8" y="108" width="64" height="8" rx="4" class="hg-cap"/>
    <path d="M14 12h52c0 22-18 32-24 48 6 16 24 26 24 48H14c0-22 18-32 24-48C32 44 14 34 14 12z" class="hg-glass"/>
    <rect x="10" y="${(58 - top).toFixed(1)}" width="60" height="${top.toFixed(1)}" clip-path="url(#hgT)" class="hg-sand"/>
    <rect x="10" y="${(108 - bot).toFixed(1)}" width="60" height="${bot.toFixed(1)}" clip-path="url(#hgB)" class="hg-sand"/>
    ${p < 1 && !paused ? '<line x1="40" y1="58" x2="40" y2="106" class="hg-stream"/>' : ''}</svg>`;
}
// Short synth sounds (no files). Cheers play even on silent and briefly duck music; dial clicks follow the silent switch.
// Sounds are synthesised once into small WAV files and played through <audio> elements, which iPhones play
// reliably after the first tap (and with the silent switch on). 'transient' asks iOS to lower music, not stop it.
// Sound, the same way Jedris does it (Job: "there were sounds then"): one Web Audio context,
// unlocked and resumed inside every tap, master gain, synthesized notes. Plays only when running.
const SOUND_VOL = 1.2;
const Sound = {
  ctx: null, master: null,
  unlock() {
    // Exactly what Jedris does (Job's music keeps playing there): one Web Audio context, created and
    // resumed from a tap, and no audio session or <audio> element at all. iPhone mixes Web Audio over music.
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
      this.ctx = new AC(); this.master = this.ctx.createGain(); this.master.gain.value = SOUND_VOL;
      // 20% louder (Job, 19 Oct), through a gentle limiter so peaks never get harsh
      const lim = this.ctx.createDynamicsCompressor(); lim.threshold.value = -6; lim.knee.value = 6; lim.ratio.value = 12; lim.attack.value = .003; lim.release.value = .15;
      this.master.connect(lim).connect(this.ctx.destination);
      // Keep the audio output awake (Job, 5 Nov: sounds sometimes came late). iPhone powers audio down when nothing plays,
      // and waking it delays the next sound. A steady signal far too quiet to hear (-80 dB) keeps it ready; it mixes with music.
      try { const k = this.ctx.createOscillator(), kg = this.ctx.createGain(); k.frequency.value = 40; kg.gain.value = .0001; k.connect(kg).connect(this.ctx.destination); k.start(); } catch (e) {}
    }
    if (this.ctx.state === 'suspended' || this.ctx.state === 'interrupted') this.ctx.resume();
  },
  // Only for Me → Sounds → "Play when on silent", and only when a sound actually plays: a 'playback'
  // session plus a silent clip moves sounds onto the media channel, which pauses music apps.
  silentMode() {
    if (!(S && S.profile && S.profile.soundSilent)) return;
    if (navigator.audioSession && navigator.audioSession.type !== 'playback') try { navigator.audioSession.type = 'playback'; } catch (e) {}
    if (!this.media) try {
      const n = 800, b = new DataView(new ArrayBuffer(44 + n * 2)), w = (o, t) => [...t].forEach((c, i) => b.setUint8(o + i, c.charCodeAt(0)));
      w(0, 'RIFF'); b.setUint32(4, 36 + n * 2, true); w(8, 'WAVEfmt '); b.setUint32(16, 16, true); b.setUint16(20, 1, true); b.setUint16(22, 1, true);
      b.setUint32(24, 8000, true); b.setUint32(28, 16000, true); b.setUint16(32, 2, true); b.setUint16(34, 16, true); w(36, 'data'); b.setUint32(40, n * 2, true);
      this.media = new Audio(URL.createObjectURL(new Blob([b.buffer], { type: 'audio/wav' }))); this.media.setAttribute('playsinline', '');
      const pr = this.media.play(); if (pr && pr.catch) pr.catch(() => { this.media = null; });
    } catch (e) { this.media = null; }
  },
  // Tuned sounds (Job picked all of them, 5 Nov): 6 ms fade-in so there's no click, two quiet slightly-detuned overtones
  // for a bell's shimmer, and a longer soft tail.
  bell(f, dur, vol, delay = 0, bright = 1) {
    const c = this.ctx, t0 = c.currentTime + delay;
    [[1, 1], [2.005, .32 * bright], [3.01, .12 * bright]].forEach(([m, v], i) => {
      const o = c.createOscillator(), g = c.createGain(); o.type = i ? 'sine' : 'triangle'; o.frequency.setValueAtTime(f * m, t0);
      g.gain.setValueAtTime(.0001, t0); g.gain.exponentialRampToValueAtTime(vol * v, t0 + .006); g.gain.exponentialRampToValueAtTime(.0001, t0 + dur * (i ? .6 : 1));
      o.connect(g).connect(this.master); o.start(t0); o.stop(t0 + dur + .05);
    });
  },
  // a short filtered click, like a dial notch
  notch(delay = 0) {
    const c = this.ctx, t0 = c.currentTime + delay, n = c.createBuffer(1, Math.ceil(c.sampleRate * .012), c.sampleRate), d = n.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 3);
    const src = c.createBufferSource(), bp = c.createBiquadFilter(), g = c.createGain(); src.buffer = n; bp.type = 'bandpass'; bp.frequency.value = 3200; bp.Q.value = 2; g.gain.value = .5;
    src.connect(bp).connect(g).connect(this.master); src.start(t0);
  },

};
let sfxLast = null;
['pointerdown', 'touchend', 'click', 'keydown'].forEach(ev => document.addEventListener(ev, () => Sound.unlock(), { passive: true, capture: true }));
document.addEventListener('visibilitychange', () => { if (!document.hidden && Sound.ctx) Sound.ctx.resume(); });
// Plays a sound once audio is unlocked; skips when sounds are off in Me.
function voice(play) {
  if (S && S.profile && S.profile.sound === false) return;
  if (!Sound.ctx) Sound.unlock();
  Sound.silentMode();
  if (!Sound.ctx) { sfxLast = { name: 'no Web Audio' }; return; }
  const go = () => { Sound.master.gain.value = SOUND_VOL; play(); };
  if (Sound.ctx.state === 'running') { go(); return; }
  return Sound.ctx.resume().then(() => { if (Sound.ctx.state === 'running') go(); else sfxLast = { name: 'audio ' + Sound.ctx.state }; }, e => { sfxLast = e; });
}
const bells = (notes, vol = .13, bright = 1) => voice(() => notes.forEach(([f, at, len = .25]) => Sound.bell(f, len, vol, at, bright)));
const SOUNDS = {
  low: () => bells([[392, 0, .35], [330, .16, .5]], .11, .6),
  nice: () => bells([[659, 0, .35], [880, .1, .55]], .12),
  great: () => bells([[523, 0, .3], [659, .09, .3], [784, .18, .7]], .13),
  amazing: () => voice(() => { [[523, 0, .3], [659, .08, .3], [784, .16, .35], [1047, .26, 1.2], [1319, .26, 1.2]].forEach(([f, at, len]) => Sound.bell(f, len, .12, at)); Sound.bell(2093, .8, .04, .3, .5); }),
  next: () => bells([[784, 0, .22], [988, .1, .22], [1175, .2, .22], [1568, .3, .7]], .11),
  tick: () => voice(() => Sound.notch()),
  rest: () => bells([[880, 0, .35], [880, .22, .35], [1175, .46, .9]], .14),
  clank: (big = 1, delay = 0) => clank(big, delay),
};
// A plate sliding on and smacking into the one already on the bar: a sharp noise hit, a low thud and
// a few clashing metal partials that ring out briefly. Heavier plates sound lower (Job, 15 Oct).
function clank(big = 1, delay = 0) {
  if (S && S.profile && S.profile.sound === false) return;
  if (!Sound.ctx) Sound.unlock(); if (!Sound.ctx || Sound.ctx.state !== 'running') { if (Sound.ctx) Sound.ctx.resume(); return; }
  const c = Sound.ctx, lo = 1 - Math.min(1, Math.max(0, big)) * .3, out = c.createGain();
  out.gain.value = 1; out.connect(Sound.master); Sound.master.gain.value = SOUND_VOL;
  // Tuned to Job's clip of plates clanking (15 Oct): a ringing iron clang with resonances near 760, 1345,
  // 2250 and 2745 Hz that rings out for about a third of a second, a soft low knock, and sometimes a small rebound.
  const hit = (t, v) => {
    const n = c.createBuffer(1, c.sampleRate * .03, c.sampleRate), d = n.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 5);
    const src = c.createBufferSource(), bp = c.createBiquadFilter(), ng = c.createGain();
    src.buffer = n; bp.type = 'bandpass'; bp.frequency.value = 2600 * lo; bp.Q.value = 1.2; ng.gain.value = .8 * v; src.connect(bp).connect(ng).connect(out); src.start(t);
    const th = c.createOscillator(), tg = c.createGain(); th.type = 'sine'; th.frequency.setValueAtTime(250 * lo, t); th.frequency.exponentialRampToValueAtTime(120, t + .08);
    tg.gain.setValueAtTime(.12 * v, t); tg.gain.exponentialRampToValueAtTime(.0001, t + .1); th.connect(tg).connect(out); th.start(t); th.stop(t + .12);
    [[760, .09, .7], [1345, .15, .65], [2250, .17, .5], [2745, .2, .45], [3620, .1, .28], [5100, .06, .14]].forEach(([f, g0, len]) => {
      const o = c.createOscillator(), g = c.createGain(); o.type = 'sine'; o.frequency.value = f * lo * (1 + (Math.random() - .5) * .012);
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(g0 * v, t + .0015); g.gain.exponentialRampToValueAtTime(.0001, t + len * (.75 + big * .35));
      o.connect(g).connect(out); o.start(t); o.stop(t + len * 1.15 + .02);
    });
  };
  const t = c.currentTime + delay; hit(t, 1); if (Math.random() < .5) hit(t + .2 + Math.random() * .08, .3);
}
// What a finished set says, by reps.

// Plain-English meanings for the numbers the app shows. Opened from the small (i) buttons.
const GLOSSARY = [
  ['rpe', 'RPE (how hard a set felt)', 'A 6 to 10 score after a set. 10 means you could not have done another rep, 9 means one more was left, 8 means two were left, and 6 or 7 felt fairly easy. Most working sets land around 7 to 9. Turn it on or off in Settings.'],
  ['ss', 'Superset', 'Two exercises done back to back. Rest starts after the second one, then you go back to the first. It saves time and works well for pairs like curls and pushdowns.'],
  ['equip', 'Pin-loaded vs plate-loaded machine', 'A pin-loaded machine has a stack of weights you pick with a pin. A plate-loaded machine takes the same plates as a barbell. The same lift feels different on each, and on a Smith, barbell or dumbbells, so each one keeps its own history, PRs and previous numbers.'],
  ['unirest', 'Rest between sides', 'Studies show training one side barely tires the other side, and your left side keeps resting while your right side works. So a short break of up to 30 seconds is enough between sides. Your full rest comes after the right side.'],
  ['e1rm', 'e1RM (estimated one-rep max)', 'The most you could likely lift for a single rep, worked out from a set you did. 80 kg for 8 reps works out to about 100 kg. It lets sets with different reps be compared fairly.'],
  ['volume', 'Volume', 'Weight × reps, added up across sets. 3 sets of 10 at 50 kg is 1,500 kg. Warm-up sets don’t count.'],
  ['pr', 'PRs (personal records)', 'You get at most one PR per exercise per workout, and left and right sides count as one lift. Heaviest: more weight than ever before. e1RM: your strongest set ever once reps are taken into account. Reps: more reps than ever at a weight you’ve lifted before.'],
  ['target', 'Today’s target', 'If you reached the top of your rep range last time, the target adds a small weight jump and aims for the bottom of the range. Otherwise it keeps the weight and asks for one more rep. The range comes from Me if you set one, otherwise from the split’s range for that lift. You can turn targets off in Settings too.'],
  ['muscle', 'Sets per muscle', 'Working sets this week for each muscle, with the grey marker showing your 4-week average. Left and right sides of one exercise count as half a set each, which is why you can see 3.5.'],
  ['strength', 'Weight vs strength', 'Both lines start at 100% in the same week. Strength is the middle value of your e1RMs across lifts. If weight falls while strength holds, you are losing fat and keeping muscle.'],
  ['rotation', 'Rotation and Next up', 'Your splits in the order you train them. Next up is the split after the last one you did, so if you skip a day nothing gets out of order. Change the order in Splits → Rotation.'],
  ['estimated', 'Estimated weigh-ins', 'Weights filled in from your starting numbers, not actually weighed. They show as hollow points and never count toward badges.'],
];
function openGlossary(focus) {
  const sh = openSheet(`<div class="stack"><h2>What the numbers mean</h2><div class="gl">${GLOSSARY.map(([k, t, d]) => `<div class="gl-i ${k === focus ? 'on' : ''}" id="gl-${k}"><b>${esc(t)}</b><p>${esc(d)}</p></div>`).join('')}</div><button class="btn block" data-a="closeSheet">Done</button></div>`, { label: 'What the numbers mean', over: SHEETS.length > 0 });
  const el = sh.el.querySelector('#gl-' + focus); if (el) setTimeout(() => el.scrollIntoView({ block: 'center' }), 250);
}
const infoBtn = k => `<button class="info" data-a="glossary" data-k="${k}" aria-label="What does this mean?" title="What does this mean?">i</button>`;
// Set messages: the title speaks the theme's language, the subtitle keeps the coaching (same tiers Job set).
const THEME_MSG = {
  cliffs: {
    low: ['Loose rock', 'Steep pitch', 'Find your footing'], nice: ['Steady climb', 'On the trail', 'Good ground'],
    great: ['Above the treeline', 'Ridge in sight', 'Strong ascent'], amazing: ['Summit', 'Top of the ridge', 'Peak reached'],
    done: { day: ['Summit reached.', 'That ridge is behind you.', 'Clear skies, solid work.'], sunrise: ['First light, first win.', 'You beat the sun up.'], sunset: ['Golden hour, earned.', 'Down the mountain before dark.'], night: ['Night climb, done.', 'Stars out, work in.'] },
    part: ['Turned back early. The mountain stays put.', 'A short hike still counts.'],
  },
  climb: {
    low: ['Pumped out', 'Off the wall', 'Rework the beta'], nice: ['Clean move', 'On route', 'Good beta'],
    great: ['Crushed the crux', 'Sticking it', 'Strong grip'], amazing: ['Flashed it', 'Sent!', 'Top out'],
    done: ['Route sent.', 'Chalked up and topped out.', 'That project is yours.', 'Clipped the chains.'],
    part: ['Came off early. Back on the wall next time.', 'Not a send yet. Every attempt counts.'],
  },
  mono: {
    low: ['Missed the mark', 'Abort and regroup', 'Too much heat'], nice: ['Clean work', 'On target', 'Smooth operator'],
    great: ['Target down', 'Licensed to lift', 'Shaken, not stirred'], amazing: ['Contract complete', 'Silent and deadly', 'Flawless execution'],
    done: ['Contract complete.', 'Target down. Suit unwrinkled.', 'Clean exit. No witnesses.', 'Mission accomplished. Martini earned.'],
    part: ['Mission cut short. There’s always another contract.', 'Partial job. The client will understand.'],
  },
  spidey: {
    low: ['Lost your grip', 'Missed the swing', 'Steady on the wall'], nice: ['Web holds', 'Clean swing', 'Looking out'],
    great: ['Sense tingling', 'Swinging high', 'City’s safe'], amazing: ['Saved the day', 'Top of the tower', 'Spectacular'],
    done: ['City’s safe tonight.', 'Another night, another save.', 'Web-slung and done.', 'Your friendly neighbourhood lifter.'],
    part: ['Called away early. The city understands.', 'Short patrol, still counts.'],
  },
};
const pick = a => a[Math.floor(Math.random() * a.length)];
// Week-dot letters that never repeat: Push and Pull become Ps and Pl, so colour isn't the only clue.
function splitTag(name) {
  const names = [...new Set(S.splits.map(x => x.name).concat(name))].filter(Boolean);
  const cands = n => { const l = n.replace(/[^A-Za-z0-9]/g, ''); return l ? [l[0].toUpperCase(), ...[...l.slice(1)].map(c => l[0].toUpperCase() + c.toLowerCase())] : ['?']; };
  const others = names.filter(n => n !== name).flatMap(cands);
  return cands(name).find(c => !others.includes(c)) || cands(name)[0];
}
// Gym manners after the last set of a lift, in the theme's voice (Job, 16 Oct). Re-rack only for plates and dumbbells.
const TIDY = {
  mono: { rack: ['A good agent leaves no trace. Wipe down and re-rack your weights.', 'No fingerprints, no loose plates. Wipe down and re-rack before you move out.', 'Clean exit, agent: weights back on the rack, everything wiped down.', 'The mission isn’t over until you’ve re-racked and wiped down.'],
    wipe: ['A good agent leaves no trace. Wipe down before you move out.', 'No fingerprints left behind. Wipe down, agent.', 'Clean exit, agent: wipe down, then secure the scene.', 'The mission isn’t over until you’ve wiped down.'] },
  spidey: { rack: ['Be a friendly neighbour: wipe down and re-rack the weights.', 'With great strength comes great responsibility. Re-rack your weights and wipe down.', 'Your friendly neighbourhood lifter puts the weights back. Re-rack and wipe down.', 'Even heroes clean up after a fight. Re-rack the weights and wipe down.'],
    wipe: ['Be a friendly neighbour and wipe down.', 'With great strength comes great responsibility. Wipe down.', 'Your friendly neighbourhood lifter leaves no sweat behind. Wipe down.', 'Even heroes clean up after a fight. Wipe down before you swing off.'] },
  cliffs: { rack: ['Leave no trace. Wipe down and re-rack the weights.', 'Pack it in, pack it out: weights back on the rack, everything wiped clean.', 'Leave the trail better than you found it. Re-rack and wipe down.', 'Good climbers clean up camp. Weights on the rack, everything wiped down.'],
    wipe: ['Leave no trace. Wipe down before you head on.', 'Pack it in, pack it out. Wipe down before you go.', 'Leave the trail better than you found it. Wipe down.', 'Good climbers clean up camp. Wipe down before the next ascent.'] },
  climb: { rack: ['Brush your holds: wipe down and re-rack the weights for the next climber.', 'Clean the route for the next send. Re-rack and wipe down.', 'Chalk off, weights back. Re-rack and wipe down.', 'Respect the wall: weights back on the rack, everything wiped clean.'],
    wipe: ['Brush your holds: wipe down for the next climber.', 'Clean the route for the next send. Wipe down.', 'Chalk off, sweat off. Wipe down.', 'Respect the wall: wipe down before you move on.'] },
};
const tidyLine = name => { const t = TIDY[theme()] || TIDY.cliffs; return pick(['barbell', 'dumbbell', 'smith', 'kettlebell'].includes(exInfo(name).equip) ? t.rack : t.wipe); };
const themeMsg = () => THEME_MSG[theme()] || THEME_MSG.cliffs;
function setVerdict(r, rr = repRange()) {
  const m = themeMsg();
  const [lo, hi] = rr;
  if (r < lo) return { k: 'low', title: pick(m.low), sub: 'Below your rep range.', bits: 0 };
  if (r === lo && lo < hi) return { k: 'nice', title: pick(m.nice), sub: 'Right in the range.', bits: 0 };
  if (r < hi) return { k: 'great', title: pick(m.great), sub: 'Near the top of your range.', bits: 0 };
  return { k: 'amazing', title: pick(m.amazing), sub: 'Top of your range.', bits: 40 };
}
// One line under "Job’s done!" in the theme's voice. Cliffs follows the time of day like its sky.
function doneLine(w) {
  const m = themeMsg();
  if (w && w.planned && wSets(w) < w.planned) return pick(m.part);
  if (Array.isArray(m.done)) return pick(m.done);
  const h = new Date(w && w.end || Date.now()).getHours();
  return pick(m.done[h >= 5 && h < 8 ? 'sunrise' : h >= 17 && h < 20 ? 'sunset' : h >= 20 || h < 5 ? 'night' : 'day']);
}
function celebrate(v, delay = 0) {
  const key = SCR_KEY;
  setTimeout(() => {
    if (delay && key !== SCR_KEY) return; // you left that page; don't show it somewhere it doesn't belong
    // A set verdict goes into the rest bar's first line instead of a banner over the card (review 2).
    const bar = !v.note && v.k !== 'next' && REST && $('#wk [data-rest-msg]');
    if (bar) { REST.msg = { title: v.title, sub: v.sub }; bar.innerHTML = restMsg(REST.msg); (SOUNDS[v.k] || (() => {}))(); return; }
    document.querySelectorAll('.cele, .toast:not(.has-undo)').forEach(c => c.remove());
    const c = document.createElement('div'); c.className = 'cele cele-' + v.k; c.setAttribute('role', 'status'); if (v.ms) c.style.setProperty('--out', (v.ms - 600) + 'ms');
    c.innerHTML = `<b>${esc(v.title)}</b><span>${esc(v.sub)}</span>${v.note ? `<i>${esc(v.note)}</i>` : ''}`;
    c.onclick = () => c.remove(); // tap to close early
    document.body.appendChild(c); setTimeout(() => c.remove(), v.ms || 2200);
    (SOUNDS[v.k] || (() => {}))();
  }, delay);
}

function beep() { SOUNDS.rest(); }
function tick() {
  syncTabStart();
  document.querySelectorAll('[data-elapsed]').forEach(n => { if (A) n.textContent = fmtDur(Date.now() - A.start); });
  document.querySelectorAll('[data-left]').forEach(n => { const v = Math.round((+n.dataset.left - Date.now()) / 1000); n.textContent = v > 0 ? fmtRest(v) : 'done'; });
  if (REST) {
    const left = restLeft();
    if (left <= 0) { REST = null; SOUNDS.rest(); buzz([30, 60, 30]); toast('Rest done. Next set.'); renderWorkout(); syncTabStart(); return; }
    const t = $('[data-rest]'); if (t) t.textContent = clock(left);
    const fc = $('[data-far-clock]'); if (fc) { fc.textContent = clock(left); fc.closest('.far-view').classList.toggle('soon', left <= 10); }
    const re = $('[data-rest-end]'); if (re) re.textContent = REST.paused ? 'Paused' : 'Next set at ' + hm(Date.now() + left * 1000);
    const re2 = $('[data-rest-end2]'); if (re2) re2.textContent = REST.paused ? '' : hm(Date.now() + left * 1000);
    const ln = $('[data-rest-line]'); if (ln && !REST.paused) ln.style.transform = `scale(${(left / REST.total).toFixed(4)}, 1)`;
    document.querySelectorAll('.restbar .hg-mini').forEach(hg => { if (REST.paused) return; const p = 1 - left / REST.total, r = hg.querySelectorAll('.hg-sand'); if (r.length === 2) { const top = 46 * (1 - p), bot = 46 * p; r[0].setAttribute('y', (58 - top).toFixed(1)); r[0].setAttribute('height', top.toFixed(1)); r[1].setAttribute('y', (108 - bot).toFixed(1)); r[1].setAttribute('height', bot.toFixed(1)); } else hg.innerHTML = hourglass(p, false); });
  }
}
// Asked the first time someone logs a left side (Job, 23 Nov). Working one side barely tires the other, so 30 s is the suggestion.
const UNI_OPTS = [0, 15, 30, 45, 60, 75, 90, 120, 150, 180].map(v => [v]);
const UNI_D = { step: 5, px: 14, n: 181 / 5 + 1 | 0 };
function askUniRest() {
  if (!A || S.profile.uniRest != null) return;
  let v = 30;
  const t = () => v ? clock(v) : 'No timer';
  const sh = openSheet(`<div class="exm uni-ask"><h2 class="exm-h">Rest between sides ${infoBtn('unirest')}</h2><div class="cap">Studies show training one side barely tires the other. Your left side keeps resting while your right side works, so a short break is enough. Your full ${esc(clock(S.profile.defaultRest || 120))} rest starts after the right side.</div>
    <div class="uni-t num mt3" aria-live="polite">${t()}</div>
    <div class="rel"><div class="ruler" id="uni-dial" style="--tw:${UNI_D.px}px"><div class="ruler-in">${Array.from({ length: UNI_D.n }, (_, i) => { const m = (i * UNI_D.step) % 30 === 0; return `<i class="${m ? 'm' : ''}">${m ? `<b>${clock(i * UNI_D.step)}</b>` : ''}</i>`; }).join('')}</div></div><span class="ruler-mark"></span></div>
    <div class="cap uni-rec">30 seconds is a good start. Slide to 0:00 for no timer.</div>
    <button class="btn block primary mt3" data-k="save">Use this</button><div class="cap mt2">Change it later in Settings → Workouts.</div></div>`, {
    label: 'Rest between sides',
    mount: b => {
      // Same slide-to-pick tick ruler as the reps and kg keypad (Job, 23 Nov), 5 s steps.
      const r = b.querySelector('#uni-dial'), inner = r.firstElementChild; let lastI = v / UNI_D.step, quiet = 0, raf = null;
      requestAnimationFrame(() => { inner.style.padding = `0 ${r.clientWidth / 2 - UNI_D.px / 2}px`; quiet = performance.now() + 300; r.scrollLeft = lastI * UNI_D.px; });
      r.addEventListener('scroll', () => { if (raf || performance.now() < quiet) return; raf = requestAnimationFrame(() => { raf = null; const i = Math.max(0, Math.min(UNI_D.n - 1, Math.round(r.scrollLeft / UNI_D.px))); if (i !== lastI) { lastI = i; v = i * UNI_D.step; b.querySelector('.uni-t').textContent = t(); buzz(3); SOUNDS.tick(); } }); }, { passive: true });
      b.onclick = ev => {
      if (!ev.target.closest('[data-k="save"]')) return;
      S.profile.uniRest = v; persist('jd/meta'); closeSheet(sh);
      // The 30 s timer is already running; move it to the picked time (0 stops it).
      if (A && REST && !REST.paused) { const gone = Math.max(0, REST.total - restLeft()); if (!v || v <= gone) REST = null; else { REST.end = Date.now() + (v - gone) * 1000; REST.total = v; } renderWorkout(); }
    }; },
  });
}
function logSet(ei, si) {
  const e = A.ex[ei], s = e.sets[si];
  if (!s.done && !s.r) { toast('Add your reps first.'); return; } // an empty set shouldn't count or start rest
  s.done = !s.done; s.at = s.done ? Date.now() : null; if (s.done) delete A.endAt;
  if (s.done && !A.practice) { if (e.sets.slice(si + 1).some(x => !x.done && x.t === s.t)) tipOnce('copy', 'Tip: hold a set to copy its kg and reps into the sets below.'); else if (ix().ws.length) tipOnce('swipe', 'Tip: swipe a set right to tick it off, or left to delete it.'); }
  if (s.done) {
    buzz(10);
    const pr = livePR(e)[si];
    let secs = partyRest() || restFor(e.name);
    // Between sides (Job, 23 Nov): after a left set whose right set is still to do, a short rest of its own (or none).
    const sd = sideOf(e.name), rx = sd === 'L' && A.ex.find(x => x.name === baseName(e.name) + ' (R)'), betweenSides = !!(rx && rx.sets[si] && !rx.sets[si].done) && !partyRest();
    if (betweenSides) { if (S.profile.uniRest == null) { secs = 30; setTimeout(() => askUniRest(), 400); } else secs = S.profile.uniRest; }
    const inSS = e.ss && A.ex[ei + 1];
    const left = A.ex.some(x => x.sets.some(y => !y.done)); // no rest after the very last set (Job, 19 Oct)
    const tsNow = A.turns && turnState(); // taking turns: your friend's set is your rest, so no timer
    if (!left || (tsNow && tsNow.now) || noRush() || (betweenSides && !secs)) REST = null; else if (!S.profile.noAutoRest && !inSS) REST = { end: Date.now() + secs * 1000, total: secs, paused: false, min: false };
    A.rpeAsk = S.profile.rpe && s.t !== 'warm' ? [ei, si] : null;
    touchA(); snapMaybe();
    if (inSS) setTimeout(() => { if (!A) return; const el = $('#ex-' + (ei + 1)); if (el) el.scrollIntoView({ behavior: smooth(), block: 'start' }); }, 600);
    const row = $(`#row-${ei}-${si}`); if (row) row.classList.add('pop');
    if (s.t !== 'warm' && s.r > 0) {
      if (!pr.length && !ghostCheck(e, si, s)) celebrate(setVerdict(s.r, repRange(e.name)));
      goldenCheck(s); if (partyIds().length) { statSync(); turnWatch(true); }
      const work = e.sets.filter(x => x.t !== 'warm'), doneN = work.filter(x => x.done).length;
      if (doneN === work.length && work.length) {
        const nx = A.ex.slice(ei + 1).find(x => x.sets.some(y => !y.done)) || A.ex.find(x => x.sets.some(y => !y.done));
        celebrate({ k: 'next', title: 'Exercise done', sub: nx ? 'Next: ' + nx.name : 'Every set done. Finish when you’re ready.', note: tidyLine(e.name), bits: 0, ms: 4000 }, 1200);
        if (nx) setTimeout(() => { if (!A) return; const el = $('#ex-' + A.ex.indexOf(nx)); if (el) el.scrollIntoView({ behavior: smooth(), block: 'start' }); }, 1700);
      }
    }
    if (pr.length) { buzz([20, 40, 60]); celebrate({ k: 'amazing', title: 'New PR', sub: `${e.name}: ${setStr(s)}`, note: pr.join(', ') === 'e1RM' ? 'Best estimated 1-rep max' : pr.join(', '), bits: 40 }); const r2 = $(`#row-${ei}-${si} .check`); if (r2) r2.classList.add('glow'); }
  } else { touchA(); if (partyIds().length) { statSync(); turnWatch(); } } // undo: the turn moves back
}
function summaryData() {
  const ex = A.ex.map(e => ({ ...e, sets: e.sets.filter(s => s.done).map(s => ({ w: s.w, r: s.r, t: s.t, ...(s.rpe ? { rpe: s.rpe } : {}), ...(s.sp ? { sp: 1 } : {}), ...(s.n ? { n: String(s.n).slice(0, 40) } : {}) })), ...(e.ss ? { ss: 1 } : {}) })).filter(e => e.sets.length);
  const rows = ex.map(e => {
    const last = lastSession(e.name); const b = clone(ix().best[e.name] || emptyBest());
    const types = new Set(); e.sets.forEach(s => { prTypes(s, b).forEach(t => types.add(t)); applyBest(s, b); });
    return { e, last, top: topSet(e.sets), vol: exVol(e.sets), types: [...types] };
  });
  return { ex, rows, vol: rows.reduce((a, r) => a + r.vol, 0), sets: ex.reduce((a, e) => a + e.sets.length, 0), prs: rows.filter(r => r.types.length).length };
}
function summaryHTML() {
  const d = summaryData(); const sp = A.splitId && splitById(A.splitId);
  const changed = sp && JSON.stringify(A.ex.map(e => e.name)) !== JSON.stringify(sp.ex.map(e => e.name));
  return `<div class="wk-body" style="padding-top:calc(16px + env(safe-area-inset-top, 0px))">
    <button class="back" data-a="sumBack" aria-label="Back to workout">${I.left}</button>
    <div><div class="eyebrow">Workout complete</div><h1>${esc(A.splitName)}</h1><button class="mt2 cap daychip" data-a="wkDay">${A.date ? esc(fmtDate(A.date, { wd: true })) : 'Today'} ▾ change day</button></div>
    <div class="card"><div class="kpis" style="grid-template-columns:repeat(4,1fr)"><div class="kpi"><b>${fmtDur((A.endAt || Date.now()) - A.start)}</b><span>time</span></div><div class="kpi"><b>${dvol(d.vol)}</b><span>${U()} volume</span></div><div class="kpi"><b>${d.sets}</b><span>sets</span></div><div class="kpi"><b class="${d.prs ? 'acc' : ''}">${d.prs}</b><span>PRs</span></div></div></div>
    <div class="card sum-cmp"><div class="card-h"><span class="eyebrow">${d.rows.some(r => r.last) ? 'Compared with last time' : ix().ws.some(w => !w.skipped && w.splitName === A.splitName) ? 'This workout' : `Your first ${esc(A.splitName)}`}</span></div><div class="list">${d.rows.map(r => `<div class="li"><div class="grow"><div class="t">${esc(r.e.name)} ${r.types.length ? `<span class="pill pr">PR · ${esc(r.types[0])}</span>` : ''}</div><div class="s num">${r.e.sets.map(setStr).join(', ')}</div></div>${r.last ? `<div class="tr f13 num"><div>top ${delta(r.top ? r.top.w : null, r.last.top ? r.last.top.w : null, v => dw(v))}</div><div>vol ${delta(r.vol, r.last.vol, v => dvol(v))}</div></div>` : d.rows.some(x => x.last) ? '<div class="tr f13 sec">first time</div>' : ''}</div>`).join('') || '<div class="empty">No sets logged. Go back and tick some sets, or discard the workout.</div>'}</div></div>
    ${partySum(d)}
    ${(() => { const lt = liftTimes(); return lt && lt.rows.length > 1 ? `<div class="card"><div class="card-h"><span class="eyebrow">Time per lift</span>${lt.rest ? `<span class="cap num">avg rest ${clock(lt.rest)}</span>` : ''}</div><div class="list">${lt.rows.map(([n, m]) => `<div class="li"><div class="grow t ell">${esc(n)}</div><span class="num cap">${m} min</span></div>`).join('')}</div></div>` : ''; })()}
    <div class="field"><label for="sum-note">Note</label><textarea class="input" id="sum-note" data-in="sumNote" placeholder="How did it go?">${esc(A.note || '')}</textarea></div>
    <div class="field"><span class="lbl">Energy <span class="cap">1 drained · 5 strong</span></span><div class="seg">${[1, 2, 3, 4, 5].map(n => `<button class="${A.energy === n ? 'on' : ''}" data-a="energy" data-k="${n}">${n}</button>`).join('')}</div></div>
    ${changed ? `<label class="card tight row between" for="sum-upd"><span>Update the ${esc(sp.name)} split with today’s exercises</span><input type="checkbox" id="sum-upd" data-in="sumUpd" ${A.updSplit ? 'checked' : ''} style="width:22px;height:22px;accent-color:var(--accent)"></label>` : ''}
    ${d.sets ? `<button class="btn primary block" data-a="saveWk">Save workout</button>` : `<button class="btn block" data-a="sumBack">Back to workout</button><button class="self-c c-neg link" data-a="wkDiscard">Discard workout</button>`}
  </div>`;
}
function saveWorkout() {
  if (!A) return; // a double tap on Save: the first tap already saved it
  const d = summaryData(); if (!d.sets) return;
  const planned = A.ex.reduce((a, e) => a + e.sets.filter(s => s.t !== 'warm').length, 0);
  const w = { id: A.id, date: A.date || ymd(new Date(A.start)), splitId: A.splitId, splitName: A.splitName, start: A.start, end: A.endAt || Date.now(), note: A.note || '', energy: A.energy || null, src: 'native', planned, ex: d.ex.map(e => ({ name: e.name, note: e.note || '', sets: e.sets, ...(e.ss ? { ss: 1 } : {}) })) };
  // Invited but never joined (Job, 9 Dec sim): not on the card, the post or your trained-together count.
  const P = partyAll().filter(m => { const f = (FRIENDS || []).find(x => x.id === m.id); return m.in || +m.s > 0 || liveOf(f) || pfOf(f); });
  if (A.gym) w.gym = A.gym; if (P.length) { w.party = P.map(m => { const f = (FRIENDS || []).find(x => x.id === m.id), l = liveOf(f), pf = !l && pfOf(f); return { id: m.id, n: m.n, ...(l ? { v: +l.v || 0, s: +l.n || 0 } : pf ? { v: +pf.v || 0, s: +pf.n || 0 } : m.s ? { v: m.v || 0, s: m.s } : {}) }; }); S.profile.joint = [...(S.profile.joint || []), w.date].slice(-200); } setPartyNext(null);
  S.workouts[w.id] = w;
  if (A.practice) { PRACTICE_W = w.id; A = null; REST = null; invalidate(); NAV.tab = 'today'; NAV.stack = []; render(); return showRecap(w.id); }
  const sp = A.splitId && splitById(A.splitId);
  let metaChanged = false;
  // Final numbers for the party (Job, 9 Dec): friends still training read these, even if their phone was locked.
  if (P.length) { S.profile.pf = { d: w.date, at: Date.now(), p: [...new Set([A.partyHost || USER.id, ...P.map(m => m.id)])].slice(0, 7), v: Math.round(d.vol || 0), n: d.sets }; metaChanged = true; }
  if (sp && A.updSplit) {
    sp.ex = A.ex.map(e => sp.ex.find(x => x.name === e.name) || { name: e.name, sets: e.sets.length, repMin: 6, repMax: 10, rest: e.rest, note: '' });
    metaChanged = true;
  }
  if (A.atGym) atGymSet(false);
  ptLeave(); A = null; REST = null; invalidate();
  if (wakeLock) { wakeLock.release().catch(() => {}); wakeLock = null; }
  persist(monthPath(w.date), 'jd/active', ...(metaChanged ? ['jd/meta'] : []));
  NAV.tab = 'today'; NAV.stack = []; render();
  showRecap(w.id, true); if (autoOn(w)) stampPost(w.id, { auto: true }); else statSync();
}

// ---------- Job’s Done recap (after saving, or from a past workout) ----------
// "That's like lifting…" in each theme's voice (Job, 19 Oct): [kg per thing, line]. The biggest thing you lifted at least 1.5 of wins.
const HEAVY = {
  mono: [[3000, n => `That’s ${n} getaway helicopters, airlifted by hand.`], [1500, n => `That’s like pushing ${n} Aston Martins out of a car park. Quietly.`], [500, n => `That’s ${n} bank vault doors. Nobody saw a thing.`], [12.4, n => `That’s ${n} gold bars. Shaken, not stirred.`]],
  spidey: [[12000, n => `That’s like stopping ${n} runaway city buses.`], [1500, n => `That’s ${n} falling taxis, caught before they hit the street.`], [100, n => `That’s ${n} villains webbed up and left for the police.`], [1, n => `That’s ${n} large pizzas, delivered on time for once.`]],
  cliffs: [[4500, n => `That’s like hauling ${n} snowcats up the trail.`], [600, n => `That’s ${n} grumpy grizzly bears carried to the summit.`], [70, n => `That’s ${n} mountain goats, every one of them complaining.`], [20, n => `That’s ${n} overpacked hiking bags.`]],
  climb: [[200, n => `That’s ${n} haul bags dragged up El Cap.`], [75, n => `That’s ${n} climbers hanging off your belay at once.`], [5, n => `That’s ${n} crash pads, stacked to the ceiling.`], [.2, n => `That’s ${n} chalk bags. Very chalky.`]],
};
function heavyLine(kg, k = theme()) {
  const L = HEAVY[k] || HEAVY.mono, h = L.find(x => kg / x[0] >= 1.5) || L[L.length - 1], t = kg / h[0];
  return h[1](Math.round(t).toLocaleString('en-GB'));
}
// Team totals for a party workout (Job, 21 Nov): you plus everyone whose numbers came back, biggest first.
// shortcut: friends' volume is in their own unit; fine while everyone in a party uses the same one.
function teamRows(w, vol) {
  const P = ((w && w.party) || []).filter(p => +p.v > 0 || +p.s > 0); if (!P.length) return null; // bodyweight-only friends show their sets
  const rows = [{ n: 'You', v: vol, s: (w.ex || []).reduce((a, e) => a + e.sets.filter(x => x.t !== 'warm').length, 0) }, ...P.map(p => ({ n: String(p.n || 'Friend').split(' ')[0], v: +p.v || 0, s: +p.s || 0 }))].sort((a, b) => b.v - a.v || b.s - a.s);
  return { rows, tot: rows.reduce((a, r) => a + r.v, 0) };
}
function recapData(id) {
  const w = S.workouts[id], I2 = ix(), ws = I2.ws.filter(x => !x.skipped);
  const num = ws.findIndex(x => x.id === id) + 1;
  const prev = ws.slice(0, Math.max(0, num - 1)).reverse().find(x => (w.splitId && x.splitId === w.splitId) || (!w.splitId && x.splitName === w.splitName));
  const vol = wVol(w), sets = w.ex.reduce((a, e) => a + e.sets.filter(x => x.t !== 'warm').length, 0), reps = w.ex.reduce((a, e) => a + e.sets.reduce((b, x) => b + (x.t !== 'warm' && x.r ? x.r : 0), 0), 0);
  const prs = I2.prs.filter(p => p.wid === id);
  const mus = {}; for (const e of w.ex) { const m = exInfo(e.name).muscle, n = e.sets.filter(x => x.t !== 'warm').length * (sideOf(e.name) ? .5 : 1); mus[m] = (mus[m] || 0) + n; }
  const musL = Object.entries(mus).sort((a, b) => b[1] - a[1]);
  const dur = w.end && w.start ? w.end - w.start : 0;
  return { w, num, prev, vol, sets, reps, prs, musL, dur, heavy: heavyLine(vol), dv: prev ? (vol - wVol(prev)) / Math.max(1, wVol(prev)) : null };
}
const RC_LINE = {};
// Finish page PR rows say what the record is and what it beat (review 2), from the workouts before this one.
const PR_SAY = { e1RM: 'Best estimated max', Heaviest: 'Heaviest set', Reps: 'Most reps at this weight' };
function prWas(p, w) {
  let hw = null, he = null, rw = null;
  for (const x of ix().ws) if (!x.skipped && x.id !== w.id && sortW(x, w) < 0) for (const e of x.ex) if (e.name === p.ex) for (const s of e.sets) if (validSet(s)) {
    if (!hw || s.w > hw.w || (s.w === hw.w && s.r > hw.r)) hw = s;
    if (!he || e1(s) > e1(he)) he = s;
    if (p.set && s.w === p.set.w && (!rw || s.r > rw.r)) rw = s;
  }
  const t = p.types[0], o = t === 'Heaviest' ? hw : t === 'Reps' ? rw : he;
  return o ? 'was ' + setStr(o) : '';
}
// The top of the finish page, dressed for each theme (Job, 16 Oct: "more interesting", smaller title).
// Small touches per theme (Job, 6 Nov): what "Next up" is called, and the seal stamped on the finish page.
const NEXT_LBL = { mono: 'Next assignment', cliffs: 'Next ascent', climb: 'Next route', spidey: 'Next patrol' };
const nextLbl = () => NEXT_LBL[theme()] || 'Next up';
const FIN_SEAL = { cliffs: 'Summit reached', spidey: 'City safe' }; // Boulder's check hold presses in instead (its corner is full)
const finSeal = k => FIN_SEAL[k] ? `<div class="fin-seal seal-${k} fin-press" aria-hidden="true">${FIN_SEAL[k]}</div>` : '';
// Boulder finish background (Job, 8 Nov): the off-white climbing wall from the chart, bolt holes and a few faded holds
const wallSVG = () => `<svg class="fin-chalk fin-wall" viewBox="0 0 400 260" preserveAspectRatio="xMidYMid slice" aria-hidden="true">${themeArt(400, 260, [[200, 300, true]])[0]}</svg>`;
function finHero(d) {
  const k = theme(), num = String(d.num).padStart(3, '0'), when = esc(fmtDate(d.w.date, { wd: true }));
  const line = esc(d.line || (d.line = doneLine(d.w)));
  // PRs moved to the numbers card below (review 2), so the split pill has the row to itself and stays one line.
  const tags = `<div class="rc-tags"><span class="rc-tag ell"><i class="sdot"></i>${esc(d.w.splitName || 'Workout')}</span></div>`;
  const check = `<div class="rc-check"><svg viewBox="0 0 52 52"><circle cx="26" cy="26" r="24"/><path d="M15 27l7 7 15-16"/></svg></div>`;
  if (k === 'mono') return `<div class="rc-hero fin fin-agent"><svg class="fin-scope" viewBox="0 0 200 200" aria-hidden="true"><circle cx="100" cy="100" r="88"/><circle cx="100" cy="100" r="56"/><path d="M100 0v70M100 130v70M0 100h70M130 100h70"/><circle class="dot" cx="100" cy="100" r="4"/></svg>
    <div class="fin-eb">Debrief · File ${num}</div><h1>Job’s done!</h1><div class="fin-stamp fin-press">Mission complete</div><div class="rc-line">${line}</div><div class="fin-sub">${when}</div>${tags}</div>`;
  if (k === 'spidey') {
    return `<div class="rc-hero fin fin-sky">${finSeal('spidey')}${halftoneSVG()}${webSVG('fin-web')}
      <canvas class="fin-bamc" width="860" height="580" aria-label="Job’s done!"></canvas>
      <div class="fin-cap"><div class="rc-line">${line}</div><div class="fin-sub">Swing #${d.num} · ${when}</div></div>${tags}</div>`;
  }
  if (k === 'cliffs') { const sk = skyOfW(d.w); return `<div class="rc-hero fin fin-summit tod-${sk.tod}" style="--sky1:${sk.s1};--sky2:${sk.s2};--sky3:${sk.s3}">${finSeal('cliffs')}<div class="fin-ridges" aria-hidden="true"></div><svg class="fin-flag" viewBox="0 0 60 70" aria-hidden="true"><path d="M8 68V6"/><path class="f" d="M8 6l40 10-40 12z"/></svg>
    <div class="fin-eb">Trail log · Route #${d.num}</div><h1>Job’s done!</h1><div class="rc-line">${line}</div><div class="fin-sub">${when}</div>${tags}</div>`; }
  // Boulder (Job, 8 Nov, like the story card): a clean white route card taped to the chalk wall, JOB'S DONE written on the
  // left tape, ROUTE CARD and a capital SENT!, the route number on a yellow hold
  handFont();
  const hold = (c, st) => `<svg class="fin-rock" style="${st}" viewBox="0 0 40 30" aria-hidden="true"><path d="M5 18C3 9 12 3 21 4s15 6 14 13-9 10-17 9S7 25 5 18z" fill="${c}"/><circle cx="20" cy="15" r="2.4" fill="#3A332C" opacity=".55"/></svg>`;
  return `<div class="rc-hero fin fin-boulder">${hold('#5BA4CF', 'left:42%;top:calc(env(safe-area-inset-top, 0px) + 2px);width:40px;transform:rotate(-18deg)')}<div class="fin-tag"><div class="fin-tape-r tl">${tapeSVG('tape', 1)}<span>Job’s done</span></div>${tapeSVG('tape fin-tr', 1)}
    <div class="fin-row"><div><div class="fin-eb">Route card</div><h1>SENT!</h1></div><div class="fin-num">#${d.num}</div></div>
    <div class="rc-line">${line}</div><div class="fin-sub">${when}</div>${tags}</div></div>`;
}
// Boulder: a clean strip of climbing tape; the torn ends mirror each other so both corners match (Job, 8 Dec)
function tapeSVG(cls, seed) {
  let n = seed * 9301 + 49297; const r = () => ((n = (n * 16807) % 2147483647) / 2147483647);
  const z = []; for (let y = 0; y <= 24; y += 3) z.push(r() * 4 - 1);
  const d = 'M4 0' + z.map((o, i) => `L${(76 + o).toFixed(1)} ${i * 3}`).join('') + z.slice().reverse().map((o, i) => `L${(4 - o).toFixed(1)} ${24 - i * 3}`).join('') + 'Z';
  return `<svg class="${cls}" viewBox="0 0 80 24" preserveAspectRatio="none" aria-hidden="true"><path class="tb" d="${d}"/></svg>`;
}
// Boulder: chalk on the wall: dusty clouds, speckle and finger swipes.
let CHALK = '';
function chalkSVG() {
  if (CHALK) return CHALK; let n = 11; const r = () => ((n = (n * 16807) % 2147483647) / 2147483647); let sp = '';
  [[40, 60, 70], [360, 210, 60], [300, 20, 40], [20, 230, 46]].forEach(([x, y, R]) => { for (let i = 0; i < 70; i++) { const t = r() * 7, dd = Math.pow(r(), .6) * R; sp += `<circle cx="${(x + Math.cos(t) * dd).toFixed(1)}" cy="${(y + Math.sin(t) * dd * .8).toFixed(1)}" r="${(.6 + r() * 1.8).toFixed(1)}" opacity="${(.5 + r() * .5).toFixed(2)}"/>`; } });
  const sw = (x, y, a, l) => [0, 1, 2].map(f => { const ox = -Math.sin(a) * f * 7, oy = Math.cos(a) * f * 7, L = l * (.7 + r() * .3); return `<path d="M${(x + ox).toFixed(1)} ${(y + oy).toFixed(1)}l${(Math.cos(a) * L).toFixed(1)} ${(Math.sin(a) * L).toFixed(1)}"/>`; }).join('');
  return (CHALK = `<svg class="fin-chalk" viewBox="0 0 400 260" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><defs><filter id="chb" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="9"/></filter><filter id="chs"><feTurbulence type="fractalNoise" baseFrequency=".9" numOctaves="2"/><feDisplacementMap in="SourceGraphic" scale="4"/></filter></defs>
    <g filter="url(#chb)" class="cd"><ellipse cx="40" cy="60" rx="70" ry="48"/><ellipse cx="365" cy="215" rx="66" ry="44"/><ellipse cx="300" cy="18" rx="44" ry="26"/><ellipse cx="18" cy="232" rx="48" ry="32"/><ellipse cx="200" cy="250" rx="40" ry="16"/></g>
    <g class="cs">${sp}</g><g class="cw" filter="url(#chs)">${sw(330, 70, 2.5, 60)}${sw(250, 196, -.35, 48)}</g></svg>`);
}
// Comic halftone: dots shrink as they fade away from the bottom right corner.
let HALFTONE = '';
function halftoneSVG() {
  if (HALFTONE) return HALFTONE; let c = '';
  for (let y = 0, row = 0; y <= 300; y += 11, row++) for (let x = row % 2 ? 5.5 : 0; x <= 400; x += 11) { const t = Math.hypot(400 - x, 300 - y) / 420, r = 3.4 * (1 - t); if (r > .35) c += `<circle cx="${x}" cy="${y}" r="${r.toFixed(2)}"/>`; }
  return (HALFTONE = `<svg class="fin-dots" viewBox="0 0 400 300" preserveAspectRatio="xMaxYMax slice" aria-hidden="true">${c}</svg>`);
}
// A spider web hanging from the top right corner: straight spokes, threads that sag towards the corner between them.
function webSVG(cls) {
  const S = 7, R = 150, sp = [...Array(S)].map((_, i) => .02 + i / (S - 1) * (Math.PI / 2 - .04));
  let d = sp.map(a => `M150 0L${(150 - Math.cos(a) * R).toFixed(1)} ${(Math.sin(a) * R).toFixed(1)}`).join('');
  for (let r = 26; r < R; r += 24) sp.forEach((a, i) => { const x = 150 - Math.cos(a) * r, y = Math.sin(a) * r; if (!i) { d += `M${x.toFixed(1)} ${y.toFixed(1)}`; return; } const m = (a + sp[i - 1]) / 2, q = r * .8; d += `Q${(150 - Math.cos(m) * q).toFixed(1)} ${(Math.sin(m) * q).toFixed(1)} ${x.toFixed(1)} ${y.toFixed(1)}`; });
  return `<svg class="${cls}" viewBox="0 0 150 150" aria-hidden="true"><path d="${d}"/></svg>`;
}
function showRecap(id, fresh) {
  const d = recapData(id); if (!d.w) return;
  d.line = RC_LINE[id + theme()] || (RC_LINE[id + theme()] = doneLine(d.w));
  const old = document.getElementById('recap'); if (old) old.remove(); document.querySelectorAll('.toast').forEach(t => t.remove());
  if (fresh) { const cb = comebackNote(d.w); if (cb) setTimeout(() => toastLater(cb, 3500), 1600); }
  const el = document.createElement('div'); el.id = 'recap'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', 'Workout recap');
  const pr = new Map(d.prs.map(p => [p.ex, p])), mx = d.musL.length ? d.musL[0][1] : 1;
  const h = d.w.ex.map(e => { const H = ix().hist[e.name] || [], k = H.findIndex(x => x.wid === d.w.id), p = k > 0 ? H[k - 1] : null, t = topSet(e.sets);
    let dl = '<span class="rc-dl new">New</span>';
    if (p && p.top && t) { const dk = t.w - p.top.w, dr = t.r - p.top.r;
      dl = dk > 0.01 ? `<span class="rc-dl up">▲ ${dw(dk)} ${U()}</span>` : dk < -0.01 ? `<span class="rc-dl dn">▼ ${dw(-dk)} ${U()}</span>` : dr > 0 ? `<span class="rc-dl up">▲ ${dr} rep${dr > 1 ? 's' : ''}</span>` : dr < 0 ? `<span class="rc-dl dn">▼ ${-dr} rep${dr < -1 ? 's' : ''}</span>` : '<span class="rc-dl">Same as last</span>'; }
    return { e, t, dl }; });
  const pv = d.prev ? wVol(d.prev) : 0, top = Math.max(d.vol, pv, 1);
  const wk = ix().ws.filter(x => !x.skipped && mondayOf(x.date) === mondayOf(d.w.date)).length, tgt = Math.max(wk, S.profile.weeklyTarget || 4);
  const sp = wSplit(d.w), col = sp ? sp.color : 'var(--accent)', nx = nextSplit();
  const n1 = n => (n % 1 ? n.toFixed(1) : n) + (n === 1 ? ' set' : ' sets');
  el.innerHTML = `<div class="rc-body" style="--split:${col};--ink:${sp ? inkOn(sp.color) : '#fff'}">
    <button class="back rc-home" id="rc-home" aria-label="Home">${I.left}</button>
    ${finHero(d)}
    <div class="card"><div class="kpis rc-k">${d.dur ? `<div class="kpi"><b>${fmtDur(d.dur)}</b><span>time</span></div>` : ''}<div class="kpi"><b class="num" data-roll>${dvol(d.vol)}</b><span>${U()} lifted</span></div><div class="kpi"><b>${d.sets}</b><span>sets</span></div><div class="kpi"><b>${d.prs.length}</b><span>${d.prs.length === 1 ? 'PR' : 'PRs'}</span></div></div></div>
    <div class="card rc-vol">
      <div class="eyebrow">Volume</div>
      <div class="rc-heavy">${esc(d.heavy)}</div>
      ${d.prev ? `<div class="rc-cmp">
        <div class="rc-bar"><span>Today</span><i><b style="width:${Math.round(d.vol / top * 100)}%"></b></i><em class="num">${dvol(d.vol)}</em></div>
        <div class="rc-bar was"><span>Last ${esc(fmtDate(d.prev.date))}</span><i><b style="width:${Math.round(pv / top * 100)}%"></b></i><em class="num">${dvol(pv)}</em></div>
        <div class="cap ${d.dv >= 0 ? 'c-pos' : ''}">${d.dv >= 0 ? `${Math.round(d.dv * 100)}% more volume than your last ${esc(d.w.splitName || 'workout')}` : d.w.planned && d.sets < d.w.planned ? `A shorter session: ${d.sets} of ${d.w.planned} planned sets done.` : `${Math.abs(Math.round(d.dv * 100))}% less volume than your last ${esc(d.w.splitName || 'workout')}`}</div></div>` : ''}
    </div>
    ${d.prs.length ? `<div class="card"><div class="card-h"><span class="eyebrow">Personal records</span></div>${d.prs.map(p => `<div class="rc-pr"><span class="rc-medal" aria-hidden="true">PR</span><div class="grow"><div class="t">${esc(p.ex)}</div><div class="cap">${esc([p.types.map(t => PR_SAY[t] || t).join(' · '), prWas(p, d.w)].filter(Boolean).join(' · '))}</div></div><b class="num">${setStr(p.set)}</b></div>`).join('')}</div>` : ''}
    <button class="card row between rc-fold" aria-expanded="false" data-fold><span><span class="eyebrow">Every lift</span><span class="mt1 rc-fold-s">${plural(h.length, 'exercise')} · muscles worked</span></span>${I.down}</button>
    <div class="rc-folded" hidden><div class="card"><div class="card-h"><span class="eyebrow">Exercises</span></div><div class="list">${h.map(({ e, t, dl }) => `<div class="li"><div class="grow"><div class="t">${esc(e.name)} ${pr.has(e.name) ? '<span class="pill pr">PR</span>' : ''}</div><div class="s num">${e.sets.map(setStr).join('  ·  ')}</div></div><div class="rc-right"><b class="num">${t ? setStr(t) : '—'}</b>${dl}</div></div>`).join('')}</div></div>
    <div class="card"><div class="mb3 eyebrow">Muscles worked</div>${d.musL.map(([m, n]) => `<div class="rc-mu"><span>${esc(m)}</span><i><b style="width:${Math.round(n / mx * 100)}%"></b></i><em class="num">${n1(n)}</em></div>`).join('')}</div></div>
    ${(() => { const gr = d.w.ex.map(e => goalState(e.name)).filter(G => G && G.hit === d.w.date); return gr.length ? `<div class="card"><div class="card-h"><span class="eyebrow">Goal reached</span></div>${gr.map(G => `<div class="row between"><span>${esc(G.name)}</span><span class="num fw6">${dw(G.w)} ${U()} × ${G.r}</span></div>`).join('')}</div>` : ''; })()}
    ${(() => { const nb = badgeList().filter(b => b.at === d.w.date); return nb.length ? `<div class="card"><div class="mb3 eyebrow">${nb.length > 1 ? 'Badges' : 'Badge'} earned</div><div class="badges">${nb.map(badgeHTML).join('')}</div></div>` : ''; })()}
    <div class="card rc-week"><div class="row between"><span class="eyebrow">This week</span><span class="cap">${esc(streakText())}</span></div>
      <div class="rc-dots">${Array.from({ length: tgt }, (_, i) => `<i class="${i < wk ? 'on' : ''}"></i>`).join('')}</div>
      <div class="cap">${wk} of ${plural(S.profile.weeklyTarget || 4, 'workout')}${nx ? ` · ${nextLbl()}: <b class="c-text">${esc(nx.name)}</b>` : ''}</div></div>
    <button class="link cap rc-del" id="rc-del">Delete this workout</button>
    <div class="rc-foot"><div class="grid2"><button class="btn block" id="rc-share">Share</button><button class="btn primary block" id="rc-done">${STAMP[d.w.id] ? 'Edit post' : 'Post'}</button></div></div>
  </div>`;
  document.body.appendChild(el);
  const bc = el.querySelector('.fin-bamc'); if (bc) drawBam(bc.getContext('2d'), 330, 290);
  requestAnimationFrame(() => el.classList.add('in'));
  const close = () => { el.classList.remove('in'); setTimeout(() => el.remove(), 250); if (fresh) setTimeout(maybeInstallGuide, 400); };
  // Done is gone (the workout was saved on the screen before): Home closes, Post opens the new-post screen (Job, 8 Nov)
  el.querySelector('#rc-done').onclick = () => openComposer(d.w.id, () => { close(); NAV.tab = 'friends'; NAV.stack = []; render(); });
  el.querySelector('#rc-home').onclick = () => { close(); NAV.tab = 'today'; NAV.stack = []; render(); };
  el.querySelector('#rc-del').onclick = () => confirmSheet({ title: 'Delete this workout?', body: 'It comes off your history, PRs and streak. You can undo right after.', ok: 'Delete workout', danger: true, key: false,
    onOk: () => { const sid = STAMP[d.w.id]; if (sid) gymRpc('jobdone_post_delete', { p_id: sid }).then(() => { delete STAMP[d.w.id]; FEED = null; }).catch(() => {}); close(); ACT.wkDelete({ dataset: { id: d.w.id } }); } });
  { const f = el.querySelector('[data-fold]'), box = el.querySelector('.rc-folded'); if (f && box) f.onclick = () => { const open = box.hidden; box.hidden = !open; f.setAttribute('aria-expanded', open); f.classList.toggle('open', open); }; }
  el.querySelector('#rc-share').onclick = () => openShareSheet(d);
  if (fresh) rollNums(el); else el.querySelectorAll('.fin-press').forEach(x => x.classList.remove('fin-press'));
  // Confetti is for a PR finish only (review 2, V23), so a record feels bigger than a normal day.
  if (fresh) { if (d.prs.length) confetti(110); try { SOUNDS.amazing(); } catch (e) {} }
  if (fresh) { const m = milestoneOf(d.w); if (m) { confetti(160); celebrate({ k: 'mile', title: m[0], sub: m[1], bits: 0, ms: 4500 }, 700); } }
}
// Big moments (v177): workout 1, 10, 25, 50, 100 and so on, and each year since the first workout. One loud celebration, then gone.
const MILES = [1, 10, 25, 50, 75, 100, 150, 200, 250, 300, 365, 400, 500, 750, 1000];
const MILE_LINE = { 1: 'Day one. Everything counts from here.', 10: 'Double digits.', 25: 'A quarter of the way to 100.', 50: 'Fifty sessions. That’s a habit now.', 100: 'Triple digits. Not many get this far.', 365: 'A workout for every day of a year.', 1000: 'A thousand. Take a bow.' };
function milestoneOf(w) {
  const ws = ix().ws.filter(x => !x.skipped).map(x => x.date).sort(), n = ws.length;
  const first = ws[0], prev = ws[n - 2], yrs = d => d && first ? Math.floor((new Date(d) - new Date(first)) / 31557600000) : 0;
  const y = yrs(w.date);
  if (y >= 1 && yrs(prev) < y) return [y === 1 ? 'One year of training' : `${y} years of training`, `Since your first workout on ${fmtDate(first, { y: true })}.`];
  if (MILES.includes(n)) return [n === 1 ? 'First workout logged' : `${n} workouts`, MILE_LINE[n] || 'Another big number on the board.'];
  return null;
}
// Draw the recap as a 1080x1350 share card. Each theme has its own card (Job, 16 Oct):
// Agent = mission debrief, Skyline = night patrol comic, Summit = summit log with an elevation profile, Boulder = route tag on the wall.
// The Skyline BAM! burst Job picked (16 Oct): red halftone ring, jagged red burst, yellow rim, white core, extruded orange letters.
// Drawn centred on BX, BY; the share card and the finish page both use it.
function drawBam(g, BX, BY) {
  const RED = '#E2231A', F = (wt, px) => `${wt} ${px}px -apple-system, "SF Pro Display", system-ui, sans-serif`, BAM = Object.assign({ rim: '#FFD21F', core: '#FFFFFF', l: ['#D91A12', '#F26A1B', '#FFC61A'], dots: 'rgba(255,214,60,.75)' });
    const burst = (n, rIn, rOut, sx, sy, rot, jit) => { g.beginPath(); for (let i = 0; i < n * 2; i++) { const a = rot + i / (n * 2) * Math.PI * 2, r = i % 2 ? rIn : rOut * (1 + jit * Math.sin(i * 7.3)); g.lineTo(BX + Math.cos(a) * r * sx, BY + Math.sin(a) * r * sy); } g.closePath(); };
    g.save(); g.translate(BX, BY); g.rotate(-.13); g.scale(.84, .84); g.translate(-BX, -BY); // the whole burst leans, kept small in the top left
    g.save(); burst(13, 230, 420, 1.25, .78, .1, .18); g.clip();
    for (let y = BY - 360; y < BY + 360; y += 22) for (let x = BX - 560; x < BX + 560; x += 22) { const dx = (x - BX) / 1.25, dy = (y - BY) / .78, dd = Math.hypot(dx, dy), r = Math.max(0, 7.5 * (1 - Math.abs(dd - 330) / 140)); if (r > .6) { g.fillStyle = RED; g.beginPath(); g.arc(x + ((y / 22) % 2 ? 11 : 0), y, r, 0, 7); g.fill(); } }
    g.restore();
    burst(11, 210, 330, 1.25, .78, .25, .22); g.fillStyle = RED; g.fill(); g.lineWidth = 6; g.strokeStyle = '#7A0D0A'; g.stroke();
    burst(11, 190, 262, 1.25, .78, .27, .15); g.fillStyle = BAM.rim; g.fill();
    burst(11, 172, 240, 1.25, .78, .27, .15); g.fillStyle = BAM.core; g.fill();
    // Letters drawn one by one, each with its own width, height and tilt, then the whole word is bent like a hand-lettered BAM!:
    // Job picked the per-letter warp without the perspective bend (16 Oct), so the bend is off (from = to = 1).
    const glyph = (q, ch, px, sx, sy) => {
      q.save(); q.scale(sx, sy); q.font = F(900, px); q.textAlign = 'center'; q.lineJoin = 'round';
      for (let k = 16; k > 0; k -= 2) { q.fillStyle = '#111'; q.fillText(ch, k / sx, k / sy); }
      q.lineWidth = 15 / Math.min(sx, sy); q.strokeStyle = '#111'; q.strokeText(ch, 0, 0);
      const gr2 = q.createLinearGradient(0, -px * .8, 0, 0); gr2.addColorStop(0, BAM.l[0]); gr2.addColorStop(.6, BAM.l[1]); gr2.addColorStop(1, BAM.l[2]); q.fillStyle = gr2; q.fillText(ch, 0, 0);
      q.globalCompositeOperation = 'source-atop'; q.fillStyle = BAM.dots; const cw = q.measureText(ch).width;
      for (let yy = -px * .78; yy < 6; yy += 13) for (let xx = -cw / 2 - 6; xx < cw / 2 + 6; xx += 13) { const r = 3.6 * Math.max(0, (yy + px * .78) / (px * .78)); if (r > .5) { q.beginPath(); q.arc(xx + (Math.round(yy / 13) % 2 ? 6.5 : 0), yy, r, 0, 7); q.fill(); } }
      q.globalCompositeOperation = 'source-over'; q.restore(); };
    const word = (t, cx, cy, px, spec, warp) => {
      const o = document.createElement('canvas'), OW = 1000, OH = Math.round(px * 2.6); o.width = OW; o.height = OH; const q = o.getContext('2d');
      q.font = F(900, px); const ws = [...t].map((ch, i) => q.measureText(ch).width * spec[i][0] * .97); const tot = ws.reduce((a, b) => a + b, 0);
      let x = OW / 2 - tot / 2; const base = OH * .66;
      [...t].forEach((ch, i) => { const [sx, sy, rot, dy] = spec[i]; q.save(); q.translate(x + ws[i] / 2, base + dy); q.rotate(rot); q.transform(1, 0, -.1, 1, 0, 0); glyph(q, ch, px, sx, sy); q.restore(); x += ws[i]; });
      // bend: draw in thin columns, each stretched by its position (small on the left, huge on the right) and lifted on an arc
      const x0 = OW / 2 - tot / 2 - 40, x1 = OW / 2 + tot / 2 + 60, span = x1 - x0;
      for (let sx0 = x0; sx0 < x1; sx0 += 2) {
        const u = (sx0 - x0) / span, k = warp.from + (warp.to - warp.from) * Math.pow(u, 1.15), lift = Math.sin(u * Math.PI) * warp.arc;
        const dx = cx - span * warp.wide / 2 + (sx0 - x0) * warp.wide;
        g.drawImage(o, sx0, 0, 2, OH, dx, cy - base * k - lift, 2 * warp.wide + .6, OH * k);
      }
    };
    word('JOB’S', BX - 34, BY - 6, 138, [[.98, .78, -.17, 16], [1.38, 1.0, -.06, 0], [1.5, 1.16, .03, -8], [.9, 1.1, .08, -14], [1.28, 1.32, .13, 6]], { from: 1, to: 1, arc: 0, wide: 1 });
    word('DONE!', BX - 16, BY + 156, 138, [[1.12, .82, -.13, 10], [1.48, 1.04, -.04, 0], [1.36, 1.2, .05, -6], [1.2, 1.36, .1, 4], [.92, 1.56, .17, 16]], { from: 1, to: 1, arc: 0, wide: 1 });
    g.letterSpacing = '0px';
  g.restore();
}
// A small invite at the foot of every share card, in the theme's voice (Job, 16 Oct), and in the text that goes with it.
const APP_URL = 'jobdone-peach.vercel.app';
const INVITE = { mono: 'Your mission awaits', spidey: 'Suit up', cliffs: 'Start your own climb', climb: 'Send your own routes' };
const inviteText = () => `Job’s Done! ${INVITE[theme()] || INVITE.cliffs} at https://${APP_URL}`;
async function drawShare(d, o = shareOpts(d)) {
  // story = full-screen 9:16 for Instagram Stories (Job, 19 Oct): the scenery fills 1920 tall, the card's content keeps its 1350 layout, centred inside the story's safe area
  const W = 1080, CH = 1350, H = o.story ? 1920 : CH, c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d');
  const SANS = '-apple-system, "SF Pro Display", system-ui, sans-serif', MONO = SANS /* Agent uses the same font as the other themes (Job, 10 Dec) */;
  const F = (wt, px, fam = SANS) => `${wt} ${px}px ${fam}`;
  try { await document.fonts.ready; } catch (e) {}
  const img = src => new Promise(r => { if (!src) return r(null); const i = new Image(); i.onload = () => r(i); i.onerror = () => r(null); i.src = src; setTimeout(() => r(null), 3000); });
  const urlOf = s => { const m = /url\(\s*"((?:[^"\\]|\\.)*)"\s*\)/.exec(s || '') || /url\(\s*'?([^')]+)'?\s*\)/.exec(s || ''); return m ? m[1].replace(/\\"/g, '"') : null; };
  const bgOf = (sel, pseudo) => { const el = document.querySelector(sel); return el ? urlOf(getComputedStyle(el, pseudo || null).backgroundImage) : null; };
  const cover = (i, x = 0, y = 0, w = W, h = H, ay = 0) => { if (!i) return; const iw = i.naturalWidth || 390, ih = i.naturalHeight || 844, s = Math.max(w / iw, h / ih); g.drawImage(i, x + (w - iw * s) / 2, y + (h - ih * s) * ay, iw * s, ih * s); };
  const cs = getComputedStyle(document.documentElement), tok = (k, f) => (cs.getPropertyValue(k).trim() || f);
  const fit = (t, n) => t.length > n ? t.slice(0, n - 1) + '…' : t;
  // by measured width, with the current font and letter spacing: a 40-letter split ran off the card (break test, 9 Dec)
  const fitW = (t, mw) => { if (g.measureText(t).width <= mw) return t; while (t.length > 1 && g.measureText(t + '…').width > mw) t = t.slice(0, -1); return t.trimEnd() + '…'; };
  const fitPre = (pre, suf, mw) => fitW(pre, mw - g.measureText(suf).width) + suf;
  const RR = (x, y, w, h, r) => { g.beginPath(); g.roundRect(x, y, w, h, r); };
  const sp = (t, ls) => { g.letterSpacing = ls + 'px'; return t; };
  const line = d.line || RC_LINE[d.w.id] || doneLine(d.w);
  // the theme's 'That's like…' comparison from the recap goes on every card (Job, 20 Oct)
  const team = o.team ? teamRows(d.w, d.vol) : null;
  const heavy = team ? heavyLine(team.tot).replace(/\.\s*$/, ', as a team.') : d.heavy || heavyLine(d.vol);
  // with no lifts on the card (Job, 22 Oct): muscles worked and the week's streak fill the space, no weights or exercise names
  const wkN = ix().ws.filter(x => !x.skipped && mondayOf(x.date) === mondayOf(d.w.date)).length, wkT = Math.max(wkN, S.profile.weeklyTarget || 4);
  // fill: 'both' (muscles + week), 'mus', 'week', or 'shrink' (nothing added, the layout closes the gap)
  const FILL = o.fill || 'both';
  const fillIn = (x, y, w, h, st) => { if (FILL === 'shrink') return; const fam = st.mono ? MONO : SANS; g.textAlign = 'left';
    const showM = FILL !== 'week', showW = FILL !== 'mus', big = FILL !== 'both';
    g.fillStyle = st.dim; g.font = F(800, 24, fam); g.fillText(sp(showM ? st.title : 'THIS WEEK', 4), x, y); g.letterSpacing = '0px'; let yy = y + 30;
    if (showM) { const mus = d.musL.slice(0, 4), mx = mus.length ? mus[0][1] : 1, cw = w / Math.max(3, mus.length), bh = big ? 22 : 14;
      mus.forEach(([m, n], i) => { const cx = x + i * cw; g.fillStyle = st.ink; g.font = F(700, big ? 30 : 26, fam); g.fillText(fit(m, 11), cx, yy + (big ? 34 : 28));
        g.fillStyle = st.track; RR(cx, yy + (big ? 54 : 44), cw - 28, bh, bh / 2); g.fill(); g.fillStyle = st.bar; RR(cx, yy + (big ? 54 : 44), Math.max(bh, (cw - 28) * n / mx), bh, bh / 2); g.fill(); });
      yy += big ? 110 : 84; }
    if (showW) { const r = big ? 22 : 13, gap = big ? 60 : 40; yy += big ? 30 : 16; for (let i = 0; i < wkT; i++) { g.beginPath(); g.arc(x + r + i * gap, yy - r * .7, r, 0, 7); g.fillStyle = i < wkN ? st.bar : st.track; g.fill(); }
      g.fillStyle = st.ink; g.font = F(700, big ? 32 : 28, fam); if (big) g.fillText(`${wkN} of ${wkT} workouts this week · ${streakText()}`, x, yy + 54);
      else g.fillText(`${wkN} of ${wkT} this week · ${streakText()}`, x + wkT * gap + 10, yy); } };
  const wrap = (t, x, y, mw, lh, max = 2) => { const words = t.split(' '); let ln = '', n = 0; for (const w of words) { const tr = ln ? ln + ' ' + w : w; if (g.measureText(tr).width > mw && ln) { if (n === max - 1) break; g.fillText(ln, x, y + n * lh); n++; ln = w; } else ln = tr; } if (ln) { g.fillText(ln, x, y + n * lh); n++; } return n; };
  const prn = new Map(d.prs.map(p => [p.ex, p.set]));
  const lifts = mergeLR(d.w.ex.map(e => ({ name: e.name, sets: e.sets })), e => { const t = prn.get(e.name) || topSet(e.sets); return t ? setStr(t) : '—'; })
    .map(r => ({ ...r, txt: r.txt.replace(' each side', ''), pr: d.w.ex.some(e => baseName(e.name) === baseName(r.name) && prn.has(e.name)),
      vol: d.w.ex.filter(e => baseName(e.name) === baseName(r.name)).reduce((a, e) => a + exVol(e.sets), 0) }));
  const allLifts = lifts.slice();
  // what's on the card is the person's choice (Job, 19 Oct): stats can be hidden one by one, lifts picked or turned off
  const stats = [d.dur ? [fmtDur(d.dur), 'time', 'time'] : [String(d.reps), 'reps', 'time'], [dvol(d.vol), U() + ' lifted', 'vol'], [String(d.sets), 'sets', 'sets'], [String(d.prs.length), d.prs.length === 1 ? 'PR' : 'PRs', 'prs']]
    .filter(s => !o.hide.includes(s[2]));
  const hotStat = s => s[2] === 'prs' && d.prs.length;
  lifts.splice(0, lifts.length, ...(o.lifts ? lifts.filter(r => !o.pick || o.pick.includes(r.name)) : []));
  if (team) { // team-up card: one row per person, top lifter marked
    lifts.splice(0, lifts.length, ...team.rows.slice(0, 6).map((r, i) => ({ name: r.n, txt: r.v ? `${dvol(r.v)} ${U()} · ${Math.round(r.v / (team.tot || 1) * 100)}%` : plural(r.s, 'set'), pr: i === 0, tag: 'MVP', vol: r.v })));
    const vi = stats.findIndex(x => x[2] === 'vol'); if (vi >= 0) stats[vi] = [dvol(team.tot), U() + ' as a team', 'vol'];
    const si = stats.findIndex(x => x[2] === 'sets'), ts = (d.w.party || []).reduce((a, p) => a + (+p.s || 0), d.sets); if (si >= 0 && ts > d.sets) stats[si] = [String(ts), 'team sets', 'sets']; } // the same people as the kg next to it
  const pw = (d.w.party || [])[0], date = fmtDate(d.w.date, { wd: true }) + (pw && !team ? ` · with ${String(pw.n || 'a friend').split(' ')[0]}${pw.v && d.w.party.length === 1 ? ` ${dvol(pw.v)} ${U()}` : ''}${d.w.party.length > 1 ? ` +${d.w.party.length - 1}` : ''}` : ''), split = d.w.splitName || 'Workout';
  const icon = HOSTED ? await img('icons/apple-touch-icon.png?v=7') : null;
  const mark = (x, y, col, s = 1) => { let x0 = x; if (icon) { g.save(); RR(x, y - 44 * s, 56 * s, 56 * s, 14 * s); g.clip(); g.drawImage(icon, x, y - 44 * s, 56 * s, 56 * s); g.restore(); x0 = x + 72 * s; } g.fillStyle = col; g.font = F(800, 32 * s); g.fillText(sp('Job’s Done', 0), x0, y); };
  let OY = (H - CH) / 2;
  const k = theme();
  if (k === 'climb') await handFont();
  const GAP = !lifts.length && FILL === 'shrink' ? { mono: 230, spidey: 250, cliffs: 210, climb: 330 }[k] || 0 : 0;
  if (o.story) OY += GAP / 2;

  if (k === 'mono') {
    // Agent: mission debrief on the obsidian wallpaper
    g.fillStyle = '#0B0B0E'; g.fillRect(0, 0, W, H);
    cover(await img(bgOf('#bg', '::before')));
    let gr = g.createLinearGradient(0, 0, 0, H); gr.addColorStop(0, 'rgba(8,8,10,.25)'); gr.addColorStop(.45, 'rgba(8,8,10,.72)'); gr.addColorStop(1, 'rgba(8,8,10,.92)'); g.fillStyle = gr; g.fillRect(0, 0, W, H);
    const RED = '#E0303C', DIM = 'rgba(255,255,255,.55)';
    g.save(); g.translate(0, OY);
    // scope reticle behind the headline
    g.save(); g.strokeStyle = 'rgba(255,255,255,.10)'; g.lineWidth = 3; const cx = 820, cy = 300;
    [210, 140].forEach(r => { g.beginPath(); g.arc(cx, cy, r, 0, 7); g.stroke(); });
    g.beginPath(); g.moveTo(cx - 260, cy); g.lineTo(cx - 40, cy); g.moveTo(cx + 40, cy); g.lineTo(cx + 260, cy); g.moveTo(cx, cy - 260); g.lineTo(cx, cy - 40); g.moveTo(cx, cy + 40); g.lineTo(cx, cy + 260); g.stroke();
    g.fillStyle = 'rgba(224,48,60,.55)'; g.beginPath(); g.arc(cx, cy, 8, 0, 7); g.fill(); g.restore();
    g.fillStyle = RED; g.font = F(700, 26, MONO); const hd = sp(`DEBRIEF · FILE ${String(d.num).padStart(3, '0')} · ${date.toUpperCase()}`, 4); g.fillText(hd, 72, 110); const hw = g.measureText(hd).width;
    g.textAlign = 'right'; g.fillStyle = DIM; if (72 + hw + 40 < W - 72 - g.measureText(sp('EYES ONLY', 4)).width) g.fillText(sp('EYES ONLY', 4), W - 72, 110); g.textAlign = 'left'; // a long line (training with friends) wins over the label
    g.fillStyle = '#fff'; g.font = F(900, 128); g.fillText(sp('MISSION', -2), 64, 270); g.fillText(sp('COMPLETE', -2), 64, 396);
    // red stamp
    g.save(); g.translate(78, 556); g.rotate(-.05); g.strokeStyle = RED; g.lineWidth = 6; RR(-10, -58, 400, 84, 10); g.stroke();
    g.fillStyle = RED; g.font = F(900, 50, MONO); g.fillText(sp('JOB’S DONE', 6), 22, 2); g.restore();
    g.fillStyle = DIM; g.font = F(500, 34); g.fillText(sp(fit(line, 40), 0), 70, 470);
    // dossier rows
    let y = 680; const row = (a, b, hot) => { g.font = F(600, 28, MONO); g.fillStyle = DIM; g.fillText(sp(a, 3), 72, y); const aw = g.measureText(a).width;
      g.font = F(700, 38); g.letterSpacing = '0px'; const bw = g.measureText(b).width; g.fillStyle = 'rgba(255,255,255,.22)'; for (let x = 72 + aw + 24; x < W - 72 - bw - 20; x += 16) g.fillRect(x, y - 6, 6, 3);
      g.fillStyle = hot ? RED : '#fff'; g.textAlign = 'right'; g.fillText(b, W - 72, y + 2); g.textAlign = 'left'; y += 54; };
    row('OPERATION', fit(split, 22)); stats.filter(s => !(team && s[2] === 'prs')).forEach(s => row(s[1].toUpperCase().replace(' LIFTED', ' MOVED'), s[0], hotStat(s))); // a team card: PRs are only yours, and the room goes to the team
    g.letterSpacing = '0px'; g.fillStyle = 'rgba(255,255,255,.85)'; g.font = `italic 600 32px ${SANS}`; y += 4 + (wrap(heavy, 72, y, W - 144, 42) - 1) * 42 + 30;
    if (lifts.length) { y += 26; g.fillStyle = RED; g.fillRect(72, y - 38, W - 144, 3); g.font = F(700, 26, MONO); g.fillText(sp(team ? 'OPERATIVES' : 'LIFTS', 4), 72, y + 8); y += 64;
    const LS = lifts.sort((a, b) => b.pr - a.pr).slice(0, team ? 6 : 5), step = team ? Math.max(42, Math.min(58, (CH - 104 - y) / Math.max(1, LS.length - 1))) : 58, sm = step < 50; // everyone on the team fits
    for (const r of LS) {
      if (y > CH - (team ? 100 : 120)) break;
      g.fillStyle = '#fff'; g.font = F(700, sm ? 31 : 36); g.fillText(sp(fit(r.name, 22), 0), 72, y);
      g.textAlign = 'right'; g.font = F(700, sm ? 30 : 34, MONO); g.fillStyle = r.pr ? RED : 'rgba(255,255,255,.8)'; g.fillText(sp(fit(r.txt, 16), 0), W - (r.pr ? 230 : 72), y);
      if (r.pr) { g.strokeStyle = RED; g.lineWidth = 3; RR(W - 214, y - (sm ? 31 : 34), 142, sm ? 40 : 46, 6); g.stroke(); g.fillStyle = RED; g.font = F(800, 22, MONO); g.textAlign = 'center'; g.fillText(sp(r.tag ? 'TOP AGENT' : 'NEW RECORD', 1), W - 143, y - 3); }
      g.textAlign = 'left'; y += step;
    } } else if (FILL !== 'shrink') { y += 40; g.fillStyle = RED; g.fillRect(72, y - 38, W - 144, 3); fillIn(72, y + 8, W - 144, CH - 110 - y, { title: 'AREAS ENGAGED', ink: '#fff', dim: RED, bar: RED, track: 'rgba(255,255,255,.14)', mono: true }); }
    g.letterSpacing = '0px'; mark(72, CH - 56, 'rgba(255,255,255,.7)', .8);
    g.textAlign = 'right'; g.fillStyle = 'rgba(255,255,255,.6)'; g.font = F(600, 24, MONO); g.fillText(sp(('Recruiting · ' + APP_URL).toUpperCase(), 2), W - 72, CH - 62); g.textAlign = 'left'; g.restore();
  } else if (k === 'spidey') {
    // Skyline: night patrol over the city
    g.fillStyle = '#0D1A45'; g.fillRect(0, 0, W, H);
    cover(await img(bgOf('#bg', '::before')), 0, 0, W, H, 1);
    let gr = g.createLinearGradient(0, 0, 0, H); gr.addColorStop(0, 'rgba(9,16,44,.35)'); gr.addColorStop(.5, 'rgba(9,16,44,.75)'); gr.addColorStop(1, 'rgba(9,16,44,.55)'); g.fillStyle = gr; g.fillRect(0, 0, W, H);
    const RED = '#E2231A';
    // web in the top corner
    // graded halftone from the bottom right corner, like the finish page
    g.fillStyle = 'rgba(91,140,255,.17)';
    for (let y = 0, row = 0; y <= H; y += 30, row++) for (let x = row % 2 ? 15 : 0; x <= W; x += 30) { const r = 8.5 * (1 - Math.hypot(W - x, H - y) / 1450); if (r > 1) { g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); } }
    g.save(); g.translate(W - 380, 0); g.scale(380 / 150, 380 / 150); g.strokeStyle = 'rgba(255,255,255,.42)'; g.lineWidth = 1.1; g.lineCap = 'round';
    g.stroke(new Path2D(/ d="([^"]+)"/.exec(webSVG(''))[1])); g.restore();
    g.save(); g.translate(0, OY);
    // comic burst headline, BAM! style (Job's reference, 16 Oct): halftone dots, red burst, yellow rim, white core, extruded orange letters
    drawBam(g, 330, 310); mark(72, 92, '#fff', .8);
    // caption box
    g.letterSpacing = '0px'; g.font = F(800, 34); const cap = fit(line, 44), cw = g.measureText(cap).width + 56;
    g.save(); g.translate(72, 540); g.rotate(-.02); g.fillStyle = '#111'; g.fillRect(10, 10, cw, 74); g.fillStyle = '#FFD21F'; g.fillRect(0, 0, cw, 74); g.strokeStyle = '#111'; g.lineWidth = 6; g.strokeRect(0, 0, cw, 74);
    g.fillStyle = '#111'; g.font = F(800, 34); g.fillText(cap, 28, 49); g.restore();
    g.fillStyle = 'rgba(255,255,255,.7)'; g.font = F(700, 28); sp('', 2); g.fillText(fitPre(split.toUpperCase(), ` · SWING #${d.num} · ${date.toUpperCase()}`, W - 144), 72, 680);
    // stats as web cells
    const hex = (x, y, r) => { g.beginPath(); for (let i = 0; i < 6; i++) { const a = Math.PI / 6 + i * Math.PI / 3; g.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r); } g.closePath(); };
    const hy = lifts.length ? 830 : 900;
    stats.forEach(([a, b, key], i) => { const x = W / 2 + (i - (stats.length - 1) / 2) * 234, y = hy; hex(x, y, 112); g.fillStyle = key === 'prs' && d.prs.length ? RED : 'rgba(20,34,84,.92)'; g.fill(); g.strokeStyle = 'rgba(255,255,255,.35)'; g.lineWidth = 3; g.stroke();
      g.textAlign = 'center'; g.fillStyle = '#fff'; g.letterSpacing = '0px'; g.font = F(800, a.length > 5 ? 44 : 54); g.fillText(a, x, y + 6); g.font = F(700, 22); g.fillStyle = 'rgba(255,255,255,.75)'; g.fillText(sp(b.toUpperCase(), 2), x, y + 46); g.textAlign = 'left'; });
    g.letterSpacing = '0px'; g.fillStyle = '#FFD21F'; g.font = F(800, 28); g.textAlign = 'center'; const hn = wrap(heavy, W / 2, hy + 160, W - 140, 36); g.textAlign = 'left';
    let y = hy + 160 + hn * 36 + 46;
    if (!lifts.length && FILL !== 'shrink') { g.fillStyle = 'rgba(13,26,69,.85)'; RR(56, y - 56, W - 112, CH - 110 - (y - 56), 16); g.fill(); g.strokeStyle = 'rgba(255,255,255,.18)'; g.lineWidth = 3; g.stroke();
      fillIn(92, y - 6, W - 184, CH - 150 - y, { title: 'POWERS USED', ink: '#fff', dim: '#FFD21F', bar: RED, track: 'rgba(255,255,255,.16)' }); }
    if (team && lifts.length > 3) { const cw2 = (W - 128) / 2; lifts.slice(0, 6).forEach((r, i) => { const x = 56 + (i % 2) * (cw2 + 16), yy = y + Math.floor(i / 2) * 78; // 4+ people: two per row
      g.letterSpacing = '0px'; g.fillStyle = 'rgba(13,26,69,.85)'; RR(x, yy - 50, cw2, 72, 12); g.fill(); g.strokeStyle = r.pr ? RED : 'rgba(255,255,255,.18)'; g.lineWidth = 3; g.stroke();
      g.fillStyle = '#fff'; g.font = F(700, 30); g.fillText(fit(r.name, 10), x + 26, yy); g.textAlign = 'right'; g.font = F(800, 30); g.fillStyle = r.pr ? '#FFD21F' : '#fff'; g.fillText((r.pr ? 'MVP  ' : '') + r.txt.split(' · ')[0], x + cw2 - 24, yy); g.textAlign = 'left'; }); lifts.length = 0; }
    for (const r of lifts.sort((a, b) => b.pr - a.pr).slice(0, 3)) {
      g.letterSpacing = '0px'; g.fillStyle = 'rgba(13,26,69,.85)'; RR(56, y - 50, W - 112, 72, 12); g.fill(); g.strokeStyle = r.pr ? RED : 'rgba(255,255,255,.18)'; g.lineWidth = 3; g.stroke();
      g.fillStyle = '#fff'; g.font = F(700, 34); g.fillText(fit(r.name, 24), 88, y); g.textAlign = 'right'; g.font = F(800, 34); g.fillText(fit(r.txt, 18), W - (r.pr ? 180 : 88), y);
      if (r.pr) { hex(W - 128, y - 14, 34); g.fillStyle = RED; g.fill(); g.fillStyle = '#fff'; g.font = F(900, 22); g.textAlign = 'center'; g.fillText(r.tag || 'PR', W - 128, y - 6); }
      g.textAlign = 'left'; y += 78;
    }
    g.fillStyle = 'rgba(255,255,255,.6)'; g.font = F(600, 26); g.fillText(sp(`Job’s Done! ${INVITE.spidey} at ${APP_URL}`, 0), 72, CH - 48); g.restore();
  } else if (k === 'cliffs') {
    // Summit: the sky right now, the ridges, and the session drawn as an elevation profile
    const sk = skyOfW(d.w), s1 = sk.s1, s2 = sk.s2, s3 = sk.s3;
    const night = sk.tod !== 'day';
    let gr = g.createLinearGradient(0, 0, 0, H); gr.addColorStop(0, s1); gr.addColorStop(.3, s2); gr.addColorStop(.55, s3); gr.addColorStop(1, s2); g.fillStyle = gr; g.fillRect(0, 0, W, H);
    const rid = await img(urlOf(tok('--ridges', ''))); if (rid) { g.globalAlpha = .9; cover(rid, 0, 260, W, H - 260, 0); g.globalAlpha = 1; }
    const INK = night ? '#fff' : '#12304A', INK2 = night ? 'rgba(255,255,255,.75)' : 'rgba(18,48,74,.7)', CARD = night ? 'rgba(14,24,40,.78)' : 'rgba(255,255,255,.82)';
    g.save(); g.translate(0, OY);
    mark(72, 110, INK, .9);
    g.textAlign = 'right'; g.fillStyle = INK2; g.font = F(700, 26); g.fillText(sp('SUMMIT LOG', 4), W - 72, 104); g.textAlign = 'left'; g.letterSpacing = '0px';
    g.fillStyle = INK; g.font = F(900, 132); g.fillText(sp('Summit', -3), 64, 280); g.fillText(sp('reached.', -3), 64, 400);
    g.letterSpacing = '0px'; g.fillStyle = INK2; g.font = F(600, 34); g.fillText(fit(/^summit reached/i.test(line) ? 'That ridge is behind you.' : line, 44), 70, 462);
    // elevation profile card
    const px = 56, py = 520, pw = W - 112, ph = 364; g.fillStyle = CARD; RR(px, py, pw, ph, 32); g.fill();
    g.fillStyle = INK2; g.font = F(700, 24); sp('', 2); g.fillText(fitPre(split.toUpperCase(), ` · ROUTE #${d.num} · ${date.toUpperCase()}`, pw - 72), px + 36, py + 56); g.letterSpacing = '0px';
    g.fillStyle = INK; g.font = F(800, 36); wrap(heavy, px + 36, py + 112, pw - 170, 44);
    const pts = []; let cum = 0; const tot = Math.max(1, allLifts.reduce((a, r) => a + r.vol, 0));
    allLifts.forEach(r => { cum += r.vol; pts.push(cum / tot); });
    const gx = px + 48, gw = pw - 110, gy = py + ph - 44, gh = ph - 230;
    const P = [[gx, gy]].concat(pts.map((v, i) => [gx + (i + 1) / pts.length * gw, gy - v * gh * (.55 + .45 * ((i % 2) ? .8 : 1))]));
    P[P.length - 1][1] = gy - gh;
    gr = g.createLinearGradient(0, gy - gh, 0, gy); gr.addColorStop(0, night ? 'rgba(150,190,230,.55)' : 'rgba(31,122,153,.45)'); gr.addColorStop(1, 'rgba(31,122,153,0)');
    g.beginPath(); g.moveTo(gx, gy); P.forEach(([x, y]) => g.lineTo(x, y)); g.lineTo(gx + gw, gy); g.closePath(); g.fillStyle = gr; g.fill();
    g.beginPath(); P.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.strokeStyle = INK; g.lineWidth = 5; g.lineJoin = 'round'; g.stroke();
    P.slice(1).forEach(([x, y], i) => { g.fillStyle = allLifts[i] && allLifts[i].pr ? '#E0A100' : INK; g.beginPath(); g.arc(x, y, 9, 0, 7); g.fill(); });
    const [fx, fy] = P[P.length - 1]; g.strokeStyle = INK; g.lineWidth = 4; g.beginPath(); g.moveTo(fx, fy); g.lineTo(fx, fy - 70); g.stroke();
    g.fillStyle = '#E0303C'; g.beginPath(); g.moveTo(fx, fy - 70); g.lineTo(fx - 54, fy - 56); g.lineTo(fx, fy - 42); g.fill();
    // stats
    g.letterSpacing = '0px'; const cw = pw / Math.max(1, stats.length); if (stats.length) { g.fillStyle = CARD; RR(px, 900, pw, 150, 28); g.fill(); }
    stats.forEach(([a, b, key], i) => { const x = px + i * cw + 36; g.fillStyle = key === 'prs' && d.prs.length ? '#C98A00' : INK; g.font = F(800, a.length > 6 ? 38 : 50); g.fillText(a, x, 974); g.fillStyle = INK2; g.font = F(600, 26); g.fillText(b, x, 1016); });
    // waypoints
    g.letterSpacing = '0px'; let y = stats.length ? 1066 : 900; g.font = F(700, 30); // y is the top of the next box
    if (!lifts.length && FILL !== 'shrink') { g.fillStyle = CARD; RR(px, y, pw, CH - 60 - y, 28); g.fill(); fillIn(px + 36, y + 52, pw - 72, CH - 152 - y, { title: 'TERRAIN COVERED', ink: INK, dim: INK2, bar: night ? '#9CC4E8' : '#1F7A99', track: night ? 'rgba(255,255,255,.15)' : 'rgba(18,48,74,.12)' }); }
    if (team && lifts.length > 3) { const cw2 = (pw - 16) / 2; lifts.slice(0, 6).forEach((r, i) => { const x = px + (i % 2) * (cw2 + 16), yy = y + Math.floor(i / 2) * 76; // 4+ people: two per row, same space as three rows
      g.fillStyle = CARD; RR(x, yy, cw2, 60, 20); g.fill(); g.fillStyle = INK; g.font = F(700, 28); g.fillText(fit(r.name, 10), x + 28, yy + 40);
      g.textAlign = 'right'; g.font = F(800, 28); g.fillText((r.pr ? 'MVP  ' : '') + r.txt.split(' · ')[0], x + cw2 - 24, yy + 40); g.textAlign = 'left'; }); lifts.length = 0; }
    lifts.slice(0, 3).forEach((r, i) => { g.fillStyle = CARD; RR(px, y, pw, 60, 20); g.fill(); g.fillStyle = INK; g.font = F(800, 24); g.beginPath(); g.arc(px + 40, y + 30, 18, 0, 7); g.fill();
      g.fillStyle = night ? '#0E1828' : '#fff'; g.textAlign = 'center'; g.fillText(String(i + 1), px + 40, y + 39); g.textAlign = 'left'; g.fillStyle = INK; g.font = F(700, 30); g.fillText(fit(r.name, 26), px + 76, y + 41);
      g.textAlign = 'right'; g.font = F(800, 30); g.fillText((r.pr ? (r.tag || 'PR') + '  ' : '') + fit(r.txt, 18), px + pw - 32, y + 41); g.textAlign = 'left'; y += 76; });
    g.fillStyle = INK2; g.font = F(600, 24); g.textAlign = 'center'; g.fillText(`Job’s Done! ${INVITE.cliffs} at ${APP_URL}`, W / 2, CH - 26); g.textAlign = 'left'; g.restore();
  } else {
    // Boulder: a route tag taped to the chalk wall
    g.fillStyle = '#EFEBE5'; g.fillRect(0, 0, W, H);
    cover(await img(bgOf('#bg', '::before')));
    g.fillStyle = 'rgba(120,108,96,.18)'; g.fillRect(0, 0, W, H);
    // more holds bolted to the wall (Job, 22 Oct), drawn in the wallpaper's own style so they all match: soft rounded resin blobs,
    // a darker base peeking out below, a light top, a bolt, all at one strength and under the same chalky wash
    {
      // each hold its own shape (Job, 22 Oct): a jug with a scooped lip, a long pinch, a big lumpy sloper; points are unit coords, smoothed
      const SHAPES = { jug: [[-1, -.2], [-.6, -.75], [0, -.85], [.7, -.65], [1, -.1], [.6, .25], [0, .02], [-.5, .3]], pinch: [[-1.35, -.05], [-.6, -.42], [.4, -.38], [1.25, -.12], [1.15, .26], [.2, .4], [-.8, .34]],
        sloper: [[-1, .1], [-.8, -.6], [-.1, -.95], [.7, -.72], [1, 0], [.72, .6], [-.2, .78], [-.86, .56]] };
      const blob = (x, y, r, sh, rot) => { const c = Math.cos(rot), sn = Math.sin(rot), P = SHAPES[sh].map(([u, v]) => [x + (u * c - v * sn) * r, y + (u * sn + v * c) * r]), n = P.length;
        g.beginPath(); const m = (p, q) => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2]; const s0 = m(P[n - 1], P[0]); g.moveTo(s0[0], s0[1]); for (let i = 0; i < n; i++) { const e = m(P[i], P[(i + 1) % n]); g.quadraticCurveTo(P[i][0], P[i][1], e[0], e[1]); } g.closePath(); };
      // Job's three spots (22 Oct, marked on a Story screenshot): top left, top right, and the blue one tucked half behind the card on the right.
      // Drawn after the wash in the wallpaper holds' on-screen colours (sampled from Job's screenshot) so strength and tone match exactly.
      for (const [x, ys, r, col, sh, rot, bx, by] of [[52, 115, 46, '#D499AF', 'jug', -.25, 0, -.4], [996, 140, 34, '#DBA179', 'pinch', .5, 0, 0], [968, 440, 52, '#8B99C0', 'sloper', .3, .05, -.1]]) {
        const y = ys * H / 1920;
        g.save();
        blob(x, y + r * .16, r, sh, rot); g.fillStyle = 'rgba(70,60,55,.22)'; g.fill();
        blob(x, y, r, sh, rot); g.fillStyle = col; g.fill();
        const gr4 = g.createLinearGradient(x, y - r, x, y + r); gr4.addColorStop(0, 'rgba(255,255,255,.22)'); gr4.addColorStop(.55, 'rgba(255,255,255,0)'); gr4.addColorStop(1, 'rgba(0,0,0,.12)'); g.fillStyle = gr4; g.fill();
        g.fillStyle = 'rgba(40,32,30,.6)'; g.beginPath(); g.arc(x + bx * r, y + by * r, Math.max(3.5, r * .12), 0, 7); g.fill(); g.restore(); } }
    let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const PUR = '#6C3FD6', MUS = '#F4B728', INK = '#2B213A', INK2 = 'rgba(43,33,58,.62)', HOLDS = ['#E2453C', '#2F7FD8', '#2E8B4E', '#F4B728', '#6C3FD6', '#F07A2B'];
    // rope down the right edge
    g.strokeStyle = PUR; g.lineWidth = 14; g.lineCap = 'round'; g.beginPath(); g.moveTo(W - 40, -20); g.bezierCurveTo(W - 22, 400, W - 58, 800, W - 40, H + 20); g.stroke();
    g.strokeStyle = 'rgba(255,255,255,.35)'; g.lineWidth = 3; g.setLineDash([10, 14]); g.stroke(); g.setLineDash([]);
    g.save(); g.translate(0, OY);
    // the tag
    const CUT = lifts.length ? (5 - Math.min(5, lifts.length)) * 66 : 0; // no empty space under a short list
    g.save(); g.translate(W / 2, 690 - GAP / 2); // a shorter card shrinks from both ends, so it stays centred
    const TW = 900, TH = 1180 - GAP - CUT; g.shadowColor = 'rgba(43,33,58,.28)'; g.shadowBlur = 40; g.shadowOffsetY = 14; g.fillStyle = '#FFFDFA'; RR(-TW / 2, -TH / 2, TW, TH, 22); g.fill(); g.shadowColor = 'transparent';
    // two matching strips of tape, mirrored on the top corners (Job, 8 Dec: even and clean); the left one carries the name
    const TL = 270, TT = 72, ZZ = []; for (let yy = -TT / 2; yy <= TT / 2; yy += 6) ZZ.push(rnd() * 10 - 2);
    [1, -1].forEach(side => { g.save(); g.translate(-side * (TW / 2 - 96), -TH / 2 + 4); g.rotate(-side * .3); g.scale(side, 1);
      g.beginPath(); g.moveTo(-TL / 2, -TT / 2); ZZ.forEach((z, i) => g.lineTo(TL / 2 + z, -TT / 2 + i * 6)); ZZ.slice().reverse().forEach((z, i) => g.lineTo(-TL / 2 - z, TT / 2 - i * 6)); g.closePath();
      g.shadowColor = 'rgba(43,33,58,.16)'; g.shadowBlur = 6; g.shadowOffsetY = 3; g.fillStyle = 'rgba(241,235,222,.96)'; g.fill(); g.shadowColor = 'transparent';
      if (side > 0) { g.fillStyle = 'rgba(28,22,40,.9)'; g.font = `42px "JD Marker", "Marker Felt", "Chalkboard SE", cursive`; g.textAlign = 'center'; g.letterSpacing = '0px'; g.fillText('Job’s Done', 0, 15); g.textAlign = 'left'; }
      g.restore(); });
    const L = -TW / 2 + 60; let y = -TH / 2 + 110;
    g.fillStyle = INK2; g.font = F(800, 26); g.fillText(sp('ROUTE CARD', 4), L, y);
    g.textAlign = 'right'; g.fillText(sp(date.toUpperCase(), 2), TW / 2 - 60, y); g.textAlign = 'left';
    y += 150; g.fillStyle = PUR; g.font = F(900, 170); g.fillText(sp('SENT!', -4), L - 6, y);
    // grade badge
    const hold = (x, y, r, col, seed = 1) => { g.beginPath(); for (let i = 0; i < 9; i++) { const a = i / 9 * Math.PI * 2, rr = r * (.93 + .07 * Math.abs(Math.sin(seed * 7 + i * 2.3))); g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr * .9); } g.closePath(); g.fillStyle = col; g.fill(); };
    hold(TW / 2 - 150, y - 60, 92, MUS, 3); g.fillStyle = INK; g.font = F(900, 54); g.textAlign = 'center'; g.letterSpacing = '0px'; g.fillText('#' + d.num, TW / 2 - 150, y - 42); g.textAlign = 'left';
    y += 60; g.fillStyle = INK2; g.font = F(600, 34); g.fillText(fit(line, 40), L, y);
    y += 70; g.font = F(800, 30); sp('', 2); const tg = fitW(split.toUpperCase(), TW / 2 - 60 - L - 48), tw = g.measureText(tg).width + 48; g.fillStyle = PUR; RR(L, y - 40, tw, 58, 29); g.fill(); g.fillStyle = '#fff'; g.fillText(sp(tg, 2), L + 24, y - 2);
    // stats on holds
    const HC = { time: '#E7E0F7', vol: '#DDEBF7', sets: '#E3F1E6', prs: '#FFF1CF' };
    if (stats.length) y += 120; stats.forEach(([a, b, key], i) => { const x = (i - (stats.length - 1) / 2) * 196; hold(x, y, 84, key === 'prs' && d.prs.length ? MUS : HC[key], i + 5);
      g.fillStyle = INK; g.textAlign = 'center'; g.letterSpacing = '0px'; g.font = F(900, a.length > 6 ? 34 : 46); g.fillText(a, x, y + 10); g.fillStyle = INK2; g.font = F(800, 20); g.fillText(sp(b.toUpperCase(), 1), x, y + 112); g.textAlign = 'left'; });
    y += stats.length ? 180 : 40; g.letterSpacing = '0px'; g.fillStyle = PUR; g.font = `italic 700 32px ${SANS}`; y += (wrap(heavy, L, y, TW - 120, 42) - 1) * 42 + 70; if (lifts.length) { g.fillStyle = INK2; g.font = F(800, 24); g.fillText(sp(team ? 'THE CREW' : 'PROBLEMS SENT', 4), L, y); } else fillIn(L, y, TW - 120, TH / 2 - 40 - y, { title: 'MUSCLES ON THE WALL', ink: INK, dim: INK2, bar: PUR, track: 'rgba(108,63,214,.14)' }); y += 64;
    const VR = TW / 2 - (lifts.some(r => r.pr) ? 170 : 60); // every number ends on the same line
    const step = lifts.length > 5 ? 56 : 66; // a full party of 6 still fits on the tag
    lifts.sort((a, b) => b.pr - a.pr).slice(0, team ? 6 : 5).forEach((r, i) => { hold(L + 18, y - 12, 20, HOLDS[i % HOLDS.length], i + 2); g.letterSpacing = '0px'; g.fillStyle = INK; g.font = F(700, 34); g.fillText(fit(r.name, 22), L + 56, y);
      g.textAlign = 'right'; g.font = F(800, 34); g.fillText(fit(r.txt, 16), VR, y);
      if (r.pr) { g.fillStyle = MUS; RR(TW / 2 - 150, y - 36, 90, 48, 24); g.fill(); g.fillStyle = INK; g.font = F(900, 24); g.textAlign = 'center'; g.fillText(r.tag || 'PR', TW / 2 - 105, y - 4); }
      g.textAlign = 'left'; y += step; });
    g.restore(); g.letterSpacing = '0px';
    mark(80, H - OY - 34, INK, .7); // bottom of the picture, also on a Story
    g.fillStyle = INK; g.font = F(700, 23); g.textAlign = 'right'; g.fillText(`${INVITE.climb} at ${APP_URL}`, W - 84, H - OY - 40); g.textAlign = 'left'; g.restore();
  }
  g.letterSpacing = '0px';
  return c;
}
// The person picks what goes on their card (Job, 19 Oct). Hidden stats and lifts on/off are remembered; which lifts is per workout.
const SHARE_MAX = { spidey: 3, cliffs: 3, 'mono-post': 3 }; // what each card really draws ('-post' = Post size only)
function shareOpts(d) { const p = S.profile.share || {}; return { hide: p.hide || [], lifts: p.lifts !== false, story: !!p.story, pick: d.pick || null, team: !!d.team }; }
function shareLiftNames(d) {
  const prn = new Set(d.prs.map(p => baseName(p.ex)));
  return mergeLR(d.w.ex.map(e => ({ name: e.name, sets: e.sets })), () => '').map(r => ({ name: r.name, pr: prn.has(baseName(r.name)) })).sort((a, b) => b.pr - a.pr);
}
function openShareSheet(d) {
  const all = shareLiftNames(d), o = () => shareOpts(d);
  const maxOf = () => SHARE_MAX[theme() + (o().story ? '' : '-post')] || SHARE_MAX[theme()] || 5;
  if (!d.pick) d.pick = all.slice(0, maxOf()).map(r => r.name);
  const STATS = [['time', d.dur ? 'Time' : 'Reps'], ['vol', U() + ' lifted'], ['sets', 'Sets'], ['prs', 'PRs']];
  const body = () => { const x = o(), max = maxOf(); d.pick = d.pick.slice(0, max); return `<div class="stack"><div><div class="eyebrow">Share your card</div><div class="mt1 cap">Pick what goes on it. The picture shows what your friends will see.</div></div>
    <div class="seg sh-seg">${[['', 'Post'], ['1', 'Story']].map(([v, t]) => `<button class="${!!v === x.story ? 'on' : ''}" data-sf="${v}">${t}</button>`).join('')}</div>
    ${teamRows(d.w, d.vol) ? `<div class="seg sh-seg">${[['', 'Just me'], ['1', 'Team']].map(([v, t]) => `<button class="${!!v === !!d.team ? 'on' : ''}" data-st="${v}">${t}</button>`).join('')}</div>` : ''}
    <img class="sh-prev ${x.story ? 'story' : ''}" id="sh-prev" alt="Your share card">
    <div><div class="mb2 eyebrow">Stats</div><div class="chips sh-chips">${STATS.map(([k, t]) => `<button class="chip ${x.hide.includes(k) ? '' : 'on'}" data-sx="${k}">${esc(t)}</button>`).join('')}</div></div>
    ${d.team ? '' : `<div class="row between"><span class="eyebrow">Lifts</span><button class="xsw ${x.lifts ? 'on' : ''}" role="switch" aria-checked="${x.lifts}" data-sl="1" aria-label="Show lifts"></button></div>
    ${x.lifts ? `<details class="sh-dd" ${d.ddOpen ? 'open' : ''}><summary class="row between"><span>Choose lifts</span><span class="cap">${d.pick.length} of ${max} picked<i class="sh-chev">${I.down}</i></span></summary><div class="list mt2">${all.map(r => { const on = d.pick.includes(r.name); return `<label class="li sh-li"><div class="grow"><div class="t">${esc(r.name)} ${r.pr ? '<span class="pill pr">PR</span>' : ''}</div></div><input type="checkbox" class="cbox" data-lp="${esc(r.name)}" ${on ? 'checked' : ''} ${!on && d.pick.length >= max ? 'disabled' : ''}></label>`; }).join('')}</div></details>` : ''}`}
    <button class="btn primary block" id="sh-go">Share</button></div>`; };
  let tok = 0;
  const paint = async b => { const t = ++tok; const c = await drawShare(d, o()); if (t !== tok) return; const im = b.querySelector('#sh-prev'); if (im) im.src = c.toDataURL('image/jpeg', .8); };
  const draw = b => { const keep = b.querySelector('#sh-prev'), was = keep && keep.classList.contains('story'); b.innerHTML = body(); const im = b.querySelector('#sh-prev'); if (keep && keep.src && was === im.classList.contains('story')) im.src = keep.src; paint(b); };
  openSheet('', { label: 'Share card', mount: (b, sh) => {
    draw(b);
    const save = () => { persist('jd/meta'); };
    b.addEventListener('click', e => {
      const sx = e.target.closest('[data-sx]'), sl = e.target.closest('[data-sl]');
      if (sx) { const p = S.profile.share = S.profile.share || {}, h = new Set(p.hide || []); h.has(sx.dataset.sx) ? h.delete(sx.dataset.sx) : h.add(sx.dataset.sx); p.hide = [...h]; save(); draw(b); }
      else if (e.target.closest('[data-st]')) { d.team = !!e.target.closest('[data-st]').dataset.st; draw(b); }
      else if (e.target.closest('[data-sf]')) { const p = S.profile.share = S.profile.share || {}; p.story = !!e.target.closest('[data-sf]').dataset.sf; save(); draw(b); }
      else if (sl) { const p = S.profile.share = S.profile.share || {}; p.lifts = p.lifts === false; save(); draw(b); }
      else if (e.target.id === 'sh-go') { closeSheet(sh); shareRecap(d); }
    });
    b.addEventListener('toggle', e => { if (e.target.classList && e.target.classList.contains('sh-dd')) d.ddOpen = e.target.open; }, true);
    b.addEventListener('change', e => { const lp = e.target.closest('[data-lp]'); if (!lp) return; const n = lp.dataset.lp;
      d.pick = lp.checked ? [...d.pick, n] : d.pick.filter(x => x !== n); draw(b); });
  } });
}
// Permanent Marker (Apache 2.0) for the handwriting on the Boulder card's tape; Marker Felt stands in if it can't load
let HAND_FONT;
function handFont() { return HAND_FONT || (HAND_FONT = (async () => { try { const f = new FontFace('JD Marker', 'url(fonts/permanent-marker.woff2)'); await f.load(); document.fonts.add(f); } catch (e) {} })()); }
async function shareRecap(d) {
  // Instagram and some other apps keep only the picture, so the invite link also goes on the clipboard
  let copied = false; try { navigator.clipboard.writeText(inviteText()).then(() => { copied = true; }, () => {}); } catch (e) {}
  const c = await drawShare(d);
  const blob = await new Promise(r => c.toBlob(r, 'image/png')); if (!blob) return;
  const file = new File([blob], `jobdone-${d.w.date}.png`, { type: 'image/png' });
  try { if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title: 'Job’s done!', text: inviteText() }); if (copied) toast('Link copied. If only the picture went through, paste it in the chat.', 5000); return; } } catch (e) { if (e && e.name === 'AbortError') return; }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = file.name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}

// ---------- Swap: same-muscle alternatives, ranked by your own history ----------
const EQ_ORDER = ['machine', 'cable', 'smith', 'barbell', 'dumbbell', 'bodyweight'];
const EQ_NAME = { machine: 'Machines', plate: 'Plate-loaded', cable: 'Cable', smith: 'Smith machine', barbell: 'Barbell', dumbbell: 'Dumbbells', bodyweight: 'Bodyweight' };
function swapList(list, n) {
  const row = x => { const l = lastSession(x.name);
    return `<button class="li sw-li" data-sw="${esc(x.name)}"><i class="sw-ic">${IC['eq_' + x.equip] || IC.eq_machine}</i><div class="grow"><div class="t">${esc(x.name)}</div>${l ? `<div class="s">Last ${esc(l.sets.filter(validSet).map(setStr).join(', '))} · ${esc(relDay(l.date))}</div>` : ''}</div>${I.right}</button>`; };
  const used = list.filter(x => n(x.name) > 0), rest = list.filter(x => !n(x.name));
  const groups = [...new Set([...EQ_ORDER, ...rest.map(x => x.equip)])].map(k => [EQ_NAME[k] || k, rest.filter(x => x.equip === k)]).filter(g => g[1].length);
  return (used.length ? `<div><div class="sgh">You’ve done these</div><div class="list">${used.map(row).join('')}</div></div>` : '') + groups.map(([t, xs]) => `<div><div class="sgh">${esc(t)}</div><div class="list">${xs.map(row).join('')}</div></div>`).join('');
}
function openSwap(ei, taken) {
  const e = A.ex[ei], cur = exInfo(e.name), h = ix().hist;
  const names = new Set([...LIB.map(x => x.name), ...(S.customEx || []).map(x => x.name)]);
  const n = x => (h[x] || []).length + (h[x + ' (L)'] || []).length;
  const alts = [...names].map(exInfo).filter(x => x.muscle === cur.muscle && x.name !== baseName(e.name))
    .sort((a, b) => n(b.name) - n(a.name) || (b.equip === cur.equip) - (a.equip === cur.equip) || a.name.localeCompare(b.name));
  const sp = A.splitId && splitById(A.splitId), inSplit = !taken && sp && sp.ex.some(x => x.name === e.name);
  let list = alts.slice(0, 14), head = `Other ${plural(esc(cur.muscle.toLowerCase()), 'exercise')}, the ones you do most first.`;
  if (taken) {
    const c = gymCur(), byN = new Map(alts.map(x => [x.name, x]));
    list = gymTaken(baseName(e.name), (GYM.eq || {})[c.gym_id] || [], GYM.types || [], alts.map(x => x.name)).filter(l => !A.ex.some(y => baseName(y.name) === l)).map(l => byN.get(l) || exInfo(l)).slice(0, 14); // not lifts already in today's workout
    head = list.length ? `Same muscle, different machine at ${esc(c.brand)}.` : `Nothing else at ${esc(c.brand)} works this on another machine. Search all exercises, or wait it out.`;
  }
  const sh = openSheet(`<div class="stack"><div><div class="eyebrow">${taken ? 'Machine taken' : 'Swap ' + esc(e.name)}</div>${taken ? `<h2 class="mt1">${esc(e.name)}</h2>` : ''}<div class="mt1 cap">${head}</div></div>
    ${inSplit ? `<label class="row between card tight"><span>Also change it in ${esc(sp.name)}</span><input type="checkbox" id="sw-keep" class="cbox"></label>` : ''}
    ${list.length ? swapList(list, n) : ''}
    <button class="btn block" id="sw-all">Search all exercises</button></div>`, { label: 'Swap exercise', mount: b => {
    const go = name => {
      const keep = b.querySelector('#sw-keep') && b.querySelector('#sw-keep').checked; closeSheet(sh);
      if (keep) { const x = sp.ex.find(y => y.name === e.name); if (x) { x.name = name; persist('jd/meta'); } }
      A.ex[ei] = newExEntry(name, e.sets.length, e.rest); touchA(); toast(`Swapped to ${esc(name)}${keep ? ' in ' + esc(sp.name) + ' too' : ' for today'}`);
    };
    b.querySelectorAll('[data-sw]').forEach(x => x.onclick = () => go(x.dataset.sw));
    b.querySelector('#sw-all').onclick = () => { closeSheet(sh); pickExercise(go, { title: 'Swap ' + e.name }); };
  } });
}


// ---------- Monthly report ----------
const ymOf = d => d.slice(0, 7);
const monthName = ym => new Date(+ym.slice(0, 4), +ym.slice(5) - 1, 1).toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
function monthData(ym) {
  const I2 = ix(), ws = I2.ws.filter(w => !w.skipped && ymOf(w.date) === ym);
  const prev = addMonths(ym, -1), pws = I2.ws.filter(w => !w.skipped && ymOf(w.date) === prev);
  const vol = ws.reduce((a, w) => a + wVol(w), 0), pvol = pws.reduce((a, w) => a + wVol(w), 0);
  const sets = ws.reduce((a, w) => a + wSets(w), 0), prs = I2.prs.filter(p => ymOf(p.date) === ym);
  const top = {}; for (const p of prs) if (!top[p.ex] || e1(p.set) > e1(top[p.ex].set)) top[p.ex] = p;
  const wl = weightList().filter(e => ymOf(e.d) === ym);
  const mus = {}; for (const w of ws) for (const e of w.ex) { const m = exInfo(e.name).muscle; mus[m] = (mus[m] || 0) + e.sets.filter(x => x.t !== 'warm').length * (sideOf(e.name) ? .5 : 1); }
  const st = Object.entries(S.steps || {}).filter(([d]) => ymOf(d) === ym).map(([, n]) => n);
  const days = new Set(ws.map(w => w.date)).size;
  const badges = badgeList().filter(b => b.at && ymOf(b.at) === ym);
  return { ym, ws, pws, vol, pvol, sets, prs, top: Object.values(top).sort((a, b) => e1(b.set) - e1(a.set)), w0: wl[0], w1: wl[wl.length - 1], musL: Object.entries(mus).sort((a, b) => b[1] - a[1]), steps: st.length ? Math.round(st.reduce((a, b) => a + b, 0) / st.length) : 0, days, badges };
}
function addMonths(ym, k) { const d = new Date(+ym.slice(0, 4), +ym.slice(5) - 1 + k, 1); return d.getFullYear() + '-' + pad2(d.getMonth() + 1); }
function reportMonths() { const s = new Set(ix().ws.filter(w => !w.skipped).map(w => ymOf(w.date))); return [...s].sort().reverse(); }
function showMonth(ym) {
  UI.seenReport = UI.seenReport && UI.seenReport > ym ? UI.seenReport : ym; lsSave();
  go({ v: 'report', ym });
}
// Monthly report (Job, 11 Dec): its own page with one section per topic and each number shown once, not the workout finish page.
function viewReport(top) {
  const ym = top.ym, d = monthData(ym), mon = monthName(ym), short = mon.split(' ')[0], prevM = monthName(addMonths(ym, -1)).split(' ')[0];
  const dv = d.pvol ? (d.vol - d.pvol) / d.pvol : null, mx = d.musL.length ? d.musL[0][1] : 1, wd = d.w0 && d.w1 && d.w0 !== d.w1 ? d.w1.w - d.w0.w : null;
  const sec = (h, body) => `<section><div class="sgh">${h}</div><div class="card">${body}</div></section>`;
  const tile = (n, l) => `<div class="rp-t"><b class="num">${n}</b><span>${l}</span></div>`;
  const bar = (m, v, was) => `<div class="rc-bar${was ? ' was' : ''}"><span>${esc(m)}</span><i><b style="width:${Math.round(v / Math.max(d.vol, d.pvol) * 100)}%"></b></i><em class="num">${dvol(v)}</em></div>`;
  const row = (a, b) => `<div class="rp-row"><span>${a}</span><b class="num">${b}</b></div>`;
  return `<div class="stack rp">${backBtn()}<div class="top pt0"><div><div class="eyebrow">Monthly report</div><h1>${esc(mon)}</h1></div></div>
  ${sec('At a glance', `<div class="rp-grid">${tile(d.ws.length, d.ws.length === 1 ? 'workout' : 'workouts')}${tile(d.days, d.days === 1 ? 'day trained' : 'days trained')}${tile(n0(d.sets), d.sets === 1 ? 'set' : 'sets')}${tile(d.top.length, d.top.length === 1 ? 'record' : 'records')}</div>`)}
  ${sec('Volume', `<div class="rp-vol"><b class="num">${dvol(d.vol)}</b><span>${U()} lifted</span></div>${d.pvol ? `<div class="rc-cmp">${bar(short, d.vol)}${bar(prevM, d.pvol, 1)}<div class="cap">${Math.abs(Math.round(dv * 100))}% ${dv >= 0 ? 'more' : 'less'} than ${esc(prevM)}</div></div>` : ''}`)}
  ${d.top.length ? sec('Records', d.top.slice(0, 6).map(p => `<div class="rc-pr"><div class="grow"><div class="t">${esc(p.ex)}</div><div class="cap">${esc(fmtDate(p.date))}</div></div><b class="num">${setStr(p.set)}</b></div>`).join('') + (d.top.length > 6 ? `<div class="cap rp-more">and ${d.top.length - 6} more</div>` : '')) : ''}
  ${d.musL.length ? sec('Sets by muscle', d.musL.slice(0, 6).map(([m, n]) => `<div class="rc-mu"><span>${esc(m)}</span><i><b style="width:${Math.round(n / mx * 100)}%"></b></i><em class="num">${Math.round(n)}</em></div>`).join('')) : ''}
  ${wd != null || d.steps ? sec('Body', (wd != null ? row('Weight', bw(wd, true) + ' ' + U()) : '') + (d.steps ? row('Average steps', n0(d.steps)) : '')) : ''}
  ${d.badges.length ? sec('Badges', `<div class="badges">${d.badges.map(badgeHTML).join('')}</div>`) : ''}
  <button class="btn primary block" data-a="monthShare" data-k="${ym}">Share as a picture</button></div>`;
}
// Monthly report picture (Job, 5 Nov): same art and branding as the workout share cards, one per theme. Post size, 1080 × 1350.
// Theme backdrop shared by the monthly report and the posters (Job, 10 Dec: posters were plain)
async function shareStage(W, H, mon) {
  const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d'), k = theme();
  const SANS = '-apple-system, "SF Pro Display", system-ui, sans-serif', MONO = SANS /* Agent uses the same font as the other themes (Job, 10 Dec) */;
  const F = (wt, px, fam = SANS) => `${wt} ${px}px ${fam}`;
  try { await document.fonts.ready; } catch (e) {}
  const img = src => new Promise(r => { if (!src) return r(null); const i = new Image(); i.onload = () => r(i); i.onerror = () => r(null); i.src = src; setTimeout(() => r(null), 3000); });
  const urlOf = s => { const m = /url\(\s*"((?:[^"\\]|\\.)*)"\s*\)/.exec(s || '') || /url\(\s*'?([^')]+)'?\s*\)/.exec(s || ''); return m ? m[1].replace(/\\"/g, '"') : null; };
  const bgOf = (sel, ps) => { const el = document.querySelector(sel); return el ? urlOf(getComputedStyle(el, ps || null).backgroundImage) : null; };
  const cover = (i, x = 0, y = 0, w = W, h = H, ay = 0) => { if (!i) return; const iw = i.naturalWidth || 390, ih = i.naturalHeight || 844, s = Math.max(w / iw, h / ih); g.drawImage(i, x + (w - iw * s) / 2, y + (h - ih * s) * ay, iw * s, ih * s); };
  const cs = getComputedStyle(document.documentElement), tok = (n, f) => cs.getPropertyValue(n).trim() || f;
  const RR = (x, y, w, h, r) => { g.beginPath(); g.roundRect(x, y, w, h, r); };
  const sp = (t, ls) => { g.letterSpacing = ls + 'px'; return t; };
  const fit = (t, n) => t.length > n ? t.slice(0, n - 1) + '…' : t;
  const icon = HOSTED ? await img('icons/apple-touch-icon.png?v=7') : null;
  const mark = (x, y, col, s = 1) => { let x0 = x; if (icon) { g.save(); RR(x, y - 44 * s, 56 * s, 56 * s, 14 * s); g.clip(); g.drawImage(icon, x, y - 44 * s, 56 * s, 56 * s); g.restore(); x0 = x + 72 * s; } g.letterSpacing = '0px'; g.fillStyle = col; g.font = F(800, 34 * s); g.fillText('Job’s Done', x0, y); };
  // per-theme look: background, words, colours
  let S0;
  if (k === 'mono') {
    g.fillStyle = '#0B0B0E'; g.fillRect(0, 0, W, H); cover(await img(bgOf('#bg', '::before')));
    let gr = g.createLinearGradient(0, 0, 0, H); gr.addColorStop(0, 'rgba(8,8,10,.3)'); gr.addColorStop(.45, 'rgba(8,8,10,.75)'); gr.addColorStop(1, 'rgba(8,8,10,.92)'); g.fillStyle = gr; g.fillRect(0, 0, W, H);
    g.save(); g.strokeStyle = 'rgba(255,255,255,.10)'; g.lineWidth = 3; const cx = 830, cy = 300; [200, 130].forEach(r => { g.beginPath(); g.arc(cx, cy, r, 0, 7); g.stroke(); });
    g.beginPath(); g.moveTo(cx - 250, cy); g.lineTo(cx - 40, cy); g.moveTo(cx + 40, cy); g.lineTo(cx + 250, cy); g.moveTo(cx, cy - 250); g.lineTo(cx, cy - 40); g.moveTo(cx, cy + 40); g.lineTo(cx, cy + 250); g.stroke();
    g.fillStyle = 'rgba(224,48,60,.55)'; g.beginPath(); g.arc(cx, cy, 8, 0, 7); g.fill(); g.restore();
    S0 = { fam: MONO, ink: '#F2F2F4', dim: 'rgba(255,255,255,.58)', acc: '#E0303C', card: 'rgba(20,20,26,.86)', line: 'rgba(255,255,255,.14)', tag: 'MONTHLY DEBRIEF', right: 'EYES ONLY', head: mon.toUpperCase(), lifts: 'NEW RECORDS ON FILE', mus: 'TARGETS HIT', foot: `Recruiting · ${APP_URL}`.toUpperCase(), invite: INVITE.mono };
  } else if (k === 'spidey') {
    g.fillStyle = '#0D1A45'; g.fillRect(0, 0, W, H); cover(await img(bgOf('#bg', '::before')), 0, 0, W, H, 1);
    let gr = g.createLinearGradient(0, 0, 0, H); gr.addColorStop(0, 'rgba(9,16,44,.35)'); gr.addColorStop(.5, 'rgba(9,16,44,.78)'); gr.addColorStop(1, 'rgba(9,16,44,.6)'); g.fillStyle = gr; g.fillRect(0, 0, W, H);
    g.fillStyle = 'rgba(91,140,255,.17)';
    for (let y = 0, row = 0; y <= H; y += 30, row++) for (let x = row % 2 ? 15 : 0; x <= W; x += 30) { const r = 8.5 * (1 - Math.hypot(W - x, H - y) / 1450); if (r > 1) { g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); } }
    try { g.save(); g.translate(W - 380, 0); g.scale(380 / 150, 380 / 150); g.strokeStyle = 'rgba(255,255,255,.42)'; g.lineWidth = 1.1; g.lineCap = 'round'; g.stroke(new Path2D(/ d="([^"]+)"/.exec(webSVG(''))[1])); g.restore(); } catch (e) { g.restore(); }
    S0 = { fam: SANS, ink: '#fff', dim: 'rgba(255,255,255,.7)', acc: '#E2231A', card: 'rgba(13,26,69,.88)', line: 'rgba(255,255,255,.18)', tag: 'CITY REPORT', right: 'THE DAILY WEB', head: mon, lifts: 'VILLAINS BEATEN', mus: 'POWERS USED', foot: `Job’s Done! ${INVITE.spidey} at ${APP_URL}`, hex: true, yellow: '#FFD21F' };
  } else if (k === 'cliffs') {
    const s1 = tok('--sky1', '#5B9BCF'), s2 = tok('--sky2', '#93C2E3'), s3 = tok('--sky3', '#CFE5F1'), night = /^#0|^#1/.test(s1);
    let gr = g.createLinearGradient(0, 0, 0, H); gr.addColorStop(0, s1); gr.addColorStop(.3, s2); gr.addColorStop(.55, s3); gr.addColorStop(1, s2); g.fillStyle = gr; g.fillRect(0, 0, W, H);
    const rid = await img(urlOf(tok('--ridges', ''))); if (rid) { g.globalAlpha = .9; cover(rid, 0, 300, W, H - 300, 0); g.globalAlpha = 1; }
    S0 = { fam: SANS, ink: night ? '#fff' : '#12304A', dim: night ? 'rgba(255,255,255,.75)' : 'rgba(18,48,74,.7)', acc: night ? '#9CC4E8' : '#1F7A99', card: night ? 'rgba(14,24,40,.8)' : 'rgba(255,255,255,.84)', line: night ? 'rgba(255,255,255,.15)' : 'rgba(18,48,74,.12)', tag: 'SUMMIT LOG', right: 'MONTH IN THE MOUNTAINS', head: mon, lifts: 'NEW HEIGHTS', mus: 'TERRAIN COVERED', foot: `Job’s Done! ${INVITE.cliffs} at ${APP_URL}`, peak: true };
  } else {
    g.fillStyle = '#EFEBE5'; g.fillRect(0, 0, W, H); cover(await img(bgOf('#bg', '::before'))); g.fillStyle = 'rgba(239,235,229,.6)'; g.fillRect(0, 0, W, H); // faded so no hold sits behind the text
    // no extra holds: they sat on the header text (Job, 8 Dec: clean); the wallpaper has its own. Same rope as the workout card
    g.strokeStyle = '#6C3FD6'; g.lineWidth = 14; g.lineCap = 'round'; g.beginPath(); g.moveTo(W - 40, -20); g.bezierCurveTo(W - 22, 400, W - 58, 800, W - 40, H + 20); g.stroke();
    S0 = { fam: SANS, ink: '#2A2230', dim: '#776B62', acc: '#6C3FD6', card: '#FBF9F6', line: 'rgba(42,34,48,.12)', tag: 'ROUTE BOOK', right: 'MONTHLY SENDS', head: mon, lifts: 'PROJECTS SENT', mus: 'HOLDS USED', foot: `Job’s Done! ${INVITE.climb} at ${APP_URL}`, tape: true };
  }
  return { c, g, k, F, RR, sp, fit, mark, S0, SANS, MONO };
}
async function drawMonth(d) {
  const W = 1080, H = 1350;
  const mon = monthName(d.ym), wd = d.w0 && d.w1 && d.w0 !== d.w1 ? bw(d.w1.w - d.w0.w, true) : '—';
  const stats = [[String(d.ws.length), d.ws.length === 1 ? 'workout' : 'workouts'], [dvol(d.vol), U() + ' lifted'], [String(d.top.length), d.top.length === 1 ? 'PR' : 'PRs'], [String(d.days), 'days trained']];
  const dv = d.pvol ? Math.round((d.vol - d.pvol) / d.pvol * 100) : null;
  const vsLine = dv == null ? '' : `${Math.abs(dv)}% ${dv >= 0 ? 'more' : 'less'} volume than ${monthName(addMonths(d.ym, -1)).split(' ')[0]}`;
  const { c, g, k, F, RR, sp, fit, mark, S0 } = await shareStage(W, H, mon);
  const { fam, ink, dim, acc, card, line } = S0;
  // header: logo, the theme's label, the month
  mark(72, 112, ink, .9); g.textAlign = 'right'; g.fillStyle = dim; g.font = F(700, 24, fam); g.fillText(sp(S0.right, 4), W - 72, 104); g.textAlign = 'left';
  g.fillStyle = acc; g.font = F(800, 28, fam); g.fillText(sp(S0.tag, 6), 72, 210);
  g.letterSpacing = '0px'; g.fillStyle = ink; g.font = F(900, mon.length > 13 ? 104 : 120, fam); g.fillText(sp(S0.head, -2), 64, 330); g.letterSpacing = '0px';
  if (vsLine) { g.fillStyle = S0.yellow || dim; g.font = F(700, 32, fam); g.fillText(vsLine, 72, 390); }
  // stats: hex cells on Skyline, tiles everywhere else
  const ty = 450;
  if (S0.hex) { const hex = (x, y, r) => { g.beginPath(); for (let i = 0; i < 6; i++) { const a = Math.PI / 6 + i * Math.PI / 3; g.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r); } g.closePath(); };
    stats.forEach(([a, b], i) => { const x = W / 2 + (i - 1.5) * 234, y = ty + 110; hex(x, y, 112); g.fillStyle = i === 2 && d.top.length ? acc : 'rgba(20,34,84,.92)'; g.fill(); g.strokeStyle = 'rgba(255,255,255,.35)'; g.lineWidth = 3; g.stroke();
      g.textAlign = 'center'; g.fillStyle = '#fff'; g.font = F(800, a.length > 5 ? 42 : 54, fam); g.fillText(a, x, y + 6); g.font = F(700, 20, fam); g.fillStyle = 'rgba(255,255,255,.75)'; g.fillText(sp(b.toUpperCase(), 2), x, y + 44); g.letterSpacing = '0px'; g.textAlign = 'left'; }); }
  else { const tw = (W - 144 - 3 * 20) / 4; stats.forEach(([a, b], i) => { const x = 72 + i * (tw + 20);
      g.fillStyle = card; RR(x, ty, tw, 220, 26); g.fill(); g.strokeStyle = line; g.lineWidth = 2; g.stroke();
      if (S0.tape) { g.fillStyle = 'rgba(244,183,40,.55)'; g.fillRect(x + tw / 2 - 40, ty - 14, 80, 30); }
      g.fillStyle = i === 2 && d.top.length ? acc : ink; g.font = F(800, a.length > 5 ? 44 : 60, fam); g.fillText(a, x + 22, ty + 120); g.fillStyle = dim; g.font = F(600, 24, fam); g.fillText(b, x + 22, ty + 170);
      }); }
  // records, then sets by muscle as bars
  let y = 760; const lifts = d.top.slice(0, 4), mus = d.musL.slice(0, 4), mx = mus.length ? mus[0][1] : 1;
  const boxH = 60 + Math.max(1, lifts.length) * 64;
  g.fillStyle = card; RR(56, y, W - 112, boxH, 28); g.fill(); g.strokeStyle = line; g.lineWidth = 2; g.stroke();
  g.fillStyle = dim; g.font = F(800, 24, fam); g.fillText(sp(S0.lifts, 4), 92, y + 50); g.letterSpacing = '0px';
  if (!lifts.length) { g.fillStyle = dim; g.font = F(600, 32, fam); g.fillText('No new records this month', 92, y + 104); }
  lifts.forEach((p, i) => { const yy = y + 104 + i * 64; g.fillStyle = ink; g.font = F(700, 34, fam); g.fillText(fit(p.ex, 24), 92, yy); g.textAlign = 'right'; g.fillStyle = acc; g.font = F(800, 34, fam); g.fillText(setStr(p.set), W - 92, yy); g.textAlign = 'left'; });
  y += boxH + 24;
  if (mus.length && y + 200 < H - 90) { const mh = Math.min(H - 110 - y, 70 + mus.length * 52); g.fillStyle = card; RR(56, y, W - 112, mh, 28); g.fill(); g.strokeStyle = line; g.lineWidth = 2; g.stroke();
    g.fillStyle = dim; g.font = F(800, 24, fam); g.fillText(sp(S0.mus, 4), 92, y + 50); g.letterSpacing = '0px';
    mus.forEach(([m, n], i) => { const yy = y + 96 + i * 52; if (yy > y + mh - 16) return; g.fillStyle = ink; g.font = F(700, 28, fam); g.fillText(fit(m, 12), 92, yy); const bx = 330, bwd = W - 92 - bx - 70;
      g.fillStyle = line; RR(bx, yy - 20, bwd, 18, 9); g.fill(); g.fillStyle = acc; RR(bx, yy - 20, Math.max(18, bwd * n / mx), 18, 9); g.fill(); g.textAlign = 'right'; g.fillStyle = dim; g.font = F(700, 26, fam); g.fillText(String(Math.round(n)), W - 92, yy); g.textAlign = 'left'; }); }
  g.fillStyle = dim; g.font = F(600, 26, fam); g.textAlign = 'center'; g.fillText(sp(S0.foot, k === 'mono' ? 2 : 0), W / 2, H - 44); g.textAlign = 'left'; g.letterSpacing = '0px';
  return c;
}
async function shareMonth(d) {
  const c = await drawMonth(d);
  const blob = await new Promise(r => c.toBlob(r, 'image/png')); if (!blob) return;
  const file = new File([blob], `jobdone-${d.ym}.png`, { type: 'image/png' });
  try { if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title: 'Job’s Done ' + monthName(d.ym), text: inviteText() }); return; } } catch (e) { if (e && e.name === 'AbortError') return; }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = file.name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}
function reportRow() {
  const t = today(), last = addMonths(ymOf(t), -1);
  if (+t.slice(8) > 10 || !reportMonths().includes(last) || (UI.seenReport && UI.seenReport >= last)) return '';
  return `<button class="li" data-a="month" data-k="${last}"><div class="grow"><div class="t">${esc(monthName(last).split(' ')[0])} report</div><div class="s">Workouts, volume and records for the month</div></div>${I.right}</button>`;
}

// ---------- Badges ----------
const BADGES = [
  ...BADGE_NS.w.map(n => ({ k: 'w' + n, ic: String(n), t: n === 1 ? 'First workout' : n + ' workouts', g: 'Workouts', n })),
  ...BADGE_NS.s.map(n => ({ k: 's' + n, ic: n + 'w', t: n + '-week streak', g: 'Streaks', n })),
  ...BADGE_NS.h.map(n => ({ k: 'h' + n, ic: n, t: 'First ' + n + ' kg set', g: 'Heavy', n })),
  ...BADGE_NS.v.map(n => ({ k: 'v' + n, ic: n + 't', t: n + ' tonnes lifted', g: 'Volume', n })),
  ...BADGE_NS.p.map(n => ({ k: 'p' + n, ic: n, t: n + ' PRs', g: 'Records', n })),
  ...BADGE_NS.b.map(n => ({ k: 'b' + n, ic: '−' + n, t: n + ' kg down', g: 'Cut', n })),
  { k: 'st7', ic: '7d', t: 'Step goal 7 days running', g: 'Steps', n: 7 },
];
function badgeList() {
  const ws = ix().ws.filter(w => !w.skipped), at = {}, prog = {};
  const hit = (k, d) => { if (!at[k]) at[k] = d; };
  // workouts, heavy sets, volume
  let vol = 0, heavy = 0;
  ws.forEach((w, i) => { BADGES.filter(b => b.g === 'Workouts' && i + 1 >= b.n).forEach(b => hit(b.k, w.date));
    for (const e of w.ex) for (const s of e.sets) if (validSet(s)) heavy = Math.max(heavy, s.w);
    BADGES.filter(b => b.g === 'Heavy' && heavy >= b.n).forEach(b => hit(b.k, w.date));
    vol += wVol(w); BADGES.filter(b => b.g === 'Volume' && vol >= b.n * 1000).forEach(b => hit(b.k, w.date)); });
  prog.Workouts = ws.length; prog.Heavy = heavy; prog.Volume = vol / 1000;
  // weekly streaks
  const weeks = [...new Set(ws.map(w => mondayOf(w.date)))].sort(); let run = 0, best = 0;
  const rw = new Set(S.profile.restWeeks || []), joined = (a, b) => { for (let x = addDays(a, 7); x < b; x = addDays(x, 7)) if (!rw.has(x)) return false; return true; };
  weeks.forEach((m, i) => { run = i && joined(weeks[i - 1], m) ? run + 1 : 1; best = Math.max(best, run); const first = ws.find(w => mondayOf(w.date) === m); BADGES.filter(b => b.g === 'Streaks' && run >= b.n).forEach(b => hit(b.k, first.date)); });
  prog.Streaks = best;
  // PRs (sessions with a record)
  const prs = ix().prs; prs.forEach((p, i) => BADGES.filter(b => b.g === 'Records' && i + 1 >= b.n).forEach(b => hit(b.k, p.date))); prog.Records = prs.length;
  // weight down from the first entry
  const wl = weightList().filter(e => e.src !== 'estimated'); let down = 0; if (wl.length) for (const e of wl) { down = Math.max(down, wl[0].w - e.w); BADGES.filter(b => b.g === 'Cut' && wl[0].w - e.w >= b.n).forEach(b => hit(b.k, e.d)); } prog.Cut = down;
  // steps: goal hit 7 days in a row
  const goal = S.profile.stepGoal || 10000; let sr = 0, sbest = 0, prev = null;
  for (const d of Object.keys(S.steps || {}).sort()) { sr = S.steps[d] >= goal ? (prev && daysBetween(prev, d) === 1 ? sr + 1 : 1) : 0; prev = d; sbest = Math.max(sbest, sr); if (sr >= 7) hit('st7', d); } prog.Steps = sbest;
  return BADGES.map(b => ({ ...b, at: at[b.k] || null, p: Math.min(1, (prog[b.g] || 0) / b.n) }));
}
const badgeHTML = b => { const o = badgeOf(b.k) || { g: 'w', tier: 2 }; return `<div class="badge ${b.at ? 'on t' + o.tier : ''}" title="${esc(b.t)}"><div class="bd-ic" style="--p:${b.at ? 1 : b.p.toFixed(3)}"><span><svg viewBox="0 0 24 24" aria-hidden="true">${BADGE_IC[o.g]}</svg></span><em>${esc(String(b.ic))}</em></div><div class="bd-t">${esc(b.t)}</div><div class="bd-s">${b.at ? esc(fmtDate(b.at)) : Math.round(b.p * 100) + '%'}</div></div>`; };
function badgesCard() {
  const l = badgeList(), got = l.filter(b => b.at).sort((a, b) => a.at < b.at ? 1 : -1), next = l.filter(b => !b.at).sort((a, b) => b.p - a.p).slice(0, 3);
  return `<div class="card"><div class="card-h"><span class="eyebrow">Badges</span><span class="cap">${got.length} of ${l.length}</span></div>
    <div class="badges">${got.slice(0, 8).map(badgeHTML).join('')}</div>
    ${next.length ? `<div class="mt3 mb2 cap">Up next</div><div class="badges">${next.map(badgeHTML).join('')}</div>` : ''}
    ${got.length > 8 ? `<button class="mt2 link" data-a="allBadges">See all badges</button>` : ''}</div>`;
}
function openBadges() {
  const l = badgeList(), gs = [...new Set(l.map(b => b.g))];
  openSheet(`<div class="stack"><h2>Badges</h2>${gs.map(g => `<div><div class="mb2 cap">${esc(g)}</div><div class="badges">${l.filter(b => b.g === g).map(badgeHTML).join('')}</div></div>`).join('')}</div>`, { label: 'Badges' });
}

// ---------- Optional body measurements and progress photos ----------
const MEAS = [['waist', 'Waist'], ['chest', 'Chest'], ['arms', 'Arms'], ['thighs', 'Thighs'], ['hips', 'Hips']];
function measCard() {
  const m = S.meas || {}, ds = Object.keys(m).sort(), f = ds[0] && m[ds[0]], l = ds.length && m[ds[ds.length - 1]];
  const rows = MEAS.filter(([k]) => l && l[k]).map(([k, n]) => { const first = ds.map(d => m[d][k]).find(Boolean); const dd = l[k] - first; return `<tr><td>${n}</td><td class="r num">${trim(l[k])} cm</td><td class="r num ${dd < 0 ? 'c-pos' : 'sec'}">${ds.length > 1 && Math.abs(dd) > 0.05 ? (dd > 0 ? '+' : '−') + trim(Math.abs(Math.round(dd * 10) / 10)) : ''}</td></tr>`; }).join('');
  if (!rows) return `<div class="sgrp"><button class="xr" data-a="meas"><span class="grow">Measurements</span>${I.right}</button><button class="xr" data-a="photos"><span class="grow">Progress photos</span>${I.right}</button></div>`; // empty: quiet rows, not a card that nags (deslop, 10 Dec)
  return `<div class="card"><div class="card-h"><span class="eyebrow">Measurements</span></div>
    ${rows ? `<table class="tbl"><tr><th>Area</th><th class="r">Latest</th><th class="r">Since ${esc(fmtDate(ds[0]))}</th></tr>${rows}</table>` : `<div class="empty">No measurements yet.</div>`}
    <div class="mt3 row g4"><button class="link" data-a="meas">Add measurements</button><button class="link" data-a="photos">Progress photos</button></div></div>`;
}
function openMeas() {
  const t = today(), cur = (S.meas || {})[t] || {};
  const sh = openSheet(`<div class="stack"><h2>Measurements</h2><div class="cap">Fill in any you like and leave the rest blank. In centimetres.</div>
    <div class="field"><label for="ms-d">Date</label><input class="input" type="date" id="ms-d" value="${t}" max="${t}"></div>
    <div class="sgrp">${MEAS.map(([k, n]) => `<label class="xr"><span class="grow">${n}</span><input class="xr-in num" inputmode="decimal" id="ms-${k}" value="${cur[k] || ''}" placeholder="—"><span class="xr-u">cm</span></label>`).join('')}</div>
    <button class="btn primary block" id="ms-s">Save</button></div>`, { label: 'Measurements', mount: b => {
    b.querySelector('#ms-s').onclick = () => {
      const d = b.querySelector('#ms-d').value; if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return;
      const e = {}; for (const [k] of MEAS) { const v = parseFloat(b.querySelector('#ms-' + k).value); if (v > 0) e[k] = Math.round(v * 10) / 10; }
      S.meas = S.meas || {}; if (Object.keys(e).length) S.meas[d] = e; else delete S.meas[d];
      persist('jd/meta'); closeSheet(sh); rerender(); toast('Measurements saved');
    };
  } });
}
// Photos are stored one document each (photos/<date>-<n>), shrunk to 720px JPEG, and loaded only when opened.
let PHOTOS = null;
async function loadPhotos() {
  if (PHOTOS) return PHOTOS;
  if (!DB) return PHOTOS = {};
  try { const r = await DB.collection('photos').get(); PHOTOS = {}; r.docs.forEach(d => { PHOTOS[d.id] = d.data(); }); } catch (e) { PHOTOS = null; throw e; }
  return PHOTOS;
}
function shrink(file, max = 720) {
  return new Promise((ok, no) => { const img = new Image(); img.onload = () => { const k = Math.min(1, max / Math.max(img.width, img.height)); let c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); c = stampMark(c); URL.revokeObjectURL(img.src); ok(c.toDataURL('image/jpeg', .72)); }; img.onerror = no; img.src = URL.createObjectURL(file); });
}
async function openPhotos() {
  if (!DB) { toast('Sign in to keep progress photos in your account.'); return; }
  const sh = openSheet(`<div class="stack"><h2>Progress photos</h2><div id="ph-body" class="cap"><div class="sk-grid">${'<i class="sk"></i>'.repeat(6)}</div></div>
    <label class="btn primary block" for="ph-in">Add a photo</label><input type="file" id="ph-in" accept="image/*" hidden>
    <div class="cap">Photos are private to your account. Same spot, same light and same pose make the comparison fair.</div></div>`, { label: 'Progress photos', mount: async b => {
    const draw = () => {
      const ks = Object.keys(PHOTOS).sort(), first = ks[0], last = ks[ks.length - 1];
      b.querySelector('#ph-body').innerHTML = !ks.length ? 'No photos yet.' : `${ks.length > 1 ? `<div class="ph-cmp"><figure><img src="${PHOTOS[first].img}" alt=""><figcaption>${esc(fmtDate(PHOTOS[first].d, { y: true }))}${PHOTOS[first].w ? ' · ' + bw(PHOTOS[first].w) + ' ' + U() : ''}</figcaption></figure><figure><img src="${PHOTOS[last].img}" alt=""><figcaption>${esc(fmtDate(PHOTOS[last].d, { y: true }))}${PHOTOS[last].w ? ' · ' + bw(PHOTOS[last].w) + ' ' + U() : ''}</figcaption></figure></div>` : ''}
        <div class="ph-grid">${ks.slice().reverse().map(k => `<button class="ph" data-ph="${k}"><img src="${PHOTOS[k].img}" alt="Photo from ${esc(fmtDate(PHOTOS[k].d))}"><span>${esc(fmtDate(PHOTOS[k].d))}</span></button>`).join('')}</div>`;
      b.querySelectorAll('[data-ph]').forEach(x => x.onclick = () => { const k = x.dataset.ph, p = PHOTOS[k];
        const del = () => confirmSheet({ title: 'Delete this photo?', body: fmtDate(p.d, { y: true }), ok: 'Delete', danger: true, key: false, onOk: async () => { try { await DB.doc('photos/' + k).delete(); delete PHOTOS[k]; draw(); toast('Photo deleted'); } catch (e) { toast('Couldn’t delete it. Check your connection and try again.'); } } });
        photoSheet(p, 'Save date', async d => {
          if (d === p.d) return;
          const lw = weightOn(d); let nk = d, i = 1; while (PHOTOS[nk]) nk = d + '-' + (++i);
          const body = { ...p, d, w: lw ? lw.w : null }; await DB.doc('photos/' + nk).set(body); PHOTOS[nk] = body;
          try { await DB.doc('photos/' + k).delete(); } catch (e) {} delete PHOTOS[k]; draw(); toast('Date changed');
        }, del); });
    };
    try { await loadPhotos(); draw(); } catch (e) { b.querySelector('#ph-body').textContent = 'Couldn’t load photos. Check your connection.'; }
    b.querySelector('#ph-in').onchange = async ev => {
      const f = ev.target.files && ev.target.files[0]; ev.target.value = ''; if (!f) return;
      let img, taken = null;
      try { [img, taken] = await Promise.all([shrink(f), exifDate(f)]); } catch (e) { toast('Couldn’t open that photo'); return; }
      photoSheet({ img, d: taken && taken <= today() ? taken : today() }, 'Save photo', async d => {
        const lw = weightOn(d); let k = d, i = 1; while (PHOTOS && PHOTOS[k]) k = d + '-' + (++i);
        const body = { img, d, w: lw ? lw.w : null }; await DB.doc('photos/' + k).set(body); PHOTOS = PHOTOS || {}; PHOTOS[k] = body; draw(); toast('Photo saved');
      });
    };
  } });
}
// One photo with its date (Job, 15 Dec: a photo taken earlier but added today can carry the day it was taken).
// The date starts on the day the camera wrote into the photo, when there is one. A saved photo can change its date or be deleted.
function photoSheet(p, ok, onSave, onDel) {
  const t = today(), sh = openSheet(`<div class="stack"><h2>${onDel ? 'Progress photo' : 'New photo'}</h2><img class="ph-one" src="${p.img}" alt="">
    <div class="field"><label for="ph-d">Taken on</label><input class="input" type="date" id="ph-d" value="${p.d}" max="${t}"></div>
    <button class="btn primary block" id="ph-ok">${ok}</button>${onDel ? '<button class="btn block ghost c-neg" id="ph-del">Delete photo</button>' : ''}</div>`, { label: onDel ? 'Progress photo' : 'New photo', over: true, mount: b => {
    b.querySelector('#ph-ok').onclick = async ev => {
      const d = b.querySelector('#ph-d').value; if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || d > t) { toast('Pick a day up to today'); return; }
      ev.target.disabled = true;
      try { await onSave(d); closeSheet(sh); } catch (e) { ev.target.disabled = false; toast('Couldn’t save the photo. Check your connection and try again.'); }
    };
    if (onDel) b.querySelector('#ph-del').onclick = () => { closeSheet(sh); onDel(); };
  } });
}
// The date a photo was taken, from its EXIF (JPEG only; iPhone hands websites a JPEG copy). Null when there isn't one.
async function exifDate(file) {
  try {
    const v = new DataView(await file.slice(0, 131072).arrayBuffer());
    if (v.getUint16(0) !== 0xFFD8) return null;
    let o = 2;
    while (o + 4 < v.byteLength) {
      const m = v.getUint16(o), len = v.getUint16(o + 2);
      if (m === 0xFFE1 && v.getUint32(o + 4) === 0x45786966) { // "Exif"
        const T = o + 10, le = v.getUint16(T) === 0x4949, u16 = x => v.getUint16(x, le), u32 = x => v.getUint32(x, le);
        const tags = ifd => { const r = {}, n = u16(T + ifd); for (let i = 0; i < n; i++) { const e = T + ifd + 2 + i * 12; r[u16(e)] = u32(e + 8); } return r; };
        const str = off => { let s = ''; for (let i = 0; i < 19; i++) s += String.fromCharCode(v.getUint8(T + off + i)); return s; };
        const i0 = tags(u32(T + 4)), ex = i0[0x8769] ? tags(i0[0x8769]) : {}, at = ex[0x9003] || ex[0x9004] || i0[0x0132];
        const mt = at && /^(\d{4}):(\d{2}):(\d{2})/.exec(str(at));
        return mt && mt[1] > '1990' ? `${mt[1]}-${mt[2]}-${mt[3]}` : null;
      }
      if ((m & 0xFF00) !== 0xFF00 || m === 0xFFDA) break;
      o += 2 + len;
    }
  } catch (e) {}
  return null;
}

// ---------- plate loader ----------
// Bar with sleeves; plates slide on from the ends, mirrored on both sides. Drag (or tap) plates from the tray.
const PLATE_ICON = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="2.5"/></svg>';
const PLATES = { kg: [25, 20, 15, 10, 5, 2.5, 1.25], lb: [45, 35, 25, 10, 5, 2.5] };
const PLATE_COL = { 25: '#D8312B', 20: '#2F62C9', 15: '#E8B524', 10: '#2E8B4E', 5: '#DCD8CE', 2.5: '#7A7F88', 1.25: '#9EA3AA', 45: '#2F62C9', 35: '#E8B524' };
const plateH = w => { const m = U() === 'lb' ? 45 : 25; return Math.round(46 + 104 * Math.sqrt(w / m)); };
// Weight entry starts on the plate loader; "Dial / keypad" switches to the number pad.
// Only bar equipment (barbell, EZ curl bar, trap bar, Smith) counts a bar; machines, cables, dumbbells never do (Job, 24 Nov).
function openSetPlates(ei, si) {
  const e = A.ex[ei], s = e.sets[si];
  openPlates(s.w == null ? 0 : +dw(s.w), v => { s.w = Math.round(toKg(v) * 1000) / 1000; s.ed = true; touchA(); openKeypad(ei, si, 'r'); },
    { title: `${e.name} · set ${si + 1}`, ex: e.name, machine: !['barbell', 'smith', 'ez', 'trap'].includes(exInfo(e.name).equip), toBar: eqFit(e.name).includes('barbell') ? () => openEqPick(ei) : null, alt: () => { UI.kgPad = true; lsSave(); openKeypad(ei, si, 'w'); } });
}
// Bars (v191, Job 14 Nov): "Include the bar" plus which bar, remembered per lift. Curls and skull crushers start on the
// EZ bar, anything named trap/hex bar on the trap bar, the rest on an Olympic bar. Machines and cables never have one.
// EZ bars are usually about 11 kg (Job, 14 Nov); every bar's weight can be changed to match your gym's (profile.barKgs).
const BARS = [['oly', 'Olympic', 20, 45], ['womens', 'Women’s', 15, 35], ['ez', 'EZ curl', 11, 25], ['trap', 'Trap bar', 25, 55]];
const barKg = k => { const b = BARS.find(x => x[0] === k); if (!b) return 0; const o = ((S.profile.barKgs || {})[U()] || {})[k]; return o > 0 ? o : (U() === 'lb' ? b[3] : b[2]); };
const barDefault = n => /\b(Trap|Hex) Bar\b/i.test(n) ? 'trap' : 'oly'; // EZ and trap bars are equipment now (24 Nov), picked under the lift's name
function barFor(name) { // a BARS key, or 'none' for plates only
  const n = name && baseName(name), by = S.profile.barBy || {};
  if (n && by[n]) return by[n];
  const g = S.profile.barW; if (g === 0) return 'none'; // plates-only accounts (Job's) keep that everywhere
  const q = n && exInfo(n).equip; if (q === 'ez' || q === 'trap') return q; // the bar is the equipment picked under the lift's name
  if (!n && g === 15) return 'womens'; if (!n && g === 10) return 'ez';
  return n ? barDefault(n) : 'oly';
}
// Plates your gym has (v191): untick the ones it doesn't, and the loader only uses the rest.
const platesHave = () => { const all = PLATES[U()], h = (S.profile.plHave || {})[U()]; const f = Array.isArray(h) ? all.filter(x => h.includes(x)) : all; return f.length ? f : all; };
function openPlates(target, onUse, o = {}) {
  let den = platesHave(), barK = o.machine ? 'none' : barFor(o.ex), lastBar = barK === 'none' ? barFor(null) === 'none' ? 'oly' : barFor(null) : barK;
  let bar = barKg(barK);
  let side = [], fresh = -1;
  const total = () => Math.round((bar + 2 * side.reduce((a, b) => a + b, 0)) * 1000) / 1000;
  const auto = t => { side = []; let r = Math.max(0, (t - bar) / 2); for (const p of den) while (r >= p - 1e-9) { side.push(p); r = Math.round((r - p) * 1000) / 1000; } return r; };
  let left = target ? auto(target) : 0;
  const custom = () => (S.profile.customPlates || []).filter(x => x > 0);
  const svg = () => {
    const W = 340, cx = W / 2, H = 170, cy = H / 2;
    let xR = cx + 62, xL = cx - 62, out = '';
    // Heavy loads: squeeze plate thickness and gaps so every plate stays on the sleeve (Job, 15 Oct: 330 kg overflowed).
    const pw = p => p >= (U() === 'lb' ? 25 : 10) ? 15 : 10, need = side.reduce((a, p) => a + pw(p) + 2, 0), k = Math.min(1, (W - 22 - xR) / (need || 1));
    side.forEach((p, i) => { const h = plateH(p), w = pw(p) * k, col = PLATE_COL[p] || 'var(--accent)', nw = i === fresh ? ' new' : '';
      out += `<g class="pl R${nw}" data-i="${i}"><rect x="${xR}" y="${cy - h / 2}" width="${w}" height="${h}" rx="${Math.min(4, w / 3)}" fill="${col}" stroke="rgba(0,0,0,.25)"/><rect x="${xR + 2 * k}" y="${cy - h / 2 + 4}" width="${3 * k}" height="${h - 8}" rx="1.5" fill="#fff" opacity=".25"/></g>`;
      out += `<g class="pl L${nw}" data-i="${i}"><rect x="${xL - w}" y="${cy - h / 2}" width="${w}" height="${h}" rx="${Math.min(4, w / 3)}" fill="${col}" stroke="rgba(0,0,0,.25)"/><rect x="${xL - w + 2 * k}" y="${cy - h / 2 + 4}" width="${3 * k}" height="${h - 8}" rx="1.5" fill="#fff" opacity=".25"/></g>`;
      xR += w + 2 * k; xL -= w + 2 * k; });
    const ezD = `M${cx - 58} ${cy} L${cx - 38} ${cy} L${cx - 30} ${cy - 7} L${cx - 20} ${cy + 7} L${cx - 12} ${cy} L${cx + 12} ${cy} L${cx + 20} ${cy + 7} L${cx + 30} ${cy - 7} L${cx + 38} ${cy} L${cx + 58} ${cy}`; // real EZ: straight, two short angled grips each side of a straight middle
    const mid = barK === 'ez' ? `<path d="${ezD}" fill="none" stroke="#7E848C" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/><path d="${ezD}" fill="none" stroke="#C3C8CE" stroke-width="1.6" stroke-linecap="round" transform="translate(0 -1.8)" opacity=".7"/>`
      : barK === 'trap' ? `<path d="M${cx - 56} ${cy} l14 -30 h84 l14 30 l-14 30 h-84z" fill="none" stroke="#7E848C" stroke-width="6" stroke-linejoin="round"/><rect x="${cx - 26}" y="${cy - 30}" width="6" height="60" rx="3" fill="#6B7178"/><rect x="${cx + 20}" y="${cy - 30}" width="6" height="60" rx="3" fill="#6B7178"/>`
      : `<rect x="${cx - 60}" y="${cy - 4}" width="120" height="8" fill="#7E848C"/>`;
    const shaft = barK === 'ez' && bar ? `<rect x="8" y="${cy - 5}" width="${cx - 72}" height="10" rx="5" fill="#9BA1A8"/><rect x="${cx + 64}" y="${cy - 5}" width="${cx - 72}" height="10" rx="5" fill="#9BA1A8"/>` : `<rect x="8" y="${cy - 5}" width="${W - 16}" height="10" rx="5" fill="#9BA1A8"/>`;
    return `<svg viewBox="0 0 ${W} ${H}" class="barsvg">${shaft}${mid}<rect x="${cx - 64}" y="${cy - 14}" width="6" height="28" rx="2" fill="#6B7178"/><rect x="${cx + 58}" y="${cy - 14}" width="6" height="28" rx="2" fill="#6B7178"/>${out}</svg>`;
  };
  const tray = () => [...den, ...custom()].map(p => `<button class="plate-chip" data-p="${p}" style="--pc:${PLATE_COL[p] || 'var(--accent)'};--ph:${Math.max(34, plateH(p) * .42)}px"><i></i><b>${trim(p)}</b></button>`).join('');
  const barName = k => (BARS.find(x => x[0] === k) || [0, 'Bar'])[1] + (k === 'ez' || k === 'trap' ? '' : ' bar');
  const chipTxt = () => bar ? `${esc(barName(barK))} <b class="num">${trim(bar)} ${U()}</b>` : 'Bar not counted';
  // Cleaner loader (Job, 24 Nov): total and what it's made of on top, bar label and switch inside the picture, gym plates behind the sliders button.
  const sh = openSheet(`<div class="g3 stack pl2"><div class="row between pl-head"><div><div class="eyebrow">${esc(o.title || 'Plate loader')}</div><div class="big num" id="pl-tot">${trim(total())}<span class="unit">${U()}</span></div><div class="cap num" id="pl-sum"></div></div>
      <div class="row g2"><button class="btn sm pl-ic" id="pl-set" aria-label="Plates your gym has" aria-expanded="false"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6"/></svg></button><button class="btn sm" id="pl-clear">Clear</button></div></div>
    <div class="bar-wrap pl-card" id="pl-wrap">
      <div class="pl-top">${o.machine ? `<span class="cap">${esc(eqTxt(exInfo(o.ex || '').equip) || 'Machine')} · no bar</span>${o.toBar ? '<button class="link cap" id="pl-tobar">Use a bar</button>' : ''}`
        : `<button class="pl-chip${bar ? '' : ' off'}" id="pl-bk" aria-expanded="false">${chipTxt()}<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg></button><span class="pl-sw"><span class="cap">Bar</span><button class="xsw${bar ? ' on' : ''}" id="pl-inc" role="switch" aria-checked="${bar ? 'true' : 'false'}" aria-label="Count the bar"></button></span>`}</div>
      ${o.machine ? '' : `<div class="pl-pick" id="pl-pick" hidden><div class="chips pl-barlist" id="pl-barlist">${BARS.map(([k, n]) => `<button class="chip${k === barK ? ' on' : ''}" data-bk="${k}" aria-pressed="${k === barK}">${n} <span class="num">${trim(barKg(k))}</span></button>`).join('')}</div><label class="pl-bw">This bar weighs <input class="input num" id="pl-bw" inputmode="decimal" value="${trim(bar || barKg(lastBar))}" aria-label="Bar weight in ${U()}"> ${U()}</label></div>`}
      <div id="pl-bar"></div>
      <div class="pl-cap num" id="pl-msg"></div>
    </div>
    <div class="plate-tray" id="pl-tray">${tray()}</div>
    <div class="pl-gym" id="pl-gym" hidden><div class="g3 stack">
    <div class="field"><span class="lbl">Plates your gym has</span><div class="chips" id="pl-have">${PLATES[U()].map(x => `<button class="chip${den.includes(x) ? ' on' : ''}" data-hv="${x}" aria-pressed="${den.includes(x)}">${trim(x)}</button>`).join('')}</div></div>
    <div class="g2 row"><input class="flex1 input num" id="pl-cw" inputmode="decimal" placeholder="Custom plate (${U()})"><button class="btn" id="pl-cadd">Add plate</button></div>
    <div class="g2 row"><input class="flex1 input num" id="pl-t" inputmode="decimal" placeholder="Target total" value="${target ? trim(target) : ''}"><button class="btn" id="pl-auto">Load it</button></div></div></div>
    ${onUse ? `<div class="g2 row">${o.alt ? `<button class="btn" id="pl-alt" style="flex:none">Keypad</button>` : ''}<button class="flex1 btn primary block" id="pl-use">Use <span id="pl-use-v">${trim(total())}</span> ${U()}${o.useLabel ? ', ' + esc(o.useLabel) : ''}</button></div>` : ''}
  </div>`, { label: 'Plate loader', mount: b => {
    const draw = () => {
      b.querySelector('#pl-bar').innerHTML = svg(); fresh = -1;
      b.querySelector('#pl-tot').firstChild.textContent = trim(total());
      const u = b.querySelector('#pl-use-v'); if (u) u.textContent = trim(total());
      const pk = Math.round(2 * side.reduce((a, c) => a + c, 0) * 1000) / 1000;
      b.querySelector('#pl-msg').textContent = side.length ? `${side.map(trim).join(' + ')} ${U()} each side${left > 0.001 ? ` · closest to ${trim(target)} ${U()} with these plates` : ''}` : 'Tap or drag plates on';
      b.querySelector('#pl-sum').textContent = o.machine ? '' : bar && pk ? `${trim(pk)} ${U()} plates + ${trim(bar)} ${U()} bar` : bar ? `Empty ${trim(bar)} ${U()} bar` : pk ? 'Plates only' : '';
    };
    const add = p => { side.push(p); side.sort((a, c) => c - a); fresh = side.lastIndexOf(p); left = 0; buzz(8); clank(p / 25); draw(); };
    draw();
    b.querySelector('#pl-bar').onclick = ev => { const g = ev.target.closest('.pl'); if (!g) return; side.splice(+g.dataset.i, 1); left = 0; buzz(5); draw(); };
    b.querySelector('#pl-clear').onclick = () => { side = []; left = 0; draw(); };
    const setBar = k => { barK = k; bar = barKg(k); if (k !== 'none') lastBar = k;
      if (o.ex) S.profile.barBy = { ...(S.profile.barBy || {}), [baseName(o.ex)]: k }; else S.profile.barW = bar;
      persist('jd/meta'); const inc = b.querySelector('#pl-inc'), list = b.querySelector('#pl-barlist'), bk = b.querySelector('#pl-bk'); if (bk) { bk.firstChild && (bk.innerHTML = chipTxt() + bk.querySelector('svg').outerHTML); bk.classList.toggle('off', !bar); } if (inc) inc.classList.toggle('on', !!bar);
      const bw = b.querySelector('#pl-bw'); if (bw && bar) bw.value = trim(bar);
      if (inc) inc.setAttribute('aria-checked', bar ? 'true' : 'false'); if (list) { list.querySelectorAll('[data-bk]').forEach(y => { y.classList.toggle('on', y.dataset.bk === k); y.setAttribute('aria-pressed', y.dataset.bk === k); }); }
      draw(); };
    const inc = b.querySelector('#pl-inc'); if (inc) inc.onclick = () => setBar(bar ? 'none' : lastBar);
    const bwIn = b.querySelector('#pl-bw'); if (bwIn) bwIn.onchange = () => { const v = parseFloat(bwIn.value); if (!(v > 0 && v < 60) || barK === 'none') { bwIn.value = trim(bar); return toast('Enter the bar’s weight'); }
      const all = { ...(S.profile.barKgs || {}) }; all[U()] = { ...(all[U()] || {}), [barK]: Math.round(v * 100) / 100 }; S.profile.barKgs = all; persist('jd/meta'); bar = barKg(barK);
      const chip = b.querySelector(`[data-bk="${barK}"] .num`); if (chip) chip.textContent = trim(bar); setBar(barK); };
    const tog = (btn, el) => { const open = el.hidden; el.hidden = !open; btn.setAttribute('aria-expanded', open); };
    const bk = b.querySelector('#pl-bk'); if (bk) bk.onclick = () => tog(bk, b.querySelector('#pl-pick'));
    b.querySelector('#pl-set').onclick = ev => tog(ev.currentTarget, b.querySelector('#pl-gym'));
    const bl = b.querySelector('#pl-barlist'); if (bl) bl.onclick = ev => { const x = ev.target.closest('[data-bk]'); if (x) setBar(x.dataset.bk); };
    b.querySelector('#pl-have').onclick = ev => { const x = ev.target.closest('[data-hv]'); if (!x) return; const v = +x.dataset.hv, cur = new Set(den);
      if (cur.has(v)) { if (cur.size === 1) return toast('Keep at least one plate'); cur.delete(v); } else cur.add(v);
      S.profile.plHave = { ...(S.profile.plHave || {}), [U()]: PLATES[U()].filter(y => cur.has(y)) }; persist('jd/meta'); den = platesHave();
      b.querySelectorAll('#pl-have [data-hv]').forEach(y => { const on = den.includes(+y.dataset.hv); y.classList.toggle('on', on); y.setAttribute('aria-pressed', on); });
      b.querySelector('#pl-tray').innerHTML = tray(); if (target) { left = auto(total() > bar ? total() : target); draw(); } };
    b.querySelector('#pl-auto').onclick = () => { const t = parseFloat(b.querySelector('#pl-t').value); if (!(t >= 0)) return; left = auto(t); fresh = -2; draw(); b.querySelectorAll('#pl-bar .pl').forEach((g, i) => { g.classList.add('new'); g.style.animationDelay = (Math.floor(i / 2) * .09) + 's'; }); side.forEach((p, i) => clank(p / 25, i * .09)); };
    b.querySelector('#pl-cadd').onclick = () => { const v = parseFloat(b.querySelector('#pl-cw').value); if (!(v > 0 && v < 100)) { toast('Enter a plate weight'); return; } const c = new Set(custom()); c.add(v); S.profile.customPlates = [...c].sort((a, d) => d - a); persist('jd/meta'); b.querySelector('#pl-tray').innerHTML = tray(); b.querySelector('#pl-cw').value = ''; add(v); };
    const u = b.querySelector('#pl-use'); if (u) u.onclick = () => { closeSheet(sh); onUse(total()); };
    const al = b.querySelector('#pl-alt'); if (al) al.onclick = () => { closeSheet(sh); o.alt(); };
    const tb = b.querySelector('#pl-tobar'); if (tb) tb.onclick = () => { closeSheet(sh); o.toBar(); };
    // drag from tray: a ghost plate follows the finger; drop over the bar to load it
    const trayEl = b.querySelector('#pl-tray'), barEl = b.querySelector('#pl-wrap');
    let drag = null;
    trayEl.addEventListener('pointerdown', ev => {
      const chip = ev.target.closest('[data-p]'); if (!chip) return;
      drag = { p: +chip.dataset.p, x0: ev.clientX, y0: ev.clientY, moved: false, ghost: null };
      chip.setPointerCapture(ev.pointerId);
    });
    trayEl.addEventListener('pointermove', ev => {
      if (!drag) return; const dx = ev.clientX - drag.x0, dy = ev.clientY - drag.y0;
      if (!drag.moved && Math.hypot(dx, dy) < 8) return;
      if (!drag.moved) { drag.moved = true; const g = document.createElement('div'); g.className = 'plate-ghost'; g.style.cssText = `--pc:${PLATE_COL[drag.p] || 'var(--accent)'};--ph:${plateH(drag.p) * .7}px`; g.textContent = trim(drag.p); document.body.appendChild(g); drag.ghost = g; }
      drag.ghost.style.transform = `translate(${ev.clientX}px, ${ev.clientY}px)`;
      const r = barEl.getBoundingClientRect(); barEl.classList.toggle('hot', ev.clientY > r.top - 30 && ev.clientY < r.bottom + 30);
    });
    const end = ev => {
      if (!drag) return; const d0 = drag; drag = null; barEl.classList.remove('hot');
      if (d0.ghost) d0.ghost.remove();
      if (!d0.moved) { add(d0.p); return; }
      const r = barEl.getBoundingClientRect(); if (ev.clientY > r.top - 30 && ev.clientY < r.bottom + 30) add(d0.p);
    };
    trayEl.addEventListener('pointerup', end); trayEl.addEventListener('pointercancel', () => { if (drag && drag.ghost) drag.ghost.remove(); drag = null; barEl.classList.remove('hot'); });
  } });
}

// ---------- keypad ----------
// Sanity caps (Job, 9 Dec break test): 999999 × 999999 was saved as a PR and earned the 500-tonne badge.
// Comma decimal keyboards ("57,5"): read as 57.5 everywhere instead of 57.
document.addEventListener('input', e => { const t = e.target; if (t && t.inputMode === 'decimal' && t.value.includes(',')) t.value = t.value.replace(/,/g, '.'); }, true);
const NUM_MAX = f => f === 'w' ? (U() === 'lb' ? 2200 : 1000) : 200;
function openKeypad(ei, si, f) {
  const e = A.ex[ei], s = e.sets[si];
  let buf = null; // null = untouched
  const cur = () => buf != null ? buf : (f === 'w' ? (s.w == null ? '' : dw(s.w)) : (s.r == null ? '' : String(s.r)));
  const q = f === 'w' ? (U() === 'lb' ? [-5, 5, -2.5, 2.5] : [-2.5, 2.5, -1.25, 1.25]) : [-1, 1, -2, 2];
  // scale-style dial: weight in 1.25 kg / 2.5 lb steps, reps in 1s
  const D = f === 'w' ? { step: U() === 'lb' ? 2.5 : 1.25, every: U() === 'lb' ? 4 : 8, px: 12 } : { step: 1, every: 5, px: 24 };
  D.n = Math.round(Math.max(f === 'w' ? (U() === 'lb' ? 400 : 180) : 40, (parseFloat(cur()) || 0) * 1.5) / D.step) + 1;
  const dialHTML = () => { let t = ''; for (let i = 0; i < D.n; i++) { const m = i % D.every === 0; t += `<i class="${m ? 'm' : ''}">${m ? `<b>${trim(i * D.step)}</b>` : ''}</i>`; } return `<div class="rel"><div class="ruler" id="kp-dial" style="--tw:${D.px}px"><div class="ruler-in">${t}</div></div><span class="ruler-mark"></span></div>`; };
  const html = () => `<div class="g4 stack"><div class="row between"><div><div class="cap">${esc(e.name)} · set ${si + 1}</div><div class="big" id="kp-val">${esc(cur() || '–')}<span class="unit">${f === 'w' ? U() : 'reps'}</span></div></div>${f === 'w' ? `<button class="btn sm" data-k="plates" style="margin-right:8px">${PLATE_ICON} Plates</button>` : ''}<div class="seg" style="width:130px"><button class="${f === 'w' ? 'on' : ''}" data-kf="w">${U()}</button><button class="${f === 'r' ? 'on' : ''}" data-kf="r">reps</button></div></div>
    ${dialHTML()}
    <div class="keys">
      ${['1', '2', '3'].map(k => `<button data-k="${k}">${k}</button>`).join('')}<button class="q" data-q="${q[0]}">${q[0]}</button>
      ${['4', '5', '6'].map(k => `<button data-k="${k}">${k}</button>`).join('')}<button class="q" data-q="${q[1]}">+${q[1]}</button>
      ${['7', '8', '9'].map(k => `<button data-k="${k}">${k}</button>`).join('')}<button class="q" data-q="${q[2]}">${q[2]}</button>
      <button data-k="." ${f === 'r' ? 'disabled class="dim"' : ''}>.</button><button data-k="0">0</button><button data-k="del" aria-label="Delete">⌫</button><button class="q" data-q="${q[3]}">+${q[3]}</button>
      <button class="span2 q" data-k="next">${f === 'w' ? 'Reps →' : 'Next set →'}</button><button class="span2 done" data-k="done">Done</button>
    </div></div>`;
  const commit = () => {
    if (buf == null) return;
    const v = parseFloat(buf);
    if (f === 'w') s.w = isNaN(v) ? null : Math.round(toKg(v) * 1000) / 1000; else s.r = isNaN(v) ? null : Math.round(v);
    s.ed = true; buf = null;
  };
  const sh = openSheet(html(), {
    label: 'Number pad',
    onClose: () => { commit(); touchA(); },
    mount: (b) => {
      const r = b.querySelector('#kp-dial'), inner = r.firstElementChild;
      let quiet = 0, lastI = null, raf = null;
      const show = () => { const d = b.querySelector('#kp-val'); if (d) d.firstChild.textContent = cur() || '–'; };
      const dialTo = () => { const i = Math.max(0, Math.min(D.n - 1, Math.round((parseFloat(cur()) || 0) / D.step))); lastI = i; quiet = performance.now() + 300; r.scrollLeft = i * D.px; };
      requestAnimationFrame(() => { inner.style.padding = `0 ${r.clientWidth / 2 - D.px / 2}px`; dialTo(); });
      r.addEventListener('scroll', () => {
        if (raf || performance.now() < quiet) return;
        raf = requestAnimationFrame(() => { raf = null; const i = Math.round(r.scrollLeft / D.px); if (i !== lastI) { lastI = i; const v = i * D.step; buf = f === 'w' ? trim(v) : String(v); show(); buzz(3); SOUNDS.tick(); } });
      }, { passive: true });
      b.onclick = ev => {
        const k = ev.target.closest('[data-k]'), qq = ev.target.closest('[data-q]'), kf = ev.target.closest('[data-kf]');
        if (kf) { commit(); closeSheet(sh); openKeypad(ei, si, kf.dataset.kf); return; }
        if (qq) { const base = parseFloat(cur()) || 0; const nv = Math.min(NUM_MAX(f), Math.max(0, base + parseFloat(qq.dataset.q))); buf = f === 'w' ? trim(nv) : String(Math.round(nv)); buzz(5); }
        else if (k) {
          const key = k.dataset.k;
          if (key === 'done') { closeSheet(sh); return; }
          if (key === 'plates') { commit(); closeSheet(sh); openSetPlates(ei, si); return; }
          // Next on kg goes to reps; Next on reps ticks the set (rest starts), as the tour says
          if (key === 'next') { commit(); closeSheet(sh); if (f === 'w') openKeypad(ei, si, 'r'); else if (e.sets[si] && !e.sets[si].done && e.sets[si].r) logSet(ei, si); return; }
          if (key === 'del') buf = (buf == null ? cur() : buf).slice(0, -1);
          else { if (buf == null) buf = ''; if (key === '.' && (f === 'r' || buf.includes('.'))) return; if (buf.length < 6 && !(parseFloat(buf + key) > NUM_MAX(f))) buf += key; else buzz(20); } // a typo can't make a 99999 kg PR
        }
        show(); dialTo();
      };
    },
  });
}

// ---------- weigh-in ----------
function openWeighIn(date, prompt) {
  date = date || today();
  const ex = S.weights[date];
  const base = ex ? ex.w : (latestWeight() || { w: 70 }).w;
  const toD = kg => U() === 'lb' ? Math.round(kg * LB * 10) / 10 : Math.round(kg * 10) / 10;
  let val = toD(base);
  const lo = Math.max(20, Math.floor(val - 15)), hi = Math.ceil(val + 15);
  const n = Math.round((hi - lo) * 10) + 1;
  let ticks = ''; for (let i = 0; i < n; i++) { const v = lo + i / 10; const m = i % 10 === 0; ticks += `<i class="${m ? 'm' : ''}">${m ? `<b>${Math.round(v)}</b>` : ''}</i>`; }
  const isToday = date === today();
  const sh = openSheet(`<div class="g4 stack">
    <div><h2>${isToday ? 'Morning weigh-in' : 'Weight entry'}</h2>${isToday ? '' : `<input class="mt2 input" type="date" id="wi-date" value="${date}" max="${today()}">`}</div>
    <div class="row between"><button class="f22 icon-btn" data-wd="-1" aria-label="Decrease by 0.1" style="background:var(--surface)">−</button><div class="tc big" id="wi-val">${val.toFixed(1)}<span class="unit">${U()}</span></div><button class="f22 icon-btn" data-wd="1" aria-label="Increase by 0.1" style="background:var(--surface)">+</button></div>
    ${(() => { const l = weightList().filter(x => x.d < date).slice(-30), v = l.map(x => x.w); if (v.length < 2) return '';
      const mx = Math.max(...v), mn = Math.min(...v), last = l[l.length - 1];
      return `<div class="wi-trend"><svg viewBox="0 0 200 30" preserveAspectRatio="none" aria-hidden="true"><path d="${v.map((y, i) => (i ? 'L' : 'M') + (i / (v.length - 1) * 200).toFixed(1) + ' ' + (3 + (1 - (y - mn) / ((mx - mn) || 1)) * 24).toFixed(1)).join(' ')}" fill="none" stroke="currentColor" stroke-width="1.6" vector-effect="non-scaling-stroke"/></svg><span class="cap num">Last ${bw(last.w)} ${U()} · ${esc(relDay(last.d))}</span></div>`; })()}
    <div class="rel"><div class="ruler" id="wi-ruler"><div class="ruler-in">${ticks}</div></div><span class="ruler-mark"></span></div>
    <button class="btn primary block" id="wi-save">Save</button>
    ${prompt ? `<button class="btn ghost block" id="wi-skip">Skip today</button>` : ex ? `<button class="link wi-del" id="wi-del">Delete this entry</button>` : `<button class="btn ghost block" data-a="closeSheet">Cancel</button>`}
  </div>`, {
    label: 'Weigh-in',
    onClose: () => { if (prompt) { UI.lastPrompt = today(); lsSave(); } },
    mount: (b) => {
      const r = b.querySelector('#wi-ruler'), inner = b.querySelector('.ruler-in');
      const setPad = () => { const p = r.clientWidth / 2 - 6; inner.style.padding = `0 ${p}px`; };
      const show = () => { b.querySelector('#wi-val').firstChild.textContent = val.toFixed(1); };
      const scrollTo = (smooth) => r.scrollTo({ left: Math.round((val - lo) * 10) * 12, behavior: smooth ? 'smooth' : 'auto' });
      requestAnimationFrame(() => { setPad(); scrollTo(false); });
      let raf = null, lastI = null;
      r.addEventListener('scroll', () => { if (raf) return; raf = requestAnimationFrame(() => { raf = null; const i = Math.round(r.scrollLeft / 12); if (i !== lastI) { lastI = i; val = Math.round((lo + i / 10) * 10) / 10; show(); buzz(3); SOUNDS.tick(); } }); }, { passive: true });
      b.querySelectorAll('[data-wd]').forEach(x => x.onclick = () => { val = Math.round((val + 0.1 * x.dataset.wd) * 10) / 10; show(); scrollTo(true); });
      b.querySelector('#wi-save').onclick = () => {
        const d = (b.querySelector('#wi-date') || {}).value || date; if (d > today()) return;
        const kg = Math.round(toKg(val) * 100) / 100;
        const prev = weightOn(addDays(d, -1));
        if (d !== date && S.weights[date] && ex) delete S.weights[date];
        S.weights[d] = { w: kg, src: 'manual' };
        UI.lastPrompt = today(); persist('jd/weights'); closeSheet(sh); rerender();
        const a7 = avg7(d);
        toast(`<b class="num">${bw(kg)} ${U()}</b> · ${prev ? wdelta(kg, prev.w) + ' vs last' : 'logged'} · 7-day avg <span class="num">${a7 ? bw(a7) : '—'}</span>`, 3200);
      };
      const sk = b.querySelector('#wi-skip'); if (sk) sk.onclick = () => { closeSheet(sh); };
      const dl = b.querySelector('#wi-del'); if (dl) dl.onclick = () => { delete S.weights[date]; tomb('jd/weights', date); persist('jd/weights'); closeSheet(sh); rerender(); toast('Entry deleted'); };
    },
  });
}

// ---------- steps ----------
function parseStepText(txt) {
  const out = {};
  for (const line of txt.split(/\r?\n/)) {
    const L = line.trim(); if (!L) continue;
    let d = null; const iso = L.match(/(\d{4})-(\d{2})-(\d{2})/);
    if (iso) d = iso[0];
    else { const p = Date.parse(L.replace(/\s+[\d,.]+\s*(steps?)?\s*$/i, '').replace(/\bat\b.*$/i, '')); if (!isNaN(p)) d = ymd(new Date(p)); }
    const nm = L.replace(iso ? iso[0] : '', '').match(/([\d][\d,.]*)\s*(steps?)?\s*$/i);
    if (d && nm) { const v = Math.round(parseFloat(nm[1].replace(/,/g, ''))); if (v >= 0 && v < 200000) out[d] = (out[d] || 0) + v; }
  }
  return out;
}
function openSyncKey() {
  const url = CFG.supabaseUrl.replace(/\/$/, '') + '/functions/v1/steps';
  openSheet(`<div class="stack"><h2>Steps sync key</h2>
    <p class="m0 f15 sec">A new key replaces any key you made before, so an old Shortcut stops working until you paste the new key in. Job’s Done shows the key only once.</p>
    <div id="sk-out"></div>
    <button class="btn primary block" id="sk-make">Create key</button>
    <button class="btn ghost block" data-a="closeSheet">Close</button></div>`, { label: 'Steps sync key', mount: el => {
  el.querySelector('#sk-make').onclick = async ev => {
    const b = ev.currentTarget; b.disabled = true;
    try {
      const raw = crypto.getRandomValues(new Uint8Array(32));
      const key = btoa(String.fromCharCode(...raw)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
      const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(key));
      const key_hash = [...new Uint8Array(h)].map(x => x.toString(16).padStart(2, '0')).join('');
      const { error } = await SB.from('jobdone_sync_keys').upsert({ user_id: USER.id, key_hash, created_at: new Date().toISOString() });
      if (error) throw error;
      b.remove();
      el.querySelector('#sk-out').innerHTML = `<div class="g3 stack">
        <div class="field"><label>Your key</label><textarea class="input num" readonly rows="2" style="min-height:0">${esc(key)}</textarea></div>
        <button class="btn block" data-copy="${esc(key)}">Copy key</button>
        <div class="field"><label>Shortcut address</label><textarea class="input num" readonly rows="2" style="min-height:0">${esc(url)}</textarea></div>
        <button class="btn block" data-copy="${esc(url)}">Copy address</button></div>`;
      for (const c of el.querySelectorAll('[data-copy]')) c.onclick = async () => { try { await navigator.clipboard.writeText(c.dataset.copy); copiedBtn(c); } catch (e) { toast('Press and hold the text to copy it'); } };
    } catch (e) { b.disabled = false; toast('Couldn’t create the key. Check your connection and try again.'); }
  };
  } });
}
function openSteps(day) {
  const t = today(), d0 = day && day <= t ? day : t, goal = S.profile.stepGoal || 10000, C = 2 * Math.PI * 52;
  const sh = openSheet(`<div class="stack st"><div class="row between"><h2>Steps</h2><label class="st-day"><span id="st-dl">${d0 === t ? 'Today' : esc(fmtDate(d0))}</span>${I.right}<input type="date" id="st-date" value="${d0}" max="${t}" aria-label="Day"></label></div>
    <div class="st-dial"><button class="icon-btn st-pm" data-sd="-500" aria-label="500 fewer steps">−</button>
      <div class="st-ring"><svg viewBox="0 0 120 120" aria-hidden="true"><circle cx="60" cy="60" r="52" fill="none" stroke="var(--raised)" stroke-width="10"/><circle id="st-arc" cx="60" cy="60" r="52" fill="none" stroke="var(--accent)" stroke-width="10" stroke-linecap="round" stroke-dasharray="0 999"/></svg>
        <div class="st-mid"><input class="num" id="st-n" inputmode="numeric" value="${S.steps[d0] || ''}" placeholder="0" aria-label="Steps"><span class="cap" id="st-of">of ${n0(goal)}</span></div></div>
      <button class="icon-btn st-pm" data-sd="500" aria-label="500 more steps">+</button></div>
    <button class="btn primary block" id="st-save">Save</button><div class="cap tc" id="st-msg"></div>
    <details class="st-more"><summary class="cap">Paste from your “${SC_NAME()}” shortcut</summary><textarea class="input num mt2" id="st-paste" placeholder="2026-10-13 9412&#10;2026-10-14 6120"></textarea><button class="btn block mt2" id="st-import">Import pasted steps</button></details></div>`, {
    label: 'Steps',
    mount: b => {
      const n = b.querySelector('#st-n'), arc = b.querySelector('#st-arc'), num = () => parseInt(n.value.replace(/[^\d]/g, ''), 10);
      const draw = () => { const v = num() || 0, f = Math.min(1, v / goal); arc.setAttribute('stroke-dasharray', `${(C * f).toFixed(1)} 999`); arc.setAttribute('stroke', f >= 1 ? 'var(--pos)' : 'var(--accent)'); };
      draw(); n.oninput = draw;
      b.querySelectorAll('[data-sd]').forEach(x => x.onclick = () => { n.value = Math.max(0, (num() || 0) + +x.dataset.sd); draw(); });
      b.querySelector('#st-date').onchange = ev => { const d = ev.target.value || t; n.value = S.steps[d] || ''; b.querySelector('#st-dl').textContent = d === t ? 'Today' : fmtDate(d); draw(); };
      b.querySelector('#st-save').onclick = () => {
        const d = b.querySelector('#st-date').value || t; const v = num();
        if (isNaN(v) || v > 200000 || d > t) { b.querySelector('#st-msg').textContent = 'Enter a number of steps.'; return; }
        S.steps[d] = v; persist('jd/steps'); closeSheet(sh); rerender(); toast(`${n0(v)} steps saved for ${fmtDate(d)}`);
      };
      b.querySelector('#st-import').onclick = () => {
        const p = parseStepText(b.querySelector('#st-paste').value); const k = Object.keys(p);
        if (!k.length) { b.querySelector('#st-msg').textContent = 'No dates with step counts found. Each line needs a date (2026-10-14) and a number.'; return; }
        Object.assign(S.steps, p); persist('jd/steps'); closeSheet(sh); rerender(); toast(`Imported steps for ${k.length} day${k.length > 1 ? 's' : ''}`);
      };
    },
  });
}


// ---------- exercise picker ----------
// One-arm/one-leg lifts, and any lift you last logged one side at a time, are added as Left and Right (Job, 2 Nov: re-adding Single-Arm Tricep lost its L/R)
const ONE_SIDE = /\b(single|one)[- ]?(arm|leg)\b|unilateral|bulgarian|split squat|concentration curl/i;
function lastSided(name) {
  const h = ix().hist, end = n => { const x = h[n] || []; return x.length ? x[x.length - 1].date : ''; };
  if (A && (A.orig || []).includes(name + ' (L)')) return true;
  const l = end(name + ' (L)'), p = end(name); if (l || p) return !!l && l >= p;
  return ONE_SIDE.test(name); // never logged: one-arm and one-leg lifts start as Left and Right
}
// Left out of the add list (Job, 2 Nov): a one-side lift is the normal lift split into Left and Right (⋯ menu). Logged history keeps its names.
// fuzzy:start (pure, checked by tests/fuzzy_check.js)
// Typo-friendly search (Job, 5 Nov): "chest pic dkecasdl" still finds Chest Fly (pec dec). Each search word counts if it is
// within a letter or two of a word in the text (or the start of one); junk words are ignored. 0 = no match, higher = better.
function editDist(a, b) {
  if (Math.abs(a.length - b.length) > 2) return 9;
  let p = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) { const c = [i]; for (let j = 1; j <= b.length; j++) c[j] = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); p = c; }
  return p[b.length];
}
const fzWords = t => String(t).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().split(' ').filter(Boolean);
function fuzzy(text, q, all) {
  const tw = fzWords(text), qw = fzWords(q).filter(w => w.length > 1); if (!qw.length || !tw.length) return 0;
  let hit = 0, pts = 0;
  for (const w of qw) {
    const ok = w.length <= 2 ? 0 : w.length <= 5 ? 1 : 2; let best = 9;
    for (const t of tw) { best = Math.min(best, editDist(w, t), t.length > w.length ? editDist(w, t.slice(0, w.length)) + 1 : 9); if (!best) break; } // a word start costs one more: "pic" isn't "pre(acher)"
    if (best <= ok) { hit++; pts += 3 - best; }
  }
  return hit && (all ? hit === qw.length : hit * 2 >= qw.length) ? pts : 0;
}
// Best match among names for a typed name, or null. all = every typed word must match (for "Did you mean" prompts).
function fzBest(q, names, text = n => n, all = true) {
  let best = null, top = 0; for (const n of names) { const v = fuzzy(text(n), q, all); if (v > top) { top = v; best = n; } } return best;
}
// Email typos at sign-up: "gmial.com" → "gmail.com". Returns the fixed address, or null when it looks right.
const MAIL = ['gmail.com', 'yahoo.com', 'hotmail.com', 'outlook.com', 'icloud.com', 'live.com', 'ymail.com', 'me.com'];
function mailFix(em) {
  const m = /^([^@\s]+)@([^@\s]+)$/.exec(String(em).trim().toLowerCase()); if (!m || MAIL.includes(m[2])) return null;
  const d = MAIL.find(x => editDist(m[2], x) <= (m[2].length > 8 ? 2 : 1)); return d ? m[1] + '@' + d : null;
}
// fuzzy:end
const NICK = { 'Chest Fly': ['pec dec', 'pec deck', 'butterfly', 'machine fly'], 'Pec Deck': ['pec dec', 'butterfly'], 'Incline Press': ['incline machine', 'smith incline'], 'Lat Pulldown': ['pulldown', 'lats'], 'Wide-Grip Row': ['seated row', 'cable row'], 'Close-Grip Row': ['seated row', 'v-bar row', 'cable row'], 'Shoulder Press': ['ohp', 'military press'], 'Overhead Press': ['ohp', 'military press'], 'Lateral Raise': ['side raise', 'laterals', 'side delts'], 'Rear Delt Fly': ['reverse fly', 'rear delts', 'reverse pec deck'], 'Tricep Pushdown': ['pushdown', 'cable pushdown'], 'Overhead Tricep Extension': ['overhead tricep', 'french press'], 'Skull Crusher': ['lying tricep extension'], 'Leg Curl': ['hamstring curl', 'ham curl'], 'Leg Extension': ['quad extension'], 'Stiff-Leg Deadlift': ['sldl', 'stiff leg'], 'Romanian Deadlift': ['rdl'], 'Dumbbell RDL': ['rdl', 'db rdl'], 'Adductor': ['inner thigh', 'hip adduction'], 'Abductor': ['outer thigh', 'hip abduction'], 'Calf Raise': ['calves'], 'Bench Press': ['bench', 'flat bench'], 'Dumbbell Bench Press': ['db bench'], 'Pull-Up': ['pullup', 'pull up'], 'Chin-Up': ['chinup', 'chin up'], 'Back Squat': ['squat'], 'Hip Thrust': ['glute thrust'], "Farmer's Carry": ['farmers walk'],
  'Meadows Row': ['landmine row'], 'Seal Row': ['prone row'], 'High Row': ['iso row', 'hammer strength row'], 'Y-Raise': ['incline y raise'], 'Lu Raise': ['lu xiaojun raise'], 'Push Press': ['ohp push press'],
  'JM Press': ['jm'], 'Tate Press': ['elbows out extension'], 'Glute-Ham Raise': ['ghr', 'ghd'], 'Single-Leg RDL': ['sl rdl', 'single leg deadlift'], 'Kettlebell Swing': ['kb swing', 'russian swing'], 'Turkish Get-Up': ['tgu', 'get up'],
  'Belt Squat': ['hip belt squat'], 'Sumo Goblet Squat': ['plie squat', 'sumo squat'], 'Tibialis Raise': ['tib raise', 'shin raise'], 'Dead Hang': ['bar hang'], 'Cable Pull-Through': ['pull through'], 'Reverse Hyper': ['reverse hyperextension'],
  'Kas Glute Bridge': ['kas bridge'], 'B-Stance Hip Thrust': ['b stance', 'kickstand hip thrust'], 'Power Clean': ['clean'], 'Clean and Press': ['clean & press'], 'Lying Leg Raise': ['leg raise'], 'Side Plank': ['oblique plank'] };
// Same lift as another one with its equipment or attachment switched (library tidy, 11 Dec): hidden from the picker, old logs keep the name
const PICK_HIDE = new Set(['Single-Arm Pulldown', 'Single-Arm Tricep', 'Tricep Bar', 'Pec Deck', 'Dumbbell Lateral Raise', 'Machine Lateral Raise', 'Rope Pushdown', 'Smith Squat', 'Smith Bench Press', 'Reverse Pec Deck', 'Standing Calf Raise']);
// Exercise picker (Job, 8 Nov, from a reference he liked): Cancel / Add exercise / Create, search, Equipment and Muscle
// buttons that open a grid of tiles, and rows with a small body map of the main muscle (no exercise pictures).
const PK_UPPER = ['Chest', 'Back', 'Traps', 'Lower back', 'Shoulders', 'Biceps', 'Triceps', 'Forearms', 'Abs'], PK_LOWER = ['Quads', 'Hamstrings', 'Glutes', 'Adductors', 'Calves'];
const PK_MUS = { Chest: ['f', 'chest'], Shoulders: ['f', 'deltoids'], Biceps: ['f', 'biceps'], Forearms: ['f', 'forearm'], Abs: ['f', 'abs', 'obliques'], Quads: ['f', 'quadriceps'], Adductors: ['f', 'adductors'], Back: ['b', 'upper-back'], Traps: ['b', 'trapezius'], 'Lower back': ['b', 'lower-back'], 'Full body': ['f', 'chest', 'deltoids', 'abs', 'quadriceps', 'biceps'], Triceps: ['b', 'triceps'], Hamstrings: ['b', 'hamstring'], Glutes: ['b', 'gluteal'], Calves: ['b', 'calves'] };
const PK_EQ = { barbell: 'Barbell', dumbbell: 'Dumbbell', machine: 'Machine', cable: 'Cable', smith: 'Smith machine', ez: 'EZ curl bar', trap: 'Trap bar', kettlebell: 'Kettlebell', band: 'Band', bodyweight: 'Bodyweight' };
// Picker equipment filter (Job, 24 Nov): any lift that can be done on it, not only lifts that start on it. Machine covers pin and plate-loaded.
const eqCan = (n, q) => { const o = eqOptions(n); return o.includes(q) || (q === 'machine' && o.includes('plate')); };
// Equipment icons (Job, 8 Nov): Hugeicons (MIT) and Tabler's barbell (MIT), not hand-drawn
const PK_EQI = { kettlebell: ['0 0 24 24', '<path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 7.5a3 3 0 0 1 6 0M8.4 7.5h7.2l1.9 3.3A6.2 6.2 0 1 1 6.5 10.8z"/>'], band: ['0 0 24 24', '<path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3 12c0-2.8 2-4.5 4.5-4.5h9C19 7.5 21 9.2 21 12s-2 4.5-4.5 4.5h-9C5 16.5 3 14.8 3 12zM6.5 10.5v3M17.5 10.5v3"/>'], barbell: ['0 0 24 24', '<path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M2 12h1m3-4H4a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2m0-9v10a1 1 0 0 0 1 1h1a1 1 0 0 0 1-1V7a1 1 0 0 0-1-1H7a1 1 0 0 0-1 1m3 5h6m0-5v10a1 1 0 0 0 1 1h1a1 1 0 0 0 1-1V7a1 1 0 0 0-1-1h-1a1 1 0 0 0-1 1m3 1h2a1 1 0 0 1 1 1v6a1 1 0 0 1-1 1h-2m4-4h-1"/>'], ez: ['0 0 24 24', '<path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M4.5 7.5v9a1 1 0 0 1-1 1h-.5a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1h.5a1 1 0 0 1 1 1m0 1.5h1v6h-1m15-7.5v9a1 1 0 0 0 1 1h.5a1 1 0 0 0 1-1v-9a1 1 0 0 0-1-1h-.5a1 1 0 0 0-1 1m0 1.5h-1v6h1M5.5 12h2l1.5-2.5l1.5 2.5h3l1.5 2.5l1.5-2.5h2"/>'], trap: ['0 0 24 24', '<path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M4.5 7.5v9a1 1 0 0 1-1 1h-.5a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1h.5a1 1 0 0 1 1 1m0 1.5h1v6h-1m15-7.5v9a1 1 0 0 0 1 1h.5a1 1 0 0 0 1-1v-9a1 1 0 0 0-1-1h-.5a1 1 0 0 0-1 1m0 1.5h-1v6h1M5.5 12h1.5l3-5h4l3 5h1.5M7 12l3 5h4l3-5m-7-2.5v5m4-5v5"/>'], dumbbell: ['0 0 24 24', '<g fill="none" stroke="currentColor" stroke-width="1.5"><path stroke-linecap="round" stroke-linejoin="round" d="M7.734 13.732s.906-1.222 1.5-1.5c1.795-.84 2.16-1.206 3-3.001c.279-.595 1.5-1.5 1.5-1.5m-3.5 8.502s1.222-.906 1.5-1.5c.84-1.796 1.206-2.16 3-3.001c.595-.279 1.5-1.5 1.5-1.5"/><path d="M14.431 2.892a1.3 1.3 0 0 1 1.839-.003l4.811 4.798a1.3 1.3 0 0 1 .003 1.84l-1.528 1.533a1.3 1.3 0 0 1-1.839.003l-4.812-4.798a1.3 1.3 0 0 1-.002-1.839zM4.414 12.902a1.3 1.3 0 0 1 1.838-.003l4.812 4.798a1.3 1.3 0 0 1 .003 1.84L9.538 21.07a1.3 1.3 0 0 1-1.838.003l-4.812-4.798a1.3 1.3 0 0 1-.003-1.839z"/><path stroke-linecap="round" stroke-linejoin="round" d="M17.938 3.453c1.882-2.468 5.202.387 2.605 2.576M3.378 17.977c-2.38 1.992.62 5.182 2.69 2.489"/></g>'], machine: ['0 0 24 24', '<g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5"><path d="M13.91 8.368c.302.233.364.621.49 1.398l.457 2.849c.163 1.008.244 1.512-.076 1.84c-.756.774-4.9.678-5.562 0c-.32-.328-.239-.832-.077-1.84L9.6 9.766c.125-.777.188-1.165.49-1.398c.62-.478 3.167-.503 3.82 0M7.5 19c.042-.127.063-.19.086-.246a2 2 0 0 1 1.735-1.25c.06-.004.127-.004.26-.004h4.838c.133 0 .2 0 .26.004a2 2 0 0 1 1.735 1.25c.023.056.044.12.086.246M12 17.5V22m0 0h7m-7 0H5"/><path d="M21 14v-3.597c0-.695 0-1.042-.113-1.363c-.113-.322-.33-.593-.764-1.136l-1.922-2.403c-.59-.737-.885-1.106-1.296-1.304C16.495 4 16.022 4 15.077 4H8.923c-.944 0-1.416 0-1.827.197c-.41.198-.706.567-1.296 1.304L3.877 7.904c-.434.543-.652.814-.764 1.136C3 9.36 3 9.708 3 10.403V14m0-2h3m15 0h-3m-6-4V2"/></g>'], cable: ['0 0 24 24', '<g fill="none" stroke="currentColor" stroke-linejoin="round" stroke-width="1.5"><path stroke-linecap="round" d="M3 3h18"/><circle cx="15.5" cy="10.5" r="3.5" stroke-linecap="round"/><circle cx="8.5" cy="17.5" r="3.5" stroke-linecap="round"/><path stroke-linecap="round" d="M5 17.5V3m7 14.5v-7M15.5 7V3M19 17v-6.5"/><path d="M19 17c-.714 0-1.097.2-1.383.896c-.373.908-.826 2.254-.511 2.807c.168.297.554.297 1.325.297h1.137c.772 0 1.158 0 1.326-.297c.315-.553-.138-1.9-.51-2.807C20.11 17.232 19.741 17 19 17Z"/></g>'], smith: ['0 0 24 24', '<path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M18 3v5M6 3v5m14.5-4v1.5m0 0V7m0-1.5H22M3.5 4v1.5m0 0V7m0-1.5H2m16 0H6M7.277 19h9.447c1.237 0 1.856 0 2.112-.303c.58-.686-.532-1.594-.938-2.051c-.457-.516-.792-.646-1.468-.646H7.57c-.676 0-1.01.13-1.468.646c-.406.457-1.518 1.365-.938 2.051C5.42 19 6.04 19 7.277 19M9 8v8m6-8v8m1 3v2m-8-2v2"/>'], bodyweight: ['0 0 24 24', '<g fill="none" stroke="currentColor" stroke-width="1.5"><path d="M13 4.5a1.5 1.5 0 1 1-3 0a1.5 1.5 0 0 1 3 0Z"/><path stroke-linecap="round" stroke-linejoin="round" d="m10.948 21l1.13-3.41c.404-1.215.606-1.823.304-2.244c-.301-.42-.94-.42-2.215-.42H8.933m0 0H7.925c-.948 0-1.423 0-1.725-.373c-.302-.374-.216-.793-.043-1.633c.29-1.406.872-3.153 1.935-4.341c.294-.328.44-.492.763-.56s.581.05 1.097.286l1.862.85l.783.358c.92.42 1.38.63 1.865.608s.924-.275 1.802-.779L18 8.345m-9.067 6.58c.241-1.315 1.155-4.312 2.88-5.77"/></g>'] };
const pkEqIcon = k => PK_EQI[k] ? `<svg viewBox="${PK_EQI[k][0]}" aria-hidden="true">${PK_EQI[k][1]}</svg>` : '<span class="pk-ini">…</span>';
function pkBody(m) {
  if (!BODY) return ''; // blank circle for the moment the body map is still loading, never a letter
  const g = PK_MUS[m] || ['f']; // Other / own muscle: the whole body, nothing lit
  const side = g[0], parts = side === 'f' ? BODY.f : BODY.b, lit = g.slice(1);
  const y0 = PK_LOWER.includes(m) ? (m === 'Calves' ? 820 : 560) : 150; // zoom to the half that has the muscle
  return `<svg viewBox="${side === 'f' ? 0 : 724} ${y0} 724 640" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><path class="bm-o" d="${side === 'f' ? BODY.of : BODY.ob}"/>${parts.map(x => ['l', 'r'].map(sd => x[sd].map(d => `<path class="${lit.includes(x.s) ? 'bm-p' : 'bm-n'}" d="${d}"/>`).join('')).join('')).join('')}</svg>`;
}
const pkRow = (e, sub, extra = '') => `<button class="li pk-row" data-pick="${esc(e.name)}"><span class="pk-av">${pkBody(e.muscle)}</span><div class="grow"><div class="t">${esc(e.name)}</div><div class="s">${esc(sub)}</div></div>${extra}</button>`;
// Pre-made splits only (Job, 8 Nov): adding to "Anterior" first shows the muscle groups its preset trains, with a toggle
// for every exercise. Splits you made yourself (any name that isn't a preset's) always show everything.
function presetMuscles(name) {
  for (const t of Object.values(TEMPLATES)) for (const [n, ex] of t.s) if (n === name) return new Set(ex.map(x => exInfo(x).muscle));
  return null;
}
// Equipment and attachment words in a search ("smith incline", "rope pushdown") pick that version (Job, 24 Nov).
const PK_SEQ = [[/\bsmith\b(?: machine\b)?/, 'smith'], [/\bez[ -]?(curl )?(bar)?\b/, 'ez'], [/\b(trap|hex) bar\b/, 'trap'], [/\bplate[ -]?loaded\b/, 'plate'], [/\bcables?\b/, 'cable'], [/\bdumbbells?\b|\bdbs?\b/, 'dumbbell'], [/\bbarbell\b|\bbb\b/, 'barbell'], [/\b(pin[ -]?loaded )?machine\b/, 'machine'], [/\bbody ?weight\b/, 'bodyweight']];
const PK_SATT = [[/\bropes?\b/, 'rope'], [/\bv[ -]?bar\b/, 'vbar'], [/\bv[ -]?handle\b/, 'vhandle'], [/\bcuffs?\b|\bankle strap\b/, 'cuff'], [/\bstraight bar\b/, 'bar'], [/\bsingle[ -]?(arm|handle)\b|\bone[ -]?arm\b/, 'single']];
function pkParse(q) {
  let t = ' ' + q.toLowerCase() + ' ', eq = null, att = null;
  for (const [re, k] of PK_SEQ) if (!eq && re.test(t)) { eq = k; t = t.replace(re, ' '); }
  for (const [re, k] of PK_SATT) if (!att && re.test(t)) { att = k; t = t.replace(re, ' '); }
  t = t.replace(/\s+/g, ' ').trim();
  return (eq || att) && t.length >= 3 ? { eq, att, q: t } : null;
}
// The picker's last pick of filters, kept on this phone only
const pkFLoad = () => { try { return JSON.parse(localStorage.getItem('jd-pkf') || '{}') || {}; } catch (e) { return {}; } };
const pkFSave = (ef, mf) => { try { localStorage.setItem('jd-pkf', JSON.stringify({ ef, mf })); } catch (e) {} };
// "Last 40 kg × 10": the newest session of the lift on any equipment
function pkLastMap() {
  const m = {}, h = ix().hist;
  for (const k of Object.keys(h)) { const l = liftName(k), x = h[k][h[k].length - 1]; if (x && x.top && (!m[l] || x.date > m[l].date)) m[l] = x; }
  return m;
}
const pkLastTxt = x => !x || !x.top ? '' : 'Last ' + (x.top.w ? `${dw(x.top.w)} ${U()} × ${x.top.r}` : `${x.top.r} reps`);
function pickExercise(onPick, opts = {}) {
  const f0 = pkFLoad(); let q = '', mf = MUSCLES.includes(f0.mf) ? f0.mf : null, ef = PK_EQ[f0.ef] ? f0.ef : null; const lastM = pkLastMap(); const pm = opts.split ? presetMuscles(opts.split) : null; let scoped = false; // scoped: the arrow hid everything outside the split
  howtoFor('Bench Press'); // loads the body map
  const recent = []; for (const w of ix().ws.slice().reverse()) for (const e of w.ex) { const b = liftName(e.name); if (!recent.includes(b)) recent.push(b); }
  const all = () => { const names = new Set([...LIB.map(e => e.name).filter(n => !PICK_HIDE.has(n)), ...(S.customEx || []).map(e => e.name)]); return [...names].map(exInfo); };
  const score0 = (n, q) => { n = n.toLowerCase(); q = q.toLowerCase().trim(); if (!q) return 1; if (n.includes(q)) return 100 - n.indexOf(q); let i = 0; for (const c of n) if (c === q[i]) i++; return i === q.length ? 10 : 0; };
  // Nicknames and muscle names find lifts too (Job, 4 Nov): "pec dec" finds Chest Fly, "chest" lists chest lifts.
  const exact0 = e => Math.max(score0(e.name, q), ...(NICK[e.name] || []).map(a => score0(a, q) - 5), q.trim().length > 2 && e.muscle.toLowerCase().startsWith(q.trim().toLowerCase()) ? 5 : 0);
  // typos: below every real match, so "pec" still lists exact hits first
  const score = e => exact0(e) || Math.min(9, fuzzy([e.name, ...(NICK[e.name] || []), e.muscle].join(' '), q)) / 10;
  // the version a tap adds: the filter's equipment, or the equipment/attachment named in the search
  const pkName = n0 => { let n = n0; const e = (sp && sp.eq) || ef; if (e && e !== exInfo(n).equip && eqOptions(n).includes(e)) n = withEq(n, e);
    if (sp && sp.att && attOpts(n).includes(sp.att)) n = withAtt(n, sp.att); return n; };
  // last time: that exact version when the search or filter picked one, else the lift on any equipment
  const lastOf = n => { if (!(sp && (sp.eq || sp.att)) && !ef) return lastM[n]; const h = ix().hist[pkName(n)]; return h && h.length ? h[h.length - 1] : null; };
  let sp = null; // parsed search: { eq, att, q } when it named equipment
  const list = () => {
    sp = pkParse(q);
    if (sp) { const q0 = q; q = sp.q;
      const l2 = all().filter(e => (!mf || e.muscle === mf) && (!ef || eqCan(e.name, ef)) && (!sp.eq || eqCan(e.name, sp.eq)) && (!sp.att || attOpts(e.name, sp.eq || e.equip).includes(sp.att)) && (!scoped || pm.has(e.muscle))).map(e => ({ e, s: exact0(e) })).filter(x => x.s > 0);
      q = q0; if (l2.length) { l2.sort((a, b) => b.s - a.s || (recent.indexOf(a.e.name) + 1 || 999) - (recent.indexOf(b.e.name) + 1 || 999) || a.e.name.localeCompare(b.e.name)); return l2.map(x => x.e); }
      sp = null; }
    let l = all().filter(e => (!mf || e.muscle === mf) && (!ef || eqCan(e.name, ef)) && (!scoped || pm.has(e.muscle))).map(e => ({ e, s: score(e) })).filter(x => x.s > 0);
    l.sort((a, b) => (pm ? pm.has(b.e.muscle) - pm.has(a.e.muscle) : 0) || b.s - a.s || (recent.indexOf(a.e.name) + 1 || 999) - (recent.indexOf(b.e.name) + 1 || 999) || a.e.name.localeCompare(b.e.name));
    return l.map(x => x.e);
  };
  const rows = () => {
    const l = list(); const exact = l.some(e => e.name.toLowerCase() === q.trim().toLowerCase());
    const info = e => `<span class="pk-info" role="button" tabindex="0" data-info="${esc(e.name)}" aria-label="About ${esc(e.name)}">i</span>`;
    const row = (e, extra = '') => pkRow(e, e.muscle + extra + (lastOf(e.name) ? ' · ' + pkLastTxt(lastOf(e.name)) : ''), info(e));
    if (!q.trim() && !mf && !ef) {
      const az = (a, b) => a.name.localeCompare(b.name), all2 = all().filter(e => !scoped || pm.has(e.muscle)), rec = recent.slice(0, 6).map(n => all2.find(e => e.name === n)).filter(Boolean);
      const head = (rec.length ? `<div class="grp">Recent</div>` + rec.map(e => row(e)).join('') : '');
      if (!pm) return head + `<div class="grp">All exercises <span>${all2.length}</span></div>` + all2.sort(az).map(e => row(e)).join('');
      // the split's exercises first, everything else below; the arrow by the title hides everything else (Job, 8 Nov)
      const mine = all2.filter(e => pm.has(e.muscle)).sort(az), rest = all2.filter(e => !pm.has(e.muscle)).sort(az);
      return head + `<button class="grp pk-sec" data-only aria-expanded="${!scoped}">${esc(opts.split)} exercises <span>${mine.length}</span><svg class="pk-chev${scoped ? ' shut' : ''}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"/></svg></button>` + mine.map(e => row(e)).join('')
        + (scoped ? `<button class="pk-more" data-only>Show every other exercise</button>` : `<div class="grp">Everything else <span>${rest.length}</span></div>` + rest.map(e => row(e)).join(''));
    }
    const create = q.trim() && !exact ? `<button class="li pk-row" data-pick-new="1"><span class="pk-av pk-plus">${I.plus}</span><div class="grow"><div class="t">Create “${esc(q.trim())}”</div><div class="s">Your own exercise${mf ? ' · ' + esc(mf) : ''}</div></div></button>` : '';
    const typo = l.length && !l.some(e => exact0(e) > 0); // only typo matches: suggest them first, Create last
    return (typo ? '<div class="grp">Did you mean</div>' : sp ? '' : create) + (l.length ? '' : '<div class="empty">No exercises match. Try another filter.</div>') +
      l.slice(0, typo ? 5 : 120).map(e => row(e, ' · ' + (sp ? eqLine(pkName(e.name)) : ef ? PK_EQ[ef] : PK_EQ[e.equip] || eqTxt(e.equip) || e.equip) + (recent.includes(e.name) && !lastOf(e.name) ? ' · used before' : '') + (!opts.title && lastSided(e.name) ? ' · left and right' : ''))).join('') + (typo || sp ? create : '');
  };
  const sh = openSheet(`<div class="stack pk"><div class="pk-top"><button class="pk-pill" id="pk-x">Cancel</button><b>${esc(opts.title || 'Add exercise')}</b><button class="pk-pill" id="pk-new">Create</button></div>
    <label class="pk-search"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg><input id="pk-q" placeholder="Search exercises" autocomplete="off"></label>
    <div class="pk-f"><button class="pk-fb" id="pk-fe">All equipment</button><button class="pk-fb" id="pk-fm">All muscles</button></div>

    <label class="g2 row cap"><input type="checkbox" id="pk-side" style="accent-color:var(--accent)"> Log left and right sides separately</label>
    <div class="list" id="pk-list">${rows()}</div></div>`, {
    label: 'Exercise picker',
    mount: b => {
      const L = b.querySelector('#pk-list'), redraw = () => { L.innerHTML = rows(); b.querySelector('#pk-fe').textContent = ef ? PK_EQ[ef] : 'All equipment'; b.querySelector('#pk-fm').textContent = mf || 'All muscles'; b.querySelector('#pk-fe').classList.toggle('on', !!ef); b.querySelector('#pk-fm').classList.toggle('on', !!mf); };
      if (ef || mf) redraw(); // filters kept from last time
      if (!BODY) { const t = setInterval(() => { if (BODY) { clearInterval(t); redraw(); } }, 300); setTimeout(() => clearInterval(t), 10000); } // ponytail: poll until the body map loads, it arrives once per session
      const created = n => { const sides = b.querySelector('#pk-side').checked; closeSheet(sh); if (sides) { onPick(n + ' (L)'); onPick(n + ' (R)'); } else onPick(n); };
      b.querySelector('#pk-q').oninput = ev => { q = ev.target.value; redraw(); };
      b.querySelector('#pk-x').onclick = () => closeSheet(sh);
      b.querySelector('#pk-new').onclick = () => openExForm(q.trim().replace(/\s+/g, ' '), { muscle: mf, onSave: created });
      // Equipment / Muscle: a grid of tiles in its own sheet, Clear filters and Show N results at the bottom
      const filt = kind => {
        const isEq = kind === 'eq', keys = isEq ? Object.keys(PK_EQ) : [...PK_UPPER, ...PK_LOWER, 'Full body', 'Other'];
        let pick = isEq ? ef : mf;
        const count = v => all().filter(e => (!scoped || pm.has(e.muscle)) && (isEq ? (!v || eqCan(e.name, v)) && (!mf || e.muscle === mf) : (!v || e.muscle === v) && (!ef || eqCan(e.name, ef)))).length;
        const tile = k => `<button class="pk-tile${pick === k ? ' on' : ''}" data-k="${esc(k)}"><span class="pk-av">${isEq ? pkEqIcon(k) : k === 'Other' ? '<span class="pk-ini">…</span>' : pkBody(k)}</span><span>${esc(isEq ? PK_EQ[k] : k)}</span></button>`;
        const grid = ks => `<div class="pk-grid">${ks.map(tile).join('')}</div>`;
        const fs = openSheet(`<div class="stack"><h2 class="pk-ft">${isEq ? 'Equipment' : 'Muscle group'}</h2>
          ${isEq ? grid(keys) : `<div class="grp">Upper body</div>${grid(PK_UPPER)}<div class="grp">Lower body</div>${grid(PK_LOWER)}<div class="grp">Whole body</div>${grid(['Full body', 'Other'])}`}
          <div class="sheet-foot grid2"><button class="btn block" id="pf-clear">Clear filters</button><button class="btn primary block" id="pf-go">Show ${count(pick)} results</button></div></div>`, { label: isEq ? 'Equipment' : 'Muscle group', over: true, mount: fb => {
          fb.querySelectorAll('.pk-tile').forEach(t => t.onclick = () => { pick = pick === t.dataset.k ? null : t.dataset.k; fb.querySelectorAll('.pk-tile').forEach(x => x.classList.toggle('on', x.dataset.k === pick)); fb.querySelector('#pf-go').textContent = `Show ${count(pick)} results`; });
          fb.querySelector('#pf-clear').onclick = () => { ef = null; mf = null; pkFSave(ef, mf); closeSheet(fs); redraw(); };
          fb.querySelector('#pf-go').onclick = () => { if (isEq) ef = pick; else mf = pick; pkFSave(ef, mf); closeSheet(fs); redraw(); };
        } });
      };
      b.querySelector('#pk-fe').onclick = () => filt('eq');
      b.querySelector('#pk-fm').onclick = () => filt('mus');
      L.onclick = ev => {
        if (ev.target.closest('[data-only]')) { scoped = !scoped; redraw(); return; }
        const inf = ev.target.closest('[data-info]');
        if (inf) { ev.stopPropagation(); const nm = inf.dataset.info, h = howtoHTML(nm, true); openSheet(`<div class="stack"><h2>${esc(nm)}</h2><div class="cap">${esc(exInfo(nm).muscle)} · ${esc(PK_EQ[exInfo(nm).equip] || exInfo(nm).equip)}</div>${h || '<div class="empty">No how-to for this one yet.</div>'}</div>`, { label: nm, over: true }); return; }
        const p = ev.target.closest('[data-pick]'), nw = ev.target.closest('[data-pick-new]');
        if (nw) { openExForm(q.trim().replace(/\s+/g, ' '), { muscle: mf, onSave: created }); return; }
        if (!p) return;
        const name = pkName(p.dataset.pick), sides = b.querySelector('#pk-side').checked || (!opts.title && lastSided(name));
        closeSheet(sh);
        if (sides) { onPick(name + ' (L)'); onPick(name + ' (R)'); } else onPick(name);
      };
    },
  });
}

// Create a custom exercise, or change its muscle group and equipment. Built-in lifts only swap between equipment that fits them.
// Guess the muscle and equipment from a typed name (Job, 24 Nov: smarter create-your-own). Only fills what the person hasn't picked.
const GUESS_MU = [[/shrug|carry/, 'Traps'], [/back ext|good morning|superman|bird dog|hyperext/, 'Lower back'], [/burpee|swing|thruster|clean|get.?up|man maker|snatch/, 'Full body'], [/adduct/, 'Adductors'], [/abduct|glute|hip thrust|bridge/, 'Glutes'], [/calf|calves/, 'Calves'], [/leg curl|hamstring|rdl|sldl|stiff|romanian|good morning|nordic/, 'Hamstrings'],
  [/squat|leg press|leg extension|lunge|split squat|quad|hack|step.?up/, 'Quads'], [/crunch|plank|sit.?up|leg raise|ab\b|abs\b|core|oblique/, 'Abs'], [/wrist|forearm|grip/, 'Forearms'],
  [/tricep|pushdown|push.?down|skull|kickback|dip|close.?grip bench/, 'Triceps'], [/curl/, 'Biceps'], [/bench|chest|fly|pec|push.?up|crossover|incline|decline/, 'Chest'],
  [/row|pulldown|pull.?down|pull.?up|chin|lat\b|lats|pullover|back ext/, 'Back'], [/shoulder|lateral|delt|overhead|ohp|military|raise|shrug|face pull|upright/, 'Shoulders'], [/deadlift/, 'Hamstrings'], [/press/, 'Chest']];
const GUESS_EQ = [[/smith/, 'smith'], [/ez\b|ez.?bar|ez.?curl/, 'ez'], [/trap bar|hex bar/, 'trap'], [/cable|rope/, 'cable'], [/dumbbell|\bdb\b/, 'dumbbell'], [/kettlebell|\bkb\b/, 'kettlebell'],
  [/band/, 'band'], [/plate.?loaded|hammer strength/, 'plate'], [/machine|pec dec|pec deck/, 'machine'], [/barbell|\bbb\b/, 'barbell'], [/push.?up|pull.?up|chin.?up|\bdip|plank|bodyweight/, 'bodyweight']];
const guessIn = (list, n) => { const t = n.toLowerCase(); const g = list.find(([re]) => re.test(t)); return g ? g[1] : null; };
// Words that only say which equipment, so "smith incline press" still finds Incline Press.
const EQ_WORDS = /\b(smith|machine|cable|dumbbells?|db|barbell|bb|ez|ez.?bar|trap bar|plate.?loaded|kettlebell|kb|band|seated|standing|rope|cuff|v.?bar|straight bar|single.?arm|one.?arm)\b/gi;
function exDupe(n) {
  const q = n.replace(EQ_WORDS, ' ').replace(/\s+/g, ' ').trim(); if (q.length < 3) return null;
  const names = [...LIB.map(e => e.name).filter(x => !PICK_HIDE.has(x)), ...(S.customEx || []).map(e => e.name)];
  const exact = names.find(x => x.toLowerCase() === n.toLowerCase().trim()); if (exact) return { name: exact, eq: null };
  const nick = names.find(x => (NICK[x] || []).some(a => a.toLowerCase() === q.toLowerCase())) || names.find(x => x.toLowerCase() === q.toLowerCase());
  // Both ways round, so "Cable Y Raise" isn't taken for Lateral Raise: every word of the match must be in the typed name too.
  const strip = x => x.replace(/[-()]/g, ' ').replace(EQ_WORDS, ' ').replace(/\s+/g, ' ').trim();
  const flat = x => x.toLowerCase().replace(/[^a-z]/g, '').replace(/s$/, ''), joined = names.find(x => flat(strip(x)) === flat(q));
  const g = nick || joined || fzBest(q, names.filter(x => fuzzy(q.replace(/-/g, ' '), strip(x), true)), x => [x, ...(NICK[x] || [])].join(' '));
  if (!g) return null; const q2 = guessIn(GUESS_EQ, n); return { name: g, eq: q2 && q2 !== exInfo(g).equip && eqOptions(g).includes(q2) ? q2 : null };
}
const MU_GROUPS = [['Upper body', ['Chest', 'Back', 'Traps', 'Shoulders', 'Biceps', 'Triceps', 'Forearms']], ['Legs', ['Quads', 'Hamstrings', 'Glutes', 'Adductors', 'Calves']], ['Core', ['Abs', 'Lower back']], ['Whole body', ['Full body']]];
function openExForm(name, o = {}) {
  const cur = name ? exInfo(name) : null, known = name && (LIB.some(e => e.name === name) || (S.customEx || []).some(e => e.name === name));
  const lib = !!(name && libEx(name));
  let mu = lib ? cur.muscle : o.muscle || (known ? cur.muscle : null), eq = known ? cur.equip : null, muSet = !!mu, eqSet = !!eq;
  const eqList = lib ? eqOptions(name) : ['machine', 'plate', 'cable', 'dumbbell', 'barbell', 'ez', 'smith', 'trap', 'bodyweight', 'kettlebell', 'band', 'other'];
  const eqLbl = q => q === 'other' ? 'Other' : eqTxt(q) || q;
  const muChips = MU_GROUPS.map(([g, ms]) => `<div class="ef-g"><span class="cap">${g}</span><div class="chips wrap">${ms.map(m => `<button class="chip ${mu === m ? 'on' : ''}" data-m="${m}">${m}</button>`).join('')}</div></div>`).join('');
  const sh = openSheet(`<div class="stack ef"><h2 class="exm-h">${known ? esc(name) : 'New exercise'}</h2>
    ${known ? '' : `<div class="field"><label for="ef-n">Name</label><input class="input" id="ef-n" maxlength="40" value="${esc(o.preset || name || '')}" placeholder="e.g. Cable Y Raise" autocomplete="off"></div><div id="ef-dupe"></div>`}
    ${lib ? `<div class="field"><span class="lbl">Muscle group</span><div class="chips wrap"><span class="chip on" aria-disabled="true">${esc(mu)}</span></div><p class="cap m0">Built-in lifts keep their muscle group.</p></div>`
      : `<div class="field"><span class="lbl">What does it work?</span><div id="ef-m" class="ef-mu">${muChips}</div></div>`}
    <div class="field"><span class="lbl">Equipment</span><div class="chips wrap" id="ef-e">${eqList.map(m => `<button class="chip ${eq === m ? 'on' : ''}" data-m="${m}">${esc(eqLbl(m))}</button>`).join('')}</div>${lib && eqList.length === 1 ? `<p class="cap m0">This lift only uses this equipment.</p>` : ''}</div>
    <button class="btn primary block" id="ef-ok">Save</button>
    <button class="btn ghost block" data-a="closeSheet">Cancel</button></div>`, { label: 'Exercise', mount: b => {
    const mark = (id, v) => b.querySelectorAll(id + ' .chip').forEach(x => x.classList.toggle('on', x.dataset.m === v));
    const pick = (id, set) => b.querySelector(id).onclick = ev => { const c = ev.target.closest('[data-m]'); if (!c) return; set(c.dataset.m); mark(id, c.dataset.m); };
    if (!lib) pick('#ef-m', v => { mu = v; muSet = true; }); pick('#ef-e', v => { eq = v; eqSet = true; });
    const nIn = b.querySelector('#ef-n'), dupe = b.querySelector('#ef-dupe');
    const use = d => { closeSheet(sh); const n = d.eq ? withEq(d.name, d.eq) : d.name; if (d.eq) S.profile.eqLast = Object.assign({}, S.profile.eqLast, { [d.name]: d.eq }); persist('jd/meta'); o.onSave ? o.onSave(n) : toast(esc(n) + ' is ready to pick'); };
    const live = () => { const n = nIn.value.trim();
      if (!muSet && !lib) { mu = guessIn(GUESS_MU, n); mark('#ef-m', mu); }
      if (!eqSet) { eq = guessIn(GUESS_EQ, n); mark('#ef-e', eq); }
      const d = n.length >= 3 && !o.typoOk ? exDupe(n) : null;
      dupe.innerHTML = d ? `<div class="ef-dupe"><div class="grow"><b>Already in the list: ${esc(d.name)}${d.eq ? ' on ' + esc(eqTxt(d.eq).toLowerCase().replace(/^smith$/, 'the Smith')) : ''}</b><span class="cap">${esc(exInfo(d.name).muscle)}. ${d.eq ? 'Same lift, its own history for this equipment.' : 'Pick it instead of making a copy.'}</span></div><button class="btn sm primary" id="ef-use">Use it</button></div>` : '';
      const u = dupe.querySelector('#ef-use'); if (u) u.onclick = () => use(d); };
    if (nIn) { nIn.oninput = live; if (nIn.value) live(); setTimeout(() => nIn.focus(), 250); }
    b.querySelector('#ef-ok').onclick = () => {
      const n = known ? name : (nIn.value || '').trim().replace(/\s+/g, ' ').slice(0, 40);
      if (!n) { toast('Give it a name'); return; }
      // A name that's already in the list (Job, 5 Nov and 24 Nov): ask before making a duplicate
      if (!known && !o.typoOk) { const d = exDupe(n); if (d) { closeSheet(sh); return confirmSheet({ title: `Are you making ${d.name}?`, body: 'It’s already in the list, so you can pick it and keep one history.', ok: 'Use ' + d.name, no: 'Make “' + esc(n) + '”', key: false, onOk: () => use(d), onNo: () => openExForm('', { ...o, typoOk: true, preset: n, muscle: mu }) }); } }
      if (!mu) { toast('Pick what it works'); return; }
      S.customEx = (S.customEx || []).filter(e => e.name !== n);
      if (!lib || eq !== libEx(n).equip) S.customEx.push({ name: n, muscle: mu, equip: eq || (lib ? libEx(n).equip : 'other') });
      persist('jd/meta'); invalidate(); closeSheet(sh);
      if (o.onSave) o.onSave(n); else { rerender(); toast(`${esc(n)} · ${esc(mu)}`); }
    };
  } });
}
// Me → My exercises: everything you've logged or made, grouped by muscle, tap to re-group.
function openMyExercises() {
  const names = new Set((S.customEx || []).map(e => e.name)); for (const w of ix().ws) for (const e of w.ex) names.add(baseName(e.name));
  for (const sp of S.splits) for (const e of sp.ex) names.add(baseName(e.name));
  const list = [...names].map(exInfo);
  const other = list.filter(e => e.muscle === 'Other').length;
  const sh = openSheet(`<div class="stack"><div class="row between"><h2 class="m0">My exercises</h2><button class="btn sm" id="me-new">New exercise</button></div>
    ${other ? `<div class="cap">${other} still in “Other”. Tap one to give it a group.</div>` : ''}
    <div class="list">${['Other', ...MUSCLES.filter(m => m !== 'Other')].map(m => { const g = list.filter(e => e.muscle === m).sort((a, b) => a.name.localeCompare(b.name)); return g.length ? `<div class="grp">${esc(m)} <span>${g.length}</span></div>` + g.map(e => `<button class="li" data-ex="${esc(e.name)}"><div class="grow"><div class="t">${esc(e.name)}</div><div class="s">${esc(e.equip)}</div></div>${I.right}</button>`).join('') : ''; }).join('')}</div></div>`, { label: 'My exercises', mount: b => {
    b.querySelector('#me-new').onclick = () => { closeSheet(sh); openExForm('', { onSave: () => { rerender(); openMyExercises(); } }); };
    b.onclick = ev => { const x = ev.target.closest('[data-ex]'); if (!x) return; closeSheet(sh); openExForm(x.dataset.ex, { onSave: () => { rerender(); openMyExercises(); } }); };
  } });
}

// ---------- start sheet ----------
function openStart() {
  if (A) { openWk(); return; }
  const nx = nextSplit();
  const act = S.splits.filter(s => !s.archived).sort((a, b) => (b === nx) - (a === nx));
  const sh = openSheet(`<div class="stack"><h2>Start a workout</h2><div class="list">${act.map(sp => { const l = lastOfSplit(sp); return `<button class="li" data-st="${sp.id}"><span class="tag" style="width:8px;height:36px;border-radius:4px;background:${sp.color};flex:none"></span><div class="grow"><div class="t">${esc(sp.name)} ${sp === nx ? '<span class="pill">Next up</span>' : ''}</div><div class="s">${plural(sp.ex.length, 'exercise')} · ${l ? relDay(l.date) : 'not done yet'}</div></div>${I.right}</button>`; }).join('')}
    <button class="li" data-go="mus"><span style="width:8px;flex:none"></span><div class="grow"><div class="t">Pick muscles</div><div class="s">Tap what you want to train, get a workout</div></div>${I.right}</button>
    <button class="li" data-st=""><span style="width:8px;flex:none"></span><div class="grow"><div class="t">Empty workout</div><div class="s">Pick exercises as you go</div></div>${I.right}</button>
    <button class="li" data-go="checkin"><span style="width:8px;flex:none"></span><div class="grow"><div class="t">Gym check-in</div><div class="s">Count today without logging sets</div></div>${I.right}</button></div>
    <div class="row between"><button class="link" data-go="splits">Edit splits and rotation</button><button class="link" data-go="new">New split</button></div></div>`, {
    label: 'Start workout',
    mount: b => { b.onclick = ev => {
      const g = ev.target.closest('[data-go]'); if (g) { closeSheet(sh); if (g.dataset.go === 'mus') openMusclePick(); else if (g.dataset.go === 'checkin') gymCheckIn(); else if (g.dataset.go === 'new') openNewSplit(); else { NAV.tab = 'splits'; NAV.stack = []; render(); } return; }
      const x = ev.target.closest('[data-st]'); if (!x) return; closeSheet(sh); startWorkout(x.dataset.st || null); }; },
  });
}
// Gym check-in (from Lift Card, Job 7 Dec): counts the day for the week, streak and friends without logging sets.
// A workout with no exercises, so totals, PRs and the rotation skip it on their own.
function gymCheckIn() {
  const T = today();
  if (Object.values(S.workouts).some(w => w.date === T && !w.skipped)) return toast('Today already counts.');
  const now = Date.now(), w = { id: uid(), date: T, splitId: null, splitName: 'Gym check-in', start: now, end: now, note: '', energy: null, checkin: true, ex: [] };
  const gc = GAME_ON && gymOn() && gymCur(); if (gc) w.gym = gc.gym_id;
  S.workouts[w.id] = w; invalidate(); persist(monthPath(T)); rerender(); statSync();
  toast('Checked in. Today counts.', 0, () => { delete S.workouts[w.id]; invalidate(); persist(monthPath(T)); rerender(); statSync(); });
}
function openRotation() {
  let order = S.rotation.slice();
  const html = () => `<div class="stack"><div class="eyebrow">Rotation</div><p class="m0 cap">Today suggests the split after the last one you did, in this order. Saving starts it again from the first split.</p>
    <div class="list dsort" data-sort="rot">${order.map((id, i) => { const sp = splitById(id); return sp ? `<div class="li" data-dragitem><button class="drag-h" data-drag aria-label="Drag to move">${I.grip}</button><span class="tag" style="width:8px;height:28px;border-radius:4px;background:${sp.color};flex:none"></span><div class="grow t">${i + 1}. ${esc(sp.name)}</div><button class="icon-btn" data-ro="rm" data-i="${i}" aria-label="Remove">${I.x}</button></div>` : ''; }).join('') || '<div class="empty">Add splits below.</div>'}</div>
    <div class="chips wrap">${S.splits.filter(s => !s.archived).map(s => `<button class="chip" data-ro="add" data-id="${s.id}">+ ${esc(s.name)}</button>`).join('')}</div>
    <button class="btn primary block" data-ro="save">Save rotation</button></div>`;
  const sh = openSheet(html(), {
    label: 'Rotation',
    mount: b => {
      b.addEventListener('dsort', ev => { const [x] = order.splice(ev.detail.from, 1); order.splice(ev.detail.to, 0, x); b.innerHTML = html(); });
      b.onclick = ev => {
        const x = ev.target.closest('[data-ro]'); if (!x) return; const i = +x.dataset.i;
        if (x.dataset.ro === 'save') { { const last = ix().ws.filter(w => !w.skipped).pop(); S.profile.rotReset = last ? last.id : null; } S.rotation = order; persist('jd/meta'); closeSheet(sh); rerender(); toast('Rotation saved'); return; }
        if (x.dataset.ro === 'add') order.push(x.dataset.id);
        if (x.dataset.ro === 'rm') order.splice(i, 1);
        if (x.dataset.ro === 'up' && i > 0) [order[i - 1], order[i]] = [order[i], order[i - 1]];
        if (x.dataset.ro === 'dn' && i < order.length - 1) [order[i + 1], order[i]] = [order[i], order[i + 1]];
        b.innerHTML = html();
      };
    },
  });
}
// Machine setup notes (seat height, pin, bench angle…) kept per exercise, with older versions.
const setupOf = name => { const l = (S.setup || {})[baseName(name)]; return l && l.length ? l[l.length - 1] : null; };
const setupHTML = name => { const s = setupOf(name); if (!s && ['barbell', 'ez', 'trap', 'dumbbell', 'kettlebell', 'bodyweight'].includes(exInfo(name).equip)) return ''; return `<button class="setup ${s ? '' : 'empty'}" data-a="setup" data-name="${esc(baseName(name))}">${I.wrench}<span>${s ? esc(s.t) : 'Add machine setup notes'}</span></button>`; };
function openSetup(name) {
  const hist = ((S.setup || {})[name] || []).slice().reverse();
  const sh = openSheet(`<div class="stack"><h2>Machine setup notes · ${esc(name)}</h2>
    <textarea class="input" id="su-t" maxlength="160" placeholder="For example: seat 4, pin 7, handles wide, slow on the way down">${hist[0] ? esc(hist[0].t) : ''}</textarea>
    <button class="btn primary block" id="su-s">Save setup notes</button>
    ${hist.length > 1 ? `<div class="cap">Earlier</div><div class="list">${hist.slice(1, 6).map(x => `<div class="li"><div class="grow"><div class="t f15">${esc(x.t)}</div><div class="s">${esc(fmtDate(x.d))}</div></div></div>`).join('')}</div>` : ''}</div>`, { label: 'Machine setup notes', mount: b => {
    b.querySelector('#su-s').onclick = () => {
      const t = b.querySelector('#su-t').value.trim(); S.setup = S.setup || {}; const l = S.setup[name] || [];
      if (t) { if (!l.length || l[l.length - 1].t !== t) l.push({ t, d: today() }); if (l.length > 10) l.splice(0, l.length - 10); S.setup[name] = l; }
      else delete S.setup[name];
      persist('jd/meta'); closeSheet(sh); if (A && A.open) renderWorkout(); else rerender(); toast(t ? 'Setup notes saved' : 'Setup notes cleared');
    };
  } });
}
// Drag the three-line handle to reorder today's exercises (Job, 15 Oct).
function openReorder() {
  const html = () => `<div class="stack"><div class="eyebrow">Reorder exercises</div><p class="m0 cap">Drag the handle up or down.</p>
    <div class="list dsort" data-sort="wk">${A.ex.map(e => `<div class="li" data-dragitem><button class="drag-h" data-drag aria-label="Drag to move ${esc(e.name)}">${I.grip}</button><div class="grow t">${esc(e.name)}</div><span class="cap">${plural(e.sets.length, 'set')}</span></div>`).join('')}</div>
    <button class="btn primary block" data-a="closeSheet">Done</button></div>`;
  openSheet(html(), { label: 'Reorder exercises', mount: b => b.addEventListener('dsort', ev => { const [x] = A.ex.splice(ev.detail.from, 1); A.ex.splice(ev.detail.to, 0, x); touchA(); b.innerHTML = html(); }) });
}
// Pointer drag for any .dsort list: grab a [data-drag] handle, the row follows your finger, the others make room.
// On drop a 'dsort' event bubbles with { from, to }; split lists save straight away.
function dragSort(ev) {
  const h = ev.target.closest('[data-drag]'); if (!h) return;
  const item = h.closest('[data-dragitem]'), box = item && item.parentElement; if (!box || !box.classList.contains('dsort')) return;
  ev.preventDefault();
  const items = [...box.children].filter(x => x.hasAttribute('data-dragitem')), from = items.indexOf(item);
  const rects = items.map(x => x.getBoundingClientRect()), y0 = ev.clientY, hgt = rects[from].height + (rects[1] ? Math.abs(rects[1].top - rects[0].bottom) : 8);
  let to = from;
  item.classList.add('dragging'); try { h.setPointerCapture(ev.pointerId); } catch (e) {}
  const scroller = item.closest('#screen, .sheet-body, .wk-body');
  const move = e => {
    const dy = e.clientY - y0; item.style.transform = `translateY(${dy}px)`;
    const mid = rects[from].top + rects[from].height / 2 + dy;
    to = from; items.forEach((x, i) => { if (i === from) return; const c = rects[i].top + rects[i].height / 2; let sh = 0;
      if (i > from && mid > c) { sh = -hgt; to = Math.max(to, i); } else if (i < from && mid < c) { sh = hgt; to = Math.min(to, i); }
      x.style.transform = sh ? `translateY(${sh}px)` : ''; });
    if (scroller) { const r = scroller.getBoundingClientRect(); if (e.clientY < r.top + 40) scroller.scrollTop -= 8; else if (e.clientY > r.bottom - 40) scroller.scrollTop += 8; }
  };
  const up = () => {
    h.removeEventListener('pointermove', move); h.removeEventListener('pointerup', up); h.removeEventListener('pointercancel', up);
    items.forEach(x => { x.style.transform = ''; }); item.classList.remove('dragging');
    if (to === from) return;
    if (box.dataset.sort === 'split') { const sp = splitById(box.dataset.id); const [x] = sp.ex.splice(from, 1); sp.ex.splice(to, 0, x); persist('jd/meta'); NAV.keepScroll = true; rerender(); return; }
    box.dispatchEvent(new CustomEvent('dsort', { bubbles: true, detail: { from, to } }));
  };
  h.addEventListener('pointermove', move); h.addEventListener('pointerup', up); h.addEventListener('pointercancel', up);
}
document.addEventListener('pointerdown', dragSort);
// ⋯ → Split into left and right, or back (Job, 2 Nov). A second card of the same lift becomes the right side.
// Equipment picker on the workout card (Job, 23 Nov): each equipment keeps its own history and PREVIOUS numbers.
// Shows at another gym once you change a weight on this lift (Job, 23 Nov, option B).
function gymRemRow(e, ei) {
  const b = curBucket(); if (b === 'main' || sideOf(e.name) === 'R') return '';
  const pin = gymPin(e.name), ed = e.sets.find(t => t.ed && t.w != null && t.t !== 'warm');
  if (!pin && !ed) return '';
  const w = pin && !ed ? pin : ed.w, m = (GYM.mine || []).find(x => x.gym_id === b), gn = m ? m.brand : 'this gym', on = pin === w;
  return `<label class="row between gym-rem"><span class="cap">Start at <b class="num">${dw(w)} ${U()}</b> here at ${esc(gn)}</span><input type="checkbox" class="cbox" data-a="gymRem" data-e="${ei}" data-w="${w}" ${on ? 'checked' : ''} aria-label="Remember this weight for ${esc(gn)}"></label>`;
}
// Workout being edited in History (top of the nav stack).
function curWk() { const t = NAV.stack[NAV.stack.length - 1]; return S.workouts[t && t.id]; }
// Change the equipment or attachment of one lift in a past workout. Only that workout's sets move.
function openWkEq(w, ei) {
  const e = w && w.ex[ei]; if (!e) return;
  const lift = liftName(e.name), cur = exInfo(e.name).equip, curA = attOf(e.name), sd = sideOf(e.name);
  const opts = eqMain(e.name), ao = attOpts(e.name, cur);
  const row = (k, v, lbl, on) => `<button class="mi eqp ${on ? 'on' : ''}" data-${k}="${v}" aria-pressed="${on}"><span class="grow"><b>${esc(lbl)}</b></span>${on ? `<span class="mi-v">${I.check}</span>` : ''}</button>`;
  const sh = openSheet(`<div class="exm"><h2 class="exm-h">${esc(lift)}</h2><div class="cap">Only this workout changes.</div>
    <div class="mgrp mt3">${opts.map(q => row('q', q, eqTxt(q), q === cur)).join('')}</div>
    ${ao.length ? `<div class="sgh exm-l mt3">Attachment</div><div class="mgrp">${ao.map(a => row('t', a, ATT_LBL[a], a === curA)).join('')}${row('t', '', 'Not picked', !curA)}</div>` : ''}</div>`, {
    label: 'Equipment',
    mount: b => { b.onclick = ev => { const x = ev.target.closest('[data-q], [data-t]'); if (!x) return; closeSheet(sh);
      const to = x.dataset.q != null ? n => withEq(n, x.dataset.q) : n => withAtt(n, x.dataset.t || null);
      const targets = sd ? w.ex.filter(y => baseName(y.name) === baseName(e.name)) : [e];
      targets.forEach(t => { t.name = to(t.name); });
      invalidate(); persist(monthPath(w.date)); rerender(); }; },
  });
}
function openEqPick(ei) {
  const e = A.ex[ei]; if (!e) return;
  const lift = liftName(e.name), cur = exInfo(e.name).equip, curA = attOf(e.name), h = ix().hist;
  const lastN = n => [h[n], h[n + ' (L)']].filter(Boolean).map(x => x[x.length - 1]).sort((a, b) => a.date < b.date ? 1 : -1)[0];
  const sub = l => l ? esc(fmtDate(l.date)) + ' · ' + esc(l.sets.filter(validSet).map(setStr).join(', ') || 'no sets') : 'Nothing logged yet';
  const mm = eqMain(e.name, h), main = mm.length > 1 || eqFit(e.name).length ? mm : Object.keys(EQ_LBL), more = Object.keys(EQ_LBL).filter(q => !main.includes(q));
  const row = q => `<button class="mi eqp ${q === cur ? 'on' : ''}" data-q="${q}" aria-pressed="${q === cur}"><span class="grow"><b>${esc(eqTxt(q))}</b><span class="cap">${sub(lastN(withEq(lift, q)))}</span></span>${q === cur ? `<span class="mi-v">${I.check}</span>` : ''}</button>`;
  const rows = main.map(row).join('') + (more.length ? `<details class="eq-more"><summary class="mi">Other equipment</summary>${more.map(row).join('')}</details>` : '');
  // Attachments for the equipment in use (cable handles, barbell type). "Not picked" keeps sessions from before attachments.
  const ao = attOpts(e.name, cur), base0 = mkName(lift, cur, null, null);
  const arow = a => `<button class="mi eqp ${a === (curA || '') ? 'on' : ''}" data-t="${a}" aria-pressed="${a === (curA || '')}"><span class="grow"><b>${a ? esc(ATT_LBL[a]) : 'Not picked'}</b><span class="cap">${sub(lastN(a ? mkName(lift, cur, a, null) : base0))}</span></span>${a === (curA || '') ? `<span class="mi-v">${I.check}</span>` : ''}</button>`;
  const arows = ao.length ? `<div class="sgh exm-l mt3">Attachment</div><div class="mgrp">${ao.map(arow).join('')}${curA || h[base0] || h[base0 + ' (L)'] ? arow('') : ''}</div>` : '';
  const sh = openSheet(`<div class="exm"><h2 class="exm-h">${esc(lift)}</h2><div class="cap">What are you using? Each one keeps its own history. ${infoBtn('equip')}</div><div class="mgrp mt3">${rows}</div>${arows}${S.profile.eqAsk ? `<button class="mt3 link cap" data-q="_ask">${S.profile.eqAsk === 'move' ? 'History moves with you when you switch.' : 'History stays put when you switch.'} Ask me each time</button>` : ''}</div>`, {
    label: 'Equipment',
    mount: b => { b.onclick = ev => {
      const x = ev.target.closest('[data-q], [data-t]'); if (!x) return; closeSheet(sh);
      if (x.dataset.q === '_ask') { delete S.profile.eqAsk; persist('jd/meta'); toast('I’ll ask each time', 2500); return; }
      if (!A) return;
      let to, label;
      if (x.dataset.t != null) { const a = x.dataset.t || null; if (a === curA) return; to = n => withAtt(n, a); label = a ? ATT_LBL[a] : 'no attachment';
        if (a) S.profile.attLast = Object.assign({}, S.profile.attLast, { [lift + '|' + cur]: a }); }
      else { const q = x.dataset.q; if (q === cur) return; to = n => attPref(withEq(n, q)); label = eqTxt(q);
        S.profile.eqLast = Object.assign({}, S.profile.eqLast, { [lift]: q }); }
      persist('jd/meta');
      const fromB = baseName(e.name), toB = baseName(to(e.name));
      const go = moved => {
        const sd = sideOf(e.name), targets = sd ? A.ex.filter(y => baseName(y.name) === baseName(e.name)) : [e];
        for (const t of targets) {
          const n = to(t.name), i = A.ex.indexOf(t);
          if (t.sets.some(z => z.done)) t.name = n;
          else { const ne = newExEntry(n, t.sets.length, t.rest, t.tip); A.ex[i] = { ...t, name: n, sets: ne.sets }; }
        }
        touchA();
        if (moved) toast(`Moved ${plural(new Set(moved.map(m => m[0])).size, 'session')} to ${esc(label)}`, 0, () => { eqMoveBack(moved); toast('History moved back', 2500); });
        else toast(esc(lift) + ': ' + esc(label), 2500);
      };
      // Ask once per switch whether the old history should come along (Job, 23 Nov). "Don't ask again" keeps the answer.
      const had = [h[fromB], h[fromB + ' (L)']].some(Boolean), ask = S.profile.eqAsk;
      if (!had || ask === 'keep' || fromB === toB) return go(null);
      if (ask === 'move') return go(eqMove(fromB, toB));
      const s2 = openSheet(`<div class="stack"><h2 class="exm-h">Move your ${esc(eqLine(e.name))} history to ${esc(eqLine(to(e.name)))}?</h2>
        <p class="cap">Do this if you logged ${esc(lift)} on the wrong one. Otherwise keep them separate so each has its own numbers.</p>
        <button class="btn primary" data-k="move">Move it</button><button class="btn" data-k="keep">Keep separate</button>
        <label class="row between card tight"><span>Don’t ask again</span><input type="checkbox" id="eq-nomore" class="cbox"></label></div>`, {
        label: 'Move history',
        mount: b2 => { b2.onclick = ev2 => { const y = ev2.target.closest('[data-k]'); if (!y) return; const k = y.dataset.k;
          if (b2.querySelector('#eq-nomore').checked) { S.profile.eqAsk = k; persist('jd/meta'); }
          closeSheet(s2); go(k === 'move' ? eqMove(fromB, toB) : null); }; },
      });
    }; },
  });
}
// Renames past sessions of one equipment to another (sides kept). Returns what changed so Undo can put it back.
function eqMove(a, b) {
  const map = { [a]: b, [a + ' (L)']: b + ' (L)', [a + ' (R)']: b + ' (R)' }, moved = [], months = new Set();
  for (const w of Object.values(S.workouts)) for (const x of w.ex || []) if (map[x.name]) { moved.push([w.id, x.name, map[x.name]]); x.name = map[x.name]; months.add(monthPath(w.date)); }
  if (S.setup && S.setup[a] && !S.setup[b]) { S.setup[b] = S.setup[a]; delete S.setup[a]; }
  invalidate(); if (months.size) persist(...months, 'jd/meta');
  return [...new Set(moved.map(m => m[0]))].length ? moved : null;
}
function eqMoveBack(moved) {
  const months = new Set();
  for (const [id, was, now] of moved) { const w = S.workouts[id]; if (!w) continue; const x = (w.ex || []).find(y => y.name === now); if (x) { x.name = was; months.add(monthPath(w.date)); } }
  invalidate(); if (months.size) persist(...months); rerender(); if (A) renderWorkout();
}
const rd2 = x => Math.round(x * 100) / 100;
function toggleSides(ei) {
  const e = A.ex[ei], b = baseName(e.name), cp = x => ({ ...x, sets: x.sets.map(t => ({ ...t })), key: uid() });
  if (sideOf(e.name)) {
    const i = A.ex.findIndex(x => x.name === b + ' (L)'), j = A.ex.findIndex(x => x.name === b + ' (R)'), keep = A.ex[i >= 0 ? i : ei];
    // Both sides together = left + right (Job, 23 Nov: 25 kg each side -> 50 kg). Only sets still to do change.
    const other = A.ex[keep === A.ex[i] ? j : i];
    keep.sets.forEach((t, k) => { if (t.done || t.w == null) return; const o = other && (other.sets[k] || other.sets[other.sets.length - 1]); t.w = rd2(t.w + (o && o.w != null ? o.w : t.w)); });
    A.ex = A.ex.filter((x, k) => k === (i >= 0 ? i : ei) || (k !== i && k !== j));
    keep.name = b; touchA(); toast(esc(b) + ': both sides together, weights added up'); return;
  }
  const dup = A.ex.findIndex((x, k) => k !== ei && x.name === b);
  const L = { ...e, name: b + ' (L)' }, R = dup >= 0 ? { ...A.ex[dup], name: b + ' (R)' } : { ...cp(e), name: b + ' (R)' };
  if (dup >= 0) A.ex.splice(dup, 1);
  // One side = half the weight (Job, 23 Nov: 50 kg curl -> 25 kg each side). Sets already done stay as logged.
  const half = x => { x.sets = x.sets.map(t => t.done || t.w == null ? t : { ...t, w: rd2(t.w / 2) }); };
  half(L); if (dup < 0) half(R);
  A.ex.splice(A.ex.indexOf(e), 1, L, R);
  if (!(A.orig || []).includes(b + ' (L)')) A.orig = [...(A.orig || []), b + ' (L)'];
  touchA(); toast(esc(b) + ': left and right, half the weight each');
}
function exMenu(ei) {
  const e = A.ex[ei];
  // Grouped list with icons (review 2): "This workout" and "Change", Remove on its own. Same items as before.
  const sv = d => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
  const ic = { note: sv('<path d="M5 4h14v12l-4 4H5z"/><path d="M15 20v-4h4"/>'), warm: sv('<path d="M5 12h14M12 5v14"/>'), rest: sv('<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2.5M9 2h6"/>'), ss: sv('<path d="M7 4v16M17 4v16M7 12h10"/>'),
    swap: sv('<path d="M4 8h13l-3-3M20 16H7l3 3"/>'), sides: sv('<path d="M12 3v18M5 8l-2 4 2 4M19 8l2 4-2 4"/>'), order: sv('<path d="M4 7h16M4 12h16M4 17h16"/>'), setup: sv('<path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6"/>'),
    hist: sv('<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5M12 7v5l3 2"/>'), taken: sv('<circle cx="12" cy="12" r="9"/><path d="M5.6 5.6l12.8 12.8"/>'), howto: sv('<circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6V14M12 17h.01"/>') };
  const row = (m, label, v = '') => `<button class="mi" data-m="${m}">${ic[m]}<span class="grow">${label}</span>${v ? `<span class="mi-v">${v}</span>` : ''}</button>`;
  const inf = exInfo(e.name), work = e.sets.filter(x => x.t !== 'warm').length;
  const sub = [inf.equip && inf.equip !== 'other' ? (eqTxt(inf.equip) || inf.equip) : '', inf.muscle && inf.muscle !== 'Other' ? inf.muscle : '', plural(work, 'set')].filter(Boolean).join(' · ');
  const sh = openSheet(`<div class="exm"><h2 class="exm-h">${esc(e.name)}</h2><div class="cap">${esc(sub)}</div>
    <div class="sgh exm-l">This workout</div><div class="mgrp">
    ${row('note', e.note ? 'Edit note' : 'Add note')}
    ${row('warm', e.sets.some(x => x.t === 'warm') ? 'Remove warm-up sets' : 'Add warm-up sets')}
    ${row('rest', 'Rest time', fmtRest(restFor(e.name)) + ((S.profile.restBy || {})[liftName(e.name)] ? '' : ' (default)'))}
    ${ei < A.ex.length - 1 ? row('ss', e.ss ? 'Unlink superset' : 'Superset with ' + esc(baseName(A.ex[ei + 1].name))) : ''}</div>
    <div class="sgh exm-l">Change</div><div class="mgrp">
    ${row('swap', 'Swap exercise')}${gymOn() && gymCur() ? row('taken', 'Machine taken') : ''}
    ${row('sides', sideOf(e.name) ? 'Log both sides together' : 'Split into left and right')}
    ${row('order', 'Reorder exercises')}${row('setup', ['machine', 'plate', 'smith', 'cable'].includes(inf.equip) ? 'Machine setup notes' : 'Setup notes')}${row('hist', 'See history')}${howtoFor(e.name) ? row('howto', 'How to do it') : ''}</div>
    <button class="mi mi-rm" data-m="rm">Remove from this workout</button></div>`, {
    label: 'Exercise options',
    onClose: () => { },
    mount: b => {
      b.onclick = ev => {
        const x = ev.target.closest('[data-m]'); if (!x) return; const m = x.dataset.m; closeSheet(sh);
        if (m === 'order') openReorder();
        if (m === 'rm') { if (!A) return; const [gone] = A.ex.splice(ei, 1); touchA(); toast(esc(e.name) + ' removed', 0, () => { if (!A) return; A.ex.splice(Math.min(ei, A.ex.length), 0, gone); touchA(); }); }
        if (m === 'sides') toggleSides(ei);
        if (m === 'swap') openSwap(ei);
        if (m === 'taken') openSwap(ei, true);
        if (m === 'setup') openSetup(baseName(e.name));
        if (m === 'rest') openExRest(e.name);
        if (m === 'warm') addWarmups(ei);
        if (m === 'ss') { e.ss = !e.ss; touchA(); toast(e.ss ? `Superset: rest starts after each ${esc(baseName(A.ex[ei + 1].name))} set` : 'Superset unlinked'); }
        if (m === 'howto') return openHowto(e.name);
        if (m === 'hist') { minimizeWk(); NAV.stack.push({ v: 'exercise', name: e.name }); render(); }
        if (m === 'note') { const s2 = openSheet(`<div class="stack"><h2>Note for ${esc(e.name)}</h2><textarea class="input" id="en-t">${esc(e.note)}</textarea><button class="btn primary block" id="en-s">Save note</button></div>`, { mount: bb => { bb.querySelector('#en-s').onclick = () => { e.note = bb.querySelector('#en-t').value.trim(); closeSheet(s2); touchA(); }; } }); }
      };
    },
  });
}

// Warm-ups (Job, 15 Oct): ramp to the first working weight, 50% x 8, 70% x 5, 85% x 3, rounded to the plates.
function addWarmups(ei) {
  const e = A.ex[ei];
  if (e.sets.some(x => x.t === 'warm')) { e.sets = e.sets.filter(x => x.t !== 'warm' || x.done); touchA(); return toast('Warm-up sets removed'); }
  const w0 = (e.sets.find(x => x.t !== 'warm' && x.w) || {}).w;
  if (!w0) return toast('Set the weight for your first working set, then add warm-ups.');
  const step = U() === 'lb' ? 5 / LB : 2.5, rd = v => Math.max(step, Math.round(v / step) * step);
  const ramp = [[.5, 8], [.7, 5], [.85, 3]].map(([f, r]) => ({ w: rd(w0 * f), r, t: 'warm', done: false })).filter((x, i, a) => x.w < w0 && (!i || x.w > a[i - 1].w));
  e.sets.unshift(...ramp); touchA(); toast(`${plural(ramp.length, 'warm-up set')} added, building to ${dw(w0)} ${U()}`);
}
function openExRest(name) {
  const b0 = liftName(name), cur = (S.profile.restBy || {})[b0] || 0;
  const opts = [[0, `Default (${fmtRest(S.profile.defaultRest || 120)})`], [60, '1:00'], [90, '1:30'], [120, '2:00'], [150, '2:30'], [180, '3:00'], [240, '4:00'], [300, '5:00']];
  const sh = openSheet(`<div class="stack"><h2>Rest for ${esc(b0)}</h2><p class="m0 cap">Short rests suit raises and curls; big lifts like more.</p><div class="list">${opts.map(([v, l]) => `<button class="li tl ${cur === v ? 'on' : ''}" data-r="${v}"><span class="grow t">${l}</span>${cur === v ? I.check : ''}</button>`).join('')}</div></div>`, { label: 'Rest', mount: b => {
    b.onclick = ev => { const x = ev.target.closest('[data-r]'); if (!x) return; const v = +x.dataset.r; S.profile.restBy = Object.assign({}, S.profile.restBy); if (v) S.profile.restBy[b0] = v; else delete S.profile.restBy[b0]; persist('jd/meta'); closeSheet(sh); toast(v ? `${esc(b0)}: ${fmtRest(v)} rest` : `${esc(b0)} uses your default rest`); };
  } });
}

// ---------- demo account (judge review, 15 Oct): sample history so the charts, PRs and badges show ----------
function demoState() {
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const st = freshState(), p = st.profile;
  Object.assign(p, { name: 'Alex', heightCm: 178, goalW: 76, unit: 'kg', weeklyTarget: 4, defaultRest: 120, stepGoal: 9000, theme: theme(), legacy: 0, rest5: true, music2: true, musicOk: true, soundSilent: false, cliffs1: true, demo: true, restBy: { 'Lateral Raise': 75, 'Dumbbell Curl': 75, 'Hammer Curl': 75, 'Face Pull': 75, 'Calf Raise': 60 } });
  st.created = Date.now(); st.imported = true;
  const PLAN = [['Push', [['Bench Press', 60], ['Incline Dumbbell Press', 20], ['Shoulder Press', 40], ['Lateral Raise', 8], ['Tricep Pushdown', 22.5]]],
    ['Pull', [['Lat Pulldown', 50], ['Seated Cable Row', 50], ['Face Pull', 17.5], ['Dumbbell Curl', 10], ['Hammer Curl', 12]]],
    ['Legs', [['Back Squat', 70], ['Romanian Deadlift', 60], ['Leg Press', 120], ['Leg Curl', 35], ['Calf Raise', 60]]]];
  for (const [n, ex] of PLAN) { const id = 'sp-demo-' + n.toLowerCase(); st.splits.push({ id, name: n, color: SPLIT_COLORS[n] || PALETTE[st.splits.length], archived: false, ex: ex.map(([e]) => ({ name: e, sets: 3, repMin: 6, repMax: 10, rest: 120, note: '' })) }); st.rotation.push(id); }
  const cur = {}; PLAN.forEach(([, ex]) => ex.forEach(([e, w]) => { cur[e] = { w, r: 6 }; }));
  const T = today(), start = addDays(T, -83); let k = 0, num = 0;
  for (let d = start; d < T; d = addDays(d, 1)) {
    const dow = (new Date(d + 'T12:00').getDay() + 6) % 7;   // Mon 0
    if (![0, 1, 3, 5].includes(dow)) continue;
    if (rnd() < .06 && daysBetween(d, T) > 7) continue;      // the odd missed day, never this week
    const [sn, ex] = PLAN[k % 3]; k++; num++;
    const t0 = new Date(d + 'T18:05').getTime() + Math.round(rnd() * 40) * 6e4, mins = 52 + Math.round(rnd() * 22);
    const w = { id: 'demo-' + num, date: d, splitId: 'sp-demo-' + sn.toLowerCase(), splitName: sn, start: t0, end: t0 + mins * 6e4, note: '', energy: null, src: 'native', planned: 15, ex: [] };
    for (const [e] of ex) {
      const c = cur[e], stall = e === 'Shoulder Press' && daysBetween(d, T) < 26, sets = [];
      for (let i = 0; i < 3; i++) sets.push({ w: c.w, r: Math.max(4, c.r - (i === 2 ? 1 : 0) - (rnd() < .2 ? 1 : 0)), t: 'work', done: true });
      w.ex.push({ name: e, note: '', sets });
      if (!stall) { c.r++; if (c.r > 10) { c.r = 6; c.w = Math.round((c.w + (c.w >= 40 ? 2.5 : c.w >= 15 ? 1.25 : 1)) * 100) / 100; } }
    }
    st.workouts[w.id] = w;
  }
  for (let d = start, i = 0; d <= T; d = addDays(d, 1), i++) {
    if (rnd() < .82) st.weights[d] = { w: Math.round((82.4 - i * .045 + (rnd() - .5) * .8) * 10) / 10, src: 'manual' };
    if (i > 23) st.steps[d] = Math.round(5200 + rnd() * 7400);
  }
  return st;
}
// Tester mode (Job, 8 Nov, owner only): a brand-new account in memory, starting at the first intro screen every time.
// DEMO switches off every save (persist, cloud, posts), so the real account is untouched; leaving reloads the page.
let TESTER = false;
function startTester() {
  confirmSheet({ title: 'Try as a new user?', body: 'You’ll go through everything a beginner sees, from the first screen. Nothing you do is saved. Tap Leave tester at the top to get your account back.', ok: 'Start', key: false, onOk: () => {
    TESTER = true; DEMO = true; DB = null; mode = 'local'; A = null; REST = null; S = null; OB = null; NAV = { tab: 'today', stack: [], prog: 'body', range: '6M' };
    while (SHEETS.length) closeSheet(SHEETS[SHEETS.length - 1]);
    testerBar(); renderWelcome();
  } });
}
function testerBar() {
  if (!TESTER || document.getElementById('tester-bar')) return;
  const b = document.createElement('button'); b.id = 'tester-bar'; b.textContent = 'Tester · nothing is saved · Leave tester';
  b.onclick = () => { try { sessionStorage.removeItem('jd-tester'); } catch (e) {} location.reload(); };
  document.body.appendChild(b);
}
function startDemo() {
  DEMO = true; DB = null; mode = 'local'; A = null; S = demoState(); UI = { lastPrompt: today() }; invalidate();
  NAV = { tab: 'today', stack: [], prog: 'body', range: '6M' };
  ready = true; applyTheme(); render();
  toast('Demo account: Alex’s 12 weeks of training. Nothing you change is saved.', 5000);
}

// ---------- welcome / import ----------
function findSeedIdx(d, s) { return SEED_LOG.findIndex(o => o.d === d && o.s === s); }
function buildFromSeed() {
  const log = SEED_LOG.map((o, i) => { const ov = welcomeOv[i] || {}; return { ...o, d: ov.d || o.d, s: ov.s || o.s }; });
  const st = buildFromLog(log);
  for (const [d, w] of SEED_WEIGHTS) st.weights[d] = { w, src: 'estimated' };
  if (SEED.today) st.weights[SEED.today[0]] = { w: SEED.today[1], src: 'manual' };
  return st;
}
// log: [{d, s, skip, x: [[exercise, [[w, r], ...], note], ...]}] → state with splits built from each split's latest session
function buildFromLog(log, fromFile) {
  const st = freshState();
  const names = [...new Set(log.map(o => o.s))];
  const order = ['Push', 'Pull', 'Upper', 'Legs', 'Anterior', 'Posterior'];
  if (!fromFile) names.sort((a, b) => (order.indexOf(a) + 1 || 99) - (order.indexOf(b) + 1 || 99)); // Job's own order; a file keeps the order its splits first appear
  for (const n of names) {
    const sessions = log.filter(o => o.s === n && !o.skip).sort((a, b) => a.d < b.d ? -1 : 1);
    const last = sessions[sessions.length - 1];
    st.splits.push({ id: 'sp-' + n.toLowerCase().replace(/[^a-z0-9]+/g, '-'), name: n, color: SPLIT_COLORS[n] || PALETTE[st.splits.length % PALETTE.length], archived: false, ex: last ? last.x.map(([name, sets]) => ({ name, sets: Math.max(2, sets.length), repMin: 6, repMax: 10, rest: 120, note: '' })) : [] });
  }
  const byName = n => st.splits.find(s => s.name === n);
  st.rotation = fromFile ? st.splits.map(s => s.id) : ['Push', 'Pull'].map(n => byName(n)).filter(Boolean).map(s => s.id);
  log.forEach((o, i) => {
    const id = 'imp-' + String(i).padStart(3, '0');
    st.workouts[id] = { id, date: o.d, splitId: byName(o.s) ? byName(o.s).id : null, splitName: o.s, start: null, end: null, note: '', energy: null, src: 'import', skipped: !!o.skip, ex: o.x.map(([name, sets, note]) => ({ name, note: note || '', sets: sets.map(([w, r, t, rpe]) => ({ w, r, t: t || 'work', ...(rpe ? { rpe } : {}) })) })) };
  });
  st.imported = true;
  return st;
}
function renderWelcome() {
  if (PUBLIC) { renderWelcomePublic(); return; }
  const app = $('#app');
  const wk = SEED_LOG.filter(o => !o.skip).length, sets = SEED_LOG.reduce((a, o) => a + o.x.reduce((b, x) => b + x[1].length, 0), 0);
  const splitNames = [...new Set(SEED_LOG.map(o => o.s))];
  app.innerHTML = `<main id="screen" style="padding-bottom:calc(32px + env(safe-area-inset-bottom,0px))"><div class="g4 pt6 stack">
    <div class="wordmark">Job’s <span>Done</span></div>
    <div><h1>Welcome back, ${esc(firstName())}</h1><p class="m0 mt2 sec">Your profile and training log are ready to load. Check the guesses below, then import.</p></div>
    ${(() => { const w0 = SEED_WEIGHTS[0], t = SEED.today; if (!w0 || !t) return ''; const mo = daysBetween(w0[0], t[0]) / 30.44; return `<div class="card"><div class="mb3 eyebrow">Profile</div><div class="kpis"><div class="kpi"><b>${SEED.profile.heightCm || '—'} cm</b><span>height</span></div><div class="kpi"><b>${w0[1].toFixed(1)} → ${t[1].toFixed(1)}</b><span>kg since ${esc(fmtDate(w0[0]))}</span></div><div class="kpi"><b>${bwRaw((t[1] - w0[1]) / mo)}</b><span>kg per month</span></div></div><div class="mt3 cap">Monthly weights up to ${esc(fmtDate(SEED_WEIGHTS[SEED_WEIGHTS.length - 1][0]))} are marked as estimates (hollow dots) so you can correct them later. Today’s ${t[1].toFixed(1)} kg is logged as real.</div></div>`; })()}
    <div class="card"><div class="mb3 eyebrow">Training log</div><div class="kpis"><div class="kpi"><b>${wk}</b><span>workouts</span></div><div class="kpi"><b>${n0(sets)}</b><span>sets</span></div><div class="kpi"><b>${splitNames.length}</b><span>splits</span></div></div>
      <div class="mt3 cap">4 May to 13 Oct 2026, plus Legs on 23 May marked as skipped. Splits: ${esc(splitNames.join(', '))}. Each one uses the exercises from the last time you did it. Rotation starts as Push → Pull.</div></div>
    <div class="card stack"><div class="eyebrow">Check these guesses</div>
      <p class="m0 cap">Five dates were written twice, so each repeat moved to the next likely day. Change any that are wrong.</p>
      ${MOVED.map(m => { const i = findSeedIdx(m.d, m.s); if (i < 0) return ''; const cur = (welcomeOv[i] || {}).d || m.d; return `<label class="g3 row between"><span class="f15 grow">${esc(m.label)}</span><input class="input sm" type="date" style="width:160px" id="mv-${i}" data-in="wlDate" data-i="${i}" value="${cur}"></label>`; }).join('')}
      ${(() => { const i = findSeedIdx(NONAME.d, NONAME.s); if (i < 0) return ''; const cur = (welcomeOv[i] || {}).s || NONAME.s; return `<label class="g3 row between"><span class="f15 grow">${esc(fmtDate(NONAME.d))} had no split name. It matches</span><select class="input sm" style="width:160px" id="nn-${i}" data-in="wlSplit" data-i="${i}">${splitNames.map(s => `<option ${s === cur ? 'selected' : ''}>${esc(s)}</option>`).join('')}</select></label>`; })()}
      <details><summary class="link">Other cleanup (${ASSUMPTIONS.length})</summary><ul class="assume">${ASSUMPTIONS.map(a => `<li>${esc(a)}</li>`).join('')}</ul><p class="cap">You can fix any single workout later from Me → History → Edit.</p></details>
    </div>
    <button class="mh52 f17 btn primary block" data-a="doImport">Import and open Job’s Done</button>
    <button class="self-c link" data-a="skipImport">Start without my history</button>
  </div></main>`;
}
async function doImport(withHistory) {
  if (PUBLIC) { S = freshState(); S.imported = true; finishImport('Ready. Add a split to get started.'); return; }
  if (withHistory) S = buildFromSeed();
  else { S = buildFromSeed(); S.workouts = {}; }
  finishImport(withHistory ? `Imported ${plural(Object.values(S.workouts).filter(w => !w.skipped).length, 'workout')}` : 'Ready. Your splits are set up.');
}
function finishImport(msg) {
  invalidate(); OB = null; document.documentElement.classList.remove('ob-on');
  if (UI.a2hs && S && S.profile) S.profile.a2hs = UI.a2hs;
  UI.lastPrompt = today();
  $('#app').innerHTML = '';
  persist(...allPaths());
  NAV = { tab: 'today', stack: [], prog: 'body', range: '6M' };
  render();
  if (msg) { toast(msg); const tt = document.querySelector('.toast'); if (tt) tt.classList.add('low'); }
}
// Restore a Job’s Done JSON backup (Me → Export JSON) or start from a CSV log.
function stateFromBackup(o) {
  if (!o || typeof o !== 'object' || !o.workouts || typeof o.workouts !== 'object') return null;
  const st = freshState();
  for (const k of ['profile', 'splits', 'rotation', 'customEx', 'setup', 'meas', 'weights', 'steps', 'workouts']) if (o[k] != null) st[k] = k === 'profile' ? Object.assign(st.profile, o[k]) : o[k];
  // A file from another app (or a damaged one) must not reach the account: one bad workout blanks Today on every device.
  const okW = w => w && /^\d{4}-\d{2}-\d{2}$/.test(w.date) && Array.isArray(w.ex) && w.ex.every(e => e && typeof e.name === 'string' && Array.isArray(e.sets));
  const obj = v => v && typeof v === 'object' && !Array.isArray(v);
  if (Array.isArray(st.workouts) || !Array.isArray(st.splits) || !Array.isArray(st.rotation) || !Array.isArray(st.customEx) || !obj(st.profile) || ['setup', 'weights', 'steps'].some(k => !obj(st[k])) || (st.meas != null && !obj(st.meas))) return null;
  const had = Object.keys(st.workouts).length;
  for (const [id, w] of Object.entries(st.workouts)) if (!okW(w)) delete st.workouts[id]; else if (!w.id) w.id = id;
  if (had && !Object.keys(st.workouts).length) return null; // another app's file: refuse it instead of replacing the log with nothing
  // A hand-edited or damaged file: one null set or a split without lifts crashed every page (break test, 9 Dec).
  const num = (v, max) => { v = v === null || v === '' ? NaN : +v; return v >= 0 && v <= max ? v : null; }, nm = s => String(s == null ? '' : s).replace(/\s+/g, ' ').trim().slice(0, 40);
  const day = /^\d{4}-\d{2}-\d{2}$/, soon = addDays(today(), 1);
  for (const [id, w] of Object.entries(st.workouts)) {
    if (w.date > soon) { delete st.workouts[id]; continue; }
    w.splitName = nm(w.splitName) || 'Workout';
    w.ex = w.ex.map(e => ({ ...e, name: nm(e.name), sets: e.sets.filter(obj).map(s => ({ ...s, w: num(s.w, 1000), r: num(s.r, 200) })) })).filter(e => e.name);
  }
  st.splits = st.splits.filter(sp => obj(sp) && sp.id && Array.isArray(sp.ex)).map(sp => ({ ...sp, name: nm(sp.name) || 'Workout', ex: sp.ex.filter(e => obj(e) && nm(e.name)).map(e => ({ ...e, name: nm(e.name) })) }));
  st.rotation = st.rotation.filter(id => st.splits.some(sp => sp.id === id));
  for (const [d, v] of Object.entries(st.weights)) if (!day.test(d) || d > soon || !obj(v) || !(num(v.w, 700) > 0)) delete st.weights[d];
  for (const [d, v] of Object.entries(st.steps)) if (!day.test(d) || d > soon || num(v, 200000) == null) delete st.steps[d];
  if (st.profile.unit !== 'lb') st.profile.unit = 'kg';
  const fp = freshState().profile; st.profile.name = nm(st.profile.name);
  for (const [k, max] of [['stepGoal', 100000], ['weeklyTarget', 7], ['defaultRest', 1800], ['heightCm', 260]]) if (st.profile[k] != null && num(st.profile[k], max) == null) st.profile[k] = fp[k];
  // Owner-only extras (feedback inbox, lift renames, plates-only) stay with the owner's account, not whoever restores the file.
  if (!(S && S.profile && S.profile.owner)) { delete st.profile.owner; delete st.profile.legacy; }
  st.imported = true; return st;
}
function logFromCsvList(list) {
  return list.sort((a, b) => a.date < b.date ? -1 : 1).map(w => ({ d: w.date, s: w.splitName, skip: w.skipped ? 1 : 0, x: w.ex.map(e => [e.name, e.sets.map(x => [x.w, x.r, x.t, x.rpe]), e.note || '']) }));
}
function restoreFile(file, replacing) {
  const rd = new FileReader();
  rd.onload = () => {
    const txt = String(rd.result); let st = null, what = '';
    if (/\.json$/i.test(file.name) || /^\s*\{/.test(txt)) {
      try { st = stateFromBackup(JSON.parse(txt)); } catch (e) { st = null; }
      if (!st) { toast('That file isn’t a Job’s Done backup. Use Settings → Account and data → Export backup (JSON).', 4500); return; }
      what = 'Restored your backup';
    } else {
      const res = csvToWorkouts(txt); if (res.err) { toast(esc(res.err), 4500); return; }
      st = buildFromLog(logFromCsvList(res.list), true); what = 'Imported your log';
      // A CSV only holds workouts: keep this account's settings, body weights, steps and splits; add any split the file brings.
      if (S) {
        const b = st; st = clone(S); st.workouts = b.workouts;
        for (const sp of b.splits) if (!st.splits.some(x => x.name === sp.name)) st.splits.push(sp);
        for (const w of Object.values(st.workouts)) { const sp = st.splits.find(x => x.name === w.splitName); w.splitId = sp ? sp.id : null; }
        if (!st.rotation.length) st.rotation = st.splits.filter(x => !x.archived).map(x => x.id);
        st.imported = true;
      }
    }
    const go = () => { const old = S ? allPaths() : []; S = st; renameLifts(S, null); invalidate(); if (replacing) replaceAll([...new Set([...old, ...allPaths()])].filter(p => p.startsWith('months/') || (what === 'Restored your backup' && (p === 'jd/weights' || p === 'jd/steps')))); if (DB) old.filter(p => !allPaths().includes(p)).forEach(p => dirty.add(p)); finishImport(`${what}: ${plural(Object.values(S.workouts).filter(w => !w.skipped).length, 'workout')}`); };
    if (replacing) confirmSheet({ title: 'Replace everything with this file?', body: what === 'Restored your backup' ? 'Your current workouts, weights and splits are replaced by the ones in the file.' : 'Your current workouts are replaced by the ones in the file. Your settings, body weights and steps stay.', ok: 'Replace', danger: true, key: false, onOk: go }); else go();
  };
  rd.readAsText(file);
}
// Starter splits for new people; they can rename or edit everything later.
const TEMPLATES = {
  // Every preset is built from Job's own foundation lifts (Job, 19 Oct)
  ppl: { n: 'Push / Pull / Legs', d: '3 workouts you rotate; fits 3 to 6 days a week', s: [['Push', ['Chest Fly', 'Incline Press', 'Shoulder Press', 'Lateral Raise', 'Tricep Pushdown', 'Overhead Tricep Extension']], ['Pull', ['Lat Pulldown', 'Wide-Grip Row', 'Close-Grip Row', 'Preacher Curl']], ['Legs', ['Leg Press', 'Leg Extension', 'Leg Curl', 'Stiff-Leg Deadlift', 'Adductor', 'Abductor', 'Calf Raise']]] },
  ul: { n: 'Upper / Lower', d: '2 workouts you alternate; fits 4 days a week', s: [['Upper', ['Chest Fly', 'Incline Press', 'Lat Pulldown', 'Wide-Grip Row', 'Shoulder Press', 'Lateral Raise', 'Preacher Curl', 'Tricep Pushdown']], ['Lower', ['Leg Press', 'Leg Extension', 'Leg Curl', 'Stiff-Leg Deadlift', 'Adductor', 'Abductor', 'Calf Raise']]] },
  fb: { n: 'Full body', d: '1 workout you repeat; fits 1 to 3 days a week', s: [['Full Body', ['Incline Press', 'Lat Pulldown', 'Wide-Grip Row', 'Shoulder Press', 'Leg Press', 'Leg Curl']]] },
  fbab: { n: 'Full body A / B', d: '2 full-body workouts you alternate; fits 2 to 4 days a week', s: [['Full Body A', ['Incline Press', 'Lat Pulldown', 'Lateral Raise', 'Tricep Pushdown', 'Leg Press', 'Leg Curl']], ['Full Body B', ['Chest Fly', 'Wide-Grip Row', 'Shoulder Press', 'Preacher Curl', 'Stiff-Leg Deadlift', 'Leg Extension']]] },
  ap: { n: 'Anterior / Posterior', d: 'Front of the body, then the back; fits 4 days a week', s: [['Anterior', ['Chest Fly', 'Incline Press', 'Shoulder Press', 'Lateral Raise', 'Tricep Pushdown', 'Overhead Tricep Extension', 'Leg Press', 'Leg Extension', 'Adductor']], ['Posterior', ['Lat Pulldown', 'Wide-Grip Row', 'Close-Grip Row', 'Preacher Curl', 'Stiff-Leg Deadlift', 'Leg Curl', 'Abductor', 'Calf Raise']]] },
  tl: { n: 'Torso / Limbs', d: 'Chest, back and shoulders, then legs and arms; fits 4 days a week', s: [['Torso', ['Chest Fly', 'Incline Press', 'Lat Pulldown', 'Wide-Grip Row', 'Shoulder Press', 'Lateral Raise']], ['Limbs', ['Leg Press', 'Leg Extension', 'Leg Curl', 'Stiff-Leg Deadlift', 'Calf Raise', 'Preacher Curl', 'Tricep Pushdown', 'Overhead Tricep Extension']]] },
  phul: { n: 'PHUL', d: 'Power upper and lower, then muscle upper and lower; 4 days a week', s: [['Upper Power', ['Incline Press', 'Wide-Grip Row', 'Shoulder Press', 'Lat Pulldown', 'Preacher Curl', 'Tricep Pushdown']], ['Lower Power', ['Leg Press', 'Stiff-Leg Deadlift', 'Leg Curl', 'Calf Raise']], ['Upper Muscle', ['Chest Fly', 'Lat Pulldown', 'Close-Grip Row', 'Lateral Raise', 'Preacher Curl', 'Overhead Tricep Extension']], ['Lower Muscle', ['Leg Extension', 'Leg Curl', 'Leg Press', 'Adductor', 'Abductor', 'Calf Raise']]] },
  pplul: { n: 'Push / Pull / Legs + Upper / Lower', d: '5 workouts in a row; fits 5 days a week', s: [] },
  arnold: { n: 'Arnold split', d: 'Chest and back, shoulders and arms, legs; run twice for 6 days a week', s: [['Chest & Back', ['Chest Fly', 'Incline Press', 'Lat Pulldown', 'Wide-Grip Row', 'Close-Grip Row']], ['Shoulders & Arms', ['Shoulder Press', 'Lateral Raise', 'Preacher Curl', 'Tricep Pushdown', 'Overhead Tricep Extension']], ['Legs', ['Leg Press', 'Leg Extension', 'Leg Curl', 'Stiff-Leg Deadlift', 'Adductor', 'Abductor', 'Calf Raise']]] },
  bro: { n: 'Bro split', d: 'One muscle group a day; fits 5 days a week', s: [['Chest', ['Chest Fly', 'Incline Press']], ['Back', ['Lat Pulldown', 'Wide-Grip Row', 'Close-Grip Row']], ['Shoulders', ['Shoulder Press', 'Lateral Raise']], ['Arms', ['Preacher Curl', 'Tricep Pushdown', 'Overhead Tricep Extension']], ['Leg Day', ['Leg Press', 'Leg Extension', 'Leg Curl', 'Stiff-Leg Deadlift', 'Adductor', 'Abductor', 'Calf Raise']]] },
  none: { n: 'I’ll build my own', d: 'Start empty and add splits yourself', s: [] },
};
TEMPLATES.pplul.s = [...TEMPLATES.ppl.s, ...TEMPLATES.ul.s];
// First sign-in for new people: a short, required intro (Job, 15 Oct). Home Screen first, then what Job’s Done does,
// then the few things it needs: you, your goal, your experience, a look, a plan.
let OB = null;
const OB_NAMES = { gymat: 'Your gym', hook: 'Start', gender: 'About you', why: 'Your reason', block: 'What gets in the way', account: 'Save your plan', move: 'Moving from another app', tour: 'What you get', try: 'Try it', you: 'Your weight', unit: 'Units', goal: 'Your goal', days: 'Training days', exp: 'Experience', where: 'Where you train', theme: 'Your look', prefs: 'Sounds and alerts', train: 'Training defaults', plan: 'Your plan' };
// Nov 2026 (Job): open with the problem, ask, build the plan, and ask for the account last. Signed-in people (tester, an account with no data yet) skip the account step.
const obNeedAccount = () => HOSTED && !USER && !DEMO;
const obSteps = () => ['hook', 'gender', 'goal', 'why', 'days', 'exp', 'where', ...(OB && (OB.where || 'gym') === 'gym' ? ['gymat'] : []), 'block', 'unit', 'you', 'train', 'plan', 'try', 'theme', 'prefs', ...(obNeedAccount() ? ['account'] : [])];
let OB_STEPS = []; // set by renderWelcomePublic; moving from another app is part of the plan step
const OB_BLOCK = { next: ['Not knowing what to do next', 'Every set shows the weight and reps to beat', 'Targets on every set'], progress: ['Not seeing progress', 'PRs and charts show each lift going up', 'PRs and charts for every lift'], habit: ['Showing up every week', 'A weekly goal, streaks and friends who see you train', 'A weekly goal and streaks'], start: ['Not sure where to start', 'A plan built for your days and experience', 'A plan you can start today'] };
// The answers live on this phone until the account exists, so closing Safari halfway doesn't lose them.
const obSave = () => { try { if (obNeedAccount() && OB) { const { importFile, ...o } = OB; localStorage.setItem('jd-ob', JSON.stringify(o)); } } catch (e) {} };
const obFresh = () => ({ step: 0, name: firstName() === 'there' ? '' : firstName(), unit: 'kg', w: '', gw: '', h: '', goal: null, gender: null, why: null, days: null, exp: 'some', block: null, t0: Date.now(), theme: theme(), plan: null, prefs: { sound: true, music: true, push: !!(HOSTED && pushReady()), autoRest: true, wake: true, weigh: true, confetti: true, rest: 120, bar: 1, steps: 10000, targets: true } });
const obLoad = () => { try { const o = obNeedAccount() ? JSON.parse(localStorage.getItem('jd-ob')) : null; return o && typeof o === 'object' && !Array.isArray(o) ? obClean(o) : null; } catch (e) { return null; } };
// A saved intro from an older version or a half-written save gave new users a blank screen (break test, 10 Dec):
// rebuild it on fresh defaults and drop every answer that isn't one of the choices.
function obClean(o) {
  const d = obFresh(), r = { ...d, ...o, prefs: { ...d.prefs, ...(o.prefs && typeof o.prefs === 'object' && !Array.isArray(o.prefs) ? o.prefs : {}) } };
  delete r.importFile; r.step = Number.isInteger(r.step) && r.step >= 0 ? r.step : 0;
  if (r.unit !== 'lb') r.unit = 'kg'; if (!OB_GOALS[r.goal]) r.goal = null; if (!OB_WHY[r.why]) r.why = null; if (!OB_EXP[r.exp]) r.exp = 'some';
  if (!OB_BLOCK[r.block]) r.block = null; if (!OB_GENDER.some(([g]) => g === r.gender)) r.gender = null; if (!OB_DAYS[r.days - 1]) r.days = null;
  if (!(typeof r.where === 'string' && (r.where === 'gym' || ROUTINES[r.where]))) r.where = null; if (!THEMES.some(t => t.k === r.theme)) r.theme = d.theme;
  if (!(r.gymB === 'other' || GYM_CHAINS.includes(r.gymB))) r.gymB = null; for (const k of ['gymA', 'gymN']) r[k] = typeof r[k] === 'string' ? r[k].slice(0, 60) : '';
  for (const k of ['name', 'w', 'gw', 'h']) r[k] = typeof r[k] === 'string' ? r[k].slice(0, k === 'name' ? 40 : 8) : '';
  const keep = OB; OB = r; try { if (r.plan && !obPlanList().some(([k]) => k === r.plan)) r.plan = null; } catch (e) { r.plan = null; } OB = keep;
  return r;
}
// No account yet (Job, 8 Dec): "Not now" on the last intro step keeps the log on this phone only. Friends, posts and
// backups need an account; making one later moves everything into it (guestMove). Signing in to an existing account
// opens that account and leaves the phone-only log alone (it comes back after signing out).
const GUEST_KEY = 'jobdone.v1:guest';
const isGuest = () => { try { return HOSTED && !USER && !DEMO && localStorage.getItem('jd-guest') === '1'; } catch (e) { return false; } };
function guestStart() {
  LS_KEY = GUEST_KEY; mode = 'local'; DB = null; const c = lsLoad(); if (!c || !c.S) return false;
  S = c.S; A = c.A || null; REST = restLoad(); renameLifts(S, A); UI = c.UI || UI; ready = true; $('#app').innerHTML = ''; render(); maybePrompt(); return true;
}
function guestMove() { // called with LS_KEY already set to the new account
  try {
    if (localStorage.getItem('jd-guest-move') !== '1') return; const raw = localStorage.getItem(GUEST_KEY), o = raw && JSON.parse(raw);
    if (o && o.S && !localStorage.getItem(LS_KEY)) {
      localStorage.setItem(LS_KEY, raw); const a = localStorage.getItem(GUEST_KEY + ':a'); if (a) localStorage.setItem(LS_KEY + ':a', a);
      localStorage.setItem(LS_KEY + ':pending', JSON.stringify(['jd/meta', 'jd/weights', 'jd/steps', 'jd/active', ...new Set(Object.values(o.S.workouts || {}).map(w => monthPath(w.date)))]));
    }
    for (const k of [GUEST_KEY, GUEST_KEY + ':a', GUEST_KEY + ':pending', 'jd-guest', 'jd-guest-move']) localStorage.removeItem(k);
  } catch (e) {}
}
function guestSave() {
  const t0 = Date.now();
  openSheet(`<div class="stack"><div class="eyebrow">Free account</div><h2 class="m0">Back up your log</h2>
    <p class="m0 f15 sec">Right now everything is saved on this phone only. With an account it’s backed up every day, opens on any phone, and you can add friends and train together.</p>
    <div class="field"><label for="gs-em">Email</label><input class="input" id="gs-em" type="email" inputmode="email" autocomplete="email" placeholder="you@example.com"></div>
    <div class="field"><label for="gs-pw">Password</label><input class="input" id="gs-pw" type="password" autocomplete="new-password" placeholder="At least 8 characters"></div>
    <label class="g2 row cap si-age"><input type="checkbox" id="gs-age" class="cbox"><span>I’m 13 or older and I agree to the <a href="privacy.html" target="_blank" rel="noopener">Privacy Policy</a> and <a href="terms.html" target="_blank" rel="noopener">Terms</a></span></label>
    <input id="gs-web" tabindex="-1" autocomplete="off" class="hp" aria-hidden="true">
    <button class="btn primary block" id="gs-go">Create account</button>
    <div class="c-neg cap" id="gs-msg" role="alert" style="min-height:18px"></div>
    <button class="self-c link" id="gs-in">I already have an account</button></div>`, { label: 'Back up your log', mount: (b, sh) => {
    const go = b.querySelector('#gs-go'), msg = t => { b.querySelector('#gs-msg').textContent = t; };
    b.querySelector('#gs-in').onclick = () => { closeSheet(sh); lsSave(); renderSignIn('start'); };
    go.onclick = async () => {
      if (go.disabled) return;
      const em = b.querySelector('#gs-em').value.trim(), pw = b.querySelector('#gs-pw').value;
      if (!/^\S+@\S+\.\S+$/.test(em)) return msg('Enter your email address.'); if (pw.length < 8) return msg('Use a password of at least 8 characters.');
      if (!b.querySelector('#gs-age').checked) return msg('Please confirm you’re 13 or older and agree to the Privacy Policy and Terms.');
      go.disabled = true; go.textContent = 'Creating…'; lsSave();
      const er = await signUp(em, pw, S.profile.name || '', b.querySelector('#gs-web').value, Date.now() - t0);
      if (er) { go.disabled = false; go.textContent = 'Create account'; return msg(er); }
      try { localStorage.setItem('jd-guest-move', '1'); } catch (e) {}
      const { error } = await SB.auth.signInWithPassword({ email: em, password: pw });
      if (error) { try { localStorage.removeItem('jd-guest-move'); } catch (e) {} go.disabled = false; go.textContent = 'Create account'; return msg('Account made, but signing in failed. Try I already have an account.'); }
      closeSheet(sh); toast('Your log is backed up now.');
    };
  } });
}
// Creates an account with the signup function (no confirmation email). Returns an error message, or '' when it worked.
// Recovery code (v199, Job 15 Nov): no reset emails can be sent, so each account has a one-time code to save.
function openRecover(email, done) {
  const sh = openSheet(`<div class="stack"><h2>Forgot password</h2>
    <p class="m0 f15 sec">Use the recovery code you saved when you made your account.</p>
    <div class="field"><label for="rc-em">Email</label><input class="input" id="rc-em" type="email" inputmode="email" autocomplete="email" value="${esc(email || '')}"></div>
    <div class="field"><label for="rc-code">Recovery code</label><input class="input num" id="rc-code" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="XXXX-XXXX-XXXX" maxlength="16"></div>
    <div class="field"><label for="rc-pw">New password</label><input class="input" id="rc-pw" type="password" autocomplete="new-password" placeholder="At least 8 characters"></div>
    <input id="rc-web" tabindex="-1" autocomplete="off" class="hp" aria-hidden="true">
    <button class="btn primary block" id="rc-go">Set new password</button>
    <div class="c-neg cap" id="rc-msg" role="alert" style="min-height:18px"></div>
    <p class="m0 cap">No code? Ask whoever shared Job’s Done with you to reset it.</p></div>`, { label: 'Forgot password', mount: b => {
    const go = b.querySelector('#rc-go'), msg = t => { b.querySelector('#rc-msg').textContent = t; };
    go.onclick = async () => {
      if (go.disabled) return;
      const em = b.querySelector('#rc-em').value.trim(), code = b.querySelector('#rc-code').value.trim(), pw = b.querySelector('#rc-pw').value;
      if (!/^\S+@\S+\.\S+$/.test(em)) return msg('Enter your email address.'); if (code.replace(/[^a-z0-9]/gi, '').length !== 12) return msg('The code has 12 letters and numbers.'); if (pw.length < 8) return msg('Use a password of at least 8 characters.');
      go.disabled = true; go.textContent = 'Checking…';
      try {
        const res = await fetch(CFG.supabaseUrl.replace(/\/$/, '') + '/functions/v1/recover', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: em, code, password: pw, website: b.querySelector('#rc-web').value }) });
        const j = await res.json().catch(() => ({}));
        if (!res.ok) { go.disabled = false; go.textContent = 'Set new password'; return msg(j.error || 'Couldn’t change it. Try again.'); }
        closeSheet(sh); done(em);
      } catch (e) { go.disabled = false; go.textContent = 'Set new password'; msg('No connection. Check your connection and try again.'); }
    };
  } });
}
// Shown once to anyone signed in without a code (new accounts and existing ones), and from Me → Account.
async function recoverySheet(fresh) {
  let c; try { c = await gymRpc('jobdone_recovery_make'); } catch (e) { return fresh ? null : toast('Couldn’t make a code. Check your connection.'); }
  const sh = openSheet(`<div class="stack"><div class="eyebrow">Recovery code</div><h2 class="m0">Save this code</h2>
    <p class="m0 f15 sec">If you forget your password, this code lets you set a new one. Take a screenshot or keep it in your notes. It works once${fresh ? '' : ', and your old code no longer works'}.</p>
    <div class="card tc"><b class="num" style="font-size:28px;letter-spacing:.08em">${esc(c)}</b></div>
    <button class="btn block" id="rc-copy">Copy code</button><button class="btn primary block" data-a="closeSheet">I saved it</button></div>`, { label: 'Recovery code', mount: b => {
    b.querySelector('#rc-copy').onclick = async () => { try { await navigator.clipboard.writeText(c); copiedBtn(b.querySelector('#rc-copy')); } catch (e) { toast('Couldn’t copy. Take a screenshot instead.'); } };
  } });
  return sh;
}
let RC_ASKED = false;
function recoveryCheck() {
  if (RC_ASKED || !HOSTED || !USER || DEMO) return;
  if (SHEETS.length || (A && A.open)) { setTimeout(recoveryCheck, 15000); return; } // never on top of another sheet or a workout
  RC_ASKED = true;
  gymRpc('jobdone_recovery_has').then(has => { if (has === false) recoverySheet(true); }).catch(() => { RC_ASKED = false; });
}
// Bot check on sign-up (Cloudflare Turnstile, free). Most people never see it; a suspicious browser gets one tap.
// The site key is public. The server checks the token only once TURNSTILE_SECRET is set in Supabase.
const TS_KEY = '0x4AAAAAAGA4CYzs6e_NfdC1';
function tsToken() {
  return new Promise(res => {
    const done = t => { clearTimeout(to); const b = document.getElementById('ts-box'); if (b) b.innerHTML = ''; res(t || ''); }, to = setTimeout(() => done(''), 60000); // a minute to tap it if asked
    const go = () => { try { let box = document.getElementById('ts-box'); if (!box) { box = document.createElement('div'); box.id = 'ts-box'; document.body.appendChild(box); }
      box.innerHTML = ''; window.turnstile.render(box, { sitekey: TS_KEY, appearance: 'interaction-only', callback: done, 'error-callback': () => done(''), 'timeout-callback': () => done('') }); } catch (e) { done(''); } };
    if (window.turnstile) return go();
    const sc = document.createElement('script'); sc.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'; sc.async = true; sc.onload = go; sc.onerror = () => done(''); document.head.appendChild(sc);
  });
}
async function signUp(email, password, name, website, ms) {
  try {
    const ts = await tsToken();
    const r = await fetch(CFG.supabaseUrl.replace(/\/$/, '') + '/functions/v1/signup', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password, name, age: true, website, ms, ts }) });
    const j = await r.json().catch(() => ({}));
    return r.ok ? '' : j.error || 'Couldn’t create the account. Try again.';
  } catch (e) { return 'No connection. Check your connection and try again.'; }
}
const OB_GENDER = [['m', 'Male'], ['f', 'Female'], ['x', 'Other'], ['n', 'Prefer not to say']];
const OB_WHY = { conf: ['Feel more confident', 'In the gym and outside it'], health: ['Health and energy', 'Feel better day to day'], mirror: ['Like what I see', 'Look the way I want to'], sport: ['Do better at a sport', 'Stronger, faster, fewer injuries'], head: ['Clear my head', 'An hour that’s just for me'], prove: ['Prove it to myself', 'Stick with something and see it pay off'] };
const OB_GOALS = { muscle: ['Build muscle', 'More size, rep ranges in the middle'], strength: ['Get stronger', 'Heavier lifts, fewer reps'], lean: ['Get leaner', 'Keep your strength while your weight drops'], fit: ['Stay fit', 'Train regularly and feel good'] };
const OB_EXP = { new: ['New to lifting', 'Less than 6 months', 8, 12], some: ['Some experience', '6 months to 2 years', 6, 10], pro: ['Experienced', 'More than 2 years', 5, 8] };
const OB_DAYS = [[1, 'Once a week', 'A full-body session to keep things ticking'], [2, '2 days a week', 'Full body, twice'], [3, '3 days a week', 'The classic starting point'], [4, '4 days a week', 'Upper and lower, twice each'], [5, '5 days a week', 'Room for a split per muscle group'], [6, '6 days a week', 'Push, pull and legs, twice'], [7, 'Every day', 'Make sure some days are light']];
const obPlan = () => OB.where && OB.where !== 'gym' && ROUTINES[OB.where] ? `r-${OB.where}-${OB.where === 'db' && (OB.days || 3) <= 2 ? 1 : 0}` : !OB.days || OB.days <= 2 ? 'fb' : OB.days >= 5 ? 'ppl' : OB.days === 4 ? 'ul' : OB.exp === 'new' ? 'fb' : 'ppl';
// A plan key is a gym preset (TEMPLATES) or a routine from "where you train" (r-home-0 and so on).
const obPlanDef = k => { if (TEMPLATES[k]) return TEMPLATES[k]; const m = /^r-(\w+)-(\d)$/.exec(k || ''), r = m && ROUTINES[m[1]], x = r && r.p[+m[2]]; return x ? { n: x[0], d: x[1], s: x[2] } : TEMPLATES.ppl; };
const obPlanList = () => OB.where && OB.where !== 'gym' && ROUTINES[OB.where] ? ROUTINES[OB.where].p.map((x, i) => [`r-${OB.where}-${i}`, { n: x[0], d: x[1], s: x[2] }]) : Object.entries(TEMPLATES);
function obTour() {
  const mock = (cls, inner) => `<div class="ob-mock ${cls}">${inner}</div>`;
  const shot = (f, alt) => `<div class="ob-mock ob-shot"><img src="ob/${f}.webp" alt="${alt}" decoding="async"></div>`;
  const slides = [
    ['Log a set in two taps', 'Last time’s numbers sit next to every set. Tap kg and load plates onto a bar instead of doing maths.', shot('log', 'A lift with three sets logged')],
    ['Beat last time, every time', 'A target for each lift and a message after every set. Rest starts by itself.', shot('rest', 'The rest timer after a set')],
    ['Watch yourself get stronger', 'PRs, a monthly report card and a weight vs strength chart show what is working.', shot('chart', 'Weight vs strength chart')],
    ['Show it off', 'When you finish you see what you beat, your PRs, and a recap card to share or post.', shot('done', 'The finish page')],
    ['Train with friends', 'Scan a friend’s QR to add them. Start a party of up to 6 and see each other’s sets live, or take turns on one machine. Your workouts show up in their feed.',
      mock('m-off', `<div class="m-pill"><i class="m-dot"></i>Training with Sam · 7 sets</div><div class="m-pill"><i class="m-dot"></i>Ria · trained Pull · 3 of 4</div><div class="m-cap">12 weeks in a row together</div>`)],
    ['Level up your card', 'Sets, PRs and full weeks earn XP. Your ID card goes from Bronze to Gold, Holo and a Black card, and you collect stamps and a card for each lift.',
      mock('m-off', `<div class="m-pill"><i class="m-dot"></i>Gold · 16,300 XP</div><div class="m-pill"><i class="m-dot"></i>Stamp: 5 AM club</div><div class="m-cap">Top of your gym this week gets the crown</div>`)],
    ['No signal? Keep lifting', 'Gym basement or flight mode, it still logs. Your sets sync when you’re back online, and your account is backed up every day.',
      mock('m-off', `<div class="m-pill"><i class="m-dot off"></i>Offline · 3 sets saved on this phone</div><div class="m-pill"><i class="m-dot"></i>Back online · All synced</div><div class="m-cap">Daily backup · kept for 14 days</div>`)],
  ];
  return `<div class="ob-tour" id="ob-tour">${slides.map(([t, d, m]) => `<section class="ob-slide">${m}<h2>${t}</h2><p class="sec">${d}</p></section>`).join('')}</div>
    <div class="ob-dots" id="ob-dots">${slides.map((_, i) => `<i class="${i ? '' : 'on'}"></i>`).join('')}</div>`;
}
function obBody(k) {
  if (k === 'hook') return `<div class="ob-hero ob-hook"><div class="row g2 wm-row"><div class="wordmark">Job’s <span>Done</span></div><span class="beta-pill">Early beta</span></div><h1>Stop guessing what to do at the gym</h1><p>Answer a few questions and get a plan that fits your week. Every session shows what to lift and when to go heavier.</p>
    <div class="ob-mock ob-shot"><img src="ob/log.webp" alt="A lift with last time’s numbers and today’s targets" decoding="async"></div></div>`;
  if (k === 'tour') return `<h1 class="ob-t">Here’s what you get</h1>${obTour()}`;
  if (k === 'try') { // the first lift of their new plan, logged for real in two taps (nothing is saved)
    const pd = obPlanDef(OB.plan || obPlan()), sp = (pd.s || [])[0] || ['Workout', ['Chest Fly']], lift = sp[1][0];
    const [, , lo, hi] = OB_EXP[OB.exp] || OB_EXP.some, kg = OB.unit === 'lb' ? 45 : 20, step = OB.unit === 'lb' ? 5 : 2.5, u = OB.unit === 'lb' ? 'lb' : 'kg';
    const t = OB.tried || 0, row = i => `<div class="ob-tr${i < t ? ' done' : ''}"><span class="num">${i + 1}</span><b class="num">${kg}</b><b class="num">${hi}</b><button class="ob-tick" data-try="${i}" aria-label="Log set ${i + 1}" aria-pressed="${i < t}" ${i === t ? '' : 'disabled'}>${I.check}</button></div>`;
    return `<h1 class="ob-t">${t ? t >= 3 ? 'That’s the whole lift' : 'Nice. Again.' : 'Log your first set'}</h1><p class="sec ob-s">${t ? 'Two taps a set. The rest timer starts by itself.' : 'Your plan starts with ' + esc(sp[0]) + '. Tap ✓ when the set is done.'}</p>
    <div class="ob-try"><div class="ob-try-h"><span class="eyebrow">${esc(sp[0])} · lift 1</span><b>${esc(lift)}</b></div><div class="ob-tr ob-tr-h"><span>Set</span><span>${u}</span><span>Reps</span><span></span></div>${[0, 1, 2].map(row).join('')}
    ${t ? `<div class="ob-try-r" role="status"><span class="cap">Rest</span><b class="num">2:00</b></div>` : ''}
    ${t >= 3 ? `<div class="ob-try-n"><span class="eyebrow">Next time</span><b class="num">${kg + step} ${u} × ${lo}</b><span class="cap">You hit ${hi} reps on every set, so the weight goes up.</span></div>` : ''}</div>`;
  }
  if (k === 'gymat') return `<h1 class="ob-t">Which gym do you go to?</h1><p class="sec ob-s">We’ll load the machines it usually has, so your workouts fit your gym. You can fix the list later.</p>
    <div class="field"><label for="ob-gb">Gym</label><select class="input" id="ob-gb"><option value="">Pick your gym</option>${GYM_CHAINS.map(c => `<option ${OB.gymB === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}<option value="other" ${OB.gymB === 'other' ? 'selected' : ''}>Another gym</option></select></div>
    ${OB.gymB === 'other' ? `<div class="field"><label for="ob-gn">Gym name</label><input class="input" id="ob-gn" maxlength="60" autocomplete="off" value="${esc(OB.gymN || '')}" placeholder="e.g. Iron Temple"></div>` : ''}
    ${OB.gymB ? `<div class="field"><label for="ob-ga">${OB.gymB === 'other' ? 'Area (optional if it has one place)' : 'Area or branch'}</label><input class="input" id="ob-ga" maxlength="60" autocomplete="off" value="${esc(OB.gymA || '')}" placeholder="e.g. Bonifacio Global City"></div>` : ''}`;
  if (k === 'block') return `<h1 class="ob-t">What gets in the way most?</h1><p class="sec ob-s">Pick the one that sounds most like you.</p>
    <div class="tmpl">${Object.entries(OB_BLOCK).map(([b, [n, d]]) => `<button data-block="${b}" class="${OB.block === b ? 'on' : ''}"><b>${n}</b><span>${d}</span></button>`).join('')}</div>`;
  if (k === 'account') return `<h1 class="ob-t">Save your plan</h1><p class="sec ob-s">Your plan is ready. Create your account so it and every set you log are saved, on any phone you sign in on.</p>
    <div class="field"><label for="ob-name">First name <span class="cap">(optional, friends see it)</span></label><input class="input" id="ob-name" maxlength="40" value="${esc(OB.name || '')}" autocomplete="given-name" autocapitalize="words"></div>
    <div class="field"><label for="ob-em">Email</label><input class="input" id="ob-em" type="email" maxlength="254" inputmode="email" autocomplete="email" placeholder="you@example.com" value="${esc(OB.email || '')}"></div>
    <div class="field"><label for="ob-pw">Password</label><div class="pw-wrap"><input class="input" id="ob-pw" type="password" maxlength="72" autocomplete="new-password" placeholder="At least 8 characters"><button type="button" class="pw-eye link" id="ob-eye" aria-label="Show password">Show</button></div></div>
    <label class="g2 row cap si-age"><input type="checkbox" id="ob-age" class="cbox"><span>I’m 13 or older and I agree to the <a href="privacy.html" target="_blank" rel="noopener">Privacy Policy</a> and <a href="terms.html" target="_blank" rel="noopener">Terms</a>.</span></label>
    <input id="ob-web" name="website" tabindex="-1" autocomplete="off" class="hp" aria-hidden="true">
    <p class="m0 cap">You stay signed in. Two-step sign-in is optional in Settings → Account.</p>`;
  if (k === 'unit') return `<h1 class="ob-t">Kilos or pounds?</h1><p class="sec ob-s">For every weight you log. You can switch later in Settings.</p>
    <div class="tmpl">${[['kg', 'Kilograms', 'kg'], ['lb', 'Pounds', 'lb']].map(([u, n, d]) => `<button data-unit="${u}" class="${OB.unit === u ? 'on' : ''}"><b>${n}</b><span>${d}</span></button>`).join('')}</div>`;
  // Name and height moved out (Dec 2026 reel): name is asked with the account, height lives in Me.
  if (k === 'you') return `<h1 class="ob-t">What do you weigh?</h1><p class="sec ob-s">Both optional. They start your body weight chart. Only you can see them.</p>
    <div class="grid2"><div class="field"><label for="ob-w">Weight today (${OB.unit})</label><input class="input num" id="ob-w" inputmode="decimal" value="${esc(OB.w)}" placeholder="Optional"></div>
    <div class="field"><label for="ob-gw">Goal weight (${OB.unit})</label><input class="input num" id="ob-gw" inputmode="decimal" value="${esc(OB.gw)}" placeholder="Optional"></div></div>`;
  if (k === 'gender') return `<h1 class="ob-t">First, what’s your gender?</h1><p class="sec ob-s">Only you can see this.</p>
    <div class="tmpl">${OB_GENDER.map(([g, n]) => `<button data-gender="${g}" class="${OB.gender === g ? 'on' : ''}"><b>${n}</b></button>`).join('')}</div>`;
  if (k === 'why') { const g = (OB_GOALS[OB.goal] || OB_GOALS.muscle)[0].toLowerCase();
    return `<h1 class="ob-t">Why do you want to ${esc(g)}?</h1><p class="sec ob-s">The real reason helps on the days you don’t feel like going.</p>
    <div class="tmpl">${Object.entries(OB_WHY).map(([w, [n, d]]) => `<button data-why="${w}" class="${OB.why === w ? 'on' : ''}"><b>${n}</b><span>${d}</span></button>`).join('')}</div>`; }
  if (k === 'goal') return `<h1 class="ob-t">What’s your main goal?</h1><p class="sec ob-s">It sets your rep ranges and the plan we suggest.</p>
    <div class="tmpl">${Object.entries(OB_GOALS).map(([g, [n, d]]) => `<button data-goal="${g}" class="${OB.goal === g ? 'on' : ''}"><b>${n}</b><span>${d}</span></button>`).join('')}</div>`;
  if (k === 'days') return `<h1 class="ob-t">How often do you plan to train?</h1><p class="sec ob-s">Be realistic. This sets your weekly goal and the plan we suggest. You can change it any time.</p>
    <div class="tmpl">${OB_DAYS.map(([n, t, d]) => `<button data-days="${n}" class="${OB.days === n ? 'on' : ''}"><b>${t}</b><span>${d}</span></button>`).join('')}</div>`;
  if (k === 'where') { const tiles = [['gym', 'Gym', 'Machines and free weights'], ...Object.entries(ROUTINES).map(([x, r]) => [x, r.n, r.d])];
    return `<h1 class="ob-t">Where do you train?</h1><p class="sec ob-s">Your plan uses what you have. You can add more splits for other places later.</p>
    <div class="rc-grid">${tiles.map(([x, n, d]) => `<button class="rc-tile ${(OB.where || 'gym') === x ? 'on' : ''}" data-where="${x}"><span class="rc-t"><b>${esc(n)}</b><span class="cap">${esc(d)}</span></span><span class="rc-ic">${rcIcon(x)}</span></button>`).join('')}</div>`; }
  if (k === 'exp') return `<h1 class="ob-t">How long have you been lifting?</h1><p class="sec ob-s">Newer lifters get higher reps to learn the moves. You can change any target later.</p>
    <div class="tmpl">${Object.entries(OB_EXP).map(([e, [n, d, lo, hi]]) => `<button data-exp="${e}" class="${OB.exp === e ? 'on' : ''}"><b>${n}</b><span>${d} · ${lo} to ${hi} reps</span></button>`).join('')}</div>`;
  if (k === 'theme') return `<h1 class="ob-t">Pick your look</h1><p class="sec ob-s">Tap one to try it on this screen. Each theme has its own scenery and its own voice when you finish a set. You can switch any time in Settings.</p>
    <div class="ob-themes">${THEMES.map(t => `<button data-th="${t.k}" class="${OB.theme === t.k ? 'on' : ''}"><i class="thp thp-${t.k}"></i><b>${t.name}</b><em class="ob-desc">${t.desc}</em><span>“${esc(pick(THEME_MSG[t.k].great))}”</span></button>`).join('')}</div>`;
  if (k === 'prefs') {
    const P = OB.prefs, row = (f, t, d) => `<div class="xr"><span class="grow">${t}<span class="s">${d}</span></span>${swi(!!P[f], '', `data-pf="${f}"`)}</div>`;
    return `<h1 class="ob-t">Sounds and alerts</h1><p class="sec ob-s">Pick what you want. You can change any of these later in Settings.</p>
    <section><div class="sgh">Sound</div><div class="sgrp">${row('sound', 'Sounds', 'A short chime when you finish a set or a rest. Plays over your music. Turn silent mode off to hear it')}</div></section>
    ${HOSTED ? `<section><div class="sgh">Notifications</div><div class="sgrp">${row('push', 'Rest finished', pushReady() ? 'A notification when the timer ends, even when your phone is locked' : 'Available once Job’s Done is on your Home Screen. Turn it on later in Settings')}</div></section>` : ''}
    <section><div class="sgh">Reminders</div><div class="sgrp">${row('weigh', 'Daily weigh-in', 'Asks for your weight the first time you open the app each day')}</div></section>
    <section><div class="sgh">During workouts</div><div class="sgrp">${row('autoRest', 'Start rest automatically', 'The timer starts when you tick off a set')}
    ${row('wake', 'Keep screen awake', 'While a workout is open')}
    ${row('confetti', 'Celebrations', 'Confetti for PRs and finished workouts')}</div></section>`;
  }
  if (k === 'train') {
    const P = OB.prefs, seg = (f, opts) => `<div class="seg">${opts.map(([v, l]) => `<button data-pv="${f}" data-v="${v}" class="${String(P[f]) === String(v) ? 'on' : ''}">${l}</button>`).join('')}</div>`;
    return `<h1 class="ob-t">How you train</h1><p class="sec ob-s">A few defaults for your workouts. All of them live in Settings if you change your mind.</p>
    <div class="field"><span class="lbl">Rest between sets</span>${seg('rest', [[90, '1:30'], [120, '2:00'], [180, '3:00'], [240, '4:00'], [300, '5:00']])}</div>
    <div class="field"><span class="lbl">How you count weight on a barbell</span>${seg('bar', [[0, 'Plates only'], [1, 'Include the bar']])}<p class="m0 mt1 cap">${OB.unit === 'lb' ? (P.bar ? 'Two 45 lb plates on a 45 lb bar logs as 135 lb.' : 'Two 45 lb plates logs as 90 lb, whatever the bar.') : P.bar ? 'Two 20 kg plates on a 20 kg bar logs as 60 kg.' : 'Two 20 kg plates logs as 40 kg, whatever the bar.'}</p></div>
    <div class="field"><span class="lbl">Rep range <span class="cap">(optional)</span></span><p class="m0 cap">Not sure? Leave it on Auto and we’ll use your plan’s range.</p>${repPick(P.repLo, P.repHi, 'ob')}</div>
    <div class="field"><span class="lbl">Daily step goal</span>${seg('steps', [[6000, '6k'], [8000, '8k'], [10000, '10k'], [12000, '12k'], [15000, '15k']])}</div>
    <div class="sgrp"><div class="xr"><span class="grow">Today’s targets<span class="s">Suggests the weight and reps to beat last time on every set</span></span>${swi(!!P.targets, '', 'data-pf="targets"')}</div></div>`;
  }
  const rec = obPlan();
  return `<h1 class="ob-t">Pick a starting plan</h1><p class="sec ob-s">You said ${OB_DAYS[(OB.days || 3) - 1][1].toLowerCase()}${OB.where && OB.where !== 'gym' && ROUTINES[OB.where] ? ', ' + ROUTINES[OB.where].n.toLowerCase() : ''}, so we’ve suggested one. Every split can be renamed and edited later.</p>
    <details class="card ob-imp" ${OB.importFile ? 'open' : ''}><summary class="link">Coming from Strong, Hevy or another app? Bring your history</summary><div class="mt3 stack">
      <p class="m0 cap">In your old app, find Export data in its settings and save your workouts as a CSV file, then choose it here. Your history, PRs and charts start where you left off.</p>
      <label class="btn block" for="ob-file">${OB.importFile ? 'Chosen: ' + esc(OB.importFile.name) : 'Choose CSV file'}</label><input type="file" id="ob-file" accept=".csv,text/csv" hidden>
      <p class="m0 cap">${OB.importFile ? 'It will be added when you tap Start training.' : 'You can also import later in Settings → Import workouts from CSV.'}</p>
      <p class="m0 cap">Have a Job’s Done backup (a JSON file from Settings → Export)?</p>
      <label class="btn block" for="wl-file">Restore a backup</label><input type="file" id="wl-file" accept=".json,.csv,application/json,text/csv" data-in="wlFile" hidden></div></details>
    <div class="tmpl">${obPlanList().map(([k2, t]) => `<button data-t="${k2}" class="${(OB.plan || rec) === k2 ? 'on' : ''}"><b>${esc(t.n)}${k2 === rec ? ' <em class="ob-rec">Suggested</em>' : ''}</b><span>${esc(t.d)}</span></button>`).join('')}</div>
`;
}
// Shown for a moment before the plan step: says back what the questions picked, then the plan appears.
function obBuilding() {
  const body = $('#app .ob-body'), nx = $('#ob-next'); if (!body || !nx) return;
  const [, , lo, hi] = OB_EXP[OB.exp] || OB_EXP.some, still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const lines = [...(OB_GOALS[OB.goal] ? [OB_GOALS[OB.goal][0] + (OB_WHY[OB.why] ? ' · ' + OB_WHY[OB.why][0].toLowerCase() : '')] : []), OB_DAYS[(OB.days || 3) - 1][1], OB_EXP[OB.exp][0] + ' · ' + lo + '–' + hi + ' reps', 'Picking lifts for ' + obPlanDef(OB.plan || obPlan()).n, ...(OB_BLOCK[OB.block] ? [OB_BLOCK[OB.block][2]] : [])];
  body.innerHTML = `<div class="ob-eb">Step ${OB.step + 1} of ${OB_STEPS.length} · ${OB_NAMES.plan}</div><h1 class="ob-t">Building your plan</h1>
    <ul class="ob-build">${lines.map((l, i) => `<li style="--i:${i}">${esc(l)}</li>`).join('')}</ul>`;
  nx.disabled = true;
  setTimeout(() => { if (OB_STEPS[OB.step] === 'plan' && $('#app .ob-build')) { OB.dir = 1; renderWelcomePublic(); OB.dir = 0; } }, still ? 700 : 1600);
}
const obPushAsk = async () => USER ? pushOn() : (await Notification.requestPermission().catch(() => 'denied')) === 'granted';
// Last intro step: make the account, sign in, then connect() sees OB.ready and saves the plan into it (obFinish).
async function obAccount(err) {
  const em = ($('#ob-em').value || '').trim(), pw = $('#ob-pw').value, b = $('#ob-next'); OB.email = em;
  if (!/^\S+@\S+\.\S+$/.test(em)) return err('Enter your email address.');
  if (pw.length < 8) return err('Use a password of at least 8 characters.');
  if (!$('#ob-age').checked) return err('Please confirm you’re 13 or older and agree to the Privacy Policy and Terms.');
  b.disabled = true; b.textContent = 'Saving your plan…'; obSave();
  const back = m => { b.disabled = false; b.textContent = 'Save my plan'; err(m); };
  const er = await signUp(em, pw, OB.name, $('#ob-web').value, Date.now() - (OB.t0 || 0)); if (er) return back(er);
  OB.ready = true;
  const { error } = await SB.auth.signInWithPassword({ email: em, password: pw });
  if (error) { OB.ready = false; return back(/invalid login/i.test(error.message) ? 'Couldn’t create the account. If you already have one, sign in instead from the first screen.' : /rate/i.test(error.message) ? 'Too many tries. Wait a minute, then try again.' : error.message); }
}
let obAt = 0, obAtStep = -1;
function renderWelcomePublic() {
  if (!OB) OB = obLoad() || obFresh();
  OB_STEPS = obSteps(); // after OB loads: the gym step only shows for gym-goers
  OB.step = Math.min(OB.step, OB_STEPS.length - 1); obSave();
  if (OB.step !== obAtStep) { obAtStep = OB.step; obAt = Date.now(); }
  const k = OB_STEPS[OB.step], last = OB.step === OB_STEPS.length - 1;
  if (k === 'theme') { document.documentElement.classList.remove('ob-on'); applyTheme(OB.theme); } else { document.documentElement.classList.add('ob-on'); document.documentElement.dataset.theme = 'mono'; delete document.documentElement.dataset.tod; }
  const next = k === 'hook' ? 'Build my plan' : k === 'tour' ? 'Next' : k === 'account' ? 'Save my plan' : last ? 'Start training' : 'Continue';
  // The second button keeps its space on every step so the main one never moves (Continue in the same spot).
  const alt = k === 'hook' && obNeedAccount() ? '<button class="self-c link" id="ob-have">I already have an account</button>' : k === 'account' ? '<button class="self-c link" id="ob-skip">Not now, keep it on this phone</button>' : k === 'gymat' ? '<button class="self-c link" id="ob-gskip">Skip, I train at home</button>' : '<button class="self-c link" tabindex="-1" aria-hidden="true" style="visibility:hidden">I already have an account</button>';
  $('#app').innerHTML = `<main id="screen" class="ob"><div class="ob-top"><button class="back ${OB.step ? '' : 'hide'}" id="ob-back" aria-label="Back">${I.left}</button><div class="ob-prog"><i style="width:${(OB.step + 1) / OB_STEPS.length * 100}%"></i></div></div>
    <div class="ob-body stack${OB.dir ? (OB.dir > 0 ? ' ob-in' : ' ob-in-back') : ''}" data-k="${k}"><div class="ob-eb">Step ${OB.step + 1} of ${OB_STEPS.length} · ${OB_NAMES[k]}</div>${obBody(k)}</div>
    <div class="ob-foot"><div class="ob-err cap" id="ob-err"></div><button class="mh52 f17 btn primary block" id="ob-next">${next}</button>${alt}</div></main>`;
  const q = x => $('#app').querySelector(x), qa = x => $('#app').querySelectorAll(x);
  const keep = () => { const f = id => { const e = q(id); return e ? e.value.trim() : null; }; for (const [id, key] of [['#ob-name', 'name'], ['#ob-w', 'w'], ['#ob-gw', 'gw'], ['#ob-ga', 'gymA'], ['#ob-gn', 'gymN']]) { const v = f(id); if (v != null) OB[key] = v; } };
  const go = d => { keep(); OB.step = Math.max(0, Math.min(OB_STEPS.length - 1, OB.step + d)); OB.dir = d; renderWelcomePublic(); OB.dir = 0; const sc = $('#screen'); if (sc) sc.scrollTop = 0;
    // Nov 2026: a short "building your plan" moment between the questions and the plan, the first time only.
    if (d > 0 && OB_STEPS[OB.step] === 'plan' && !OB.built) { OB.built = true; obBuilding(); } };
  q('#ob-back').onclick = () => go(-1);
  qa('#app input').forEach(i => i.addEventListener('input', () => { const e = q('#ob-err'); if (e) e.textContent = ''; }));
  const hv = q('#ob-have'); if (hv) hv.onclick = () => renderSignIn('start');
  const sk = q('#ob-skip'); if (sk) sk.onclick = () => { try { localStorage.setItem('jd-guest', '1'); } catch (e) {} LS_KEY = GUEST_KEY; mode = 'local'; DB = null; ready = true; obFinish(); };
  const pickGo = () => { qa('.tmpl button').forEach(x => x.disabled = true); setTimeout(() => { if (OB_STEPS[OB.step] === k) go(1); }, 220); }; // one-tap questions move on by themselves
  qa('[data-block]').forEach(b => b.onclick = () => { OB.block = b.dataset.block; renderWelcomePublic(); pickGo(); });
  qa('[data-gender]').forEach(b => b.onclick = () => { OB.gender = b.dataset.gender; renderWelcomePublic(); pickGo(); });
  qa('[data-why]').forEach(b => b.onclick = () => { OB.why = b.dataset.why; renderWelcomePublic(); pickGo(); });
  qa('[data-try]').forEach(b => b.onclick = () => { OB.tried = (OB.tried || 0) + 1; try { SOUNDS.rest(); } catch (e) {} buzz(20); renderWelcomePublic(); });
  const ey = q('#ob-eye'); if (ey) ey.onclick = () => { const pw = q('#ob-pw'), show = pw.type === 'password'; pw.type = show ? 'text' : 'password'; ey.textContent = show ? 'Hide' : 'Show'; ey.setAttribute('aria-label', show ? 'Hide password' : 'Show password'); };
  qa('[data-unit]').forEach(b => b.onclick = () => { OB.unit = b.dataset.unit; renderWelcomePublic(); pickGo(); });
  qa('[data-goal]').forEach(b => b.onclick = () => { OB.goal = b.dataset.goal; if (OB.goal === 'strength' && OB.exp !== 'new') OB.exp = 'pro'; renderWelcomePublic(); pickGo(); });
  qa('[data-days]').forEach(b => b.onclick = () => { OB.days = +b.dataset.days; OB.plan = null; renderWelcomePublic(); pickGo(); });
  qa('[data-exp]').forEach(b => b.onclick = () => { OB.exp = b.dataset.exp; OB.plan = null; renderWelcomePublic(); pickGo(); });
  { const gb = q('#ob-gb'); if (gb) gb.onchange = () => { keep(); OB.gymB = gb.value || null; renderWelcomePublic(); const f = q(OB.gymB === 'other' ? '#ob-gn' : '#ob-ga'); if (f) f.focus(); }; }
  { const gs = q('#ob-gskip'); if (gs) gs.onclick = () => { OB.gymB = null; go(1); }; }
  qa('[data-where]').forEach(b => b.onclick = () => { OB.where = b.dataset.where; OB.plan = null; renderWelcomePublic(); });
  qa('[data-th]').forEach(b => b.onclick = () => { OB.theme = b.dataset.th; const y = $('#screen') ? $('#screen').scrollTop : 0; renderWelcomePublic(); if ($('#screen')) $('#screen').scrollTop = y; });
  qa('[data-rr]').forEach(el => el.onchange = () => { OB.prefs[el.dataset.rr === '0' ? 'repLo' : 'repHi'] = +el.value || null; fixRR(OB.prefs, 'repLo', 'repHi'); renderWelcomePublic(); });
  qa('[data-pv]').forEach(b => b.onclick = () => { const v = +b.dataset.v; OB.prefs[b.dataset.pv] = v; renderWelcomePublic(); });
  qa('[data-pf]').forEach(b => b.onclick = async () => {
    const f = b.dataset.pf, on = !OB.prefs[f];
    if (f === 'push' && on) { if (!pushReady()) { toast('Add Job’s Done to your Home Screen first. You can turn this on later in Settings.'); return; } if (!(await obPushAsk())) return; }
    OB.prefs[f] = on; renderWelcomePublic();
  });
  qa('[data-mfa]').forEach(b => b.onclick = () => { OB.mfa = b.dataset.mfa === '1'; renderWelcomePublic(); });
  const of = q('#ob-file'); if (of) of.onchange = () => { if (of.files && of.files[0]) { OB.importFile = of.files[0]; OB.move = true; renderWelcomePublic(); } };
  qa('[data-t]').forEach(b => b.onclick = () => { OB.plan = b.dataset.t; qa('[data-t]').forEach(x => x.classList.toggle('on', x === b)); });
  const tr = q('#ob-tour'); if (tr) tr.onscroll = () => { if (!tr.isConnected) return; const i = Math.round(tr.scrollLeft / tr.clientWidth); qa('#ob-dots i').forEach((d, j) => d.classList.toggle('on', i === j)); q('#ob-next').textContent = i >= tr.children.length - 1 ? 'Continue' : 'Next'; };
  q('#ob-next').onclick = () => {
    if (OB_STEPS[OB.step] !== k || Date.now() - obAt < 400) return; /* double-tap would skip the next step */
    keep(); const err = m => { q('#ob-err').textContent = m; };
    if (k === 'tour' && tr && Math.round(tr.scrollLeft / tr.clientWidth) < tr.children.length - 1) { tr.scrollBy({ left: tr.clientWidth, behavior: smooth() }); return; }
    if (k === 'days' && !OB.days) return err('Pick how often you plan to train.');
    if (k === 'prefs' && OB.prefs.push && HOSTED && pushReady() && !(window.Notification && Notification.permission === 'granted')) { obPushAsk().then(ok => { if (!ok) OB.prefs.push = false; go(1); }); return; }
    if (k === 'gymat' && OB.gymB === 'other' && (OB.gymN || '').length < 2) return err('Type your gym’s name, or skip.');
    if (k === 'gymat' && OB.gymB && OB.gymB !== 'other' && (OB.gymA || '').length < 2) return err('Add the area or branch, or skip.');
    if (k === 'block' && !OB.block) return err('Pick the one that fits best.');
    if (k === 'gender' && !OB.gender) return err('Pick one. “Prefer not to say” is fine.');
    if (k === 'goal' && !OB.goal) return err('Pick your main goal.');
    if (k === 'why' && !OB.why) return err('Pick the one closest to your reason.');
    if (k === 'account') return obAccount(err);
    if (k === 'you') { const bad = x => { const v = parseFloat(x); return x && !(v > 20 && v < 700); }; if (bad(OB.w) || bad(OB.gw)) return err('That weight looks off. Fix it or leave it empty.'); }
    if (!last) return go(1);
    obFinish();
  };
}
const pf0 = o => o.prefs || {};
function obFinish() {
  S = freshState(); S.imported = true; S.profile.legacy = 0;
  const p = S.profile, num = x => { const v = parseFloat(x); return isNaN(v) ? null : v; };
  p.name = (OB.name || '').slice(0, 40); p.unit = OB.unit; p.weeklyTarget = OB.days || 3; p.goal = OB.goal; p.gender = OB.gender || null; p.why = OB.why || null; p.exp = OB.exp; p.theme = OB.theme; p.cliffs1 = true; p.onboarded = today();
  const fresh = !!OB.ready; if (isStandalone() || fresh) p.a2hs = today(); p.block = OB.block || null;
  if ((OB.where || 'gym') === 'gym' && OB.gymB && ((OB.gymA || '').length >= 2 || OB.gymB === 'other')) p.gymWant = { b: OB.gymB === 'other' ? OB.gymN : OB.gymB, a: (OB.gymA || '').length >= 2 ? OB.gymA : OB.gymN, ind: OB.gymB === 'other' }; // one-place gym: its name stands in as the branch // joined once there's an account (gymRefresh)
  try { localStorage.removeItem('jd-ob'); } catch (e) {}
  if (fresh && pf0(OB).push && window.Notification && Notification.permission === 'granted') setTimeout(() => pushOn(), 1500);
  if ((fresh || isGuest()) && HOSTED && !isStandalone()) setTimeout(() => openInstallGuide(true), 300); // plan is saved now, so opening from the icon and signing in loses nothing
  const pf = OB.prefs || {}; p.sound = pf.sound !== false; p.soundSilent = false; p.music2 = true; p.musicOk = true; p.restPush = !!pf.push; p.noAutoRest = pf.autoRest === false; p.noWake = pf.wake === false; p.noWeighPrompt = pf.weigh === false; p.noConfetti = pf.confetti === false; if (pf.rest) p.defaultRest = pf.rest; p.rest5 = true; if (pf.bar === 0) p.barW = 0; if (pf.steps) p.stepGoal = pf.steps; p.noTargets = pf.targets === false; if (pf.repLo && pf.repHi > pf.repLo) p.repRange = [pf.repLo, pf.repHi];
  const toKg2 = v => v == null ? null : Math.round((OB.unit === 'lb' ? v / LB : v) * 100) / 100;
  const w = toKg2(num(OB.w)), gw = toKg2(num(OB.gw)), h = num(OB.h);
  if (w) S.weights[today()] = { w, src: 'manual' };
  if (gw) p.goalW = gw; if (h && h > 90 && h < 250) p.heightCm = Math.round(h);
  const [, , lo, hi] = OB_EXP[OB.exp]; const [lo2, hi2] = p.repRange || (OB.goal === 'strength' ? [lo - 1, hi - 2] : [lo, hi]); // the plan follows a range picked here
  for (const [name, ex] of obPlanDef(OB.plan || obPlan()).s) { const id = 'sp-' + uid(); S.splits.push({ id, name, color: SPLIT_COLORS[name] || PALETTE[S.splits.length % PALETTE.length], archived: false, ex: ex.map(n => ({ name: n, sets: 3, repMin: lo2, repMax: hi2, rest: (OB.prefs && OB.prefs.rest) || 120, note: '' })) }); S.rotation.push(id); }
  if (UI) UI.lastPrompt = today();
  const imp = OB.move && OB.importFile, mfa = OB.mfa && HOSTED;
  if (mfa) setTimeout(() => openMfa(), imp ? 4000 : 1200);
  applyTheme(OB.theme); OB = null; document.documentElement.classList.remove('ob-on');
  if (imp) { finishImport(''); setTimeout(() => importCSVFile(imp), 500); return; }
  finishImport(S.splits.length ? `You’re all set, ${p.name}. Your first workout is ready.` : 'Ready. Add a split to get started.');
}

// ---------- CSV import / export ----------
function parseCSV(text) {
  const rows = []; let row = [], f = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; }
    else if (c === '"') q = true; else if (c === ',') { row.push(f); f = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(f); rows.push(row); row = []; f = ''; }
    else f += c;
  }
  if (f || row.length) { row.push(f); rows.push(row); }
  return rows.filter(r => r.some(x => x.trim()));
}
// Dates the way Hevy ("4 Jan 2024, 18:13") and Strong ("Jan 4, 2024 6:13 PM") write them. Safari's Date.parse rejects some of these.
const MON3 = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
function csvDate(raw) {
  const iso = (raw.match(/\d{4}-\d{2}-\d{2}/) || [])[0]; if (iso) return iso;
  const ok = (y, m, d) => m >= 0 && d >= 1 && d <= 31 ? `${y}-${pad2(m + 1)}-${pad2(d)}` : null;
  let x = raw.match(/^\s*(\d{1,2})\s+([A-Za-z]{3})[a-z]*\.?\s+(\d{4})/); if (x) return ok(x[3], MON3.indexOf(x[2].toLowerCase()), +x[1]);
  x = raw.match(/^\s*([A-Za-z]{3})[a-z]*\.?\s+(\d{1,2}),?\s+(\d{4})/); if (x) return ok(x[3], MON3.indexOf(x[1].toLowerCase()), +x[2]);
  const p = Date.parse(raw); return isNaN(p) ? null : ymd(new Date(p));
}
function csvToWorkouts(text) {
  const rows = parseCSV(text); if (rows.length < 2) return { err: 'That file has no rows.' };
  const h = rows[0].map(x => x.trim().toLowerCase());
  const col = (...names) => { for (const n of names) { const i = h.indexOf(n); if (i >= 0) return i; } return -1; };
  const c = { date: col('date', 'start_time'), split: col('split', 'split_name', 'workout name', 'title'), ex: col('exercise', 'exercise name', 'exercise_title'), w: col('weight_kg', 'weight (kg)', 'weight'), lb: col('weight_lbs', 'weight (lbs)', 'weight (lb)'), r: col('reps'), t: col('set_type', 'set order'), rpe: col('rpe'), note: col('notes', 'note', 'exercise_notes') };
  if (c.date < 0 || c.ex < 0) return { err: 'Couldn’t find date and exercise columns. Expected Job’s Done, Strong or Hevy CSV headers.' };
  // Strong's plain "Weight" column is in the exporter's own unit. A pounds account reads it as pounds.
  const plainLb = c.w >= 0 && h[c.w] === 'weight' && !!(S && S.profile && S.profile.unit === 'lb');
  const map = {};
  for (const r of rows.slice(1)) {
    const raw = (r[c.date] || '').trim(), d = csvDate(raw);
    if (!d || d > addDays(today(), 1)) continue; // no date, or in the future (break test: 2099 went in)
    const sp = c.split >= 0 ? (r[c.split] || '').trim().slice(0, 40) || 'Workout' : 'Workout';
    // Strong and Hevy give each workout's start time, so two "Push" sessions on one day stay two workouts.
    const key = d + '|' + sp + '|' + ((raw.match(/\d{1,2}:\d{2}(\s*[AP]M)?/i) || [''])[0]); const w = map[key] || (map[key] = { date: d, splitName: sp, ex: [], skipped: false });
    const ex = (r[c.ex] || '').trim().replace(/\s+/g, ' ').slice(0, 40);
    if (!ex) { if (/skip/i.test(r[c.note] || '')) w.skipped = true; continue; }
    let e = w.ex[w.ex.length - 1]; if (!e || e.name !== ex) { e = { name: ex, note: '', sets: [] }; w.ex.push(e); }
    // Strong and Hevy export pounds in a separate column; set types come as warmup/dropset/failure (Hevy) or W/D/F (Strong).
    const wkg = plainLb ? NaN : parseFloat(r[c.w]), wlb = parseFloat(r[plainLb ? c.w : c.lb]), wt = !isNaN(wkg) ? wkg : isNaN(wlb) ? NaN : Math.round(wlb / LB * 4) / 4, rp = parseInt(r[c.r], 10);
    const ty = (r[c.t] || '').trim().toLowerCase(), t = /^(w|warm)/.test(ty) ? 'warm' : /^(d|drop)/.test(ty) ? 'drop' : /^(f|fail)/.test(ty) ? 'fail' : /^(rest|rp$)/.test(ty) ? 'rp' : /^cluster/.test(ty) ? 'cl' : 'work';
    const rpe = parseFloat(r[c.rpe]); e.sets.push({ w: wt >= 0 && wt <= 1000 ? wt : null, r: rp >= 0 && rp <= 200 ? rp : null, t, ...(rpe >= 6 && rpe <= 10 ? { rpe } : {}) });
    const nt = c.note >= 0 ? (r[c.note] || '').trim() : ''; if (nt && !e.note) e.note = nt;
  }
  return { list: Object.values(map).filter(w => w.ex.length || w.skipped), lb: plainLb || (c.w < 0 && c.lb >= 0) };
}
function importCSVFile(file) {
  const rd = new FileReader();
  rd.onload = () => {
    const res = csvToWorkouts(String(rd.result));
    if (res.err) { toast(esc(res.err), 4000); return; }
    const existing = new Set(Object.values(S.workouts).map(w => w.date + '|' + w.splitName));
    const fresh = res.list.filter(w => !existing.has(w.date + '|' + w.splitName));
    const known = new Set([...LIB.map(e => e.name), ...S.customEx.map(e => e.name), ...Object.keys(ix().hist).map(baseName)]);
    const unknown = [...new Set(fresh.flatMap(w => w.ex.map(e => baseName(e.name))))].filter(n => !known.has(n));
    const dates = fresh.map(w => w.date).sort();
    const sh = openSheet(`<div class="stack"><h2>Import preview</h2>
      <div class="kpis"><div class="kpi"><b>${fresh.length}</b><span>new workouts</span></div><div class="kpi"><b>${fresh.reduce((a, w) => a + wSets(w), 0)}</b><span>sets</span></div><div class="kpi"><b>${res.list.length - fresh.length}</b><span>already here</span></div></div>
      ${dates.length ? `<div class="cap">${fmtDate(dates[0], { y: true })} to ${fmtDate(dates[dates.length - 1], { y: true })}. ${res.lb ? 'Weights are read as pounds.' : 'Weights are read as kg.'} If that’s wrong, change your unit in Settings first.</div>` : ''}
      ${unknown.length ? `<div class="note">New exercise names (added as custom): ${esc(unknown.join(', '))}</div>` : ''}
      <button class="btn primary block" id="ci-go" ${fresh.length ? '' : 'disabled'}>Import ${plural(fresh.length, 'workout')}</button><button class="btn ghost block" data-a="closeSheet">Cancel</button></div>`, {
      label: 'Import preview',
      mount: b => {
        b.querySelector('#ci-go').onclick = () => {
          const months = new Set();
          for (const w of fresh) { const id = 'csv-' + uid(); const sp = S.splits.find(s => s.name === w.splitName); S.workouts[id] = { id, date: w.date, splitId: sp ? sp.id : null, splitName: w.splitName, start: null, end: null, note: '', energy: null, src: 'import', skipped: w.skipped, ex: w.ex }; months.add(monthPath(w.date)); }
          for (const n of unknown) S.customEx.push({ name: n, muscle: 'Other', equip: 'other' });
          invalidate(); persist('jd/meta', ...months); closeSheet(sh); rerender(); toast(`Imported ${plural(fresh.length, 'workout')}`);
        };
      },
    });
  };
  rd.readAsText(file);
}
function exportCSV() {
  const lines = ['date,split,exercise,set_number,weight_kg,reps,notes,set_type,rpe'];
  const TY = { warm: 'warmup', drop: 'dropset', fail: 'failure', rp: 'rest-pause', cl: 'cluster' }; // never write 'work': the importer reads anything starting with w as a warm-up
  const q = v => /[",\n]/.test(String(v)) ? '"' + String(v).replace(/"/g, '""') + '"' : String(v);
  for (const w of Object.values(S.workouts).sort(sortW)) {
    if (w.skipped || w.checkin) { lines.push([w.date, q(w.splitName), '', '', '', '', w.checkin ? 'check-in' : 'skipped'].join(',')); continue; }
    for (const e of w.ex) e.sets.forEach((s, i) => lines.push([w.date, q(w.splitName), q(e.name), i + 1, s.w == null ? '' : s.w, s.r == null ? '' : s.r, q(e.note || ''), TY[s.t] || '', s.rpe || ''].join(',')));
  }
  return lines.join('\n') + '\n';
}
// fit:start Strava export (GymMane idea, Job 5 Dec): a FIT activity file, sport "training", sub-sport "strength training",
// one set message per logged set (Garmin shows them; Strava shows the workout and its time). Upload at strava.com, Upload activity.
function fitCrc(bytes, from = 0, to = bytes.length) {
  const T = [0, 0xCC01, 0xD801, 0x1400, 0xF001, 0x3C00, 0x2800, 0xE401, 0xA001, 0x6C00, 0x7800, 0xB401, 0x5000, 0x9C01, 0x8801, 0x4400];
  let c = 0;
  for (let i = from; i < to; i++) { const b = bytes[i]; let t = T[c & 15]; c = (c >> 4) & 0xFFF; c ^= t ^ T[b & 15]; t = T[c & 15]; c = (c >> 4) & 0xFFF; c ^= t ^ T[(b >> 4) & 15]; }
  return c;
}
function fitFile(w, tzMin = new Date().getTimezoneOffset()) {
  const ts = ms => Math.round(ms / 1000) - 631065600; // FIT time counts from 31 Dec 1989
  const start = w.start || parseYmd(w.date).getTime() + 18 * 36e5, end = w.end && w.end > start ? w.end : start + 36e5, dur = end - start;
  const out = [], seen = {}, put = (v, n) => { for (let i = 0; i < n; i++) out.push(Math.floor(v / 256 ** i) % 256); };
  const msg = (local, gnum, f) => { // f: [field number, size, base type, value]
    if (!seen[local]) { seen[local] = 1; out.push(0x40 | local, 0, 0); put(gnum, 2); out.push(f.length); for (const [n, z, b] of f) out.push(n, z, b); }
    out.push(local); for (const [, z, , v] of f) put(v, z);
  };
  const t0 = ts(start), t1 = ts(end), ms = Math.round(dur);
  msg(0, 0, [[0, 1, 0, 4], [1, 2, 0x84, 255], [2, 2, 0x84, 0], [3, 4, 0x8C, 1], [4, 4, 0x86, t0]]);
  msg(1, 21, [[253, 4, 0x86, t0], [0, 1, 0, 0], [1, 1, 0, 0]]);
  msg(6, 20, [[253, 4, 0x86, t0]]);
  const sets = w.ex.flatMap(e => e.sets.filter(validSet)), slot = sets.length ? dur / sets.length : 0;
  sets.forEach((s, i) => { const a = start + i * slot, d = Math.min(45e3, slot);
    msg(2, 225, [[254, 4, 0x86, ts(a + d)], [0, 4, 0x86, Math.round(d)], [3, 2, 0x84, s.r > 0 ? Math.min(s.r, 65534) : 0xFFFF], [4, 2, 0x84, s.w > 0 ? Math.min(Math.round(s.w * 16), 65534) : 0xFFFF], [5, 1, 2, 1], [6, 4, 0x86, ts(a)]]); });
  msg(6, 20, [[253, 4, 0x86, t1]]);
  msg(1, 21, [[253, 4, 0x86, t1], [0, 1, 0, 0], [1, 1, 0, 4]]);
  msg(3, 19, [[253, 4, 0x86, t1], [2, 4, 0x86, t0], [7, 4, 0x86, ms], [8, 4, 0x86, ms], [0, 1, 0, 9], [1, 1, 0, 1], [25, 1, 0, 10], [39, 1, 0, 20]]);
  msg(4, 18, [[253, 4, 0x86, t1], [2, 4, 0x86, t0], [7, 4, 0x86, ms], [8, 4, 0x86, ms], [5, 1, 0, 10], [6, 1, 0, 20], [0, 1, 0, 8], [1, 1, 0, 1], [25, 2, 0x84, 0], [26, 2, 0x84, 1]]);
  msg(5, 34, [[253, 4, 0x86, t1], [0, 4, 0x86, ms], [1, 2, 0x84, 1], [2, 1, 0, 0], [3, 1, 0, 26], [4, 1, 0, 1], [5, 4, 0x86, t1 - tzMin * 60]]);
  const head = [14, 0x20, 0x54, 0x08, ...[0, 1, 2, 3].map(i => Math.floor(out.length / 256 ** i) % 256), 46, 70, 73, 84];
  const hc = fitCrc(head); head.push(hc & 255, hc >> 8);
  const all = head.concat(out), fc = fitCrc(all); all.push(fc & 255, fc >> 8);
  return new Uint8Array(all);
}
// fit:end
async function exportFit(w) {
  const name = `jobdone-${w.date}-${(w.splitName || 'workout').toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 30)}.fit`;
  const file = new File([fitFile(w)], name, { type: 'application/octet-stream' });
  try { if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file] }); return; } } catch (e) { if (e && e.name === 'AbortError') return; }
  const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  toast('Saved. Upload it on strava.com under Upload activity.', 4000);
}
async function doExport(kind) {
  const data = kind === 'json' ? JSON.stringify({ exportedAt: new Date().toISOString(), ...S }, null, 2) : exportCSV();
  const filename = `jobdone-${today()}.${kind}`;
  if (HOSTED) {
    const url = URL.createObjectURL(new Blob([data], { type: kind === 'json' ? 'application/json' : 'text/csv' }));
    const a = document.createElement('a'); a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000); toast('Export downloaded'); return;
  }
  if (DL) {
    try { await DL.save({ filename, data }); toast('Export saved'); return; }
    catch (e) { if (e && e.code === 'declined') return; if (e && e.code === 'rate_limited') { toast('A save prompt is already open.'); return; } }
  }
  const sh = openSheet(`<div class="stack"><h2>Export</h2><p class="m0 cap">Saving files isn’t available here. Copy the text below instead.</p><textarea class="f13 input num" style="min-height:240px" readonly id="ex-t"></textarea><button class="btn primary block" id="ex-c">Copy</button></div>`, {
    mount: b => { const t = b.querySelector('#ex-t'); t.value = data; b.querySelector('#ex-c').onclick = () => { navigator.clipboard.writeText(data).then(() => copiedBtn(b.querySelector('#ex-c')), () => { t.focus(); t.select(); }); }; },
  });
}
async function eraseAll() {
  const paths = allPaths();
  S = null; A = null; REST = null; invalidate();
  try { for (const k of [LS_KEY, LS_KEY + ':a', LS_KEY + ':rest']) localStorage.removeItem(k); } catch (e) {}
  if (DB) for (const p of paths) { try { await DB.doc(p).delete(); } catch (e) {} }
  welcomeOv = {}; NAV = { tab: 'today', stack: [], prog: 'body', range: '6M' };
  $('#app').innerHTML = ''; renderWelcome();
}

// ---------- events ----------
const ACT = {
  closeSheet: () => closeSheet(),
  glossary: el => openGlossary(el.dataset.k),
  tab: el => { if (el.dataset.k === 'today' && NAV.tab === 'today' && !NAV.stack.length) VIEWDAY = null; if (el.dataset.k === 'friends') { idTurnOn(); frExpire(); } NAV.tab = el.dataset.k; NAV.stack = []; render(); },
  back: () => back(),
  start: () => { if (S && S.profile && !S.profile.hint1 && S.profile.onboarded) { S.profile.hint1 = true; persist('jd/meta'); const c = document.getElementById('coach'); if (c) c.remove(); } openStart(); },
  resume: el => growFrom(el, openWk),
  weigh: el => openWeighIn(el.dataset.k || today()),
  viewDay: el => setViewDay(el.dataset.k || null),
  logDay: el => startWorkout(el.dataset.id || null, el.dataset.k),
  openW: el => go({ v: 'workout', id: el.dataset.id }),
  weighDate: el => openWeighIn(el.dataset.d || null, false),
  weights: () => go({ v: 'weights' }),
  compare: () => go({ v: 'compare' }),
  cal: () => openSheet(`<div id="cal-b">${calHTML(ymOf(today()))}</div>`, { label: 'Training calendar' }),
  calM: el => { const b = $('#cal-b'); if (b) b.innerHTML = calHTML(el.dataset.k); },
  calDay: el => { closeSheet(); go({ v: 'workout', id: el.dataset.id }); },
  cmpAgo: el => { NAV.stack[NAV.stack.length - 1].d = addDays(today(), -+el.dataset.k); rerender(); },
  steps: el => openSteps(el && el.dataset.k),
  syncKey: () => openSyncKey(),
  setPassword: () => openSetPassword(),
  mfa: () => openMfa(),
  prog: el => { NAV.tab = 'progress'; NAV.stack = []; NAV.prog = el.dataset.k; render(); },
  range: el => { NAV.range = el.dataset.k; rerender(); },
  irange: el => { NAV.irange = el.dataset.k; rerender(); },
  startSplit: el => growFrom(el, () => startWorkout(el.dataset.id)),
  day: el => setViewDay(el.dataset.k || null),
  wkDay: () => openWkDay(),
  openSplit: el => go({ v: 'split', id: el.dataset.id }),
  editSplit: el => go({ v: 'splitEdit', id: el.dataset.id }),
  openEx: el => go({ v: 'exercise', name: el.dataset.name }),
  openWk: el => go({ v: 'workout', id: el.dataset.id }),
  exSel: el => { NAV.stack[NAV.stack.length - 1].sel = el.dataset.k; rerender(); },
  exMetric: el => { NAV.stack[NAV.stack.length - 1].metric = el.dataset.k; rerender(); },
  rotation: () => openRotation(),
  plates: () => openPlates(0, null),
  // Hevy/Strong users ask for "repeat this workout": same lifts and set count, numbers filled from the latest time
  goal: el => openGoal(el.dataset.k),
  restWeek: el => { const k = el.dataset.k, r = S.profile.restWeeks || []; S.profile.restWeeks = r.includes(k) ? r.filter(x => x !== k) : [...r, k]; persist('jd/meta'); rerender(); },
  repeatWk: () => { const w = S.workouts[NAV.stack[NAV.stack.length - 1].id]; if (!w) return;
    if (A) return toast('Finish or discard the workout in progress first.');
    const sp = w.splitId && splitById(w.splitId);
    A = { id: uid(), splitId: sp ? sp.id : null, splitName: w.splitName || 'Workout', start: Date.now(), touched: Date.now(), ex: w.ex.map(e => { const se = sp && sp.ex.find(x => x.name === e.name) || {}; return newExEntry(e.name, e.sets.length, se.rest, se.note, sp || null); }), orig: w.ex.map(e => e.name), view: 'log' };
    persist('jd/active'); NAV.stack = []; NAV.tab = 'today'; render(); openWk(); },
  recap: el => showRecap(el.dataset.id || NAV.stack[NAV.stack.length - 1].id),
  exCat: el => openExForm(el.dataset.k),
  myEx: () => openMyExercises(),
  newSplit: () => openNewSplit(),
  newBlankSplit: () => { closeSheet(); const id = 'sp-' + uid(); S.splits.push({ id, name: 'New split', color: PALETTE[S.splits.length % PALETTE.length], archived: false, ex: [] }); persist('jd/meta'); NAV.tab = 'splits'; NAV.stack = [{ v: 'split', id }, { v: 'splitEdit', id }]; render(); },
  spColor: el => { splitById(el.dataset.id).color = el.dataset.c; persist('jd/meta'); rerender(); },
  spMove: el => { const sp = splitById(el.dataset.id), i = +el.dataset.i, j = i + +el.dataset.d; if (j < 0 || j >= sp.ex.length) return; [sp.ex[i], sp.ex[j]] = [sp.ex[j], sp.ex[i]]; persist('jd/meta'); rerender(); },
  spRemove: el => { const sp = splitById(el.dataset.id); sp.ex.splice(+el.dataset.i, 1); persist('jd/meta'); rerender(); },
  spAdd: el => { const sp = splitById(el.dataset.id); pickExercise(name => { const l = lastSession(name); sp.ex.push({ name, sets: l ? Math.max(2, l.sets.length) : 3, repMin: 6, repMax: 10, rest: S.profile.defaultRest, note: '' }); persist('jd/meta'); rerender(); }, { split: sp.name }); },
  spDup: el => { const sp = splitById(el.dataset.id); const id = 'sp-' + uid(); S.splits.push({ ...clone(sp), id, name: sp.name + ' copy', archived: false }); persist('jd/meta'); NAV.stack = [{ v: 'split', id }, { v: 'splitEdit', id }]; render(); toast('Split duplicated'); },
  spShare: el => shareSplit(splitById(el.dataset.id)),
  spDelete: el => { const sp = splitById(el.dataset.id); if (!sp) return; if (A && A.splitId === sp.id) return toast('Finish or discard the workout using this split first.');
    { const was = S.splits.slice(), rot = S.rotation.slice(); S.splits = S.splits.filter(x => x.id !== sp.id); S.rotation = S.rotation.filter(x => x !== sp.id); persist('jd/meta'); NAV.stack = []; render(); toast(esc(sp.name) + ' deleted', 0, () => { S.splits = was; S.rotation = rot; persist('jd/meta'); render(); toast(esc(sp.name) + ' restored'); }); } },
  spArchive: el => { const sp = splitById(el.dataset.id); sp.archived = !sp.archived; if (sp.archived) S.rotation = S.rotation.filter(x => x !== sp.id); persist('jd/meta'); NAV.stack = []; render(); toast(sp.archived ? sp.name + ' archived' : sp.name + ' restored'); },
  wkEdit: () => { const t = NAV.stack[NAV.stack.length - 1]; t.edit = !t.edit; rerender(); if (!t.edit) toast('Workout saved', 2000); },
  wsDel: el => { const t = NAV.stack[NAV.stack.length - 1], w = S.workouts[t.id]; const e = w.ex[+el.dataset.e]; e.sets.splice(+el.dataset.s, 1); if (!e.sets.length) w.ex.splice(+el.dataset.e, 1); invalidate(); persist(monthPath(w.date)); rerender(); },
  // Today's session ⋯ (Job, 8 Nov): delete a test workout straight from the Today screen
  lastMenu: el => { const id = el.dataset.id, w = S.workouts[id]; if (!w) return;
    // Edit or delete (Job, 23 Nov: edit workouts from the ⋯)
    const sp = wSplit(w), sv = d => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`, sets = w.ex.reduce((n, e) => n + e.sets.filter(validSet).length, 0);
    const stats = [plural(w.ex.length, 'lift'), n0(wVol(w)) + ' ' + U(), w.end && w.start && w.end - w.start >= 6e4 ? fmtDur(w.end - w.start) : plural(sets, 'set')].join(' · ');
    const sh = openSheet(`<div class="exm"><div class="wkm-h"><i class="lr-dot" style="background:${sp ? sp.color : 'var(--pos)'}"></i><div class="grow"><h2 class="exm-h">${esc(w.splitName || 'Workout')}</h2><div class="cap num">${esc(fmtDate(w.date, { wd: true }))} · ${stats}</div></div></div>
      <div class="mgrp mt3"><button class="mi" data-m="edit">${sv('<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13.5 6.5l4 4"/>')}<span class="grow">Edit workout</span>${I.right}</button></div>
      <div class="mgrp mt3"><button class="mi" data-m="fit">${sv('<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>')}<span class="grow">Save for Strava</span>${I.right}</button></div>
      <div class="mgrp mt3"><button class="mi wkm-rm" data-m="rm">${sv('<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6"/>')}<span class="grow">Delete workout</span></button></div></div>`, {
      label: 'Workout',
      mount: b => { b.onclick = ev => { const x = ev.target.closest('[data-m]'); if (!x) return; closeSheet(sh);
        if (x.dataset.m === 'edit') go({ v: 'workout', id, edit: true });
        else if (x.dataset.m === 'fit') exportFit(w);
        else confirmSheet({ title: `Delete ${w.splitName || 'this workout'}?`, body: 'It comes off your history, PRs and streak. You can undo right after.', ok: 'Delete workout', danger: true, key: false, onOk: () => ACT.wkDelete({ dataset: { id } }) }); }; },
    }); },
  wkAddSet: el => { const w = curWk(); const e = w.ex[+el.dataset.e]; const l = e.sets[e.sets.length - 1]; e.sets.push(l ? { w: l.w, r: l.r, t: l.t === 'warm' ? 'work' : l.t } : { w: null, r: null, t: 'work' }); invalidate(); persist(monthPath(w.date)); rerender(); },
  wkRmEx: el => { const w = curWk(), ei = +el.dataset.e, e = w.ex[ei]; w.ex.splice(ei, 1); invalidate(); persist(monthPath(w.date)); rerender();
    toast(esc(baseName(e.name)) + ' removed', 0, () => { w.ex.splice(ei, 0, e); invalidate(); persist(monthPath(w.date)); rerender(); }); },
  wkAddLift: () => { const w = curWk(); pickExercise(name => { const n = eqPref(name), l = lastSession(n); w.ex.push({ name: n, sets: (l ? l.sets.filter(validSet) : []).map(x => ({ w: x.w, r: x.r, t: 'work' })).slice(0, 6).concat(l ? [] : [{ w: null, r: null, t: 'work' }]), note: '' }); invalidate(); persist(monthPath(w.date)); rerender(); }, { split: w.splitName }); },
  wkEq: el => openWkEq(curWk(), +el.dataset.e),
  wkDelete: el => { const t = NAV.stack[NAV.stack.length - 1], id = (el && el.dataset.id) || (t && t.id), w = S.workouts[id]; if (!w) return; { delete S.workouts[w.id]; tomb(monthPath(w.date), w.id); invalidate(); persist(monthPath(w.date)); if (t && t.id === w.id) back(); else render(); toast('Workout deleted', 0, () => { S.workouts[w.id] = w; invalidate(); persist(monthPath(w.date)); render(); toast('Workout restored'); }); } },
  unit: el => { S.profile.unit = el.dataset.k; persist('jd/meta'); rerender(); },
  skyLock: el => { if (el.dataset.k === 'auto') delete S.profile.skyLock; else S.profile.skyLock = el.dataset.k; applySky(); persist('jd/meta'); rerender(); },
  theme: el => { S.profile.theme = el.dataset.k; applyTheme(el.dataset.k); persist('jd/meta'); rerender(); },
  export: el => doExport(el.dataset.k),
  reset: () => confirmSheet({ title: 'Erase everything?', body: 'Workouts, weights, steps and splits are deleted from your account and this device. Export first if you want a copy.', ok: 'Erase all data', danger: true, key: false, onOk: eraseAll }),
  guestSave: () => guestSave(),
  signOut: () => DEMO ? (location.hash = '', location.reload()) : confirmSheet({ title: 'Sign out?', body: 'Your data stays in your account. Sign in again to see it.', ok: 'Sign out', onOk: async () => {
    // Never drop sets that haven't reached the account: try once more, and stay signed in if anything is left.
    pend().forEach(p => dirty.add(p)); await flushNow();
    if (pend().size) return toast('Some of your training hasn’t synced yet. Get signal, then sign out.', 4500);
    await pushForget(true);
    const { error } = await SB.auth.signOut(); if (error) return toast('Couldn’t sign out. Check your signal and try again.');
    forgetAccount(); location.reload(); // also drops the last account's friends, feed and ID card from memory
  } }),
  doImport: () => doImport(true),
  skipImport: () => doImport(false),
  // workout
  minWk: () => minimizeWk(),
  farView: () => { FAR = !FAR; renderWorkout(); },
  farOpen: () => { while (SHEETS.length) closeSheet(); FAR = true; renderWorkout(); },
  lockerNote: () => lockerSheet(),
  wkSettings: () => wkSettings(),
  sameLast: el => sameAsLast(+el.dataset.e),
  kgPadSet: el => { UI.kgPad = el.dataset.k === '1'; lsSave(); },
  textSize: el => { const v = +el.dataset.k; if (!TEXT_SIZES.some(([x]) => x === v)) return; if (v === 1) delete S.profile.ts; else S.profile.ts = v; persist('jd/meta'); applyTextSize(); rerender(); },
  finish: (el, ev) => {
    if (el && el.classList && el.classList.contains('hold') && ev && ev.detail) { if (Date.now() - HOLD_AT > 1000) toast('Hold the button to finish', 2000); return; } // a tap alone can't end the workout by accident
    const work = A.ex.flatMap(e => e.sets.filter(s => s.t !== 'warm')), left = work.filter(s => !s.done).length;
    const go = () => { A.view = 'summary'; touchA(); };
    if (left && work.length - left > 0) confirmSheet({ title: `${plural(left, 'set')} left. Finish anyway?`, body: 'Sets you didn’t tick off aren’t saved. You can keep going instead.', ok: 'Finish workout', onOk: go });
    else go();
  },
  sumBack: () => { A.view = 'log'; touchA(); },
  saveWk: () => saveWorkout(),
  energy: el => { A.energy = +el.dataset.k; A.touched = Date.now(); persist('jd/active'); el.parentElement.querySelectorAll('button').forEach(b => b.classList.toggle('on', b === el)); }, // no redraw: it jumped the finish page to the top (Job, 15 Nov)
  key: el => el.dataset.f === 'w' && usesPlates(A.ex[+el.dataset.e].name) && !UI.kgPad ? openSetPlates(+el.dataset.e, +el.dataset.s) : openKeypad(+el.dataset.e, +el.dataset.s, el.dataset.f),
  done: el => logSet(+el.dataset.e, +el.dataset.s),
  rpe: el => { const st = A.ex[+el.dataset.e].sets[+el.dataset.s], k = +el.dataset.k; st.rpe = st.rpe === k ? null : k; A.rpeAsk = null; touchA(); },
  setType: el => setTypeSheet(+el.dataset.e, +el.dataset.s),
  setInfo: () => setTypeSheet(),
  addSet: el => { const e = A.ex[+el.dataset.e]; const p = e.sets.filter(x => x.done).pop() || e.sets[e.sets.length - 1]; e.sets.push({ w: p ? p.w : null, r: p ? p.r : null, t: 'work', done: false }); touchA(); },
  delSet: el => { const e = A.ex[+el.dataset.e], si = +el.dataset.s; if (!e || e.sets.length < 2) return; const [gone] = e.sets.splice(si, 1); touchA(); toast('Set deleted', 0, () => { if (A && A.ex.includes(e)) { e.sets.splice(Math.min(si, e.sets.length), 0, gone); touchA(); } }); },
  rmSet: el => { const e = A.ex[+el.dataset.e]; if (e.sets.length < 2) return; const gone = e.sets.pop(); touchA(); if (gone.done) toast('Logged set removed', 0, () => { if (A && A.ex.includes(e)) { e.sets.push(gone); touchA(); } }); },
  exMenu: el => exMenu(+el.dataset.e),
  exEq: el => openEqPick(+el.dataset.e),
  gymRem: el => { const e = A && A.ex[+el.dataset.e], g = curBucket(); if (!e || g === 'main') return; const k = baseName(e.name), all = Object.assign({}, S.profile.gymW), m = Object.assign({}, all[g]);
    if (el.checked) m[k] = +el.dataset.w; else delete m[k]; all[g] = m; S.profile.gymW = all; persist('jd/meta'); toast(el.checked ? 'Saved for this gym' : 'Back to your last weight here', 2000); },
  exFilt: el => openExFilt(el.dataset.n, el.dataset.k),
  exVar: el => { const t = NAV.stack[NAV.stack.length - 1]; t.name = el.dataset.k; delete t.sel; rerender(); },
  swapEx: el => openSwap(+el.dataset.e),
  foldEx: el => { const ei = +el.dataset.e, e = A.ex[ei], shut = !!document.querySelector('#ex-' + ei + '.folded'); e.fold = !shut; persist('jd/active'); renderWorkout(); },
  month: el => showMonth(el.dataset.k),
  monthShare: el => shareMonth(monthData(el.dataset.k)),
  // Check for updates (Job, 11 Dec): compare the installed version with the live one; if behind, fetch it and reload
  // (the open workout is saved locally, so a reload loses nothing).
  updCheck: async el => { if (el.disabled) return; el.disabled = true;
    try { const live = ((await fetch('sw.js', { cache: 'no-store' }).then(r => r.text())).match(/jobdone-v\d+/) || [])[0], mine = (await caches.keys()).find(k => /^jobdone-v\d+$/.test(k));
      if (!live) throw new Error('no version');
      if (!mine || live === mine) toast(`You’re up to date: ${live.slice(8)}`);
      else { toast(`Updating to ${live.slice(8)}…`); if (SW_REG) await SW_REG.update().catch(() => {}); setTimeout(() => location.reload(), 1200); return; }
    } catch (e) { toast('Couldn’t check. Try again when you’re online.'); }
    el.disabled = false; },
  allBadges: () => openBadges(),
  meas: () => openMeas(),
  a2hs: () => openInstallGuide(false),
  feedback: () => openFeedback(),
  fbInbox: () => openInbox(),
  admin: () => go({ v: 'admin' }),
  admRefresh: () => { ADM.at = 0; admLoad(); },
  delAccount: () => openDeleteAccount(),
  photos: () => openPhotos(),
  setup: el => openSetup(el.dataset.name),
  wkAddEx: () => pickExercise(name => { A.ex.push(newExEntry(eqPref(name))); touchA(); const b = $('#wk .wk-body'); if (b) setTimeout(() => b.scrollTo({ top: b.scrollHeight, behavior: smooth() }), 50); }, { split: A && A.splitName }),
  // Undo instead of "Are you sure?" (Job, 4 Nov)
  wkDiscard: () => { const was = A; if (A && A.atGym) atGymSet(false); ptLeave(); A = null; REST = null; persist('jd/active'); if (wakeLock) { wakeLock.release().catch(() => {}); wakeLock = null; } render(); toast('Workout discarded', 6000, () => { if (A) return; A = was; persist('jd/active'); render(); openWk(); }); },
  rest: el => { const d = +el.dataset.d; if (!REST) return; if (d === 0) REST = null; else { if (REST.paused) REST.left = Math.max(1, REST.left + d); else REST.end += d * 1000; REST.total = Math.max(REST.total + d, restLeft(), 1); } renderWorkout(); },
  restPause: () => { if (!REST) return; if (REST.paused) { REST.end = Date.now() + REST.left * 1000; REST.paused = false; } else { REST.left = restLeft(); REST.paused = true; } renderWorkout(); },
  soundSilent: el => { S.profile.soundSilent = !!el.dataset.k; persist('jd/meta'); if (!S.profile.soundSilent) { if (navigator.audioSession) try { navigator.audioSession.type = 'auto'; } catch (e) {} if (Sound.media) { try { Sound.media.pause(); } catch (e) {} Sound.media = null; } } Sound.unlock(); rerender(); },
  soundTest: () => { const was = S.profile.sound; S.profile.sound = true; sfxLast = null; const p = SOUNDS.amazing(); S.profile.sound = was; Promise.resolve(p).then(() => toast(sfxLast ? `Sound blocked (${esc(sfxLast.name || String(sfxLast))}). Tap again.` : 'Played a test sound. Heard nothing? Your phone is on silent.', 4200)); },
  restPush: async () => {
    if (S.profile.restPush) { S.profile.restPush = false; persist('jd/meta'); rerender(); pushOff(); return; }
    if (!pushReady()) { toast('Add Job’s Done to your Home Screen first, then open it from there.'); openInstallGuide(false); return; }
    const ok = await pushOn(); if (ok) { S.profile.restPush = true; persist('jd/meta'); toast('Rest alerts are on. Sending a test now.'); restFn({ action: 'test' }); } rerender();
  },
  testerGo: () => startTester(),
  tourGo: () => tourGo(), newsSheet: () => newsSheet(),
  // My Gym (beta)
  gymToggle: () => { S.profile.gymBeta = !gymOn(); persist('jd/meta'); if (S.profile.gymBeta) gymRefresh(true); rerender(); },
  gymFind: () => { while (SHEETS.length) closeSheet(); gymFind(); },
  gymOpen: () => { NAV.stack = [{ v: 'gym' }]; render(); gymRefresh(true); },
  gymBuild: () => gymBuildSheet(),
  gymSwitch: () => gymSwitch(),
  gymUse: el => gymUse(el.dataset.g),
  gymMain: el => { S.profile.gymMain = el.dataset.g; persist('jd/meta'); rerender(); toast('Main gym set', 2000); },
  exGym: el => { NAV.stack[NAV.stack.length - 1].gym = el.dataset.k; rerender(); },
  gymPick: () => { while (SHEETS.length) closeSheet(); gymPick(); },
  gymRetry: () => { GYM.failAt = 0; gymRefresh(true); rerender(); },
  gymMachine: el => gymMachine(el.dataset.e),
  gymVote: el => gymVote(el.dataset.e, +el.dataset.v),
  gymStarterSave: () => { const ks = [...document.querySelectorAll('#gym-st .cbox:checked')].map(x => x.value); if (!ks.length) return toast('Tick the machines you can see first.'); gymAdd(ks, 'starter'); },
  gymLeave: () => { const c = gymCur(); if (c) confirmSheet({ title: 'Leave ' + gymTitle(c) + '?', body: 'Machines you added stay for everyone else.', ok: 'Leave', key: false, onOk: async () => { try { await gymRpc('jobdone_gym_leave', { g: c.gym_id }); if (S.profile.gymAt === c.gym_id) { delete S.profile.gymAt; persist('jd/meta'); } await gymRefresh(true); if (!(GYM.mine || []).length) { NAV.stack = []; render(); } } catch (e) { gymErr(e); } } }); },
  idCard: () => { NAV.stack = [{ v: 'idcard' }]; render(); },
  rewards: () => { NAV.stack = [{ v: 'rewards' }]; render(); },
  idQR: () => qrSheet(),
  joinFriend: el => { try { localStorage.setItem('jd-ptleft', JSON.stringify(ptLeft().filter(x => x.id !== el.dataset.id))); } catch (e) {} const f = (FRIENDS || []).find(x => x.id === el.dataset.id); if (!f) return; const l = liveOf(f), others = l ? (FRIENDS || []).filter(x => x.id !== f.id && lvParty(l).includes(x.id)) : [];
    // Already in a different party (Job, 9 Dec sim): joining merged both on this phone only. Leave the old one first.
    const cur = A && A.partyHost, other = A && partyIds().some(id => id !== f.id) && l && l.h && String(l.h) !== String(cur || (USER && USER.id));
    if (!other) return trainWith(f, others, l);
    const cn = ((((FRIENDS || []).find(x => x.id === cur) || {}).card || {}).n || '').split(' ')[0], hn = cur === (USER && USER.id) ? 'your' : cn ? esc(cn) + '’s' : 'this', n = esc(((f.card || {}).n || 'their').split(' ')[0]);
    confirmSheet({ title: `Leave ${hn} party?`, body: `You’ll join ${n}’s party instead. Your sets stay in this workout.`, ok: `Join ${n}`, key: null, onOk: () => { ptLeave(); if (A) { delete A.party; delete A.partyHost; delete A.turns; delete A.turnSkip; A.gone = []; } trainWith(f, others, l); } }); },
  partyFold: () => { if (!A) return; A.partyOpen = !A.partyOpen; touchA(); renderWorkout(); },
  noRush: () => { if (!A || !A.turns) return; A.calm = !A.calm; if (A.calm) REST = null; touchA(); statSync(); renderWorkout(); toast(A.calm ? 'No rush. No rest timer and no pings, just whose turn it is.' : 'No rush off'); },
  turnsToggle: () => { if (!A) return; A.turns = !A.turns; delete A.turnSkip; TURN_WAS = null; touchA(); statSync(); renderWorkout(); toast(A.turns ? 'Taking turns. Friends on the same lift go one after another.' : 'Turns off'); },
  turnSkip: el => { if (!A) return; const ts = turnState(); if (!ts || !ts.now || ts.now.id !== el.dataset.id) return; const k = A.turnSkip && A.turnSkip.cur === ts.lift ? A.turnSkip.k : {}; k[ts.now.id] = (k[ts.now.id] || 0) + 1; A.turnSkip = { cur: ts.lift, k }; touchA(); turnWatch(); renderWorkout(); },
  partnerEnd: () => confirmSheet({ title: 'Leave the party?', body: 'Your sets stay in this workout. To come back, someone in the party has to invite you again.', ok: 'Leave', danger: true, key: null, onOk: () => ACT.partnerLeave() }),
  sameRest: () => { if (!A) return; A.sameRest = !A.sameRest; touchA(); statSync(); renderWorkout(); toast(A.sameRest ? `Everyone rests ${fmtRest(A.restAll || restFor((curLift() || A.ex[0] || {}).name || ''))}` : 'Everyone uses their own rest'); },
  waitMe: () => { if (!A) return; A.wait = !A.wait; touchA(); statSync(); renderWorkout(); toast(A.wait ? 'Turns skip you until you’re back' : 'You’re back in the turns'); },
  goFirst: () => { if (!A) return; A.goFirst = Date.now(); delete A.turnSkip; touchA(); statSync(); renderWorkout(); toast('You go first next set'); },
  nudge: el => { const id = el.dataset.id; if (Date.now() - (NUDGE_AT[id] || 0) < 30000) return toast('Nudged. Give them a moment.'); NUDGE_AT[id] = Date.now(); gymRpc('jobdone_turn_ping', { p_to: id }).catch(() => {}); toast('Nudged'); },
  cuGo: el => { if (!A) return; const ti = +el.dataset.i, me = curLift(), mi = A.ex.indexOf(me); if (!(ti > mi) || !A.ex[ti]) return; const [x] = A.ex.splice(ti, 1); A.ex.splice(mi, 0, x); touchA(); statSync(); openWk(); setTimeout(() => { const c = document.getElementById('ex-' + mi); if (c) c.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, 60); },
  cuOff: el => { if (!A) return; A.cuOff = el.dataset.k; touchA(); renderWorkout(); },
  partyCode: () => partyCodeSheet(),
  partySet: () => partySetSheet(),
  recoveryNew: () => confirmSheet({ title: 'Make a new recovery code?', body: 'Your old code stops working.', ok: 'Make new code', key: null, onOk: () => recoverySheet(false) }),
  spotMe: () => { if (!A || !partyIds().length) return; if (Date.now() - (A.sm || 0) < 30000) return toast('Asked already. Give them a moment.'); A.sm = Date.now(); touchA(); statSync(); toast('Asked your party for a spot'); },
  ptReact: el => { if (!A || !PT_RX.includes(el.dataset.k)) return; A.rx = { e: el.dataset.k, to: el.dataset.id, at: Date.now() }; touchA(); statSync(); toast(`Sent ${el.dataset.k}`); },
  partnerLeave: () => { ptLeave(); if (A) { delete A.party; delete A.partyHost; delete A.turns; delete A.turnSkip; touchA(); statSync(); } setPartyNext(null); openWk(); toast('Training on your own'); },
  partyAdd: () => partyAddSheet(),
  inbox: () => inboxSheet(),
  gymBoardOn: el => { S.profile.gymBoard = el.checked; persist('jd/meta'); statSync(); toast(el.checked ? 'Your name shows on your gym’s board' : 'You show as “A member”'); },
  crewNew: () => crewNewSheet(),
  crewYes: async el => { try { await gymRpc('jobdone_crew_answer', { p_crew: el.dataset.id, p_yes: true }); crewsLoad(); toast('You’re in the crew'); } catch (e) { toast(esc(e.message || 'Couldn’t join. Try again.')); } },
  crewNo: async el => { try { await gymRpc('jobdone_crew_answer', { p_crew: el.dataset.id, p_yes: false }); crewsLoad(); } catch (e) { toast('Couldn’t answer. Try again.'); } },
  crewLeave: el => confirmSheet({ title: 'Leave this crew?', body: 'You can be invited back later.', ok: 'Leave', danger: true, key: false, onOk: async () => { try { await gymRpc('jobdone_crew_leave', { p_crew: el.dataset.id }); crewsLoad(); } catch (e) { toast('Couldn’t leave. Try again.'); } } }),
  liftCard: el => openLiftCard(el.dataset.k),
  wrapped: el => openWrapped(el && el.dataset && el.dataset.k),
  beforeAfter: () => openBeforeAfter(),
  poster: el => openPoster(el.dataset.k),
  friends: () => { idTurnOn(); NAV.tab = 'friends'; NAV.stack = []; frExpire(); render(); },
  idShare: () => idShare(),
  meGroup: el => { NAV.stack = [{ v: 'set', k: el.dataset.k }]; render(); },
  idOpen: () => { idTurnOn(); idView(idCard(), ID_CODE, ID_PHOTO, { share: true }); },
  idPhotoRm: () => idPhotoSave(null),
  atGymOn: () => atGymSet(true).then(rerender),
  atGymOff: async () => { await atGymSet(false); if (A) { A.atGym = false; touchA(); } rerender(); toast('Stopped sharing'); },
  idFav: () => pickExercise(name => { S.profile.id = { ...(S.profile.id || {}), fav: baseName(name).slice(0, 40) }; persist('jd/meta'); rerender(); idSync(); }, { title: 'Favourite lift' }),
  idShareCode: () => { const o = S.profile.id = { ...(S.profile.id || {}) }; o.shareNoCode = !o.shareNoCode; persist('jd/meta'); rerender(); },
  idHide: () => { const o = S.profile.id = { ...(S.profile.id || {}) }; o.hidden = !o.hidden; persist('jd/meta'); rerender(); idSync(); toast(o.hidden ? 'Your card is hidden' : 'Friends can see your card'); },
  idLifts: () => idLiftsSheet(),
  idLevel: el => { const k = el.dataset.k; S.profile.id = { ...(S.profile.id || {}), lv: k === 'auto' ? null : +k }; persist('jd/meta'); rerender(); },
  idWhere: el => { const k = el.dataset.k; const spot = x => x === 'ht' ? 'bw' : x;
    if (el.dataset.v === 'b' && k !== 'prs' && idWhere(k) !== 'b' && !ID_FIELDS.some(([x]) => x !== k && spot(x) === spot(k) && idWhere(x) === 'b') && new Set(ID_FIELDS.filter(([x]) => !ID_FIXED.includes(x) && x !== 'prs' && x !== k && idWhere(x) === 'b').map(([x]) => spot(x))).size >= idBackMax(idWhere('prs') === 'b')) return toast('The back is full. Turn one off first.');
    if (el.dataset.v === 'f' && idWhere(k) !== 'f' && !ID_FIELDS.some(([x]) => x !== k && spot(x) === spot(k) && idWhere(x) === 'f') && new Set(ID_FIELDS.filter(([x]) => !ID_FIXED.includes(x) && x !== k && idWhere(x) === 'f').map(([x]) => spot(x))).size >= ID_FRONT_MAX) return toast(`The front fits ${ID_FRONT_MAX}. Move one to the back first.`);
    const o = S.profile.id = { ...(S.profile.id || {}) }; o.w = { ...(o.w || {}), [el.dataset.k]: el.dataset.v }; persist('jd/meta'); rerender(); idSync(); },
  idTog: el => { const k = el.dataset.k, o = S.profile.id = { ...(S.profile.id || {}) }; o.f = { ...(o.f || {}), [k]: !idOn(k) }; persist('jd/meta'); rerender(); },
  idCopy: el => { try { navigator.clipboard.writeText(idCode(ID_CODE)).then(() => copiedBtn(el), () => toast(idCode(ID_CODE))); } catch (e) { toast(idCode(ID_CODE)); } },
  friendAdd: () => friendAdd(),
  friendOpen: el => friendOpen(el.dataset.k),
  frRefresh: () => frRefresh(),
  frTab: el => { UI.frTab = el.dataset.k; UI.rxOpen = null; rerender(); }, frAddSheet: () => frAddSheet(), frSettings: () => frSettings(), blockedList: () => blockedList(),
  postRxOpen: el => { UI.rxOpen = UI.rxOpen === +el.dataset.k ? null : +el.dataset.k; rerender(); }, postComments: el => postComments(el.dataset.k),
  snap: () => snapStart(), textPost: () => textPostStart(), nudge: el => nudge(el.dataset.k), postReact: el => postReact(el.dataset.k, el.dataset.v), postMenu: el => postMenu(el.dataset.k), postShare: el => postShare(el.dataset.k),
  restDay: () => { S.profile.restDay = S.profile.restDay === today() ? null : today(); persist('jd/meta'); statSync(); rerender(); },
  soShare: () => { S.profile.so = { ...SO(), off: !SO().off }; persist('jd/meta'); statSync(); rerender(); },
  soAutoSp: el => { const k = el.dataset.k, cur = SO().noAutoSp || []; S.profile.so = { ...SO(), noAutoSp: cur.includes(k) ? cur.filter(x => x !== k) : [...cur, k] }; persist('jd/meta'); },
  soW: () => { S.profile.so = { ...SO(), noW: !SO().noW }; persist('jd/meta'); },
  soAuto: () => { S.profile.so = { ...SO(), autoPost: !SO().autoPost }; persist('jd/meta'); rerender(); },
  soSnap: () => { S.profile.so = { ...SO(), noSnap: !SO().noSnap }; persist('jd/meta'); rerender(); },
  soNudge: () => { S.profile.so = { ...SO(), nn: !SO().nn }; persist('jd/meta'); statSync(); rerender(); },
  frYes: el => friendAnswer(el.dataset.k, true), frNo: el => friendAnswer(el.dataset.k, false), frCancel: el => friendCancel(el.dataset.k),
  askAgain: () => { delete S.profile.skipAsk; persist('jd/meta'); rerender(); toast('Pop-ups will ask again'); },
  remind: async () => {
    const r = S.profile.remind || {};
    if (r.on) { S.profile.remind = { ...r, on: false }; persist('jd/meta'); rerender(); pushOff(); return; }
    if (!pushReady()) { toast('Add Job’s Done to your Home Screen first, then open it from there.'); openInstallGuide(false); return; }
    if (!(await pushOn())) { rerender(); return; }
    S.profile.remind = { on: true, at: r.at || '18:00', days: r.days || [0, 1, 2, 3, 4, 5, 6], tz: myTz() };
    persist('jd/meta'); rerender(); toast(`Reminder set for ${hm12(S.profile.remind.at)}. It only comes on days you haven’t trained.`);
  },
  remindDay: el => { const r = S.profile.remind, k = +el.dataset.k, d = r.days || [0, 1, 2, 3, 4, 5, 6]; r.days = d.includes(k) ? d.filter(x => x !== k) : [...d, k].sort(); r.tz = myTz(); persist('jd/meta'); rerender(); },
  deload: () => { const k = mondayOf(today()), d = S.profile.deloadWeeks || []; S.profile.deloadWeeks = d.includes(k) ? d.filter(x => x !== k) : [...d, k].slice(-26); IX = null; persist('jd/meta'); rerender(); },
  pset: el => { const f = el.dataset.f; S.profile[f] = !S.profile[f]; persist('jd/meta'); rerender(); },
  soundToggle: () => { S.profile.sound = S.profile.sound === false; persist('jd/meta'); rerender(); if (S.profile.sound) SOUNDS.nice(); },
};
document.addEventListener('click', ev => {
  const el = ev.target.closest('[data-a]'); if (!el || el.disabled) return;
  // no double runs on a double tap: a re-render swaps the button for a new node, so compare what it does, not the node
  const now = Date.now(), key = JSON.stringify({ ...el.dataset }); if (key === tapEl && now - tapAt < 350 && el.dataset.a !== 'rest') { ev.preventDefault(); return; } tapEl = key; tapAt = now;
  // Slow actions (sending a request, a nudge…) keep their button off until they finish, so a second tap can't send twice.
  const was = el.classList.contains('xsw') ? el.classList.contains('on') : null;
  const f = ACT[el.dataset.a]; if (f) { ev.preventDefault(); const r = f(el, ev); if (r && typeof r.finally === 'function') { el.disabled = true; r.finally(() => { el.disabled = false; }); } }
  if (was != null) swBounce(key, was);
});
// Switches land with a small overshoot. Most toggles re-render the page, so the new switch is found again by what it does and animated from the old side.
function swBounce(key, was) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const n = [...document.querySelectorAll('.xsw')].find(x => JSON.stringify({ ...x.dataset }) === key); if (!n || n.classList.contains('on') === was) return;
  const [a, o, b] = was ? ['translateX(20px)', 'translateX(-1.5px)', 'none'] : ['none', 'translateX(22.5px)', 'translateX(20px)'];
  try { n.animate([{ transform: a }, { transform: o, offset: .7 }, { transform: b }], { duration: 300, easing: 'ease-out', pseudoElement: '::after' }); } catch (e) {}
}
let tapEl = null, tapAt = 0;
const IN = {
  cmpDate: el => { if (/^\d{4}-\d{2}-\d{2}$/.test(el.value) && el.value < today()) { NAV.stack[NAV.stack.length - 1].d = el.value; rerender(); } },
  viewDay: el => { if (/^\d{4}-\d{2}-\d{2}$/.test(el.value)) setViewDay(el.value); },
  spName: (el, live) => { const sp = splitById(el.dataset.id); const v = el.value.trim().slice(0, 40); if (!v) return; sp.name = v; Object.values(S.workouts).forEach(w => { if (w.splitId === sp.id) w.splitName = v; }); persist('jd/meta', ...(live ? [] : allPaths().filter(p => p.startsWith('months/')))); },
  spEx: el => { const sp = splitById(el.dataset.id), e = sp.ex[+el.dataset.i], f = el.dataset.f; if (f === 'note') e.note = el.value.slice(0, 200); else { const v = parseInt(el.value, 10); if (v >= 1 && v <= (f === 'sets' ? 20 : 100)) e[f] = v; /* 9999 sets built 9999 rows (break test) */ if (e.repMax < e.repMin) e.repMax = e.repMin; } persist('jd/meta'); },
  profT: el => { const v = el.value.trim().slice(0, 30); if (v) { S.profile.name = v; persist('jd/meta'); } },
  profW: el => { const v = toKg(parseFloat(el.value)); S.profile.goalW = v > 20 && v < 700 ? Math.round(v * 100) / 100 : null; persist('jd/meta'); },
  repR: el => { const r = (S.profile.repRange || [null, null]).slice(); r[+el.dataset.rr] = +el.value >= 1 && +el.value <= 100 ? Math.round(+el.value) : null; const o = { lo: r[0], hi: r[1] }; fixRR(o, 'lo', 'hi'); S.profile.repRange = o.lo && o.hi ? [o.lo, o.hi] : o.lo || o.hi ? [o.lo, o.hi] : null; persist('jd/meta'); rerender(); },
  remindBag: el => { if (!S.profile.remind) return; const v = el.value.trim().replace(/\s+/g, ' ').slice(0, 60); if (v) S.profile.remind.bag = v; else delete S.profile.remind.bag; persist('jd/meta'); toast(v ? 'Your bag list comes with the reminder.' : 'Bag list removed'); },
  remindAt: el => { if (!/^\d\d:\d\d$/.test(el.value) || !S.profile.remind) return; S.profile.remind.at = el.value; S.profile.remind.tz = myTz(); persist('jd/meta'); toast('Reminder moved to ' + hm12(el.value) + '.'); },
  uniRest: el => { if (!(+el.value >= 0)) return; S.profile.uniRest = +el.value; persist('jd/meta'); },
  prof: el => { const v = parseInt(el.value, 10); if (v > 0 && v <= 3600) { S.profile[el.dataset.f] = v; persist('jd/meta'); } },
  wkDate: el => { const t = NAV.stack[NAV.stack.length - 1], w = S.workouts[t.id]; if (!/^\d{4}-\d{2}-\d{2}$/.test(el.value) || el.value > today()) return; const old = monthPath(w.date); w.date = el.value; if (old !== monthPath(w.date)) tomb(old, w.id); invalidate(); persist(old, monthPath(w.date)); rerender(); },
  wkDur: el => { const w = curWk(), m = parseInt(el.value, 10); if (!(m > 0 && m < 1440)) return; if (!w.start) w.start = parseYmd(w.date).getTime() + 18 * 36e5; w.end = w.start + m * 6e4; invalidate(); persist(monthPath(w.date)); },
  wkSplit: el => { const t = NAV.stack[NAV.stack.length - 1], w = S.workouts[t.id]; const sp = splitById(el.value); w.splitId = sp.id; w.splitName = sp.name; invalidate(); persist(monthPath(w.date)); rerender(); },
  wkNote: el => { const t = NAV.stack[NAV.stack.length - 1], w = S.workouts[t.id]; w.note = el.value; persist(monthPath(w.date)); },
  wsSet: el => { const t = NAV.stack[NAV.stack.length - 1], w = S.workouts[t.id]; const s = w.ex[+el.dataset.e].sets[+el.dataset.s]; const v0 = parseFloat(el.value), v = v0 >= 0 && v0 <= NUM_MAX(el.dataset.f) ? v0 : NaN; if (el.dataset.f === 'w') s.w = isNaN(v) ? null : Math.round(toKg(v) * 1000) / 1000; else s.r = isNaN(v) ? null : Math.round(v); invalidate(); persist(monthPath(w.date)); },
  sumNote: el => { A.note = el.value; A.touched = Date.now(); persist('jd/active'); },
  sumUpd: el => { A.updSplit = el.checked; },
  wlFile: el => { const f = el.files && el.files[0]; if (f) restoreFile(f, false); el.value = ''; },
  bkFile: el => { const f = el.files && el.files[0]; if (f) restoreFile(f, true); el.value = ''; },
  csvFile: el => { const f = el.files && el.files[0]; if (f) importCSVFile(f); el.value = ''; },
  wlDate: el => { const i = +el.dataset.i; if (/^\d{4}-\d{2}-\d{2}$/.test(el.value)) welcomeOv[i] = { ...(welcomeOv[i] || {}), d: el.value }; },
  wlSplit: el => { const i = +el.dataset.i; welcomeOv[i] = { ...(welcomeOv[i] || {}), s: el.value }; },
};
document.addEventListener('change', ev => { const el = ev.target.closest('[data-in]'); if (el && IN[el.dataset.in]) IN[el.dataset.in](el, false); });
document.addEventListener('input', ev => { const el = ev.target.closest('[data-in]'); if (el && ['spName', 'spEx', 'sumNote', 'wkNote'].includes(el.dataset.in)) IN[el.dataset.in](el, true); });
// chart scrubbing
let scrubEl = null;
document.addEventListener('pointerdown', ev => { const c = ev.target.closest('.chart'); if (c && !c.closest('button')) { scrubEl = c; scrub(c, ev.clientX); } });
document.addEventListener('pointermove', ev => { const c = scrubEl || (ev.pointerType === 'mouse' && ev.target.closest('.chart')); if (c && !c.closest('button')) scrub(c, ev.clientX); });
document.addEventListener('pointerup', () => { if (scrubEl) { const c = scrubEl; setTimeout(() => endScrub(c), 1400); scrubEl = null; } });
document.addEventListener('pointerout', ev => { if (ev.pointerType === 'mouse') { const c = ev.target.closest('.chart'); if (c && !c.contains(ev.relatedTarget)) endScrub(c); } });
document.addEventListener('keydown', ev => { if (ev.key === 'Escape' && SHEETS.length) closeSheet(); });
let rsT = null; window.addEventListener('resize', () => { clearTimeout(rsT); rsT = setTimeout(() => { if (ready && S && $('#screen') && !SHEETS.length) rerender(); }, 200); });
// Coming back: one tiny query for the newest change; the full reload (every month of history) runs only when it moved.
// ponytail: own writes move it too, so the first resume after logging still reloads once; a delete alone doesn't move it.
let CLOUD_AT = null;
document.addEventListener('visibilitychange', async () => {
  if (document.visibilityState !== 'visible' || !DB || !S || dirty.size || inflight.size || pend().size || SHEETS.length) return;
  try { const at = DB.stamp ? await DB.stamp() : null; if (at && at === CLOUD_AT) return; if (await loadCloud()) { CLOUD_AT = at; lsSave(); rerender(); } } catch (e) {}
});
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && ready) setTimeout(maybeStale, 400); });
setInterval(tick, 500);
document.addEventListener('touchstart', () => {}, { passive: true }); // lets :active styles show on iPhone
// Swipe a set row right to log it, left to delete it; swipe in from the left edge to go back.
let sw = null, lpT = 0, lpAt = 0;
document.addEventListener('click', e => { if (Date.now() - lpAt < 800 && e.target.closest('#wk')) { e.preventDefault(); e.stopPropagation(); lpAt = 0; } }, true);
document.addEventListener('contextmenu', e => { if (e.target.closest('#wk tr[id^="row-"]')) e.preventDefault(); });
function copyDown(ei, si) {
  if (!A || !A.ex[ei]) return; const e = A.ex[ei], s = e.sets[si]; if (!s || (s.w == null && s.r == null)) return;
  const warm = s.t === 'warm', to = e.sets.slice(si + 1).filter(x => !x.done && (x.t === 'warm') === warm);
  if (!to.length) { toast('No sets below to fill'); return; }
  const was = to.map(x => [x.w, x.r, x.ed]); buzz(15);
  to.forEach(x => { x.w = s.w; x.r = s.r; x.ed = true; }); touchA();
  toast(`${esc(setStr(s))} copied to ${plural(to.length, 'set')} below`, 4000, () => { to.forEach((x, i) => { [x.w, x.r, x.ed] = was[i]; }); touchA(); });
}
document.addEventListener('touchstart', e => {
  const t = e.touches[0], row = e.target.closest('#wk tr[id^="row-"]');
  document.querySelectorAll('#wk tr.sw-open').forEach(r => { if (r !== row || !e.target.closest('.set-del')) { r.classList.remove('sw-open'); r.style.transform = ''; } });
  clearTimeout(lpT);
  // Hold a set to copy its kg and reps into the sets below (Job, 4 Nov)
  if (row && !row.classList.contains('sw-open')) lpT = setTimeout(() => { lpAt = Date.now(); sw = null; const [, ei, si] = row.id.split('-').map(Number); copyDown(ei, si); }, 550);
  if (row && row.classList.contains('sw-open')) sw = null;
  else if (row && !e.target.closest('.cell, button')) sw = { kind: 'set', el: row, x: t.clientX, y: t.clientY, dx: 0 };
  else if (t.clientX < 40 && !SHEETS.length && (A && A.open ? e.target.closest('#wk') : NAV.stack.length && e.target.closest('#screen'))) sw = { kind: 'back', el: A && A.open ? $('#wk') : $('#screen'), x: t.clientX, y: t.clientY, dx: 0, lx: t.clientX, lt: e.timeStamp, v: 0 };
  else sw = null;
}, { passive: true });
document.addEventListener('touchmove', e => {
  if (lpT) { const t0 = e.touches[0]; if (!sw || Math.abs(t0.clientX - sw.x) > 8 || Math.abs(t0.clientY - sw.y) > 8) { clearTimeout(lpT); lpT = 0; } }
  if (!sw) return; const t = e.touches[0]; sw.dx = t.clientX - sw.x; const dy = Math.abs(t.clientY - sw.y);
  if (dy > 30 && Math.abs(sw.dx) < dy) { if (sw.kind === 'back') backSnap(sw, false); else if (sw.el) sw.el.style.transform = ''; sw = null; return; }
  if (sw.kind === 'set') { sw.el.style.transition = 'none'; sw.el.style.transform = `translateX(${sw.dx > 0 ? Math.min(90, sw.dx) : sw.el.querySelector('.set-del') ? sw.dx : 0}px)`; }
  if (sw.kind === 'back') backDrag(sw, t, e.timeStamp);
}, { passive: true });
document.addEventListener('touchend', () => {
  clearTimeout(lpT); lpT = 0;
  if (!sw) return; const s0 = sw; sw = null;
  if (s0.kind === 'set') {
    s0.el.style.transition = 'transform .2s ease'; s0.el.style.transform = '';
    // Swipe left: the row slides over to show Delete beside it; a long swipe deletes (Job, 8 Nov, like Messenger). Swipe right logs the set.
    const del = s0.el.querySelector('.set-del');
    if (del && s0.dx < -s0.el.offsetWidth * 0.55) { s0.el.style.transform = 'translateX(-100%)'; setTimeout(() => del.click(), 180); }
    else if (del && s0.dx < -50) { s0.el.classList.add('sw-open'); }
    else if (s0.dx > 70) { const [, ei, si] = s0.el.id.split('-').map(Number); if (A && A.ex[ei] && A.ex[ei].sets[si] && !A.ex[ei].sets[si].done) logSet(ei, si); } // swipe right only logs, never un-logs
  } else backSnap(s0, s0.dx > s0.el.offsetWidth * 0.35 || (s0.v > 0.45 && s0.dx > 24));
});

// Hold-to-finish: the button fills under the thumb, the action runs when it's full. Keyboard Enter still works (click with detail 0).
let HOLD_T = 0, HOLD_AT = 0;
const holdOff = () => { clearTimeout(HOLD_T); document.querySelectorAll('.holding').forEach(b => b.classList.remove('holding')); };
document.addEventListener('pointerdown', e => { const b = e.target.closest('.hold'); if (!b || b.disabled) return; holdOff(); b.classList.add('holding'); HOLD_T = setTimeout(() => { b.classList.remove('holding'); HOLD_AT = Date.now(); buzz(20); const f = ACT[b.dataset.a]; if (f) f(b, {}); }, 650); });
['pointerup', 'pointercancel'].forEach(t => document.addEventListener(t, holdOff));

// Swipe back: the page follows the finger and the page before it slides in underneath; a flick counts too.
function underHTML() { const st = NAV.stack; NAV.stack = st.slice(0, -1); try { return resolveVars(viewHTML(NAV.stack[NAV.stack.length - 1])); } catch (e) { return ''; } finally { NAV.stack = st; } }
function backDrag(s, t, ts) {
  const d = Math.max(0, s.dx), w = s.el.offsetWidth || 1, k = d / w;
  if (ts > s.lt) { s.v = (t.clientX - s.lx) / (ts - s.lt); s.lx = t.clientX; s.lt = ts; }
  if (!s.u && d > 6 && s.el.id === 'screen') { s.u = document.createElement('div'); s.u.id = 'under'; s.u.setAttribute('aria-hidden', 'true'); s.u.innerHTML = underHTML(); s.el.before(s.u); }
  s.el.style.transition = 'none'; s.el.style.transform = `translateX(${d}px)`; s.el.classList.add('sw-back');
  if (s.u) { s.u.style.transition = 'none'; s.u.style.transform = `translateX(${(k - 1) * 30}%)`; s.u.style.opacity = .35 + .65 * k; }
}
function backSnap(s, go) {
  const el = s.el, u = s.u, ease = 'transform .22s var(--ease), opacity .22s var(--ease)';
  el.style.transition = ease; if (u) u.style.transition = ease;
  if (go) { el.style.transform = `translateX(${el.offsetWidth}px)`; if (u) { u.style.transform = 'none'; u.style.opacity = 1; } }
  else { el.style.transform = ''; el.style.opacity = ''; if (u) { u.style.transform = 'translateX(-30%)'; u.style.opacity = .35; } }
  setTimeout(() => {
    if (go) { el.style.transition = 'none'; if (el.id === 'wk') minimizeWk(); else { NAV.keepScroll = false; back(); } }
    el.style.transform = ''; el.style.opacity = ''; el.classList.remove('sw-back'); if (u) u.remove();
    requestAnimationFrame(() => { el.style.transition = ''; });
  }, 230);
}

// ---------- boot ----------
// ---------- Feedback and account deletion ----------
const FB_KINDS = [['Bug', 'Something broke', 'What did you tap, and what happened?'], ['Idea', 'I wish it could…', 'What would make Job’s Done better?'], ['Off', 'Felt off', 'What felt wrong or confusing?'], ['Love', 'I like this', 'What do you like? It helps to know what to keep.']];
function openFeedback() {
  let kind = 0;
  const sh = openSheet(`<div class="stack fb"><div><h2>Tell us anything</h2><p class="cap m0">It goes straight to the person who builds Job’s Done.</p></div>
    <div class="fb-kinds" role="radiogroup" aria-label="What is it?">${FB_KINDS.map((k, i) => `<button class="chip" role="radio" aria-checked="${i === 0}" data-fk="${i}">${k[1]}</button>`).join('')}</div>
    <textarea class="input" id="fb-t" maxlength="2000" rows="5" placeholder="${FB_KINDS[0][2]}"></textarea>
    <button class="btn primary block" id="fb-s">Send</button></div>`, { label: 'Send feedback', mount: b => {
    const ta = b.querySelector('#fb-t');
    b.querySelectorAll('[data-fk]').forEach(x => x.onclick = () => { kind = +x.dataset.fk; b.querySelectorAll('[data-fk]').forEach(y => y.setAttribute('aria-checked', y === x)); ta.placeholder = FB_KINDS[kind][2]; ta.focus(); });
    b.querySelector('#fb-s').onclick = async ev => {
      const t = ta.value.trim(); if (!t) return ta.focus();
      if (!(HOSTED && USER && SB)) { toast('Sign in to send feedback.'); return; }
      const btn = ev.currentTarget; if (btn.disabled) return; btn.disabled = true;
      const { error } = await SB.from('jobdone_feedback').insert({ user_id: USER.id, email: USER.email || null, body: `[${FB_KINDS[kind][0]}] ${t}`.slice(0, 2000) });
      if (error) { btn.disabled = false; toast('Couldn’t send it. Check your connection and try again.'); return; }
      closeSheet(sh); toast('Thanks! Feedback sent.');
    };
  } });
}

// Admin (owner only, v183; full page v184, Job 14 Nov): everything from jobdone_admin_stats (supabase/admin.sql),
// refreshed every minute while open. The server checks it's the owner. Own dark look, not the app theme (Job asked).
let ADM = { d: null, at: 0, busy: false };
const admN = x => (+x || 0).toLocaleString('en');
const admAgo = ts => { if (!ts) return 'never'; const s = Math.max(0, (Date.now() - new Date(ts)) / 1000); return s < 90 ? 'just now' : s < 3600 ? Math.round(s / 60) + ' min ago' : s < 86400 ? Math.round(s / 3600) + ' h ago' : Math.round(s / 86400) + ' d ago'; };
const admDay = ts => ts ? new Date(ts).toLocaleDateString('en', { day: 'numeric', month: 'short' }) : '—';
const admTile = (v, l, sub, cls = '') => `<div class="ax-t ${cls}"><b>${v}</b><span>${l}</span>${sub ? `<i>${sub}</i>` : ''}</div>`;
const admBars = (vals, labels, hi) => { const m = Math.max(1, ...vals); return `<div class="ax-bars">${vals.map((v, i) => `<div class="${i === hi ? 'on' : ''}"><em>${v || ''}</em><i style="height:${v ? Math.max(3, Math.round(v / m * 46)) : 0}px"></i><span>${labels[i] || ''}</span></div>`).join('')}</div>`; };
const admList = (rows, max) => rows.length ? `<div class="ax-ls">${rows.map(r => `<div><span>${esc(r.n)}</span><i style="width:${r.c / max * 100}%"></i><b>${admN(r.c)}</b></div>`).join('')}</div>` : '<p class="ax-dim">Nothing yet.</p>';
const admSec = (t, body) => `<section class="ax-s"><h3>${t}</h3>${body}</section>`;
function admBody(d) {
  if (d === null) return `<div class="ax-s">${skRows(4)}</div><div class="ax-s">${skRows(4)}</div>`;
  if (!d) return '<p class="ax-dim">Couldn’t load the numbers. Check your connection, it tries again in a minute.</p>';
  const td = d.today || {}, us = d.users || [], d14 = d.days14 || [], thN = k => ((THEMES.find(t => t.k === k) || {}).name || k || '—');
  const st = u => u.now ? `<b class="g">Working out · ${esc(u.now)}</b>` : u.gym ? '<b class="g">At the gym</b>' : u.on ? '<b class="g">Online</b>' : `Seen ${admAgo(u.seen)}`;
  const dot = u => u.on || u.now ? 'on' : u.seen && Date.now() - new Date(u.seen) < 36e5 ? 'warm' : '';
  const people = `<div class="ax-ppl">${us.map(u => `<div class="ax-p"><i class="ax-dot ${dot(u)}"></i><div class="ax-pm"><div class="ax-pn"><b>${esc(u.n)}</b><span>${st(u)}</span></div>
    <div class="ax-pe">${esc(u.e || '')}</div><div class="ax-pt">Joined ${admDay(u.joined)} · ${esc(thN(u.th))} · ${u.fr} friend${u.fr === 1 ? '' : 's'}${u.push ? ' · alerts on' : ''}${u.last ? ' · last workout ' + admDay(u.last) : ''}</div></div>
    <div class="ax-pw"><b>${admN(u.w7)}</b><span>7 d</span><em>${admN(u.w30)} / ${admN(u.wAll)}</em></div></div>`).join('')}</div>`;
  const live = (d.liveWorkouts || []).map(w => `<div class="ax-row"><span>${esc(w.n)}</span><span>${esc(w.split || 'Workout')} · ${admN(w.mins)} min</span></div>`).join('');
  const dl = d14.map((x, i) => i % 2 ? '' : new Date(x.d + 'T00:00').toLocaleDateString('en', { day: 'numeric' }));
  const lifts = d.topLifts7 || [], splits = d.topSplits30 || [], mb = (+d.dbBytes || 0) / 1048576;
  const cron = (d.cron || []).map(c => `<div class="ax-row"><span>${esc(c.n.replace('jobdone-', ''))}</span><span class="${c.fails24 ? 'r' : c.ok === false ? 'r' : ''}">${c.last ? admAgo(c.last) : 'not run'}${c.fails24 ? ` · ${c.fails24} failed today` : c.ok === false ? ' · failed' : ''}</span></div>`).join('');
  const errs = (d.errorsLast || []).map(e => `<div class="ax-er"><span>${admAgo(e.at)}${e.v ? ' · ' + esc(e.v) : ''}</span>${esc(e.m || '')}</div>`).join('');
  const fbs = (d.feedbackLast || []).map(f => `<div class="ax-er"><span>${admAgo(f.at)}</span>${esc(f.b || '')}</div>`).join('');
  const themes = Object.entries(d.themes || {}).sort((a, b) => b[1] - a[1]).map(([k, c]) => ({ n: thN(k), c }));
  return admSec('Right now', `<div class="ax-g4">${admTile(admN(d.online), 'Online', 'app open')}${admTile(admN((d.liveWorkouts || []).length), 'Training')}${admTile(admN((d.atGym || []).length), 'At the gym')}${admTile(d.lastActivity ? agoShort(d.lastActivity).replace(/^1m$/, 'now') : '—', 'Last activity')}</div>${live ? `<div class="ax-box">${live}</div>` : ''}${d.restQueued ? `<p class="ax-dim">${admN(d.restQueued)} rest alert${d.restQueued === 1 ? '' : 's'} queued</p>` : ''}`)
  + admSec('Today', `<div class="ax-g4">${admTile(admN(td.workouts), 'Workouts')}${admTile(admN(td.people), 'Trained')}${admTile(admN(td.sets), 'Sets')}${admTile(admN(td.volume), 'kg lifted')}${admTile(admN(td.active), 'Opened app')}${admTile(admN(td.signups), 'Sign-ups')}${admTile(admN(td.posts), 'Posts')}${admTile(admN(td.comments), 'Comments')}${admTile(admN(td.nudges), 'Nudges')}${admTile(admN(td.reminders), 'Reminders')}${admTile(admN(td.restPushes), 'Rest alerts', '', 'w2')}</div>`)
  + admSec(`People · ${admN(us.length)}`, people)
  + admSec('Growth', `<div class="ax-g4">${admTile(admN(d.accounts), 'Accounts', `+${admN(d.new7)} this week · +${admN(d.new30)} in 30 d`, 'w2')}${admTile(admN(d.active7), 'Active 7 d', `${admN(d.active30)} in 30 d`)}${admTile(admN(d.trained7), 'Trained 7 d', `${admN(d.trained30)} in 30 d`)}${admTile(admN(d.signin7), 'Signed in 7 d')}${admTile(admN(d.neverTrained), 'Never trained')}${admTile(admN(d.signupAttempts24), 'Sign-up tries 24 h', '', 'w2')}</div>
    <div class="ax-cap">Workouts per day · 14 days</div>${admBars(d14.map(x => x.w), dl, d14.length - 1)}<div class="ax-cap">People training per day</div>${admBars(d14.map(x => x.p), dl, d14.length - 1)}<div class="ax-cap">Sign-ups per day</div>${admBars(d14.map(x => x.s), dl, d14.length - 1)}`)
  + admSec('Training', `<div class="ax-g4">${admTile(admN(d.workouts7), 'Workouts 7 d', `${admN(d.workouts30)} in 30 d`)}${admTile(admN(d.workoutsAll), 'All time')}${admTile(d.avgMins7 != null ? admN(d.avgMins7) + 'm' : '—', 'Avg length')}${admTile(d.avgSets7 != null ? d.avgSets7 : '—', 'Avg sets')}${admTile(admN(d.setsAll), 'Sets all time')}${admTile(admN(Math.round((+d.volumeAll || 0) / 1000)) + ' t', 'Lifted all time')}${admTile(admN(d.parties7), 'Party workouts 7 d', `${admN(d.partyPeople7)} people`, 'w2')}</div>
    <div class="ax-cap">When people start (last 30 days, Manila time)</div>${admBars(d.hours30 || [], (d.hours30 || []).map((_, h) => h % 6 ? '' : h + ':00'), -1)}
    <div class="ax-cap">Top lifts this week (sets)</div>${admList(lifts, Math.max(1, ...lifts.map(x => x.c)))}<div class="ax-cap">Top splits · 30 days</div>${admList(splits, Math.max(1, ...splits.map(x => x.c)))}<div class="ax-cap">Themes</div>${admList(themes, Math.max(1, ...themes.map(x => x.c)))}`)
  + admSec('Friends and social', `<div class="ax-g4">${admTile(admN(d.friendships), 'Friendships')}${admTile(admN(d.requestsPending), 'Requests waiting')}${admTile(admN(d.posts48), 'Posts 48 h', `${admN(d.posts7)} in 7 d`)}${admTile(admN(d.comments7), 'Comments 7 d')}${admTile(admN(d.reacts), 'Reactions')}${admTile(admN(d.nudges7), 'Nudges 7 d')}${admTile(admN(d.crews), 'Crews')}${admTile(admN(d.gyms), 'Gyms', `${admN(d.gymMembers)} members`)}</div>`)
  + admSec('Notifications', `<div class="ax-g4">${admTile(admN(d.pushPeople), 'Alerts on', `${admN(d.pushDevices)} devices`)}${admTile(admN(d.restSent24), 'Rest alerts 24 h')}${admTile(admN(d.remindOn), 'Daily reminder on')}${admTile(admN(d.restQueued), 'Queued now')}</div>`)
  + admSec('Feedback and reports', `<div class="ax-g4">${admTile(admN(d.feedback7), 'Feedback 7 d')}${admTile(admN(d.reports), 'Reports open', '', +d.reports ? 'warn' : '')}${admTile(admN(d.suspended), 'Suspended')}${admTile(admN(d.hiddenPosts), 'Hidden posts')}</div>${fbs ? `<div class="ax-box">${fbs}</div>` : ''}<button class="ax-btn" data-a="fbInbox">Open inbox</button>`)
  + admSec('Health', `<div class="ax-g4">${admTile(admN(d.errors24), 'Errors 24 h', '', +d.errors24 ? 'warn' : '')}${admTile(admN(d.errors7), 'Errors 7 d')}${admTile(d.backupAt ? agoShort(d.backupAt) + ' ago' : 'none', 'Last backup', `${admN(d.backupUsers)} accounts`)}${admTile(mb.toFixed(0) + ' MB', 'Database', 'of 500 MB free')}</div>
    <div class="ax-meter"><i style="width:${Math.min(100, mb / 5)}%"></i></div>${errs ? `<div class="ax-cap">Latest errors</div><div class="ax-box">${errs}</div>` : ''}
    <div class="ax-cap">Scheduled jobs</div><div class="ax-box">${cron}</div>
    <div class="ax-cap">Biggest tables</div><div class="ax-box">${(d.tables || []).map(x => `<div class="ax-row"><span>${esc(x.n)}</span><span>${(x.b / 1048576).toFixed(1)} MB</span></div>`).join('')}</div>`)
  + '<p class="ax-dim">Names, emails and activity only. Body weight, photos, notes and measurements stay private.</p>';
}
async function admLoad() {
  if (ADM.busy) return; ADM.busy = true;
  try { ADM.d = await gymRpc('jobdone_admin_stats', {}); ADM.at = Date.now(); } catch (e) { if (!ADM.d) ADM.d = false; ADM.at = Date.now(); }
  ADM.busy = false;
  const el = $('#ax-body'); if (el) el.innerHTML = admBody(ADM.d);
}
let ADM_T = null;
function admTick() { // every second while the page is open: the "updated" line, and a new fetch each minute
  const el = $('#ax-up'); if (!el) { clearInterval(ADM_T); ADM_T = null; return; }
  if (!document.hidden && Date.now() - ADM.at > 60000) admLoad();
  el.textContent = ADM.busy ? 'Updating…' : ADM.at ? `Updated ${Math.round((Date.now() - ADM.at) / 1000)} s ago · every minute` : '';
}
function viewAdmin() {
  if (!ADM_T) ADM_T = setInterval(admTick, 1000);
  if (Date.now() - ADM.at > 60000) setTimeout(admLoad);
  return `<div class="stack admx">${backBtn('Settings')}<div class="ax-hd"><div><h1>Admin</h1><span id="ax-up" class="ax-dim"></span></div><button class="ax-btn" data-a="admRefresh">Refresh</button></div><div id="ax-body">${admBody(ADM.d)}</div></div>`;
}

async function openInbox() {
  const sh = openSheet(`<div class="stack"><h2>Inbox</h2><div id="ib-r"></div><div><div class="eyebrow mb1">Feedback</div><div id="ib" class="cap">${skRows(3)}</div></div></div>`, { label: 'Inbox', mount: async b => {
    // Reports (supabase/reports.sql). Missing until that SQL runs; then this section just stays empty.
    const reps = async () => {
      let r; try { r = await gymRpc('jobdone_reports_inbox', {}); } catch (e) { return; }
      const el = b.querySelector('#ib-r'); if (!el) return;
      el.innerHTML = !r || !r.length ? '' : `<div class="eyebrow mb1">Reports</div><div class="list">${r.map(x => `<div class="li"><div class="grow">
        <div class="t f15 pre">${esc(x.copy)}</div>
        <div class="s">${esc(x.what)} by ${esc(x.target_n || 'someone')} · ${plural(+x.reports, 'report')}${x.hidden ? ' · hidden' : ''}${x.gone ? ' · already gone' : ''}${x.suspended ? ' · suspended' : ''} · ${esc(fmtDate(String(x.at).slice(0, 10)))}</div>
        <div class="row g2 mt2 wrap"><button class="btn sm" data-mod="remove" data-k="${x.id}">Remove</button><button class="btn sm" data-mod="suspend" data-k="${x.id}">Remove + suspend 7 days</button><button class="btn sm ghost" data-mod="dismiss" data-k="${x.id}">Dismiss</button></div>
      </div></div>`).join('')}</div>`;
      el.querySelectorAll('[data-mod]').forEach(x => x.onclick = async () => { el.querySelectorAll('[data-mod]').forEach(y => y.disabled = true);
        try { await gymRpc('jobdone_moderate', { p_report: +x.dataset.k, p_action: x.dataset.mod, p_days: 7 }); toast(x.dataset.mod === 'dismiss' ? 'Dismissed' : x.dataset.mod === 'suspend' ? 'Removed and suspended for 7 days' : 'Removed'); FEED = null; }
        catch (e) { toast('Couldn’t do that. Try again.'); }
        reps(); });
    };
    reps();
    const { data, error } = await SB.from('jobdone_feedback').select('email,body,created_at').order('created_at', { ascending: false }).limit(100);
    b.querySelector('#ib').innerHTML = error ? 'Couldn’t load feedback.' : !data.length ? 'No feedback yet.' : `<div class="list">${data.map(f => `<div class="li"><div class="grow"><div class="t f15 pre">${esc(f.body)}</div><div class="s">${esc(f.email || 'unknown')} · ${esc(fmtDate(f.created_at.slice(0, 10)))}</div></div></div>`).join('')}</div>`;
  } });
}
function openDeleteAccount() {
  const sh = openSheet(`<div class="stack"><h2>Delete account</h2>
    <p class="m0 f15">This permanently deletes your account and everything in it: workouts, weights, steps, splits, measurements and photos. It can’t be undone.</p>
    <p class="m0 cap">Want a copy first? Use Settings → Your data → Export backup.</p>
    <div class="field"><label for="da-t">Type DELETE to confirm</label><input class="input" id="da-t" autocomplete="off" autocapitalize="characters"></div>
    <button class="btn block danger-fill" id="da-go" disabled>Type DELETE first</button><button class="btn ghost block" data-a="closeSheet">Cancel</button></div>`, { label: 'Delete account', mount: b => {
    const go = b.querySelector('#da-go');
    b.querySelector('#da-t').oninput = e => { go.disabled = e.target.value.trim().toUpperCase() !== 'DELETE'; go.textContent = go.disabled ? 'Type DELETE first' : 'Delete my account'; };
    go.onclick = async () => {
      go.disabled = true; go.textContent = 'Deleting…';
      try {
        const { data } = await SB.auth.getSession(); const tok = data && data.session && data.session.access_token;
        const r = await fetch(CFG.supabaseUrl.replace(/\/$/, '') + '/functions/v1/delete-account', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + tok, apikey: CFG.supabaseAnonKey } });
        if (!r.ok) throw new Error('failed');
        forgetAccount(); await pushForget(false); // the server already dropped this account's push rows
        closeSheet(sh); await SB.auth.signOut().catch(() => {}); toast('Your account and data were deleted.', 4000);
      } catch (e) { go.disabled = false; go.textContent = 'Delete my account'; toast('Couldn’t delete it. Check your connection and try again.'); }
    };
  } });
}
// ---------- Add to Home Screen guide (shown once after first sign-in, and in Me) ----------
let installEvt = null;
addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvt = e; });
const isStandalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const devOS = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1) ? 'ios' : /Android/i.test(navigator.userAgent) ? 'android' : 'ios';
const A2HS_SHARE = '<svg class="a2-ic" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12M8 7l4-4 4 4M6 11H5a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-8a1 1 0 0 0-1-1h-1"/></svg>';
const A2HS_ADD = '<svg class="a2-ic" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="4" y="4" width="16" height="16" rx="4"/><path d="M12 8v8M8 12h8"/></svg>';
const A2HS_DOTS = '<svg class="a2-ic" width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="5" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="12" cy="19" r="2"/></svg>';
function installSteps(os) {
  const st = os === 'ios' ? [
    ['Open this page in <b>Safari</b>.', ''],
    [`Tap the <b>Share</b> button at the bottom of the screen.`, A2HS_SHARE],
    ['Scroll down and tap <b>Add to Home Screen</b>.', A2HS_ADD],
    ['Tap <b>Add</b> in the top right corner.', ''],
  ] : [
    ['Open this page in <b>Chrome</b>.', ''],
    ['Tap the <b>menu</b> in the top right corner.', A2HS_DOTS],
    ['Tap <b>Add to Home screen</b> or <b>Install app</b>.', A2HS_ADD],
    ['Tap <b>Install</b> to confirm.', ''],
  ];
  return `<ol class="a2-steps">${st.map(([t, ic], i) => `<li><span class="a2-n">${i + 1}</span><span class="grow">${t}</span>${ic}</li>`).join('')}</ol>`;
}
function openInstallGuide(first) {
  let os = devOS();
  const sh = openSheet(`<div class="stack"><div class="a2-hero"><div><div class="f22 fw7">${first ? 'Put Job’s Done on your Home Screen' : 'Add to Home Screen'}</div><div class="mt1 cap">It opens full screen like a normal app, and you stay signed in.</div></div></div>
    ${isStandalone() ? '<div class="note">You’re already using Job’s Done from your Home Screen.</div>' : ''}
    <div class="seg"><button data-os="ios">iPhone</button><button data-os="android">Android</button></div>
    <div id="a2-body"></div>
    <button class="btn primary block" id="a2-ok">${first ? 'Got it' : 'Done'}</button></div>`, { label: 'Add to Home Screen', mount: b => {
    const draw = () => {
      b.querySelectorAll('[data-os]').forEach(x => x.classList.toggle('on', x.dataset.os === os));
      b.querySelector('#a2-body').innerHTML = (os === 'android' && installEvt ? '<button class="btn block" id="a2-inst">Install now</button><div class="mt3 mb2 cap tc">or do it yourself:</div>' : '') + installSteps(os)
        + `<div class="mt3 cap">${os === 'ios' ? 'Then open Job’s Done from its new icon. If you added it before, remove the old icon first to get the newest one.' : 'Then open Job’s Done from its new icon on your Home Screen.'}${first ? ' Sign in there with the same email and password.' : ''} You can find these steps again in Settings.</div>`;
      const ib = b.querySelector('#a2-inst'); if (ib) ib.onclick = async () => { installEvt.prompt(); try { const r = await installEvt.userChoice; if (r.outcome === 'accepted') { closeSheet(sh); toast('Installed. Open Job’s Done from your Home Screen.'); } } catch (e) {} installEvt = null; draw(); };
    };
    b.querySelectorAll('[data-os]').forEach(x => x.onclick = () => { os = x.dataset.os; draw(); });
    b.querySelector('#a2-ok').onclick = () => closeSheet(sh);
    draw();
  } });
}
// Once per account on this device, on the first sign-in, unless already opened from the Home Screen.
function maybeInstallGuide() {
  if (S && UI.a2hs && !S.profile.a2hs) { S.profile.a2hs = UI.a2hs; persist('jd/meta'); }
  // Shown after the first saved workout, not during setup (review, 15 Oct).
  if (!HOSTED || UI.a2hs || (S && S.profile.a2hs) || isStandalone() || !S || !Object.keys(S.workouts || {}).length) return false;
  UI.a2hs = today(); lsSave(); if (S) { S.profile.a2hs = UI.a2hs; persist('jd/meta'); }
  setTimeout(() => openInstallGuide(true), 600);
  return true;
}
// A workout left open (forgot to tap Finish) is the top complaint about Strong and Hevy: their timers run for hours.
// After 2 hours with no set logged, ask once; "Finish at last set" saves the real duration.
const STALE_MS = 2 * 3600e3;
function lastSetAt() { return A ? Math.max(A.start, ...A.ex.flatMap(e => e.sets.map(s => (s.done && s.at) || 0))) : 0; }
function maybeStale() {
  if (!A || A.endAt || SHEETS.length) return false;
  const last = lastSetAt(), idle = Date.now() - Math.max(last, A.staleOk || 0);
  if (idle < STALE_MS) return false;
  const any = A.ex.some(e => e.sets.some(s => s.done));
  const day = ymd(new Date(A.start)) === today() ? '' : fmtDate(ymd(new Date(A.start)), { wd: true }) + ', ';
  const sh = openSheet(`<div class="stack"><h2>Still training?</h2>
    <p class="m0 sec">${esc(A.splitName)} has been open since ${day}${hm(A.start)}.${any ? ` Your last set was at ${hm(last)}.` : ' No sets logged yet.'}</p>
    ${any ? `<button class="btn block primary" id="st-fin">Finish at ${hm(last)}</button>` : ''}
    <button class="btn block ${any ? '' : 'primary'}" id="st-keep">Keep going</button>
    <button class="btn block ghost c-neg" id="st-del">Discard workout</button></div>`, { label: 'Still training?' });
  sh.el.querySelector('#st-keep').onclick = () => { A.staleOk = Date.now(); closeSheet(sh); touchA(); openWk(); };
  sh.el.querySelector('#st-del').onclick = () => { closeSheet(sh); ACT.wkDiscard(); };
  const f = sh.el.querySelector('#st-fin');
  if (f) f.onclick = () => { closeSheet(sh); A.endAt = last; if (!A.date && ymd(new Date(A.start)) !== today()) A.date = ymd(new Date(A.start)); A.view = 'summary'; A.open = true; touchA(); };
  return true;
}
function maybePrompt() {
  if (maybeStale()) return;
  if (maybeImportSplit()) return;
  if (maybeInstallGuide()) return;
  if (!S || !S.imported && !S.splits.length) return;
  const t = today();
  if (S.profile.noWeighPrompt || S.weights[t] || UI.lastPrompt === t || (A && A.open)) return;
  UI.lastPrompt = t; lsSave();
  setTimeout(() => openWeighIn(t, true), 500);
}
// ---------- hosted: Supabase accounts ----------
function firstName() {
  const m = USER && USER.user_metadata || {};
  const n = (m.full_name || m.name || '').trim().split(/\s+/)[0];
  if (n) return n;
  if (PUBLIC) { const e = ((USER && USER.email) || '').split('@')[0].split(/[._+-]/)[0].replace(/\d+/g, ''); return e ? e[0].toUpperCase() + e.slice(1).toLowerCase() : 'there'; }
  return 'Job';
}
const TABLE = 'jobdone_docs';
function supaDB() {
  const fail = error => { const e = new Error(error.message || 'Request failed'); e.code = /quota|limit/i.test(error.message || '') ? 'resource_exhausted' : 'unavailable'; return e; };
  return {
    doc: path => ({
      get: async () => { const { data, error } = await SB.from(TABLE).select('body').eq('path', path).maybeSingle(); if (error) throw fail(error); return { exists: !!data, data: () => data ? data.body : undefined }; },
      set: async body => { const { error } = await SB.from(TABLE).upsert({ user_id: USER.id, path, body, updated_at: new Date().toISOString() }); if (error) throw fail(error); },
      delete: async () => { const { error } = await SB.from(TABLE).delete().eq('path', path); if (error) throw fail(error); },
    }),
    stamp: async () => { const { data, error } = await SB.from(TABLE).select('updated_at').eq('user_id', USER.id).order('updated_at', { ascending: false }).limit(1).maybeSingle(); if (error) throw fail(error); return data ? data.updated_at : null; },
    collection: c => ({
      get: async () => { const { data, error } = await SB.from(TABLE).select('path,body').like('path', c + '/%'); if (error) throw fail(error); const docs = (data || []).map(r => ({ id: r.path.split('/').pop(), exists: true, data: () => r.body })); return { docs, size: docs.length, empty: !docs.length }; },
    }),
  };
}
function renderSignIn(stage = 'start', email = '', msg = '') {
  ready = false; S = null; A = null;
  applyTheme('mono'); // Job (16 Oct): signed out always looks like Agent, whatever the last account used
  $('#wk').hidden = true;
  const make = stage === 'create';
  $('#app').innerHTML = `<main id="screen" class="pb8"><div class="g3 pt6 stack" style="max-width:420px;margin:0 auto">
    <div class="row g2 wm-row"><div class="wordmark">Job’s <span>Done</span></div><span class="beta-pill">Early beta</span></div>
    <div><h1>${make ? 'Create account' : 'Sign in'}</h1><p class="m0 mt2 sec">Your workouts, weights and splits are saved to your account, so they’re on every device you sign in on.</p></div>
    ${make ? `<div class="field"><label for="si-name">Your first name</label><input class="input" id="si-name" autocomplete="given-name" maxlength="40" placeholder="Alex"></div>` : ''}
    <div class="field"><label for="si-email">Email</label><input class="input" id="si-email" type="email" inputmode="email" autocomplete="email" placeholder="you@example.com" value="${esc(email)}"></div>
    <div class="field"><label for="si-pw">Password</label><div class="pw-wrap"><input class="input" id="si-pw" type="password" maxlength="72" autocomplete="${make ? 'new-password' : 'current-password'}" placeholder="${make ? 'At least 8 characters' : ''}"><button type="button" class="pw-eye link" id="si-eye" aria-label="Show password">Show</button></div></div>
    ${make ? `<p class="m0 sec pw-meter" id="si-str" aria-live="polite"></p>` : ''}
    ${make ? `<div class="field"><label for="si-pw2">Confirm password</label><input class="input" id="si-pw2" type="password" autocomplete="new-password" placeholder="Type it again"></div>
    <p class="m0 cap">Want extra protection? You can turn on two-step sign-in once you’re in. It’s optional.</p>` : ''}
    ${make ? `<label class="g2 row cap si-age"><input type="checkbox" id="si-age" class="cbox"><span>I’m 13 or older and I agree to the <a href="privacy.html" target="_blank" rel="noopener">Privacy Policy</a> and <a href="terms.html" target="_blank" rel="noopener">Terms</a>.</span></label>
    <input id="si-web" name="website" tabindex="-1" autocomplete="off" class="hp" aria-hidden="true">` : ''}
    <button class="btn primary block" id="si-go">${make ? 'Create account' : 'Sign in'}</button>
    <div class="row between"><button class="link" id="si-switch">${make ? 'I have an account' : 'Create account'}</button>${make ? '' : '<button class="link" id="si-forgot">Forgot password?</button>'}</div>
    <div class="c-neg cap" id="si-msg" role="alert" style="min-height:18px">${esc(msg)}</div>
    ${isGuest() ? '<button class="self-c link" id="si-guest">Keep using it without an account</button>' : ''}
    <div class="tc cap legal"><a href="about.html" target="_blank" rel="noopener">About</a> · <a href="privacy.html" target="_blank" rel="noopener">Privacy</a> · <a href="terms.html" target="_blank" rel="noopener">Terms</a></div>
  </div></main>`;
  const shownAt = Date.now();
  { const gb = $('#si-guest'); if (gb) gb.onclick = () => { if (guestStart()) return; // unreadable log on the phone: the button did nothing (break test, 9 Dec)
    try { localStorage.setItem(GUEST_KEY + ':unread', localStorage.getItem(GUEST_KEY) || ''); localStorage.removeItem('jd-guest'); } catch (e) {}
    toast('The log on this phone couldn’t be read. Start again, or sign in.', 4000); renderWelcomePublic(); }; }
  const m = (t, ok) => { const e = $('#si-msg'); e.textContent = t; e.style.color = ok ? 'var(--text2)' : 'var(--neg)'; };
  const emailOk = () => { const em = $('#si-email').value.trim(); if (!/^\S+@\S+\.\S+$/.test(em)) { m('Enter your email address.'); return null; } return em; };
  // Typo in the email domain (gmial.com): one tap fixes it (5 Nov)
  { const f = $('#si-email'); if (f) f.addEventListener('blur', () => { document.getElementById('si-fix')?.remove(); const fx = mailFix(f.value); if (!fx) return;
    f.closest('.field').insertAdjacentHTML('beforeend', `<button type="button" class="link cap" id="si-fix">Did you mean ${esc(fx)}?</button>`);
    document.getElementById('si-fix').onclick = () => { f.value = fx; document.getElementById('si-fix').remove(); }; }); }
  const go = async () => {
    const em = emailOk(); if (!em) return;
    const pw = $('#si-pw').value; if (pw.length < (make ? 8 : 6)) { m(make ? 'Use a password of at least 8 characters.' : 'Enter your password.'); return; }
    if (make && $('#si-pw2').value !== pw) { m('The two passwords don’t match.'); return; }
    if (make && !$('#si-age').checked) { m('Please confirm you’re 13 or older and agree to the Privacy Policy and Terms.'); return; }
    const b = $('#si-go'); b.disabled = true; b.textContent = make ? 'Creating…' : 'Signing in…';
    if (make) {
      // Accounts are made by the "signup" function, ready to use with no confirmation email.
      const er = await signUp(em, pw, $('#si-name').value.trim(), $('#si-web').value, Date.now() - shownAt);
      if (er) { b.disabled = false; b.textContent = 'Create account'; return m(er); }
    }
    const { data, error } = await SB.auth.signInWithPassword({ email: em, password: pw });
    if (error) {
      b.disabled = false; b.textContent = make ? 'Create account' : 'Sign in';
      return m(make && /invalid login/i.test(error.message) ? 'Couldn’t create the account. If you already have one, sign in instead.' : /invalid login/i.test(error.message) ? 'Wrong email or password.' : /not confirmed/i.test(error.message) ? 'Confirm your email first: open the link Supabase emailed you, then sign in here.' : /rate/i.test(error.message) ? 'Too many tries. Wait a minute, then try again.' : error.message);
    }
    if (make && !data.session) { b.textContent = 'Create account'; b.disabled = false; m('Almost done: open the confirmation email, tap its link, then sign in here.', true); }
  };
  $('#si-go').onclick = go;
  // Password strength hint on Create account: length and variety, plus a few very common passwords.
  if (make) $('#si-pw').oninput = () => { const v = $('#si-pw').value, e = $('#si-str'); if (!v) { e.textContent = ''; return; }
    const kinds = [/[a-z]/, /[A-Z]/, /[0-9]/, /[^A-Za-z0-9]/].filter(r => r.test(v)).length, common = /^(password|12345678|123456789|qwerty|iloveyou|11111111|abc12345|password1)$/i.test(v);
    const sc = common || v.length < 8 ? 0 : v.length >= 14 || (v.length >= 10 && kinds >= 3) ? 2 : 1;
    e.textContent = ['Too weak: use 8 or more characters, not a common password.', 'Okay. Longer or mixed characters make it stronger.', 'Strong password.'][sc]; e.dataset.s = sc; };
  $('#si-eye').onclick = () => { const show = $('#si-pw').type === 'password'; for (const id of ['#si-pw', '#si-pw2']) { const e = $(id); if (e) e.type = show ? 'text' : 'password'; } $('#si-eye').textContent = show ? 'Hide' : 'Show'; $('#si-eye').setAttribute('aria-label', show ? 'Hide password' : 'Show password'); };
  for (const id of ['#si-email', '#si-pw', ...(make ? ['#si-pw2'] : [])]) $(id).onkeydown = e => { if (e.key === 'Enter') go(); };
  $('#si-switch').onclick = () => { if (make) return renderSignIn('start', $('#si-email').value.trim()); OB = null; applyTheme('mono'); renderWelcomePublic(); }; // Create account starts the intro; the account is its last step
  if (!make) $('#si-forgot').onclick = () => openRecover($('#si-email').value.trim(), em => { renderSignIn('start', em, ''); setTimeout(() => m('Password changed. Sign in with the new one.', true), 50); });

}
function openSetPassword(recovery = false) {
  // Changing a password asks for the current one; a reset link (recovery) has already proved who you are.
  const title = recovery ? 'Set a new password' : 'Change password';
  openSheet(`<div class="stack"><h2>${esc(title)}</h2>
    <p class="m0 f15 sec">Use this with your email to sign in on any device.</p>
    ${recovery ? '' : `<div class="field"><label for="pw-cur">Current password</label><input class="input" id="pw-cur" type="password" autocomplete="current-password"></div>`}
    ${!recovery && MFA_ON ? `<div class="field"><label for="pw-code">Code from your authenticator app</label><input class="input num" id="pw-code" inputmode="numeric" autocomplete="one-time-code" maxlength="6"></div>` : ''}
    <div class="field"><label for="pw-new">New password</label><input class="input" id="pw-new" type="password" autocomplete="new-password" placeholder="At least 8 characters"></div>
    <div class="field"><label for="pw-new2">New password again</label><input class="input" id="pw-new2" type="password" autocomplete="new-password"></div>
    <button class="btn primary block" id="pw-save">Save password</button><div class="c-neg cap" id="pw-msg"></div>
    <button class="btn ghost block" data-a="closeSheet">Cancel</button></div>`, { label: title, mount: el => {
    const msg = t => { el.querySelector('#pw-msg').textContent = t; };
    el.querySelector('#pw-save').onclick = async ev => {
      const btn = ev.currentTarget, pw = el.querySelector('#pw-new').value, pw2 = el.querySelector('#pw-new2').value;
      if (pw.length < 8) return msg('Use at least 8 characters.');
      if (pw !== pw2) return msg('The two new passwords don’t match.');
      btn.disabled = true;
      if (!recovery) {
        const cur = el.querySelector('#pw-cur').value;
        const { error: e1 } = await SB.auth.signInWithPassword({ email: USER.email, password: cur });
        if (e1) { btn.disabled = false; return msg('Your current password isn’t right.'); }
        if (await needMfa()) { const code = (el.querySelector('#pw-code') || {}).value || ''; const e2 = await mfaVerify(code.replace(/\D/g, '')); if (e2) { btn.disabled = false; return msg(e2); } }
      }
      const { error } = await SB.auth.updateUser({ password: pw });
      if (error) { btn.disabled = false; return msg(error.message); }
      try { await SB.auth.signOut({ scope: 'others' }); } catch (e) {}
      closeSheet(); toast('Password saved. Other devices were signed out.');
    };
  } });
}
// ---------- Two-step sign-in (optional; authenticator app codes through Supabase MFA) ----------
// When it's on, the database only opens to sessions that passed the code (a restrictive RLS policy checks 'aal2').
let MFA_ON = false;
async function mfaFactor() { try { const { data } = await SB.auth.mfa.listFactors(); return (data && data.totp || []).find(x => x.status === 'verified') || null; } catch (e) { return null; } }
async function needMfa() { try { const { data } = await SB.auth.mfa.getAuthenticatorAssuranceLevel(); return !!data && data.nextLevel === 'aal2' && data.currentLevel !== 'aal2'; } catch (e) { return false; } }
async function mfaVerify(code, factorId) {
  if (!factorId) { const f = await mfaFactor(); if (!f) return 'Two-step sign-in isn’t set up.'; factorId = f.id; }
  const { error } = await SB.auth.mfa.challengeAndVerify({ factorId, code });
  return error ? (/invalid|expired/i.test(error.message) ? 'That code isn’t right. Check the app and try again.' : 'Couldn’t check the code. Try again.') : null;
}
function renderMfa() {
  ready = false; applyTheme('mono'); $('#wk').hidden = true;
  $('#app').innerHTML = `<main id="screen" class="pb8"><div class="g3 pt6 stack" style="max-width:420px;margin:0 auto">
    <div class="wordmark">Job’s <span>Done</span></div>
    <div><h1>Enter your code</h1><p class="m0 mt2 sec">Open your authenticator app and type the 6-digit code for Job’s Done.</p></div>
    <div class="field"><label for="mfa-code">Code</label><input class="input num" id="mfa-code" inputmode="numeric" autocomplete="one-time-code" maxlength="6" placeholder="123456"></div>
    <button class="btn primary block" id="mfa-go">Continue</button><p class="m0 c-neg cap" id="mfa-msg"></p>
    <button class="btn ghost block" id="mfa-out">Sign out</button></div></main>`;
  let busy = false;
  const go = async () => {
    const c = $('#mfa-code').value.replace(/\D/g, ''); if (c.length !== 6) { $('#mfa-msg').textContent = 'Enter the 6 digits.'; return; }
    if (busy) return; busy = true; $('#mfa-go').disabled = true;
    const err = await mfaVerify(c); busy = false;
    if (err) { $('#mfa-go').disabled = false; $('#mfa-msg').textContent = err; return; }
    MFA_ON = true; openedFor = null; $('#app').innerHTML = ''; openData();
  };
  $('#mfa-go').onclick = go; $('#mfa-code').oninput = e => { if (e.target.value.replace(/\D/g, '').length === 6) go(); };
  $('#mfa-out').onclick = () => SB.auth.signOut();
  setTimeout(() => { const e = $('#mfa-code'); if (e) e.focus(); }, 150);
}
async function openMfa() {
  const on = await mfaFactor();
  if (on) {
    return openSheet(`<div class="stack"><h2>Two-step sign-in</h2><p class="m0 f15 sec">On. Signing in on a new device asks for a code from your authenticator app as well as your password.</p>
      <button class="btn block danger-fill" id="mfa-off">Turn off</button><p class="m0 c-neg cap" id="mfa-m"></p><button class="btn ghost block" data-a="closeSheet">Close</button></div>`, { label: 'Two-step sign-in', mount: (el, sh) => {
      el.querySelector('#mfa-off').onclick = async ev => { ev.currentTarget.disabled = true; const { error } = await SB.auth.mfa.unenroll({ factorId: on.id });
        if (error) { ev.currentTarget.disabled = false; el.querySelector('#mfa-m').textContent = 'Couldn’t turn it off. Try again.'; return; }
        MFA_ON = false; closeSheet(sh); toast('Two-step sign-in is off.'); rerender(); };
    } });
  }
  try { const { data } = await SB.auth.mfa.listFactors(); for (const x of (data && data.all || []).filter(x => x.status !== 'verified')) await SB.auth.mfa.unenroll({ factorId: x.id }); } catch (e) {}
  const { data, error } = await SB.auth.mfa.enroll({ factorType: 'totp', friendlyName: 'Job’s Done' });
  if (error || !data) { toast('Couldn’t start setup. Check your connection and try again.'); return; }
  openSheet(`<div class="stack"><h2>Two-step sign-in</h2>
    <p class="m0 f15 sec">After your password, Job’s Done will also ask for a 6-digit code from an authenticator app, so a stolen password isn’t enough.</p>
    <ol class="m0 f15 sec mfa-steps"><li>Add Job’s Done to an authenticator app: tap the button on this phone, or scan the code from another device.</li><li>Type the 6-digit code it shows.</li></ol>
    <a class="btn block" id="mfa-link" href="${esc(data.totp.uri)}">Add to authenticator on this phone</a>
    <img class="mfa-qr" alt="QR code for your authenticator app">
    <p class="m0 cap sec">Or type this key: <span class="num mfa-key">${esc(data.totp.secret)}</span></p>
    <div class="field"><label for="mfa-new">6-digit code</label><input class="input num" id="mfa-new" inputmode="numeric" autocomplete="one-time-code" maxlength="6" placeholder="123456"></div>
    <button class="btn primary block" id="mfa-on">Turn on</button><p class="m0 c-neg cap" id="mfa-m"></p>
    <button class="btn ghost block" data-a="closeSheet">Cancel</button></div>`, { label: 'Two-step sign-in', mount: (el, sh) => {
    const q = String(data.totp.qr_code || ''), i = q.indexOf(','); // some versions send raw SVG after the comma; encode it so '#' and quotes survive
    el.querySelector('.mfa-qr').src = i > 0 && q.slice(i + 1).trim().startsWith('<') ? 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(q.slice(i + 1)) : q;
    el.querySelector('#mfa-on').onclick = async ev => {
      const c = el.querySelector('#mfa-new').value.replace(/\D/g, ''); if (c.length !== 6) { el.querySelector('#mfa-m').textContent = 'Enter the 6 digits.'; return; }
      ev.currentTarget.disabled = true; const err = await mfaVerify(c, data.id);
      if (err) { ev.currentTarget.disabled = false; el.querySelector('#mfa-m').textContent = err; return; }
      MFA_ON = true; closeSheet(sh); toast('Two-step sign-in is on.'); rerender();
    };
  } });
}
// ---------- Crash notes: errors on a signed-in phone are saved (message + where), so they can be found and fixed ----------
const ERR_SEEN = new Set();
function reportError(msg, src) {
  try {
    if (!HOSTED || !SB || !USER || mode !== 'cloud' || ERR_SEEN.size >= 5) return;
    msg = String(msg || '').slice(0, 500); if (!msg || /^Script error\.?$/.test(msg) || ERR_SEEN.has(msg)) return; ERR_SEEN.add(msg); sentrySend(msg, src);
    SB.from('jobdone_errors').insert({ user_id: USER.id, msg, src: String(src || '').slice(0, 300), ver: APP_VER, ua: navigator.userAgent.slice(0, 200) }).then(() => {}, () => {});
  } catch (e) {}
}
// Sentry (v198, Job 15 Nov): the same crash note, so it's grouped and emailed. No SDK, no user id, email or workout
// data: just the message, where it happened, the app version and the browser. IP storage is off in the Sentry project.
const SENTRY = 'https://o4512430782480384.ingest.us.sentry.io/api/4512434510036992/envelope/?sentry_version=7&sentry_key=b7b74f31c00139b76baa8bad55be4b63';
function sentrySend(msg, src) {
  try {
    const id = crypto.randomUUID().replace(/-/g, ''), now = new Date().toISOString();
    const ev = { event_id: id, timestamp: now, platform: 'javascript', level: 'error', release: 'jobdone@' + APP_VER, environment: location.hostname === 'jobdone-peach.vercel.app' ? 'production' : 'dev',
      exception: { values: [{ type: 'Error', value: msg }] }, tags: { where: String(src || '').slice(0, 200), theme: theme() }, request: { headers: { 'User-Agent': navigator.userAgent.slice(0, 200) } } };
    fetch(SENTRY, { method: 'POST', body: JSON.stringify({ event_id: id, sent_at: now }) + '\n{"type":"event"}\n' + JSON.stringify(ev), keepalive: true, headers: { 'Content-Type': 'text/plain;charset=UTF-8' } }).catch(() => {});
  } catch (e) {}
}
addEventListener('error', e => reportError(e.message, (e.filename || '').split('/').pop() + ':' + (e.lineno || 0) + ':' + (e.colno || 0)));
addEventListener('unhandledrejection', e => { const r = e.reason; reportError(r && (r.message || String(r)), r && r.stack ? String(r.stack).split('\n')[1] : ''); });
async function startHosted() {
  SB = window.supabase.createClient(CFG.supabaseUrl, CFG.supabaseAnonKey, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'implicit' } });
  SB.auth.onAuthStateChange((ev, session) => {
    if (ev === 'SIGNED_IN' && session && (!USER || USER.id !== session.user.id)) { USER = session.user; openData(); }
    if (ev === 'TOKEN_REFRESHED') { reconnect(); if (pend().size) retrySoon(300); }
    if (ev === 'PASSWORD_RECOVERY') setTimeout(() => openSetPassword(true), 600);
    if (ev === 'SIGNED_OUT') { USER = null; openedFor = null; DB = null; mode = 'local'; forgetShared(); if (!(isGuest() && guestStart())) renderSignIn(); } // LS_KEY stays: unsynced sets come back on the next sign-in
  });
  const { data, error } = await SB.auth.getSession();
  if (data && data.session) { USER = data.session.user; await openData(); }
  else if (!USER) {
    // No signal and the sign-in token is due a refresh: open this phone's saved data instead of the sign-in page.
    const u = savedUser();
    if (u && (error || navigator.onLine === false)) { USER = u; await openData(); } else if (!(isGuest() && guestStart())) renderStart();
  }
}
function renderStart() {
  let used = false; try { for (let i = 0; i < localStorage.length; i++) if (/^jobdone\.v1:/.test(localStorage.key(i))) used = true; } catch (e) {}
  if (used && !localStorage.getItem('jd-ob')) renderSignIn(); else { applyTheme('mono'); $('#wk').hidden = true; OB = null; renderWelcomePublic(); }
}
function savedUser() {
  try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (/^sb-.*-auth-token$/.test(k)) { const v = JSON.parse(localStorage.getItem(k)); if (v && v.user && v.user.id) return v.user; } } } catch (e) {}
  return null;
}
// Opened without signal: once it's back, send what was saved on this phone and load the account.
let reconnecting = false;
function reconnect() { if (reconnecting || mode !== 'local' || !SB || !USER || openedFor !== USER.id) return; reconnecting = true; connect(supaDB()).finally(() => { reconnecting = false; }); }
addEventListener('online', () => setTimeout(reconnect, 1500));
let openedFor = null;
async function openData() {
  if (openedFor === USER.id) return;
  if (navigator.onLine !== false && await needMfa()) { renderMfa(); return; }
  openedFor = USER.id; mfaFactor().then(f => { if (!!f !== MFA_ON) { MFA_ON = !!f; if (ready) rerender(); } });
  LS_KEY = 'jobdone.v1:' + USER.id; guestMove();
  const cached = lsLoad();
  ready = false; S = null; A = null; invalidate();
  if (cached && cached.S) { S = cached.S; A = cached.A || null; REST = restLoad(); renameLifts(S, A); UI = cached.UI || UI; ready = true; $('#app').innerHTML = ''; render(); maybePrompt(); }
  else $('#app').innerHTML = skeleton();
  await connect(supaDB());
}
async function connect(db) {
  if (TESTER) return; // tester mode stays in memory; the real account loads again when the page reloads
  if (!db) { mode = 'local'; if (!ready) { ready = true; S = null; renderWelcome(); } else rerender(); return; }
  DB = db; mode = 'cloud';
  if (S && pend().size) {
    try { for (const p of [...pend()]) { const body = docBody(p); if (body) await db.doc(p).set(body); else await db.doc(p).delete(); pend().delete(p); } pendSave(); }
    catch (e) { pendSave(); syncState = 'offline'; ready = true; rerender(); retrySoon(); toast('No signal. Using what’s saved on this phone; it will sync when you’re back online.', 3500); return; }
  }
  try {
    const had = await loadCloud();
    if (had && OB && OB.ready) { OB = null; document.documentElement.classList.remove('ob-on'); try { localStorage.removeItem('jd-ob'); } catch (e) {} } // signed into an account that already has data: keep it, drop the intro answers
    if (had) { lsSave(); const first = !ready; ready = true; if (first) $('#app').innerHTML = ''; rerender(); if (first) maybePrompt(); }
    else if (S && (S.imported || S.splits.length)) persist(...allPaths());
    else if (OB && OB.ready) { ready = true; obFinish(); }
    else { ready = true; S = null; renderWelcome(); }
  } catch (e) {
    mode = 'local';
    reportError('load: ' + (e && (e.message || String(e))), e && e.stack ? String(e.stack).split('\n')[1] : '');
    // Never show the new-account intro to someone whose log failed to load: finishing it would overwrite their account.
    if (!ready) { $('#app').innerHTML = `<div class="ob"><div class="stack" style="margin:auto 0;text-align:center"><h1>Couldn’t load your log</h1><p class="sec">Your workouts are safe in your account. Check your connection and try again.</p><button class="btn primary block" id="ld-retry">Try again</button></div></div>`; $('#ld-retry').onclick = () => location.reload(); return; }
    toast('Couldn’t reach your account. Working offline on this device for now.', 4000);
  }
}
function skeleton() {
  const b = (w, h, m = 0) => `<i style="width:${w};height:${h}px;margin-top:${m}px"></i>`;
  return `<div class="skel" aria-busy="true" aria-label="Loading your log">${b('38%', 12, 8)}${b('80%', 44)}${b('62%', 96, 18)}${b('40%', 14)}${b('100%', 48, 4)}<hr>${b('30%', 12)}${b('48%', 80)}${b('100%', 70)}<hr>${b('100%', 40)}</div>`;
}
// Icon-only buttons get a tooltip from their label (shows on hover and long-press on desktop).
new MutationObserver(() => { for (const el of document.querySelectorAll('button[aria-label]:not([title])')) el.title = el.getAttribute('aria-label'); })
  .observe(document.documentElement, { childList: true, subtree: true });
// ---------- Background: a still X-ray skeleton over a soft volt and blue glow ----------
// The skeleton art is drawn by tools/skeleton.py and inlined by build.py.
function livingBackground() {
  if (document.getElementById('bg')) return;
  document.body.insertAdjacentHTML('afterbegin', `<div id="bg" aria-hidden="true"><div class="orb o1"></div><div class="orb o2"></div><div class="orb o3"></div><div class="noise"></div><i class="sky-stars"></i><i class="sky-sun"></i><i class="l1"></i><i class="land"></i><i class="tint"></i><i class="l2"></i></div>`);
}
async function boot() {
  applyTheme();
  livingBackground();
  if (HOSTED) {
    if ('serviceWorker' in navigator && location.protocol === 'https:') swRegister();
    setTimeout(() => howtoFor('Bench Press'), 1500); // muscle pictures ready before the picker opens
    $('#app').innerHTML = `<div class="splash"><div class="wordmark">Job’s <span>Done</span></div></div>`;
    try { await startHosted(); } catch (e) { renderSignIn('start', '', 'Couldn’t reach the sign-in service. Check your connection and reload.'); }
    return;
  }
  if (CFG && !HOSTED && location.protocol !== 'file:') {
    if ('serviceWorker' in navigator && location.protocol === 'https:') swRegister();
  }
  const cached = lsLoad();
  if (cached && cached.S) { S = cached.S; A = cached.A || null; REST = restLoad(); renameLifts(S, A); UI = cached.UI || UI; ready = true; render(); maybePrompt(); }
  else $('#app').innerHTML = skeleton();
  let db = null;
  try { db = window.claude && window.claude.use ? await window.claude.use('db') : null; } catch (e) { db = null; }
  try { DL = window.claude && window.claude.use ? await window.claude.use('downloads') : null; } catch (e) { DL = null; }
  await connect(db);
}
boot();

// Date fields: iPhone shows native date inputs in the phone's region format (often 10/15/2026).
// Show our own day-first label on top and keep the native picker underneath for tapping.
function dayFirst(root = document) {
  root.querySelectorAll('input[type=date].input:not([data-df])').forEach(inp => {
    inp.dataset.df = '1';
    const w = document.createElement('span'); w.className = 'dwrap';
    inp.parentNode.insertBefore(w, inp); w.appendChild(inp);
    const t = document.createElement('span'); t.className = 'dtext input'; t.setAttribute('aria-hidden', 'true'); w.appendChild(t);
    const set = () => { t.textContent = inp.value ? fmtDate(inp.value, { wd: true, y: inp.value.slice(0, 4) !== String(new Date().getFullYear()) }) : 'Pick a date'; };
    inp.addEventListener('input', set); inp.addEventListener('change', set); set();
  });
}
new MutationObserver(() => dayFirst()).observe(document.documentElement, { childList: true, subtree: true });
