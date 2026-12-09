(() => {
  const U = hwa.ui, C = hwa.cv, TAU = Math.PI * 2;
  const JSFILL = '#e7f5ff', JSLINE = '#74c0fc';
  const INK = '#343a40', SUB = '#495057', RED = '#c92a2a', DBLUE = '#1864ab', ORANGE = '#d9480f', DPURPLE = '#5f3dc4';

  // Local parts with 11px+ text and darker labels; figure.js stays shared with other posts.
  const clip01 = (v) => Math.max(0, Math.min(1, v));
  const T = (ctx, s, x, y, o = {}) => C.text(ctx, s, x, y, { size: 11, color: SUB, ...o });
  const note = (ctx, s, x, y, color = RED, align = 'center', size = 12) => C.text(ctx, s, x, y, { size, weight: 700, color, align, base: 'middle' });
  // b = { x, y, w, h, t, s?, n?, nc?, nw?, size? }: title, subtitle and a coloured note line.
  const card = (ctx, b, { lit = false, dim = false, fill = '#fff', stroke = U.grid, dash, sc } = {}) => {
    ctx.beginPath(); ctx.roundRect(b.x + 0.5, b.y + 0.5, b.w - 1, b.h - 1, 8); ctx.fillStyle = fill; ctx.fill();
    ctx.setLineDash(dash || []); ctx.strokeStyle = lit ? U.accent : stroke; ctx.lineWidth = lit ? 2 : 1; ctx.stroke(); ctx.setLineDash([]);
    const lines = [[b.t, { size: b.size || 12, weight: 700, color: dim ? U.muted : INK }]];
    if (b.s) lines.push([b.s, { size: 11, weight: sc ? 700 : 400, color: dim ? U.muted : sc || SUB }]);
    if (b.n) lines.push([b.n, { size: 11, weight: b.nw || 700, color: b.nc || RED }]);
    const cy = b.y + b.h / 2, top = cy - ((lines.length - 1) * 15) / 2;
    lines.forEach(([s, o], i) => C.text(ctx, s, b.x + b.w / 2, top + i * 15 + (i ? 1 : 0), { ...o, align: 'center', base: 'middle' }));
  };
  const grp = (ctx, x, y, w, h, label, ly = y + 16) => {
    C.box(ctx, x, y, w, h, { fill: U.plot, r: 10 });
    if (label) T(ctx, label, x + 10, ly, { weight: 700 });
  };
  const num = (ctx, x, y, n, color = U.accent) => {
    ctx.beginPath(); ctx.arc(x, y, 9, 0, TAU); ctx.fillStyle = color; ctx.fill();
    C.text(ctx, String(n), x, y + 0.5, { size: 11, weight: 700, color: '#fff', align: 'center', base: 'middle' });
  };
  // Step number beside an arrow, the same placement rule as cv.badge.
  const badge = (ctx, pts, n, side, at = 0.5, color) => {
    const [a, b] = C.pathAt(pts, at).slice(-2);
    side = side || (Math.abs(b[0] - a[0]) > Math.abs(b[1] - a[1]) ? 'up' : 'right');
    num(ctx, b[0] + ({ left: -13, right: 13 }[side] || 0), b[1] + ({ up: -13, down: 13 }[side] || 0), n, color);
  };
  const block = (ctx, x, y, w, h, color, label) => {
    if (w <= 0 || h <= 0) return;
    ctx.beginPath(); ctx.roundRect(x, y, w, h, Math.min(4, w / 2, h / 2)); ctx.fillStyle = color; ctx.fill();
    if (label) { ctx.font = U.font(11, 700); if (ctx.measureText(label).width + 8 < w && h >= 14) C.text(ctx, label, x + w / 2, y + h / 2 + 0.5, { size: 11, weight: 700, color: '#fff', align: 'center', base: 'middle' }); }
  };
  const hatchRect = (ctx, x, y, w, h, color) => {
    if (w <= 0) return;
    ctx.fillStyle = C.hatch(ctx, color); ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = color; ctx.lineWidth = 1; ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
  };
  // Bold label on a white plate, readable over hatching and lines.
  const tag = (ctx, s, x, y, color = RED) => {
    ctx.font = U.font(12, 700);
    const tw = ctx.measureText(s).width + 8;
    ctx.fillStyle = '#fff'; ctx.fillRect(x - tw / 2, y - 8, tw, 16);
    note(ctx, s, x, y, color);
  };
  const arrowMsg = (ctx, x0, x1, y, text, color, below, k = 1) => {
    if (k <= 0) return;
    C.arrow(ctx, [[x0, y], [x1, y]], k, color, { width: 1.8 });
    ctx.globalAlpha = k;
    C.text(ctx, text, (x0 + x1) / 2, below ? y + 14 : y - 7, { size: 11, weight: 700, color, align: 'center' });
    ctx.globalAlpha = 1;
  };

  // Time-series parts: a plot box with tick labels, a reveal clip and step lines.
  const plot = (ctx, x, y, w, h, title, max, ticks) => {
    if (title) C.text(ctx, title, 0, y - 12, { size: 11, weight: 700, color: INK });
    C.box(ctx, x, y, w, h, { fill: U.plot, r: 2 });
    const Y = (v) => y + h - (v / max) * h;
    ticks.forEach(([v, l]) => {
      const yy = Math.round(Y(v)) + 0.5;
      if (v > 0 && v < max) C.line(ctx, [[x, yy], [x + w, yy]], U.grid, 1);
      T(ctx, l, x - 6, yy, { align: 'right', base: 'middle' });
    });
    return Y;
  };
  const clip = (ctx, x1, fn) => { ctx.save(); ctx.beginPath(); ctx.rect(0, 0, x1, 10000); ctx.clip(); fn(); ctx.restore(); };
  const stepPts = (pts, X, Y) => pts.flatMap(([t, v], i) => (i ? [[X(t), Y(pts[i - 1][1])], [X(t), Y(v)]] : [[X(t), Y(v)]]));
  // Draws the series left to right over sec seconds, then holds the full picture.
  const sweep = (time, sec, hold = 2.5) => Math.min(1, (time % (sec + hold)) / sec);
  const reveal = (root, height, sec, draw) => hwa.scene(root, {
    height, still: sec,
    frame: (ctx, w, h, time, say) => draw(ctx, w, sweep(time, sec), say),
  });
  // Numbered path tour: segment i is active with progress k; after the last one all stay lit (i = -1) for the hold.
  const PER = 1.2, HOLD = 1.8;
  const tour = (time, n) => {
    const at = time % (n * PER + HOLD), i = Math.floor(at / PER);
    return i >= n ? { i: -1, k: 1 } : { i, k: hwa.smooth((at - i * PER) / (PER * 0.75)) };
  };
  const tourStill = (n) => n * PER + HOLD / 2;
  // Colour of segment j under tour s: done and current in accent, the rest grey.
  const segColor = (s, j) => (s.i < 0 || j <= s.i ? U.accent : '#ced4da');
  const numColor = (s, j) => (s.i < 0 || j === s.i ? U.accent : '#adb5bd');
  const dotOn = (ctx, pts, s) => {
    if (s.i < 0) return;
    const [x, y] = C.pathAt(pts, s.k).pop();
    ctx.beginPath(); ctx.arc(x, y, 5.5, 0, TAU); ctx.fillStyle = U.orange; ctx.fill();
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.stroke();
  };
  const cursorX = (ctx, x, y0, y1) => C.line(ctx, [[x, y0], [x, y1]], INK, 1.5);
  const cursorY = (ctx, y, x0, x1) => C.dashed(ctx, x0, y, x1, y, INK);
  const clipY = (ctx, y1, fn) => { ctx.save(); ctx.beginPath(); ctx.rect(0, 0, 10000, y1); ctx.clip(); fn(); ctx.restore(); };

  // One request as a 100ms bar: two short CPU parts at the ends, magnified below; the long middle is waiting.
  document.querySelectorAll('[data-figure="cpu-os-threads"]').forEach((root) => {
    hwa.scene(root, {
      height: 196, still: 5,
      frame: (ctx, w, h, time, say) => {
        // 100ms of the request plays over 5s; the bar, zoom boxes and totals follow the time cursor.
        const X = (v) => (v / 100) * w, by = 26, bh = 32, t = sweep(time, 5) * 100;
        C.pill(ctx, 0, 0, '요청 하나, 응답 100ms');
        clip(ctx, X(t), () => {
          block(ctx, X(0), by, X(6) - 1, bh, U.blue);
          C.box(ctx, X(6), by, X(92) - X(6), bh, { fill: U.cell, stroke: U.cell, r: 4 });
          T(ctx, 'DB 대기 86ms', (X(6) + X(92)) / 2, by + bh / 2 + 0.5, { weight: 700, align: 'center', base: 'middle' });
          block(ctx, X(92) + 1, by, X(100) - X(92) - 1, bh, U.blue);
        });
        if (t < 100) cursorX(ctx, X(t), by - 4, by + bh + 4);
        [0, 50, 100].forEach((v) => T(ctx, `${v}ms`, v ? (v === 100 ? w : X(v)) : 0, by + bh + 15, { align: v ? (v === 100 ? 'right' : 'center') : 'left' }));
        const zw = Math.min(170, w * 0.44), zy = by + bh + 32, zh = 32;
        [[0, 6, '요청 읽기 6ms', 0], [92, 100, '응답 만들기 8ms', w - zw]].forEach(([a, b, s, zx]) => {
          const k = hwa.smooth((t - a) / (b - a));
          if (k <= 0) return;
          ctx.globalAlpha = k;
          ctx.fillStyle = 'rgba(34,139,230,.10)';
          ctx.beginPath(); ctx.moveTo(X(a), by + bh); ctx.lineTo(X(b), by + bh); ctx.lineTo(zx + zw, zy); ctx.lineTo(zx, zy); ctx.closePath(); ctx.fill();
          C.box(ctx, zx, zy, zw, zh, { fill: U.accentSoft, stroke: U.accentLine, r: 6 });
          C.text(ctx, s, zx + zw / 2, zy + zh / 2 + 0.5, { size: 12, weight: 700, color: DBLUE, align: 'center', base: 'middle' });
          ctx.globalAlpha = 1;
        });
        // Totals as two bars on one scale: the whole response against the CPU part, growing with the cursor.
        const lw0 = 40, bmax = w - lw0 - 52, cpu = Math.min(t, 6) + Math.max(0, t - 92);
        [['응답', t, U.now, SUB], ['CPU', cpu, U.blue, DBLUE]].forEach(([s, v, color, vc], i) => {
          const y = zy + zh + 18 + i * 22;
          T(ctx, s, 0, y + 7, { weight: 700, base: 'middle' });
          block(ctx, lw0, y, (bmax * v) / 100, 14, color);
          C.text(ctx, `${Math.round(v)}ms`, lw0 + (bmax * v) / 100 + 6, y + 7.5, { size: 12, weight: 700, color: vc, base: 'middle' });
        });
        say('100ms 걸린 요청에서 스레드가 CPU를 쓴 시간은 처음 6ms와 마지막 8ms뿐이다. 가운데 86ms는 DB 응답을 기다린다.');
      },
    });
  });

  // Thread state diagram on one vCPU: run queue as a tube, I/O wait as an open box above it, the vCPU as a ring.
  // Three transitions play in a row: the 3ms slice runs out, a DB request, the reply arrives. Only the current one is coloured.
  document.querySelectorAll('[data-figure="cpu-runqueue"]').forEach((root) => {
    const S = [{ run: 1, q: [2, 3, 4], io: [5] }, { run: 2, q: [3, 4, 1], io: [5] }, { run: 3, q: [4, 1], io: [5, 2] }, { run: 3, q: [4, 1, 5], io: [2] }];
    const EV = [{ ev: 'slice', moved: 1 }, { ev: 'io', moved: 2 }, { ev: 'wake', moved: 5 }];
    const EVT = { slice: '3ms 다 씀', io: 'DB 요청', wake: '응답 도착' }, EVC = { slice: ORANGE, io: DBLUE, wake: DPURPLE };
    const SEC = 3.6, HOLD = 2.4, tw = TAU;
    hwa.scene(root, {
      height: 280, still: SEC * 3,
      frame: (ctx, w, h, time, say) => {
        const tt = time % (SEC * 3 + HOLD), i = Math.min(2, Math.floor(tt / SEC)), t = Math.min(1, (tt - i * SEC) / SEC);
        const prev = S[i], cur = { ...S[i + 1], ...EV[i] }, col = EVC[cur.ev];
        const e = clip01(t / 0.35), m = hwa.smooth(clip01((t - 0.38) / 0.27)), u = hwa.smooth(clip01((t - 0.7) / 0.22));
        const W = Math.min(w, 440), ox = (w - W) / 2, LX = ox + 12, qL = ox + 58, cx = ox + W - 84, qR = cx - 64, R = 26;
        const qy = 192, ioT = 48, ioB = 124, top = 26, bot = qy + 54;
        const pitch = Math.min(34, (qR - qL - 20) / 4), slot = (k) => [qR - 18 - k * pitch, qy], ioSlot = (k) => [qL + 28 + k * 38, 86];
        const PATH = {
          pick: [[qR + 6, qy], [cx - R - 6, qy]],
          slice: [[cx, qy + R + 2], [cx, bot], [LX, bot], [LX, qy], [qL - 6, qy]],
          io: [[cx, qy - R - 2], [cx, top], [qR - 26, top], [qR - 26, ioT + 18]],
          wake: [[qL + 26, ioT + 18], [qL + 26, top], [LX, top], [LX, qy], [qL - 6, qy]],
        };
        // Polyline with rounded corners and an arrow head, like a hand-drawn state diagram.
        const rarrow = (pts, c, lw) => {
          ctx.beginPath(); ctx.moveTo(...pts[0]);
          for (let k = 1; k < pts.length - 1; k++) ctx.arcTo(...pts[k], ...pts[k + 1], 14);
          ctx.lineTo(...pts[pts.length - 1]); ctx.strokeStyle = c; ctx.lineWidth = lw; ctx.lineCap = 'round'; ctx.stroke();
          const [a, b] = pts.slice(-2), ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
          ctx.beginPath(); ctx.moveTo(...b); [-0.45, 0.45].forEach((d) => ctx.lineTo(b[0] - 8 * Math.cos(ang + d), b[1] - 8 * Math.sin(ang + d)));
          ctx.closePath(); ctx.fillStyle = c; ctx.fill();
        };
        const DK = '#343a40', lab = (s, x, y, c, align = 'center') => C.text(ctx, s, x, y, { size: 12, weight: 700, color: c, align, base: 'middle' });
        ctx.fillStyle = U.plot; ctx.fillRect(qL, qy - 19, qR - qL, 38); ctx.fillRect(qL, ioT, qR - qL, ioB - ioT);
        C.line(ctx, [[qL, qy - 19], [qR, qy - 19]], DK, 2.5); C.line(ctx, [[qL, qy + 19], [qR, qy + 19]], DK, 2.5);
        C.line(ctx, [[qL, ioT], [qL, ioB], [qR, ioB], [qR, ioT]], DK, 2.5);
        const swap = cur.ev !== 'wake' && t > 0.66 && t < 0.76;
        ctx.beginPath(); ctx.arc(cx, qy, R, 0, tw); ctx.fillStyle = U.plot; ctx.fill(); ctx.strokeStyle = swap ? RED : DK; ctx.lineWidth = swap ? 3 : 2.5; ctx.stroke();
        if (cur.ev === 'slice' && t < 0.66) { ctx.beginPath(); ctx.arc(cx, qy, R + 6, -Math.PI / 2, -Math.PI / 2 + tw * e); ctx.strokeStyle = e >= 1 ? ORANGE : U.blue; ctx.lineWidth = 3; ctx.stroke(); }
        lab('실행 대기', (qL + qR) / 2, qy + 34, DK);
        lab('I/O 대기', (qL + qR) / 2, ioB + 14, DK);
        lab('vCPU 0', cx + R + 10, qy, DK, 'left');
        const LAB = { pick: [(qR + cx - R) / 2, qy - 24, '선택'], slice: [(cx + LX) / 2, bot + 22, EVT.slice], io: [(cx + qR - 26) / 2, top - 17, EVT.io], wake: [(LX + qL + 26) / 2, top - 17, EVT.wake] };
        Object.entries(PATH).forEach(([k, pts]) => {
          const on = k === cur.ev ? e > 0 : k === 'pick' && cur.ev !== 'wake' && u > 0, c = k === 'pick' ? U.blue : EVC[k];
          rarrow(pts, on ? c : '#dee2e6', on ? 2.2 : 1.4);
          lab(LAB[k][2], LAB[k][0], LAB[k][1], on ? c : '#adb5bd');
        });
        // Threads as numbered circles: the event's thread rides its arrow, the others step forward after it.
        const pos = (st, id) => (st.run === id ? [cx, qy] : st.q.includes(id) ? slot(st.q.indexOf(id)) : ioSlot(st.io.indexOf(id)));
        const ride = (pts, k) => C.pathAt(pts, k).pop();
        [1, 2, 3, 4, 5].forEach((id) => {
          let p, on;
          if (id === cur.moved) {
            const a = pos(prev, id), path = PATH[cur.ev].slice(1);
            if (cur.ev === 'slice') { const mid = slot(prev.q.length); p = m < 1 ? ride([a, ...path, mid], m) : ride([mid, pos(cur, id)], u); }
            else p = ride([a, ...path, pos(cur, id)], m);
            on = cur.ev !== 'wake' && m === 0;
          } else {
            const a = pos(prev, id), b = pos(cur, id);
            p = [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u];
            on = (prev.run === id && u === 0) || (cur.run === id && u >= 1);
          }
          const hot = id === cur.moved && e > 0 && u < 1;
          ctx.beginPath(); ctx.arc(p[0], p[1], 13, 0, tw); ctx.fillStyle = on ? U.blue : '#fff'; ctx.fill();
          ctx.strokeStyle = hot ? col : on ? U.blue : '#868e96'; ctx.lineWidth = hot ? 2.6 : 1.5; ctx.stroke();
          C.text(ctx, String(id), p[0], p[1] + 0.5, { size: 12, weight: 700, color: on ? '#fff' : DK, align: 'center', base: 'middle' });
        });
        say('스레드 1이 3ms를 다 쓰고 실행 대기 끝으로 가고 2가 오른다. 스레드 2가 DB 요청을 보내고 I/O 대기로 빠지고 3이 오른다. 스레드 5는 응답이 와서 실행 대기 끝에 선다.');
      },
    });
  });

  // request on one vCPU: A and B request 500m each, B wants 800m. Every 100ms A uses 100m more.
  document.querySelectorAll('[data-figure="cpu-share"]').forEach((root) => {
    const AS = [200, 300, 400, 500], BW = 800, MAX = 1350;
    // One 100ms column every 1.1s: A's bar grows first, then B fills what is left up to 1000m.
    hwa.scene(root, {
      height: 262, still: AS.length * 1.1 + 1,
      frame: (ctx, w, h, time, say) => {
        const L = 58, top = 60, bot = 240, cw = (w - L) / 4, bw = Math.min(88, cw - 14), Y = (v) => bot - (v / MAX) * (bot - top);
        const at = time % (AS.length * 1.1 + 2.5), st = { k: (i) => hwa.smooth((at / 1.1 - i) / 0.85) };
        C.pill(ctx, 0, 0, 'vCPU 1개, A와 B request 500m');
        T(ctx, `B 요구 ${BW}m`, 0, 40, { weight: 700, color: DPURPLE });
        [[0, '0'], [500, '500m'], [1000, '1000m']].forEach(([v, l]) => T(ctx, l, L - 6, Y(v), { align: 'right', base: 'middle' }));
        C.line(ctx, [[L, bot + 0.5], [w, bot + 0.5]], U.grid, 1);
        AS.forEach((a0, i) => {
          const k = st.k(i), ka = Math.min(1, k * 2), kb = Math.max(0, k * 2 - 1);
          if (k <= 0) return;
          const a = a0 * ka, b = Math.min(BW, 1000 - a0) * kb, miss = BW - Math.min(BW, 1000 - a0), x = L + i * cw + (cw - bw) / 2;
          block(ctx, x, Y(a), bw, Y(0) - Y(a), U.blue, `${a0}m`);
          if (b > 0) block(ctx, x, Y(a + b), bw, Y(a) - Y(a + b) - 1, U.purple, `${Math.min(BW, 1000 - a0)}m`);
          if (miss && k >= 1) {
            hatchRect(ctx, x, Y(1000 + miss), bw, Y(1000) - Y(1000 + miss), U.red);
            C.text(ctx, `대기 ${miss}m`, x + bw / 2, Y(1000 + miss) - 6, { size: 11, weight: 700, color: RED, align: 'center' });
          }
        });
        C.line(ctx, [[L, Y(1000) + 0.5], [w, Y(1000) + 0.5]], INK, 1);
        C.dashed(ctx, L, Y(500), w, Y(500), DPURPLE);
        T(ctx, 'request', L - 6, Y(500) - 13, { weight: 700, color: DPURPLE, align: 'right', base: 'middle' });
        AS.forEach((a, i) => { if (st.k(i) > 0) T(ctx, `${i * 100}ms~`, L + i * cw + cw / 2, bot + 16, { align: 'center' }); });
        [['A', U.blue, 54], ['B', U.purple, 26]].forEach(([s, c, dx]) => { ctx.fillStyle = c; ctx.fillRect(w - dx, 35, 10, 10); T(ctx, s, w - dx + 14, 40.5, { weight: 700, base: 'middle' }); });
        say('A가 200m에서 500m로 늘면 B는 800m에서 500m로 줄고 못 받은 양은 대기한다. B는 request 500m 아래로 밀리지 않는다.');
      },
    });
  });

  // limit 500m as two metrics on one time axis: remaining quota and CPU in use. The quota runs out at 50ms each period.
  document.querySelectorAll('[data-figure="cpu-cfs"]').forEach((root) => reveal(root, 222, 6, (ctx, w, k) => {
    const L = 50, R = w - 2, X = (v) => L + (v / 300) * (R - L), t = k * 300, y1 = 52, h1 = 64, y2 = 148, h2 = 44;
    C.pill(ctx, 0, 0, 'limit 500m: 100ms마다 쿼터 50ms');
    const Y1 = plot(ctx, L, y1, R - L, h1, '남은 쿼터', 50, [[0, '0'], [50, '50ms']]);
    const Y2 = plot(ctx, L, y2, R - L, h2, 'CPU 사용', 1, [[0, '0'], [1, 'vCPU 1']]);
    clip(ctx, X(t), () => {
      for (let p = 0; p < 3; p++) {
        const a = p * 100;
        C.area(ctx, [[X(a), Y1(50)], [X(a + 50), Y1(0)]], Y1(0), 'rgba(34,139,230,.14)');
        C.line(ctx, [[X(a), Y1(p ? 0 : 50)], [X(a), Y1(50)], [X(a + 50), Y1(0)]], U.blue, 2);
        C.line(ctx, [[X(a + 50), Y1(0)], [X(a + 100), Y1(0)]], RED, 3);
        block(ctx, X(a) + 1, Y2(1), X(a + 50) - X(a) - 2, Y2(0) - Y2(1), U.blue, '실행');
        hatchRect(ctx, X(a + 50), y2, X(a + 100) - X(a + 50), h2, U.red);
        if (t >= a + 70) tag(ctx, '쓰로틀', X(a + 75), y2 + h2 / 2, RED);
      }
    });
    if (t >= 50) { C.dashed(ctx, X(50), y1 - 18, X(50), y2 + h2, RED); C.text(ctx, '쿼터 소진', X(50) + 5, y1 - 8, { size: 12, weight: 700, color: RED }); }
    [0, 100, 200, 300].forEach((v) => T(ctx, v ? `${v}ms` : '0', X(v), y2 + h2 + 16, { align: v === 300 ? 'right' : v ? 'center' : 'left' }));
  }));

  // The same burst under limit 1000m (data-scene 1) or with no limit (data-scene 2): vCPUs in use on one time axis.
  document.querySelectorAll('[data-figure="cpu-burst"]').forEach((root) => {
    const lim = root.dataset.scene !== '2';
    const p = lim
      ? { title: 'limit 1000m', end: 230, color: RED, pts: [[0, 1], [20, 0], [100, 2], [150, 0], [200, 2], [230, 0], [260, 0]] }
      : { title: 'limit 없음', end: 180, color: INK, pts: [[0, 1], [20, 0], [100, 2], [180, 0], [260, 0]] };
    reveal(root, 166, 6, (ctx, w, k) => {
      const SPAN = 260, L = 50, R = w - 2, X = (v) => L + (v / SPAN) * (R - L), t = k * SPAN, y = 50, H = 72;
      C.pill(ctx, 0, 0, `${p.title}: 쓰는 vCPU 수`);
      const Y = plot(ctx, L, y, R - L, H, null, 2, [[0, '0'], [1, 'vCPU 1'], [2, 'vCPU 2']]);
      clip(ctx, X(t), () => {
        const top = stepPts(p.pts, X, Y);
        C.area(ctx, top, Y(0), 'rgba(34,139,230,.22)');
        C.line(ctx, top, U.blue, 2);
        if (lim) { hatchRect(ctx, X(150), y, X(200) - X(150), H, U.red); if (t >= 175) tag(ctx, '쓰로틀 50ms', X(175), y + H / 2); }
      });
      if (t >= 100) C.event(ctx, X(100), y, y + H, '', INK);
      // Bracket from the burst to the end: how long the same work took.
      const bx = X(Math.min(t, p.end));
      if (t >= 100) {
        C.line(ctx, [[X(100), y - 12], [bx, y - 12]], p.color, 2);
        C.line(ctx, [[X(100), y - 17], [X(100), y - 7]], p.color, 2);
      }
      if (t >= p.end) {
        C.line(ctx, [[bx, y - 17], [bx, y + H]], p.color, 2);
        note(ctx, `${p.end - 100}ms`, (X(100) + bx) / 2, y - 22, p.color, 'center', 13);
      }
      [0, 100, 200].forEach((v) => T(ctx, v ? `${v}ms` : '0', X(v), y + H + 16, { align: v ? 'center' : 'left' }));
      T(ctx, '요청 몰림', X(100), y + H + 32, { weight: 700, color: INK, align: 'center' });
    });
  });

  // One heavy callback, whole (data-scene 1) or in 5ms pieces (data-scene 2), as a sequence diagram: how long request B waits.
  document.querySelectorAll('[data-figure="cpu-eventloop"]').forEach((root) => {
    const chunks = Array.from({ length: 8 }, (_, j) => { const a = j ? 8 + (j - 1) * 5.6 : 0; return [a, a + 5]; });
    const MODES = [
      { title: 'A 통째로 계산', a: [[0, 40]], b: [40, 43], wait: [3, 40], text: 'B 37ms 대기', tone: RED },
      { title: 'A 5ms씩 쪼개기', a: chunks, b: [5, 8], wait: [3, 5], text: 'B 2ms 대기', tone: DBLUE },
    ];
    const PH = 372;
    // t is the time in ms flowing down the diagram; bars are cut at the cursor and each message grows over 3ms.
    const panel = (ctx, m, ox, oy, pw, t) => {
      const X = (c) => ox + (pw / 3) * (c + 0.5), Y = (ms) => oy + 82 + ms * 5.6, bw = Math.min(pw / 3 - 8, 110), g = (ms) => hwa.smooth((t - ms) / 3);
      C.text(ctx, m.title, ox, oy + 12, { size: 13, weight: 700, color: INK });
      ['요청 A', '메인 스레드', '요청 B'].forEach((name, c) => {
        C.line(ctx, [[X(c), oy + 56], [X(c), Y(50)]], '#cbd5e1', 1);
        card(ctx, { x: X(c) - bw / 2, y: oy + 24, w: bw, h: 32, t: name }, c === 1 ? { fill: JSFILL, stroke: JSLINE } : {});
      });
      clipY(ctx, Y(t), () => {
        m.a.forEach(([a, b]) => { ctx.fillStyle = U.orange; ctx.fillRect(X(1) - 8, Y(a), 16, Y(b) - Y(a)); });
        ctx.fillStyle = U.purple; ctx.fillRect(X(1) - 8, Y(m.b[0]), 16, Y(m.b[1]) - Y(m.b[0]));
        hatchRect(ctx, X(2) - 4, Y(m.wait[0]), 8, Y(m.wait[1]) - Y(m.wait[0]), U.red);
      });
      const aEnd = m.a[m.a.length - 1][1];
      arrowMsg(ctx, X(0) + 2, X(1) - 10, Y(0), 'A 계산 40ms', ORANGE, false, g(0));
      arrowMsg(ctx, X(2) - 2, X(1) + 10, Y(3), '3ms: B 도착', U.purple, false, g(3));
      if (t >= m.wait[1]) note(ctx, m.text, X(2) - 10, Math.max((Y(m.wait[0]) + Y(m.wait[1])) / 2, Y(3) + 14), m.tone, 'right');
      arrowMsg(ctx, X(1) + 10, X(2) - 2, Y(m.b[1]), `B 응답 ${m.b[1]}ms`, DPURPLE, true, g(m.b[1]));
      arrowMsg(ctx, X(1) - 10, X(0) + 2, Y(aEnd), `A 응답 ${Math.round(aEnd)}ms`, ORANGE, true, g(aEnd));
      if (t < 50) cursorY(ctx, Y(t), ox, ox + pw);
    };
    const m = MODES[root.dataset.scene === '2' ? 1 : 0];
    hwa.scene(root, {
      height: PH, still: 7,
      frame: (ctx, w, h, time, say) => {
        panel(ctx, m, 0, 0, w, sweep(time, 7) * 50);
        say(`${m.title}: 3ms에 온 B가 ${m.wait[1] - 3}ms를 기다린다.`);
      },
    });
  });

  // Node.js under limit 1000m: the JS thread and a GC helper drain one 100ms quota together, empty at 50ms.
  document.querySelectorAll('[data-figure="cpu-node-limit"]').forEach((root) => reveal(root, 250, 5, (ctx, w, k) => {
    const L = 50, R = w - 2, X = (v) => L + (v / 100) * (R - L), t = k * 100, y1 = 52, h1 = 64, y2 = 152, h2 = 70, small = w < 480;
    C.pill(ctx, 0, 0, 'limit 1000m: 100ms마다 쿼터 100ms');
    const Y1 = plot(ctx, L, y1, R - L, h1, '남은 쿼터', 100, [[0, '0'], [100, '100ms']]);
    const Y2 = plot(ctx, L, y2, R - L, h2, 'CPU 사용', 2, [[0, '0'], [1, 'vCPU 1'], [2, 'vCPU 2']]);
    clip(ctx, X(t), () => {
      C.area(ctx, [[X(0), Y1(100)], [X(50), Y1(0)]], Y1(0), 'rgba(34,139,230,.14)');
      C.line(ctx, [[X(0), Y1(100)], [X(50), Y1(0)]], U.blue, 2);
      C.line(ctx, [[X(50), Y1(0)], [X(100), Y1(0)]], RED, 3);
      block(ctx, X(0) + 1, Y2(1) + 1, X(50) - X(0) - 2, Y2(0) - Y2(1) - 1, U.blue, small ? 'JS 메인' : 'JS 메인 스레드');
      block(ctx, X(0) + 1, Y2(2), X(50) - X(0) - 2, Y2(1) - Y2(2) - 1, U.purple, small ? 'GC 헬퍼' : 'GC 헬퍼 스레드');
      hatchRect(ctx, X(50), y2, X(100) - X(50), h2, U.red);
      if (t >= 75) tag(ctx, '쓰로틀 50ms', X(75), y2 + h2 / 2);
    });
    if (t >= 50) { C.dashed(ctx, X(50), y1 - 18, X(50), y2 + h2, RED); C.text(ctx, '쿼터 소진', X(50) + 5, y1 - 8, { size: 12, weight: 700, color: RED }); }
    [0, 50, 100].forEach((v) => T(ctx, v ? `${v}ms` : '0', X(v), y2 + h2 + 16, { align: v === 100 ? 'right' : v ? 'center' : 'left' }));
  }));

  // ELU against CPU utilisation at one load (data-scene 1..3): CPU against request 1000m follows ELU, against 2000m it stays near half.
  document.querySelectorAll('[data-figure="cpu-elu"]').forEach((root) => {
    const LOADS = [
      { busy: 1, elu: 0.11, core: 12, cpu: 6 },
      { busy: 5, elu: 0.51, core: 54, cpu: 27 },
      { busy: 9, elu: 0.90, core: 96, cpu: 48 },
    ];
    const L = LOADS[Math.max(0, Math.min(LOADS.length, Number(root.dataset.scene) || LOADS.length) - 1)];
    // 100ms of slots fill under a cursor over the first 4s, then the three bars grow over 1.5s.
    hwa.scene(root, {
      height: 236, still: 5.5,
      frame: (ctx, w, h, time, say) => {
        const k = sweep(time, 5.5), t = Math.min(1, k / 0.73) * 100, kb = hwa.smooth((k - 0.73) / 0.27);
        C.pill(ctx, 0, 0, `10ms마다 요청 1개, 계산 ${L.busy}ms`);
        const g = 3, cw = (w - 9 * g) / 10, cy = 28;
        for (let i = 0; i < 10; i++) {
          const x = i * (cw + g);
          C.box(ctx, x, cy, cw, 30, { fill: '#fff', stroke: '#adb5bd', r: 3 });
          block(ctx, x + 1, cy + 1, (cw - 2) * Math.max(0, Math.min(L.busy, t - i * 10)) / 10, 28, U.blue);
        }
        if (t < 100) cursorX(ctx, Math.floor(t / 10) * (cw + g) + ((t % 10) / 10) * cw, cy - 4, cy + 34);
        ctx.fillStyle = U.blue; ctx.fillRect(0, 70, 10, 10);
        T(ctx, '콜백 실행', 14, 75, { base: 'middle' });
        C.box(ctx, 78, 70, 10, 10, { fill: '#fff', stroke: '#adb5bd', r: 2 });
        T(ctx, 'epoll_wait 대기', 92, 75, { base: 'middle' });
        const bars = [
          ['ELU (이벤트 루프)', L.elu, L.elu.toFixed(2), L.elu > 0.8 ? RED : U.blue],
          ['CPU 사용률 (request 1000m)', L.core / 100, `${L.core}%`, U.purple],
          ['CPU 사용률 (request 2000m)', L.cpu / 100, `${L.cpu}%`, '#495057'],
        ];
        const bw = w - 52;
        bars.forEach(([label, v, s, color], i) => {
          const y = 104 + i * 48;
          C.text(ctx, label, 0, y, { size: 11, weight: 700, color: INK });
          C.box(ctx, 0, y + 8, bw, 18, { fill: U.cell, stroke: U.cell, r: 3 });
          if (kb <= 0) return;
          block(ctx, 0, y + 8, Math.max(3, bw * v * kb), 18, color);
          C.text(ctx, s, Math.max(3, bw * v * kb) + 6, y + 17.5, { size: 13, weight: 700, color, base: 'middle' });
        });
        say(`요청마다 ${L.busy}ms 계산: ELU ${L.elu.toFixed(2)}, request 2000m 기준 CPU ${L.cpu}%`);
      },
    });
  });

  // request/limit from the Pod spec down to the kernel: a numbered map toured by a request dot over control plane, node user space, kernel and hardware.
  document.querySelectorAll('[data-figure="cpu-cgroup-path"]').forEach((root) => {
    hwa.scene(root, {
      height: 386,
      still: tourStill(5),
      frame: (ctx, w, h, time, say) => {
        const s = tour(time, 5), small = w < 480, cw = Math.min(220, (w - 30) / 2), lx = 0, rx = w - cw, cl = lx + cw * 0.72, cr = rx + cw / 2;
        const band = (y, label) => {
          if (y) { ctx.save(); ctx.setLineDash([4, 4]); C.line(ctx, [[0, y], [w, y]], '#ced4da', 1); ctx.restore(); }
          T(ctx, label, 0, y + 15, { weight: 700 });
        };
        band(0, '컨트롤 플레인');
        band(100, '노드: 사용자 공간');
        band(196, '노드: 커널');
        band(312, '하드웨어');
        const B = {
          api: { x: lx, y: 26, w: cw, h: 56, t: 'API 서버', s: small ? 'request 500m' : 'request 500m, limit 1000m', n: small ? 'limit 1000m' : '', nc: SUB, nw: 400 },
          kubelet: { x: lx, y: 124, w: cw, h: 52, t: 'kubelet', s: '노드 관리 프로그램' },
          rt: { x: rx, y: 124, w: cw, h: 52, t: '런타임', s: 'containerd, runc' },
          sched: { x: lx, y: 222, w: cw, h: 60, t: 'CPU 스케줄러', s: '스레드 차례 배분' },
          cg: { x: rx, y: 222, w: cw, h: 60, t: 'cgroup 파일', s: 'cpu.weight 59', n: 'cpu.max 100000 100000', nc: SUB, nw: 400 },
        };
        card(ctx, B.api);
        card(ctx, B.kubelet);
        card(ctx, B.rt);
        card(ctx, B.sched, { fill: U.cell });
        card(ctx, B.cg, { fill: U.cell });
        const n = small ? 4 : 8, gap = 6, vw = (w - gap * (n - 1)) / n;
        for (let i = 0; i < n; i++) card(ctx, { x: i * (vw + gap), y: 338, w: vw, h: 40, t: `vCPU ${i}`, size: 11 }, { lit: cl >= i * (vw + gap) && cl <= i * (vw + gap) + vw });
        const P = [
          [[cl, 82], [cl, 124]],
          [[lx + cw, 150], [rx, 150]],
          [[cr, 176], [cr, 222]],
          [[rx, 252], [lx + cw, 252]],
          [[cl, 282], [cl, 338]],
        ];
        P.forEach((p, j) => C.arrow(ctx, p, 1, segColor(s, j), { width: 2 }));
        P.forEach((p, j) => badge(ctx, p, j + 1, undefined, 0.5, numColor(s, j)));
        dotOn(ctx, P[s.i], s);
        say('request와 limit이 커널까지 가는 길: 1 API 서버에서 kubelet, 2 kubelet에서 런타임, 3 런타임이 cgroup 파일에 씀, 4 스케줄러가 cgroup 값을 읽음, 5 스레드를 vCPU에 올림');
      },
    });
  });

  // Node.js process: main thread, kernel, libuv pool and V8 helpers. data-path picks the numbered path drawn on it.
  document.querySelectorAll('[data-figure="cpu-node-arch"]').forEach((root) => {
    const PATHS = {
      net: ['v8>bind', 'bind>sock', 'loop>epoll', 'sock>epoll', 'epoll>loop', 'loop>v8'],
      file: ['v8>bind', 'bind>pool', 'pool>sock', 'pool>epoll', 'epoll>loop', 'loop>v8'],
      gc: ['v8>gc', 'v8>jit'],
    };
    const PHASES = ['timers', 'poll', 'check'], SIDE = { 'v8>bind': 'down', 'bind>pool': 'left', 'v8>gc': 'left', 'loop>epoll': 'left' };
    const key = PATHS[root.dataset.path] ? root.dataset.path : 'net', steps = PATHS[key], phase = key === 'gc' ? '' : 'poll';
    hwa.scene(root, {
      height: 312,
      still: tourStill(steps.length),
      frame: (ctx, w, h, time, say) => {
        const s = tour(time, steps.length), R = w - 18, g = 24, ix = 12, bw = (R - 2 * ix - 2 * g) / 3, col = (i) => ix + i * (bw + g), cx = (i) => col(i) + bw / 2;
        const poolX = col(1) - ix, ww = (R - poolX - 34) / 4, gw = (poolX - 28) / 2;
        const workers = [0, 1, 2, 3].map((i) => ({ x: poolX + 8 + i * (ww + 6), y: 238, w: ww, h: 40, t: w < 480 ? `워커${i + 1}` : `워커 ${i + 1}`, size: 11 }));
        const B = {
          v8: { x: col(0), y: 58, w: bw, h: 62, t: 'V8', s: 'JS 실행' },
          loop: { x: col(1), y: 58, w: bw, h: 62, t: '이벤트 루프' },
          bind: { x: col(2), y: 58, w: bw, h: 62, t: 'C++ 바인딩', s: 'net, fs, http' },
          epoll: { x: col(1), y: 168, w: bw, h: 44, t: 'epoll', s: '감시 목록' },
          sock: { x: col(2), y: 168, w: bw, h: 44, t: '소켓, 파일', s: '커널 버퍼' },
          gc: { x: 8, y: 238, w: gw, h: 40, t: 'GC' },
          jit: { x: 14 + gw, y: 238, w: gw, h: 40, t: 'JIT' },
          pool: workers[3],
        };
        const wx = B.pool.x + ww / 2, gcx = B.gc.x + gw / 2, jitx = B.jit.x + gw / 2;
        const P = {
          'v8>bind': [[cx(0), 120], [cx(0), 128], [cx(2) - 14, 128], [cx(2) - 14, 120]],
          'bind>sock': [[cx(2) + 10, 120], [cx(2) + 10, 168]],
          'loop>epoll': [[cx(1) - 10, 120], [cx(1) - 10, 168]],
          'sock>epoll': [[col(2), 190], [col(1) + bw, 190]],
          'epoll>loop': [[cx(1) + 10, 168], [cx(1) + 10, 120]],
          'loop>v8': [[col(1), 89], [col(0) + bw, 89]],
          'bind>pool': [[col(2) + bw, 89], [w - 8, 89], [w - 8, 258], [R, 258]],
          'pool>sock': [[wx, 238], [wx, 212]],
          'pool>epoll': [[wx - 16, 238], [wx - 16, 222], [cx(1) + 22, 222], [cx(1) + 22, 212]],
          'v8>gc': [[cx(0) - 8, 120], [cx(0) - 8, 224], [gcx, 224], [gcx, 238]],
          'v8>jit': [[cx(0) + 8, 120], [cx(0) + 8, 228], [jitx, 228], [jitx, 238]],
        };
        const lit = new Set(steps.flatMap((k) => k.split('>')));
        T(ctx, 'Node.js 프로세스', w, 11, { align: 'right', base: 'middle' });
        grp(ctx, 0, 34, R, 100, '메인 스레드', 49);
        ['v8', 'loop', 'bind'].forEach((k) => card(ctx, B[k], { lit: lit.has(k), fill: k === 'v8' ? JSFILL : '#fff', stroke: k === 'v8' ? JSLINE : U.grid }));
        const L = B.loop;
        ctx.font = U.font(11, 600);
        const chips = PHASES.map((p) => ctx.measureText(p).width + 12), cw = chips.reduce((a, b) => a + b, 0) + 8;
        if (cw < L.w - 12) {
          let x = L.x + (L.w - cw) / 2;
          PHASES.forEach((p, i) => {
            ctx.beginPath(); ctx.roundRect(x, L.y + 37, chips[i], 18, 8);
            ctx.fillStyle = p === phase ? '#d0ebff' : U.cell; ctx.fill();
            C.text(ctx, p, x + chips[i] / 2, L.y + 46.5, { size: 11, weight: 600, color: p === phase ? DBLUE : SUB, align: 'center', base: 'middle' });
            x += chips[i] + 4;
          });
        } else if (phase) C.text(ctx, `${phase} 단계`, L.x + L.w / 2, L.y + 46, { size: 11, weight: 700, color: DBLUE, align: 'center', base: 'middle' });
        ctx.save(); ctx.setLineDash([4, 4]); C.line(ctx, [[0, 146], [R, 146]], '#ced4da', 1); ctx.restore();
        T(ctx, '커널', 0, 162, { weight: 700 });
        ['epoll', 'sock'].forEach((k) => card(ctx, B[k], { lit: lit.has(k), fill: U.cell }));
        grp(ctx, 0, 228, poolX - 6, 78, 'V8 헬퍼', 298);
        grp(ctx, poolX, 228, R - poolX, 78, 'libuv 스레드 풀', 298);
        ['gc', 'jit'].forEach((k) => card(ctx, B[k], { lit: lit.has(k) }));
        workers.forEach((wk, i) => (i === 3 && key === 'file' ? card(ctx, { ...wk, s: 'read' }, { lit: true, fill: '#fff4e6', sc: ORANGE }) : card(ctx, wk, { lit: i === 3 && lit.has('pool') })));
        steps.forEach((k, j) => C.arrow(ctx, P[k], 1, segColor(s, j), { width: 2 }));
        const gap = col(1) + bw + g / 2, BADGE = { 'pool>epoll': [[gap, 222], [gap + 1, 222]] };
        steps.forEach((k, j) => badge(ctx, BADGE[k] || P[k], j + 1, SIDE[k], k === 'v8>bind' ? 0.25 : 0.5, numColor(s, j)));
        dotOn(ctx, P[steps[s.i]], s);
        say(`Node.js 프로세스 구성 위에 번호 붙은 경로 ${steps.length}개: ${steps.join(', ')}`);
      },
    });
  });

  // One DB query as a sequence diagram: the JS thread works only at the two ends and waits in epoll_wait in between.
  document.querySelectorAll('[data-figure="cpu-request-flow"]').forEach((root) => {
    const lanes = [['JS 스레드', '이벤트 루프'], ['epoll', '감시 목록'], ['소켓', '송수신 큐'], ['MySQL', ':3306']];
    const acts = [[0, 108, 146, 'run'], [2, 120, 146], [3, 140, 256], [1, 168, 304, 'watch'], [0, 176, 296, 'wait'], [2, 256, 286], [0, 312, 346, 'run']];
    const arrows = [[0, 2, 124, 'write(21, 쿼리)'], [2, 3, 140, '쿼리 전송'], [0, 1, 164, 'epoll_wait'], [3, 2, 256, '응답 패킷', 'dash'], [2, 1, 280, 'fd 21 준비됨'], [1, 0, 304, 'wake_up', 'wake']];
    const steps = [['1. 보냄', 108, 160], ['2. 대기', 160, 256], ['3. 도착', 256, 296], ['4. 깨움', 296, 312], ['5. 콜백', 312, 352]];
    hwa.scene(root, {
      height: 364,
      still: 7,
      frame: (ctx, w, h, time, say) => {
        // Time flows down: a cursor sweeps y 100 to 356 over 7s, bars are cut at it, each message grows over 24px.
        const cy = 100 + sweep(time, 7) * 256, small = w < 480, x0 = small ? 46 : 56, lw = (w - x0) / 4, LX = (i) => x0 + lw * (i + 0.5), m = small ? 2 : 8;
        T(ctx, 'DB 쿼리, fd 21', w, 11, { align: 'right', base: 'middle' });
        grp(ctx, LX(1) - lw / 2 + 2, 26, lw * 2 - 4, 334, '커널', 41);
        lanes.forEach(([t, s], i) => {
          card(ctx, { x: LX(i) - lw / 2 + m, y: 50, w: lw - 2 * m, h: 44, t, s: small && i === 0 ? '' : s, size: small ? 11 : 12 }, { fill: i === 0 ? JSFILL : '#fff', stroke: i === 0 ? JSLINE : U.grid });
          ctx.save(); ctx.setLineDash([3, 4]); C.line(ctx, [[LX(i), 94], [LX(i), 356]], '#ced4da', 1); ctx.restore();
        });
        steps.forEach(([label, a, b]) => { if (cy >= a) T(ctx, label, 0, (a + b) / 2, { weight: 700, color: INK, base: 'middle' }); });
        clipY(ctx, cy, () => acts.forEach(([lane, a, b, kind]) => {
          const x = LX(lane);
          if (kind === 'wait') {
            const sw = Math.min(lw - 10, 80);
            ctx.fillStyle = U.cell; ctx.fillRect(x - sw / 2, a, sw, b - a);
            note(ctx, '대기', x, (a + b) / 2 - 9, SUB);
            note(ctx, 'CPU 0', x, (a + b) / 2 + 9, DBLUE);
            return;
          }
          ctx.fillStyle = kind === 'run' ? U.blue : kind === 'watch' ? '#e9ecef' : '#fff';
          ctx.fillRect(x - 6, a, 12, b - a);
          ctx.strokeStyle = kind === 'run' ? U.blue : '#adb5bd'; ctx.lineWidth = 1;
          ctx.strokeRect(x - 5.5, a + 0.5, 11, b - a - 1);
        }));
        arrows.forEach(([from, to, ay, label, style]) => {
          const dir = Math.sign(LX(to) - LX(from)), color = style === 'wake' ? U.blue : '#495057', k = hwa.smooth((cy - ay) / 24);
          if (k <= 0) return;
          C.arrow(ctx, [[LX(from) + dir * 7, ay], [LX(to) - dir * 7, ay]], k, color, { dash: style === 'dash' ? [4, 3] : null });
          ctx.globalAlpha = k;
          C.text(ctx, label, (LX(from) + LX(to)) / 2, ay - 6, { size: 11, weight: 600, color: style === 'wake' ? DBLUE : INK, align: 'center' });
          ctx.globalAlpha = 1;
        });
        if (cy < 356) cursorY(ctx, cy, x0, w);
        say('JS 스레드는 쿼리를 보낼 때와 콜백을 실행할 때만 CPU를 쓰고 그사이 epoll_wait에서 대기한다.');
      },
    });
  });

  // One core without (data-scene 1) or with SMT (data-scene 2): A and B each compute, then wait on memory. Ratios are illustrative.
  document.querySelectorAll('[data-figure="cpu-ht"]').forEach((root) => {
    const SPAN = 100, TONE = { A: U.blue, B: U.purple };
    const HALVES = [
      { title: '하이퍼스레딩 없음', sub: '코어 1개 = 논리 CPU 1개', slots: [['논리 CPU 0', 'A, 이어서 B']],
        run: { A: [[0, 15], [30, 45]], B: [[64, 79], [94, 100]] },
        mem: { A: [[15, 30], [45, 60]], B: [[79, 94]] }, queue: { A: [[60, 100]], B: [[0, 64]] }, sw: [60, 64], busy: '약 50%' },
      { title: '하이퍼스레딩', sub: '코어 1개 = 논리 CPU 2개', slots: [['논리 CPU 0', 'A'], ['논리 CPU 1', 'B']],
        run: { A: [[0, 15], [30, 45], [60, 75], [90, 100]], B: [[20, 32], [50, 58], [78, 90]] },
        mem: { A: [[15, 30], [45, 60], [75, 90]], B: [[0, 20], [32, 50], [58, 78], [90, 100]] }, queue: {}, busy: '약 85%' },
    ];
    const union = (h) => { const all = [...h.run.A, ...h.run.B, ...(h.sw ? [h.sw] : [])].sort((a, b) => a[0] - b[0]), out = [];
      all.forEach(([a, b]) => { const l = out[out.length - 1]; if (l && a <= l[1]) l[1] = Math.max(l[1], b); else out.push([a, b]); }); return out; };
    const gaps = (u) => { const g = []; let x = 0; u.forEach(([a, b]) => { if (a > x) g.push([x, a]); x = b; }); if (x < SPAN) g.push([x, SPAN]); return g; };
    // t (0..SPAN) cuts the lanes and the core row at a moving cursor; the busy note shows once it reaches the end.
    const half = (ctx, h, ox, oy, hw, t) => {
      C.text(ctx, h.title, ox, oy + 12, { size: 13, weight: 700, color: INK });
      T(ctx, h.sub, ox, oy + 30);
      const sy = oy + 42, gap = 6, sw = (hw - gap * (h.slots.length - 1)) / h.slots.length;
      h.slots.forEach(([name, who], i) => {
        const x = ox + i * (sw + gap);
        C.box(ctx, x, sy, sw, 34, { fill: U.plot });
        T(ctx, name, x + 8, sy + 17, { weight: 700, base: 'middle' });
        C.text(ctx, `스레드 ${who}`, x + sw - 10, sy + 17, { size: 11, weight: 700, color: who.length > 1 ? INK : TONE[who], align: 'right', base: 'middle' });
      });
      const lx = ox + 50, rx = ox + hw, X = (v) => lx + (v / SPAN) * (rx - lx), L = { A: sy + 60, B: sy + 88, core: sy + 122 };
      ['A', 'B'].forEach((id) => T(ctx, `스레드 ${id}`, ox, L[id], { weight: 700, color: TONE[id], base: 'middle' }));
      T(ctx, '코어', ox, L.core, { weight: 700, color: INK, base: 'middle' });
      C.box(ctx, lx, L.core - 10, rx - lx, 20, { r: 4 });
      clip(ctx, X(t), () => ['A', 'B'].forEach((id) => {
        (h.mem[id] || []).forEach(([a, b]) => C.dashed(ctx, X(a), L[id], X(b), L[id], '#868e96'));
        (h.queue[id] || []).forEach(([a, b]) => { ctx.fillStyle = '#ffd8a8'; ctx.fillRect(X(a), L[id] - 3, X(b) - X(a), 6); });
        h.run[id].forEach(([a, b]) => { ctx.fillStyle = TONE[id]; ctx.beginPath(); ctx.roundRect(X(a), L[id] - 8, X(b) - X(a), 16, 3); ctx.fill(); });
      }));
      clip(ctx, X(t), () => {
        ['A', 'B'].forEach((id) => h.run[id].forEach(([a, b]) => { ctx.fillStyle = TONE[id]; ctx.fillRect(X(a), L.core - 9, X(b) - X(a), 18); }));
        if (h.sw) { ctx.fillStyle = U.red; ctx.fillRect(X(h.sw[0]), L.core - 9, X(h.sw[1]) - X(h.sw[0]), 18); }
        gaps(union(h)).forEach(([a, b]) => { ctx.fillStyle = C.hatch(ctx, '#adb5bd'); ctx.fillRect(X(a), L.core - 9, X(b) - X(a), 18); });
      });
      if (t < SPAN) cursorX(ctx, X(t), L.A - 12, L.core + 12);
      else note(ctx, `코어 사용 ${h.busy}`, lx, L.core + 26, h.sw ? ORANGE : DBLUE, 'left', 13);
      // Legend: one swatch per mark, wrapping to a second line on a phone.
      const items = [['계산', (x, y) => { ctx.fillStyle = U.blue; ctx.fillRect(x, y - 6, 14, 12); }],
        ['메모리 대기', (x, y) => C.dashed(ctx, x, y, x + 14, y, '#868e96')]];
      if (h.queue.A) items.push(['차례 대기', (x, y) => { ctx.fillStyle = '#ffd8a8'; ctx.fillRect(x, y - 3, 14, 6); }]);
      if (h.sw) items.push(['교체', (x, y) => { ctx.fillStyle = U.red; ctx.fillRect(x, y - 6, 14, 12); }]);
      items.push(['코어 대기', (x, y) => { ctx.fillStyle = C.hatch(ctx, '#adb5bd'); ctx.fillRect(x, y - 6, 14, 12); }]);
      let x = ox, y = L.core + 52;
      ctx.font = U.font(11);
      items.forEach(([s, draw]) => {
        const iw = 20 + ctx.measureText(s).width + 14;
        if (x + iw > ox + hw && x > ox) { x = ox; y += 20; }
        draw(x, y); T(ctx, s, x + 20, y, { base: 'middle' }); ctx.font = U.font(11);
        x += iw;
      });
    };
    const hf = HALVES[root.dataset.scene === '2' ? 1 : 0];
    hwa.scene(root, {
      height: (w) => (w < 480 ? 248 : 228),
      still: 6,
      frame: (ctx, w, h, time, say) => {
        half(ctx, hf, 0, 0, w, sweep(time, 6) * SPAN);
        say(hf.sw ? '하이퍼스레딩이 없으면 스레드 A가 메모리를 기다리는 동안 코어가 대기한다.' : '하이퍼스레딩이면 A가 기다리는 중에 스레드 B가 계산한다.');
      },
    });
  });

  // CPU model names split into columns: each part of the name above what it means.
  document.querySelectorAll('[data-figure="cpu-model-name"]').forEach((root) => {
    const ROWS = [
      [['Intel Core', '브랜드', 'PC용'], ['i9', '등급', 'i3 < i5 < i7 < i9'], ['12', '세대', '12세대'], ['900', '모델 번호', '클수록 상위'], ['K', '접미사', '배수 잠금 해제']],
      [['Intel Xeon', '브랜드', '서버용'], ['Gold', '등급', 'Silver < Gold < Platinum'], ['6', '등급 숫자', '5, 6은 Gold'], ['3', '세대', '3세대'], ['38', '모델 번호', '클수록 상위']],
      [['AMD EPYC', '브랜드', '서버용'], ['9654', '모델 번호', '9004 시리즈(4세대), 코어 96개, 스레드 192개']],
    ];
    // shortcut: row height is fixed at load from the width (notes wrap to three lines on a phone).
    const STEPS = ROWS.flat().length, RH = root.clientWidth < 480 ? 136 : 106, MONO = '"JetBrains Mono", ui-monospace, monospace';
    hwa.scene(root, {
      height: ROWS.length * RH - 12,
      still: STEPS * 0.5 + 1,
      // Name parts appear one by one, row by row, each with its meaning below.
      frame: (ctx, w, h, time) => {
        const at = time % (STEPS * 0.5 + 2.5);
        let idx = 0;
        ROWS.forEach((row, r) => {
          const y = r * RH, nameSize = w < 480 ? 14 : 17;
          ctx.font = `700 ${nameSize}px ${MONO}`;
          const want = row.map(([t]) => Math.max(ctx.measureText(t).width + 20, w < 480 ? 58 : 84)), sum = want.reduce((a, b) => a + b, 0);
          const cols = want.map((x) => (x / sum) * w);
          let x = 0;
          row.forEach(([t, label, sub], i) => {
            const cw = cols[i], cx = x + cw / 2, k = hwa.smooth((at / 0.5 - idx++) / 0.8);
            if (k <= 0) { x += cw; return; }
            ctx.globalAlpha = k;
            C.box(ctx, x + 2, y, cw - 4, 34, { fill: i ? U.accentSoft : U.plot, stroke: i ? U.accentLine : U.grid, r: 6 });
            ctx.font = `700 ${nameSize}px ${MONO}`;
            ctx.fillStyle = i ? DBLUE : SUB; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
            ctx.fillText(t, cx, y + 17.5);
            if (i) { ctx.save(); ctx.setLineDash([3, 3]); C.line(ctx, [[x, y + 2], [x, y + RH - 26]], '#ced4da', 1); ctx.restore(); }
            C.text(ctx, label, cx, y + 53, { size: 12, weight: 700, color: INK, align: 'center' });
            C.wrap(ctx, sub, cx, y + 71, cw - 8, { size: 11, weight: 400, color: SUB });
            ctx.globalAlpha = 1;
            x += cw;
          });
        });
      },
    });
  });

  // ---- One frame for a request's path to a vCPU: pod threads, kernel run queue, scheduler, quota, cores. Overview and alternatives share it.
  const cxOf = (b) => b.x + b.w / 2, cyOf = (b) => b.y + b.h / 2;
  const HW = 206, KY = 128;
  const frameOf = (w) => {
    const small = w < 480, x0 = small ? 50 : 104, ix = x0 + 8, iw = w - x0 - 16;
    const mw = small ? 78 : 130, hw = small ? 66 : 130, kw = small ? 60 : 110, gq = small ? 10 : 36, cw = (iw - 2 * gq) / 3;
    const kcard = (i, t, s) => ({ x: ix + i * (cw + gq), y: KY, w: cw, h: 58, t, s });
    const n = small ? 3 : 6, corew = (iw - (n - 1) * 6) / n, vw = (corew - 16) / 2;
    const cores = Array.from({ length: n }, (_, i) => ({ x: ix + i * (corew + 6), y: HW + 22, w: corew, h: 60 }));
    return {
      small, x0, ix, cores,
      vcpus: cores.flatMap((c, i) => [0, 1].map((j) => ({ x: c.x + 6 + j * (vw + 4), y: c.y + 6, w: vw, h: 32, t: String(i * 2 + j), size: 12, core: i }))),
      RQ: { x: 0, y: 52, w: x0 - (small ? 12 : 30), h: 40, t: '요청' },
      POD: { x: ix, y: 26, w: mw + hw + 22, h: 74 },
      MAIN: { x: ix + 8, y: 52, w: mw, h: 40, t: '메인 스레드', s: small ? '' : '이벤트 루프' },
      HELP: { x: ix + 14 + mw, y: 52, w: hw, h: 40, t: small ? '헬퍼' : '헬퍼 스레드', s: small ? '' : 'GC, 스레드 풀' },
      KUB: { x: w - 8 - kw, y: 52, w: kw, h: 40, t: 'kubelet', s: small ? '' : 'request, limit 전달' },
      Q: kcard(0, '실행 대기열', ''), S: kcard(1, '스케줄러', 'cpu.weight'), T: kcard(2, '쿼터', 'cpu.max'),
    };
  };
  const nearestV = (F, x) => F.vcpus.reduce((a, v) => (Math.abs(cxOf(v) - x) < Math.abs(cxOf(a) - x) ? v : a));
  // Draws groups, the config and helper lines, the numbered request path and then the cards on top.
  // o: pod label, hardware label, card overrides, kernel notes, which vCPUs light up, and skip4 to drop the quota step.
  // s is the tour state: the request dot runs the numbered segments in order.
  const drawFrame = (ctx, w, F, o = {}, s = { i: -1, k: 1 }) => {
    const { RQ, MAIN, HELP, KUB, Q, S, T: QT } = F, v = nearestV(F, cxOf(o.skip4 ? S : QT)), xq = cxOf(Q), kx = cxOf(KUB), qr = Q.x + Q.w - 10;
    const bottom = F.cores[0].y + F.cores[0].h + 8;
    grp(ctx, F.x0, 0, w - F.x0, bottom, '노드');
    grp(ctx, F.POD.x, F.POD.y, F.POD.w, F.POD.h, o.pod || '파드: Node.js');
    ctx.save(); ctx.setLineDash([4, 4]);
    C.line(ctx, [[F.ix, 112], [w - 8, 112]], '#ced4da', 1); C.line(ctx, [[F.ix, HW], [w - 8, HW]], '#ced4da', 1);
    ctx.restore();
    T(ctx, '커널', F.ix + 2, 112 + 15, { weight: 700 });
    T(ctx, F.small ? '하드웨어' : '하드웨어: 코어 6개, 코어마다 vCPU 2개', F.ix + 2, HW + 15, { weight: 700 });
    if (o.hw) note(ctx, F.small ? o.hwSmall : o.hw, w, bottom + 16, o.hwColor, 'right');
    F.cores.forEach((c, i) => grp(ctx, c.x, c.y, c.w, c.h, o.coreLabel?.(i, v) || `코어 ${i}`, c.y + c.h - 8));
    ctx.save(); ctx.setLineDash([4, 3]);
    C.line(ctx, [[kx, KUB.y + KUB.h], [kx, QT.y]], U.muted, 1);
    C.line(ctx, [[kx, 104], [cxOf(S), 104], [cxOf(S), S.y]], U.muted, 1);
    ctx.restore();
    C.arrow(ctx, HELP.x + 10 <= qr ? [[HELP.x + 10, 92], [HELP.x + 10, Q.y]] : [[HELP.x + 14, 92], [HELP.x + 14, 104], [qr, 104], [qr, Q.y]], 1, '#adb5bd', { width: 1.2 });
    const req = [
      [1, [[RQ.x + RQ.w, cyOf(MAIN)], [MAIN.x, cyOf(MAIN)]], [(RQ.x + RQ.w + MAIN.x) / 2, cyOf(MAIN) - 14]],
      [2, [[xq, MAIN.y + MAIN.h], [xq, Q.y]], [xq - 14, 104]],
      [3, [[Q.x + Q.w, cyOf(Q)], [S.x, cyOf(Q)]], [(Q.x + Q.w + S.x) / 2, Q.y - 10]],
      [4, [[S.x + S.w, cyOf(Q)], [QT.x, cyOf(Q)]], [(S.x + S.w + QT.x) / 2, Q.y - 10]],
      [5, [[cxOf(v), (o.skip4 ? S : QT).y + 58], [cxOf(v), v.y]], [cxOf(v) - 14, HW - 2]],
    ].filter(([n]) => !(o.skip4 && n === 4));
    req.forEach(([, p], j) => C.arrow(ctx, p, 1, s.i < 0 || j <= s.i ? U.blue : '#ced4da', { width: 2 }));
    card(ctx, RQ);
    card(ctx, { ...MAIN, ...o.main }, { fill: JSFILL, stroke: o.mainStroke || JSLINE, sc: o.main ? RED : null });
    card(ctx, { ...HELP, ...o.help }, { stroke: o.helpStroke, sc: o.help ? RED : null });
    card(ctx, KUB);
    const kn = o.notes || {};
    card(ctx, { ...Q, ...kn.Q }, { fill: U.cell });
    card(ctx, { ...S, ...kn.S }, { fill: U.cell });
    card(ctx, { ...QT, ...(typeof o.quota === 'function' ? o.quota(F) : o.quota), ...kn.T }, { fill: o.quota ? '#fff' : U.cell, dash: o.quota ? [4, 3] : null, dim: !!o.quota });
    const lit = o.lit ? o.lit(v, F) : [v];
    F.vcpus.forEach((c) => card(ctx, c, { lit: lit.includes(c), dim: !!o.dimOthers && !lit.includes(c) }));
    req.forEach(([n, , [x, y]], j) => num(ctx, x, y, n, numColor(s, j)));
    if (s.i >= 0) dotOn(ctx, req[s.i][1], s);
  };
  const frameFig = (id, o, aria) => document.querySelectorAll(`[data-figure="${id}"]`).forEach((root) => {
    const n = o.skip4 ? 4 : 5;
    hwa.scene(root, { height: HW + 92 + (o.hw ? 26 : 0), still: tourStill(n), frame: (ctx, w, h, time, say) => { drawFrame(ctx, w, frameOf(w), o, tour(time, n)); say(aria); } });
  });

  frameFig('cpu-overview', {
    notes: { Q: { n: '차례 대기', nc: ORANGE }, T: { n: '바닥나면 멈춤', nc: RED } },
  }, '요청이 vCPU에 오르는 다섯 단계: 1 요청이 메인 스레드를 깨움, 2 실행 대기열에 섬, 3 스케줄러가 weight로 고름, 4 쿼터 확인, 5 vCPU에서 실행. 점선은 kubelet이 cgroup 파일에 값을 적는 경로.');
  frameFig('cpu-nolimit', {
    skip4: true, quota: (F) => ({ t: '쿼터 없음', s: F.small ? 'max' : 'cpu.max = max' }),
    help: { s: '워커 12개' }, helpStroke: U.red,
    lit: (v, F) => F.vcpus,
  }, 'limit을 빼면 쿼터 단계가 사라져 스케줄러가 고른 스레드가 바로 vCPU에 오른다. 대신 런타임이 노드의 vCPU 12개를 보고 워커를 12개 띄운다.');
})();
