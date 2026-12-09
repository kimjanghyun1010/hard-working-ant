// Versions v2..v4 of the Redis post figures (v1 is redis.js). v2 real output (redis-cli, INFO, logs, page tables),
// v3 flow (sequence or node graph), v4 one metric. hwa.defaults picks the version each figure shows in the post.
(() => {
  const U = hwa.ui, C = hwa.cv;
  const clip = (t, a, b) => Math.max(0, Math.min(1, (t - a) / (b - a)));
  const lerp = (a, b, k) => a + (b - a) * k;
  const play = (time, T, sec, hold = 2.6) => Math.min((time % (sec + hold)) / sec, 1) * T;
  const vary = (id, n, o) => hwa.variant(id, n, o);
  // Terminal versions play 1.3 times faster than the shared pace.
  const fast = (id, n, o) => vary(id, n, { ...o, still: o.still / 1.3, frame: (ctx, w, h, t, say) => o.frame(ctx, w, h, t * 1.3, say) });
  // grab runs fn and returns the versions it would register, by number, without registering them.
  const grab = (fn) => { const got = {}, keep = hwa.variant; hwa.variant = (id, n, o) => { got[n] = o; }; try { fn(); } finally { hwa.variant = keep; } return got; };
  // chain plays the steps of one mechanism back to back in one figure; each step keeps its own timing plus a short hold.
  const chain = (id, n, parts, hold = 0.8) => {
    const ds = parts.map((o) => o.still + hold), T = ds.reduce((a, b) => a + b, 0);
    vary(id, n, {
      height: Math.max(...parts.map((o) => o.height)), still: T - hold,
      frame: (ctx, w, h, time, say) => {
        let t = time % (T + 1.6), i = 0;
        while (i < parts.length - 1 && t >= ds[i]) t -= ds[i++];
        return parts[i].frame(ctx, w, h, t, say);
      },
    });
  };
  const RED = U.tones.bad[1], INK = '#495057';
  // Skips zero-length paths (a canvas measured before layout), which C.arrow cannot draw.
  const arrow = (ctx, pts, k, col, o) => { if (pts.some((q, i) => i && Math.hypot(q[0] - pts[i - 1][0], q[1] - pts[i - 1][1]) > 1)) C.arrow(ctx, pts, k, col, o); };
  const SOFT = { [U.blue]: '#e7f5ff', [U.purple]: '#f3f0ff', [INK]: '#f1f3f5', [U.orange]: '#fff4e6', [RED]: '#fff5f5' };
  const MONO = (size = 12, weight = 500) => `${weight} ${size}px "JetBrains Mono", ui-monospace, Menlo, monospace`;
  const mtext = (ctx, s, x, y, col, { size = 12, weight = 500, align = 'left' } = {}) => {
    ctx.font = MONO(size, weight); ctx.fillStyle = col; ctx.textAlign = align; ctx.textBaseline = 'middle'; ctx.fillText(s, x, y);
  };
  const dots = (p) => '.'.repeat(1 + (Math.floor(p * 3) % 3));

  // v2 parts: a light terminal window and its log lines.
  const term = (ctx, x, y, w, h, title) => {
    C.box(ctx, x, y, w, h, { r: 8 });
    ctx.fillStyle = U.plot; ctx.fillRect(x + 1, y + 1, w - 2, 22);
    C.line(ctx, [[x, y + 23.5], [x + w, y + 23.5]], U.grid, 1);
    [0, 1, 2].forEach((i) => { ctx.beginPath(); ctx.arc(x + 13 + i * 11, y + 12, 3.2, 0, Math.PI * 2); ctx.fillStyle = '#ced4da'; ctx.fill(); });
    if (title) C.text(ctx, title, x + w / 2, y + 12.5, { size: 11, weight: 600, color: U.muted, align: 'center', base: 'middle' });
  };
  // rows: { at, text, col, run?, end?, wait?, hi?, right? }. A run row shows run... until end, then text. A wait row grows a hatched bar.
  const logRows = (ctx, x, y, w, p, rows, lh = 20) => {
    let i = 0;
    rows.forEach((r) => {
      if (p < r.at) return;
      const yy = y + i * lh + lh / 2;
      i++;
      ctx.globalAlpha = clip(p, r.at, r.at + 0.25);
      if (r.hi && (r.end === undefined || p >= r.end)) { ctx.fillStyle = SOFT[r.hi]; ctx.fillRect(x - 6, yy - lh / 2 + 1, w + 12, lh - 2); }
      if (r.wait) {
        mtext(ctx, r.text, x, yy, U.orange, { weight: 700 });
        ctx.font = MONO(12, 700);
        const x0 = x + ctx.measureText(r.text).width + 8, full = Math.min(90, w - (x0 - x) - 4), ww = full * clip(p, r.at, r.end);
        if (ww > 1) { ctx.fillStyle = C.hatch(ctx, U.orange); ctx.fillRect(x0, yy - 5, ww, 10); ctx.strokeStyle = U.orange; ctx.lineWidth = 1; ctx.strokeRect(x0 + 0.5, yy - 4.5, ww - 1, 9); }
      } else {
        const running = r.end !== undefined && p < r.end;
        mtext(ctx, running ? r.run + dots(p) : r.text, x, yy, running ? U.muted : r.col || INK, { weight: running ? 500 : 700 });
        if (r.right && !running) mtext(ctx, r.right, x + w, yy, r.rcol || U.muted, { size: 11, weight: r.rcol ? 700 : 500, align: 'right' });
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

  // v3 parts: sequence columns, messages, activations, centred tags and graph nodes.
  const seqCols = (ctx, w, names, bottom, down = {}) => {
    const n = names.length, X = (c) => (w / n) * (c + 0.5), bw = Math.min(w / n - 8, 130);
    names.forEach((s, c) => {
      C.line(ctx, [[X(c), 30], [X(c), bottom]], '#dee2e6', 1);
      if (down[c]) node(ctx, { x: X(c) - bw / 2, y: 2, w: bw, h: 28 }, s, '', { bad: true, size: 11 });
      else C.card(ctx, { x: X(c) - bw / 2, y: 2, w: bw, h: 28, t: s, size: 11 });
    });
    return X;
  };
  const lab = (ctx, s, x, y, col, { size = 11, align = 'center', w } = {}) => {
    ctx.font = U.font(size, 700);
    const sw = ctx.measureText(s).width;
    let x0 = align === 'center' ? x - sw / 2 : align === 'right' ? x - sw : x;
    if (w) x0 = Math.max(2, Math.min(w - sw - 2, x0));
    ctx.fillStyle = 'rgba(255,255,255,0.94)'; ctx.fillRect(x0 - 3, y - size / 2 - 3, sw + 6, size + 6);
    C.text(ctx, s, x0, y + 0.5, { size, weight: 700, color: col, base: 'middle' });
  };
  const smsg = (ctx, X, a, b, y, s, col, k, { dash, lost, w } = {}) => {
    if (k <= 0) return;
    const dir = b > a ? 1 : -1, x0 = X(a) + 7 * dir, x1 = X(b) - 7 * dir, end = lost ? lerp(x0, x1, 0.75) : x1;
    if (lost) {
      C.line(ctx, [[x0, y], [lerp(x0, end, k), y]], col, 1.6);
    } else arrow(ctx, [[x0, y], [x1, y]], k, col, { width: 1.6, dash: dash ? [4, 3] : null });
    if (k > 0.4 && s) {
      ctx.globalAlpha = clip(k, 0.4, 0.9);
      lab(ctx, s, (x0 + end) / 2, y - 9, col, { w });
      ctx.globalAlpha = 1;
    }
    if (lost && k >= 1) cross(ctx, end, y);
  };
  const act = (ctx, x, y0, y1, col) => { if (y1 > y0) { ctx.fillStyle = SOFT[col] || '#fff'; ctx.fillRect(x - 6, y0, 12, y1 - y0); ctx.strokeStyle = col; ctx.lineWidth = 1; ctx.strokeRect(x - 5.5, y0 + 0.5, 11, y1 - y0 - 1); } };
  const waitBar = (ctx, x, y0, y1, k) => { if (k > 0) { ctx.fillStyle = C.hatch(ctx, U.orange); ctx.fillRect(x - 4, y0, 8, (y1 - y0) * k); } };
  const ctag = (ctx, s, cx, y, col, k = 1, bad = false) => {
    if (k <= 0) return 0;
    ctx.font = U.font(11, 700);
    const cw = ctx.measureText(s).width + 14, x = cx - cw / 2;
    ctx.globalAlpha = k;
    ctx.beginPath(); ctx.roundRect(x, y - 11, cw, 22, 6);
    ctx.fillStyle = SOFT[col] || '#fff'; ctx.fill(); ctx.strokeStyle = col; ctx.lineWidth = bad ? 2 : 1; ctx.stroke();
    C.text(ctx, s, cx, y + 0.5, { size: 11, weight: 700, color: col, align: 'center', base: 'middle' });
    ctx.globalAlpha = 1;
    return cw;
  };
  // Graph node: white box; bad = red fill and hatch (down or refused); lit = blue border for the current target.
  const node = (ctx, b, name, sub, { bad, lit, dash, subCol, size = 12 } = {}) => {
    if (bad) { ctx.beginPath(); ctx.roundRect(b.x, b.y, b.w, b.h, 7); ctx.fillStyle = SOFT[RED]; ctx.fill(); ctx.fillStyle = C.hatch(ctx, '#ffc9c9'); ctx.fill(); }
    C.box(ctx, b.x, b.y, b.w, b.h, { fill: bad ? 'transparent' : '#fff', stroke: bad ? RED : lit ? U.blue : U.grid, dash, r: 7 });
    if (lit) { ctx.beginPath(); ctx.roundRect(b.x + 1, b.y + 1, b.w - 2, b.h - 2, 7); ctx.strokeStyle = U.blue; ctx.lineWidth = 2; ctx.stroke(); }
    const cy = b.y + b.h / 2;
    C.text(ctx, name, b.x + b.w / 2, sub ? cy - 7 : cy + 0.5, { size, weight: 600, color: bad ? RED : U.text, align: 'center', base: 'middle' });
    if (sub) C.text(ctx, sub, b.x + b.w / 2, cy + 9, { size: 11, weight: subCol ? 700 : 400, color: subCol || (bad ? RED : U.muted), align: 'center', base: 'middle' });
  };
  const cross = (ctx, x, y) => { C.line(ctx, [[x - 5, y - 5], [x + 5, y + 5]], RED, 2); C.line(ctx, [[x - 5, y + 5], [x + 5, y - 5]], RED, 2); };

  // v4 parts: big number and semicircle gauge.
  const big = (ctx, label, value, x, y, col, align = 'left') => {
    C.text(ctx, label, x, y, { size: 12, weight: 600, color: U.muted, align, base: 'middle' });
    C.text(ctx, value, x, y + 34, { size: 40, weight: 700, color: col, align, base: 'middle' });
  };
  const gauge = (ctx, cx, cy, r, f, col, value, label) => {
    ctx.lineCap = 'butt';
    ctx.beginPath(); ctx.arc(cx, cy, r, Math.PI, Math.PI * 2); ctx.strokeStyle = U.cell; ctx.lineWidth = 16; ctx.stroke();
    if (f > 0) { ctx.beginPath(); ctx.arc(cx, cy, r, Math.PI, Math.PI + Math.PI * Math.min(1, f)); ctx.strokeStyle = col; ctx.stroke(); }
    C.text(ctx, value, cx, cy - 16, { size: 30, weight: 700, color: col, align: 'center', base: 'middle' });
    if (label) C.text(ctx, label, cx, cy + 14, { size: 12, weight: 600, color: U.muted, align: 'center', base: 'middle' });
  };
  // Horizontal bar from x0 to x1 for value v on a 0..max scale; hatched red past lim when bad.
  const hbar = (ctx, x0, x1, y, v, max, col, { lim, h = 16 } = {}) => {
    const X = (u) => x0 + (Math.min(u, max) / max) * (x1 - x0);
    C.box(ctx, x0, y - h / 2, x1 - x0, h, { r: 3 });
    if (v <= 0) return X;
    const okTo = lim !== undefined ? Math.min(v, lim) : v;
    ctx.fillStyle = col; ctx.fillRect(x0 + 1, y - h / 2 + 1, X(okTo) - x0 - 1, h - 2);
    if (lim !== undefined && v > lim) { ctx.fillStyle = SOFT[RED]; ctx.fillRect(X(lim), y - h / 2 + 1, X(v) - X(lim), h - 2); ctx.fillStyle = C.hatch(ctx, RED); ctx.fillRect(X(lim), y - h / 2 + 1, X(v) - X(lim), h - 2); }
    return X;
  };

  // ---------- 1 queue: payment GET behind 25 scripts, or on its own instance ----------
  [1, 2].forEach((sc) => {
    const id = `redis-queue#${sc}`, shared = sc === 1;
    fast(id, 2, {
      height: 112, still: 5,
      frame: (ctx, w, h, time) => {
        const p = play(time, 5, 5);
        term(ctx, 0, 0, w, h - 2, shared ? 'redis-cli (Redis 공유)' : 'redis-cli (결제용 Redis B)');
        const rows = [{ at: 0, text: '> GET order:42', col: U.blue }];
        if (shared) rows.push({ at: 0.3, end: 3.4, wait: true, text: '  EVAL 25개 뒤' }, { at: 3.4, text: '"paid"', col: RED, hi: RED, right: '240ms', rcol: RED });
        else rows.push({ at: 0.5, text: '"paid"', col: INK, right: '0ms' });
        logRows(ctx, 14, 32, w - 28, p, rows, 22);
        const ahead = shared ? Math.ceil(25 * (1 - clip(p, 0.3, 3.4))) : 0;
        counter(ctx, w - 8, 12, '앞 대기', `${ahead}개`, ahead ? U.orange : INK);
      },
    });
    vary(id, 3, {
      height: 250, still: 5,
      frame: (ctx, w, h, time) => {
        const p = play(time, 5, 5), Y = (t) => 50 + t * 40;
        if (shared) {
          const X = seqCols(ctx, w, ['이벤트 API', '결제 API', '메인 스레드'], h - 4);
          smsg(ctx, X, 0, 2, Y(0.3), 'EVAL ×25', U.purple, clip(p, 0, 0.4), { w });
          act(ctx, X(2), Y(0.5), lerp(Y(0.5), Y(4), clip(p, 0.5, 3.6)), U.purple);
          smsg(ctx, X, 1, 2, Y(1), 'GET order:42', U.blue, clip(p, 0.7, 1.1), { w });
          waitBar(ctx, X(1), Y(1.1), Y(4.3), clip(p, 1.1, 3.9));
          act(ctx, X(2), Y(4), lerp(Y(4), Y(4.3), clip(p, 3.6, 3.9)), U.blue);
          smsg(ctx, X, 2, 1, Y(4.4), '"paid"', RED, clip(p, 3.9, 4.3), { dash: true, w });
          if (p > 2) lab(ctx, '240ms', X(1) - 10, Y(2.7), RED, { size: 12, align: 'right' });
          return;
        }
        const X = seqCols(ctx, w, ['이벤트 API', 'Redis A', 'Redis B', '결제 API'], h - 4);
        smsg(ctx, X, 0, 1, Y(0.3), 'EVAL ×25', U.purple, clip(p, 0, 0.4), { w });
        act(ctx, X(1), Y(0.5), lerp(Y(0.5), Y(4), clip(p, 0.5, 3.6)), U.purple);
        smsg(ctx, X, 3, 2, Y(1), 'GET', U.blue, clip(p, 0.7, 1.1), { w });
        act(ctx, X(2), Y(1.1), lerp(Y(1.1), Y(1.4), clip(p, 1.1, 1.4)), U.blue);
        smsg(ctx, X, 2, 3, Y(1.5), '"paid"', INK, clip(p, 1.4, 1.8), { dash: true, w });
        if (p > 1.8) lab(ctx, '0ms', X(3) - 10, Y(2), INK, { size: 12, align: 'right' });
      },
    });
    vary(id, 4, {
      height: 150, still: 4,
      frame: (ctx, w, h, time) => {
        const p = play(time, 4, 4), k = clip(p, 0.3, 3.4), ms = shared ? Math.round(240 * k) : 0;
        big(ctx, '결제 GET 대기', `${ms}ms`, 0, 14, shared ? RED : U.blue);
        const L = 90, R = w - 50;
        [['스크립트 끝', 250 * clip(p, 0.3, 3.5), U.purple, 104], ['결제 GET', shared ? 240 * k : 0, shared ? RED : U.blue, 132]].forEach(([s, v, col, y]) => {
          C.text(ctx, s, 0, y, { size: 11, weight: 600, color: U.text, base: 'middle' });
          const X = hbar(ctx, L, R, y, v, 250, col, { h: 14 });
          C.text(ctx, `${Math.round(v)}ms`, R + 6, y, { size: 11, weight: 700, color: col, base: 'middle' });
          if (shared && s === '결제 GET' && v > 0) { ctx.fillStyle = C.hatch(ctx, '#ffc9c9'); ctx.fillRect(L + 1, y - 6, X(v) - L - 1, 12); }
        });
      },
    });
  });

  // ---------- 2 lazy expiry: only cart:3 goes, four other expired keys stay ----------
  const EXPN = 12, EXPD = [0, 2, 4, 7, 9];
  fast('redis-expire#1', 2, {
    height: 166, still: 4.2,
    frame: (ctx, w, h, time) => {
      const p = play(time, 4.2, 4.2);
      term(ctx, 0, 0, w, h - 2, 'redis-cli');
      logRows(ctx, 14, 32, w - 28, p, [
        { at: 0, text: '> DBSIZE', col: U.blue },
        { at: 0.4, text: '(integer) 12', col: INK },
        { at: 1.1, text: '> GET cart:3', col: U.blue },
        { at: 1.5, end: 2.2, run: '  ', text: '(nil)', col: INK, right: 'cart:3 삭제' },
        { at: 2.8, text: '> DBSIZE', col: U.blue },
        { at: 3.2, text: '(integer) 11', col: RED, hi: RED, right: 'TTL 지난 키 4개 남음', rcol: RED },
      ], 20);
    },
  });
  vary('redis-expire#1', 3, {
    height: 236, still: 4.2,
    frame: (ctx, w, h, time) => {
      const p = play(time, 4.2, 4.2), Y = (t) => 50 + t * 36;
      const X = seqCols(ctx, w, ['앱', '메인 스레드', '키 공간'], h - 30);
      smsg(ctx, X, 0, 1, Y(0.2), 'GET cart:3', U.blue, clip(p, 0, 0.4), { w });
      smsg(ctx, X, 1, 2, Y(1), 'cart:3 조회', U.blue, clip(p, 0.6, 1), { w });
      smsg(ctx, X, 2, 1, Y(1.8), 'TTL 지남', U.orange, clip(p, 1.2, 1.6), { dash: true, w });
      ctag(ctx, 'cart:3 삭제', X(2), Y(2.6), INK, clip(p, 1.9, 2.2));
      smsg(ctx, X, 1, 0, Y(3.4), '(nil)', U.blue, clip(p, 2.4, 2.8), { dash: true, w });
      if (p > 3.2) lab(ctx, 'TTL 지난 키 4개 남음', w / 2, h - 12, RED, { size: 12, w });
    },
  });
  vary('redis-expire#1', 4, {
    height: 138, still: 4,
    frame: (ctx, w, h, time) => {
      const p = play(time, 4, 4), gone = p >= 2;
      big(ctx, 'TTL 지난 키', `${gone ? 4 : 5}개`, 0, 14, RED);
      const cw = Math.min(26, (w - 4) / EXPN - 3);
      for (let j = 0; j < EXPN; j++) {
        const x = j * (cw + 3), y = 92, exp = EXPD.includes(j), del = j === 0 && gone;
        if (del) C.box(ctx, x, y, cw, 26, { fill: '#fff', stroke: U.blue, dash: [3, 3], r: 4 });
        else if (exp) { ctx.fillStyle = SOFT[RED]; ctx.fillRect(x, y, cw, 26); ctx.fillStyle = C.hatch(ctx, '#ffc9c9'); ctx.fillRect(x, y, cw, 26); ctx.strokeStyle = RED; ctx.lineWidth = 1; ctx.strokeRect(x + 0.5, y + 0.5, cw - 1, 25); }
        else C.box(ctx, x, y, cw, 26, { r: 4 });
      }
      C.text(ctx, gone ? 'cart:3만 삭제' : 'GET cart:3', 0, 130, { size: 11, weight: 700, color: U.blue, base: 'middle' });
    },
  });

  // ---------- 2 active expiry: 8/20 then 2/20 ----------
  const CYC = [{ n: 8, pct: 40, again: true }, { n: 2, pct: 10, again: false }];
  fast('redis-expire#2', 2, {
    height: 134, still: 5,
    frame: (ctx, w, h, time) => {
      const p = play(time, 5, 5);
      term(ctx, 0, 0, w, h - 2, 'redis-server');
      logRows(ctx, 14, 32, w - 28, p, [
        { at: 0, end: 1.2, run: '1회차 표본 20', text: '1회차 만료 8/20 40%', col: RED, right: '> 10% 다시', rcol: U.orange },
        { at: 1.6, end: 2.8, run: '2회차 표본 20', text: '2회차 만료 2/20 10%', col: INK, right: '100ms 뒤', rcol: U.blue },
        { at: 3.3, text: '> INFO stats', col: U.blue },
        { at: 3.7, text: 'expired_keys:10', col: INK, hi: U.blue },
      ], 22);
    },
  });
  vary('redis-expire#2', 3, {
    height: 196, still: 6,
    frame: (ctx, w, h, time) => {
      const p = play(time, 6, 6), bw = Math.min(96, (w - 40) / 3), g = (w - 3 * bw) / 2, y = 54, bh = 44;
      const A = { x: 0, y, w: bw, h: bh }, B = { x: bw + g, y, w: bw, h: bh }, D = { x: 2 * (bw + g), y, w: bw, h: bh }, E = { x: D.x, y: 148, w: bw, h: 40 };
      const r = p < 3 ? 0 : 1, q = p - r * 3, c = CYC[r];
      const seen = Math.ceil(20 * clip(q, 0.1, 1));
      node(ctx, A, '표본 20개', q < 1 ? `${seen}/20` : '', { lit: q < 1 });
      node(ctx, B, '만료 삭제', q >= 1 ? `${c.n}개` : '', { lit: q >= 1 && q < 1.6, subCol: q >= 1 ? RED : null });
      node(ctx, D, '만료 > 10%', q >= 1.6 ? `${c.pct}%` : '', { lit: q >= 1.6, subCol: c.again ? U.orange : U.blue });
      node(ctx, E, '100ms 대기', '');
      arrow(ctx, [[A.x + bw, y + bh / 2], [B.x, y + bh / 2]], 1, U.grid, { width: 1.4 });
      arrow(ctx, [[B.x + bw, y + bh / 2], [D.x, y + bh / 2]], 1, U.grid, { width: 1.4 });
      const loop = [[D.x + bw / 2, y], [D.x + bw / 2, 22], [A.x + bw / 2, 22], [A.x + bw / 2, y]];
      const down = [[D.x + bw / 2, y + bh], [D.x + bw / 2, E.y]];
      C.line(ctx, loop, U.grid, 1); C.line(ctx, down, U.grid, 1);
      if (r === 1) { arrow(ctx, loop, 1, U.orange, { width: 1.4 }); lab(ctx, '1회차 40%: 바로 다시', (A.x + D.x + bw) / 2, 22, U.orange, { w }); }
      if (q >= 1.8 && c.again) { arrow(ctx, loop, clip(q, 1.8, 2.6), U.orange, { width: 2 }); if (q > 2.2) lab(ctx, '1회차 40%: 바로 다시', (A.x + D.x + bw) / 2, 22, U.orange, { w }); }
      if (q >= 1.8 && !c.again) { arrow(ctx, down, clip(q, 1.8, 2.4), U.blue, { width: 2 }); if (q > 2.2) lab(ctx, '2회차 10%', D.x - 6, (y + bh + E.y) / 2, U.blue, { align: 'right' }); }
    },
  });
  vary('redis-expire#2', 4, {
    height: 160, still: 5.6,
    frame: (ctx, w, h, time) => {
      const p = play(time, 5.6, 5.6), r = p < 2.8 ? 0 : 1, c = CYC[r], k = clip(p - r * 2.8, 0.2, 1.6), pct = Math.round(c.pct * k);
      const cx = w / 2, cy = 120, R = 84;
      gauge(ctx, cx, cy, R, pct / 100, pct > 10 ? U.orange : U.blue, `${pct}%`, `${r + 1}회차 만료 비율`);
      const a = Math.PI + Math.PI * 0.1;
      C.line(ctx, [[cx + Math.cos(a) * (R - 12), cy + Math.sin(a) * (R - 12)], [cx + Math.cos(a) * (R + 12), cy + Math.sin(a) * (R + 12)]], U.strong, 2);
      C.text(ctx, '10%', cx + Math.cos(a) * (R + 14), cy + Math.sin(a) * (R + 14) - 6, { size: 11, weight: 700, color: U.strong, align: 'right', base: 'middle' });
      if (r === 1) C.text(ctx, '1회차 40%: 바로 다시', 0, 12, { size: 11, weight: 700, color: U.orange, base: 'middle' });
      if (k >= 1) C.text(ctx, c.again ? '바로 다시' : '100ms 뒤', cx, cy + 32, { size: 12, weight: 700, color: c.again ? U.orange : U.blue, align: 'center', base: 'middle' });
    },
  });

  // ---------- 3 one SET, step by step ----------
  const WROWS = [
    ['수신 버퍼', '*3 $3 SET $8 order:42 $4 paid'],
    ['메인 스레드', 'SET order:42 paid'],
    ['키 공간', 'order:42 → "paid"'],
    ['백로그', 'offset 1000 → 1024'],
    ['앱', '+OK'],
    ['레플리카', 'offset 1000 → 1024'],
  ];
  const WSTEPS = [];
  for (let k = 1; k <= 6; k++) WSTEPS.push(grab(() => {
    const id = 'w', rows = WROWS.slice(0, k).concat(k === 5 ? [['레플리카', 'offset 1000']] : []);
    fast(id, 2, {
      height: 40 + rows.length * 24, still: 2.4,
      frame: (ctx, w, h, time) => {
        const p = play(time, 2.4, 2.4);
        term(ctx, 0, 0, w, h - 2, 'primary');
        const lx = 12, vx = Math.min(96, w * 0.26);
        rows.forEach(([name, val], i) => {
          const y = 36 + i * 24, cur = i === k - 1, red = k === 5 && i === 5;
          if (red && p < 1.6) return;
          if (cur || red) { ctx.fillStyle = SOFT[red ? RED : U.blue]; ctx.fillRect(4, y - 11, w - 8, 22); }
          C.text(ctx, name, lx, y, { size: 11, weight: 600, color: red ? RED : cur ? U.blue : U.muted, base: 'middle' });
          const s = cur ? val.slice(0, Math.ceil(val.length * clip(p, 0.2, 1.4))) : val;
          ctx.font = MONO(12, 700);
          let size = 12;
          while (size > 11 && ctx.measureText(s).width > w - vx - 8) { size -= 0.5; ctx.font = MONO(size, 700); }
          mtext(ctx, s, vx, y, red ? RED : cur ? U.blue : INK, { size, weight: cur || red ? 700 : 500 });
        });
      },
    });
    vary(id, 3, {
      height: 206, still: 2.4,
      frame: (ctx, w, h, time) => {
        const p = play(time, 2.4, 2.4), cw = w / 4, bw = cw - 18, r1 = 36, r2 = 118, bh = 40;
        const B = (c, y) => ({ x: c * cw + 9, y, w: bw, h: bh });
        const N = { app: B(0, r1), buf: B(1, r1), th: B(2, r1), ks: B(3, r1), bl: B(2, r2), rp: B(3, r2) };
        const mx = (b) => b.x + b.w / 2, my = (b) => b.y + b.h / 2;
        const E = [
          [[N.app.x + bw, my(N.app)], [N.buf.x, my(N.buf)]],
          [[N.buf.x + bw, my(N.buf)], [N.th.x, my(N.th)]],
          [[N.th.x + bw, my(N.th)], [N.ks.x, my(N.ks)]],
          [[mx(N.th), N.th.y + bh], [mx(N.bl), N.bl.y]],
          [[mx(N.th) - 10, N.th.y], [mx(N.th) - 10, 14], [mx(N.app), 14], [mx(N.app), N.app.y]],
          [[N.bl.x + bw, my(N.bl)], [N.rp.x, my(N.rp)]],
        ];
        const MSG = ['SET order:42 paid', 'SET 실행', 'order:42 = paid', 'offset 1000 → 1024', '+OK', 'offset 1024'];
        const COL = [U.blue, U.blue, U.blue, U.blue, U.purple, U.blue], TGT = ['buf', 'th', 'ks', 'bl', 'app', 'rp'];
        E.forEach((e, i) => {
          if (i < k - 1) arrow(ctx, e, 1, '#adb5bd', { width: 1.4 });
          else if (i > k - 1) C.line(ctx, e, '#f1f3f5', 1);
        });
        const kk = clip(p, 0.2, 1.2);
        const sm = w < 480;
        const sub = { buf: k === 1 && p > 1.2 ? '대기' : '', bl: k >= 4 ? 'offset 1024' : '1MB', rp: k === 6 && p > 1.2 ? 'offset 1024' : 'offset 1000' };
        node(ctx, N.app, '앱', k >= 5 && (k > 5 || p > 1.2) ? '+OK' : '', { size: sm ? 11 : 12, lit: TGT[k - 1] === 'app' && p > 1.2, subCol: U.purple });
        node(ctx, N.buf, '수신 버퍼', sub.buf, { size: sm ? 11 : 12, lit: TGT[k - 1] === 'buf' && p > 1.2, subCol: U.orange });
        node(ctx, N.th, '메인 스레드', '', { size: sm ? 11 : 12, lit: TGT[k - 1] === 'th' && p > 1.2 });
        node(ctx, N.ks, '키 공간', k >= 3 ? 'paid' : '', { size: sm ? 11 : 12, lit: TGT[k - 1] === 'ks' && p > 1.2 });
        node(ctx, N.bl, '복제 백로그', sub.bl, { size: sm ? 11 : 12, lit: TGT[k - 1] === 'bl' && p > 1.2 });
        node(ctx, N.rp, '레플리카', sub.rp, { size: sm ? 11 : 12, lit: TGT[k - 1] === 'rp' && p > 1.2, subCol: k === 5 && p > 1.4 ? RED : null });
        arrow(ctx, E[k - 1], kk, COL[k - 1], { width: 2.2 });
        if (kk > 0.5) lab(ctx, MSG[k - 1], w / 2, 186, COL[k - 1], { size: 12, w });
        if (k === 5 && p > 1.4) lab(ctx, '복제 전', N.rp.x + bw / 2, N.rp.y - 9, RED, { w });
      },
    });
    vary(id, 4, {
      height: 124, still: 2.4,
      frame: (ctx, w, h, time) => {
        const p = play(time, 2.4, 2.4), done = p > 1.2;
        const copies = k < 3 ? 0 : k < 6 ? 1 : done ? 2 : 1, show = k === 3 && !done ? 0 : copies;
        big(ctx, '값이 있는 서버', `${show}대`, 0, 14, k === 5 ? RED : U.blue);
        const x0 = Math.max(130, w * 0.48), pOff = k > 4 || (k === 4 && done) ? 1024 : 1000, rOff = k === 6 && done ? 1024 : 1000;
        [['프라이머리', pOff, 28], ['레플리카', rOff, 64]].forEach(([s, v, y]) => {
          C.text(ctx, s, x0, y, { size: 11, weight: 600, color: U.muted, base: 'middle' });
          mtext(ctx, `offset ${v}`, w - 2, y + 16, k === 5 && s === '레플리카' ? RED : U.strong, { size: 14, weight: 700, align: 'right' });
        });
        if (k >= 5 && (k > 5 || done)) ctag(ctx, '+OK 보냄', 36, 106, U.purple);
        if (k === 5 && done) C.text(ctx, 'offset 차이 24', x0, 108, { size: 12, weight: 700, color: RED, base: 'middle' });
      },
    });
  }));
  [2, 3, 4].forEach((n) => chain('redis-write', n, WSTEPS.map((g) => g[n])));

  // ---------- 4 reconnect: replica at 4.7MB, primary at 5.0MB (partial) or 6.2MB (full) ----------
  [1, 2].forEach((sc) => {
    const id = `redis-resync#${sc}`, full = sc === 2, head = full ? 6.2 : 5.0, gap = (head - 4.7).toFixed(1);
    fast(id, 2, {
      height: 186, still: 5,
      frame: (ctx, w, h, time) => {
        const p = play(time, 5, 5);
        term(ctx, 0, 0, w, h - 2, 'primary / replica');
        logRows(ctx, 14, 32, w - 28, p, [
          { at: 0, text: '> INFO replication', col: U.blue },
          { at: 0.4, text: `master_repl_offset:${head.toFixed(1)}MB`, col: INK },
          { at: 0.7, text: `repl_backlog_first_byte_offset:${(head - 1).toFixed(1)}MB`, col: INK },
          { at: 1.6, text: 'PSYNC <복제 ID> 4.7MB', col: U.blue },
          { at: 2.1, end: 2.7, run: '  ', text: full ? '+FULLRESYNC' : '+CONTINUE', col: full ? RED : U.purple, hi: full ? RED : null, right: full ? '4.7MB 덮어써짐' : '4.7MB 백로그 안', rcol: full ? RED : U.purple },
          { at: 3.1, end: 4.4, run: '  받는 중', text: full ? 'RDB 스냅숏 전체 받음' : `빠진 ${gap}MB 받음`, col: full ? RED : INK },
        ], 21);
      },
    });
    vary(id, 3, {
      height: 230, still: 5,
      frame: (ctx, w, h, time) => {
        const p = play(time, 5, 5), Y = (t) => 52 + t * 34;
        const X = seqCols(ctx, w, ['레플리카', '프라이머리', '복제 백로그'], h - 4);
        smsg(ctx, X, 0, 1, Y(0.2), 'PSYNC 4.7MB', U.blue, clip(p, 0, 0.4), { w });
        smsg(ctx, X, 1, 2, Y(1), '4.7MB 찾기', U.blue, clip(p, 0.7, 1.1), { w });
        smsg(ctx, X, 2, 1, Y(1.8), full ? '덮어써짐' : '있음', full ? RED : U.purple, clip(p, 1.4, 1.8), { dash: true, w });
        smsg(ctx, X, 1, 0, Y(2.8), full ? '+FULLRESYNC' : '+CONTINUE', full ? RED : U.purple, clip(p, 2.1, 2.5), { w });
        smsg(ctx, X, 1, 0, Y(3.8), full ? 'RDB 스냅숏 전체' : `빠진 ${gap}MB`, full ? RED : U.purple, clip(p, 2.8, 3.2), { w });
        if (full) waitBar(ctx, X(0), Y(3.9), Y(4.9), clip(p, 3.2, 4.4));
        if (full && p > 3.6) lab(ctx, 'RDB 적재', X(0) + 10, Y(4.4), U.orange, { align: 'left' });
      },
    });
    vary(id, 4, {
      height: 146, still: 4,
      frame: (ctx, w, h, time) => {
        const p = play(time, 4, 4), v = (head - 4.7) * clip(p, 0.3, 2.6);
        big(ctx, '끊긴 동안 빠진 양', `${v.toFixed(1)}MB`, 0, 14, full && v > 1 ? RED : U.blue);
        const L = 0, R = w - 4, X = hbar(ctx, L, R, 96, v, 2, U.blue, { lim: 1 });
        C.line(ctx, [[X(1), 84], [X(1), 108]], U.strong, 2);
        C.text(ctx, '백로그 1MB', X(1) + 5, 80, { size: 11, weight: 700, color: U.strong, base: 'middle' });
        if (p > 2.8) ctag(ctx, full ? '전체 동기화' : '부분 재동기화', w / 2, 128, full ? RED : U.purple, clip(p, 2.8, 3.1), full);
      },
    });
  });

  // ---------- 5 fork and copy-on-write: pages 2, 5, 7 get copied ----------
  const PFN = ['0x3f2', '0x3f3', '0x4a0', '0x4a1', '0x4a2', '0x51c', '0x51d', '0x51e'], NEW = { 1: '0x7c0', 4: '0x7c1', 6: '0x7c2' }, MOD = [1, 4, 6];
  const FSTEPS = [];
  for (let k = 1; k <= 4; k++) FSTEPS.push(grab(() => {
    const id = 'f';
    vary(id, 2, {
      height: 232, still: 3.4,
      frame: (ctx, w, h, time) => {
        const p = play(time, 3.4, 3.4), tw = (w - 12) / 2, lh = 18, y0 = 52;
        const shown = k === 1 ? Math.ceil(8 * clip(p, 0.2, 2.4)) : 8, childK = k === 2 ? clip(p, 0.4, 2) : 1;
        const copied = (j) => (k === 3 ? p >= 0.6 + MOD.indexOf(j) * 0.8 && MOD.includes(j) : k >= 3 && MOD.includes(j));
        const tbl = (x, title, rows, { dash, dim } = {}) => {
          C.box(ctx, x, 0, tw, h - 34, { dash, r: 6 });
          ctx.fillStyle = U.plot; ctx.fillRect(x + 1, 1, tw - 2, 26);
          C.text(ctx, title, x + tw / 2, 14, { size: 11, weight: 700, color: dim ? U.muted : U.text, align: 'center', base: 'middle' });
          mtext(ctx, '페이지  물리 주소', x + 10, 38, U.muted, { size: 11 });
          rows.forEach(([a, b, col], i) => { if (col === U.orange) { ctx.fillStyle = SOFT[U.orange]; ctx.fillRect(x + 4, y0 + i * lh - 1, tw - 8, lh); } mtext(ctx, a, x + 10, y0 + i * lh + 8, U.muted, { size: 12 }); mtext(ctx, b, x + tw - 12, y0 + i * lh + 8, col, { size: 12, weight: 700, align: 'right' }); });
        };
        const parent = PFN.slice(0, shown).map((f, j) => [`p${j + 1}`, copied(j) ? NEW[j] : f, copied(j) ? U.orange : INK]);
        tbl(0, '부모 페이지 테이블', parent);
        if (k >= 2) {
          const n = k === 2 ? Math.ceil(8 * childK) : 8, dead = k === 4 && p > 0.6;
          ctx.globalAlpha = dead ? 0.45 : 1;
          tbl(tw + 12, dead ? '자식 종료' : '자식 페이지 테이블', PFN.slice(0, n).map((f, j) => [`p${j + 1}`, f, INK]), { dash: dead ? [3, 3] : null, dim: dead });
          ctx.globalAlpha = 1;
        } else C.box(ctx, tw + 12, 0, tw, h - 34, { dash: [3, 3], r: 6 });
        const pages = 8 + (k === 3 ? MOD.filter(copied).length : k === 4 ? (p > 1.2 ? 0 : 3) : 0) - (k === 1 ? 8 - shown : 0);
        C.text(ctx, `물리 페이지 ${pages}개`, 0, h - 14, { size: 12, weight: 700, color: pages > 8 ? U.orange : U.strong, base: 'middle' });
        if (k === 4 && p > 1.2) C.text(ctx, `해제 ${MOD.map((j) => PFN[j]).join(' ')}`, w, h - 14, { size: 11, weight: 700, color: RED, align: 'right', base: 'middle' });
      },
    });
    vary(id, 3, {
      height: k === 3 ? 250 : 190, still: 3.4,
      frame: (ctx, w, h, time) => {
        const p = play(time, 3.4, 3.4), Y = (t) => 52 + t * 40;
        const X = seqCols(ctx, w, ['부모', '커널', '자식', 'dump.rdb'], h - 4);
        if (k === 1) {
          smsg(ctx, X, 0, 1, Y(0.2), '페이지 1~8 쓰기', U.blue, clip(p, 0, 0.6), { w });
          ctag(ctx, '8페이지', X(1), Y(1.3), INK, clip(p, 0.9, 1.2));
          act(ctx, X(0), Y(0.2), lerp(Y(0.2), Y(3), clip(p, 0, 2.4)), U.blue);
        } else if (k === 2) {
          smsg(ctx, X, 0, 1, Y(0.2), 'fork()', U.blue, clip(p, 0, 0.5), { w });
          smsg(ctx, X, 1, 2, Y(1.1), '페이지 테이블 복사', U.purple, clip(p, 0.7, 1.3), { w });
          ctag(ctx, '같은 8페이지', X(2), Y(2.2), U.purple, clip(p, 1.6, 2));
        } else if (k === 3) {
          smsg(ctx, X, 2, 3, Y(0.2), 'RDB 쓰기', U.blue, clip(p, 0, 0.4), { w });
          act(ctx, X(3), Y(0.3), lerp(Y(0.3), Y(4.7), clip(p, 0.2, 3)), U.blue);
          MOD.forEach((j, i) => {
            const t = 0.5 + i * 0.85, y = Y(1 + i * 1.3);
            smsg(ctx, X, 0, 1, y, `SET → 페이지 ${j + 1}`, U.blue, clip(p, t, t + 0.35), { w });
            ctag(ctx, `${j + 1} 복사`, X(1), y + 24, U.orange, clip(p, t + 0.35, t + 0.6));
          });
        } else {
          smsg(ctx, X, 2, 3, Y(0.2), '저장 끝', U.blue, clip(p, 0, 0.4), { w });
          smsg(ctx, X, 2, 1, Y(1), 'exit', INK, clip(p, 0.6, 1), { w });
          ctag(ctx, '옛 2, 5, 7 해제', X(1), Y(2), RED, clip(p, 1.3, 1.7));
        }
      },
    });
    vary(id, 4, {
      height: 140, still: 3.4,
      frame: (ctx, w, h, time) => {
        const p = play(time, 3.4, 3.4);
        const n = k === 1 ? Math.ceil(8 * clip(p, 0.2, 2.4)) : k === 2 ? 8 : k === 3 ? 8 + MOD.filter((j, i) => p >= 0.6 + i * 0.8).length : (p > 1.2 ? 8 : 11);
        big(ctx, '물리 페이지', `${n}개`, 0, 14, n > 8 ? U.orange : U.blue);
        const note = k === 2 ? 'fork 뒤에도 +0' : k === 3 && n > 8 ? `+${n - 8} 복사` : k === 4 && p > 1.2 ? '옛 3개 해제' : '';
        if (note) C.text(ctx, note, w - 2, 48, { size: 13, weight: 700, color: k === 4 ? RED : k === 3 ? U.orange : U.purple, align: 'right', base: 'middle' });
        const cw = Math.min(30, (w - 4) / 11 - 4);
        for (let j = 0; j < 11; j++) {
          const x = j * (cw + 4), y = 100;
          if (j < Math.min(n, 8)) { ctx.fillStyle = U.blue; ctx.fillRect(x, y, cw, 24); }
          else if (j < n) { ctx.fillStyle = U.orange; ctx.fillRect(x, y, cw, 24); }
          else if (k === 4 && p > 1.2 && j >= 8) C.box(ctx, x, y, cw, 24, { stroke: RED, dash: [3, 3], r: 3 });
          else C.box(ctx, x, y, cw, 24, { r: 3 });
        }
      },
    });
  }));
  [2, 3, 4].forEach((n) => chain('redis-fork', n, FSTEPS.map((g) => g[n])));

  // ---------- 6 failover ----------
  fast('redis-failover#2', 2, {
    height: 186, still: 5.2,
    frame: (ctx, w, h, time) => {
      const p = play(time, 5.2, 5.2);
      term(ctx, 0, 0, w, h - 2, 'sentinel 1');
      logRows(ctx, 14, 32, w - 28, p, [
        { at: 0, end: 2, wait: true, text: 'PING 무응답 30초' },
        { at: 2.1, text: '+sdown master mymaster', col: U.orange },
        { at: 2.7, text: '+odown master mymaster #quorum 2/2', col: RED },
        { at: 3.3, text: '+try-failover master mymaster', col: INK },
        { at: 3.9, text: '+vote-for-leader sentinel-1', col: U.purple },
        { at: 4.5, text: '+elected-leader master mymaster', col: U.blue, hi: U.blue },
      ], 22);
    },
  });
  vary('redis-failover#2', 3, {
    height: 188, still: 5,
    frame: (ctx, w, h, time) => {
      const p = play(time, 5, 5), sm = w < 480, pw = Math.min(90, w * 0.25), sw = Math.min(110, w * 0.31), sx = pw + Math.min(80, w * 0.15), bh = 40;
      // Sentinel 1 sits in the middle row so both voters are next to it.
      const S = { 2: { x: sx, y: 4, w: sw, h: bh }, 1: { x: sx, y: 74, w: sw, h: bh }, 3: { x: sx, y: 144, w: sw, h: bh } }, P = { x: 0, y: 74, w: pw, h: bh };
      const tx = sx + sw + 8, mid = (n) => S[n].y + bh / 2;
      node(ctx, P, '프라이머리', '응답 없음', { bad: true, size: sm ? 11 : 12 });
      [1, 2].forEach((n, i) => {
        const a = [sx, mid(n)], b = [pw + 6, P.y + bh / 2 + (n === 1 ? 6 : -6)], k = clip(p, 0.1 + i * 0.3, 0.9 + i * 0.3);
        if (k <= 0) return;
        const e = [lerp(a[0], b[0], k * 0.75), lerp(a[1], b[1], k * 0.75)];
        C.line(ctx, [a, e], U.blue, 1.4);
        if (k >= 1) cross(ctx, e[0], e[1]);
      });
      if (p > 1.2) lab(ctx, 'PING', (pw + sx) / 2 + 6, mid(1) + 16, U.blue);
      const xa = sx + sw * 0.25, xb = sx + sw * 0.45, xv = sx + sw * 0.75;
      arrow(ctx, [[xa, S[1].y], [xa, S[2].y + bh]], clip(p, 1.6, 2), U.blue, { width: 1.6 });
      arrow(ctx, [[xb, S[2].y + bh], [xb, S[1].y]], clip(p, 2.1, 2.5), U.purple, { width: 1.6 });
      arrow(ctx, [[xv, S[2].y + bh], [xv, S[1].y]], clip(p, 3, 3.5), U.purple, { width: 1.6 });
      arrow(ctx, [[xv, S[3].y], [xv, S[1].y + bh]], clip(p, 3, 3.5), U.purple, { width: 1.6 });
      const leader = p > 3.8;
      [2, 1, 3].forEach((n) => node(ctx, S[n], `Sentinel ${n}`, '', { lit: n === 1 && leader, size: sm ? 11 : 12 }));
      const tag = (n, s, col, k, bad) => { if (k <= 0) return; ctx.font = U.font(11, 700); ctag(ctx, s, tx + (ctx.measureText(s).width + 14) / 2, mid(n), col, k, bad); };
      if (p < 2.6) tag(1, 'SDOWN', U.orange, clip(p, 1, 1.3));
      else if (!leader) tag(1, 'ODOWN', RED, clip(p, 2.6, 2.9), true);
      else tag(1, '리더', U.blue, clip(p, 3.8, 4.1));
      if (p < 3.3) tag(2, 'SDOWN', U.orange, clip(p, 1.3, 1.6)); else tag(2, '투표', U.purple, clip(p, 3.3, 3.6));
      tag(3, '투표', U.purple, clip(p, 3.3, 3.6));
    },
  });
  vary('redis-failover#2', 4, {
    height: 132, still: 5,
    frame: (ctx, w, h, time) => {
      const p = play(time, 5, 5), s = Math.round(30 * clip(p, 0, 2.2));
      big(ctx, 'PING 무응답', `${s}초`, 0, 14, s >= 30 ? U.orange : U.strong);
      const x = Math.max(150, w * 0.5);
      [['SDOWN', U.orange, 2.3], ['ODOWN 쿼럼 2', RED, 3], ['리더 Sentinel 1', U.blue, 3.7]].forEach(([t, col, at], i) => {
        const k = clip(p, at, at + 0.3);
        if (k <= 0) return;
        ctx.font = U.font(11, 700);
        const cw = ctx.measureText(t).width + 14;
        ctag(ctx, t, x + cw / 2, 20 + i * 34, col, k, col === RED);
      });
    },
  });

  // Scene 3: replica 1 is promoted; 961~1000 is gone.
  fast('redis-failover#3', 2, {
    height: 184, still: 4.6,
    frame: (ctx, w, h, time) => {
      const p = play(time, 4.6, 4.6);
      term(ctx, 0, 0, w, h - 2, 'sentinel 1');
      logRows(ctx, 14, 32, w - 28, p, [
        { at: 0, text: '+selected-slave replica-1', col: INK, right: 'offset 960' },
        { at: 0.6, text: '+failover-state-send-slaveof-noone', col: INK },
        { at: 1.2, text: '+promoted-slave replica-1', col: U.blue },
        { at: 1.8, text: '+switch-master mymaster replica-1', col: U.blue },
        { at: 2.6, text: '> GET order:42', col: U.blue },
        { at: 3, end: 3.6, run: '  ', text: '(nil)', col: RED, hi: RED, right: '961~1000 유실', rcol: RED },
      ], 22);
    },
  });
  vary('redis-failover#3', 3, {
    height: 196, still: 4.4,
    frame: (ctx, w, h, time) => {
      const p = play(time, 4.4, 4.4), bw = Math.min(110, w * 0.32), bh = 44, sm = w < 480;
      const S = { x: 0, y: 10, w: bw, h: bh }, O = { x: 0, y: 132, w: bw, h: bh }, R1 = { x: w - bw, y: 10, w: bw, h: bh }, R2 = { x: w - bw, y: 132, w: bw, h: bh };
      const up = p > 1.2;
      arrow(ctx, [[S.x + bw, 26], [R1.x, 26]], clip(p, 0.2, 1), U.blue, { width: 1.8 });
      if (p > 0.6) lab(ctx, 'REPLICAOF NO ONE', w / 2, 14, U.blue, { w });
      arrow(ctx, [[S.x + bw, 44], [R2.x, R2.y + 14]], clip(p, 1.6, 2.4), U.blue, { width: 1.6 });
      if (p > 2.1) lab(ctx, 'REPLICAOF', w / 2, 96, U.blue);
      arrow(ctx, [[R1.x + bw / 2, R1.y + bh], [R1.x + bw / 2, R2.y]], clip(p, 2.6, 3.1), U.purple, { width: 1.6, dash: [4, 3] });
      node(ctx, S, 'Sentinel 1', '리더', { size: sm ? 11 : 12 });
      node(ctx, O, '옛 프라이머리', p > 3.3 ? '961~1000 유실' : 'offset 1000', { bad: true, size: sm ? 11 : 12 });
      node(ctx, R1, up ? '새 프라이머리' : '레플리카 1', 'offset 960', { lit: up, size: sm ? 11 : 12 });
      node(ctx, R2, '레플리카 2', p > 2.4 ? '새 프라이머리 따름' : 'offset 940', { size: sm ? 11 : 12 });
    },
  });
  vary('redis-failover#3', 4, {
    height: 132, still: 3.4,
    frame: (ctx, w, h, time) => {
      const p = play(time, 3.4, 3.4), gone = p > 1.4;
      big(ctx, gone ? '새 프라이머리에 없는 쓰기' : '새 프라이머리 offset', gone ? '961~1000' : '960', 0, 14, gone ? RED : U.blue);
      const L = 0, R = w - 4, X = (v) => L + ((v - 900) / 100) * (R - L);
      C.box(ctx, L, 92, R - L, 16, { r: 3 });
      ctx.fillStyle = '#ced4da'; ctx.fillRect(L + 1, 93, X(960) - L, 14);
      if (gone) { const k = clip(p, 1.4, 2); ctx.fillStyle = SOFT[RED]; ctx.fillRect(X(960), 93, (X(1000) - X(960)) * k, 14); ctx.fillStyle = C.hatch(ctx, RED); ctx.fillRect(X(960), 93, (X(1000) - X(960)) * k - 1, 14); }
      [[900, 'left'], [960, 'center'], [1000, 'right']].forEach(([v, a]) => C.text(ctx, String(v), X(v), 122, { size: 11, color: U.muted, align: a, base: 'middle' }));
    },
  });

  // ---------- WAIT ----------
  fast('redis-wait', 2, {
    height: 150, still: 4.2,
    frame: (ctx, w, h, time) => {
      const p = play(time, 4.2, 4.2);
      term(ctx, 0, 0, w, h - 2, 'redis-cli');
      logRows(ctx, 14, 32, w - 28, p, [
        { at: 0, text: '> SET order:42 paid', col: U.blue },
        { at: 0.4, text: 'OK', col: U.purple },
        { at: 1.1, text: '> WAIT 1 100', col: U.blue },
        { at: 1.4, end: 3.1, wait: true, text: '  대기' },
        { at: 3.2, text: '(integer) 1', col: U.purple, right: '확인한 레플리카' },
      ], 22);
      if (p > 1.4) C.text(ctx, '최대 100ms', w - 14, 32 + 3 * 22 + 11, { size: 11, weight: 700, color: U.orange, align: 'right', base: 'middle' });
    },
  });
  const WMSG = [[0, 1, 'SET order:42 paid', U.blue], [1, 0, '+OK', U.purple], [1, 2, 'SET order:42 paid', U.blue], [0, 1, 'WAIT 1 100', U.blue],
    [1, 2, 'REPLCONF GETACK', U.blue], [2, 1, 'REPLCONF ACK 1024', U.purple], [1, 0, ':1', U.purple]];
  vary('redis-wait', 3, {
    height: 236, still: 6,
    frame: (ctx, w, h, time) => {
      const p = play(time, 6, 6), bw = Math.min(110, w / 3 - 12), g = (w - 3 * bw) / 2, bh = 40, y = 6;
      const B = [0, 1, 2].map((c) => ({ x: c * (bw + g), y, w: bw, h: bh })), cur = Math.min(6, Math.floor(p / 0.8));
      const wk = clip(p, 3 * 0.8 + 0.4, 6 * 0.8 + 0.4);
      [0, 1].forEach((c) => {
        const a = B[c].x + bw, b = B[c + 1].x;
        C.line(ctx, [[a, y + 14], [b, y + 14]], U.grid, 1); C.line(ctx, [[a, y + 26], [b, y + 26]], U.grid, 1);
      });
      const [fa, fb, , col] = WMSG[cur], kk = clip(p - cur * 0.8, 0, 0.6), fwd = fb > fa, c = Math.min(fa, fb);
      const ly = y + (fwd ? 14 : 26), x0 = fwd ? B[c].x + bw : B[c + 1].x, x1 = fwd ? B[c + 1].x : B[c].x + bw;
      if (p < 7 * 0.8) arrow(ctx, [[x0, ly], [x1, ly]], kk, col, { width: 2.2 });
      ['앱', '프라이머리', '레플리카'].forEach((s, i) => node(ctx, B[i], s, '', { size: w < 480 ? 11 : 12 }));
      if (wk > 0 && wk < 1) { ctx.fillStyle = C.hatch(ctx, U.orange); ctx.fillRect(B[0].x, y + bh + 4, bw * wk, 8); }
      if (wk > 0 && wk < 1) C.text(ctx, '대기 최대 100ms', B[0].x, y + bh + 22, { size: 11, weight: 700, color: U.orange, base: 'middle' });
      const NM = ['앱', '프라이머리', '레플리카'];
      WMSG.forEach(([a, b, s, cl], i) => {
        if (p < i * 0.8) return;
        const yy = 86 + i * 21, on = i === cur && p < 7 * 0.8;
        ctx.globalAlpha = clip(p, i * 0.8, i * 0.8 + 0.3);
        if (on) { ctx.fillStyle = SOFT[cl]; ctx.fillRect(0, yy - 10, w, 20); }
        C.text(ctx, `${i + 1}`, 8, yy, { size: 11, weight: 700, color: cl, align: 'center', base: 'middle' });
        C.text(ctx, `${NM[a]} → ${NM[b]}`, 22, yy, { size: 11, color: U.muted, base: 'middle' });
        mtext(ctx, s, w - 4, yy, cl, { size: 12, weight: 700, align: 'right' });
        ctx.globalAlpha = 1;
      });
    },
  });
  vary('redis-wait', 4, {
    height: 140, still: 4,
    frame: (ctx, w, h, time) => {
      const p = play(time, 4, 4), wk = clip(p, 0.4, 2.6), ack = p >= 2.6;
      big(ctx, '확인한 레플리카', ack ? ':1' : ':0', 0, 14, ack ? U.purple : U.strong);
      const L = 0, R = w - 4, y = 106, X = (f) => L + f * (R - L), stop = 0.55;
      C.box(ctx, L, y - 8, R - L, 16, { r: 3 });
      if (wk > 0) { ctx.fillStyle = C.hatch(ctx, U.orange); ctx.fillRect(L + 1, y - 7, X(stop * wk) - L, 14); }
      C.line(ctx, [[R - 1, y - 14], [R - 1, y + 14]], U.strong, 2);
      C.text(ctx, '100ms', R - 4, y - 20, { size: 11, weight: 700, color: U.strong, align: 'right', base: 'middle' });
      C.text(ctx, 'WAIT 1 100 대기', L, y - 20, { size: 11, weight: 700, color: U.orange, base: 'middle' });
      if (ack) C.text(ctx, 'ACK', X(stop) + 6, y, { size: 11, weight: 700, color: U.purple, base: 'middle' });
    },
  });

  // ---------- min-replicas-to-write ----------
  fast('redis-minrep', 2, {
    height: 176, still: 3.8,
    frame: (ctx, w, h, time) => {
      const p = play(time, 3.8, 3.8);
      term(ctx, 0, 0, w, h - 2, 'redis-cli');
      logRows(ctx, 14, 32, w - 28, p, [
        { at: 0, text: '> INFO replication', col: U.blue },
        { at: 0.4, text: 'min_slaves_good_slaves:0', col: RED },
        { at: 1.2, text: '> SET order:42 paid', col: U.blue },
        { at: 1.6, end: 2.2, run: '  ', text: '(error) NOREPLICAS', col: RED, hi: RED },
        { at: 2.2, text: 'Not enough good replicas', col: RED },
        { at: 2.3, text: 'to write.', col: RED },
      ], 22);
    },
  });
  vary('redis-minrep', 3, {
    height: 170, still: 3.4,
    frame: (ctx, w, h, time) => {
      const p = play(time, 3.4, 3.4), bw = Math.min(110, w / 3 - 24), g = (w - 3 * bw) / 2, bh = 44, sm = w < 480;
      const A = { x: 0, y: 24, w: bw, h: bh }, P = { x: bw + g, y: 24, w: bw, h: bh }, K = { x: 2 * (bw + g), y: 24, w: bw, h: bh }, Rp = { x: bw + g, y: 120, w: bw, h: 40 };
      C.line(ctx, [[P.x + bw / 2, P.y + bh], [P.x + bw / 2, Rp.y]], RED, 1.2);
      arrow(ctx, [[A.x + bw, 38], [P.x, 38]], clip(p, 0.2, 0.8), U.blue, { width: 1.8 });
      if (p > 0.5) lab(ctx, 'SET', (A.x + bw + P.x) / 2, 26, U.blue);
      C.line(ctx, [[P.x + bw, 46], [K.x, 46]], U.grid, 1);
      if (p > 1.1) cross(ctx, (P.x + bw + K.x) / 2, 46);
      arrow(ctx, [[P.x, 56], [A.x + bw, 56]], clip(p, 1.5, 2.1), RED, { width: 1.8 });
      if (p > 1.9) lab(ctx, '-NOREPLICAS', A.x + bw / 2 + g / 2, 82, RED, { w });
      node(ctx, A, '앱', '', { size: sm ? 11 : 12 });
      node(ctx, P, '프라이머리', 'min-replicas 1', { size: sm ? 11 : 12 });
      node(ctx, K, '키 공간', '', { size: sm ? 11 : 12, dash: [3, 3] });
      node(ctx, Rp, '레플리카', 'ACK 없음', { bad: true, size: sm ? 11 : 12 });
      if (p > 0.9) lab(ctx, '확인 0대', P.x + bw / 2 + 8, (P.y + bh + Rp.y) / 2, RED, { align: 'left', w });
    },
  });
  vary('redis-minrep', 4, {
    height: 130, still: 3,
    frame: (ctx, w, h, time) => {
      const p = play(time, 3, 3);
      big(ctx, '확인한 레플리카', '0 / 1', 0, 14, RED);
      C.text(ctx, 'min-replicas-to-write 1', 0, 86, { size: 11, weight: 600, color: U.muted, base: 'middle' });
      C.stamp(ctx, Math.min(w - 70, Math.max(220, w * 0.6)), 48, '-NOREPLICAS', 'bad', clip(p, 1, 1.5));
      if (p > 1.6) C.text(ctx, 'SET 거절', 0, 112, { size: 12, weight: 700, color: RED, base: 'middle' });
    },
  });
})();
