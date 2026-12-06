// K8S pod replacement post: probes, rolling update, termination, drain with PDB, and spreading.
(() => {
  const U = hwa.ui, C = hwa.cv, TAU = Math.PI * 2;
  const RED = '#c92a2a', GREEN = '#2b8a3e', ORANGE = '#b45309', PURPLE = '#6d28d9', BLUE = '#1d4ed8';
  const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
  const tw = (ctx, s, size, weight = 400) => { ctx.font = U.font(size, weight); return ctx.measureText(s).width; };
  // data-scene="k" on a figure picks variant k - 1 of that figure id.
  const each = (id, fn) => document.querySelectorAll(`[data-figure="k8s-best-practices-${id}"]`).forEach((root) => fn(root, Number(root.dataset.scene || 1) - 1));
  // Chip colours as [background, text, border].
  const T = {
    blue: ['#dbeafe', BLUE, '#93c5fd'], orange: ['#fef3c7', ORANGE, '#fcd34d'], red: ['#fee2e2', RED, '#fca5a5'],
    gray: [U.cell, U.text, '#ced4da'], white: ['#fff', U.text, '#cbd5e1'],
  };
  const tag = (ctx, s, x, cy, col, { size = 11, align = 'center', h = 18 } = {}) => {
    const cw = tw(ctx, s, size, 600) + 12, x0 = align === 'right' ? x - cw : align === 'left' ? x : x - cw / 2;
    ctx.beginPath();
    ctx.roundRect(x0 + 0.5, cy - h / 2 + 0.5, cw - 1, h - 1, 5);
    ctx.fillStyle = col[0];
    ctx.fill();
    ctx.strokeStyle = col[2];
    ctx.lineWidth = 1;
    ctx.stroke();
    C.text(ctx, s, x0 + cw / 2, cy + 0.5, { size, weight: 600, color: col[1], align: 'center', base: 'middle' });
    return cw;
  };
  const user = (ctx, x, y, w, h) => {
    C.box(ctx, x, y, w, h, { fill: '#fff', r: 8 });
    const cx = x + w / 2, cy = y + h / 2;
    ctx.fillStyle = '#94a3b8';
    ctx.beginPath(); ctx.arc(cx, cy - 6, 5, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.ellipse(cx, cy + 8, 8.5, 6, 0, Math.PI, 0); ctx.fill();
  };
  const strike = (ctx, x0, x1, y) => C.line(ctx, [[x0, y], [x1, y]], '#868e96', 1.4);
  // Pod card: bold name on the left, a state chip on the right, an optional sub line under the name.
  const pod = (ctx, b, name, state, col, { sub, fill = '#fff', stroke = U.grid, dash, dim = false } = {}) => {
    C.box(ctx, b.x, b.y, b.w, b.h, { fill, stroke, dash, r: 7 });
    const cy = b.y + b.h / 2;
    C.text(ctx, name, b.x + 8, sub ? cy - 7 : cy + 0.5, { size: 12, weight: 700, color: dim ? U.muted : U.strong, base: 'middle' });
    if (sub) C.text(ctx, sub, b.x + 8, cy + 9, { size: 11, color: U.text, base: 'middle' });
    if (state) tag(ctx, state, b.x + b.w - 6, sub ? cy - 6 : cy, col, { align: 'right' });
  };
  const card = (ctx, b, opt) => {
    C.card(ctx, { ...b, t: '', s: null }, opt);
    const x = b.x + b.w / 2, y = b.y + b.h / 2;
    C.text(ctx, b.t, x, b.s ? y - 7 : y, { size: b.size || 12, weight: 700, color: U.strong, align: 'center', base: 'middle' });
    if (b.s) C.text(ctx, b.s, x, y + 9, { size: 11, color: U.text, align: 'center', base: 'middle' });
  };
  // Bold note on a white pad so lines under it do not cut the text. '\n' breaks lines.
  const note = (ctx, s, x, y, color, align = 'center', size = 12.5) => s.split('\n').forEach((line, i) => {
    const lw = tw(ctx, line, size, 700), ly = y + i * (size + 5), lx = align === 'center' ? x - lw / 2 : align === 'right' ? x - lw : x;
    ctx.fillStyle = 'rgba(255,255,255,0.94)';
    ctx.fillRect(lx - 3, ly - size / 2 - 3, lw + 6, size + 6);
    C.text(ctx, line, lx, ly + 0.5, { size, weight: 700, color, base: 'middle' });
  });

  const alpha = (ctx, a, fn) => { if (a <= 0) return; ctx.save(); ctx.globalAlpha = Math.min(1, a); fn(); ctx.restore(); };

  // Sequence diagram played top to bottom: a dashed time cursor sweeps down and each item appears as it is reached.
  // items: ['act', col, y0, y1, colour], ['tag', col, y, text, colour], ['msg', from, to, y, text, colour, dashed],
  // ['time', y, text], ['gap', y0, y1, text] (bracket in the left margin); col may sit between columns (1.5).
  const SWEEP = 40, HOLD = 2.6;
  const yOf = (it) => (it[0] === 'msg' ? it[3] : it[0] === 'time' || it[0] === 'gap' ? it[1] : it[2]);
  const seq = (root, { cols, height, items, L = 0 }) => {
    const y0 = Math.min(...items.map(yOf)) - 14, y1 = Math.max(...items.map((it) => (it[0] === 'act' ? it[3] : it[0] === 'gap' ? it[2] : yOf(it)))) + 24;
    const dur = (y1 - y0) / SWEEP;
    hwa.scene(root, {
      height, still: dur,
      frame: (ctx, w, h, time) => {
        const at = y0 + Math.min(time % (dur + HOLD), dur) * SWEEP, on = (y) => hwa.smooth((at - y) / 22);
        const small = w < 480, n = cols.length, cw = (w - L) / n, X = (c) => L + cw * (c + 0.5), hh = 40;
        const of = (k) => items.filter((it) => it[0] === k).map((it) => it.slice(1));
        cols.forEach((col, c) => {
          const [t, s] = [].concat(col), bw = Math.min(cw - 8, 170);
          C.line(ctx, [[X(c), hh], [X(c), height - 4]], '#cbd5e1', 1);
          card(ctx, { x: X(c) - bw / 2, y: 0, w: bw, h: hh, t, s, size: small ? 11.5 : 12.5 });
        });
        if (at < y1 - 1) C.dashed(ctx, 0, at, w, at, '#dee2e6');
        of('act').forEach(([c, a, b, col = T.orange]) => {
          const e = Math.min(b, at);
          if (e <= a) return;
          ctx.beginPath(); ctx.roundRect(X(c) - 6, a, 12, e - a, 3); ctx.fillStyle = col[0]; ctx.fill();
          ctx.strokeStyle = col[2]; ctx.lineWidth = 1; ctx.stroke();
        });
        of('gap').forEach(([a, b, s]) => alpha(ctx, on(b), () => {
          C.line(ctx, [[10, a], [4, a], [4, b], [10, b]], ORANGE, 1.6);
          C.text(ctx, s, 8, (a + b) / 2, { size: 11, weight: 700, color: ORANGE, base: 'middle' });
        }));
        of('time').forEach(([y, s]) => alpha(ctx, on(y), () => C.text(ctx, s, 0, y, { size: 11, weight: 600, color: U.text, base: 'middle' })));
        of('msg').forEach(([a, b, y, s, col = BLUE, dash]) => {
          const x0 = X(a) + (b > a ? 7 : -7), x1 = X(b) + (b > a ? -7 : 7), size = small ? 11 : 12, lw = tw(ctx, s, size, 700), mx = (x0 + x1) / 2, k = on(y);
          C.arrow(ctx, [[x0, y], [x1, y]], k, col, { width: 1.8, dash: dash ? [4, 3] : null });
          alpha(ctx, k, () => {
            ctx.fillStyle = '#fff';
            ctx.fillRect(mx - lw / 2 - 2, y - 6 - size, lw + 4, size + 2);
            C.text(ctx, s, mx, y - 6, { size, weight: 700, color: col, align: 'center' });
          });
        });
        of('tag').forEach(([c, y, s, col = T.orange]) => alpha(ctx, on(y), () => tag(ctx, s, X(c), y, col)));
      },
    });
  };

  // Time series drawn left to right: panels share one x axis, state rows sit under them, events cut across both.
  // panels { title, h, max, ticks, refs, lines }, rows { name, segs [a, b, text, style] }, notes [x, panel, v, text, colour, align].
  const SEG = { plain: T.white, wait: T.orange, off: T.gray, bad: ['#fff5f5', RED, '#fca5a5'] };
  const TS_SEC = 6;
  const ts = (root, { xmin = 0, xmax, panels, rows = [], events = [], bands = [], notes = [], xticks = [] }) => {
    const TOP = events.length ? 40 : 8, GAP = 10, RH = 26;
    const height = TOP + panels.reduce((a, p) => a + p.h + GAP, 0) + rows.length * (RH + 4) + 22;
    hwa.scene(root, {
      height, still: TS_SEC,
      frame: (ctx, w, h, time) => {
        const now = xmin + (xmax - xmin) * Math.min(time % (TS_SEC + HOLD), TS_SEC) / TS_SEC;
        const small = w < 480, x0 = small ? 60 : 72, x1 = w - 8, X = (v) => x0 + ((v - xmin) / (xmax - xmin)) * (x1 - x0);
        let y = TOP;
        const P = panels.map((p) => { const o = { ...p, y, Y: ((y0) => (v) => y0 + p.h - 6 - (v / p.max) * (p.h - 12))(y) }; y += p.h + GAP; return o; });
        const R = rows.map((r) => { const o = { ...r, y }; y += RH + 4; return o; });
        const bottom = y - 4;
        P.forEach((p) => {
          C.box(ctx, x0, p.y, x1 - x0, p.h, { r: 4 });
          p.ticks.forEach(([v, s]) => {
            const yy = Math.round(p.Y(v)) + 0.5;
            if (v > 0) C.line(ctx, [[x0, yy], [x1, yy]], '#e9ecef', 1);
            C.text(ctx, s, x0 - 6, yy, { size: 11, color: U.text, align: 'right', base: 'middle' });
          });
        });
        R.forEach((r) => C.text(ctx, r.name, x0 - 6, r.y + RH / 2, { size: 11, weight: 700, color: U.text, align: 'right', base: 'middle' }));
        ctx.save(); ctx.beginPath(); ctx.rect(0, 0, X(now), h); ctx.clip();
        bands.forEach(([a, b]) => { ctx.fillStyle = 'rgba(250,82,82,0.14)'; ctx.fillRect(X(a), TOP, X(b) - X(a), bottom - TOP); });
        P.forEach((p) => (p.lines || []).forEach(({ pts, color = U.blue, end }) => {
          const q = pts.map(([a, v]) => [X(a), p.Y(v)]), [ex, ey] = q[q.length - 1];
          C.line(ctx, q, color, 2.4);
          if (end) [[-4, -4, 4, 4], [4, -4, -4, 4]].forEach(([a, b, c, d]) => C.line(ctx, [[ex + a, ey + b], [ex + c, ey + d]], RED, 2.4));
        }));
        R.forEach((r) => r.segs.forEach(([a, b, s, st = 'plain']) => {
          const col = SEG[st], bx = X(Math.max(a, xmin)), bw = X(Math.min(b, xmax)) - bx;
          ctx.beginPath(); ctx.roundRect(bx + 0.5, r.y + 0.5, bw - 1, RH - 1, 4); ctx.fillStyle = col[0]; ctx.fill();
          if (st === 'bad') { ctx.fillStyle = C.hatch(ctx, '#fca5a5'); ctx.fill(); }
          ctx.strokeStyle = col[2]; ctx.lineWidth = 1; ctx.stroke();
          const lw = tw(ctx, s || '', 11, 700);
          if (!s || lw + 10 > bw || Math.min(b, xmax) > now) return;
          ctx.fillStyle = col[0]; ctx.fillRect(bx + bw / 2 - lw / 2 - 3, r.y + 5, lw + 6, RH - 10);
          C.text(ctx, s, bx + bw / 2, r.y + RH / 2 + 0.5, { size: 11, weight: 700, color: col[1], align: 'center', base: 'middle' });
        }));
        ctx.restore();
        P.forEach((p) => {
          note(ctx, p.title, x0 + 8, p.y + 14, U.strong, 'left', 11.5);
          (p.refs || []).forEach(([v, s, col, at]) => {
            C.dashed(ctx, x0, p.Y(v), x1, p.Y(v), col);
            C.text(ctx, s, at === undefined ? x1 - 6 : X(at), p.Y(v) - 7, { size: 11, weight: 700, color: col, align: at === undefined ? 'right' : 'center' });
          });
        });
        events.filter(([a]) => now >= a).forEach(([a, s, col, row = 0]) => {
          const lw = tw(ctx, s, 11, 700), ly = row ? 29 : 11;
          C.dashed(ctx, X(a), ly + 7, X(a), bottom, col);
          C.text(ctx, s, clamp(X(a) - lw / 2, 0, w - lw), ly, { size: 11, weight: 700, color: col, base: 'middle' });
        });
        if (now < xmax) C.dashed(ctx, X(now), TOP, X(now), bottom, U.muted);
        xticks.forEach(([v, s, align = 'center']) => C.text(ctx, s, X(v), bottom + 14, { size: 11, color: U.text, align, base: 'middle' }));
        notes.filter(([a]) => now >= a).forEach(([a, pi, v, s, col, align = 'center', size]) => note(ctx, s, X(a), P[pi].Y(v), col, align, size || (small ? 12 : 13)));
      },
    });
  };

  // Rolling update with replicas 4: default 25% surge and unavailability against maxUnavailable 0. One pod per step, simplified.
  each('rolling', (root, i) => {
    const at = (k) => 0.4 + k * 1.6, D = 1.2, END = 7, K = [0, 1, 2, 3];
    const ready = (t) => K.reduce((a, k) => a + (t < at(k) + (i ? D : 0)) + (t >= at(k) + D), 0);
    const pts = [];
    for (let t = 0; t <= END + 1e-6; t += 0.01) pts.push([t, ready(t)]);
    ts(root, {
      xmax: END, xticks: [[END, '시간', 'right']], bands: i ? [] : K.map((k) => [at(k), at(k) + D]),
      panels: [{ title: '준비된 파드', h: 120, max: 5.6, ticks: [[0, '0'], [3, '3'], [4, '4'], [5, '5']], refs: [[4, 'replicas 4', U.muted]], lines: [{ pts }] }],
      rows: [
        { name: 'v2 기동', segs: K.map((k) => [at(k), at(k) + D, '기동', 'wait']) },
        { name: 'v1 종료', segs: K.map((k) => [at(k) + (i ? D : 0), at(k) + (i ? D : 0) + 0.5, '', 'off']) },
      ],
      notes: i ? [] : [[1.0, 0, 2.3, '3개', RED]],
    });
  });

  // Startup: liveness defaults (period 10s, failureThreshold 3) against a 60s start. Backoff 10s then 20s per pod-lifecycle docs.
  const APP = ['kubelet', ['앱 컨테이너', 'JVM, 기동 60초']];
  each('startup', (root, i) => seq(root, i ? {
    cols: APP, L: 44, height: 286,
    items: [
      ['act', 1, 66, 210], ['tag', 1, 84, '기동 중'],
      ['time', 66, '0초'], ['msg', 0, 1, 66, '컨테이너 시작'],
      ['time', 116, '10초'], ['msg', 0, 1, 116, 'startup 실패 1/30', ORANGE],
      ['time', 150, '50초'], ['msg', 0, 1, 150, 'startup 실패 5/30', ORANGE],
      ['time', 210, '60초'], ['msg', 0, 1, 210, 'startup 성공'],
      ['tag', 1, 232, '기동 완료', T.blue],
      ['time', 264, '70초'], ['msg', 0, 1, 264, 'liveness 성공'],
    ],
  } : {
    cols: APP, L: 44, height: 400,
    items: [
      ['act', 1, 66, 206], ['tag', 1, 84, '기동 중'], ['act', 1, 284, 352], ['tag', 1, 302, '기동 중'],
      ['time', 66, '0초'], ['msg', 0, 1, 66, '컨테이너 시작'],
      ['time', 116, '10초'], ['msg', 0, 1, 116, 'liveness 실패 1/3', RED],
      ['time', 146, '20초'], ['msg', 0, 1, 146, 'liveness 실패 2/3', RED],
      ['time', 176, '30초'], ['msg', 0, 1, 176, 'liveness 실패 3/3', RED],
      ['msg', 0, 1, 206, '컨테이너 재시작', RED], ['tag', 1, 228, '기동 30/60초', T.red],
      ['time', 284, '40초'], ['msg', 0, 1, 284, 'backoff 10초 뒤 시작'],
      ['time', 322, '70초'], ['msg', 0, 1, 322, 'liveness 실패 3/3', RED],
      ['msg', 0, 1, 352, '컨테이너 재시작', RED], ['tag', 1, 376, 'CrashLoopBackOff', T.red],
    ],
  }));

  // Readiness: new pod C joins the endpoints at Running (no probe) or once its probe passes.
  const SVC = ['클라이언트', 'Service', ['파드 A, B', '기존 파드'], ['파드 C', '새 파드']];
  each('readiness', (root, i) => seq(root, i ? {
    cols: SVC, height: 366,
    items: [
      ['act', 3, 60, 248], ['tag', 3, 78, '기동 중'], ['act', 3, 248, 348, T.blue],
      ['msg', 3, 1, 108, 'readiness 실패, 제외', ORANGE, true],
      ['msg', 0, 1, 148, 'GET /orders'], ['msg', 1, 2, 178, 'GET /orders'], ['msg', 2, 0, 208, '200 OK', BLUE, true],
      ['msg', 3, 1, 248, 'readiness 통과, Ready', PURPLE, true],
      ['msg', 0, 1, 288, 'GET /orders'], ['msg', 1, 3, 318, 'GET /orders'], ['msg', 3, 0, 348, '200 OK', BLUE, true],
    ],
  } : {
    cols: SVC, height: 330,
    items: [
      ['act', 3, 60, 318], ['tag', 3, 78, '기동 중'],
      ['msg', 3, 1, 108, '검사 없이 바로 Ready', PURPLE, true],
      ['msg', 0, 1, 148, 'GET /orders'], ['msg', 1, 2, 178, 'GET /orders'], ['msg', 2, 0, 208, '200 OK', BLUE, true],
      ['msg', 0, 1, 248, 'GET /orders'], ['msg', 1, 3, 278, 'GET /orders'], ['msg', 3, 0, 308, 'connection refused', RED],
    ],
  }));

  // Step 4: C passes readiness, EndpointSlice marks it ready, kube-proxy rewrites the node rules, then requests reach C.
  each('sync', (root) => seq(root, {
    cols: ['kubelet', ['EndpointSlice', 'API 서버'], ['kube-proxy', '노드 규칙'], '파드 C'], height: 300,
    items: [
      ['act', 2, 196, 246, T.blue],
      ['msg', 0, 3, 70, 'GET /ready'], ['msg', 3, 0, 100, '200 OK', BLUE, true],
      ['msg', 0, 1, 140, 'C Ready', PURPLE],
      ['msg', 1, 2, 180, 'ready: true', PURPLE],
      ['tag', 2, 221, 'iptables +C', T.blue],
      ['gap', 140, 246, '≥1초'],
      ['msg', 2, 3, 280, 'GET /orders'],
    ],
  }));

  // preStop: deleting pod A starts SIGTERM and endpoint removal together. Removal reaching kube-proxy at 2s is a rough value.
  each('prestop', (root, i) => ts(root, {
    xmin: -1, xmax: 7, xticks: [0, 1, 2, 3, 4, 5, 6, 7].map((v) => [v, `${v}초`]),
    bands: i ? [] : [[0.3, 2]],
    panels: [{
      title: '에러율', h: 100, max: 70, ticks: [[0, '0%'], [50, '50%']],
      lines: [{ pts: i ? [[-1, 0], [7, 0]] : [[-1, 0], [0.3, 0], [0.3, 50], [2, 50], [2, 0], [7, 0]] }],
    }],
    rows: [
      { name: '파드 A', segs: i ? [[-1, 0, '처리'], [0, 5, 'preStop 5초', 'wait'], [5, 7, '종료', 'off']] : [[-1, 0, '처리'], [0, 0.3, '', 'wait'], [0.3, 7, '종료', 'bad']] },
      { name: '노드 규칙', segs: [[-1, 2, 'A 있음'], [2, 7, 'A 빠짐', 'off']] },
    ],
    events: i ? [[0, '삭제', ORANGE, 0], [2, '규칙 제외', U.strong, 1], [5, 'SIGTERM', RED, 0]]
      : [[0, '삭제, SIGTERM', RED, 0], [2, '규칙 제외', U.strong, 1]],
    notes: i ? [] : [[2.25, 0, 50, '2초', RED, 'left']],
  }));

  // Liveness: a load spike slows every pod. Strict liveness (timeout 1s) restarts A, its requests move to B and C, and they follow.
  each('liveness', (root, i) => {
    const A = i ? [[0, 0.2], [0.6, 0.2], [0.6, 1.3], [5, 1.3], [5, 0.2], [7, 0.2]] : [[0, 0.2], [0.6, 0.2], [0.6, 1.3], [1.9, 1.3]];
    const BC = i ? [[0, 0.2], [0.6, 0.2], [0.6, 0.8], [5, 0.8], [5, 0.2], [7, 0.2]] : [[0, 0.2], [0.6, 0.2], [0.6, 0.8], [1.9, 0.8], [1.9, 1.6], [3.1, 1.6]];
    ts(root, {
      xmax: 7, xticks: [[7, '시간', 'right']], bands: i ? [] : [[1.9, 7]],
      panels: [
        { title: '응답 시간', h: 100, max: 2.1, ticks: [[0, '0'], [1, '1초']], refs: i ? [] : [[1, 'timeoutSeconds 1', RED]],
          lines: [{ pts: BC, color: U.purple, end: !i }, { pts: A, end: !i }] },
        { title: '서비스 중인 파드', h: 90, max: 4, ticks: [[0, '0'], [3, '3']],
          lines: [{ pts: i ? [[0, 3], [7, 3]] : [[0, 3], [1.9, 3], [1.9, 2], [3.05, 2], [3.05, 1], [3.2, 1], [3.2, 0], [7, 0]] }] },
      ],
      events: i ? [[0.6, '부하 3배', ORANGE, 0], [5, '부하 끝', U.strong, 0]]
        : [[0.6, '부하 3배', ORANGE, 0], [1.9, 'A 재시작', RED, 1], [3.1, 'B, C 재시작', RED, 0]],
      notes: [
        [1.25, 0, 1.55, 'A', BLUE, 'center', 11.5], [1.25, 0, 0.55, 'B, C', PURPLE, 'center', 11.5],
        ...(i ? [] : [[5.1, 1, 1.2, '0개', RED]]),
      ],
    });
  });

  // PDB: replicas 3 with A1 and A2 on the drained node. Both go at once, or one at a time under minAvailable 2. Startup 3.4s is rough.
  each('pdb', (root, i) => ts(root, {
    xmax: 8.6, xticks: [[8.6, '시간', 'right']], bands: i ? [] : [[0.3, 4]],
    panels: [{
      title: '준비된 파드', h: 120, max: 4, ticks: [[0, '0'], [1, '1'], [2, '2'], [3, '3']], refs: i ? [[2, 'minAvailable 2', GREEN, 6.2]] : [],
      lines: [{ pts: i ? [[0, 3], [0.3, 3], [0.3, 2], [4, 2], [4, 3], [4.3, 3], [4.3, 2], [8, 2], [8, 3], [8.6, 3]] : [[0, 3], [0.3, 3], [0.3, 1], [4, 1], [4, 3], [8.6, 3]] }],
    }],
    events: i ? [[0.3, 'A1 허용, A2 429', ORANGE, 0], [4, 'A1\' Ready, A2 허용', U.strong, 1], [8, 'A2\' Ready', U.strong, 0]]
      : [[0.3, 'A1, A2 함께 eviction', RED, 0], [4, 'A1\', A2\' Ready', U.strong, 1]],
    notes: i ? [] : [[2.15, 0, 1.6, '1개', RED]],
  }));

  // Spread: replicas 3 packed on node 1 against one per node. Pods land first, then node 1 stops.
  each('spread', (root, i) => {
    const PLACE = [[['A1', 'A2', 'A3'], ['B1'], ['B2']], [['A1'], ['A2', 'B1'], ['A3', 'B2']]][i], NH = 28 + 3 * 40;
    hwa.scene(root, {
      height: 30 + NH + 34, still: 4.1,
      frame: (ctx, w, h, time) => {
        const st = hwa.steps(time, 2, 1.4, 2.6), down = st.k(1) > 0.5;
        C.text(ctx, i ? 'topology spread' : '분산 규칙 없음', 0, 12, { size: 12, weight: 700, color: U.strong, base: 'middle' });
        const nw = (w - 16) / 3;
        PLACE.forEach((list, ni) => {
          const x = ni * (nw + 8), y = 30, dead = down && ni === 0;
          C.box(ctx, x, y, nw, NH, { fill: dead ? '#fff5f5' : U.plot, stroke: dead ? '#fca5a5' : U.grid, r: 10 });
          if (dead) { ctx.beginPath(); ctx.roundRect(x + 0.5, y + 0.5, nw - 1, NH - 1, 10); ctx.fillStyle = C.hatch(ctx, '#fecaca'); ctx.fill(); }
          C.text(ctx, `노드 ${ni + 1}`, x + 8, y + 15, { size: 12, weight: 700, color: dead ? RED : U.text, base: 'middle' });
          if (dead) tag(ctx, '장애', x + nw - 6, y + 15, T.red, { align: 'right' });
          [0, 1, 2].forEach((k) => {
            const b = { x: x + 6, y: y + 28 + k * 40, w: nw - 12, h: 34 }, p = list[k];
            C.box(ctx, b.x, b.y, b.w, b.h, { fill: '#fff', dash: [3, 3], stroke: '#dee2e6', r: 6 });
            if (!p) return;
            const api = p[0] === 'A', sub = api ? 'app: api' : 'app: web';
            alpha(ctx, st.k(0), () => {
              if (dead) pod(ctx, b, p, '멈춤', T.red, { sub, fill: '#fff', stroke: '#fca5a5' });
              else pod(ctx, b, p, null, null, { sub, fill: api ? '#fff' : U.cell, dim: !api });
            });
          });
        });
        const left = down ? PLACE.slice(1).flat().filter((p) => p[0] === 'A').length : 3;
        C.text(ctx, `남은 api 파드 ${left}개`, w / 2, 30 + NH + 20, { size: 13, weight: 700, color: left ? U.strong : RED, align: 'center', base: 'middle' });
      },
    });
  });

  // ---- One frame for every map: user and node rules on the left, control plane on top, two nodes with kubelet and pods.
  const cx = (b) => b.x + b.w / 2, cy = (b) => b.y + b.h / 2;
  const topo = (w) => {
    const small = w < 480, uw = small ? 30 : 60, kx = uw + (small ? 8 : 28), kw = small ? 84 : 120;
    const nx = kx + kw + (small ? 14 : 40), klw = small ? 54 : 84, kl = w - klw - 6, gap = small ? 22 : 30;
    const N = [102, 214].map((y) => ({ x: nx, y, w: w - nx, h: 100 }));
    const KP = { x: kx, y: N[0].y + 4, w: kw, h: N[1].y + N[1].h - N[0].y - 8 };
    return {
      small, N, KP, gap, chy: 89,
      KL: N.map((n) => ({ x: kl, y: n.y + 26, w: klw, h: 66 })),
      slot: (n, s) => ({ x: nx + 8, y: N[n].y + 26 + s * 36, w: kl - gap - nx - 8, h: 30 }),
      CP: { x: kx - 8, y: 0, w: w - kx + 8, h: 76 },
      ES: { x: kx, y: 26, w: kw, h: 42 }, DEP: { x: nx + 8, y: 26, w: kl - 20 - nx - 8, h: 42 }, SCH: { x: kl, y: 26, w: klw, h: 42 },
      US: { x: 0, y: KP.y + KP.h / 2 - 22, w: uw, h: 44 },
    };
  };
  // Groups go under the paths, cards over them.
  const drawGroups = (ctx, F, { names = ['노드 1', '노드 2'], dead = -1, drain = -1 } = {}) => {
    C.group(ctx, F.CP.x, F.CP.y, F.CP.w, F.CP.h, '컨트롤 플레인');
    F.N.forEach((n, i) => {
      if (i !== dead) C.group(ctx, n.x, n.y, n.w, n.h, names[i]);
      else {
        C.box(ctx, n.x, n.y, n.w, n.h, { fill: '#fff5f5', stroke: T.red[2], r: 10 });
        ctx.beginPath(); ctx.roundRect(n.x + 0.5, n.y + 0.5, n.w - 1, n.h - 1, 10); ctx.fillStyle = C.hatch(ctx, '#fecaca'); ctx.fill();
        C.text(ctx, names[i], n.x + 10, n.y + 16, { weight: 600, color: RED });
      }
      if (i === dead || i === drain) tag(ctx, i === dead ? '장애' : 'drain', n.x + 18 + tw(ctx, names[i], 11, 600), n.y + 13, i === dead ? T.red : T.orange, { align: 'left' });
    });
  };
  // rules: [node, slot, name, on]; pods: [node, slot, name, state, colour, opts].
  const drawTopo = (ctx, F, { es = ['EndpointSlice', 'API 서버'], dep = null, kp = 'kube-proxy', rules = [], pods = [] } = {}) => {
    const size = F.small ? 11.5 : 12.5;
    user(ctx, F.US.x, F.US.y, F.US.w, F.US.h);
    card(ctx, { ...F.ES, t: es[0], s: es[1], size });
    card(ctx, { ...F.DEP, t: 'Deployment', s: dep, size });
    card(ctx, { ...F.SCH, t: '스케줄러', size });
    F.KL.forEach((b) => card(ctx, { ...b, t: 'kubelet', size }));
    card(ctx, { ...F.KP, t: F.small ? '규칙' : '노드 규칙', s: kp, size });
    rules.forEach(([n, s, name, on]) => {
      const x = F.KP.x + 8, y = cy(F.slot(n, s)), cw = tag(ctx, name, x, y, on ? T.blue : T.gray, { align: 'left' });
      if (!on) strike(ctx, x - 2, x + cw + 2, y);
    });
    pods.forEach(([n, s, name, state, col, opt]) => pod(ctx, F.slot(n, s), name, state, col, opt));
  };
  const num = (ctx, [x, y], n, color = U.purple) => {
    ctx.beginPath(); ctx.arc(x, y, 8, 0, TAU); ctx.fillStyle = color; ctx.fill();
    C.text(ctx, NUM[n - 1], x, y + 0.5, { size: 11, weight: 700, color: '#fff', align: 'center', base: 'middle' });
  };
  const toPod = (F, n, s) => { const b = F.slot(n, s); return [[F.KL[n].x, cy(b)], [b.x + b.w, cy(b)]]; };
  // Control paths: create (Deployment to scheduler to kubelet 1), ready report (kubelet 1 to EndpointSlice), rule sync.
  const paths = (F) => ({
    dep: [[F.DEP.x + F.DEP.w, cy(F.DEP)], [F.SCH.x, cy(F.DEP)]],
    sch: [[cx(F.SCH), F.SCH.y + F.SCH.h], [cx(F.SCH), F.KL[0].y]],
    ready: [[F.KL[0].x + 10, F.KL[0].y], [F.KL[0].x + 10, F.chy], [cx(F.ES) + 10, F.chy], [cx(F.ES) + 10, F.ES.y + F.ES.h]],
    sync: [[cx(F.ES) - 10, F.ES.y + F.ES.h], [cx(F.ES) - 10, F.KP.y]],
    user: [[F.US.w, cy(F.KP)], [F.KP.x, cy(F.KP)]],
    req: (n, s) => { const b = F.slot(n, s); return [[F.KP.x + F.KP.w, cy(b)], [b.x, cy(b)]]; },
  });
  const spots = (F) => ({
    sch: [cx(F.SCH) + 12, (F.SCH.y + F.SCH.h + F.KL[0].y) / 2],
    gap: (n, s) => [F.KL[n].x - F.gap / 2, cy(F.slot(n, s)) - 12],
    side: (n, s) => [F.KL[n].x - F.gap / 2, cy(F.slot(n, s))],
    ready: [(F.KL[0].x + 10 + cx(F.ES) + 10) / 2, F.chy],
    sync: [cx(F.ES) - 22, (F.ES.y + F.ES.h + F.KP.y) / 2],
    es: [F.ES.x + F.ES.w - 4, F.ES.y - 2],
  });
  const ver = (F, s, v) => [F.small ? s : `파드 ${s}`, v, v === 'v2' ? T.blue : T.gray];
  const H = 318;

  // Overview: replacing old pod A with new pod C as a numbered map.
  each('overview', (root) => {
    hwa.scene(root, {
      height: H, fixed: true,
      frame: (ctx, w) => {
        const F = topo(w), P = paths(F), S = spots(F), A = (p) => C.arrow(ctx, p, 1, U.purple, { width: 1.8 });
        drawGroups(ctx, F);
        [P.user, P.req(0, 0), P.req(0, 1), P.req(1, 0)].forEach((p) => C.arrow(ctx, p, 1, U.blue, { width: 1.8 }));
        [P.dep, P.sch, toPod(F, 0, 1), P.ready, P.sync, toPod(F, 1, 0)].forEach(A);
        drawTopo(ctx, F, {
          rules: [[0, 0, 'B', true], [0, 1, 'C', true], [1, 0, 'A', true]],
          pods: [[0, 0, ...ver(F, 'B', 'v1')], [0, 1, ...ver(F, 'C', 'v2')], [1, 0, ...ver(F, 'A', 'v1')]],
        });
        [[1, S.sch], [2, S.gap(0, 1)], [3, S.ready], [4, S.sync], [5, S.gap(1, 0)]].forEach(([n, p]) => num(ctx, p, n));
      },
    });
  });

  // Numbered steps played in turn: g(i) runs 0..1 linearly through step i, then all hold. A dot rides the growing path.
  const WS = 1.3, WH = 2.6, OFF = '#adb5bd';
  const walk = (t, n) => {
    const tt = t % (n * WS + WH), all = tt >= n * WS;
    return (i) => (all ? 1 : clamp((tt / WS - i) / 0.85));
  };
  const grow = (ctx, ps, k, col) => {
    // ps: paths drawn one after another inside the same step.
    ps.forEach((p, j) => {
      const kk = clamp(k * ps.length - j);
      C.line(ctx, p, '#dee2e6', 1.2);
      C.arrow(ctx, p, kk, col, { width: 1.8 });
      if (kk > 0 && kk < 1) { const [x, y] = C.pathAt(p, kk).slice(-1)[0]; ctx.beginPath(); ctx.arc(x, y, 5, 0, TAU); ctx.fillStyle = col; ctx.fill(); ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5; ctx.stroke(); }
    });
  };

  // PDB alternative: node 2 drained with minAvailable 2. A1 goes, A2 is refused until A1' is ready.
  each('drain', (root) => {
    hwa.scene(root, {
      height: H, still: 4 * WS + 0.5,
      frame: (ctx, w, h, t) => {
        const F = topo(w), P = paths(F), S = spots(F), g = walk(t, 4), done = (i) => g(i) >= 1;
        drawGroups(ctx, F, { drain: 1 });
        [P.user, P.req(0, 0), P.req(1, 1), ...(done(1) ? [] : [P.req(1, 0)])].forEach((p) => C.arrow(ctx, p, 1, U.blue, { width: 1.8 }));
        grow(ctx, [toPod(F, 1, 0)], g(1), U.purple);
        grow(ctx, [P.dep, P.sch, toPod(F, 0, 1)], g(2), U.purple);
        const pods = [[0, 0, 'A3'], done(1) ? [1, 0, 'A1', '종료 중', T.gray, { fill: U.plot, dash: [4, 3], dim: true }] : [1, 0, 'A1'],
          done(3) ? [1, 1, 'A2', '429', T.red, { stroke: T.red[2] }] : [1, 1, 'A2']];
        if (done(2)) pods.push([0, 1, 'A1\'', '기동 중', T.orange, { fill: '#fffbeb', stroke: T.orange[2] }]);
        drawTopo(ctx, F, {
          es: ['Eviction API', F.small ? 'PDB' : 'PDB minAvailable 2'],
          rules: [[0, 0, 'A3', true], [1, 0, 'A1', !done(1)], [1, 1, 'A2', true]],
          pods,
        });
        [[1, S.es], [2, S.gap(1, 0)], [3, S.sch], [4, S.side(1, 1)]].forEach(([n, p]) => num(ctx, p, n, g(n - 1) > 0 ? (n === 4 ? U.red : U.purple) : OFF));
      },
    });
  });

  // Topology spread alternative: replicas 3 over two zones with maxSkew 1, then the zone a node stops.
  each('zone', (root) => {
    hwa.scene(root, {
      height: H, still: 3 * WS + 0.5,
      frame: (ctx, w, h, t) => {
        const F = topo(w), P = paths(F), S = spots(F), n0 = F.N[0], g = walk(t, 3), placed = g(0) >= 1, down = g(1) > 0.5;
        drawGroups(ctx, F, { names: ['노드 1  존 a', '노드 2  존 b'], dead: down ? 0 : -1 });
        C.arrow(ctx, P.user, 1, U.blue, { width: 1.8 });
        if (placed && !down) [P.req(0, 0), P.req(0, 1), P.req(1, 0)].forEach((p) => C.arrow(ctx, p, 1, U.blue, { width: 1.8 }));
        if (down) grow(ctx, [P.req(1, 0)], g(2), U.blue);
        grow(ctx, [P.dep, P.sch], g(0), U.purple);
        const dead = { fill: U.plot, dash: [4, 3], dim: true };
        drawTopo(ctx, F, {
          dep: '존 maxSkew 1', rules: !placed ? [] : down ? [[1, 0, 'A2', true]] : [[0, 0, 'A1', true], [0, 1, 'A3', true], [1, 0, 'A2', true]],
          pods: !placed ? [] : down ? [[0, 0, 'A1', '멈춤', T.red, dead], [0, 1, 'A3', '멈춤', T.red, dead], [1, 0, 'A2']] : [[0, 0, 'A1'], [0, 1, 'A3'], [1, 0, 'A2']],
        });
        num(ctx, S.sch, 1, g(0) > 0 ? U.purple : OFF);
        num(ctx, [n0.x + 18 + tw(ctx, '노드 1  존 a', 11, 600) + tw(ctx, '장애', 11, 600) + 28, n0.y + 13], 2, down ? U.red : OFF);
        num(ctx, S.side(1, 0), 3, g(2) > 0 ? U.blue : OFF);
      },
    });
  });
})();
