// Volume post: one still picture per figure. data-scene="k" picks which picture a shared id draws.
(() => {
  const U = hwa.ui, C = hwa.cv, TAU = Math.PI * 2;
  const RED = '#c92a2a', GREEN = '#2b8a3e', ORG = '#b45309', BLU = '#1d4ed8', PUR = '#6d28d9', DARK = '#343a40';
  const BLUE = ['#dbeafe', BLU, '#93c5fd'], ORANGE = ['#fef3c7', ORG, '#fcd34d'], REDS = ['#fee2e2', RED, '#fca5a5'];
  const PURPLE = ['#ede9fe', PUR, '#c4b5fd'], WHITE = ['#fff', U.text, U.grid], GREY = ['#f8f9fa', U.muted, '#dee2e6'];
  const LINE = '#adb5bd';
  const pick = (s, small) => (Array.isArray(s) ? s[small ? 1 : 0] : s);
  const midX = (b) => b.x + b.w / 2, midY = (b) => b.y + b.h / 2;
  const each = (id, fn) => document.querySelectorAll(`[data-figure="volume-${id}"]`).forEach(fn);
  const T = (ctx, s, x, y, { size = 11, color = U.text, weight = 400, align = 'left' } = {}) => C.text(ctx, s, x, y, { size, weight, color, align, base: 'middle' });
  const tw = (ctx, s, size, weight = 400) => { ctx.font = U.font(size, weight); return ctx.measureText(s).width; };
  // White plate behind a label so lifelines and arrows never cut through it.
  const halo = (ctx, s, x, y, size, weight, align) => {
    const wd = tw(ctx, s, size, weight), x0 = align === 'center' ? x - wd / 2 : align === 'right' ? x - wd : x;
    ctx.fillStyle = 'rgba(255,255,255,0.94)';
    ctx.fillRect(x0 - 3, y - size / 2 - 3, wd + 6, size + 6);
  };
  // Key interpretation: bold, strong colour, one or more lines.
  const note = (ctx, s, x, y, color = RED, align = 'left', size = 12.5) => {
    [].concat(s).forEach((line, k) => { halo(ctx, line, x, y + k * 18, size, 700, align); T(ctx, line, x, y + k * 18, { size, color, weight: 700, align }); });
  };
  const box = (ctx, b, col = WHITE, { dash, lw = 1, r = 7 } = {}) => {
    ctx.beginPath(); ctx.roundRect(b.x + 0.5, b.y + 0.5, b.w - 1, b.h - 1, r);
    ctx.fillStyle = col[0]; ctx.fill();
    ctx.setLineDash(dash || []); ctx.strokeStyle = col[2]; ctx.lineWidth = lw; ctx.stroke(); ctx.setLineDash([]); ctx.lineWidth = 1;
  };
  const unit = (ctx, b, name, sub, { col = WHITE, size = 12, subColor = U.muted, subWeight = 400, dash, lw } = {}) => {
    box(ctx, b, col, { dash, lw });
    const cy = midY(b);
    T(ctx, name, midX(b), sub ? cy - 8 : cy, { size, weight: 700, color: col[1] === U.text ? DARK : col[1], align: 'center' });
    if (sub) T(ctx, sub, midX(b), cy + 9, { size: 11, color: subColor, weight: subWeight, align: 'center' });
  };
  // Broken or removed part: red face, hatch, dashed red border.
  const hatchBox = (ctx, b, r = 7) => {
    ctx.beginPath(); ctx.roundRect(b.x, b.y, b.w, b.h, r);
    ctx.fillStyle = REDS[0]; ctx.fill(); ctx.fillStyle = C.hatch(ctx, '#fca5a5'); ctx.fill();
    C.box(ctx, b.x, b.y, b.w, b.h, { fill: 'transparent', stroke: RED, dash: [4, 3], r });
  };
  const group = (ctx, b, label, color = U.muted) => { C.box(ctx, b.x, b.y, b.w, b.h, { fill: U.plot, r: 10 }); if (label) T(ctx, label, b.x + 10, b.y + 15, { weight: 700, color }); };
  const chip = (ctx, s, x, y, col, w, h = 20) => {
    const cw = w || tw(ctx, s, 11, 600) + 14;
    ctx.beginPath(); ctx.roundRect(x - cw / 2 + 0.5, y - h / 2 + 0.5, cw - 1, h - 1, 5);
    ctx.fillStyle = col[0]; ctx.fill(); ctx.strokeStyle = col[2]; ctx.lineWidth = 1; ctx.stroke();
    T(ctx, s, x, y + 0.5, { size: 11, weight: 600, color: col[1], align: 'center' });
    return cw;
  };
  const cross = (ctx, x, y, color = RED, r = 5) => {
    ctx.strokeStyle = color; ctx.lineWidth = 2.2; ctx.beginPath();
    ctx.moveTo(x - r, y - r); ctx.lineTo(x + r, y + r); ctx.moveTo(x + r, y - r); ctx.lineTo(x - r, y + r); ctx.stroke(); ctx.lineWidth = 1;
  };
  const arrow = (ctx, pts, color = BLU, o = {}) => C.arrow(ctx, pts, 1, color, { width: 1.6, ...o });
  // One still per <figure>; draw(ctx, w, h, scene, small). height may depend on scene and width.
  const still = (id, height, draw) => each(id, (root) => {
    const i = Math.max(0, Number(root.dataset.scene || 1) - 1), small0 = (root.clientWidth || 700) < 520;
    const label = root.querySelector('figcaption')?.textContent || '';
    hwa.scene(root, {
      height: typeof height === 'function' ? height(i, small0) : height, fixed: true,
      frame: (ctx, w, h, t, say) => { draw(ctx, w, h, i, w < 480); say(label); },
    });
  });

  // Sequence diagram: columns are participants, arrows top to bottom carry the real message.
  // items: ['msg', from, to, y, text, {c, dash, fail, at}], ['act', col, y0, y1, colour, label], ['note', col, y, text, {c, align, dx}], ['dead', col, y, label]
  const seqDraw = (ctx, w, h, small, { cols, items }) => {
    const n = cols.length, X = (c) => (w / n) * (c + 0.5), hh = cols.some((c) => Array.isArray(c)) ? 40 : 30, top = 2;
    const dead = new Map(items.filter((it) => it[0] === 'dead').map(([, c, y, l]) => [c, [y, l]]));
    cols.forEach((col, c) => {
      const [name, sub] = [].concat(col), d = dead.get(c), bw = Math.min(w / n - 8, 160), b = { x: X(c) - bw / 2, y: top, w: bw, h: hh };
      C.line(ctx, [[X(c), top + hh], [X(c), d ? d[0] : h - 2]], '#cbd5e1', 1);
      if (d) {
        ctx.save(); ctx.setLineDash([3, 4]); C.line(ctx, [[X(c), d[0]], [X(c), h - 2]], REDS[2], 1.5); ctx.restore();
        hatchBox(ctx, b);
        note(ctx, pick(d[1], small), X(c), d[0], RED, 'center', small ? 11.5 : 12);
      } else box(ctx, b, WHITE);
      T(ctx, pick(name, small), X(c), sub ? top + 14 : top + hh / 2, { size: small ? 11.5 : 12, weight: 700, color: d ? RED : DARK, align: 'center' });
      if (sub) T(ctx, pick(sub, small), X(c), top + 29, { size: 11, color: d ? RED : U.muted, align: 'center' });
    });
    items.filter((it) => it[0] === 'act').forEach(([, c, y0, y1, col = BLUE, label]) => {
      ctx.beginPath(); ctx.roundRect(X(c) - 6, y0, 12, y1 - y0, 3); ctx.fillStyle = col[0]; ctx.fill();
      ctx.strokeStyle = col[2]; ctx.lineWidth = 1; ctx.stroke();
      if (label) note(ctx, pick(label, small), X(c) + (c === n - 1 ? -12 : 12), (y0 + y1) / 2, col[1], c === n - 1 ? 'right' : 'left', 11);
    });
    items.filter((it) => it[0] === 'msg').forEach(([, a, b, y, text, o = {}]) => {
      const dir = b > a ? 1 : -1, x0 = X(a) + dir * 7, x1 = X(b) - dir * 7, col = o.c || BLU, s = pick(text, small);
      if (o.fail) {
        const xe = x0 + (x1 - x0) * 0.82;
        ctx.save(); if (o.dash) ctx.setLineDash([4, 3]); C.line(ctx, [[x0, y], [xe, y]], col, 1.6); ctx.restore();
        cross(ctx, xe + dir * 6, y, RED);
      } else arrow(ctx, [[x0, y], [x1, y]], col, o.dash ? { dash: [4, 3] } : {});
      const size = small ? 11 : 12, wd = tw(ctx, s, size, 700);
      let lx = o.at === 'end' ? x1 - dir * (wd / 2 + 10) : o.at === 'start' ? x0 + dir * (wd / 2 + 6) : (x0 + x1) / 2;
      lx = Math.max(wd / 2 + 3, Math.min(w - wd / 2 - 3, lx));
      halo(ctx, s, lx, y - 10, size, 700, 'center');
      T(ctx, s, lx, y - 10, { size, weight: 700, color: col, align: 'center' });
    });
    items.filter((it) => it[0] === 'num').forEach(([, y, k]) => {
      ctx.beginPath(); ctx.arc(9, y, 8.5, 0, TAU); ctx.fillStyle = BLU; ctx.fill();
      T(ctx, NUMS[k - 1], 9, y + 0.5, { weight: 700, color: '#fff', align: 'center' });
    });
    items.filter((it) => it[0] === 'note').forEach(([, c, y, text, o = {}]) => {
      const align = o.left ? 'left' : o.align || 'center', x = o.left ? 0 : X(c) + (o.dx || 0) * (align === 'right' ? -1 : 1);
      note(ctx, pick(text, small), x, y, o.c || RED, align, o.size || (small ? 11.5 : 12.5));
    });
  };
  const seq = (id, scenes) => still(id, (i, small) => pick(scenes[Math.min(i, scenes.length - 1)].height, small),
    (ctx, w, h, i, small) => seqDraw(ctx, w, h, small, scenes[Math.min(i, scenes.length - 1)]));

  // ---- Overview frame: pod, kernel layers, cable, disk shelf. The alternatives reuse it.
  const NUMS = '①②③④⑤⑥⑦⑧';
  const topo = (w) => {
    const small = w < 480, cl = small ? 70 : 118, cm = small ? 88 : 140, gc = small ? 16 : 72;
    const mx = 10 + cl + (small ? 14 : 56), row = (k) => 40 + k * 66, card = (x, k, bw) => ({ x, y: row(k), w: bw, h: 44 });
    const N = { x: 0, y: 0, w: mx + cm + 10, h: 236 }, R = { x: mx + cm + 10 + gc, y: 0, w: w - mx - cm - 10 - gc, h: 236 };
    return { small, N, R, row, gx: N.w + gc / 2, P: card(10, 0, cl), K: card(10, 2, cl), FS: card(mx, 0, cm), LV: card(mx, 1, cm), RD: card(mx, 2, cm), Q: card(R.x + 8, 2, R.w - 16) };
  };
  const slots = (Tp, n) => {
    const { R, row } = Tp, dw = (R.w - 22) / 2;
    if (n === 4) return [0, 1, 2, 3].map((k) => ({ x: R.x + 8 + (k % 2) * (dw + 6), y: row(k >> 1), w: dw, h: 44 }));
    if (n === 1) return [{ x: R.x + 8, y: row(0), w: R.w - 16, h: row(1) + 44 - row(0) }];
    return [...Array(n)].map((_, k) => ({ x: R.x + 8, y: row(k), w: R.w - 16, h: 44 }));
  };
  const drawGroups = (ctx, Tp, shelf = '디스크 선반', node = '노드') => { group(ctx, Tp.N, node); group(ctx, Tp.R, shelf); };
  const drawTopo = (ctx, Tp, { names = {}, dim = [], hide = [], disks = ['HDD 1', 'HDD 2', 'HDD 3', 'HDD 4'], lit = [], heads = true, accent = {} } = {}) => {
    const s = Tp.small, def = {
      P: ['파드', '/data'], K: [s ? 'CSI' : 'CSI 플러그인', s ? '마운트' : '포맷, 마운트'], FS: ['파일시스템', 'ext4, XFS'],
      LV: ['LVM', s ? 'linear' : 'LV, VG, PV'], RD: ['RAID', 'RAID 10'], Q: ['명령 큐', 'SATA, NVMe'],
    };
    if (heads) { T(ctx, '사용자 공간', Tp.P.x, 31, { color: U.muted }); T(ctx, '커널', Tp.FS.x, 31, { color: U.muted }); }
    Object.keys(def).forEach((k) => {
      if (hide.includes(k)) return;
      const [nm, sub] = names[k] || def[k], b = Tp[k];
      if (!dim.includes(k)) return unit(ctx, b, nm, sub, { size: 11.5, lw: lit.includes(k) ? 2 : 1, col: lit.includes(k) ? ['#fff', U.text, BLU] : WHITE, subColor: accent[k] || U.muted, subWeight: accent[k] ? 700 : 400 });
      box(ctx, b, ['transparent', U.muted, '#ced4da'], { dash: [3, 3] });
      T(ctx, `${nm} 없음`, midX(b), midY(b), { color: U.muted, align: 'center' });
    });
    slots(Tp, disks.length).forEach((b, k) => unit(ctx, b, ...(s && disks.length === 4 ? disks[k].split(' ') : [disks[k], null]), { size: 11, lw: lit.includes(k) ? 2 : 1, col: lit.includes(k) ? ['#fff', U.text, BLU] : WHITE }));
  };
  const badge = (ctx, [x, y], n) => {
    ctx.beginPath(); ctx.arc(x, y, 8.5, 0, TAU); ctx.fillStyle = BLU; ctx.fill();
    T(ctx, NUMS[n - 1], x, y + 0.5, { size: 11, weight: 700, color: '#fff', align: 'center' });
  };

  still('overview', 244, (ctx, w) => {
    const Tp = topo(w), { P, K, FS, LV, RD, Q } = Tp, D = slots(Tp, 4);
    drawGroups(ctx, Tp);
    const p1 = [[P.x + P.w, midY(P)], [FS.x, midY(FS)]], p2 = [[midX(K), K.y], [midX(K), P.y + P.h]];
    const down = (a, b) => [[midX(a), a.y + a.h], [midX(a), b.y]];
    [p1, p2, down(FS, LV), down(LV, RD), [[RD.x + RD.w, midY(RD)], [Q.x, midY(Q)]], ...[2, 3].map((k) => [[midX(D[k]), Q.y], [midX(D[k]), D[k].y + D[k].h]])]
      .forEach((p) => arrow(ctx, p, BLU, { width: 1.8 }));
    drawTopo(ctx, Tp, {
      lit: [2, 3], names: { LV: ['LVM', '크기를 늘린다'], RD: ['RAID 10', '고장을 견딘다'], Q: ['명령 큐', '속도를 정한다'] },
      accent: { LV: BLU, RD: BLU, Q: BLU },
    });
    T(ctx, Tp.small ? 'SAS' : 'SAS, iSCSI', Tp.gx, midY(RD) + 14, { color: U.muted, align: 'center' });
    const corner = (b) => [b.x + b.w - 2, b.y - 2];
    [[(p1[0][0] + p1[1][0]) / 2, midY(P) - 13], [midX(K) + 13, (K.y + P.y + P.h) / 2], corner(FS), corner(LV), corner(RD), [Tp.gx, midY(RD) - 13], corner(Q), corner(D[3])]
      .forEach((p, i) => badge(ctx, p, i + 1));
  });

  // Alternatives on the overview frame: arrows for the write path, the verdict under the frame.
  const altFig = (id, { height = 268, shelf, node, opts, paths, extra, notes }) => still(id, height, (ctx, w, h) => {
    const Tp = topo(w);
    drawGroups(ctx, Tp, shelf(Tp), node);
    if (extra) extra(ctx, Tp);
    paths(Tp).forEach(([p, c]) => arrow(ctx, p, c, { width: 1.8 }));
    drawTopo(ctx, Tp, opts(Tp));
    notes(Tp).forEach(([s, c, y]) => note(ctx, s, 0, y ?? h - 12, c));
  });
  const pod2 = (Tp) => ({ x: Tp.FS.x, y: 256, w: Tp.FS.w, h: 32 });
  altFig('shared', {
    height: 330, node: '노드 1', shelf: () => 'NFS 서버',
    extra: (ctx, Tp) => { group(ctx, { x: 0, y: 248, w: Tp.N.w, h: 48 }, '노드 2'); unit(ctx, pod2(Tp), '파드', null, { size: 11.5 }); },
    opts: (Tp) => ({ names: { FS: [Tp.small ? 'NFS' : 'NFS 클라이언트', null], Q: ['/export', Tp.small ? null : 'PVC마다 하위 디렉터리'] }, dim: ['LV', 'RD'], lit: ['Q'], heads: false }),
    paths: (Tp) => {
      const { P, FS, Q, gx } = Tp, b = pod2(Tp);
      return [
        [[[P.x + P.w, midY(P)], [FS.x, midY(FS)]], BLU], [[[FS.x + FS.w, midY(FS)], [gx, midY(FS)], [gx, midY(Q) - 6], [Q.x, midY(Q) - 6]], BLU],
        [[[b.x + b.w, midY(b)], [midX(Q), midY(b)], [midX(Q), Q.y + Q.h]], PUR],
      ];
    },
    notes: () => [['두 노드의 파드가 같은 /export에 쓴다', BLU]],
  });
  altFig('replicated', {
    node: '노드 1', shelf: (Tp) => (Tp.small ? '노드 디스크' : '노드마다 디스크'),
    opts: (Tp) => ({ names: { RD: [Tp.small ? '엔진' : 'Longhorn 엔진', 'RAID 자리'] }, hide: ['Q'], disks: ['R1 노드 1', 'R2 노드 2', 'R3 노드 3'], lit: ['RD'], heads: false }),
    paths: (Tp) => {
      const { P, FS, RD, gx } = Tp;
      return [
        [[[P.x + P.w, midY(P)], [FS.x, midY(FS)]], BLU], [[[midX(FS), FS.y + FS.h], [midX(FS), RD.y]], BLU],
        ...slots(Tp, 3).map((d) => [[[RD.x + RD.w, midY(RD)], [gx, midY(RD)], [gx, midY(d)], [d.x, midY(d)]], BLU]),
      ];
    },
    notes: () => [['쓰기 하나가 서로 다른 노드 세 곳에 간다', BLU]],
  });
  altFig('s3', {
    shelf: (Tp) => (Tp.small ? '버킷' : '버킷 logs-archive'),
    opts: (Tp) => ({ names: { P: ['파드', Tp.small ? 'SDK' : 'SDK로 HTTP'] }, dim: ['K', 'FS', 'LV', 'RD'], hide: ['Q'], disks: [10, 11, 12].map((x) => (Tp.small ? `T${x}.log.gz` : `app-2026-12-03T${x}.log.gz`)), lit: [2], heads: false }),
    paths: (Tp) => {
      const { P, gx } = Tp, d = slots(Tp, 3)[2];
      return [[[[midX(P), P.y], [midX(P), 26], [gx, 26], [gx, midY(d)], [d.x, midY(d)]], BLU]];
    },
    notes: () => [['볼륨과 파일시스템 없이 HTTP PUT으로 올린다', BLU]],
  });
  altFig('cloud', {
    shelf: () => '존 a',
    opts: (Tp) => ({ names: { Q: ['IOPS 상한', Tp.small ? '3,000부터' : 'gp3 3,000부터'] }, dim: ['RD'], disks: [Tp.small ? 'EBS gp3' : 'EBS gp3 100Gi'], lit: [0, 'Q'] }),
    paths: (Tp) => {
      const { P, FS, LV, Q, gx } = Tp, d = slots(Tp, 1)[0];
      return [
        [[[P.x + P.w, midY(P)], [FS.x, midY(FS)]], BLU], [[[midX(FS), FS.y + FS.h], [midX(FS), LV.y]], BLU],
        [[[LV.x + LV.w, midY(LV)], [gx, midY(LV)], [gx, midY(Q)], [Q.x, midY(Q)]], BLU], [[[midX(Q), Q.y], [midX(Q), d.y + d.h]], BLU],
      ];
    },
    notes: () => [['IOPS 상한이 속도를 정한다', BLU, 254], ['존 a 밖의 노드에는 붙지 않는다', RED, 276]],
    height: 290,
  });

  // emptyDir: shared by the pod's containers, kept over a container restart, removed with the pod.
  still('emptydir', 250, (ctx, w, h, i, small) => {
    const G = { x: 0, y: 0, w, h: 212 };
    group(ctx, G, '노드');
    const P = { x: 10, y: 26, w: Math.round(w * (small ? 0.6 : 0.58)) - 10, h: 176 };
    const gone = i === 2, cw = (P.w - 30) / 2;
    const A = { x: P.x + 10, y: P.y + 26, w: cw, h: 48 }, B = { x: P.x + 20 + cw, y: P.y + 26, w: cw, h: 48 }, E = { x: P.x + 10, y: P.y + 104, w: P.w - 20, h: 62 };
    const D = { x: P.x + P.w + 10, y: P.y, w: w - P.x - P.w - 20, h: P.h };
    if (gone) hatchBox(ctx, P, 9); else box(ctx, P, WHITE, { r: 9 });
    T(ctx, gone ? '파드 삭제' : '파드', P.x + 10, P.y + 13, { weight: 700, color: gone ? RED : U.muted });
    if (!gone) {
      if (i === 1) { hatchBox(ctx, A); T(ctx, '앱 재시작', midX(A), A.y + 16, { size: 11.5, weight: 700, color: RED, align: 'center' }); T(ctx, small ? '레이어 사라짐' : '쓰기 레이어 사라짐', midX(A), A.y + 34, { color: RED, align: 'center' }); }
      else unit(ctx, A, '앱', '/cache 쓰기', { size: 11.5 });
      unit(ctx, B, '사이드카', '/cache 읽기', { size: 11.5 });
      box(ctx, E, i === 1 ? ['#ebfbee', GREEN, '#8ce99a'] : GREY, { lw: i === 1 ? 2 : 1 });
      T(ctx, 'emptyDir /cache', E.x + 8, E.y + 14, { weight: 700, color: DARK });
      const fw = (E.w - 24) / 3;
      ['1.tmp', '2.tmp', '3.tmp'].forEach((s, k) => chip(ctx, s, E.x + 8 + fw / 2 + k * (fw + 4), E.y + 42, WHITE, fw));
      if (i !== 1) arrow(ctx, [[midX(A), A.y + A.h], [midX(A), E.y]], BLU);
      arrow(ctx, [[midX(B), E.y], [midX(B), B.y + B.h]], PUR);
    }
    box(ctx, D, WHITE, { r: 9 });
    T(ctx, '노드 디스크', D.x + 8, D.y + 15, { weight: 700, color: DARK });
    T(ctx, '/var/lib/', D.x + 8, D.y + 34, { color: U.muted });
    T(ctx, 'kubelet/pods/…', D.x + 8, D.y + 50, { color: U.muted });
    const F = { x: D.x + 8, y: D.y + 104, w: D.w - 16, h: 62 };
    if (gone) { hatchBox(ctx, F, 6); T(ctx, '지워짐', midX(F), midY(F), { weight: 700, color: RED, align: 'center' }); }
    else {
      unit(ctx, F, '실제 파일', '3개', { size: 11.5, col: BLUE });
      ctx.save(); ctx.setLineDash([3, 3]); C.line(ctx, [[E.x + E.w, midY(E)], [F.x, midY(F)]], BLU, 1.2); ctx.restore();
    }
    const v = [['두 컨테이너가 같은 /cache를 본다', BLU], ['emptyDir의 파일은 그대로 남는다', GREEN], ['파드를 지우면 emptyDir도 지워진다', RED]][i];
    note(ctx, v[0], 0, h - 14, v[1]);
  });

  // Node A goes down. hostPath: the pod comes back on node B's empty directory. local PV: it waits for A.
  const nodeFig = (id, m) => still(id, m ? 262 : 216, (ctx, w, h, i, small) => {
    const nw = (w - 12) / 2, A = { x: 0, y: 0, w: nw, h: 150 }, B = { x: nw + 12, y: 0, w: nw, h: 150 };
    const dir = m ? '/mnt/disks/ssd1' : '/mnt/data';
    hatchBox(ctx, A, 10);
    T(ctx, '노드 A 꺼짐', A.x + 10, A.y + 15, { weight: 700, color: RED });
    group(ctx, B, '노드 B');
    const pod = (N) => ({ x: N.x + 10, y: 28, w: N.w - 20, h: 30 }), disk = (N) => ({ x: N.x + 10, y: 70, w: N.w - 20, h: 70 });
    [A, B].forEach((N, k) => {
      const d = disk(N);
      box(ctx, d, WHITE);
      T(ctx, k && m ? 'local PV 없음' : dir, d.x + 8, d.y + 14, { weight: 700, color: DARK });
      if (k === 0) ['access.log', 'error.log'].forEach((s, j) => chip(ctx, s, midX(d), d.y + 34 + j * 20, WHITE, d.w - 16, 18));
      else if (!m) T(ctx, '비어 있음', midX(d), d.y + 42, { weight: 700, color: RED, align: 'center' });
    });
    if (!m) {
      unit(ctx, pod(A), '파드 (이전)', null, { size: 11, col: ['transparent', U.muted, '#adb5bd'], dash: [3, 3] });
      unit(ctx, pod(B), '파드 다시 뜸', null, { size: 11.5, col: ['#fff', RED, RED], lw: 2 });
      arrow(ctx, [[midX(pod(B)), pod(B).y + pod(B).h], [midX(pod(B)), disk(B).y]], RED);
      T(ctx, small ? '스케줄러가 파드를 B에 다시 놓는다' : '스케줄러가 노드 A 대신 노드 B에 파드를 다시 놓는다', 0, 172, { color: U.text });
      note(ctx, 'B의 빈 /mnt/data를 붙여서 뜬다', 0, 200, RED);
      return;
    }
    const pc = [w / 2, 180], P = { x: pc[0] - 52, y: pc[1] - 15, w: 104, h: 30 };
    unit(ctx, P, '파드 Pending', null, { size: 11.5, col: ORANGE, lw: 1.5 });
    ctx.save(); ctx.setLineDash([4, 3]); arrow(ctx, [[P.x + 10, P.y], [midX(A), A.y + A.h + 2]], LINE); ctx.restore();
    const tb = [P.x + P.w - 10, P.y], to = [midX(B), B.y + B.h + 2], mid = [(tb[0] + to[0]) / 2, (tb[1] + to[1]) / 2];
    C.line(ctx, [tb, [mid[0] + (to[0] - tb[0]) * 0.2, mid[1] + (to[1] - tb[1]) * 0.2]], RED, 1.6);
    cross(ctx, mid[0] + (to[0] - tb[0]) * 0.28, mid[1] + (to[1] - tb[1]) * 0.28);
    T(ctx, small ? 'A 복귀 시 붙음' : 'A가 돌아오면 붙는다', 0, 216, { color: U.text, align: 'left' });
    T(ctx, 'nodeAffinity: node-a', w, 216, { color: RED, weight: 700, align: 'right' });
    note(ctx, '노드 A가 돌아올 때까지 Pending', 0, h - 14, ORG);
  });
  nodeFig('hostpath', 0);
  nodeFig('localpv', 1);

  // CSI: who calls whom to turn a PVC into /data inside the pod.
  seq('csi', [{
    height: 372, cols: [['API 서버', 'PVC, PV'], ['CSI', '컨트롤러'], ['클라우드', 'API'], ['노드', 'kubelet']],
    items: [
      ['num', 66, 1], ['num', 222, 2], ['num', 290, 3],
      ['msg', 0, 1, 66, ['PVC 100Gi gp3', 'PVC 100Gi']],
      ['msg', 1, 2, 98, ['디스크 만들기', '디스크 생성']],
      ['msg', 2, 1, 126, 'vol 생김', { dash: true, c: PUR }],
      ['msg', 1, 0, 156, 'PV 등록', { c: PUR }],
      ['note', 1.5, 190, ['파드가 노드에 배정된 뒤', '배정된 뒤'], { c: U.muted, size: 11 }],
      ['msg', 1, 2, 222, ['노드 VM에 붙이기', 'VM에 붙이기']],
      ['msg', 2, 3, 254, '/dev/nvme1n1', { c: PUR }],
      ['act', 3, 270, 340, BLUE],
      ['note', 3, 290, ['처음이면 ext4로 포맷', 'ext4 포맷'], { align: 'right', dx: 12, c: BLU }],
      ['note', 3, 318, ['파드 경로 /data에 마운트', '/data 마운트'], { align: 'right', dx: 12, c: BLU }],
      ['note', 0, 358, ['디스크는 파드 자리가 정해진 뒤에 붙는다', '붙이기는 파드 자리가 정해진 뒤'], { left: true, c: RED }],
    ],
  }]);

  // Storage stack: each layer turns the number it gets into the number below.
  still('stack', 340, (ctx, w, h, i, small) => {
    const ROWS = [
      ['앱', 'access.log', 'write() 4KB'],
      ['파일시스템', 'ext4, XFS', '→ LV 블록 81920'],
      ['LVM', 'linear', '→ md0 블록 82176'],
      ['RAID 10', 'md, RAID 카드', small ? '→ 디스크 3, 4' : '→ 디스크 3, 4에 같은 블록'],
      ['연결 방식', 'SAS, iSCSI', 'SCSI WRITE 명령'],
      ['명령 큐', 'SATA, NVMe', '큐 칸 하나'],
      ['디스크', 'HDD, SSD', '섹터에 기록'],
    ];
    const band = (k) => (k === 0 ? 0 : k <= 3 ? 1 : 2), BANDS = [['사용자', 0, 0], ['커널', 1, 3], ['장치', 4, 6]];
    const gut = small ? 46 : 64, rh = 30, rg = 6, ry = (k) => 4 + k * (rh + rg) + band(k) * 10;
    BANDS.forEach(([name, a, b]) => {
      const y0 = ry(a) - 4, y1 = ry(b) + rh + 4;
      C.box(ctx, 0, y0, w, y1 - y0, { fill: U.plot, r: 9 });
      T(ctx, name, gut / 2, (y0 + y1) / 2, { weight: 700, color: U.muted, align: 'center' });
    });
    ROWS.forEach(([name, sub, out], k) => {
      const b = { x: gut, y: ry(k), w: w - gut - 4, h: rh }, fs = k === 1;
      box(ctx, b, fs ? ['#fff', U.text, RED] : WHITE, { lw: fs ? 2 : 1 });
      T(ctx, name, b.x + 10, midY(b), { size: 12, weight: 700, color: DARK });
      if (!small) T(ctx, sub, b.x + 100, midY(b), { color: U.muted });
      T(ctx, out, b.x + b.w - 10, midY(b), { size: small ? 11.5 : 12, weight: 700, color: BLU, align: 'right' });
    });
    const y = ry(6) + rh + 26;
    note(ctx, '계층마다 번호를 바꿔 아래로 넘긴다', 0, y, BLU);
    note(ctx, '파일시스템은 어느 디스크인지 모른다', 0, y + 22, RED);
  });

  // LVM: two volumes capped at 3,000 IOPS take 5,000 writes per second, linear or striped.
  still('lvm', 300, (ctx, w, h, m, small) => {
    const CAP = 3000, LOAD = 5000, pv = m ? [2500, 2500] : [5000, 0];
    T(ctx, `LV data/log, ${m ? 'striped' : 'linear'}`, 0, 9, { size: 12, weight: 700, color: DARK });
    T(ctx, `처리 ${m ? '5,000' : '3,000'} / 요청 5,000 IOPS`, w, 9, { weight: 700, color: m ? DARK : RED, align: 'right' });
    const aw = small ? 50 : 76, pw = small ? 120 : 190, gap = small ? 10 : 30, lx = aw + gap, lw = w - aw - pw - 2 * gap, px = w - pw;
    const A = { x: 0, y: 108, w: aw, h: 56 };
    unit(ctx, A, '앱', small ? '5,000' : '5,000/s', { size: 12 });
    const L = { x: lx, y: 30, w: lw, h: 210 };
    group(ctx, L, 'LV 2TB');
    const cols = 4, cg = 4, cw = (lw - 20 - (cols - 1) * cg) / cols, ch = 26;
    const cell = (k) => ({ x: lx + 10 + (k % cols) * (cw + cg), y: L.y + 30 + Math.floor(k / cols) * (ch + 18), w: cw, h: ch });
    const owner = (k) => (m ? k % 2 : k < 8 ? 0 : 1);
    for (let k = 0; k < 16; k++) {
      const b = cell(k), col = owner(k) ? PURPLE : BLUE, used = k < 6;
      box(ctx, b, [used ? col[0] : '#fff', col[1], col[2]], { r: 4, lw: k === 4 || k === 5 ? 2.2 : 1 });
      T(ctx, owner(k) ? 'vdc' : 'vdb', midX(b), midY(b), { color: col[1], weight: k === 4 || k === 5 ? 700 : 400, align: 'center' });
    }
    T(ctx, '지금 쓰는 자리', cell(4).x, cell(4).y + ch + 10, { color: DARK, weight: 700 });
    arrow(ctx, [[aw, midY(A)], [lx, midY(A)]], BLU);
    [0, 1].forEach((j) => {
      const b = { x: px, y: 30 + j * 112, w: pw, h: 98 }, col = j ? PURPLE : BLUE, over = pv[j] > CAP;
      box(ctx, b, WHITE);
      T(ctx, j ? 'vdc 1TB' : 'vdb 1TB', b.x + 10, b.y + 15, { size: 12, weight: 700, color: col[1] });
      T(ctx, `${Math.min(pv[j], CAP).toLocaleString('en-US')} / 3,000 IOPS`, b.x + 10, b.y + 34, { color: over ? RED : U.text, weight: over ? 700 : 400 });
      const bx = b.x + 10, bw = b.w - 20, by = b.y + 46, S = (v) => bw * v / LOAD;
      ctx.fillStyle = U.cell; ctx.fillRect(bx, by, bw, 12);
      ctx.fillStyle = col[2]; ctx.fillRect(bx, by, S(Math.min(pv[j], CAP)), 12);
      if (over) { ctx.fillStyle = REDS[0]; ctx.fillRect(bx + S(CAP), by, S(pv[j] - CAP), 12); ctx.fillStyle = C.hatch(ctx, '#f87171'); ctx.fillRect(bx + S(CAP), by, S(pv[j] - CAP), 12); }
      C.line(ctx, [[bx + S(CAP), by - 4], [bx + S(CAP), by + 16]], RED, 1.5);
      if (over) T(ctx, '대기 2,000', bx + bw, by + 28, { weight: 700, color: RED, align: 'right' });
      else if (!pv[j]) T(ctx, '쓰기 0', bx, by + 28, { color: U.muted });
      else T(ctx, '상한 아래', bx, by + 28, { color: U.muted });
      arrow(ctx, [[lx + lw, midY(b)], [b.x, midY(b)]], pv[j] ? col[1] : '#ced4da');
    });
    if (m) note(ctx, '두 볼륨이 2,500씩 받아 대기가 없다', 0, h - 14, GREEN);
    else note(ctx, 'vdb 상한 3,000에 막혀 2,000이 대기한다', 0, h - 14, RED);
  });

  // RAID: the same two files on four disks as JBOD, RAID 0 and RAID 10 after disk 2 fails.
  still('raid', 322, (ctx, w, h, m, small) => {
    const MODE = ['JBOD', 'RAID 0', 'RAID 10'], CAP = ['64TB, 볼륨 4개', '64TB, 볼륨 1개', '32TB, 볼륨 1개'];
    const FILES = ['app.log', 'db.log'], LOST = [[false, true], [true, true], [false, false]][m];
    const place = (k) => {
      if (m === 0) return [[Math.floor(k / 4), k % 4]];
      if (m === 1) return [[k % 4, Math.floor(k / 4)]];
      const p = k % 2, s = Math.floor(k / 2);
      return [[2 * p, s], [2 * p + 1, s]];
    };
    T(ctx, MODE[m], 0, 9, { size: 12, weight: 700, color: DARK });
    T(ctx, `쓸 수 있는 용량 ${CAP[m]}`, w, 9, { color: U.text, align: 'right' });
    let fx = 0;
    FILES.forEach((f, k) => {
      const cw = chip(ctx, f, fx + (tw(ctx, f, 11, 600) + 14) / 2, 38, k ? PURPLE : BLUE);
      T(ctx, LOST[k] ? '잃음' : '온전', fx + cw + 6, 38, { weight: 700, color: LOST[k] ? RED : GREEN });
      fx += cw + (small ? 44 : 64);
    });
    const g = small ? 6 : 12, dw = (w - 3 * g) / 4, dtop = 112, sh = 26, sg = 6;
    const disk = (d) => ({ x: d * (dw + g), y: dtop, w: dw, h: 30 + 4 * (sh + sg) });
    const slot = (d, s) => ({ x: disk(d).x + 6, y: dtop + 28 + s * (sh + sg), w: dw - 12, h: sh });
    const bracket = (x0, x1, y, s) => { C.line(ctx, [[x0, y + 6], [x0, y], [x1, y], [x1, y + 6]], '#868e96', 1); T(ctx, s, (x0 + x1) / 2, y - 9, { weight: 700, color: U.text, align: 'center' }); };
    if (m === 0) for (let d = 0; d < 4; d++) T(ctx, `/dev/sd${'abcd'[d]}`, midX(disk(d)), dtop - 12, { color: U.text, align: 'center' });
    else if (m === 1) bracket(0, w, dtop - 14, '/dev/md0');
    else { bracket(0, w, 70, '/dev/md0'); bracket(0, disk(1).x + dw, dtop - 14, '미러'); bracket(disk(2).x, w, dtop - 14, '미러'); }
    for (let d = 0; d < 4; d++) {
      const D = disk(d), dead = d === 1;
      if (dead) hatchBox(ctx, D); else box(ctx, D, WHITE);
      T(ctx, dead ? '디스크 2 고장' : `디스크 ${d + 1}`, midX(D), D.y + 14, { weight: 700, color: dead ? RED : DARK, align: 'center', size: small && dead ? 11 : 11.5 });
    }
    for (let k = 0; k < 8; k++) {
      const f = Math.floor(k / 4), label = `${small ? FILES[f].split('.')[0] : FILES[f]} ${k % 4 + 1}`;
      place(k).forEach(([d, s]) => {
        const b = slot(d, s), dead = d === 1;
        chip(ctx, label, midX(b), midY(b), dead ? ['#fff', RED, RED] : f ? PURPLE : BLUE, b.w, b.h);
        if (dead) C.line(ctx, [[b.x + 6, midY(b)], [b.x + b.w - 6, midY(b)]], RED, 1.5);
      });
    }
    const y = h - 16;
    if (m === 0) note(ctx, '디스크 2에 있던 db.log만 잃는다', 0, y, RED);
    else if (m === 1) note(ctx, '두 파일 모두 조각이 빠져 볼륨 전체를 잃는다', 0, y, RED, 'left', small ? 11.5 : 12.5);
    else note(ctx, '디스크 2의 블록을 짝인 디스크 1에서 읽는다', 0, y, GREEN, 'left', small ? 11.5 : 12.5);
  });

  // Attach: DAS cable, iSCSI over Ethernet, and a VM volume's IOPS against its cap over time.
  still('attach', (i) => [244, 250, 262][i], (ctx, w, h, i, small) => {
    if (i === 2) return vmIops(ctx, w, h, small);
    const sw = small ? 108 : 170, rw = small ? 128 : 230, S = { x: 0, y: 0, w: sw, h: 180 }, R = { x: w - rw, y: 0, w: rw, h: 180 };
    group(ctx, S, '서버');
    const K = { x: 10, y: 28, w: sw - 20, h: 48 }, H = { x: 10, y: 110, w: sw - 20, h: 48 };
    unit(ctx, K, '커널', i ? '/dev/sdb' : (small ? '/dev/sda~f' : '/dev/sda ~ sdf'), { size: 11.5, subColor: BLU, subWeight: 700 });
    unit(ctx, H, i ? 'NIC' : 'SAS HBA', i ? '이니시에이터' : null, { size: 11.5 });
    arrow(ctx, [[midX(K), K.y + K.h], [midX(K), H.y]], LINE);
    if (i === 0) {
      group(ctx, R, '디스크 선반');
      const cols = small ? 2 : 3, g = 6, dw = (rw - 20 - (cols - 1) * g) / cols, dh = small ? 36 : 56;
      for (let k = 0; k < 6; k++) unit(ctx, { x: R.x + 10 + (k % cols) * (dw + g), y: 28 + Math.floor(k / cols) * (dh + 6), w: dw, h: dh }, `sd${'abcdef'[k]}`, '16TB', { size: 11.5 });
      C.line(ctx, [[sw, midY(H)], [R.x, midY(H)]], DARK, 3);
      T(ctx, small ? 'SAS' : 'SAS 케이블', (sw + R.x) / 2, midY(H) - 14, { weight: 700, color: DARK, align: 'center' });
      note(ctx, '선반의 디스크 6장이 sda부터 sdf로 보인다', 0, 208, BLU, 'left', small ? 11.5 : 12.5);
      note(ctx, '이 서버 한 대만 쓴다', 0, 230, RED);
      return;
    }
    group(ctx, R, small ? '저장 장치' : '저장 장치 (타깃)');
    const l0 = { x: R.x + 10, y: 30, w: rw - 20, h: 44 }, l1 = { x: R.x + 10, y: 82, w: rw - 20, h: 44 };
    unit(ctx, l0, 'LUN 0', '이 서버용', { size: 11.5, col: ['#fff', U.text, BLU], lw: 2, subColor: BLU, subWeight: 700 });
    unit(ctx, l1, 'LUN 1', '다른 서버용', { size: 11.5 });
    T(ctx, small ? '큰 공간을 자름' : '큰 공간을 LUN으로 자른다', midX(R), 150, { color: U.muted, align: 'center' });
    const sx = (sw + R.x) / 2, SW = { x: sx - 26, y: midY(H) - 16, w: 52, h: 32 };
    C.line(ctx, [[sw, midY(H)], [R.x, midY(H)]], DARK, 1.6);
    unit(ctx, SW, '스위치', null, { size: 11 });
    T(ctx, small ? 'SCSI+TCP' : 'SCSI 명령 + TCP 3260', sx, midY(H) - 30, { weight: 700, color: BLU, align: 'center' });
    note(ctx, 'LUN 0 하나가 /dev/sdb로 보인다', 0, 208, BLU);
    note(ctx, '왕복마다 약 0.1ms가 더해진다', 0, 232, ORG);
  });
  // VM volume: requested IOPS rises past the 3,000 cap; processed stays flat and the rest waits.
  function vmIops(ctx, w, h, small) {
    T(ctx, 'VM A 볼륨 IOPS', 0, 9, { size: 12, weight: 700, color: DARK });
    const lg = small ? w - 128 : w - 150;
    C.line(ctx, [[lg, 9], [lg + 16, 9]], ORG, 2); T(ctx, '요청', lg + 20, 9, { color: U.text });
    C.line(ctx, [[lg + 62, 9], [lg + 78, 9]], BLU, 2.5); T(ctx, '처리', lg + 82, 9, { color: U.text });
    const x0 = 44, x1 = w - 6, y0 = 34, y1 = 194, X = (t) => x0 + (x1 - x0) * t / 10, Y = (v) => y1 - (y1 - y0) * v / 5000;
    ctx.fillStyle = U.plot; ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
    [[0, '0'], [3000, '3,000'], [5000, '5,000']].forEach(([v, s]) => { C.line(ctx, [[x0, Y(v)], [x1, Y(v)]], U.grid, 1); T(ctx, s, x0 - 5, Y(v), { color: U.muted, align: 'right' }); });
    [0, 5, 10].forEach((t) => T(ctx, `${t}초`, X(t), y1 + 12, { color: U.muted, align: t ? (t === 10 ? 'right' : 'center') : 'left' }));
    const dem = (t) => (t < 3 ? 1500 : t < 4.5 ? 1500 + (t - 3) / 1.5 * 3000 : 4500);
    const pts = (f) => [...Array(101)].map((_, k) => [X(k / 10), Y(f(k / 10))]);
    const top = pts(dem).filter(([x]) => x >= X(3.75)), capL = top.map(([x]) => [x, Y(3000)]);
    C.area(ctx, top, capL, REDS[0]);
    ctx.save(); ctx.beginPath(); top.forEach(([x, y], k) => (k ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); capL.slice().reverse().forEach(([x, y]) => ctx.lineTo(x, y)); ctx.closePath(); ctx.fillStyle = C.hatch(ctx, '#fca5a5'); ctx.fill(); ctx.restore();
    ctx.save(); ctx.setLineDash([5, 4]); C.line(ctx, [[x0, Y(3000)], [x1, Y(3000)]], RED, 1.5); ctx.restore();
    T(ctx, '볼륨 상한 3,000', x0 + 6, Y(3000) - 10, { weight: 700, color: RED });
    ctx.save(); ctx.setLineDash([5, 3]); C.line(ctx, pts(dem), ORG, 2); ctx.restore();
    C.line(ctx, pts((t) => Math.min(3000, dem(t))), BLU, 2.5);
    C.event(ctx, X(3.75), y0 + 14, y1, '', RED);
    note(ctx, '넘은 1,500 대기', X(7.2), Y(3750), RED, 'center', small ? 11.5 : 12);
    T(ctx, '로그 몰림', X(3.75) + 4, y0 + 8, { weight: 700, color: RED });
    note(ctx, '처리는 3,000에서 더 오르지 않는다', 0, h - 14, RED);
  };

  // Command queues: four cores push 64 commands into one 32-slot AHCI queue or one NVMe queue per core.
  still('queue', 268, (ctx, w, h, m, small) => {
    T(ctx, m ? 'NVMe' : 'SATA (AHCI)', 0, 9, { size: 12, weight: 700, color: DARK });
    T(ctx, '명령 64개', w, 9, { color: U.text, align: 'right' });
    const cw = small ? 50 : 72, dw = small ? 40 : 64, g = small ? 8 : 24, rows = [0, 1, 2, 3].map((k) => 34 + k * 46), rh = 34;
    const mid = (rows[3] + rh + rows[0]) / 2, kx = cw + g, rest = w - cw - dw - 3 * g - (small ? 8 : 16);
    const K = { x: kx, y: 28, w: rest * 0.48, h: 4 * 46 }, Q = { x: kx + rest * 0.48 + (small ? 8 : 16), y: 28, w: rest * 0.52, h: 4 * 46 };
    const D = { x: w - dw, y: 28, w: dw, h: 4 * 46 };
    rows.forEach((y, k) => unit(ctx, { x: 0, y, w: cw, h: rh }, `코어 ${k}`, null, { size: 11.5 }));
    unit(ctx, D, 'SSD', null, { size: 12 });
    const grid = (x, y, wd, cols, n, filled, col, ch = 10) => {
      const cg = 2, cwid = (wd - (cols - 1) * cg) / cols;
      for (let k = 0; k < n; k++) {
        const sx = x + (k % cols) * (cwid + cg), sy = y + Math.floor(k / cols) * (ch + cg);
        ctx.fillStyle = k < filled ? col[2] : '#fff'; ctx.fillRect(sx, sy, cwid, ch);
        ctx.strokeStyle = k < filled ? col[1] : U.grid; ctx.lineWidth = 0.6; ctx.strokeRect(sx + 0.5, sy + 0.5, cwid - 1, ch - 1); ctx.lineWidth = 1;
      }
    };
    box(ctx, K, m ? GREY : ['#fff7ed', ORG, '#fdba74']);
    T(ctx, '커널 대기', K.x + 8, K.y + 14, { weight: 700, color: m ? U.muted : ORG });
    T(ctx, m ? '0개' : '32개', K.x + 8, K.y + 31, { weight: 700, color: m ? U.muted : RED });
    if (!m) grid(K.x + 8, K.y + 46, K.w - 16, 4, 32, 32, ORANGE, 13);
    if (!m) {
      box(ctx, Q, GREY);
      T(ctx, small ? 'AHCI 큐' : 'AHCI 큐 1개', Q.x + 8, Q.y + 14, { weight: 700, color: DARK });
      T(ctx, '32칸 꽉 참', Q.x + 8, Q.y + 31, { weight: 700, color: BLU });
      grid(Q.x + 8, Q.y + 46, Q.w - 16, 4, 32, 32, BLUE, 13);
      rows.forEach((y) => arrow(ctx, [[cw, y + rh / 2], [K.x, mid]], LINE, { width: 1.2 }));
      arrow(ctx, [[K.x + K.w, mid], [Q.x, mid]], LINE);
      arrow(ctx, [[Q.x + Q.w, mid], [D.x, mid]], BLU);
    } else {
      rows.forEach((y, k) => {
        const b = { x: Q.x, y, w: Q.w, h: rh };
        box(ctx, b, GREY);
        grid(b.x + 6, b.y + 6, b.w - 12, 8, 16, 16, BLUE, 9.5);
        arrow(ctx, [[cw, y + rh / 2], [Q.x, y + rh / 2]], LINE, { width: 1.2 });
        arrow(ctx, [[Q.x + Q.w, y + rh / 2], [D.x, y + rh / 2]], BLU, { width: 1.2 });
      });
      T(ctx, small ? '큐마다 16개' : '큐마다 16개 / 65,535칸', Q.x + Q.w / 2, 23, { color: BLU, weight: 700, align: 'center' });
    }
    if (m) note(ctx, '코어마다 자기 큐에 16개씩, 대기 0', 0, h - 14, GREEN);
    else note(ctx, '32칸이 차서 나머지 32개가 커널에서 대기', 0, h - 14, RED, 'left', small ? 11.5 : 12.5);
  });

  // Eight scattered 4KB reads: on a 7200rpm HDD each pays seek plus rotation; on an SSD four chips share them.
  const SEEK = [6, 9, 4, 10, 7, 8, 5, 9], ROT = [3, 6, 1, 5, 4, 2, 7, 3];
  still('media', (m) => (m ? 300 : 266), (ctx, w, h, m, small) => {
    if (m) return ssdFig(ctx, w, h, small);
    T(ctx, 'HDD 7200rpm', 0, 9, { size: 12, weight: 700, color: DARK });
    const R = small ? 56 : 74, cx = R + 4, cy = 44 + R + 6;
    ctx.beginPath(); ctx.arc(cx, cy, R, 0, TAU); ctx.fillStyle = U.plot; ctx.fill(); ctx.strokeStyle = '#ced4da'; ctx.stroke();
    for (let k = 0.35; k <= 0.96; k += 0.15) { ctx.beginPath(); ctx.arc(cx, cy, R * k, 0, TAU); ctx.strokeStyle = '#dee2e6'; ctx.stroke(); }
    const TRACK = [0.85, 0.45, 0.7, 0.35, 0.95, 0.55, 0.75, 0.4], ANG = [0.3, 2.2, 4.1, 1.2, 3.3, 4.75, 0.9, 3.8];
    TRACK.forEach((r, k) => {
      const p = [cx + R * r * Math.cos(ANG[k]), cy + R * r * Math.sin(ANG[k])];
      ctx.beginPath(); ctx.arc(p[0], p[1], 7, 0, TAU); ctx.fillStyle = ORG; ctx.fill();
      T(ctx, String(k + 1), p[0], p[1] + 0.5, { size: 10.5, weight: 700, color: '#fff', align: 'center' });
    });
    const pivot = [cx + R * 0.95, cy + R + 2], head = [cx + R * 0.62 * Math.cos(-0.75), cy + R * 0.62 * Math.sin(-0.75)];
    C.line(ctx, [pivot, head], '#495057', 3);
    ctx.beginPath(); ctx.arc(...head, 4, 0, TAU); ctx.fillStyle = DARK; ctx.fill();
    T(ctx, '헤드', head[0] + 7, head[1] - 9, { weight: 700, color: DARK });
    T(ctx, '한 바퀴 8.3ms', cx, cy + R + 16, { color: U.muted, align: 'center' });
    const lx = 2 * R + (small ? 14 : 40), bx = lx + (small ? 40 : 50), bw = w - bx - (small ? 34 : 44), S = (v) => bw * v / 17;
    ctx.fillStyle = BLUE[2]; ctx.fillRect(bx, 24, 10, 10); T(ctx, '탐색', bx + 14, 29, { color: U.text });
    ctx.fillStyle = '#fdba74'; ctx.fillRect(bx + 52, 24, 10, 10); T(ctx, '회전 대기', bx + 66, 29, { color: U.text });
    SEEK.forEach((sk, k) => {
      const y = 48 + k * 22;
      T(ctx, `읽기 ${k + 1}`, lx, y + 7, { color: U.text });
      ctx.fillStyle = BLUE[2]; ctx.fillRect(bx, y, S(sk), 14);
      ctx.fillStyle = '#fdba74'; ctx.fillRect(bx + S(sk), y, S(ROT[k]), 14);
      T(ctx, `${sk + ROT[k]}ms`, bx + S(sk + ROT[k]) + 4, y + 7, { color: U.text, weight: 600 });
    });
    note(ctx, '8개에 89ms, 읽기 하나에 약 11ms', 0, h - 14, RED);
  });
  function ssdFig(ctx, w, h, small) {
    T(ctx, 'SSD', 0, 9, { size: 12, weight: 700, color: DARK });
    const qw = small ? 54 : 74, ctw = small ? 58 : 90, g = small ? 10 : 36;
    for (let k = 0; k < 8; k++) chip(ctx, `읽기 ${k + 1}`, qw / 2, 34 + k * 22, WHITE, qw, 18);
    const CT = { x: qw + g, y: 92, w: ctw, h: 40 }, nx = CT.x + ctw + g, nw = w - nx;
    unit(ctx, CT, '컨트롤러', null, { size: 11.5 });
    arrow(ctx, [[qw + 2, midY(CT)], [CT.x, midY(CT)]], LINE);
    for (let c = 0; c < 4; c++) {
      const b = { x: nx, y: 24 + c * 44, w: nw, h: 38 };
      box(ctx, b, WHITE);
      T(ctx, `NAND ${c + 1}`, b.x + 8, midY(b), { weight: 700, color: DARK });
      const cwid = (nw - (small ? 66 : 80)) / 2 - 4;
      [c + 1, c + 5].forEach((r, j) => chip(ctx, small ? `${r}` : `읽기 ${r}`, b.x + (small ? 62 : 76) + cwid / 2 + j * (cwid + 4), midY(b), BLUE, cwid, 22));
      arrow(ctx, [[CT.x + ctw, midY(CT)], [b.x, midY(b)]], BLU, { width: 1.2 });
    }
    T(ctx, '칩마다 0.1ms씩 두 번', w, 210, { color: U.muted, align: 'right' });
    const bx = small ? 70 : 90, bw = w - bx - 8, by = 232;
    T(ctx, 'HDD', 0, by + 6, { weight: 700, color: DARK }); ctx.fillStyle = '#fdba74'; ctx.fillRect(bx, by, bw, 12); T(ctx, '89ms', bx + bw - 4, by + 6, { weight: 700, color: ORG, align: 'right' });
    T(ctx, 'SSD', 0, by + 26, { weight: 700, color: DARK }); ctx.fillStyle = BLU; ctx.fillRect(bx, by + 20, Math.max(2, bw * 0.2 / 89), 12); T(ctx, '0.2ms', bx + 8, by + 26, { weight: 700, color: BLU });
    note(ctx, '칩 4개가 동시에 읽어 8개에 0.2ms', 0, h - 14, BLU);
  };

  // NFS: two pods share one export; then the server stops and both pods' file I/O waits.
  seq('nfs', [
    {
      height: 282, cols: [['파드 1', '노드 1'], ['NFS 서버', '/export'], ['파드 2', '노드 2']],
      items: [
        ['msg', 0, 1, 70, 'WRITE a.jpg'],
        ['msg', 1, 0, 98, '완료', { dash: true, c: PUR }],
        ['msg', 2, 1, 132, 'WRITE b.jpg'],
        ['msg', 1, 2, 160, '완료', { dash: true, c: PUR }],
        ['msg', 2, 1, 194, 'READ a.jpg'],
        ['msg', 1, 2, 222, 'a.jpg 내용', { dash: true, c: PUR }],
        ['note', 0, 266, ['노드 2가 노드 1이 쓴 파일을 읽는다', '노드 2가 노드 1의 파일을 읽는다'], { c: BLU, left: true }],
      ],
    },
    {
      height: 300, cols: [['파드 1', '노드 1'], ['NFS 서버', '/export'], ['파드 2', '노드 2']],
      items: [
        ['dead', 1, 62, '서버 멈춤'],
        ['act', 0, 84, 236, ORANGE], ['act', 2, 100, 236, ORANGE],
        ['msg', 0, 1, 90, 'WRITE c.jpg', { fail: true }],
        ['msg', 2, 1, 106, 'READ a.jpg', { fail: true }],
        ['msg', 0, 1, 142, '다시 보냄', { fail: true, dash: true, c: ORG }],
        ['msg', 2, 1, 158, '다시 보냄', { fail: true, dash: true, c: ORG }],
        ['msg', 0, 1, 194, '다시 보냄', { fail: true, dash: true, c: ORG }],
        ['msg', 2, 1, 210, '다시 보냄', { fail: true, dash: true, c: ORG }],
        ['note', 0, 260, ['hard 마운트: 답이 올 때까지 다시 보낸다', 'hard: 답이 올 때까지 다시 보낸다'], { c: ORG, left: true }],
        ['note', 0, 284, ['두 파드의 파일 I/O가 모두 대기한다', '두 파드의 파일 I/O가 모두 대기'], { c: RED, left: true }],
      ],
    },
  ]);

  // Longhorn: the engine waits for all three replicas; one node goes down; a new replica copies from a live one.
  const LH = [['파드', '노드 1'], ['엔진', '노드 1'], ['R1', '노드 1'], ['R2', '노드 2'], ['R3', '노드 3']];
  seq('longhorn', [
    {
      height: 304, cols: LH,
      items: [
        ['msg', 0, 1, 70, ['쓰기 4KB', '쓰기']],
        ['act', 2, 90, 140], ['act', 3, 106, 214, ORANGE], ['act', 4, 122, 160],
        ['msg', 1, 2, 90, '쓰기', { at: 'end' }], ['msg', 1, 3, 106, '쓰기', { at: 'end' }], ['msg', 1, 4, 122, '쓰기', { at: 'end' }],
        ['msg', 2, 1, 150, '완료', { dash: true, c: PUR }],
        ['msg', 4, 1, 172, '완료', { dash: true, c: PUR, at: 'start' }],
        ['msg', 3, 1, 222, '완료', { dash: true, c: ORG }],
        ['msg', 1, 0, 252, '완료', { c: PUR }],
        ['note', 0, 288, ['셋이 다 답해야 완료, 가장 느린 R2를 기다린다', '가장 느린 R2를 기다린다'], { c: RED, left: true }],
      ],
    },
    {
      height: 290, cols: LH,
      items: [
        ['dead', 3, 62, '꺼짐'],
        ['msg', 0, 1, 80, ['쓰기 4KB', '쓰기']],
        ['act', 2, 100, 146], ['act', 4, 132, 172],
        ['msg', 1, 2, 100, '쓰기', { at: 'end' }], ['msg', 1, 3, 116, '쓰기', { fail: true, at: 'end' }], ['msg', 1, 4, 132, '쓰기', { at: 'end' }],
        ['msg', 2, 1, 156, '완료', { dash: true, c: PUR }],
        ['msg', 4, 1, 182, '완료', { dash: true, c: PUR, at: 'start' }],
        ['msg', 1, 0, 212, '완료', { c: PUR }],
        ['note', 0, 248, ['볼륨 Degraded, 레플리카 2/3', 'Degraded, 레플리카 2/3'], { c: ORG, left: true }],
        ['note', 0, 272, ['쓰기는 남은 둘로 계속 간다', '쓰기는 남은 둘로 계속'], { c: BLU, left: true }],
      ],
    },
    {
      height: 262, cols: [['엔진', '노드 1'], ['R1', '노드 1'], ['R3', '노드 3'], ['R4', '노드 4 새로']],
      items: [
        ['act', 3, 70, 196, ORANGE, ['100Gi 받는 중', '복사 중']],
        ['msg', 2, 3, 78, ['100Gi 복사', '100Gi']],
        ['msg', 0, 1, 118, '쓰기'], ['msg', 0, 2, 140, '쓰기', { at: 'end' }],
        ['msg', 3, 0, 196, ['레플리카로 합류', '합류'], { dash: true, c: GREEN }],
        ['note', 0, 226, ['1Gbps에서 최소 14분, 그동안 레플리카 2/3', '1Gbps에서 최소 14분'], { c: ORG, left: true }],
        ['note', 0, 250, '끝나면 다시 레플리카 3/3', { c: GREEN, left: true }],
      ],
    },
  ]);

  // Appending one 200-byte line: a 4KB block write on EBS vs a 64MB GET and PUT on S3.
  seq('object', [
    {
      height: 236, cols: ['앱', '파일시스템', 'EBS 볼륨'],
      items: [
        ['msg', 0, 1, 56, 'write() 200B'],
        ['msg', 1, 2, 94, ['4KB 블록 1개', '4KB 1개']],
        ['msg', 2, 1, 126, '완료', { dash: true, c: PUR }],
        ['msg', 1, 0, 156, '완료', { dash: true, c: PUR }],
        ['note', 0, 196, '바뀐 4KB 블록 하나만 쓴다', { c: GREEN, left: true }],
        ['note', 0, 220, '오간 양 약 4KB', { c: GREEN, left: true }],
      ],
    },
    {
      height: 262, cols: ['앱', ['S3', 'logs-archive']],
      items: [
        ['msg', 0, 1, 70, ['GET app-2026-12-03T10.log.gz', 'GET T10.log.gz']],
        ['msg', 1, 0, 100, '64MB', { dash: true, c: ORG }],
        ['note', 0, 128, ['한 줄 200B 붙이기', '200B 붙이기'], { c: U.text, align: 'left', dx: 14, size: 11.5 }],
        ['msg', 0, 1, 160, 'PUT 64MB + 200B', { c: ORG }],
        ['msg', 1, 0, 190, '200 OK', { dash: true, c: PUR }],
        ['note', 0, 222, '객체 일부만 고치는 명령이 없다', { c: U.text, left: true }],
        ['note', 0, 246, '200B 붙이는 데 128MB가 오간다', { c: RED, left: true }],
      ],
    },
  ]);

  // Zone: Immediate makes the disk before the pod has a node; WaitForFirstConsumer waits for the node.
  const ZC = [['API 서버', 'PVC'], ['CSI', '컨트롤러'], ['스케줄러', ''], ['노드 b1', '존 b']];
  seq('zone', [
    {
      height: 262, cols: ZC,
      items: [
        ['msg', 0, 1, 70, 'PVC 생김'],
        ['note', 1, 100, ['디스크를 존 a에 만든다', '존 a에 생성'], { c: ORG, align: 'left', dx: 12, size: 11.5 }],
        ['msg', 1, 0, 128, 'PV: 존 a', { dash: true, c: PUR }],
        ['msg', 2, 3, 166, ['파드 배정', '배정'], { fail: true }],
        ['note', 0, 214, '디스크는 존 a, 자리는 존 b', { c: RED, left: true }],
        ['note', 0, 238, ['Pending: volume node affinity conflict', 'Pending: node affinity conflict'], { c: RED, left: true, size: 11.5 }],
      ],
    },
    {
      height: 286, cols: ZC,
      items: [
        ['msg', 0, 1, 70, 'PVC 생김'],
        ['note', 1, 98, ['파드 자리를 기다린다', '기다린다'], { c: U.muted, align: 'left', dx: 12, size: 11.5 }],
        ['msg', 2, 3, 130, ['파드 배정', '배정']],
        ['msg', 2, 1, 160, ['노드 b1에 놓음', 'b1에 놓음'], { dash: true, c: PUR }],
        ['note', 1, 188, ['디스크를 존 b에 만든다', '존 b에 생성'], { c: BLU, align: 'left', dx: 12, size: 11.5 }],
        ['msg', 1, 3, 222, ['디스크 붙이기', '붙이기']],
        ['note', 0, 266, '존 b에 만들어 바로 붙인다', { c: GREEN, left: true }],
      ],
    },
  ]);
})();
