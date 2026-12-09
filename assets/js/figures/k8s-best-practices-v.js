// Versions v2..v4 of the K8S post figures (v1 is k8s-best-practices.js). v2 real output (kubectl, events, logs),
// v3 flow (sequence, node graph), v4 one metric. Keys are the figure id, plus #scene for split figures.
(() => {
  const U = hwa.ui, C = hwa.cv;
  const clip = (t, a, b) => Math.max(0, Math.min(1, (t - a) / (b - a)));
  const lerp = (a, b, k) => a + (b - a) * k;
  const play = (time, T, sec, hold = 2.6) => Math.min((time % (sec + hold)) / sec, 1) * T;
  const vary = (id, n, o) => hwa.variant(id, n, o);
  // Terminal versions play 1.3 times faster than the shared pace.
  const fast = (id, n, o) => vary(id, n, { ...o, still: o.still / 1.3, frame: (ctx, w, h, t, say) => o.frame(ctx, w, h, t * 1.3, say) });
  const ID = (s, n) => `k8s-best-practices-${s}${n ? `#${n}` : ''}`;
  const RED = U.tones.bad[1], INK = '#495057', HATCH = '#ffc9c9';
  const SOFT = { [U.blue]: '#e7f5ff', [U.purple]: '#f3f0ff', [INK]: '#f1f3f5', [U.orange]: '#fff4e6', [RED]: '#fff5f5' };
  const MONO = (size = 12, weight = 500) => `${weight} ${size}px "JetBrains Mono", ui-monospace, Menlo, monospace`;
  const mtext = (ctx, s, x, y, col, { size = 12, weight = 500, align = 'left' } = {}) => {
    ctx.font = MONO(size, weight); ctx.fillStyle = col; ctx.textAlign = align; ctx.textBaseline = 'middle'; ctx.fillText(s, x, y);
  };
  const tw = (ctx, s, size, weight = 700) => { ctx.font = U.font(size, weight); return ctx.measureText(s).width; };
  const hatchIn = (ctx, x, y, w, h, r = 6) => {
    ctx.save(); ctx.beginPath(); ctx.roundRect(x + 1, y + 1, w - 2, h - 2, r); ctx.clip();
    ctx.fillStyle = C.hatch(ctx, HATCH); ctx.fillRect(x, y, w, h); ctx.restore();
  };

  // ---------- v2 parts: a light terminal window and its log lines ----------
  const term = (ctx, x, y, w, h, title) => {
    C.box(ctx, x, y, w, h, { r: 8 });
    ctx.fillStyle = U.plot; ctx.fillRect(x + 1, y + 1, w - 2, 22);
    C.line(ctx, [[x, y + 23.5], [x + w, y + 23.5]], U.grid, 1);
    [0, 1, 2].forEach((i) => { ctx.beginPath(); ctx.arc(x + 13 + i * 11, y + 12, 3.2, 0, Math.PI * 2); ctx.fillStyle = '#ced4da'; ctx.fill(); });
    if (title) mtext(ctx, title, x + 48, y + 12.5, U.muted, { size: 11, weight: 600 });
  };
  // rows: { at, text, col, wait?, end?, hi?, right?, then: [t, text, col] }. A wait row grows a hatched bar until end;
  // then rewrites the row in place at time t (a watch table updating).
  const logRows = (ctx, x, y, w, p, rows, lh = 19) => {
    let i = 0;
    rows.forEach((r0) => {
      if (p < r0.at) return;
      const r = r0.then && p >= r0.then[0] ? { ...r0, text: r0.then[1], col: r0.then[2], hi: r0.then[2] === RED ? RED : r0.hi } : r0;
      const yy = y + i * lh + lh / 2;
      i++;
      ctx.globalAlpha = clip(p, r.at, r.at + 0.25);
      if (r.hi) { ctx.fillStyle = SOFT[r.hi]; ctx.fillRect(x - 6, yy - lh / 2 + 1, w + 12, lh - 2); }
      if (r.wait) {
        mtext(ctx, r.text, x, yy, U.orange, { weight: 700 });
        ctx.font = MONO(12, 700);
        const x0 = x + ctx.measureText(r.text).width + 8, full = Math.min(90, w - (x0 - x) - 4), ww = full * clip(p, r.at, r.end);
        if (ww > 1) { ctx.fillStyle = C.hatch(ctx, U.orange); ctx.fillRect(x0, yy - 5, ww, 10); ctx.strokeStyle = U.orange; ctx.lineWidth = 1; ctx.strokeRect(x0 + 0.5, yy - 4.5, ww - 1, 9); }
      } else {
        mtext(ctx, r.text, x, yy, r.col || INK, { weight: 700 });
        if (r.right) mtext(ctx, r.right, x + w, yy, U.muted, { size: 11, align: 'right' });
      }
      ctx.globalAlpha = 1;
    });
  };
  const counter = (ctx, x, y, label, n, col) => {
    ctx.font = U.font(11, 700);
    const s = `${label} ${n}`, cw = ctx.measureText(s).width + 16;
    ctx.beginPath(); ctx.roundRect(x - cw, y - 9, cw, 18, 9); ctx.fillStyle = SOFT[col] || '#fff'; ctx.fill();
    C.text(ctx, s, x - cw / 2, y + 0.5, { size: 11, weight: 700, color: col, align: 'center', base: 'middle' });
  };
  const termFig = (key, { title, T, height, rows, badge, lh = 19, sec = T }) => fast(key, 2, {
    height, still: sec,
    frame: (ctx, w, h, time) => {
      const p = play(time, T, sec);
      term(ctx, 0, 0, w, h - 2, title);
      logRows(ctx, 14, 32, w - 28, p, rows, lh);
      if (badge) counter(ctx, w - 8, 12, ...badge(p));
    },
  });

  // ---------- v3 parts: sequence diagram and flow nodes ----------
  const chip = (ctx, s, x, y, col, { align = 'left', bad = false, k = 1 } = {}) => {
    const cw = tw(ctx, s, 11) + 14, x0 = align === 'right' ? x - cw : align === 'center' ? x - cw / 2 : x;
    ctx.globalAlpha = k;
    ctx.beginPath(); ctx.roundRect(x0 + 0.5, y - 10.5, cw - 1, 21, 6);
    ctx.fillStyle = SOFT[col] || '#fff'; ctx.fill(); ctx.strokeStyle = col; ctx.lineWidth = bad ? 2 : 1; ctx.stroke();
    C.text(ctx, s, x0 + cw / 2, y + 0.5, { size: 11, weight: 700, color: col, align: 'center', base: 'middle' });
    ctx.globalAlpha = 1;
    return cw;
  };
  const padText = (ctx, s, x, y, col, size = 11) => {
    const lw = tw(ctx, s, size);
    ctx.fillStyle = 'rgba(255,255,255,0.94)'; ctx.fillRect(x - lw / 2 - 3, y - size - 1, lw + 6, size + 4);
    C.text(ctx, s, x, y, { size, weight: 700, color: col, align: 'center' });
  };
  // items: ['m', t, from, to, text, colour, dashed], ['a', t0, t1, col, colour, bad] (activation bar),
  // ['n', t, col, text, colour, side] (chip beside a lifeline), ['b', t0, t1, text, colour] (bracket in the left margin).
  const seqFig = (key, { cols, T, items, sc, L = 0, y0 = 52, sec = T }) => vary(key, 3, {
    height: Math.ceil(y0 + T * sc + 8), still: sec,
    frame: (ctx, w, h, time) => {
      const p = play(time, T, sec), Y = (t) => y0 + t * sc, n = cols.length, cw = (w - L) / n, X = (c) => L + cw * (c + 0.5), bw = Math.min(cw - 8, 130);
      cols.forEach((s, c) => {
        C.line(ctx, [[X(c), 30], [X(c), h - 4]], '#dee2e6', 1);
        C.card(ctx, { x: X(c) - bw / 2, y: 2, w: bw, h: 28, t: s, size: 11 });
      });
      items.filter((it) => it[0] === 'a').forEach(([, t0, t1, c, col, bad]) => {
        const e = Math.min(t1, p);
        if (e <= t0) return;
        const y = Y(t0), hh = Y(e) - y;
        ctx.fillStyle = bad ? SOFT[RED] : SOFT[col] || '#fff'; ctx.fillRect(X(c) - 6, y, 12, hh);
        if (bad) { ctx.fillStyle = C.hatch(ctx, HATCH); ctx.fillRect(X(c) - 6, y, 12, hh); }
        ctx.strokeStyle = bad ? RED : col; ctx.lineWidth = 1; ctx.strokeRect(X(c) - 5.5, y + 0.5, 11, hh - 1);
      });
      items.filter((it) => it[0] === 'b').forEach(([, t0, t1, s, col]) => {
        const k = clip(p, t0, t1);
        if (k <= 0) return;
        const xb = L - 6, ya = Y(t0), yb = lerp(ya, Y(t1), k);
        C.line(ctx, [[xb + 4, ya], [xb, ya], [xb, yb], [xb + 4, yb]], col, 1.6);
        if (k >= 1) C.text(ctx, s, xb - 4, (ya + yb) / 2, { size: 11, weight: 700, color: col, align: 'right', base: 'middle' });
      });
      items.filter((it) => it[0] === 'm').forEach(([, t, a, b, s, col, dash]) => {
        const k = clip(p, t - 0.3, t);
        if (k <= 0) return;
        const dir = b > a ? 1 : -1, x0 = X(a) + 7 * dir, x1 = X(b) - 7 * dir;
        C.arrow(ctx, [[x0, Y(t)], [x1, Y(t)]], k, col, { width: 1.6, dash: dash ? [4, 3] : null });
        if (k > 0.5) { ctx.globalAlpha = clip(k, 0.5, 1); padText(ctx, s, (x0 + x1) / 2, Y(t) - 5, col); ctx.globalAlpha = 1; }
      });
      items.filter((it) => it[0] === 'n').forEach(([, t, c, s, col, side = 'right']) => {
        if (p >= t) chip(ctx, s, X(c) + (side === 'right' ? 10 : -10), Y(t), col, { align: side === 'right' ? 'left' : 'right', k: clip(p, t, t + 0.25), bad: col === RED });
      });
    },
  });
  // Flow node: name on the left, a short value on the right. st: 'on', 'new' (starting), 'bad', 'off' (gone).
  const ST = { on: ['#fff', U.grid, U.strong], lit: ['#fff', U.accent, U.strong], new: [SOFT[U.orange], U.orange, U.orange], bad: [SOFT[RED], RED, RED], off: ['#fff', U.grid, U.muted] };
  const node = (ctx, x, y, w, h, t, s, { st = 'on', sCol = U.muted, k = 1 } = {}) => {
    const [fill, stroke, col] = ST[st];
    ctx.globalAlpha = k;
    C.box(ctx, x, y, w, h, { fill, stroke, dash: st === 'off' ? [4, 3] : null, r: 7 });
    if (st === 'lit') { ctx.beginPath(); ctx.roundRect(x + 1, y + 1, w - 2, h - 2, 7); ctx.strokeStyle = U.accent; ctx.lineWidth = 2; ctx.stroke(); }
    if (st === 'bad') hatchIn(ctx, x, y, w, h);
    // An explicit '' centres a lone name; null keeps it on the left beside a value that may come later.
    C.text(ctx, t, s === '' ? x + w / 2 : x + 10, y + h / 2 + 0.5, { size: 12, weight: 700, color: col, align: s === '' ? 'center' : 'left', base: 'middle' });
    if (s) C.text(ctx, s, x + w - 10, y + h / 2 + 0.5, { size: 11, weight: 700, color: st === 'bad' ? RED : sCol, align: 'right', base: 'middle' });
    ctx.globalAlpha = 1;
  };
  const dot = (ctx, pts, k, col) => {
    if (k <= 0 || k >= 1) return;
    const [x, y] = C.pathAt(pts, k).slice(-1)[0];
    ctx.beginPath(); ctx.arc(x, y, 5, 0, Math.PI * 2); ctx.fillStyle = col; ctx.fill(); ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5; ctx.stroke();
  };

  // ---------- v4 parts: big number, gauge, pod cells ----------
  const big = (ctx, label, value, x, y, col) => {
    C.text(ctx, label, x, y, { size: 12, weight: 600, color: U.muted, base: 'middle' });
    C.text(ctx, value, x, y + 34, { size: 40, weight: 700, color: col, base: 'middle' });
  };
  const gauge = (ctx, cx, cy, r, f, col, value, label) => {
    ctx.lineCap = 'butt';
    ctx.beginPath(); ctx.arc(cx, cy, r, Math.PI, Math.PI * 2); ctx.strokeStyle = U.cell; ctx.lineWidth = 16; ctx.stroke();
    if (f > 0) { ctx.beginPath(); ctx.arc(cx, cy, r, Math.PI, Math.PI + Math.PI * Math.min(1, f)); ctx.strokeStyle = col; ctx.stroke(); }
    C.text(ctx, value, cx, cy - 16, { size: 30, weight: 700, color: col, align: 'center', base: 'middle' });
    if (label) C.text(ctx, label, cx, cy + 14, { size: 12, weight: 600, color: U.muted, align: 'center', base: 'middle' });
  };
  const cell = (ctx, x, y, s, st, label, cap, capCol) => {
    const [fill, stroke, col] = st === 'on' ? ['#fff', '#adb5bd', U.strong] : ST[st];
    C.box(ctx, x, y, s, s, { fill, stroke, dash: st === 'off' ? [3, 3] : null, r: 6 });
    if (st === 'bad') hatchIn(ctx, x, y, s, s, 5);
    if (label) C.text(ctx, label, x + s / 2, y + s / 2 + 0.5, { size: 12, weight: 700, color: col, align: 'center', base: 'middle' });
    if (cap) C.text(ctx, cap, x + s / 2, y + s + 12, { size: 11, weight: 700, color: capCol || U.muted, align: 'center', base: 'middle' });
  };
  // Big number on the left, pod cells on the right (below it when narrow). cells(p): [[state, label, caption, captionColour]].
  const bigCells = (key, { T, sec = T, still = sec, label, value, cells, note }) => vary(key, 4, {
    height: 170, still,
    frame: (ctx, w, h, time) => {
      const p = play(time, T, sec), [v, col] = value(p), list = cells(p), s = 38, n = Math.max(list.length, 3);
      // Cells beside the number when they fit, under it otherwise.
      const side = Math.max(150, w / 2 - 40) + n * (s + 8) <= w, x0 = side ? Math.max(150, w / 2 - 40) : 0, y0 = side ? 34 : 92;
      big(ctx, label, v, 0, 22, col);
      list.forEach(([st, l, cap, cc], i) => cell(ctx, x0 + i * (s + 8), y0, s, st, l, cap, cc));
      if (note) { const [s2, c2] = note(p); if (s2) C.text(ctx, s2, side ? x0 : w, side ? 108 : 22, { size: 11, weight: 700, color: c2, align: side ? 'left' : 'right', base: 'middle' }); }
    },
  });

  // ================= 1 rolling update =================
  const RAT = (k) => 0.4 + k * 1.6, RD = 1.2, K4 = [0, 1, 2, 3];
  [0, 1].forEach((i) => {
    const key = ID('rolling', i + 1);
    const ready = (t) => K4.reduce((a, k) => a + (t < RAT(k) + (i ? RD : 0)) + (t >= RAT(k) + RD), 0);
    const F = (r, u, a) => `api   ${r}/4    ${String(u).padEnd(12)}${a}`;
    const rows = [{ at: 0, text: 'NAME  READY  UP-TO-DATE  AVAILABLE', col: U.muted }, { at: 0, text: F(4, 0, 4) }];
    K4.forEach((k) => (i ? rows.push({ at: RAT(k), text: F(4, k + 1, 4), right: '파드 5' })
      : rows.push({ at: RAT(k), text: F(3, k + 1, 3), col: RED, hi: RED }, { at: RAT(k) + RD, text: F(4, k + 1, 4) })));
    const low = (p) => (i || p < RAT(0) ? 4 : 3);
    termFig(key, { title: 'kubectl get deploy -w', T: 7, height: 236, rows, badge: (p) => ['최소 AVAILABLE', low(p), low(p) < 4 ? RED : U.blue] });

    // v3: Deployment scales the two ReplicaSets one pod at a time.
    vary(key, 3, {
      height: 168, still: 7,
      frame: (ctx, w, h, time) => {
        const p = play(time, 7, 7), dw = Math.min(120, w * 0.28), gx = dw + 34, s = 34;
        const step = K4.find((k) => p >= RAT(k) && p < RAT(k) + RD + 0.2);
        node(ctx, 0, 34, dw, 40, 'Deployment', '');
        const n = ready(p);
        C.text(ctx, `준비 ${n}`, dw / 2, 100, { size: 14, weight: 700, color: n < 4 ? RED : U.blue, align: 'center', base: 'middle' });
        if (!i) C.text(ctx, `최소 ${low(p)}`, dw / 2, 140, { size: 13, weight: 700, color: low(p) < 4 ? RED : U.blue, align: 'center', base: 'middle' });
        C.text(ctx, 'replicas 4', dw / 2, 120, { size: 11, weight: 600, color: U.muted, align: 'center', base: 'middle' });
        [['ReplicaSet v2', '+1'], ['ReplicaSet v1', '-1']].forEach(([name, d], g) => {
          const gy = g * 84, live = step !== undefined && (g === 0 || (i ? p >= RAT(step) + RD : true));
          C.group(ctx, gx, gy, w - gx, 76, name);
          C.arrow(ctx, [[dw, 54], [gx - 2, gy + 38]], 1, live ? U.purple : U.grid, { width: live ? 2 : 1.2 });
          if (live) C.text(ctx, d, (dw + gx) / 2, gy + 46 - 26 * g + 4, { size: 12, weight: 700, color: U.purple, align: 'center', base: 'middle' });
          K4.forEach((k) => {
            const st = g === 0 ? (p < RAT(k) ? 'off' : p < RAT(k) + RD ? 'new' : 'on') : (p < RAT(k) + (i ? RD : 0) ? 'on' : 'off');
            cell(ctx, gx + 10 + k * (s + 6), gy + 28, s, st, g ? 'v1' : 'v2');
          });
        });
      },
    });
    vary(key, 4, {
      height: 168, still: 7,
      frame: (ctx, w, h, time) => {
        const p = play(time, 7, 7), n = ready(p), m = low(p);
        gauge(ctx, w / 2, 118, 86, n / 4, n < 4 ? RED : U.blue, `${n}/4`, '준비된 파드');
        C.text(ctx, `최소 ${m}`, w / 2, 152, { size: 13, weight: 700, color: m < 4 ? RED : U.blue, align: 'center', base: 'middle' });
      },
    });
  });

  // ================= 2 startup =================
  const tS = (s) => 0.3 + s / 12;
  [0, 1].forEach((i) => {
    const key = ID('startup', i + 1);
    const rows = i ? [
      { at: tS(0), text: '0s   Started    컨테이너 시작' },
      { at: tS(10), text: '10s  Unhealthy  startup 1/30', col: U.orange },
      { at: tS(50), text: '50s  Unhealthy  startup 5/30', col: U.orange },
      { at: tS(60), text: '60s             startup 성공', col: U.blue, hi: U.blue },
      { at: tS(70), text: '70s             liveness 성공' },
    ] : [
      { at: tS(0), text: '0s   Started    컨테이너 시작' },
      { at: tS(10), text: '10s  Unhealthy  liveness 1/3', col: RED },
      { at: tS(20), text: '20s  Unhealthy  liveness 2/3', col: RED },
      { at: tS(30), text: '30s  Unhealthy  liveness 3/3', col: RED },
      { at: tS(30) + 0.25, text: '30s  Killing    재시작', col: RED, hi: RED, right: '기동 30/60초' },
      { at: tS(40), text: '40s  Started    backoff 10초' },
      { at: tS(70), text: '70s  Killing    재시작', col: RED, hi: RED },
      { at: tS(70) + 0.4, text: '     BackOff    CrashLoopBackOff', col: RED, hi: RED },
    ];
    const restarts = (p) => (i ? 0 : (p >= tS(30) + 0.25) + (p >= tS(70)));
    termFig(key, { title: 'kubectl get events -w', T: 7, height: 196, rows, badge: (p) => ['RESTARTS', restarts(p), restarts(p) ? RED : U.blue] });

    // v3: the state chain, with a restart loop (no startupProbe) or a self check loop (startupProbe).
    const NODES = i ? [['컨테이너 시작', '0초'], ['startup 검사', ''], ['startup 성공', '60초'], ['liveness 시작', '70초']]
      : [['컨테이너 시작', '0초'], ['기동 중', '0~30초'], ['liveness 실패', '3/3'], ['재시작', 'backoff']];
    const AT = i ? [0.2, 0.8, 4.2, 5] : [0.2, 0.8, 1.6, 2.4];
    vary(key, 3, {
      height: 236, still: 6.4,
      frame: (ctx, w, h, time) => {
        const p = play(time, 6.4, 6.4), nw = Math.min(210, w * 0.58), nh = 34, Y = (j) => 4 + j * 52;
        NODES.forEach(([t, s], j) => {
          if (p < AT[j]) return;
          if (j) C.arrow(ctx, [[30, Y(j - 1) + nh], [30, Y(j) - 2]], clip(p, AT[j] - 0.3, AT[j]), U.purple, { width: 1.6 });
          let st = 'on', ss = s, sCol = U.muted;
          if (!i && j >= 2) st = 'bad';
          if (i && j === 1) { const n = Math.min(5, 1 + Math.floor(clip(p, 0.8, 4) * 5)); ss = p >= 4.2 ? '실패 5/30' : `실패 ${n}/30`; st = p < 4.2 ? 'new' : 'on'; sCol = U.orange; }
          if (i && j === 2) st = 'lit';
          node(ctx, 8, Y(j), nw, nh, t, ss, { st, sCol, k: clip(p, AT[j] - 0.1, AT[j] + 0.15) });
        });
        const lx = 8 + nw + 22;
        if (!i) {
          // Restart loop: back from 재시작 to 컨테이너 시작, twice.
          const loops = [2.9, 4.4].filter((t) => p >= t).length;
          [2.9, 4.4].forEach((t) => {
            const k = clip(p, t, t + 0.6);
            if (k > 0 && k < 1) C.arrow(ctx, [[8 + nw, Y(3) + nh / 2], [lx, Y(3) + nh / 2], [lx, Y(0) + nh / 2], [8 + nw + 2, Y(0) + nh / 2]], k, RED, { width: 2 });
          });
          if (loops) {
            C.line(ctx, [[8 + nw, Y(3) + nh / 2], [lx, Y(3) + nh / 2], [lx, Y(0) + nh / 2], [8 + nw + 6, Y(0) + nh / 2]], RED, 1.4);
            C.text(ctx, `재시작 ${loops}`, lx + 6, (Y(0) + Y(3) + nh) / 2, { size: 12, weight: 700, color: RED, base: 'middle' });
          }
          if (p >= 5.4) C.stamp(ctx, 8 + nw / 2, Y(4) + 4, 'CrashLoopBackOff', 'bad', clip(p, 5.4, 5.8));
        } else {
          if (p >= 1) {
            const yy = Y(1) + 6, yb = Y(1) + nh - 6;
            C.line(ctx, [[8 + nw, yy], [lx, yy], [lx, yb]], U.orange, 1.4);
            C.arrow(ctx, [[lx, yb], [8 + nw + 2, yb]], 1, U.orange, { width: 1.4 });
            C.text(ctx, '10초마다', lx + 6, Y(1) + nh / 2, { size: 11, weight: 700, color: U.orange, base: 'middle' });
          }
          if (p >= 5.4) C.stamp(ctx, 8 + nw / 2, Y(4) + 4, '재시작 0', 'info', clip(p, 5.4, 5.8));
        }
      },
    });
    // v4: start progress against the 60 second start. Without startupProbe it is cut at 30 seconds, twice.
    vary(key, 4, {
      height: 168, still: 6.4,
      frame: (ctx, w, h, time) => {
        const p = play(time, 6.4, 6.4);
        let f, col = U.blue, lab;
        if (i) { f = clip(p, 0.3, 5) ; lab = f >= 1 ? '기동 완료' : '기동 중'; }
        else {
          f = p < 3.2 ? 0.5 * clip(p, 0.3, 2.8) : 0.5 * clip(p, 3.6, 5.6);
          col = RED; lab = p >= 5.8 ? 'CrashLoopBackOff' : '기동 중';
        }
        gauge(ctx, w / 2, 118, 86, f, col, `${Math.round(f * 60)}/60초`, lab);
        const n = i ? 0 : (p >= 3.2) + (p >= 5.6);
        C.text(ctx, `재시작 ${n}`, w / 2, 152, { size: 13, weight: 700, color: n ? RED : U.blue, align: 'center', base: 'middle' });
      },
    });
  });

  // ================= 3 readiness =================
  // Requests [time, pod, ok]. Without readiness C is in from the start and refuses; with it C joins at 3.2.
  const REQ = [
    [[1, 0, 1], [1.8, 1, 1], [2.6, 2, 0], [3.4, 0, 1], [4.2, 2, 0]],
    [[1, 0, 1], [1.8, 1, 1], [2.6, 0, 1], [3.6, 2, 1], [4.4, 1, 1]],
  ];
  const PN = ['A', 'B', 'C'];
  [0, 1].forEach((i) => {
    const key = ID('readiness', i + 1), R = REQ[i], fails = (p) => R.filter(([t, , ok]) => p >= t && !ok).length;
    fast(key, 2, {
      height: 248, still: 5.2,
      frame: (ctx, w, h, time) => {
        const p = play(time, 5.2, 5.2), h1 = 96;
        term(ctx, 0, 0, w, h1, 'kubectl get pods -w');
        logRows(ctx, 14, 32, w - 28, p, [
          { at: 0, text: 'NAME   READY  STATUS', col: U.muted },
          { at: 0.2, text: `api-c  ${i ? '0/1' : '1/1'}    Running` },
          ...(i ? [{ at: 3.2, text: 'api-c  1/1    Running', col: U.purple, hi: U.purple }] : []),
        ]);
        term(ctx, 0, h1 + 8, w, h - h1 - 10, '요청 로그');
        logRows(ctx, 14, h1 + 40, w - 28, p, R.map(([t, c, ok]) => ({ at: t, text: `GET /orders  ${PN[c]}  ${ok ? '200' : 'connection refused'}`, col: ok ? INK : RED, hi: ok ? null : RED })));
        counter(ctx, w - 8, h1 + 20, '실패', fails(p), fails(p) ? RED : U.blue);
      },
    });
    // v3: client, Service and the three pods, requests riding the arrows.
    vary(key, 3, {
      height: 184, still: 5.2,
      frame: (ctx, w, h, time) => {
        const p = play(time, 5.2, 5.2), cw = Math.min(84, w * 0.22), sw = Math.min(90, w * 0.24), pw = Math.min(150, w * 0.36);
        const px = w - pw, sx = cw + (px - cw - sw) / 2, cy = 82, PY = (j) => 10 + j * 50 + 18;
        const inC = !i || p >= 3.2;
        node(ctx, 0, cy - 20, cw, 40, '클라이언트', '');
        node(ctx, sx, cy - 20, sw, 40, 'Service', '');
        C.arrow(ctx, [[cw, cy], [sx - 2, cy]], 1, U.grid, { width: 1.2 });
        PN.forEach((n, j) => {
          const off = j === 2 && !inC;
          C.arrow(ctx, [[sx + sw, cy], [px - 2, PY(j)]], 1, off ? U.grid : '#adb5bd', { width: 1.2, dash: off ? [4, 3] : null });
          const starting = j === 2 && (!i || p < 3.2);
          node(ctx, px, PY(j) - 18, pw, 36, `파드 ${n}`, starting ? '기동 중' : null, { sCol: U.orange });
        });
        if (i && p >= 3.2) chip(ctx, 'Ready', px + pw, PY(2) + 32, U.purple, { align: 'right', k: clip(p, 3.2, 3.5) });
        if (i && p < 3.2) C.text(ctx, '제외', (sx + sw + px) / 2 + 6, PY(2) - 4, { size: 11, weight: 700, color: U.muted, align: 'center', base: 'middle' });
        R.forEach(([t, j, ok]) => {
          dot(ctx, [[cw, cy], [sx, cy]], clip(p, t - 0.6, t - 0.35), U.blue);
          dot(ctx, [[sx + sw, cy], [px, PY(j)]], clip(p, t - 0.3, t), ok ? U.blue : RED);
        });
        const nf = fails(p);
        if (nf) C.text(ctx, `✗ refused ${nf}`, px + pw, PY(2) + 32, { size: 12, weight: 700, color: RED, align: 'right', base: 'middle' });
        C.text(ctx, `실패 ${nf}`, 0, 20, { size: 13, weight: 700, color: nf ? RED : U.blue, base: 'middle' });
      },
    });
    bigCells(key, {
      T: 5.2, label: '실패한 요청', value: (p) => [`${fails(p)}`, fails(p) ? RED : U.blue],
      cells: (p) => R.filter(([t]) => p >= t).map(([, j, ok]) => [ok ? 'on' : 'bad', PN[j], ok ? '200' : '거부', ok ? U.muted : RED]),
    });
  });

  // ================= 4 sync =================
  const SYNC = { ready: 0.9, es: 1.6, rule: 2.9, req: 3.6 };
  termFig(ID('sync'), {
    title: 'kubelet, kube-proxy 로그', T: 4.4, height: 150,
    rows: [
      { at: 0.3, text: 'kubelet     GET /ready 200' },
      { at: SYNC.ready, text: 'apiserver   C ready: true', col: U.purple },
      { at: SYNC.es, end: SYNC.rule, wait: true, text: 'kube-proxy  묶음 대기' },
      { at: SYNC.rule, text: 'kube-proxy  iptables +C', col: U.blue, hi: U.blue },
      { at: SYNC.req, text: 'client      GET /orders → C' },
    ],
    badge: (p) => ['시차', p >= SYNC.rule ? '≥1초' : '-', U.orange],
  });
  vary(ID('sync'), 3, {
    height: 230, still: 4.4,
    frame: (ctx, w, h, time) => {
      const p = play(time, 4.4, 4.4), nw = Math.min(190, w * 0.52), nh = 34, Y = (j) => 4 + j * 64, ax = 34;
      const N = [['kubelet', null, 0], ['EndpointSlice', 'API 서버', SYNC.ready], ['kube-proxy', p >= SYNC.rule ? 'iptables +C' : '노드 규칙', SYNC.es], ['파드 C', null, SYNC.req]];
      const LAB = [['C Ready', U.purple], ['ready: true', U.purple], ['GET /orders', U.blue]];
      N.forEach(([t, s, at], j) => {
        if (j) {
          const k = clip(p, at - 0.4, at);
          C.line(ctx, [[ax, Y(j - 1) + nh], [ax, Y(j)]], '#dee2e6', 1.2);
          C.arrow(ctx, [[ax, Y(j - 1) + nh], [ax, Y(j) - 2]], k, LAB[j - 1][1], { width: 1.8 });
          if (k > 0.5) C.text(ctx, LAB[j - 1][0], ax + 10, (Y(j - 1) + nh + Y(j)) / 2, { size: 11, weight: 700, color: LAB[j - 1][1], base: 'middle' });
        }
        node(ctx, 8, Y(j), nw, nh, t, s, { st: j === 2 && p >= SYNC.rule ? 'lit' : 'on', sCol: j === 2 && p >= SYNC.rule ? U.accent : U.muted, k: p >= at || !j ? 1 : 0.35 });
      });
      // Batch wait beside kube-proxy.
      const k = clip(p, SYNC.es, SYNC.rule), bx = 8 + nw + 10, bw = Math.min(70, w - bx - 40);
      if (k > 0) {
        ctx.fillStyle = C.hatch(ctx, U.orange); ctx.fillRect(bx, Y(2) + 10, bw * k, 14);
        ctx.strokeStyle = U.orange; ctx.lineWidth = 1; ctx.strokeRect(bx + 0.5, Y(2) + 10.5, bw * k - 1, 13);
        if (k >= 1) C.text(ctx, '≥1초', bx + bw + 5, Y(2) + nh / 2, { size: 12, weight: 700, color: U.orange, base: 'middle' });
      }
    },
  });
  vary(ID('sync'), 4, {
    height: 130, still: 4.4,
    frame: (ctx, w, h, time) => {
      const p = play(time, 4.4, 4.4), k = clip(p, SYNC.ready, SYNC.rule), done = p >= SYNC.rule;
      big(ctx, 'ready 표시에서 노드 규칙까지', done ? '≥1초' : `${k.toFixed(1)}초`, 0, 18, U.orange);
      const L = 0, R = w - 4, y = 96;
      C.box(ctx, L, y - 8, R - L, 16, { r: 4 });
      if (k > 0) { ctx.fillStyle = C.hatch(ctx, U.orange); ctx.fillRect(L + 1, y - 7, (R - L - 2) * k, 14); }
      if (p >= SYNC.ready) C.text(ctx, 'ready: true', L, y + 20, { size: 11, weight: 700, color: U.purple, base: 'middle' });
      if (done) C.text(ctx, 'iptables +C', R, y + 20, { size: 11, weight: 700, color: U.blue, align: 'right', base: 'middle' });
    },
  });

  // ================= 5 preStop =================
  // Times are seconds after the delete, shifted by 0.3.
  const tP = (s) => 0.3 + s;
  [0, 1].forEach((i) => {
    const key = ID('prestop', i + 1);
    const rows = i ? [
      { at: tP(0), text: '0.0s  kubectl delete pod api-a', col: U.blue },
      { at: tP(0) + 0.1, end: tP(5), wait: true, text: '0.0s  A preStop 5초' },
      { at: tP(0.5), text: '0.5s  GET → A  200' },
      { at: tP(1.2), text: '1.2s  GET → A  200' },
      { at: tP(2), text: '2.0s  규칙에서 A 제외', col: U.strong },
      { at: tP(2.6), text: '2.6s  GET → B  200' },
      { at: tP(5), text: '5.0s  A SIGTERM' },
    ] : [
      { at: tP(0), text: '0.0s  kubectl delete pod api-a', col: U.blue },
      { at: tP(0) + 0.1, text: '0.0s  A SIGTERM, 종료', col: RED },
      { at: tP(0.5), text: '0.5s  GET → A  connection refused', col: RED, hi: RED },
      { at: tP(1.2), text: '1.2s  GET → A  connection refused', col: RED, hi: RED },
      { at: tP(2), text: '2.0s  규칙에서 A 제외', col: U.strong },
      { at: tP(2.6), text: '2.6s  GET → B  200' },
      { at: tP(3.3), text: '3.3s  GET → C  200' },
    ];
    const fails = (p) => (i ? 0 : (p >= tP(0.5)) + (p >= tP(1.2)));
    termFig(key, { title: '파드 A 삭제', T: 6, height: 176, rows, badge: (p) => ['실패', fails(p), fails(p) ? RED : U.blue] });

    seqFig(key, {
      cols: ['클라이언트', '노드 규칙', '파드 A', 'kubelet'], L: 34, sc: 36, T: i ? 5.4 : 5.4,
      items: i ? [
        ['m', 0.3, 3, 2, 'preStop 5초', U.orange], ['a', 0.3, 5.1, 2, U.orange],
        ['m', 0.7, 0, 1, 'GET', U.blue], ['m', 1.05, 1, 2, 'GET', U.blue], ['m', 1.55, 2, 0, '200', U.blue, true],
        ['n', 2, 1, 'A 제외', INK, 'right'],
        ['m', 5.1, 3, 2, 'SIGTERM', INK], ['b', 0.3, 5.1, '5초', U.orange],
      ] : [
        ['m', 0.3, 3, 2, 'SIGTERM', RED], ['a', 0.5, 5.4, 2, RED, true],
        ['m', 0.7, 0, 1, 'GET', U.blue], ['m', 1.05, 1, 2, 'GET', U.blue], ['m', 1.55, 2, 0, 'refused', RED, true],
        ['n', 2, 1, 'A 제외', INK, 'right'], ['b', 0.3, 2, '2초', RED],
      ],
    });
    vary(key, 4, {
      height: 152, still: 6,
      frame: (ctx, w, h, time) => {
        const p = play(time, 6, 6), s = p - 0.3, sec = i ? 0 : Math.max(0, Math.min(2, s));
        big(ctx, '요청 실패 구간', `${sec.toFixed(1)}초`, 0, 18, i ? U.blue : RED);
        const L = 0, R = w - 4, X = (v) => L + (v / 6) * (R - L), y = 112;
        C.box(ctx, L, y - 9, R - L, 18, { r: 4 });
        const k = Math.max(0, Math.min(i ? 5 : 2, s));
        if (k > 0) { ctx.fillStyle = C.hatch(ctx, i ? U.orange : '#fa5252'); ctx.fillRect(X(0) + 1, y - 8, X(k) - X(0), 16); }
        if (s >= 2) { C.dashed(ctx, X(2), y - 14, X(2), y + 12, U.strong); C.text(ctx, '규칙 제외', X(2), y - 19, { size: 11, weight: 700, color: U.strong, align: 'center' }); }
        C.text(ctx, i ? (s >= 0.2 ? 'preStop' : '') : (s >= 0.2 ? 'A 종료' : ''), X(0) + 4, y + 22, { size: 11, weight: 700, color: i ? U.orange : RED, base: 'middle' });
        if (i && s >= 5) C.text(ctx, 'SIGTERM', X(5), y + 22, { size: 11, weight: 700, color: INK, align: 'center', base: 'middle' });
      },
    });
  });

  // ================= liveness cascade =================
  [0, 1].forEach((i) => {
    const key = ID('liveness', i + 1);
    const downA = !i ? 1.9 : 99, downBC = !i ? 3.1 : 99;
    const serving = (p) => 3 - (p >= downA) - 2 * (p >= downBC);
    const F = (n, r, rs) => `api-${n}  ${r}    Running  ${rs}`;
    const rows = [
      { at: 0, text: 'NAME   READY  STATUS   RESTARTS', col: U.muted },
      ...['a', 'b', 'c'].map((n) => ({ at: 0, text: F(n, '1/1', 0) })),
      { at: 0.6, text: '# 부하 3배', col: U.orange },
      ...(i ? [{ at: 5, text: '# 부하 끝', col: U.muted }]
        : [{ at: downA, text: F('a', '0/1', 1), col: RED, hi: RED }, { at: downBC, text: F('b', '0/1', 1), col: RED, hi: RED }, { at: downBC + 0.15, text: F('c', '0/1', 1), col: RED, hi: RED }]),
    ];
    termFig(key, { title: 'kubectl get pods -w', T: 5.6, height: 196, rows, badge: (p) => ['READY', `${serving(p)}/3`, serving(p) < 3 ? RED : U.blue] });

    // With the lenient liveness the telling moment is under load, before it ends.
    vary(key, 3, {
      height: 184, still: i ? 4.4 : 5.6,
      frame: (ctx, w, h, time) => {
        const p = play(time, 5.6, 5.6), sw = Math.min(90, w * 0.24), pw = Math.min(170, w * 0.46), px = w - pw, cy = 76, PY = (j) => 6 + j * 50;
        const load = p >= 0.6 && p < (i ? 5 : 99);
        node(ctx, 0, cy - 22, sw, 44, '트래픽', '');
        if (p >= 0.6) C.text(ctx, i && p >= 5 ? '부하 끝' : '부하 3배', sw / 2, cy + 36, { size: 12, weight: 700, color: i && p >= 5 ? U.muted : U.orange, align: 'center', base: 'middle' });
        ['A', 'B', 'C'].forEach((n, j) => {
          const dead = p >= (j ? downBC : downA), heavy = j && p >= downA;
          if (!dead) C.arrow(ctx, [[sw, cy], [px - 2, PY(j) + 20]], 1, load ? U.orange : '#adb5bd', { width: !load ? 1.4 : heavy ? 4.5 : 3 });
          const rt = !load ? '0.2초' : j ? (heavy ? '1.6초' : '0.8초') : '1.3초', slow = parseFloat(rt) > 1;
          node(ctx, px, PY(j), pw, 40, `파드 ${n}`, dead ? '재시작' : rt, { st: dead ? 'bad' : 'on', sCol: !load ? U.muted : !i && slow ? RED : U.orange });
        });
        const n = serving(p);
        C.text(ctx, `서비스 중 ${n}`, 0, 170, { size: 13, weight: 700, color: n < 3 ? RED : U.blue, base: 'middle' });
        if (!i) C.text(ctx, 'timeout 1초', w, 170, { size: 11, weight: 700, color: RED, align: 'right', base: 'middle' });
      },
    });
    bigCells(key, {
      T: 5.6, still: i ? 4.4 : 5.6, label: '서비스 중인 파드', value: (p) => [`${serving(p)}`, serving(p) < 3 ? RED : U.blue],
      cells: (p) => ['A', 'B', 'C'].map((n, j) => {
        const dead = p >= (j ? downBC : downA);
        return [dead ? 'bad' : 'on', n, dead ? '재시작' : '', RED];
      }),
      note: (p) => (i && p >= 5 ? ['부하 끝', U.muted] : [p >= 0.6 ? '부하 3배' : '', U.orange]),
    });
  });

  // ================= PDB comparison =================
  const PDB = [
    { ready: (t) => (t < 0.3 ? 3 : t < 4 ? 1 : 3) },
    { ready: (t) => (t < 0.3 ? 3 : t < 4 ? 2 : t < 4.3 ? 3 : t < 8 ? 2 : 3) },
  ];
  [0, 1].forEach((i) => {
    const key = ID('pdb', i + 1), ready = PDB[i].ready, low = (p) => (p < 0.3 ? 3 : i ? 2 : 1);
    const F = (r) => `api   ${r}/3    ${r}`;
    const rows = [{ at: 0, text: 'NAME  READY  AVAILABLE', col: U.muted }, { at: 0, text: F(3) }];
    if (i) rows.push({ at: 0.3, text: F(2), right: 'A1 허용, A2 429' }, { at: 4, text: F(3), right: "A1' Ready" }, { at: 4.3, text: F(2), right: 'A2 허용' }, { at: 8, text: F(3), right: "A2' Ready" });
    else rows.push({ at: 0.3, text: F(1), col: RED, hi: RED, right: 'A1, A2 eviction' }, { at: 4, text: F(3), right: "A1', A2' Ready" });
    termFig(key, { title: 'kubectl get deploy -w', T: 8.6, sec: 6.6, height: 156, rows, badge: (p) => ['최소', low(p), low(p) < 2 ? RED : U.blue] });

    // v3: pods leaving the drained node and their replacements starting on the other node.
    vary(key, 3, {
      height: 172, still: 6.6,
      frame: (ctx, w, h, time) => {
        const p = play(time, 8.6, 6.6), gap = 40, gw = (w - gap) / 2, gx2 = gw + gap, ph = 28, PY = (j) => 26 + j * 34;
        C.group(ctx, 0, 0, gw, 130, 'drain 노드');
        C.group(ctx, gx2, 0, gw, 130, '다른 노드');
        const go = [0.3, i ? 4.3 : 0.3], up = [4, i ? 8 : 4];
        node(ctx, gx2 + 8, PY(0), gw - 16, ph, 'A3', null);
        ['A1', 'A2'].forEach((n, j) => {
          const left = p >= go[j];
          node(ctx, 8, PY(j), gw - 16, ph, n, !left && i && j === 1 && p >= 0.3 ? '429' : left ? '종료' : null, { st: left ? 'off' : 'on', sCol: left ? U.muted : RED });
          if (left) {
            C.arrow(ctx, [[gw - 8, PY(j) + ph / 2], [gx2 + 6, PY(j + 1) + ph / 2]], clip(p, go[j], go[j] + 0.4), U.purple, { width: 1.6 });
            if (p >= go[j] + 0.3) node(ctx, gx2 + 8, PY(j + 1), gw - 16, ph, `${n}'`, p < up[j] ? '기동 중' : null, { st: p < up[j] ? 'new' : 'on', sCol: U.orange });
          }
        });
        const n = ready(p);
        C.text(ctx, `준비 ${n}  최소 ${low(p)}`, 0, 152, { size: 13, weight: 700, color: low(p) < 2 ? RED : U.blue, base: 'middle' });
        if (i) C.text(ctx, 'minAvailable 2', w, 152, { size: 11, weight: 700, color: U.muted, align: 'right', base: 'middle' });
      },
    });
    bigCells(key, {
      T: 8.6, sec: 6.6, label: '최소 준비 파드', value: (p) => [`${low(p)}`, low(p) < 2 ? RED : U.blue],
      cells: (p) => {
        const slot = (n, go, up) => (p < go ? ['on', n] : p < up ? ['new', `${n}'`, '기동', U.orange] : ['on', `${n}'`]);
        return [['on', 'A3'], slot('A1', 0.3, 4), i ? slot('A2', 4.3, 8) : slot('A2', 0.3, 4)];
      },
      note: (p) => [`지금 ${ready(p)}개`, ready(p) < 2 ? RED : U.muted],
    });
  });

  // ================= node spread =================
  // groups: names; pods: [name, group, api]. Group 0 stops after the pods land.
  const SPREAD = {
    s1: { groups: ['노드 1', '노드 2', '노드 3'], pods: [['A1', 0, 1], ['A2', 0, 1], ['A3', 0, 1], ['B1', 1, 0], ['B2', 2, 0]], sched: '기본 분산 규칙' },
    s2: { groups: ['노드 1', '노드 2', '노드 3'], pods: [['A1', 0, 1], ['A2', 1, 1], ['A3', 2, 1], ['B1', 1, 0], ['B2', 2, 0]], sched: 'topology spread' },
  };
  [[1, SPREAD.s1], [2, SPREAD.s2]].forEach(([sc, S]) => {
    const key = ID('spread', sc), land = (j) => 0.3 + j * 0.35, DOWN = land(S.pods.length) + 0.5, T = DOWN + 1.4;
    const api = S.pods.filter((q) => q[2]), left = (p) => (p >= DOWN ? api.filter((q) => q[1]).length : api.length);
    const colL = (p) => (left(p) ? U.blue : RED);
    const nodeOf = (g) => `node-${g + 1}`;
    termFig(key, {
      title: 'kubectl get pods -o wide -w', T, height: 34 + (S.pods.length + 3) * 19 + 8,
      rows: [
        { at: 0, text: 'NAME    READY  NODE', col: U.muted },
        ...S.pods.map(([n, g], j) => {
          const t = (r) => `${n[0] === 'A' ? 'api' : 'web'}-${n.toLowerCase()}  ${r}    ${nodeOf(g)}`;
          return { at: land(j), text: t('1/1'), col: n[0] === 'A' ? INK : U.muted, then: g === 0 ? [DOWN, t('0/1'), RED] : null };
        }),
        { at: DOWN - 0.3, text: '$ kubectl get nodes', col: U.blue },
        { at: DOWN - 0.2, text: 'node-1  Ready', then: [DOWN, 'node-1  NotReady', RED] },
      ],
      badge: (p) => ['남은 api', left(p), colL(p)],
    });
    vary(key, 3, {
      height: S.groups.length * 60 + 4, still: T,
      frame: (ctx, w, h, time) => {
        const p = play(time, T, T), sw = Math.min(124, w * 0.32), gx = sw + 30, gh = 52, GY = (g) => g * 60, down = p >= DOWN;
        const sy = (S.groups.length * 60 - 8) / 2 - 24;
        node(ctx, 0, sy, sw, 48, '스케줄러', '');
        C.text(ctx, S.sched, sw / 2, sy + 62, { size: 11, weight: 700, color: U.purple, align: 'center', base: 'middle' });
        C.text(ctx, `남은 api ${left(p)}`, sw / 2, sy + 84, { size: 13, weight: 700, color: colL(p), align: 'center', base: 'middle' });
        S.groups.forEach((g, gi) => {
          const dead = down && gi === 0, y = GY(gi);
          C.box(ctx, gx, y, w - gx, gh, { fill: dead ? SOFT[RED] : U.plot, stroke: dead ? '#fca5a5' : U.grid, r: 9 });
          if (dead) hatchIn(ctx, gx, y, w - gx, gh, 9);
          C.text(ctx, g, gx + 10, y + 13, { size: 11, weight: 700, color: dead ? RED : U.text, base: 'middle' });
          if (dead) chip(ctx, '장애', gx + 18 + tw(ctx, g, 11), y + 13, RED, { bad: true });
          const first = S.pods.findIndex((q) => q[1] === gi);
          if (first >= 0) C.arrow(ctx, [[sw, sy + 24], [gx - 2, y + gh / 2]], clip(p, land(first) - 0.3, land(first)), U.purple, { width: 1.4 });
        });
        S.pods.forEach(([n, g, isApi], j) => {
          if (p < land(j)) return;
          const k = S.pods.slice(0, j).filter((q) => q[1] === g).length, x = gx + 8 + k * 44, y = GY(g) + 24, dead = down && g === 0;
          ctx.globalAlpha = clip(p, land(j), land(j) + 0.2);
          C.box(ctx, x, y, 38, 22, { fill: dead ? '#fff' : isApi ? '#fff' : U.cell, stroke: dead ? RED : '#adb5bd', r: 5 });
          C.text(ctx, n, x + 19, y + 11.5, { size: 12, weight: 700, color: dead ? RED : isApi ? U.strong : U.muted, align: 'center', base: 'middle' });
          ctx.globalAlpha = 1;
        });
      },
    });
    bigCells(key, {
      T, label: '남은 api 파드', value: (p) => [`${left(p)}`, colL(p)],
      cells: (p) => api.map(([n, g]) => [p >= DOWN && g === 0 ? 'bad' : 'on', n, `노드 ${g + 1}`]),
      note: (p) => [p >= DOWN ? '노드 1 장애' : '', RED],
    });
  });
})();
