// Versions v2..v4 of the volume post figures (v1 is volume.js). v2 the real thing (terminal output, config),
// v3 flow (sequence diagram or node graph), v4 one metric. Keys are figure ids, with #scene for split figures.
(() => {
  const U = hwa.ui, C = hwa.cv, TAU = Math.PI * 2;
  const RED = '#c92a2a', ORG = '#b45309', BLU = '#1d4ed8', PUR = '#6d28d9', DARK = '#343a40', INK = '#495057', MUT = U.muted;
  const SOFT = { [BLU]: '#dbeafe', [PUR]: '#ede9fe', [ORG]: '#fef3c7', [RED]: '#fee2e2', [INK]: '#f1f3f5', [MUT]: '#f1f3f5', [DARK]: '#f1f3f5' };
  const clip = (t, a, b) => Math.max(0, Math.min(1, (t - a) / (b - a)));
  const ease = (t, a, b) => hwa.smooth((t - a) / (b - a));
  const lerp = (a, b, k) => a + (b - a) * k;
  // Plays T seconds once, holds the last frame, repeats.
  const loopT = (time, T, hold = 2.5) => Math.min(time % (T + hold), T);
  const pk = (s, small) => (Array.isArray(s) ? s[small ? 1 : 0] : s);
  const fmt = (v) => (Math.round(v / 100) * 100).toLocaleString('en-US');
  const vary = (id, n, o) => hwa.variant(`volume-${id}`, n, o);
  // Terminal versions play 1.3 times faster than the shared pace.
  const fast = (id, n, o) => vary(id, n, { ...o, still: o.still / 1.3, frame: (ctx, w, h, t, say) => o.frame(ctx, w, h, t * 1.3, say) });
  const T = (ctx, s, x, y, o = {}) => C.text(ctx, s, x, y, { size: 11, color: U.text, base: 'middle', ...o });
  const tw = (ctx, s, size = 11, weight = 400) => { ctx.font = U.font(size, weight); return ctx.measureText(s).width; };
  const halo = (ctx, s, x, y, size, weight, align) => {
    const wd = tw(ctx, s, size, weight), x0 = align === 'center' ? x - wd / 2 : align === 'right' ? x - wd : x;
    ctx.fillStyle = 'rgba(255,255,255,0.94)'; ctx.fillRect(x0 - 3, y - size / 2 - 3, wd + 6, size + 6);
  };
  const lab = (ctx, s, x, y, col = BLU, align = 'center', size = 11) => { halo(ctx, s, x, y, size, 700, align); T(ctx, s, x, y, { size, weight: 700, color: col, align }); };
  const MONO = (size = 12, weight = 500) => `${weight} ${size}px "JetBrains Mono", ui-monospace, Menlo, monospace`;
  const mtext = (ctx, s, x, y, col, { size = 12, weight = 500, align = 'left' } = {}) => {
    ctx.font = MONO(size, weight); ctx.fillStyle = col; ctx.textAlign = align; ctx.textBaseline = 'middle'; ctx.fillText(s, x, y);
  };
  const dots = (p) => '.'.repeat(1 + (Math.floor(p * 3) % 3));

  // ---- v2 parts: light terminal window and its rows.
  const term = (ctx, x, y, w, h, title) => {
    C.box(ctx, x, y, w, h, { r: 8 });
    ctx.fillStyle = U.plot; ctx.fillRect(x + 1, y + 1, w - 2, 22);
    C.line(ctx, [[x, y + 23.5], [x + w, y + 23.5]], U.grid, 1);
    [0, 1, 2].forEach((i) => { ctx.beginPath(); ctx.arc(x + 13 + i * 11, y + 12, 3.2, 0, TAU); ctx.fillStyle = '#ced4da'; ctx.fill(); });
    if (title) T(ctx, title, x + w / 2, y + 12.5, { weight: 600, color: MUT, align: 'center' });
  };
  // rows: { at, t, c, run, end, hi, right, rc, wait, sm }. t, run and right take [wide, narrow].
  // run shows until end; wait grows a hatched bar from at to end; sm limits the row to narrow (true) or wide (false).
  const tlog = (ctx, x, y, w, p, rows, small, lh = 19) => {
    const size = small ? 11 : 12;
    let i = 0;
    rows.forEach((r) => {
      if (p < r.at || (r.sm !== undefined && r.sm !== small)) return;
      const yy = y + i++ * lh + lh / 2, running = r.end !== undefined && p < r.end && !r.wait;
      ctx.globalAlpha = clip(p, r.at, r.at + 0.25);
      if (r.hi && !running) { ctx.fillStyle = SOFT[r.hi]; ctx.fillRect(x - 6, yy - lh / 2 + 1, w + 12, lh - 2); }
      const s = running ? pk(r.run, small) + dots(p) : pk(r.t, small);
      mtext(ctx, s, x, yy, running ? MUT : r.c || INK, { size, weight: r.c && !running ? 700 : 500 });
      if (r.wait) {
        ctx.font = MONO(size, 700);
        const x0 = x + ctx.measureText(s).width + 8, ww = Math.min(110, w - (x0 - x) - 4) * clip(p, r.at, r.end);
        if (ww > 1) { ctx.fillStyle = C.hatch(ctx, ORG); ctx.fillRect(x0, yy - 5, ww, 10); ctx.strokeStyle = ORG; ctx.lineWidth = 1; ctx.strokeRect(x0 + 0.5, yy - 4.5, ww - 1, 9); }
      }
      if (r.right && !running) T(ctx, pk(r.right, small), x + w, yy, { color: r.rc || MUT, weight: 700, align: 'right' });
      ctx.globalAlpha = 1;
    });
  };
  const cmd = (at, t, o = {}) => ({ at, t, c: BLU, ...o });
  const out = (at, t, o = {}) => ({ at, t, ...o });
  const pill = (ctx, x, y, s, col) => {
    ctx.font = U.font(11, 700);
    const cw = ctx.measureText(s).width + 16;
    ctx.beginPath(); ctx.roundRect(x - cw, y - 9, cw, 18, 9); ctx.fillStyle = SOFT[col] || '#fff'; ctx.fill();
    T(ctx, s, x - cw / 2, y + 0.5, { weight: 700, color: col, align: 'center' });
  };
  const termFig = (id, { T: dur, title, rows, lh = 19, n = 0, extra }) => fast(id, 2, {
    height: 32 + (n || rows.length) * lh + 14, still: dur,
    frame: (ctx, w, h, time) => {
      const p = loopT(time, dur), small = w < 480;
      term(ctx, 0, 0, w, h - 2, pk(title, small));
      tlog(ctx, 14, 32, w - 28, p, typeof rows === 'function' ? rows(p, small) : rows, small, lh);
      if (extra) extra(ctx, w, h, p, small);
    },
  });

  // ---- Diagram parts.
  // Node box: white by default; col tints the border; bad is a red hatch for a failed part.
  const node = (ctx, b, name, sub, { col, bad, dash, k = 1, size = 12, subCol } = {}) => {
    if (k <= 0) return;
    ctx.save(); ctx.globalAlpha = Math.min(1, k);
    ctx.beginPath(); ctx.roundRect(b.x + 0.5, b.y + 0.5, b.w - 1, b.h - 1, 7);
    ctx.fillStyle = bad ? SOFT[RED] : '#fff'; ctx.fill();
    if (bad) { ctx.fillStyle = C.hatch(ctx, '#fca5a5'); ctx.fill(); }
    ctx.setLineDash(dash ? [4, 3] : bad ? [4, 3] : []); ctx.strokeStyle = bad ? RED : col || '#ced4da'; ctx.lineWidth = col && !bad ? 1.8 : 1; ctx.stroke(); ctx.setLineDash([]);
    const cx = b.x + b.w / 2, cy = b.y + b.h / 2;
    T(ctx, name, cx, sub ? cy - 8 : cy, { size, weight: 700, color: bad ? RED : dash ? MUT : col || DARK, align: 'center' });
    if (sub) T(ctx, sub, cx, cy + 9, { color: bad ? RED : subCol || MUT, weight: subCol ? 700 : 400, align: 'center' });
    ctx.restore();
  };
  const group = (ctx, b, label, col = MUT) => { C.box(ctx, b.x, b.y, b.w, b.h, { fill: U.plot, r: 10 }); if (label) T(ctx, label, b.x + 10, b.y + 14, { weight: 700, color: col }); };
  const cross = (ctx, x, y, r = 5) => {
    ctx.strokeStyle = RED; ctx.lineWidth = 2.2; ctx.beginPath();
    ctx.moveTo(x - r, y - r); ctx.lineTo(x + r, y + r); ctx.moveTo(x + r, y - r); ctx.lineTo(x - r, y + r); ctx.stroke(); ctx.lineWidth = 1;
  };
  // Arrow along pts grown to k. fail stops it short with a cross; label sits at (lx, ly).
  const arr = (ctx, pts, k, col = BLU, o = {}) => {
    if (k <= 0) return;
    if (o.fail) {
      const q = C.pathAt(pts, 0.78 * k);
      ctx.save(); if (o.dash) ctx.setLineDash([4, 3]); C.line(ctx, q, col, 1.6); ctx.restore();
      if (k >= 1) { const [a, b] = q.slice(-2), ang = Math.atan2(b[1] - a[1], b[0] - a[0]); cross(ctx, b[0] + 7 * Math.cos(ang), b[1] + 7 * Math.sin(ang)); }
    } else C.arrow(ctx, pts, k, col, { width: o.w || 1.6, dash: o.dash ? [4, 3] : null });
    if (o.label && k > 0.5) {
      ctx.save(); ctx.globalAlpha = clip(k, 0.5, 1);
      lab(ctx, o.label, o.lx, o.ly, o.lc || col, o.align || 'center');
      ctx.restore();
    }
  };
  const chip = (ctx, s, x, y, col = BLU, k = 1) => {
    if (k <= 0) return 0;
    const cw = tw(ctx, s, 11, 600) + 14;
    ctx.save(); ctx.globalAlpha = Math.min(1, k);
    ctx.beginPath(); ctx.roundRect(x - cw / 2, y - 10, cw, 20, 5); ctx.fillStyle = SOFT[col] || '#fff'; ctx.fill();
    ctx.strokeStyle = col; ctx.lineWidth = 1; ctx.stroke();
    T(ctx, s, x, y + 0.5, { weight: 600, color: col, align: 'center' });
    ctx.restore();
    return cw;
  };
  const badge = (ctx, x, y, n) => {
    ctx.beginPath(); ctx.arc(x, y, 8.5, 0, TAU); ctx.fillStyle = BLU; ctx.fill();
    T(ctx, String(n), x, y + 0.5, { weight: 700, color: '#fff', align: 'center' });
  };
  const hatchRect = (ctx, x, y, w, h, col = RED) => {
    if (w <= 0 || h <= 0) return;
    ctx.fillStyle = SOFT[col]; ctx.fillRect(x, y, w, h);
    ctx.fillStyle = C.hatch(ctx, col === RED ? '#f87171' : '#f59e0b'); ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = col; ctx.lineWidth = 1; ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
  };

  // ---- Sequence diagram: cols are participants; each item is one row revealed in order.
  // ['m', from, to, text, colour, { dash, fail }], ['n', col (-1 = left edge), text, colour], ['x', col, label] (col fails here).
  // acts: [col, fromRow, toRow, colour, label]: an activation bar growing between those rows.
  const SQ = 0.8;
  const seqFig = (id, n, { cols, items, acts = [], gap = 32 }) => {
    const hh = cols.some(Array.isArray) ? 40 : 30, top = hh + 28, Y = (i) => top + i * gap, dur = items.length * SQ;
    vary(id, n, {
      height: Y(items.length - 1) + 22, still: dur,
      frame: (ctx, w, h, time) => {
        const p = loopT(time, dur), small = w < 480, nc = cols.length, X = (c) => (w / nc) * (c + 0.5), K = (i) => ease(p, i * SQ, i * SQ + 0.5);
        const dead = {};
        items.forEach((it, i) => { if (it[0] === 'x' && K(i) > 0) dead[it[1]] = i; });
        cols.forEach((col, c) => {
          const [name, sub] = [].concat(col), bw = Math.min(w / nc - 8, 150), d = dead[c], yd = d === undefined ? h - 2 : Y(d) - 9;
          C.line(ctx, [[X(c), 2 + hh], [X(c), yd]], '#cbd5e1', 1);
          if (d !== undefined) { ctx.save(); ctx.setLineDash([3, 4]); C.line(ctx, [[X(c), Y(d) + 9], [X(c), h - 2]], '#fca5a5', 1.5); ctx.restore(); }
          node(ctx, { x: X(c) - bw / 2, y: 2, w: bw, h: hh }, pk(name, small), sub && pk(sub, small), { bad: d !== undefined, size: small ? 11.5 : 12 });
        });
        acts.forEach(([c, a, b, col, label]) => {
          const k = clip(p, a * SQ, b * SQ);
          if (k <= 0) return;
          const y0 = Y(a), y1 = lerp(Y(a), Y(b), k);
          ctx.beginPath(); ctx.roundRect(X(c) - 6, y0, 12, y1 - y0, 3); ctx.fillStyle = SOFT[col]; ctx.fill(); ctx.strokeStyle = col; ctx.lineWidth = 1; ctx.stroke();
          if (label && k >= 1) lab(ctx, label, X(c) + (c === nc - 1 ? -12 : 12), (y0 + y1) / 2, col, c === nc - 1 ? 'right' : 'left');
        });
        items.forEach((it, i) => {
          const k = K(i), y = Y(i);
          if (k <= 0) return;
          if (it[0] === 'm') {
            const [, a, b, text, col = BLU, o = {}] = it, dir = b > a ? 1 : -1, x0 = X(a) + dir * 7, x1 = X(b) - dir * 7;
            arr(ctx, [[x0, y], [x1, y]], k, col, { ...o, label: pk(text, small), lx: (x0 + x1) / 2, ly: y - 10 });
          } else if (it[0] === 'n') {
            const [, c, text, col = RED] = it;
            ctx.save(); ctx.globalAlpha = k;
            lab(ctx, pk(text, small), c < 0 ? 2 : X(c), y, col, c < 0 ? 'left' : 'center', small ? 11.5 : 12);
            ctx.restore();
          } else if (it[0] === 'x') {
            ctx.save(); ctx.globalAlpha = k; lab(ctx, pk(it[2], small), X(it[1]), y, RED, 'center', 12); ctx.restore();
          }
        });
      },
    });
  };

  // ---- v4 parts.
  const big = (ctx, label, value, x, y, col, { size = 40, align = 'left' } = {}) => {
    T(ctx, label, x, y, { size: 12, weight: 600, color: MUT, align });
    T(ctx, value, x, y + 34, { size, weight: 700, color: col, align });
  };
  const gauge = (ctx, cx, cy, r, f, col, value, label) => {
    ctx.lineCap = 'butt';
    ctx.beginPath(); ctx.arc(cx, cy, r, Math.PI, TAU); ctx.strokeStyle = U.cell; ctx.lineWidth = 16; ctx.stroke();
    if (f > 0) { ctx.beginPath(); ctx.arc(cx, cy, r, Math.PI, Math.PI + Math.PI * Math.min(1, f)); ctx.strokeStyle = col; ctx.stroke(); }
    T(ctx, value, cx, cy - 16, { size: 30, weight: 700, color: col, align: 'center' });
    if (label) T(ctx, label, cx, cy + 14, { size: 12, weight: 600, color: MUT, align: 'center' });
  };
  const cells = (ctx, x, y, w, n, filled, col, ch = 14) => {
    const g = 3, cw = (w - (n - 1) * g) / n;
    for (let i = 0; i < n; i++) {
      const on = i < filled;
      ctx.fillStyle = on ? SOFT[col] : '#fff'; ctx.fillRect(x + i * (cw + g), y, cw, ch);
      ctx.strokeStyle = on ? col : U.grid; ctx.lineWidth = 1; ctx.strokeRect(x + i * (cw + g) + 0.5, y + 0.5, cw - 1, ch - 1);
    }
  };

  // ================= pod volumes: emptyDir =================
  const KDIR = 'node-1$ ls /var/lib/kubelet/pods/…/cache', F3 = '1.tmp  2.tmp  3.tmp';
  termFig('emptydir', {
    T: 7.2, title: 'node-1', rows: [
      cmd(0, '$ kubectl exec app -c sidecar -- ls /cache'), out(0.5, F3),
      cmd(1.2, '$ kubectl get pod app'), out(1.6, 'app   2/2    Running  1', { c: RED, right: '재시작', rc: RED }),
      cmd(2.4, '$ kubectl exec app -- ls /cache'), out(2.8, F3, { hi: BLU, right: 'emptyDir', rc: BLU }),
      cmd(3.6, '$ kubectl exec app -- ls /tmp'), out(4.0, '(비어 있음)', { c: RED, right: '쓰기 레이어', rc: RED }),
      cmd(4.8, '$ kubectl delete pod app'), out(5.2, 'pod "app" deleted'),
      cmd(6.0, KDIR), out(6.5, ["ls: cannot access '…/cache': No such file or directory", 'No such file or directory'], { c: RED }),
    ],
  });
  seqFig('emptydir', 3, {
    cols: ['kubelet', '앱', '사이드카', ['/cache', 'emptyDir']],
    items: [
      ['m', 1, 3, 'write 1~3.tmp'], ['m', 2, 3, 'read 1.tmp', PUR],
      ['n', 1, '앱 재시작', RED], ['m', 1, 3, 'ls /cache', PUR], ['m', 3, 1, '1~3.tmp', PUR, { dash: true }],
      ['n', 0, '파드 삭제', INK], ['m', 0, 3, 'emptyDir 지움', RED], ['x', 3, '지워짐'],
    ],
  });
  vary('emptydir', 4, {
    height: 110, still: 2.4,
    frame: (ctx, w, h, time) => {
      const p = loopT(time, 4.4), n = [0.3, 0.7, 1.1].filter((t) => p >= t).length, rs = p >= 1.8, gone = p >= 3.2;
      big(ctx, 'emptyDir', gone ? '0개' : `${n}개`, 0, 12, gone ? RED : BLU);
      big(ctx, '쓰기 레이어', rs ? '0개' : `${n}개`, w / 2, 12, rs ? RED : DARK);
      if (rs) lab(ctx, gone ? '파드 삭제' : '앱 재시작', 0, 96, RED, 'left', 12);
    },
  });

  // ================= hostPath and local PV =================
  termFig('hostpath', {
    T: 4.4, title: 'kubectl', rows: [
      cmd(0, '$ kubectl get pod app -o wide'), out(0.4, 'app   Running   node-a'),
      cmd(0.9, '$ kubectl exec app -- ls /mnt/data'), out(1.3, 'access.log  error.log'),
      cmd(1.9, '$ kubectl get node node-a'), out(2.3, 'node-a   NotReady', { c: RED }),
      cmd(2.8, '$ kubectl get pod app -o wide'), out(3.2, 'app   Running   node-b'),
      cmd(3.6, '$ kubectl exec app -- ls -l /mnt/data'), out(4.0, 'total 0', { c: RED, right: '빈 디렉터리', rc: RED }),
    ],
  });
  termFig('localpv', {
    T: 3.6, title: 'kubectl', rows: [
      cmd(0, '$ kubectl get node node-a'), out(0.4, 'node-a   NotReady', { c: RED }),
      cmd(0.9, '$ kubectl get pod app'), out(1.3, 'app   0/1   Pending', { c: ORG }),
      cmd(1.9, '$ kubectl describe pod app'), out(2.4, 'Warning  FailedScheduling', { c: ORG }),
      out(2.6, "  1 node(s) didn't match PersistentVolume's", { sm: false }), out(2.6, '  node affinity', { sm: false }),
      out(2.6, "  1 node(s) didn't match", { sm: true }), out(2.6, "  PersistentVolume's node affinity", { sm: true }),
      out(3.0, '  nodeAffinity: node-a', { c: BLU }),
    ],
    n: 9,
  });
  seqFig('hostpath', 3, {
    cols: [['노드 A', '/mnt/data'], '스케줄러', ['노드 B', '/mnt/data']], gap: 34,
    items: [['n', 0, '로그 2개', BLU], ['x', 0, '꺼짐'], ['m', 1, 2, '파드 배정'], ['n', 2, '비어 있음', RED]],
  });
  seqFig('localpv', 3, {
    cols: [['노드 A', 'local PV'], '스케줄러', '노드 B'], gap: 34,
    items: [['n', 0, ['nodeAffinity: node-a', 'node-a 고정'], BLU], ['x', 0, '꺼짐'], ['m', 1, 2, '파드 배정', RED, { fail: true }], ['n', 1, 'Pending', ORG]],
  });
  vary('hostpath', 4, {
    height: 110, still: 3,
    frame: (ctx, w, h, time) => {
      const p = loopT(time, 3), moved = p >= 1.6;
      big(ctx, '파드가 보는 로그 파일', moved ? '0개' : '2개', 0, 12, moved ? RED : BLU);
      chip(ctx, moved ? 'node-b /mnt/data' : 'node-a /mnt/data', 70, 94, moved ? RED : INK);
    },
  });
  vary('localpv', 4, {
    height: 124, still: 4,
    frame: (ctx, w, h, time) => {
      const p = loopT(time, 4), pend = p >= 1;
      big(ctx, '파드 상태', pend ? 'Pending' : 'Running', 0, 12, pend ? ORG : DARK);
      T(ctx, '노드 A 디스크에 로그 2개', w, 12, { color: MUT, align: 'right' });
      if (pend) { hatchRect(ctx, 0, 84, w * clip(p, 1, 4), 14, ORG); T(ctx, '노드 A 복귀까지 대기', 0, 112, { color: ORG, weight: 700 }); }
    },
  });

  // ================= PV and CSI =================
  termFig('csi', {
    T: 5, title: 'kubectl', rows: [
      cmd(0, '$ kubectl get pvc log-data'), { at: 0.4, end: 1.4, run: 'log-data  Pending', t: 'log-data  Bound  pvc-3f2a  100Gi', right: '1', rc: BLU },
      cmd(1.8, ['node-1$ lsblk /dev/nvme1n1', 'node$ lsblk /dev/nvme1n1']), out(2.3, 'nvme1n1   100G  disk', { right: '2', rc: BLU }),
      cmd(3.2, '$ kubectl exec app -- df -T /data'), out(3.8, '/dev/nvme1n1   ext4   /data', { hi: BLU, right: '3', rc: BLU }),
    ],
  });
  vary('csi', 3, {
    height: 236, still: 6,
    frame: (ctx, w, h, time) => {
      const p = loopT(time, 6), small = w < 480;
      const ROWS = [
        ['만들기', [['PVC', '100Gi gp3'], ['디스크', '클라우드 API'], ['PV', '등록']]],
        ['붙이기', [['파드', '노드 배정'], ['디스크', '노드 VM에'], ['/dev/nvme1n1', null]]],
        ['마운트', [['kubelet', 'CSI 플러그인'], ['ext4', '포맷'], ['/data', '파드 안']]],
      ];
      const L = 26, g = small ? 16 : 40, bw = (w - L - 2 * g) / 3;
      ROWS.forEach(([title, boxes], r) => {
        const y = 8 + r * 76, t0 = r * 2;
        if (p < t0) return;
        badge(ctx, 9, y + 36, r + 1);
        T(ctx, title, L, y + 2, { weight: 700, color: MUT });
        boxes.forEach(([nm, sub], j) => {
          const k = ease(p, t0 + j * 0.6, t0 + j * 0.6 + 0.4), b = { x: L + j * (bw + g), y: y + 14, w: bw, h: 44 };
          if (j) arr(ctx, [[b.x - g + 2, b.y + 22], [b.x - 2, b.y + 22]], k, BLU);
          node(ctx, b, nm, sub, { k, size: small ? 11 : 12, col: r === 2 && j === 2 ? BLU : null });
        });
      });
    },
  });
  vary('csi', 4, {
    height: 120, still: 5,
    frame: (ctx, w, h, time) => {
      const p = loopT(time, 5), small = w < 480, st = p < 1.2 ? 0 : p < 2.4 ? 1 : p < 3.6 ? 2 : 3;
      const LBL = ['PVC', '1 만들기', '2 붙이기', '3 마운트'], VAL = ['Pending', 'PV 등록', '/dev/nvme1n1', '/data'];
      big(ctx, LBL[st], VAL[st], 0, 12, st ? BLU : ORG, { size: small ? 30 : 38 });
      const sw = (w - 8) / 3;
      ['만들기', '붙이기', '마운트'].forEach((s, i) => {
        const f = clip(p, 1.2 * i + 0.2, 1.2 * (i + 1));
        ctx.fillStyle = U.cell; ctx.fillRect(i * (sw + 4), 84, sw, 10);
        ctx.fillStyle = BLU; ctx.fillRect(i * (sw + 4), 84, sw * f, 10);
        T(ctx, s, i * (sw + 4), 108, { color: f >= 1 ? BLU : MUT, weight: 700 });
      });
    },
  });

  // ================= storage stack =================
  const STK = [['앱', 'write() 4KB'], ['파일시스템', 'LV 블록 81920'], ['LVM', 'md0 블록 82176'], ['RAID 10', '디스크 3, 4'], ['연결 방식', 'SCSI WRITE'], ['명령 큐', '큐 칸 하나'], ['디스크', '섹터에 기록']];
  const lsRow = (a, b, c, d) => a.padEnd(10) + b.padEnd(8) + c.padEnd(5) + d;
  termFig('stack', {
    T: 4.6, title: 'node-1', rows: [
      cmd(0, '$ lsblk -s -o NAME,TYPE,TRAN,MOUNTPOINT'), out(0.4, lsRow('NAME', 'TYPE', 'TRAN', 'MOUNT'), { c: MUT }),
      out(0.4, lsRow('data-log', 'lvm', '', '/data')), out(0.4, lsRow('└─md0', 'raid10', '', '')),
      out(0.4, lsRow('  ├─sdc', 'disk', 'sas', '')), out(0.4, lsRow('  └─sdd', 'disk', 'sas', '')),
      cmd(1.2, '$ echo "$LINE" >> /data/access.log', { right: 'write() 4KB', rc: BLU }),
    ],
    extra: (ctx, w, h, p, small) => {
      // The 4KB write lights each device row in turn with the block number it lands on.
      [[2.0, 2, 'LV 블록 81920'], [2.8, 3, 'md0 블록 82176'], [3.6, 4, 'SCSI WRITE'], [3.6, 5, 'SCSI WRITE']].forEach(([t, row, s]) => {
        if (p < t) return;
        const y = 32 + row * 19 + 9.5;
        ctx.globalAlpha = clip(p, t, t + 0.3);
        ctx.strokeStyle = BLU; ctx.lineWidth = 1.5; ctx.strokeRect(8.5, y - 8.5, w - 17, 17);
        T(ctx, s, w - 14, y, { weight: 700, color: BLU, align: 'right' });
        ctx.globalAlpha = 1;
      });
    },
  });
  vary('stack', 3, {
    height: 306, still: 6,
    frame: (ctx, w, h, time) => {
      const p = loopT(time, 6), small = w < 480, bw = small ? 104 : 140, nh = 28, step = 44, x0 = small ? 0 : 60;
      STK.forEach(([nm], i) => {
        const y = 2 + i * step, k = ease(p, i * 0.8, i * 0.8 + 0.4);
        node(ctx, { x: x0, y, w: bw, h: nh }, nm, null, { k, size: small ? 11.5 : 12, col: i === 6 && k >= 1 ? BLU : null });
        if (i === 6) return;
        const ka = ease(p, i * 0.8 + 0.3, i * 0.8 + 0.8), ym = y + nh + (step - nh) / 2;
        arr(ctx, [[x0 + bw / 2, y + nh + 1], [x0 + bw / 2, y + step - 1]], ka, BLU);
        if (ka > 0.5) {
          ctx.globalAlpha = clip(ka, 0.5, 1);
          ctx.save(); ctx.setLineDash([2, 3]); C.line(ctx, [[x0 + bw / 2 + 6, ym], [x0 + bw + 10, ym]], '#cbd5e1', 1); ctx.restore();
          T(ctx, STK[i][1], x0 + bw + 14, ym, { size: 12, weight: 700, color: BLU });
          ctx.globalAlpha = 1;
        }
      });
    },
  });
  vary('stack', 4, {
    height: 116, still: 6,
    frame: (ctx, w, h, time) => {
      const p = loopT(time, 6), small = w < 480, cur = Math.min(6, Math.floor(p / 0.8));
      big(ctx, STK[cur][0], STK[cur][1], 0, 12, BLU, { size: small ? 28 : 36 });
      const g = 4, cw = (w - 6 * g) / 7;
      STK.forEach((s, i) => {
        ctx.fillStyle = i <= cur ? BLU : U.cell; ctx.fillRect(i * (cw + g), 84, cw, 8);
        if (!small || i === 0 || i === 6) T(ctx, s[0], i * (cw + g) + (small && i === 6 ? cw : 0), 104, { color: i === cur ? BLU : MUT, weight: i === cur ? 700 : 400, align: small && i === 6 ? 'right' : 'left' });
      });
    },
  });

  // ================= LVM =================
  [0, 1].forEach((m) => {
    const id = `lvm#${m + 1}`, split = m ? [2500, 2500] : [5000, 0];
    const at = (p, a = 1.6, b = 3.6) => { const k = clip(p, a, b), pv = split.map((v) => v * k); return { k, pv, proc: pv.map((v) => Math.min(v, 3000)), wait: pv.reduce((s, v) => s + Math.max(0, v - 3000), 0) }; };
    termFig(id, {
      T: 4.2, title: 'vm-1', n: m ? 6 : 7,
      rows: (p) => {
        const { proc } = at(p), f = (v) => v.toFixed(2).padStart(8);
        return [
          cmd(0, '$ lvs --segments -o lv_name,segtype,devices'),
          ...(m ? [out(0.4, 'log  striped  /dev/vdb(0),/dev/vdc(0)')] : [out(0.4, 'log  linear   /dev/vdb(0)'), out(0.4, 'log  linear   /dev/vdc(0)')]),
          cmd(1.0, '$ iostat -dx vdb vdc 1'), out(1.4, 'Device       w/s', { c: MUT }),
          out(1.6, `vdb     ${f(proc[0])}`, proc[0] >= 2999 ? { c: RED, right: '상한 3,000', rc: RED } : {}),
          out(1.6, `vdc     ${f(proc[1])}`, proc[1] >= 2999 ? { c: RED, right: '상한 3,000', rc: RED } : {}),
        ];
      },
      extra: (ctx, w, h, p) => {
        const { k, wait } = at(p);
        if (k > 0) pill(ctx, w - 8, 12, wait ? `대기 ${fmt(wait)}` : `요청 ${fmt(5000 * k)}`, wait ? RED : BLU);
      },
    });
    vary(id, 3, {
      height: 196, still: 4,
      frame: (ctx, w, h, time) => {
        const p = loopT(time, 4), small = w < 480, { k, pv, proc, wait } = at(p, 0.6, 3);
        const A = { x: 0, y: 70, w: small ? 56 : 80, h: 48 }, L = { x: A.w + (small ? 20 : 60), y: 54, w: small ? 62 : 90, h: 80 };
        const dw = small ? 96 : 150, D = [{ x: w - dw, y: 24, w: dw, h: 62 }, { x: w - dw, y: 124, w: dw, h: 62 }];
        node(ctx, A, '앱', '5,000/s');
        node(ctx, L, 'LV', m ? 'striped' : 'linear');
        arr(ctx, [[A.x + A.w, 94], [L.x, 94]], 1, BLU, { w: 1.6 + 3 * k });
        D.forEach((b, j) => {
          const over = pv[j] > 3000, ex = over ? b.x - 38 : b.x, col = pv[j] > 0 ? (j ? PUR : BLU) : '#ced4da';
          const ys = 94 + (j ? 14 : -14), ye = b.y + b.h / 2;
          arr(ctx, [[L.x + L.w, ys], [ex - 2, ye]], 1, col, { w: 1.2 + 3 * pv[j] / 5000 });
          lab(ctx, `${fmt(proc[j])}/s`, (L.x + L.w + ex) / 2 + (small ? 4 : 0), (ys + ye) / 2 + (j ? 12 : -12), pv[j] > 0 ? col : MUT);
          node(ctx, b, j ? 'vdc' : 'vdb', '상한 3,000', { col: proc[j] >= 2999 ? RED : null, subCol: proc[j] >= 2999 ? RED : null });
          if (over) {
            hatchRect(ctx, b.x - 36, b.y + 10, 32, (b.h - 20) * Math.min(1, wait / 2000), RED);
            T(ctx, `대기 ${fmt(wait)}`, b.x - 36, b.y - 12, { weight: 700, color: RED });
          }
        });
      },
    });
    vary(id, 4, {
      height: 122, still: 4,
      frame: (ctx, w, h, time) => {
        const p = loopT(time, 4), small = w < 480, { k, proc, wait } = at(p, 0.4, 3);
        const done = proc[0] + proc[1];
        big(ctx, '처리 / 요청 IOPS', `${fmt(done)} / ${fmt(5000 * k)}`, 0, 12, wait ? RED : BLU, { size: small ? 30 : 38 });
        const S = (v) => (w * v) / 5000;
        ctx.fillStyle = U.cell; ctx.fillRect(0, 84, w, 14);
        ctx.fillStyle = '#93c5fd'; ctx.fillRect(0, 84, S(done), 14);
        hatchRect(ctx, S(done), 84, S(wait), 14, RED);
        if (wait) T(ctx, `대기 ${fmt(wait)}`, w, 112, { weight: 700, color: RED, align: 'right' });
        T(ctx, m ? 'vdb 2,500 + vdc 2,500' : 'vdb만 3,000', 0, 112, { color: MUT });
      },
    });
  });

  // ================= RAID =================
  const MODE = ['JBOD', 'RAID 0', 'RAID 10'], CAPS = ['64TB', '64TB', '32TB'], FT = 2.8;
  const RAIDROWS = [
    [cmd(0, '$ ls /mnt/sda /mnt/sdb'), out(0.4, '/mnt/sda: app.log'), out(0.4, '/mnt/sdb: db.log'),
      out(FT, 'I/O error, dev sdb, sector 2048', { c: RED }),
      cmd(FT + 0.5, '$ cat /mnt/sda/app.log'), out(FT + 0.9, '10:01:02 GET / 200'),
      cmd(FT + 1.3, '$ cat /mnt/sdb/db.log'), out(FT + 1.7, 'cat: /mnt/sdb/db.log: Input/output error', { c: RED })],
    [cmd(0, '$ cat /proc/mdstat'), out(0.4, ['md0 : active raid0 sdd[3] sdc[2] sdb[1] sda[0]', 'md0 : active raid0 sd[a-d]']),
      out(FT, 'I/O error, dev sdb, sector 2048', { c: RED }),
      cmd(FT + 0.5, '$ cat /data/app.log'), out(FT + 0.9, 'cat: /data/app.log: Input/output error', { c: RED }),
      cmd(FT + 1.3, '$ cat /data/db.log'), out(FT + 1.7, 'cat: /data/db.log: Input/output error', { c: RED })],
    [cmd(0, '$ cat /proc/mdstat'), out(0.4, ['md0 : active raid10 sdd[3] sdc[2] sdb[1] sda[0]', 'md0 : active raid10 sd[a-d]']), out(0.4, '      [4/4] [UUUU]'),
      out(FT, ['md/raid10:md0: Disk failure on sdb, disabling device.', 'md/raid10:md0: Disk failure on sdb'], { c: RED }),
      cmd(FT + 0.5, '$ cat /proc/mdstat'), out(FT + 0.9, '      [4/3] [U_UU]', { c: ORG, right: '짝 하나로 동작', rc: ORG }),
      cmd(FT + 1.3, '$ cat /data/db.log'), out(FT + 1.7, '10:01:02 INSERT 1 row', { hi: BLU })],
  ];
  [0, 1, 2].forEach((m) => {
    const id = `raid#${m + 1}`, FILES = ['app.log', 'db.log'];
    // Disks that hold pieces of file f: JBOD one disk each, RAID 0 and RAID 10 all four.
    const on = (f) => (m === 0 ? [f] : [0, 1, 2, 3]), lost = (f) => m !== 2 && on(f).includes(1);
    termFig(id, { T: FT + 2.1, title: `${MODE[m]}, ${CAPS[m]}`, rows: RAIDROWS[m] });
    vary(id, 3, {
      height: 230, still: 4,
      frame: (ctx, w, h, time) => {
        const p = loopT(time, 4), small = w < 480, failed = p >= FT, fw = small ? 70 : 96, dw = small ? 82 : 130;
        const dx = w - dw - (m === 2 ? 36 : 0), D = (d) => ({ x: dx, y: 30 + d * 50, w: dw, h: 38 }), Fb = (f) => ({ x: 0, y: 62 + f * 80, w: fw, h: 34 });
        T(ctx, MODE[m], 0, 9, { size: 12, weight: 700, color: DARK });
        T(ctx, CAPS[m], dx + dw, 9, { color: U.text, align: 'right' });
        let n = 0;
        FILES.forEach((s, f) => on(f).forEach((d) => {
          const k = ease(p, 0.3 + n++ * 0.22, 0.6 + n * 0.22), a = Fb(f), b = D(d), y0 = a.y + a.h / 2 + (d - 1.5) * 4, y1 = b.y + b.h / 2 + (f ? 6 : -6);
          const bad = failed && d === 1, col = bad ? RED : f ? PUR : BLU;
          arr(ctx, [[a.x + a.w + 2, y0], [a.x + a.w + 26, y0], [b.x - 24, y1], [b.x - 2, y1]], k, col, { dash: bad, w: 1.3 });
        }));
        for (let d = 0; d < 4; d++) node(ctx, D(d), failed && d === 1 ? '디스크 2 고장' : `디스크 ${d + 1}`, null, { bad: failed && d === 1, size: small ? 11 : 12 });
        if (m === 2) [0, 2].forEach((d) => {
          const y0 = D(d).y + 6, y1 = D(d + 1).y + 32, x = dx + dw + 6;
          C.line(ctx, [[x - 4, y0], [x, y0], [x, y1], [x - 4, y1]], '#868e96', 1);
          T(ctx, '미러', x + 5, (y0 + y1) / 2, { weight: 700, color: U.text });
        });
        FILES.forEach((s, f) => {
          const bad = failed && lost(f) && p >= FT + 0.4;
          node(ctx, Fb(f), s, bad ? '잃음' : null, { bad, col: bad ? null : f ? PUR : BLU, size: small ? 11.5 : 12 });
        });
      },
    });
    vary(id, 4, {
      height: 110, still: 4,
      frame: (ctx, w, h, time) => {
        const p = loopT(time, 4), failed = p >= FT, left = failed ? FILES.filter((s, f) => !lost(f)).length : 2;
        big(ctx, '읽히는 파일', `${left}/2`, 0, 12, left < 2 ? RED : BLU);
        big(ctx, `${MODE[m]} 용량`, CAPS[m], w / 2, 12, DARK);
        if (failed) T(ctx, '디스크 2 고장', 0, 98, { weight: 700, color: RED });
      },
    });
  });

  // ================= attach: DAS, iSCSI, VM volume =================
  termFig('attach#1', {
    T: 3, title: 'server-1', rows: [
      cmd(0, '$ lsblk -d -o NAME,TRAN,TYPE'), out(0.4, 'NAME  TRAN  TYPE', { c: MUT }),
      ...'abcdef'.split('').map((c, i) => out(0.6 + i * 0.3, `sd${c}   sas   disk`)),
    ],
  });
  seqFig('attach#1', 3, {
    cols: ['커널', 'SAS HBA', ['디스크 선반', 'sda ~ sdf']],
    items: [['m', 0, 1, 'SCSI WRITE 4KB'], ['m', 1, 2, 'SAS 케이블', DARK], ['m', 2, 1, '완료', PUR, { dash: true }], ['m', 1, 0, '완료', PUR, { dash: true }]],
  });
  vary('attach#1', 4, {
    height: 110, still: 2.6,
    frame: (ctx, w, h, time) => {
      const p = loopT(time, 2.6), n = Math.min(6, Math.floor(clip(p, 0.2, 2) * 6.99));
      big(ctx, '/dev/sda ~ sdf', `${n}개`, 0, 12, BLU);
      const x = Math.min(200, w * 0.45);
      cells(ctx, x, 32, w - x, 6, n, BLU, 22);
      T(ctx, '서버 1대에만 보인다', w, 74, { color: MUT, align: 'right' });
    },
  });
  termFig('attach#2', {
    T: 3.6, title: 'server-1', rows: [
      cmd(0, '$ iscsiadm -m discovery -t st -p 10.0.0.9'), out(0.5, '10.0.0.9:3260,1 iqn.2026-12.lab:lun0'),
      cmd(1.2, '$ iscsiadm -m node --login'), out(1.7, ['Login to [iface: default, target: iqn.2026-12.lab:lun0] successful.', 'Login to [… lun0] successful.']),
      cmd(2.4, '$ lsblk -d -o NAME,TRAN'), out(2.9, 'sdb   iscsi', { hi: BLU, right: 'LUN 0', rc: BLU }),
    ],
  });
  seqFig('attach#2', 3, {
    cols: ['커널', 'NIC', '스위치', ['타깃', 'LUN 0']],
    items: [['m', 0, 1, 'SCSI WRITE'], ['m', 1, 3, 'TCP 3260'], ['m', 3, 1, '완료', PUR, { dash: true }], ['m', 1, 0, '완료', PUR, { dash: true }], ['n', 2, '왕복 +0.1ms', ORG]],
  });
  vary('attach#2', 4, {
    height: 160, still: 2.4,
    frame: (ctx, w, h, time) => {
      const p = loopT(time, 2.4), k = ease(p, 0.4, 1.8), small = w < 480;
      big(ctx, '왕복마다', '+0.1ms', 0, 12, ORG);
      const bx = small ? 40 : 56, bw = w - bx;
      [['HDD', 10, '10ms + 0.1ms'], ['SSD', 0.1, '0.1ms + 0.1ms']].forEach(([nm, base, s], i) => {
        const y = 86 + i * 38, S = (v) => (bw * v) / (base + 0.1);
        T(ctx, nm, 0, y + 7, { weight: 700, color: DARK });
        ctx.fillStyle = '#93c5fd'; ctx.fillRect(bx, y, S(base), 14);
        hatchRect(ctx, bx + S(base), y, Math.max(2, S(0.1) * k), 14, ORG);
        T(ctx, s, w, y + 25, { color: i ? ORG : MUT, weight: i ? 700 : 400, align: 'right' });
      });
    },
  });
  // VM volume: requests climb past the 3,000 cap from second 3.
  const dem = (s) => (s < 3 ? 1500 : s < 4.5 ? 1500 + ((s - 3) / 1.5) * 3000 : 4500);
  termFig('attach#3', {
    T: 4.6, title: 'vm-a', lh: 17, n: 12,
    rows: [cmd(0, '$ iostat -dx vda 1'), out(0.3, 'Device       w/s', { c: MUT }),
      ...[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((s) => {
        const d = dem(s), v = Math.min(3000, d);
        return out(0.3 + s * 0.4, `vda     ${v.toFixed(2).padStart(8)}`, d > 3000 ? { c: RED, right: `대기 ${fmt(d - 3000)}`, rc: RED } : { right: `요청 ${fmt(d)}` });
      })],
  });
  vary('attach#3', 3, {
    height: 170, still: 4.5,
    frame: (ctx, w, h, time) => {
      const p = loopT(time, 4.5), small = w < 480, d = dem(10 * clip(p, 0.2, 4.2)), v = Math.min(3000, d), wait = d - v;
      const A = { x: 0, y: 40, w: small ? 54 : 80, h: 48 }, V = { x: w - (small ? 74 : 110), y: 40, w: small ? 74 : 110, h: 48 }, gx = (A.x + A.w + V.x) / 2 + 10;
      node(ctx, A, '앱', 'VM A');
      node(ctx, V, '볼륨', null);
      arr(ctx, [[A.x + A.w + 2, 64], [gx - 4, 64]], 1, ORG, { w: 1 + 4 * d / 4500, label: `요청 ${fmt(d)}`, lx: (A.x + A.w + gx) / 2, ly: 48 });
      arr(ctx, [[gx + 4, 64], [V.x - 2, 64]], 1, BLU, { w: 1 + 4 * v / 4500, label: `처리 ${fmt(v)}`, lx: (gx + V.x) / 2, ly: 48 });
      C.line(ctx, [[gx, 30], [gx, 98]], RED, 3);
      T(ctx, '상한 3,000', gx, 20, { weight: 700, color: RED, align: 'center' });
      const qw = small ? 70 : 110;
      hatchRect(ctx, gx - qw / 2, 108, qw, 40 * (wait / 1500), RED);
      if (wait > 0) T(ctx, `대기 ${fmt(wait)}`, gx, 160, { weight: 700, color: RED, align: 'center' });
    },
  });
  vary('attach#3', 4, {
    height: 150, still: 4.5,
    frame: (ctx, w, h, time) => {
      const p = loopT(time, 4.5), d = dem(10 * clip(p, 0.2, 4.2)), v = Math.min(3000, d), cap = v >= 2999;
      gauge(ctx, w / 2, 104, 78, v / 3000, cap ? RED : BLU, fmt(v), '처리 IOPS, 상한 3,000');
      T(ctx, `요청 ${fmt(d)}`, 0, 140, { color: MUT });
      if (d > 3000) T(ctx, `대기 ${fmt(d - 3000)}`, w, 140, { weight: 700, color: RED, align: 'right' });
    },
  });

  // ================= command queues =================
  [0, 1].forEach((m) => {
    const id = `queue#${m + 1}`, tot = (p, a, b) => Math.round(64 * clip(p, a, b));
    termFig(id, {
      T: 3.8, title: 'server-1', n: 7,
      rows: [
        ...(m ? [cmd(0, '$ ls /sys/block/nvme0n1/mq'), out(0.4, '0  1  2  3', { right: '코어마다 큐', rc: BLU })]
          : [cmd(0, '$ cat /sys/block/sdb/device/queue_depth'), out(0.4, '32', { right: 'AHCI 큐 1개', rc: BLU })]),
        cmd(0.9, `$ cat /sys/block/${m ? 'nvme0n1' : 'sdb'}/inflight`),
        ...[1.4, 2.1, 2.8, 3.5].map((t) => {
          const n = tot(t, 1.2, 3.4), q = m ? n : Math.min(32, n), k = n - q;
          return out(t, `       0 ${String(q).padStart(8)}`, k ? { c: RED, right: `커널 대기 ${k}`, rc: RED } : { right: '커널 대기 0' });
        }),
      ],
    });
    if (m) seqFig(id, 3, {
      cols: ['코어 0~3', ['NVMe 큐 4개', '코어마다'], 'SSD'],
      items: [['m', 0, 1, '코어마다 16개'], ['n', 1, '커널 대기 0', MUT], ['m', 1, 2, '64개'], ['m', 2, 1, '완료', PUR, { dash: true }]],
    });
    else seqFig(id, 3, {
      cols: ['코어 0~3', '커널', ['AHCI 큐', '32칸'], 'SSD'],
      items: [['m', 0, 1, '명령 64개'], ['m', 1, 2, '32개'], ['m', 2, 3, '32개'], ['m', 3, 2, '완료', PUR, { dash: true }], ['m', 1, 2, '남은 32개']],
      acts: [[1, 1.3, 4, ORG, '대기 32']],
    });
    vary(id, 4, {
      height: 128, still: 3.4,
      frame: (ctx, w, h, time) => {
        const p = loopT(time, 3.4), n = tot(p, 0.2, 3), q = m ? n : Math.min(32, n), k = n - q;
        big(ctx, '커널 대기', `${k}개`, 0, 12, k ? RED : DARK);
        T(ctx, m ? '큐 4개 x 16' : 'AHCI 큐 32칸', w, 12, { color: MUT, align: 'right' });
        const g = 2, cw = (w - 31 * g) / 32;
        for (let i = 0; i < 64; i++) {
          const x = (i % 32) * (cw + g), y = 76 + Math.floor(i / 32) * 18, inQ = i < q, wait = i >= q && i < n;
          if (wait) hatchRect(ctx, x, y, cw, 14, ORG);
          else { ctx.fillStyle = inQ ? '#93c5fd' : '#fff'; ctx.fillRect(x, y, cw, 14); if (!inQ) { ctx.strokeStyle = U.grid; ctx.strokeRect(x + 0.5, y + 0.5, cw - 1, 13); } }
        }
        T(ctx, '명령 64개', 0, 120, { color: MUT });
      },
    });
  });

  // ================= disk media =================
  const SEEK = [6, 9, 4, 10, 7, 8, 5, 9], ROT = [3, 6, 1, 5, 4, 2, 7, 3], DUR = SEEK.map((s, k) => s + ROT[k]);
  const START = DUR.map((_, k) => DUR.slice(0, k).reduce((a, v) => a + v, 0)), MSF = 7 / 89;
  termFig('media#1', {
    T: 7.8, title: 'node-1', rows: [
      cmd(0, '$ ioping -c 8 /dev/sdb'),
      ...DUR.map((d, k) => ({ at: 0.4 + START[k] * MSF, end: 0.4 + (START[k] + d) * MSF, run: `4 KiB <<< /dev/sdb: request=${k + 1}`, t: `4 KiB <<< /dev/sdb: request=${k + 1} time=${d} ms` })),
      out(7.6, '8 requests completed in 89 ms', { c: RED }),
    ],
  });
  termFig('media#2', {
    T: 2.6, title: 'node-1', rows: [
      cmd(0, '$ ioping -c 8 /dev/nvme0n1'),
      ...DUR.map((d, k) => ({ at: 0.5, end: k < 4 ? 1.2 : 1.9, run: [`4 KiB <<< /dev/nvme0n1: request=${k + 1}`, `4 KiB <<< nvme0n1: request=${k + 1}`], t: [`4 KiB <<< /dev/nvme0n1: request=${k + 1} time=100 us`, `4 KiB <<< nvme0n1: request=${k + 1} time=100 us`] })),
      out(2.2, '8 requests completed in 0.2 ms', { c: BLU }),
    ],
  });
  vary('media#1', 3, {
    height: 330, still: 8,
    frame: (ctx, w, h, time) => {
      const p = loopT(time, 8), ms = clip(p, 0.2, 7.6) * 89, nc = 3, X = (c) => (w / nc) * (c + 0.5), Y = (v) => 50 + v * 2.85;
      ['커널', '헤드', '원판'].forEach((s, c) => {
        const bw = Math.min(w / nc - 8, 150);
        C.line(ctx, [[X(c), 32], [X(c), h - 24]], '#cbd5e1', 1);
        node(ctx, { x: X(c) - bw / 2, y: 2, w: bw, h: 30 }, s, null, { size: 12 });
      });
      const bar = (c, a, b, col) => { if (ms <= a) return; const y1 = Y(Math.min(ms, b)); ctx.fillStyle = SOFT[col]; ctx.fillRect(X(c) - 6, Y(a), 12, y1 - Y(a)); ctx.strokeStyle = col; ctx.strokeRect(X(c) - 5.5, Y(a) + 0.5, 11, y1 - Y(a) - 1); };
      DUR.forEach((d, k) => {
        if (ms < START[k]) return;
        arr(ctx, [[X(0) + 7, Y(START[k])], [X(1) - 7, Y(START[k])]], clip(ms, START[k], START[k] + 1.5), BLU, { label: `읽기 ${k + 1}`, lx: (X(0) + X(1)) / 2, ly: Y(START[k]) - 7 });
        bar(1, START[k], START[k] + SEEK[k], BLU);
        bar(2, START[k] + SEEK[k], START[k] + d, ORG);
        if (ms >= START[k] + d) T(ctx, `${d}ms`, X(2) + 12, Y(START[k] + d / 2), { color: U.text, weight: 600 });
      });
      if (ms > 6) { T(ctx, '탐색', X(1) - 10, Y(3), { color: BLU, weight: 700, align: 'right' }); }
      if (ms > 9) { T(ctx, '회전 대기', X(2) - 10, Y(7.5), { color: ORG, weight: 700, align: 'right' }); }
      T(ctx, `합계 ${Math.round(ms)}ms`, 0, h - 10, { size: 12.5, weight: 700, color: RED });
    },
  });
  vary('media#2', 3, {
    height: 268, still: 5,
    frame: (ctx, w, h, time) => {
      const p = loopT(time, 5), small = w < 480, nc = 6, X = (c) => (w / nc) * (c + 0.5), K = (i) => ease(p, i * 0.7, i * 0.7 + 0.45);
      const cols = ['커널', small ? '컨트롤러' : '컨트롤러', 'NAND 1', 'NAND 2', 'NAND 3', 'NAND 4'];
      cols.forEach((s, c) => {
        const bw = Math.min(w / nc - 6, 110);
        C.line(ctx, [[X(c), 32], [X(c), h - 24]], '#cbd5e1', 1);
        node(ctx, { x: X(c) - bw / 2, y: 2, w: bw, h: 30 }, s, null, { size: 11 });
      });
      arr(ctx, [[X(0) + 7, 56], [X(1) - 7, 56]], K(0), BLU, { label: '읽기 1~8', lx: (X(0) + X(1)) / 2, ly: 46 });
      // Fan out to all four chips in one row, then each chip works 0.1ms, then the answers come back.
      [[84, '1~4', 1], [168, '5~8', 3]].forEach(([y, s, i]) => {
        const k = K(i);
        if (k <= 0) return;
        C.line(ctx, [[X(1) + 7, y], [lerp(X(1) + 7, X(5) - 7, k), y]], BLU, 1.6);
        [2, 3, 4, 5].forEach((c) => { if (lerp(X(1), X(5), k) >= X(c) - 8) C.arrow(ctx, [[X(c) - 14, y], [X(c) - 7, y]], 1, BLU, { width: 1.6 }); });
        lab(ctx, s, (X(1) + X(2)) / 2, y - 10, BLU);
        const ka = clip(p, (i + 0.5) * 0.7, (i + 1.3) * 0.7);
        [2, 3, 4, 5].forEach((c) => { if (ka > 0) { ctx.fillStyle = SOFT[BLU]; ctx.fillRect(X(c) - 6, y + 4, 12, 30 * ka); ctx.strokeStyle = BLU; ctx.strokeRect(X(c) - 5.5, y + 4.5, 11, 30 * ka - 1); } });
        if (ka >= 1) T(ctx, '0.1ms', (X(1) + X(2)) / 2, y + 22, { weight: 700, color: BLU, align: 'center' });
        const kr = K(i + 1);
        if (kr > 0) { ctx.save(); ctx.setLineDash([4, 3]); C.line(ctx, [[X(5) - 7, y + 46], [lerp(X(5) - 7, X(1) + 7, kr), y + 46]], PUR, 1.4); ctx.restore(); if (kr >= 1) C.arrow(ctx, [[X(1) + 16, y + 46], [X(1) + 7, y + 46]], 1, PUR, { width: 1.4 }); }
      });
      arr(ctx, [[X(1) - 7, 236], [X(0) + 7, 236]], K(5), PUR, { dash: true, label: '8개', lx: (X(0) + X(1)) / 2, ly: 226 });
      if (K(5) >= 1) T(ctx, '합계 0.2ms', w - 2, 256, { size: 12.5, weight: 700, color: BLU, align: 'right' });
    },
  });
  vary('media#1', 4, {
    height: 110, still: 7.6,
    frame: (ctx, w, h, time) => {
      const p = loopT(time, 7.6), ms = clip(p, 0.2, 7.4) * 89, done = START.filter((s, k) => ms >= s + DUR[k]).length;
      big(ctx, 'HDD 7200rpm, 흩어진 4KB 읽기 8개', `${Math.round(ms)}ms`, 0, 12, RED);
      const x = Math.min(220, w * 0.5);
      cells(ctx, x, 34, w - x, 8, done, ORG, 18);
      T(ctx, `${done}/8`, w, 66, { color: MUT, align: 'right' });
    },
  });
  vary('media#2', 4, {
    height: 150, still: 2.4,
    frame: (ctx, w, h, time) => {
      const p = loopT(time, 2.4), small = w < 480;
      big(ctx, 'SSD, 같은 읽기 8개', p >= 0.8 ? '0.2ms' : p >= 0.4 ? '0.1ms' : '0ms', 0, 12, BLU);
      const bx = small ? 40 : 56, bw = w - bx, k = ease(p, 0.8, 2);
      T(ctx, 'HDD', 0, 92, { weight: 700, color: DARK }); ctx.fillStyle = '#fdba74'; ctx.fillRect(bx, 85, bw * k, 14);
      if (k >= 1) T(ctx, '89ms', w - 4, 92, { weight: 700, color: ORG, align: 'right' });
      T(ctx, 'SSD', 0, 124, { weight: 700, color: DARK }); ctx.fillStyle = BLU; ctx.fillRect(bx, 117, 2, 14);
      T(ctx, '0.2ms', bx + 8, 124, { weight: 700, color: BLU });
    },
  });

  // ================= alternatives: NFS =================
  termFig('shared', {
    T: 3.4, title: 'nodes', rows: [
      cmd(0, 'node-1$ df -T /data'), out(0.4, '10.0.0.5:/export/pvc-1  nfs4  /data', { hi: BLU }),
      cmd(1.1, 'node-2$ df -T /data'), out(1.5, '10.0.0.5:/export/pvc-1  nfs4  /data', { hi: BLU }),
      cmd(2.3, 'node-1$ cat /proc/mdstat'), out(2.7, 'unused devices: <none>', { c: MUT, right: 'RAID 없음' }),
    ],
  });
  // Two nodes on the left, the NFS server on the right.
  const nfsLayout = (w, small) => {
    const gw = small ? 106 : 210, sw = small ? 110 : 190;
    return { N: [{ x: 0, y: 0, w: gw, h: 74 }, { x: 0, y: 92, w: gw, h: 74 }], S: { x: w - sw, y: 0, w: sw, h: 166 } };
  };
  vary('shared', 3, {
    height: 170, still: 3.4,
    frame: (ctx, w, h, time) => {
      const p = loopT(time, 3.4), small = w < 480, { N, S } = nfsLayout(w, small);
      group(ctx, S, 'NFS 서버');
      const E = { x: S.x + 12, y: 62, w: S.w - 24, h: 44 };
      node(ctx, E, '/export', small ? 'pvc-1' : '10.0.0.5:/export/pvc-1', { col: p >= 2.6 ? BLU : null });
      N.forEach((g, i) => {
        group(ctx, g, `노드 ${i + 1}`);
        const pb = small ? { x: g.x + 8, y: g.y + 24, w: g.w - 16, h: 42 } : { x: g.x + 8, y: g.y + 24, w: 64, h: 42 };
        const cb = small ? null : { x: g.x + 88, y: g.y + 24, w: g.w - 96, h: 42 };
        node(ctx, pb, '파드', small ? 'NFS 마운트' : '/data');
        if (cb) { node(ctx, cb, 'NFS 클라이언트', 'LVM, RAID 없음'); arr(ctx, [[pb.x + pb.w + 2, pb.y + 21], [cb.x - 2, pb.y + 21]], 1, BLU); }
        const from = cb || pb, y = from.y + 21, k = ease(p, 0.4 + i * 1.1, 1.3 + i * 1.1);
        arr(ctx, [[from.x + from.w + 2, y], [E.x - 2, E.y + 14 + i * 16]], k, i ? PUR : BLU, { label: 'WRITE', lx: (from.x + from.w + E.x) / 2, ly: (y + E.y + 14 + i * 16) / 2 - 10 });
      });
    },
  });
  vary('shared', 4, {
    height: 104, still: 2,
    frame: (ctx, w, h, time) => {
      const p = loopT(time, 2), n = p >= 1 ? 2 : p >= 0.4 ? 1 : 0;
      big(ctx, '같은 /export에 쓰는 노드', `${n}대`, 0, 12, BLU);
      big(ctx, 'NFS 서버', '1대', Math.max(w / 2, 180), 12, DARK);
    },
  });
  termFig('nfs', {
    T: 4.6, title: 'nodes', rows: [
      cmd(0, 'pod-1$ cp c.jpg /data/'), { at: 0.4, end: 4.6, wait: true, t: '  대기' },
      out(0.9, ['kernel: nfs: server 10.0.0.5 not responding, still trying', 'nfs: server 10.0.0.5 not responding'], { c: RED }),
      cmd(1.5, 'pod-2$ cat /data/a.jpg'), { at: 1.9, end: 4.6, wait: true, t: '  대기' },
      out(2.6, ['kernel: nfs: server 10.0.0.5 not responding, still trying', 'nfs: server 10.0.0.5 not responding'], { c: RED }),
      cmd(3.3, '$ kubectl get pod'), out(3.7, 'web-1   Terminating', { c: ORG }), out(3.7, 'web-2   Terminating', { c: ORG }),
    ],
  });
  // Pods on the left, the server on the right; messages ride between them.
  const podSrv = (ctx, w, small, dead) => {
    const pw = small ? 76 : 110, sw = small ? 112 : 170;
    const P = [{ x: 0, y: 14, w: pw, h: 44 }, { x: 0, y: 112, w: pw, h: 56 }], S = { x: w - sw, y: 14, w: sw, h: 154 };
    P.forEach((b, i) => node(ctx, b, `파드 ${i + 1}`, `노드 ${i + 1}`));
    if (dead) { node(ctx, S, '', null, { bad: true }); T(ctx, 'NFS 서버 멈춤', S.x + S.w / 2, S.y + 16, { weight: 700, color: RED, align: 'center' }); }
    else { group(ctx, S, 'NFS 서버'); T(ctx, '/export', S.x + 10, S.y + 32, { color: MUT }); }
    return { P, S };
  };
  vary('nfs', 3, {
    height: 196, still: 4.4,
    frame: (ctx, w, h, time) => {
      const p = loopT(time, 4.4), small = w < 480, { P, S } = podSrv(ctx, w, small, true);
      [0, 1].forEach((i) => {
        const tries = [0.4, 1.6, 2.8].map((t) => t + i * 0.3).filter((t) => p >= t), y = P[i].y + P[i].h / 2;
        tries.forEach((t, j) => arr(ctx, [[P[i].x + P[i].w + 2, y - 10 + j * 10], [S.x - 2, y - 10 + j * 10]], ease(p, t, t + 0.4), j ? ORG : BLU, { fail: true, dash: j > 0 }));
        if (tries.length) {
          const b = P[i];
          ctx.strokeStyle = ORG; ctx.lineWidth = 2; ctx.strokeRect(b.x + 1, b.y + 1, b.w - 2, b.h - 2); ctx.lineWidth = 1;
          lab(ctx, `대기, 다시 보냄 ${Math.max(0, tries.length - 1)}`, b.x, b.y + b.h + 11, ORG, 'left');
        }
      });
    },
  });
  vary('nfs', 4, {
    height: 116, still: 4.6,
    frame: (ctx, w, h, time) => {
      const p = loopT(time, 4.6), n = Math.floor(clip(p, 0.4, 4.4) * 8);
      big(ctx, 'NFS 서버 응답 0, 다시 보냄', `${n}번`, 0, 12, ORG);
      hatchRect(ctx, 0, 92, w * clip(p, 0.4, 4.6), 14, ORG);
      T(ctx, '두 파드 대기', w, 12, { weight: 700, color: ORG, align: 'right' });
    },
  });

  // ================= alternatives: Longhorn =================
  const LHN = 'kubectl -n longhorn-system get';
  termFig('replicated', {
    T: 3, title: 'kubectl', rows: [
      cmd(0, `$ ${LHN} engines`), out(0.4, 'pvc-3f2a-e-0  running  node-1', { right: '엔진' }),
      cmd(1.1, `$ ${LHN} replicas`), out(1.4, 'NAME          STATE    NODE', { c: MUT }),
      ...[1, 2, 3].map((r) => out(1.5 + r * 0.3, `pvc-3f2a-r-${r}  running  node-${r}`, { hi: BLU })),
    ],
  });
  // Pod and engine on the left, three replicas on the right.
  const lhLayout = (w, small, names = ['R1', 'R2', 'R3'], subs = ['노드 1', '노드 2', '노드 3']) => {
    const pw = small ? 50 : 70, ew = small ? 60 : 90, rw = small ? 80 : 120;
    return { Pd: { x: 0, y: 64, w: pw, h: 44 }, E: { x: pw + (small ? 22 : 50), y: 64, w: ew, h: 44 }, R: names.map((s, i) => ({ x: w - rw, y: 6 + i * 58, w: rw, h: 44, s, sub: subs[i] })) };
  };
  vary('replicated', 3, {
    height: 180, still: 3,
    frame: (ctx, w, h, time) => {
      const p = loopT(time, 3), small = w < 480, { Pd, E, R } = lhLayout(w, small);
      node(ctx, Pd, '파드', '노드 1');
      node(ctx, E, '엔진', 'RAID 자리', { col: BLU });
      arr(ctx, [[Pd.x + Pd.w + 2, 86], [E.x - 2, 86]], ease(p, 0.2, 0.7), BLU, { label: '쓰기', lx: (Pd.x + Pd.w + E.x) / 2, ly: 74 });
      R.forEach((b, i) => {
        const k = ease(p, 1 + i * 0.3, 1.5 + i * 0.3);
        arr(ctx, [[E.x + E.w + 2, 80 + i * 6], [b.x - 2, b.y + 22]], k, BLU);
        node(ctx, b, b.s, b.sub, { k: Math.max(0.35, k) });
      });
    },
  });
  vary('replicated', 4, {
    height: 104, still: 2.4,
    frame: (ctx, w, h, time) => {
      const p = loopT(time, 2.4), n = [0.5, 0.9, 1.3].filter((t) => p >= t).length;
      big(ctx, '레플리카', `${n}개`, 0, 12, BLU);
      const x = Math.min(200, w * 0.42), cw = (w - x - 12) / 3;
      [0, 1, 2].forEach((i) => node(ctx, { x: x + i * (cw + 6), y: 30, w: cw, h: 44 }, `노드 ${i + 1}`, `R${i + 1}`, { col: i < n ? BLU : null, k: i < n ? 1 : 0.4 }));
    },
  });
  const ACK = [1.2, 2.8, 1.6];
  termFig('longhorn#1', {
    T: 3.6, title: 'longhorn-engine', rows: [
      out(0, 'WRITE 4KB → r-1 r-2 r-3', { c: BLU }),
      out(ACK[0], 'r-1 ack'), out(ACK[2], 'r-3 ack'),
      { at: ACK[2] + 0.1, end: ACK[1], run: 'r-2 대기', t: 'r-2 ack', c: ORG, right: '마지막', rc: ORG },
      out(3.1, 'WRITE ack → 파드', { c: BLU, hi: BLU }),
    ],
  });
  termFig('longhorn#2', {
    T: 3.6, title: 'kubectl', rows: [
      cmd(0, '$ kubectl get node node-2'), out(0.4, 'node-2   NotReady', { c: RED }),
      cmd(1.0, `$ ${LHN} volumes`), out(1.4, 'NAME      STATE     ROBUSTNESS', { c: MUT }), out(1.4, 'pvc-3f2a  attached  degraded', { c: ORG }),
      cmd(2.2, `$ ${LHN} replicas`),
      out(2.7, 'pvc-3f2a-r-1  running  node-1'), out(2.7, 'pvc-3f2a-r-2  stopped  node-2', { c: RED }), out(2.7, 'pvc-3f2a-r-3  running  node-3'),
    ],
  });
  termFig('longhorn#3', {
    T: 5.2, title: 'kubectl', n: 8,
    rows: (p) => {
      const k = clip(p, 0.8, 4), done = k >= 1;
      return [
        cmd(0, `$ ${LHN} replicas`), out(0.4, 'pvc-3f2a-r-1  running  node-1'), out(0.4, 'pvc-3f2a-r-3  running  node-3'),
        out(0.6, done ? 'pvc-3f2a-r-4  running  node-4' : 'pvc-3f2a-r-4  rebuilding  node-4', done ? { hi: BLU, right: '14분', rc: BLU } : { c: ORG, right: `${Math.round(k * 100)}%`, rc: ORG }),
        cmd(4.3, `$ ${LHN} volumes`), out(4.7, 'NAME      STATE     ROBUSTNESS', { c: MUT }), out(4.7, 'pvc-3f2a  attached  healthy'),
      ];
    },
  });
  // Longhorn scenes 1 and 2: the engine fans a write to three replicas and answers once every live one acks.
  [[1, false], [2, true]].forEach(([s, down]) => vary(`longhorn#${s}`, 3, {
    height: 196, still: 3.8,
    frame: (ctx, w, h, time) => {
      const p = loopT(time, 3.8), small = w < 480, { Pd, E, R } = lhLayout(w, small);
      const ack = down ? [1.2, null, 1.6] : ACK, fin = down ? 2 : 3.1;
      node(ctx, Pd, '파드', '노드 1');
      node(ctx, E, '엔진', '노드 1');
      arr(ctx, [[Pd.x + Pd.w + 2, 80], [E.x - 2, 80]], ease(p, 0, 0.4), BLU, { label: '쓰기', lx: (Pd.x + Pd.w + E.x) / 2, ly: 68 });
      R.forEach((b, i) => {
        const dead = down && i === 1, y = b.y + 22;
        node(ctx, b, dead ? 'R2 꺼짐' : b.s, b.sub, { bad: dead && p >= 0.2 });
        arr(ctx, [[E.x + E.w + 2, 76 + i * 4], [b.x - 2, y - 6]], ease(p, 0.5, 0.9), BLU, { fail: dead });
        if (ack[i] !== null) arr(ctx, [[b.x - 2, y + 6], [E.x + E.w + 2, 92 + i * 4]], ease(p, ack[i], ack[i] + 0.3), i === 1 ? ORG : PUR, { dash: true });
      });
      arr(ctx, [[E.x - 2, 96], [Pd.x + Pd.w + 2, 96]], ease(p, fin, fin + 0.3), PUR, { label: '완료', lx: (Pd.x + Pd.w + E.x) / 2, ly: 110 });
      if (down && p >= 2.4) lab(ctx, 'Degraded, 2/3', 0, h - 10, ORG, 'left', 12);
      if (!down && p >= 1.7 && p < 2.8) lab(ctx, 'R2 대기', E.x + E.w / 2, E.y + E.h + 14, ORG);
    },
  }));
  vary('longhorn#3', 3, {
    height: 196, still: 5,
    frame: (ctx, w, h, time) => {
      const p = loopT(time, 5), small = w < 480, { E, R } = lhLayout(w, small, ['R1', 'R3', 'R4'], ['노드 1', '노드 3', '노드 4 새로']);
      const k = clip(p, 0.6, 4), done = k >= 1, Eb = { ...E, x: 0 };
      node(ctx, Eb, '엔진', '노드 1');
      R.forEach((b, i) => {
        node(ctx, b, b.s, b.sub, { dash: i === 2 && !done, col: i === 2 && done ? BLU : null });
        if (i < 2) arr(ctx, [[Eb.x + Eb.w + 2, 80 + i * 8], [b.x - 2, b.y + 22]], ease(p, 0.2 + i * 0.2, 0.6 + i * 0.2), BLU, { label: '쓰기', lx: (Eb.x + Eb.w + b.x) / 2, ly: lerp(80, b.y + 22, 0.5) - 10 });
      });
      const x = R[1].x + R[1].w / 2;
      if (p >= 0.6) {
        ctx.strokeStyle = ORG; ctx.lineWidth = 2.5; C.line(ctx, [[x, R[1].y + R[1].h + 1], [x, lerp(R[1].y + R[1].h + 1, R[2].y - 2, k)]], ORG, 2.5);
        if (done) C.arrow(ctx, [[x, R[2].y - 10], [x, R[2].y - 2]], 1, ORG, { width: 2.5 });
        lab(ctx, `100Gi ${Math.round(k * 14)}분`, x - 12, (R[1].y + R[1].h + R[2].y) / 2, ORG, 'right');
      }
      if (p >= 4.6) lab(ctx, '레플리카 3/3', 0, h - 10, BLU, 'left', 12);
      if (p >= 4.2) arr(ctx, [[R[2].x - 2, R[2].y + 22], [Eb.x + Eb.w + 2, 104]], ease(p, 4.2, 4.6), PUR, { dash: true, label: '합류', lx: lerp(Eb.x + Eb.w, R[2].x, 0.5), ly: lerp(104, R[2].y + 22, 0.5) + 12 });
    },
  });
  vary('longhorn#1', 4, {
    height: 140, still: 3.4,
    frame: (ctx, w, h, time) => {
      const p = loopT(time, 3.4), bx = 34, S = (t) => ((w - bx - 8) * t) / 3;
      T(ctx, '레플리카 응답', 0, 10, { size: 12, weight: 600, color: MUT });
      [0, 1, 2].forEach((i) => {
        const y = 32 + i * 30, e = Math.min(p, ACK[i]);
        T(ctx, `R${i + 1}`, 0, y + 8, { weight: 700, color: DARK });
        ctx.fillStyle = U.cell; ctx.fillRect(bx, y, w - bx - 8, 16);
        if (i === 1) hatchRect(ctx, bx, y, S(e), 16, ORG); else { ctx.fillStyle = '#93c5fd'; ctx.fillRect(bx, y, S(e), 16); }
      });
      if (p >= ACK[1]) {
        const x = bx + S(ACK[1]);
        C.line(ctx, [[x, 24], [x, 124]], PUR, 2);
        lab(ctx, '쓰기 완료', x, 130, PUR, 'center', 12);
      }
    },
  });
  vary('longhorn#2', 4, {
    height: 150, still: 2.4,
    frame: (ctx, w, h, time) => {
      const p = loopT(time, 2.4), n = p >= 0.8 ? 2 : 3;
      gauge(ctx, w / 2, 110, 82, n / 3, n < 3 ? ORG : BLU, `${n}/3`, n < 3 ? 'Degraded, 노드 2 꺼짐' : '레플리카');
    },
  });
  vary('longhorn#3', 4, {
    height: 126, still: 4.6,
    frame: (ctx, w, h, time) => {
      const p = loopT(time, 4.6), k = clip(p, 0.3, 4), done = k >= 1;
      big(ctx, '복구, 1Gbps로 100Gi', `${Math.round(k * 14)}분`, 0, 12, done ? BLU : ORG);
      ctx.fillStyle = U.cell; ctx.fillRect(0, 86, w, 14);
      ctx.fillStyle = done ? '#93c5fd' : '#fdba74'; ctx.fillRect(0, 86, w * k, 14);
      T(ctx, `${Math.round(k * 100)}Gi`, 0, 116, { color: MUT });
      T(ctx, done ? '레플리카 3/3' : '레플리카 2/3', w, 116, { weight: 700, color: done ? BLU : ORG, align: 'right' });
    },
  });

  // ================= alternatives: S3 =================
  termFig('s3', {
    T: 3, title: 'app', rows: [
      cmd(0, ['$ aws s3 cp app-2026-12-03T10.log.gz s3://logs-archive/app/2026/12/03/', '$ aws s3 cp app-2026-12-03T10.log.gz \\']),
      cmd(0, '    s3://logs-archive/app/2026/12/03/', { sm: true }),
      out(0.7, ['upload: ./app-2026-12-03T10.log.gz to s3://logs-archive/app/2026/12/03/', 'upload: ./app-2026-12-03T10.log.gz'], { c: BLU }),
      cmd(1.5, ['$ aws s3 ls s3://logs-archive/app/2026/12/03/', '$ aws s3 ls s3://logs-archive/app/…/']),
      out(2.1, ['2026-12-03 10:01:02   67108864 app-2026-12-03T10.log.gz', '67108864 app-2026-12-03T10.log.gz'], { hi: BLU }),
    ],
    n: 5,
  });
  vary('s3', 3, {
    height: 204, still: 2.4,
    frame: (ctx, w, h, time) => {
      const p = loopT(time, 2.4), small = w < 480, pw = small ? 54 : 80, bw = small ? 104 : 170;
      const Pd = { x: 0, y: 120, w: pw, h: 44 }, B = { x: w - bw, y: 100, w: bw, h: 84 };
      const cx0 = pw + (small ? 16 : 50), cw = B.x - cx0 - (small ? 16 : 50);
      ['CSI', '파일시스템', 'LVM', 'RAID', '디스크'].forEach((s, i) => node(ctx, { x: cx0, y: 58 + i * 28, w: cw, h: 22 }, s, null, { dash: true, size: 11 }));
      node(ctx, Pd, '파드', 'SDK');
      group(ctx, B, small ? 'logs-archive' : '버킷 logs-archive');
      chip(ctx, small ? 'T10.log.gz' : 'app-2026-12-03T10.log.gz', B.x + B.w / 2, B.y + 50, BLU, clip(p, 1.6, 1.9));
      arr(ctx, [[Pd.x + Pd.w / 2, Pd.y - 2], [Pd.x + Pd.w / 2, 26], [B.x + B.w / 2, 26], [B.x + B.w / 2, B.y - 2]], ease(p, 0.2, 1.6), BLU, { w: 2, label: 'HTTP PUT', lx: w / 2, ly: 26 });
      if (p >= 1.6) lab(ctx, '볼륨 계층 없음', cx0 + cw / 2, 46, MUT);
    },
  });
  vary('s3', 4, {
    height: 110, still: 1.8,
    frame: (ctx, w, h, time) => {
      const p = loopT(time, 1.8);
      big(ctx, '앱에서 버킷까지', 'PUT 1번', 0, 12, BLU);
      T(ctx, '거치는 볼륨 계층', 0, 84, { color: MUT });
      const x = 110, cw = Math.min(30, (w - x - 34 - 6 * 4) / 7);
      for (let i = 0; i < 7; i++) {
        const bx = x + i * (cw + 4);
        C.box(ctx, bx, 72, cw, 24, { dash: [3, 3], r: 4 });
      }
      if (p >= 0.8) T(ctx, '0개', x + 7 * (cw + 4) + 4, 84, { weight: 700, color: BLU });
    },
  });
  termFig('object#1', {
    T: 2.6, title: 'node-1', rows: [
      cmd(0, '$ echo "$LINE" >> /data/access.log', { right: '200B', rc: BLU }),
      cmd(0.8, '$ iostat -d nvme1n1 1'), out(1.3, 'Device      kB_wrtn/s', { c: MUT }), out(1.6, 'nvme1n1         4.00', { hi: BLU, right: '4KB 블록 1개', rc: BLU }),
    ],
    extra: (ctx, w, h, p) => { if (p >= 2) pill(ctx, w - 8, 12, '오간 양 4KB', BLU); },
  });
  termFig('object#2', {
    T: 5.2, title: 'app', n: 6,
    rows: (p) => {
      const d = 64 * clip(p, 0.5, 2), u = 64 * clip(p, 3.2, 4.7);
      return [
        cmd(0, ['$ aws s3 cp s3://logs-archive/app/2026/12/03/app-2026-12-03T10.log.gz .', '$ aws s3 cp s3://…/app-…T10.log.gz .']),
        { at: 0.4, end: 2, run: `Completed ${d.toFixed(1)} MiB/64.0 MiB`, t: 'download: … 64.0 MiB', c: ORG },
        cmd(2.4, ['$ echo "$LINE" >> app-2026-12-03T10.log.gz', '$ echo "$LINE" >> app-…T10.log.gz'], { right: '+200B', rc: BLU }),
        cmd(2.9, ['$ aws s3 cp app-2026-12-03T10.log.gz s3://logs-archive/app/2026/12/03/', '$ aws s3 cp app-…T10.log.gz s3://…/']),
        { at: 3.1, end: 4.7, run: `Completed ${u.toFixed(1)} MiB/64.0 MiB`, t: 'upload: … 64.0 MiB', c: ORG },
      ];
    },
    extra: (ctx, w, h, p) => { if (p >= 4.8) pill(ctx, w - 8, 12, '오간 양 128MB', RED); },
  });
  vary('object#1', 3, {
    height: 140, still: 3,
    frame: (ctx, w, h, time) => {
      const p = loopT(time, 3), small = w < 480, bw = small ? 70 : 110, g = (w - 3 * bw) / 2;
      const B = [0, 1, 2].map((i) => ({ x: i * (bw + g), y: 30, w: bw, h: 48 }));
      [['앱', null], ['파일시스템', 'ext4'], ['EBS 볼륨', null]].forEach(([s, sub], i) => node(ctx, B[i], s, sub));
      arr(ctx, [[B[0].x + bw + 2, 46], [B[1].x - 2, 46]], ease(p, 0.2, 0.7), BLU, { label: 'write() 200B', lx: B[0].x + bw + g / 2, ly: 18 });
      arr(ctx, [[B[1].x + bw + 2, 46], [B[2].x - 2, 46]], ease(p, 1, 1.5), BLU, { label: '4KB 블록 1개', lx: B[1].x + bw + g / 2, ly: 18 });
      arr(ctx, [[B[2].x - 2, 64], [B[1].x + bw + 2, 64]], ease(p, 1.8, 2.2), PUR, { dash: true });
      arr(ctx, [[B[1].x - 2, 64], [B[0].x + bw + 2, 64]], ease(p, 2.2, 2.6), PUR, { dash: true });
      if (p >= 2.6) lab(ctx, '오간 양 4KB', 0, 118, DARK, 'left', 12.5);
    },
  });
  vary('object#2', 3, {
    height: 160, still: 4,
    frame: (ctx, w, h, time) => {
      const p = loopT(time, 4), small = w < 480, aw = small ? 92 : 130, sw = small ? 96 : 140;
      const A = { x: 0, y: 30, w: aw, h: 80 }, S = { x: w - sw, y: 30, w: sw, h: 80 };
      node(ctx, A, '앱', p >= 1.8 ? '64MB + 200B' : p >= 1.2 ? '64MB' : null, { subCol: p >= 1.8 ? BLU : null });
      node(ctx, S, 'S3', 'logs-archive');
      arr(ctx, [[S.x - 2, 52], [A.x + aw + 2, 52]], ease(p, 0.3, 1.2), ORG, { dash: true, w: 3, label: 'GET 64MB', lx: (aw + S.x) / 2, ly: 40 });
      arr(ctx, [[A.x + aw + 2, 90], [S.x - 2, 90]], ease(p, 2.2, 3.2), ORG, { w: 3, label: 'PUT 64MB + 200B', lx: (aw + S.x) / 2, ly: 78 });
      if (p >= 3.3) lab(ctx, '오간 양 128MB', 0, 140, RED, 'left', 12.5);
    },
  });
  [[1, '4KB', BLU, 4 / 131072], [2, '128MB', RED, 1]].forEach(([s, v, col, f]) => vary(`object#${s}`, 4, {
    height: 116, still: 1.6,
    frame: (ctx, w, h, time) => {
      const p = loopT(time, 1.6), k = ease(p, 0.2, 1.4);
      big(ctx, '로그 200B 덧붙일 때 오간 양', p >= 1.4 ? v : '…', 0, 12, col);
      ctx.fillStyle = U.cell; ctx.fillRect(0, 84, w, 14);
      if (col === RED) hatchRect(ctx, 0, 84, w * f * k, 14, RED); else { ctx.fillStyle = BLU; ctx.fillRect(0, 84, Math.max(2, w * f * k), 14); }
      T(ctx, '0', 0, 108, { color: MUT }); T(ctx, '128MB', w, 108, { color: MUT, align: 'right' });
    },
  }));

  // ================= alternatives: cloud volume and zones =================
  termFig('cloud', {
    T: 2.6, title: 'aws', rows: [
      cmd(0, ['$ aws ec2 describe-volumes --volume-ids vol-0a1b2c', '$ aws ec2 describe-volumes']),
      ...[['"AvailabilityZone": "ap-northeast-2a",', { hi: BLU, right: '존 a', rc: BLU }], ['"VolumeType": "gp3",'], ['"Size": 100,'],
        ['"Iops": 3000,', { c: RED, right: 'IOPS 상한', rc: RED }], ['"Throughput": 125,'], ['"State": "in-use"']]
        .map(([s, o = {}], i) => out(0.5 + i * 0.25, `  ${s}`, o)),
    ],
  });
  vary('cloud', 3, {
    height: 196, still: 2.6,
    frame: (ctx, w, h, time) => {
      const p = loopT(time, 2.6), small = w < 480, bw = small ? 84 : 120;
      const N = { x: 0, y: 0, w, h: 76 }, Z = { x: 0, y: 106, w, h: 86 };
      group(ctx, N, '노드');
      group(ctx, Z, '존 a');
      const Pd = { x: 10, y: 24, w: bw, h: 42 }, F = { x: 10 + bw + (small ? 24 : 50), y: 24, w: bw, h: 42 }, V = { x: w - bw - 14, y: 132, w: bw + 4, h: 48 };
      node(ctx, Pd, '파드', '/data');
      node(ctx, F, '파일시스템', 'ext4');
      node(ctx, V, 'EBS gp3', '100Gi');
      arr(ctx, [[Pd.x + bw + 2, 45], [F.x - 2, 45]], ease(p, 0.2, 0.6), BLU);
      const gx = V.x - (small ? 30 : 60), x0 = F.x + bw / 2;
      arr(ctx, [[x0, F.y + F.h + 2], [x0, 156], [V.x - 2, 156]], ease(p, 0.7, 1.8), BLU, { label: '네트워크', lx: x0 + 4, ly: 92, align: 'left', lc: MUT });
      if (p >= 1.4) {
        C.line(ctx, [[gx, 140], [gx, 172]], RED, 3);
        lab(ctx, '3,000 IOPS', gx, 128, RED);
      }
    },
  });
  vary('cloud', 4, {
    height: 104, still: 1.6,
    frame: (ctx, w, h, time) => {
      const p = loopT(time, 1.6), v = 3000 * ease(p, 0.2, 1.4);
      big(ctx, 'EBS gp3 100Gi, 존 a, IOPS 상한', fmt(v), 0, 12, BLU);
    },
  });
  termFig('zone#1', {
    T: 3.8, title: 'kubectl', n: 9,
    rows: [
      cmd(0, '$ kubectl get pvc log-data'), out(0.4, 'log-data  Bound  pvc-3f2a  100Gi'),
      cmd(0.9, '$ kubectl describe pv pvc-3f2a | grep zone'), out(1.3, ['topology.ebs.csi.aws.com/zone in [ap-northeast-2a]', 'zone in [ap-northeast-2a]'], { hi: ORG }),
      cmd(1.9, '$ kubectl get pod app'), out(2.3, 'app   0/1   Pending', { c: RED }),
      cmd(2.8, '$ kubectl describe pod app | grep Warn'),
      out(3.3, ['FailedScheduling  0/3 nodes are available:', 'FailedScheduling: 0/3 nodes are'], { c: RED }),
      out(3.3, ['  3 node(s) had volume node affinity conflict.', '  available: volume node affinity'], { c: RED }),
    ],
  });
  termFig('zone#2', {
    T: 4.4, title: 'kubectl', n: 9,
    rows: [
      cmd(0, '$ kubectl get pvc log-data'), out(0.4, 'log-data  Pending', { c: ORG }),
      out(0.4, ['  waiting for first consumer to be created before binding', '  waiting for first consumer'], { c: MUT }),
      cmd(1.2, '$ kubectl get pod app -o wide'), out(1.6, 'app  0/1  ContainerCreating  node-b1'),
      cmd(2.4, '$ kubectl get pvc log-data'), out(2.8, 'log-data  Bound  pvc-7c1d  100Gi'),
      cmd(3.4, '$ kubectl describe pv pvc-7c1d | grep zone'), out(3.8, ['topology.ebs.csi.aws.com/zone in [ap-northeast-2b]', 'zone in [ap-northeast-2b]'], { hi: BLU }),
    ],
  });
  // Zone map: zone a on the left (no room), zone b on the right (node b1). imm: disk first, in zone a.
  [[1, true], [2, false]].forEach(([s, imm]) => vary(`zone#${s}`, 3, {
    height: 196, still: 3.8,
    frame: (ctx, w, h, time) => {
      const p = loopT(time, 3.8), small = w < 480, zw = (w - 12) / 2;
      const Za = { x: 0, y: 40, w: zw, h: 152 }, Zb = { x: zw + 12, y: 40, w: zw, h: 152 };
      group(ctx, Za, '존 a'); group(ctx, Zb, '존 b');
      const na = { x: Za.x + 10, y: 66, w: zw - 20, h: 44 }, nb = { x: Zb.x + 10, y: 66, w: zw - 20, h: 44 };
      const disk = (Z) => ({ x: Z.x + 10, y: 134, w: zw - 20, h: 44 });
      node(ctx, na, '노드 a1', '자리 없음', { dash: true });
      const tPod = imm ? 1.6 : 0.9, tDisk = imm ? 0.6 : 1.8, D = disk(imm ? Za : Zb), placed = p >= tPod + 0.4, bad = imm && p >= 2.9;
      node(ctx, nb, '노드 b1', placed ? (bad ? '파드 Pending' : '파드') : null, { col: placed && !bad ? BLU : null, subCol: bad ? RED : placed ? BLU : null });
      if (bad) { ctx.strokeStyle = RED; ctx.lineWidth = 2; ctx.strokeRect(nb.x + 1, nb.y + 1, nb.w - 2, nb.h - 2); ctx.lineWidth = 1; }
      chip(ctx, imm ? 'PVC' : 'PVC 대기', w / 2, 14, imm ? BLU : ORG);
      // Disk appears in its zone.
      const kd = ease(p, tDisk, tDisk + 0.4), dy = D.y + D.h / 2;
      arr(ctx, [[w / 2, 26], [w / 2, dy], [imm ? D.x + D.w + 2 : D.x - 2, dy]], kd, MUT, { dash: true });
      node(ctx, D, 'EBS 디스크', imm ? '존 a' : '존 b', { k: kd, col: imm ? null : BLU });
      // Attach the disk to node b1.
      const ka = ease(p, 2.5, 2.9);
      if (imm) arr(ctx, [[D.x + D.w * 0.7, D.y - 2], [nb.x + 12, nb.y + nb.h + 2]], ka, RED, { fail: true });
      else arr(ctx, [[nb.x + nb.w / 2, D.y - 2], [nb.x + nb.w / 2, nb.y + nb.h + 2]], ka, BLU, { label: '붙이기', lx: nb.x + nb.w / 2 + 6, ly: 122, align: 'left' });
      if (bad) lab(ctx, small ? 'node affinity' : 'volume node affinity', Zb.x + zw / 2, 148, RED, 'center', small ? 11 : 12), lab(ctx, 'conflict', Zb.x + zw / 2, 166, RED, 'center', small ? 11 : 12);
    },
  }));
  [[1, true], [2, false]].forEach(([s, imm]) => vary(`zone#${s}`, 4, {
    height: 104, still: 2,
    frame: (ctx, w, h, time) => {
      const p = loopT(time, 2), done = p >= 1;
      big(ctx, '파드', done ? (imm ? 'Pending' : 'Running') : '배정 중', 0, 12, done && imm ? RED : DARK);
      T(ctx, imm ? '디스크 존 a, 자리 존 b' : '디스크 존 b, 노드 존 b', 0, 94, { weight: 700, color: imm ? RED : MUT });
    },
  }));
})();
