// Versions v2..v4 of the CPU post figures (v1 is cpu.js). v2 the real thing (terminal, file, chip, dashboard),
// v3 flow (sequence or node graph), v4 one metric. hwa.defaults picks the version each figure shows in the post.
(() => {
  const U = hwa.ui, C = hwa.cv;
  const clip = (t, a, b) => Math.max(0, Math.min(1, (t - a) / (b - a)));
  const ease = (t, a, b) => hwa.smooth((t - a) / (b - a));
  const lerp = (a, b, k) => a + (b - a) * k;
  const play = (time, T, sec, hold = 2.6) => Math.min((time % (sec + hold)) / sec, 1) * T;
  // Skips frames drawn before the canvas has a width (zero-length arrows throw in cv.arrow).
  const vary = (id, n, o) => hwa.variant(id, n, { ...o, still: o.still + 0.4, frame: (ctx, w, ...r) => w > 50 && o.frame(ctx, w, ...r) });
  // Terminal versions play 1.3 times faster than the shared pace.
  const fast = (id, n, o) => vary(id, n, { ...o, still: o.still / 1.3, frame: (ctx, w, h, t, say) => o.frame(ctx, w, h, t * 1.3, say) });
  Object.assign(hwa.defaults, {
    'cpu-model-name': 2, 'cpu-ht#1': 3, 'cpu-ht#2': 3, 'cpu-os-threads': 3, 'cpu-cgroup-path': 1, 'cpu-cfs': 1,
  });
  const RED = U.tones.bad[1], INK = '#495057', DARK = '#343a40', DBLUE = '#1864ab', DPURPLE = '#5f3dc4', ORANGE = '#d9480f';
  const JSFILL = '#e7f5ff', JSLINE = '#74c0fc';
  const SOFT = { [U.blue]: '#e7f5ff', [DBLUE]: '#e7f5ff', [U.purple]: '#f3f0ff', [DPURPLE]: '#f3f0ff', [INK]: '#f1f3f5', [U.orange]: '#fff4e6', [ORANGE]: '#fff4e6', [RED]: '#fff5f5' };
  const MONO = (size = 12, weight = 500) => `${weight} ${size}px "JetBrains Mono", ui-monospace, Menlo, monospace`;
  const mtext = (ctx, s, x, y, col, { size = 12, weight = 500, align = 'left' } = {}) => {
    ctx.font = MONO(size, weight); ctx.fillStyle = col; ctx.textAlign = align; ctx.textBaseline = 'middle'; ctx.fillText(s, x, y);
  };
  const mw = (ctx, s, size = 12, weight = 500) => { ctx.font = MONO(size, weight); return ctx.measureText(s).width; };
  const dots = (p) => '.'.repeat(1 + (Math.floor(p * 3) % 3));
  const T = (ctx, s, x, y, o = {}) => C.text(ctx, s, x, y, { size: 11, color: INK, base: 'middle', ...o });
  const hatchRect = (ctx, x, y, w, h, color) => {
    if (w <= 0 || h <= 0) return;
    ctx.fillStyle = C.hatch(ctx, color); ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = color; ctx.lineWidth = 1; ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
  };
  const block = (ctx, x, y, w, h, color) => { if (w > 0 && h > 0) { ctx.beginPath(); ctx.roundRect(x, y, w, h, Math.min(4, w / 2, h / 2)); ctx.fillStyle = color; ctx.fill(); } };
  // Card with an 11px subtitle and an optional coloured note line (cpu.js keeps the same look).
  const card = (ctx, b, { lit = false, dim = false, fill = '#fff', stroke = U.grid, dash, sc } = {}) => {
    ctx.beginPath(); ctx.roundRect(b.x + 0.5, b.y + 0.5, b.w - 1, b.h - 1, 8); ctx.fillStyle = fill; ctx.fill();
    ctx.setLineDash(dash || []); ctx.strokeStyle = lit ? U.accent : stroke; ctx.lineWidth = lit ? 2 : 1; ctx.stroke(); ctx.setLineDash([]);
    const lines = [[b.t, { size: b.size || 12, weight: 700, color: dim ? U.muted : DARK }]];
    if (b.s) lines.push([b.s, { size: 11, weight: sc ? 700 : 400, color: dim ? U.muted : sc || INK }]);
    if (b.n) lines.push([b.n, { size: 11, weight: 700, color: b.nc || RED }]);
    const cy = b.y + b.h / 2, top = cy - ((lines.length - 1) * 15) / 2;
    lines.forEach(([s, o], i) => C.text(ctx, s, b.x + b.w / 2, top + i * 15 + (i ? 1 : 0), { ...o, align: 'center', base: 'middle' }));
  };

  // v2 parts: a light terminal window and its log lines.
  const term = (ctx, x, y, w, h, title) => {
    C.box(ctx, x, y, w, h, { r: 8 });
    ctx.fillStyle = U.plot; ctx.fillRect(x + 1, y + 1, w - 2, 22);
    C.line(ctx, [[x, y + 23.5], [x + w, y + 23.5]], U.grid, 1);
    [0, 1, 2].forEach((i) => { ctx.beginPath(); ctx.arc(x + 13 + i * 11, y + 12, 3.2, 0, Math.PI * 2); ctx.fillStyle = '#ced4da'; ctx.fill(); });
    if (title) C.text(ctx, title, x + w / 2, y + 12.5, { size: 11, weight: 600, color: U.muted, align: 'center', base: 'middle' });
  };
  // rows: { at, text, col, run?, end?, wait?, max?, color?, hi?, right? }. A run row shows run... until end, then text.
  // A wait row grows a hatched bar up to max px.
  const logRows = (ctx, x, y, w, p, rows, lh = 20) => {
    let i = 0;
    rows.forEach((r) => {
      if (p < r.at) return;
      const yy = y + i * lh + lh / 2;
      i++;
      ctx.globalAlpha = clip(p, r.at, r.at + 0.25 * (r.fade || 1));
      if (r.hi && (r.end === undefined || p >= r.end)) { ctx.fillStyle = SOFT[r.hi]; ctx.fillRect(x - 6, yy - lh / 2 + 1, w + 12, lh - 2); }
      if (r.wait) {
        const col = r.color || U.orange;
        mtext(ctx, r.text, x, yy, col, { weight: 700 });
        const x0 = x + mw(ctx, r.text, 12, 700) + 8, full = Math.min(r.max ?? 90, w - (x0 - x) - 4), ww = full * clip(p, r.at, r.end);
        if (ww > 1) hatchRect(ctx, x0, yy - 5, ww, 10, col);
      } else {
        const running = r.end !== undefined && p < r.end;
        mtext(ctx, running ? r.run + dots(p) : r.text, x, yy, running ? U.muted : r.col || INK, { weight: running ? 500 : 700 });
        if (r.right && !running) mtext(ctx, r.right, x + w, yy, r.rc || U.muted, { size: 11, align: 'right' });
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
  const tagW = (ctx, s, x, y, col, k = 1) => {
    ctx.font = U.font(11, 700);
    const cw = ctx.measureText(s).width + 14;
    ctx.globalAlpha = k;
    ctx.beginPath(); ctx.roundRect(x, y - 11, cw, 22, 6);
    ctx.fillStyle = SOFT[col] || '#fff'; ctx.fill(); ctx.strokeStyle = col; ctx.lineWidth = 1; ctx.stroke();
    C.text(ctx, s, x + cw / 2, y + 0.5, { size: 11, weight: 700, color: col, align: 'center', base: 'middle' });
    ctx.globalAlpha = 1;
    return cw;
  };

  // v3 parts: sequence columns, messages, activation bars and a node chain.
  const seqCols = (ctx, w, names, bottom) => {
    const n = names.length, X = (c) => (w / n) * (c + 0.5), bw = Math.min(w / n - 8, 130);
    names.forEach((s, c) => {
      C.line(ctx, [[X(c), 30], [X(c), bottom]], '#dee2e6', 1);
      card(ctx, { x: X(c) - bw / 2, y: 2, w: bw, h: 28, t: s, size: 11 });
    });
    return X;
  };
  const smsg = (ctx, X, a, b, y, s, col, k, dash) => {
    if (k <= 0) return;
    const dir = b > a ? 1 : -1, x0 = X(a) + 7 * dir, x1 = X(b) - 7 * dir;
    C.arrow(ctx, [[x0, y], [x1, y]], k, col, { width: 1.6, dash: dash ? [4, 3] : null });
    if (k > 0.4 && s) {
      ctx.globalAlpha = clip(k, 0.4, 0.9);
      ctx.font = U.font(11, 700);
      const tw = ctx.measureText(s).width + 6;
      ctx.fillStyle = '#fff'; ctx.fillRect((x0 + x1) / 2 - tw / 2, y - 19, tw, 14);
      C.text(ctx, s, (x0 + x1) / 2, y - 7, { size: 11, weight: 700, color: col, align: 'center' });
      ctx.globalAlpha = 1;
    }
  };
  const act = (ctx, x, y0, y1, col, solid) => {
    if (y1 <= y0) return;
    ctx.fillStyle = solid ? col : SOFT[col] || '#fff'; ctx.fillRect(x - 6, y0, 12, y1 - y0);
    ctx.strokeStyle = col; ctx.lineWidth = 1; ctx.strokeRect(x - 5.5, y0 + 0.5, 11, y1 - y0 - 1);
  };
  // Nodes in rows of per, joined by arrows in order; node i shows when p reaches i.
  // node: { t, s?, n?, nc?, lit?, bad?, skip?, js? }
  const chainGeo = (w, count, { y0 = 0, nh = 50, gap = 24, rg = 34, per } = {}) => {
    per = per || (w < 480 ? 3 : count);
    const nw = (w - gap * (per - 1)) / per, rows = Math.ceil(count / per);
    return { nw, nh, P: (i) => ({ x: (i % per) * (nw + gap), y: y0 + Math.floor(i / per) * (nh + rg) }), bottom: y0 + rows * nh + (rows - 1) * rg, rg };
  };
  const chain = (ctx, w, nodes, p, o = {}) => {
    const G = chainGeo(w, nodes.length, o), { nw, nh, P } = G;
    nodes.forEach((n, i) => {
      const a = P(i);
      if (i) {
        const b = P(i - 1), mid = b.y + nh + G.rg / 2, skip = n.skip || nodes[i - 1].skip;
        const pts = a.y === b.y ? [[b.x + nw, b.y + nh / 2], [a.x, a.y + nh / 2]] : [[b.x + nw / 2, b.y + nh], [b.x + nw / 2, mid], [a.x + nw / 2, mid], [a.x + nw / 2, a.y]];
        C.arrow(ctx, pts, clip(p, i - 0.6, i - 0.15), skip ? U.muted : U.blue, { width: 1.8, dash: skip ? [4, 3] : null });
      }
      const k = clip(p, i - 0.25, i + 0.15);
      if (k <= 0) return;
      ctx.globalAlpha = k;
      card(ctx, { ...a, w: nw, h: nh, t: n.t, s: n.s, n: n.n, nc: n.nc }, {
        lit: n.lit, dim: n.skip, dash: n.skip ? [4, 3] : null, sc: n.sc,
        fill: n.bad ? SOFT[RED] : n.js ? JSFILL : '#fff', stroke: n.bad ? RED : n.js ? JSLINE : U.grid,
      });
      ctx.globalAlpha = 1;
    });
    return G;
  };

  // v4 parts: big number and semicircle gauge.
  const big = (ctx, label, value, x, y, col, { size = 40, align = 'left' } = {}) => {
    C.text(ctx, label, x, y, { size: 12, weight: 600, color: U.muted, base: 'middle', align });
    C.text(ctx, value, x, y + size * 0.85, { size, weight: 700, color: col, base: 'middle', align });
  };
  const gauge = (ctx, cx, cy, r, f, col, value, label) => {
    ctx.lineCap = 'butt';
    ctx.beginPath(); ctx.arc(cx, cy, r, Math.PI, Math.PI * 2); ctx.strokeStyle = U.cell; ctx.lineWidth = 16; ctx.stroke();
    if (f > 0) { ctx.beginPath(); ctx.arc(cx, cy, r, Math.PI, Math.PI + Math.PI * Math.min(1, f)); ctx.strokeStyle = col; ctx.stroke(); }
    C.text(ctx, value, cx, cy - 16, { size: 30, weight: 700, color: col, align: 'center', base: 'middle' });
    if (label) C.text(ctx, label, cx, cy + 14, { size: 12, weight: 600, color: U.muted, align: 'center', base: 'middle' });
  };
  // Row of n cells, the first `on` filled.
  const cells = (ctx, x, y, w, n, on, col, h = 14) => {
    const cw = w / n;
    for (let i = 0; i < n; i++) {
      if (i < on) { ctx.fillStyle = col; ctx.fillRect(x + i * cw + 0.5, y, cw - 2, h); }
      else { ctx.strokeStyle = U.grid; ctx.lineWidth = 1; ctx.strokeRect(x + i * cw + 1, y + 0.5, cw - 3, h - 1); }
    }
  };

  // ---------- request: 100ms, CPU 14ms ----------
  const cpuAt = (p) => Math.min(p, 6) + Math.max(0, p - 92);
  fast('cpu-os-threads', 2, {
    height: 176, still: 5.2,
    frame: (ctx, w, h, time) => {
      const p = play(time, 100, 5.2);
      term(ctx, 0, 0, w, h - 2, 'node api');
      logRows(ctx, 14, 32, w - 28, p, [
        { at: 0, end: 6, run: '0ms   요청 읽기', text: '0ms   요청 읽기', right: 'CPU 6ms', rc: DBLUE, col: DBLUE },
        { at: 6, text: '6ms   DB 쿼리 보냄' },
        { at: 6, end: 92, wait: true, text: '      DB 대기', max: 120 },
        { at: 92, end: 100, run: '92ms  응답 만들기', text: '92ms  응답 만들기', right: 'CPU 8ms', rc: DBLUE, col: DBLUE },
        { at: 100, text: '100ms 응답 보냄' },
      ], 24);
      counter(ctx, w - 8, 12, 'CPU', `${Math.round(cpuAt(p))}ms`, U.blue);
    },
  });
  vary('cpu-os-threads', 3, {
    height: 288, still: 6,
    frame: (ctx, w, h, time) => {
      const p = play(time, 7, 6), X = seqCols(ctx, w, ['클라이언트', '메인 스레드', 'DB'], h - 30);
      smsg(ctx, X, 0, 1, 52, '요청', INK, clip(p, 0, 0.6));
      act(ctx, X(1), 56, lerp(56, 84, clip(p, 0.6, 1.2)), U.blue, true);
      if (p >= 1.2) T(ctx, 'CPU 6ms', X(1) + 12, 70, { weight: 700, color: DBLUE });
      smsg(ctx, X, 1, 2, 98, 'DB 쿼리', INK, clip(p, 1.2, 1.8));
      const k = clip(p, 1.8, 4);
      if (k > 0) {
        ctx.fillStyle = U.cell; ctx.fillRect(X(1) - 6, 102, 12, 100 * k);
        if (k > 0.5) T(ctx, '대기 86ms', X(1) - 12, 152, { weight: 700, align: 'right' });
      }
      smsg(ctx, X, 2, 1, 210, 'DB 응답', INK, clip(p, 4, 4.6), true);
      act(ctx, X(1), 214, lerp(214, 246, clip(p, 4.6, 5.4)), U.blue, true);
      if (p >= 5.4) T(ctx, 'CPU 8ms', X(1) + 12, 230, { weight: 700, color: DBLUE });
      smsg(ctx, X, 1, 0, 256, '응답 100ms', INK, clip(p, 5.4, 6));
      if (p >= 6) C.text(ctx, 'CPU 14ms / 응답 100ms', w / 2, h - 10, { size: 12, weight: 700, color: DBLUE, align: 'center', base: 'middle' });
    },
  });
  vary('cpu-os-threads', 4, {
    height: 150, still: 5.2,
    frame: (ctx, w, h, time) => {
      const p = play(time, 100, 5.2);
      gauge(ctx, w / 2, 112, 76, cpuAt(p) / 100, U.blue, `${Math.round(cpuAt(p))}ms`, `응답 ${Math.round(p)}ms 중 CPU`);
    },
  });

  // ---------- Node.js paths: data-path net, file, gc share one key, so frames read the figure's path ----------
  const pathOf = (ctx) => ctx.canvas.closest('figure')?.dataset.path || 'net';
  const ARCH = {
    net: {
      title: 'strace -f node',
      log: [['main', 'JS → C++ 바인딩'], ['main', 'write(21, 쿼리)'], ['main', 'epoll_wait', 'wait'], ['kernel', 'fd 21 준비됨'], ['kernel', '메인 스레드 깨움'], ['main', '콜백 실행']],
      cols: ['메인 스레드', 'C++ 바인딩', 'epoll', '소켓'],
      seq: [['m', 0, 1, '쿼리'], ['m', 1, 3, 'write(21)'], ['m', 0, 2, 'epoll_wait', 0], ['m', 3, 2, 'fd 21 준비됨'], ['m', 2, 0, '깨움'], ['s', 0, 0, '콜백']],
      key: 2, big: ['epoll_wait 대기 중 메인 스레드 CPU', '0%'],
    },
    file: {
      title: 'strace -f node',
      log: [['main', 'fs.readFile'], ['main', '스레드 풀에 넘김'], ['worker4', 'read', 'wait'], ['worker4', '완료 신호'], ['kernel', '메인 스레드 깨움'], ['main', '콜백 실행']],
      cols: ['메인 스레드', 'C++ 바인딩', '워커 4', 'epoll'],
      seq: [['m', 0, 1, 'fs.readFile'], ['m', 1, 2, '일 넘김'], ['s', 2, 2, 'read', 'block'], ['m', 2, 3, '완료 신호'], ['m', 3, 0, '깨움'], ['s', 0, 0, '콜백']],
      key: 2, big: ['블로킹 read로 대기하는 스레드', '워커 1개'],
    },
    gc: {
      title: 'ps -L node',
      log: [['main', 'JS 실행'], ['GC', '메모리 정리'], ['JIT', '기계어 변환']],
      cols: ['메인 스레드', 'GC 헬퍼', 'JIT 헬퍼'],
      key: -1, big: ['같은 시각 CPU를 쓰는 스레드'],
    },
  };
  fast('cpu-node-arch', 2, {
    height: 196, still: 7.5,
    frame: (ctx, w, h, time) => {
      const A = ARCH[pathOf(ctx)], p = play(time, 7.5, 7.5);
      term(ctx, 0, 0, w, h - 2, A.title);
      let at = 0;
      const rows = A.log.map(([who, what, kind], i) => {
        const text = A.key < 0 ? `${who.padEnd(5)} ${what}` : `${i + 1} ${who.padEnd(7)} ${what}`, r = { at, text };
        if (kind === 'wait') Object.assign(r, { wait: true, end: at + 1.6 });
        else if (A.key < 0) Object.assign(r, { col: DBLUE, right: 'R 실행', rc: DBLUE });
        else Object.assign(r, { end: at + 0.6, run: text, col: who === 'kernel' ? U.muted : DARK });
        at += kind === 'wait' ? 1.8 : 1;
        return r;
      });
      if (A.key < 0) rows.push({ at: at + 0.4, text: '실행 중 스레드 3개', col: DBLUE, hi: U.blue });
      logRows(ctx, 14, 34, w - 28, p, rows, 24);
    },
  });
  vary('cpu-node-arch', 3, {
    height: 268, still: 7,
    frame: (ctx, w, h, time) => {
      const path = pathOf(ctx), A = ARCH[path], p = play(time, 7, 7), Y = (i) => 52 + i * 36;
      const X = seqCols(ctx, w, A.cols, h - 6);
      if (path === 'gc') {
        act(ctx, X(0), 40, lerp(40, Y(4.5), clip(p, 0, 4)), U.blue, true);
        T(ctx, 'JS 실행', X(0) - 12, 60, { weight: 700, color: DBLUE, align: 'right' });
        [1, 2].forEach((c) => {
          smsg(ctx, X, 0, c, Y(c - 0.5), `${c} ${c === 1 ? 'GC' : 'JIT 컴파일'}`, U.purple, clip(p, c, c + 0.6));
          act(ctx, X(c), Y(c - 0.5) + 6, lerp(Y(c - 0.5) + 6, Y(4.5), clip(p, c + 0.6, 4)), U.purple, true);
        });
        if (p >= 4.2) C.text(ctx, '동시 실행 3개', w / 2, Y(5) + 6, { size: 13, weight: 700, color: DBLUE, align: 'center', base: 'middle' });
        return;
      }
      A.seq.forEach(([kind, a, b, s, extra], i) => {
        const k = clip(p, i, i + 0.6), y = Y(i), col = s === '깨움' || s === '콜백' ? U.blue : INK;
        if (kind === 'm') smsg(ctx, X, a, b, y, `${i + 1} ${s}`, col, k);
        else if (k > 0) {
          if (extra === 'block') hatchRect(ctx, X(a) - 6, y - 10, 12, (Y(i + 1) - y) * k, U.orange);
          else act(ctx, X(a), y - 10, y - 10 + 24 * k, U.blue, true);
          T(ctx, `${i + 1} ${s}`, X(a) + 12, y, { weight: 700, color: extra === 'block' ? ORANGE : DBLUE });
        }
        if (extra === 0) {
          const kw = clip(p, i + 0.6, i + 2);
          if (kw > 0) { ctx.fillStyle = U.cell; ctx.fillRect(X(0) - 6, y + 4, 12, (Y(i + 2) - y - 8) * kw); }
          if (kw > 0.5) T(ctx, '대기', X(0) + 12, (y + Y(i + 2)) / 2, { weight: 700, color: U.muted });
        }
      });
    },
  });
  vary('cpu-node-arch', 4, {
    height: 112, still: 6,
    frame: (ctx, w, h, time) => {
      const path = pathOf(ctx), A = ARCH[path], n = path === 'gc' ? 2 : 6, p = play(time, n + 1, 6);
      for (let i = 0; i < n; i++) {
        const x = 10 + i * 28, on = p >= i + 0.5, key = i === A.key;
        ctx.beginPath(); ctx.arc(x, 12, 9, 0, Math.PI * 2); ctx.fillStyle = on ? (key ? U.orange : U.blue) : '#fff'; ctx.fill();
        if (!on) { ctx.strokeStyle = U.grid; ctx.lineWidth = 1; ctx.stroke(); }
        C.text(ctx, String(i + 1), x, 12.5, { size: 11, weight: 700, color: on ? '#fff' : U.muted, align: 'center', base: 'middle' });
      }
      if (path === 'gc') big(ctx, A.big[0], `${1 + Math.min(2, Math.floor(p + 0.5))}개`, 0, 48, DBLUE);
      else if (p >= A.key + 0.5) big(ctx, A.big[0], A.big[1], 0, 48, path === 'file' ? ORANGE : DBLUE);
    },
  });

  // ---------- one DB query: the JS thread works only at both ends ----------
  fast('cpu-request-flow', 2, {
    height: 180, still: 6,
    frame: (ctx, w, h, time) => {
      const p = play(time, 5.4, 6);
      term(ctx, 0, 0, w, h - 2, 'strace: JS 스레드, fd 21');
      logRows(ctx, 14, 34, w - 28, p, [
        { at: 0, end: 0.6, run: 'write(21, 쿼리)', text: '1. write(21, 쿼리)', right: 'CPU', rc: DBLUE, col: DBLUE },
        { at: 0.8, end: 3, wait: true, text: '2. epoll_wait' },
        { at: 3, text: '3. 응답 패킷 도착', col: U.muted },
        { at: 3.6, text: '4. = 1 (fd 21 준비됨)' },
        { at: 4.2, end: 4.8, run: '콜백', text: '5. 콜백 실행', right: 'CPU', rc: DBLUE, col: DBLUE },
        { at: 5, text: '대기 중 CPU 0', col: DBLUE, hi: U.blue },
      ], 22);
    },
  });
  vary('cpu-request-flow', 3, {
    height: (w) => chainGeo(w, 6).bottom + 34, still: 7,
    frame: (ctx, w, h, time) => {
      const p = play(time, 6.6, 7);
      const G = chain(ctx, w, [
        { t: 'JS 스레드', s: 'write(21)', js: true, sc: DBLUE }, { t: '소켓', s: '쿼리 전송' }, { t: 'MySQL', s: ':3306' },
        { t: '소켓', s: '응답 패킷' }, { t: 'epoll', s: 'fd 21 준비됨' }, { t: 'JS 스레드', s: '콜백', js: true, sc: DBLUE },
      ], p);
      if (p >= 6.2) T(ctx, '그동안 JS 스레드는 epoll_wait 대기, CPU 0', 0, G.bottom + 20, { weight: 700, color: DBLUE });
    },
  });
  vary('cpu-request-flow', 4, {
    height: 132, still: 5,
    frame: (ctx, w, h, time) => {
      const k = play(time, 1, 5), y = 84, segs = [[0, 0.16, 'run'], [0.16, 0.86, 'wait'], [0.86, 1, 'run']];
      big(ctx, 'JS 스레드가 CPU 쓰는 구간', '처음과 끝', 0, 12, DBLUE, { size: 28 });
      segs.forEach(([a, b, kind]) => {
        const ww = (Math.min(k, b) - a) * w;
        if (ww <= 0) return;
        if (kind === 'run') block(ctx, a * w + 1, y, ww - 2, 22, U.blue);
        else { ctx.fillStyle = U.cell; ctx.fillRect(a * w, y, ww, 22); }
      });
      if (k > 0.5) T(ctx, 'epoll_wait 대기, CPU 0', w * 0.51, y + 11, { weight: 700, color: U.muted, align: 'center' });
      if (k > 0.1) T(ctx, '보냄', 0, y + 36, { weight: 700, color: DBLUE });
      if (k >= 1) T(ctx, '콜백', w, y + 36, { weight: 700, color: DBLUE, align: 'right' });
    },
  });

  // ---------- heavy callback, whole or in 5ms pieces: how long B waits ----------
  const EL = [
    { wait: 37, aEnd: 40, tone: RED,
      log: [{ at: 0, end: 40, run: ' 0ms A 계산', text: ' 0ms A 계산 40ms', col: ORANGE }, { at: 3, text: ' 3ms B 도착', col: DPURPLE },
        { at: 3, end: 40, wait: true, text: '     B 대기', max: 148, color: RED }, { at: 40, end: 43, run: '40ms B 콜백', text: '43ms B 응답', col: DPURPLE },
        { at: 43.5, text: 'B 대기 37ms, A 응답 40ms', col: RED, hi: RED }],
      nodes: [['A 계산', '40ms'], ['B 콜백', '3ms']], b: 1 },
    { wait: 2, aEnd: 47, tone: DBLUE,
      log: [{ at: 0, end: 5, run: ' 0ms A 조각 1', text: ' 0ms A 조각 1 5ms', col: ORANGE }, { at: 3, text: ' 3ms B 도착', col: DPURPLE },
        { at: 3, end: 5, wait: true, text: '     B 대기', max: 8, color: DBLUE }, { at: 5, end: 8, run: ' 5ms B 콜백', text: ' 8ms B 응답', col: DPURPLE },
        { at: 8, end: 46.6, run: ' 8ms A 조각 2~8', text: '47ms A 응답', col: ORANGE }, { at: 47, text: 'B 대기 2ms, A 응답 47ms', col: DBLUE, hi: U.blue }],
      nodes: [['A 조각 1', '5ms'], ['B 콜백', '3ms'], ['A 조각 2~8', '35ms']], b: 1 },
  ];
  EL.forEach((M, mi) => {
    const id = `cpu-eventloop#${mi + 1}`, bWait = (p) => Math.max(0, Math.min(p - 3, M.wait));
    fast(id, 2, {
      height: 180, still: 7,
      frame: (ctx, w, h, time) => {
        const p = play(time, 50, 7);
        term(ctx, 0, 0, w, h - 2, '메인 스레드');
        logRows(ctx, 14, 34, w - 28, p, M.log, 23);
        if (p >= 3) counter(ctx, w - 8, 12, 'B 대기', `${Math.round(bWait(p))}ms`, M.tone);
      },
    });
    vary(id, 3, {
      height: 196, still: 5,
      frame: (ctx, w, h, time) => {
        const p = play(time, M.nodes.length + 2, 5), n = M.nodes.length, gap = 26, nw = (w - gap * (n - 1)) / n, y = 100, bx = (nw + gap) * M.b;
        // Nodes in the order the main thread runs them; B's arrival drops in from above at 3ms.
        M.nodes.forEach(([t, s], i) => {
          const step = i <= M.b - 1 ? i : i + 1, x = i * (nw + gap);
          if (i) C.arrow(ctx, [[x - gap, y + 25], [x, y + 25]], clip(p, step - 0.6, step - 0.1), U.blue, { width: 1.8 });
          const k = clip(p, step - 0.2, step + 0.2);
          if (k <= 0) return;
          ctx.globalAlpha = k;
          card(ctx, { x, y, w: nw, h: 50, t, s }, { fill: i === M.b ? SOFT[U.purple] : SOFT[U.orange], stroke: i === M.b ? U.purple : U.orange });
          ctx.globalAlpha = 1;
        });
        const ka = clip(p, M.b - 0.2, M.b + 0.2);
        if (ka > 0) {
          ctx.globalAlpha = ka;
          card(ctx, { x: bx + nw / 2 - 50, y: 8, w: 100, h: 40, t: 'B 도착', s: '3ms' });
          C.arrow(ctx, [[bx + nw / 2, 48], [bx + nw / 2, y]], clip(p, M.b + 0.2, M.b + 0.8), U.purple, { width: 1.8 });
          ctx.globalAlpha = 1;
        }
        if (p >= n + 1) {
          C.text(ctx, `B 대기 ${M.wait}ms`, bx + nw / 2, y + 70, { size: 13, weight: 700, color: M.tone, align: 'center', base: 'middle' });
          T(ctx, `A 응답 ${M.aEnd}ms`, w, y + 90, { weight: 700, color: ORANGE, align: 'right' });
        }
      },
    });
    vary(id, 4, {
      height: 132, still: 7,
      frame: (ctx, w, h, time) => {
        const p = play(time, 50, 7), v = bWait(p), y = 92;
        big(ctx, 'B 대기', `${Math.round(v)}ms`, 0, 12, M.tone);
        T(ctx, `A 응답 ${p >= M.aEnd ? M.aEnd : '-'}ms`, w, 12, { weight: 700, color: ORANGE, align: 'right' });
        C.box(ctx, 0, y, w, 16, { fill: U.cell, stroke: U.cell, r: 4 });
        if (v > 0) (M.tone === RED ? hatchRect : block)(ctx, 0, y, (w * v) / 40, 16, M.tone);
        T(ctx, '40ms', w, y + 28, { align: 'right', color: U.muted });
      },
    });
  });

  // ---------- request and limit down to the cgroup files ----------
  fast('cpu-cgroup-path', 2, {
    height: 194, still: 5,
    frame: (ctx, w, h, time) => {
      const p = play(time, 4.4, 5);
      term(ctx, 0, 0, w, h - 2, '노드');
      logRows(ctx, 14, 34, w - 28, p, [
        { at: 0, text: '$ kubectl get pod api -o yaml' },
        { at: 0.6, text: '  requests: { cpu: 500m }', col: DPURPLE },
        { at: 0.9, text: '  limits:   { cpu: 1000m }', col: DPURPLE },
        { at: 1.8, text: '$ cat cpu.weight' },
        { at: 2.4, text: '59', col: DBLUE, hi: U.blue, right: 'request' },
        { at: 3.2, text: '$ cat cpu.max' },
        { at: 3.8, text: '100000 100000', col: DBLUE, hi: U.blue, right: 'limit' },
      ], 21);
    },
  });
  vary('cpu-cgroup-path', 3, {
    height: 250, still: 6,
    frame: (ctx, w, h, time) => {
      const p = play(time, 5.6, 6), Y = (i) => 60 + i * 38;
      const X = seqCols(ctx, w, ['API 서버', 'kubelet', '런타임', 'cgroup', '스케줄러'], h - 6);
      [[0, 1, '1 파드 스펙'], [1, 2, '2 500m, 1000m'], [2, 3, '3 weight 59'], [3, 4, '4 weight, 쿼터']].forEach(([a, b, s], i) =>
        smsg(ctx, X, a, b, Y(i), s, i === 3 ? DBLUE : INK, clip(p, i, i + 0.6)));
      const k = clip(p, 4, 4.6);
      if (k > 0) {
        act(ctx, X(4), Y(4) - 10, Y(4) - 10 + 26 * k, U.blue, true);
        T(ctx, '5 vCPU에 올림', X(4) - 12, Y(4) + 3, { weight: 700, color: DBLUE, align: 'right' });
      }
    },
  });
  vary('cpu-cgroup-path', 4, {
    height: 160, still: 4,
    frame: (ctx, w, h, time) => {
      const p = play(time, 1, 4), a = ease(p, 0, 0.45), b = ease(p, 0.5, 0.95);
      big(ctx, 'request 500m', `cpu.weight ${Math.round(59 * a)}`, 0, 12, DBLUE, { size: 26 });
      if (p >= 0.5) big(ctx, 'limit 1000m', `cpu.max ${Math.round(100000 * b)} 100000`, 0, 88, DBLUE, { size: 22 });
    },
  });

  // ---------- request 500m each, A grows from 200m to 500m ----------
  const SH = [200, 300, 400, 500].map((a) => ({ a, b: Math.min(800, 1000 - a), miss: 800 - Math.min(800, 1000 - a) }));
  fast('cpu-share', 2, {
    height: 186, still: 5.5,
    frame: (ctx, w, h, time) => {
      const p = play(time, 4.8, 5.5), cx = [14, w * 0.33, w * 0.53, w * 0.73];
      term(ctx, 0, 0, w, h - 2, 'vCPU 1개, 100ms마다');
      ['구간', 'A', 'B', 'B 대기'].forEach((s, i) => mtext(ctx, s, cx[i], 40, U.muted, { size: 11 }));
      SH.forEach(({ a, b, miss }, i) => {
        if (p < i) return;
        const y = 62 + i * 23;
        ctx.globalAlpha = clip(p, i, i + 0.3);
        mtext(ctx, `${i * 100}ms~`, cx[0], y, INK, { weight: 700 });
        mtext(ctx, `${a}m`, cx[1], y, DBLUE, { weight: 700 });
        mtext(ctx, `${b}m`, cx[2], y, DPURPLE, { weight: 700 });
        mtext(ctx, `${miss}m`, cx[3], y, miss ? RED : U.muted, { weight: 700 });
        ctx.globalAlpha = 1;
      });
      if (p >= 4.2) { ctx.fillStyle = SOFT[DPURPLE]; ctx.fillRect(8, 152, w - 16, 20); mtext(ctx, 'B 최저 500m = request', 14, 162, DPURPLE, { weight: 700 }); }
    },
  });
  vary('cpu-share', 3, {
    height: 178, still: 5,
    frame: (ctx, w, h, time) => {
      const p = play(time, 4, 5), i = Math.min(3, Math.floor(p)), { a, b, miss } = SH[i], k = ease(p - i, 0, 0.5);
      const sw = w * 0.3, nx = w * 0.62, S = { x: 0, y: 64, w: sw, h: 50, t: 'vCPU 1개', s: '1000m' };
      T(ctx, `${i * 100}ms~`, 0, 10, { weight: 700, color: DARK });
      card(ctx, S);
      const pa = [[sw, 80], [sw + 20, 80], [sw + 20, 40], [nx, 40]], pb = [[sw, 98], [sw + 20, 98], [sw + 20, 132], [nx, 132]];
      C.arrow(ctx, pa, k, U.blue, { width: 1 + a / 100 });
      C.arrow(ctx, pb, k, U.purple, { width: 1 + b / 100 });
      if (k > 0.5) {
        T(ctx, `${a}m`, (sw + 20 + nx) / 2, 28, { weight: 700, color: DBLUE, align: 'center' });
        T(ctx, `${b}m`, (sw + 20 + nx) / 2, 120, { weight: 700, color: DPURPLE, align: 'center' });
      }
      card(ctx, { x: nx, y: 16, w: w - nx, h: 48, t: 'A', s: 'request 500m' });
      card(ctx, { x: nx, y: 104, w: w - nx, h: 64, t: 'B', s: '요구 800m', n: miss && k > 0.5 ? `대기 ${miss}m` : '' }, miss && k > 0.5 ? { fill: SOFT[RED], stroke: RED } : {});
    },
  });
  vary('cpu-share', 4, {
    height: 142, still: 5,
    frame: (ctx, w, h, time) => {
      const p = play(time, 4, 5), i = Math.min(3, Math.floor(p)), { a, b, miss } = SH[i], k = ease(p - i, 0, 0.5), X = (v) => (v / 1300) * w, y = 86;
      big(ctx, `B, ${i * 100}ms~`, `${Math.round(lerp(i ? SH[i - 1].b : 800, b, k))}m`, 0, 12, DPURPLE);
      T(ctx, `A ${a}m`, w, 12, { weight: 700, color: DBLUE, align: 'right' });
      block(ctx, 0, y, X(a) - 1, 24, U.blue);
      block(ctx, X(a), y, X(b), 24, U.purple);
      if (miss) hatchRect(ctx, X(1000), y, X(miss), 24, U.red);
      C.line(ctx, [[X(1000) + 0.5, y - 6], [X(1000) + 0.5, y + 30]], DARK, 1.5);
      T(ctx, '1000m', X(1000), y + 40, { align: 'center', color: U.muted });
      if (miss) T(ctx, `대기 ${miss}m`, w, y - 14, { weight: 700, color: RED, align: 'right' });
    },
  });

  // ---------- limit 500m: quota 50ms per 100ms ----------
  const cfsStat = (t) => {
    let thr = 0, usec = 0;
    [0, 100, 200].forEach((a) => { if (t >= a + 50) { thr++; usec += Math.min(t - a - 50, 50) * 1000; } });
    return { per: t > 0 ? Math.min(3, Math.floor(t / 100) + 1) : 0, thr, usec: Math.round(usec) };
  };
  fast('cpu-cfs', 2, {
    height: 196, still: 6,
    frame: (ctx, w, h, time) => {
      const t = play(time, 300, 6), s = cfsStat(t);
      term(ctx, 0, 0, w, h - 2, 'watch cat cpu.stat');
      logRows(ctx, 14, 34, w - 28, 1, [
        { at: 0, text: '$ cat cpu.max' }, { at: 0, text: '50000 100000', col: DBLUE, right: '쿼터 50ms / 100ms' }, { at: 0, text: '$ cat cpu.stat' },
      ], 22);
      [['nr_periods', s.per, false], ['nr_throttled', s.thr, true], ['throttled_usec', s.usec, true]].forEach(([k, v, bad], i) => {
        const y = 34 + (3 + i) * 22 + 11;
        mtext(ctx, `${k} ${v}`, 14, y, bad && v ? RED : DARK, { weight: 700 });
      });
      counter(ctx, w - 8, 12, '', `${Math.round(t)}ms`, INK);
    },
  });
  vary('cpu-cfs', 3, {
    height: 272, still: 5,
    frame: (ctx, w, h, time) => {
      const t = play(time, 130, 5), Y = (ms) => 52 + ms * 1.7, X = seqCols(ctx, w, ['cgroup 쿼터', '스레드', 'vCPU'], h - 4);
      smsg(ctx, X, 0, 1, Y(0), '0ms: 50ms 충전', DBLUE, clip(t, 0, 6));
      act(ctx, X(2), Y(0) + 6, Y(Math.min(t, 50)), U.blue, true);
      smsg(ctx, X, 1, 2, Y(6), '실행', INK, clip(t, 4, 10));
      smsg(ctx, X, 0, 1, Y(50), '50ms: 소진', RED, clip(t, 50, 56));
      if (t > 50) hatchRect(ctx, X(1) - 6, Y(50) + 4, 12, Y(Math.min(t, 100)) - Y(50) - 4, U.red);
      if (t > 70) T(ctx, '쓰로틀 50ms', X(1) + 12, Y(75), { size: 12, weight: 700, color: RED });
      smsg(ctx, X, 0, 1, Y(100), '100ms: 다시 50ms', DBLUE, clip(t, 100, 106));
      if (t > 100) act(ctx, X(2), Y(100) + 6, Y(t), U.blue, true);
    },
  });
  vary('cpu-cfs', 4, {
    height: 132, still: 5,
    frame: (ctx, w, h, time) => {
      const t = play(time, 100, 5), q = Math.max(0, 50 - t), y = 90, X = (v) => (v / 100) * w;
      big(ctx, '남은 쿼터', `${Math.round(q)}ms`, 0, 12, q > 0 ? DBLUE : RED);
      C.box(ctx, 0, y, w, 20, { fill: U.cell, stroke: U.cell, r: 4 });
      block(ctx, 0, y, X(Math.min(t, 50)) - 1, 20, U.blue);
      if (t > 50) hatchRect(ctx, X(50), y, X(t) - X(50), 20, U.red);
      if (t >= 75) T(ctx, '쓰로틀 50ms', w, 12, { size: 12, weight: 700, color: RED, align: 'right' });
      T(ctx, '0', 0, y + 32, { color: U.muted }); T(ctx, '50ms', X(50), y + 32, { color: U.muted, align: 'center' }); T(ctx, '100ms', w, y + 32, { color: U.muted, align: 'right' });
    },
  });

  // ---------- the same burst under limit 1000m or no limit ----------
  const BU = [
    { end: 230, tone: RED, log: [{ at: 100, text: '100ms 요청 몰림, vCPU 2', col: DBLUE }, { at: 150, text: '150ms 쿼터 소진', col: RED },
      { at: 150, end: 200, wait: true, text: '      쓰로틀', color: RED, max: 100 }, { at: 200, text: '200ms 새 주기, vCPU 2', col: DBLUE },
      { at: 230, text: '230ms 끝: 130ms', col: RED, hi: RED }] },
    { end: 180, tone: DARK, log: [{ at: 100, text: '100ms 요청 몰림, vCPU 2', col: DBLUE }, { at: 180, text: '180ms 끝: 80ms', col: DARK, hi: INK }] },
  ];
  BU.forEach((B, bi) => {
    const id = `cpu-burst#${bi + 1}`, el = (t) => Math.max(0, Math.min(t, B.end) - 100);
    fast(id, 2, {
      height: 160, still: 6,
      frame: (ctx, w, h, time) => {
        const t = play(time, 260, 6);
        term(ctx, 0, 0, w, h - 2, bi ? 'limit 없음' : 'limit 1000m');
        logRows(ctx, 14, 34, w - 28, t, B.log.map((r) => ({ ...r, fade: 20 })), 23);
        if (t >= 100) counter(ctx, w - 8, 12, '걸린 시간', `${Math.round(el(t))}ms`, B.tone);
      },
    });
    vary(id, 3, {
      height: 268, still: 6,
      frame: (ctx, w, h, time) => {
        const t = play(time, 260, 6), Y = (ms) => 52 + (ms - 100) * 1.3, X = seqCols(ctx, w, ['요청', '컨테이너 스레드', bi ? '쿼터 없음' : '쿼터 100ms'], h - 4);
        const k = (ms) => clip(t, ms, ms + 10);
        smsg(ctx, X, 0, 1, Y(100), '요청 몰림', INK, k(100));
        const runs = bi ? [[100, 180]] : [[100, 150], [200, 230]];
        runs.forEach(([a, b]) => { if (t > a) act(ctx, X(1), Y(a) + 4, Y(Math.min(t, b)), U.blue, true); });
        if (t > 110) T(ctx, 'vCPU 2', X(1) + 12, Y(125), { weight: 700, color: DBLUE });
        if (!bi) {
          smsg(ctx, X, 2, 1, Y(150), '소진', RED, k(150));
          if (t > 150) hatchRect(ctx, X(1) - 6, Y(150) + 2, 12, Y(Math.min(t, 200)) - Y(150) - 2, U.red);
          if (t > 170) T(ctx, '쓰로틀 50ms', X(1) + 12, Y(175), { weight: 700, color: RED });
          smsg(ctx, X, 2, 1, Y(200), '새 주기', DBLUE, k(200));
        }
        smsg(ctx, X, 1, 0, Y(B.end) + 6, `끝 ${B.end - 100}ms`, B.tone, k(B.end));
      },
    });
    vary(id, 4, {
      height: 136, still: 6,
      frame: (ctx, w, h, time) => {
        const t = play(time, 260, 6), X = (v) => (v / 130) * w, y = 90, v = el(t);
        big(ctx, '같은 일이 끝난 시간', `${Math.round(v)}ms`, 0, 12, t >= B.end ? B.tone : DARK);
        C.box(ctx, 0, y, w, 20, { fill: '#fff', r: 4 });
        if (bi) block(ctx, 0, y, X(v), 20, U.blue);
        else {
          block(ctx, 0, y, X(Math.min(v, 50)) - 1, 20, U.blue);
          if (v > 50) hatchRect(ctx, X(50), y, X(Math.min(v, 100)) - X(50), 20, U.red);
          if (v > 100) block(ctx, X(100) + 1, y, X(v) - X(100) - 1, 20, U.blue);
          if (v > 75) T(ctx, '쓰로틀', X(75), y + 32, { weight: 700, color: RED, align: 'center' });
        }
      },
    });
  });

  // ---------- Node.js under limit 1000m: JS main and GC drain one quota ----------
  fast('cpu-node-limit', 2, {
    height: 176, still: 5,
    frame: (ctx, w, h, time) => {
      const t = play(time, 100, 5), cx = [14, w * 0.48, w * 0.72], thr = t >= 50;
      term(ctx, 0, 0, w, h - 2, 'top -H, limit 1000m');
      ['스레드', '상태', 'CPU 시간'].forEach((s, i) => mtext(ctx, s, cx[i], 40, U.muted, { size: 11 }));
      [['JS 메인', DBLUE], ['GC 헬퍼', DPURPLE]].forEach(([s, c], i) => {
        const y = 64 + i * 24;
        mtext(ctx, s, cx[0], y, c, { weight: 700 });
        mtext(ctx, thr ? '쓰로틀' : '실행', cx[1], y, thr ? RED : DARK, { weight: 700 });
        mtext(ctx, `${Math.round(Math.min(t, 50))}ms`, cx[2], y, DARK, { weight: 700 });
      });
      C.line(ctx, [[8, 104.5], [w - 8, 104.5]], U.grid, 1);
      mtext(ctx, `쿼터 ${Math.round(Math.min(t * 2, 100))} / 100ms`, 14, 122, thr ? RED : DARK, { weight: 700 });
      if (thr) { ctx.fillStyle = SOFT[RED]; ctx.fillRect(8, 136, w - 16, 22); mtext(ctx, `50ms에 소진, 쓰로틀 ${Math.round(t - 50)}ms`, 14, 147, RED, { weight: 700 }); }
    },
  });
  vary('cpu-node-limit', 3, {
    height: 176, still: 5,
    frame: (ctx, w, h, time) => {
      const t = play(time, 100, 5), thr = t >= 50, nw = w * 0.34, qx = w * 0.58, Q = { x: qx, y: 40, w: w - qx, h: 80 };
      [['JS 메인 스레드', 14, U.blue, DBLUE], ['GC 헬퍼 스레드', 110, U.purple, DPURPLE]].forEach(([s, y, c, dc], i) => {
        card(ctx, { x: 0, y, w: nw, h: 46, t: s, size: 11 });
        const pts = [[nw, y + 23], [nw + 18, y + 23], [nw + 18, 80 + (i ? 14 : -14)], [qx, 80 + (i ? 14 : -14)]];
        C.arrow(ctx, pts, 1, thr ? U.muted : c, { width: 2, dash: thr ? [4, 3] : null });
        T(ctx, `${Math.round(Math.min(t, 50))}ms`, (nw + 18 + qx) / 2 + 6, 80 + (i ? 28 : -26), { weight: 700, color: dc, align: 'center' });
      });
      card(ctx, { ...Q, t: '쿼터 100ms', s: thr ? '' : `남은 ${Math.round(100 - 2 * t)}ms`, n: thr ? '소진' : '' }, thr ? { fill: SOFT[RED], stroke: RED } : {});
      const bw = Q.w - 24, rem = Math.max(0, 100 - 2 * t) / 100;
      C.box(ctx, Q.x + 12, Q.y + Q.h - 18, bw, 8, { fill: U.cell, stroke: U.cell, r: 3 });
      block(ctx, Q.x + 12, Q.y + Q.h - 18, bw * rem, 8, U.blue);
      if (t >= 60) C.text(ctx, '쓰로틀 50ms', Q.x + Q.w / 2, 140, { size: 12, weight: 700, color: RED, align: 'center', base: 'middle' });
    },
  });
  vary('cpu-node-limit', 4, {
    height: 160, still: 5,
    frame: (ctx, w, h, time) => {
      const t = play(time, 100, 5), rem = Math.max(0, 100 - 2 * t);
      gauge(ctx, w / 2, 106, 72, rem / 100, rem > 0 ? U.blue : RED, `${Math.round(rem)}ms`, 'JS 메인 + GC 헬퍼, 남은 쿼터');
      if (t >= 60) C.text(ctx, '50ms에 소진, 쓰로틀 50ms', w / 2, 146, { size: 12, weight: 700, color: RED, align: 'center', base: 'middle' });
    },
  });

  // ---------- CPU model names ----------
  const MODELS = [
    { name: [['Intel Core', ' '], ['i9', '-'], ['12', ''], ['900', ''], ['K', '']], tags: ['Intel Core PC용', 'i9 등급', '12 세대', '900 모델 번호', 'K 배수 잠금 해제'], node: ['브랜드', '등급', '세대', '모델 번호', '접미사'], big: 'i9, 12세대' },
    { name: [['Intel Xeon', ' '], ['Gold', ' '], ['6', ''], ['3', ''], ['38', '']], tags: ['Intel Xeon 서버용', 'Gold 등급', '6 등급 숫자', '3 세대', '38 모델 번호'], node: ['브랜드', '등급', '등급 숫자', '세대', '모델 번호'], big: 'Gold, 3세대' },
    { name: [['AMD EPYC', ' '], ['9654', '']], tags: ['AMD EPYC 서버용', '9654 모델 번호', '4세대, 코어 96개, 스레드 192개'], node: ['브랜드', '모델 번호'], big: '4세대, 코어 96개' },
  ];
  const PCOL = (i) => (i ? (i % 2 ? DBLUE : U.purple) : DARK);
  fast('cpu-model-name', 2, {
    height: (w) => (w < 480 ? 300 : 236), still: 7,
    frame: (ctx, w, h, time) => {
      const p = play(time, 13, 7);
      term(ctx, 0, 0, w, h - 2, 'lscpu | grep "Model name"');
      let y = 44, idx = 0;
      MODELS.forEach((M) => {
        let x = 14;
        const k0 = clip(p, idx, idx + 0.3);
        ctx.globalAlpha = k0;
        mtext(ctx, 'Model name:', x, y, U.muted);
        x += mw(ctx, 'Model name: ');
        M.name.forEach(([s, sep], i) => {
          ctx.globalAlpha = Math.max(k0 * 0.25, clip(p, idx + i, idx + i + 0.3));
          mtext(ctx, s, x, y, PCOL(i), { weight: 700 }); x += mw(ctx, s, 12, 700);
          if (sep) { mtext(ctx, sep, x, y, U.muted); x += mw(ctx, sep); }
        });
        let tx = 14, ty = y + 26;
        M.tags.forEach((s, i) => {
          ctx.font = U.font(11, 700);
          const cw = ctx.measureText(s).width + 14;
          if (tx + cw > w - 14 && tx > 14) { tx = 14; ty += 26; }
          tagW(ctx, s, tx, ty, PCOL(Math.min(i, M.name.length - 1)) === DARK ? INK : PCOL(Math.min(i, M.name.length - 1)), clip(p, idx + i, idx + i + 0.3));
          tx += cw + 6;
        });
        ctx.globalAlpha = 1;
        idx += M.tags.length;
        y = ty + 34;
      });
    },
  });
  vary('cpu-model-name', 3, {
    height: 236, still: 7,
    frame: (ctx, w, h, time) => {
      const p = play(time, 13, 7), gap = 10, unit = (w - 4 * gap) / 5.6;
      let idx = 0;
      MODELS.forEach((M, r) => {
        const y = r * 80;
        let x = 0;
        M.name.forEach(([s], i) => {
          const nw = i ? unit : unit * 1.6, k = clip(p, idx + i - 0.2, idx + i + 0.2);
          if (i) C.arrow(ctx, [[x - gap, y + 25], [x - 1, y + 25]], clip(p, idx + i - 0.6, idx + i - 0.2), U.blue, { width: 1.5 });
          if (k > 0) { ctx.globalAlpha = k; card(ctx, { x, y, w: nw, h: 50, t: s, s: M.node[i], size: i ? 12 : 11 }, i ? { fill: U.accentSoft, stroke: U.accentLine } : {}); ctx.globalAlpha = 1; }
          x += nw + gap;
        });
        if (r === 2 && p >= idx + 2) T(ctx, '4세대, 코어 96개, 스레드 192개', x + 4, y + 25, { weight: 700, color: DBLUE });
        idx += M.tags.length;
      });
    },
  });
  vary('cpu-model-name', 4, {
    height: 196, still: 4,
    frame: (ctx, w, h, time) => {
      const p = play(time, 3, 4);
      MODELS.forEach((M, r) => {
        const y = r * 64, k = clip(p, r, r + 0.4);
        if (k <= 0) return;
        ctx.globalAlpha = k;
        mtext(ctx, M.name.map(([s, sep]) => s + sep).join(''), 0, y + 8, U.muted, { size: 12 });
        C.text(ctx, M.big, 0, y + 34, { size: 24, weight: 700, color: DBLUE, base: 'middle' });
        ctx.globalAlpha = 1;
      });
    },
  });

  // ---------- one core without and with SMT ----------
  const HT = [
    { run: { A: [[0, 15], [30, 45]], B: [[64, 79], [94, 100]] }, mem: { A: [[15, 30], [45, 60]], B: [[79, 94]] }, queue: { A: [[60, 100]], B: [[0, 64]] }, sw: [60, 64], busy: 50, tone: ORANGE },
    { run: { A: [[0, 15], [30, 45], [60, 75], [90, 100]], B: [[20, 32], [50, 58], [78, 90]] }, mem: { A: [[15, 30], [45, 60], [75, 90]], B: [[0, 20], [32, 50], [58, 78], [90, 100]] }, queue: {}, busy: 85, tone: DBLUE },
  ];
  const inAny = (list, t) => (list || []).some(([a, b]) => t >= a && t < b);
  const TONE = { A: U.blue, B: U.purple };
  HT.forEach((H, hi) => {
    const id = `cpu-ht#${hi + 1}`;
    const runner = (t) => (H.sw && t >= H.sw[0] && t < H.sw[1] ? 'sw' : inAny(H.run.A, t) ? 'A' : inAny(H.run.B, t) ? 'B' : null);
    // v2: the core as a machine. A and B are chips in logical-CPU seats (B waits in the run queue without SMT);
    // a stalled thread keeps its seat with a dashed line to memory, and the execution unit shows who computes.
    vary(id, 2, {
      height: 214, still: 6,
      frame: (ctx, w, h, time) => {
        const t = Math.min(play(time, 100, 6), 99.9), r = runner(t);
        const qw = hi ? 0 : Math.min(84, w * 0.22), mw = Math.min(84, w * 0.22), cx0 = qw ? qw + 10 : 0, cx1 = w - mw - 10;
        const seats = hi ? ['논리 CPU 0', '논리 CPU 1'] : ['논리 CPU 0'], sy = 38, sh = 54, gap = 8;
        const swd = (cx1 - cx0 - 20 - gap * (seats.length - 1)) / seats.length;
        C.box(ctx, cx0, 14, cx1 - cx0, 168, { fill: U.plot, r: 10 });
        T(ctx, '코어', cx0 + 10, 28, { weight: 700, color: DARK });
        const seatX = (i) => cx0 + 10 + i * (swd + gap);
        seats.forEach((n, i) => { C.box(ctx, seatX(i), sy, swd, sh, { r: 6 }); T(ctx, n, seatX(i) + 8, sy + 11, { color: U.muted }); });
        // Execution unit: coloured by the computing thread, hatched while nobody computes.
        const ex = { x: cx0 + 10, y: 108, w: cx1 - cx0 - 20, h: 62 };
        if (r) { ctx.fillStyle = r === 'sw' ? RED : TONE[r]; ctx.beginPath(); ctx.roundRect(ex.x, ex.y, ex.w, ex.h, 8); ctx.fill(); }
        else hatchRect(ctx, ex.x, ex.y, ex.w, ex.h, '#adb5bd');
        C.text(ctx, '실행 유닛', ex.x + ex.w / 2, ex.y + 18, { size: 11, weight: 700, color: r ? '#fff' : INK, align: 'center', base: 'middle' });
        C.text(ctx, r === 'sw' ? '교체' : r ? `${r} 계산` : '대기', ex.x + ex.w / 2, ex.y + 42, { size: 15, weight: 700, color: r ? '#fff' : INK, align: 'center', base: 'middle' });
        // Memory on the right.
        C.box(ctx, w - mw, 40, mw, 130, { r: 8 });
        T(ctx, '메모리', w - mw / 2, 60, { weight: 700, color: DARK, align: 'center' });
        if (qw) { C.box(ctx, 0, 40, qw, 128, { dash: [3, 3], r: 8 }); T(ctx, '대기열', qw / 2, 54, { color: U.muted, align: 'center' }); }
        // Where each thread sits now: its seat, or the run queue without SMT.
        const at = (s) => {
          if (hi) return { x: seatX(s === 'A' ? 0 : 1) + swd / 2, y: sy + 34 };
          const onCore = s === 'A' ? t < 60 : t >= 64;
          return onCore ? { x: seatX(0) + swd / 2, y: sy + 34 } : { x: qw / 2, y: s === 'A' ? 120 : 96 };
        };
        ['A', 'B'].forEach((s) => {
          const q = at(s), mem = inAny(H.mem[s], t), run = r === s;
          if (mem) { C.dashed(ctx, q.x + 14, q.y, w - mw, s === 'A' ? 110 : 140, '#868e96'); T(ctx, `${s} 대기`, w - mw / 2, s === 'A' ? 110 : 140, { weight: 700, color: TONE[s], align: 'center' }); }
          if (run) C.arrow(ctx, [[q.x, q.y + 13], [q.x, ex.y - 2]], 1, TONE[s], { width: 1.6 });
          ctx.beginPath(); ctx.arc(q.x, q.y, 12, 0, Math.PI * 2);
          ctx.fillStyle = mem || (!hi && inAny(H.queue[s], t)) ? '#fff' : TONE[s]; ctx.fill();
          ctx.strokeStyle = !hi && inAny(H.queue[s], t) ? U.orange : TONE[s]; ctx.lineWidth = 2; ctx.stroke();
          C.text(ctx, s, q.x, q.y + 0.5, { size: 12, weight: 700, color: mem || (!hi && inAny(H.queue[s], t)) ? TONE[s] : '#fff', align: 'center', base: 'middle' });
        });
        // The share of time the execution unit computed, once the 100ns are over.
        if (play(time, 100, 6) >= 100) T(ctx, `코어 사용 약 ${H.busy}%`, w, 200, { size: 12, weight: 700, color: H.tone, align: 'right' });
        T(ctx, `${Math.round(t)}ns`, 0, 200, { color: U.muted });
      },
    });
    vary(id, 3, {
      height: 300, still: 6,
      frame: (ctx, w, h, time) => {
        const t = play(time, 100, 6), Y = (v) => 44 + v * 2.2, X = seqCols(ctx, w, ['스레드 A', '코어', '스레드 B'], Y(100));
        ctx.save(); ctx.beginPath(); ctx.rect(0, 0, w, Y(t)); ctx.clip();
        [['A', 0], ['B', 2]].forEach(([s, c]) => {
          (H.mem[s] || []).forEach(([a, b]) => C.dashed(ctx, X(c), Y(a), X(c), Y(b), '#868e96'));
          (H.queue[s] || []).forEach(([a, b]) => { ctx.fillStyle = '#ffd8a8'; ctx.fillRect(X(c) - 3, Y(a), 6, Y(b) - Y(a)); });
          H.run[s].forEach(([a, b]) => { ctx.fillStyle = TONE[s]; ctx.fillRect(X(c) - 7, Y(a), 14, Y(b) - Y(a)); });
        });
        for (let v = 0; v < 100; v += 1) {
          const r = runner(v);
          if (r === 'sw') { ctx.fillStyle = U.red; ctx.fillRect(X(1) - 9, Y(v), 18, Y(v + 1) - Y(v) + 0.6); }
          else if (r) { ctx.fillStyle = TONE[r]; ctx.fillRect(X(1) - 9, Y(v), 18, Y(v + 1) - Y(v) + 0.6); }
          else { ctx.fillStyle = C.hatch(ctx, '#adb5bd'); ctx.fillRect(X(1) - 9, Y(v), 18, Y(v + 1) - Y(v) + 0.6); }
        }
        ctx.restore();
        if (hi) smsg(ctx, X, 2, 1, Y(20) + 6, 'B 계산', DPURPLE, clip(t, 20, 26));
        else smsg(ctx, X, 1, 2, Y(62), '교체', RED, clip(t, 60, 66));
        T(ctx, '메모리 대기', X(0) + 12, Y(22), { color: U.muted });
        if (!hi && t > 20) T(ctx, '차례 대기', X(2) + 12, Y(30), { weight: 700, color: ORANGE });
        if (t >= 100) C.text(ctx, `코어 사용 약 ${H.busy}%`, w / 2, h - 12, { size: 13, weight: 700, color: H.tone, align: 'center', base: 'middle' });
      },
    });
    // v4: the core's 100ns as 20 cells of 5ns, filled left to right by what the execution unit did.
    vary(id, 4, {
      height: 150, still: 6,
      frame: (ctx, w, h, time) => {
        const t = play(time, 100, 6), n = 20, gap = 3, cw = (w - gap * (n - 1)) / n, y = 72, ch = Math.min(34, cw * 1.6);
        let busy = 0;
        for (let i = 0; i < n; i++) {
          const x = i * (cw + gap);
          if (t < i * 5 + 5) { C.box(ctx, x, y, cw, ch, { r: 3 }); continue; }
          const rr = runner(i * 5 + 2.5);
          if (rr && rr !== 'sw') busy++;
          if (rr) { ctx.fillStyle = rr === 'sw' ? RED : TONE[rr]; ctx.beginPath(); ctx.roundRect(x, y, cw, ch, 3); ctx.fill(); }
          else hatchRect(ctx, x, y, cw, ch, '#adb5bd');
        }
        big(ctx, '계산한 칸', `${busy}칸`, 0, 18, t >= 100 ? H.tone : DARK, { size: 30 });
        T(ctx, '20칸 = 100ns', w, 18, { color: U.muted, align: 'right' });
        T(ctx, '0', 0, y + ch + 14, { color: U.muted });
        T(ctx, '100ns', w, y + ch + 14, { color: U.muted, align: 'right' });
      },
    });
  });

  // ---------- ELU against CPU utilisation at one load ----------
  const LOADS = [{ busy: 1, elu: 0.11, core: 12, cpu: 6 }, { busy: 5, elu: 0.51, core: 54, cpu: 27 }, { busy: 9, elu: 0.90, core: 96, cpu: 48 }];
  const eluCol = (e) => (e > 0.8 ? RED : DBLUE);
  const eluGauge = (ctx, w, k, elu, cpu, label, digits = 0) => {
    const r = Math.min(64, w * 0.18), cx = r + 10;
    gauge(ctx, cx, 104, r, elu * k, eluCol(elu), (elu * k).toFixed(2), label);
    big(ctx, 'CPU 사용률, request 2000m', `${(cpu * k).toFixed(digits)}%`, cx + r + 30, 34, DARK, { size: 32 });
  };
  LOADS.forEach((L, li) => {
    const id = `cpu-elu#${li + 1}`, e = L.elu.toFixed(2);
    fast(id, 2, {
      height: 180, still: 5,
      frame: (ctx, w, h, time) => {
        const p = play(time, 4, 5);
        term(ctx, 0, 0, w, h - 2, `요청마다 계산 ${L.busy}ms`);
        logRows(ctx, 14, 34, w - 28, p, [
          { at: 0, text: '$ node server.js' },
          { at: 0.6, text: `ELU ${e}`, col: eluCol(L.elu), right: '이벤트 루프' },
          { at: 1.1, text: `ELU ${e}`, col: eluCol(L.elu), right: '이벤트 루프' },
          { at: 1.9, text: '$ top' },
          { at: 2.5, text: `node    %CPU ${L.core}.0`, col: DPURPLE, right: 'request 1000m' },
          { at: 3.1, text: `HPA cpu ${L.cpu}%/70%`, col: DARK, right: 'request 2000m', hi: INK },
        ], 22);
      },
    });
    vary(id, 3, {
      height: 194, still: 4.5,
      frame: (ctx, w, h, time) => {
        const p = play(time, 4, 4.5), nw = w * 0.27, y = 44, nh = 50;
        const R = { x: 0, y, w: nw, h: nh, t: '요청', s: '10ms마다' }, CB = { x: (w - nw) / 2, y, w: nw, h: nh, t: '콜백', s: `계산 ${L.busy}ms` };
        const EW = { x: w - nw, y, w: nw, h: nh, t: 'epoll_wait', s: `대기 ${10 - L.busy}ms`, size: 11 }, my = y + nh / 2, cx = (b) => b.x + b.w / 2;
        const show = (b, k, o) => { if (k > 0) { ctx.globalAlpha = k; card(ctx, b, o); ctx.globalAlpha = 1; } };
        show(R, clip(p, 0, 0.3));
        C.arrow(ctx, [[nw, my], [CB.x, my]], clip(p, 0.3, 0.8), U.blue, { width: 1.8 });
        show(CB, clip(p, 0.8, 1.1), { fill: JSFILL, stroke: JSLINE });
        C.arrow(ctx, [[CB.x + nw, my], [EW.x, my]], clip(p, 1.1, 1.6), U.muted, { width: 1.8 });
        show(EW, clip(p, 1.6, 1.9), { fill: U.cell });
        C.arrow(ctx, [[cx(EW), y], [cx(EW), 18], [cx(CB) + 12, 18], [cx(CB) + 12, y]], clip(p, 1.9, 2.5), U.muted, { width: 1.5 });
        if (p >= 2.5) T(ctx, '다음 요청', (cx(EW) + cx(CB)) / 2, 8, { weight: 700, color: U.muted, align: 'center' });
        const by = 132, bw = (w - 12) / 2;
        C.arrow(ctx, [[cx(CB) - 10, y + nh], [cx(CB) - 10, 116], [bw / 2, 116], [bw / 2, by]], clip(p, 2.6, 3.1), U.blue, { width: 1.5 });
        C.arrow(ctx, [[cx(CB) + 10, y + nh], [cx(CB) + 10, 116], [bw + 12 + bw / 2, 116], [bw + 12 + bw / 2, by]], clip(p, 2.6, 3.1), U.purple, { width: 1.5 });
        show({ x: 0, y: by, w: bw, h: 50, t: `ELU ${e}`, s: '이벤트 루프' }, clip(p, 3.1, 3.5), L.elu > 0.8 ? { fill: SOFT[RED], stroke: RED } : {});
        show({ x: bw + 12, y: by, w: bw, h: 50, t: `CPU ${L.cpu}%`, s: 'request 2000m' }, clip(p, 3.1, 3.5));
      },
    });
    vary(id, 4, {
      height: 136, still: 4,
      frame: (ctx, w, h, time) => eluGauge(ctx, w, ease(play(time, 1, 4), 0, 1), L.elu, L.cpu, 'ELU'),
    });
  });

  // ---------- alternatives ----------
  fast('cpu-nolimit', 2, {
    height: 170, still: 4.5,
    frame: (ctx, w, h, time) => {
      const p = play(time, 4, 4.5);
      term(ctx, 0, 0, w, h - 2, '파드 안');
      logRows(ctx, 14, 34, w - 28, p, [
        { at: 0, text: '$ cat cpu.max' }, { at: 0.6, text: 'max 100000', col: DARK, right: '쿼터 없음' },
        { at: 1.4, text: '$ node -p "os.availableParallelism()"' }, { at: 2.2, text: '12', col: RED, right: '노드 vCPU' },
        { at: 3, text: '워커 12개', col: RED, hi: RED },
      ], 22);
    },
  });
  vary('cpu-nolimit', 3, {
    height: (w) => chainGeo(w, 6).bottom + 52, still: 7,
    frame: (ctx, w, h, time) => {
      const p = play(time, 7, 7);
      const G = chain(ctx, w, [
        { t: '요청' }, { t: '메인 스레드', js: true }, { t: '실행 대기열' }, { t: '스케줄러', s: 'cpu.weight' },
        { t: '쿼터 없음', s: 'cpu.max = max', skip: true }, { t: 'vCPU 12개', s: '모두 사용', lit: true },
      ], p);
      if (p >= 6.2) { ctx.globalAlpha = clip(p, 6.2, 6.6); card(ctx, { x: 0, y: G.bottom + 12, w: Math.min(w, 220), h: 38, t: '헬퍼 스레드', s: '워커 12개', sc: RED }, { stroke: RED, fill: SOFT[RED] }); ctx.globalAlpha = 1; }
    },
  });
  vary('cpu-nolimit', 4, {
    height: 130, still: 4,
    frame: (ctx, w, h, time) => {
      const p = play(time, 1, 4), n = Math.round(12 * ease(p, 0, 0.8));
      big(ctx, 'Node.js 워커 수 = 노드 vCPU', `${n}개`, 0, 12, n > 1 ? RED : DARK);
      T(ctx, 'cpu.max = max', w, 12, { weight: 700, color: U.muted, align: 'right' });
      cells(ctx, 0, 100, Math.min(w, 360), 12, n, U.red, 18);
    },
  });

})();
