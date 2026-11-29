// game.js: table events (onEvent, sparkle/float/ring effects), round and hole flow (newRound, startHole, lineUp,
// gimmes, aim/spin/power setters), the strike (contactDiff, contact, release, replay), scoring (resolveShot,
// scorePots, finishHole, endRound), the final card and sharing text, saved runs, tracking (track, sendResult) and
// today's rank.
// Relies on core.js, physics.js, state.js and audio.js; calls into ui.js and render.js at run time.

/* ----- events from the table ----- */

function sparkle(x, y, color, n, speed = 120) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * TAU, v = speed * (0.3 + Math.random());
    fx.particles.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 0.5 + Math.random() * 0.5, color, r: 1.5 + Math.random() * 2 });
  }
}
function float(x, y, text, color, size = 20, life = 1.4) { fx.floats.push({ x, y, text, color, size, life, max: life }); }
function ring(x, y, color, grow = 50, life = 0.6, r = R) { fx.rings.push({ x, y, r, grow, life, max: life, color }); }

function onEvent(type, e) {
  if (type === 'hit') {
    if (tshot && (e.a === table.cue || e.b === table.cue)) trickCueHit(e.a === table.cue ? e.b : e.a);
    if (audio && audio.currentTime - lastHit > 0.015) { lastHit = audio.currentTime; atX(e.x, () => sfx.clack(e.speed)); }
    if (e.speed > 500) ring(e.x, e.y, '255,250,235', 18, 0.35, 4);
    if (e.speed > 250) fx.flashes.push({ x: e.x, y: e.y, r: 10 + Math.min(40, e.speed / 45), life: 0.2 });
    if (e.speed > 1000) catStartle = 1;
    // a hard hit freezes the frame for a blink and gives a little kick
    if (e.speed > 900) { hitStop = Math.max(hitStop, 0.03); fx.shake = Math.max(fx.shake, 2 + e.speed / 700); sparkle(e.x, e.y, '#fbf8f0', 5, 90); }
  } else if (type === 'cushion') {
    atX(e.x, () => sfx.cushion(e.speed));
    // a puff of chalk dust off the cloth
    if (e.speed > 350) for (let i = 0; i < 4 + e.speed / 300; i++) { const a = Math.random() * TAU, v = 30 + Math.random() * 50; fx.particles.push({ x: e.x, y: e.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 0.4 + Math.random() * 0.3, color: 'rgba(225,238,228,.8)', r: 1.5 + Math.random() * 2 }); }
  } else if (type === 'spin') {
    const kind = e.spin > 0 ? 'follow' : 'draw', amt = clamp(Math.abs(e.spin) * e.speed / 900, 0.3, 1);
    atX(e.x, () => sfx.spin(kind, amt)); buzz(kind === 'draw' ? [6, 30, 6] : 8);
    spinFx = { t: 0, kind, amt };
  }
  else if (type === 'cat') { catFlash = 1; noise(0.12, 0.08, 500); buzz(10); }
  else if (type === 'bumper') { sfx.bumper(); e.o.flash = 1; ring(e.o.x, e.o.y, '230,190,100', 34, 0.5, e.o.r); }
  else if (type === 'gate') atX(e.x, () => sfx.gate(e.speed));
  else if (type === 'tunnelIn') {
    // it drops into the pipe: shrinks and swirls into the mouth, and a rumble travels underneath to the far end
    const m = tunMouths(hole).find(q => Math.hypot(q.x - e.x, q.y - e.y) < 1), b = e.ball;
    if (m) m.flash = 1;
    // trick scoring: this ball went through, so its pot is a Tunnel; the cue ball only counts before anything drops
    if (tshot && (b !== table.cue || tshot.balls === 0)) tshot.tun.add(b);
    ensureSpin(b);
    fx.sinks.push({ x: e.fromX, y: e.fromY, tx: e.x, ty: e.y, b: { n: b.n, spot: b.spot, pole: b.pole }, t: 0 });
    atX(e.x, () => sfx.tunnel(e.speed)); sfx.tunnelRoll(e.x, e.toX, e.dur / Math.max(0.3, timeScale)); buzz(12);
  } else if (type === 'tunnelOut') {
    // it pops out with a hop, a thunk and a puff of dust
    const m = tunMouths(hole).find(q => Math.hypot(q.x - e.x, q.y - e.y) < 1);
    if (m) m.flash = 1;
    tunPop.set(e.ball, 0);
    atX(e.x, () => sfx.tunnelOut(e.speed)); buzz([6, 20, 6]);
    const ex = tunExit(m || { x: e.x, y: e.y, nx: 0, ny: 0 });
    ring(ex.x, ex.y, '240,190,120', 40, 0.45, R);
    for (let k = 0; k < 14; k++) { const a = Math.random() * TAU, v = 50 + Math.random() * 90; fx.particles.push({ x: ex.x + Math.cos(a) * R * 0.6, y: ex.y + Math.sin(a) * R * 0.6, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 0.45 + Math.random() * 0.3, color: k % 2 ? 'rgba(225,238,228,.8)' : 'rgba(214,160,110,.85)', r: 1.5 + Math.random() * 2.5 }); }
  }
  else if (type === 'rattle') { sfx.rattle(); float(e.x, e.y - 30, 'Rattled out', '#b8553f', 18); fx.shake = 4; }
  else if (type === 'pot') {
    const p = table.pk[e.pocket], b = e.ball, tx = clamp(p.x, 0, W), ty = clamp(p.y, 0, H);
    ensureSpin(b);
    fx.sinks.push({ x: e.x, y: e.y, tx, ty, b: { n: b.n, spot: b.spot, pole: b.pole }, t: 0 });
    ring(tx, ty, '255,250,235', 46, 0.6);
    p.glow = 1;   // the pocket lights up for a moment
    atX(tx, () => sfx.drop());
    hitStop = Math.max(hitStop, 0.045);
    if (b.isCue) { sfx.pot(); buzz(10); return; }
    trayFly.push({ b: { n: b.n, spot: b.spot, pole: b.pole }, wx: tx, wy: ty, t: -0.35 });
    // the event fires before the ball is marked potted, so it still counts as on the table here
    const s = table.shot, bank = (b.cush || 0) > 0, combo = !!s?.firstHit && s.firstHit !== b;
    const k = (hs?.streak || 0) + shotLog.length;   // pots in a row, counting this one's place
    shotLog.push({ n: b.n, bank, combo });
    const left = table.balls.filter(o => !o.potted && o !== b).length;
    atX(tx, () => sfx.potNote(k, k >= 1)); buzz([18, 40, 12]);
    if (k >= 2 && !tshot) sfx.boom(k);   // (trick scoring: trickBang is the one big sound)
    if (tshot) trickDrop(b, e.pocket, tx, ty);
    if (!tshot && shotLog.length >= 2) { sfx.multi(shotLog.length); float(W / 2, H * 0.22, shotLog.length === 2 ? 'Double!' : shotLog.length === 3 ? 'Triple!' : `${shotLog.length} in one!`, '#c4472f', 26, 1.4); }
    fx.glow = Math.min(1, 0.35 + k * 0.15);
    const fy = clamp(ty, 60, H - 60) + (ty < H / 2 ? 40 : -40), fxp = clamp(tx, 60, W - 60);
    const tags = [bank && 'Bank', combo && 'Combo'].filter(Boolean).join(' · ');
    ring(tx, ty, '201,154,58', 90, 1, 20); sparkle(tx, ty, '#e2b13c', 18 + k * 6, 160 + k * 20);
    if (!tshot) float(fxp, fy, tags ? tags + '!' : left ? `${left} to go` : 'Level clear!', left ? '#b88a2e' : '#2f6b4f', 18 + Math.min(6, k * 1.5));
    if (k >= 2) fx.shake = Math.min(9, 2 + k * 1.5);
    if (cine && b.n === cine.n) { cine.hold = 0.9; ring(tx, ty, '226,177,60', 160, 1.3, 24); sparkle(tx, ty, '#e2b13c', 50, 260); }
  }
}

// Trick scoring: the moment a ball drops, work out which trick elements it adds and burst them out of the pocket,
// so a bank feels like a bank while the balls are still rolling. Every element counted here is what the shot scores
// (scoreTrick), unless the shot turns out to be a foul.
// One trick element: counted for the shot (scoreTrick adds them up and the tally shows each one). Nothing is written
// on the table as it happens (22 Nov playtest: the little pop-ups were too much); instead the pot or contact gets a
// bang that grows with how good the shot is so far (trickBang).
function trickPart(kind) { tshot.parts.push(kind); tshot.has[kind] = true; }
// how good is this shot so far: one for each trick element and each ball after the first, two for the golden pocket
const shotQ = t => t.parts.length + (t.gold ? 2 : 0) + (t.long ? 1 : 0) + (t.catapult ? 1 : 0);
function trickBang(x, y, q) {
  const k = Math.min(q, 6);
  if (k <= 0) return;
  hitStop = Math.max(hitStop, 0.05 + 0.02 * k);
  fx.shake = Math.max(fx.shake, 3 + k * 1.6);
  fx.flashes.push({ x, y, r: 40 + k * 22, life: 0.18 + 0.04 * k });
  ring(x, y, '255,236,170', 90 + k * 45, 0.5 + 0.08 * k, 18);
  if (k >= 2) ring(x, y, '255,170,70', 150 + k * 50, 0.8 + 0.08 * k, 24);
  sparkle(x, y, '#ffe08a', 20 + k * 22, 200 + k * 70);
  sparkle(x, y, '#ff9a3c', 8 + k * 10, 140 + k * 60);
  fx.glow = Math.max(fx.glow, Math.min(1, 0.25 + 0.15 * k));
  sfx.bang(k);   // one sound for the moment (22 Nov playtest: a sound per trick kind as well was too much)
  buzz(k >= 3 ? [30, 30, 40, 30, 50] : [20, 30, 25]);
}
function trickDrop(b, pocket, tx, ty) {
  const s = table.shot, t = tshot, got = [];
  t.balls++;
  if (t.balls >= 2) got.push('Extra');
  if ((b.cush || 0) > 0) got.push('Bank');
  if ((b.cush || 0) >= 2 && morePoints()) t.bank2++;   // (a double bank: MORE_PTS.bank2 in place of the bank's 200)
  if (s.kick && !t.has.Kick) got.push('Kick');
  if (s.firstHit && s.firstHit !== b && !t.has.Combo) got.push('Combo');
  if (!t.has.Tunnel && (t.tun.has(b) || t.tun.has(table.cue))) got.push('Tunnel');
  if (t.cueHits.size >= 2 && !t.has.Cannon) got.push('Cannon');
  // targets crossed before anything dropped count now that something has
  for (const o of t.tgt) if (!o.hit) { o.hit = true; o.hitClock = o.pendClock; got.push('Target'); }
  got.forEach(trickPart);
  // Catapult: this potted ball, or the cue ball, rolled under the hopping cat on the way (once a shot; flat points
  // only, 23 Nov; the cue ball too since the same evening's playtest)
  const under = table.shot?.catUnder;
  if (!t.catapult && under && (under.has(b) || under.has(table.cue))) t.catapult = true;
  // a long pot: the ball started at least LONG_D from the pocket it dropped into (once a shot; flat points only)
  const f = t.from?.get(b), pk = table.pk[pocket];
  if (!t.long && f && pk && Math.hypot(f.x - pk.x, f.y - pk.y) >= LONG_D) t.long = true;
  const gold = pocket === hole.gold && !goldUsed && !t.gold;
  if (gold) t.gold = true;   // (its +2 makes the bang bigger; no chime of its own)
  if (!table.cue.potted) trickBang(tx, ty, shotQ(t));   // (the cue ball already down means a foul: no bang)
  // a full-power pot: ROCKET! slams in over the table by the pocket as the first ball drops (before the tally, so the
  // two don't overlap)
  // (CATAPULT! the same way, when this ball went under the cat; a second word sits a little further in)
  const word = (txt, k) => {
    const cr = canvas.getBoundingClientRect(), dir = ty < H / 2 ? 1 : -1, px = clamp(tx, W * 0.4, W * 0.6), py = clamp(ty + dir * (130 + k * 70), H * 0.15, H * 0.85);
    slamWord(txt, 2, { getBoundingClientRect: () => { const x = cr.left + view.ox + px * view.s, y = cr.top + view.oy + py * view.s - 46; return { left: x, width: 0, bottom: y }; } });
  };
  if (!table.cue.potted) {
    let k = 0;
    if (t.rocket && t.balls === 1) word('ROCKET!', k++);
    if (t.catapult && !t.catSaid) { t.catSaid = true; setTimeout(() => word('CATAPULT!', k), k ? 260 : 0); meow(); }
  }
}
// Cannon: the cue ball touches two object balls before anything drops (trickDrop checks at each pot). Contacts after
// a pot don't count (22 Nov playtest: the white wandering into a ball after the pot was scored as a cannon).
function trickCueHit(o) {
  if (tshot.balls === 0) tshot.cueHits.add(o);
}

// Targets (trick scoring, 22 Nov): touch-free gold rings, one from hole 2 and two from hole 4, each sliding to and
// fro on its own straight track. Any ball rolling through one on a shot that pots scores it (+200, like a trick
// element) and it's gone. They come from their own seeded random numbers, never the hole's, so courses don't change
// and everyone gets the same targets. They move on tgtClock: physics time while the balls roll (so slow motion and
// fast-forward stay in step), the table's PLAY pace otherwise.
// (their own sky blue since the 23 Nov sweep: in gold they read as the golden pocket)
const TGT_R = 2 * R, TGT_RGB = '110,190,230';
const tgtRGB = () => night() ? '170,255,100' : TGT_RGB;   // (lime on the night table's blue felt)
function makeTargets(seed, i, h, pk, cat) {
  const n = i >= 3 ? 2 : i >= 1 ? 1 : 0, rnd = rngFor(`${seed}:targets:${i}`), out = [], m = TGT_R + 10;
  // on open felt: away from the pockets, sand and rough, bumpers and the cat (only the targets' own numbers are used)
  const onFelt = (x, y) => (h.shape ? freeIn(h.shape, x, y, m) : x > m && x < W - m && y > m && y < H - m) && pk.every(p => Math.hypot(p.x - x, p.y - y) > 100)
    && !h.patches.some(p => inPatch(p, x, y)) && h.bumpers.every(o => Math.hypot(o.x - x, o.y - y) > o.r + TGT_R + 6) && (!cat || Math.hypot(cat.x - x, cat.y - y) > CAT_R + TGT_R + 10);
  for (let k = 0; k < n; k++) for (let tries = 0; tries < 300; tries++) {
    const ax = rnd() * W, ay = rnd() * H, a = rnd() * TAU, len = 150 + rnd() * 170, bx = ax + Math.cos(a) * len, by = ay + Math.sin(a) * len;
    let ok = true;
    for (let q = 0; q <= 12 && ok; q++) ok = onFelt(lerp(ax, bx, q / 12), lerp(ay, by, q / 12));
    if (!ok || out.some(o => Math.hypot((o.ax + o.bx) / 2 - (ax + bx) / 2, (o.ay + o.by) / 2 - (ay + by) / 2) < 220)) continue;
    out.push({ ax, ay, bx, by, period: 4 + rnd() * 2, phase: rnd(), hit: false });
    break;
  }
  return out;
}
const tgtPos = (o, clock) => { const u = 0.5 - 0.5 * Math.cos(TAU * (clock / o.period + o.phase)); return { x: lerp(o.ax, o.bx, u), y: lerp(o.ay, o.by, u) }; };
// after every physics step while the balls roll: has a rolling ball crossed a target?
function tgtStep() {
  tgtClock += DT;
  // (only before anything drops, like Cannon: a ball wandering through after the pot doesn't count, 22 Nov playtest)
  if (!tshot || !targets.length || tshot.balls > 0) return;
  for (const o of targets) {
    if (o.hit || tshot.tgt.includes(o)) continue;
    const p = tgtPos(o, tgtClock);
    const b = [table.cue, ...table.balls].find(b => !b.potted && !b.uN && (b.vx || b.vy) && Math.hypot(b.x - p.x, b.y - p.y) < TGT_R);
    if (!b) continue;
    tshot.tgt.push(o); o.pendClock = tgtClock;
    tone(1568, 0.06, 0.025, 'sine', 1, 0, 0.3); ring(p.x, p.y, tgtRGB(), 40, 0.5, TGT_R);   // a quiet tick: the bang at the pot is the reward
  }
}

/* ----- round / hole flow ----- */

function newRound(seed, ranked) {
  if (trickFlag) ranked = false;   // the ?trick trial never counts as anyone's daily round
  round = { seed, ranked, trick: trickOn(seed), level: 0, potted: 0, bestStreak: 0, done: false, cards: [], multLog: [] };
  document.body.classList.toggle('trial', round.trick);   // the trial's arcade lettering (index.html)
  hs = { points: 0, streak: 0, mult: 1 }; shownPts = 0; trialLeft = TRIAL_S; lastShot = false; meterShown = 1; multWhy = null;
  $('course').textContent = `${courseName(seed)} · ${isDailySeed(seed) && ranked ? dayLabel(seed) : 'practice'}`;
  tshot = null; thole = { pts: 0, tricks: [] }; endTally(); musicFollow(null); round.shotLog = []; $('card9').innerHTML = '';
  const saved = ranked ? ls(parKey(seed)) : null;
  if (!saved && resumeRun()) return;
  startHole(0);
  if (!saved) return;
  // today's round is already in: show its card (a record that won't parse just leaves a fresh round on screen)
  let rec = null;
  try { rec = JSON.parse(saved); } catch (e) { console.error('saved round', e); }
  if (!rec || !Array.isArray(rec.cards) || !!rec.trick !== round.trick) return;
  Object.assign(round, rec, { done: true }); hs.points = round.points; renderCard9(); updateUI(); showFinal(true);
}

// A new hole: a fresh seeded layout.
function startHole(i) {
  round.level = i;
  if (i === 2) track('level3');
  hole = makeHole(round.seed, i);
  table = new Table(hole, onEvent);
  table.ghost = ruleOn(round.seed, RULES.GHOST_FIRST_FROM);
  table.cueOrdinary = ruleOn(round.seed, RULES.PERFECT_CUE_FROM);   // (a Perfect strike's wider pockets never take the cue ball)   // (the shot's first ball can't be kissed by the cue ball)
  // The cat hops over the balls (23 Nov playtest: it got in the way and was annoying): in play it is out of the
  // physics (bumps), so nothing hits it, and it springs up as a ball comes by (drawTableCat). Course generation builds
  // its own tables with the cat solid, so where it sits, and every course, is unchanged.
  if (table.cat) table.bumps = hole.bumpers;
  trayFly = []; trayDone = [];
  strokes = 0; holeBonus = 0; goldUsed = false; tshot = null; thole = { pts: 0, tricks: [], missed: false };
  targets = round.trick ? makeTargets(round.seed, i, hole, table.pk, table.cat) : []; tgtClock = 0;
  // a cat hole: the cat hops up from its cushion onto the felt as the hole starts
  catAnim = table.cat ? { from: { x: DECOR.cat.x, y: DECOR.cat.y, rot: -0.3, sc: 1 }, to: { x: table.cat.x, y: table.cat.y, rot: table.cat.rot, sc: CAT_SC }, t: -0.9 } : null;
  marks = []; trails = []; curTrail = null; stamp = null; strike = null; cine = null; timeScale = 1;
  fx.sinks = []; fx.confetti = [];
  lineUp();
  setTimeout(() => makeHole(round.seed, i + 1), 1500);   // build the next hole while this one plays
  const n = hole.balls.length, life = featureName(hole) ? 2.3 : hole.shape ? 1.9 : 1.5;
  banner = { title: `${round.trick ? 'Table' : 'Hole'} ${i + 1}`, sub: `${hole.shape ? `${hole.shape.name} table · ` : ''}${featureName(hole) ? `${featureName(hole)} · ` : ''}${hole.gold != null ? 'golden pocket · ' : ''}${n} ball${n === 1 ? '' : 's'}${round.trick ? '' : ` · par ${parOf(i)}`}`, life: round.trick ? Math.min(life, 1.6) : life, max: round.trick ? Math.min(life, 1.6) : life };
  // a tunnel hole: point out the two openings, once the hole has had a moment on screen
  if (hole.tunnel && !(round.trick && ls('dailybreak:tunnelSeen'))) { if (round.trick) ls('dailybreak:tunnelSeen', '1'); const h = hole, { a, b } = h.tunnel; setTimeout(() => { if (hole !== h || phase !== 'aim') return; for (const m of [a, b]) { const e = tunExit(m); float(clamp(e.x + m.nx * 50, 70, W - 70), clamp(e.y + m.ny * 50, 30, H - 30), 'Tunnel', '#2f6b4f', 17, 2.6); } }, 1900); }
  saveRun();
  // hole 3 tip, until the player has tapped a ball once
  if (i === 2 && !ls('dailybreak:tappedBall')) { const h = hole; setTimeout(() => { if (hole === h && phase === 'aim') float(W / 2, H * 0.62, 'Tap a ball to target it', '#2f6b4f', 20, 2.6); }, 1700); }
  renderCard9(); updateUI();
}

// Each shot starts lined up dead centre on the ball with the easiest pot, with the spin back on Stun, no side
// (16 Nov: it used to carry over from the last shot, so a draw left set by accident spoiled the next one).
function lineUp() {
  aim.spotY = 0; aim.spin = 0; aim.spotX = 0; aim.side = 0;
  aimFrom = trialLeft;   // (the quick-shot bonus times the aim from here, on the trial clock)
  phase = 'aim'; gimmes = findGimmes(); focusBall(bestBall(), true);
  // (not under trick scoring: the "This line misses" lesson was annoying, 23 Nov playtest)
  if (firstShotEver() && strokes === 0 && !round.trick) startOffTarget();
  startUnpotted();
  updateUI();
}
// A shot never starts with a pot already lined up. If the starting aim (dead centre on the ball with the easiest
// pot) would light a pocket's ring, turn it the smallest amount (0.5° steps, up to 10° either way) that still hits
// that ball first but doesn't pot anything the guide would show (the same rule as the guide: guideShownPots).
// (the guide's early-exit sim, as the ring uses: the full one took up to 69 ms a shot on a desktop, 23 Nov review)
const guidePots = angle => GUIDE_PACES.some(pw => guidePotsAt(table, angle, pw, aim.spin, GUIDE_KICK, GUIDE_CUSH, aim.side).length > 0);
function startUnpotted() {
  if (!guidePots(aim.angle)) return;
  const target = table.balls[aim.bi], a0 = aim.angle, c = table.cue;
  for (let k = 1; k <= 20; k++) for (const sg of [1, -1]) {
    const a = a0 + sg * k * 0.5 * Math.PI / 180, h = trace(table, c.x, c.y, Math.cos(a), Math.sin(a));
    if (h.ball === target && !guidePots(a)) { aim.angle = a; return; }
  }
}
// A new player's first shot starts 3.5° off the best pot line (still on the ball), so the aim lesson has a miss to fix.
function startOffTarget() {
  const l = allLines(table).filter(x => x.bi === aim.bi && !x.blocked).sort((a, b) => b.q - a.q)[0];
  if (!l) return;
  const side = Math.sign(Math.atan2(Math.sin(aim.angle - l.angle), Math.cos(aim.angle - l.angle))) || 1;
  for (const deg of [3.5, 2.5, 1.8]) {
    const a = l.angle + side * deg * Math.PI / 180, hit = trace(table, table.cue.x, table.cue.y, Math.cos(a), Math.sin(a));
    if (hit.ball === table.balls[aim.bi]) { aim.angle = a; return; }
  }
}
// Gimmes: a ball within two ball widths of an open pocket, with a clear, nearly straight line from the cue ball.
function findGimmes() {
  const out = [];
  if (round.trick) return out;   // trick scoring: every ball has to be shot
  table.balls.forEach((b, bi) => {
    if (b.potted) return;
    for (let i = 0; i < 6; i++) {
      const p = table.pk[i], l = potLine(table, bi, i);
      if (i === hole.gold && !goldUsed) continue;   // no tapping in to the golden pocket
      if (l && !l.blocked && l.cos > 0.9 && Math.hypot(b.x - p.x, b.y - p.y) < p.cap + 2 * R) { out.push({ bi, pocket: i }); break; }
    }
  });
  return out;
}
function tapIn(g) {
  if (phase !== 'aim') return;
  const b = table.balls[g.bi];
  ensureAudio();
  shotLog = []; strokes++; strokeStart = { x: table.cue.x, y: table.cue.y };
  for (const o of table.balls) o.cush = 0;
  table.shot = { pots: [], scratch: false, rattles: 0, cushions: 0, firstHit: b, spin: 0, spinUsed: true };
  sfx.thock(0.15);
  float(clamp(b.x, 60, W - 60), clamp(b.y - 44, 40, H - 40), 'Tap-in', '#2f6b4f', 18);
  table.pot(b, g.pocket);
  resolveShot();
}
function bestBall() {
  const ls = allLines(table).filter(l => !l.blocked).sort((a, b) => b.q - a.q);
  if (ls.length) return ls[0].bi;
  let bi = -1, bd = Infinity;
  table.balls.forEach((b, k) => { if (!b.potted) { const d = Math.hypot(b.x - table.cue.x, b.y - table.cue.y); if (d < bd) { bd = d; bi = k; } } });
  return bi;
}
function focusBall(bi, quiet) {
  if (bi < 0) return;
  const b = table.balls[bi], c = table.cue;
  aim.bi = bi; aim.angle = Math.atan2(b.y - c.y, b.x - c.x);
  if (!quiet) { tone(1175, 0.06, 0.05, 'sine', 1, 0, 0.3); buzz(6); }
  updateUI();
}
// Tab (or n) on a keyboard steps through the balls in number order; on a phone you tap the ball.
function nextBall() {
  if (phase !== 'aim') return;
  const order = table.balls.map((_, k) => k).filter(k => !table.balls[k].potted).sort((a, b) => table.balls[a].n - table.balls[b].n);
  focusBall(order[(order.indexOf(aim.bi) + 1) % order.length]);
}
// Fine aim: the dial, arrow keys or dragging on the felt all come through here.
let lastTick = 0;
function setAngle(a) {
  if (phase !== 'aim') return;
  // the tick counts quarter-degrees from dead centre on the targeted ball, as the readout does (it ticked at absolute
  // multiples of 0.25°, out of step with the numbers shown: 23 Nov review)
  const fb = table.balls[aim.bi], base = fb ? Math.atan2(fb.y - table.cue.y, fb.x - table.cue.x) : 0, tick = a => Math.round(Math.atan2(Math.sin(a - base), Math.cos(a - base)) / TICK);
  const before = tick(aim.angle);
  aim.angle = Math.atan2(Math.sin(a), Math.cos(a));
  if (tick(aim.angle) !== before && audio && audio.currentTime - lastTick > 0.03) { lastTick = audio.currentTime; sfx.tick(); buzz(2); }
  updateAimUI();
}
const turnAim = da => setAngle(aim.angle + da);
// The aim offset from dead centre on the focused ball, in degrees (+ is right of centre, from behind the cue ball).
function aimOffset() {
  // measured from the ball the line actually hits (not the one first targeted), so it never reads 115°
  const c = table.cue, hit = trace(table, c.x, c.y, Math.cos(aim.angle), Math.sin(aim.angle)), b = hit.ball || table.balls[aim.bi];
  if (!b || b.potted) return 0;
  const d = aim.angle - Math.atan2(b.y - c.y, b.x - c.x);
  return Math.atan2(Math.sin(d), Math.cos(d)) * 180 / Math.PI;
}

// Where you hit the cue ball (height on its face, -1 top … +1 bottom) sets the spin: high follows, low draws.
// Left or right of centre (16 Nov) puts side on it: the cue ball comes off cushions bent that way (Table.english).
const spinFor = y => clamp(-y * 1.4, -0.95, 0.95);
const sideFor = x => clamp(x * 1.4, -0.95, 0.95);
function strikeName(spin) {
  return spin >= 0.2 ? 'Follow' : spin > -0.2 ? 'Stun' : 'Draw';
}
const sideName = side => side >= 0.2 ? 'right' : side <= -0.2 ? 'left' : '';
// The spot stays within half the ball's radius of centre, and snaps to the centre line on each axis.
function setSpot(y, quiet, x = aim.spotX) {
  if (phase !== 'aim') return;
  x = Math.abs(x) < 0.06 ? 0 : x; y = Math.abs(y) < 0.06 ? 0 : y;
  const m = Math.hypot(x, y); if (m > 0.5) { x *= 0.5 / m; y *= 0.5 / m; }
  aim.spotY = y; aim.spin = spinFor(y); aim.spotX = x; aim.side = sideFor(x);
  spinTouched = true;
  if (!quiet) { sfx.click(); buzz(5); }
  updateUI();
}
const PACE = [[0.2, 'Soft'], [0.4, 'Medium'], [0.6, 'Firm'], [0.8, 'Hard'], [1.01, 'Smash']];
const paceName = p => PACE.find(([v]) => p < v)[1];
let lastPower = 0.4;
function setPower(p) {
  if (phase !== 'aim') return;
  const before = Math.round(power * 20);
  power = clamp(p, 0, 1);
  if (Math.round(power * 20) !== before && audio && audio.currentTime - lastTick > 0.03) { lastTick = audio.currentTime; sfx.creak(power); if (power > 0.04) buzz(2); }
  if (power >= 1 && before < 20) { sfx.maxed(); buzz(18); }
  updateMeter();
}

function act() {
  ensureAudio();
  if (phase === 'holed') startHole(round.level + 1);
  else if (phase === 'over') showFinal(!!round.done);
  updateUI();
}

// How hard is it to strike this one cleanly? Before 17 Nov (RULES.SHOT_READ_FROM) mostly distance: the cue ball's run
// to the first ball and that ball's run on towards the cushion. Spin and a hard hit make it harder; so does rough
// felt under the cue ball. From 17 Nov it reads the shot actually lined up (readShot): how far the cue ball travels
// to the object ball, how far the potted ball then travels to its pocket, how thin the cut is, and whether it's a
// bank, a kick or a combination. Players asked for tricky shots to feel tricky, not just long ones.
// (This only shapes the strike, never the course: holes are generated without it.)
function contactDiff() {
  const lie = lieAt(hole, table.cue.x, table.cue.y), extra = Math.abs(aim.spin) * 0.12 + Math.abs(aim.side) * 0.12 + power * 0.1 + (lie === 'rough' ? 0.1 : 0);
  if (!round || !ruleOn(round.seed, RULES.SHOT_READ_FROM)) {
    const g = shotGeom();
    return clamp(0.05 + 0.75 * clamp((g.d1 + 0.6 * g.d2 - 150) / 1000, 0, 1) + extra, 0, 1);
  }
  return clamp(trickiness(readShot()) + extra, 0, 1);
}
// the old reading: straight along the aim to the first ball, and that ball's run to the cushion
function shotGeom() {
  const c = table.cue, dx = Math.cos(aim.angle), dy = Math.sin(aim.angle), hit = trace(table, c.x, c.y, dx, dy);
  let d1 = Math.min(hit.t, 1100), d2 = 0, cut = 0;
  if (hit.ball) {
    const gx = c.x + dx * hit.t, gy = c.y + dy * hit.t, nx = (hit.ball.x - gx) / (2 * R), ny = (hit.ball.y - gy) / (2 * R);
    d2 = Math.min(trace(table, hit.ball.x, hit.ball.y, nx, ny, hit.ball).t, 1000);
    cut = Math.acos(clamp(dx * nx + dy * ny, -1, 1));
  }
  return { d1, d2, cut, kick: 0, bank: 0, combo: false, pots: false };
}
// The weights (17 Nov). Distance still matters most; a thin cut, each cushion (the object ball's bank or the cue
// ball's kick, up to two) and a combination (the potted ball isn't the one the cue ball hits) each add on top.
// Tuned on every aim of 17-22 Nov's holes (old -> new, average): straight pots 0.20 -> 0.18, cuts over 60° 0.31 ->
// 0.46, banks 0.25 -> 0.50, combinations 0.18 -> 0.55, kicks 0.14 -> 0.58.
const TRICK = { BASE: 0.02, DIST: 0.48, CUT: 0.26, CUSHION: 0.09, COMBO: 0.08 };
function trickiness(r) {
  const dist = clamp((r.d1 + 0.7 * r.d2 - 150) / 1300, 0, 1), cutK = clamp((r.cut * 180 / Math.PI - 15) / 55, 0, 1);
  return TRICK.BASE + TRICK.DIST * dist + TRICK.CUT * cutK ** 1.3 + TRICK.CUSHION * Math.min(r.bank + r.kick, 2) + (r.combo ? TRICK.COMBO : 0);
}
// What happens if this aim is struck perfectly? A quick simulation at the first of a few paces where a ball drops
// (pace barely changes what kind of shot it is, and a fixed set keeps the spot from jumping as they pull). If nothing
// drops at any of them, the old straight-line reading. Cached per aim, spin and table.
const READ_PACES = [0.45, 0.3, 0.6, 0.2, 0.75, 0.9];
const readMemo = { key: null, r: null };
function readShot() {
  const key = `${round.level}|${strokes}|${aim.angle.toFixed(4)}|${aim.spin.toFixed(2)}|${aim.side.toFixed(2)}|${table.cue.x.toFixed(1)},${table.cue.y.toFixed(1)}`;
  if (readMemo.key === key && readMemo.of === table) return readMemo.r;
  let r = null;
  for (const pw of READ_PACES) if ((r = readAt(pw))) break;
  readMemo.key = key; readMemo.of = table; readMemo.r = r || shotGeom();
  return readMemo.r;
}
function readAt(pw) {
  const s = cloneTable(table), all = [s.cue, ...s.balls], run = all.map(() => 0);
  s.shoot(aim.angle, pw, aim.spin, aim.side);
  let d1 = 0, cut = 0;
  for (let n = 0; n < 2400 && s.moving(); n++) {
    const px = all.map(b => b.x), py = all.map(b => b.y), cvx = s.cue.vx, cvy = s.cue.vy, had = s.shot.firstHit;
    s.step();
    // (a tunnel moves a ball across the table in one step: that jump isn't rolling)
    all.forEach((b, i) => { const m = Math.hypot(b.x - px[i], b.y - py[i]); if (m < 60) run[i] += m; });
    const fh = s.shot.firstHit;
    if (!had && fh) {
      d1 = run[0];
      const u = Math.hypot(cvx, cvy), v = Math.hypot(fh.vx, fh.vy);
      cut = u && v ? Math.acos(clamp((cvx * fh.vx + cvy * fh.vy) / (u * v), -1, 1)) : 0;
    }
    if (s.shot.scratch) return null;
    const q = s.shot.pots[0];
    if (q) return { d1, d2: run[all.indexOf(q.ball)], cut, kick: s.shot.kickWalls || 0, bank: guideWalls(s, q.ball, q.pocket), combo: q.ball !== fh, pots: true };
  }
  return null;
}
// the close-up's label: how long, and what makes it tricky
function shotWord(d) {
  const len = d < 0.3 ? 'Short shot' : d < 0.6 ? 'Medium shot' : 'Long shot · shaky';
  if (!round || !ruleOn(round.seed, RULES.SHOT_READ_FROM)) return len;
  const r = readShot(), base = d < 0.3 ? 'Easy' : d < 0.6 ? 'Tricky' : 'Shaky';
  const kind = r.combo ? 'combination' : r.kick ? 'kick shot' : r.bank ? 'bank shot' : r.cut > 50 * Math.PI / 180 ? 'thin cut' : null;
  return kind ? `${base} ${kind}` : len;
}
// The gold spot is where you chose to hit the cue ball; it shrinks and the tip gets shakier as the shot gets harder.
// A harder strike as the round goes on (the aiming guide is generous): from hole 3 the gold spot shrinks, the
// tip wobbles wider and faster, and an off-centre hit pushes the ball further off line. strikeK ramps 0 → 1 over
// holes 3-5 (0 on holes 1-2).
const strikeK = () => round ? clamp((round.level - 1) / 3, 0, 1) : 0;
const spotR = d => lerp(0.22, 0.09, d) * (1 - SPOT_SHRINK * strikeK());
const SPOT_SHRINK = 0.15, WOBBLE_GROW = 0.12, WOBBLE_FAST = 0.15, PUSH_MAX = 3, PUSH_EXTRA = 2;
// How fast the tip sways for a shot of difficulty d. The sway's phase (swayT) moves on by this times dt each frame
// (main.js). Until 23 Nov the phase was time x rate, so when the rate moved as the cue was pulled (d includes the
// pull) the whole phase jumped and the tip briefly sped up or slowed down.
const swayRate = d => lerp(1.0, 2.5, d) * (1 + WOBBLE_FAST * strikeK());
function tipPos(d) {
  const k = strikeK(), A = lerp(0.16, 0.55, d) * (1 + WOBBLE_GROW * k), t = swayT;
  let x = aim.spotX + A * (0.65 * Math.sin(t) + 0.35 * Math.sin(2.3 * t + 1.1));
  let y = aim.spotY + A * (0.6 * Math.sin(0.83 * t + 2) + 0.4 * Math.sin(1.9 * t + 0.4));
  const m = Math.hypot(x, y);
  if (m > 0.85) { x *= 0.85 / m; y *= 0.85 / m; }
  return { x, y };
}
const tipOnSpot = d => { const p = tipPos(d); return Math.hypot(p.x - aim.spotX, p.y - aim.spotY) <= spotR(d); };
const tipInCore = d => { const p = tipPos(d); return Math.hypot(p.x - aim.spotX, p.y - aim.spotY) <= spotR(d) * PERFECT_CORE; };
// Where the tip lands decides the shot. On the spot: exactly as aimed. Off to one side pushes the
// cue ball off line (up to 3°, which costs more the further it has to travel); too high or low
// changes the spin; right out at the edge is a miscue.
// The spot has a perfect core (PERFECT_CORE of its radius): only a tip there plays exactly as aimed ('perfect'). Since 15 Nov the rest of the spot ('clean') plays exactly as aimed too (it used to push up to
// GOOD_PUSH degrees, and players couldn't see why a Clean missed); 'near' still starts its push from GOOD_PUSH.
const PERFECT_CORE = 0.4, GOOD_PUSH = 0.15;
// The Perfect edge: for that shot every pocket takes balls 12% further from its centre and lets them in 15% faster.
const PERFECT_POCKET = 1.12;   // (a Perfect strike's pockets: 12% wider, and no rattle for pace since 23 Nov)
function contact(d) {
  const tip = tipPos(d), r = spotR(d), ex = tip.x - aim.spotX, ey = tip.y - aim.spotY, dist = Math.hypot(ex, ey), side = aim.side;
  if (dist <= r * PERFECT_CORE) return { tip, quality: 'perfect', off: 0, spin: aim.spin, side, power };
  if (dist <= r) return { tip, quality: 'clean', off: 0, spin: aim.spin, side, power };   // a Clean goes exactly where you aimed (15 Nov)
  const over = dist - r;
  // (measured from the spot, so a spot set out to one side for side spin isn't itself a miscue)
  if (Math.abs(ex) > 0.6 || Math.hypot(tip.x, tip.y) > 0.8 || over > 0.45) return { tip, quality: 'miscue', off: -Math.sign(ex || 1) * 4 * Math.PI / 180, spin: 0, side: 0, power: power * 0.35 };
  const pmax = PUSH_MAX + PUSH_EXTRA * strikeK(), base = GOOD_PUSH * Math.abs(ex) / dist;
  const off = -clamp(ex / dist * over * 6 * pmax / PUSH_MAX + Math.sign(ex) * base, -pmax, pmax) * Math.PI / 180;
  // (a mis-hit never gives more spin than the spin ball lets you set, spinFor(±0.5): it could give ±0.95, 23 Nov review)
  const SPIN_MAX = spinFor(-0.5), spin = clamp(lerp(aim.spin, spinFor(tip.y), clamp(over * 2.5, 0, 1)), -SPIN_MAX, SPIN_MAX), sd = clamp(lerp(aim.side, sideFor(tip.x), clamp(over * 2.5, 0, 1)), -SPIN_MAX, SPIN_MAX);
  return { tip, quality: over < r ? 'near' : 'off', off, spin, side: sd, power };
}

// The skew shown after an off-centre strike: the aimed line, and the line it really took, swung across over 0.25 s
// as the balls start rolling (the close-up of the strike covers the table until then) (the cue ball's line barely moves; the object ball's line, which magnifies it, visibly does).
let skew = null;
function skewGeom(angle) {
  const c = table.cue, dx = Math.cos(angle), dy = Math.sin(angle), h = trace(table, c.x, c.y, dx, dy);
  const g = { cx: c.x, cy: c.y, gx: c.x + dx * h.t, gy: c.y + dy * h.t, ball: null };
  if (!h.ball || !isFinite(h.t)) return g;
  const b = h.ball, ux = (b.x - g.gx) / (2 * R), uy = (b.y - g.gy) / (2 * R), h2 = trace(table, b.x, b.y, ux, uy, b), pk = pocketAlong(b.x, b.y, ux, uy, h2.t);
  const len = pk ? Math.max(0, pk.s - table.pk[pk.i].cap) : Math.min(isFinite(h2.t) ? h2.t : 300, 300);
  return Object.assign(g, { ball: b, bx: b.x, by: b.y, ux, uy, len });
}
function drawSkew(dt) {
  if (!skew) return;
  if (phase !== 'strike' && phase !== 'moving') { skew = null; return; }
  if (phase === 'strike' || zoom) return;   // the strike's close-up covers the table: show it as the balls start rolling
  skew.age += dt;
  const k = clamp(skew.age / 0.25, 0, 1), e = k * k * (3 - 2 * k), fade = 1 - clamp((skew.age - 1.1) / 0.3, 0, 1);
  if (fade <= 0) { skew = null; return; }
  const A = skew.from, B = skew.to, L = (a, b) => a + (b - a) * e;
  ctx.save(); ctx.lineCap = 'round';
  // the aimed line, faint, for comparison
  if (A.ball) { ctx.setLineDash([4, 8]); ctx.strokeStyle = `rgba(251,248,240,${0.35 * fade})`; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(A.bx, A.by); ctx.lineTo(A.bx + A.ux * A.len, A.by + A.uy * A.len); ctx.stroke(); ctx.setLineDash([]); }
  // the line it really took, swinging over from the aim: gold if it still drops, amber if it now misses
  const col = skew.pots ? '255,226,150' : '240,160,90';
  if (A.ball && B.ball === A.ball) {
    const ux = L(A.ux, B.ux), uy = L(A.uy, B.uy), n = Math.hypot(ux, uy) || 1, len = L(A.len, B.len);
    ctx.strokeStyle = `rgba(${col},${0.95 * fade})`; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(A.bx + ux / n * (R + 3), A.by + uy / n * (R + 3)); ctx.lineTo(A.bx + ux / n * len, A.by + uy / n * len); ctx.stroke();
  } else if (B.ball) {
    ctx.strokeStyle = `rgba(${col},${0.95 * e * fade})`; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(B.bx + B.ux * (R + 3), B.by + B.uy * (R + 3)); ctx.lineTo(B.bx + B.ux * B.len, B.by + B.uy * B.len); ctx.stroke();
  }
  ctx.restore();
  // a Clean strike that no longer drops says why (the other grades already say they pushed it)
  if (k >= 1 && !skew.said && skew.q === 'clean' && !skew.pots) {
    skew.said = true;
    const p = B.ball ? { x: B.bx + B.ux * Math.min(B.len, 120), y: B.by + B.uy * Math.min(B.len, 120) } : { x: B.gx, y: B.gy };
    float(clamp(p.x, 70, W - 70), clamp(p.y - 30, 40, H - 40), `Clean, but pushed ${skew.off > 0 ? 'right' : 'left'}`, '#b8553f', 16, 1.6);
  }
}
function release() {
  const quick = morePoints() && round.started && aimFrom - trialLeft <= QUICK_S;   // (not the run's first shot: its clock hadn't started)
  if (round?.trick) { round.started = true; trackPractice('pstart'); }   // the timed run's clock starts with its first shot (23 Nov playtest)
  const c = table.cue, d = contactDiff(), first = !ls('dailybreak:firstShot');
  const real = contact(d), ct = first ? { tip: { x: aim.spotX, y: aim.spotY }, quality: 'clean', off: 0, spin: aim.spin, side: aim.side, power } : real;
  const teach = first && real.quality !== 'clean' && real.quality !== 'perfect' ? { tip: real.tip, quality: real.quality } : null;
  let angle = aim.angle + ct.off;
  const own = angle;
  if (first) {
    // the player's first shot ever drops: if their aim and pace wouldn't pot the ball they're aimed at, use the
    // nearest pot line for it (however far off they were; then any other ball's) and the nearest pace that does
    ls('dailybreak:firstShot', '1');
    const target = table.balls[aim.bi], pots = (a, pw) => { const s = simulate(table, a, pw, ct.spin, null, ct.side); return !s.shot.scratch && s.balls[aim.bi].potted; };
    if (target && !target.potted && !pots(angle, ct.power)) {
      const turn = a => Math.abs(Math.atan2(Math.sin(a - angle), Math.cos(a - angle)));
      const lines = allLines(table).filter(l => !l.blocked).sort((x, y) => (x.bi !== aim.bi) - (y.bi !== aim.bi) || turn(x.angle) - turn(y.angle));
      const paces = [ct.power, 0.3, 0.34, 0.26, 0.38, 0.22, 0.42, 0.18].sort((x, y) => Math.abs(x - ct.power) - Math.abs(y - ct.power));
      const potsAny = (a, pw, bi) => { const s = simulate(table, a, pw, ct.spin, null, ct.side); return !s.shot.scratch && s.balls[bi].potted; };
      found: for (const pw of paces) if (pots(angle, pw)) { ct.power = pw; break found; }
      else if (pw === paces[paces.length - 1]) for (const l of lines) for (const p2 of paces) if (potsAny(l.angle, p2, l.bi)) { angle = l.angle; ct.power = p2; aim.bi = l.bi; break found; }
    }
  }
  lastPower = power;
  const rescue = first ? null : scratchRescue(angle, ct);
  if (rescue) { ls('dailybreak:scratchSaved', '1'); ct.spin = spinFor(rescue.toY); }
  // Will this shot clear the rack? Then the last ball gets the slow-motion treatment.
  // (a Perfect strike plays its own kinder pockets, so it's predicted as one: the slow-motion finish was sometimes wrong)
  const sim = ct.quality === 'perfect' ? simPerfect(table, angle, ct.power, ct.spin, ct.side) : simulate(table, angle, ct.power, ct.spin, null, ct.side), sp = sim.shot.pots;
  cine = (round.level >= 2 && !sim.remaining() || trickKinds(sim.shot).length) && !sim.shot.scratch && sp.length ? { n: sp[sp.length - 1].ball.n, pocket: sp[sp.length - 1].pocket, hold: 0 } : null;
  strike = { angle, power: ct.power, spin: ct.spin, side: ct.side, t: 0, end: teach ? SHOOT_T + TEACH_T : SHOOT_T };
  // an off-centre strike (Clean included) pushes the line a little: show it bending from the aim to where it really goes
  skew = !first && Math.abs(angle - aim.angle) > 0.02 * Math.PI / 180 ? { from: skewGeom(aim.angle), to: skewGeom(angle), off: (angle - aim.angle) * 180 / Math.PI, q: ct.quality, pots: sp.length > 0, age: 0, said: false } : null;
  zoom = { t: 0, ct, d, from: contactPanel(), teach, end: strike.end };
  if (rescue) {
    strike.spinLesson = rescue;
    strike.t = zoom.t = -SPIN_T;
    aim.spotY = rescue.fromY; aim.spin = spinFor(rescue.fromY);
    $('spinFace').insertAdjacentHTML('beforeend', '<div id="spinHand"><i class="touch"></i></div>');
  }
  // first shot, and their line wouldn't have potted it: show the aim strip putting it right before the strike
  if (first && !round.trick && Math.abs(Math.atan2(Math.sin(angle - own), Math.cos(angle - own))) > 0.2 * Math.PI / 180) {
    strike.lesson = { from: own, to: angle, strip: stripOff };
    strike.t = zoom.t = -AIM_T;
    aim.angle = own;
    $('strip').insertAdjacentHTML('beforeend', '<div id="aimHand"><i class="touch"></i></div>');
  }
  shotLog = [];
  tshot = round.trick ? { parts: [], has: {}, balls: 0, tun: new Set(), cueHits: new Set(), tgt: [], gold: false, long: false, catapult: false, rocket: ct.power >= 0.999, quick, bank2: 0, from: new Map(table.balls.filter(b => !b.potted).map(b => [b, { x: b.x, y: b.y }])) } : null;
  strokes++;
  strokeStart = { x: c.x, y: c.y };
  marks.push({ x: c.x, y: c.y, n: strokes });
  curTrail = { pts: [[c.x, c.y]] }; trails.push(curTrail);
  phase = 'strike';
  renderCard9(); updateUI();
}

// Trick shot: replay it first. Every frame of the shot was recorded with its physics time, so the
// replay runs on that clock at one steady pace (however the live shot was slowed or sped up), blends between
// recorded frames, rolls the balls as they move and sinks them into their pockets. It runs from the strike to
// 0.7 s after the last pot, at 45% speed or faster to keep it under ~5.5 s. A tap skips it.
function startReplay(kinds) {
  const frames = shotRec, nb = table.balls.length;
  let lastT = 0;
  for (let f = 1; f < frames.length; f++) for (let k = 0; k <= nb; k++) if (frames[f][3 + k * 3] && !frames[f - 1][3 + k * 3]) lastT = frames[f][0];
  const endT = Math.min(frames[frames.length - 1][0], lastT + 0.7);
  const proxies = [table.cue, ...table.balls].map(b => ({ n: b.n, isCue: b.isCue, spot: [0, 0, 1], pole: [0, 1, 0], vx: 0, vy: 0 }));
  replay = { frames, T: 0, idx: 0, endT, speed: Math.max(0.45, endT / 5.5), kinds, proxies, sunk: new Set() };
  phase = 'replay'; updateUI();
  tone(660, 0.12, 0.05, 'sine', 1.5, 0, 0.4);
}
function drawReplay(dt) {
  const fr = replay.frames;
  while (replay.idx < fr.length - 2 && fr[replay.idx + 1][0] <= replay.T) replay.idx++;
  const a = fr[replay.idx], b = fr[Math.min(fr.length - 1, replay.idx + 1)], u = b[0] > a[0] ? clamp((replay.T - a[0]) / (b[0] - a[0]), 0, 1) : 0;
  replay.proxies.forEach((pb, k) => {
    const o = 1 + k * 3;
    if (a[o + 2]) {
      // it dropped during the shot: send it spiralling into the nearest pocket, once (a ball potted on an earlier
      // shot is down from the first frame, with no position here: nothing to show)
      if (pb.x === undefined) replay.sunk.add(k);
      if (!replay.sunk.has(k)) {
        replay.sunk.add(k);
        const pk = table.pk.reduce((m, q) => Math.hypot(q.x - pb.x, q.y - pb.y) < Math.hypot(m.x - pb.x, m.y - pb.y) ? q : m);
        fx.sinks.push({ x: pb.x, y: pb.y, tx: clamp(pk.x, 0, W), ty: clamp(pk.y, 0, H), b: { n: pb.n, spot: pb.spot, pole: pb.pole }, t: 0 });
        atX(pk.x, () => sfx.drop());
      }
      return;
    }
    if (isNaN(a[o]) || isNaN(b[o])) return;   // in a tunnel
    pb.x = lerp(a[o], b[o], u); pb.y = lerp(a[o + 1], b[o + 1], u);
    updateSpin(pb, dt);
    drawBall(pb, pb.x, pb.y);
  });
}
// Par: a miss just costs its stroke; a foul adds a penalty stroke. Clear the balls to finish the hole, or pick
// up once you reach par + 3. A trick shot is replayed first (startReplay), then scored.
function resolveShot() {
  // (trick scoring has no replays: 22 Nov playtest, they held up the tally, which already shows what the shot did)
  if (!round.trick && !replayed && shotRec && shotRec.length > 20 && trickKinds(table.shot).length) { startReplay(trickKinds(table.shot)); return; }
  shotRec = null;
  catAfterShot();
  const s = table.shot, c = table.cue;
  track('shot');
  const say = (t, y, col = '#b8553f', size = 18) => float(clamp(c.x, 80, W - 80), clamp(y, 40, H - 40), t, col, size, 1.8);
  const foul = !s.firstHit ? (s.catHit ? 'Only hit the cat' : 'No contact') : s.scratch ? 'Scratch' : null;
  round.potted += shotLog.length;
  if (foul) {
    strokes++;   // the penalty stroke
    if (s.scratch) table.respot(table.cue, strokeStart.x, strokeStart.y);
    say(`${foul} · ${round.trick ? 'multiplier lost' : '+1 stroke'}`, table.cue.y + 44); sfx.penalty(); buzz([30, 60, 30]); fx.shake = 5;
    if (tshot) for (const o of tshot.tgt) o.hit = false;   // a target crossed on a foul comes back
    breakStreak(true);
  } else if (!shotLog.length) { if (!round.trick) say(hs.streak >= 2 ? 'Streak over' : 'Miss', table.cue.y + 44, '#7a6a3a'); sfx.click(); breakStreak(false); }   // (trick scoring: the meter drains instead)
  if (!foul && shotLog.length) round.trick ? scoreTrick() : scorePots();
  if (!round.trick && !foul && s.pots.length && hole.gold != null && !goldUsed && s.pots.some(p => p.pocket === hole.gold)) {
    goldUsed = true; holeBonus++;
    const p = table.pk[hole.gold], px = clamp(p.x, 90, W - 90), py = clamp(p.y + (p.y < H / 2 ? 70 : -70), 50, H - 50);
    float(px, py, 'Golden pocket! −1 stroke', '#b88a2e', 22, 2.2); sparkle(p.x, p.y, '#e2b13c', 30, 170); ring(p.x, p.y, '226,177,60', 70, 0.9, p.cap);
    sfx.chime(); buzz([15, 40, 15]); fx.glow = 1;
  }
  table.shot = null; curTrail = null; cine = null; shotLog = []; ffwd = false; tshot = null;
  // the timed trial: that was the last shot (the clock had run out): the run ends once its tally has landed
  if (round.trick && lastShot) { if (!table.remaining()) round.cards.push({ pts: thole.pts, tricks: thole.tricks }); phase = 'holed'; endWhenTallied(); }
  else if (!table.remaining()) finishHole(false);
  else if (!round.trick && strokes >= capOf(round.level)) finishHole(true);   // (the trial has no shot limit)
  else { lineUp(); saveRun(); }
  renderCard9(); updateUI();
}
// a shot that potted something: streak, points and the floats
function scorePots() {
  hs.streak++; round.bestStreak = Math.max(round.bestStreak, hs.streak);
  setTimeout(() => { const el = $('iLie').querySelector('b'); if (el) { el.classList.remove('bump'); void el.offsetWidth; el.classList.add('bump'); } }, 0);
  let base = PTS.multi * (shotLog.length - 1);
  for (const p of shotLog) base += PTS.pot + (p.bank ? PTS.bank : 0) + (p.combo ? PTS.combo : 0);
  const mult = streakMult(hs.streak), gain = Math.round(base * mult);
  hs.points += gain;
  float(W / 2, H * 0.3, `+${gain}${mult > 1 ? `  ×${mult}` : ''}`, '#b88a2e', 24 + Math.min(14, hs.streak * 3), 1.6);
  if (hs.streak >= 2) float(W / 2, H * 0.3 + 46, `${hs.streak} in a row!`, '#c4472f', 18, 1.6);
}
// A miss or a foul ends the streak. In the timed trial a miss halves the multiplier's part above x1 (x5 -> x3) and a
// foul resets it to x1 (23 Nov: losing a whole long run to one miss felt too harsh); the meter cracks as it drains.
function breakStreak(foul) {
  hs.streak = 0;
  if (!round.trick) return;
  if (thole) thole.missed = true;   // (no run-out bonus for this table now: MORE_PTS)
  const was = hs.mult;
  hs.mult = foul ? 1 : roundMult(1 + (hs.mult - 1) / 2);
  (round.multLog ||= []).push(hs.mult);   // (the share's multiplier strip: every shot's multiplier after it)
  if (was - hs.mult >= 0.25) { if (foul || was >= 2) sfx.fizzle(); crackStreakMeter(); showMultWhy([foul ? 'foul: reset' : '½ miss'], true); }
}
// Trick scoring: a shot that potted something, with no foul. 100 a pot, 200 for each trick element seen as the balls
// dropped (trickDrop), doubled by the golden pocket, times the streak. The tally then shows it (showTally).
function scoreTrick() {
  const t = tshot || { parts: [], gold: false };
  // (the cue ball can roll under the cat after the pot: that's a catapult too, said now)
  if (tshot && !t.catapult && table.shot?.catUnder?.has(table.cue)) { t.catapult = true; meow(); setTimeout(() => slamWord('CATAPULT!', 2, null), 60); }
  hs.streak++; round.bestStreak = Math.max(round.bestStreak, hs.streak);
  // The shot raises the multiplier first, then is multiplied by the new value (23 Nov playtest: a good shot should
  // benefit straight away from what it builds; it used to raise it only for the next shot)
  const pots = shotLog.length, gold = t.gold ? 2 : 1, multFrom = roundMult(hs.mult);
  hs.mult = roundMult(hs.mult + MULT.pot + MULT.trick * t.parts.length + (t.gold ? MULT.gold : 0));
  // the flat points for the multiplier to apply to (MORE_PTS from RULES.MORE_POINTS_FROM: clearing the table, a run-out,
  // a quick shot, escalating multi-ball pots and double banks)
  const more = morePoints(), cleared = more && !table.remaining(), b2 = more ? t.bank2 || 0 : 0, ex0 = t.parts.filter(p => p === 'Extra').length;
  const bonus = { clear: cleared ? MORE_PTS.clear * hole.balls.length : 0, runOut: cleared && !thole.missed ? MORE_PTS.runOut : 0, quick: more && t.quick ? MORE_PTS.quick : 0,
    extra: extraPts(ex0) - TRICK_PTS.part * ex0, bank2: b2 * (MORE_PTS.bank2 - TRICK_PTS.part) };
  const flat = TRICK_PTS.pot * pots + t.parts.reduce((a, k) => a + partPts(k), 0) + (t.long ? TRICK_PTS.long : 0) + (t.rocket ? TRICK_PTS.rocket : 0) + (t.catapult ? TRICK_PTS.catapult : 0)
    + bonus.clear + bonus.runOut + bonus.quick + bonus.extra + bonus.bank2;
  const mult = hs.mult, gain = Math.round(flat * gold * mult);
  hs.points += gain; thole.pts += gain; thole.tricks.push(...t.parts);
  // why it rose: each cause flies into the meter during the tally, before the new multiplier is applied
  const kinds = [...new Set(t.parts)], word = k => k === 'Extra' ? (t.balls >= 3 ? 'triple' : 'double') : k.toLowerCase();
  multWhy = [{ inc: MULT.pot, label: 'pot' }, ...kinds.map(k => { const c = t.parts.filter(p => p === k).length; return { inc: roundMult(MULT.trick * c), label: `${word(k)}${c > 1 && k !== 'Extra' ? 's' : ''}` }; }), ...(t.gold ? [{ inc: MULT.gold, label: 'golden' }] : [])];
  round.bestMult = Math.max(round.bestMult || 1, hs.mult);
  (round.multLog ||= []).push(hs.mult);
  if (!round.bestShot || gain > round.bestShot.pts) round.bestShot = { pts: gain, table: round.level + 1 };
  if (t.gold) goldUsed = true;
  const n = k => t.parts.filter(p => p === k).length, items = [], ex = n('Extra');
  if (t.rocket) items.push(['Rocket', TRICK_PTS.rocket, 'a full-power shot that potted']);
  if (t.catapult) items.push(['Catapult', TRICK_PTS.catapult, 'the cue ball or the ball you potted rolled under the cat as it jumped']);
  if (t.long) items.push(['Long', TRICK_PTS.long, 'a long pot: the ball started over 60% of the table from its pocket']);
  if (t.quick && more) items.push(['Quick', MORE_PTS.quick, `potted within ${QUICK_S} seconds of aiming`]);
  if (ex) items.push([ex === 1 ? 'Double' : ex === 2 ? 'Triple' : `${ex + 1} in one`, extraPts(ex), `${ex + 1} balls in one shot`]);
  if (b2) items.push([`Double bank${b2 > 1 ? ` ×${b2}` : ''}`, MORE_PTS.bank2 * b2, 'a ball potted off two or more cushions']);
  for (const k of ['Bank', 'Kick', 'Combo', 'Tunnel', 'Cannon', 'Target']) { const c = n(k) - (k === 'Bank' ? b2 : 0); if (c > 0) items.push([`${k}${c > 1 ? ` ×${c}` : ''}`, partPts(k) * c, TRICK_WHY[k]]); }
  if (bonus.clear) items.push(['Clear', bonus.clear, `cleared the table: ${MORE_PTS.clear} a ball`]);
  if (bonus.runOut) items.push(['Run-out', bonus.runOut, 'cleared the table without a miss']);
  const muls = [...(t.gold ? [['Golden', 2, 'into the golden pocket']] : []), ['Mult', mult, `your multiplier: ${fmtMult(multFrom)} before this shot, raised by it to ${fmtMult(mult)}`]];
  showTally([pots === 1 ? 'Pot' : `${pots} pots`, TRICK_PTS.pot * pots, pots === 1 ? '1 ball potted' : `${pots} balls potted`], items, muls, gain, multFrom);
}
// what each element is for, in the breakdown behind the Points chip
const TRICK_WHY = { Bank: 'the ball came off a cushion', Kick: 'the cue ball hit a cushion first', Combo: 'potted by another ball', Tunnel: 'through the tunnel', Cannon: 'the cue ball hit two balls', Target: 'through a moving target' };
// The shot's tally (22 Nov, shaped by the playtests: show the multiplier working on the shot, but keep the table
// clear: one word per number). When the balls stop, the base (100 a pot) comes up in the clearest band of the table; each trick element's flat points
// ("+200") come in one at a time and fly into it as the number rolls up; each multiplier (the golden pocket's x2, then
// the streak, pulled down out of the streak meter) is applied last, onto the whole; and the shot's score flies into the header's Points, which only then counts up (ptsHold). What each
// number was for is kept (logShot) and shown when the Points chip is tapped (showShotLog).
let tally = null;
// the tally's pace: every step's timing (and the moves between them) times this (23 Nov playtest: quicker and smaller,
// it was in the way of getting on with the next shot; 0.6, then 0.45 the same day)
const TALLY_PACE = 0.45;
function rollNum(el, from, to, ms, pre = '') {
  const t0 = performance.now();
  // (k is clamped: the first frame's timestamp can come before t0, which made the number dip below `from`)
  const step = now => { const k = clamp((now - t0) / ms, 0, 1), e = 1 - (1 - k) ** 3; el.textContent = pre + fmtPts(from + (to - from) * e); if (k < 1 && el.isConnected) requestAnimationFrame(step); };
  requestAnimationFrame(step);
}
// the number as a row of reels: each digit spins, then they stop left to right on `to`, a soft tick as they spin
// (the leading reel never shows a 0)
function spinTo(n, from, to, ms) {
  const target = fmtPts(to), reels = [];
  n.textContent = '';
  for (const ch of target) {
    const sp = document.createElement('span');
    sp.textContent = ch;
    if (/\d/.test(ch)) { sp.className = 'reel'; reels.push({ sp, ch, lead: !reels.length }); }
    n.appendChild(sp);
  }
  const t0 = performance.now(), stopAt = reels.map((_, k) => ms * 0.35 + ms * 0.65 * (k + 1) / reels.length);
  let lastTick = 0;
  const step = now => {
    const e = now - t0;
    let spinning = false;
    reels.forEach((r, k) => {
      if (r.done) return;
      if (e >= stopAt[k]) { r.done = true; r.sp.textContent = r.ch; r.sp.classList.add('land'); return; }
      spinning = true; r.sp.textContent = String(r.lead ? 1 + Math.floor(Math.random() * 9) : Math.floor(Math.random() * 10));
    });
    if (spinning && e - lastTick > 70) { lastTick = e; tone(1800 + Math.random() * 300, 0.01, 0.008, 'triangle', 1, 0, 0); }
    if (spinning && n.isConnected) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}
// A tap on the table or a pull of the cue finishes a running tally at once (23 Nov sweep: shooting through it gave
// mixed signals, e.g. the meter cracking while the old tally still landed its streak): its points go straight in.
function finishTally() { if (tally) endTally(); }
function endTally() {
  if (!tally) return;
  tally.timers.forEach(clearTimeout); tally.el.remove(); tally = null;
  musicFollow(null);   // the music follows the multiplier itself again (and a lift not yet landed is called off)
  document.querySelectorAll('.mchip').forEach(c => c.remove()); multWhy = null;
  updateUI();   // the meter shows the new multiplier (straight away if the tally was cut short)
  $('iLie')?.classList.remove('flash');
  ptsHold = false;
  const el = $('ptsVal');
  if (el) { el.classList.remove('bump'); void el.offsetWidth; el.classList.add('bump'); }
}
// Where the tally goes (23 Nov sweep: at a fixed 30% it covered balls on a quarter of holes, most on small phones):
// the band in the table's top quarter that's furthest from any ball or target (23 Nov playtest: higher up, out of the
// way of the next shot; it used to range down to 62%). Returns the table y; the screen position comes from the view.
function tallyBand() {
  const things = [table.cue, ...table.balls].filter(b => !b.potted).map(b => b.y).concat(targets.filter(o => !o.hit).flatMap(o => [o.ay, o.by]));
  let best = H * 0.18, bestScore = -1;
  for (const f of [0.1, 0.14, 0.18, 0.22, 0.26]) {
    const y = H * f, clear = Math.min(...things.map(v => Math.abs(v - y)), 400), score = clear;
    if (score > bestScore) { bestScore = score; best = y; }
  }
  return best;
}
function showTally([baseLabel, base, baseWhy], items, muls, gain, multFrom = meterShown) {
  endTally();
  logShot([baseLabel, base, baseWhy], items, muls, gain);
  const cr = canvas.getBoundingClientRect(), ty = tallyBand();
  const cx = cr.left + view.ox + W / 2 * view.s, cy = cr.top + view.oy + ty * view.s;
  const el = document.createElement('div');
  el.id = 'tally'; el.style.left = cx + 'px'; el.style.top = cy + 'px';
  el.innerHTML = `<div class="tn"><span class="tv">${fmtPts(base)}</span></div><div class="tl">${baseLabel}</div>`;
  document.body.appendChild(el);
  ptsHold = true;
  musicFollow(multFrom);   // the music stays on the old multiplier until this tally applies the new one
  const n = el.querySelector('.tv'), box = el.querySelector('.tn'), tl = el.querySelector('.tl'), timers = [];
  tally = { el, timers, gain };
  const at = (ms, f) => timers.push(setTimeout(f, ms * TALLY_PACE));
  const pop = cls => { box.classList.remove('pop', 'win'); void box.offsetWidth; box.classList.add(cls); };
  const note = i => POT_SCALE[Math.min(POT_SCALE.length - 1, 3 + i)];   // the tally's steps climb the pot notes' scale
  tone(note(0) / 2, 0.1, 0.04, 'triangle', 1, 0, 0.3);
  // quicker after the sweep (about 2 s for a plain pot, 4-5 s for a big shot), and a tap or a pull finishes it
  let t = 550, now = base;
  const gap = items.length > 4 ? 380 : 450;
  // each trick element: "+200 BANK" appears under the number, then flies up into it (one word says what it's for)
  const addIn = (pts, label, i, after) => {
    const it = document.createElement('div');
    at(t, () => { tl.classList.add('gone'); it.className = 'ti'; it.innerHTML = `+${fmtPts(pts)} <small>${label}</small>`; el.appendChild(it); });
    at(t + gap - 220, () => it.classList.add('in'));
    at(t + gap - 60, () => { it.remove(); after(); pop('pop'); tone(note(i + 1), 0.12, 0.045, 'sine', 1, 0, 0.4); buzz(8); });
    t += gap;
  };
  // (every step's from and to are worked out now, not when its timer fires)
  items.forEach(([label, pts], i) => { const from = now, to = now + pts; addIn(pts, label, i, () => rollNum(n, from, to, 180)); now = to; });
  // Why the multiplier grows, one cause at a time (23 Nov playtest: it should be clear what raises it): each cause
  // ("+0.5 POT", "+0.1 BANK", "+0.2 GOLDEN") pops up where the tally was and flies into the Mult meter, which ticks up
  // as it lands (x2.5 -> x3.0 -> x3.1 -> x3.3) with a climbing note and a pulse.
  const why = (multWhy || []).slice(); multWhy = null;
  const causes = () => {
  let mNow = multFrom;
  why.forEach(({ inc, label }, j) => {
    const chip = document.createElement('div');
    const to = j === why.length - 1 ? roundMult(hs.mult) : roundMult(mNow + inc);
    at(t, () => {
      chip.className = `mchip${label === 'golden' ? ' gold' : label === 'pot' ? '' : ' trick'}`; chip.innerHTML = `+${inc} <small>${label}</small>`;
      const r = box.getBoundingClientRect(); chip.style.left = `${r.left + r.width / 2}px`; chip.style.top = `${r.bottom + 26}px`;
      document.body.appendChild(chip);
      tone(note(j), 0.07, 0.03, 'triangle', 1, 0, 0.2);
    });
    at(t + 260, () => {
      const m = $('smX'), a = chip.getBoundingClientRect(), b = m ? m.getBoundingClientRect() : a;
      chip.classList.add('fly');
      chip.style.transform = `translate(-50%,-50%) translate(${b.left + b.width / 2 - (a.left + a.width / 2)}px, ${b.top + b.height / 2 - (a.top + a.height / 2)}px) scale(.5)`;
    });
    at(t + 560, () => {
      chip.remove(); meterShown = to; updateStreakMeter(meterShown); meterGain();
      tone(note(j + 2) * 2, 0.16, 0.05, 'sine', 1, 0, 0.5); tone(note(j + 2) * 3, 0.12, 0.02, 'sine', 1, 0.02, 0.5); buzz(8);
    });
    mNow = to;
    t += 330;
  });
  t += 150;
  };
  // each multiplier, slot-machine style: "x2.5 STREAK" slams in beside the number (the streak meter flashes: that's
  // where it comes from), the digits spin like reels and stop left to right on the new total, and it lands with a
  // tuned chime and a punch (no golden bloom since 23 Nov)
  muls.forEach(([label, m], i) => {
    if (label === 'Mult') causes();   // the multiplier goes up first, then the new value is applied
    const chip = document.createElement('span'), to = i === muls.length - 1 ? gain : now * m, from = now;
    t += 150;
    // the multiplier drops out of the meter and into the score (23 Nov playtest: the reverse of its causes flying up
    // into the meter), then sits beside the number while it spins
    if (label === 'Mult') {
      const drop = document.createElement('div');
      at(t, () => {
        const sm = $('iLie'), r = ($('smX') || sm).getBoundingClientRect();
        sm.classList.remove('flash'); void sm.offsetWidth; sm.classList.add('flash');
        drop.className = 'mchip mdrop'; drop.textContent = `×${m}`;
        drop.style.left = `${r.left + r.width / 2}px`; drop.style.top = `${r.top + r.height / 2}px`;
        document.body.appendChild(drop);
        tone(note(4) * 2, 0.08, 0.03, 'triangle', 1, 0, 0.2);
      });
      at(t + 280, () => {
        const a = drop.getBoundingClientRect(), b = n.getBoundingClientRect();
        drop.classList.add('fly');
        drop.style.transform = `translate(-50%,-50%) translate(${b.right + 30 - (a.left + a.width / 2)}px, ${b.top + b.height / 2 - (a.top + a.height / 2)}px) scale(1.1)`;
      });
      at(t + 600, () => { drop.remove(); tone(220, 0.12, 0.08, 'sine', 0.6, 0, 0.1); buzz(10); });
      t += 600;   // (the chip below lands in its place)
    }
    at(t, () => {
      chip.className = `tx ${label === 'Mult' ? 'streak' : 'gold'}`; chip.innerHTML = `×${m}<small>${label}</small>`;
      box.appendChild(chip);
      buzz(12);
    });
    // A level-up (multLevel: x3, x6, x10, then every +4) lifts the music as the new multiplier lands (28 Nov playtest: in
    // sync with it): the lift is booked now, on the beat nearest the landing, and the landing waits for that beat if
    // it's a little later
    let late = 0;
    const lv = multLevel(m).lv, call = label === 'Mult' && lv > multLevel(multFrom).lv ? lv : 0;
    if (call) { const d = musicLift(multFrom, m, (t + 760) * TALLY_PACE / 1000); if (d > 0) late = d * 1000 / TALLY_PACE; }
    at(t + 250 + late, () => spinTo(n, from, to, 480 * TALLY_PACE));
    at(t + 760 + late, () => {
      chip.classList.add('melt'); setTimeout(() => chip.remove(), 280);
      pop('win');
      if (label === 'Mult') {
        box.classList.add('hot'); musicFollow(m);
        if (call) multCallout(call);   // MULT SPREE! (a NICE / HUGE / INSANE for the points follows it)
        bigMoment(m, gain, box, call ? 700 : 0);
      }
      sfx.ding(m);
      buzz([12, 20, 12]);
    });
    now = to;
    t += 950 + late;
  });
  // then the shot's score flies into the header's Points
  at(t + 300, () => {
    const dst = $('ptsVal'), a = box.getBoundingClientRect(), b = dst ? dst.getBoundingClientRect() : a;
    n.textContent = `+${fmtPts(gain)}`;
    box.style.transition = `transform ${0.5 * TALLY_PACE}s cubic-bezier(.5,0,.8,.4), opacity ${0.5 * TALLY_PACE}s`;
    box.style.transform = `translate(${b.left + b.width / 2 - (a.left + a.width / 2)}px, ${b.top + b.height / 2 - (a.top + a.height / 2)}px) scale(.35)`;
    box.style.opacity = 0.7;
  });
  // the points land: the header counts up now
  at(t + 800, () => {
    box.remove(); ptsHold = false; buzz(10);
    const pv = $('ptsVal'); if (pv) { pv.classList.remove('bump'); void pv.offsetWidth; pv.classList.add('bump'); }
  });
  t += 800;
  at(t + 200, () => {
    endTally();
    // once per device, and not as a hole ends (it would sit over the next hole's banner): where the explanation is
    if (phase === 'aim' && !ls('dailybreak:shotLogTip')) { ls('dailybreak:shotLogTip', '1'); $('ptsChip')?.classList.add('tip'); float(W / 2, H * 0.2, 'Tap Points to see how it added up', '#2f6b4f', 18, 3); }
  });
}
// Big moments (23 Nov playtest: more punch, arcade style). As the multiplier lands on a shot: from x3 the screen
// shakes; and a big shot gets a word slammed in under the tally: NICE from
// 1,000 points, HUGE from 2,500, INSANE from 6,000. Short and out of the way: gone in about a second.
const BIG_WORDS = [[6000, 'INSANE', 3], [2500, 'HUGE', 2], [1000, 'NICE', 1]];
// With RULES.MORE_POINTS_FROM's bonuses a shot scores about 2.5-3x as much (measured 29 Nov on 165 automated shots, the
// same shots scored both ways), so the words move up to stay as rare: NICE was 15% of scoring shots, HUGE 3%
const BIG_WORDS_MORE = [[15000, 'INSANE', 3], [6000, 'HUGE', 2], [3000, 'NICE', 1]];
// Multiplier level-ups (28 Nov playtest, like ROCKET! and CATAPULT!; every level since 29 Nov): a callout as the new
// multiplier lands, with the music's lift. Its own look, so it doesn't read as a points word (29 Nov playtest): it
// shoots out of the Mult meter down to under the tally as a "hot rush", an italic word filled white to gold to the
// level's colour, with speed lines (index.html .multword).
const MULT_WORDS = ['', '', 'MULT SPREE!', 'MULT FRENZY!', 'MULT MANIA!', 'MULT MAYHEM!', 'OVERDRIVE!'];
const multWord = lv => MULT_WORDS[lv] || 'UNSTOPPABLE!';
function multCallout(lv) {
  const el = document.createElement('div'), cr = canvas.getBoundingClientRect(), box = document.querySelector('#tally .tn'), r = box?.getBoundingClientRect();
  const from = ($('smX') || $('iLie'))?.getBoundingClientRect();
  el.className = 'multword'; el.style.setProperty('--c', levelRgb(lv));
  el.innerHTML = `<i></i><b>${multWord(lv)}</b>`;   // (speed lines, the word; no level or multiplier on it: 29 Nov playtest)
  const x = r ? r.left + r.width / 2 : cr.left + cr.width / 2, y = r ? r.bottom + 50 : cr.top + cr.height * 0.4;
  el.style.left = `${x}px`; el.style.top = `${y}px`;
  document.body.appendChild(el);
  // (always on screen, as slamWord)
  const vw = document.documentElement.clientWidth || innerWidth, room = vw - 24, word = el.querySelector('b'), w = word.offsetWidth * 1.2;
  if (w > room) word.style.fontSize = `${parseFloat(getComputedStyle(word).fontSize) * room / w}px`;
  const half = word.offsetWidth * 1.2 / 2, cx = clamp(x, 12 + half, Math.max(12 + half, vw - 12 - half));
  el.style.left = `${cx}px`;
  if (from) { el.style.setProperty('--dx', `${from.left + from.width / 2 - cx}px`); el.style.setProperty('--dy', `${from.top + from.height / 2 - y}px`); }
  buzz([20, 30, 20, 30, 40]);
  setTimeout(() => el.remove(), 1500);
}
function bigMoment(m, gain, box, wait = 0) {
  if (m >= 3) fx.shake = Math.max(fx.shake, Math.min(9, 2 + m * 1.2));   // (the white flash with it went: 23 Nov playtest)
  const big = (morePoints() ? BIG_WORDS_MORE : BIG_WORDS).find(([at]) => gain >= at);
  // (after a milestone's callout, so the two words don't land on top of each other)
  if (big) { if (wait) tally?.timers.push(setTimeout(() => slamWord(big[1], big[2], box.isConnected ? box : null), wait)); else slamWord(big[1], big[2], box); }
}
// a word slammed in under the tally (or near the top of the table before it's up), gone in about a second
function slamWord(word, lvl, box = document.querySelector('#tally .tn')) {
  const el = document.createElement('div'), cr = canvas.getBoundingClientRect(), r = box?.getBoundingClientRect();
  el.className = `bigword l${lvl}`; el.textContent = word;
  el.style.left = `${r ? r.left + r.width / 2 : cr.left + cr.width / 2}px`; el.style.top = `${r ? r.bottom + 46 : cr.top + cr.height * 0.55}px`;   // (no anchor: below the tally, which is in the top quarter)
  document.body.appendChild(el);
  // always on screen (29 Nov playtest: MULT FRENZY! ran off a phone's edges): shrink a word wider than the screen, with
  // room for its slight swell (scale 1.08) and tilt, and keep it centred within the screen
  const vw = document.documentElement.clientWidth || innerWidth, room = vw - 24, w = el.offsetWidth * 1.1;
  if (w > room) el.style.fontSize = `${parseFloat(getComputedStyle(el).fontSize) * room / w}px`;
  const half = el.offsetWidth * 1.1 / 2;
  el.style.left = `${clamp(parseFloat(el.style.left), 12 + half, Math.max(12 + half, vw - 12 - half))}px`;
  setTimeout(() => { sfx.slam(lvl); buzz(lvl >= 2 ? [25, 30, 40] : 20); }, 40);
  setTimeout(() => el.remove(), 1100);
}
// Every scored shot this round, newest first, for the breakdown behind the Points chip.
function logShot([baseLabel, base, baseWhy], items, muls, gain) {
  const lines = [[baseWhy, fmtPts(base)], ...items.map(([label, pts, why]) => [`${label} <small>${why}</small>`, `+${fmtPts(pts)}`])];
  for (const [label, m, why] of muls) lines.push([`${label} <small>${why}</small>`, `×${m}`]);
  const sum = [base, ...items.map(x => x[1])].map(fmtPts).join(' + '), shot = `${muls.length && items.length ? `(${sum})` : sum}${muls.map(([, m]) => ` × ${m}`).join('')}`;
  (round.shotLog ||= []).unshift({ hole: round.level + 1, shot: strokes, lines, eq: lines.length > 1 ? `${shot} = ${fmtPts(gain)}` : '', total: gain });
  round.shotLog.length = Math.min(round.shotLog.length, 30);
}
function showShotLog() {
  const log = round.shotLog || [];
  $('card').innerHTML = `
    <div class="k mono">How your points added up</div>
    <h2>${log.length ? 'Your shots' : 'No points yet'}</h2>
    ${log.length ? '' : '<p class="k">Pot a ball: each shot that scores is explained here.</p>'}
    <div class="shotlog">${log.map((r, k) => `
      <div class="sl${k ? '' : ' last'}">
        <div class="slh mono">Table ${r.hole} · shot ${r.shot}${k ? '' : ' · last shot'}<b>+${fmtPts(r.total)}</b></div>
        ${r.lines.map(([a, b]) => `<div class="sll"><span>${a}</span><b>${b}</b></div>`).join('')}
        ${r.eq ? `<div class="sle mono">${r.eq}</div>` : ''}
      </div>`).join('')}</div>
    <div class="row"><button class="btn primary" data-close>Back to the table</button></div>`;
  $('overlay').classList.add('show');
}
// Trick shots: a pot on a shot without a foul that's a double or triple (two or three balls), a kick (the cue ball
// hit a cushion before its first ball), a bank (the potted ball hit a cushion first), a combination (a single pot
// of a ball the cue ball didn't hit first) or a pot through a tunnel. Each gets an instant replay.
function trickKinds(s) {
  if (!s || s.scratch || !s.firstHit || !s.pots.length) return [];
  const k = [];
  if (s.pots.length >= 2) k.push(s.pots.length >= 3 ? 'Triple' : 'Double');
  if (s.kick) k.push('Kick');
  if (s.pots.some(p => (p.ball.cush || 0) > 0)) k.push('Bank');
  if (s.pots.length === 1 && s.pots[0].ball !== s.firstHit) k.push('Combo');
  if (s.tunnels) k.push('Tunnel');
  return k;
}
function finishHole(picked) {
  if (round.level === 0) track('clear1');
  const forLevel = round.level, par = parOf(forLevel), n = picked ? capOf(forLevel) : Math.max(1, strokes - holeBonus), d = n - par;
  const tr = round.trick, th = thole;
  if (tr) round.cards.push({ pts: th.pts, tricks: th.tricks });   // a cleared table (no points for clearing: 22 Nov playtest)
  else {
    round.cards.push({ strokes: n, par, picked, gold: goldUsed });
    hs.points += picked ? 0 : PTS.level * hole.balls.length;
  }
  phase = 'holed'; gimmes = [];
  if (tr || forLevel + 1 < HOLES) saveRun(forLevel + 1);
  if (tr) {
    // The timed trial: no stamp (the tally already shows the points), and the next table deals in once the tally has
    // landed; the clock is stopped meanwhile (it only runs while you aim).
    const go = () => {
      if (round.level !== forLevel || phase !== 'holed') return;
      if (tally) return setTimeout(go, 200);
      sfx.holed(true);   // once the tally has landed (it used to play over the tally's first note)
      act();
    };
    setTimeout(go, 600);
    return;
  }
  setTimeout(() => {
    if (round.level !== forLevel || phase !== 'holed') return;
    const good = d <= 0, party = d < 0;
    stamp = { text: picked ? 'Picked up' : holeWord(d), sub: `Hole ${forLevel + 1} · ${n} stroke${n === 1 ? '' : 's'} · par ${par}`, color: holeColor(d), t: 0 };
    sfx.stamp(); fx.shake = 6; buzz(25); sfx.holed(good);
    if (party) confettiBurst(Math.min(140, 60 + forLevel * 15));
    renderCard9(); updateUI();
  }, 450);
  setTimeout(() => {
    if (round.level !== forLevel || phase !== 'holed') return;
    if (forLevel + 1 >= HOLES) endRound(); else act();
  }, 450 + 1700);
}
// The timed trial's last shot has been played: the run ends once its tally has landed.
function endWhenTallied() {
  const r = round;
  const go = () => { if (round !== r || r.done) return; if (tally) return setTimeout(go, 200); endRound(); };
  setTimeout(go, 500);
}
function endRound() {
  track('finish');
  try { localStorage.removeItem(runKey()); } catch {}
  round.done = true; round.points = hs.points; phase = 'over';
  trackPractice('pfinish', { points: Math.round(round.points || 0) });   // (practice runs only)
  if (round.ranked) { ls(parKey(round.seed), JSON.stringify({ cards: round.cards, potted: round.potted, points: round.points, bestStreak: round.bestStreak, ...(round.trick ? { trick: true, shotLog: round.shotLog || [], multLog: round.multLog || [], bestMult: round.bestMult || 1, bestShot: round.bestShot || null } : {}) })); sendResult(); }
  const tot = parTotal(), strokesAll = round.cards.reduce((a, c) => a + c.strokes, 0);
  if (round.trick) { setTimeout(() => { if (phase === 'over') showFinal(false); }, 600); return; }   // straight to the card
  stamp = { text: 'Round over', sub: `${toPar(tot)} · ${strokesAll} strokes`, color: holeColor(Math.sign(tot) * Math.min(2, Math.abs(tot))), t: 0 };
  sfx.stamp(); fx.shake = 6;
  setTimeout(() => { if (phase === 'over') showFinal(false); }, 2300);
}
// Trick scoring's share text: the points and the rank line.
// (22 Nov playtest: a line of emoji per hole was too much; now just the points and how you did against everyone)
// The timed run's share (23 Nov, after going live): the day, the points, the rank and the link; the picture does the rest: the image
// card goes with it on phones, and the link (dailybreak.app/r/<id>) previews the same card in chat apps. The
// multiplier strip is only drawn on the cards: as block characters in the text it wrapped and looked messy in
// WhatsApp (playtest).
function trickShareText(r) {
  const rank = trickRankLine(r);
  return [`Daily Break · ${isDailySeed(r.seed) && r.ranked ? dayLabel(r.seed) : 'practice run'}`,
    `${fmtPts(r.points || 0)} points`,
    ...(rank ? [rank] : []), r.shareId ? `${SITE_URL.replace(/\/$/, '')}/r/${r.shareId}` : gameUrl()].join('\n');
}
// each shot's multiplier as a bar, x1 lowest up to the run's own peak (at least x3, so a short run doesn't look
// huge): runs reach x15, so a fixed scale would show most of a good run as full bars. A long run is squeezed to 24
// bars, each the highest of its stretch.
const STRIP_BARS = '▁▂▃▄▅▆▇█';
function multStrip(log, max = 24) {
  if (!Array.isArray(log) || !log.length) return '';
  let v = log;
  if (v.length > max) v = Array.from({ length: max }, (_, k) => Math.max(...log.slice(Math.floor(k * log.length / max), Math.floor((k + 1) * log.length / max))));
  const top = Math.max(3, ...v);
  return v.map(m => STRIP_BARS[clamp(Math.round((m - 1) / (top - 1) * 7), 0, 7)]).join('');
}
const tablesCleared = r => (r.cards || []).length;
// how you did against today's players, from the server's tally (null until it has come back)
// A practice run is compared with today's ranked runs too ("Would beat"; 23 Nov playtest: the share should always say
// how you did); it isn't in the tally, so everyone in it counts. The lowest score says "Beat 0%" rather than nothing.
function trickRankLine(r) {
  const t = r.tally;
  if (!t || !t.scores) return null;
  const practice = !r.ranked, me = Math.floor((r.points || 0) / TRICK_BUCKET) * TRICK_BUCKET, others = (t.players || 0) - (practice ? 0 : 1);
  const worse = Object.entries(t.scores).reduce((a, [sc, n]) => a + (+sc < me ? n : 0), 0), same = (t.scores[me] || 0) - (practice ? 0 : 1);
  if (others <= 0) return practice ? null : 'First to finish today';
  // (no player count: 23 Nov)
  if (worse === others) return practice ? 'Would beat everyone today' : `${same > 0 ? 'Joint best' : 'Best'} score today so far`;
  return `${practice ? 'Would beat' : 'Beat'} ${Math.round(100 * worse / others)}% of today's players`;
}
function shareText(r = round) {
  if (r.trick) return trickShareText(r);
  const tot = r.cards.reduce((a, c) => a + c.strokes - c.par, 0);
  return `Daily Break ${isDailySeed(r.seed) ? dayLabel(r.seed) : 'practice'} ⛳ ${toPar(tot)}\n${r.cards.map(c => cardEmoji(c.strokes - c.par)).join('')}\n${gameUrl()}`;
}
// 950, 1.5k, 12k: hole points fit six columns on a phone
const shortPts = n => n < 1000 ? String(Math.round(n)) : `${(n / 1000).toFixed(n < 10000 ? 1 : 0).replace(/\.0$/, '')}k`;
// Trick scoring's result card: points, best streak, and per hole its points and trick emoji.
function trickFinalHtml(already) {
  const n = tablesCleared(round), best = round.bestShot;
  return `
    <div class="k mono">${round.ranked ? courseName(round.seed) : trickFlag ? 'Timed trial test · not ranked' : 'Practice · not ranked'}</div>
    <h2>${already ? "Today's run is in" : "Time's up"}</h2>
    <div class="big" id="finalPts">${fmtPts(round.points || 0)}</div>
    <div class="k mono">points</div>
    <div class="badges">
      <span class="bdg mult"><small>best</small>${fmtMult(round.bestMult || 1)}</span>
      <span class="bdg tbl"><small>tables</small>${n}</span>
      ${best ? `<span class="bdg shot"><small>best shot</small>${fmtPts(best.pts)}</span>` : ''}
    </div>`;
}
function showFinal(already) {
  if (round.trick) {
    $('card').innerHTML = `${trickFinalHtml(already)}
    <div id="rank" hidden></div>
    <div id="share" hidden>${shareText()}</div>
    <div class="row">
      <button class="btn primary" data-copy>Copy result</button>
      <button class="btn" data-trynew>${trickFlag ? 'New run' : 'Practice run'}</button>
      ${!round.ranked && !trickFlag ? `<button class="btn" data-daily>Today's run</button>` : ''}
    </div>
    ${statsHtml(true)}
    <div class="k mono" id="nextIn" style="margin-top:10px"></div>
    ${feedbackLink()}`;
    tickNext(); clearInterval(tickNext.t); tickNext.t = setInterval(tickNext, 1000);
    if (round.ranked) loadRank(); else loadPracticeRank();
    holdCopyForRank();
    $('overlay').classList.add('show');
    // the score counts up as the card arrives, the badges pop in after it (not when coming back to it)
    if (!already) { rollNum($('finalPts'), 0, round.points || 0, 900); $('card').querySelector('.badges')?.classList.add('pop'); }
    prepShareCard();
    phase = 'over'; updateUI();
    return;
  }
  const tot = parTotal(), strokesAll = round.cards.reduce((a, c) => a + c.strokes, 0), parAll = round.cards.reduce((a, c) => a + c.par, 0);
  const cell = c => `<td style="color:${holeColor(c.strokes - c.par)};font-weight:700">${c.strokes}${c.picked ? '*' : ''}</td>`;
  $('card').innerHTML = `
    <div class="k mono">${round.ranked ? courseName(round.seed) : 'Practice · not ranked'}</div>
    <h2>${already ? "Today's round is in" : 'Round over'}</h2>
    <div class="k mono">score</div>
    <div class="big">${toPar(tot)}</div>
    <div class="k mono">${strokesAll} strokes · par ${parAll}${round.bestStreak > 1 ? ` · best streak ${round.bestStreak}` : ''}</div>
    <table class="card-par mono"><tr><th>Hole</th>${round.cards.map((c, k) => `<th>${k + 1}</th>`).join('')}</tr>
      <tr><th>Par</th>${round.cards.map(c => `<td>${c.par}</td>`).join('')}</tr>
      <tr><th>You</th>${round.cards.map(cell).join('')}</tr></table>
    <div style="font-size:26px;letter-spacing:4px;margin:10px 0 4px">${round.cards.map(c => cardEmoji(c.strokes - c.par)).join('')}</div>
    <div class="k mono">🟦 under par · 🟩 par · 🟨 one over · 🟥 two or more${round.cards.some(c => c.picked) ? ' · * picked up' : ''}</div>
    <div id="rank" hidden></div>
    <div id="share">${shareText()}</div>
    <div class="row">
      <button class="btn primary" data-copy>${canNativeShare() ? 'Share' : 'Copy'} result</button>
      ${practiceLeft() > 0 ? '<button class="btn" data-random>Practice course</button>' : ''}
      ${!round.ranked ? `<button class="btn" data-daily>Today's round</button>` : ''}
    </div>
    <div class="k mono" style="margin-top:8px">${practiceLeft() > 0 ? `${practiceLeft()} practice round${practiceLeft() === 1 ? '' : 's'} left today` : 'No practice rounds left today'}</div>
    ${statsHtml()}
    <div class="k mono" id="nextIn" style="margin-top:10px"></div>
    ${feedbackLink()}`;
  tickNext(); clearInterval(tickNext.t); tickNext.t = setInterval(tickNext, 1000);
  if (round.ranked) loadRank();
  $('overlay').classList.add('show');
  phase = 'over'; updateUI();
}

// A ranked round in progress is saved after every shot and between holes (the cards so far, strokes on this hole
// and where every ball is), so closing or reloading the page carries on from the same spot.
const runKey = () => 'dailybreak:run:' + round.seed;
function saveRun(nextLevel) {
  if (!round.ranked || !isDailySeed(round.seed) || round.done || ls(parKey(round.seed))) return;
  const fresh = nextLevel != null;
  ls(runKey(), JSON.stringify({
    par: true, trick: round.trick, started: !!round.started, log: round.shotLog || [], ml: round.multLog || [], hole: fresh ? { pts: 0, tricks: [] } : thole,
    left: trialLeft, last: lastShot, mult: hs.mult, bestMult: round.bestMult || 1, bestShot: round.bestShot || null, tg: fresh ? null : targets.map(o => o.hit ? 1 : 0), level: fresh ? nextLevel : round.level, cards: round.cards, potted: round.potted, bestStreak: round.bestStreak,
    points: hs.points, streak: hs.streak, strokes: fresh ? 0 : strokes, bonus: fresh ? 0 : holeBonus, gold: !fresh && goldUsed,
    cue: fresh ? null : [table.cue.x, table.cue.y], balls: fresh ? null : table.balls.map(b => [b.x, b.y, b.potted ? 1 : 0]),
  }));
}
function resumeRun() {
  if (!round.ranked || !isDailySeed(round.seed)) return false;
  let r; try { r = JSON.parse(ls(runKey())); } catch {}
  if (!r || !Number.isInteger(r.level) || !r.par) return false;   // (a lives-ladder run from before 12 Nov has no par flag)
  if (!!r.trick !== round.trick) return false;   // scored the other way (the switch came mid-round): start afresh
  Object.assign(round, { cards: r.cards || [], potted: r.potted || 0, bestStreak: r.bestStreak || 0, shotLog: Array.isArray(r.log) ? r.log : [], multLog: Array.isArray(r.ml) ? r.ml : [] });
  hs.points = shownPts = r.points || 0; hs.streak = r.streak || 0;
  if (round.trick) { round.started = !!r.started || r.left < TRIAL_S; trialLeft = Number.isFinite(r.left) ? r.left : TRIAL_S; lastShot = !!r.last; hs.mult = r.mult || 1; round.bestMult = r.bestMult || 1; round.bestShot = r.bestShot || null; }
  startHole(r.level);
  if (r.balls && r.balls.length === table.balls.length) {
    r.balls.forEach(([x, y, p], k) => Object.assign(table.balls[k], { x, y, potted: !!p }));
    if (r.cue) { table.cue.x = r.cue[0]; table.cue.y = r.cue[1]; }
    strokes = r.strokes || 0; holeBonus = r.bonus || 0; goldUsed = !!r.gold;
    if (round.trick && r.hole) thole = { pts: r.hole.pts || 0, tricks: r.hole.tricks || [], missed: !!r.hole.missed };
    if (round.trick && Array.isArray(r.tg)) r.tg.forEach((v, k) => { if (targets[k]) targets[k].hit = !!v; });
    lineUp();
    saveRun();   // startHole saved a fresh layout; put the real one back so a second reload can't reset the balls
  }
  banner = { title: `${round.trick ? 'Table' : 'Hole'} ${r.level + 1}`, sub: `Carrying on · ${table.remaining()} ball${table.remaining() === 1 ? '' : 's'} left · ${toPar(parTotal())}`, life: 1.8, max: 1.8 };
  if (round.trick) banner.sub = `Carrying on · ${table.remaining()} ball${table.remaining() === 1 ? '' : 's'} left · ${fmtPts(hs.points)} pts`;
  renderCard9(); updateUI();
  return true;
}

// The drop-off funnel: one anonymous signal per step, at most once per device per day, ranked rounds on
// the live site only (open → first shot → cleared hole 1 → reached hole 3 → finished).
// ?me=1 marks this browser as the developer's (?me=0 undoes it): no funnel events or results from it
const meParam = new URLSearchParams(location.search).get('me');
if (meParam === '1') ls('dailybreak:me', '1');
if (meParam === '0') { try { localStorage.removeItem('dailybreak:me'); } catch {} }
const isMe = () => ls('dailybreak:me') === '1';
function track(step, extra) {
  if (location.hostname !== 'dailybreak.app' || isMe() || !round?.ranked || !isDailySeed(round.seed) || round.done && step !== 'finish') return;
  const key = `dailybreak:ev:${round.seed}:${step}`;
  if (ls(key)) return;
  ls(key, '1');
  const body = JSON.stringify({ day: round.seed, step, ...extra });
  try { if (navigator.sendBeacon?.('/api/event', new Blob([body], { type: 'application/json' }))) return; } catch {}
  fetch('/api/event', { method: 'POST', headers: { 'content-type': 'application/json' }, body, keepalive: true }).catch(() => {});
}
// Practice runs of the timed game (23 Nov: to know how many are played): 'pstart' at a run's first shot and 'pfinish'
// with its points, once each a run, anonymous, from the live site only (not ?trick test runs or local files).
function trackPractice(step, extra) {
  if (location.hostname !== 'dailybreak.app' || isMe() || trickFlag || !round?.trick || round.ranked || round['sent_' + step]) return;
  round['sent_' + step] = true;
  const body = JSON.stringify({ day: todayKey(), step, ...extra });
  try { if (navigator.sendBeacon?.('/api/event', new Blob([body], { type: 'application/json' }))) return; } catch {}
  fetch('/api/event', { method: 'POST', headers: { 'content-type': 'application/json' }, body, keepalive: true }).catch(() => {});
}
// One anonymous result per ranked day (day, score, strokes, points; no IDs), from the live site only, so local
// tests and previews don't count.
function sendResult() {
  if (location.hostname !== 'dailybreak.app' || !isDailySeed(round.seed)) return;
  if (isMe()) { loadRank(); return; }
  const body = round.trick ? JSON.stringify({ day: round.seed, mode: 'trial', points: Math.round(round.points || 0), tables: tablesCleared(round) })
    : JSON.stringify({ day: round.seed, mode: 'par', score: parTotal(), strokes: round.cards.reduce((a, c) => a + c.strokes, 0), points: Math.round(round.points || 0) });
  const r = round;
  fetch('/api/result', { method: 'POST', headers: { 'content-type': 'application/json' }, body, keepalive: true })
    .then(res => res.ok ? res.json() : null).then(t => { if (t && round === r) { r.tally = t; fillRank(); } }).catch(() => {});
}
// "Better than X% of today's players", from the server's count of players at each score today.
const TRICK_BUCKET = 100;   // keep in step with src/worker.js
const tallyOn = () => location.hostname === 'dailybreak.app' && round.ranked && isDailySeed(round.seed);
function fillRank() {
  const el = $('rank'), t = round.tally;
  if (!el || !t || !t.players || !t.scores) return;
  // par: lower is better. Trick scoring: higher is better, counted in buckets of TRICK_BUCKET points (the worker's).
  const others = t.players - 1, me = round.trick ? Math.floor((round.points || 0) / TRICK_BUCKET) * TRICK_BUCKET : parTotal();
  const worse = Object.entries(t.scores).reduce((a, [sc, n]) => a + ((round.trick ? +sc < me : +sc > me) ? n : 0), 0), same = (t.scores[me] || 0) - 1;
  if (round.trick) {   // the rank line, with the player count, and the share text picks it up too
    const line = trickRankLine(round), cb = document.querySelector('#card [data-copy]');
    if (cb) cb.disabled = false;   // (Copy result was waiting for this)
    if (line) { el.innerHTML = `<b>${line}</b>`; el.hidden = false; }
    if ($('share')) $('share').textContent = shareText();
    prepShareCard();   // (the image card shows the rank too)
    return;
  }
  const line = others <= 0 ? "You're the first to finish today's round" : worse === others ? (same > 0 ? 'Joint best today so far' : 'Best round today so far') : `Better than ${Math.round(100 * worse / others)}% of today's players`;
  el.innerHTML = `<b>${line}</b>`; el.hidden = false;   // no player count shown (Tim, 11 Nov)
}
// a practice run of the timed game: today's ranked tally, to say where it would have come
function loadPracticeRank() {
  if (location.hostname !== 'dailybreak.app' || !round.trick || round.ranked || round.tally) return;
  const r = round;
  fetch('/api/day?day=' + todayKey() + '&mode=trial').then(res => res.ok ? res.json() : null).then(t => { if (t && round === r) { r.tally = t; fillRank(); } }).catch(() => {});
}
// Copy result waits for the rank (so the copied text has it), up to 3 s, then works without it
function holdCopyForRank() {
  const b = document.querySelector('#card [data-copy]');
  if (!b || round.tally || location.hostname !== 'dailybreak.app') return;
  b.disabled = true;
  setTimeout(() => { b.disabled = false; }, 3000);
}
function loadRank() {
  if (!tallyOn()) return;
  if (round.tally) return fillRank();
  const r = round;
  fetch('/api/day?day=' + r.seed + '&mode=' + (r.trick ? 'trial' : 'par')).then(res => res.ok ? res.json() : null).then(t => { if (t && round === r) { r.tally = t; fillRank(); } }).catch(() => {});
}
function confettiBurst(n) {
  const cols = ['#c4472f', '#e2b13c', '#3d8758', '#3b5ea6', '#f4efe2', '#dc7a30'];
  for (let i = 0; i < n; i++) fx.confetti.push({ x: Math.random() * W, y: -30 - Math.random() * H * 0.4, vx: (Math.random() - 0.5) * 40, vy: 110 + Math.random() * 90, rot: Math.random() * TAU, vr: (Math.random() - 0.5) * 8, w: 6 + Math.random() * 6, h: 4 + Math.random() * 4, c: cols[i % cols.length], life: 5 });
}

