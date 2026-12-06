// Container post figures: still diagrams (sequence, layers, trees, bars) with the reading written inside; one shared frame (topo) for the overview and volume maps.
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

  // Sequence diagram: participants as columns at fraction fx, messages top to bottom with their real text.
  // items: ['act', c, y0, y1, col], ['msg', a, b, y, text, color, { dash, cut }], ['brace', c, y0, y1, text, color]
  const seq = (ctx, w, h, cols, items, bottom = h - 4) => {
    const X = (c) => w * cols[c][1], top = 4;
    cols.forEach(([name, fx, sub, dim], c) => {
      const near = Math.min(...cols.map((o, j) => (j === c ? 1e4 : Math.abs(o[1] - fx) * w)), 2 * Math.min(X(c), w - X(c)));
      const bw = Math.min(140, near - 8), hh = sub ? 40 : 30;
      C.line(ctx, [[X(c), top + hh], [X(c), bottom]], '#dee2e6', 1.2);
      card(ctx, { x: X(c) - bw / 2, y: top, w: bw, h: hh, t: name, s: sub, size: 12 }, { dim });
    });
    items.filter((it) => it[0] === 'act').forEach(([, c, y0, y1, col = BLUE]) => {
      ctx.beginPath(); ctx.roundRect(X(c) - 6, y0, 12, y1 - y0, 3); ctx.fillStyle = col[0]; ctx.fill();
      ctx.strokeStyle = col[2]; ctx.lineWidth = 1; ctx.stroke();
    });
    items.filter((it) => it[0] === 'brace').forEach(([, c, y0, y1, text, color]) => {
      const x = X(c) + 14;
      C.line(ctx, [[x, y0], [x + 5, y0], [x + 5, y1], [x, y1]], color, 1.6);
      C.text(ctx, text, x + 11, (y0 + y1) / 2, { size: 12, weight: 700, color, base: 'middle' });
    });
    items.filter((it) => it[0] === 'msg').forEach(([, a, b, y, text, color = INK.blue, o = {}]) => {
      const d = b > a ? 1 : -1, x0 = X(a) + 6 * d, x1 = o.cut ? X(b) - 30 * d : X(b) - 6 * d;
      if (o.cut) { C.line(ctx, [[x0, y], [x1, y]], color, 1.8); cross(ctx, x1 + 8 * d, y, color); }
      else arrow(ctx, [[x0, y], [x1, y]], color, 1.8, o.dash ? [5, 4] : null);
      const sw = tw(ctx, text, 11.5, 700), mx = Math.max(sw / 2 + 2, Math.min(w - sw / 2 - 2, (x0 + x1) / 2));
      C.text(ctx, text, mx, y - 8, { size: 11.5, weight: 700, color, align: 'center' });
    });
  };

  // ---- namespace: the same process, packet and user seen from the host and from inside.
  const NS = {
    1: { left: '호스트의 PID', right: '컨테이너 안 PID', L: ['1  systemd', '812  containerd', '4321  node', '4350  node'], R: ['1  node', '30  node'], mine: [2, 3], links: [[2, 0], [3, 1]], note: ['같은 프로세스, 번호만 다르다', INK.blue] },
    2: { left: '호스트의 장치', right: '컨테이너 안 장치', L: ['eth0  192.168.0.10', 'cni0  브리지', 'veth3a2f'], R: ['eth0  10.244.1.5', 'node  :8080'], mine: [2], path: true, note: ['컨테이너만의 eth0, IP, 포트', INK.blue] },
    3: { left: '호스트의 UID', right: '컨테이너 안 UID', L: ['0  root', '1000  deploy', '100000'], R: ['0  root'], mine: [2], links: [[2, 0]], back: true, note: ['안의 root가 밖에서는 권한 없는 UID 100000', INK.green] },
  };
  still('container-ns', (root) => 70 + NS[root.dataset.scene || 1].L.length * 40, (ctx, w, h, root) => {
    const s = NS[root.dataset.scene || 1], G = 34, pw = (w - G) / 2, rx = pw + G, row = (r) => 32 + r * 40, ph = row(s.L.length) - 6;
    panel(ctx, 0, 0, pw, ph, s.left);
    panel(ctx, rx, 0, pw, ph, s.right, INK.blue);
    s.L.forEach((t, r) => cell(ctx, 8, row(r), pw - 16, 26, t, s.mine.includes(r) ? BLUE : WHITE, { left: true }));
    s.R.forEach((t, r) => cell(ctx, rx + 8, row(r), pw - 16, 26, t, BLUE, { left: true }));
    const mid = (r) => row(r) + 13;
    (s.links || []).forEach(([l, r]) => {
      const a = [pw - 8, mid(l)], b = [rx + 8, mid(r)];
      arrow(ctx, s.back ? [b, a] : [a, b], INK.blue, 1.8);
    });
    if (s.path) {
      const cx = pw / 2, rc = rx + pw / 2;
      [0, 1].forEach((r) => arrow(ctx, [[cx, row(r) + 26], [cx, row(r + 1)]], INK.blue));
      arrow(ctx, [[pw - 8, mid(2)], [rx + 8, mid(0)]], INK.blue);
      arrow(ctx, [[rc, row(0) + 26], [rc, row(1)]], INK.blue);
    }
    note(ctx, s.note[0], w / 2, ph + 22, s.note[1], { align: 'center', maxW: w });
  });

  // ---- cgroup: the directory tree, the order runc writes it, and the usage the kernel counts.
  // Data: runc process_linux.go Apply(pid) before Set(resources); Guaranteed pod, systemd driver; 1Gi = 1073741824.
  still('container-cgroup', (root) => ({ 1: 236, 2: 160, 3: 262, 4: 150 })[root.dataset.scene || 1], (ctx, w, h, root) => {
    const sc = Number(root.dataset.scene || 1);
    if (sc === 1) {
      C.text(ctx, '/sys/fs/cgroup', 0, 10, { size: 11.5, weight: 700, color: U.strong, base: 'middle' });
      const L = [['kubepods.slice', 'kubelet이 만듦', U.text], ['kubepods-pod1a2b.slice', '파드 cgroup, kubelet이 만듦', U.text], ['cri-containerd-9f3c.scope', '컨테이너 cgroup, runc가 만듦', INK.blue]];
      const y0 = 22, hd = 40;
      L.forEach(([name, by, col], j) => {
        const x = j * 12, y = y0 + j * hd, bw = w - 2 * x, bh = 194 - 10 * j - y;
        C.box(ctx, x, y, bw, bh, { fill: j === 2 ? '#fff' : j ? '#f1f3f5' : U.plot, stroke: j === 2 ? BLUE[2] : '#ced4da', r: 8 });
        C.text(ctx, name, x + 10, y + 15, { size: 11.5, weight: 700, color: j === 2 ? INK.blue : U.strong, base: 'middle' });
        C.text(ctx, by, x + 10, y + 31, { size: 11, color: col, base: 'middle' });
      });
      let fx = 32;
      const fy = y0 + 2 * hd + 38;
      ['memory.max', 'cpu.max', 'cgroup.procs'].forEach((f) => { const fw = tw(ctx, f, 11.5, 600) + 12; cell(ctx, fx, fy, fw, 24, f, WHITE); fx += fw + 4; });
      note(ctx, '부모의 상한이 자식 전체에 한 번 더 걸린다', w / 2, h - 12, INK.blue, { align: 'center', maxW: w });
      return;
    }
    if (sc === 4) {
      const n = 16, used = 10, gap = 3, cw = (w - (n - 1) * gap) / n, y = 40;
      C.text(ctx, 'memory.current', 0, 12, { size: 11.5, weight: 700, color: U.strong, base: 'middle' });
      C.text(ctx, '640M / 1024M', w, 12, { size: 12, weight: 700, color: INK.blue, align: 'right', base: 'middle' });
      for (let i = 0; i < n; i++) cell(ctx, i * (cw + gap), y, cw, 28, '', i < used ? ['#93c5fd', '', '#60a5fa'] : WHITE);
      C.line(ctx, [[w - 1, y - 8], [w - 1, y + 36]], INK.red, 2);
      C.text(ctx, 'memory.max 1073741824', w, y + 50, { size: 11.5, weight: 700, color: INK.red, align: 'right', base: 'middle' });
      C.text(ctx, '칸 하나 = 64M', 0, y + 50, { size: 11, color: U.text, base: 'middle' });
      note(ctx, '앱이 처음 쓰는 메모리부터 이 상한 안에서 센다', w / 2, y + 82, INK.blue, { align: 'center', maxW: w });
      return;
    }
    const cols = [['runc', 0.1], ['cgroup 파일', 0.64, '9f3c.scope'], ['앱', 0.9, sc === 2 ? '아직 없음' : 'node', sc === 2]];
    const g = sc === 3 ? INK.grey : INK.blue;
    const bottom = sc === 2 ? 124 : 228, items = [['act', 0, 50, bottom - 6], ['msg', 0, 1, 70, 'mkdir 9f3c.scope', g], ['msg', 0, 1, 104, '4321 → cgroup.procs', g]];
    if (sc === 2) {
      seq(ctx, w, h, cols, items, bottom);
      note(ctx, '앱이 뜨기 전에 PID부터 넣는다', w / 2, 146, INK.blue, { align: 'center', maxW: w });
      return;
    }
    items.push(['msg', 0, 1, 138, '1073741824 → memory.max'], ['msg', 0, 1, 172, '100000 100000 → cpu.max'], ['msg', 0, 2, 206, 'exec 앱', INK.green], ['act', 2, 210, bottom - 6, GREEN]);
    seq(ctx, w, h, cols, items, bottom);
    note(ctx, '상한을 다 쓴 다음에 앱이 시작된다', w / 2, 248, INK.green, { align: 'center', maxW: w });
  });

  // ---- Image layers: base at the bottom, one layer per file-changing instruction; two images on one base.
  still('container-layers', (root) => (root.dataset.scene === '2' ? 184 : 252), (ctx, w, h, root) => {
    if (root.dataset.scene === '2') {
      const cw = (w - 10) / 2, base = 96;
      [['api 이미지', ['소스 2MB', 'node_modules 60MB']], ['worker 이미지', ['소스 1MB', 'node_modules 45MB']]].forEach(([name, ls], c) => {
        const x = c * (cw + 10);
        C.text(ctx, name, x + 2, 10, { size: 11.5, weight: 700, color: U.strong, base: 'middle' });
        ls.forEach((s, r) => cell(ctx, x, 24 + r * 36, cw, 30, s, BLUE));
      });
      cell(ctx, 0, base, w, 32, 'node:22-slim 베이스 레이어', MUTE, { lw: 2 });
      C.text(ctx, '같은 sha256, 디스크에 한 벌', w / 2, base + 48, { size: 11, color: U.text, align: 'center', base: 'middle' });
      note(ctx, '두 이미지가 베이스 한 벌을 같이 읽는다', w / 2, h - 12, INK.blue, { align: 'center', maxW: w });
      return;
    }
    const L = [['CMD node /app/server.js', '레이어 없음'], ['COPY . /app/', '소스 2MB'], ['RUN cd /app && npm ci', 'node_modules 60MB'], ['COPY package*.json /app/', 'package.json 4KB'], ['FROM node:22-slim', '베이스']];
    C.text(ctx, 'api:1.0 이미지 (아래부터 쌓임)', 0, 10, { size: 11.5, weight: 700, color: U.strong, base: 'middle' });
    L.forEach(([cmd, layer], r) => {
      const y = 24 + r * 38, cmdOnly = r === 0;
      cell(ctx, 0, y, w, 32, '', cmdOnly ? ['#fff', '', ORANGE[2]] : r === 4 ? MUTE : BLUE, { dash: cmdOnly ? [5, 4] : null });
      C.text(ctx, cmd, 10, y + 16.5, { size: 11.5, weight: 600, color: U.strong, base: 'middle' });
      C.text(ctx, layer, w - 10, y + 16.5, { size: 11.5, weight: 700, color: cmdOnly ? INK.orange : r === 4 ? U.text : INK.blue, align: 'right', base: 'middle' });
    });
    note(ctx, '파일을 바꾼 명령만 레이어가 된다', w / 2, h - 12, INK.blue, { align: 'center', maxW: w });
  });

  // ---- OverlayFS: merged on top, upperdir in the middle, lowerdir at the bottom; what one read, edit or delete changes.
  const FILES = ['app.js', 'nginx.conf', 'old.log'];
  const PL = [['merged', '컨테이너가 보는 /'], ['upperdir', '쓰기 레이어'], ['lowerdir', '이미지 레이어, 읽기 전용']];
  still('container-overlay', 266, (ctx, w, h, root) => {
    const sc = Number(root.dataset.scene || 1), BY = (p) => p * 70, cw = Math.min(100, w * 0.24), cx = (j) => w * (0.22 + 0.3 * j), fy = (p) => BY(p) + 28;
    PL.forEach(([name, sub], p) => {
      panel(ctx, 0, BY(p), w, 60);
      C.text(ctx, name, 10, BY(p) + 15, { size: 11.5, weight: 700, color: U.strong, base: 'middle' });
      C.text(ctx, sub, 18 + tw(ctx, name, 11.5, 700), BY(p) + 15, { size: 11, color: U.text, base: 'middle' });
    });
    const box = (p, j, s, col, o) => cell(ctx, cx(j) - cw / 2, fy(p), cw, 24, s, col, o);
    const link = (j, to, color = LINE) => C.dashed(ctx, cx(j), fy(0) + 24, cx(j), fy(to), color);
    FILES.forEach((f, j) => box(2, j, f, MUTE));
    const lx = cx(1) + cw / 2 + 9, edge = cx(1) + cw / 2;
    if (sc === 1) {
      [0, 2].forEach((j) => link(j, 2));
      FILES.forEach((f, j) => box(0, j, f, WHITE));
      box(1, 1, '없음', ['#fff', INK.grey, LINE], { dash: [4, 3] });
      arrow(ctx, [[edge, fy(0) + 12], [lx, fy(0) + 12], [lx, fy(2) + 12], [edge, fy(2) + 12]], INK.blue);
      label(ctx, '찾기', lx + 6, fy(1) + 12, INK.blue, 'left');
      note(ctx, 'upperdir에 없으면 lowerdir 파일을 복사 없이 읽는다', w / 2, h - 32, INK.blue, { align: 'center', maxW: w });
    } else if (sc === 2) {
      [0, 2].forEach((j) => link(j, 2));
      link(1, 1, ORANGE[2]);
      FILES.forEach((f, j) => box(0, j, f, j === 1 ? ORANGE : WHITE));
      box(1, 1, 'nginx.conf', ORANGE);
      arrow(ctx, [[edge, fy(2) + 12], [lx, fy(2) + 12], [lx, fy(1) + 12], [edge, fy(1) + 12]], INK.orange);
      label(ctx, 'copy-up 후 고침', lx + 6, fy(1) + 12, INK.orange, 'left');
      note(ctx, '사본을 고치고 lowerdir 원본은 그대로 둔다', w / 2, h - 32, INK.orange, { align: 'center', maxW: w });
    } else {
      [0, 1].forEach((j) => link(j, 2));
      link(2, 1, RED[2]);
      [0, 1].forEach((j) => box(0, j, FILES[j], WHITE));
      box(0, 2, 'old.log', ['#fff', INK.grey, LINE], { dash: [4, 3] });
      const sw = tw(ctx, 'old.log', 11.5, 600);
      C.line(ctx, [[cx(2) - sw / 2 - 2, fy(0) + 12.5], [cx(2) + sw / 2 + 2, fy(0) + 12.5]], INK.red, 1.6);
      box(1, 2, '화이트아웃', ['#495057', '#fff', '#495057']);
      note(ctx, 'lowerdir의 old.log는 그대로 남는다', w / 2, h - 32, INK.red, { align: 'center', maxW: w });
    }
  });

  // ---- Root switch: chroot leaves the cwd outside the new root; pivot_root plus umount removes the way up.
  const NODE = { root: ['/', 0.3, 0], bin: ['bin', 0.06, 1], etc: ['etc', 0.3, 1], srv: ['srv', 0.62, 1], app: ['app', 0.62, 2], abin: ['bin', 0.38, 3], alib: ['lib', 0.62, 3], out: ['.out', 0.86, 3] };
  const EDGE = [['root', 'bin'], ['root', 'etc'], ['root', 'srv'], ['srv', 'app'], ['app', 'abin'], ['app', 'alib'], ['app', 'out']];
  const UPPER = new Set(['root', 'bin', 'etc', 'srv']);
  still('container-root', 280, (ctx, w, h, root) => {
    const piv = root.dataset.scene === '2', X = (f) => 24 + f * (w - 48), Y = (lv) => 18 + lv * 52, at = (id) => [X(NODE[id][1]), Y(NODE[id][2])];
    const gone = (id) => piv && UPPER.has(id);
    const [ax, ay] = at('app'), [ox, oy] = at('out'), [sx, sy] = at('srv'), [rx, ry] = at('root');
    const sub = { x: X(0.38) - 30, y: ay - 20, w: X(0.86) - X(0.38) + 60, h: Y(3) - ay + 40 };
    C.box(ctx, sub.x, sub.y, sub.w, sub.h, { fill: piv ? '#eff6ff' : '#fff', stroke: BLUE[2], dash: piv ? null : [5, 4], r: 10 });
    if (!piv) C.box(ctx, ox - 30, oy - 17, 60, 34, { fill: '#eff6ff', stroke: INK.blue, r: 8 });
    EDGE.forEach(([a, b]) => {
      const p = at(a), q = at(b);
      ctx.save(); if (gone(a)) ctx.setLineDash([4, 3]);
      C.line(ctx, [[p[0], p[1] + 12], [q[0], q[1] - 12]], gone(a) ? '#dee2e6' : '#adb5bd', 1.4); ctx.restore();
    });
    Object.entries(NODE).forEach(([id, [s]]) => {
      const [x, y] = at(id);
      cell(ctx, x - 22, y - 12, 44, 24, s, gone(id) ? ['#fff', INK.grey, '#dee2e6'] : WHITE, { dash: gone(id) ? [4, 3] : null });
    });
    cell(ctx, ax + 28, ay - 11, 38, 22, 'cwd', ORANGE);
    const steps = piv
      ? ['① pivot_root: app을 /로 올린다', '② umount: 옛 루트를 떼어 낸다', '③ cd ..: /에서 더 오르지 못한다']
      : ['① 런타임이 app을 /로 chroot', '② .out으로 한 번 더 chroot: cwd는 바깥', '③ cd ..를 반복해 진짜 /까지 오른다'];
    if (piv) {
      C.text(ctx, '① 새 /', sub.x + 8, sub.y + 14, { size: 11.5, weight: 700, color: INK.blue, base: 'middle' });
      C.text(ctx, '옛 루트', rx + 28, ry, { size: 11.5, weight: 600, color: INK.grey, base: 'middle' });
      const m = [sx, (sy + ay) / 2];
      cross(ctx, m[0], m[1]);
      C.text(ctx, '② 떼어 냄', m[0] - 12, m[1], { size: 11.5, weight: 700, color: INK.red, align: 'right', base: 'middle' });
      C.line(ctx, [[ax + 47, ay - 12], [ax + 47, ay - 17]], INK.green, 2);
      C.line(ctx, [[ax + 40, ay - 18], [ax + 54, ay - 18]], INK.green, 2.4);
      C.text(ctx, '③', ax + 72, ay, { size: 12, weight: 700, color: INK.green, base: 'middle' });
    } else {
      C.text(ctx, '① 처음 /', sub.x + 8, sub.y + 14, { size: 11.5, weight: 700, color: INK.blue, base: 'middle' });
      C.text(ctx, '② 새 /', ox, oy - 26, { size: 11.5, weight: 700, color: INK.blue, align: 'center', base: 'middle' });
      arrow(ctx, [[ax + 47, ay - 12], [ax + 47, sy], [sx + 24, sy]], INK.red, 2);
      arrow(ctx, [[sx - 24, sy - 6], [rx + 26, ry + 4]], INK.red, 2);
      C.text(ctx, '③ cd ..', ax + 54, (ay + sy) / 2, { size: 11.5, weight: 700, color: INK.red, base: 'middle' });
      note(ctx, '진짜 /', rx + 28, ry, INK.red);
    }
    steps.forEach((s, i) => C.text(ctx, s, 0, Y(3) + 32 + i * 18, { size: 11.5, weight: 600, color: U.strong, base: 'middle' }));
    note(ctx, piv ? '/ 위로 올라갈 마운트가 없다' : 'chroot 안에서 진짜 /에 닿는다', 0, h - 12, piv ? INK.green : INK.red, { maxW: w });
  });

  // ---- PID 1 and docker stop, as sequences. Data: docker stop waits 10 s by default, then SIGKILL.
  still('container-pid1', 284, (ctx, w, h) => {
    seq(ctx, w, h, [['docker stop', 0.2], ['앱', 0.78, 'PID 1, 핸들러 없음']], [
      ['act', 1, 48, 236],
      ['msg', 0, 1, 74, 'SIGTERM', INK.red, { cut: true }],
      ['brace', 0, 82, 222, '기본 10초 대기', INK.orange],
      ['msg', 0, 1, 230, 'SIGKILL', INK.red],
    ], 240);
    C.text(ctx, '닿지 않음', w * 0.78 - 30, 92, { size: 11.5, weight: 700, color: INK.red, align: 'right', base: 'middle' });
    note(ctx, '10초 동안 앱이 그대로 돈다', w * 0.78 - 14, 170, INK.red, { align: 'right', maxW: w * 0.36 });
    C.text(ctx, '강제 종료', w * 0.78, 254, { size: 11.5, weight: 700, color: INK.red, align: 'center', base: 'middle' });
  });
  still('container-init', 236, (ctx, w, h) => {
    seq(ctx, w, h, [['docker stop', 0.16], ['tini', 0.5, 'PID 1'], ['앱', 0.84, 'tini의 자식']], [
      ['act', 1, 48, 166], ['act', 2, 48, 128],
      ['msg', 0, 1, 74, 'SIGTERM'],
      ['msg', 1, 2, 108, 'SIGTERM 전달'],
      ['msg', 2, 1, 150, '종료 상태', U.purple, { dash: true }],
    ], 172);
    C.text(ctx, '끝남', w * 0.84 + 12, 128, { size: 11.5, weight: 700, color: INK.green, base: 'middle' });
    const y = note(ctx, '앱은 핸들러 없어도 바로 끝난다', w / 2, 192, INK.green, { align: 'center', maxW: w });
    note(ctx, 'tini가 거둬서 좀비가 남지 않는다', w / 2, y, INK.green, { align: 'center', maxW: w });
  });

  // ---- Server stacks: where one file read goes in a VM, a container and a lightweight VM.
  const stack = (id, modeOf) => still(id, 266, (ctx, w, h, root) => {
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
    const hostRed = mode === 'ct';
    cell(ctx, 0, HY, w, 30, '', hostRed ? RED : MUTE);
    C.text(ctx, mode === 'vm' ? '하이퍼바이저' : mode === 'ct' ? '호스트 커널 (하나)' : '호스트 커널', w - 10, HY + 15.5, { size: 11.5, weight: 700, color: hostRed ? INK.red : U.strong, align: 'right', base: 'middle' });
    C.box(ctx, 0, WY, w, 52, { fill: U.plot, stroke: '#ced4da', r: 8 });
    C.text(ctx, '하드웨어', 8, WY + 26, { size: 11.5, weight: 700, color: U.strong, base: 'middle' });
    const hw = Math.min(70, (w - 80) / 3 - 6), hx = (j) => w - 8 - (3 - j) * (hw + 6) + 6;
    ['CPU', '메모리', '디스크'].forEach((s, j) => cell(ctx, hx(j), WY + 12, hw, 28, s, j === 2 ? BLUE : WHITE));
    const ax = ux(0) + uw - 16, dx = hx(2) + hw / 2, ly = WY - 5;
    C.text(ctx, 'read()', ax - 6, 40, { size: 11.5, weight: 700, color: INK.blue, align: 'right', base: 'middle' });
    arrow(ctx, [[ax, 40], [ax, ly], [dx, ly], [dx, WY + 12]], INK.blue, 2);
    const notes = {
      vm: [['파일 읽기가 커널을 한 번 더 거친다', INK.orange], ['VM마다 커널 메모리를 따로 쓴다', INK.orange]],
      ct: [['게스트 커널 없이 호스트 커널로 바로 간다', INK.blue], ['커널 취약점 하나가 모든 컨테이너에 닿는다', INK.red]],
      kata: [['앱의 시스템 콜을 게스트 커널이 먼저 받는다', INK.green], ['대신 컨테이너마다 커널 메모리가 든다', INK.orange]],
    }[mode];
    let y = WY + 72;
    notes.forEach(([s, c]) => { y = note(ctx, s, 0, y, c, { maxW: w }) + 2; });
  });
  stack('container-stack', (root) => (root.dataset.scene === '2' ? 'ct' : 'vm'));
  stack('container-vm', () => 'kata');

  // ---- copy-up cost as bars on one scale. Data: disk writes about 1 GB/s, rough.
  still('container-cow', 226, (ctx, w, h, root) => {
    const big = root.dataset.scene === '2', x0 = 0, x1 = w - 46, X = (f) => x0 + f * (x1 - x0);
    C.text(ctx, big ? 'DB 파일 2GB의 한 줄 고침' : '설정 파일 4KB의 한 줄 고침', 0, 10, { size: 12.5, weight: 700, color: U.strong, base: 'middle' });
    [['첫 쓰기 전 copy-up 시간', ['0', '1초', '2초'], big ? '약 2초' : '1ms 미만'], ['upperdir에 더 쓰는 공간', ['0', '1GB', '2GB'], big ? '2GB' : '4KB']].forEach(([label, ticks, val], r) => {
      const y = 36 + r * 70;
      C.text(ctx, label, 0, y, { size: 11.5, weight: 600, color: U.text, base: 'middle' });
      C.box(ctx, x0, y + 10, x1 - x0, 22, { fill: U.plot, stroke: '#dee2e6', r: 4 });
      const bw = big ? X(1) - x0 : 3;
      ctx.beginPath(); ctx.roundRect(x0, y + 10, bw, 22, 4); ctx.fillStyle = '#f59e0b'; ctx.fill();
      C.text(ctx, val, x0 + bw + 6, y + 21.5, { size: 12, weight: 700, color: big ? INK.red : U.strong, base: 'middle' });
      ticks.forEach((t, i) => C.text(ctx, t, X(i / 2), y + 44, { size: 11, color: U.text, align: i ? (i === 2 ? 'right' : 'center') : 'left', base: 'middle' }));
    });
    const y = note(ctx, big ? '이 2초 동안 첫 쓰기가 기다린다' : 'copy-up이 없을 때와 차이가 없다', 0, 184, big ? INK.red : INK.green, { maxW: w });
    C.text(ctx, '디스크가 초당 약 1GB를 쓴다고 본 대략값', 0, y + 4, { size: 11, color: U.text, base: 'middle' });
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

  // Volume: the same write() goes through OverlayFS into upperdir, or straight to a host directory.
  still('container-volume', 318, (ctx, w, h, root) => {
    const vol = root.dataset.scene === '2', T = topo(w), { APP, ROOT, OV, UP, CT } = T, ox = OV.x + OV.w - 16, ex = CT.x + CT.w - 6;
    const p = vol ? [[APP.x + APP.w, by(APP)], [ex, by(APP)], [ex, T.gapY], [bx(UP), T.gapY], [bx(UP), UP.y]]
      : [[bx(APP), APP.y + APP.h], [bx(ROOT), ROOT.y], [ROOT.x, by(ROOT)], [OV.x + OV.w, by(OV)], [ox, by(OV)], ...upPath(T).reverse().slice(1)];
    drawGroups(ctx, T);
    arrow(ctx, p, vol ? INK.green : INK.blue, 2.2);
    drawCards(ctx, T, vol ? { UP: ['볼륨', T.small ? null : '호스트 디렉터리'] } : {}, { lit: ['UP'], dim: vol ? ['OV', 'ROOT'] : [] });
    C.text(ctx, 'write()', vol ? ex - 6 : bx(APP) + 6, (APP.y + APP.h + ROOT.y) / 2, { size: 11.5, weight: 700, color: vol ? INK.green : INK.blue, align: vol ? 'right' : 'left', base: 'middle' });
    note(ctx, vol ? 'OverlayFS를 거치지 않고 docker rm 뒤에도 남는다' : 'OverlayFS를 지나 upperdir에 쌓이고 docker rm 하면 지워진다', w / 2, 284, vol ? INK.green : INK.red, { align: 'center', maxW: w });
  });

  // user namespace: the container's UID 0 maps to an unprivileged host UID that cannot write root-owned files.
  still('container-userns', 246, (ctx, w) => {
    const cw = Math.min(170, w * 0.38), L = 10, R = w - 10 - cw;
    panel(ctx, 0, 0, w, 72, '컨테이너 안', INK.blue);
    card(ctx, { x: L, y: 26, w: cw, h: 40, t: '앱', s: 'root, UID 0' });
    panel(ctx, 0, 82, w, 36, null);
    const mw = tw(ctx, 'UID 0 → 100000', 12, 700);
    C.text(ctx, 'UID 0 → 100000', w - 10, 100, { size: 12, weight: 700, color: INK.blue, align: 'right', base: 'middle' });
    C.text(ctx, 'user namespace', w - 18 - mw, 100, { size: 11.5, weight: 700, color: U.strong, align: 'right', base: 'middle' });
    panel(ctx, 0, 128, w, 80, '호스트');
    card(ctx, { x: L, y: 158, w: cw, h: 40, t: '같은 앱', s: 'UID 100000' });
    card(ctx, { x: R, y: 158, w: cw, h: 40, t: '호스트 파일', s: 'root 소유' });
    arrow(ctx, [[L + cw / 2, 66], [L + cw / 2, 158]], INK.blue);
    C.line(ctx, [[L + cw + 4, 178], [R - 14, 178]], INK.red, 1.8);
    cross(ctx, R - 8, 178);
    C.text(ctx, '쓰기 거부', (L + cw + R) / 2, 170, { size: 11.5, weight: 700, color: INK.red, align: 'center' });
    note(ctx, '빠져나와도 호스트 파일을 고치지 못한다', w / 2, 228, INK.green, { align: 'center', maxW: w });
  });
})();
