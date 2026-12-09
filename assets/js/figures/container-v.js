// Versions v2..v4 of the container post figures (v1 is container.js). v2 real output (terminal, strace, tree),
// v3 flow (sequence, node graph), v4 one metric. Keys are "figure#scene" for figures split by data-scene.
(() => {
  const U = hwa.ui, C = hwa.cv;
  const clip = (t, a, b) => Math.max(0, Math.min(1, (t - a) / (b - a)));
  const lerp = (a, b, k) => a + (b - a) * k;
  const play = (time, T, sec, hold = 2.6) => Math.min((time % (sec + hold)) / sec, 1) * T;
  const vary = (id, n, o) => hwa.variant(id, n, o);
  // Terminal versions play 1.3 times faster than the shared pace.
  const fast = (id, n, o) => vary(id, n, { ...o, still: o.still / 1.3, frame: (ctx, w, h, t, say) => o.frame(ctx, w, h, t * 1.3, say) });
  const RED = U.tones.bad[1], INK = '#495057', B = U.blue, P = U.purple, O = U.orange, M = U.muted;
  const SOFT = { [B]: '#e7f5ff', [P]: '#f3f0ff', [INK]: '#f1f3f5', [O]: '#fff4e6', [RED]: '#fff5f5' };
  const MONO = (size = 12, weight = 500) => `${weight} ${size}px "JetBrains Mono", ui-monospace, Menlo, monospace`;
  const mtext = (ctx, s, x, y, col, { size = 12, weight = 500, align = 'left' } = {}) => {
    ctx.font = MONO(size, weight); ctx.fillStyle = col; ctx.textAlign = align; ctx.textBaseline = 'middle'; ctx.fillText(s, x, y);
  };
  const dots = (p) => '.'.repeat(1 + (Math.floor(p * 3) % 3));
  const tw = (ctx, s, size, weight = 700) => { ctx.font = U.font(size, weight); return ctx.measureText(s).width; };

  // ---------- v2 parts: a light terminal window and its log lines ----------
  const term = (ctx, x, y, w, h, title) => {
    C.box(ctx, x, y, w, h, { r: 8 });
    ctx.fillStyle = U.plot; ctx.fillRect(x + 1, y + 1, w - 2, 22);
    C.line(ctx, [[x, y + 23.5], [x + w, y + 23.5]], U.grid, 1);
    [0, 1, 2].forEach((i) => { ctx.beginPath(); ctx.arc(x + 13 + i * 11, y + 12, 3.2, 0, Math.PI * 2); ctx.fillStyle = '#ced4da'; ctx.fill(); });
    if (title) C.text(ctx, title, x + w / 2, y + 12.5, { size: 11, weight: 600, color: M, align: 'center', base: 'middle' });
  };
  // rows: { at, text, col, run?, end?, wait?, hi?, right? }. A run row shows run... until end. A wait row grows a hatched bar.
  const logRows = (ctx, x, y, w, p, rows, lh = 20) => {
    let i = 0;
    rows.forEach((r) => {
      if (p < r.at) return;
      const yy = y + i * lh + lh / 2;
      i++;
      ctx.globalAlpha = clip(p, r.at, r.at + 0.25);
      if (r.hi && (r.end === undefined || p >= r.end)) { ctx.fillStyle = SOFT[r.hi]; ctx.fillRect(x - 6, yy - lh / 2 + 1, w + 12, lh - 2); }
      if (r.wait) {
        mtext(ctx, r.text, x, yy, O, { weight: 700 });
        ctx.font = MONO(12, 700);
        const x0 = x + ctx.measureText(r.text).width + 8, full = Math.min(120, w - (x0 - x) - 4), ww = full * clip(p, r.at, r.end);
        if (ww > 1) { ctx.fillStyle = C.hatch(ctx, O); ctx.fillRect(x0, yy - 5, ww, 10); ctx.strokeStyle = O; ctx.lineWidth = 1; ctx.strokeRect(x0 + 0.5, yy - 4.5, ww - 1, 9); }
      } else {
        const running = r.end !== undefined && p < r.end;
        mtext(ctx, running ? r.run + dots(p) : r.text, x, yy, running ? M : r.col || INK, { weight: running ? 500 : 700 });
        if (r.right && !running) mtext(ctx, r.right, x + w, yy, M, { size: 11, align: 'right' });
      }
      ctx.globalAlpha = 1;
    });
  };
  // Rows step in every gap seconds unless a row names its own time.
  const termV = (key, title, rows, gap = 0.4) => {
    let t = 0;
    const R = rows.map((r) => { const o = typeof r === 'string' ? { text: r } : { ...r }; o.at = o.at ?? t; t = (o.end ?? o.at) + gap; return o; });
    const sec = t + 0.3;
    fast(key, 2, {
      height: 32 + R.length * 20 + 12, still: sec,
      frame: (ctx, w, h, time) => { term(ctx, 0, 0, w, h - 2, title); logRows(ctx, 14, 32, w - 28, play(time, sec, sec), R); },
    });
  };
  const cmd = (text, o) => ({ text, col: B, ...o });

  // ---------- v3 parts: sequence diagram and node graph ----------
  const seqCols = (ctx, w, names, bottom) => {
    const n = names.length, X = (c) => (w / n) * (c + 0.5), bw = Math.min(w / n - 10, 130);
    names.forEach((s, c) => {
      C.line(ctx, [[X(c), 30], [X(c), bottom]], '#dee2e6', 1);
      C.card(ctx, { x: X(c) - bw / 2, y: 2, w: bw, h: 28, t: s, size: 11 });
    });
    return X;
  };
  const cross = (ctx, x, y, col = RED, r = 5) => { C.line(ctx, [[x - r, y - r], [x + r, y + r]], col, 2.2); C.line(ctx, [[x - r, y + r], [x + r, y - r]], col, 2.2); };
  const labelAt = (ctx, s, x, y, col, align = 'center') => {
    const sw = tw(ctx, s, 11), x0 = align === 'center' ? x - sw / 2 : align === 'right' ? x - sw : x;
    ctx.fillStyle = '#fff'; ctx.fillRect(x0 - 3, y - 8, sw + 6, 15);
    C.text(ctx, s, x, y, { size: 11, weight: 700, color: col, align, base: 'middle' });
  };
  // items: ['m', a, b, y, text, col, at, dash] message, ['cut', a, b, y, text, col, at] blocked message,
  // ['act', c, y0, y1, col, at, end] activation, ['wait', c, y0, y1, at, end, label] hatched wait, ['note', c, y, text, col, at, align].
  const seqV = (key, height, cols, items) => {
    const sec = Math.max(...items.map((it) => (it[0] === 'note' || it[0] === 'wait' ? it[5] : it[6]))) + 0.6;
    vary(key, 3, {
      height, still: sec,
      frame: (ctx, w, h, time) => {
        const p = play(time, sec, sec), X = seqCols(ctx, w, cols, h - 4);
        items.forEach((it) => {
          const kind = it[0];
          if (kind === 'm' || kind === 'cut') {
            const [, a, b, y, s, col, at, dash] = it, k = clip(p, at, at + 0.45);
            if (kind === 'm') { if (k > 0) { const dir = b > a ? 1 : -1, x0 = X(a) + 7 * dir, x1 = X(b) - 7 * dir; C.arrow(ctx, [[x0, y], [x1, y]], k, col, { width: 1.6, dash: dash ? [4, 3] : null }); if (k > 0.4) { ctx.globalAlpha = clip(k, 0.4, 0.9); labelAt(ctx, s, (x0 + x1) / 2, y - 9, col); ctx.globalAlpha = 1; } } return; }
            if (k <= 0) return;
            const dir = b > a ? 1 : -1, x0 = X(a) + 7 * dir, x1 = X(b) - 34 * dir;
            C.line(ctx, C.pathAt([[x0, y], [x1, y]], k), col, 1.6);
            if (k >= 1) cross(ctx, x1 + 9 * dir, y, col);
            if (k > 0.4) labelAt(ctx, s, (x0 + x1) / 2, y - 9, col);
          } else if (kind === 'act') {
            const [, c, y0, y1, col, at, end] = it, yy = lerp(y0, y1, clip(p, at, end));
            if (yy > y0) { ctx.fillStyle = SOFT[col] || '#fff'; ctx.fillRect(X(c) - 6, y0, 12, yy - y0); ctx.strokeStyle = col; ctx.lineWidth = 1; ctx.strokeRect(X(c) - 5.5, y0 + 0.5, 11, yy - y0 - 1); }
          } else if (kind === 'wait') {
            const [, c, y0, y1, at, end, s] = it, k = clip(p, at, end);
            if (k > 0) { ctx.fillStyle = C.hatch(ctx, O); ctx.fillRect(X(c) - 4, y0, 8, (y1 - y0) * k); }
            if (k > 0.3 && s) C.text(ctx, s, X(c) + 10, (y0 + y1) / 2, { size: 11, weight: 700, color: O, base: 'middle' });
          } else {
            const [, c, y, s, col, at, align = 'center'] = it, k = clip(p, at, at + 0.3);
            if (k <= 0) return;
            ctx.globalAlpha = k;
            labelAt(ctx, s, X(c) + (align === 'left' ? 12 : align === 'right' ? -12 : 0), y, col, align);
            ctx.globalAlpha = 1;
          }
        });
      },
    });
  };
  // Node graph. nodes: { id: [fx, y, text, { at, red, dash, col }] }, red is the time the node turns red.
  // edges: [from, to, text, col, at, { dash, cut, bend, side }]; bend routes down to that y and back up.
  const NH = 30;
  const geo = (ctx, w, [fx, y, t, o = {}]) => {
    const nw = tw(ctx, t, 11.5) + 20, x = Math.max(1, Math.min(w - nw - 1, fx * w - nw / 2));
    return { x, y, w: nw, h: NH, cx: x + nw / 2, cy: y + NH / 2, t, o };
  };
  const ends = (A, Bn, o) => {
    if (o.bend !== undefined) return [[A.cx, A.y + A.h], [A.cx, o.bend], [Bn.cx, o.bend], [Bn.cx, Bn.y + Bn.h]];
    if (Math.abs(A.cy - Bn.cy) < 4) { const d = Bn.cx > A.cx ? 1 : -1; return [[d > 0 ? A.x + A.w : A.x, A.cy], [d > 0 ? Bn.x : Bn.x + Bn.w, Bn.cy]]; }
    const d = Bn.cy > A.cy ? 1 : -1;
    return [[A.cx, d > 0 ? A.y + A.h : A.y], [Bn.cx, d > 0 ? Bn.y : Bn.y + Bn.h]];
  };
  const graphV = (key, height, nodes, edges) => {
    const sec = Math.max(...edges.map((e) => (e[4] || 0) + 0.5), ...Object.values(nodes).map((n) => Math.max(n[3]?.at || 0, n[3]?.red || 0) + 0.3)) + 0.4;
    vary(key, 3, {
      height, still: sec,
      frame: (ctx, w, h, time) => {
        const p = play(time, sec, sec), G = {};
        Object.entries(nodes).forEach(([id, n]) => { G[id] = geo(ctx, w, n); });
        edges.forEach(([a, b, s, col = INK, at = 0, o = {}]) => {
          const A = G[a], Bn = G[b], pts = ends(A, Bn, o), k = clip(p, at, at + 0.5);
          if (k <= 0 || p < (A.o.at || 0)) return;
          if (o.cut) {
            const q = C.pathAt(pts, 0.62 * k);
            C.line(ctx, q, col, 1.8);
            if (k >= 1) { const [x, y] = q[q.length - 1]; cross(ctx, x + 6, y, col); }
          } else C.arrow(ctx, pts, k, col, { width: 1.8, dash: o.dash ? [4, 3] : null });
          if (!s || k < 0.5) return;
          ctx.globalAlpha = clip(k, 0.5, 0.9);
          if (o.bend !== undefined) labelAt(ctx, s, (pts[1][0] + pts[2][0]) / 2, o.bend - 10, col);
          else {
            const [p0, p1] = [pts[0], pts[pts.length - 1]], mx = (p0[0] + p1[0]) / 2, my = (p0[1] + p1[1]) / 2;
            if (Math.abs(p1[0] - p0[0]) > Math.abs(p1[1] - p0[1])) labelAt(ctx, s, mx, my - (o.up || 10), col);
            else labelAt(ctx, s, mx + (o.side === 'l' ? -8 : 8), my, col, o.side === 'l' ? 'right' : 'left');
          }
          ctx.globalAlpha = 1;
        });
        Object.values(G).forEach((g) => {
          const o = g.o, k = clip(p, o.at || 0, (o.at || 0) + 0.3), red = o.red !== undefined && p >= o.red;
          if (k <= 0) return;
          ctx.globalAlpha = k;
          C.box(ctx, g.x, g.y, g.w, g.h, { fill: red ? SOFT[RED] : '#fff', stroke: red ? RED : o.dash ? U.now : o.col || '#ced4da', dash: o.dash ? [4, 3] : null, r: 6 });
          if (red) { ctx.save(); ctx.beginPath(); ctx.roundRect(g.x + 0.5, g.y + 0.5, g.w - 1, g.h - 1, 6); ctx.fillStyle = C.hatch(ctx, '#ffa8a8'); ctx.fill(); ctx.restore(); }
          C.text(ctx, g.t, g.cx, g.cy + 0.5, { size: 11.5, weight: 700, color: red ? RED : o.dash ? M : o.col || INK, align: 'center', base: 'middle' });
          ctx.globalAlpha = 1;
        });
      },
    });
  };

  // ---------- v4 parts: big numbers ----------
  const big = (ctx, label, value, x, y, col, size = 40) => {
    C.text(ctx, label, x, y, { size: 12, weight: 600, color: M, base: 'middle' });
    C.text(ctx, value, x, y + 14 + size / 2, { size, weight: 700, color: col, base: 'middle' });
  };
  const bigV = (key, height, sec, draw) => vary(key, 4, { height, still: sec, frame: (ctx, w, h, time) => draw(ctx, w, h, play(time, sec, sec)) });
  // Two numbers with an arrow: the same thing seen from two sides.
  const pairV = (key, [l1, v1, c1], [l2, v2, c2], extra) => bigV(key, extra ? 130 : 84, 2.4, (ctx, w, h, p) => {
    const x2 = Math.round(w * 0.52), y = 12;
    big(ctx, l1, v1, 0, y, c1);
    const k = clip(p, 0.5, 1.2);
    C.arrow(ctx, [[x2 - 40, y + 34], [x2 - 10, y + 34]], k, M, { width: 2 });
    if (p >= 1.2) { ctx.globalAlpha = clip(p, 1.2, 1.5); big(ctx, l2, v2, x2, y, c2); ctx.globalAlpha = 1; }
    if (extra) extra(ctx, w, h, p);
  });
  const cells = (ctx, x, y, w, n, filled, col, { hh = 18, mark } = {}) => {
    const cw = w / n;
    for (let i = 0; i < n; i++) {
      const f = Math.max(0, Math.min(1, filled - i));
      C.box(ctx, x + i * cw + 1, y, cw - 3, hh, { r: 3 });
      if (f > 0) { ctx.fillStyle = col; ctx.fillRect(x + i * cw + 1.5, y + 0.5, (cw - 4) * f, hh - 1); }
    }
    if (mark) C.line(ctx, [[x + w - 1, y - 6], [x + w - 1, y + hh + 6]], mark, 2);
  };

  // =============== namespace ===============
  termV('container-ns#1', '호스트', [
    cmd('$ ps -e'), '   1 systemd', ' 812 containerd', { text: '4321 node', hi: B }, { text: '4350 node', hi: B },
    cmd('$ docker exec web ps', { at: 2.2 }), { text: '   1 node', col: B, right: '= 4321', hi: B }, { text: '  30 node', col: B, right: '= 4350', hi: B },
  ], 0.25);
  seqV('container-ns#1', 196, ['호스트', 'PID namespace', '컨테이너'], [
    ['m', 0, 1, 62, '4321 node', B, 0.2], ['m', 1, 2, 62, '1 node', B, 0.8],
    ['m', 0, 1, 110, '4350 node', B, 1.4], ['m', 1, 2, 110, '30 node', B, 2.0],
    ['cut', 0, 1, 160, '1 systemd', M, 2.6],
  ]);
  pairV('container-ns#1', ['호스트 PID', '4321', INK], ['컨테이너 PID', '1', B]);

  termV('container-ns#2', '호스트', [
    cmd('$ ip -br addr'), 'eth0      192.168.0.10', 'cni0      브리지', { text: 'veth3a2f@if2', hi: B },
    cmd('$ nsenter -t 4321 -n ip -br addr', { at: 2 }), { text: 'eth0      10.244.1.5', col: B, hi: B },
    cmd('$ nsenter -t 4321 -n ss -ltn'), { text: 'LISTEN  *:8080', col: B, right: 'node', hi: B },
  ], 0.3);
  seqV('container-ns#2', 196, ['eth0', 'cni0', 'veth3a2f', '컨테이너 eth0'], [
    ['m', 0, 1, 62, '10.244.1.5', B, 0.2], ['m', 1, 2, 98, '브리지', B, 0.9], ['m', 2, 3, 134, 'veth', B, 1.6],
    ['act', 3, 140, 176, B, 2.0, 2.4], ['note', 3, 186, 'node :8080', B, 2.4],
  ]);
  bigV('container-ns#2', 124, 3, (ctx, w, h, p) => {
    big(ctx, '컨테이너 eth0', p >= 2.4 ? '10.244.1.5' : '-', 0, 12, B, 34);
    const hops = ['eth0', 'cni0', 'veth3a2f', 'eth0'], n = Math.floor(clip(p, 0, 2.4) * 4.01 / 1);
    let x = 0;
    hops.forEach((s, i) => {
      const on = i < Math.max(1, n), sw = tw(ctx, s, 11) + 16;
      if (i) C.arrow(ctx, [[x - 14, 100], [x - 3, 100]], on ? 1 : 0, M, { width: 1.2 });
      C.box(ctx, x, 88, sw, 24, { fill: on ? SOFT[B] : '#fff', stroke: on ? B : U.grid, r: 6 });
      C.text(ctx, s, x + sw / 2, 100.5, { size: 11, weight: 700, color: on ? B : M, align: 'center', base: 'middle' });
      x += sw + 18;
    });
  });

  // =============== cgroup ===============
  termV('container-cgroup#1', '노드', [
    cmd('$ tree /sys/fs/cgroup/kubepods.slice'),
    { text: 'kubepods.slice', right: 'kubelet' },
    { text: '└─ kubepods-pod1a2b.slice', right: '파드, kubelet' },
    { text: '   └─ cri-containerd-9f3c.scope', col: B, right: 'runc', hi: B },
    '      ├─ memory.max', '      ├─ cpu.max', '      └─ cgroup.procs',
  ], 0.35);
  seqV('container-cgroup#1', 196, ['kubelet', 'runc', '/sys/fs/cgroup'], [
    ['m', 0, 2, 62, 'mkdir kubepods.slice', INK, 0.2], ['m', 0, 2, 100, 'mkdir pod1a2b.slice', INK, 0.8],
    ['m', 1, 2, 138, 'mkdir 9f3c.scope', B, 1.4], ['note', 2, 176, 'cgroup 3개', B, 2.0, 'right'],
  ]);
  bigV('container-cgroup#1', 116, 2.6, (ctx, w, h, p) => {
    const names = ['kubepods.slice', 'pod1a2b.slice', '9f3c.scope'], n = names.filter((s, i) => p >= 0.3 + i * 0.6).length;
    big(ctx, 'cgroup = 디렉터리', `${n}개`, 0, 12, B);
    const L = Math.min(150, w * 0.42);
    names.forEach((s, i) => {
      if (i >= n) return;
      const x = L + i * 12, y = 8 + i * 30;
      C.box(ctx, x, y, w - x - i * 12, 100 - i * 36, { fill: i === 2 ? '#fff' : i ? '#f1f3f5' : U.plot, stroke: i === 2 ? B : '#ced4da', r: 6 });
      C.text(ctx, s, x + 8, y + 14, { size: 11, weight: 700, color: i === 2 ? B : U.strong, base: 'middle' });
    });
  });

  termV('container-cgroup#3', 'runc', [
    '# mkdir 9f3c.scope', '# echo 4321 > cgroup.procs',
    cmd('# echo 1073741824 > memory.max', { hi: B, at: 0.6 }), cmd('# echo "100000 100000" > cpu.max', { hi: B }),
    { text: '# exec 앱', col: B, run: '# exec 앱', end: 2.4, at: 1.8 },
  ], 0.5);
  graphV('container-cgroup#3', 224, {
    a: [0.5, 4, 'mkdir 9f3c.scope'], b: [0.5, 48, 'cgroup.procs  4321', { at: 0.4 }],
    c: [0.5, 92, 'memory.max  1073741824', { at: 0.9, col: B }], d: [0.5, 136, 'cpu.max  100000 100000', { at: 1.4, col: B }],
    e: [0.5, 184, 'exec 앱', { at: 2.0, col: B }],
  }, [['a', 'b', '', M, 0.2], ['b', 'c', '', M, 0.7], ['c', 'd', '', B, 1.2], ['d', 'e', '앱 시작', B, 1.7]]);
  bigV('container-cgroup#3', 126, 2.6, (ctx, w, h, p) => {
    const x2 = Math.round(w * 0.5);
    if (p >= 0.3) big(ctx, 'memory.max', '1Gi', 0, 12, B);
    if (p >= 0.9) big(ctx, 'cpu.max', '1 CPU', x2, 12, B);
    if (p >= 1.6) {
      const k = clip(p, 1.6, 2.0);
      ctx.globalAlpha = k;
      C.text(ctx, '그다음', 0, 104, { size: 12, weight: 600, color: M, base: 'middle' });
      C.box(ctx, 52, 92, 74, 24, { fill: SOFT[B], stroke: B, r: 6 });
      C.text(ctx, 'exec 앱', 89, 104.5, { size: 11.5, weight: 700, color: B, align: 'center', base: 'middle' });
      ctx.globalAlpha = 1;
    }
  });

  // =============== image layers ===============
  termV('container-layers#1', '빌드', [
    cmd('$ docker history api:1.0'),
    { text: 'CMD node /app/server.js', col: O, right: '0B' },
    { text: 'COPY . /app/', col: B, right: '2MB' },
    { text: 'RUN cd /app && npm ci', col: B, right: '60MB' },
    { text: 'COPY package*.json /app/', col: B, right: '4KB' },
    { text: 'FROM node:22-slim', right: '베이스' },
  ], 0.35);
  graphV('container-layers#1', 200, {
    i0: [0.3, 4, 'FROM node:22-slim'], l0: [0.84, 4, '베이스'],
    i1: [0.3, 42, 'COPY package*.json'], l1: [0.84, 42, '4KB', { at: 0.5, col: B }],
    i2: [0.3, 80, 'RUN npm ci'], l2: [0.84, 80, '60MB', { at: 1.0, col: B }],
    i3: [0.3, 118, 'COPY . /app/'], l3: [0.84, 118, '2MB', { at: 1.5, col: B }],
    i4: [0.3, 156, 'CMD node server.js'], l4: [0.84, 156, '레이어 없음', { at: 2.0, dash: true }],
  }, [['i0', 'l0', '', INK, 0], ['i1', 'l1', '', B, 0.4], ['i2', 'l2', '', B, 0.9], ['i3', 'l3', '', B, 1.4], ['i4', 'l4', '', O, 1.9, { dash: true }]]);
  bigV('container-layers#1', 134, 3, (ctx, w, h, p) => {
    const ins = [['FROM', 1], ['COPY', 1], ['RUN', 1], ['COPY', 1], ['CMD', 0]], shown = ins.filter((s, i) => p >= 0.3 + i * 0.5);
    big(ctx, '레이어', `${shown.filter(([, l]) => l).length}개`, 0, 12, B);
    const cw = (w - 4 * 6) / 5;
    shown.forEach(([s, l], i) => {
      const x = i * (cw + 6);
      C.box(ctx, x, 92, cw, 30, { fill: l ? (i ? SOFT[B] : '#f1f3f5') : '#fff', stroke: l ? (i ? B : '#ced4da') : O, dash: l ? null : [4, 3], r: 6 });
      C.text(ctx, s, x + cw / 2, 107.5, { size: 11, weight: 700, color: l ? (i ? B : INK) : O, align: 'center', base: 'middle' });
    });
  });

  termV('container-layers#2', '디스크', [
    cmd('$ docker history api'), { text: '소스', right: '2MB' }, { text: 'node_modules', right: '60MB' }, { text: 'node:22-slim', col: B, right: '공유', hi: B },
    cmd('$ docker history worker'), { text: '소스', right: '1MB' }, { text: 'node_modules', right: '45MB' }, { text: 'node:22-slim', col: B, right: '공유', hi: B },
  ], 0.3);
  graphV('container-layers#2', 196, {
    api: [0.25, 4, 'api 이미지'], s1: [0.25, 50, '소스 2MB', { col: B }], n1: [0.25, 96, 'node_modules 60MB', { col: B }],
    wk: [0.75, 4, 'worker 이미지', { at: 0.9 }], s2: [0.75, 50, '소스 1MB', { at: 0.9, col: B }], n2: [0.75, 96, 'node_modules 45MB', { at: 0.9, col: B }],
    base: [0.5, 158, 'node:22-slim  1벌'],
  }, [['api', 's1', '', M, 0], ['s1', 'n1', '', M, 0], ['n1', 'base', '', B, 0.3], ['wk', 's2', '', M, 0.9], ['s2', 'n2', '', M, 0.9], ['n2', 'base', '', B, 1.3]]);
  bigV('container-layers#2', 84, 2, (ctx, w, h, p) => {
    big(ctx, '이미지', `${p >= 1.2 ? 2 : p >= 0.4 ? 1 : 0}개`, 0, 12, INK);
    big(ctx, 'node:22-slim', '1벌', Math.round(w * 0.5), 12, B);
  });

  // =============== OverlayFS ===============
  termV('container-overlay#1', 'web', [
    cmd('$ cat /nginx.conf'),
    { text: 'upperdir  없음', col: M, run: 'upperdir', end: 1.2 },
    { text: 'lowerdir  nginx.conf', col: B, run: 'lowerdir', end: 2.0, hi: B },
    cmd('$ docker diff web'), { text: '(변경 없음)', col: M, right: '복사 0B' },
  ]);
  seqV('container-overlay#1', 176, ['앱', 'upperdir', 'lowerdir'], [
    ['m', 0, 1, 62, 'nginx.conf', B, 0.2], ['m', 1, 0, 90, '없음', M, 0.7, true],
    ['m', 0, 2, 126, 'nginx.conf', B, 1.2], ['m', 2, 0, 154, '그대로 읽기', B, 1.7, true],
  ]);
  bigV('container-overlay#1', 84, 2, (ctx, w, h, p) => {
    big(ctx, '읽은 곳', p >= 1 ? 'lowerdir' : '-', 0, 12, B, 32);
    big(ctx, '복사', '0B', Math.round(w * 0.55), 12, INK, 32);
  });

  termV('container-overlay#2', 'web', [
    cmd('$ vi /nginx.conf'), { text: 'copy-up  nginx.conf', col: O, run: 'copy-up', end: 1.4, hi: O },
    cmd('$ docker diff web'), { text: 'C /nginx.conf', col: O },
    cmd('$ ls upperdir'), { text: 'nginx.conf', col: O },
    cmd('$ ls lowerdir'), { text: 'app.js  nginx.conf  old.log', right: '그대로' },
  ], 0.3);
  seqV('container-overlay#2', 176, ['앱', 'upperdir', 'lowerdir'], [
    ['m', 0, 1, 62, 'write nginx.conf', B, 0.2], ['m', 2, 1, 100, 'copy-up', O, 0.8],
    ['act', 1, 104, 150, O, 1.2, 1.8], ['note', 1, 162, '사본 수정', O, 1.8], ['note', 2, 132, '원본 그대로', M, 1.8],
  ]);
  bigV('container-overlay#2', 84, 2, (ctx, w, h, p) => {
    big(ctx, 'upperdir 파일', `${p >= 1 ? 1 : 0}개`, 0, 12, O);
    big(ctx, 'lowerdir 변경', '0', Math.round(w * 0.55), 12, INK);
  });

  termV('container-overlay#3', 'web', [
    cmd('$ rm /old.log'),
    cmd('$ ls -l upperdir'), { text: 'c--------- 0,0 old.log', right: '화이트아웃', hi: INK },
    cmd('$ ls lowerdir'), { text: 'app.js  nginx.conf  old.log', right: '그대로' },
    cmd('$ ls /'), { text: 'app.js  nginx.conf', col: B, hi: B },
  ], 0.3);
  seqV('container-overlay#3', 176, ['앱', 'upperdir', 'lowerdir'], [
    ['m', 0, 1, 62, 'rm old.log', B, 0.2], ['note', 1, 92, '화이트아웃', INK, 0.7], ['note', 2, 92, 'old.log 그대로', M, 0.9],
    ['m', 0, 1, 128, 'ls /', B, 1.4], ['m', 1, 0, 156, 'app.js nginx.conf', B, 1.9, true],
  ]);
  bigV('container-overlay#3', 84, 2, (ctx, w, h, p) => {
    big(ctx, '/에 보이는 파일', `${p >= 1 ? 2 : 3}개`, 0, 12, B);
    big(ctx, 'lowerdir 파일', '3개', Math.round(w * 0.55), 12, INK);
  });

  // =============== root switch ===============
  termV('container-root#1', 'strace', [
    { text: 'chroot("/srv/app")', right: '처음 /' }, 'mkdir(".out")', { text: 'chroot(".out")', right: '새 /' },
    { text: 'chdir("../../../..")', col: RED, right: 'cd ..' }, { text: 'chroot(".")', col: RED }, 'execl("/bin/sh")',
    cmd('sh# ls /'), { text: 'bin  etc  srv', col: RED, right: '진짜 /', hi: RED },
  ], 0.35);
  seqV('container-root#1', 226, ['프로세스', '커널'], [
    ['m', 0, 1, 62, 'chroot /srv/app', B, 0.2], ['m', 1, 0, 88, '/ = /srv/app', INK, 0.6, true],
    ['m', 0, 1, 124, 'chroot .out', B, 1.1], ['m', 1, 0, 150, 'cwd는 새 / 바깥', O, 1.5, true],
    ['m', 0, 1, 186, 'cd ..', RED, 2.0], ['m', 1, 0, 212, '진짜 /', RED, 2.4, true],
  ]);
  bigV('container-root#1', 96, 3.2, (ctx, w, h, p) => {
    const [v, col] = p < 1 ? ['/srv/app', INK] : p < 2 ? ['/srv/app/.out', B] : ['진짜 /', RED];
    big(ctx, `${p < 1 ? 'chroot' : p < 2 ? 'chroot .out' : 'cd ..'} 뒤 /`, v, 0, 12, col, 36);
  });

  termV('container-root#2', 'strace', [
    { text: 'pivot_root(".", ".oldroot")', right: '새 /' }, { text: 'umount2("/.oldroot")', right: 'umount' },
    { text: 'chdir("../../..")', right: 'cd ..' },
    cmd('sh# ls /'), { text: 'bin  lib', col: B, right: '그대로', hi: B },
  ], 0.45);
  seqV('container-root#2', 226, ['프로세스', '커널'], [
    ['m', 0, 1, 62, 'pivot_root', B, 0.2], ['m', 1, 0, 88, '/ = app', INK, 0.6, true],
    ['m', 0, 1, 124, 'umount 옛 루트', B, 1.1], ['m', 1, 0, 150, '옛 루트 없음', INK, 1.5, true],
    ['m', 0, 1, 186, 'cd ..', B, 2.0], ['m', 1, 0, 212, '/ 그대로', B, 2.4, true],
  ]);
  bigV('container-root#2', 84, 2.6, (ctx, w, h, p) => {
    big(ctx, '위로 가는 마운트', `${p >= 1 ? 0 : 1}개`, 0, 12, B);
    if (p >= 1.8) big(ctx, 'cd .. 뒤', '/ 그대로', Math.round(w * 0.52), 12, B, 32);
  });

  // =============== PID 1 and --init ===============
  termV('container-pid1', '호스트', [
    cmd('$ time docker stop web'), { text: 'SIGTERM → PID 1', col: RED, right: '닿지 않음' },
    { text: '기본 10초 대기', wait: true, end: 3.6 }, { text: 'SIGKILL → PID 1', col: RED, right: '강제 종료' },
    { text: 'real  0m10s', col: RED, hi: RED },
  ]);
  graphV('container-pid1', 150, {
    stop: [0.2, 10, 'docker stop'], app: [0.78, 10, '앱 PID 1'],
    wait: [0.2, 100, '10초 대기', { at: 1.0, col: O }], kill: [0.78, 100, '강제 종료', { at: 2.4, red: 2.4 }],
  }, [['stop', 'app', 'SIGTERM', RED, 0.2, { cut: true }], ['stop', 'wait', '', O, 0.8], ['wait', 'kill', 'SIGKILL', RED, 1.9]]);
  bigV('container-pid1', 124, 4.4, (ctx, w, h, p) => {
    const s = 10 * clip(p, 0.3, 3.6), kill = p >= 3.8;
    big(ctx, 'docker stop 뒤', `${Math.floor(s)}초`, 0, 12, kill ? RED : O);
    cells(ctx, 0, 96, w - 2, 10, s, O);
    C.stamp(ctx, w - 70, 34, 'SIGKILL', 'bad', clip(p, 3.8, 4.1));
  });

  termV('container-init', '호스트', [
    cmd('$ docker stop web'), { text: 'SIGTERM → tini (PID 1)' }, { text: 'SIGTERM → 앱', col: B }, { text: '앱 종료', col: P },
    { text: 'web', right: '바로' },
  ]);
  graphV('container-init', 130, {
    stop: [0.15, 10, 'docker stop'], tini: [0.55, 10, 'tini PID 1', { at: 0.5 }], app: [0.55, 92, '앱', { at: 1.0 }],
    end: [0.88, 92, '끝남', { at: 1.6 }],
  }, [['stop', 'tini', 'SIGTERM', B, 0.2], ['tini', 'app', '전달', B, 0.8, { side: 'l' }], ['app', 'end', '', INK, 1.4], ['end', 'tini', '종료 상태', P, 2.0, { dash: true }]]);
  bigV('container-init', 124, 2.4, (ctx, w, h, p) => {
    big(ctx, 'docker stop 뒤', p >= 1 ? '바로 종료' : '0초', 0, 12, B);
    cells(ctx, 0, 96, w - 2, 10, 0.4 * clip(p, 0.3, 1), B);
    if (p >= 1.2) C.text(ctx, 'SIGKILL 없음', w - 2, 84, { size: 11, weight: 700, color: M, align: 'right', base: 'middle' });
  });

  // =============== server stacks: VM, container, lightweight VM ===============
  const STK = {
    vm: { unit: 'VM', rows: [{ text: 'read()', right: 'VM 1 앱' }, { text: '└ 게스트 커널', right: 'VM마다' }, '  └ 하이퍼바이저', '    └ 디스크'], sum: 'VM 2  커널 2', layers: 2, share: 1 },
    ct: { unit: '컨테이너', rows: [{ text: 'read()', right: '컨테이너 1 앱' }, { text: '└ 호스트 커널', col: RED, right: '하나', hi: RED, at: 1.6 }, '  └ 디스크'], sum: '컨테이너 3  커널 1', layers: 1, share: 3 },
    kata: { unit: '경량 VM', rows: [{ text: 'read()', right: '경량 VM 1 앱' }, { text: '└ 게스트 커널', right: 'VM마다' }, '  └ 호스트 커널', '    └ 디스크'], sum: '경량 VM 2  게스트 커널 2', layers: 2, share: 1 },
  };
  [['container-stack#1', 'vm'], ['container-stack#2', 'ct'], ['container-vm', 'kata']].forEach(([key, mode]) => {
    const S = STK[mode], pad = 7 - S.rows.length;
    termV(key, 'read() 경로', [
      ...S.rows.map((r) => (typeof r === 'string' ? { text: r, col: B } : { col: B, ...r })),
      ...Array(Math.max(0, pad - 3)).fill({ text: '' }),
      { text: S.sum, col: mode === 'ct' ? RED : INK, hi: mode === 'ct' ? RED : INK },
    ]);
    const nodes = {}, edges = [], n = mode === 'ct' ? 3 : 2, fx = (j) => (n === 3 ? [0.17, 0.5, 0.83] : [0.27, 0.73])[j];
    for (let j = 0; j < n; j++) {
      nodes[`a${j}`] = [fx(j), 4, `${S.unit} ${j + 1}${mode === 'ct' ? '' : ' 앱'}`, j ? { col: M } : {}];
      if (mode !== 'ct') { nodes[`g${j}`] = [fx(j), 60, '게스트 커널', j ? { col: M } : {}]; edges.push([`a${j}`, `g${j}`, j ? '' : 'read()', j ? U.now : B, j ? 0 : 0.2]); }
    }
    if (mode === 'ct') {
      nodes.k = [0.5, 84, '호스트 커널 (하나)', { red: 2.2 }]; nodes.d = [0.5, 160, '디스크', { col: B }];
      edges.push(['a0', 'k', 'read()', B, 0.2], ['a1', 'k', '', U.now, 0], ['a2', 'k', '', U.now, 0], ['k', 'd', '', B, 0.8]);
    } else {
      const mid = mode === 'vm' ? '하이퍼바이저' : '호스트 커널';
      nodes.m = [0.5, 116, mid]; nodes.d = [0.5, 172, '디스크', { col: B }];
      edges.push(['g0', 'm', '', B, 0.8], ['g1', 'm', '', U.now, 0], ['m', 'd', '', B, 1.4]);
    }
    graphV(key, 210, nodes, edges);
    bigV(key, 84, 2.4, (ctx, w, h, p) => {
      big(ctx, '디스크까지 거치는 층', `${Math.min(S.layers, Math.floor(clip(p, 0.2, 1.4) * (S.layers + 0.99)))}`, 0, 12, B);
      const bad = S.share > 1 && p >= 1.8;
      big(ctx, '커널 하나를 쓰는 수', `${p >= 1.8 ? S.share : '-'}`, Math.round(w * 0.55), 12, bad ? RED : INK);
    });
  });

  // =============== copy-up cost ===============
  [['container-cow#1', false], ['container-cow#2', true]].forEach(([key, bigFile]) => {
    termV(key, 'web', [
      cmd(`$ time sh -c "echo x >> ${bigFile ? '/db.dat' : '/app.conf'}"`),
      bigFile ? { text: 'copy-up 2GB', wait: true, end: 3.4 } : { text: 'copy-up 4KB', col: INK },
      { text: bigFile ? 'real  2.0s' : 'real  1ms 미만', col: bigFile ? RED : INK, hi: bigFile ? RED : null },
      cmd('$ du -sh upperdir'), { text: bigFile ? '2.0G' : '4.0K', col: bigFile ? RED : INK },
    ]);
    const y1 = bigFile ? 176 : 104;
    seqV(key, 214, ['앱', 'upperdir', 'lowerdir'], [
      ['m', 0, 1, 62, 'write 1줄', B, 0.2], ['m', 2, 1, 92, bigFile ? 'copy-up 2GB' : 'copy-up 4KB', O, 0.7],
      ['act', 1, 96, y1, O, 1.1, bigFile ? 3.2 : 1.3], ...(bigFile ? [['wait', 0, 66, y1, 1.1, 3.2, '2초']] : []),
      ['m', 1, 0, y1 + 20, '쓰기 시작', B, bigFile ? 3.3 : 1.5, true],
    ]);
    bigV(key, 84, 3.4, (ctx, w, h, p) => {
      const g = clip(p, 0.3, 3);
      big(ctx, '첫 쓰기까지', bigFile ? `${(2 * g).toFixed(1)}초` : '1ms 미만', 0, 12, bigFile ? (g >= 1 ? RED : O) : INK, 32);
      big(ctx, 'upperdir 추가', bigFile ? `${(2 * g).toFixed(1)}GB` : '4KB', Math.round(w * 0.6), 12, bigFile && g >= 1 ? RED : INK, 32);
    });
  });

  // =============== volume ===============
  [['container-volume#1', false], ['container-volume#2', true]].forEach(([key, vol]) => {
    const dir = vol ? 'pgdata/_data' : 'upperdir/data';
    termV(key, '호스트', [
      cmd('$ docker exec web touch /data/a.log'), cmd(`$ ls ${dir}`), { text: 'a.log', right: vol ? '볼륨' : 'upperdir' },
      cmd('$ docker rm -f web', { at: 2.0 }), 'web',
      cmd(`$ ls ${dir}`), vol ? { text: 'a.log', col: B, hi: B } : { text: 'No such file or directory', col: RED, hi: RED },
    ], 0.35);
    graphV(key, 150, {
      rm: [0.37, 2, 'docker rm', { at: 2.0, col: RED }],
      app: [0.1, 62, '앱', { red: 2.6 }], mg: [0.37, 62, 'merged', vol ? { dash: true } : { red: 2.6 }],
      ov: [0.64, 62, 'OverlayFS', vol ? { dash: true } : {}], up: [0.9, 62, vol ? '볼륨' : 'upperdir', vol ? { col: B } : { red: 2.6 }],
    }, vol
      ? [['app', 'up', 'write()', B, 0.2, { bend: 124 }], ['rm', 'mg', '', RED, 2.1]]
      : [['app', 'mg', 'write()', B, 0.2, { up: 24 }], ['mg', 'ov', '', B, 0.7], ['ov', 'up', '', B, 1.2], ['rm', 'mg', '', RED, 2.1]]);
    bigV(key, 84, 3, (ctx, w, h, p) => {
      big(ctx, 'OverlayFS', vol ? '안 거침' : '거침', 0, 12, vol ? B : INK);
      const rm = p >= 1.6;
      big(ctx, rm ? 'docker rm 뒤 a.log' : 'a.log', rm ? (vol ? '남음' : '삭제') : '있음', Math.round(w * 0.52), 12, rm && !vol ? RED : B);
    });
  });

  // =============== user namespace ===============
  termV('container-userns', '호스트', [
    cmd('$ docker exec web id'), { text: 'uid=0(root)', right: '컨테이너 안' },
    cmd('$ ps -o uid,comm -p 4321'), { text: '100000  node', col: B, right: '호스트', hi: B },
    cmd('$ echo x >> /etc/passwd', { at: 2.0 }), { text: 'Permission denied', col: RED, right: 'root 소유', hi: RED },
  ]);
  seqV('container-userns', 170, ['앱 UID 0', 'user namespace', '호스트 파일'], [
    ['m', 0, 1, 62, '쓰기', B, 0.2], ['m', 1, 2, 98, 'UID 100000 쓰기', B, 0.8],
    ['note', 2, 126, 'root 소유', INK, 1.3], ['m', 2, 0, 152, '쓰기 거부', RED, 1.8, true],
  ]);
  pairV('container-userns', ['컨테이너 안 UID', '0', INK], ['호스트 UID', '100000', B], (ctx, w, h, p) => C.stamp(ctx, w / 2, 110, '호스트 파일 쓰기 거부', 'bad', clip(p, 1.8, 2.2)));
})();
