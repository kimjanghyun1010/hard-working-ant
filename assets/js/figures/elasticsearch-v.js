// Versions v2..v4 of the Elasticsearch post figures (v1 is elasticsearch.js). v2 the real output (terminal,
// _cat tables, files), v3 flow (sequence or node graph), v4 one metric. hwa.defaults picks the version later.
(() => {
  const U = hwa.ui, C = hwa.cv;
  const clip = (t, a, b) => Math.max(0, Math.min(1, (t - a) / (b - a)));
  const lerp = (a, b, k) => a + (b - a) * k;
  const play = (time, T, sec, hold = 2.6) => Math.min((time % (sec + hold)) / sec, 1) * T;
  const vary = (id, n, o) => hwa.variant(`elasticsearch-${id}`, n, o);
  // Terminal versions play 1.3 times faster than the shared pace.
  const fast = (id, n, o) => vary(id, n, { ...o, still: o.still / 1.3, frame: (ctx, w, h, t, say) => o.frame(ctx, w, h, t * 1.3, say) });
  const RED = '#e03131', INK = '#495057', DB = '#1864ab', DP = '#6741d9', DO = '#d9480f', DR = '#c92a2a';
  const SOFT = { [U.blue]: '#e7f5ff', [U.purple]: '#f3f0ff', [INK]: '#f1f3f5', [U.orange]: '#fff4e6', [RED]: '#fff5f5', [DB]: '#e7f5ff', [DP]: '#f3f0ff', [DO]: '#fff4e6', [DR]: '#fff5f5' };
  const TXT = { [U.blue]: DB, [U.purple]: DP, [U.orange]: DO, [RED]: DR };
  const MONO = (size = 12, weight = 500) => `${weight} ${size}px "JetBrains Mono", ui-monospace, Menlo, monospace`;
  const mtext = (ctx, s, x, y, col, { size = 12, weight = 500, align = 'left' } = {}) => {
    ctx.font = MONO(size, weight); ctx.fillStyle = col; ctx.textAlign = align; ctx.textBaseline = 'middle'; ctx.fillText(s, x, y);
  };
  const dots = (p) => '.'.repeat(1 + (Math.floor(p * 3) % 3));
  const tw = (ctx, s, size, weight = 400) => { ctx.font = U.font(size, weight); return ctx.measureText(s).width; };
  // Text with a white halo, kept inside the canvas.
  const lab = (ctx, w, s, x, y, { size = 11, weight = 700, color = U.text, align = 'center' } = {}) => {
    const sw = tw(ctx, s, size, weight), left = align === 'center' ? x - sw / 2 : align === 'right' ? x - sw : x;
    const lx = Math.max(2, Math.min(w - 2 - sw, left));
    ctx.save();
    ctx.font = U.font(size, weight); ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.lineWidth = 4; ctx.lineJoin = 'round'; ctx.strokeStyle = '#fff'; ctx.strokeText(s, lx, y);
    ctx.fillStyle = color; ctx.fillText(s, lx, y);
    ctx.restore();
  };
  // Soft chip centred at (x, y), kept inside the canvas.
  const chip = (ctx, w, s, x, y, col, k = 1) => {
    if (k <= 0) return;
    const cw = tw(ctx, s, 11, 700) + 14, lx = Math.max(1, Math.min(w - cw - 1, x - cw / 2));
    ctx.globalAlpha = Math.min(1, k);
    ctx.beginPath(); ctx.roundRect(lx + 0.5, y - 10.5, cw - 1, 21, 6);
    ctx.fillStyle = SOFT[col] || '#fff'; ctx.fill(); ctx.strokeStyle = col; ctx.lineWidth = 1; ctx.stroke();
    C.text(ctx, s, lx + cw / 2, y + 0.5, { size: 11, weight: 700, color: TXT[col] || col, align: 'center', base: 'middle' });
    ctx.globalAlpha = 1;
  };

  // ---------- v2 parts: a light terminal window and its log lines ----------
  const term = (ctx, x, y, w, h, title) => {
    C.box(ctx, x, y, w, h, { r: 8 });
    ctx.fillStyle = U.plot; ctx.fillRect(x + 1, y + 1, w - 2, 22);
    C.line(ctx, [[x, y + 23.5], [x + w, y + 23.5]], U.grid, 1);
    [0, 1, 2].forEach((i) => { ctx.beginPath(); ctx.arc(x + 13 + i * 11, y + 12, 3.2, 0, Math.PI * 2); ctx.fillStyle = '#ced4da'; ctx.fill(); });
    if (title) C.text(ctx, title, x + w / 2, y + 12.5, { size: 11, weight: 600, color: U.muted, align: 'center', base: 'middle' });
  };
  // rows: { at, text, col, run?, end?, hi?, right? }. text may be a function of p. A run row shows run... until end.
  const logRows = (ctx, x, y, w, p, rows, lh = 19) => {
    let i = 0;
    rows.forEach((r) => {
      if (p < r.at) return;
      const yy = y + i * lh + lh / 2;
      i++;
      ctx.globalAlpha = clip(p, r.at, r.at + 0.25);
      const running = r.end !== undefined && p < r.end;
      if (r.hi && !running) { ctx.fillStyle = SOFT[r.hi]; ctx.fillRect(x - 6, yy - lh / 2 + 1, w + 12, lh - 2); }
      const s = typeof r.text === 'function' ? r.text(p) : r.text;
      mtext(ctx, running ? r.run + dots(p) : s, x, yy, running ? U.muted : r.col || INK, { weight: running ? 500 : r.col === U.muted ? 500 : 700 });
      if (r.right && !running) mtext(ctx, r.right, x + w, yy, U.muted, { size: 11, align: 'right' });
      ctx.globalAlpha = 1;
    });
  };
  const counter = (ctx, x, y, s, col) => {
    ctx.font = U.font(11, 700);
    const cw = ctx.measureText(s).width + 16;
    ctx.beginPath(); ctx.roundRect(x - cw, y - 9, cw, 18, 9); ctx.fillStyle = SOFT[col] || '#f1f3f5'; ctx.fill();
    C.text(ctx, s, x - cw / 2, y + 0.5, { size: 11, weight: 700, color: TXT[col] || col, align: 'center', base: 'middle' });
  };
  const termFig = (id, { title, rows, T, lh = 19, extra }) => fast(id, 2, {
    height: 40 + rows.length * lh, still: T,
    frame: (ctx, w, h, time) => {
      const p = play(time, T, T);
      term(ctx, 0, 0, w, h - 2, title);
      logRows(ctx, 14, 32, w - 28, p, rows, lh);
      if (extra) extra(ctx, w, h, p);
    },
  });

  // ---------- v3 parts: sequence diagram ----------
  // items: ['m', from, to, text, col, dash] ['a', col, text, color] ['w', col, text, height] ['x', col, text] ['n', col, text, color]
  const RH = { m: 30, a: 26, n: 24, x: 26 };
  const seqFig = (id, cols, items, step = 0.8) => {
    let y = 42;
    const rows = items.map((it) => { const r = { it, y }; y += it[0] === 'w' ? it[3] || 34 : RH[it[0]]; return r; });
    const T = items.length * step;
    vary(id, 3, {
      height: y + 6, still: T,
      frame: (ctx, w, h, time) => {
        const p = play(time, T, T), n = cols.length, X = (c) => (w / n) * (c + 0.5), bw = Math.min(w / n - 6, 130);
        cols.forEach((s, c) => {
          C.line(ctx, [[X(c), 30], [X(c), h - 2]], '#dee2e6', 1);
          C.box(ctx, X(c) - bw / 2, 0, bw, 30, { r: 7 });
          C.text(ctx, s, X(c), 15.5, { size: n > 3 ? 11 : 12, weight: 700, color: U.strong, align: 'center', base: 'middle' });
        });
        rows.forEach(({ it, y: ry }, i) => {
          const k = clip(p, i * step, i * step + step * 0.75);
          if (k <= 0) return;
          const [kind, c] = it, x = X(c);
          ctx.globalAlpha = kind === 'm' || kind === 'w' ? 1 : Math.min(1, k * 2);
          if (kind === 'm') {
            const [, , b, s, col = U.blue, dash] = it, dir = b > c ? 1 : -1, x0 = x + 7 * dir, x1 = X(b) - 7 * dir;
            C.arrow(ctx, [[x0, ry + 21], [x1, ry + 21]], k, col, { width: 1.8, dash: dash ? [4, 3] : null });
            if (k > 0.4) lab(ctx, w, s, (x0 + x1) / 2, ry + 9, { size: 11, color: TXT[col] || col });
          } else if (kind === 'a' || kind === 'x') {
            const [, , s, col = kind === 'x' ? RED : U.blue] = it, right = x + 14 + tw(ctx, s, 11, 700) < w;
            ctx.beginPath(); ctx.roundRect(x - 6, ry + 4, 12, 18, 3);
            ctx.fillStyle = SOFT[col] || '#fff'; ctx.fill();
            if (kind === 'x') { ctx.fillStyle = C.hatch(ctx, '#ffa8a8'); ctx.fill(); }
            ctx.strokeStyle = col; ctx.lineWidth = 1; ctx.stroke();
            lab(ctx, w, s, right ? x + 11 : x - 11, ry + 13, { color: TXT[col] || col, align: right ? 'left' : 'right' });
          } else if (kind === 'w') {
            const [, , s, hh = 34] = it, right = x + 14 + tw(ctx, s, 11, 700) < w;
            ctx.fillStyle = C.hatch(ctx, U.orange); ctx.fillRect(x - 5, ry + 3, 10, (hh - 6) * k);
            ctx.strokeStyle = U.orange; ctx.lineWidth = 1; ctx.strokeRect(x - 4.5, ry + 3.5, 9, Math.max(1, (hh - 6) * k - 1));
            if (k > 0.3) lab(ctx, w, s, right ? x + 11 : x - 11, ry + hh / 2, { color: DO, align: right ? 'left' : 'right' });
          } else if (kind === 'n') {
            const [, , s, col = U.muted] = it;
            lab(ctx, w, s, x, ry + 12, { size: 12, color: TXT[col] || col });
          }
          ctx.globalAlpha = 1;
        });
      },
    });
  };

  // ---------- v3 parts: node graph ----------
  // nodes: { key: [fx, fy, title, sub, dim] } placed by fraction of the free width and height.
  // items in order: ['e', from, to, text, col, dash, bend] ['n', key, text, col, 'up'|'down'] ['x', key, text] ['c', key, sub].
  // A 'c' item changes a node's second line just after the item before it, or on its own step when it[3] is set.
  const graphFig = (id, { height, nodes, items, step = 0.9 }) => {
    let at = 0;
    const its = items.map((it) => { const tied = it[0] === 'c' && !it[3], o = { it, at: tied ? at - step * 0.2 : at }; if (!tied) at += step; return o; });
    const T = at;
    const pair = new Set(items.filter((it) => it[0] === 'e').map((it) => `${it[1]}>${it[2]}`));
    vary(id, 3, {
      height, still: T,
      frame: (ctx, w, h, time) => {
        const p = play(time, T, T), bw = Math.max(64, Math.min(116, w * 0.2)), bh = 40;
        const B = {};
        Object.entries(nodes).forEach(([k, [fx, fy]]) => { B[k] = { x: bw / 2 + fx * (w - bw), y: bh / 2 + 4 + fy * (h - bh - 8) }; });
        const out = (c, dx, dy) => {
          const L = Math.hypot(dx, dy) || 1, ux = dx / L, uy = dy / L;
          const t = Math.min(ux ? (bw / 2 + 3) / Math.abs(ux) : 1e9, uy ? (bh / 2 + 3) / Math.abs(uy) : 1e9);
          return [c.x + ux * t, c.y + uy * t];
        };
        const labels = [];
        its.forEach(({ it, at: a0 }) => {
          if (it[0] !== 'e') return;
          const k = clip(p, a0, a0 + step * 0.75);
          if (k <= 0) return;
          const [, a, b, s, col = U.blue, dash, bend0] = it, A = B[a], Bb = B[b];
          const bend = bend0 ?? (pair.has(`${b}>${a}`) ? 7 : 0);
          const dx = Bb.x - A.x, dy = Bb.y - A.y, L = Math.hypot(dx, dy), px = -dy / L, py = dx / L;
          const ctl = [(A.x + Bb.x) / 2 + px * bend * 2, (A.y + Bb.y) / 2 + py * bend * 2];
          const s0 = out(A, ctl[0] - A.x, ctl[1] - A.y), e0 = out(Bb, ctl[0] - Bb.x, ctl[1] - Bb.y);
          const pts = [...Array(17).keys()].map((j) => {
            const u = j / 16;
            return [(1 - u) ** 2 * s0[0] + 2 * u * (1 - u) * ctl[0] + u * u * e0[0], (1 - u) ** 2 * s0[1] + 2 * u * (1 - u) * ctl[1] + u * u * e0[1]];
          });
          C.arrow(ctx, pts, k, col, { width: 1.8, dash: dash ? [4, 3] : null });
          if (k > 0.5 && s) {
            const m = pts[8], sg = Math.sign(bend), off = bend ? Math.abs(px) * (tw(ctx, s, 11, 700) / 2 + 4) + Math.abs(py) * 9 : 0;
            labels.push([s, m[0] + px * sg * off, m[1] + py * sg * off, TXT[col] || col]);
          }
        });
        Object.entries(nodes).forEach(([key, [, fy, t, sub0, dim]]) => {
          const c = B[key];
          let sub = sub0, down = null;
          its.forEach(({ it, at: a0 }) => {
            if (p < a0 || it[1] !== key) return;
            if (it[0] === 'c') sub = it[2];
            if (it[0] === 'x') down = it[2];
          });
          ctx.beginPath(); ctx.roundRect(c.x - bw / 2 + 0.5, c.y - bh / 2 + 0.5, bw - 1, bh - 1, 7);
          ctx.fillStyle = down ? '#fff5f5' : '#fff'; ctx.fill();
          if (down) { ctx.fillStyle = C.hatch(ctx, '#ffc9c9'); ctx.fill(); }
          ctx.setLineDash(dim ? [4, 3] : []); ctx.strokeStyle = down ? RED : dim ? '#ced4da' : U.grid; ctx.lineWidth = down ? 1.5 : 1; ctx.stroke(); ctx.setLineDash([]);
          C.text(ctx, t, c.x, sub ? c.y - 7 : c.y + 0.5, { size: 12, weight: 700, color: down ? DR : dim ? U.muted : U.strong, align: 'center', base: 'middle' });
          if (sub) C.text(ctx, sub, c.x, c.y + 9, { size: 11, color: down ? DR : U.muted, align: 'center', base: 'middle' });
          if (down) chip(ctx, w, down, c.x, fy < 0.5 ? c.y + bh / 2 + 14 : c.y - bh / 2 - 14, RED);
        });
        its.forEach(({ it, at: a0 }) => {
          if (it[0] !== 'n' || p < a0) return;
          const [, key, s, col = U.blue, side] = it, c = B[key], down = side ? side === 'down' : nodes[key][1] < 0.5;
          chip(ctx, w, s, c.x, down ? c.y + bh / 2 + 14 : c.y - bh / 2 - 14, col, clip(p, a0, a0 + 0.3));
        });
        labels.forEach(([s, x, y, col]) => lab(ctx, w, s, x, y, { color: col }));
      },
    });
  };

  // ---------- v4 parts: big number, gauge, cells bar ----------
  const big = (ctx, label, value, x, y, col, align = 'left') => {
    C.text(ctx, label, x, y, { size: 12, weight: 600, color: U.muted, align, base: 'middle' });
    C.text(ctx, value, x, y + 34, { size: 38, weight: 700, color: col, align, base: 'middle' });
  };
  const gauge = (ctx, cx, cy, r, f, col, value, label) => {
    ctx.lineCap = 'butt';
    ctx.beginPath(); ctx.arc(cx, cy, r, Math.PI, Math.PI * 2); ctx.strokeStyle = U.cell; ctx.lineWidth = 16; ctx.stroke();
    if (f > 0) { ctx.beginPath(); ctx.arc(cx, cy, r, Math.PI, Math.PI + Math.PI * Math.min(1, f)); ctx.strokeStyle = col; ctx.stroke(); }
    C.text(ctx, value, cx, cy - 16, { size: 28, weight: 700, color: TXT[col] || col, align: 'center', base: 'middle' });
    if (label) C.text(ctx, label, cx, cy + 14, { size: 12, weight: 600, color: U.muted, align: 'center', base: 'middle' });
  };
  // n cells across width w; fill(i) gives each cell's colour or null.
  const cellsBar = (ctx, x, y, w, n, fill, ch = 12) => {
    const g = n > 20 ? 2 : 3, cw = (w - g * (n - 1)) / n;
    for (let i = 0; i < n; i++) {
      const f = fill(i);
      C.box(ctx, x + i * (cw + g), y, cw, ch, { fill: f || '#fff', stroke: f || U.grid, r: 2 });
    }
  };
  const note = (ctx, s, x, y, col = U.muted, align = 'left', size = 12) => C.text(ctx, s, x, y, { size, weight: 700, color: col, align, base: 'middle' });
  const v4 = (id, height, T, draw) => vary(id, 4, { height, still: T, frame: (ctx, w, h, time) => draw(ctx, w, h, play(time, T, T)) });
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
  // Three copies of shard 0 as small boxes; lit(i) outlines the ones taking part.
  const copies3 = (ctx, w, y, lit, names = [['P0', 'node-1'], ['R0', 'node-2'], ['R0', 'node-3']]) => {
    const bw = Math.min(96, (w - 16) / 3);
    names.forEach(([t, s], i) => {
      const x = i * (bw + 8), on = lit(i);
      C.box(ctx, x, y, bw, 38, { stroke: on ? U.blue : U.grid, fill: on ? '#e7f5ff' : '#fff', r: 6 });
      C.text(ctx, t, x + bw / 2, y + 13, { size: 12, weight: 700, color: on ? DB : U.strong, align: 'center', base: 'middle' });
      C.text(ctx, s, x + bw / 2, y + 28, { size: 11, color: U.muted, align: 'center', base: 'middle' });
    });
  };

  // =============== 조정 노드 ===============
  termFig('coord', {
    title: 'node-1 조정 노드', T: 4.6,
    rows: [
      { at: 0, text: '> POST _bulk  문서 6건', col: DB },
      { at: 0.5, end: 1.3, run: '  hash(_id) % 3', text: '  hash(_id) % 3', col: INK },
      { at: 1.4, text: '  샤드 0 → node-2   2건', col: DB, hi: DB },
      { at: 1.9, text: '  샤드 1, 2         4건', col: U.muted },
      { at: 2.4, end: 3.3, run: '  node-2 응답 대기', text: '  node-2  샤드 0 완료', col: DP },
      { at: 3.5, text: '< 200 {"errors": false}', col: DP },
    ],
  });
  graphFig('coord', {
    height: 210,
    nodes: { cl: [0, 0.5, '클라이언트'], n1: [0.56, 0.5, 'node-1', '조정 노드'], n2: [1, 0.08, 'node-2', 'P0'], n3: [1, 0.92, '샤드 1, 2', null, true] },
    items: [['e', 'cl', 'n1', '_bulk'], ['n', 'n1', 'hash(_id) % 3', U.blue, 'down'], ['e', 'n1', 'n2', '샤드 0: 2건'], ['e', 'n1', 'n3', '4건', U.now],
      ['e', 'n2', 'n1', '완료', U.purple, true], ['e', 'n1', 'cl', '응답', U.purple, true]],
  });
  v4('coord', 124, 4, (ctx, w, h, p) => {
    const SH = [0, 1, 2, 0, 1, 2], n = Math.min(6, Math.floor(p / 0.5)), got = SH.slice(0, n).filter((s) => s === 0).length;
    big(ctx, 'node-2로 가는 문서', `${got}건`, 0, 12, DB);
    note(ctx, `bulk ${n}/6건`, w, 12, U.muted, 'right');
    cellsBar(ctx, 0, 84, w, 6, (i) => (i < n ? (SH[i] === 0 ? U.blue : '#dee2e6') : null), 22);
    if (n >= 6) note(ctx, '샤드 1, 2', w, 116, U.muted, 'right', 11);
  });

  // =============== 샤드 라우팅 ===============
  const HASH = [24, 13, 38, 51, 16, 29, 42, 7, 20, 33, 46, 59];
  [3, 4, 6].forEach((n, i) => {
    const id = `routing#${i + 1}`, moveOf = (hv) => (i === 1 ? hv % 3 !== hv % 4 : i === 2 ? hv % 6 % 3 !== hv % 3 : false);
    const ST = 0.35, T = 12 * ST + 0.5, done = (p) => HASH.filter((_, j) => p >= j * ST + ST).length;
    const head = i === 0 ? ' hash  % 3  샤드' : ` hash  % 3  % ${n}`;
    termFig(id, {
      title: i === 2 ? 'split 3 → 6' : `프라이머리 ${n}개`, T, lh: 16,
      rows: [{ at: 0, text: head, col: U.muted },
        ...HASH.map((hv, j) => {
          const mv = i === 1 && moveOf(hv);
          return { at: j * ST, text: `${String(hv).padStart(5)}  ${String(hv % 3).padStart(3)}  ${String(hv % n).padStart(3)}`, col: mv ? DO : INK, hi: mv ? U.orange : null, right: mv ? '이동' : '' };
        })],
      extra: (ctx, w, h, p) => {
        const k = done(p), mv = HASH.slice(0, k).filter(moveOf).length;
        counter(ctx, w - 8, 12, i ? `이동 ${mv}/12` : `${k}/12건`, i === 1 ? RED : INK);
      },
    });
    vary(id, 3, {
      height: 252, still: T,
      frame: (ctx, w, h, time) => {
        const p = play(time, T, T), top = 30, rh = (h - top - 4) / 12, sw = Math.min(124, w * 0.36), sx = w - sw;
        const order = [[0, 1, 2], [0, 1, 2, 3], [0, 3, 1, 4, 2, 5]][i], sh = (h - top - 4 - (n - 1) * 6) / n, SY = (s) => top + order.indexOf(s) * (sh + 6);
        C.text(ctx, 'hash(_id)', 0, 12, { size: 11, weight: 700, color: U.strong, base: 'middle' });
        C.text(ctx, `shard = hash % ${n}`, sx, 12, { size: 11, weight: 700, color: U.strong, base: 'middle' });
        order.forEach((s) => {
          C.box(ctx, sx, SY(s), sw, sh, { fill: U.plot, r: 6 });
          C.text(ctx, `샤드 ${s}`, sx + 8, SY(s) + sh / 2, { size: 12, weight: 700, color: U.strong, base: 'middle' });
          if (i === 2) C.text(ctx, `원래 ${s % 3}`, sx + sw - 8, SY(s) + sh / 2, { size: 11, color: U.muted, align: 'right', base: 'middle' });
        });
        const cnt = {}, tot = {};
        HASH.forEach((hv) => { tot[hv % n] = (tot[hv % n] || 0) + 1; });
        let mv = 0;
        HASH.forEach((hv, j) => {
          const y = top + rh * (j + 0.5), s = hv % n, slot = (cnt[s] = (cnt[s] || 0) + 1), k = clip(p, j * ST, j * ST + ST * 0.9), m = moveOf(hv);
          const col = m ? U.orange : U.blue;
          C.box(ctx, 0, y - 8, 32, 16, { fill: k > 0 ? (m ? '#fff4e6' : '#e7f5ff') : '#fff', stroke: k > 0 ? col : U.grid, r: 4 });
          C.text(ctx, String(hv), 16, y + 0.5, { size: 11, weight: 700, color: k > 0 ? TXT[col] : U.muted, align: 'center', base: 'middle' });
          if (k <= 0) return;
          if (k >= 1 && m) mv++;
          C.arrow(ctx, [[34, y], [sx - 3, SY(s) + (sh * slot) / (tot[s] + 1)]], k, col, { width: 1.3, dash: m ? [4, 3] : null });
        });
        if (i) counter(ctx, sx - 8, 12, `이동 ${mv}/12`, i === 1 ? RED : INK);
      },
    });
    v4(id, i ? 150 : 118, T, (ctx, w, h, p) => {
      const k = done(p), mv = HASH.slice(0, k).filter(moveOf).length;
      if (!i) {
        const c = [0, 1, 2].map((s) => HASH.slice(0, k).filter((hv) => hv % 3 === s).length);
        big(ctx, 'shard = hash(_id) % 3', c.join(' / '), 0, 12, DB);
        note(ctx, '샤드 0 / 1 / 2 문서 수', 0, 98, U.muted, 'left', 11);
        note(ctx, `${k}/12건`, w, 12, U.muted, 'right');
        return;
      }
      C.pill(ctx, 0, 0, i === 1 ? '% 3 → % 4' : 'split: % 3 → % 6');
      gauge(ctx, w / 2, 112, 72, mv / 12, i === 1 ? RED : U.blue, `${mv}/12`, '다른 샤드로 이동');
      note(ctx, `확인 ${k}/12`, w, 12, U.muted, 'right', 11);
    });
  });

  // =============== write 큐 ===============
  // Values from v1's simulation: 4 threads, 0.5 s a request, 60 bulk items, one API write at 3 s.
  const QDATA = [
    { size: 40, wait: 1.7, peak: 22, rows: [[1, 4, 5, 0], [2, 4, 10, 0], [3, 4, 15, 0], [4, 4, 20, 0], [4.5, 4, 22, 0], [5, 4, 21, 0], [6, 4, 13, 0], [7, 4, 5, 0], [8, 1, 0, 0]] },
    { size: 6, wait: 0.5, peak: 6, rows: [[1, 4, 5, 0], [1.5, 4, 6, 1], [2.5, 4, 6, 2], [3.5, 4, 6, 3], [4.5, 4, 6, 4], [5.5, 4, 6, 5], [6, 4, 4, 5], [7, 4, 5, 5], [8, 1, 0, 5]] },
  ];
  QDATA.forEach((Q, m) => {
    const id = `queue#${m + 1}`, ST = 0.45, T = Q.rows.length * ST + 1.4;
    termFig(id, {
      title: 'GET _cat/thread_pool/write', T, lh: 18,
      rows: [
        { at: 0, text: `queue_size: ${Q.size}`, col: INK },
        { at: 0, text: 'time  active  queue  rejected', col: U.muted },
        ...Q.rows.map(([t, a, q, r], j) => ({
          at: j * ST, text: `${t.toFixed(1).padStart(4)}s  ${String(a).padStart(6)}  ${String(q).padStart(5)}  ${String(r).padStart(8)}`,
          col: q > 12 ? DO : INK, hi: q > 12 ? U.orange : j && r > Q.rows[j - 1][3] ? RED : null,
        })),
        { at: Q.rows.length * ST + 0.2, text: `API 쓰기 대기 ${Q.wait.toFixed(1)}초`, col: m ? INK : DR, hi: m ? null : RED },
        { at: Q.rows.length * ST + 0.6, text: '완료 8.0초', col: INK },
      ],
    });
    seqFig(id, ['bulk', 'API', 'data 노드'], m ? [
      ['m', 0, 2, '_bulk'], ['m', 2, 0, '429 5번', RED, true], ['w', 0, '백오프', 40], ['m', 0, 2, '재시도'],
      ['m', 1, 2, 'PUT 3.0초', U.purple], ['a', 2, '큐 6건 이하'], ['w', 2, '대기 0.5초', 22],
      ['m', 2, 1, '응답', U.purple, true], ['m', 2, 0, '완료 8.0초', U.purple, true],
    ] : [
      ['m', 0, 2, '_bulk 60건'], ['a', 2, '큐 22건', U.orange], ['m', 1, 2, 'PUT 3.0초', U.purple], ['w', 2, '대기 1.7초', 66],
      ['m', 2, 1, '응답', U.purple, true], ['m', 2, 0, '완료 8.0초', U.purple, true],
    ]);
    v4(id, 128, 4, (ctx, w, h, p) => {
      const wt = Q.wait * clip(p, 1.6, 3.2), q = Math.round(Q.peak * clip(p, 0, 1.6));
      big(ctx, 'API 쓰기 대기', `${wt.toFixed(1)}초`, 0, 12, m ? U.strong : DR);
      note(ctx, '완료 8.0초', w, 12, U.muted, 'right');
      note(ctx, `write 큐 최대 ${q}건`, 0, 90, q > 12 ? DO : U.strong, 'left', 12);
      note(ctx, `queue_size ${Q.size}`, w, 90, U.muted, 'right', 11);
      cellsBar(ctx, 0, 102, w, 40, (c) => (c >= Q.size ? U.cell : c < q ? '#ffc078' : null));
    });
  });

  // =============== 프라이머리와 레플리카 (write) ===============
  const WRITE_T = [
    { title: '조정 노드', rows: [
      { at: 0, text: '> PUT products/_doc/7', col: DB },
      { at: 0.6, end: 1.4, run: 'hash(_id) % 3', text: 'hash(_id) % 3 = 0', col: INK },
      { at: 1.6, text: '→ node-1 P0  샤드 0 쓰기', col: DB, hi: DB }] },
    { title: 'node-1 P0', rows: [
      { at: 0, text: '< 샤드 0 쓰기', col: INK },
      { at: 0.5, end: 1.5, run: 'index', text: 'index  _seq_no: 101', col: DB, hi: DB }] },
    { title: 'node-1 P0', rows: [
      { at: 0, text: 'in-sync: node-1, 2, 3', col: U.muted },
      { at: 0.7, text: '→ node-2 R0  작업 101', col: DB },
      { at: 1.2, text: '→ node-3 R0  작업 101', col: DB }] },
    { title: 'node-1 P0', rows: [
      { at: 0, end: 0.8, run: '응답 대기', text: '< node-2  local_checkpoint 101', col: DP },
      { at: 0.9, end: 1.6, run: '응답 대기', text: '< node-3  local_checkpoint 101', col: DP }] },
    { title: 'PUT products/_doc/7', rows: [
      { at: 0, text: 'global_checkpoint 101', col: DB, hi: DB },
      { at: 0.8, text: '< 201 Created', col: DP },
      { at: 1.1, text: '{ "_seq_no": 101,', col: INK },
      { at: 1.3, text: '  "_shards": { "total": 3,', col: INK },
      { at: 1.5, text: '    "successful": 3 } }', col: INK }] },
  ];
  const WG = { cl: [0, 0.04, '클라이언트'], co: [0, 0.5, '조정 노드'], p0: [0.58, 0.5, 'P0', 'node-1'], r1: [1, 0.04, 'R0', 'node-2'], r2: [1, 0.96, 'R0', 'node-3'] };
  const WRITE_G = [
    [['e', 'cl', 'co', 'PUT 문서'], ['n', 'co', 'hash % 3 = 0', U.blue, 'down'], ['e', 'co', 'p0', '샤드 0 쓰기']],
    [['e', 'co', 'p0', '샤드 0 쓰기', U.now], ['n', 'p0', '색인, 순번 101', U.blue, 'down']],
    [['e', 'p0', 'r1', '작업 101'], ['e', 'p0', 'r2', '작업 101']],
    [['e', 'r1', 'p0', 'LCP 101', U.purple, true], ['e', 'r2', 'p0', 'LCP 101', U.purple, true]],
    [['n', 'p0', 'GCP 101', U.blue, 'down'], ['e', 'p0', 'co', '완료', U.purple, true], ['e', 'co', 'cl', '쓰기 성공', U.purple, true]],
  ];
  const WRITE_4 = [
    [128, 2.5, (ctx, w, h, p) => {
      big(ctx, 'hash(_id) % 3', p >= 1 ? '샤드 0' : '샤드 ?', 0, 12, p >= 1 ? DB : U.muted);
      note(ctx, p >= 1.6 ? '→ P0, node-1' : '', 0, 104, U.muted, 'left', 12);
    }],
    [128, 2.5, (ctx, w, h, p) => {
      big(ctx, 'P0 순번', p >= 1.2 ? '101' : '100', 0, 12, p >= 1.2 ? DB : U.muted);
      note(ctx, p >= 1.2 ? '색인 끝' : '색인 중', 0, 104, U.muted, 'left', 12);
    }],
    [132, 2.6, (ctx, w, h, p) => {
      const n = (p >= 0.8) + (p >= 1.4);
      big(ctx, '작업 101 전송', `${n}/2`, 0, 12, n === 2 ? DB : U.strong);
      copies3(ctx, w, 90, (j) => j === 0 || j <= n);
    }],
    [132, 2.6, (ctx, w, h, p) => {
      const n = (p >= 0.9) + (p >= 1.6);
      big(ctx, 'LCP 101 응답', `${n}/2`, 0, 12, n === 2 ? DP : U.strong);
      copies3(ctx, w, 90, (j) => j > 0 && j <= n);
    }],
    [132, 2.6, (ctx, w, h, p) => {
      big(ctx, '글로벌 체크포인트', `GCP ${p >= 0.8 ? 101 : 100}`, 0, 12, p >= 0.8 ? DB : U.muted);
      if (p >= 1.6) note(ctx, '쓰기 성공', w, 46, DP, 'right', 13);
      copies3(ctx, w, 90, () => p >= 0.8);
    }],
  ];
  const WP = WRITE_T.map((d, i) => grab(() => {
    termFig('w', { title: d.title, rows: d.rows, T: d.rows.at(-1).at + 1.2 });
    v4('w', ...WRITE_4[i]);
  }));
  chain('write', 2, WP.map((g) => g[2]));
  chain('write', 3, WRITE_G.map((items) => grab(() => graphFig('w', { height: 236, nodes: WG, items }))[3]));
  chain('write', 4, WP.map((g) => g[4]));

  // =============== refresh와 세그먼트 ===============
  const RP2 = grab(() => termFig('r', {
    title: 'products', T: 3.4,
    rows: [
      { at: 0, text: '> PUT products/_doc/7', col: DB },
      { at: 0.5, text: '< 201 Created', col: DP },
      { at: 1.2, text: '> GET products/_search?q=_id:7', col: DB },
      { at: 1.7, end: 2.4, run: '  검색', text: '< "hits": { "total": 0 }', col: DR, hi: RED },
    ],
  }))[2];
  const RP2b = grab(() => termFig('r', {
    title: '샤드 0 index/', T: 3.4,
    rows: [
      { at: 0, text: '$ ls', col: DB },
      { at: 0.3, text: '_0.cfs  _1.cfs  _2.cfs', col: INK },
      { at: 0.9, end: 1.9, run: 'refresh 1s', text: 'refresh 1s', col: DB },
      { at: 2.0, text: '$ ls', col: DB },
      { at: 2.2, text: '_0.cfs  _1.cfs  _2.cfs  _3.cfs', col: DB, hi: DB, right: '문서 7' },
    ],
  }))[2];
  const RP2c = grab(() => termFig('r', {
    title: 'products', T: 2.8,
    rows: [
      { at: 0, text: '> GET products/_search?q=_id:7', col: DB },
      { at: 0.4, end: 1.1, run: '  검색', text: '< "hits": { "total": 1,', col: DP, hi: U.purple },
      { at: 1.3, text: '    "hits": [{ "_id": "7" }] }', col: INK },
    ],
  }))[2];
  chain('refresh', 2, [RP2, RP2b, RP2c]);
  const RCOLS = ['클라이언트', '버퍼', '트랜스로그', '세그먼트'];
  seqFig('refresh', RCOLS, [
    ['m', 0, 1, '문서 7'], ['m', 0, 2, '문서 7'], ['m', 2, 0, '응답', U.purple, true], ['m', 0, 3, '검색', U.purple], ['m', 3, 0, '결과 0건', RED, true],
    ['a', 1, '문서 7'], ['m', 1, 3, 'refresh 1s'], ['a', 3, '_3 생성'],
    ['m', 0, 3, '검색 문서 7', U.purple], ['a', 3, '_3에서 찾음'], ['m', 3, 0, '결과 1건', U.purple, true],
  ]);
  chain('refresh', 4, [grab(() => v4('r', 112, 2.6, (ctx, w, h, p) => {
    note(ctx, p >= 0.6 ? 'PUT 응답 받음' : 'PUT', w, 12, U.muted, 'right');
    big(ctx, '검색 결과', p >= 1.6 ? '0건' : '-', 0, 12, DR);
  }))[4], grab(() => v4('r', 128, 2.6, (ctx, w, h, p) => {
    const k = clip(p, 0.2, 1.6), n = k >= 1 ? 4 : 3;
    big(ctx, '세그먼트', `${n}개`, 0, 12, n === 4 ? DB : U.strong);
    note(ctx, 'refresh_interval 1s', w, 12, U.muted, 'right');
    cellsBar(ctx, 0, 92, w, 4, (j) => (j < 3 ? '#cbd5e1' : k >= 1 ? U.blue : null), 22);
    if (k > 0 && k < 1) { ctx.fillStyle = '#a5d8ff'; const cw = (w - 9) / 4; ctx.fillRect(3 * (cw + 3) + 1, 93, (cw - 2) * k, 20); }
  }))[4], grab(() => v4('r', 112, 2.4, (ctx, w, h, p) => {
    note(ctx, '세그먼트 _3', w, 12, U.muted, 'right');
    big(ctx, '같은 검색 결과', p >= 1 ? '1건' : '-', 0, 12, DB);
  }))[4]]);

  // =============== 검색: 적응형 복제본 선택 ===============
  const TO = [1, 1, 0, 1, 1, 1];
  termFig('copies', {
    title: '조정 노드  샤드 0 검색', T: 5, lh: 18,
    rows: [
      { at: 0, text: 'node    copy  search queue', col: U.muted },
      { at: 0, text: 'node-1  P0    5', col: DO, hi: U.orange },
      { at: 0, text: 'node-3  R0    1', col: INK },
      ...TO.map((t, j) => ({ at: 0.6 + j * 0.5, text: `검색 ${j + 1} → ${t ? 'node-3 R0' : 'node-1 P0'}`, col: t ? DB : U.muted })),
      { at: 4, text: 'node-1 1건  node-3 5건', col: DB, hi: DB },
    ],
  });
  seqFig('copies', ['조정 노드', 'node-1 P0', 'node-3 R0'], [
    ['n', 1, '큐 5건', U.orange], ...TO.map((t, j) => ['m', 0, t ? 2 : 1, `검색 ${j + 1}`, t ? U.blue : U.now]),
  ], 0.6);
  v4('copies', 130, 4, (ctx, w, h, p) => {
    const n = Math.min(6, Math.floor(p / 0.55)), r = TO.slice(0, n).filter(Boolean).length;
    big(ctx, 'node-3 R0로 간 검색', `${r}/6건`, 0, 12, DB);
    note(ctx, 'search 큐 5 vs 1', w, 12, U.muted, 'right', 11);
    cellsBar(ctx, 0, 90, w, 6, (j) => (j < n ? (TO[j] ? U.blue : '#ced4da') : null), 22);
    if (n >= 3) note(ctx, 'node-1', ((w + 15) / 6) * 2.5 - 3, 122, U.muted, 'center', 11);
  });

  termFig('copies-fail', {
    title: 'GET _cat/shards/products', T: 4.2, lh: 18,
    rows: [
      { at: 0, text: '[master] node-left node-1', col: DR, hi: RED },
      { at: 0.6, text: 'in-sync: node-1 제외', col: INK },
      { at: 1.2, text: 'shard prirep state   node', col: U.muted },
      { at: 1.3, end: 2.0, run: '0     r      STARTED node-3', text: '0     p      STARTED node-3', col: DB, hi: DB, right: '승격' },
      { at: 2.3, end: 3.4, run: '0     r      INITIALIZING node-2', text: '0     r      STARTED node-2', col: INK, right: '새 R0' },
    ],
  });
  graphFig('copies-fail', {
    height: 214,
    nodes: { ma: [0, 0.5, '마스터'], n1: [0.5, 0.08, 'node-1', 'P0'], n3: [0.5, 0.92, 'node-3', 'R0'], n2: [1, 0.5, 'node-2', 'P1'] },
    items: [['x', 'n1', '꺼짐'], ['n', 'ma', 'in-sync: node-1 제외', INK], ['e', 'ma', 'n3', 'R0를 P0로 승격'], ['c', 'n3', 'P0'],
      ['e', 'ma', 'n2', 'R0 만들기'], ['e', 'n3', 'n2', '세그먼트 복사'], ['c', 'n2', 'P1, R0']],
  });
  v4('copies-fail', 140, 4.2, (ctx, w, h, p) => {
    const n = p < 0.8 ? 2 : p < 3.2 ? 1 : 2;
    big(ctx, '샤드 0 복사본', `${n}개`, 0, 12, n === 1 ? DR : U.strong);
    const bw = Math.min(96, (w - 16) / 3), y = 94;
    [['node-1', p >= 0.8 ? '꺼짐' : 'P0', p >= 0.8], ['node-3', p >= 1.8 ? 'P0' : 'R0'], ['node-2', p >= 3.2 ? 'R0' : p >= 2.4 ? '복사 중' : '-']].forEach(([t, s, bad], i) => {
      const x = i * (bw + 8);
      C.box(ctx, x, y, bw, 38, { fill: bad ? '#fff5f5' : '#fff', stroke: bad ? RED : U.grid, dash: s === '복사 중' ? [3, 3] : null, r: 6 });
      if (bad) { ctx.fillStyle = C.hatch(ctx, '#ffc9c9'); ctx.fillRect(x + 1, y + 1, bw - 2, 36); }
      C.text(ctx, t, x + bw / 2, y + 13, { size: 12, weight: 700, color: bad ? DR : U.strong, align: 'center', base: 'middle' });
      C.text(ctx, s, x + bw / 2, y + 28, { size: 11, weight: bad ? 700 : 400, color: bad ? DR : U.muted, align: 'center', base: 'middle' });
    });
  });

  // =============== 마스터와 GC 멈춤 ===============
  const heapAt = (sec, top) => Math.round(38 + (top - 38) * hwa.smooth(sec / 10));
  [false, true].forEach((ded, i) => {
    const id = `master#${i + 1}`, T = 6, secOf = (p) => Math.min(50, (p / 5) * 50);
    const logs = ded
      ? [{ at: 1.2, text: '10s  leader check 응답', col: INK }, { at: 2.6, text: '30s  leader check 응답', col: INK }, { at: 4.4, text: '50s  leader check 실패 0', col: INK, hi: INK }]
      : [{ at: 1.2, text: '12s  GC 멈춤', col: DR }, { at: 2.2, text: '22s  leader check 실패 1/3', col: DR }, { at: 3.2, text: '32s  leader check 실패 2/3', col: DR },
        { at: 4.2, text: '42s  leader check 실패 3/3', col: DR }, { at: 4.3, text: '42s  재선출', col: DR, hi: RED }];
    fast(id, 2, {
      height: ded ? 172 : 196, still: T,
      frame: (ctx, w, h, time) => {
        const p = play(time, T, T), sec = secOf(p);
        term(ctx, 0, 0, w, h - 2, 'GET _cat/nodes');
        counter(ctx, w - 8, 12, `${Math.floor(sec)}초`, INK);
        const x = 14, row = (s, y, col) => mtext(ctx, s, x, y, col, { weight: 700 });
        mtext(ctx, 'name    heap  master', x, 41, U.muted);
        if (ded) {
          const d = heapAt(sec, 82);
          row(`m-1     ${String(heapAt(sec, 38)).padStart(3)}%  *`, 60, INK);
          row(`data-1  ${String(d).padStart(3)}%  -`, 79, d > 70 ? DO : INK);
        } else {
          const hp = heapAt(sec, 96);
          row(`node-1  ${String(hp).padStart(3)}%  ${sec >= 42 ? '-' : '*'}`, 60, hp >= 90 ? DR : INK);
        }
        logRows(ctx, x, ded ? 92 : 74, w - 28, p, logs, 19);
      },
    });
  });
  seqFig('master#1', ['node-2', 'node-1 마스터', 'node-3'], [
    ['x', 1, 'GC 멈춤'], ['m', 0, 1, 'leader check'], ['n', 0.5, '실패 1/3', RED], ['m', 0, 1, 'leader check'], ['n', 0.5, '실패 2/3', RED],
    ['m', 0, 1, 'leader check'], ['n', 0.5, '실패 3/3', RED], ['m', 0, 2, '선거'], ['m', 2, 0, '투표', U.purple, true], ['a', 0, '재선출', RED],
  ], 0.6);
  seqFig('master#2', ['data 노드', '마스터'], [
    ['a', 0, '힙 82%', U.orange], ['m', 0, 1, 'leader check'], ['m', 1, 0, '응답', U.purple, true], ['m', 0, 1, 'leader check'], ['m', 1, 0, '응답', U.purple, true],
    ['m', 0, 1, 'leader check'], ['m', 1, 0, '응답', U.purple, true], ['a', 1, '힙 38%'],
  ], 0.6);
  [false, true].forEach((ded, i) => v4(`master#${i + 1}`, 142, 5, (ctx, w, h, p) => {
    const sec = Math.min(50, (p / 4.4) * 50), hp = heapAt(sec, ded ? 38 : 96), r = Math.min(68, w * 0.2), cx = r + 10;
    gauge(ctx, cx, 112, r, hp / 100, hp >= 90 ? RED : U.blue, `${hp}%`, ded ? '마스터 힙' : '선출 마스터 힙');
    const fails = ded ? 0 : [22, 32, 42].filter((s) => sec >= s).length, tx = cx + r + 26;
    note(ctx, 'leader check 실패', tx, 40, U.muted, 'left', 12);
    C.text(ctx, `${fails}/3`, tx, 72, { size: 30, weight: 700, color: fails ? DR : U.strong, base: 'middle' });
    if (ded) note(ctx, `data 노드 ${heapAt(sec, 82)}%`, tx, 108, U.muted, 'left', 12);
    else if (sec >= 42) note(ctx, '재선출', tx, 108, DR, 'left', 13);
  }));

  // =============== 역할 분리 ===============
  termFig('roles', {
    title: 'GET _cat/nodes?v&h=name,node.role,master', T: 4.4, lh: 18,
    rows: [
      { at: 0, text: 'name    node.role  master', col: U.muted },
      { at: 0.3, text: 'coord   -          -', col: INK, right: 'roles: [ ]' },
      { at: 0.6, text: 'node-2  d          -', col: INK },
      { at: 0.9, text: 'node-3  d          -', col: INK },
      { at: 1.2, text: 'm-1     m          *', col: INK },
      { at: 1.4, text: 'm-2     m          -', col: INK },
      { at: 1.6, text: 'm-3     m          -', col: INK },
      { at: 2.3, text: '색인  coord → node-2 → node-3', col: DB },
      { at: 2.9, text: '검색  coord → node-3', col: DP },
      { at: 3.5, text: 'm-1, m-2, m-3  요청 0건', col: INK, hi: INK },
    ],
  });
  seqFig('roles', ['클라이언트', '조정 전용', 'node-2', 'node-3', '마스터'], [
    ['m', 0, 1, '색인'], ['m', 1, 2, '쓰기'], ['m', 2, 3, 'R0 복제'], ['m', 0, 1, '검색', U.purple], ['m', 1, 3, 'R0 검색', U.purple], ['n', 4, '경로 밖', U.muted],
  ]);
  v4('roles', 132, 4.4, (ctx, w, h, p) => {
    const n = Math.min(12, Math.floor(p / 0.3));
    big(ctx, '마스터 후보 3대가 받은 요청', '0건', 0, 12, U.strong);
    note(ctx, `조정 노드, data 노드  요청 ${n}건`, 0, 96, U.muted, 'left', 11);
    cellsBar(ctx, 0, 108, w, 12, (j) => (j < n ? (j % 2 ? U.purple : U.blue) : null), 14);
  });

  // =============== refresh 주기 ===============
  const B36 = (k) => `_${k.toString(36)}.cfs`;
  [1, 30].forEach((iv, i) => {
    const id = `interval#${i + 1}`, T = 6.4, secOf = (p) => Math.min(30, (p / 6) * 30);
    fast(id, 2, {
      height: 214, still: T,
      frame: (ctx, w, h, time) => {
        const p = play(time, T, T), sec = secOf(p), made = i ? (sec >= 30 ? 1 : 0) : Math.floor(sec), lag = i ? Math.floor(sec) : Math.min(1, Math.floor(sec));
        term(ctx, 0, 0, w, h - 2, `refresh_interval: ${iv}s`);
        counter(ctx, w - 8, 12, `${Math.floor(sec)}초`, INK);
        mtext(ctx, '$ ls index/', 14, 41, DB, { weight: 700 });
        const per = 5;
        for (let r = 0; r < 6; r++) {
          const names = [];
          for (let c = 0; c < per; c++) { const k = r * per + c; if (k < made) names.push(B36(k).padEnd(7)); }
          if (names.length) mtext(ctx, names.join(' '), 14, 60 + r * 17, INK, { size: 11 });
        }
        if (i && !made) mtext(ctx, `버퍼에 쌓는 중${dots(p)}`, 14, 60, U.muted, { size: 11 });
        mtext(ctx, `세그먼트 ${made}개`, 14, 170, i ? INK : DO, { weight: 700 });
        mtext(ctx, `검색 지연 최대 ${lag}초`, 14, 189, i ? DO : INK, { weight: 700 });
      },
    });
    vary(id, 3, {
      height: 270, still: T,
      frame: (ctx, w, h, time) => {
        const p = play(time, T, T), sec = secOf(p), X = (c) => (w / 3) * (c + 0.5), bw = Math.min(w / 3 - 6, 130);
        const Y = (s) => 44 + (s / 30) * (h - 70);
        ['쓰기', '버퍼', '세그먼트'].forEach((s, c) => {
          C.line(ctx, [[X(c), 30], [X(c), h - 20]], '#dee2e6', 1);
          C.box(ctx, X(c) - bw / 2, 0, bw, 30, { r: 7 });
          C.text(ctx, s, X(c), 15.5, { size: 12, weight: 700, color: U.strong, align: 'center', base: 'middle' });
        });
        C.text(ctx, '0초', X(0) - 10, Y(0), { size: 11, align: 'right', base: 'middle' });
        C.text(ctx, '30초', X(0) - 10, Y(30), { size: 11, align: 'right', base: 'middle' });
        for (let s = 0; s <= 28; s += 2) if (sec >= s) C.arrow(ctx, [[X(0) + 6, Y(s) + 2], [X(1) - 6, Y(s) + 2]], 1, '#a5d8ff', { width: 1 });
        const refs = i ? [30] : [...Array(30).keys()].map((k) => k + 1);
        let made = 0;
        refs.forEach((s) => { if (sec >= s) { made++; C.arrow(ctx, [[X(1) + 6, Y(s)], [X(2) - 6, Y(s)]], 1, U.blue, { width: i ? 1.8 : 1 }); } });
        if (made) lab(ctx, w, `refresh ${iv}s`, (X(1) + X(2)) / 2, Y(refs[0]) - 9, { color: DB });
        lab(ctx, w, `세그먼트 ${made}개`, X(2), h - 8, { size: 12, color: i ? U.strong : DO });
        // 30s interval: new documents wait in the buffer, unseen by search, until the one refresh.
        if (i && sec > 0.5) { ctx.fillStyle = C.hatch(ctx, U.orange); ctx.fillRect(X(1) - 4, Y(0), 8, Y(sec) - Y(0)); lab(ctx, w, '검색 대기', X(1) - 10, Y(sec / 2), { color: DO, align: 'right' }); }
      },
    });
    v4(id, 136, T, (ctx, w, h, p) => {
      const sec = secOf(p), made = i ? (sec >= 30 ? 1 : 0) : Math.floor(sec), lag = i ? sec : Math.min(1, sec);
      big(ctx, '30초 동안 세그먼트', `${made}개`, 0, 12, i ? U.strong : DO);
      note(ctx, `${Math.floor(sec)}초`, w, 12, U.muted, 'right');
      note(ctx, '검색 지연 최대', 0, 94, U.muted, 'left', 12);
      note(ctx, `${Math.floor(lag)}초`, w, 94, i ? DO : U.strong, 'right', 13);
      C.box(ctx, 0, 106, w, 16, { fill: U.cell, stroke: U.cell, r: 4 });
      if (lag > 0) C.box(ctx, 0, 106, Math.max(8, (w * lag) / 30), 16, { fill: i ? '#ffc078' : '#a5d8ff', stroke: i ? '#ffc078' : '#a5d8ff', r: 4 });
    });
  });

  // =============== 데이터 노드 추가 ===============
  const SP1 = grab(() => termFig('s', {
    title: 'master', T: 3.6,
    rows: [
      { at: 0, text: '[master] node-join node-4', col: DB },
      { at: 0.6, end: 1.8, run: '균형 재계산', text: '균형 재계산 끝', col: INK },
      { at: 2.0, text: 'R0  node-3 → node-4', col: DB, hi: DB },
    ],
  }))[2];
  const SP2 = grab(() => termFig('s', {
    title: 'GET _cat/recovery?active_only', T: 4.2, lh: 18,
    rows: [
      { at: 0, text: 'shard source  target  bytes', col: U.muted },
      { at: 0, text: (p) => `0     node-2  node-4  ${String(Math.round(100 * clip(p, 0.2, 3.4))).padStart(3)}%`, col: DO, right: '40MB/s' },
      { at: 1.0, text: '검색 샤드 0 → node-3 R0', col: DP },
      { at: 1.8, text: '검색 샤드 0 → node-3 R0', col: DP },
      { at: 2.6, text: '검색 샤드 0 → node-3 R0', col: DP },
    ],
  }))[2];
  const SP3 = grab(() => termFig('s', {
    title: 'GET _cat/shards/products', T: 3.8, lh: 18,
    rows: [
      { at: 0, text: '[master] 복구 끝  R0 = node-4', col: INK },
      { at: 0.6, text: 'shard prirep state   node', col: U.muted },
      { at: 0.8, text: '0     p      STARTED node-2', col: INK },
      { at: 1.0, text: '0     r      STARTED node-4', col: DB, hi: DB },
      { at: 1.8, text: '검색 샤드 0 → node-4 R0', col: DP },
      { at: 2.4, text: '[node-3] R0 삭제', col: DR },
    ],
  }))[2];
  const SG = { co: [0, 0.5, '조정 노드'], ma: [0.5, 0.06, '마스터'], n2: [0.5, 0.94, 'node-2', 'P0'], n3: [1, 0.5, 'node-3', 'R0'], n4: [1, 0.94, 'node-4', '새 노드'] };
  chain('scaleout', 2, [SP1, SP2, SP3]);
  chain('scaleout', 3, [
    [['e', 'n4', 'ma', '클러스터 합류'], ['n', 'ma', '균형 재계산'], ['e', 'ma', 'n4', 'R0 → node-4']],
    [['e', 'n2', 'n4', '40MB/s', U.orange], ['e', 'co', 'n3', '샤드 0 검색'], ['e', 'n3', 'co', '결과', U.purple, true]],
    [['e', 'n4', 'ma', '복구 끝'], ['e', 'ma', 'co', 'R0 = node-4'], ['c', 'n4', 'R0'], ['e', 'co', 'n4', '샤드 0 검색'], ['x', 'n3', '삭제']],
  ].map((items) => grab(() => graphFig('s', { height: 230, nodes: SG, items }))[3]));
  chain('scaleout', 4, [grab(() => v4('s', 112, 3, (ctx, w, h, p) => {
    big(ctx, 'data 노드', p >= 0.6 ? '4대' : '3대', 0, 12, p >= 0.6 ? DB : U.strong);
    if (p >= 1.8) note(ctx, 'R0 → node-4', w, 46, DB, 'right', 13);
  }))[4], grab(() => v4('s', 140, 4, (ctx, w, h, p) => {
    const k = clip(p, 0.2, 3.4), r = Math.min(68, w * 0.2), cx = r + 10;
    gauge(ctx, cx, 110, r, k, U.orange, `${Math.round(k * 100)}%`, '피어 복구');
    const tx = cx + r + 26;
    note(ctx, 'P0 → node-4', tx, 40, U.muted, 'left', 12);
    C.text(ctx, '40MB/s', tx, 70, { size: 24, weight: 700, color: DO, base: 'middle' });
    note(ctx, '검색: node-3 R0', tx, 104, DP, 'left', 12);
  }))[4], grab(() => v4('s', 112, 3, (ctx, w, h, p) => {
    big(ctx, '샤드 0 검색 대상', p >= 1 ? 'node-4' : 'node-3', 0, 12, p >= 1 ? DB : U.muted);
    if (p >= 1.8) note(ctx, 'node-3 R0 삭제', w, 100, DR, 'right', 12);
  }))[4]]);
})();
