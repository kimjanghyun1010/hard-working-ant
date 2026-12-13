// Versions v2..v4 of the ClickHouse post figures (v1 is clickhouse.js). v2 real thing (client, files, logs),
// v3 flow (sequence, graph), v4 one metric. hwa.defaults picks the version each figure shows in the post.
(() => {
  const U = hwa.ui, C = hwa.cv;
  const clip = (t, a, b) => Math.max(0, Math.min(1, (t - a) / (b - a)));
  const lerp = (a, b, k) => a + (b - a) * k;
  const play = (time, T, sec, hold = 2.5) => Math.min((time % (sec + hold)) / sec, 1) * T;
  const P = (time, D) => play(time, D, D);
  const vary = (id, n, o) => hwa.variant(`clickhouse-${id}`, n, o);
  // Terminal versions play 1.3 times faster than the shared pace.
  const fast = (id, n, o) => vary(id, n, { ...o, still: o.still / 1.3, frame: (ctx, w, h, t, say) => o.frame(ctx, w, h, t * 1.3, say) });
  const RED = U.tones.bad[1], INK = '#495057', ORG = '#c2410c';
  const SOFT = { [U.blue]: '#e7f5ff', [U.purple]: '#f3f0ff', [INK]: '#f1f3f5', [U.orange]: '#fff4e6', [ORG]: '#fff4e6', [RED]: '#fff5f5' };
  const MONO = (size = 12, weight = 500) => `${weight} ${size}px "JetBrains Mono", ui-monospace, Menlo, monospace`;
  const mtext = (ctx, s, x, y, col, { size = 12, weight = 500, align = 'left' } = {}) => {
    ctx.font = MONO(size, weight); ctx.fillStyle = col; ctx.textAlign = align; ctx.textBaseline = 'middle'; ctx.fillText(s, x, y);
  };
  const dots = (p) => '.'.repeat(1 + (Math.floor(p * 3) % 3));
  const fmt = (n) => Math.round(n).toLocaleString();
  const pk = (w, s) => (Array.isArray(s) ? s[w < 480 ? 1 : 0] : s);

  // ---------- shared parts ----------
  const term = (ctx, x, y, w, h, title) => {
    C.box(ctx, x, y, w, h, { r: 8 });
    ctx.fillStyle = U.plot; ctx.fillRect(x + 1, y + 1, w - 2, 22);
    C.line(ctx, [[x, y + 23.5], [x + w, y + 23.5]], U.grid, 1);
    [0, 1, 2].forEach((i) => { ctx.beginPath(); ctx.arc(x + 13 + i * 11, y + 12, 3.2, 0, Math.PI * 2); ctx.fillStyle = '#ced4da'; ctx.fill(); });
    if (title) C.text(ctx, title, x + w / 2, y + 12.5, { size: 11, weight: 600, color: U.muted, align: 'center', base: 'middle' });
  };
  // rows: { at, text, col, run?, end?, wait?, hi?, right?, rcol? }. A run row shows run... until end, then text.
  const logRows = (ctx, x, y, w, p, rows, lh = 20) => {
    let i = 0;
    rows.forEach((r) => {
      if (p < r.at) return;
      const yy = y + i * lh + lh / 2;
      i++;
      ctx.globalAlpha = clip(p, r.at, r.at + 0.25);
      if (r.hi && (r.end === undefined || p >= r.end)) { ctx.fillStyle = SOFT[r.hi]; ctx.fillRect(x - 6, yy - lh / 2 + 1, w + 12, lh - 2); }
      if (r.wait) {
        const wc = r.bad ? RED : ORG;
        mtext(ctx, r.text, x, yy, wc, { weight: 700 });
        ctx.font = MONO(12, 700);
        const x0 = x + ctx.measureText(r.text).width + 8, full = Math.min(90, w - (x0 - x) - 4), ww = full * clip(p, r.at, r.end);
        if (ww > 1) {
          if (r.bad) { ctx.fillStyle = SOFT[RED]; ctx.fillRect(x0, yy - 5, ww, 10); }
          ctx.fillStyle = C.hatch(ctx, r.bad ? '#fecaca' : U.orange); ctx.fillRect(x0, yy - 5, ww, 10); ctx.strokeStyle = r.bad ? RED : U.orange; ctx.lineWidth = 1; ctx.strokeRect(x0 + 0.5, yy - 4.5, ww - 1, 9);
        }
      } else {
        const running = r.end !== undefined && p < r.end;
        mtext(ctx, running ? r.run + dots(p) : r.text, x, yy, running ? U.muted : r.col || INK, { weight: running ? 500 : 700 });
        if (r.right && !running) C.text(ctx, r.right, x + w, yy, { size: 11, weight: 700, color: r.rcol || U.muted, align: 'right', base: 'middle' });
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
  // Chip centred at (x, y); bad paints it red with a hatch.
  const chip = (ctx, s, x, y, col, { bad, k = 1, dash } = {}) => {
    if (k <= 0) return 0;
    ctx.font = U.font(11, 700);
    const cw = ctx.measureText(s).width + 14;
    ctx.globalAlpha = Math.min(1, k);
    ctx.beginPath(); ctx.roundRect(x - cw / 2, y - 11, cw, 22, 6);
    ctx.fillStyle = bad ? SOFT[RED] : '#fff'; ctx.fill();
    if (bad) { ctx.fillStyle = C.hatch(ctx, '#fecaca'); ctx.fill(); }
    ctx.setLineDash(dash || []); ctx.strokeStyle = bad ? RED : '#adb5bd'; ctx.lineWidth = 1; ctx.stroke(); ctx.setLineDash([]);
    C.text(ctx, s, x, y + 0.5, { size: 11, weight: 700, color: bad ? RED : col, align: 'center', base: 'middle' });
    ctx.globalAlpha = 1;
    return cw;
  };
  const cross = (ctx, x, y, r = 5) => {
    C.line(ctx, [[x - r, y - r], [x + r, y + r]], RED, 2);
    C.line(ctx, [[x - r, y + r], [x + r, y - r]], RED, 2);
  };
  // Node: white box, bold name, optional second line. bad paints it red and hatched.
  const node = (ctx, b, t, s, { bad, dash, scol = U.text, k = 1 } = {}) => {
    ctx.globalAlpha = k;
    if (bad) {
      ctx.beginPath(); ctx.roundRect(b.x, b.y, b.w, b.h, 7);
      ctx.fillStyle = SOFT[RED]; ctx.fill(); ctx.fillStyle = C.hatch(ctx, '#fecaca'); ctx.fill();
      C.box(ctx, b.x, b.y, b.w, b.h, { fill: 'transparent', stroke: RED, dash: [3, 3], r: 7 });
    } else C.box(ctx, b.x, b.y, b.w, b.h, { stroke: '#adb5bd', dash, r: 7 });
    const cx = b.x + b.w / 2, cy = b.y + b.h / 2;
    C.text(ctx, t, cx, s ? cy - 7 : cy, { size: 11, weight: 700, color: bad ? RED : U.strong, align: 'center', base: 'middle' });
    if (s) C.text(ctx, s, cx, cy + 8, { size: 11, weight: 600, color: bad ? RED : scol, align: 'center', base: 'middle' });
    ctx.globalAlpha = 1;
  };
  const lbl = (ctx, s, x, y, col, k = 1, align = 'center') => {
    if (k <= 0.3) return;
    ctx.globalAlpha = clip(k, 0.3, 0.8);
    C.text(ctx, s, x, y, { size: 11, weight: 700, color: col, align, base: 'middle' });
    ctx.globalAlpha = 1;
  };
  const flowDots = (ctx, pts, time, n, col, speed = 0.6) => {
    for (let j = 0; j < n; j++) {
      const q = C.pathAt(pts, (time * speed + j / n) % 1).pop();
      ctx.beginPath(); ctx.arc(q[0], q[1], 2.8, 0, Math.PI * 2); ctx.fillStyle = col; ctx.fill();
    }
  };

  // Sequence diagram. items: ['m', at, from, to, y, text, col, {dash, lost}], ['b', at, col, y, text, color, bad],
  // ['n', at, col, y, text, color, align], ['a', at, end, col, y0, y1, color] activation, ['w', at, end, col, y0, y1, label] wait.
  const seqCols = (ctx, w, names, bottom) => {
    const n = names.length, X = (c) => (w / n) * (c + 0.5), bw = Math.min(w / n - 8, 130);
    names.forEach((s, c) => {
      C.line(ctx, [[X(c), 30], [X(c), bottom]], '#dee2e6', 1);
      C.card(ctx, { x: X(c) - bw / 2, y: 2, w: bw, h: 28, t: s, size: 11 });
    });
    return X;
  };
  const seq = (ctx, w, h, p, cols, items) => {
    const X = seqCols(ctx, w, cols.map((s) => pk(w, s)), h - 4);
    items.forEach(([kind, at, ...a]) => {
      if (kind === 'a' || kind === 'w') {
        const [end, c, y0, y1, x2, bad] = a, k = clip(p, at, end);
        if (k <= 0) return;
        const yy = lerp(y0, y1, k);
        if (kind === 'a') { ctx.fillStyle = SOFT[x2] || '#fff'; ctx.fillRect(X(c) - 6, y0, 12, yy - y0); ctx.strokeStyle = x2; ctx.lineWidth = 1; ctx.strokeRect(X(c) - 5.5, y0 + 0.5, 11, yy - y0 - 1); }
        else {
          // bad = an outage (red), otherwise a normal wait (orange).
          if (bad) { ctx.fillStyle = SOFT[RED]; ctx.fillRect(X(c) - 5, y0, 10, yy - y0); ctx.fillStyle = C.hatch(ctx, '#fecaca'); ctx.fillRect(X(c) - 5, y0, 10, yy - y0); ctx.strokeStyle = RED; ctx.lineWidth = 1; ctx.strokeRect(X(c) - 4.5, y0 + 0.5, 9, yy - y0 - 1); }
          else { ctx.fillStyle = C.hatch(ctx, U.orange); ctx.fillRect(X(c) - 4, y0, 8, yy - y0); }
          if (x2 && k > 0.4) C.text(ctx, pk(w, x2), X(c) + 10, (y0 + y1) / 2, { size: 12, weight: 700, color: bad ? RED : ORG, base: 'middle' });
        }
        return;
      }
      const k = clip(p, at, at + 0.45);
      if (k <= 0) return;
      if (kind === 'm') {
        const [f, t, y, s, col = U.blue, o = {}] = a, dir = t > f ? 1 : -1, x0 = X(f) + 7 * dir, x1 = X(t) - 7 * dir;
        if (o.lost) {
          const xm = lerp(x0, x1, 0.55);
          ctx.save(); ctx.setLineDash([4, 3]); C.line(ctx, C.pathAt([[x0, y], [xm, y]], k), col, 1.6); ctx.restore();
          if (k >= 1) cross(ctx, xm, y);
          lbl(ctx, pk(w, s), (x0 + xm) / 2, y - 9, col, k);
        } else {
          C.arrow(ctx, [[x0, y], [x1, y]], k, col, { width: 1.6, dash: o.dash ? [4, 3] : null });
          lbl(ctx, pk(w, s), (x0 + x1) / 2, y - 9, col, k);
        }
      } else if (kind === 'b') {
        const [c, y, s, col = INK, bad] = a;
        chip(ctx, pk(w, s), X(c), y, col, { bad, k: k * 1.5 });
      } else if (kind === 'n') {
        const [c, y, s, col, align = 'center'] = a;
        ctx.globalAlpha = Math.min(1, k * 1.5);
        C.text(ctx, pk(w, s), X(c) + (align === 'left' ? 12 : align === 'right' ? -12 : 0), y, { size: 12, weight: 700, color: col, align, base: 'middle' });
        ctx.globalAlpha = 1;
      }
    });
    return X;
  };

  // v4 parts.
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
  // Strip of n cells; fill(i) returns a colour, 'bad' for red hatch, or null for empty.
  const strip = (ctx, x, y, w, n, fill, h = 18, gap = 3) => {
    const cw = (w - (n - 1) * gap) / n;
    for (let i = 0; i < n; i++) {
      const f = fill(i), xx = x + i * (cw + gap);
      if (f === 'bad') {
        ctx.fillStyle = SOFT[RED]; ctx.fillRect(xx, y, cw, h); ctx.fillStyle = C.hatch(ctx, '#fecaca'); ctx.fillRect(xx, y, cw, h);
        ctx.strokeStyle = RED; ctx.lineWidth = 1; ctx.strokeRect(xx + 0.5, y + 0.5, cw - 1, h - 1);
      } else if (f) { ctx.fillStyle = f; ctx.fillRect(xx, y, cw, h); } else { ctx.strokeStyle = U.grid; ctx.lineWidth = 1; ctx.strokeRect(xx + 0.5, y + 0.5, cw - 1, h - 1); }
    }
    return cw;
  };

  // ================= spool =================
  // #1 intake answers after the spool write; a separate loop INSERTs and deletes the range.
  fast('spool#1', 2, {
    height: 176, still: 6,
    frame: (ctx, w, h, time) => {
      const p = P(time, 6);
      term(ctx, 0, 0, w, h - 2, 'intake');
      logRows(ctx, 14, 32, w - 28, p, [
        { at: 0.2, text: '← 에이전트 데이터', col: U.blue },
        { at: 0.7, end: 1.5, run: 'spool 쓰기', text: 'spool/000123 쓰기', col: INK },
        { at: 1.7, text: '→ 에이전트 응답', col: U.blue, hi: U.blue, right: 'INSERT 전', rcol: U.blue },
        { at: 2.9, text: '[루프] 묶음 읽기', col: U.purple },
        { at: 3.4, end: 4.6, run: 'INSERT INTO spans', text: 'INSERT INTO spans  Ok.', col: U.purple },
        { at: 5.0, text: '[루프] 000123 삭제', col: INK },
      ]);
    },
  });
  vary('spool#1', 3, {
    height: 214, still: 6,
    frame: (ctx, w, h, time) => {
      const p = P(time, 6), nw = w < 480 ? 70 : 120, nh = 40, y = 30;
      const A = { x: 0, y, w: nw, h: nh }, I = { x: (w - nw) / 2, y, w: nw, h: nh }, CH = { x: w - nw, y, w: nw, h: nh }, SP = { x: (w - nw) / 2, y: 130, w: nw, h: nh };
      const cyA = y + nh / 2, cxI = w / 2, cxC = w - nw / 2, cyS = SP.y + nh / 2;
      let k = clip(p, 0.2, 0.7);
      C.arrow(ctx, [[nw + 4, cyA - 8], [I.x - 4, cyA - 8]], k, U.blue, { width: 1.6 }); lbl(ctx, '데이터', (nw + I.x) / 2, cyA - 18, U.blue, k);
      k = clip(p, 0.9, 1.4);
      C.arrow(ctx, [[cxI, y + nh + 3], [cxI, SP.y - 3]], k, U.blue, { width: 1.6 }); lbl(ctx, '쓰기', cxI + 8, (y + nh + SP.y) / 2, U.blue, k, 'left');
      k = clip(p, 1.7, 2.2);
      C.arrow(ctx, [[I.x - 4, cyA + 8], [nw + 4, cyA + 8]], k, U.blue, { width: 1.6, dash: [4, 3] }); lbl(ctx, '응답', (nw + I.x) / 2, cyA + 20, U.blue, k);
      k = clip(p, 2.9, 3.6);
      if (k > 0) lbl(ctx, '별도 루프', SP.x - 8, cyS, U.purple, 1, 'right');
      C.arrow(ctx, [[SP.x + nw + 3, cyS - 6], [cxC - 6, cyS - 6], [cxC - 6, y + nh + 3]], k, U.purple, { width: 1.6 });
      lbl(ctx, 'INSERT', (SP.x + nw + cxC) / 2, cyS - 16, U.purple, k);
      k = clip(p, 3.9, 4.4);
      C.arrow(ctx, [[cxC + 6, y + nh + 3], [cxC + 6, cyS + 8], [SP.x + nw + 3, cyS + 8]], k, U.purple, { width: 1.6, dash: [4, 3] });
      lbl(ctx, 'ok', (SP.x + nw + cxC) / 2, cyS + 19, U.purple, k);
      node(ctx, A, '에이전트'); node(ctx, I, 'intake'); node(ctx, CH, 'ClickHouse'); node(ctx, SP, '스풀 파일');
      chip(ctx, '구간 삭제', cxI, SP.y + nh + 20, INK, { k: clip(p, 4.7, 5.1) * 1.5 });
    },
  });
  vary('spool#1', 4, {
    height: 124, still: 6,
    frame: (ctx, w, h, time) => {
      const p = P(time, 6), seg = [[0, 1.5, '스풀 쓰기', U.blue], [2.9, 4.6, 'INSERT', U.purple]];
      big(ctx, '에이전트 응답', p >= 1.7 ? 'INSERT 전' : '-', 0, 14, U.blue);
      const L = 0, R = w - 2, y = 92, X = (t) => L + (t / 5.2) * (R - L);
      C.box(ctx, L, y - 9, R - L, 18, { r: 4 });
      seg.forEach(([a, b, s, col]) => {
        const k = clip(p, a, b);
        if (k <= 0) return;
        ctx.fillStyle = col; ctx.fillRect(X(a) + 1, y - 8, (X(b) - X(a)) * k, 16);
        if (k >= 1) C.text(ctx, s, (X(a) + X(b)) / 2, y + 0.5, { size: 11, weight: 700, color: '#fff', align: 'center', base: 'middle' });
      });
      if (p >= 1.7) { C.event(ctx, X(1.7), y - 14, y + 14, '', U.blue); C.text(ctx, '응답', X(1.7), y + 22, { size: 11, weight: 700, color: U.blue, align: 'center', base: 'middle' }); }
    },
  });

  // #2 ClickHouse is down: INSERT fails, the spool grows from 2 to 9 batches.
  const spoolN = (p) => 2 + Math.round(7 * clip(p, 0.4, 4.6));
  fast('spool#2', 2, {
    height: 200, still: 5,
    frame: (ctx, w, h, time) => {
      const p = P(time, 5), n = spoolN(p);
      term(ctx, 0, 0, w, h - 2, 'intake');
      counter(ctx, w - 8, 12, '스풀', `${n}묶음`, U.orange);
      logRows(ctx, 14, 32, w - 28, p, [
        { at: 0, text: 'INSERT 실패: 연결 거부', col: RED, hi: RED },
        { at: 0.2, text: '$ ls spool/', col: U.blue },
      ]);
      const cols = w < 480 ? 2 : 3, cw = (w - 28) / cols;
      for (let i = 0; i < n; i++) mtext(ctx, `00012${i + 1}.dat`, 14 + (i % cols) * cw, 82 + Math.floor(i / cols) * 20, ORG, { weight: 600 });
    },
  });
  vary('spool#2', 3, {
    height: 196, still: 5,
    frame: (ctx, w, h, time) => {
      const p = P(time, 5), n = spoolN(p), nw = w < 480 ? 70 : 120, nh = 40, y = 30;
      const A = { x: 0, y, w: nw, h: nh }, I = { x: (w - nw) / 2, y, w: nw, h: nh }, CH = { x: w - nw, y, w: nw, h: nh }, SP = { x: (w - nw) / 2, y: 130, w: nw, h: nh };
      const cy = y + nh / 2, cxI = w / 2;
      const pa = [[nw + 4, cy], [I.x - 4, cy]], ps = [[cxI, y + nh + 3], [cxI, SP.y - 3]];
      C.arrow(ctx, pa, 1, U.blue, { width: 1.6 }); C.arrow(ctx, ps, 1, U.blue, { width: 1.6 });
      lbl(ctx, '데이터', (nw + I.x) / 2, cy - 12, U.blue);
      flowDots(ctx, pa, time, 2, U.blue);
      if (p < 4.6) flowDots(ctx, ps, time, 1, U.orange, 0.9);
      const x0 = I.x + nw + 4, x1 = CH.x - 4, xm = lerp(x0, x1, 0.55);
      ctx.save(); ctx.setLineDash([4, 3]); C.line(ctx, [[x0, cy], [xm, cy]], RED, 1.6); ctx.restore();
      cross(ctx, xm, cy); lbl(ctx, 'INSERT', (x0 + x1) / 2, cy - 14, RED);
      node(ctx, A, '에이전트'); node(ctx, I, 'intake'); node(ctx, CH, 'ClickHouse', '멈춤', { bad: true });
      node(ctx, SP, '스풀 파일', `${n}묶음`, { scol: ORG });
    },
  });
  vary('spool#2', 4, {
    height: 124, still: 5,
    frame: (ctx, w, h, time) => {
      const p = P(time, 5), n = spoolN(p);
      big(ctx, '스풀', `${n}묶음`, 0, 14, ORG);
      chip(ctx, 'ClickHouse 멈춤', w - 60, 24, RED, { bad: true });
      strip(ctx, 0, 88, w - 2, 10, (i) => (i < n ? U.orange : null), 22);
    },
  });

  // #3 After recovery: batch 3 goes in and is deleted, batch 4's ok is lost, batch 4 goes in twice.
  fast('spool#3', 2, {
    height: 176, still: 5,
    frame: (ctx, w, h, time) => {
      const p = P(time, 5);
      term(ctx, 0, 0, w, h - 2, 'intake');
      logRows(ctx, 14, 32, w - 28, p, [
        { at: 0, end: 0.8, run: 'INSERT 묶음 3', text: 'INSERT 묶음 3  Ok.', col: U.blue },
        { at: 1.0, text: '묶음 3 삭제', col: INK },
        { at: 1.6, end: 2.6, run: 'INSERT 묶음 4', text: 'INSERT 묶음 4  응답 끊김', col: RED },
        { at: 3.0, end: 3.7, run: 'INSERT 묶음 4', text: 'INSERT 묶음 4  Ok.', col: ORG, right: '재전송', rcol: ORG },
        { at: 4.2, text: 'spans: 묶음 4 두 번', col: RED, hi: RED },
      ]);
    },
  });
  vary('spool#3', 3, {
    height: 196, still: 5,
    frame: (ctx, w, h, time) => {
      const p = P(time, 5), bw = Math.min(150, w * 0.32), y0 = 4, hh = h - 8;
      const L = { x: 0, y: y0, w: bw, h: hh }, R = { x: w - bw, y: y0, w: bw, h: hh };
      [[L, 'intake 스풀'], [R, 'ClickHouse spans']].forEach(([b, s]) => {
        C.box(ctx, b.x, b.y, b.w, b.h, { fill: U.plot, r: 8 });
        C.text(ctx, pk(w, [s, s.split(' ')[0]]), b.x + 10, b.y + 15, { size: 11, weight: 700, color: U.strong, base: 'middle' });
      });
      const Y = [62, 100, 138, 176], lx = bw - 4, rx = w - bw + 4;
      [3, 4, 5, 6].forEach((b, i) => {
        if (b === 3 && p >= 1.0) chip(ctx, '삭제됨', bw / 2, Y[i], U.muted, { dash: [3, 3] });
        else chip(ctx, `묶음 ${b}`, bw / 2, Y[i], i === 1 && p >= 3 ? ORG : INK);
      });
      const msg = (y0, y1, s, col, a, b, dash) => {
        const k = clip(p, a, b);
        C.arrow(ctx, [[lx, y0], [rx, y1]], k, col, { width: 1.6, dash });
        if (y0 === y1) lbl(ctx, s, w / 2, y0 - 10, col, k); else lbl(ctx, s, lerp(lx, rx, 0.3), lerp(y0, y1, 0.3) + 13, col, k);
      };
      msg(Y[0], Y[0], 'INSERT', U.blue, 0, 0.6);
      if (p >= 0.6) chip(ctx, '묶음 3', w - bw / 2, Y[0], INK);
      const ko = clip(p, 0.6, 0.9);
      C.arrow(ctx, [[rx, Y[0] + 14], [lx, Y[0] + 14]], ko, U.blue, { width: 1.4, dash: [4, 3] });
      msg(Y[1], Y[1], 'INSERT', U.blue, 1.6, 2.2);
      if (p >= 2.2) chip(ctx, '묶음 4', w - bw / 2, Y[1], INK);
      const kl = clip(p, 2.2, 2.6), xm = lerp(rx, lx, 0.5);
      if (kl > 0) { ctx.save(); ctx.setLineDash([4, 3]); C.line(ctx, C.pathAt([[rx, Y[1] + 14], [xm, Y[1] + 14]], kl), RED, 1.4); ctx.restore(); if (kl >= 1) cross(ctx, xm, Y[1] + 14, 4); }
      msg(Y[1], Y[2], '재전송', ORG, 3.0, 3.6);
      if (p >= 3.6) chip(ctx, '묶음 4', w - bw / 2, Y[2], RED, { bad: true });
      if (p >= 4.0) lbl(ctx, '중복', w - bw / 2, Y[3], RED);
    },
  });
  vary('spool#3', 4, {
    height: 124, still: 5,
    frame: (ctx, w, h, time) => {
      const p = P(time, 5), n = p >= 3.6 ? 2 : p >= 2.2 ? 1 : 0;
      big(ctx, 'spans 안의 묶음 4', `${n}번`, 0, 14, n > 1 ? RED : INK);
      strip(ctx, 0, 92, Math.min(w - 2, 220), 2, (i) => (i < n ? (n > 1 ? 'bad' : U.blue) : null), 22, 6);
    },
  });

  // ================= parts =================
  const THROW = 1.5 + 2004 / 400;
  const parts = (m, r) => (m ? 6 + Math.floor((r % 3.2) / 0.8) : r < 1.5 ? 6 + 660 * r : Math.min(3000, 996 + 400 * (r - 1.5)));
  [1, 2].forEach((sc) => {
    const m = sc - 1, key = `parts#${sc}`;
    fast(key, 2, {
      height: 238, still: 7.6,
      frame: (ctx, w, h, time) => {
        const p = P(time, 7.6);
        term(ctx, 0, 0, w, h - 2, 'clickhouse-client');
        const rows = [
          { at: 0, text: ':) SELECT count()', col: U.blue },
          { at: 0, text: '   FROM system.parts WHERE active', col: U.blue },
        ];
        for (let s = 1; s <= 7; s++) {
          const c = Math.round(parts(m, s)), over = !m && c >= 3000, slow = !m && c >= 1000;
          rows.push({ at: s - 0.5, text: `${s}초   ${fmt(c)}`, col: over ? RED : slow ? ORG : INK, right: over ? 'parts_to_throw_insert' : slow && s === 2 ? 'INSERT 지연' : '', rcol: over ? RED : ORG });
        }
        if (!m) rows.push({ at: 7, text: 'Exception: Too many parts', col: RED, hi: RED });
        logRows(ctx, 14, 30, w - 28, p, rows, 19);
      },
    });
    vary(key, 3, {
      height: 186, still: 7,
      frame: (ctx, w, h, time) => {
        const p = P(time, 7), c = Math.round(parts(m, p)), over = !m && p >= THROW, slow = !m && p >= 1.5;
        const nw = w < 480 ? 64 : 96, gap = w < 480 ? 26 : 50, nh = 48, y = 62;
        const IN = { x: 0, y, w: nw, h: nh }, MG = { x: w - nw, y, w: nw, h: nh }, PT = { x: nw + gap, y: 4, w: w - 2 * (nw + gap), h: h - 8 }, cy = y + nh / 2;
        const pin = [[nw + 3, cy], [PT.x - 3, cy]], pout = [[PT.x + PT.w + 3, cy], [MG.x - 3, cy]];
        C.arrow(ctx, pin, 1, over ? RED : U.blue, { width: 1.6 });
        C.arrow(ctx, pout, 1, U.purple, { width: 1.6 });
        if (!over) flowDots(ctx, pin, time, m ? 1 : 6, U.blue, m ? 0.5 : 1.2);
        flowDots(ctx, pout, time, 1, U.purple, 0.5);
        if (over) cross(ctx, (pin[0][0] + pin[1][0]) / 2, cy);
        if (over) C.box(ctx, PT.x, PT.y, PT.w, PT.h, { fill: SOFT[RED], stroke: RED, r: 8 }); else C.box(ctx, PT.x, PT.y, PT.w, PT.h, { fill: U.plot, r: 8 });
        C.text(ctx, '활성 파트', PT.x + PT.w / 2, PT.y + 16, { size: 11, weight: 700, color: U.strong, align: 'center', base: 'middle' });
        C.text(ctx, fmt(c), PT.x + PT.w / 2, PT.y + 42, { size: 22, weight: 700, color: over ? RED : slow ? ORG : U.strong, align: 'center', base: 'middle' });
        // 48 cells of 62.5 parts each: the same scale for both versions.
        const cols = 8, cs = Math.min(14, (PT.w - 20) / cols - 3), gx = PT.x + (PT.w - cols * (cs + 3)) / 2, fill = Math.ceil((c / 3000) * 48);
        for (let i = 0; i < 48; i++) {
          const x = gx + (i % cols) * (cs + 3), yy = PT.y + PT.h - 10 - (Math.floor(i / cols) + 1) * (cs + 3);
          if (i < fill) { ctx.fillStyle = over ? RED : slow && i >= 16 ? U.orange : U.blue; ctx.fillRect(x, yy, cs, cs); } else { ctx.strokeStyle = U.grid; ctx.lineWidth = 1; ctx.strokeRect(x + 0.5, yy + 0.5, cs - 1, cs - 1); }
        }
        node(ctx, IN, 'INSERT', m ? '초당 1번' : '초당 100번');
        node(ctx, MG, '머지');
        if (over) lbl(ctx, 'Too many parts', 0, y + nh + 16, RED, 1, 'left');
        else if (slow) lbl(ctx, 'INSERT 지연', 0, y + nh + 16, ORG, 1, 'left');
      },
    });
    vary(key, 4, {
      height: 160, still: 7,
      frame: (ctx, w, h, time) => {
        const p = P(time, 7), c = Math.round(parts(m, p)), over = !m && c >= 3000, slow = !m && c >= 1000;
        const cx = w / 2, cy = 128, r = Math.min(96, w / 2 - 50);
        gauge(ctx, cx, cy, r, c / 3000, over ? RED : slow ? U.orange : U.blue, fmt(c), '활성 파트');
        const a = Math.PI + Math.PI / 3;
        C.line(ctx, [[cx + Math.cos(a) * (r - 10), cy + Math.sin(a) * (r - 10)], [cx + Math.cos(a) * (r + 12), cy + Math.sin(a) * (r + 12)]], ORG, 2);
        C.text(ctx, '1,000', cx + Math.cos(a) * (r + 18), cy + Math.sin(a) * (r + 18) - 4, { size: 11, weight: 700, color: ORG, align: 'right', base: 'middle' });
        C.text(ctx, '3,000', cx + r + 12, cy, { size: 11, weight: 700, color: RED, base: 'middle' });
        C.text(ctx, '0', cx - r - 12, cy, { size: 11, color: U.muted, align: 'right', base: 'middle' });
      },
    });
  });

  // ================= TTL =================
  const ttlK = (p) => ({ red: clip(p, 1, 1.6), gone: clip(p, 2.4, 3.2), add: clip(p, 4.4, 5) });
  fast('ttl', 2, {
    height: 196, still: 5.6,
    frame: (ctx, w, h, time) => {
      const p = P(time, 5.6), { red, gone, add } = ttlK(p);
      term(ctx, 0, 0, w, h - 2, 'clickhouse-client');
      logRows(ctx, 14, 30, w - 28, 1, [{ at: 0, text: ':) SELECT DISTINCT partition', col: U.blue }, { at: 0, text: '   FROM system.parts', col: U.blue }], 19);
      const days = ['2026-11-03', '2026-11-04', '⋮', '2026-11-17', '2026-11-18', '2026-11-19'];
      const y0 = 78, lh = 19, sh = gone * lh;
      days.forEach((d, i) => {
        if (i === 5 && add <= 0) return;
        const yy = y0 + i * lh - (i ? sh : 0);
        ctx.globalAlpha = i === 0 ? 1 - gone : i === 5 ? add : 1;
        if (i === 0 && red > 0) { ctx.fillStyle = SOFT[RED]; ctx.fillRect(8, yy - lh / 2 + 1, w - 16, lh - 2); ctx.fillStyle = C.hatch(ctx, '#fecaca'); ctx.fillRect(8, yy - lh / 2 + 1, w - 16, lh - 2); }
        mtext(ctx, d, 14, yy, i === 0 && red > 0 ? RED : INK, { weight: 700 });
        if (i === 0 && red > 0) C.text(ctx, 'TTL 15일 지남', w - 14, yy, { size: 11, weight: 700, color: RED, align: 'right', base: 'middle' });
        const today = i === 5 || (i === 4 && add <= 0);
        if (today) C.text(ctx, '오늘', w - 14, yy, { size: 11, weight: 700, color: U.blue, align: 'right', base: 'middle' });
        ctx.globalAlpha = 1;
      });
    },
  });
  vary('ttl', 3, {
    height: 226, still: 5,
    frame: (ctx, w, h, time) => {
      const p = P(time, 5);
      seq(ctx, w, h, p, ['INSERT', ['머지 (TTL)', '머지'], 'spans'], [
        ['m', 0.2, 1, 2, 62, ['11/03 TTL 확인', 'TTL 확인'], U.purple],
        ['m', 0.9, 2, 1, 94, ['모든 행 15일 지남', '15일 지남'], U.purple, { dash: true }],
        ['m', 1.6, 1, 2, 126, ['파트째 삭제', '파트 삭제'], U.purple],
        ['b', 2.2, 2, 150, '11/03 삭제', RED, true],
        ['m', 3.0, 0, 2, 186, '11/19 행', U.blue],
        ['b', 3.6, 2, 204, '11/19 새 파티션', INK],
      ]);
    },
  });
  vary('ttl', 4, {
    height: 132, still: 5.6,
    frame: (ctx, w, h, time) => {
      const p = P(time, 5.6), { red, gone, add } = ttlK(p), n = 16 - (gone >= 1 ? 1 : 0) + (add >= 1 ? 1 : 0);
      big(ctx, '일 파티션', `${n}개`, 0, 14, INK);
      C.text(ctx, 'TTL 15일', w - 2, 14, { size: 12, weight: 700, color: U.blue, align: 'right', base: 'middle' });
      const total = 17, gap = 3, cw = (w - 2 - (total - 1) * gap) / total, y = 92, sh = gone * (cw + gap);
      for (let i = 0; i < total; i++) {
        const x = i * (cw + gap) - (i ? sh : 0);
        if (i === 16 && add <= 0) continue;
        ctx.globalAlpha = i === 0 ? 1 - gone : i === 16 ? add : 1;
        if (i === 0 && red > 0) { ctx.fillStyle = SOFT[RED]; ctx.fillRect(x, y, cw, 24); ctx.fillStyle = C.hatch(ctx, '#fecaca'); ctx.fillRect(x, y, cw, 24); ctx.strokeStyle = RED; ctx.strokeRect(x + 0.5, y + 0.5, cw - 1, 23); }
        else C.box(ctx, x, y, cw, 24, { stroke: '#adb5bd', r: 3 });
        ctx.globalAlpha = 1;
      }
      C.text(ctx, gone >= 1 ? '11/04' : '11/03', 0, y + 34, { size: 11, color: red > 0 && gone < 1 ? RED : U.muted, base: 'middle' });
      C.text(ctx, add > 0 ? '11/19' : '11/18', w - 2, y + 34, { size: 11, color: U.muted, align: 'right', base: 'middle' });
    },
  });

  // ================= rollup =================
  // Worker recomputes the last five minutes each minute; a 10:01 row arriving at 10:07 is outside that window.
  fast('rollup', 2, {
    height: 210, still: 5.2,
    frame: (ctx, w, h, time) => {
      const p = P(time, 5.2);
      term(ctx, 0, 0, w, h - 2, 'clickhouse-client');
      logRows(ctx, 14, 30, w - 28, 1, [{ at: 0, text: ":) SELECT raw, rollup", col: U.blue }, { at: 0, text: "   WHERE minute = '10:01'", col: U.blue }], 19);
      const L = 14, R = w - 14, c1 = L + (R - L) * 0.4, c2 = L + (R - L) * 0.72, y = 82;
      C.line(ctx, [[L, y + 10], [R, y + 10]], U.grid, 1);
      [['시각', L], ['raw', c1], ['rollup', c2]].forEach(([s, x]) => mtext(ctx, s, x, y, U.muted, { size: 11, weight: 700 }));
      [['10:02', 103, 103, 0.3], ['10:04', 103, 103, 1.1], ['10:06', 103, 103, 1.9], ['10:07', 104, 103, 3.2]].forEach(([t, a, b, at], i) => {
        if (p < at) return;
        const yy = y + 24 + i * 20, late = a !== b;
        ctx.globalAlpha = clip(p, at, at + 0.25);
        if (late) { ctx.fillStyle = SOFT[RED]; ctx.fillRect(L - 6, yy - 9, R - L + 12, 18); }
        mtext(ctx, t, L, yy, INK, { weight: 700 });
        mtext(ctx, String(a), c1, yy, late ? ORG : INK, { weight: 700 });
        mtext(ctx, String(b), c2, yy, late ? RED : INK, { weight: 700 });
        ctx.globalAlpha = 1;
      });
      if (p >= 2.6) lbl(ctx, '10:07 늦은 10:01 행 +1', L, y + 24 + 4 * 20 + 4, ORG, clip(p, 2.6, 3.0) * 2, 'left');
    },
  });
  vary('rollup', 3, {
    height: 184, still: 5.4,
    frame: (ctx, w, h, time) => {
      const p = P(time, 5.4), n = 7, gap = 4, bw = (w - (n - 1) * gap) / n, X = (i) => i * (bw + gap), y = 96, bh = 40;
      // now goes 10:02 .. 10:07; the window covers the five minutes before now.
      const now = 2 + Math.min(5, Math.floor(clip(p, 0.2, 3.4) * 5.99)), lo = Math.max(1, now - 5), hi = now - 1;
      const late = p >= 3.8, wk = { x: (X(lo - 1) + X(hi - 1) + bw) / 2 };
      node(ctx, { x: wk.x - 40, y: 4, w: 80, h: 30 }, 'worker');
      C.box(ctx, X(lo - 1) - 2, y - 8, X(hi - 1) + bw - X(lo - 1) + 4, bh + 16, { fill: '#e7f5ff', stroke: U.accentLine, r: 6 });
      C.arrow(ctx, [[wk.x, 36], [wk.x, y - 10]], 1, U.blue, { width: 1.6 });
      C.text(ctx, '최근 5분', wk.x + 6, 62, { size: 11, weight: 700, color: U.blue, base: 'middle' });
      for (let i = 0; i < n; i++) {
        const b = { x: X(i), y, w: bw, h: bh }, isLate = i === 0 && late;
        node(ctx, b, `10:0${i + 1}`, i === 0 ? (isLate ? '104' : '103') : '', { bad: isLate && lo > 1 });
        if (i + 1 === now) C.text(ctx, '지금', X(i) + bw / 2, y + bh + 14, { size: 11, weight: 700, color: U.strong, align: 'center', base: 'middle' });
      }
      const kd = clip(p, 3.6, 4.2);
      if (kd > 0 && kd < 1) { ctx.beginPath(); ctx.arc(X(0) + bw / 2, lerp(y + bh + 50, y + bh, kd), 4, 0, Math.PI * 2); ctx.fillStyle = U.orange; ctx.fill(); }
      if (p >= 3.6) C.text(ctx, '늦은 1행', X(0), y + bh + 34, { size: 11, weight: 700, color: ORG, base: 'middle' });
      if (late) C.text(ctx, '롤업 103', X(0) + bw + 4, y + bh + 34, { size: 12, weight: 700, color: RED, base: 'middle' });
    },
  });
  const duo = (ctx, w, a, b) => { big(ctx, a[0], a[1], 0, 14, a[2]); big(ctx, b[0], b[1], w / 2 + 8, 14, b[2]); };
  vary('rollup', 4, {
    height: 92, still: 5,
    frame: (ctx, w, h, time) => {
      const late = P(time, 5) >= 3;
      duo(ctx, w, ['원본 10:01', late ? '104' : '103', late ? ORG : INK], ['롤업 10:01', '103', late ? RED : INK]);
    },
  });

  // ================= isolation =================
  fast('isolation#1', 2, {
    height: 210, still: 7,
    frame: (ctx, w, h, time) => {
      const p = P(time, 7);
      term(ctx, 0, 0, w, h - 2, '백엔드 프로세스');
      logRows(ctx, 14, 30, w - 28, p, [
        { at: 0, text: '[intake] INSERT Ok.', col: INK },
        { at: 0.6, text: '[web] UI 필터 → SQL', col: U.purple },
        { at: 1.2, text: 'runtime: goroutine stack', col: RED },
        { at: 1.2, text: '  exceeds 1000000000-byte limit', col: RED },
        { at: 1.6, text: 'fatal error: stack overflow', col: RED, hi: RED },
        { at: 2.2, end: 5.4, wait: true, bad: true, text: '[intake] 수집 없음' },
        { at: 5.6, text: '재시작', col: INK, right: '14분 뒤', rcol: RED },
        { at: 6.1, text: '[intake] INSERT Ok.', col: INK },
      ], 21);
    },
  });
  vary('isolation#1', 3, {
    height: 300, still: 5.6,
    frame: (ctx, w, h, time) => {
      const p = P(time, 5.6);
      seq(ctx, w, h, p, ['에이전트', ['백엔드 프로세스', '백엔드'], 'UI'], [
        ['m', 0.1, 0, 1, 62, '데이터', U.blue],
        ['m', 0.7, 2, 1, 96, 'UI 필터', U.purple],
        ['b', 1.3, 1, 124, ['재귀 컴파일', '재귀'], U.purple],
        ['b', 1.8, 1, 154, 'stack overflow', RED, true],
        ['m', 2.4, 0, 1, 190, '데이터', U.blue, { lost: true }],
        ['w', 2.6, 4.2, 1, 204, 240, '14분', true],
        ['b', 4.4, 1, 256, '재시작', INK],
        ['m', 4.9, 0, 1, 286, '데이터', U.blue],
      ]);
    },
  });
  const downBar = (ctx, w, p, dead) => {
    const m = dead ? Math.round(14 * clip(p, 1, 4.5)) : 0;
    big(ctx, '수집 중단', `${m}분`, 0, 14, dead && m ? RED : U.blue);
    const y = 92, L = 0, R = w - 2, X = (s) => L + (s / 20) * (R - L), now = 20 * clip(p, 0, 5);
    C.box(ctx, L, y, R - L, 18, { r: 4 });
    ctx.fillStyle = U.blue; ctx.fillRect(X(0) + 1, y + 1, X(Math.min(now, dead ? 3 : 20)) - X(0), 16);
    if (dead && now > 3) {
      const x1 = X(Math.min(now, 17));
      ctx.fillStyle = SOFT[RED]; ctx.fillRect(X(3), y + 1, x1 - X(3), 16); ctx.fillStyle = C.hatch(ctx, '#fecaca'); ctx.fillRect(X(3), y + 1, x1 - X(3), 16);
      if (now > 17) { ctx.fillStyle = U.blue; ctx.fillRect(X(17), y + 1, X(now) - X(17) - 1, 16); }
    }
    C.text(ctx, 'UI 쿼리', X(3), y - 8, { size: 11, weight: 700, color: dead ? RED : U.purple, align: 'center', base: 'middle' });
    C.text(ctx, 'intake 수집', L, y + 30, { size: 11, color: U.muted, base: 'middle' });
  };
  vary('isolation#1', 4, { height: 128, still: 5, frame: (ctx, w, h, time) => downBar(ctx, w, P(time, 5), true) });

  vary('isolation#2', 2, {
    height: 236, still: 5,
    frame: (ctx, w, h, time) => {
      const p = P(time * 1.3, 5), h1 = 96;
      term(ctx, 0, 0, w, h1, 'web 프로세스');
      logRows(ctx, 14, 30, w - 28, p, [
        { at: 0.6, text: 'UI 필터 → SQL', col: U.purple },
        { at: 1.1, end: 2.2, run: '쿼리 실행', text: 'Exception: limit 초과', col: RED, hi: RED },
        { at: 2.6, text: '에러 응답', col: INK },
      ]);
      term(ctx, 0, h1 + 8, w, h - h1 - 10, 'intake 프로세스');
      logRows(ctx, 14, h1 + 38, w - 28, p, [0, 1.2, 2.4, 3.6, 4.8].map((at) => ({ at, text: 'INSERT 묶음  Ok.', col: INK })), 18);
    },
  });
  vary('isolation#2', 3, {
    height: 286, still: 5,
    frame: (ctx, w, h, time) => {
      const p = P(time, 5);
      seq(ctx, w, h, p, ['intake', 'ClickHouse', 'web', 'UI'], [
        ['m', 0, 0, 1, 62, 'INSERT', U.blue],
        ['m', 0.6, 3, 2, 92, 'UI 필터', U.purple],
        ['m', 1.1, 2, 1, 122, 'SQL', U.purple],
        ['m', 1.7, 0, 1, 152, 'INSERT', U.blue],
        ['b', 2.3, 1, 180, ['limit 초과', '초과'], RED, true],
        ['m', 2.8, 1, 2, 212, '에러', RED, { dash: true }],
        ['m', 3.3, 2, 3, 242, '에러', RED, { dash: true }],
        ['m', 3.8, 0, 1, 272, 'INSERT', U.blue],
      ]);
    },
  });
  vary('isolation#2', 4, { height: 128, still: 5, frame: (ctx, w, h, time) => downBar(ctx, w, P(time, 5), false) });

  // ================= granules =================
  const PICK = [[4, 5], [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]];
  // #1 ORDER BY (service, time) reads two granules; #2 time first reads all ten.
  const GQ = {
    1: { sql: ["   WHERE service = 'auth'", "     AND time >= '14:00'"], keys: 'service, time', range: '4~5' },
    2: { sql: ["   WHERE service = 'auth'"], keys: 'time, service', range: '0~9', swap: true },
  };
  [1, 2].forEach((sc) => {
    const q = GQ[sc], pick = PICK[sc - 1], n = pick.length, bad = sc === 2;
    fast(`granules#${sc}`, 2, {
      height: 230, still: 4.4,
      frame: (ctx, w, h, time) => {
        const p = P(time, 4.4);
        term(ctx, 0, 0, w, h - 2, 'clickhouse-client');
        const rows = [{ at: 0, text: ':) EXPLAIN indexes = 1', col: U.blue }, { at: 0, text: '   SELECT … FROM spans', col: U.blue }, ...q.sql.map((s) => ({ at: 0, text: s, col: U.blue }))];
        if (q.swap) rows.unshift({ at: 0, text: '-- ORDER BY (time, service)', col: U.muted });
        rows.push(
          { at: 0.8, text: 'ReadFromMergeTree (spans)', col: INK },
          { at: 1.4, text: '  PrimaryKey', col: INK },
          { at: 1.9, text: `    Keys: ${q.keys}`, col: INK },
          { at: 2.6, end: 3.4, run: '    Granules', text: `    Granules: ${n}/10`, col: bad ? RED : U.blue, hi: bad ? RED : U.blue, right: `${fmt(n * 8192)}행`, rcol: bad ? RED : U.blue },
        );
        logRows(ctx, 14, 30, w - 28, p, rows, 19);
      },
    });
    vary(`granules#${sc}`, 3, {
      height: 220, still: 4,
      frame: (ctx, w, h, time) => {
        const p = P(time, 4), col = bad ? RED : U.blue;
        seq(ctx, w, h, p, ['쿼리', 'primary.idx', ['열 파일 (그래뉼)', '열 파일']], [
          ['m', 0.2, 0, 1, 66, sc === 1 ? ["auth, time >= '14:00'", 'auth, 14:00~'] : ["service = 'auth'", "'auth'"], U.blue],
          ['m', 1.0, 1, 0, 100, `그래뉼 ${q.range}`, col, { dash: true }],
          ['m', 1.8, 0, 2, 140, ['그래뉼 읽기', '읽기'], col],
          ['m', 2.6, 2, 0, 174, `${fmt(n * 8192)}행`, col, { dash: true }],
          ...(bad ? [['n', 3.2, 1, 204, ['time이 첫 열', 'time이 첫 열'], RED]] : []),
        ]);
      },
    });
    vary(`granules#${sc}`, 4, {
      height: 124, still: 4,
      frame: (ctx, w, h, time) => {
        const p = P(time, 4), k = Math.round(n * clip(p, 0.4, 3));
        big(ctx, '읽는 행', fmt(k * 8192), 0, 14, bad ? RED : U.blue);
        C.text(ctx, `그래뉼 ${k}/10`, w - 2, 14, { size: 12, weight: 700, color: bad ? RED : U.blue, align: 'right', base: 'middle' });
        strip(ctx, 0, 92, w - 2, 10, (i) => (pick.indexOf(i) >= 0 && pick.indexOf(i) < k ? (bad ? 'bad' : U.blue) : null), 22);
      },
    });
  });

  // ================= columns =================
  const NAMES = ['time', 'service', 'trace_id', 'duration', 'status', 'attrs'], USE = [0, 1, 3];
  const VALS = [['10:00', 'api', 'a1f3', '120', '200', '{…}'], ['10:00', 'auth', 'b7c2', '45', '200', '{…}'], ['10:01', 'db', 'c9e1', '310', '500', '{…}'],
    ['10:01', 'api', 'd4a8', '98', '200', '{…}'], ['10:02', 'web', 'e2b5', '67', '200', '{…}']];
  const cell = (ctx, x, y, cw, ch, s, st) => {
    const [bg, fg, ln] = st === 'use' ? ['#dbeafe', '#1d4ed8', '#93c5fd'] : st === 'waste' ? ['#fef3c7', '#b45309', '#fcd34d'] : ['#fff', U.muted, U.grid];
    ctx.fillStyle = bg; ctx.fillRect(x, y, cw, ch); ctx.strokeStyle = ln; ctx.lineWidth = 1; ctx.strokeRect(x + 0.5, y + 0.5, cw - 1, ch - 1);
    mtext(ctx, s, x + cw / 2, y + ch / 2 + 0.5, fg, { size: 11, weight: 600, align: 'center' });
  };
  [1, 2].forEach((sc) => {
    const col = sc === 2, N = col ? 3 : 5, D = N + 0.6;
    const seen = (p) => Math.min(N, Math.floor(p + 0.0001));
    fast(`columns#${sc}`, 2, {
      height: col ? 226 : 196, still: D,
      frame: (ctx, w, h, time) => {
        const p = P(time, D), s = seen(p);
        term(ctx, 0, 0, w, h - 2, col ? 'all_1_1_0/' : 'spans.dat');
        counter(ctx, w - 8, 12, '읽은 칸', `${s * (col ? 5 : 6)}/30`, col ? U.blue : U.orange);
        if (!col) {
          const lx = 52, cw = (w - lx - 14) / 6, ch = 22;
          for (let r = 0; r < 5; r++) {
            const y = 34 + r * (ch + 8), read = r < s, cur = r === s && p < N;
            mtext(ctx, `0x${(r * 64).toString(16).padStart(3, '0')}`, 12, y + ch / 2, U.muted, { size: 11 });
            for (let c = 0; c < 6; c++) cell(ctx, lx + c * cw, y, cw, ch, VALS[r][c], read ? (USE.includes(c) ? 'use' : 'waste') : '');
            if (cur) { ctx.strokeStyle = U.accent; ctx.lineWidth = 2; ctx.strokeRect(lx - 1, y - 1, cw * 6 + 2, ch + 2); }
          }
          return;
        }
        const lx = w < 480 ? 104 : 120, cw = (w - lx - 14) / 5, ch = 22;
        NAMES.forEach((nm, c) => {
          const y = 34 + c * (ch + 8), u = USE.indexOf(c), read = u >= 0 && u < s, cur = u === s && p < N;
          mtext(ctx, `${nm}.bin`, 12, y + ch / 2, u >= 0 ? U.strong : U.muted, { size: 11, weight: u >= 0 ? 700 : 500 });
          for (let r = 0; r < 5; r++) cell(ctx, lx + r * cw, y, cw, ch, VALS[r][c], read ? 'use' : '');
          if (cur) { ctx.strokeStyle = U.accent; ctx.lineWidth = 2; ctx.strokeRect(lx - 1, y - 1, cw * 5 + 2, ch + 2); }
        });
      },
    });
    vary(`columns#${sc}`, 3, {
      height: col ? 210 : 270, still: D,
      frame: (ctx, w, h, time) => {
        const p = P(time, D), items = [['m', 0, 0, 1, 62, ['SELECT service, avg(duration)', 'SELECT'], U.blue]];
        for (let i = 0; i < N; i++) {
          const s = col ? [`${NAMES[USE[i]]}.bin  5칸`, `${NAMES[USE[i]]}.bin`] : [`행 ${i + 1}  6칸`, `행 ${i + 1}`];
          items.push(['m', i + 0.5, 1, 0, 96 + i * 30, s, col ? U.blue : ORG, { dash: true }]);
        }
        items.push(['n', N + 0.3, 0, 96 + N * 30 + 4, `${N * (col ? 5 : 6)}칸 읽음`, col ? U.blue : ORG, 'left']);
        seq(ctx, w, h, p, ['쿼리', col ? '열 파일' : '행 블록'], items);
      },
    });
    vary(`columns#${sc}`, 4, {
      height: 124, still: D,
      frame: (ctx, w, h, time) => {
        const s = seen(P(time, D)), n = s * (col ? 5 : 6);
        big(ctx, '읽은 칸', `${n}/30`, 0, 14, col ? U.blue : ORG);
        if (!col && s) C.text(ctx, `버린 칸 ${s * 3}`, w - 2, 14, { size: 12, weight: 700, color: ORG, align: 'right', base: 'middle' });
        // 30 cells: row store fills row by row (3 needed + 3 wasted), column store fills only the 3 needed columns.
        strip(ctx, 0, 92, w - 2, 30, (i) => {
          const r = Math.floor(i / 6), c = i % 6;
          if (col) { const u = USE.indexOf(c); return u >= 0 && u < s ? U.blue : null; }
          return r < s ? (USE.includes(c) ? U.blue : U.orange) : null;
        }, 22, 2);
      },
    });
  });

  // ================= alternatives =================
  fast('kafka', 2, {
    height: 160, still: 5,
    frame: (ctx, w, h, time) => {
      const p = P(time, 5);
      term(ctx, 0, 0, w, h - 2, 'intake, consumer');
      logRows(ctx, 14, 32, w - 28, p, [
        { at: 0, text: '[intake-1] produce → spans', col: U.blue },
        { at: 0.4, text: '[intake-2] produce → spans', col: U.blue },
        { at: 0.8, text: '[intake-3] produce → spans', col: U.blue },
        { at: 1.6, end: 2.6, run: '[consumer] poll', text: '[consumer] 묶음 1개', col: U.purple },
        { at: 2.8, end: 3.6, run: 'INSERT INTO spans', text: 'INSERT INTO spans  Ok.', col: INK },
        { at: 3.9, text: '[consumer] offset commit', col: INK },
      ]);
    },
  });
  vary('kafka', 3, {
    height: 236, still: 4.4,
    frame: (ctx, w, h, time) => {
      seq(ctx, w, h, P(time, 4.4), ['에이전트', ['intake ×N', 'intake'], 'Kafka', 'ClickHouse'], [
        ['m', 0, 0, 1, 62, '데이터', U.blue],
        ['m', 0.6, 1, 2, 92, 'produce', U.blue],
        ['m', 1.1, 2, 1, 122, 'ack', U.blue, { dash: true }],
        ['m', 1.6, 1, 0, 152, '응답', U.blue, { dash: true }],
        ['m', 2.4, 2, 3, 188, ['묶음 INSERT', 'INSERT'], U.purple],
        ['m', 3.0, 3, 2, 218, ['ok, offset commit', 'commit'], U.purple, { dash: true }],
      ]);
    },
  });
  vary('kafka', 4, {
    height: 132, still: 3.6,
    frame: (ctx, w, h, time) => {
      const p = P(time, 3.6), n = 1 + (p >= 1.2 ? 1 : 0) + (p >= 2.4 ? 1 : 0);
      big(ctx, 'intake', `${n}개`, 0, 14, U.blue);
      C.text(ctx, '스풀 없음', w - 2, 14, { size: 12, weight: 700, color: U.muted, align: 'right', base: 'middle' });
      const bw = Math.min(90, (w - 20) / 3);
      for (let i = 0; i < 3; i++) node(ctx, { x: i * (bw + 8), y: 90, w: bw, h: 32 }, `intake-${i + 1}`, null, { k: i < n ? clip(p, i * 1.2, i * 1.2 + 0.4) || 1 : 0, dash: null });
    },
  });

  fast('mv', 2, {
    height: 196, still: 5,
    frame: (ctx, w, h, time) => {
      const p = P(time, 5);
      term(ctx, 0, 0, w, h - 2, 'clickhouse-client');
      logRows(ctx, 14, 32, w - 28, p, [
        { at: 0, text: ':) INSERT INTO spans', col: U.blue, right: '10:01 103행' },
        { at: 0.5, end: 1.1, run: '  MV', text: '  → rollup_1m 10:01 +103', col: U.purple },
        { at: 1.7, text: ':) INSERT INTO spans', col: ORG, right: '늦은 10:01 1행', rcol: ORG },
        { at: 2.2, end: 2.8, run: '  MV', text: '  → rollup_1m 10:01 +1', col: U.purple },
        { at: 3.4, text: ':) SELECT sum(cnt) FROM rollup_1m', col: U.blue },
        { at: 3.4, text: "   WHERE minute = '10:01'", col: U.blue },
        { at: 4.0, text: '104', col: INK, hi: U.blue },
      ]);
    },
  });
  vary('mv', 3, {
    height: 250, still: 4.6,
    frame: (ctx, w, h, time) => {
      seq(ctx, w, h, P(time, 4.6), ['intake', 'spans', ['구체화 뷰', 'MV'], ['rollup_1m', '롤업']], [
        ['n', 0, 0, 50, '10:01', U.strong],
        ['m', 0.1, 0, 1, 74, '103행', U.blue],
        ['m', 0.6, 1, 2, 104, '블록', U.purple],
        ['m', 1.1, 2, 3, 134, '+103', U.purple],
        ['n', 1.7, 0, 162, '10:07', U.strong],
        ['m', 1.8, 0, 1, 186, '늦은 1행', ORG],
        ['m', 2.3, 1, 2, 212, '블록', U.purple],
        ['m', 2.8, 2, 3, 238, '+1', U.purple],
        ['n', 3.4, 3, 162, '10:01=104', U.blue],
      ]);
    },
  });
  vary('mv', 4, {
    height: 92, still: 5,
    frame: (ctx, w, h, time) => {
      const late = P(time, 5) >= 3;
      duo(ctx, w, ['원본 10:01', late ? '104' : '103', INK], ['롤업 10:01', late ? '104' : '103', U.blue]);
    },
  });

  vary('replicated', 2, {
    height: 240, still: 5,
    frame: (ctx, w, h, time) => {
      const p = P(time * 1.3, 5), h1 = 110;
      term(ctx, 0, 0, w, h1, '레플리카 1');
      logRows(ctx, 14, 30, w - 28, p, [0, 1.3, 2.6, 3.9].map((at) => ({ at, end: at + 0.4, run: ':) INSERT INTO spans', text: ':) INSERT INTO spans', col: U.blue, right: 'Ok.' })));
      term(ctx, 0, h1 + 8, w, h - h1 - 10, '레플리카 2');
      logRows(ctx, 14, h1 + 38, w - 28, p, [
        { at: 0.5, text: ':) SELECT service,', col: U.purple },
        { at: 0.5, text: '   avg(duration) FROM spans', col: U.purple },
        { at: 0.8, end: 4.2, run: '   15일치 집계', text: '   결과 반환', col: INK },
      ], 19);
    },
  });
  vary('replicated', 3, {
    height: 272, still: 4.8,
    frame: (ctx, w, h, time) => {
      seq(ctx, w, h, P(time, 4.8), ['intake', ['레플리카 1', 'R1'], ['레플리카 2', 'R2'], 'web'], [
        ['m', 0, 0, 1, 62, 'INSERT', U.blue],
        ['m', 0.5, 1, 0, 90, 'ok', U.blue, { dash: true }],
        ['m', 1.0, 1, 2, 120, ['파트 복제', '복제'], INK],
        ['m', 1.5, 3, 2, 150, 'SELECT', U.purple],
        ['a', 1.8, 3.8, 2, 156, 234, U.purple],
        ['m', 2.3, 0, 1, 180, 'INSERT', U.blue],
        ['m', 2.8, 1, 0, 208, 'ok', U.blue, { dash: true }],
        ['m', 3.8, 2, 3, 248, '결과', U.purple, { dash: true }],
      ]);
    },
  });
  vary('replicated', 4, {
    height: 120, still: 4,
    frame: (ctx, w, h, time) => {
      const p = P(time, 4), lw = 82;
      [['레플리카 1', 'INSERT', U.blue, 20], ['레플리카 2', '조회', U.purple, 76]].forEach(([s, t, col, y], i) => {
        const k = clip(p, i * 0.6, i * 0.6 + 2.6);
        C.text(ctx, s, 0, y + 14, { size: 12, weight: 700, color: U.strong, base: 'middle' });
        C.box(ctx, lw, y, w - lw - 2, 28, { r: 4 });
        ctx.fillStyle = col; ctx.fillRect(lw + 1, y + 1, (w - lw - 4) * k, 26);
        if (k > 0.3) C.text(ctx, t, lw + 10, y + 14.5, { size: 12, weight: 700, color: '#fff', base: 'middle' });
      });
    },
  });

  // ReplicatedMergeTree: #1 the part spreads through the Keeper log, #2 a resent block stops at its hash.
  fast('replica#1', 2, {
    height: 226, still: 5,
    frame: (ctx, w, h, time) => {
      const p = P(time, 5);
      term(ctx, 0, 0, w, h - 2, 'clickhouse-client');
      logRows(ctx, 14, 30, w - 28, p, [
        { at: 0, text: 'r1 :) INSERT INTO spans', col: U.blue },
        { at: 0.4, text: 'Ok.', col: INK, right: 'all_5_5_0' },
        { at: 1.1, text: 'r1 :) SELECT name', col: U.blue },
        { at: 1.1, text: '   FROM system.zookeeper', col: U.blue },
        { at: 1.6, text: 'log-0000000005', col: U.purple, hi: U.purple },
        { at: 2.5, text: 'r2 :) SELECT name', col: U.blue },
        { at: 2.5, text: '   FROM system.parts', col: U.blue },
        { at: 3.0, end: 4.2, run: 'HTTP fetch', text: 'all_5_5_0', col: INK, hi: U.blue, right: 'r1에서 받음' },
      ], 21);
    },
  });
  vary('replica#1', 3, {
    height: 218, still: 5.4,
    frame: (ctx, w, h, time) => {
      const p = P(time, 5.4), sm = w < 480, nw = sm ? 74 : 120, nh = 44, gap = (w - 3 * nw) / 2;
      const S = { x: 0, y: 30, w: nw, h: nh }, R1 = { x: nw + gap, y: 30, w: nw, h: nh }, K = { x: w - nw, y: 30, w: nw, h: nh }, R2 = { x: nw + gap, y: 160, w: nw, h: nh };
      const cy = 52, c1 = R1.x + nw / 2;
      let k = clip(p, 0, 0.5);
      C.arrow(ctx, [[nw + 3, cy], [R1.x - 3, cy]], k, U.blue, { width: 1.6 }); lbl(ctx, 'INSERT', nw + gap / 2, cy - 12, U.blue, k);
      k = clip(p, 1.0, 1.5);
      C.arrow(ctx, [[R1.x + nw + 3, cy], [K.x - 3, cy]], k, U.blue, { width: 1.6 }); lbl(ctx, 'log-5', R1.x + nw + gap / 2, cy - 12, U.blue, k);
      k = clip(p, 1.9, 2.5);
      C.arrow(ctx, [[R2.x + nw + 3, R2.y + 10], [K.x + nw / 2, K.y + nh + 3]], k, U.blue, { width: 1.4, dash: [4, 3] });
      lbl(ctx, pk(w, ['로그 확인', '확인']), lerp(R2.x + nw, K.x + nw / 2, 0.55) + 6, lerp(R2.y + 10, K.y + nh, 0.55) + 14, U.blue, k, 'left');
      k = clip(p, 2.8, 3.4);
      C.arrow(ctx, [[c1 - 12, R2.y - 3], [c1 - 12, R1.y + nh + 3]], k, U.purple, { width: 1.6 }); lbl(ctx, pk(w, ['GET (HTTP)', 'GET']), c1 - 20, 117, U.purple, k, 'right');
      k = clip(p, 3.6, 4.3);
      C.arrow(ctx, [[c1 + 12, R1.y + nh + 3], [c1 + 12, R2.y - 3]], k, INK, { width: 1.6 }); lbl(ctx, '파트 파일', c1 + 20, 117, INK, k, 'left');
      node(ctx, S, '수집기'); node(ctx, K, 'Keeper', p >= 1.5 ? 'log-5' : null, { scol: U.blue });
      node(ctx, R1, '레플리카 1', p >= 0.5 ? 'all_5_5_0' : null, { scol: U.blue });
      node(ctx, R2, '레플리카 2', p >= 4.3 ? 'all_5_5_0' : null, { scol: U.blue });
    },
  });
  vary('replica#1', 4, {
    height: 124, still: 5,
    frame: (ctx, w, h, time) => {
      const p = P(time, 5), n = (p >= 0.6 ? 1 : 0) + (p >= 3.4 ? 1 : 0);
      big(ctx, '파트가 있는 레플리카', `${n}/2`, 0, 14, U.blue);
      const bw = Math.min(140, (w - 10) / 2);
      ['레플리카 1', '레플리카 2'].forEach((s, i) => {
        const on = i < n;
        C.box(ctx, i * (bw + 10), 90, bw, 30, { fill: on ? '#e7f5ff' : '#fff', stroke: on ? U.accentLine : U.grid, r: 5 });
        C.text(ctx, on ? `${s} all_5_5_0` : s, i * (bw + 10) + bw / 2, 105.5, { size: 11, weight: 700, color: on ? U.blue : U.muted, align: 'center', base: 'middle' });
      });
    },
  });

  fast('replica#2', 2, {
    height: 226, still: 5,
    frame: (ctx, w, h, time) => {
      const p = P(time, 5);
      term(ctx, 0, 0, w, h - 2, 'clickhouse-client');
      logRows(ctx, 14, 30, w - 28, p, [
        { at: 0, text: ':) INSERT INTO spans', col: U.blue, right: '해시 9f3a' },
        { at: 0.5, text: '응답 끊김', col: RED },
        { at: 1.2, text: ':) INSERT INTO spans', col: ORG, right: '재전송', rcol: ORG },
        { at: 1.7, end: 2.4, run: 'Keeper 확인', text: 'Block with ID 9f3a', col: INK, hi: U.blue },
        { at: 2.4, text: '  already exists; ignoring it.', col: INK, hi: U.blue },
        { at: 2.9, text: 'Ok.', col: INK },
        { at: 3.5, text: ':) SELECT count() FROM system.parts', col: U.blue },
        { at: 4.0, text: '1', col: INK, right: '파트 1개' },
      ], 21);
    },
  });
  vary('replica#2', 3, {
    height: 236, still: 5,
    frame: (ctx, w, h, time) => {
      const p = P(time, 5), sm = w < 480, nw = sm ? 80 : 120, gap = (w - 3 * nw) / 2, top = 4, nh = h - 8;
      const xs = [0, nw + gap, w - nw], mid = (i) => xs[i] + nw / 2;
      ['수집기', '레플리카 1', 'Keeper'].forEach((s, i) => { C.box(ctx, xs[i], top, nw, nh, { fill: U.plot, r: 8 }); C.text(ctx, s, mid(i), top + 16, { size: 11, weight: 700, color: U.strong, align: 'center', base: 'middle' }); });
      const ar = (a, b, y, s, col, t0, o = {}) => {
        const k = clip(p, t0, t0 + 0.45), dir = b > a ? 1 : -1, x0 = a < b ? xs[a] + nw - 4 : xs[a] + 4, x1 = a < b ? xs[b] + 4 : xs[b] + nw - 4;
        if (o.lost) {
          const xm = lerp(x0, x1, 0.55);
          if (k > 0) { ctx.save(); ctx.setLineDash([4, 3]); C.line(ctx, C.pathAt([[x0, y], [xm, y]], k), col, 1.6); ctx.restore(); }
          if (k >= 1) cross(ctx, xm, y, 4);
          lbl(ctx, s, (x0 + xm) / 2, y - 9, col, k);
          return;
        }
        C.arrow(ctx, [[x0, y], [x1, y]], k, col, { width: 1.6, dash: o.dash ? [4, 3] : null });
        lbl(ctx, s, (x0 + x1) / 2 + dir * 0, y - 9, col, k);
      };
      ar(0, 1, 54, pk(w, ['INSERT 9f3a', '9f3a']), U.blue, 0);
      ar(1, 2, 78, pk(w, ['9f3a 등록', '등록']), U.blue, 0.5);
      ar(1, 0, 102, 'ok', U.blue, 1.0, { lost: true });
      ar(0, 1, 140, pk(w, ['재전송 9f3a', '재전송']), ORG, 1.8);
      ar(1, 2, 164, '9f3a?', U.blue, 2.3);
      ar(2, 1, 188, pk(w, ['이미 있음', '있음']), U.blue, 2.8, { dash: true });
      ar(1, 0, 214, 'ok', U.blue, 3.6, { dash: true });
      if (p >= 0.9) chip(ctx, 'blocks/9f3a', mid(2), 112, U.blue);
      if (p >= 0.4) chip(ctx, 'all_5_5_0', mid(1), 120, U.blue);
      if (p >= 3.2) chip(ctx, pk(w, ['새 파트 없음', '파트 없음']), mid(1), 194 + 0, INK, { dash: [3, 3], k: 1 });
    },
  });
  vary('replica#2', 4, {
    height: 92, still: 5,
    frame: (ctx, w, h, time) => {
      const p = P(time, 5);
      duo(ctx, w, ['보낸 블록', p >= 1.8 ? '2' : '1', p >= 1.8 ? ORG : INK], ['만든 파트', '1', U.blue]);
    },
  });

  // Sharding: rows split by trace_id hash; a query waits for the slowest shard.
  fast('shard', 2, {
    height: 230, still: 5,
    frame: (ctx, w, h, time) => {
      const p = P(time, 5);
      term(ctx, 0, 0, w, h - 2, 'clickhouse-client');
      logRows(ctx, 14, 30, w - 28, p, [
        { at: 0, text: ':) INSERT INTO spans_dist', col: U.blue },
        ...[['a1f3', 1], ['b7c2', 2], ['c9e1', 1], ['d4a8', 2]].map(([t, s], i) => ({ at: 0.4 + i * 0.35, text: `  trace ${t} → 샤드 ${s}`, col: INK })),
        { at: 2.2, text: ':) SELECT … FROM spans_dist', col: U.purple },
        { at: 2.6, text: '  샤드 1 끝', col: INK },
        { at: 2.8, end: 4.0, wait: true, text: '  샤드 2' },
        { at: 4.2, text: '  합친 결과', col: INK },
      ], 20);
    },
  });
  vary('shard', 3, {
    height: 268, still: 4.6,
    frame: (ctx, w, h, time) => {
      seq(ctx, w, h, P(time, 4.6), ['web', 'Distributed', ['샤드 1', '샤드 1'], ['샤드 2', '샤드 2']], [
        ['m', 0, 0, 1, 62, 'SELECT', U.purple],
        ['m', 0.5, 1, 3, 92, 'SELECT', U.purple],
        ['m', 0.7, 1, 2, 118, 'SELECT', U.purple],
        ['a', 1.0, 3.2, 3, 96, 210, U.purple],
        ['a', 0.9, 1.6, 2, 122, 146, U.purple],
        ['m', 1.6, 2, 1, 150, '결과', U.purple, { dash: true }],
        ['w', 1.8, 3.2, 1, 158, 214, '대기'],
        ['m', 3.2, 3, 1, 220, '결과', U.purple, { dash: true }],
        ['m', 3.7, 1, 0, 250, ['합친 결과', '합침'], U.purple, { dash: true }],
      ]);
    },
  });
  vary('shard', 4, {
    height: 120, still: 4,
    frame: (ctx, w, h, time) => {
      const p = P(time, 4), lw = 60;
      big(ctx, '샤드당 데이터', p >= 2.4 ? '1/2' : '-', 0, 14, U.blue);
      [['샤드 1', 0], ['샤드 2', 1]].forEach(([s, i]) => {
        const y = 84 + i * 18, k = clip(p, 0, 2.4) * 0.5;
        C.text(ctx, s, 0, y + 6, { size: 11, weight: 700, color: U.strong, base: 'middle' });
        C.box(ctx, lw, y, w - lw - 2, 13, { r: 3 });
        ctx.fillStyle = U.blue; ctx.fillRect(lw + 1, y + 1, (w - lw - 4) * k, 11);
      });
    },
  });
})();
