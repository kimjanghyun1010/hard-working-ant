// Elasticsearch cluster post: a numbered map of the write path, sequence diagrams for message order,
// and animated figures for amounts (routing, queue, refresh) and the master heap metric.
(() => {
  const U = hwa.ui, C = hwa.cv, TAU = Math.PI * 2;
  const BLUE = ['#dbeafe', '#1d4ed8', '#93c5fd'], ORANGE = ['#fef3c7', '#b45309', '#fcd34d'], RED = ['#fee2e2', '#dc2626', '#fca5a5'];
  const PURPLE = ['#ede9fe', '#6d28d9', '#c4b5fd'], WHITE = ['#fff', U.text, U.grid], SEG = ['#e2e8f0', U.text, '#cbd5e1'];
  const NOTE = { bad: '#c92a2a', ok: '#2b8a3e', key: '#1864ab', warn: '#d9480f', mute: U.muted };
  const LINE = '#cbd5e1';
  const each = (id, fn) => document.querySelectorAll(`[data-figure="elasticsearch-${id}"]`).forEach(fn);
  const scene = (root, n) => Math.min(n, Number(root.dataset.scene) || 1) - 1;
  const cx = (b) => b.x + b.w / 2, cy = (b) => b.y + b.h / 2;
  const tw = (ctx, s, size, weight = 400) => { ctx.font = U.font(size, weight); return ctx.measureText(s).width; };
  const mix = (p, q, k) => [p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k];
  const dot = (ctx, [x, y], color = U.blue, r = 4.5) => { ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fillStyle = color; ctx.fill(); };
  // Text with a white halo, kept inside the canvas so lines under it stay readable.
  const lab = (ctx, w, s, x, y, { size = 11, weight = 700, color = U.text, align = 'center' } = {}) => {
    const sw = tw(ctx, s, size, weight), left = align === 'center' ? x - sw / 2 : align === 'right' ? x - sw : x;
    const lx = Math.max(2, Math.min(w - 2 - sw, left));
    ctx.save();
    ctx.font = U.font(size, weight); ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.lineWidth = 4; ctx.lineJoin = 'round'; ctx.strokeStyle = '#fff'; ctx.strokeText(s, lx, y);
    ctx.fillStyle = color; ctx.fillText(s, lx, y);
    ctx.restore();
  };
  // Chip centred at (x, y). col = [bg, fg, line].
  const tag = (ctx, s, x, y, col, { w, size = 11, dash, h = 20 } = {}) => {
    const cw = w || tw(ctx, s, size, 600) + 14;
    ctx.beginPath();
    ctx.roundRect(x - cw / 2 + 0.5, y - h / 2 + 0.5, cw - 1, h - 1, 5);
    ctx.fillStyle = col[0]; ctx.fill();
    if (dash) ctx.setLineDash(dash);
    ctx.strokeStyle = col[2]; ctx.lineWidth = 1; ctx.stroke(); ctx.setLineDash([]);
    C.text(ctx, s, x, y + 0.5, { size, weight: 600, color: col[1], align: 'center', base: 'middle' });
    return cw;
  };
  // Box with a name and an optional second line.
  const unit = (ctx, b, name, sub, { col = WHITE, size = 12, lit } = {}) => {
    C.box(ctx, b.x, b.y, b.w, b.h, { fill: col[0], stroke: lit ? U.accent : col[2], r: 7 });
    C.text(ctx, name, cx(b), sub ? cy(b) - 8 : cy(b), { size, weight: 700, color: col === WHITE ? U.strong : col[1], align: 'center', base: 'middle' });
    if (sub) C.text(ctx, sub, cx(b), cy(b) + 9, { size: 11, color: U.muted, align: 'center', base: 'middle' });
  };
  // A card with a label on top and a row of six cells: queue slots or segments.
  const cells = (ctx, b, name, n, col = ORANGE) => {
    C.box(ctx, b.x, b.y, b.w, b.h, { r: 7 });
    C.text(ctx, name, cx(b), b.y + 14, { size: 11, weight: 700, color: U.strong, align: 'center', base: 'middle' });
    const cw = (b.w - 12 - 5 * 2) / 6;
    for (let k = 0; k < 6; k++) C.box(ctx, b.x + 6 + k * (cw + 2), b.y + b.h - 17, cw, 10, { fill: k < n ? col[2] : '#fff', stroke: k < n ? col[2] : U.grid, r: 2 });
  };
  const num = (ctx, [x, y], n, color) => {
    ctx.beginPath(); ctx.arc(x, y, 8.5, 0, TAU); ctx.fillStyle = color; ctx.fill();
    C.text(ctx, String(n), x, y + 0.5, { size: 12, weight: 700, color: '#fff', align: 'center', base: 'middle' });
  };

  // ---- Cluster map: client, node-1 band (coordinator, master), node-2 band (queue, P0, segments), node-3 band (R0).
  const topo = (w, roles) => {
    const small = w < 480, CW = small ? 64 : 96, g = small ? 14 : 28, L = CW + g, bw = w - L;
    const cg = small ? 10 : 28, colW = (bw - 16 - 2 * cg) / 3, col = (k) => L + 8 + k * (colW + cg);
    const bh = 82, gap = 22, B = [0, bh + gap, 2 * bh + gap + 16].map((y) => ({ x: L, y, w: bw, h: bh }));
    const card = (j, k) => ({ x: col(k), y: B[j].y + 26, w: colW, h: 46 });
    const CO = card(0, 0);
    return { small, roles, CW, g, L, B, bh, gap, CO, CL: { x: 0, y: CO.y, w: CW, h: 46 }, MA: card(0, 2),
      QU: card(1, 0), P0: card(1, 1), S2: card(1, 2), R0: card(2, 1), S3: card(2, 2), yg: bh + gap / 2, lx: CW + g / 2 };
  };
  const paths = (T) => {
    const { CL, CO, QU, P0, S2, R0, S3, yg, lx } = T;
    return {
      1: [[CL.x + CL.w, cy(CO)], [CO.x, cy(CO)]],
      2: [[CO.x + CO.w - 14, CO.y + CO.h], [QU.x + QU.w - 14, QU.y]],
      3: [[QU.x + QU.w, cy(QU)], [P0.x, cy(P0)]],
      4: [[cx(P0), P0.y + P0.h], [cx(R0), R0.y]],
      5: [[P0.x + P0.w, cy(P0)], [S2.x, cy(S2)]],
      r: [[R0.x + R0.w, cy(R0)], [S3.x, cy(S3)]],
      6: [[CO.x + 12, CO.y + CO.h], [CO.x + 12, yg], [lx, yg], [lx, cy(R0)], [R0.x, cy(R0)]],
    };
  };
  const drawMap = (ctx, w, T) => {
    const { B, CO, MA, roles } = T, P = paths(T);
    if (roles) {
      const gw = CO.w + 16;
      C.group(ctx, T.L, 0, gw, T.bh, '조정 전용');
      C.group(ctx, T.L + gw + 8, 0, T.B[0].w - gw - 8, T.bh, '마스터 후보 3대');
    } else C.group(ctx, B[0].x, B[0].y, B[0].w, B[0].h, 'node-1');
    C.group(ctx, B[1].x, B[1].y, B[1].w, B[1].h, 'node-2');
    C.group(ctx, B[2].x, B[2].y, B[2].w, B[2].h, 'node-3');
    ['1', '2', '3', '4', '5', 'r'].forEach((k) => C.arrow(ctx, P[k], 1, U.blue, { width: 1.8 }));
    C.arrow(ctx, P[6], 1, U.purple, { width: 1.8 });
    unit(ctx, T.CL, '클라이언트', null, { size: 11 });
    unit(ctx, CO, '조정 노드', roles ? 'roles: [ ]' : null, { size: T.small ? 11 : 12 });
    if (roles) {
      const x0 = T.L + CO.w + 32, mw = (w - 8 - x0 - 12) / 3;
      ['m-1', 'm-2', 'm-3'].forEach((s, j) => unit(ctx, { x: x0 + j * (mw + 6), y: MA.y, w: mw, h: MA.h }, s, null, { size: 11 }));
    } else unit(ctx, MA, '마스터', T.small ? null : '클러스터 상태');
    cells(ctx, T.QU, 'write 큐', 2);
    unit(ctx, T.P0, 'P0', '프라이머리');
    cells(ctx, T.S2, '세그먼트', 3, SEG);
    unit(ctx, T.R0, 'R0', '레플리카');
    cells(ctx, T.S3, '세그먼트', 3, SEG);
    return P;
  };

  // A request dot walks paths 1 to 6 in order, then all numbers stay lit for a hold. cur is -1 during the hold.
  const SEGT = 1.1, MAPRUN = 6 * SEGT, MAPHOLD = 2.5;
  const walk = (ctx, P, time) => {
    const t = time % (MAPRUN + MAPHOLD);
    if (t >= MAPRUN) return -1;
    const i = Math.floor(t / SEGT), k = hwa.smooth((t - i * SEGT) / (SEGT * 0.8));
    dot(ctx, C.pathAt(P[i + 1], k).at(-1), i === 5 ? U.purple : U.blue, 5.5);
    return i;
  };
  each('overview', (root) => {
    hwa.scene(root, {
      height: 290, still: MAPRUN + 1,
      frame: (ctx, w, h, time) => {
        const T = topo(w), { CO, QU, P0, R0, S2 } = T;
        const P = drawMap(ctx, w, T), cur = walk(ctx, P, time), col = (n, c) => (cur < 0 || cur === n - 1 ? c : U.now);
        num(ctx, [(T.CW + CO.x) / 2, cy(CO) - 13], 1, col(1, U.blue));
        num(ctx, [CO.x + CO.w - 1, (CO.y + CO.h + QU.y) / 2], 2, col(2, U.blue));
        num(ctx, [QU.x + 4, QU.y + 2], 3, col(3, U.blue));
        num(ctx, [cx(P0) + 13, (P0.y + P0.h + R0.y) / 2], 4, col(4, U.blue));
        num(ctx, [S2.x + S2.w - 4, S2.y + 2], 5, col(5, U.blue));
        num(ctx, [T.lx, (T.yg + cy(R0)) / 2], 6, col(6, U.purple));
      },
    });
  });

  each('roles', (root) => {
    hwa.scene(root, {
      height: 290, still: MAPRUN + 1,
      frame: (ctx, w, h, time) => {
        const T = topo(w, true);
        walk(ctx, drawMap(ctx, w, T), time);
        lab(ctx, w, '색인', T.CO.x + T.CO.w - 20, (T.CO.y + T.CO.h + T.QU.y) / 2, { color: BLUE[1], align: 'right' });
        lab(ctx, w, '검색', T.lx - 4, (T.yg + cy(T.R0)) / 2, { color: PURPLE[1], align: 'right' });
      },
    });
  });

  // ---- Cluster layout: the index split into three shards, and each shard's three copies on three different nodes.
  const SHARD = [BLUE, ORANGE, PURPLE];
  const LAYOUT = [[['P', 1], ['R', 0], ['R', 2]], [['P', 0], ['R', 1], ['R', 2]], [['P', 2], ['R', 0], ['R', 1]]];
  each('cluster', (root) => {
    hwa.scene(root, {
      height: 222, fixed: true,
      frame: (ctx, w) => {
        C.group(ctx, 0, 0, w, 58, '상품 인덱스 120GB');
        const iw = (w - 16 - 2 * 6) / 3;
        SHARD.forEach((col, s) => tag(ctx, `샤드 ${s} 40GB`, 8 + s * (iw + 6) + iw / 2, 40, col, { w: iw, h: 22 }));
        const small = w < 480, ng = small ? 8 : 16, nw = (w - 2 * ng) / 3, top = 74, cw = Math.min(nw - 20, 96), dy = small ? 10 : 0;
        LAYOUT.forEach((copies, n) => {
          const x = n * (nw + ng);
          C.group(ctx, x, top, nw, 146, `node-${n + 1}`);
          // On a phone the node box is too narrow for the name and the tag on one line.
          if (n === 0) tag(ctx, '마스터', small ? x + nw / 2 : x + nw - 30, small ? top + 36 : top + 16, ['#f1f3f5', U.strong, U.grid], { w: 50, h: 18 });
          copies.forEach(([k, s], j) => {
            const col = SHARD[s];
            tag(ctx, `${k}${s}`, x + nw / 2, top + 50 + dy + j * 32, k === 'P' ? col : ['#fff', col[1], col[2]], { w: cw, dash: k === 'R' ? [3, 3] : null, h: 24 });
          });
        });
      },
    });
  });

  // ---- Sequence diagrams: participants as columns, messages top to bottom with their real text.
  // items: ['msg', from, to, text, color, dashed] ['act', col, text] ['note', col, text, tone] ['down', col, text].
  // steps: one list per <figure data-scene>; the figure shows steps up to its own, earlier ones in grey.
  const ROW = { msg: 32, act: 26, note: 26, down: 26 };
  const ARROW = { blue: [U.blue, BLUE[1]], purple: [U.purple, PURPLE[1]], orange: [U.orange, ORANGE[1]] };
  const seq = (id, cols, steps) => each(id, (root) => {
    const k = scene(root, steps.length), rows = [];
    const hh = cols.some((c) => c[1]) ? 42 : 30;
    let y = hh + 12;
    steps.slice(0, k + 1).forEach((s, si) => s.forEach((it) => { rows.push({ it, y, old: si < k }); y += ROW[it[0]]; }));
    const height = y + 8, STEP = 0.9, fresh = rows.filter((r) => !r.old);
    fresh.forEach((r, j) => { r.j = j; });
    hwa.scene(root, {
      height, still: fresh.length * STEP + 1,
      frame: (ctx, w, h, time) => {
        // This figure's own rows appear one by one; earlier steps' grey rows stay shown.
        const S = hwa.steps(time, fresh.length, STEP, 2.5), kOf = (r) => (r.old ? 1 : S.k(r.j));
        const small = w < 480, n = cols.length, X = (c) => (w / n) * (c + 0.5), bw = Math.min(w / n - (n > 5 ? 2 : 6), 140);
        const downAt = {};
        rows.forEach((r) => { if (r.it[0] === 'down' && kOf(r) > 0) downAt[r.it[1]] = r.y + 4; });
        cols.forEach(([name, sub], c) => {
          const end = downAt[c] ?? height - 4;
          C.line(ctx, [[X(c), hh], [X(c), end]], LINE, 1);
          if (downAt[c] !== undefined) { ctx.save(); ctx.setLineDash([3, 3]); C.line(ctx, [[X(c), end + 20], [X(c), height - 4]], RED[2], 1); ctx.restore(); }
          C.box(ctx, X(c) - bw / 2, 0, bw, hh, { r: 7 });
          C.text(ctx, name, X(c), sub ? 14 : hh / 2, { size: small ? 11 : 12, weight: 700, color: U.strong, align: 'center', base: 'middle' });
          if (sub) C.text(ctx, sub, X(c), 30, { size: 11, color: U.muted, align: 'center', base: 'middle' });
        });
        rows.forEach((r) => {
          const { it, y: ry, old } = r, kr = kOf(r);
          if (kr <= 0) return;
          ctx.globalAlpha = Math.min(1, kr * 2);
          const [kind] = it, mute = '#868e96', size = old ? 11 : small ? 11 : 12, weight = old ? 600 : 700;
          if (kind === 'msg') {
            const [, a, b, text, color = 'blue', dash] = it, [lc, tc] = old ? ['#ced4da', mute] : ARROW[color];
            const x0 = X(a) + (b > a ? 6 : -6), x1 = X(b) + (b > a ? -6 : 6);
            C.arrow(ctx, [[x0, ry + 23], [x1, ry + 23]], kr, lc, { width: old ? 1.2 : 1.8, dash: dash ? [4, 3] : null });
            lab(ctx, w, text, (x0 + x1) / 2, ry + 11, { size, weight, color: tc });
          } else if (kind === 'act') {
            const [, c, text] = it, x = X(c), right = x + 12 + tw(ctx, text, size, weight) < w;
            ctx.beginPath(); ctx.roundRect(x - 6, ry + 4, 12, 18, 3);
            ctx.fillStyle = old ? U.cell : BLUE[0]; ctx.fill(); ctx.strokeStyle = old ? LINE : BLUE[2]; ctx.lineWidth = 1; ctx.stroke();
            lab(ctx, w, text, right ? x + 12 : x - 12, ry + 13, { size, weight, color: old ? mute : BLUE[1], align: right ? 'left' : 'right' });
          } else if (kind === 'note') {
            const [, c, text, tone = 'key'] = it;
            lab(ctx, w, text, X(c), ry + 13, { size: old ? 11 : small ? 12 : 13, weight: old ? 600 : 700, color: old ? mute : NOTE[tone] });
          } else if (kind === 'down') {
            const [, c, text] = it, x = X(c), b = { x: x - 8, y: ry + 4, w: 16, h: 20 };
            ctx.beginPath(); ctx.roundRect(b.x, b.y, b.w, b.h, 3);
            ctx.fillStyle = RED[0]; ctx.fill(); ctx.fillStyle = C.hatch(ctx, '#fca5a5'); ctx.fill();
            ctx.strokeStyle = RED[1]; ctx.lineWidth = 1; ctx.stroke();
            lab(ctx, w, text, x + 13, ry + 14, { size: 12, color: NOTE.bad, align: 'left' });
          }
          ctx.globalAlpha = 1;
        });
      },
    });
  });

  seq('coord', [['클라이언트'], ['node-1', '조정 노드'], ['node-2', 'P0 보유']], [[
    ['msg', 0, 1, 'POST _bulk 문서 6건'],
    ['act', 1, 'hash(_id) % 3'],
    ['msg', 1, 2, '샤드 0 문서 2건'],
    ['note', 1.5, '샤드 1, 2: 4건', 'mute'],
    ['msg', 2, 1, '샤드 0 완료', 'purple', true],
    ['msg', 1, 0, 'bulk 응답', 'purple', true],
  ]]);

  seq('write', [['클라이언트'], ['조정 노드'], ['P0', 'node-1'], ['R0', 'node-2'], ['R0', 'node-3']], [[
    ['msg', 0, 1, 'PUT 문서'], ['act', 1, 'hash % 3 = 0'], ['msg', 1, 2, '샤드 0 쓰기'],
    ['act', 2, '색인, 순번 101'],
    ['msg', 2, 3, '작업 101'], ['msg', 2, 4, '작업 101'],
    ['msg', 3, 2, 'LCP 101', 'purple', true], ['msg', 4, 2, 'LCP 101', 'purple', true],
    ['act', 2, 'GCP 101'], ['msg', 2, 1, '완료', 'purple', true], ['msg', 1, 0, '쓰기 성공', 'purple', true],
  ]]);

  seq('copies-fail', [['마스터'], ['node-1', 'P0'], ['node-2', 'P1'], ['node-3', 'R0']], [[
    ['down', 1, '꺼짐'],
    ['act', 0, 'in-sync: node-1 제외'],
    ['msg', 0, 3, 'R0를 P0로 승격'],
    ['msg', 0, 2, 'R0 새로 만들기'],
    ['msg', 3, 2, '세그먼트 복사'],
  ]]);

  // Replica move: the new copy takes files from P0, replays the writes that came in meanwhile, then takes over.
  seq('scaleout', [['조정 노드'], ['마스터'], ['node-2', 'P0'], ['node-3', 'R0'], ['node-4', '새 노드']], [[
    ['msg', 4, 1, '클러스터 합류'], ['act', 1, '균형 재계산'], ['msg', 1, 4, 'R0 → node-4'],
    ['msg', 2, 4, '세그먼트 파일 40MB/s', 'orange'], ['msg', 0, 2, '작업 101~103'], ['msg', 0, 3, '샤드 0 검색'],
    ['msg', 2, 4, '101~103 재생', 'orange'], ['msg', 4, 1, '복구 끝'], ['act', 1, 'in-sync: node-4 추가'],
    ['msg', 1, 0, 'R0 = node-4'], ['msg', 0, 4, '샤드 0 검색'], ['down', 3, '삭제'],
  ]]);

  // ---- Routing: twelve documents by hash(_id) in 3, 4 and 6 primaries.
  each('routing', (root) => {
    const i = scene(root, 3), n = [3, 4, 6][i], order = [[0, 1, 2], [0, 1, 2, 3], [0, 3, 1, 4, 2, 5]][i];
    const HASH = [24, 13, 38, 51, 16, 29, 42, 7, 20, 33, 46, 59], STEP = 0.4;
    hwa.scene(root, {
      height: i === 2 ? 184 : 160, still: 12 * STEP + 1,
      frame: (ctx, w, h, time) => {
        // Documents land in their shards one by one; the moved count grows with them.
        const S = hwa.steps(time, 12, STEP, 2.5);
        let moved = 0;
        C.pill(ctx, 0, 0, `shard = hash(_id) % ${n}`);
        C.text(ctx, i === 2 ? 'split 3 → 6' : `프라이머리 ${n}개`, w, 11.5, { size: 11, weight: 700, color: U.strong, align: 'right', base: 'middle' });
        const gap = 6, bw = (w - (n - 1) * gap) / n, by = i === 2 ? 58 : 32, bh = 90, dw = 30;
        const per = Math.max(1, Math.floor((bw - 8) / (dw + 4))), bx = (s) => order.indexOf(s) * (bw + gap);
        if (i === 2) [0, 1, 2].forEach((p) => {
          const x0 = bx(p), x1 = bx(p + 3) + bw;
          C.line(ctx, [[x0 + 4, by - 6], [x0 + 4, by - 12], [x1 - 4, by - 12], [x1 - 4, by - 6]], U.muted, 1);
          C.text(ctx, `원래 샤드 ${p}`, (x0 + x1) / 2, by - 22, { size: 11, weight: 600, color: U.text, align: 'center', base: 'middle' });
        });
        order.forEach((s) => {
          C.box(ctx, bx(s), by, bw, bh, { fill: U.plot, r: 7 });
          C.text(ctx, `샤드 ${s}`, bx(s) + 8, by + 15, { size: 11, weight: 700, color: U.strong, base: 'middle' });
        });
        const fill = {};
        HASH.forEach((hv, j) => {
          const s = hv % n, slot = (fill[s] = (fill[s] || 0) + 1) - 1, move = i === 1 && hv % 3 !== s, k = S.k(j);
          if (k <= 0) return;
          if (move) moved++;
          const x = bx(s) + 6 + (slot % per) * (dw + 4) + dw / 2, y = by + 40 + Math.floor(slot / per) * 26 - (1 - k) * 14;
          ctx.globalAlpha = k;
          tag(ctx, String(hv), x, y, move ? ORANGE : BLUE, { w: dw, dash: move ? [3, 2] : null });
          ctx.globalAlpha = 1;
        });
        if (i) lab(ctx, w, `이동 ${moved}/12`, w, by + bh + 22, { size: 12, color: i === 1 ? NOTE.bad : U.strong, align: 'right' });
      },
    });
  });

  // ---- Write queue: 4 threads, 0.5 s per request, 60 bulk items at 16/s and one API write at 3 s.
  const simQueue = (Q, backoff) => {
    const N = 60, TH = 4, SV = 0.5, GAP = 1 / 16, DT = 0.02, API = 3;
    let t = 0, sent = 0, next = 0, k = 0, retry = false, done = 0, rej = 0, seed = 7, apiNext = API, apiK = 0, apiIn = false, apiStart = null, fin = null;
    const q = [], th = [], frames = [], sends = [], rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    while (t < 12) {
      for (let j = th.length - 1; j >= 0; j--) if (t >= th[j].end - 1e-9) { th.splice(j, 1); done++; }
      while (th.length < TH && q.length) { const x = q.shift(); if (x) apiStart = t; th.push({ start: t, end: t + SV, api: x }); }
      if (!apiIn && t >= apiNext - 1e-9) {
        const ok = q.length < Q;
        sends.push({ at: t, ok, api: true });
        if (ok) { q.push(true); apiIn = true; } else { rej++; apiNext = t + 0.2 * 2 ** apiK++; }
      }
      if (t >= next - 1e-9 && (sent < N || retry)) {
        const ok = q.length < Q;
        sends.push({ at: t, ok });
        if (ok) { q.push(false); if (retry) retry = false; else sent++; k = 0; next = t + GAP; } else {
          rej++;
          if (!retry) { sent++; retry = true; }
          next = t + (backoff ? 0.4 * 2 ** k * (0.75 + 0.5 * rnd()) : GAP);
          k++;
        }
      }
      if (fin === null && done >= N + 1) fin = t;
      frames.push({ q: q.slice(), th: th.map((x) => ({ ...x })), done, rej, left: N - sent + (retry ? 1 : 0), wait: retry && next - t > GAP + 1e-9 });
      t += DT;
    }
    return { DT, frames, sends, fin, apiWait: apiStart - API, maxQ: Math.max(...frames.map((x) => x.q.length)) };
  };

  each('queue', (root) => {
    const m = scene(root, 2), QS = [40, 6][m], sim = simQueue(QS, m === 1), SEC = sim.fin + 1.1, HOLD = 2.5, PEAK = 3 + sim.apiWait + 0.05;
    hwa.scene(root, {
      height: 250, still: PEAK,
      frame: (ctx, w, h, time, say) => {
        const run = Math.min(time % (SEC + HOLD), SEC), small = w < 480;
        const fr = sim.frames[Math.min(sim.frames.length - 1, Math.floor(run / sim.DT))];
        const cw = small ? 58 : 80, gx = cw + 20, gw = w - gx, qx = gx + 10, qw = gw - 20, cellW = (qw - 19 * 2) / 20;
        const { q, th, done } = fr, ended = run >= sim.fin;
        C.pill(ctx, 0, 0, m ? 'queue_size 6 + 백오프' : 'queue_size 40');
        C.text(ctx, `큐 ${q.length}건  429 ${fr.rej}번`, w, 11.5, { size: 11, weight: 700, color: q.length > 12 ? ORANGE[1] : U.strong, align: 'right', base: 'middle' });
        const bulk = { x: 0, y: 64, w: cw, h: 56 }, api = { x: 0, y: 166, w: cw, h: 48 };
        unit(ctx, bulk, 'bulk', fr.wait ? '백오프' : `남은 ${fr.left}건`, { col: fr.wait ? ORANGE : WHITE });
        unit(ctx, api, 'API', '쓰기 1건', { col: PURPLE });
        C.group(ctx, gx, 32, gw, 172, 'data 노드', 48);
        C.text(ctx, 'write 큐', qx, 64, { size: 11, weight: 600, color: U.text, base: 'middle' });
        for (let c = 0; c < 40; c++) {
          const x = qx + (c % 20) * (cellW + 2), y = 74 + Math.floor(c / 20) * 14, item = c < q.length ? q[c] : null;
          if (c >= QS) { C.box(ctx, x, y, cellW, 11, { fill: U.plot, stroke: '#eef0f2', r: 2 }); continue; }
          C.box(ctx, x, y, cellW, 11, { fill: item === null ? '#fff' : item ? PURPLE[2] : ORANGE[2], stroke: item === null ? U.grid : item ? PURPLE[2] : ORANGE[2], r: 2 });
        }
        if (m) { const lx = qx + 6 * (cellW + 2) - 1; C.line(ctx, [[lx, 70], [lx, 103]], U.red, 1.5); C.text(ctx, '429', lx + 4, 110, { size: 11, weight: 700, color: NOTE.bad, base: 'middle' }); }
        C.text(ctx, 'write 스레드 4개', qx, 126, { size: 11, weight: 600, color: U.text, base: 'middle' });
        const tw4 = (qw - 18) / 4;
        for (let j = 0; j < 4; j++) {
          const x = qx + j * (tw4 + 6), job = th[j];
          C.box(ctx, x, 134, tw4, 26, { r: 5 });
          if (!job) continue;
          ctx.fillStyle = job.api ? PURPLE[0] : BLUE[0];
          ctx.fillRect(x + 1, 135, (tw4 - 2) * Math.min(1, (run - job.start) / 0.5), 24);
          C.text(ctx, job.api ? 'API' : 'bulk', x + tw4 / 2, 147.5, { size: 11, weight: 700, color: job.api ? PURPLE[1] : BLUE[1], align: 'center', base: 'middle' });
        }
        C.text(ctx, `처리 ${Math.min(done, 61)}/61건`, qx, 180, { size: 11, color: U.text, base: 'middle' });
        C.text(ctx, `${Math.min(run, sim.fin).toFixed(1)}초`, qx + qw, 180, { size: 11, weight: 700, color: U.strong, align: 'right', base: 'middle' });
        C.box(ctx, qx, 188, qw, 10, { fill: U.cell, stroke: U.cell, r: 3 });
        if (done) C.box(ctx, qx, 188, qw * Math.min(1, done / 61), 10, { fill: '#94a3b8', stroke: '#94a3b8', r: 3 });
        sim.sends.forEach((s) => {
          const from = s.api ? [cw, cy(api)] : [cw, cy(bulk)], to = [qx - 2, 80], d = run - s.at;
          if (d >= 0 && d < 0.35) dot(ctx, mix(from, to, d / 0.35), s.api ? U.purple : U.blue, 3.5);
          else if (!s.ok && d >= 0.35 && d < 0.8) tag(ctx, '429', ...mix(to, from, (d - 0.35) / 0.45), RED, { h: 18 });
        });
        if (run > 3 + sim.apiWait) lab(ctx, w, `대기 ${sim.apiWait.toFixed(1)}초`, cx(api), api.y + api.h + 14, { size: 12, color: m ? NOTE.ok : NOTE.bad });
        C.stamp(ctx, gx + gw / 2, h - 16, `완료 ${sim.fin.toFixed(1)}초`, 'info', ended ? (run - sim.fin) / 0.4 : 0);
        say(`${m ? '429 백오프' : '큐 키우기'}. 큐 최대 ${sim.maxQ}건, ${sim.fin.toFixed(1)}초에 끝, API 쓰기 ${sim.apiWait.toFixed(1)}초 대기.`);
      },
    });
  });

  // ---- Refresh: where document 7 sits inside the shard, and whether search can see it.
  each('refresh', (root) => {
    const SEC = 6.2;
    hwa.scene(root, {
      height: 252, still: SEC + 1,
      frame: (ctx, w, h, time) => {
        // PUT writes buffer and translog, then search finds nothing; refresh moves document 7 into a new segment; search finds it.
        const t = hwa.loop(time, SEC, 2.5).t, ease = (a, b) => hwa.smooth((t - a) / (b - a));
        const put = ease(0, 0.8), ref = ease(3.0, 4.2), late = t >= 4.4, ask = late ? ease(4.6, 5.4) : ease(1.6, 2.4);
        const small = w < 480, sw = small ? 62 : 92, g = small ? 12 : 24, L = sw + g, R = w - sw - g, mw = R - L;
        const lane = R - 24, rw = lane - 14 - (L + 8);
        C.group(ctx, L, 0, mw, 132, '샤드');
        C.group(ctx, L, 150, mw, 88, '세그먼트');
        const buf = { x: L + 8, y: 26, w: rw, h: 44 }, tl = { x: L + 8, y: 78, w: rw, h: 44 };
        // Phone width stacks the name over the chip; wider rows keep them side by side.
        const dy = small ? 10 : 0;
        const doc = (b, on) => on ? tag(ctx, '문서 7', b.x + b.w - 32, cy(b) + dy, BLUE, { w: 54 }) : C.text(ctx, '비었음', b.x + b.w - 8, cy(b) + dy, { size: 11, color: U.muted, align: 'right', base: 'middle' });
        const inBuf = put >= 1 && ref <= 0, inTl = put >= 1;
        [[buf, '메모리 버퍼', null, inBuf], [tl, '트랜스로그', '디스크', inTl]].forEach(([b, name, sub, on]) => {
          C.box(ctx, b.x, b.y, b.w, b.h, { r: 7 });
          C.text(ctx, name, b.x + 8, small ? b.y + 12 : sub ? cy(b) - 7 : cy(b), { size: 12, weight: 700, color: U.strong, base: 'middle' });
          if (sub) C.text(ctx, sub, b.x + 8, small ? b.y + 32 : cy(b) + 9, { size: 11, color: U.muted, base: 'middle' });
          doc(b, on);
        });
        const nw = Math.max(48, (mw - 34) / 4), sg = (mw - 34 - nw) / 3;
        const seg = (k) => ({ x: L + 8 + k * (sg + 6), y: 176, w: k === 3 ? nw : sg, h: 52 });
        ['_0', '_1', '_2', '_3'].forEach((s, k) => {
          const b = seg(k), fresh = k === 3;
          if (fresh && ref < 1) { C.box(ctx, b.x, b.y, b.w, b.h, { dash: [3, 3], r: 6 }); return; }
          C.box(ctx, b.x, b.y, b.w, b.h, { fill: fresh ? BLUE[0] : SEG[0], stroke: fresh ? BLUE[2] : SEG[2], r: 6 });
          C.text(ctx, s, cx(b), b.y + 14, { size: 12, weight: 700, color: fresh ? BLUE[1] : U.text, align: 'center', base: 'middle' });
          if (fresh) C.text(ctx, '문서 7', cx(b), b.y + 34, { size: 11, weight: 700, color: BLUE[1], align: 'center', base: 'middle' });
        });
        const pb = { x: 0, y: 26, w: sw, h: 96 }, srch = { x: w - sw, y: 176, w: sw, h: 52 };
        unit(ctx, pb, 'PUT', '문서 7');
        [buf, tl].forEach((b) => {
          C.arrow(ctx, [[sw, cy(b)], [b.x, cy(b)]], 1, LINE, { width: 1.6 });
          C.arrow(ctx, [[sw, cy(b)], [b.x, cy(b)]], put, U.blue, { width: 1.6 });
        });
        if (t > 1.1) tag(ctx, '응답', cx(pb), pb.y + pb.h + 16, PURPLE);
        const rp = [[buf.x + buf.w, cy(buf)], [lane, cy(buf)], [lane, seg(3).y]];
        C.arrow(ctx, rp, 1, LINE, { width: 1.2, dash: [4, 3] });
        C.arrow(ctx, rp, ref, U.blue, { width: 2 });
        if (ref > 0 && ref < 1) dot(ctx, C.pathAt(rp, ref).at(-1), U.blue, 5.5);
        lab(ctx, w, 'refresh 1s', lane - 6, 141, { color: ref > 0 && ref < 1 ? BLUE[1] : U.muted, align: 'right' });
        unit(ctx, srch, '검색', '문서 7');
        const sp = [[srch.x, cy(srch)], [R, cy(srch)]];
        C.arrow(ctx, sp, 1, LINE, { width: 1.2 });
        C.arrow(ctx, sp, ask, U.purple, { width: 1.8 });
        if (ask >= 1 && (late || ref <= 0)) lab(ctx, w, late ? '결과 1건' : '결과 0건', cx(srch), srch.y + srch.h + 14, { size: 12, color: late ? NOTE.ok : NOTE.bad });
      },
    });
  });

  // ---- Adaptive replica selection: six searches for shard 0 split by search queue length.
  each('copies', (root) => {
    // Six searches leave one by one: one to node-1 (long queue), five to node-3.
    const TO = [1, 1, 0, 1, 1, 1], STEP = 0.8, RUN = TO.length * STEP;
    hwa.scene(root, {
      height: 204, still: RUN + 1,
      frame: (ctx, w, h, time) => {
        const small = w < 480, cw = small ? 66 : 96, gx = cw + (small ? 60 : 130), nw = w - gx;
        const co = { x: 0, y: 76, w: cw, h: 52 }, t = time % (RUN + 2.5), cur = t < RUN ? Math.floor(t / STEP) : TO.length;
        const N = [{ y: 0, name: 'node-1', c: 'P0', q: 5, n: 1 }, { y: 112, name: 'node-3', c: 'R0', q: 1, n: 5 }];
        N.forEach((d, j) => {
          const b = { x: gx, y: d.y, w: nw, h: 92 }, route = [[cw, cy(co) + (d.y ? 8 : -8)], [gx - 30, cy(co) + (d.y ? 8 : -8)], [gx - 30, cy(b)], [gx, cy(b)]];
          const got = TO.slice(0, cur).filter((x) => x === j).length;
          C.arrow(ctx, route, 1, U.blue, { width: d.n > 1 ? 4 : 1.4 });
          if (TO[cur] === j) dot(ctx, C.pathAt(route, hwa.smooth((t - cur * STEP) / (STEP * 0.8))).at(-1), BLUE[1], 5.5);
          lab(ctx, w, `검색 ${got}건`, gx - 34, cy(b) + (d.y ? 14 : -14), { size: 12, color: BLUE[1], align: 'right' });
          C.box(ctx, b.x, b.y, b.w, b.h, { r: 8 });
          C.text(ctx, d.name, b.x + 10, b.y + 16, { size: 12, weight: 700, color: U.strong, base: 'middle' });
          tag(ctx, d.c, b.x + 30 + tw(ctx, d.name, 12, 700), b.y + 16, d.c === 'P0' ? BLUE : ['#fff', BLUE[1], BLUE[2]], { w: 32 });
          C.text(ctx, 'search 큐', b.x + 10, b.y + 44, { size: 11, color: U.text, base: 'middle' });
          C.text(ctx, `${d.q}건`, b.x + b.w - 10, b.y + 44, { size: 11, weight: 700, color: d.q > 2 ? ORANGE[1] : U.text, align: 'right', base: 'middle' });
          const qw = (b.w - 20 - 5 * 3) / 6;
          for (let k = 0; k < 6; k++) C.box(ctx, b.x + 10 + k * (qw + 3), b.y + 58, qw, 20, { fill: k < d.q ? ORANGE[2] : '#fff', stroke: k < d.q ? ORANGE[2] : U.grid, r: 3 });
        });
        unit(ctx, co, '조정 노드', '샤드 0 검색',  { size: small ? 11 : 12 });
      },
    });
  });

  // ---- Master heap and leader checks over 50 s of heavy aggregation.
  each('master', (root) => {
    const ded = scene(root, 2) === 1, DRAW = 5;
    hwa.scene(root, {
      height: 218, still: DRAW + 1,
      frame: (ctx, w, h, time) => {
        // The 50 s plot draws from left to right in DRAW seconds; sr is the second reached.
        const sr = 50 * Math.min(1, hwa.loop(time, DRAW, 2.5).k);
        const small = w < 480, x0 = small ? 34 : 40, x1 = w - 4, X = (s) => x0 + (x1 - x0) * s / 50;
        const py = 46, ph = 96, Y = (v) => py + ph - ph * v / 100;
        C.pill(ctx, 0, 0, ded ? '전용 마스터 3대 + data 노드 3대' : '역할 겸용 node 3대');
        ctx.fillStyle = U.plot; ctx.fillRect(x0, py, x1 - x0, ph);
        [0, 50, 100].forEach((v) => {
          C.line(ctx, [[x0, Y(v)], [x1, Y(v)]], U.grid, 1);
          C.text(ctx, `${v}%`, x0 - 4, Y(v), { size: 11, align: 'right', base: 'middle' });
        });
        C.text(ctx, '힙 사용률', x0, py - 10, { size: 11, weight: 600, color: U.text, base: 'middle' });
        const curve = (top) => [...Array(Math.floor(sr) + 1).keys(), sr].map((s) => [X(s), Y(38 + (top - 38) * hwa.smooth(s / 10))]);
        const lines = ded ? [[82, U.purple, 'data 노드 82%'], [38, U.blue, '선출 마스터 38%']] : [[96, U.blue, '선출 마스터 + data 96%']];
        lines.forEach(([top, col, s]) => {
          C.line(ctx, curve(top), col, 2);
          if (sr >= (ded ? 49 : 41)) lab(ctx, w, s, ded ? x1 - 4 : X(41), Y(top) + (top > 90 ? 12 : -10), { color: top > 90 ? NOTE.bad : col, align: 'right' });
        });
        const cy0 = 172, chH = 22;
        C.text(ctx, 'leader check', x0, cy0 - 10, { size: 11, weight: 600, color: U.text, base: 'middle' });
        const okUntil = ded ? 50 : 12;
        for (let s = 0; s < Math.min(okUntil, sr); s++) C.line(ctx, [[X(s + 0.5), cy0 + 4], [X(s + 0.5), cy0 + chH - 4]], '#adb5bd', 1.5);
        if (!ded) {
          [12, 22, 32].forEach((s, j) => {
            if (sr <= s) return;
            const b = { x: X(s) + 1, y: cy0, w: X(Math.min(sr, s + 10)) - X(s) - 2, h: chH };
            ctx.beginPath(); ctx.roundRect(b.x, b.y, Math.max(1, b.w), b.h, 4); ctx.fillStyle = RED[0]; ctx.fill(); ctx.strokeStyle = RED[2]; ctx.stroke();
            if (sr >= s + 10) C.text(ctx, `실패 ${j + 1}`, cx(b), cy(b) + 0.5, { size: 11, weight: 700, color: NOTE.bad, align: 'center', base: 'middle' });
          });
          if (sr >= 12) {
            C.event(ctx, X(12), py, cy0 + chH, '', NOTE.bad);
            lab(ctx, w, 'GC 멈춤', X(12) + 4, py - 10, { color: NOTE.bad, align: 'left' });
          }
          if (sr >= 42) {
            C.event(ctx, X(42), py, cy0 + chH, '', NOTE.bad);
            lab(ctx, w, '재선출', X(42), py - 10, { color: NOTE.bad });
          }
        }
        [0, 10, 20, 30, 40, 50].forEach((s) => C.text(ctx, s ? `${s}초` : '0', X(s), cy0 + chH + 14, { size: 11, align: s === 50 ? 'right' : 'center', base: 'middle' }));
      },
    });
  });

  // ---- refresh_interval 1s against 30s over the same 30 seconds of writes.
  each('interval', (root) => {
    const m = scene(root, 2), DRAW = 6;
    hwa.scene(root, {
      height: 160, still: DRAW + 1,
      frame: (ctx, w, h, time) => {
        // 30 s of writes play in DRAW seconds: segments appear at each refresh, the search lag grows until one.
        const sec = 30 * hwa.loop(time, DRAW, 2.5).k, made = m ? (sec >= 30 ? 1 : 0) : Math.floor(sec), lag = m ? sec : Math.min(1, sec);
        C.pill(ctx, 0, 0, `refresh_interval: ${m ? '30s' : '1s'}`);
        C.text(ctx, `${Math.floor(sec)}초`, w, 11.5, { size: 11, weight: 700, color: U.strong, align: 'right', base: 'middle' });
        C.text(ctx, '30초 동안 세그먼트', 0, 40, { size: 11, weight: 600, color: U.text, base: 'middle' });
        C.text(ctx, `${made}개`, w, 40, { size: 13, weight: 700, color: m ? U.strong : NOTE.warn, align: 'right', base: 'middle' });
        const cwid = (w - 14 * 4) / 15;
        for (let k = 0; k < 30; k++) {
          const on = k < made;
          C.box(ctx, (k % 15) * (cwid + 4), 52 + Math.floor(k / 15) * 20, cwid, 16, { fill: on ? SEG[2] : '#fff', stroke: on ? '#94a3b8' : U.grid, dash: on ? null : [2, 2], r: 3 });
        }
        C.text(ctx, '검색 지연 최대', 0, 110, { size: 11, weight: 600, color: U.text, base: 'middle' });
        C.text(ctx, `${Math.floor(lag)}초`, w, 110, { size: 13, weight: 700, color: m ? NOTE.warn : U.strong, align: 'right', base: 'middle' });
        C.box(ctx, 0, 122, w, 16, { fill: U.cell, stroke: U.cell, r: 4 });
        if (lag > 0) C.box(ctx, 0, 122, Math.max(8, w * lag / 30), 16, { fill: m ? '#ffc078' : BLUE[2], stroke: m ? '#ffc078' : BLUE[2], r: 4 });
        C.text(ctx, '0초', 0, 150, { size: 11, base: 'middle' });
        C.text(ctx, '30초', w, 150, { size: 11, align: 'right', base: 'middle' });
      },
    });
  });
})();
