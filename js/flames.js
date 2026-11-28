// flames.js: the timed run's fire (28 Nov playtest: a higher multiplier should feel better to be on). The hotter the
// multiplier (multHeat: 0 at x1, 1 at x12, the same curve as the music and the meter), the more the Mult box and then
// the table burn:
//   x2   a small flicker of flame over the Mult box, a warm glow behind it
//   x3   proper flames on the box; the rails start to glow
//   x4+  flames rise off the rails, and the felt's edge warms
//   x6+  embers drift up over the felt
//   x10+ white-hot cores and blue tips on the box's flames
// A miss or a foul turns the flames still burning to smoke. Nothing flashes (23 Nov playtests): the fire grows, breathes
// and dies back smoothly. Drawn on its own canvas (#fx) over the table and under the info row, the tally and cards,
// and it never takes a touch. Only in the timed run; it sleeps (no drawing) while there's nothing to show.
// Uses: hs, round, phase, hole, view, cam, W, H, RAIL, multHeat, $ (all loaded before main.js starts the frame loop).

const FLAME = { cv: null, P: [], t: 0, last: 0, heat: 0, acc: 0, was: 1, idle: true };
const FLAME_MAX = 420;   // particles at once (phones got hot on 23 Nov: kept well under the prototype's 700)
const flameCalm = !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;   // then only the glows, no particles

// soft round blobs, drawn additively, from white-hot through amber and the trial's pink to a deep red
function flameSprite(r, g, b) {
  const s = document.createElement('canvas'); s.width = s.height = 48;
  const c = s.getContext('2d'), gr = c.createRadialGradient(24, 24, 0, 24, 24, 24);
  gr.addColorStop(0, `rgba(${r},${g},${b},1)`); gr.addColorStop(0.35, `rgba(${r},${g},${b},.55)`); gr.addColorStop(1, `rgba(${r},${g},${b},0)`);
  c.fillStyle = gr; c.fillRect(0, 0, 48, 48); return s;
}
const FLAME_RAMP = [flameSprite(255, 250, 225), flameSprite(255, 214, 110), flameSprite(255, 150, 60), flameSprite(255, 61, 139), flameSprite(150, 20, 70)];
const FLAME_BLUE = flameSprite(90, 160, 255), FLAME_SMOKE = flameSprite(90, 80, 120);

function flameCanvas() {
  if (FLAME.cv) return FLAME.cv;
  const cv = document.createElement('canvas');
  cv.id = 'fx';
  cv.setAttribute('aria-hidden', 'true');
  cv.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:2';
  document.body.appendChild(cv);
  return FLAME.cv = cv;
}

// the table's outer rail as a closed outline in screen px, through the camera (render.js draws the same way)
function flameOutline() {
  const cr = $('c').getBoundingClientRect(), s = view.s, k = cam.k;
  const S = s * k, OX = cr.left + view.ox + cam.x * s * (1 - k), OY = cr.top + view.oy + cam.y * s * (1 - k);
  const to = ([x, y]) => [OX + x * S, OY + y * S];
  let pts;
  const sh = hole?.shape;
  if (!sh) pts = [[-RAIL, -RAIL], [W + RAIL, -RAIL], [W + RAIL, H + RAIL], [-RAIL, H + RAIL]];
  else {
    // the shape's cushion line pushed out by the rail's width (render.js strokes it RAIL * 2 wide), each corner along
    // the average of its two cushions' outward normals
    const o = sh.outer, n = o.length, out = [];
    for (let i = 0; i < n; i++) {
      const g0 = sh.segs[(i + n - 1) % n], g1 = sh.segs[i];
      let nx = -(g0.nx + g1.nx), ny = -(g0.ny + g1.ny); const l = Math.hypot(nx, ny) || 1;
      out.push([o[i][0] + nx / l * RAIL, o[i][1] + ny / l * RAIL]);
    }
    pts = out;
  }
  return { pts: pts.map(to), felt: (sh ? sh.outer : [[0, 0], [W, 0], [W, H], [0, H]]).map(to), S, OX, OY, round: !sh };
}
// a random point on the outline, with its outward normal (by length, so long rails get more fire)
function railPoint(ol) {
  const p = ol.pts, n = p.length;
  if (!ol.len) { ol.lens = p.map((a, i) => Math.hypot(p[(i + 1) % n][0] - a[0], p[(i + 1) % n][1] - a[1])); ol.len = ol.lens.reduce((a, b) => a + b, 0); }
  let d = Math.random() * ol.len, i = 0;
  while (d > ol.lens[i] && i < n - 1) d -= ol.lens[i++];
  const [ax, ay] = p[i], [bx, by] = p[(i + 1) % n], L = ol.lens[i] || 1, ux = (bx - ax) / L, uy = (by - ay) / L;
  // outward: the side away from the outline's middle
  const cx = p.reduce((a, q) => a + q[0], 0) / n, cy = p.reduce((a, q) => a + q[1], 0) / n;
  let nx = uy, ny = -ux; const x = ax + ux * d, y = ay + uy * d;
  if ((x - cx) * nx + (y - cy) * ny < 0) { nx = -nx; ny = -ny; }
  return [x, y, nx, ny];
}

function flameEmit(x, y, vx, vy, life, size, kind) {
  if (FLAME.P.length < FLAME_MAX) FLAME.P.push({ x, y, vx, vy, life, max: life, size, kind, seed: Math.random() * 100 });
}

function flameFrame(now) {
  requestAnimationFrame(flameFrame);
  const dt = Math.min(0.05, ((now - FLAME.last) || 16) / 1000); FLAME.last = now; FLAME.t += dt;
  const on = !!round?.trick && !round.done && phase !== 'over' && !$('overlay').classList.contains('show');
  const mult = on ? (hs?.mult || 1) : 1, heat = on ? multHeat(mult) : 0;
  FLAME.heat += (heat - FLAME.heat) * Math.min(1, dt * 3);   // grows and dies back smoothly, never in a jump
  const hv = FLAME.heat, P = FLAME.P;
  // a drop (a miss halves it, a foul resets it): the fire gutters, its flames turn to smoke and drift off
  if (mult < FLAME.was - 0.05) for (const p of P) if (p.kind !== 2 && Math.random() < 0.6) { p.kind = 3; p.life = p.max = 0.8 + Math.random() * 0.6; p.vy = -20 - Math.random() * 20; p.vx *= 0.3; }
  FLAME.was = mult;
  if (hv < 0.12 && !P.length) {   // asleep: clear once, then draw nothing
    if (!FLAME.idle) { const c = flameCanvas(); c.getContext('2d').clearRect(0, 0, c.width, c.height); FLAME.idle = true; }
    return;
  }
  FLAME.idle = false;
  const cv = flameCanvas(), dpr = Math.min(1.5, window.devicePixelRatio || 1), cw = innerWidth, ch = innerHeight;
  if (cv.width !== Math.round(cw * dpr) || cv.height !== Math.round(ch * dpr)) { cv.width = Math.round(cw * dpr); cv.height = Math.round(ch * dpr); }
  const box = $('iLie').getBoundingClientRect(), ol = flameOutline(), t = FLAME.t;

  // --- new flames ---
  if (!flameCalm && on) {
    // over the Mult box from x2 (heat 0.28): mostly off its top edge, a few up its sides once it's properly alight
    const rate = hv < 0.22 ? 0 : 40 + (hv - 0.22) / 0.78 * 240;
    FLAME.acc += rate * dt;
    for (; FLAME.acc >= 1; FLAME.acc--) {
      const side = hv > 0.6 && Math.random() < 0.12, big = 0.7 + hv * 0.6;
      const x = side ? box.left + (Math.random() < 0.5 ? 2 : box.width - 2) : box.left + 8 + Math.random() * (box.width - 16);
      const y = side ? box.top + box.height * (0.15 + Math.random() * 0.35) : box.top + 2;
      flameEmit(x, y - 2, (Math.random() - 0.5) * 12, -(45 + Math.random() * 45) * big, 0.3 + Math.random() * 0.3 * big, (5 + Math.random() * 5) * big, 0);
    }
    // off the rails from about x3 (heat 0.45), thick by x12; they rise, as flames do
    if (hv > 0.45) {
      const k = (hv - 0.45) / 0.55, n = k * k * 240 * dt;
      for (let i = 0; i < n && Math.random() < n - i; i++) {
        const [x, y, nx, ny] = railPoint(ol), sp = 20 + Math.random() * 30 * (0.5 + k);
        flameEmit(x + nx * 3, y + ny * 3, nx * sp * 0.35 + (Math.random() - 0.5) * 8, ny * sp * 0.35 - (35 + Math.random() * 30) * (0.5 + k), 0.25 + Math.random() * 0.3 * (0.4 + k), (3.5 + Math.random() * 4) * (0.6 + k * 0.6), 1);
      }
    }
    // embers drifting up over the felt from about x6 (heat 0.72)
    if (hv > 0.72 && Math.random() < dt * (hv - 0.72) * 25) {
      for (let tries = 0; tries < 4; tries++) {
        const x = Math.random() * W, y = H * (0.2 + Math.random() * 0.8);
        if (hole?.shape && !hole.shape.inFelt(x, y)) continue;
        flameEmit(ol.OX + x * ol.S, ol.OY + y * ol.S, (Math.random() - 0.5) * 8, -12 - Math.random() * 18, 2 + Math.random() * 1.5, 0.9 + Math.random() * 0.8, 2);
        break;
      }
    }
  }

  // --- move ---
  for (let i = P.length - 1; i >= 0; i--) {
    const p = P[i];
    if ((p.life -= dt) <= 0) { P[i] = P[P.length - 1]; P.pop(); continue; }
    p.x += (p.vx + Math.sin(t * 9 + p.seed) * (p.kind === 2 ? 4 : 9)) * dt; p.y += p.vy * dt;
    if (p.kind !== 2) p.vy -= 30 * dt;   // flames speed up as they rise
  }

  // --- draw ---
  const c = cv.getContext('2d');
  c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, cw, ch);
  c.save(); c.globalCompositeOperation = 'lighter';
  const path = pts => { c.beginPath(); pts.forEach(([x, y], i) => i ? c.lineTo(x, y) : c.moveTo(x, y)); c.closePath(); };
  // the rails glow from about x2.7 (heat 0.4), breathing slowly
  if (hv > 0.4) {
    const a = Math.min(1, (hv - 0.4) / 0.6) * (0.75 + 0.25 * Math.sin(t * 2.2));
    c.shadowColor = `rgba(255,${Math.round(120 - 60 * hv)},80,${a})`; c.shadowBlur = 14 + 30 * hv;
    c.strokeStyle = `rgba(255,${Math.round(170 - 80 * hv)},90,${a * 0.6})`; c.lineWidth = 3 + 3 * hv; c.lineJoin = 'round';
    if (ol.round) { const [[x0, y0], , [x1, y1]] = ol.pts; c.beginPath(); c.roundRect(x0, y0, x1 - x0, y1 - y0, 26 * ol.S); } else path(ol.pts);
    c.stroke(); c.stroke();
    c.shadowBlur = 0;
    // the felt's edge warms, as if lit by the fire round it (a soft band just inside the cushions)
    c.save(); path(ol.felt); c.clip();
    c.strokeStyle = `rgba(255,110,60,${a * 0.1})`;
    for (const w of [70, 46, 26]) { c.lineWidth = w * ol.S * (0.6 + hv * 0.6); path(ol.felt); c.stroke(); }
    c.restore();
  }
  // a warm glow behind the Mult box from x2
  if (hv > 0.22) {
    const a = Math.min(1, (hv - 0.22) / 0.78) * (0.8 + 0.2 * Math.sin(t * 3)), cx = box.left + box.width / 2, cy = box.top + box.height * 0.45, r = box.width * (0.6 + hv * 0.5);
    const g = c.createRadialGradient(cx, cy, 0, cx, cy, r);
    g.addColorStop(0, `rgba(255,150,70,${0.35 * a})`); g.addColorStop(1, 'rgba(255,61,139,0)');
    c.fillStyle = g; c.fillRect(cx - r, cy - r, r * 2, r * 2);
  }
  const start = hv > 0.95 ? 0.9 : hv > 0.72 ? 1.2 : 1.5;   // hotter fires start whiter
  for (const p of P) {
    const k = 1 - p.life / p.max;
    if (p.kind === 3) { c.globalCompositeOperation = 'source-over'; c.globalAlpha = (1 - k) * 0.35; const s = p.size * (1 + k * 2); c.drawImage(FLAME_SMOKE, p.x - s, p.y - s, s * 2, s * 2); c.globalCompositeOperation = 'lighter'; continue; }
    if (p.kind === 2) { c.globalAlpha = Math.sin(k * Math.PI) * 0.9; const s = p.size * 2; c.drawImage(FLAME_RAMP[2], p.x - s, p.y - s, s * 2, s * 2); continue; }
    const idx = Math.min(FLAME_RAMP.length - 1, Math.floor(start + k * (FLAME_RAMP.length - start))), s = p.size * (1 - k * 0.6);
    c.globalAlpha = (1 - k) * (0.5 + 0.3 * hv);
    // tall soft tongues, pointing the way the flame travels
    c.save(); c.translate(p.x, p.y); c.rotate(Math.atan2(p.vy, p.vx) + Math.PI / 2); c.drawImage(FLAME_RAMP[idx], -s * 0.7, -s * 1.6, s * 1.4, s * 3); c.restore();
    if (hv > 0.95 && k < 0.25 && p.kind === 0) { c.globalAlpha = 0.5 * (1 - k * 4); c.drawImage(FLAME_BLUE, p.x - s * 0.6, p.y - s * 0.2, s * 1.2, s * 1.2); }
  }
  c.restore();
}
requestAnimationFrame(flameFrame);
