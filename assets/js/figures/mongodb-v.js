// Versions v2..v4 of the MongoDB post figures (v1 is mongodb.js). v2 real output (mongosh, logs, explain),
// v3 flow (sequence or node graph), v4 one metric. hwa.defaults picks the version each figure shows in the post.
(() => {
  const U = hwa.ui, C = hwa.cv;
  const clip = (t, a, b) => Math.max(0, Math.min(1, (t - a) / (b - a)));
  const ease = (t, a, b) => hwa.smooth((t - a) / (b - a));
  const lerp = (a, b, k) => a + (b - a) * k;
  const play = (time, T, hold = 2.5) => Math.min(time % (T + hold), T);
  const vary = (id, n, o) => hwa.variant(`mongodb-${id}`, n, o);
  // Terminal versions play 1.3 times faster than the shared pace.
  const fast = (id, n, o) => vary(id, n, { ...o, still: o.still / 1.3, frame: (ctx, w, h, t) => o.frame(ctx, w, h, t * 1.3) });
  const num = (n) => Math.round(n).toLocaleString('en-US');
  const RED = U.tones.bad[1], INK = '#495057', NBLUE = '#1864ab', NORANGE = '#d9480f';
  const SOFT = { [U.blue]: '#e7f5ff', [U.purple]: '#f3f0ff', [INK]: '#f1f3f5', [U.orange]: '#fff4e6', [RED]: '#fff5f5', [NORANGE]: '#fff4e6', [NBLUE]: '#e7f5ff' };
  const MONO = (size = 12, weight = 500) => `${weight} ${size}px "JetBrains Mono", ui-monospace, Menlo, monospace`;
  const mtext = (ctx, s, x, y, col, { size = 12, weight = 500, align = 'left' } = {}) => {
    ctx.font = MONO(size, weight); ctx.fillStyle = col; ctx.textAlign = align; ctx.textBaseline = 'middle'; ctx.fillText(s, x, y);
  };
  const dots = (p) => '.'.repeat(1 + (Math.floor(p * 3) % 3));
  const tw = (ctx, s, size, weight = 700) => { ctx.font = U.font(size, weight); return ctx.measureText(s).width; };
  const redFill = (ctx, x, y, w, h) => { if (w <= 0) return; ctx.fillStyle = '#fee2e2'; ctx.fillRect(x, y, w, h); ctx.fillStyle = C.hatch(ctx, '#fca5a5'); ctx.fillRect(x, y, w, h); };
  const lbl = (ctx, s, x, y, { size = 11, weight = 700, color = U.text, align = 'left' } = {}) => {
    const ww = tw(ctx, s, size, weight), x0 = align === 'center' ? x - ww / 2 : align === 'right' ? x - ww : x;
    ctx.fillStyle = '#fff'; ctx.fillRect(x0 - 3, y - size * 0.72, ww + 6, size * 1.44);
    C.text(ctx, s, x, y, { size, weight, color, align, base: 'middle' });
  };

  // ---------- v2 parts: a light terminal window and its log lines ----------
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
        const col = r.col || U.orange;
        mtext(ctx, r.text, x, yy, col, { weight: 700 });
        ctx.font = MONO(12, 700);
        const x0 = x + ctx.measureText(r.text).width + 8, full = Math.min(90, w - (x0 - x) - 4), ww = full * clip(p, r.at, r.end);
        if (ww > 1) { ctx.fillStyle = C.hatch(ctx, col); ctx.fillRect(x0, yy - 5, ww, 10); ctx.strokeStyle = col; ctx.lineWidth = 1; ctx.strokeRect(x0 + 0.5, yy - 4.5, ww - 1, 9); }
      } else {
        const running = r.end !== undefined && p < r.end;
        mtext(ctx, running ? r.run + dots(p) : r.text, x, yy, running ? U.muted : r.col || INK, { weight: running ? 500 : 700 });
        if (r.right && !running) mtext(ctx, r.right, x + w, yy, r.rcol || U.muted, { size: 11, align: 'right', weight: r.rcol ? 700 : 500 });
      }
      ctx.globalAlpha = 1;
    });
  };
  // A whole terminal version: rows(p) may depend on the playhead for counters.
  // Height fits the rows; h is ignored.
  const TERM = (id, { title, T, rows, lh = 20 }) => fast(id, 2, {
    height: 42 + (typeof rows === 'function' ? rows(1e9) : rows).length * lh, still: T + 0.4,
    frame: (ctx, w, hh, time) => {
      const p = play(time, T);
      term(ctx, 0, 0, w, hh - 2, title);
      logRows(ctx, 14, 30, w - 28, p, typeof rows === 'function' ? rows(p) : rows, lh);
    },
  });

  // ---------- v3 parts: sequence diagram ----------
  // items: ['m', y, from, to, text, col, dash] ['x', y, from, to, text] ['n', y, col, text, color, align]
  //        ['a', y0, y1, col, color, steps]. Items appear in list order, one per ST seconds.
  const ST = 0.75;
  const seqDraw = (ctx, w, h, cols, items, p, down = []) => {
    const n = cols.length, X = (c) => (w / n) * (c + 0.5), bw = Math.min(w / n - 8, 130);
    cols.forEach((s, c) => {
      const off = down.includes(c);
      ctx.save(); if (off) ctx.setLineDash([4, 3]);
      C.line(ctx, [[X(c), 32], [X(c), h - 4]], off ? '#fca5a5' : '#dee2e6', 1);
      ctx.restore();
      if (off) { ctx.save(); ctx.beginPath(); ctx.roundRect(X(c) - bw / 2, 2, bw, 30, 8); ctx.clip(); redFill(ctx, X(c) - bw / 2, 2, bw, 30); ctx.restore(); }
      C.card(ctx, { x: X(c) - bw / 2, y: 2, w: bw, h: 30, t: s, size: 11 }, { fill: off ? 'transparent' : '#fff', stroke: off ? RED : U.grid, dash: off ? [3, 3] : null });
    });
    const small = w < 480, fs = small ? 11 : 12;
    items.forEach((it, i) => {
      const t0 = i * ST;
      if (it[0] === 'a') {
        const [, y0, y1, c, col = U.orange, steps = 3] = it, k = clip(p, t0, t0 + steps * ST);
        if (k <= 0) return;
        ctx.fillStyle = SOFT[col] || '#fff'; ctx.fillRect(X(c) - 6, y0, 12, (y1 - y0) * k);
        ctx.strokeStyle = col; ctx.lineWidth = 1; ctx.strokeRect(X(c) - 5.5, y0 + 0.5, 11, (y1 - y0) * k - 1);
        return;
      }
      const k = clip(p, t0, t0 + 0.4);
      if (k <= 0) return;
      if (it[0] === 'm' || it[0] === 'x') {
        const [kind, y, a, b, s, col0 = U.blue, dash] = it, col = kind === 'x' ? RED : col0, d = b > a ? 1 : -1;
        const x0 = X(a) + 7 * d, x1 = X(b) - (kind === 'x' ? 18 : 7) * d;
        if (kind === 'x') {
          C.line(ctx, [[x0, y], [lerp(x0, x1, k), y]], col, 1.8);
          if (k >= 1) [[1, 1], [1, -1]].forEach(([q, r]) => C.line(ctx, [[x1 - 5 * q, y - 5 * r], [x1 + 5 * q, y + 5 * r]], col, 2));
        } else C.arrow(ctx, [[x0, y], [x1, y]], k, col, { width: 1.7, dash: dash ? [5, 3] : null });
        const hw = tw(ctx, s, fs) / 2 + 3, mx = Math.max(hw, Math.min(w - hw, (x0 + x1) / 2));
        ctx.globalAlpha = k; lbl(ctx, s, mx, y - 9, { size: fs, color: col }); ctx.globalAlpha = 1;
      } else if (it[0] === 'n') {
        const [, y, c, s, col = U.strong, align = 'center'] = it;
        const x = X(c) + (align === 'left' ? 12 : align === 'right' ? -12 : 0), ww = tw(ctx, s, fs);
        const xc = align === 'center' ? Math.max(ww / 2 + 3, Math.min(w - ww / 2 - 3, x)) : x;
        ctx.globalAlpha = k; lbl(ctx, s, xc, y, { size: fs, color: col, align }); ctx.globalAlpha = 1;
      }
    });
  };
  const SEQ = (id, { cols, items, h, down }) => {
    const T = items.length * ST + 0.4;
    vary(id, 3, { height: h, still: T + 0.2, frame: (ctx, w, hh, time) => seqDraw(ctx, w, hh, cols, items, play(time, T), down) });
  };

  // ---------- v3 parts: node graph ----------
  const node = (ctx, b, t, s, { lit, dim, bad, col, size = 12 } = {}) => {
    if (bad) { ctx.save(); ctx.beginPath(); ctx.roundRect(b.x, b.y, b.w, b.h, 8); ctx.clip(); redFill(ctx, b.x, b.y, b.w, b.h); ctx.restore(); }
    C.box(ctx, b.x, b.y, b.w, b.h, { fill: bad ? 'transparent' : '#fff', stroke: bad ? RED : lit ? U.accent : col || '#ced4da', dash: bad || dim ? [3, 3] : null });
    if (lit) { ctx.beginPath(); ctx.roundRect(b.x + 1, b.y + 1, b.w - 2, b.h - 2, 8); ctx.strokeStyle = U.accent; ctx.lineWidth = 2; ctx.stroke(); }
    const cy = b.y + b.h / 2, tc = bad ? RED : dim ? U.muted : U.strong;
    C.text(ctx, t, b.x + b.w / 2, s ? cy - 8 : cy, { size, weight: 700, color: tc, align: 'center', base: 'middle' });
    if (s) C.text(ctx, s, b.x + b.w / 2, cy + 9, { size: 11, weight: 600, color: bad ? RED : col && col !== '#ced4da' ? col : U.text, align: 'center', base: 'middle' });
  };
  const chipAt = (ctx, pts, k, s, col) => {
    if (k <= 0 || k >= 1) return;
    const [x, y] = C.pathAt(pts, k).pop(), cw = tw(ctx, s, 11) + 12;
    ctx.beginPath(); ctx.roundRect(x - cw / 2, y - 9, cw, 18, 9); ctx.fillStyle = col; ctx.fill();
    C.text(ctx, s, x, y + 0.5, { size: 11, weight: 700, color: '#fff', align: 'center', base: 'middle' });
  };
  const cx = (b) => b.x + b.w / 2, cy = (b) => b.y + b.h / 2;

  // ---------- v4 parts ----------
  const big = (ctx, label, value, x, y, col, align = 'left') => {
    C.text(ctx, label, x, y, { size: 12, weight: 600, color: U.muted, align, base: 'middle' });
    C.text(ctx, value, x, y + 34, { size: 40, weight: 700, color: col, align, base: 'middle' });
  };
  const gauge = (ctx, gx, gy, r, f, col, value, label) => {
    ctx.lineCap = 'butt';
    ctx.beginPath(); ctx.arc(gx, gy, r, Math.PI, Math.PI * 2); ctx.strokeStyle = U.cell; ctx.lineWidth = 16; ctx.stroke();
    if (f > 0) { ctx.beginPath(); ctx.arc(gx, gy, r, Math.PI, Math.PI + Math.PI * Math.min(1, f)); ctx.strokeStyle = col; ctx.stroke(); }
    C.text(ctx, value, gx, gy - 16, { size: 30, weight: 700, color: col, align: 'center', base: 'middle' });
    if (label) C.text(ctx, label, gx, gy + 14, { size: 12, weight: 600, color: U.muted, align: 'center', base: 'middle' });
  };
  // Row of member cells; state per cell: '' normal, 'bad' red hatch, 'wait' orange hatch, 'lit' blue.
  const cells = (ctx, x, y, cw, ch, names, states, subs = []) => names.forEach((s, i) => {
    const bx = x + i * (cw + 8), st = states[i];
    if (st === 'bad') redFill(ctx, bx, y, cw, ch);
    if (st === 'wait') { ctx.fillStyle = C.hatch(ctx, '#ffc078'); ctx.fillRect(bx, y, cw, ch); }
    C.box(ctx, bx, y, cw, ch, { fill: st ? 'transparent' : '#fff', stroke: st === 'bad' ? RED : st === 'wait' ? U.orange : st === 'lit' ? U.accent : '#ced4da', r: 6 });
    if (st === 'lit') { ctx.beginPath(); ctx.roundRect(bx + 1, y + 1, cw - 2, ch - 2, 6); ctx.strokeStyle = U.accent; ctx.lineWidth = 2; ctx.stroke(); }
    const col = st === 'bad' ? RED : st === 'wait' ? NORANGE : U.strong;
    C.text(ctx, s, bx + cw / 2, subs[i] ? y + ch / 2 - 8 : y + ch / 2, { size: 11, weight: 700, color: col, align: 'center', base: 'middle' });
    if (subs[i]) C.text(ctx, subs[i], bx + cw / 2, y + ch / 2 + 9, { size: 11, weight: 600, color: col, align: 'center', base: 'middle' });
  });

  // ================= connection pool =================
  [[1, 100, 24764], [2, 10, 3600]].forEach(([sc, max, top]) => {
    const id = `pool#${sc}`, small100 = sc === 1;
    const cnt = (p, a, b) => lerp(210, top, ease(p, a, b));
    TERM(id, {
      h: small100 ? 172 : 192, title: `maxPoolSize ${max}, 파드 300`, T: 5,
      rows: (p) => [
        { at: 0, text: '> db.serverStatus().connections', col: U.blue },
        { at: 0.5, text: '{ current: 210 }', right: '파드 30' },
        { at: 1.4, text: '> db.serverStatus().connections', col: U.blue },
        ...(small100 ? [] : [{ at: 1.9, end: 4.1, wait: true, text: '  앱 풀 대기열' }]),
        { at: 2, text: `{ current: ${num(cnt(p, 2, 4))}, active: 922 }`, col: small100 ? RED : INK, hi: p >= 4 ? (small100 ? RED : U.blue) : null, right: p >= 4 ? '몰림 뒤' : '' },
        ...(small100 ? [{ at: 4.4, text: '  maxIdleTimeMS: 0', right: '닫지 않음', rcol: RED }] : []),
      ],
    });
    SEQ(id, {
      cols: ['앱 요청', '드라이버 풀', '프라이머리'], h: 262,
      items: small100 ? [
        ['m', 62, 0, 1, '요청 몰림', U.orange],
        ['m', 96, 1, 2, '연결 열기 × 80'],
        ['m', 140, 0, 1, '몰림 끝', INK, true],
        ['x', 174, 1, 2, '닫기 없음'],
        ['n', 210, 2, '열린 연결 24,764', RED],
        ['n', 240, 2, '일하는 연결 약 900', NBLUE],
      ] : [
        ['m', 62, 0, 1, '요청 몰림', U.orange],
        ['m', 96, 1, 2, '연결 열기 × 10'],
        ['a', 118, 180, 1, U.orange, 3],
        ['m', 128, 0, 1, '11번째 요청', U.orange],
        ['n', 152, 1, '풀 대기열', NORANGE, 'left'],
        ['m', 180, 1, 2, '빈 연결로 전송'],
        ['n', 210, 2, '열린 연결 3,600', U.strong],
        ['n', 240, 2, '일하는 연결 약 900', NBLUE],
      ],
    });
    vary(id, 4, {
      height: 150, still: 4.6,
      frame: (ctx, w, h, time) => {
        const p = play(time, 4.4), n = cnt(p, 0.3, 3.3), col = small100 ? RED : U.strong;
        big(ctx, '열린 연결', num(n), 0, 18, col);
        const y = 104, X = (v) => (v / 30000) * w;
        C.box(ctx, 0, y, w, 18, { r: 4 });
        const wk = Math.min(n, 922);
        ctx.fillStyle = U.blue; ctx.fillRect(1, y + 1, X(wk), 16);
        if (n > 922) {
          if (small100) redFill(ctx, X(922) + 1, y + 1, X(n - 922), 16);
          else { ctx.fillStyle = '#ced4da'; ctx.fillRect(X(922) + 1, y + 1, X(n - 922), 16); }
        }
        C.text(ctx, '일하는 연결 약 900', 0, y + 34, { size: 11, weight: 700, color: NBLUE, base: 'middle' });
        C.text(ctx, '3만', w, y - 10, { size: 11, color: U.muted, align: 'right', base: 'middle' });
        if (p >= 3.3 && small100) C.text(ctx, '대기 연결 약 2만 4천', w, y + 34, { size: 12, weight: 700, color: RED, align: 'right', base: 'middle' });
        if (p >= 3.3 && !small100) C.text(ctx, '300 × (10 + 2)', w, y + 34, { size: 12, weight: 700, color: NBLUE, align: 'right', base: 'middle' });
      },
    });
  });

  // ================= WiredTiger cache =================
  const PAGES = [4, 6, 8];
  [1, 2].forEach((sc) => {
    const id = `cache#${sc}`, ck = sc === 2;
    TERM(id, {
      h: ck ? 186 : 230, title: ck ? 'mongod' : 'mongosh', T: 5,
      rows: ck ? [
        { at: 0, text: '[checkpoint] 60초 주기', col: U.purple },
        ...PAGES.map((pg, n) => ({ at: 0.5 + n * 0.8, end: 1.1 + n * 0.8, run: `  페이지 ${pg} 쓰는 중`, text: `  페이지 ${pg} → 데이터 파일` })),
        { at: 3.2, text: '> db.serverStatus().wiredTiger.cache', col: U.blue },
        { at: 3.7, text: '"tracked dirty pages in the cache": 0' },
      ] : [
        ...PAGES.map((pg, n) => [
          { at: n * 0.9, text: `> db.orders.insertOne({ _id: ${n + 1} })`, col: U.blue },
          { at: 0.3 + n * 0.9, end: 0.8 + n * 0.9, run: '  저널 기록', text: `  저널 +1줄, 페이지 ${pg} dirty` },
        ]).flat(),
        { at: 3, text: '> db.serverStatus().wiredTiger.cache', col: U.blue },
        { at: 3.5, text: '"tracked dirty pages in the cache": 3', hi: U.blue },
        { at: 4.1, text: '데이터 파일: 옛 페이지', col: NORANGE },
      ],
    });
    SEQ(id, ck ? {
      cols: ['체크포인트', '캐시', '데이터 파일'], h: 222,
      items: [
        ['m', 62, 0, 1, '60초', U.purple],
        ...PAGES.map((pg, n) => ['m', 96 + n * 30, 1, 2, `페이지 ${pg}`]),
        ['n', 196, 1, 'dirty 0', U.strong],
        ['n', 196, 2, '새 페이지 3', U.strong],
      ],
    } : {
      cols: ['쓰기', '캐시', '저널', '데이터 파일'], h: 252,
      items: [
        ...PAGES.map((pg, n) => [['m', 62 + n * 56, 0, 1, `페이지 ${pg} 수정`], ['m', 86 + n * 56, 1, 2, '변경 1줄', U.purple]]).flat(),
        ['n', 232, 1, 'dirty 3', NBLUE],
        ['n', 232, 3, '옛 페이지', NORANGE],
      ],
    });
    vary(id, 4, {
      height: 160, still: 4,
      frame: (ctx, w, h, time) => {
        const p = play(time, 3.6), landed = PAGES.filter((_, n) => p >= 0.6 + n * 0.9).length, nd = ck ? 3 - landed : landed;
        big(ctx, 'dirty 페이지', `${nd}`, 0, 18, nd ? NBLUE : U.strong);
        const K = 10, g = 4, L = 70, cw = (w - L - (K - 1) * g) / K;
        [['캐시', 84], ['데이터 파일', 120]].forEach(([s, y], r) => {
          C.text(ctx, s, 0, y + 11, { size: 11, weight: 600, color: U.text, base: 'middle' });
          for (let j = 0; j < K; j++) {
            const n = PAGES.indexOf(j), hit = n >= 0, done = hit && p >= 0.6 + n * 0.9, dirty = hit && (ck ? !done : done), x = L + j * (cw + g);
            if (r === 0) C.box(ctx, x, y, cw, 22, { fill: dirty ? U.blue : '#fff', stroke: dirty ? U.blue : '#ced4da', r: 3 });
            else if (dirty) C.box(ctx, x, y, cw, 22, { fill: '#fff', stroke: NORANGE, dash: [3, 2], r: 3 });
            else C.box(ctx, x, y, cw, 22, { fill: hit && ck ? U.blue : '#fff', stroke: hit && ck ? U.blue : '#ced4da', r: 3 });
          }
        });
        if (!ck && landed) C.text(ctx, '옛 페이지', w, 18, { size: 12, weight: 700, color: NORANGE, align: 'right', base: 'middle' });
        if (ck) C.text(ctx, '체크포인트 60초', w, 18, { size: 12, weight: 700, color: U.purple, align: 'right', base: 'middle' });
      },
    });
  });

  // ================= oplog replication =================
  // Node graph shared by the three oplog scenes: app and primary on top, secondaries A and B below.
  const rsLayout = (w) => {
    const pw = Math.min(150, w * 0.36), sw = Math.min(150, w * 0.34);
    return {
      APP: { x: 0, y: 30, w: Math.min(80, w / 2 - pw / 2 - 30), h: 48 },
      P: { x: w / 2 - pw / 2, y: 30, w: pw, h: 48 },
      A: { x: w * 0.27 - sw / 2, y: 170, w: sw, h: 48 },
      B: { x: w * 0.73 - sw / 2, y: 170, w: sw, h: 48 },
    };
  };
  const pull = (L, s) => {
    const S = L[s], d = s === 'A' ? -1 : 1, P = L.P;
    return {
      req: [[cx(S) + 14 * d, S.y], [cx(P) + 40 * d, P.y + P.h]],
      op: [[cx(P) + 22 * d, P.y + P.h], [cx(S) - 6 * d, S.y]],
    };
  };
  [1, 2].forEach((sc) => {
    const id = `oplog#${sc}`, lag = sc === 2;
    TERM(id, {
      h: lag ? 232 : 212, title: 'mongosh', T: 4.4,
      rows: [
        { at: 0, text: '> db.orders.insertOne(order)', col: U.blue },
        { at: 0.5, text: 'oplog.rs { ts: 42, op: "i" }' },
        { at: 1.2, text: '> rs.status()', col: U.blue },
        { at: 1.6, text: '프라이머리   optime 42' },
        lag ? { at: 1.9, text: '세컨더리 A  optime 41', col: NORANGE, right: '지연', rcol: NORANGE }
          : { at: 1.9, end: 3, run: '세컨더리 A  optime 41', text: '세컨더리 A  optime 42' },
        { at: 2.1, end: 3.2, run: '세컨더리 B  optime 41', text: '세컨더리 B  optime 42' },
        ...(lag ? [{ at: 3.6, text: 'majority  프라이머리 + B 2/3', col: NBLUE, hi: U.blue }] : []),
      ],
    });
    vary(id, 3, {
      height: lag ? 262 : 232, still: 5,
      frame: (ctx, w, h, time) => {
        const p = play(time, 4.6), L = rsLayout(w), Pa = pull(L, 'A'), Pb = pull(L, 'B');
        C.arrow(ctx, [[L.APP.x + L.APP.w, cy(L.P)], [L.P.x - 2, cy(L.P)]], clip(p, 0, 0.5), U.blue, { width: 1.7 });
        const reqK = [clip(p, 1, 1.5), clip(p, 1.2, 1.7)], opK = [lag ? 0 : clip(p, 2, 3), clip(p, 2.3, 3.3)];
        [[Pa, 'A', 0], [Pb, 'B', 1]].forEach(([pp, s, i]) => {
          const slow = lag && s === 'A', col = slow ? U.orange : U.purple;
          C.arrow(ctx, pp.req, reqK[i], col, { width: 1.6, dash: [5, 3] });
          if (reqK[i] > 0.5) {
            const m = C.pathAt(pp.req, 0.5).pop(), d = s === 'A' ? -1 : 1;
            lbl(ctx, slow ? '지연' : 'op 41 다음 줘', m[0] + 10 * d, m[1], { color: slow ? NORANGE : U.purple, align: s === 'A' ? 'right' : 'left' });
          }
          if (opK[i] > 0) C.arrow(ctx, pp.op, 1, U.blue, { width: 1.6 });
          chipAt(ctx, pp.op, opK[i], 'op 42', U.blue);
        });
        const has = (i) => opK[i] >= 1;
        node(ctx, L.APP, '앱', 'insertOne', { size: 12 });
        node(ctx, L.P, '프라이머리', p >= 0.6 ? 'oplog op 42' : 'oplog op 41', { lit: lag && p >= 3.6 });
        node(ctx, L.A, '세컨더리 A', lag ? 'op 41' : has(0) ? 'op 42 실행' : 'op 41', { col: lag ? NORANGE : null });
        node(ctx, L.B, '세컨더리 B', has(1) ? 'op 42 실행' : 'op 41', { lit: lag && p >= 3.6 });
        if (lag && p >= 3.6) C.text(ctx, '프라이머리 + B = 과반 2/3', w / 2, 246, { size: 12, weight: 700, color: NBLUE, align: 'center', base: 'middle' });
      },
    });
    vary(id, 4, {
      height: 150, still: 4,
      frame: (ctx, w, h, time) => {
        const p = play(time, 3.6), a = !lag && p >= 1.8, b = p >= 2.6, n = 1 + (a ? 1 : 0) + (b ? 1 : 0);
        big(ctx, 'op 42 가진 멤버', `${n}/3`, 0, 18, lag && b ? NBLUE : U.strong);
        const cw = Math.min(110, (w - 16) / 3);
        cells(ctx, 0, 96, cw, 44, ['프라이머리', '세컨더리 A', '세컨더리 B'], ['', lag ? 'wait' : '', ''], ['op 42', a ? 'op 42' : 'op 41', b ? 'op 42' : 'op 41']);
        if (lag && b) C.text(ctx, '과반', w, 18, { size: 12, weight: 700, color: NBLUE, align: 'right', base: 'middle' });
      },
    });
  });
  // oplog scene 3: the primary stops answering, A holds an election.
  TERM('oplog#3', {
    h: 196, title: 'mongod log (세컨더리 A)', T: 6,
    rows: [
      { at: 0, text: '하트비트 → 프라이머리 실패', col: RED },
      { at: 0.7, text: '하트비트 → 프라이머리 실패', col: RED },
      { at: 1.4, end: 3, wait: true, col: RED, text: '10초 무응답' },
      { at: 3.2, text: '선거 시작 term 2', col: U.purple },
      { at: 3.7, end: 4.4, run: '  투표 요청 → B', text: '  B: 찬성', col: U.purple },
      { at: 4.7, text: '2표/3 과반, PRIMARY term 2', col: NBLUE, hi: U.blue },
      { at: 5.3, text: '앱 insertOne(주문) 받음' },
    ],
  });
  vary('oplog#3', 3, {
    height: 262, still: 6,
    frame: (ctx, w, h, time) => {
      const p = play(time, 5.6), L = rsLayout(w), A = L.A, B = L.B, P = L.P;
      const hb = [[cx(A) + 4, A.y], [cx(P) - 30, P.y + P.h + 14]];
      [0, 0.6].forEach((t0, i) => {
        const k = clip(p, t0, t0 + 0.5);
        if (k <= 0) return;
        const pts = [[hb[0][0] - i * 16, hb[0][1]], [hb[1][0] - i * 16, hb[1][1]]];
        C.line(ctx, C.pathAt(pts, k), RED, 1.7);
        if (k >= 1) { const [x, y] = pts[1]; C.line(ctx, [[x - 5, y - 5], [x + 5, y + 5]], RED, 2); C.line(ctx, [[x - 5, y + 5], [x + 5, y - 5]], RED, 2); }
      });
      if (p >= 1.2) lbl(ctx, '하트비트 10초 무응답', cx(P) - 12, P.y + P.h + 16, { color: RED });
      const vy = A.y + 14, ry = A.y + 34;
      C.arrow(ctx, [[A.x + A.w + 2, vy], [B.x - 2, vy]], clip(p, 2, 2.5), U.purple, { width: 1.6 });
      C.arrow(ctx, [[B.x - 2, ry], [A.x + A.w + 2, ry]], clip(p, 2.8, 3.3), U.purple, { width: 1.6, dash: [5, 3] });
      if (p >= 2.3) lbl(ctx, 'term 2 투표', (A.x + A.w + B.x) / 2, A.y - 12, { color: U.purple, align: 'center' });
      if (p >= 3.1) lbl(ctx, '찬성', (A.x + A.w + B.x) / 2, A.y + A.h + 12, { color: U.purple, align: 'center' });
      const won = p >= 3.8;
      if (p >= 4.4) {
        C.arrow(ctx, [[cx(L.APP), L.APP.y + L.APP.h], [cx(L.APP), A.y - 30], [A.x + 14, A.y - 2]], clip(p, 4.4, 5), U.blue, { width: 1.7 });
      }
      node(ctx, L.APP, '앱', 'insertOne');
      node(ctx, P, '프라이머리', '응답 없음', { bad: true });
      node(ctx, A, won ? '새 프라이머리' : '세컨더리 A', won ? 'term 2, 2표/3' : '선거 시작', { lit: won, col: won ? NBLUE : U.purple });
      node(ctx, B, '세컨더리 B', p >= 2.8 ? 'A에 투표' : null);
    },
  });
  vary('oplog#3', 4, {
    height: 150, still: 5,
    frame: (ctx, w, h, time) => {
      const p = play(time, 4.6), s = Math.floor(10 * clip(p, 0, 2.4)), votes = p >= 3.6 ? 2 : p >= 2.8 ? 1 : 0;
      big(ctx, '프라이머리 무응답', `${s}초`, 0, 18, RED);
      big(ctx, 'A 득표 (term 2)', `${votes}/3`, w, 18, votes >= 2 ? NBLUE : U.strong, 'right');
      const cw = Math.min(110, (w - 16) / 3);
      cells(ctx, 0, 96, cw, 44, ['프라이머리', '세컨더리 A', '세컨더리 B'], [p >= 0.3 ? 'bad' : '', votes >= 2 ? 'lit' : '', ''], [p >= 2.4 ? '응답 없음' : '', votes >= 1 ? 'A 투표' : '', votes >= 2 ? 'A 투표' : '']);
    },
  });

  // ================= write concern =================
  // Graph: app on the left, primary at the right top, secondary A below it.
  const wcLayout = (w) => {
    const bw = Math.min(130, w * 0.34);
    return { APP: { x: 0, y: 30, w: Math.min(90, w * 0.24), h: 52 }, P: { x: w - bw, y: 30, w: bw, h: 52 }, A: { x: w - bw, y: 176, w: bw, h: 52 } };
  };
  const badgeN = (ctx, x, y, n, on, col) => {
    ctx.beginPath(); ctx.arc(x, y, 8.5, 0, Math.PI * 2); ctx.fillStyle = on ? col : '#ced4da'; ctx.fill();
    C.text(ctx, String(n), x, y + 0.5, { size: 12, weight: 700, color: '#fff', align: 'center', base: 'middle' });
  };
  [1, 2].forEach((sc) => {
    const id = `wc#${sc}`, maj = sc === 2;
    TERM(id, {
      h: maj ? 232 : 192, title: 'mongosh', T: maj ? 4.2 : 3.8,
      rows: maj ? [
        { at: 0, text: '> db.orders.insertOne(order,', col: U.blue },
        { at: 0, text: '    { writeConcern: { w: "majority" } })', col: U.blue },
        { at: 0.6, text: '  프라이머리 적용 op 42' },
        { at: 1, end: 3.4, wait: true, text: '  복제 대기' },
        { at: 1.5, text: '  [A] op 42 저널' },
        { at: 2.2, text: '  [A] op 42까지 저널 보고', col: U.purple },
        { at: 2.8, text: '  과반 2/3', col: NBLUE },
        { at: 3.4, text: '{ acknowledged: true }', col: U.purple, hi: U.purple },
      ] : [
        { at: 0, text: '> db.orders.insertOne(order,', col: U.blue },
        { at: 0, text: '    { writeConcern: { w: 1 } })', col: U.blue },
        { at: 0.6, end: 1.2, run: '  프라이머리 적용', text: '{ acknowledged: true }', col: U.purple, hi: U.purple },
        { at: 1.5, end: 3, wait: true, col: RED, text: '  롤백 구간' },
        { at: 1.6, text: '  [A] op 41 다음 줘', col: U.muted },
        { at: 3, text: '  [A] op 42 저널' },
      ],
    });
    vary(id, 3, {
      height: 262, still: 5.4,
      frame: (ctx, w, h, time) => {
        const p = play(time, 5), L = wcLayout(w), { APP, P, A } = L;
        const send = [[APP.x + APP.w, P.y + 18], [P.x - 2, P.y + 18]], reply = [[P.x, P.y + 36], [APP.x + APP.w + 2, P.y + 36]];
        const down = [[P.x + 26, P.y + P.h], [P.x + 26, A.y - 2]], up = [[P.x + 70, A.y], [P.x + 70, P.y + P.h + 2]];
        const step = (i) => clip(p, 0.2 + i * 1, 0.8 + i * 1);
        const order = maj ? [['send', send], ['down', down], ['up', up], ['reply', reply]] : [['send', send], ['reply', reply], ['down', down]];
        const k = Object.fromEntries(order.map(([s], i) => [s, step(i)])), n = Object.fromEntries(order.map(([s], i) => [s, i + 1]));
        C.arrow(ctx, send, k.send, U.blue, { width: 1.7 });
        C.arrow(ctx, reply, k.reply, U.purple, { width: 1.7 });
        C.arrow(ctx, down, k.down, U.blue, { width: 1.7, dash: maj ? null : [5, 3] });
        if (maj) C.arrow(ctx, up, k.up, U.purple, { width: 1.7 });
        const lx = P.x - 12, mx = (APP.x + APP.w + P.x) / 2;
        if (k.send > 0.5) { lbl(ctx, 'insertOne', mx, P.y - 2, { color: U.blue, align: 'center' }); badgeN(ctx, mx, P.y + 18, n.send, true, U.blue); }
        if (k.reply > 0.5) { lbl(ctx, 'ok', mx + 18, P.y + 50, { color: U.purple, align: 'left' }); badgeN(ctx, mx, P.y + 36, n.reply, true, U.purple); }
        if (k.down > 0.5) { lbl(ctx, 'op 42', lx, 118, { color: U.blue, align: 'right' }); badgeN(ctx, P.x + 26, 118, n.down, true, U.blue); }
        if (maj && k.up > 0.5) { lbl(ctx, 'op 42까지 저널', lx, 146, { color: U.purple, align: 'right' }); badgeN(ctx, P.x + 70, 146, n.up, true, U.purple); }
        node(ctx, APP, '앱', null);
        node(ctx, P, '프라이머리', '적용 op 42', { lit: maj && p >= 3.2 });
        node(ctx, A, '세컨더리 A', k.down >= 1 ? '저널에 적음' : null, { lit: maj && p >= 3.2 });
        const by = 186, bw2 = Math.min(150, w * 0.42);
        if (!maj && k.reply >= 1) {
          const kk = clip(p, 1.8, 2.8);
          redFill(ctx, 0, by, bw2 * kk, 26);
          ctx.strokeStyle = RED; ctx.setLineDash([3, 3]); ctx.strokeRect(0.5, by + 0.5, bw2 * kk, 25); ctx.setLineDash([]);
          if (kk > 0.6) C.text(ctx, '롤백 구간', 8, by + 13.5, { size: 12, weight: 700, color: RED, base: 'middle' });
        }
        if (maj && k.send >= 1) {
          const kk = k.reply >= 1 ? 1 : clip(p, 1.2, 4.2);
          ctx.fillStyle = C.hatch(ctx, '#ffc078'); ctx.fillRect(0, by, bw2 * kk, 26);
          ctx.strokeStyle = U.orange; ctx.strokeRect(0.5, by + 0.5, bw2 * kk, 25);
          if (kk > 0.6) lbl(ctx, '응답 대기', 8, by + 13.5, { size: 12, color: NORANGE });
          if (p >= 3.2) C.text(ctx, '과반 2/3', cx(A), A.y + A.h + 16, { size: 12, weight: 700, color: NBLUE, align: 'center', base: 'middle' });
        }
      },
    });
    vary(id, 4, {
      height: 160, still: 4,
      frame: (ctx, w, h, time) => {
        const p = play(time, 3.6), y = 108, xa = w * 0.3, ka = clip(p, 0.2, 1.2), kr = clip(p, 1.2, 3);
        big(ctx, '응답 전 기다린 멤버', maj ? (kr >= 1 ? '2/3' : '1/3') : '1', 0, 18, maj ? NBLUE : U.purple);
        C.text(ctx, '적용', xa / 2, y - 12, { size: 11, weight: 600, color: U.text, align: 'center', base: 'middle' });
        C.text(ctx, '복제 왕복', (xa + w) / 2, y - 12, { size: 11, weight: 600, color: U.text, align: 'center', base: 'middle' });
        C.box(ctx, 0, y, w, 20, { r: 4 });
        ctx.fillStyle = U.blue; ctx.fillRect(1, y + 1, (xa - 1) * ka, 18);
        const rw = (w - xa - 1) * kr;
        if (maj) { ctx.fillStyle = C.hatch(ctx, '#ffc078'); ctx.fillRect(xa, y + 1, rw, 18); }
        else redFill(ctx, xa, y + 1, rw, 18);
        const rx = maj ? (kr >= 1 ? w - 1 : -1) : ka >= 1 ? xa : -1;
        if (rx >= 0) {
          C.line(ctx, [[rx, y - 4], [rx, y + 28]], U.purple, 2);
          C.text(ctx, '응답', rx, y + 38, { size: 12, weight: 700, color: U.purple, align: maj ? 'right' : 'center', base: 'middle' });
        }
        if (kr > 0.5) C.text(ctx, maj ? '응답 대기' : '롤백 구간', maj ? (xa + w) / 2 : w, y + 38, { size: 12, weight: 700, color: maj ? NORANGE : RED, align: maj ? 'center' : 'right', base: 'middle' });
      },
    });
  });

  // ================= write stall =================
  const N = 30;
  const dirtyF = (s) => (s < 8 ? 4 + s * 0.4 : s < 15 ? 7.2 + (s - 8) * 2 : s < 19 ? 21.2 + (s - 15) * 0.2 : s < 21 ? 22 - (s - 19) * 8 : 5.5);
  const ticketF = (s) => (s < 8 ? 20 : s < 15 ? 20 + (s - 8) * 8 : s < 19 ? 128 : s < 21 ? 128 - (s - 19) * 45 : 30);
  const writesF = (s) => (s < 8 ? 6 : s < 15 ? 11 : s < 19 ? 0 : s < 21 ? 15 : 7);
  const avg = (f, a, b) => { let t = 0; for (let s = a; s < b; s++) t += f(s); return t / (b - a); };
  const AV = [[0, 15], [15, 31]].map(([a, b]) => [avg(writesF, a, b), avg(dirtyF, a, b), avg(ticketF, a, b)]);
  const pad = (s, n) => String(s).padEnd(n);
  TERM('stall#1', {
    h: 286, title: 'mongostat 1', T: 5, lh: 19,
    rows: [
      { at: 0, text: '> mongostat 1', col: U.blue },
      { at: 0.2, text: `${pad('s', 4)}${pad('insert', 8)}${pad('dirty', 8)}tickets`, col: U.muted },
      ...Array.from({ length: 11 }, (_, i) => {
        const s = 11 + i, stop = s >= 15 && s < 19;
        return { at: 0.4 + i * 0.4, text: `${pad(s, 4)}${pad(`${writesF(s)}k`, 8)}${pad(`${dirtyF(s).toFixed(1)}%`, 8)}${Math.round(ticketF(s))}`, col: stop ? RED : INK, hi: stop ? RED : null };
      }),
    ],
  });
  TERM('stall#2', {
    title: '15초 평균', T: 1.8,
    rows: [
      { at: 0, text: `${pad('구간', 7)}${pad('insert', 8)}${pad('dirty', 8)}tickets`, col: U.muted },
      ...AV.map(([wr, d, t], i) => ({ at: 0.4 + i * 0.6, text: `${pad(i ? '15~30s' : '0~15s', 9)}${pad(`${wr.toFixed(1)}k`, 8)}${pad(`${d.toFixed(1)}%`, 8)}${Math.round(t)}`, col: i ? NORANGE : INK, hi: i ? U.orange : null })),
      { at: 1.3, text: '쓰기 0인 4초: 안 보임', col: U.muted },
    ],
  });
  vary('stall#1', 3, {
    height: 196, still: 6,
    frame: (ctx, w, h, time) => {
      const p = play(time, 5.6), s = 8 + 11 * clip(p, 0, 3.6), g = w < 480 ? 14 : 28, bw = (w - 3 * g) / 4, y = 40, bh = 58;
      const B = [0, 1, 2, 3].map((i) => ({ x: i * (bw + g), y, w: bw, h: bh }));
      const stop = s >= 15, d = dirtyF(s), tk = Math.round(ticketF(s));
      for (let i = 0; i < 3; i++) {
        const pts = [[B[i].x + bw, y + bh / 2], [B[i + 1].x - 2, y + bh / 2]];
        const col = i === 2 ? (stop ? NORANGE : U.blue) : i === 0 && stop ? RED : U.blue;
        if (i === 0 && stop) { C.line(ctx, [[pts[0][0], pts[0][1]], [pts[1][0] - 6, pts[1][1]]], RED, 1.7); const [x, yy] = [pts[0][0] + g / 2, pts[0][1]]; C.line(ctx, [[x - 4, yy - 4], [x + 4, yy + 4]], RED, 2); C.line(ctx, [[x - 4, yy + 4], [x + 4, yy - 4]], RED, 2); }
        else C.arrow(ctx, pts, 1, col, { width: i === 2 && stop ? 3 : 1.7 });
      }
      node(ctx, B[0], '쓰기', stop ? '0/초' : `${writesF(Math.floor(s))}k/초`, { bad: stop });
      node(ctx, B[1], '티켓', `${tk}/128`, { bad: tk >= 128 });
      node(ctx, B[2], '캐시 dirty', `${d.toFixed(1)}%`, { bad: d > 20 });
      node(ctx, B[3], '디스크', stop ? '체크포인트' : null, { col: stop ? NORANGE : null });
      if (stop) C.text(ctx, '한꺼번에 내림', B[3].x + bw, y + bh + 16, { size: 11, weight: 700, color: NORANGE, align: 'right', base: 'middle' });
      if (d > 20) C.text(ctx, '20% 넘음', cx(B[2]), y - 12, { size: 11, weight: 700, color: RED, align: 'center', base: 'middle' });
      if (tk >= 128) C.text(ctx, '128 바닥', cx(B[1]), y - 12, { size: 11, weight: 700, color: RED, align: 'center', base: 'middle' });
      if (p >= 3.6) {
        C.line(ctx, [[cx(B[0]), y + bh + 4], [cx(B[0]), 150]], RED, 1);
        C.text(ctx, '4초 쓰기 0', cx(B[0]) - bw / 2, 162, { size: 13, weight: 700, color: RED, base: 'middle' });
      }
      C.text(ctx, `${Math.floor(s)}초`, w, 180, { size: 11, color: U.muted, align: 'right', base: 'middle' });
    },
  });
  vary('stall#2', 3, {
    height: 210, still: 5,
    frame: (ctx, w, h, time) => {
      const p = play(time, 4.4), bw = w / N, y0 = 70, bh = 46, ks = clip(p, 0, 2), half = [[0, 15], [15, N]];
      C.text(ctx, '1초 쓰기', 0, 12, { size: 11, weight: 700, color: U.strong, base: 'middle' });
      for (let s = 0; s < N; s++) {
        if (s / N > ks) break;
        const v = writesF(s), hh = (v / 16) * bh, x = s * bw;
        if (v === 0) { redFill(ctx, x + 1, y0 + bh - 6, bw - 2, 6); continue; }
        ctx.fillStyle = U.blue; ctx.fillRect(x + 1, y0 + bh - hh, bw - 2, hh);
      }
      C.line(ctx, [[0, y0 + bh + 0.5], [w, y0 + bh + 0.5]], '#ced4da', 1);
      if (ks >= 0.6) C.text(ctx, '0, 4초', 15.5 * bw, y0 - 6, { size: 11, weight: 700, color: RED, align: 'left', base: 'middle' });
      const ab = (i) => ({ x: (i ? w / 2 : 0) + 6, y: 124, w: w / 2 - 12, h: 48 });
      half.forEach(([a, b], i) => {
        const k = clip(p, 2.2 + i * 0.6, 2.8 + i * 0.6), bx = ab(i);
        if (k <= 0) return;
        C.arrow(ctx, [[((a + b) / 2) * bw, y0 + bh + 4], [cx(bx), bx.y - 2]], k, U.muted, { width: 1.5 });
        if (k >= 1) node(ctx, bx, `${a}~${b}초 평균`, `${AV[i][0].toFixed(1)}k`, { col: i ? NORANGE : null });
      });
    },
  });
  vary('stall#1', 4, {
    height: 170, still: 4,
    frame: (ctx, w, h, time) => {
      const p = play(time, 3.6), s = 8 + 11 * clip(p, 0, 3), tk = Math.round(ticketF(s));
      gauge(ctx, w / 2, 112, 84, tk / 128, tk >= 128 ? RED : U.purple, `${tk}/128`, '쓰기 티켓');
      if (s >= 15) C.text(ctx, `쓰기 0, ${Math.min(4, Math.floor(s - 15) + 1)}초`, w / 2, 150, { size: 13, weight: 700, color: RED, align: 'center', base: 'middle' });
    },
  });
  vary('stall#2', 4, {
    height: 110, still: 3,
    frame: (ctx, w, h, time) => {
      const p = play(time, 2.4), v = lerp(AV[0][0], AV[1][0], ease(p, 0.4, 1.6));
      big(ctx, '15초 평균 쓰기', `${v.toFixed(1)}k`, 0, 18, p >= 1.6 ? NORANGE : U.strong);
      if (p >= 1.8) big(ctx, '1초 단위 최저', '0', w, 18, RED, 'right');
    },
  });

  // ================= shared storage node =================
  [1, 2].forEach((sc) => {
    const id = `storage#${sc}`, split = sc === 2;
    TERM(id, {
      h: split ? 236 : 256, title: 'kubectl, FTDC', T: 4.6,
      rows: [
        { at: 0, text: '> kubectl get pv', col: U.blue },
        { at: 0.3, text: 'primary      node-x' },
        { at: 0.5, text: `secondary-a  ${split ? 'node-z' : 'node-x'}`, col: split ? U.blue : INK },
        { at: 0.7, text: 'secondary-b  node-y' },
        { at: 1.4, text: `node-${split ? 'z' : 'x'} 정지`, col: RED },
        { at: 1.8, text: 'disk write', col: U.muted },
        ...(split ? [] : [{ at: 2.1, text: 'primary      0 B', col: RED, hi: RED }]),
        { at: 2.4, text: 'secondary-a  0 B', col: RED, hi: RED },
        split ? { at: 3.2, text: `정지 1/3, majority 쓰기 계속`, col: NBLUE }
          : { at: 3, end: 4.6, wait: true, col: RED, text: '정지 2/3, majority' },
      ],
    });
    SEQ(id, {
      cols: ['앱', '프라이머리', '세컨더리 A', '세컨더리 B'], h: split ? 268 : 244, down: split ? [2] : [1, 2],
      items: split ? [
        ['m', 62, 0, 1, 'insertOne(주문)'],
        ['n', 86, 1, '저널', U.strong],
        ['m', 112, 1, 2, 'op 42'],
        ['n', 136, 2, '디스크 쓰기 0', RED],
        ['m', 164, 1, 3, 'op 42'],
        ['m', 194, 3, 1, 'op 42까지 저널', U.purple],
        ['n', 218, 1, '과반 2/3', NBLUE],
        ['m', 248, 1, 0, 'ok', U.purple],
      ] : [
        ['m', 62, 0, 1, 'insertOne(주문)'],
        ['n', 86, 1, '디스크 쓰기 0', RED],
        ['m', 112, 1, 2, 'op 42'],
        ['n', 136, 2, '디스크 쓰기 0', RED],
        ['m', 164, 1, 3, 'op 42'],
        ['m', 194, 3, 1, 'op 42까지 저널', U.purple],
        ['n', 224, 1, '정지 2/3, 대기', RED],
      ],
    });
    vary(id, 4, {
      height: 180, still: 4,
      frame: (ctx, w, h, time) => {
        const p = play(time, 3.4), hit = split ? [1] : [0, 1], on = hit.filter((_, n) => p >= 0.8 + n * 0.7), done = on.length === hit.length;
        big(ctx, '정지한 멤버', `${on.length}/3`, 0, 18, on.length ? RED : U.strong);
        const cw = Math.min(110, (w - 16) / 3);
        cells(ctx, 0, 92, cw, 40, ['프라이머리', '세컨더리 A', '세컨더리 B'], [0, 1, 2].map((j) => (on.includes(j) ? 'bad' : '')), [0, 1, 2].map((j) => (on.includes(j) ? '쓰기 0' : '')));
        const nodes = split ? ['노드 X', '노드 Z', '노드 Y'] : ['노드 X', '노드 X', '노드 Y'];
        nodes.forEach((s, j) => C.text(ctx, s, j * (cw + 8) + cw / 2, 146, { size: 11, weight: 600, color: hit.includes(j) && on.length ? RED : U.text, align: 'center', base: 'middle' }));
        if (done) C.text(ctx, split ? 'majority 쓰기 계속' : 'majority 쓰기 대기', 0, 170, { size: 12, weight: 700, color: split ? NBLUE : RED, base: 'middle' });
      },
    });
  });

  // ================= replica set vs sharded writes =================
  [1, 2].forEach((sc) => {
    const id = `shard#${sc}`, sh = sc === 2, pct = sh ? 42 : 130;
    fast(id, 2, {
      height: sh ? 150 : 150, still: 3.4,
      frame: (ctx, w, h, time) => {
        const p = play(time, 3), v = pct * ease(p, 0.3, 2.4);
        term(ctx, 0, 0, w, h - 2, 'mongostat --discover');
        const hosts = sh ? ['shard1 primary', 'shard2 primary', 'shard3 primary'] : ['rs0 primary', 'rs0 secondary-a', 'rs0 secondary-b'];
        const bx = 14 + 16 * 7.4, bw = w - 14 - bx - 44;
        mtext(ctx, 'host', 14, 42, U.muted); mtext(ctx, '쓰기 부하 (한계 대비)', bx, 42, U.muted, { size: 11 });
        hosts.forEach((s, i) => {
          const y = 66 + i * 26, pri = sh || i === 0;
          mtext(ctx, s, 14, y, INK, { weight: 700 });
          if (!pri) { mtext(ctx, '같은 쓰기 다시 실행', bx, y, U.muted, { size: 11 }); return; }
          const lim = bw / 1.3, f = v / 100;
          ctx.fillStyle = U.cell; ctx.fillRect(bx, y - 5, bw, 10);
          ctx.fillStyle = U.blue; ctx.fillRect(bx, y - 5, Math.min(1, f) * lim, 10);
          if (f > 1) redFill(ctx, bx + lim, y - 5, (f - 1) * lim, 10);
          C.dashed(ctx, bx + lim, y - 9, bx + lim, y + 9, RED);
          mtext(ctx, `${Math.round(v)}%`, w - 14, y, f > 1 ? RED : INK, { weight: 700, align: 'right' });
        });
      },
    });
    SEQ(id, sh ? {
      cols: ['API 3개', 'mongos', '샤드 1', '샤드 2', '샤드 3'], h: 222,
      items: [
        ['m', 62, 0, 1, '쓰기'],
        ['n', 88, 1, '샤드 키', U.strong, 'left'],
        ['m', 118, 1, 2, '쓰기'],
        ['m', 144, 1, 3, '쓰기'],
        ['m', 170, 1, 4, '쓰기'],
        ['n', 204, 2, '42%', U.strong], ['n', 204, 3, '42%', U.strong], ['n', 204, 4, '42%', U.strong],
      ],
    } : {
      cols: ['API 3개', '프라이머리', '세컨더리 A', '세컨더리 B'], h: 222,
      items: [
        ['m', 62, 0, 1, '쓰기 전부'],
        ['a', 74, 196, 1, RED, 5],
        ['n', 96, 1, '부하 130%', RED, 'left'],
        ['m', 136, 1, 2, '같은 쓰기', U.blue, true],
        ['m', 166, 1, 3, '같은 쓰기', U.blue, true],
        ['n', 204, 2, '나눠 받지 않음', U.muted],
      ],
    });
    vary(id, 4, {
      height: 160, still: 3,
      frame: (ctx, w, h, time) => {
        const p = play(time, 2.6), v = pct * ease(p, 0.2, 2.2), over = v > 100;
        gauge(ctx, w / 2, 118, 86, v / 130, over ? RED : U.blue, `${Math.round(v)}%`, sh ? '샤드 프라이머리 하나' : '프라이머리 1대');
        const a = Math.PI + Math.PI * (100 / 130), r0 = 74, r1 = 100;
        C.line(ctx, [[w / 2 + Math.cos(a) * r0, 118 + Math.sin(a) * r0], [w / 2 + Math.cos(a) * r1, 118 + Math.sin(a) * r1]], RED, 2);
        C.text(ctx, '한계', w / 2 + Math.cos(a) * (r1 + 14), 118 + Math.sin(a) * (r1 + 8), { size: 11, weight: 700, color: RED, align: 'center', base: 'middle' });
      },
    });
  });

  // ================= targeted vs scatter-gather =================
  [1, 2].forEach((sc) => {
    const id = `route#${sc}`, sg = sc === 2;
    TERM(id, {
      h: sg ? 232 : 172, title: 'mongosh (mongos)', T: sg ? 4.8 : 2.4,
      rows: sg ? [
        { at: 0, text: '> db.orders.find({ status: "open" })', col: U.blue },
        { at: 0, text: '    .explain("executionStats")', col: U.blue },
        { at: 0.6, text: 'stage: "SHARD_MERGE"', hi: U.purple, col: U.purple },
        { at: 1, end: 1.6, run: 'shardA', text: 'shardA  결과' },
        { at: 1.2, end: 1.8, run: 'shardB', text: 'shardB  결과' },
        { at: 1.4, end: 3.6, run: 'shardC 느림', text: 'shardC  결과', col: NORANGE },
        { at: 2, end: 3.8, wait: true, col: RED, text: 'C까지 대기' },
        { at: 4, text: '합친 결과', col: U.purple },
      ] : [
        { at: 0, text: '> db.orders.find({ accountId: 142 })', col: U.blue },
        { at: 0, text: '    .explain()', col: U.blue },
        { at: 0.6, text: 'stage: "SINGLE_SHARD"', hi: U.blue, col: U.blue },
        { at: 1, text: 'shards: [ "shardB" ]' },
        { at: 1.5, text: 'shardA, shardC: 받지 않음', col: U.muted },
      ],
    });
    vary(id, 3, {
      height: 236, still: 5,
      frame: (ctx, w, h, time) => {
        const p = play(time, 4.6), small = w < 480, sw = Math.min(130, w * 0.27), mw = Math.min(140, w * 0.32);
        const APP = { x: 0, y: 96, w: Math.min(70, w * 0.16), h: 44 }, M = { x: w * 0.42 - mw / 2, y: 86, w: mw, h: 64 };
        const S = [0, 1, 2].map((j) => ({ x: w - sw, y: 8 + j * 80, w: sw, h: 56 }));
        const to = (j) => [[M.x + M.w, cy(M) - 8 + j * 8], [S[j].x - 2, cy(S[j]) - 6]];
        const back = (j) => [[S[j].x, cy(S[j]) + 8], [M.x + M.w + 2, cy(M) + 4 + j * 8]];
        const targets = sg ? [0, 1, 2] : [1], dur = (j) => (sg && j === 2 ? 2 : 0.6);
        C.arrow(ctx, [[APP.x + APP.w, cy(APP)], [M.x - 2, cy(APP)]], clip(p, 0, 0.5), U.blue, { width: 1.7 });
        targets.forEach((j) => {
          const k = clip(p, 0.8, 1.3);
          C.arrow(ctx, to(j), k, U.blue, { width: 1.6 });
          const kb = clip(p, 1.3 + dur(j), 1.8 + dur(j));
          C.arrow(ctx, back(j), kb, sg && j === 2 ? NORANGE : U.purple, { width: 1.6, dash: [5, 3] });
        });
        const end = sg ? 4.2 : 2.6;
        if (p >= end) C.arrow(ctx, [[M.x - 2, cy(APP) + 14], [APP.x + APP.w + 2, cy(APP) + 14]], clip(p, end, end + 0.4), U.purple, { width: 1.7 });
        node(ctx, APP, '앱', null);
        node(ctx, M, 'mongos', sg ? '샤드 키 없음' : '100~199 → B', { size: 12 });
        S.forEach((b, j) => {
          const hit = targets.includes(j), slow = sg && j === 2;
          node(ctx, b, `샤드 ${'ABC'[j]}`, hit ? (slow ? '느림' : 'find') : '받지 않음', { dim: !hit, col: slow ? NORANGE : null, lit: !sg && hit });
        });
        if (sg && p >= 3.6) C.text(ctx, 'C까지 대기', cx(M), M.y + M.h + 18, { size: 12, weight: 700, color: RED, align: 'center', base: 'middle' });
        if (sg && p >= end) C.text(ctx, '합친 결과', cx(APP), APP.y + APP.h + 26, { size: 11, weight: 700, color: U.purple, align: small ? 'left' : 'center', base: 'middle' });
      },
    });
    vary(id, 4, {
      height: 180, still: 4,
      frame: (ctx, w, h, time) => {
        const p = play(time, 3.6), times = sg ? [0.3, 0.35, 1] : [0, 0.3, 0], L = 60, R = w - 4, k = clip(p, 0.3, 2.8);
        big(ctx, '쿼리를 받은 샤드', sg ? '3/3' : '1/3', 0, 18, sg ? NORANGE : U.blue);
        ['A', 'B', 'C'].forEach((s, j) => {
          const y = 92 + j * 26, v = times[j];
          C.text(ctx, `샤드 ${s}`, 0, y + 9, { size: 11, weight: 600, color: v ? U.text : U.muted, base: 'middle' });
          C.box(ctx, L, y, R - L, 18, { r: 3, dash: v ? null : [3, 3] });
          if (v) { ctx.fillStyle = sg && j === 2 ? U.orange : U.blue; ctx.fillRect(L + 1, y + 1, (R - L - 2) * Math.min(v, k), 16); }
          else C.text(ctx, '받지 않음', L + 8, y + 9.5, { size: 11, color: U.muted, base: 'middle' });
        });
        if (k >= 1 || (!sg && k >= 0.3)) {
          const x = sg ? R : L + (R - L) * 0.3;
          C.line(ctx, [[x, 84], [x, 170]], U.purple, 2);
          C.text(ctx, sg ? 'C까지 대기' : '응답', x - 6, 84, { size: 12, weight: 700, color: sg ? RED : U.purple, align: 'right', base: 'middle' });
        }
      },
    });
  });
})();
