// state.js: the browser side starts here. DOM helpers ($, ls, buzz), the canvas and its context, timing and
// scoring constants (PTS, HOLES, par helpers) and the shared game state (round, hole, table, phase, aim, fx, ...).
// Relies on core.js.

/* =================== browser =================== */

const $ = id => document.getElementById(id);
const canvas = $('c'), stage = $('stage');
let ctx = canvas.getContext('2d');   // let: the scenery cache points it at its own canvases while it paints them
const lerp = (a, b, k) => a + (b - a) * k;
function ls(k, v) { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch { return null; } }
function buzz(ms) { try { navigator.vibrate?.(ms); } catch {} }
// The table plays at 0.75x so there's time to watch the balls; outcomes are unchanged.
const PLAY = 0.75;
// The first shot's lesson in the close-up: how long the tip rests where they hit, glides to the gold spot, and holds.
const TEACH_REST = 2.0, TEACH_GLIDE = 1.3, TEACH_HOLD = 1.8, TEACH_T = TEACH_REST + TEACH_GLIDE + TEACH_HOLD;
// ...and the aim lesson before it: the line that would miss, then the aim strip swiping it onto the pocket.
const AIM_REST = 2.0, AIM_GLIDE = 1.8, AIM_HOLD = 1.5, AIM_T = AIM_REST + AIM_GLIDE + AIM_HOLD;
// The spin demo on hole 2 (loops until the player touches the spin ball) and the one-time scratch rescue.
const SPIN_LOOP = 6.4, SPIN_REST = 2.0, SPIN_GLIDE = 1.3, SPIN_HOLD = 1.6, SPIN_T = SPIN_REST + SPIN_GLIDE + SPIN_HOLD;
const firstShotEver = () => !ls('dailybreak:firstShot') && round?.level === 0;
const STRIKE_T = 0.34, SHOOT_T = 0.66, TICK = 0.25 * Math.PI / 180;
const TILT_ARROWS = ['→', '↘', '↓', '↙', '←', '↖', '↑', '↗'];
// Points (a tiebreak, sent with the result): every pot is 100, banks and combos add 50, extra balls in one
// shot add 50, and consecutive potting shots build a streak multiplier. Finishing a hole adds 100 per ball in it.
const PTS = { pot: 100, bank: 50, combo: 50, multi: 50, level: 100 };
// ---- par (golf) scoring ----
// A round is six holes of 1, 2, 3, 3, 3, 3 balls. Every shot is a stroke, a foul adds a penalty stroke, and par
// is the number of balls (+1 from hole 3). A hole ends when it's cleared, or you pick up at par + 3. A ball
// sitting near an open pocket on a clear, straight line is a gimme: tap it to tap in, for one stroke.
const HOLES = 6;
const parKey = seed => 'dailybreak:par:' + seed;
const parOf = (i, seed = round?.seed) => ballsFor(seed, i) + (i >= 2 ? 1 : 0);
const capOf = i => parOf(i) + 3;
const toPar = n => n === 0 ? 'E' : n > 0 ? `+${n}` : `−${-n}`;
const cardEmoji = d => d < 0 ? '🟦' : d === 0 ? '🟩' : d === 1 ? '🟨' : '🟥';
const holeWord = d => d <= -2 ? 'Eagle!' : d === -1 ? 'Birdie!' : d === 0 ? 'Par' : d === 1 ? 'Bogey' : d === 2 ? 'Double bogey' : `${toPar(d)}`;
const holeColor = d => d < 0 ? '#3b5ea6' : d === 0 ? '#2f6b4f' : d === 1 ? '#9a7a2a' : '#b8553f';
const parTotal = () => (round.cards || []).reduce((a, c) => a + c.strokes - c.par, 0);
let gimmes = [];
const streakMult = n => n < 1 ? 1 : Math.min(3, 1 + 0.5 * (n - 1));
// ---- the timed trial (being tried, 22-23 Nov 2026) ----
// Points replace par, and the daily game becomes a 2-minute run (TRIAL_S of aiming time: the clock stops while the
// balls roll, the score tallies or the next table deals in) through an endless seeded sequence of tables, the same for
// everyone that day: table n is built exactly like hole n was (1 ball, 2, then 3 with shapes, features, the golden
// pocket and moving targets), so tables 1-6 are the old six holes. Clear a table and the next one comes; there's no
// shot limit and no way to skip. At zero you get one last shot. Scoring: a pot is 100, each trick element on the shot
// adds 200 (an extra ball in one shot, a bank, a combination, a tunnel, a cannon, a target crossed before anything
// drops) or 100 (a kick), the first pot into a table's golden pocket doubles the shot, and the shot is multiplied by
// the multiplier (hs.mult). That starts at x1 and has no cap: each potting shot first adds 0.5 to it, each trick in it
// 0.1 more and the golden pocket 0.2, and the shot is then multiplied by the new value; a miss halves the part above
// x1, a foul resets it.
// Why: flair went unrewarded under par, too many players tied, and a run against the clock suits trick shots better
// than a stroke budget did. Tried behind ?trick first (unranked; sends and saves nothing); RULES.TRICK_SCORE_FROM
// switches the daily game over once that date is set. (A six-hole version with stroke budgets came first, 22 Nov.)
// long: a flat bonus for a long pot (23 Nov playtest), when the ball started at least LONG_D (60% of the table's
// length) from the pocket it went into. Points only: it doesn't raise the multiplier, but the shot's multiplier
// applies to it like the rest.
const TRICK_PTS = { pot: 100, part: 200, long: 150, rocket: 100, catapult: 100 }, LONG_D = 600;   // rocket: a full-power shot that pots; catapult: a pot that went under the cat (23 Nov); points only too
const TRIAL_S = 120;
// From RULES.MORE_POINTS_FROM (29 Nov playtest: the multiplier scaled well but had little to multiply): flat points
// that the multiplier then applies to. Clear: a ball on the table, for the shot that clears it; run-out: a table
// cleared without a miss or foul; quick: a pot taken within QUICK_S of clock time (it only runs while you aim); bank2:
// a ball potted off two or more cushions (in place of a bank's 200). Multi-ball pots escalate: 200, 600, 1,200...
const MORE_PTS = { clear: 200, runOut: 500, quick: 100, bank2: 500 }, QUICK_S = 4;
const morePoints = () => !!round?.trick && ruleOn(round.seed, RULES.MORE_POINTS_FROM);
const extraPts = ex => morePoints() ? TRICK_PTS.part * ex * (ex + 1) / 2 : TRICK_PTS.part * ex;   // ex: balls after the first
let aimFrom = TRIAL_S;   // the trial clock when this shot's aiming began (lineUp), for the quick-shot bonus
const MULT = { pot: 0.5, trick: 0.1, gold: 0.2 };
// How hot a multiplier feels, 0 at x1 to 1 at MULT_TOP (28 Nov playtest: someone reached x12, and the music, the
// meter's colour and its bar had all topped out at x5, eight pots in). On a log curve, so the first pots still
// change a lot and every step up to x12 still adds something: x2 0.28, x3 0.44, x5 0.65, x8 0.84, x12 1.
const MULT_TOP = 12;
const multHeat = m => clamp(Math.log(Math.max(1, m)) / Math.log(MULT_TOP), 0, 1);
// Multiplier levels (28 Nov playtest), at the same milestones as the music's lifts and the callouts: level 1 is x1-x3,
// 2 is x3-x6, 3 is x6-x10, and on up every +4 after that, so there's always a next one (29 Nov: brought down from
// x5 / x8 / x12, so most runs reach a level-up). The meter's bar shows the way
// through the current level (k, 0-1) with a badge; the number, the bar and the balls' trails take its colour.
const MULT_STEPS = [1, 3, 6, 10];
function multLevel(m) {
  m = Math.max(1, m);
  let i = MULT_STEPS.findIndex((v, j) => m < (MULT_STEPS[j + 1] ?? Infinity));
  let from, to;
  if (i < MULT_STEPS.length - 1) { from = MULT_STEPS[i]; to = MULT_STEPS[i + 1]; }
  else { const top = MULT_STEPS[MULT_STEPS.length - 1], n = Math.floor((m - top) / 4); i = MULT_STEPS.length - 1 + n; from = top + 4 * n; to = from + 4; }
  return { lv: i + 1, from, to, k: clamp((m - from) / (to - from), 0, 1) };
}
// each level's colour, as "r,g,b": cream, amber (x3), pink (x6), then gold from level 4 (x10)
const LEVEL_RGB = ['251,248,240', '255,201,74', '255,61,139', '255,214,102'];
const levelRgb = lv => LEVEL_RGB[Math.min(lv, LEVEL_RGB.length) - 1];
const roundMult = m => Math.round(m * 100) / 100;
const fmtMult = m => `×${roundMult(m)}`;
const trickFlag = new URLSearchParams(location.search).has('trick');
// a daily seed from the switch date on, a practice course once today is past it, or anything under ?trick
const trickOn = seed => trickFlag || (!!RULES.TRICK_SCORE_FROM && (isDailySeed(seed) ? seed : todayKey()) >= RULES.TRICK_SCORE_FROM);
// what each element adds: 200, except a kick, 100 (it came up more than anything in every playtest, often by
// accident: halved on 22 Nov)
const partPts = k => k === 'Kick' ? 100 : TRICK_PTS.part;
const fmtPts = n => Math.round(n).toLocaleString('en-US');

let round = null, hole = null, table = null, phase = 'lining', strokes = 0, acc = 0;
let aim = { bi: -1, angle: -Math.PI / 2, spotY: 0, spin: 0, spotX: 0, side: 0 }, power = 0.4, strike = null, strokeStart = null;
let hs = null, shotLog = [];
// this hole's golden pocket takes a stroke off the hole, once (holeBonus)
let holeBonus = 0, goldUsed = false;
// trick scoring: this shot's trick elements as they drop (tshot), this hole's points and tricks (thole)
let tshot = null, thole = { pts: 0, tricks: [] };
// trick scoring: this table's moving targets and their clock (physics time while the balls roll), the run's clock
// (seconds of aiming time left; lastShot once it has hit zero), and whether the header's count-up is held for a tally
let targets = [], tgtClock = 0, shotClock0 = 0, ptsHold = false, trialLeft = TRIAL_S, lastShot = false;
// the multiplier the meter shows (it holds while a tally applies the old one), and why it last rose (multWhy)
let meterShown = 1, multWhy = null;
let marks = [], trails = [], curTrail = null, stamp = null, banner = null;
let ffwd = false, movingT = 0, cine = null, cam = { k: 1, x: W / 2, y: H / 2 }, timeScale = 1;
// Animation: a ball on the lip gets slow motion and a heartbeat (lip),
// trick shots get an instant replay (shotRec, replay), the cue follows through (follow), hard contacts flash
// (fx.flashes), potted balls fly to a tray down the right-hand edge (trayFly), and the cat reacts (catStartle).
let shotSteps = 0, trayDone = [], lip = null, lipTried = new Set(), shotRec = null, replay = null, replayed = false, follow = null, trayFly = [], catStartle = 0;
const fx = { particles: [], rings: [], floats: [], sinks: [], confetti: [], flashes: [], shake: 0, glow: 0 };
let hitStop = 0, spinFx = null, shownPts = 0, swayT = 0;


