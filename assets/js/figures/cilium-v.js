// Versions v2..v4 of the Cilium post figures (v1 is cilium.js). v2 the real thing (CLI output, header, capture),
// v3 flow (sequence or node graph), v4 one metric. Addresses and facts follow v1.
(() => {
  const U = hwa.ui, C = hwa.cv;
  const clip = (t, a, b) => Math.max(0, Math.min(1, (t - a) / (b - a)));
  const lerp = (a, b, k) => a + (b - a) * k;
  const play = (time, T, sec, hold = 2.6) => Math.min((time % (sec + hold)) / sec, 1) * T;
  const vary = (id, n, o) => hwa.variant(id, n, o);
  // Terminal versions play 1.3 times faster than the shared pace.
  const fast = (id, n, o) => vary(id, n, { ...o, still: o.still / 1.3, frame: (ctx, w, h, t, say) => o.frame(ctx, w, h, t * 1.3, say) });
  const RED = U.tones.bad[1], INK = '#495057', NOTE = '#d9480f';
  const SOFT = { [U.blue]: '#e7f5ff', [U.purple]: '#f3f0ff', [INK]: '#f1f3f5', [U.orange]: '#fff4e6', [RED]: '#fff5f5', [NOTE]: '#fff4e6' };
  const MONO = (size = 12, weight = 500) => `${weight} ${size}px "JetBrains Mono", ui-monospace, Menlo, monospace`;
  const mtext = (ctx, s, x, y, col, { size = 12, weight = 500, align = 'left' } = {}) => {
    ctx.font = MONO(size, weight); ctx.fillStyle = col; ctx.textAlign = align; ctx.textBaseline = 'middle'; ctx.fillText(s, x, y);
  };
  const dots = (p) => '.'.repeat(1 + (Math.floor(p * 3) % 3));
  const pick = (s, small) => (Array.isArray(s) ? s[small ? 1 : 0] : s);
  const tw = (ctx, s, size = 11, weight = 700) => { ctx.font = U.font(size, weight); return ctx.measureText(s).width; };
  // Text on a white plate so a line behind it does not cut the letters.
  const lbl = (ctx, s, x, y, col, align = 'center', size = 11) => {
    const wd = tw(ctx, s, size), x0 = align === 'center' ? x - wd / 2 : align === 'right' ? x - wd : x;
    ctx.fillStyle = '#fff'; ctx.fillRect(x0 - 3, y - size / 2 - 3, wd + 6, size + 6);
    C.text(ctx, s, x, y + 0.5, { size, weight: 700, color: col, align, base: 'middle' });
  };
  const card = (ctx, b, t, s, { dim = false, dash, red = false, on = false } = {}) => {
    ctx.beginPath(); ctx.roundRect(b.x + 0.5, b.y + 0.5, b.w - 1, b.h - 1, 8);
    ctx.fillStyle = red ? SOFT[RED] : '#fff'; ctx.fill();
    if (red) { ctx.globalAlpha *= 0.35; ctx.fillStyle = C.hatch(ctx, RED); ctx.fill(); ctx.globalAlpha /= 0.35; }
    ctx.setLineDash(dash || []);
    ctx.strokeStyle = red ? RED : on ? U.accent : '#ced4da'; ctx.lineWidth = red || on ? 2 : 1; ctx.stroke();
    ctx.setLineDash([]);
    const cy = b.y + b.h / 2, cx = b.x + b.w / 2;
    C.text(ctx, t, cx, s ? cy - 8 : cy, { size: 12, weight: 700, color: red ? RED : dim ? U.muted : U.strong, align: 'center', base: 'middle' });
    if (s) C.text(ctx, s, cx, cy + 9, { size: 11, weight: 600, color: red ? RED : dim ? U.muted : '#5f6b76', align: 'center', base: 'middle' });
  };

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
    const fs = w < 380 ? 11 : 12;
    let i = 0;
    rows.forEach((r) => {
      if (p < r.at) return;
      const yy = y + i * lh + lh / 2;
      i++;
      ctx.globalAlpha = clip(p, r.at, r.at + 0.25);
      if (r.hi && (r.end === undefined || p >= r.end)) { ctx.fillStyle = SOFT[r.hi]; ctx.fillRect(x - 6, yy - lh / 2 + 1, w + 12, lh - 2); }
      if (r.wait) {
        mtext(ctx, r.text, x, yy, U.orange, { size: fs, weight: 700 });
        ctx.font = MONO(fs, 700);
        const x0 = x + ctx.measureText(r.text).width + 8, full = Math.min(90, w - (x0 - x) - 4), ww = full * clip(p, r.at, r.end);
        if (ww > 1) { ctx.fillStyle = C.hatch(ctx, U.orange); ctx.fillRect(x0, yy - 5, ww, 10); ctx.strokeStyle = U.orange; ctx.lineWidth = 1; ctx.strokeRect(x0 + 0.5, yy - 4.5, ww - 1, 9); }
      } else {
        const running = r.end !== undefined && p < r.end;
        mtext(ctx, running ? r.run + dots(p) : r.text, x, yy, running ? U.muted : r.col || INK, { size: fs, weight: running ? 500 : 700 });
        if (r.right && !running) mtext(ctx, r.right, x + w, yy, U.muted, { size: 11, align: 'right' });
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
  // A terminal version: rows timed in seconds of play, T seconds long.
  const termV = (id, T, height, title, rows, extra) => fast(id, 2, {
    height, still: T + 0.1,
    frame: (ctx, w, h, time) => {
      const p = play(time, T, T), R = typeof rows === 'function' ? rows(w < 480) : rows;
      term(ctx, 0, 0, w, h - 2, title);
      logRows(ctx, 14, 30, w - 28, p, R);
      if (extra) extra(ctx, w, h, p);
    },
  });

  // v3 parts: sequence columns, messages and activity notes.
  const seqCols = (ctx, w, names, bottom) => {
    const n = names.length, X = (c) => (w / n) * (c + 0.5), bw = Math.min(w / n - 10, 130);
    names.forEach((s, c) => {
      C.line(ctx, [[X(c), 30], [X(c), bottom]], '#dee2e6', 1);
      card(ctx, { x: X(c) - bw / 2, y: 2, w: bw, h: 28 }, s);
    });
    return X;
  };
  const smsg = (ctx, X, a, b, y, s, col, k, dash) => {
    if (k <= 0) return;
    const dir = b > a ? 1 : -1, x0 = X(a) + 7 * dir, x1 = X(b) - 7 * dir;
    C.arrow(ctx, [[x0, y], [x1, y]], k, col, { width: 1.6, dash: dash ? [4, 3] : null });
    if (k > 0.4 && s) {
      ctx.globalAlpha = clip(k, 0.4, 0.9);
      C.text(ctx, s, (x0 + x1) / 2, y - 7, { size: 11, weight: 700, color: col === U.orange ? NOTE : col, align: 'center' });
      ctx.globalAlpha = 1;
    }
  };
  // rows: ['m', from, to, text, col, dashed] | ['a', column, text, col]. Text may be [desktop, phone]. One row per step.
  const SR = { m: 36, a: 32 };
  const seqH = (rows) => 40 + rows.reduce((s, r) => s + SR[r[0]], 0) + 6;
  const seqV = (id, cols, rows) => {
    const n = rows.length, sec = n * 0.9;
    vary(id, 3, {
      height: seqH(rows), still: sec + 0.1,
      frame: (ctx, w, h, time) => {
        const small = w < 480, p = play(time, n, sec), X = seqCols(ctx, w, cols.map((c) => pick(c, small)), h - 4);
        let y = 40;
        rows.forEach((r, i) => {
          const k = clip(p, i, i + 0.6);
          if (r[0] === 'm') smsg(ctx, X, r[1], r[2], y + 24, pick(r[3], small), r[4] || U.blue, k, r[5]);
          else if (k > 0) {
            const s = pick(r[2], small), col = r[3] || INK, off = col === U.muted, bw = tw(ctx, s) + 16, bx = Math.max(0, Math.min(w - bw, X(r[1]) - bw / 2));
            ctx.globalAlpha = k;
            ctx.beginPath(); ctx.roundRect(bx + 0.5, y + 4.5, bw - 1, 22, 6);
            ctx.fillStyle = off ? U.plot : SOFT[col] || '#fff'; ctx.fill();
            ctx.setLineDash(off ? [3, 3] : []); ctx.strokeStyle = off ? '#adb5bd' : col === INK ? U.grid : col; ctx.lineWidth = 1; ctx.stroke(); ctx.setLineDash([]);
            C.text(ctx, s, bx + bw / 2, y + 16, { size: 11, weight: 700, color: col === U.orange ? NOTE : col, align: 'center', base: 'middle' });
            ctx.globalAlpha = 1;
          }
          y += SR[r[0]];
        });
      },
    });
  };
  // Node graph. nodes: { id, r (row), fx (centre as a fraction of w), t, s, w?, dim, dash, red, at }.
  // edges: { a, b, t (string or [[text, col]...]), col, at, off, lp ('a' above, 'b' below, 'l', 'r'), dash }.
  const flow = (ctx, w, p, nodes, edges, { top = 4, rowH = 72, bh = 42, bw } = {}) => {
    const bw0 = bw || Math.min(150, w * 0.36), B = {}, labels = [];
    nodes.forEach((n) => { const ww = Math.min(n.w || bw0, w); B[n.id] = { ...n, w: ww, h: bh, x: Math.max(0, Math.min(w - ww, n.fx * w - ww / 2)), y: top + n.r * rowH }; });
    edges.forEach((e) => {
      const A = B[e.a], Z = B[e.b], k = clip(p, e.at, e.at + 0.6), col = e.col || U.blue, off = e.off || 0;
      if (k <= 0) return;
      let pts, lx, ly, align = 'center', stack = 'mid';
      if (A.r === Z.r) {
        const d = Z.x > A.x ? 1 : -1, y = A.y + bh / 2 + off;
        pts = [[d > 0 ? A.x + A.w + 2 : A.x - 2, y], [d > 0 ? Z.x - 2 : Z.x + Z.w + 2, y]];
        lx = (pts[0][0] + pts[1][0]) / 2;
        if (e.lp === 'b') { ly = A.y + bh + 11; stack = 'down'; } else { ly = A.y - 11; stack = 'up'; }
      } else {
        const d = Z.r > A.r ? 1 : -1, ax = A.x + A.w / 2 + off, zx = Z.x + Z.w / 2 + off;
        pts = [[ax, d > 0 ? A.y + bh + 2 : A.y - 2], [zx, d > 0 ? Z.y - 2 : Z.y + bh + 2]];
        const lp = e.lp || (Math.abs(ax - zx) < 1 ? 'r' : 'c');
        lx = (ax + zx) / 2 + (lp === 'r' ? 8 : lp === 'l' ? -8 : 0);
        ly = (pts[0][1] + pts[1][1]) / 2;
        align = lp === 'r' ? 'left' : lp === 'l' ? 'right' : 'center';
      }
      C.arrow(ctx, pts, k, col, { width: 1.6, dash: e.dash ? [5, 4] : null });
      if (e.t && k > 0.5) labels.push([e.t, lx, ly, align, stack, col]);
    });
    nodes.forEach((n) => {
      const b = B[n.id], k = n.at === undefined ? 1 : clip(p, n.at, n.at + 0.4);
      ctx.globalAlpha = 0.25 + 0.75 * k;
      card(ctx, b, n.t, n.s, { dim: n.dim, dash: n.dash, red: n.red && k >= 1, on: n.on });
      ctx.globalAlpha = 1;
    });
    labels.forEach(([t, lx, ly, align, stack, col]) => {
      const L = typeof t === 'string' ? [[t, col]] : t, n = L.length;
      L.forEach(([s, c], i) => {
        const y = stack === 'up' ? ly - (n - 1 - i) * 15 : stack === 'down' ? ly + i * 15 : ly + (i - (n - 1) / 2) * 15;
        lbl(ctx, s, lx, y, c === U.orange ? NOTE : c || col, align);
      });
    });
    return B;
  };
  // Polyline of a quadratic arc from x0 to x1 at y, bulging by dy.
  const arc = (x0, x1, y, dy) => Array.from({ length: 17 }, (_, i) => { const t = i / 16; return [lerp(x0, x1, t), y + 4 * dy * t * (1 - t)]; });

  // v4 parts: big number and semicircle gauge.
  const big = (ctx, label, value, x, y, col, size = 40, align = 'left') => {
    C.text(ctx, label, x, y, { size: 12, weight: 600, color: U.muted, align, base: 'middle' });
    C.text(ctx, value, x, y + 14 + size * 0.5, { size, weight: 700, color: col, align, base: 'middle' });
  };
  const gauge = (ctx, cx, cy, r, f, col, value, label) => {
    ctx.lineCap = 'butt';
    ctx.beginPath(); ctx.arc(cx, cy, r, Math.PI, Math.PI * 2); ctx.strokeStyle = U.cell; ctx.lineWidth = 16; ctx.stroke();
    if (f > 0) { ctx.beginPath(); ctx.arc(cx, cy, r, Math.PI, Math.PI + Math.PI * Math.min(1, f)); ctx.strokeStyle = col; ctx.stroke(); }
    C.text(ctx, value, cx, cy - 16, { size: 30, weight: 700, color: col, align: 'center', base: 'middle' });
    if (label) C.text(ctx, label, cx, cy + 14, { size: 12, weight: 600, color: U.muted, align: 'center', base: 'middle' });
  };
  // Row of cells with names; state per cell: 0 empty, 1 filled (col), 2 skipped (dashed, struck).
  const cells = (ctx, x, y, w, names, state, col, ch = 34) => {
    const g = 6, cw = (w - g * (names.length - 1)) / names.length;
    names.forEach((s, i) => {
      const cx = x + i * (cw + g), st = s ? state[i] : -1;
      if (st === -1) return;
      C.box(ctx, cx, y, cw, ch, { fill: st === 1 ? SOFT[col] || U.cell : st === 2 ? U.plot : '#fff', stroke: st === 1 ? col : U.grid, dash: st === 2 ? [3, 3] : null, r: 6 });
      C.text(ctx, s, cx + cw / 2, y + ch / 2 + 0.5, { size: 11, weight: 700, color: st === 1 ? col : U.muted, align: 'center', base: 'middle' });
      if (st === 2) C.line(ctx, [[cx + 6, y + ch - 6], [cx + cw - 6, y + 6]], '#adb5bd', 1.2);
    });
    return cw;
  };

  // ---------- LB IPAM ----------
  termV('cilium-lbipam', 6, 200, 'kubectl', [
    { at: 0, text: '$ kubectl apply -f ingress-nginx.yaml', col: U.blue },
    { at: 0.5, text: 'service/ingress-nginx created' },
    { at: 1.1, text: '$ kubectl get svc ingress-nginx -w', col: U.blue },
    { at: 1.5, text: 'NAME           TYPE          EXTERNAL-IP', col: U.muted },
    { at: 1.8, text: 'ingress-nginx  LoadBalancer  <pending>', col: U.orange },
    { at: 2.4, end: 3.4, run: 'operator  lb-pool-lab', text: 'operator  lb-pool-lab → 203.0.113.10', col: INK },
    { at: 3.6, text: 'ingress-nginx  LoadBalancer  203.0.113.10', col: U.blue, hi: U.blue },
    { at: 4.4, end: 5.6, run: 'agent', text: 'agent  BGP 광고, eBPF 맵', col: U.purple },
  ]);
  vary('cilium-lbipam', 3, {
    height: 262, still: 6.1,
    frame: (ctx, w, h, time) => {
      const p = play(time, 6, 5.4);
      flow(ctx, w, p, [
        { id: 'k', r: 0, fx: 0.25, t: 'kubectl', s: 'type: LoadBalancer' },
        { id: 'a', r: 1, fx: 0.25, t: 'API 서버', s: p >= 3 ? '203.0.113.10' : '<pending>' },
        { id: 'o', r: 1, fx: 0.75, t: 'cilium-operator', s: 'lb-pool-lab' },
        { id: 'g', r: 2, fx: 0.25, t: 'cilium-agent', s: '노드마다' },
        { id: 'b', r: 3, fx: 0.25, t: 'BGP 광고', s: '203.0.113.10', at: 4.4 },
        { id: 'e', r: 3, fx: 0.75, t: 'eBPF 맵', s: 'Service 맵', at: 4.8 },
      ], [
        { a: 'k', b: 'a', t: 'Service', at: 0.4, lp: 'l' },
        { a: 'a', b: 'o', t: 'watch', at: 1.2, off: -7 },
        { a: 'o', b: 'a', t: '203.0.113.10', col: U.purple, at: 2.2, off: 7, lp: 'b' },
        { a: 'a', b: 'g', t: 'watch', at: 3.4, lp: 'l' },
        { a: 'g', b: 'b', at: 4.1 },
        { a: 'g', b: 'e', at: 4.5 },
      ], { rowH: 70 });
    },
  });
  vary('cilium-lbipam', 4, {
    height: 92, still: 4.1,
    frame: (ctx, w, h, time) => {
      const p = play(time, 4, 4), got = p >= 2.6;
      big(ctx, 'ingress-nginx EXTERNAL-IP', got ? '203.0.113.10' : '<pending>', 0, 14, got ? U.blue : U.orange, w < 380 ? 34 : 40);
    },
  });

  // ---------- pool ----------
  termV('cilium-pool', 6, 238, 'kubectl', [
    { at: 0, text: '$ kubectl get svc -A | grep LoadBalancer', col: U.blue },
    { at: 0.5, text: '다른 Service   203.0.113.1' },
    { at: 0.9, text: '다른 Service   ...' },
    { at: 1.3, text: '다른 Service   203.0.113.9' },
    { at: 2.0, text: 'ingress-nginx  203.0.113.10', col: U.blue, hi: U.blue },
    { at: 2.8, text: '$ kubectl get ciliumloadbalancerippools', col: U.blue },
    { at: 3.2, text: 'NAME         IPS AVAILABLE', col: U.muted },
    { at: 3.5, text: 'lb-pool-lab  20', right: '30개 중' },
    { at: 4.2, text: '.0, .31  allowFirstLastIPs: "No"', col: U.muted },
  ]);
  vary('cilium-pool', 3, {
    height: 150, still: 5.1,
    frame: (ctx, w, h, time) => {
      const p = play(time, 5, 5), cw = w / 32, sy = 74, sh = 24;
      // The /27 as 32 cells; .1 to .9 fill for other Services, then .10 for ingress-nginx.
      for (let i = 0; i < 32; i++) {
        const x = i * cw, edge = i === 0 || i === 31, used = i > 0 && i < 10 && p >= 1 + i * 0.15, mine = i === 10 && p >= 3.2;
        C.box(ctx, x + 0.5, sy, cw - 1, sh, { fill: mine ? SOFT[U.blue] : used ? '#e9ecef' : edge ? U.plot : '#fff', stroke: mine ? U.blue : '#ced4da', dash: edge ? [2, 2] : null, r: 2 });
      }
      ctx.font = U.font(11, 700);
      const t1 = '다른 Service 9개', w1 = ctx.measureText(t1).width + 16, t2 = 'ingress-nginx', w2 = ctx.measureText(t2).width + 16, x2 = Math.max(w1 + 14, 10.5 * cw - w2 / 2);
      const tagAt = (s, x, ww, col) => { C.box(ctx, x, 6, ww, 22, { fill: SOFT[col] || U.cell, stroke: col === INK ? U.grid : col, r: 6 }); C.text(ctx, s, x + ww / 2, 17.5, { size: 11, weight: 700, color: col, align: 'center', base: 'middle' }); };
      tagAt(t1, 0, w1, INK);
      C.arrow(ctx, [[w1 / 2, 30], [w1 / 2, 44], [5 * cw, 44], [5 * cw, sy - 3]], clip(p, 0.4, 1), U.muted, { width: 1.4 });
      if (p >= 2.4) {
        tagAt(t2, x2, w2, U.blue);
        C.arrow(ctx, [[x2 + w2 / 2, 30], [x2 + w2 / 2, 54], [10.5 * cw, 54], [10.5 * cw, sy - 3]], clip(p, 2.6, 3.2), U.blue, { width: 1.6 });
      }
      const ty = sy + sh + 12;
      C.text(ctx, '.0', 0, ty, { size: 11, weight: 600, color: U.muted, base: 'middle' });
      C.text(ctx, '.1 ~ .9', 5 * cw, ty, { size: 11, weight: 600, color: U.text, align: 'center', base: 'middle' });
      if (p >= 3.2) C.text(ctx, '.10', 10.5 * cw, ty, { size: 11, weight: 700, color: U.blue, align: 'center', base: 'middle' });
      C.text(ctx, '.31', w, ty, { size: 11, weight: 600, color: U.muted, align: 'right', base: 'middle' });
      C.text(ctx, w < 480 ? '203.0.113.0/27  할당 가능 30' : 'lb-pool-lab  203.0.113.0/27  주소 32개  할당 가능 30', 0, h - 12, { size: 12, weight: 700, color: U.strong, base: 'middle' });
    },
  });
  vary('cilium-pool', 4, {
    height: 140, still: 4.1,
    frame: (ctx, w, h, time) => {
      const p = play(time, 4, 4), n = Math.min(10, Math.floor(p / 0.3));
      big(ctx, 'ingress-nginx', n >= 10 ? '203.0.113.10' : '-', 0, 12, U.blue, w < 380 ? 34 : 40);
      const y = 96, bw = w;
      C.text(ctx, '할당', 0, y - 12, { size: 12, weight: 600, color: U.muted, base: 'middle' });
      C.text(ctx, `${n} / 30`, w, y - 12, { size: 12, weight: 700, color: U.blue, align: 'right', base: 'middle' });
      for (let i = 0; i < 30; i++) {
        const cw = bw / 30, on = i < n;
        ctx.fillStyle = on ? (i === 9 ? U.blue : '#adb5bd') : '#fff'; ctx.fillRect(i * cw + 0.5, y, cw - 1.5, 18);
        if (!on) { ctx.strokeStyle = U.grid; ctx.lineWidth = 1; ctx.strokeRect(i * cw + 1, y + 0.5, cw - 2.5, 17); }
      }
    },
  });

  // ---------- BGP node selection ----------
  termV('cilium-bgp-select', 6, 238, 'kubectl', [
    { at: 0, text: '$ kubectl get nodes -L enable-bgp,bgp-peer', col: U.blue },
    { at: 0.4, text: 'NAME    ENABLE-BGP  BGP-PEER', col: U.muted },
    { at: 0.7, text: 'node-1  true        core1' },
    { at: 1.0, text: 'node-2  true        core2' },
    { at: 1.3, text: 'node-3' },
    { at: 2.2, text: '$ kubectl get ciliumbgpnodeconfigs', col: U.blue },
    { at: 2.6, text: 'NAME', col: U.muted },
    { at: 3.0, end: 3.8, run: 'node-1', text: 'node-1', col: U.blue, hi: U.blue, right: 'BGP ↔ core1' },
    { at: 3.8, end: 4.6, run: 'node-2', text: 'node-2', col: U.blue, hi: U.blue, right: 'BGP ↔ core2' },
    { at: 5.0, text: '# node-3 없음', col: U.muted },
  ]);
  seqV('cilium-bgp-select', ['cilium-operator', 'node-1', 'node-2', 'node-3'].map((s, i) => (i ? s : [s, 'operator'])), [
    ['a', 0, ['ClusterConfig core1, core2', 'ClusterConfig']],
    ['m', 0, 1, ['NodeConfig  bgp-peer=core1', 'NodeConfig']],
    ['a', 1, ['BGP ↔ core1', 'BGP core1'], U.orange],
    ['m', 0, 2, ['NodeConfig  bgp-peer=core2', 'NodeConfig']],
    ['a', 2, ['BGP ↔ core2', 'BGP core2'], U.orange],
    ['a', 3, ['라벨 없음  BGP 없음', 'BGP 없음'], U.muted],
  ]);
  vary('cilium-bgp-select', 4, {
    height: 150, still: 4.1,
    frame: (ctx, w, h, time) => {
      const p = play(time, 4, 4), n = (p >= 1 ? 1 : 0) + (p >= 2 ? 1 : 0);
      big(ctx, 'BGP 노드', `${n} / 3`, 0, 12, U.orange);
      const g = 8, cw = Math.min(140, (w - 2 * g) / 3), y = 84;
      ['core1', 'core2', null].forEach((rt, i) => {
        const on = rt && n > i, b = { x: i * (cw + g), y, w: cw, h: 48 };
        card(ctx, b, `node-${i + 1}`, rt ? (on ? `BGP ${rt}` : '') || null : (p >= 3 ? 'BGP 없음' : null), { dim: !rt, dash: rt ? null : [3, 3], on });
      });
    },
  });

  // ---------- BGP session ----------
  termV('cilium-bgp-session', 8, 238, 'node-1', [
    { at: 0, text: '$ cilium bgp peers', col: U.blue },
    { at: 0.4, text: 'Node      node-1' },
    { at: 0.7, text: 'Local AS  65130   Peer AS  65133' },
    { at: 1.0, text: 'Peer      192.168.0.1:179  TTL 2' },
    { at: 1.4, end: 2.8, run: 'Session   active', text: 'Session   established', col: U.blue, hi: U.blue },
    { at: 3.0, text: 'Hold 9s   Keepalive 3s' },
    { at: 3.6, text: '00:03  KEEPALIVE', col: NOTE },
    { at: 4.2, text: '00:06  KEEPALIVE', col: NOTE },
    { at: 4.6, end: 6.8, wait: true, text: 'KEEPALIVE 0개' },
    { at: 7.0, text: '00:15  hold 9s 만료 → 끊김', col: RED, hi: RED },
  ]);
  vary('cilium-bgp-session', 3, {
    height: (w) => (w < 480 ? 4 + 4 * 62 + 42 + 6 : 120), still: 5.6,
    frame: (ctx, w, h, time) => {
      const small = w < 480, p = play(time, 5.5, 5.5);
      const N = [['Connect', 'TCP 179  TTL 2'], ['OpenSent', 'OPEN AS 65130'], ['OpenConfirm', 'OPEN AS 65133'], ['Established', 'KEEPALIVE 3초'], ['Idle', 'hold 9초 만료']];
      flow(ctx, w, p, N.map(([t, s], i) => ({ id: i, r: small ? i : 0, fx: small ? 0.5 : (i + 0.5) / 5, t, s, at: i, red: i === 4, on: i === 3 && p >= 3 && p < 4 })),
        [0, 1, 2, 3].map((i) => ({ a: i, b: i + 1, at: i + 0.4, col: i === 3 ? RED : U.orange, dash: i === 3, t: i === 3 ? 'KEEPALIVE 0개' : null })),
        { rowH: 62, top: small ? 4 : 40, bw: small ? Math.min(180, w * 0.6) : Math.min(140, w / 5 - 14) });
    },
  });
  vary('cilium-bgp-session', 4, {
    height: 196, still: 9.1,
    frame: (ctx, w, h, time) => {
      // hold timer: KEEPALIVE at 3s and 6s resets it to 9; then none arrive and it runs out at 15s.
      const p = play(time, 15, 9), last = [0, 3, 6].filter((t) => p >= t).pop(), rem = Math.max(0, 9 - (p - last)), out = rem <= 0;
      gauge(ctx, w / 2, 110, 84, rem / 9, out ? RED : U.orange, out ? '끊김' : `${Math.ceil(rem)}초`, 'hold 남은 시간');
      const L = 10, R = w - 10, X = (t) => L + (t / 15) * (R - L), y = 150;
      C.line(ctx, [[L, y], [R, y]], U.grid, 2);
      C.line(ctx, [[L, y], [X(p), y]], U.now, 2);
      [3, 6].forEach((t) => { if (p >= t) { ctx.beginPath(); ctx.arc(X(t), y, 5, 0, Math.PI * 2); ctx.fillStyle = U.orange; ctx.fill(); C.text(ctx, `${t}초`, X(t), y + 18, { size: 11, weight: 700, color: NOTE, align: 'center', base: 'middle' }); } });
      if (out) C.event(ctx, X(15) - 1, y - 10, y + 8, '', RED);
      C.text(ctx, 'KEEPALIVE', L, y - 14, { size: 11, weight: 600, color: U.muted, base: 'middle' });
      if (out) C.text(ctx, '15초', R, y + 18, { size: 11, weight: 700, color: RED, align: 'right', base: 'middle' });
    },
  });

  // ---------- route advertisement ----------
  termV('cilium-bgp-advert', 6, 198, 'node-1, core1', [
    { at: 0, text: '$ cilium bgp routes advertised', col: U.blue },
    { at: 0.4, text: 'Prefix          NextHop', col: U.muted },
    { at: 0.8, end: 1.8, run: '/32 → /27 집계', text: '203.0.113.0/27  192.168.0.11', col: U.orange },
    { at: 2.4, text: 'core1# show ip bgp', col: U.blue },
    { at: 2.8, text: '   Network          Next Hop', col: U.muted },
    { at: 3.2, text: '*> 203.0.113.0/27   192.168.0.11', col: U.blue, hi: U.blue },
    { at: 4.2, text: '# node-3  광고 없음', col: U.muted },
  ]);
  vary('cilium-bgp-advert', 3, {
    height: 130, still: 3.6,
    frame: (ctx, w, h, time) => {
      const p = play(time, 3.5, 3.5), small = w < 480;
      flow(ctx, w, p, [
        { id: 'n1', r: 0, fx: 0.2, t: 'node-1', s: '/27 집계' },
        { id: 'c', r: 0, fx: 0.78, t: small ? 'core1' : '라우터 core1', s: p >= 1.6 ? (small ? '/27 → .11' : '203.0.113.0/27 → .11') : '경로 표', on: p >= 1.6 && p < 2.6 },
        { id: 'n3', r: 1, fx: 0.2, t: 'node-3', s: '광고 없음', dim: true, dash: [3, 3], at: 2.6 },
      ], [
        { a: 'n1', b: 'c', t: small ? 'UPDATE /27' : 'UPDATE 203.0.113.0/27', col: U.orange, at: 0.6, dash: true },
      ], { top: 20, rowH: 66, bw: small ? Math.min(130, w * 0.42) : 190 });
    },
  });
  vary('cilium-bgp-advert', 4, {
    height: 168, still: 3.1,
    frame: (ctx, w, h, time) => {
      const p = play(time, 3, 3), size = w < 380 ? 32 : 40;
      big(ctx, 'core1 경로', p >= 1 ? '203.0.113.0/27' : '-', 0, 12, U.orange, size);
      big(ctx, 'next-hop  node-1', p >= 2 ? '192.168.0.11' : '-', 0, 90, U.blue, 28);
    },
  });

  // ---------- lookup ----------
  termV('cilium-svc-lookup', 6, 198, 'node-1', [
    { at: 0, text: '$ cilium-dbg bpf lb list', col: U.blue },
    { at: 0.5, text: '203.0.113.10:80   10.244.3.7:80 (21)', col: U.blue, hi: U.blue },
    { at: 1.6, text: '$ cilium-dbg bpf ct list global', col: U.blue },
    { at: 2.0, end: 2.8, run: 'TCP IN', text: 'TCP IN 198.51.100.7:52000 →', col: INK },
    { at: 2.2, end: 2.8, run: '', text: '   203.0.113.10:80  BackendID=21', col: INK },
    { at: 3.4, text: '● 다음 패킷  CT 맵만 조회', col: U.purple, hi: U.purple },
    { at: 3.8, text: '   BackendID=21  10.244.3.7:80', col: U.purple },
  ]);
  seqV('cilium-svc-lookup', ['패킷', 'Service 맵', '백엔드 맵', 'CT 맵'], [
    ['m', 0, 1, ['첫 패킷 203.0.113.10:80', '.10:80']],
    ['m', 1, 2, '백엔드 21'],
    ['m', 2, 3, ['기록 10.244.3.7:80', '기록']],
    ['m', 0, 3, ['다음 패킷 198.51.100.7:52000', '다음 패킷'], U.purple],
    ['a', 3, ['10.244.3.7:80', '10.244.3.7'], U.purple],
  ]);
  vary('cilium-svc-lookup', 4, {
    height: 150, still: 4.1,
    frame: (ctx, w, h, time) => {
      const p = play(time, 4, 4), L = w < 480 ? 64 : 90;
      big(ctx, '다음 패킷의 맵 조회', p >= 3.2 ? '1번' : '-', 0, 12, U.purple);
      const row = (y, s, names, n, col) => {
        C.text(ctx, s, 0, y + 15, { size: 12, weight: 700, color: col, base: 'middle' });
        cells(ctx, L, y, w - L, names, names.map((_, i) => (i < n ? 1 : 0)), col, 30);
      };
      row(82, '첫 패킷', ['Service 맵', '백엔드 맵', 'CT 기록'], Math.min(3, Math.floor(p / 0.6)), U.blue);
      if (p >= 2.4) row(118, '다음 패킷', ['CT 맵', '', ''], p >= 3 ? 1 : 0, U.purple);
    },
  });

  // ---------- DSR header ----------
  vary('cilium-dsr-header', 2, {
    height: 250, still: 3.6,
    frame: (ctx, w, h, time) => {
      // RFC 791 header, 32 bits a row. node-1 rewrites Destination and appends the 8-byte DSR option (type 154).
      const p = play(time, 3.5, 3.5), dst = p >= 1, opt = clip(p, 2, 2.6), rh = 26, top = 34, U32 = w / 32;
      C.text(ctx, 'IPv4 헤더  node-1 → node-3', 0, 9, { size: 12, weight: 700, color: U.strong, base: 'middle' });
      [0, 8, 16, 24].forEach((b) => C.text(ctx, `${b}`, b * U32 + 2, 25, { size: 11, color: U.muted, base: 'middle' }));
      C.text(ctx, '31', w - 2, 25, { size: 11, color: U.muted, align: 'right', base: 'middle' });
      const rows = [
        [[4, 'Ver 4'], [4, opt >= 1 ? 'IHL 7' : 'IHL 5', opt >= 1], [8, 'ToS'], [16, 'Total Length']],
        [[32, 'ID, Flags, Offset']],
        [[8, 'TTL'], [8, 'TCP'], [16, 'Checksum']],
        [[32, `출발  198.51.100.7`]],
        [[32, dst ? '목적  10.244.3.7' : '목적  203.0.113.10', dst]],
        [[8, w < 480 ? '154' : 'Type 154'], [8, w < 480 ? '8' : 'Len 8'], [16, '포트 80']],
        [[32, 'LB IP  203.0.113.10']],
      ];
      rows.forEach((r, j) => {
        const isOpt = j >= 5, k = isOpt ? opt : 1;
        if (k <= 0) return;
        ctx.globalAlpha = k;
        let x = 0;
        const y = top + j * rh;
        r.forEach(([bits, s, chg]) => {
          const cw = bits * U32, hot = chg || isOpt;
          C.box(ctx, x, y, cw, rh, { fill: hot ? SOFT[NOTE] : j < 3 ? U.plot : '#fff', stroke: hot ? NOTE : '#ced4da', r: 0 });
          C.text(ctx, s, x + cw / 2, y + rh / 2 + 0.5, { size: 11, weight: j >= 3 || hot ? 700 : 600, color: hot ? NOTE : j < 3 ? U.muted : U.strong, align: 'center', base: 'middle' });
          x += cw;
        });
        ctx.globalAlpha = 1;
      });
      if (opt > 0) { ctx.globalAlpha = opt; C.text(ctx, 'IP 옵션 8바이트', w, top + 7 * rh + 10, { size: 11, weight: 700, color: NOTE, align: 'right', base: 'middle' }); ctx.globalAlpha = 1; }
    },
  });
  vary('cilium-dsr-header', 3, {
    height: (w) => (w < 480 ? 4 + 2 * 92 + 42 + 6 : 108), still: 2.6,
    frame: (ctx, w, h, time) => {
      const small = w < 480, p = play(time, 2.5, 2.5);
      flow(ctx, w, p, [
        { id: 'c', r: 0, fx: small ? 0.5 : 0.14, t: '클라이언트', s: '198.51.100.7' },
        { id: 'n1', r: small ? 1 : 0, fx: 0.5, t: 'node-1 eBPF', s: 'DNAT', at: 0.6 },
        { id: 'n3', r: small ? 2 : 0, fx: small ? 0.5 : 0.86, t: 'node-3', s: '10.244.3.7', at: 1.8 },
      ], [
        { a: 'c', b: 'n1', at: 0.2, t: [['출발 198.51.100.7', U.blue], ['목적 203.0.113.10', U.blue]] },
        { a: 'n1', b: 'n3', at: 1.2, t: [['출발 198.51.100.7', U.blue], ['목적 10.244.3.7', NOTE], ['옵션 203.0.113.10:80', NOTE]] },
      ], { top: small ? 4 : 58, rowH: 92, bw: small ? 150 : Math.min(150, w * 0.24) });
    },
  });
  vary('cilium-dsr-header', 4, {
    height: 220, still: 3.1,
    frame: (ctx, w, h, time) => {
      const p = play(time, 3, 3), size = w < 380 ? 28 : 34;
      big(ctx, '목적 IP', p >= 1 ? '10.244.3.7' : '203.0.113.10', 0, 12, p >= 1 ? NOTE : U.blue, size);
      big(ctx, 'IP 옵션', p >= 2 ? '203.0.113.10:80' : '없음', 0, 82, p >= 2 ? NOTE : U.muted, size);
      big(ctx, '출발 IP  그대로', '198.51.100.7', 0, 152, U.blue, size);
    },
  });

  // ---------- native routing ----------
  termV('cilium-node-routes', 6, 178, 'kubectl, node-1', [
    { at: 0, text: '$ kubectl get ciliumnode node-3 \\', col: U.blue },
    { at: 0.2, text: "    -o jsonpath='{.spec.ipam.podCIDRs}'", col: U.blue },
    { at: 0.8, text: '["10.244.3.0/24"]', col: U.blue, hi: U.blue },
    { at: 2.0, text: 'node-1$ ip route | grep 10.244', col: U.blue },
    { at: 2.6, text: '10.244.2.0/24 via 192.168.0.12 dev eth0' },
    { at: 3.2, end: 4.0, run: 'route add', text: '10.244.3.0/24 via 192.168.0.13 dev eth0', col: U.blue, hi: U.blue },
  ]);
  vary('cilium-node-routes', 3, {
    height: 204, still: 4.1,
    frame: (ctx, w, h, time) => {
      const p = play(time, 4, 4), small = w < 480;
      flow(ctx, w, p, [
        { id: 'r', r: 0, fx: 0.5, t: 'cilium-operator', s: '10.244.0.0/16' },
        ...[1, 2, 3].map((i) => ({ id: i, r: 1, fx: (2 * i - 1) / 6, t: `node-${i}`, s: `10.244.${i}.0/24`, at: 0.4 + i * 0.4, on: i === 3 && p >= 1.6 })),
        { id: 'k', r: 2, fx: 0.5, w: small ? w : 300, t: 'node-1 커널', s: p >= 3.2 ? '10.244.3.0/24 via 192.168.0.13' : 'ip route', at: 2.4 },
      ], [
        ...[1, 2, 3].map((i) => ({ a: 'r', b: i, at: 0.2 + i * 0.4, col: U.muted })),
        { a: 3, b: 'k', at: 2.4, t: 'agent  route add', lp: 'l' },
      ], { bw: Math.min(150, w / 3 - 8) });
    },
  });
  vary('cilium-node-routes', 4, {
    height: 150, still: 3.1,
    frame: (ctx, w, h, time) => {
      const p = play(time, 3, 3), n = Math.round(256 * hwa.smooth(p / 2)), half = w / 2;
      big(ctx, '/16 → /24', `${n}개`, 0, 12, U.blue);
      big(ctx, '노드당 파드 주소', p >= 2 ? '254' : '-', half, 12, U.blue);
      if (p >= 2.4) mtext(ctx, '10.244.3.0/24 via 192.168.0.13', 0, 118, U.blue, { size: w < 380 ? 11 : 12, weight: 700 });
    },
  });

  // ---------- endpoint ----------
  termV('cilium-endpoint', 7, 198, 'node-3', [
    { at: 0, text: '> CNI ADD ingress-nginx', col: U.blue },
    { at: 0.4, end: 1.4, run: 'IPAM', text: 'IP 10.244.3.7  (10.244.3.0/24)', col: U.purple },
    { at: 1.6, end: 2.4, run: 'veth', text: 'veth  lxc ↔ 파드 eth0' },
    { at: 2.6, end: 3.6, run: '맵 기록', text: '맵  엔드포인트, ipcache, 정책' },
    { at: 3.9, text: '$ cilium-dbg endpoint list', col: U.blue },
    { at: 4.3, end: 5.3, run: '10.244.3.7   regenerating', text: '10.244.3.7   ready', col: U.blue, hi: U.blue },
    { at: 5.6, text: '$ kubectl get cep -n ingress-nginx', col: U.blue },
    { at: 6.0, text: 'ingress-nginx  ready  10.244.3.7' },
  ]);
  vary('cilium-endpoint', 3, {
    height: 220, still: 5.1,
    frame: (ctx, w, h, time) => {
      const p = play(time, 5, 5);
      flow(ctx, w, p, [
        { id: 'k', r: 0, fx: 0.22, t: 'kubelet' },
        { id: 'c', r: 0, fx: 0.72, t: 'cilium-cni', s: p >= 2.4 ? 'veth lxc ↔ eth0' : null },
        { id: 'g', r: 1, fx: 0.72, t: 'node-3 agent', s: '10.244.3.0/24' },
        { id: 'm', r: 2, fx: 0.25, t: '맵 3개', s: '엔드포인트, ipcache, 정책', at: 3.4, w: Math.min(190, w * 0.48) },
        { id: 'a', r: 2, fx: 0.78, t: 'API 서버', s: 'CiliumEndpoint', at: 4.2 },
      ], [
        { a: 'k', b: 'c', t: 'CNI ADD', at: 0.2 },
        { a: 'c', b: 'g', t: 'IP 요청', at: 0.9, off: -14, lp: 'l' },
        { a: 'g', b: 'c', t: '10.244.3.7', at: 1.6, off: 14, col: U.purple, lp: 'r' },
        { a: 'g', b: 'm', at: 3.0 },
        { a: 'g', b: 'a', at: 3.8 },
      ], { bw: Math.min(140, w * 0.4), top: 20 });
    },
  });
  vary('cilium-endpoint', 4, {
    height: 140, still: 4.1,
    frame: (ctx, w, h, time) => {
      const p = play(time, 4, 4), small = w < 480, n = Math.min(5, Math.floor(clip(p, 0.6, 3.6) * 5 + 0.001));
      big(ctx, 'ingress 파드 IP', p >= 0.4 ? '10.244.3.7' : '-', 0, 12, U.purple, w < 380 ? 32 : 40);
      C.text(ctx, `${n} / 5`, w, 12, { size: 12, weight: 700, color: U.blue, align: 'right', base: 'middle' });
      cells(ctx, 0, 92, w, small ? ['veth', '엔드포인트', 'ipcache', '정책', 'CEP'] : ['veth', '엔드포인트 맵', 'ipcache', '정책 프로그램', 'CiliumEndpoint'], [0, 1, 2, 3, 4].map((i) => (i < n ? 1 : 0)), U.blue);
    },
  });

  // ---------- redirect ----------
  termV('cilium-redirect', 7, 198, 'node-3', [
    { at: 0, text: '$ bpftool net show dev eth0', col: U.blue },
    { at: 0.4, text: 'tcx/ingress cil_from_netdev' },
    { at: 1.0, text: '$ cilium-dbg status | grep Routing', col: U.blue },
    { at: 1.4, text: 'Routing: Network: Native  Host: BPF' },
    { at: 2.2, end: 3.0, run: 'ipcache', text: 'ipcache     10.244.3.7 → 이 노드', col: U.blue },
    { at: 3.2, end: 4.0, run: '엔드포인트 맵', text: '엔드포인트  lxc, 정책 허용', col: U.blue },
    { at: 4.4, text: 'bpf_redirect_peer → 파드 eth0', col: U.blue, hi: U.blue },
    { at: 5.2, text: 'netfilter, 라우팅, lxc  안 거침', col: U.muted },
  ]);
  seqV('cilium-redirect', ['eth0', 'eBPF', '호스트 스택', '파드 eth0'], [
    ['m', 0, 1, 'TCX 훅'],
    ['a', 1, ['ipcache  10.244.3.7 → 이 노드', 'ipcache'], U.blue],
    ['a', 1, ['엔드포인트 맵  lxc, 정책', '엔드포인트 맵'], U.blue],
    ['a', 1, '정책 허용', U.blue],
    ['m', 1, 3, 'bpf_redirect_peer'],
    ['a', 2, ['netfilter, 라우팅, lxc  안 거침', '안 거침'], U.muted],
  ]);
  vary('cilium-redirect', 4, {
    height: 150, still: 3.1,
    frame: (ctx, w, h, time) => {
      const p = play(time, 3, 3), jumped = p >= 1.4;
      big(ctx, '파드까지 거친 곳', jumped ? '2' : '-', 0, 12, U.blue);
      const names = ['eth0', 'netfilter', '라우팅', 'lxc', '파드 eth0'], y = 96, cw = cells(ctx, 0, y, w, names, [1, jumped ? 2 : 0, jumped ? 2 : 0, jumped ? 2 : 0, jumped ? 1 : 0], U.blue);
      const x0 = cw / 2, x1 = w - cw / 2, k = clip(p, 0.4, 1.4);
      if (k > 0) {
        C.arrow(ctx, arc(x0, x1, y - 2, -18), k, U.blue, { width: 1.8 });
        if (k >= 1) C.text(ctx, 'bpf_redirect_peer', w / 2, y - 26, { size: 11, weight: 700, color: U.blue, align: 'center', base: 'middle' });
      }
    },
  });

  // ---------- ingress-nginx ----------
  termV('cilium-ingress', 7, 198, 'ingress-nginx', [
    { at: 0, text: '198.51.100.7 → 10.244.3.7:80', col: U.muted },
    { at: 0.3, text: 'GET /api HTTP/1.1', col: U.blue },
    { at: 0.5, text: 'Host: shop.example.com', col: U.blue },
    { at: 1.2, end: 2.0, run: '규칙', text: '/api → Service api:8080' },
    { at: 2.2, end: 3.0, run: 'EndpointSlice', text: 'upstream 10.244.1.5:8080' },
    { at: 3.6, text: '10.244.3.7:41000 → 10.244.1.5:8080', col: U.blue, hi: U.blue },
    { at: 4.0, text: 'GET /api HTTP/1.1', col: U.blue },
    { at: 4.4, text: 'X-Forwarded-For: 198.51.100.7', col: NOTE, hi: NOTE },
  ]);
  seqV('cilium-ingress', ['클라이언트', 'ingress-nginx', '앱 파드'], [
    ['m', 0, 1, ['GET /api  Host: shop.example.com', 'GET /api']],
    ['a', 1, ['shop.example.com/api → Service api', '/api → api']],
    ['a', 1, ['EndpointSlice → 10.244.1.5:8080', '10.244.1.5:8080']],
    ['m', 1, 2, ['출발 10.244.3.7:41000', '출발 10.244.3.7']],
    ['a', 2, 'XFF 198.51.100.7', U.orange],
  ]);
  vary('cilium-ingress', 4, {
    height: 160, still: 3.1,
    frame: (ctx, w, h, time) => {
      const p = play(time, 3, 3), size = w < 380 ? 32 : 40;
      big(ctx, '앱이 보는 출발지', p >= 1 ? '10.244.3.7' : '-', 0, 12, U.blue, size);
      big(ctx, 'X-Forwarded-For', p >= 2 ? '198.51.100.7' : '-', 0, 92, NOTE, size);
    },
  });

  // ---------- whole trip: DSR, SNAT, Local ----------
  // Capture lines per hop, edges on the four-box map, node crossings and the source ingress sees.
  const TRIPS = {
    'cilium-trip-dsr': {
      cross: 1, src: '198.51.100.7', subs: ['BGP', 'ingress'],
      cap: [
        ['core1   198.51.100.7 > 203.0.113.10.80', U.blue],
        ['node-1  198.51.100.7 > 10.244.3.7.80', U.blue, 'IP 옵션', false, 1],
        ['node-3  10.244.3.7.80 > 198.51.100.7', U.purple],
        ['node-3  203.0.113.10.80 > 198.51.100.7', U.purple, null, true],
        ['core1   203.0.113.10.80 > 198.51.100.7', U.purple],
      ],
      edges: [[0, 1, ['목적 203.0.113.10', '→ LB IP']], [1, 2, 'BGP'], [2, 3, ['출발 198.51.100.7', '198.51.100.7']], [3, 1, ['출발 203.0.113.10', '203.0.113.10'], U.purple], [1, 0, '응답', U.purple]],
    },
    'cilium-trip-snat': {
      cross: 2, src: '192.168.0.11', subs: ['BGP', 'ingress'],
      cap: [
        ['core1   198.51.100.7 > 203.0.113.10.80', U.blue],
        ['node-1  192.168.0.11 > 10.244.3.7.80', U.orange, null, true, 1],
        ['node-3  10.244.3.7.80 > 192.168.0.11', U.purple],
        ['node-1  203.0.113.10.80 > 198.51.100.7', U.purple, null, false, 1],
        ['core1   203.0.113.10.80 > 198.51.100.7', U.purple],
      ],
      edges: [[0, 1, ['목적 203.0.113.10', '→ LB IP']], [1, 2, 'BGP'], [2, 3, ['출발 192.168.0.11', '192.168.0.11'], U.orange], [3, 2, '응답', U.purple], [2, 1, ['출발 203.0.113.10', '203.0.113.10'], U.purple], [1, 0, '응답', U.purple]],
    },
    'cilium-trip-local': {
      cross: 0, src: '198.51.100.7', subs: ['BGP, ingress', 'BGP'],
      cap: [
        ['core1   198.51.100.7 > 203.0.113.10.80', U.blue],
        ['node-1  198.51.100.7 > 10.244.1.9.80', U.blue],
        ['node-1  203.0.113.10.80 > 198.51.100.7', U.purple],
        ['core1   203.0.113.10.80 > 198.51.100.7', U.purple],
        ['node-3  패킷 없음', U.muted],
      ],
      edges: [[0, 1, ['목적 203.0.113.10', '→ LB IP']], [1, 2, ['BGP /32', '/32']], [2, 1, ['출발 203.0.113.10', '203.0.113.10'], U.purple], [1, 0, '응답', U.purple]],
    },
  };
  Object.entries(TRIPS).forEach(([id, T]) => {
    const n = T.cap.length;
    termV(id, n * 0.9 + 0.6, 148, 'tcpdump', T.cap.map(([text, col, right, hot], i) => ({ at: i * 0.9, text, col, right, hi: hot ? (col === U.orange ? U.orange : col) : null })),
      (ctx, w, h, p) => counter(ctx, w - 8, 12, '노드 건넘', T.cap.filter((c, i) => c[4] && p >= i * 0.9).length, U.blue));
    const E = T.edges.length;
    vary(id, 3, {
      height: 176, still: E * 0.9 + 0.1,
      frame: (ctx, w, h, time) => {
        const small = w < 480, p = play(time, E, E * 0.9), cw = w / 4, bw = Math.min(130, cw - 8), y0 = 48, bh = 46;
        const X = (i) => cw * (i + 0.5);
        const names = [['클라이언트', '198.51.100.7'], ['core1', '라우터'], ['node-1', T.subs[0]], ['node-3', T.subs[1]]];
        const idle = id === 'cilium-trip-local';
        const labels = [];
        T.edges.forEach(([a, b, s, col = U.blue], i) => {
          const k = clip(p, i, i + 0.7);
          if (k <= 0) return;
          const req = col !== U.purple, span = Math.abs(b - a), dy = req ? -(18 + 10 * (span - 1)) : 18 + 14 * (span - 1);
          const yb = req ? y0 : y0 + bh, d = b > a ? 1 : -1;
          C.arrow(ctx, arc(X(a) + d * 8, X(b) - d * 8, yb, dy), k, col, { width: 1.8 });
          if (k > 0.5) labels.push([pick(s, small), (X(a) + X(b)) / 2, yb + dy + (req ? -9 : 10), col]);
        });
        names.forEach(([t, s], i) => card(ctx, { x: X(i) - bw / 2, y: y0, w: bw, h: bh }, t, small && i === 0 ? null : s, { dim: idle && i === 3, dash: idle && i === 3 ? [3, 3] : null }));
        labels.forEach(([s, x, y, col]) => lbl(ctx, s, Math.max(tw(ctx, s) / 2 + 3, Math.min(w - tw(ctx, s) / 2 - 3, x)), y, col === U.orange ? NOTE : col));
        if (p >= E) counter(ctx, w, h - 10, '노드 건넘', T.cross, U.blue);
      },
    });
    vary(id, 4, {
      height: (w) => (w < 480 ? 166 : 90), still: 2.1,
      frame: (ctx, w, h, time) => {
        const small = w < 480, p = play(time, 2, 2), c = Math.round(T.cross * clip(p, 0.2, 1.4));
        big(ctx, '노드 건넘', `${c}번`, 0, 12, U.blue);
        const col = T.src === '192.168.0.11' ? NOTE : U.blue;
        big(ctx, 'ingress가 보는 출발지', p >= 1.6 ? T.src : '-', small ? 0 : w * 0.4, small ? 88 : 12, col, small && w < 380 ? 34 : 40);
      },
    });
  });
})();
