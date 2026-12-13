// Design-system figure components: canvas scenes that play while on screen. Post data lives in assets/js/figures/*.js.
window.hwa = window.hwa || {};

hwa.reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
// Playback rate for every figure; below 1 slows all animations so readers can follow each step.
hwa.speed = 0.6;
hwa.smooth = (t) => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };
// n phases of sec seconds, each followed by hold seconds frozen on its last frame. k is 0..1 within the phase.
hwa.loop = (time, sec, hold = 0, n = 1) => {
  const len = sec + hold, at = time % (len * n), i = Math.floor(at / len), t = Math.min(at - i * len, sec);
  return { i, t, k: t / sec };
};
// n steps revealed one every step seconds, then a hold with all shown. k(i) eases step i in.
hwa.steps = (time, n, step, hold) => {
  const run = n * step, t = time % (run + hold), pos = Math.min(t / step, n), done = t >= run;
  return { run, done, active: done ? -1 : Math.floor(pos), k: (i) => (done ? 1 : hwa.smooth((pos - i) / 0.35)) };
};

const FONT = 'Inter, "Noto Sans KR", system-ui, sans-serif';
// Flat palette: grey base, one strong colour per meaning (blue main, purple secondary, green ok, orange wait, red limit).
hwa.ui = {
  text: '#495057', strong: '#343a40', muted: '#868e96', grid: '#dee2e6', plot: '#f8f9fa', cell: '#f1f3f5', now: '#adb5bd',
  blue: '#228be6', purple: '#7950f2', red: '#fa5252', slate: '#868e96', green: '#40c057', orange: '#fd7e14',
  accent: '#1c7ed6', accentSoft: '#e7f5ff', accentLine: '#74c0fc',
  tones: { ok: ['#ebfbee', '#2f9e44'], warn: ['#fff4e6', '#e8590c'], bad: ['#fff5f5', '#e03131'], info: ['#e7f5ff', '#1971c2'] },
  font: (size, weight = 400) => `${weight} ${size}px ${FONT}`,
};

// rAF loop that runs while the figure is on screen; a click pauses or resumes it.
hwa.player = (root, frame) => {
  let raf = 0, last = 0, wanted = !hwa.reduced, visible = false;
  const tick = (now) => {
    frame(Math.max(0, Math.min(now - last, 100)) / 1000);
    last = now;
    raf = requestAnimationFrame(tick);
  };
  const sync = () => {
    const run = wanted && visible;
    root.classList.toggle('is-paused', !wanted);
    if (run && !raf) { last = performance.now(); raf = requestAnimationFrame(tick); }
    if (!run && raf) { cancelAnimationFrame(raf); raf = 0; }
  };
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; sync(); }, { threshold: 0.25 }).observe(root);
  root.addEventListener('click', () => { wanted = !wanted; sync(); });
  sync();
  return { play: () => { wanted = true; sync(); } };
};

// Scenes of equal length for figures built on hwa.loop(time, sec, hold, n).
// Steps of one sequence built on hwa.steps(time, n, step, hold): one button per step.
hwa.stepScenes = (n, step, hold) => ({ n, at: (i) => i * step, of: (t) => Math.min(n - 1, Math.floor((t % (n * step + hold)) / step)) });
hwa.loopScenes = (sec, hold, n) => ({ n, at: (i) => i * (sec + hold), of: (t) => Math.floor((t % ((sec + hold) * n)) / (sec + hold)) });

// A canvas scene sized to its container. frame(ctx, w, h, t, say, ui) draws one frame at time t (seconds).
// scenes = { n, at(i) -> start time, of(t) -> index } adds numbered buttons that show and jump to each scene.
// The figcaption moves inside the card as its one-line note; notes[i] replaces it per scene.
// demo = { modes: [labels], sec, hold } plays each mode in turn like a scene; buttons show the mode names.
// fixed = true draws one still picture: no playback, no click to pause. height may be a function of the width.
// ui = { mode, runAt } reaches frame: the mode on screen and when its run started.
hwa.scene = (root, opts) => {
  const { height, frame, still = 0, notes, demo, fixed } = opts;
  let { scenes } = opts;
  root.insertAdjacentHTML('afterbegin', `<div class="cv-box${fixed ? ' cv-fixed' : '" title="클릭하면 멈추거나 다시 재생한다'}"><canvas role="img"></canvas></div>`);
  const box = root.querySelector('.cv-box'), canvas = box.querySelector('canvas'), ctx = canvas.getContext('2d');
  let w = 0, H = 0, t = hwa.reduced ? still : 0, label = '', ctl, shown = -1, noted = -1;
  const say = (text) => { if (text !== label) { label = text; canvas.setAttribute('aria-label', text); } };
  const ui = { mode: 0, runAt: null };
  const len = demo ? (demo.sec ?? 8) + (demo.hold ?? 2) : 0;
  if (demo) scenes = hwa.loopScenes(len, 0, demo.modes.length);
  // data-scene="k" on the figure shows scene (or demo mode) k alone, on repeat, with no buttons.
  // A multi-scene figure is split into one <figure> per scene, each followed by its own paragraph.
  const only = scenes && root.dataset.scene ? Math.min(scenes.n, Number(root.dataset.scene)) - 1 : null;
  let start = 0, span = 0;
  if (only !== null) {
    start = scenes.at(only);
    let end = start + 0.05;
    while (end < start + 300 && scenes.of(end) === only) end += 0.05;
    span = end - start;
    if (hwa.reduced) t = Math.max(0, Math.min(span - 0.05, still - start > 0 && still - start < span ? still - start : span * 0.9));
  }
  const cap = root.querySelector('figcaption');
  if (cap) { cap.classList.add('cv-note'); box.append(cap); }
  const nav = scenes && scenes.n > 1 && only === null ? document.createElement('div') : null;
  if (nav) {
    nav.className = 'cv-scenes';
    nav.setAttribute('aria-label', '장면');
    for (let i = 0; i < scenes.n; i++) {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = demo ? demo.modes[i] : i + 1;
      if (demo) b.className = 'cv-tab';
      b.setAttribute('aria-label', demo ? demo.modes[i] : `장면 ${i + 1} / ${scenes.n}`);
      b.addEventListener('click', (e) => { e.stopPropagation(); t = scenes.at(i) + 0.001; render(); ctl.play(); });
      nav.append(b);
    }
    box.append(nav);
  }
  const render = () => {
    ctx.clearRect(0, 0, w, H);
    // A split scene plays once, holds its last frame for 1.6s, then repeats; short step scenes stay readable.
    const tt = only !== null ? start + Math.min(t % (span + 1.6), span - 0.01) : t;
    if (demo) { ui.mode = scenes.of(tt); ui.runAt = tt - (tt % len); }
    frame(ctx, w, H, tt, say, ui);
    const cur = nav ? scenes.of(tt) : -1;
    if (nav && cur !== shown) { shown = cur; nav.querySelectorAll('button').forEach((b, i) => b.setAttribute('aria-current', i === cur)); }
    if (only !== null) {
      // A split figure keeps the caption written in the post; the scene's note fills it only when it is empty.
      if (cap && notes && !cap.textContent.trim() && noted !== only) { noted = only; cap.textContent = notes[only] ?? notes[0]; }
      return;
    }
    const ni = Math.max(0, cur);
    if (cap && notes && ni !== noted) { noted = ni; cap.textContent = notes[ni] ?? notes[0]; }
  };
  const fit = () => {
    const dpr = window.devicePixelRatio || 1;
    w = canvas.clientWidth;
    H = typeof height === 'function' ? height(w) : height;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(H * dpr);
    canvas.style.height = `${H}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    render();
  };
  new ResizeObserver(fit).observe(box);
  if (!fixed) ctl = hwa.player(box, (dt) => { t += dt * hwa.speed; render(); });
  fit();
  if (root.dataset.figure && !root.hwaV) versions(root, opts);
};

// Every figure can have up to four versions: v1 is the hwa.scene call itself, v2..v4 come from
// hwa.variant(key, n, opts), and hwa.defaults[key] names the version the post shows. On the local server
// (<html data-review>) v1..v4 buttons sit under each figure; a click shows that version and remembers it
// in localStorage so the picks can be copied in one go.
hwa.review = document.documentElement.hasAttribute('data-review');
hwa.variants = {};
hwa.defaults = {};
hwa.variant = (id, n, opts) => { (hwa.variants[id] ||= {})[n] = opts; };
const PICKS = 'hwa-picks';
const picks = () => { try { return JSON.parse(localStorage.getItem(PICKS)) || {}; } catch (e) { return {}; } };
const versions = (root, v1) => {
  // A figure split by data-scene gets its own versions per scene: key "container-ns#2".
  // Figures sharing an id (data-scene, data-path) get their own pick: "cpu-node-arch#net". Versions may be registered under the bare id.
  const sub = root.dataset.scene || root.dataset.path, id = root.dataset.figure + (sub ? `#${sub}` : '');
  // The home hero shows only the chosen default version: no review bar, no local picks.
  const review = hwa.review && !root.classList.contains('hero-fig'), bar = review ? document.createElement('div') : null;
  root.hwaV = true;
  const of = (n) => (n === 1 ? v1 : (hwa.variants[id] || hwa.variants[root.dataset.figure])?.[n]);
  const mark = (n) => bar?.querySelectorAll('button').forEach((b, i) => b.setAttribute('aria-current', i + 1 === n));
  const show = (n) => {
    const o = of(n), box = root.querySelector('.cv-box');
    if (!o || !box) return;
    const cap = box.querySelector('figcaption'), label = box.querySelector('canvas').getAttribute('aria-label');
    if (cap) root.prepend(cap);
    box.remove();
    hwa.scene(root, o);
    // A version that does not call say keeps the screen-reader text of the one it replaced.
    const canvas = root.querySelector('canvas');
    if (label && !canvas.getAttribute('aria-label')) canvas.setAttribute('aria-label', label);
    mark(n);
  };
  if (bar) {
    bar.className = 'cv-scenes cv-versions';
    for (let n = 1; n <= 4; n++) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'cv-tab';
      b.textContent = `v${n}`;
      b.addEventListener('click', (e) => {
        e.stopPropagation();
        const p = picks();
        p[id] = n;
        localStorage.setItem(PICKS, JSON.stringify(p));
        show(n);
        hwa.syncPicks?.();
      });
      bar.append(b);
    }
    bar.insertAdjacentHTML('beforeend', `<span class="cv-id">${id}</span>`);
    root.append(bar);
  }
  document.addEventListener('DOMContentLoaded', () => {
    bar?.querySelectorAll('button').forEach((b, i) => { b.disabled = !of(i + 1); });
    const n = [review && picks()[id], hwa.defaults[id], 1].find((k) => k && of(k));
    if (n > 1) show(n); else mark(1);
  });
};
if (hwa.review) document.addEventListener('DOMContentLoaded', () => {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'cv-picks';
  hwa.syncPicks = () => { btn.textContent = `선택 복사 (${Object.keys(picks()).length})`; };
  btn.addEventListener('click', async () => {
    const text = Object.entries(picks()).map(([id, n]) => `${id}: v${n}`).join('\n');
    try { await navigator.clipboard.writeText(text); btn.textContent = '복사됨'; } catch (e) { btn.textContent = '복사 실패'; }
    setTimeout(hwa.syncPicks, 1500);
  });
  hwa.syncPicks();
  document.body.append(btn);
});

// Drawing helpers shared by every scene.
const cv = hwa.cv = {};
cv.text = (ctx, s, x, y, { size = 11, weight = 400, color = hwa.ui.muted, align = 'left', base = 'alphabetic' } = {}) => {
  ctx.font = hwa.ui.font(size, weight);
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = base;
  ctx.fillText(s, x, y);
};
cv.wrap = (ctx, s, cx, y, maxW, opts = {}) => {
  ctx.font = hwa.ui.font(opts.size || 12, opts.weight || 500);
  const lines = [];
  let line = '';
  s.split(' ').forEach((word) => {
    const next = line ? `${line} ${word}` : word;
    if (line && ctx.measureText(next).width > maxW) { lines.push(line); line = word; } else line = next;
  });
  if (line) lines.push(line);
  lines.forEach((l, i) => cv.text(ctx, l, cx, y + i * 17, { size: 12, weight: 500, ...opts, align: 'center' }));
};
// Figure title at the top left: small bold dark text, the way a dashboard panel names itself.
cv.pill = (ctx, x, y, s) => cv.text(ctx, s, x, y + 11.5, { size: 11, weight: 700, color: hwa.ui.strong, base: 'middle' });
// Status chip: a small filled pill for a state ("이상 없음", "쓰로틀 발생").
cv.tag = (ctx, x, y, s, tone = 'info') => {
  const [bg, fg] = hwa.ui.tones[tone];
  ctx.font = hwa.ui.font(10, 700);
  const w = ctx.measureText(s).width + 16;
  ctx.beginPath();
  ctx.roundRect(x, y, w, 20, 10);
  ctx.fillStyle = bg;
  ctx.fill();
  cv.text(ctx, s, x + 8, y + 10.5, { size: 10, weight: 700, color: fg, base: 'middle' });
  return w;
};
cv.legend = (ctx, x, y, items) => {
  let cx = x;
  items.forEach(([s, fill]) => {
    ctx.fillStyle = fill;
    ctx.fillRect(cx, y - 4, 8, 8);
    cv.text(ctx, s, cx + 12, y, { size: 10, base: 'middle' });
    ctx.font = hwa.ui.font(10);
    cx += 24 + ctx.measureText(s).width;
  });
};
// Plot box with a title, grid lines at the ticks, and labels on the left. Returns the value-to-y mapping.
cv.panel = (ctx, x, y, w, h, { title, right, max, ticks }) => {
  if (title) cv.text(ctx, title, x, y - 7, { weight: 600, color: hwa.ui.text });
  if (right) cv.text(ctx, right, x + w, y - 7, { size: 10, align: 'right' });
  ctx.fillStyle = hwa.ui.plot;
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = hwa.ui.grid;
  ctx.lineWidth = 1;
  ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
  const Y = (v) => y + h - Math.max(0, Math.min(v, max)) / max * h;
  ticks.forEach(([v, label]) => {
    const yy = Math.round(Y(v)) + 0.5;
    if (v > 0 && v < max) { ctx.beginPath(); ctx.moveTo(x, yy); ctx.lineTo(x + w, yy); ctx.stroke(); }
    cv.text(ctx, label, x - 6, yy, { size: 10, align: 'right', base: 'middle' });
  });
  return Y;
};
cv.line = (ctx, pts, color, width = 2) => {
  if (pts.length < 2) return;
  ctx.beginPath();
  pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.stroke();
};
// Fills between a top polyline and either a bottom polyline or a flat baseline y.
cv.area = (ctx, top, bottom, fill) => {
  if (top.length < 2) return;
  ctx.beginPath();
  top.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  if (Array.isArray(bottom)) bottom.slice().reverse().forEach(([x, y]) => ctx.lineTo(x, y));
  else { ctx.lineTo(top[top.length - 1][0], bottom); ctx.lineTo(top[0][0], bottom); }
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
};
cv.dashed = (ctx, x0, y0, x1, y1, color = hwa.ui.now) => {
  ctx.save();
  ctx.setLineDash([3, 3]);
  ctx.strokeStyle = color;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.lineTo(x1, y1);
  ctx.stroke();
  ctx.restore();
};
cv.dot = (ctx, x, y, color, label, ly = y) => {
  ctx.beginPath();
  ctx.arc(x, y, 3.5, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.strokeStyle = '#fff';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  if (label) cv.text(ctx, label, x + 7, ly, { weight: 600, color, base: 'middle' });
};
const hatches = new Map();
cv.hatch = (ctx, color) => {
  if (!hatches.has(color)) {
    const c = document.createElement('canvas');
    c.width = c.height = 6;
    const g = c.getContext('2d');
    g.strokeStyle = color;
    g.lineWidth = 1.5;
    g.beginPath();
    g.moveTo(0, 6); g.lineTo(6, 0);
    g.moveTo(-1, 1); g.lineTo(1, -1);
    g.moveTo(5, 7); g.lineTo(7, 5);
    g.stroke();
    hatches.set(color, c);
  }
  return ctx.createPattern(hatches.get(color), 'repeat');
};

// Event marker: a dashed vertical line with a short label on top, for the moment something happens.
cv.event = (ctx, x, y0, y1, label, color = hwa.ui.red, align = 'center') => {
  cv.dashed(ctx, x, y0, x, y1, color);
  if (label) cv.text(ctx, label, align === 'left' ? x + 4 : x, y0 - 4, { size: 10, weight: 700, color, align });
};
// Verdict stamp: a large pill laid over the figure at the decisive moment, eased in by k.
cv.stamp = (ctx, cx, cy, s, tone = 'bad', k = 1) => {
  if (k <= 0) return;
  const [bg, fg] = hwa.ui.tones[tone];
  ctx.font = hwa.ui.font(12, 700);
  const w = ctx.measureText(s).width + 24;
  ctx.save();
  ctx.globalAlpha = Math.min(1, k);
  ctx.beginPath();
  ctx.roundRect(cx - w / 2, cy - 13, w, 26, 13);
  ctx.fillStyle = bg;
  ctx.fill();
  ctx.strokeStyle = fg;
  ctx.lineWidth = 1;
  ctx.stroke();
  cv.text(ctx, s, cx, cy + 0.5, { size: 12, weight: 700, color: fg, align: 'center', base: 'middle' });
  ctx.restore();
};

// Diagram components: boxes, value chips, cards, groups, arrows and step badges.
// Region or layer. on tints it as the current step.
cv.box = (ctx, x, y, w, h, { fill = '#fff', stroke = hwa.ui.grid, dash, on = false, r = 8 } = {}) => {
  ctx.beginPath();
  ctx.roundRect(x + 0.5, y + 0.5, w - 1, h - 1, r);
  ctx.fillStyle = on ? hwa.ui.accentSoft : fill;
  ctx.fill();
  ctx.setLineDash(dash || []);
  ctx.strokeStyle = on ? hwa.ui.accentLine : stroke;
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.setLineDash([]);
};
cv.chipW = (ctx, s) => { ctx.font = hwa.ui.font(11, 600); return ctx.measureText(s).width + 18; };
// Value chip right-aligned at rx, sliding in as k goes 0 to 1.
cv.chip = (ctx, s, rx, cy, tone = 'info', k = 1) => {
  if (k <= 0) return;
  const [bg, fg] = hwa.ui.tones[tone], cw = cv.chipW(ctx, s), x = rx - cw + (1 - k) * 12;
  ctx.globalAlpha = k;
  ctx.beginPath();
  ctx.roundRect(x, cy - 10, cw, 20, 6);
  ctx.fillStyle = bg;
  ctx.fill();
  cv.text(ctx, s, x + 9, cy + 0.5, { weight: 600, color: fg, base: 'middle' });
  ctx.globalAlpha = 1;
};
// Polyline cut at fraction k of its length.
cv.pathAt = (pts, k) => {
  const len = pts.slice(1).map((p, i) => Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1]));
  let left = len.reduce((a, b) => a + b, 0) * Math.max(0, Math.min(1, k));
  const out = [pts[0]];
  for (let i = 1; i < pts.length && left > 0; i++) {
    const f = len[i - 1] ? Math.min(1, left / len[i - 1]) : 1;
    out.push([pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * f, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * f]);
    left -= len[i - 1];
  }
  return out;
};
// Arrow drawn along pts up to fraction k, so it grows as k animates.
cv.arrow = (ctx, pts, k, color, { width = 1.5, dash } = {}) => {
  if (k <= 0) return;
  const p = cv.pathAt(pts, k), [a, b] = p.slice(-2), ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
  ctx.save();
  if (dash) ctx.setLineDash(dash);
  cv.line(ctx, p, color, width);
  ctx.restore();
  ctx.beginPath();
  ctx.moveTo(b[0], b[1]);
  [-0.45, 0.45].forEach((d) => ctx.lineTo(b[0] - 7 * Math.cos(ang + d), b[1] - 7 * Math.sin(ang + d)));
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
};
// Labelled node b = { x, y, w, h, t, s?, size? }. lit gives it an accent border.
cv.card = (ctx, b, { lit = false, dim = false, fill = '#fff', stroke = hwa.ui.grid, dash } = {}) => {
  ctx.beginPath();
  ctx.roundRect(b.x + 0.5, b.y + 0.5, b.w - 1, b.h - 1, 8);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.setLineDash(dash || []);
  ctx.strokeStyle = lit ? hwa.ui.accent : stroke;
  ctx.lineWidth = lit ? 2 : 1;
  ctx.stroke();
  ctx.setLineDash([]);
  const cy = b.y + b.h / 2;
  cv.text(ctx, b.t, b.x + b.w / 2, b.s ? cy - 7 : cy, { size: b.size || 12, weight: 600, color: dim ? hwa.ui.muted : hwa.ui.text, align: 'center', base: 'middle' });
  if (b.s) cv.text(ctx, b.s, b.x + b.w / 2, cy + 9, { size: 10, align: 'center', base: 'middle' });
};
// Gray container that holds cards, with its label at the top left.
cv.group = (ctx, x, y, w, h, label, ly = y + 16) => {
  cv.box(ctx, x, y, w, h, { fill: hwa.ui.plot, r: 10 });
  if (label) cv.text(ctx, label, x + 10, ly, { weight: 600 });
};
// Step number beside an arrow's midpoint, off the line so short arrows stay visible.
cv.badge = (ctx, pts, n, on, side, at = 0.5) => {
  const p = cv.pathAt(pts, at), [a, b] = p.slice(-2);
  side = side || (Math.abs(b[0] - a[0]) > Math.abs(b[1] - a[1]) ? 'up' : 'right');
  const x = b[0] + ({ left: -12, right: 12 }[side] || 0), y = b[1] + ({ up: -12, down: 12 }[side] || 0);
  ctx.beginPath();
  ctx.arc(x, y, 8, 0, Math.PI * 2);
  ctx.fillStyle = on ? hwa.ui.accent : '#fff';
  ctx.fill();
  ctx.strokeStyle = on ? hwa.ui.accent : '#cbd5e1';
  ctx.lineWidth = 1;
  ctx.stroke();
  cv.text(ctx, String(n), x, y + 0.5, { size: 10, weight: 700, color: on ? '#fff' : hwa.ui.muted, align: 'center', base: 'middle' });
};
