// Container post figures: short animations (sequence, layers, trees, bars) that play once and hold; one shared frame (topo) for the overview and volume maps.
(() => {
  const U = hwa.ui, C = hwa.cv, TAU = Math.PI * 2;
  const tw = (ctx, s, size, weight = 400) => { ctx.font = U.font(size, weight); return ctx.measureText(s).width; };
  const each = (id, fn) => document.querySelectorAll(`[data-figure="${id}"]`).forEach(fn);
  // Colour triples: [fill, text, line]. INK holds the strong colours for in-figure notes.
  const BLUE = ['#dbeafe', '#1d4ed8', '#93c5fd'], ORANGE = ['#fef3c7', '#b45309', '#f59e0b'], RED = ['#fee2e2', '#c92a2a', '#f87171'];
  const GREEN = ['#dcfce7', '#2b8a3e', '#86efac'], MUTE = ['#f1f3f5', '#495057', '#ced4da'], WHITE = ['#fff', '#343a40', '#ced4da'];
  const INK = { blue: '#1d4ed8', red: '#c92a2a', green: '#2b8a3e', orange: '#b45309', grey: '#adb5bd' };
  const LINE = '#ced4da';

  // One still picture per figure; the caption doubles as the canvas label.
  const still = (id, height, draw) => each(id, (root) => hwa.scene(root, {
    height: typeof height === 'function' ? height(root) : height, fixed: true,
    frame: (ctx, w, h, t, say) => { draw(ctx, w, h, root); say(root.querySelector('figcaption')?.textContent || ''); },
  }));
  // Box with one centred (or left) label; text never drops below 11px.
  const cell = (ctx, x, y, w, h, s, col = WHITE, { left = false, size = 11.5, weight = 600, dash, lw = 1 } = {}) => {
    ctx.beginPath(); ctx.roundRect(x + 0.5, y + 0.5, w - 1, h - 1, 6);
    ctx.fillStyle = col[0]; ctx.fill();
    ctx.setLineDash(dash || []); ctx.strokeStyle = col[2]; ctx.lineWidth = lw; ctx.stroke(); ctx.setLineDash([]); ctx.lineWidth = 1;
    let sz = size;
    while (sz > 11 && tw(ctx, s, sz, weight) > w - 12) sz -= 0.5;
    if (s) C.text(ctx, s, left ? x + 8 : x + w / 2, y + h / 2 + 0.5, { size: sz, weight, color: col[1], align: left ? 'left' : 'center', base: 'middle' });
  };
  // Card with a title and an 11px subtitle.
  const card = (ctx, b, { lit = false, dim = false, col } = {}) => {
    const c = col || (lit ? ['#fff', '#343a40', U.accent] : WHITE);
    ctx.beginPath(); ctx.roundRect(b.x + 0.5, b.y + 0.5, b.w - 1, b.h - 1, 8);
    ctx.fillStyle = dim ? '#f8f9fa' : c[0]; ctx.fill();
    ctx.setLineDash(dim ? [4, 3] : []); ctx.strokeStyle = dim ? LINE : c[2]; ctx.lineWidth = lit ? 2 : 1; ctx.stroke(); ctx.setLineDash([]); ctx.lineWidth = 1;
    const m = b.y + b.h / 2, fg = dim ? INK.grey : c[1];
    C.text(ctx, b.t, b.x + b.w / 2, b.s ? m - 7 : m, { size: b.size || 12, weight: 700, color: fg, align: 'center', base: 'middle' });
    if (b.s) C.text(ctx, b.s, b.x + b.w / 2, m + 9, { size: 11, color: dim ? INK.grey : U.text, align: 'center', base: 'middle' });
  };
  // Bold note in a strong colour, wrapped at maxW. Returns the y below its last line.
  const note = (ctx, s, x, y, color, { align = 'left', size = 12.5, maxW = 1e4 } = {}) => {
    ctx.font = U.font(size, 700);
    const lines = [];
    s.split(' ').forEach((word) => {
      const next = lines.length ? `${lines[lines.length - 1]} ${word}` : word;
      if (lines.length && ctx.measureText(next).width <= maxW) lines[lines.length - 1] = next; else lines.push(word);
    });
    lines.forEach((l, i) => C.text(ctx, l, x, y + i * (size + 5), { size, weight: 700, color, align, base: 'middle' }));
    return y + lines.length * (size + 5);
  };
  const arrow = (ctx, pts, color, width = 1.8, dash) => C.arrow(ctx, pts, 1, color, { width, dash });
  const cross = (ctx, x, y, color = INK.red, r = 5) => {
    C.line(ctx, [[x - r, y - r], [x + r, y + r]], color, 2.2);
    C.line(ctx, [[x - r, y + r], [x + r, y - r]], color, 2.2);
  };
  const label = (ctx, s, x, y, color, align = 'right') => {
    const sw = tw(ctx, s, 11.5, 700), x0 = align === 'right' ? x - sw : x;
    ctx.fillStyle = U.plot; ctx.fillRect(x0 - 3, y - 8, sw + 6, 16);
    C.text(ctx, s, x, y, { size: 11.5, weight: 700, color, align, base: 'middle' });
  };
  const panel = (ctx, x, y, w, h, label, color = U.text) => {
    C.box(ctx, x, y, w, h, { fill: U.plot, stroke: '#dee2e6', r: 10 });
    if (label) C.text(ctx, label, x + 10, y + 16, { size: 11.5, weight: 700, color, base: 'middle' });
  };

  // Animated figure: one run of sec seconds held hold seconds on its last frame; draw gets k 0..1.
  const anim = (id, height, sec, hold, draw) => each(id, (root) => hwa.scene(root, {
    height: typeof height === 'function' ? height(root) : height, still: sec,
    frame: (ctx, w, h, t, say) => { draw(ctx, w, h, root, hwa.loop(t, sec, hold).k); say(root.querySelector('figcaption')?.textContent || ''); },
  }));
  const clamp = (v) => Math.max(0, Math.min(1, v));
  // Red hatch over a region that is gone or failed.
  const gone = (ctx, x, y, w, h) => {
    ctx.save(); ctx.beginPath(); ctx.roundRect(x + 0.5, y + 0.5, w - 1, h - 1, 8);
    ctx.fillStyle = C.hatch(ctx, '#ffa8a8'); ctx.fill(); ctx.strokeStyle = INK.red; ctx.lineWidth = 1.5; ctx.stroke(); ctx.restore();
  };

  // Sequence diagram: participants as columns at fraction fx, items revealed in list order as shown passes their index.
  // items: ['act', c, y0, y1, col], ['msg', a, b, y, text, color, { dash, cut }], ['brace', c, y0, y1, text, color], ['text', x, y, s, color, align]
  const seq = (ctx, w, h, cols, items, bottom = h - 4, shown = 1e4) => {
    const X = (c) => w * cols[c][1], top = 4;
    cols.forEach(([name, fx, sub, dim], c) => {
      const near = Math.min(...cols.map((o, j) => (j === c ? 1e4 : Math.abs(o[1] - fx) * w)), 2 * Math.min(X(c), w - X(c)));
      const bw = Math.min(140, near - 8), hh = sub ? 40 : 30;
      C.line(ctx, [[X(c), top + hh], [X(c), bottom]], '#dee2e6', 1.2);
      card(ctx, { x: X(c) - bw / 2, y: top, w: bw, h: hh, t: name, s: sub, size: 12 }, { dim });
    });
    items.forEach((it, i) => {
      const g = clamp((shown - i) / 0.7);
      if (g <= 0) return;
      if (it[0] === 'act') {
        const [, c, y0, y1, col = BLUE] = it, yy = y0 + (y1 - y0) * g;
        ctx.beginPath(); ctx.roundRect(X(c) - 6, y0, 12, yy - y0, 3); ctx.fillStyle = col[0]; ctx.fill();
        ctx.strokeStyle = col[2]; ctx.lineWidth = 1; ctx.stroke();
      } else if (it[0] === 'brace') {
        const [, c, y0, y1, text, color] = it, x = X(c) + 14, yy = y0 + (y1 - y0) * g;
        C.line(ctx, [[x, y0], [x + 5, y0], [x + 5, yy], [x, yy]], color, 1.6);
        C.text(ctx, text, x + 11, (y0 + y1) / 2, { size: 12, weight: 700, color, base: 'middle' });
      } else if (it[0] === 'text') {
        const [, fx, y, s, color, align = 'center'] = it;
        C.text(ctx, s, w * fx, y, { size: 11.5, weight: 700, color, align, base: 'middle' });
      } else {
        const [, a, b, y, text, color = INK.blue, o = {}] = it;
        const d = b > a ? 1 : -1, x0 = X(a) + 6 * d, x1 = o.cut ? X(b) - 30 * d : X(b) - 6 * d;
        if (o.cut) { C.line(ctx, C.pathAt([[x0, y], [x1, y]], g), color, 1.8); if (g >= 1) cross(ctx, x1 + 8 * d, y, color); }
        else C.arrow(ctx, [[x0, y], [x1, y]], g, color, { width: 1.8, dash: o.dash ? [5, 4] : null });
        const sw = tw(ctx, text, 11.5, 700), mx = Math.max(sw / 2 + 2, Math.min(w - sw / 2 - 2, (x0 + x1) / 2));
        C.text(ctx, text, mx, y - 8, { size: 11.5, weight: 700, color, align: 'center' });
      }
    });
  };

  // ---- namespace: the same process, packet and user seen from the host and from inside.
  const NS = {
    1: { left: '호스트의 PID', right: '컨테이너 안 PID', L: ['1  systemd', '812  containerd', '4321  node', '4350  node'], R: ['1  node', '30  node'], mine: [2, 3], links: [[2, 0], [3, 1]] },
    2: { left: '호스트의 장치', right: '컨테이너 안 장치', L: ['eth0  192.168.0.10', 'cni0  브리지', 'veth3a2f'], R: ['eth0  10.244.1.5', 'node  :8080'], mine: [2], path: true },
    3: { left: '호스트의 UID', right: '컨테이너 안 UID', L: ['0  root', '1000  deploy', '100000'], R: ['0  root'], mine: [2], links: [[2, 0]], back: true },
  };
  anim('container-ns', (root) => 34 + NS[root.dataset.scene || 1].L.length * 40, 3, 2.5, (ctx, w, h, root, k) => {
    const s = NS[root.dataset.scene || 1], G = 34, pw = (w - G) / 2, rx = pw + G, row = (r) => 32 + r * 40, ph = row(s.L.length) - 6;
    panel(ctx, 0, 0, pw, ph, s.left);
    panel(ctx, rx, 0, pw, ph, s.right, INK.blue);
    s.L.forEach((t, r) => cell(ctx, 8, row(r), pw - 16, 26, t, s.mine.includes(r) && k > 0.2 ? BLUE : WHITE, { left: true }));
    const mid = (r) => row(r) + 13, g = clamp((k - 0.2) / 0.6);
    s.R.forEach((t, r) => { if (g >= 1 || s.path) cell(ctx, rx + 8, row(r), pw - 16, 26, t, BLUE, { left: true }); });
    (s.links || []).forEach(([l, r]) => {
      const a = [pw - 8, mid(l)], b = [rx + 8, mid(r)];
      C.arrow(ctx, s.back ? [b, a] : [a, b], g, INK.blue, { width: 1.8 });
    });
    if (s.path) {
      const cx = pw / 2, rc = rx + pw / 2;
      [[[cx, row(0) + 26], [cx, row(1)]], [[cx, row(1) + 26], [cx, row(2)]], [[pw - 8, mid(2)], [rx + 8, mid(0)]], [[rc, row(0) + 26], [rc, row(1)]]]
        .forEach((p, i) => C.arrow(ctx, p, clamp(g * 4 - i), INK.blue, { width: 1.8 }));
    }
  });

  // ---- cgroup: the directory tree, the order runc writes it, and the usage the kernel counts.
  // Data: runc process_linux.go Apply(pid) before Set(resources); Guaranteed pod, systemd driver; 1Gi = 1073741824.
  anim('container-cgroup', (root) => ({ 1: 200, 2: 130, 3: 232, 4: 104 })[root.dataset.scene || 1], 4, 2.5, (ctx, w, h, root, k) => {
    const sc = Number(root.dataset.scene || 1);
    if (sc === 1) {
      C.text(ctx, '/sys/fs/cgroup', 0, 10, { size: 11.5, weight: 700, color: U.strong, base: 'middle' });
      const L = [['kubepods.slice', 'kubelet', U.text], ['kubepods-pod1a2b.slice', '파드, kubelet', U.text], ['cri-containerd-9f3c.scope', '컨테이너, runc', INK.blue]];
      const y0 = 22, hd = 40, n = k * 4;
      L.forEach(([name, by, col], j) => {
        if (n < j) return;
        const x = j * 12, y = y0 + j * hd, bw = w - 2 * x, bh = 194 - 10 * j - y;
        C.box(ctx, x, y, bw, bh, { fill: j === 2 ? '#fff' : j ? '#f1f3f5' : U.plot, stroke: j === 2 ? BLUE[2] : '#ced4da', r: 8 });
        C.text(ctx, name, x + 10, y + 15, { size: 11.5, weight: 700, color: j === 2 ? INK.blue : U.strong, base: 'middle' });
        C.text(ctx, by, x + 10, y + 31, { size: 11, color: col, base: 'middle' });
      });
      if (n < 3) return;
      let fx = 32;
      const fy = y0 + 2 * hd + 38;
      ['memory.max', 'cpu.max', 'cgroup.procs'].forEach((f) => { const fw = tw(ctx, f, 11.5, 600) + 12; cell(ctx, fx, fy, fw, 24, f, WHITE); fx += fw + 4; });
      return;
    }
    if (sc === 4) {
      const n = 16, used = Math.round(10 * clamp(k / 0.85)), gap = 3, cw = (w - (n - 1) * gap) / n, y = 40;
      C.text(ctx, 'memory.current', 0, 12, { size: 11.5, weight: 700, color: U.strong, base: 'middle' });
      C.text(ctx, `${used * 64}M / 1024M`, w, 12, { size: 12, weight: 700, color: INK.blue, align: 'right', base: 'middle' });
      for (let i = 0; i < n; i++) cell(ctx, i * (cw + gap), y, cw, 28, '', i < used ? ['#93c5fd', '', '#60a5fa'] : WHITE);
      C.line(ctx, [[w - 1, y - 8], [w - 1, y + 36]], INK.red, 2);
      C.text(ctx, 'memory.max 1073741824', w, y + 50, { size: 11.5, weight: 700, color: INK.red, align: 'right', base: 'middle' });
      C.text(ctx, '칸 하나 = 64M', 0, y + 50, { size: 11, color: U.text, base: 'middle' });
      return;
    }
    const cols = [['runc', 0.1], ['cgroup 파일', 0.64, '9f3c.scope'], ['앱', 0.9, sc === 2 ? '아직 없음' : 'node', sc === 2]];
    const g = sc === 3 ? INK.grey : INK.blue;
    const bottom = sc === 2 ? 124 : 228, items = [['act', 0, 50, bottom - 6], ['msg', 0, 1, 70, 'mkdir 9f3c.scope', g], ['msg', 0, 1, 104, '4321 → cgroup.procs', g]];
    if (sc === 3) items.push(['msg', 0, 1, 138, '1073741824 → memory.max'], ['msg', 0, 1, 172, '100000 100000 → cpu.max'], ['msg', 0, 2, 206, 'exec 앱', INK.green], ['act', 2, 210, bottom - 6, GREEN]);
    seq(ctx, w, h, cols, items, bottom, sc === 3 ? 3 + k * 4 : k * 3.2);
  });

  // ---- Image layers: base at the bottom, one layer per file-changing instruction; two images on one base.
  anim('container-layers', (root) => (root.dataset.scene === '2' ? 134 : 218), 4, 2.5, (ctx, w, h, root, k) => {
    if (root.dataset.scene === '2') {
      const cw = (w - 10) / 2, base = 96;
      cell(ctx, 0, base, w, 32, 'node:22-slim  1벌', MUTE, { lw: 2 });
      [['api 이미지', ['소스 2MB', 'node_modules 60MB']], ['worker 이미지', ['소스 1MB', 'node_modules 45MB']]].forEach(([name, ls], c) => {
        if (k < 0.2 + c * 0.35) return;
        const x = c * (cw + 10);
        C.text(ctx, name, x + 2, 10, { size: 11.5, weight: 700, color: U.strong, base: 'middle' });
        ls.forEach((s, r) => cell(ctx, x, 24 + r * 36, cw, 30, s, BLUE));
      });
      return;
    }
    const L = [['CMD node /app/server.js', '레이어 없음'], ['COPY . /app/', '소스 2MB'], ['RUN cd /app && npm ci', 'node_modules 60MB'], ['COPY package*.json /app/', 'package.json 4KB'], ['FROM node:22-slim', '베이스']];
    C.text(ctx, 'api:1.0', 0, 10, { size: 11.5, weight: 700, color: U.strong, base: 'middle' });
    L.forEach(([cmd, layer], r) => {
      if (k * 5.4 < 4 - r) return;
      const y = 24 + r * 38, cmdOnly = r === 0;
      cell(ctx, 0, y, w, 32, '', cmdOnly ? ['#fff', '', ORANGE[2]] : r === 4 ? MUTE : BLUE, { dash: cmdOnly ? [5, 4] : null });
      C.text(ctx, cmd, 10, y + 16.5, { size: 11.5, weight: 600, color: U.strong, base: 'middle' });
      C.text(ctx, layer, w - 10, y + 16.5, { size: 11.5, weight: 700, color: cmdOnly ? INK.orange : r === 4 ? U.text : INK.blue, align: 'right', base: 'middle' });
    });
  });

  // ---- OverlayFS: merged on top, upperdir in the middle, lowerdir at the bottom; what one read, edit or delete changes.
  const FILES = ['app.js', 'nginx.conf', 'old.log'];
  const PL = [['merged', '컨테이너가 보는 /'], ['upperdir', '쓰기 레이어'], ['lowerdir', '이미지 레이어, 읽기 전용']];
  anim('container-overlay', 202, 3.5, 2.5, (ctx, w, h, root, k) => {
    const sc = Number(root.dataset.scene || 1), BY = (p) => p * 70, cw = Math.min(100, w * 0.24), cx = (j) => w * (0.22 + 0.3 * j), fy = (p) => BY(p) + 28;
    PL.forEach(([name, sub], p) => {
      panel(ctx, 0, BY(p), w, 60);
      C.text(ctx, name, 10, BY(p) + 15, { size: 11.5, weight: 700, color: U.strong, base: 'middle' });
      C.text(ctx, sub, 18 + tw(ctx, name, 11.5, 700), BY(p) + 15, { size: 11, color: U.text, base: 'middle' });
    });
    const box = (p, j, s, col, o) => cell(ctx, cx(j) - cw / 2, fy(p), cw, 24, s, col, o);
    const link = (j, to, color = LINE) => C.dashed(ctx, cx(j), fy(0) + 24, cx(j), fy(to), color);
    FILES.forEach((f, j) => box(2, j, f, MUTE));
    const lx = cx(1) + cw / 2 + 9, edge = cx(1) + cw / 2, g = clamp(k / 0.6), done = k > 0.65;
    if (sc === 1) {
      [0, 2].forEach((j) => link(j, 2));
      FILES.forEach((f, j) => box(0, j, f, j === 1 && done ? BLUE : WHITE));
      box(1, 1, '없음', ['#fff', INK.grey, LINE], { dash: [4, 3] });
      C.arrow(ctx, [[edge, fy(0) + 12], [lx, fy(0) + 12], [lx, fy(2) + 12], [edge, fy(2) + 12]], g, INK.blue, { width: 1.8 });
      label(ctx, '찾기', lx + 6, fy(1) + 12, INK.blue, 'left');
    } else if (sc === 2) {
      [0, 2].forEach((j) => link(j, 2));
      if (done) link(1, 1, ORANGE[2]); else link(1, 2);
      FILES.forEach((f, j) => box(0, j, f, j === 1 && done ? ORANGE : WHITE));
      if (done) box(1, 1, 'nginx.conf', ORANGE);
      C.arrow(ctx, [[edge, fy(2) + 12], [lx, fy(2) + 12], [lx, fy(1) + 12], [edge, fy(1) + 12]], g, INK.orange, { width: 1.8 });
      label(ctx, 'copy-up', lx + 6, fy(1) + 12, INK.orange, 'left');
    } else {
      [0, 1].forEach((j) => link(j, 2));
      link(2, done ? 1 : 2, done ? RED[2] : LINE);
      [0, 1].forEach((j) => box(0, j, FILES[j], WHITE));
      if (!done) { box(0, 2, 'old.log', WHITE); return; }
      box(0, 2, 'old.log', ['#fff', INK.grey, LINE], { dash: [4, 3] });
      const sw = tw(ctx, 'old.log', 11.5, 600);
      C.line(ctx, [[cx(2) - sw / 2 - 2, fy(0) + 12.5], [cx(2) + sw / 2 + 2, fy(0) + 12.5]], INK.red, 1.6);
      box(1, 2, '화이트아웃', ['#495057', '#fff', '#495057']);
    }
  });

  // ---- Root switch: chroot leaves the cwd outside the new root; pivot_root plus umount removes the way up. Three steps each.
  const NODE = { root: ['/', 0.3, 0], bin: ['bin', 0.06, 1], etc: ['etc', 0.3, 1], srv: ['srv', 0.62, 1], app: ['app', 0.62, 2], abin: ['bin', 0.38, 3], alib: ['lib', 0.62, 3], out: ['.out', 0.86, 3] };
  const EDGE = [['root', 'bin'], ['root', 'etc'], ['root', 'srv'], ['srv', 'app'], ['app', 'abin'], ['app', 'alib'], ['app', 'out']];
  const UPPER = new Set(['root', 'bin', 'etc', 'srv']);
  anim('container-root', 200, 4.5, 2.5, (ctx, w, h, root, k) => {
    const piv = root.dataset.scene === '2', st = Math.min(2, Math.floor(k * 3.2)), X = (f) => 24 + f * (w - 48), Y = (lv) => 18 + lv * 52, at = (id) => [X(NODE[id][1]), Y(NODE[id][2])];
    const isGone = (id) => piv && st >= 1 && UPPER.has(id);
    const [ax, ay] = at('app'), [ox, oy] = at('out'), [sx, sy] = at('srv'), [rx, ry] = at('root');
    const sub = { x: X(0.38) - 30, y: ay - 20, w: X(0.86) - X(0.38) + 60, h: Y(3) - ay + 40 };
    C.box(ctx, sub.x, sub.y, sub.w, sub.h, { fill: piv ? '#eff6ff' : '#fff', stroke: BLUE[2], dash: piv ? null : [5, 4], r: 10 });
    if (!piv && st >= 1) C.box(ctx, ox - 30, oy - 17, 60, 34, { fill: '#eff6ff', stroke: INK.blue, r: 8 });
    EDGE.forEach(([a, b]) => {
      const p = at(a), q = at(b);
      ctx.save(); if (isGone(a)) ctx.setLineDash([4, 3]);
      C.line(ctx, [[p[0], p[1] + 12], [q[0], q[1] - 12]], isGone(a) ? '#dee2e6' : '#adb5bd', 1.4); ctx.restore();
    });
    Object.entries(NODE).forEach(([id, [s]]) => {
      const [x, y] = at(id);
      cell(ctx, x - 22, y - 12, 44, 24, s, isGone(id) ? ['#fff', INK.grey, '#dee2e6'] : WHITE, { dash: isGone(id) ? [4, 3] : null });
    });
    cell(ctx, ax + 28, ay - 11, 38, 22, 'cwd', ORANGE);
    if (piv) {
      C.text(ctx, '① 새 /', sub.x + 8, sub.y + 14, { size: 11.5, weight: 700, color: INK.blue, base: 'middle' });
      if (st < 1) return;
      C.text(ctx, '옛 루트', rx + 28, ry, { size: 11.5, weight: 600, color: INK.grey, base: 'middle' });
      const m = [sx, (sy + ay) / 2];
      cross(ctx, m[0], m[1]);
      C.text(ctx, '② umount', m[0] - 12, m[1], { size: 11.5, weight: 700, color: INK.red, align: 'right', base: 'middle' });
      if (st < 2) return;
      C.line(ctx, [[ax + 47, ay - 12], [ax + 47, ay - 17]], INK.green, 2);
      C.line(ctx, [[ax + 40, ay - 18], [ax + 54, ay - 18]], INK.green, 2.4);
      C.text(ctx, '③ cd ..', ax + 60, ay - 18, { size: 11.5, weight: 700, color: INK.green, base: 'middle' });
    } else {
      C.text(ctx, '① 처음 /', sub.x + 8, sub.y + 14, { size: 11.5, weight: 700, color: INK.blue, base: 'middle' });
      if (st < 1) return;
      C.text(ctx, '② 새 /', ox, oy - 26, { size: 11.5, weight: 700, color: INK.blue, align: 'center', base: 'middle' });
      if (st < 2) return;
      const g = clamp(k * 3.2 - 2);
      C.arrow(ctx, [[ax + 47, ay - 12], [ax + 47, sy], [sx + 24, sy], [sx + 24, sy], [sx - 24, sy - 6], [rx + 26, ry + 4]], g, INK.red, { width: 2 });
      C.text(ctx, '③ cd ..', ax + 54, (ay + sy) / 2, { size: 11.5, weight: 700, color: INK.red, base: 'middle' });
      if (g >= 1) note(ctx, '진짜 /', rx + 28, ry, INK.red);
    }
  });

  // ---- PID 1 and docker stop, as sequences. Data: docker stop waits 10 s by default, then SIGKILL.
  anim('container-pid1', 262, 6, 2.5, (ctx, w, h, root, k) => {
    seq(ctx, w, h, [['docker stop', 0.2], ['앱', 0.78, 'PID 1, 핸들러 없음']], [
      ['act', 1, 48, 236],
      ['msg', 0, 1, 74, 'SIGTERM', INK.red, { cut: true }],
      ['text', 0.78, 92, '닿지 않음', INK.red, 'right'],
      ['brace', 0, 82, 222, '기본 10초 대기', INK.orange],
      ['msg', 0, 1, 230, 'SIGKILL', INK.red],
      ['text', 0.78, 254, '강제 종료', INK.red],
    ], 240, k * 6.4);
  });
  anim('container-init', 180, 4, 2.5, (ctx, w, h, root, k) => {
    seq(ctx, w, h, [['docker stop', 0.16], ['tini', 0.5, 'PID 1'], ['앱', 0.84, 'tini의 자식']], [
      ['act', 1, 48, 166], ['act', 2, 48, 128],
      ['msg', 0, 1, 74, 'SIGTERM'],
      ['msg', 1, 2, 108, 'SIGTERM 전달'],
      ['text', 0.84, 140, '끝남', INK.green],
      ['msg', 2, 1, 160, '종료 상태', U.purple, { dash: true }],
    ], 172, 2 + k * 4.4);
  });

  // ---- Server stacks: where one file read goes in a VM, a container and a lightweight VM.
  const stack = (id, modeOf) => anim(id, 210, 3, 2.5, (ctx, w, h, root, k) => {
    const mode = modeOf(root);
    const n = mode === 'ct' ? 3 : 2, uw = (w - (n - 1) * 8) / n, ux = (j) => j * (uw + 8), guest = mode !== 'ct';
    const unit = { vm: 'VM', ct: '컨테이너', kata: '경량 VM' }[mode], HY = 112, WY = 152;
    for (let j = 0; j < n; j++) {
      const x = ux(j);
      C.box(ctx, x, 0, uw, 104, { fill: U.plot, stroke: '#ced4da', dash: mode === 'ct' ? [5, 4] : null, r: 8 });
      C.text(ctx, `${unit} ${j + 1}`, x + 8, 14, { size: 11.5, weight: 700, color: U.strong, base: 'middle' });
      cell(ctx, x + 6, 26, uw - 12, 28, '앱', WHITE, { left: true });
      if (guest) cell(ctx, x + 6, 66, uw - 12, 28, '게스트 커널', j === 0 ? (mode === 'vm' ? ORANGE : GREEN) : WHITE, { left: true });
      else ['namespace', 'cgroup'].forEach((s, r) => C.text(ctx, s, x + 8, 70 + r * 16, { size: 11, color: U.text, base: 'middle' }));
    }
    const hostRed = mode === 'ct' && k > 0.7;
    cell(ctx, 0, HY, w, 30, '', hostRed ? RED : MUTE);
    C.text(ctx, mode === 'vm' ? '하이퍼바이저' : mode === 'ct' ? '호스트 커널 (하나)' : '호스트 커널', w - 10, HY + 15.5, { size: 11.5, weight: 700, color: hostRed ? INK.red : U.strong, align: 'right', base: 'middle' });
    C.box(ctx, 0, WY, w, 52, { fill: U.plot, stroke: '#ced4da', r: 8 });
    C.text(ctx, '하드웨어', 8, WY + 26, { size: 11.5, weight: 700, color: U.strong, base: 'middle' });
    const hw = Math.min(70, (w - 80) / 3 - 6), hx = (j) => w - 8 - (3 - j) * (hw + 6) + 6;
    ['CPU', '메모리', '디스크'].forEach((s, j) => cell(ctx, hx(j), WY + 12, hw, 28, s, j === 2 && k > 0.6 ? BLUE : WHITE));
    const ax = ux(0) + uw - 16, dx = hx(2) + hw / 2, ly = WY - 5;
    C.text(ctx, 'read()', ax - 6, 40, { size: 11.5, weight: 700, color: INK.blue, align: 'right', base: 'middle' });
    C.arrow(ctx, [[ax, 40], [ax, ly], [dx, ly], [dx, WY + 12]], clamp(k / 0.6), INK.blue, { width: 2 });
  });
  stack('container-stack', (root) => (root.dataset.scene === '2' ? 'ct' : 'vm'));
  stack('container-vm', () => 'kata');

  // ---- copy-up cost as bars on one scale, growing in time: the 2GB copy takes the whole run, the 4KB one is done at once.
  anim('container-cow', 160, 4, 2.5, (ctx, w, h, root, k) => {
    const big = root.dataset.scene === '2', x0 = 0, x1 = w - 46, X = (f) => x0 + f * (x1 - x0), g = clamp(k / 0.9);
    C.text(ctx, big ? 'DB 파일 2GB' : '설정 파일 4KB', 0, 10, { size: 12.5, weight: 700, color: U.strong, base: 'middle' });
    [['copy-up 시간', ['0', '1초', '2초'], big ? `${(2 * g).toFixed(1)}초` : '1ms 미만'], ['upperdir 추가 공간', ['0', '1GB', '2GB'], big ? `${(2 * g).toFixed(1)}GB` : '4KB']].forEach(([label, ticks, val], r) => {
      const y = 36 + r * 70;
      C.text(ctx, label, 0, y, { size: 11.5, weight: 600, color: U.text, base: 'middle' });
      C.box(ctx, x0, y + 10, x1 - x0, 22, { fill: U.plot, stroke: '#dee2e6', r: 4 });
      const bw = big ? (X(1) - x0) * g : 3;
      if (bw > 0.5) { ctx.beginPath(); ctx.roundRect(x0, y + 10, bw, 22, 4); ctx.fillStyle = '#f59e0b'; ctx.fill(); }
      C.text(ctx, val, Math.min(x0 + bw + 6, w - tw(ctx, val, 12, 700)), y + 21.5, { size: 12, weight: 700, color: big ? INK.red : U.strong, base: 'middle' });
      ticks.forEach((t, i) => C.text(ctx, t, X(i / 2), y + 44, { size: 11, color: U.text, align: i ? (i === 2 ? 'right' : 'center') : 'left', base: 'middle' }));
    });
  });

  // ---- One frame for the whole setup: runtime, host kernel, container and disk. Overview and volume share it.
  const NUM = '①②③④⑤⑥', bx = (b) => b.x + b.w / 2, by = (b) => b.y + b.h / 2;
  const topo = (w) => {
    const small = w < 480, g = small ? 22 : 48, rw = small ? 56 : 112, kx = rw + g;
    const kw = Math.round((w - kx - g) * 0.55), ox = kx + kw + g, ow = w - ox, cw = ow - (small ? 22 : 30), row = (j) => 42 + j * 52;
    const kc = (j) => ({ x: kx + 10, y: row(j), w: kw - 20, h: 40 }), oc = (j) => ({ x: ox + 10, y: row(j), w: cw, h: 40 });
    return {
      w, small, top: 8, gapY: 202,
      RT: { x: 0, y: row(0), w: rw, h: row(1) + 40 - row(0) },
      K: { x: kx, y: 18, w: kw, h: 178 }, CT: { x: ox, y: 18, w: ow, h: 178 }, D: { x: 0, y: 208, w, h: 60 },
      NS: kc(0), CG: kc(1), OV: kc(2), APP: oc(0), ROOT: oc(2),
      LY: { x: kx + 10, y: 218, w: kw - 20, h: 40 }, UP: { x: ox + 10, y: 218, w: cw, h: 40 },
    };
  };
  const drawGroups = (ctx, T) => {
    C.group(ctx, T.K.x, T.K.y, T.K.w, T.K.h, '호스트 커널');
    C.group(ctx, T.CT.x, T.CT.y, T.CT.w, T.CT.h, '컨테이너');
    C.group(ctx, T.D.x, T.D.y, T.D.w, T.D.h, '디스크');
  };
  const LABEL = (s) => ({
    RT: ['런타임', 'runc'], NS: ['namespace', s ? null : '보이는 범위'], CG: ['cgroup', s ? null : '쓰는 양'], OV: ['OverlayFS', s ? null : '레이어 겹치기'],
    APP: ['앱', 'PID 1'], ROOT: ['/', 'merged'], LY: ['이미지 레이어', 'lowerdir'], UP: ['upperdir', s ? null : '쓰기 레이어'],
  });
  const drawCards = (ctx, T, over = {}, { lit = [], dim = [] } = {}) => Object.entries({ ...LABEL(T.small), ...over }).forEach(([id, [t, s]]) =>
    card(ctx, { ...T[id], t, s, size: T.small ? 11.5 : 12 }, { lit: lit.includes(id), dim: dim.includes(id) }));
  const steps = (T) => {
    const { RT, NS, CG, OV, APP, ROOT, LY } = T, rx = RT.x + RT.w;
    return [
      [[rx, by(NS)], [NS.x, by(NS)]],
      [[rx, by(CG)], [CG.x, by(CG)]],
      [[bx(LY), LY.y], [bx(OV), OV.y + OV.h]],
      [[OV.x + OV.w, by(OV)], [ROOT.x, by(ROOT)]],
      [[bx(ROOT), ROOT.y], [bx(APP), APP.y + APP.h]],
      [[bx(RT), RT.y], [bx(RT), T.top], [APP.x + APP.w - 14, T.top], [APP.x + APP.w - 14, APP.y]],
    ];
  };
  const upPath = (T) => [[bx(T.UP), T.UP.y], [bx(T.UP), T.gapY], [T.OV.x + T.OV.w - 16, T.gapY], [T.OV.x + T.OV.w - 16, T.OV.y + T.OV.h]];
  const num = (ctx, [x, y], n) => {
    ctx.beginPath(); ctx.arc(x, y, 8, 0, TAU); ctx.fillStyle = U.blue; ctx.fill();
    C.text(ctx, NUM[n - 1], x, y + 0.5, { size: 11, weight: 700, color: '#fff', align: 'center', base: 'middle' });
  };
  const end = (pts, k) => C.pathAt(pts, k).slice(-1)[0];

  still('container-overview', 300, (ctx, w) => {
    const T = topo(w), P = steps(T);
    drawGroups(ctx, T);
    C.arrow(ctx, upPath(T), 1, '#94a3b8', { width: 1.4 });
    P.forEach((p) => C.arrow(ctx, p, 1, U.blue, { width: 1.8 }));
    drawCards(ctx, T);
    [[0, -12], [0, -12], [-13, 0], [0, -12], [13, 0]].forEach(([dx, dy], j) => { const [x, y] = end(P[j], 0.5); num(ctx, [x + dx, y + dy], j + 1); });
    num(ctx, end(P[5], 0.5), 6);
    note(ctx, '커널은 하나, 컨테이너는 그 위의 프로세스 하나', w / 2, 288, INK.blue, { align: 'center', maxW: w });
  });

  // Volume: the same write() goes through OverlayFS into upperdir, or straight to a host directory; then docker rm.
  anim('container-volume', 280, 4.5, 2.5, (ctx, w, h, root, k) => {
    const vol = root.dataset.scene === '2', T = topo(w), { APP, ROOT, OV, UP, CT } = T, ox = OV.x + OV.w - 16, ex = CT.x + CT.w - 6, rm = k > 0.7;
    const p = vol ? [[APP.x + APP.w, by(APP)], [ex, by(APP)], [ex, T.gapY], [bx(UP), T.gapY], [bx(UP), UP.y]]
      : [[bx(APP), APP.y + APP.h], [bx(ROOT), ROOT.y], [ROOT.x, by(ROOT)], [OV.x + OV.w, by(OV)], [ox, by(OV)], ...upPath(T).reverse().slice(1)];
    drawGroups(ctx, T);
    C.arrow(ctx, p, Math.min(1, k / 0.55), vol ? INK.green : INK.blue, { width: 2.2 });
    drawCards(ctx, T, vol ? { UP: ['볼륨', T.small ? null : '호스트 디렉터리'] } : {}, { lit: ['UP'], dim: vol ? ['OV', 'ROOT'] : [] });
    C.text(ctx, 'write()', vol ? ex - 6 : bx(APP) + 6, (APP.y + APP.h + ROOT.y) / 2, { size: 11.5, weight: 700, color: vol ? INK.green : INK.blue, align: vol ? 'right' : 'left', base: 'middle' });
    if (!rm) return;
    gone(ctx, CT.x, CT.y, CT.w, CT.h);
    if (!vol) gone(ctx, UP.x, UP.y, UP.w, UP.h);
    C.text(ctx, 'docker rm', CT.x + CT.w, CT.y - 9, { size: 11.5, weight: 700, color: INK.red, align: 'right', base: 'middle' });
  });

  // user namespace: the container's UID 0 maps to an unprivileged host UID that cannot write root-owned files.
  anim('container-userns', 214, 3, 2.5, (ctx, w, h, root, k) => {
    const cw = Math.min(170, w * 0.38), L = 10, R = w - 10 - cw;
    panel(ctx, 0, 0, w, 72, '컨테이너 안', INK.blue);
    card(ctx, { x: L, y: 26, w: cw, h: 40, t: '앱', s: 'root, UID 0' });
    panel(ctx, 0, 82, w, 36, null);
    const mw = tw(ctx, 'UID 0 → 100000', 12, 700);
    C.text(ctx, 'UID 0 → 100000', w - 10, 100, { size: 12, weight: 700, color: INK.blue, align: 'right', base: 'middle' });
    C.text(ctx, 'user namespace', w - 18 - mw, 100, { size: 11.5, weight: 700, color: U.strong, align: 'right', base: 'middle' });
    panel(ctx, 0, 128, w, 80, '호스트');
    card(ctx, { x: R, y: 158, w: cw, h: 40, t: '호스트 파일', s: 'root 소유' });
    C.arrow(ctx, [[L + cw / 2, 66], [L + cw / 2, 158]], clamp(k / 0.4), INK.blue, { width: 1.8 });
    if (k < 0.4) return;
    card(ctx, { x: L, y: 158, w: cw, h: 40, t: '같은 앱', s: 'UID 100000' });
    const g = clamp((k - 0.45) / 0.3);
    C.line(ctx, C.pathAt([[L + cw + 4, 178], [R - 14, 178]], g), INK.red, 1.8);
    if (g < 1) return;
    cross(ctx, R - 8, 178);
    C.text(ctx, '쓰기 거부', (L + cw + R) / 2, 170, { size: 11.5, weight: 700, color: INK.red, align: 'center' });
  });
})();
