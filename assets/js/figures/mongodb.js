// MongoDB post: one majority write through pool, cache, oplog and acknowledgement, plus its limits and alternatives.
(() => {
  const U = hwa.ui, C = hwa.cv, TAU = Math.PI * 2;
  const tw = (ctx, s, size, weight = 400) => { ctx.font = U.font(size, weight); return ctx.measureText(s).width; };
  const BLUE = ['#dbeafe', '#1d4ed8', '#93c5fd'], ORANGE = ['#fef3c7', '#b45309', '#fcd34d'];
  const RED = ['#fee2e2', '#dc2626', '#fca5a5'], GRAY = [U.cell, U.text, '#ced4da'];
  const WHITE = ['#fff', U.strong, '#ced4da'], LINE = '#adb5bd';
  // Strong note colours: interpretation written inside the figure.
  const NRED = '#c92a2a', NBLUE = '#1864ab', NORANGE = '#d9480f', NPURPLE = '#5f3dc4', NGREEN = '#2b8a3e';
  const each = (id, fn) => document.querySelectorAll(`[data-figure="mongodb-${id}"]`).forEach(fn);
  const sceneOf = (root) => Number(root.dataset.scene || 1) - 1;
  const num = (n) => Math.round(n).toLocaleString('en-US');
  const at = (pts, k) => C.pathAt(pts, k).pop();
  // Playback: STEP per sequence item, HOLD on the full picture before the loop restarts. ph is 0..1 between times a and b.
  const STEP = 0.8, HOLD = 1.5, ph = (t, a, b) => Math.max(0, Math.min(1, (t - a) / (b - a)));
  // Number map playback: step i lights number i and moves a dot along its legs in turn; then every number stays lit for HOLD.
  // A leg is one path, or a list of paths the dot takes at once.
  const tour = (t, n, dur = 1.3) => {
    const q = t % (n * dur + HOLD), a = q < n * dur ? Math.floor(q / dur) : -1;
    return { a, k: a < 0 ? 1 : q / dur - a, lit: (i) => a < 0 || a === i, still: n * dur + 0.5 };
  };
  const dot = (ctx, legs, k, color) => {
    const m = legs.length, i = Math.min(m - 1, Math.floor(k * m)), leg = legs[i];
    (Array.isArray(leg[0][0]) ? leg : [leg]).forEach((p) => {
      const [x, y] = at(p, k * m - i);
      ctx.beginPath(); ctx.arc(x, y, 5, 0, TAU); ctx.fillStyle = color; ctx.fill();
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5; ctx.stroke(); ctx.lineWidth = 1;
    });
  };
  // Text on a white backing so it stays readable over lifelines and grid.
  const lbl = (ctx, s, x, y, { size = 11, weight = 400, color = U.text, align = 'left', bg = '#fff' } = {}) => {
    if (bg) {
      const ww = tw(ctx, s, size, weight), x0 = align === 'center' ? x - ww / 2 : align === 'right' ? x - ww : x;
      ctx.fillStyle = bg; ctx.fillRect(x0 - 3, y - size * 0.72, ww + 6, size * 1.44);
    }
    C.text(ctx, s, x, y, { size, weight, color, align, base: 'middle' });
  };
  // Bold interpretation note; `to` draws a thin leader from the text to the point it explains.
  const note = (ctx, s, x, y, color, { align = 'left', to, size = 12 } = {}) => {
    if (to) {
      C.line(ctx, [[x, y], to], color, 1);
      ctx.beginPath(); ctx.arc(to[0], to[1], 2.5, 0, TAU); ctx.fillStyle = color; ctx.fill();
    }
    lbl(ctx, s, x, y, { size, weight: 700, color, align });
  };
  // Box with a name and an optional second line; col = [bg, fg, line].
  const unit = (ctx, b, name, sub, { col = WHITE, dash, lit, size = 11, subColor = U.text, lw = 1 } = {}) => {
    C.box(ctx, b.x, b.y, b.w, b.h, { fill: col[0], stroke: lit ? U.accent : col[2], dash, r: 7 });
    if (lit || lw > 1) { ctx.beginPath(); ctx.roundRect(b.x + 1, b.y + 1, b.w - 2, b.h - 2, 7); ctx.strokeStyle = lit ? U.accent : col[2]; ctx.lineWidth = 2; ctx.stroke(); ctx.lineWidth = 1; }
    const cy = b.y + b.h / 2;
    C.text(ctx, name, b.x + b.w / 2, sub ? cy - 8 : cy, { size, weight: 700, color: col[1], align: 'center', base: 'middle' });
    if (sub) C.text(ctx, sub, b.x + b.w / 2, cy + 9, { size: 11, weight: 500, color: subColor, align: 'center', base: 'middle' });
  };
  // Only the broken part is painted: red face and hatch under a dashed red box.
  const bad = (ctx, b, name, sub, size = 11) => {
    ctx.beginPath(); ctx.roundRect(b.x, b.y, b.w, b.h, 7);
    ctx.fillStyle = RED[0]; ctx.fill(); ctx.fillStyle = C.hatch(ctx, '#fecaca'); ctx.fill();
    unit(ctx, b, name, sub, { col: ['transparent', RED[1], RED[1]], dash: [3, 3], subColor: RED[1], size });
  };
  const hatchRect = (ctx, x, y, w, h) => {
    if (w <= 0) return;
    ctx.fillStyle = RED[0]; ctx.fillRect(x, y, w, h);
    ctx.fillStyle = C.hatch(ctx, '#fca5a5'); ctx.fillRect(x, y, w, h);
  };

  // ---- Sequence diagrams: participants as columns, messages top to bottom with their real text.
  // items: ['msg', from, to, y, text, color, dash] ['fail', from, to, y, text] ['act', col, y0, y1, col3]
  //        ['note', col, y, text, color, align, size] ['brace', col, y0, y1, side, [lines], color]
  // Items appear top to bottom one per STEP (a brace once its range is shown); an activation grows with the items inside it.
  const seqKey = (it) => (it[0] === 'msg' || it[0] === 'fail' ? it[3] : it[0] === 'brace' || it[0] === 'act' ? it[3] : it[2]);
  const seq = (ctx, w, h, { cols, items, down = [] }, t) => {
    const list = items.map((it, j) => [it, j]).sort((a, b) => seqKey(a[0]) - seqKey(b[0]) || a[1] - b[1]).map(([it]) => it);
    const idx = new Map(list.map((it, i) => [it, i])), N = list.length;
    const S = hwa.steps(t, N, STEP, HOLD), K = (it) => S.k(idx.get(it));
    const small = w < 480, n = cols.length, X = (c) => (w / n) * (c + 0.5), top = 6, hh = 32;
    cols.forEach((name, c) => {
      const off = down.includes(c), bw = Math.min(w / n - 8, 140), b = { x: X(c) - bw / 2, y: top, w: bw, h: hh };
      ctx.save(); if (off) ctx.setLineDash([4, 3]);
      C.line(ctx, [[X(c), top + hh], [X(c), h - 4]], off ? RED[2] : '#ced4da', 1);
      ctx.restore();
      if (off) bad(ctx, b, name, null, small ? 11 : 12); else unit(ctx, b, name, null, { size: small ? 11 : 12 });
    });
    const kind = (k) => items.filter((it) => it[0] === k);
    kind('act').forEach((it) => {
      const [, c, y0, y1, col = ORANGE] = it, first = list.findIndex((o) => o !== it && seqKey(o) >= y0);
      // Grows from the first item at its top to its own slot at its bottom.
      const pos = S.done ? N : (t % (S.run + HOLD)) / STEP, i = idx.get(it), g = first < 0 || first >= i ? 1 : Math.max(0, Math.min(1, (pos - first) / (i - first + 1)));
      if (g <= 0) return;
      ctx.beginPath(); ctx.roundRect(X(c) - 6, y0, 12, Math.max(6, (y1 - y0) * g), 3); ctx.fillStyle = col[0]; ctx.fill();
      ctx.strokeStyle = col[2]; ctx.lineWidth = 1; ctx.stroke();
    });
    const tsz = small ? 11 : 12;
    kind('msg').forEach((it) => {
      const [, a, b, y, text, col = U.blue, dash] = it, k = K(it);
      if (k <= 0) return;
      const d = b > a ? 1 : -1, x0 = X(a) + d * 4, x1 = X(b) - d * 4;
      C.arrow(ctx, [[x0, y], [x1, y]], k, col, { width: 1.8, dash: dash ? [5, 3] : null });
      const hw = tw(ctx, text, tsz, 700) / 2 + 3, mx = Math.max(hw, Math.min(w - hw, (x0 + x1) / 2));
      ctx.globalAlpha = k; lbl(ctx, text, mx, y - 9, { size: tsz, weight: 700, color: col, align: 'center' }); ctx.globalAlpha = 1;
    });
    kind('fail').forEach((it) => {
      const [, a, b, y, text] = it, k = K(it);
      if (k <= 0) return;
      const d = b > a ? 1 : -1, x0 = X(a) + d * 4, x1 = X(b) - d * 16;
      C.line(ctx, [[x0, y], [x0 + (x1 - x0) * k, y]], NRED, 1.8);
      if (k >= 1) [[-1, -1], [-1, 1]].forEach(([p, q]) => C.line(ctx, [[x1 - 5 * p, y - 5 * q], [x1 + 5 * p, y + 5 * q]], NRED, 2));
      ctx.globalAlpha = k; lbl(ctx, text, (x0 + x1) / 2, y - 9, { size: tsz, weight: 700, color: NRED, align: 'center' }); ctx.globalAlpha = 1;
    });
    kind('brace').forEach((it) => {
      const [, c, y0, y1, side, lines, col] = it, k = K(it);
      if (k <= 0) return;
      ctx.globalAlpha = k;
      const bx = X(c) + side * 14;
      C.line(ctx, [[bx - side * 5, y0], [bx, y0], [bx, y1], [bx - side * 5, y1]], col, 1.5);
      const my = (y0 + y1) / 2 - ((lines.length - 1) * 16) / 2;
      lines.forEach((s, k) => lbl(ctx, s, bx + side * 6, my + k * 16, { size: k ? 11 : 12, weight: k ? 600 : 700, color: col, align: side > 0 ? 'left' : 'right' }));
      ctx.globalAlpha = 1;
    });
    kind('note').forEach((it) => {
      const [, c, y, text, col = U.strong, align = 'left', size = 12] = it, k = K(it);
      if (k <= 0) return;
      const x = X(c) + (align === 'left' ? 12 : align === 'right' ? -12 : 0);
      ctx.globalAlpha = k; lbl(ctx, text, x, y, { size, weight: size >= 12 ? 700 : 600, color: col, align }); ctx.globalAlpha = 1;
    });
  };
  const seqFig = (id, specs) => each(id, (root) => {
    const sp = specs[Math.min(specs.length - 1, sceneOf(root))];
    hwa.scene(root, { height: sp.height, still: sp.items.length * STEP + 0.5, frame: (ctx, w, h, t) => seq(ctx, w, h, sp, t) });
  });
  const SEC4 = ['앱', '프라이머리', '세컨더리 A', '세컨더리 B'];

  seqFig('oplog', [
    { cols: SEC4, height: 252, items: [
      ['msg', 0, 1, 56, 'insertOne(주문)'],
      ['note', 1, 82, 'oplog: op 42', U.strong],
      ['msg', 2, 1, 120, 'op 41 다음 줘', U.purple],
      ['msg', 3, 1, 150, 'op 41 다음 줘', U.purple],
      ['msg', 1, 2, 186, 'op 42'],
      ['msg', 1, 3, 216, 'op 42'],
      ['note', 2, 240, 'op 42 실행', U.strong, 'center', 11],
      ['note', 3, 240, 'op 42 실행', U.strong, 'center', 11],
    ] },
    { cols: SEC4, height: 252, items: [
      ['act', 2, 104, 196],
      ['msg', 0, 1, 56, 'insertOne(주문)'],
      ['note', 1, 82, 'oplog: op 42', U.strong],
      ['note', 2, 120, '지연', NORANGE, 'left', 11],
      ['msg', 3, 1, 150, 'op 41 다음 줘', U.purple],
      ['msg', 1, 3, 186, 'op 42'],
      ['note', 3, 216, 'op 42 실행', U.strong, 'center', 11],
      ['note', 2, 216, 'op 41까지', NORANGE, 'center', 11],
      ['note', 2, 242, '프라이머리 + B = 과반 2/3', NBLUE, 'center'],
    ] },
    { cols: SEC4, height: 300, down: [1], items: [
      ['fail', 2, 1, 58, '하트비트'],
      ['fail', 2, 1, 92, '하트비트'],
      ['note', 2, 116, '10초 무응답', NRED, 'center', 11],
      ['msg', 2, 3, 150, '투표 요청 term 2', U.purple],
      ['msg', 3, 2, 182, '찬성', U.purple],
      ['note', 2, 208, '2표/3, 과반', NBLUE, 'center'],
      ['msg', 0, 2, 246, 'insertOne(주문)'],
      ['note', 2, 280, '새 프라이머리 (term 2)', NBLUE, 'center'],
    ] },
  ]);

  const WC3 = ['앱', '프라이머리', '세컨더리 A'];
  seqFig('wc', [
    { cols: WC3, height: 268, items: [
      ['msg', 0, 1, 56, 'insertOne(주문)'],
      ['note', 1, 82, '적용 op 42', U.strong],
      ['msg', 1, 0, 112, 'ok', U.purple],
      ['msg', 2, 1, 166, 'op 41 다음 줘', U.purple, true],
      ['msg', 1, 2, 198, 'op 42', U.blue, true],
      ['note', 2, 224, '저널에 적음', U.strong, 'center', 11],
      ['brace', 1, 116, 196, -1, ['롤백 구간'], NRED],
    ] },
    { cols: WC3, height: 268, items: [
      ['msg', 0, 1, 56, 'insertOne(주문)'],
      ['note', 1, 82, '적용 op 42', U.strong],
      ['msg', 2, 1, 112, 'op 41 다음 줘', U.purple],
      ['msg', 1, 2, 142, 'op 42'],
      ['note', 2, 166, '저널에 적음', U.strong, 'center', 11],
      ['msg', 2, 1, 196, 'op 42까지 저널', U.purple],
      ['note', 1, 220, '과반 2/3', NBLUE],
      ['msg', 1, 0, 250, 'ok', U.purple],
      ['brace', 1, 64, 246, -1, ['응답 대기'], NORANGE],
    ] },
  ]);

  seqFig('route', [
    { cols: ['앱', 'mongos', '샤드 A', '샤드 B', '샤드 C'], height: 228, items: [
      ['msg', 0, 1, 56, 'find({ accountId: 142 })'],
      ['note', 1, 86, '캐시: 100~199 → 샤드 B', U.strong, 'left', 11],
      ['msg', 1, 3, 122, 'find'],
      ['msg', 3, 1, 156, '결과', U.purple],
      ['msg', 1, 0, 190, '결과', U.purple],
      ['note', 2, 216, '받지 않음', U.text, 'center', 11],
      ['note', 4, 216, '받지 않음', U.text, 'center', 11],
    ] },
    { cols: ['앱', 'mongos', '샤드 A', '샤드 B', '샤드 C'], height: 284, items: [
      ['act', 4, 152, 238],
      ['msg', 0, 1, 56, 'find({ status: "open" })'],
      ['note', 1, 84, '샤드 키 없음', U.strong, 'left', 11],
      ['msg', 1, 2, 110, 'find'], ['msg', 1, 3, 130, 'find'], ['msg', 1, 4, 150, 'find'],
      ['msg', 2, 1, 176, '결과', U.purple],
      ['msg', 3, 1, 198, '결과', U.purple],
      ['note', 4, 168, '느림', NORANGE, 'left', 11],
      ['msg', 4, 1, 238, '결과', NORANGE],
      ['brace', 1, 176, 238, -1, ['C까지 대기'], NRED],
      ['msg', 1, 0, 268, '합친 결과', U.purple],
    ] },
  ]);

  // ---- Connections on the primary over a burst, maxPoolSize 100 against 10 on one y scale.
  each('pool', (root) => {
    const m = sceneOf(root), MAX = [100, 10][m], TOP = [24900, 3600][m];
    const open = (s) => (s < 3 ? (30 + 90 * s) * 7 : s < 3.8 ? 2100 + (TOP - 2100) * hwa.smooth((s - 3) / 0.8) : TOP);
    // The line draws left to right over 4s and the open-connection count follows it; notes appear at the end.
    hwa.scene(root, {
      height: 266, still: 5,
      frame: (ctx, w, h, time) => {
        const tt = time % 6.5, now = 10 * ph(tt, 0, 4), kn = ph(tt, 4, 4.4);
        const small = w < 480, x0 = 30, pw = w - x0 - 2, y0 = 66, pH = 150, T = 10;
        const X = (s) => x0 + (s / T) * pw, Y = (v) => y0 + pH - (v / 30000) * pH;
        C.pill(ctx, 0, 0, `maxPoolSize ${MAX}, 파드 300개`);
        C.text(ctx, `열린 연결 ${num(open(now))}`, 0, 38, { size: 14, weight: 700, color: m ? U.strong : NRED, base: 'middle' });
        C.text(ctx, '일하는 연결 약 900', w, 38, { size: 12, weight: 700, color: NBLUE, align: 'right', base: 'middle' });
        ctx.fillStyle = U.plot; ctx.fillRect(x0, y0, pw, pH);
        ctx.fillStyle = 'rgba(253,126,20,0.12)'; ctx.fillRect(X(3), y0, X(5) - X(3), pH);
        [[10000, '1만'], [20000, '2만'], [30000, '3만']].forEach(([v, l]) => {
          C.line(ctx, [[x0, Y(v)], [x0 + pw, Y(v)]], U.grid, 1);
          C.text(ctx, l, x0 - 5, Y(v), { size: 11, align: 'right', base: 'middle' });
        });
        C.text(ctx, '0', x0 - 5, Y(0), { size: 11, align: 'right', base: 'middle' });
        C.line(ctx, [[x0, y0 + pH], [x0 + pw, y0 + pH]], LINE, 1);
        const pts = [];
        for (let s = 0; s <= T + 1e-6; s += 0.05) pts.push([X(s), Y(open(s))]);
        ctx.save(); ctx.beginPath(); ctx.rect(0, 0, X(now) + 1, h); ctx.clip();
        const tail = pts.filter(([x]) => x >= X(5) - 0.5);
        if (!m) C.area(ctx, tail, Y(900), C.hatch(ctx, '#ffc9c9'));
        C.line(ctx, [[X(3), Y(900)], [X(T), Y(900)]], NBLUE, 1.2);
        C.line(ctx, pts, m ? U.strong : NRED, 2.4);
        ctx.restore();
        lbl(ctx, '트래픽 몰림', X(4), y0 + 12, { size: 11, weight: 700, color: NORANGE, align: 'center', bg: null });
        C.text(ctx, small ? '파드 늘어남' : '파드 30 → 300개', X(1.5), y0 + pH + 15, { size: 11, align: 'center', base: 'middle' });
        C.text(ctx, '몰림 지난 뒤', X(7.5), y0 + pH + 15, { size: 11, align: 'center', base: 'middle' });
        ctx.globalAlpha = kn;
        if (kn <= 0) { /* notes wait for the line */ } else if (!m) {
          note(ctx, '쉬는 연결 약 2만 4천', X(small ? 7.2 : 7.5), Y(15500), NRED, { align: 'center' });
        } else {
          note(ctx, '300 × (10 + 2)', X(7.5), Y(16000), NBLUE, { align: 'center', to: [X(7.5), Y(TOP) - 3] });
          note(ctx, '앱 풀 대기열', X(small ? 3.6 : 4), Y(9000), NORANGE, { align: 'center', size: small ? 11 : 12 });
        }
        ctx.globalAlpha = 1;
      },
    });
  });

  // ---- Cache, data file and journal as layers; the pages a write touched are cells.
  each('cache', (root) => {
    const i = sceneOf(root), K = 10, HIT = [4, 6, 8];
    // Scene 1: the three writes land one by one (cache page, journal line). Scene 2: the checkpoint writes the three pages out one by one.
    hwa.scene(root, {
      height: 232, still: 5,
      frame: (ctx, w, h, time) => {
        const t = time % 7, kOf = (n) => ph(t, 0.8 + n, 1.4 + n), cnt = HIT.filter((_, n) => kOf(n) >= 1).length;
        const small = w < 480, aw = small ? 58 : 92, gx = aw + (small ? 12 : 30), gw = w - gx;
        const cw = (gw - 20 - (K - 1) * 4) / K, cell = (j, y) => ({ x: gx + 10 + j * (cw + 4), y, w: cw, h: 22 });
        const L = [{ y: 4, t: '메모리: WiredTiger 캐시' }, { y: 82, t: '디스크: 데이터 파일' }, { y: 160, t: '디스크: 저널' }];
        L.forEach((g) => C.group(ctx, gx, g.y, gw, 66, g.t));
        const cy = L[0].y + 30, dy = L[1].y + 30, jy = L[2].y + 30, mid = (b) => b.x + b.w / 2;
        const card = { x: 0, y: cy - 8, w: aw, h: 38 };
        unit(ctx, card, i ? '체크포인트' : '쓰기 3건', i ? '60초마다' : null, { size: small ? 11 : 12 });
        if (!i) C.arrow(ctx, [[aw, cy + 11], [gx - 2, cy + 11]], 1, U.blue, { width: 1.8 });
        else C.arrow(ctx, [[aw / 2, cy + 30], [aw / 2, dy + 11], [gx - 2, dy + 11]], 1, U.blue, { width: 1.8 });
        for (let j = 0; j < K; j++) {
          const n = HIT.indexOf(j), hit = n >= 0, landed = hit && kOf(n) >= 1, c = cell(j, cy), d = cell(j, dy), r = cell(j, jy);
          // dirty: in the cache but not yet in the data file. Scene 1 makes pages dirty, scene 2 cleans them.
          const dirty = hit && (i ? !landed : landed), jr = i ? j < 3 : j < cnt;
          C.box(ctx, c.x, c.y, c.w, c.h, { fill: dirty ? U.blue : '#fff', stroke: dirty ? U.blue : '#ced4da', r: 3 });
          if (dirty) C.box(ctx, d.x, d.y, d.w, d.h, { fill: '#fff', stroke: NORANGE, dash: [3, 2], r: 3 });
          else C.box(ctx, d.x, d.y, d.w, d.h, { fill: hit && i ? U.blue : '#fff', stroke: hit && i ? U.blue : '#ced4da', r: 3 });
          C.box(ctx, r.x, r.y, r.w, r.h, { fill: jr ? BLUE[2] : '#fff', stroke: jr ? BLUE[2] : '#ced4da', r: 3 });
        }
        const nd = i ? 3 - cnt : cnt;
        C.text(ctx, `dirty ${nd}`, gx + gw - 10, L[0].y + 16, { size: 12, weight: 700, color: nd ? NBLUE : U.muted, align: 'right', base: 'alphabetic' });
        C.text(ctx, i ? '변경 3줄' : `변경 ${cnt}줄`, gx + gw - 10, L[2].y + 16, { size: 11, weight: 600, color: U.text, align: 'right' });
        if (i) HIT.forEach((j, n) => { const c = cell(j, cy); C.arrow(ctx, [[mid(c), cy + 24], [mid(c), dy - 2]], kOf(n), U.blue, { width: 1.8 }); });
        if (nd) C.text(ctx, '옛 페이지', gx + gw - 10, L[1].y + 16, { size: 12, weight: 700, color: NORANGE, align: 'right' });
      },
    });
  });

  // ---- 1-second FTDC against 15-second averages of the same 30 seconds.
  each('stall', (root) => {
    const i = sceneOf(root), N = 30, A0 = 15, A1 = 19;
    const dirty = (s) => (s < 8 ? 4 + s * 0.4 : s < 15 ? 7.2 + (s - 8) * 2 : s < 19 ? 21.2 + (s - 15) * 0.2 : s < 21 ? 22 - (s - 19) * 8 : 5.5);
    const ticket = (s) => (s < 8 ? 20 : s < 15 ? 20 + (s - 8) * 8 : s < 19 ? 128 : s < 21 ? 128 - (s - 19) * 45 : 30);
    const writes = (s) => (s < 8 ? 6 : s < 15 ? 11 : s < 19 ? 0 : s < 21 ? 15 : 7);
    const SER = [dirty, ticket, writes].map((f) => Array.from({ length: N + 1 }, (_, s) => f(s)));
    const AVG = SER.map((a) => [a.slice(0, 15), a.slice(15)].map((x) => x.reduce((p, q) => p + q, 0) / x.length));
    const PAN = [
      { title: 'dirty 비율', right: '캐시 대비', max: 25, ticks: [[20, '20%']], lim: 20, col: U.blue },
      { title: '쓰기 티켓 사용', right: '최대 128', max: 140, ticks: [[128, '128']], lim: 128, col: U.purple },
      { title: '초당 쓰기', right: '천 건', max: 16, ticks: [[15, '15k']], col: U.blue },
    ];
    // Lines draw left to right over 4s; the marks of the stall appear as the line reaches them.
    hwa.scene(root, {
      height: 296, still: 5,
      frame: (ctx, w, h, time) => {
        const now = N * ph(time % 6.5, 0, 4);
        const small = w < 480, x0 = 36, pw = w - x0 - 2, X = (s) => x0 + (s / N) * pw;
        C.pill(ctx, 0, 0, i ? '15초 평균으로 본 같은 30초' : '1초 단위 (FTDC)');
        PAN.forEach((p, j) => {
          const y = 48 + j * 74, ph = 46, Y = (v) => y + ph - (Math.min(v, p.max) / p.max) * ph;
          C.text(ctx, p.title, x0, y - 7, { size: 11, weight: 700, color: U.strong });
          C.text(ctx, p.right, x0 + pw, y - 7, { size: 11, align: 'right' });
          ctx.fillStyle = U.plot; ctx.fillRect(x0, y, pw, ph);
          C.text(ctx, '0', x0 - 5, y + ph, { size: 11, align: 'right', base: 'middle' });
          p.ticks.forEach(([v, l]) => C.text(ctx, l, x0 - 5, Y(v), { size: 11, align: 'right', base: 'middle' }));
          if (i === 0 && now > A0) { ctx.fillStyle = 'rgba(250,82,82,0.12)'; ctx.fillRect(X(A0), y, X(Math.min(A1, now)) - X(A0), ph); }
          if (p.lim) C.dashed(ctx, x0, Y(p.lim), x0 + pw, Y(p.lim), U.red);
          const pts = SER[j].map((v, s) => [X(s), Y(v)]);
          ctx.save(); ctx.beginPath(); ctx.rect(0, y - 4, X(now) + 1, ph + 8); ctx.clip();
          if (i === 0) {
            C.line(ctx, pts, p.col, 2);
            C.line(ctx, pts.filter(([x]) => x >= X(A0) - 0.5 && x <= X(A1) + 0.5), NRED, 2.4);
          } else {
            C.line(ctx, pts, '#dee2e6', 1.4);
            const a = AVG[j];
            C.line(ctx, [[X(0), Y(a[0])], [X(15), Y(a[0])], [X(15), Y(a[1])], [X(N), Y(a[1])]], p.col, 2.4);
          }
          ctx.restore();
        });
        if (i === 0) {
          if (now >= A0) {
            C.event(ctx, X(A0), 48, 48 + 2 * 74 + 46, '', NRED);
            C.text(ctx, '20% 넘음', X(A0) + 4, 48 - 7, { size: 11, weight: 700, color: NRED });
            C.text(ctx, '128 바닥', X(A0) + 4, 122 - 7, { size: 11, weight: 700, color: NRED });
          }
          if (now >= A1) {
            C.line(ctx, [[X(17), 196 + 44], [X(17), 256]], NRED, 1);
            note(ctx, '4초 쓰기 0', X(17), 264, NRED, { align: 'center' });
          }
        } else if (now >= N) {
          const ya = 196 + 46 - (Math.min(AVG[2][1], 16) / 16) * 46;
          C.line(ctx, [[X(22.5), ya + 2], [X(22.5), 256]], NORANGE, 1);
          note(ctx, `${AVG[2][0].toFixed(1)}k → ${AVG[2][1].toFixed(1)}k`, X(small ? 19 : 22.5), 264, NORANGE, { align: 'center' });
        }
        [[0, '0초', 'left'], [15, '15초', 'center'], [30, '30초', 'right']].forEach(([s, l, al]) => C.text(ctx, l, X(s), 286, { size: 11, align: al, base: 'middle' }));
      },
    });
  });

  // ---- Members over the storage nodes their volumes sit on; a stalled node stops every member above it.
  each('storage', (root) => {
    const i = sceneOf(root), NAMES = ['프라이머리', '세컨더리 A', '세컨더리 B'];
    // At 0.8 the storage node stalls, then the members on it stop one at a time; the count comes last.
    hwa.scene(root, {
      height: 244, still: 5,
      frame: (ctx, w, h, time) => {
        const t = time % 7, stalled = t >= 0.8, all = i === 0 ? [0, 1] : [1], hit = all.filter((_, n) => t >= 1.4 + n * 0.6);
        const small = w < 480, gap = small ? 8 : 20, mw = (w - 20 - 2 * gap) / 3, sz = small ? 11 : 12;
        const M = [0, 1, 2].map((j) => ({ x: 10 + j * (mw + gap), y: 30, w: mw, h: 50 }));
        const cx = (b) => b.x + b.w / 2;
        const NODE = i === 0
          ? [{ x: M[0].x, w: M[1].x + mw - M[0].x, n: '저장 노드 X', on: [0, 1], s: 1 }, { x: M[2].x, w: mw, n: '저장 노드 Y', on: [2] }]
          : [{ x: M[0].x, w: mw, n: small ? '노드 X' : '저장 노드 X', on: [0] }, { x: M[1].x, w: mw, n: small ? '노드 Z' : '저장 노드 Z', on: [1], s: 1 }, { x: M[2].x, w: mw, n: small ? '노드 Y' : '저장 노드 Y', on: [2] }];
        C.group(ctx, 0, 4, w, 86, '레플리카 셋');
        C.group(ctx, 0, 124, w, 86, '공유 스토리지', 124 + 86 - 10);
        NODE.forEach((nd) => nd.on.forEach((j) => C.line(ctx, [[cx(M[j]), 80], [cx(M[j]), 134]], hit.includes(j) ? NRED : LINE, 1.4)));
        lbl(ctx, '볼륨', cx(M[2]) + 6, 107, { size: 11, color: U.text, bg: null });
        M.forEach((b, j) => (hit.includes(j) ? bad(ctx, b, NAMES[j], '디스크 쓰기 0', sz) : unit(ctx, b, NAMES[j], null, { size: sz })));
        NODE.forEach((nd) => {
          const b = { x: nd.x, y: 134, w: nd.w, h: 46 };
          if (nd.s && stalled) bad(ctx, b, nd.n, '정지', sz); else unit(ctx, b, nd.n, null, { col: GRAY, size: sz });
        });
        if (hit.length === all.length) note(ctx, `정지 ${hit.length}/3, majority 쓰기 ${i ? '계속' : '대기'}`, w / 2, 230, i ? NBLUE : NRED, { align: 'center' });
      },
    });
  });

  // ---- Where the writes of three APIs land: one primary, or one primary per shard.
  each('shard', (root) => {
    const i = sceneOf(root);
    // Load bar against a dashed limit; the part over the limit is hatched red.
    const load = (ctx, x, y, bw, v, small) => {
      const lim = bw / 1.3;
      ctx.fillStyle = U.cell; ctx.fillRect(x, y, bw, 10);
      ctx.fillStyle = U.blue; ctx.fillRect(x, y, Math.min(v, 1) * lim, 10);
      if (v > 1) hatchRect(ctx, x + lim, y, (v - 1) * lim, 10);
      C.dashed(ctx, x + lim, y - 4, x + lim, y + 14, NRED);
      if (!small || v > 1) C.text(ctx, '한계', x + lim, y - 7, { size: 11, weight: 600, color: NRED, align: 'center' });
    };
    // Writes flow along the arrows all the time; the load bars fill to their level over 0.3-3s and hold.
    const flow = (ctx, pts, t, j) => { const [x, y] = at(pts, (t * 0.7 + j / 3) % 1); ctx.beginPath(); ctx.arc(x, y, 3.5, 0, TAU); ctx.fillStyle = U.blue; ctx.fill(); };
    hwa.scene(root, {
      height: 206, still: 4,
      frame: (ctx, w, h, t) => {
        const lv = hwa.smooth(ph(t % 6, 0.3, 3)), small = w < 480, aw = small ? 46 : 70;
        const apps = [0, 1, 2].map((j) => ({ x: 0, y: 8 + j * 64, w: aw, h: 44 })), acy = (j) => apps[j].y + 22;
        if (i === 0) {
          const gx = aw + (small ? 30 : 70), gw = w - gx, P = { x: gx + 10, y: 36, w: gw - 20, h: 74 };
          C.group(ctx, gx, 4, gw, 196, '레플리카 셋');
          apps.forEach((_, j) => C.arrow(ctx, [[aw, acy(j)], [P.x - 2, P.y + 24 + j * 12]], 1, U.blue, { width: 1.6 }));
          apps.forEach((_, j) => flow(ctx, [[aw, acy(j)], [P.x - 2, P.y + 24 + j * 12]], t, j));
          unit(ctx, P, '', null, { col: BLUE, lw: 2 });
          C.text(ctx, '프라이머리 1대', P.x + 10, P.y + 18, { size: 12, weight: 700, color: BLUE[1], base: 'middle' });
          C.text(ctx, '쓰기 부하', P.x + 10, P.y + 40, { size: 11, color: U.text, base: 'middle' });
          load(ctx, P.x + 10, P.y + 54, P.w - 20, 1.3 * lv, small);
          const sw = (P.w - 10) / 2;
          [0, 1].forEach((j) => {
            const b = { x: P.x + j * (sw + 10), y: 142, w: sw, h: 46 };
            C.line(ctx, [[b.x + sw / 2, P.y + P.h], [b.x + sw / 2, b.y]], LINE, 1);
            unit(ctx, b, `세컨더리 ${'AB'[j]}`, small ? null : '같은 쓰기', { size: 11 });
          });
        } else {
          const g = small ? 12 : 34, mw = small ? 58 : 84, mg = { x: aw + g, y: 64, w: mw, h: 64 };
          const sx = mg.x + mw + g, sw = w - sx, SH = [0, 1, 2].map((j) => ({ x: sx, y: 4 + j * 66, w: sw, h: 58 }));
          apps.forEach((_, j) => C.arrow(ctx, [[aw, acy(j)], [mg.x - 2, mg.y + 18 + j * 14]], 1, U.blue, { width: 1.6 }));
          SH.forEach((b, j) => C.arrow(ctx, [[mg.x + mw, mg.y + 18 + j * 14], [sx - 2, b.y + 30]], 1, U.blue, { width: 1.6 }));
          apps.forEach((_, j) => flow(ctx, [[aw, acy(j)], [mg.x - 2, mg.y + 18 + j * 14]], t, j));
          SH.forEach((b, j) => flow(ctx, [[mg.x + mw, mg.y + 18 + j * 14], [sx - 2, b.y + 30]], t, j + 0.5));
          unit(ctx, mg, 'mongos', null, { size: 12 });
          lbl(ctx, '샤드 키', mg.x + mw / 2, mg.y + mg.h + 16, { size: 11, weight: 600, color: U.text, align: 'center', bg: null });
          lbl(ctx, '계정 ID', mg.x + mw / 2, mg.y + mg.h + 32, { size: 11, weight: 600, color: U.text, align: 'center', bg: null });
          SH.forEach((b, j) => {
            C.box(ctx, b.x, b.y, b.w, b.h, { fill: U.plot, r: 8 });
            C.text(ctx, `샤드 ${j + 1} 프라이머리`, b.x + 10, b.y + 18, { size: 12, weight: 700, color: BLUE[1], base: 'middle' });
            load(ctx, b.x + 10, b.y + 36, b.w - 20, 0.42 * lv, small);
          });
        }
        apps.forEach((b) => unit(ctx, b, 'API', null, { size: 12 }));
      },
    });
  });

  // ---- One frame for the whole write: app pod, mongos column, replica set. Overview and alternatives share it.
  const NUM = '①②③④';
  const cxb = (b) => b.x + b.w / 2, cyb = (b) => b.y + b.h / 2, mid = (p) => at(p, 0.5);
  const topo = (w) => {
    const small = w < 480, AW = small ? 58 : 116, G = small ? 5 : 26, MW = small ? 52 : 86, RX = AW + G + MW + G, RW = w - RX;
    const PW = small ? Math.min(98, RW * 0.54) : Math.min(230, RW * 0.46), P = { x: RX + 6, y: 34, w: PW, h: 98 };
    const SX = P.x + PW + (small ? 14 : 48), SW = w - 6 - SX;
    return {
      small, AW, RX, RW, P, SX, SW,
      APP: { x: 4, y: 34, w: AW - 8, h: 40 }, DRV: { x: 4, y: 96, w: AW - 8, h: 76 },
      CA: { x: P.x + 5, y: P.y + 26, w: PW - 10, h: 28 }, OL: { x: P.x + 5, y: P.y + 62, w: PW - 10, h: 28 },
      D: { x: P.x, y: 170, w: PW, h: 56 }, A: { x: SX, y: 34, w: SW, h: 50 }, B: { x: SX, y: 96, w: SW, h: 50 },
      MG: { x: AW + G, y: 98, w: MW, h: 48 },
    };
  };
  // Groups go under the paths, cards over them.
  const drawGroups = (ctx, T, { pods, rs = true } = {}) => {
    C.group(ctx, 0, 6, T.AW, 230, pods || (T.small ? '파드' : 'API 파드'));
    if (rs) C.group(ctx, T.RX, 6, T.RW, 230, '레플리카 셋');
  };
  const drawDriver = (ctx, T, { n = 10, busy = 4, queue = 0 }) => {
    const b = T.DRV, cols = 5, g = 3, cw = (b.w - 12 - (cols - 1) * g) / cols;
    C.box(ctx, b.x, b.y, b.w, b.h, { r: 7, stroke: '#ced4da' });
    C.text(ctx, '드라이버', cxb(b), b.y + 14, { size: 11, weight: 700, color: U.strong, align: 'center', base: 'middle' });
    C.text(ctx, T.small ? '풀' : '커넥션 풀', cxb(b), b.y + 30, { size: 11, color: U.text, align: 'center', base: 'middle' });
    for (let j = 0; j < n; j++) {
      ctx.fillStyle = j < busy ? U.blue : '#dee2e6';
      ctx.fillRect(b.x + 6 + (j % cols) * (cw + g), b.y + 44 + Math.floor(j / cols) * 13, cw, 9);
    }
    for (let k = 0; k < queue; k++) unit(ctx, { x: b.x, y: b.y + b.h + 8 + k * 19, w: b.w, h: 16 }, '대기', null, { col: ORANGE, size: 11 });
  };
  const drawTopo = (ctx, T, { rs = true, drv = {} } = {}) => {
    const { P, CA, OL, small } = T;
    unit(ctx, T.APP, '앱', null, { size: 12 });
    drawDriver(ctx, T, drv);
    if (!rs) return;
    C.box(ctx, P.x, P.y, P.w, P.h, { r: 8, stroke: '#ced4da' });
    C.text(ctx, '프라이머리', P.x + 8, P.y + 14, { size: 12, weight: 700, color: U.strong, base: 'middle' });
    [[CA, tw(ctx, 'WiredTiger 캐시', 11, 600) < CA.w - 6 ? 'WiredTiger 캐시' : '캐시'], [OL, 'oplog']].forEach(([b, s]) => {
      C.box(ctx, b.x, b.y, b.w, b.h, { fill: U.cell, r: 5 });
      C.text(ctx, s, cxb(b), cyb(b), { size: 11, weight: 600, color: U.strong, align: 'center', base: 'middle' });
    });
    unit(ctx, T.D, '디스크', small ? '저널' : '저널, 데이터 파일', { size: 12 });
    unit(ctx, T.A, small ? '세컨더리A' : '세컨더리 A', small ? null : 'oplog 다시 실행, 저널', { size: small ? 11 : 12 });
    unit(ctx, T.B, small ? '세컨더리B' : '세컨더리 B', small ? null : 'oplog 다시 실행, 저널', { size: small ? 11 : 12 });
  };
  const mark = (ctx, [x, y], n, color) => {
    ctx.beginPath(); ctx.arc(x, y, 8.5, 0, TAU); ctx.fillStyle = color; ctx.fill();
    C.text(ctx, NUM[n - 1], x, y + 0.5, { size: 12, weight: 700, color: '#fff', align: 'center', base: 'middle' });
  };
  // Paths of the default majority write. Writes run 4px above the centre lines, acknowledgements 4px below.
  const paths = (T) => {
    const { APP, DRV, P, D, A, B } = T, dr = DRV.x + DRV.w, pr = P.x + P.w;
    return {
      inner: [[cxb(APP), APP.y + APP.h], [cxb(APP), DRV.y]],
      send: [[dr, DRV.y + 16], [P.x, DRV.y + 16]],
      disk: [[cxb(P), P.y + P.h], [cxb(P), D.y]],
      repA: [[pr, cyb(A) - 4], [A.x, cyb(A) - 4]], repB: [[pr, cyb(B) - 4], [B.x, cyb(B) - 4]],
      ackA: [[A.x, cyb(A) + 4], [pr, cyb(A) + 4]], ackB: [[B.x, cyb(B) + 4], [pr, cyb(B) + 4]],
      reply: [[P.x, DRV.y + 30], [dr, DRV.y + 30]],
    };
  };
  const gapX = (T) => (T.P.x + T.P.w + T.SX) / 2, gapY = (T) => (T.A.y + T.A.h + T.B.y) / 2;
  const blue = (ctx, ps, dash) => ps.forEach((p) => C.arrow(ctx, p, 1, U.blue, { width: 1.8, dash }));
  const purple = (ctx, ps) => ps.forEach((p) => C.arrow(ctx, p, 1, U.purple, { width: 1.8 }));
  const MAPH = 286, ALTH = 244;

  // Overview: the four steps of one majority write as a numbered map.
  const GREY = '#ced4da';
  each('overview', (root) => hwa.scene(root, {
    height: MAPH, still: tour(0, 4).still,
    frame: (ctx, w, h, t) => {
      const T = topo(w), R = paths(T), m4 = [mid(R.reply)[0], R.reply[0][1] + 13], Q = tour(t, 4);
      const legs = [[[R.inner, R.send], U.blue], [[R.disk], U.blue], [[[R.repA, R.repB]], U.blue], [[[R.ackA, R.ackB], R.reply], U.purple]];
      drawGroups(ctx, T);
      blue(ctx, [R.inner, R.send, R.disk, R.repA, R.repB]);
      purple(ctx, [R.ackA, R.ackB, R.reply]);
      drawTopo(ctx, T);
      [[mid(R.send)[0], R.send[0][1] - 13], [cxb(T.P) + 14, (T.P.y + T.P.h + T.D.y) / 2], [gapX(T), gapY(T)], m4]
        .forEach((sp, j) => mark(ctx, sp, j + 1, Q.lit(j) ? legs[j][1] : GREY));
      if (Q.a >= 0) dot(ctx, legs[Q.a][0], Q.k, legs[Q.a][1]);
      C.line(ctx, [[m4[0], m4[1] + 10], [m4[0], 252]], NPURPLE, 1);
      note(ctx, '④ 응답은 과반이 저널에 적은 뒤에 나간다', T.small ? 2 : m4[0] - 30, 262, NPURPLE, { size: T.small ? 11.5 : 12 });
    },
  }));

  // w: 1 on the same frame: the reply leaves before replication, which follows dashed.
  each('w1', (root) => hwa.scene(root, {
    height: ALTH, still: tour(0, 4).still,
    frame: (ctx, w, h, t) => {
      const T = topo(w), R = paths(T), Q = tour(t, 4);
      const legs = [[[R.inner, R.send], U.blue], [[R.disk], U.blue], [[R.reply], U.purple], [[[R.repA, R.repB]], U.blue]];
      drawGroups(ctx, T);
      blue(ctx, [R.inner, R.send, R.disk]);
      blue(ctx, [R.repA, R.repB], [4, 3]);
      purple(ctx, [R.reply]);
      drawTopo(ctx, T);
      [[mid(R.send)[0], R.send[0][1] - 13], [cxb(T.P) + 14, (T.P.y + T.P.h + T.D.y) / 2], [mid(R.reply)[0], R.reply[0][1] + 13], [gapX(T), gapY(T)]]
        .forEach((sp, j) => mark(ctx, sp, j + 1, Q.lit(j) ? legs[j][1] : GREY));
      if (Q.a >= 0) dot(ctx, legs[Q.a][0], Q.k, legs[Q.a][1]);
    },
  }));

  // maxPoolSize 10 on the same frame: ten busy connections, the rest queued in the driver.
  // Step 1 fills the ten connections while a request moves, step 2 queues the overflow, step 3 lights the total.
  each('pool10', (root) => hwa.scene(root, {
    height: ALTH, still: tour(0, 3).still,
    frame: (ctx, w, h, t) => {
      const T = topo(w), R = paths(T), x = T.SX, Q = tour(t, 3), past = (j) => Q.a < 0 || Q.a > j;
      const busy = past(0) ? 10 : Q.a === 0 ? Math.ceil(10 * Q.k) : 0, queue = past(1) ? 3 : Q.a === 1 ? Math.ceil(3 * Q.k) : 0;
      drawGroups(ctx, T, { pods: T.small ? '파드' : 'API 파드 300개' });
      blue(ctx, [R.inner, R.send]);
      drawTopo(ctx, T, { drv: { busy, queue } });
      C.text(ctx, '열린 연결', x, 176, { size: 11, color: U.text });
      if (Q.a < 0 || Q.a === 2) C.text(ctx, '약 3,600', x, 196, { size: 14, weight: 700, color: U.strong });
      mark(ctx, [mid(R.send)[0], R.send[0][1] - 13], 1, Q.lit(0) ? U.blue : GREY);
      mark(ctx, [T.AW + 12, T.DRV.y + T.DRV.h + 30], 2, Q.lit(1) ? NORANGE : GREY);
      mark(ctx, [x - 14, 186], 3, Q.lit(2) ? U.blue : GREY);
      if (Q.a === 0) dot(ctx, [R.inner, R.send], Q.k, U.blue);
    },
  }));

  // Sharded cluster on the same frame: mongos takes the empty column, three shards replace the replica set.
  // Step 1 to mongos, step 2 mongos to the shard that holds the key, step 3 that shard's primary takes it and replicates.
  each('sharded', (root) => hwa.scene(root, {
    height: ALTH, still: tour(0, 3).still,
    frame: (ctx, w, h, t) => {
      const T = topo(w), R = paths(T), { MG, DRV, P, small } = T, sz = small ? 11 : 12, Q = tour(t, 3);
      const CF = { x: MG.x, y: 34, w: MG.w, h: 36 };
      const SH = [0, 1, 2].map((j) => ({ x: T.RX, y: 6 + j * 78, w: T.RW, h: 70 }));
      const PR = SH.map((g) => ({ x: P.x, y: g.y + 26, w: P.w, h: 36 }));
      const SE = SH.map((g) => ({ x: T.SX, y: g.y + 26, w: T.SW, h: 36 }));
      const my = cyb(MG), ex = (MG.x + MG.w + P.x) / 2, to = (j) => [[MG.x + MG.w, my], [ex, my], [ex, cyb(PR[j])], [P.x, cyb(PR[j])]];
      drawGroups(ctx, T, { rs: false });
      SH.forEach((g, j) => C.group(ctx, g.x, g.y, g.w, g.h, `샤드 ${j + 1}`));
      SH.forEach((_, j) => C.line(ctx, [[P.x + P.w, cyb(PR[j])], [T.SX, cyb(PR[j])]], LINE, 1));
      C.dashed(ctx, cxb(CF), CF.y + CF.h, cxb(MG), MG.y, LINE);
      [0, 2].forEach((j) => C.line(ctx, to(j), LINE, 1));
      blue(ctx, [R.inner, [[DRV.x + DRV.w, my], [MG.x, my]], to(1)]);
      drawTopo(ctx, T, { rs: false });
      unit(ctx, CF, 'config', small ? null : '서버', { size: 11 });
      unit(ctx, MG, 'mongos', null, { size: 11 });
      PR.forEach((b, j) => unit(ctx, b, '프라이머리', null, { size: sz, lit: j === 1 && (Q.a < 0 || Q.a === 2) }));
      SE.forEach((b) => unit(ctx, b, small ? '세컨더리' : '세컨더리 2대', null, { size: sz }));
      mark(ctx, small ? [DRV.x + DRV.w - 2, DRV.y - 4] : [(DRV.x + DRV.w + MG.x) / 2, my - 14], 1, Q.lit(0) ? U.blue : GREY);
      mark(ctx, [MG.x + MG.w - 2, MG.y - 4], 2, Q.lit(1) ? U.blue : GREY);
      mark(ctx, [P.x + P.w - 2, PR[1].y - 4], 3, Q.lit(2) ? U.blue : GREY);
      const legs = [[R.inner, [[DRV.x + DRV.w, my], [MG.x, my]]], [to(1)], [[[P.x + P.w, cyb(PR[1])], [T.SX, cyb(PR[1])]]]];
      if (Q.a >= 0) dot(ctx, legs[Q.a], Q.k, U.blue);
    },
  }));
})();
