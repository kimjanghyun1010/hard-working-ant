// ClickHouse post: column reads, parts and merges, intake spool, sparse index, TTL and rollups, query isolation, replication.
(() => {
  const U = hwa.ui, C = hwa.cv, TAU = Math.PI * 2;
  const ease = (t, a, b) => hwa.smooth((t - a) / (b - a));
  const lin = (t, a, b) => Math.max(0, Math.min(1, (t - a) / (b - a)));
  const mix = (p, q, k) => [p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k];
  const tw = (ctx, s, size, weight = 400) => { ctx.font = U.font(size, weight); return ctx.measureText(s).width; };
  const BLUE = ['#dbeafe', '#1d4ed8', '#93c5fd'], ORANGE = ['#fef3c7', '#b45309', '#fcd34d'], GREEN = ['#dcfce7', '#15803d', '#86efac'];
  const RED = ['#fee2e2', '#dc2626', '#fca5a5'], PURPLE = ['#ede9fe', '#6d28d9', '#c4b5fd'];
  const WHITE = ['#fff', U.text, U.grid], LINE = '#cbd5e1';
  const each = (id, fn) => document.querySelectorAll(`[data-figure="clickhouse-${id}"]`).forEach(fn);
  const num = (n) => Math.round(n).toLocaleString('en-US');
  // Chip centred at (x, y). col = [bg, fg, line].
  const tag = (ctx, s, x, y, col, { w, a = 1, size = 10, dash, h = 18 } = {}) => {
    if (a <= 0) return 0;
    const cw = w || tw(ctx, s, size, 600) + 14;
    ctx.save();
    ctx.globalAlpha = Math.min(1, a);
    ctx.beginPath();
    ctx.roundRect(x - cw / 2 + 0.5, y - h / 2 + 0.5, cw - 1, h - 1, 5);
    ctx.fillStyle = col[0];
    ctx.fill();
    if (dash) ctx.setLineDash(dash);
    ctx.strokeStyle = col[2];
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.setLineDash([]);
    C.text(ctx, s, x, y + 0.5, { size, weight: 600, color: col[1], align: 'center', base: 'middle' });
    ctx.restore();
    return cw;
  };
  const dot = (ctx, [x, y], color = U.blue, r = 3) => { ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fillStyle = color; ctx.fill(); };
  const at = (pts, k) => C.pathAt(pts, k).pop();
  const fade = (ctx, a, draw) => { if (a <= 0) return; ctx.save(); ctx.globalAlpha = Math.min(1, a); draw(); ctx.restore(); };
  const lit2 = (ctx, b, color = U.accent) => { ctx.beginPath(); ctx.roundRect(b.x + 1, b.y + 1, b.w - 2, b.h - 2, 7); ctx.strokeStyle = color; ctx.lineWidth = 2; ctx.stroke(); ctx.lineWidth = 1; };
  // Box with a name and a second line; col = [bg, fg, line].
  const unit = (ctx, b, name, sub, { col = WHITE, dash, lit, size = 11, subSize = 10, subColor = U.muted } = {}) => {
    C.box(ctx, b.x, b.y, b.w, b.h, { fill: col[0], stroke: col[2], dash, r: 7 });
    if (lit) lit2(ctx, b);
    const cy = b.y + b.h / 2;
    C.text(ctx, name, b.x + b.w / 2, sub ? cy - 7 : cy, { size, weight: 600, color: col[1], align: 'center', base: 'middle' });
    if (sub) C.text(ctx, sub, b.x + b.w / 2, cy + 9, { size: subSize, color: subColor, align: 'center', base: 'middle' });
  };
  // Only the broken part is painted: red face and hatch under a dashed red border.
  const hatchBox = (ctx, b) => {
    ctx.beginPath(); ctx.roundRect(b.x, b.y, b.w, b.h, 7);
    ctx.fillStyle = RED[0]; ctx.fill(); ctx.fillStyle = C.hatch(ctx, '#fecaca'); ctx.fill();
    C.box(ctx, b.x, b.y, b.w, b.h, { fill: 'transparent', stroke: RED[1], dash: [3, 3], r: 7 });
  };
  const hatchRect = (ctx, x, y, w, h) => {
    if (w <= 0) return;
    ctx.fillStyle = RED[0]; ctx.fillRect(x, y, w, h);
    ctx.fillStyle = C.hatch(ctx, '#fca5a5'); ctx.fillRect(x, y, w, h);
  };

  each('columns', (root) => {
    const SEC = 6, HOLD = 2, S = hwa.loopScenes(SEC, HOLD, 2), R = 5;
    const NAMES = ['time', 'service', 'trace_id', 'duration', 'status', 'attrs'], SHORT = ['time', 'svc', 'id', 'dur', 'st', 'attr'], USE = [0, 1, 3];
    const notes = [
      '행 지향 저장: 한 행의 열이 붙어 있어 세 열만 쓰는 집계도 30칸을 전부 읽는다.',
      '컬럼 저장: 열마다 파일이 따로라 time, service, duration 세 파일의 15칸만 읽는다.',
    ];
    hwa.scene(root, {
      height: 262, still: S.at(1) + SEC, scenes: S, notes,
      frame: (ctx, w, h, time, say) => {
        const { i, t } = hwa.loop(time, SEC, HOLD, 2), small = w < 480, col = i === 1;
        const qw = small ? 88 : 150, gap = small ? 16 : 36, gw = w - qw - gap, cg = small ? 3 : 6, cw = (gw - 5 * cg) / 6, ch = 22, rg = 4, gy = 58;
        const order = col ? USE.flatMap((c) => [...Array(R)].map((_, r) => [r, c])) : [...Array(R * 6)].map((_, k) => [Math.floor(k / 6), k % 6]);
        const k = lin(t, 0.4, 4.4), n = Math.floor(k * order.length), read = new Set(order.slice(0, n).map(([r, c]) => r * 6 + c));
        const cx = (c) => c * (cw + cg), cy = (r) => gy + r * (ch + rg), bottom = cy(R) - rg;
        C.pill(ctx, 0, 0, col ? '컬럼 저장' : '행 지향 저장');
        C.text(ctx, `읽은 칸 ${n}/30`, w, 11, { size: 11, weight: 700, color: !col && n > 15 ? ORANGE[1] : U.text, align: 'right', base: 'middle' });
        NAMES.forEach((s, c) => C.text(ctx, small ? SHORT[c] : s, cx(c) + cw / 2, 46, { size: small ? 9 : 10, weight: USE.includes(c) ? 700 : 400, color: USE.includes(c) ? U.text : U.muted, align: 'center', base: 'middle' }));
        // File boundaries: one file per row in row storage, one per column in column storage.
        ctx.strokeStyle = LINE;
        for (let j = 0; j < (col ? 6 : R); j++) {
          ctx.beginPath();
          if (col) ctx.roundRect(cx(j) - 2.5, gy - 2.5, cw + 5, bottom - gy + 5, 5);
          else ctx.roundRect(-0.5 + 1, cy(j) - 2.5, gw - 1, ch + 5, 5);
          ctx.stroke();
        }
        for (let r = 0; r < R; r++) for (let c = 0; c < 6; c++) {
          const x = cx(c), y = cy(r), use = USE.includes(c), got = read.has(r * 6 + c);
          if (got) C.box(ctx, x, y, cw, ch, { fill: use ? BLUE[2] : ORANGE[0], stroke: use ? BLUE[2] : ORANGE[2], r: 3 });
          else C.box(ctx, x, y, cw, ch, { fill: col && !use ? '#fff' : U.cell, stroke: col && !use ? U.grid : U.cell, dash: col && !use ? [2, 2] : null, r: 3 });
        }
        if (n < order.length && t > 0.4) { const [r, c] = order[n]; C.box(ctx, cx(c) - 1, cy(r) - 1, cw + 2, ch + 2, { fill: 'transparent', stroke: U.accent, r: 4 }); }
        C.text(ctx, col ? '열마다 .bin 파일 하나' : '파일 하나에 행을 차례로 이어 붙임', 0, bottom + 16, { size: 10, base: 'middle' });
        C.legend(ctx, 0, bottom + 36, [['필요한 값', BLUE[2]], ['버리는 값', ORANGE[2]]]);
        // Query box with values streaming in while the scan runs.
        const Q = { x: gw + gap, y: 40, w: qw, h: bottom - 40 };
        C.box(ctx, Q.x, Q.y, Q.w, Q.h, { r: 8 });
        if (t > 0.4 && t < 4.4) lit2(ctx, Q);
        const qx = Q.x + Q.w / 2;
        C.text(ctx, '쿼리 실행', qx, Q.y + 18, { size: 11, weight: 700, color: U.text, align: 'center', base: 'middle' });
        ['avg(duration)', 'GROUP BY', 'service'].forEach((s, j) => C.text(ctx, s, qx, Q.y + 44 + j * 16, { size: small ? 9 : 10, align: 'center', base: 'middle' }));
        if (t > 0.4 && t < 4.4) for (let j = 0; j < 4; j++) {
          const p = (t * 1.1 + j / 4) % 1;
          dot(ctx, mix([gw + 3, gy + 20 + j * 26], [Q.x - 3, gy + 20 + j * 26], p), !col && j % 2 ? ORANGE[2] : U.blue, 2.6);
        }
        if (t >= 4.4) tag(ctx, '결과 완료', qx, Q.y + Q.h - 22, BLUE, { a: ease(t, 4.4, 4.8), size: 10 });
        C.stamp(ctx, w / 2, 244, col ? '쓰는 열 3개, 15칸만 읽음' : '안 쓰는 열까지 30칸 읽음', col ? 'info' : 'warn', (t - 4.6) / 0.4);
        say(notes[i]);
      },
    });
  });

  each('parts', (root) => {
    const T = 7, THROW = 1.5 + 2004 / 400;
    const notes = [
      '100행씩 초당 100번: INSERT마다 파트가 생겨 1,000개에서 지연이 걸리고 3,000개를 넘자 Too many parts로 거부된다.',
      '1만 행씩 초당 1번: 같은 행 수인데 파트는 1초에 하나라 머지가 따라가며 열 개 안팎에 머문다.',
    ];
    // Active parts in the partition over run time r (simplified shape, not a measurement).
    const count = (m, r) => {
      if (m === 1) return 6 + Math.floor((r % 3.2) / 0.8);
      return r < 1.5 ? 6 + 660 * r : Math.min(3000, 996 + 400 * (r - 1.5));
    };
    hwa.scene(root, {
      height: 300, still: T + 0.5, notes, demo: { modes: ['100행씩 초당 100번', '1만 행씩 초당 1번'], sec: T + 0.5, hold: 2.5 },
      frame: (ctx, w, h, time, say, ui) => {
        const m = ui.mode, r = time - ui.runAt, rr = Math.min(r, T), small = w < 480, live = r < T;
        const p = count(m, rr), delay = m === 0 && p >= 1000, full = m === 0 && p >= 3000;
        const sent = 70000 * rr / T, lost = full ? 70000 * (rr - THROW) / T : 0;
        C.pill(ctx, 0, 0, m ? '1만 행씩 초당 1번' : '100행씩 초당 100번');
        C.text(ctx, `보낸 행 ${num(sent)}`, w, 11, { size: 11, weight: 700, color: U.text, align: 'right', base: 'middle' });
        if (lost > 0) C.text(ctx, `거부 ${num(lost)}`, w, 27, { size: 10, weight: 700, color: RED[1], align: 'right', base: 'middle' });
        const cw = small ? 54 : 80, gap = small ? 16 : 34, P = { x: cw + gap, y: 38, w: w - cw - gap, h: 112 };
        unit(ctx, { x: 0, y: 66, w: cw, h: 50 }, '수집기', 'INSERT', { size: small ? 10 : 11, subSize: 9 });
        C.text(ctx, m ? '1만 행씩' : '100행씩', cw / 2, 56, { size: 9, weight: 600, color: BLUE[1], align: 'center', base: 'middle' });
        C.line(ctx, [[cw, 91], [P.x, 91]], LINE, 1);
        if (full) hatchBox(ctx, P); else C.box(ctx, P.x, P.y, P.w, P.h, { r: 8 });
        C.text(ctx, '파티션 2026-11-18', P.x + 10, P.y + 15, { size: 10, weight: 600, color: full ? RED[1] : U.text, base: 'middle' });
        if (full) tag(ctx, 'Too many parts', P.x + P.w - 50, P.y + 15, RED, { size: 9, w: 92 });
        else if (delay) tag(ctx, 'INSERT 지연', P.x + P.w - 42, P.y + 15, ORANGE, { size: 9, w: 76 });
        const ix = P.x + 10, iy = P.y + 30, iw = P.w - 20;
        if (m === 0) {
          // One sliver per few parts: the field fills as the count heads to 3,000.
          const per = Math.floor(iw / 4), slots = per * 4, filled = Math.round((p / 3000) * slots);
          for (let s = 0; s < slots; s++) {
            const x = ix + (s % per) * 4, y = iy + Math.floor(s / per) * 14;
            ctx.fillStyle = s < filled ? (full ? RED[2] : delay && s >= slots / 3 ? ORANGE[2] : BLUE[2]) : U.cell;
            ctx.fillRect(x, y, 3, 11);
          }
        } else {
          const big = iw * 0.46, merging = rr > 0.8 && rr % 3.2 < 0.35;
          C.box(ctx, ix, iy, big, 53, { fill: BLUE[0], stroke: merging ? U.accent : BLUE[2], r: 4 });
          C.text(ctx, '머지된 파트', ix + big / 2, iy + 27, { size: 10, weight: 600, color: BLUE[1], align: 'center', base: 'middle' });
          const sw = Math.min(42, (iw - big - 8) / 4 - 4);
          for (let s = 0; s < p - 5; s++) {
            const x = ix + big + 8 + s * (sw + 4);
            C.box(ctx, x, iy + 12, sw, 30, { fill: BLUE[0], stroke: BLUE[2], r: 4 });
            if (sw > 26) C.text(ctx, '1만', x + sw / 2, iy + 27, { size: 9, color: BLUE[1], align: 'center', base: 'middle' });
          }
          if (merging) tag(ctx, '머지', ix + big / 2, iy - 1, PURPLE, { size: 9 });
        }
        C.text(ctx, '활성 파트', P.x + 10, P.y + P.h - 14, { size: 10, base: 'middle' });
        C.text(ctx, num(p), P.x + 64, P.y + P.h - 14, { size: 13, weight: 700, color: full ? RED[1] : delay ? ORANGE[1] : U.text, base: 'middle' });
        if (live) {
          if (m === 0) for (let j = 0; j < 9; j++) {
            const ph = (time * (delay ? 1.0 : 1.7) + j / 9) % 1, y = 91 + ((j * 7) % 11) - 5;
            dot(ctx, mix([cw + 3, y], [P.x - 3, y], ph), full ? U.red : U.blue, 2.4);
          } else {
            const ph = (rr % 0.8) / 0.6;
            if (ph < 1) dot(ctx, mix([cw + 4, 91], [P.x - 4, 91], ph), U.blue, 4.5);
          }
        }
        // Part count over time against the delay and throw thresholds.
        const x0 = small ? 40 : 46, gy = 186, gh = 62, gw = w - x0 - 2, X = (s) => x0 + (s / T) * gw;
        const Y = C.panel(ctx, x0, gy, gw, gh, { title: '활성 파트 수', right: '파티션 하나', max: 3300, ticks: [[0, '0'], [1000, '1,000'], [3000, '3,000']] });
        C.dashed(ctx, x0, Y(1000), x0 + gw, Y(1000), U.orange);
        C.dashed(ctx, x0, Y(3000), x0 + gw, Y(3000), U.red);
        C.text(ctx, '지연', x0 + gw - 4, Y(1000) - 5, { size: 9, weight: 700, color: ORANGE[1], align: 'right' });
        C.text(ctx, '거부', x0 + gw - 4, Y(3000) + 11, { size: 9, weight: 700, color: RED[1], align: 'right' });
        const pts = [];
        for (let s = 0; s <= rr; s += 0.05) pts.push([X(s), Y(count(m, s))]);
        pts.push([X(rr), Y(p)]);
        C.line(ctx, pts, U.blue, 1.8);
        if (full) hatchRect(ctx, X(THROW), gy + 1, X(rr) - X(THROW), Y(3000) - gy - 1);
        if (r >= T) C.stamp(ctx, w / 2, 280, m ? '파트 열 개 안팎, 거부 없음' : `Too many parts, ${num(lost)}행 거부`, m ? 'ok' : 'bad', (r - T) / 0.4);
        say(`${m ? '1만 행씩 초당 1번' : '100행씩 초당 100번'}. 활성 파트 ${num(p)}개.`);
      },
    });
  });

  each('spool', (root) => {
    const SEC = 5.5, HOLD = 1.8, S = hwa.loopScenes(SEC, HOLD, 3), N = 10;
    const notes = [
      '평소: intake는 받은 데이터를 스풀에 쓰고 바로 응답한다. 스풀에서 한 묶음씩 ClickHouse에 INSERT한다.',
      'ClickHouse가 멈추면 INSERT는 실패하지만 intake는 계속 받는다. 묶음이 스풀에 쌓인다.',
      'ClickHouse가 돌아오면 쌓인 묶음을 차례로 보낸다. 응답이 끊긴 묶음 4는 다시 보내져 두 번 들어간다.',
    ];
    const SEND = [1.0, 2.4, 3.8], DRAIN = [0.3, 0.75, 1.2, 1.65, 2.1, 2.55, 3.0, 3.45], RESEND = 4.0;
    hwa.scene(root, {
      height: 250, still: S.at(2) + SEC, scenes: S, notes,
      frame: (ctx, w, h, time, say) => {
        const { i, t } = hwa.loop(time, SEC, HOLD, 3), small = w < 480;
        const aw = small ? 50 : 76, gap = small ? 14 : 30, chw = small ? 92 : 150;
        const A = { x: 0, y: 44, w: aw, h: 48 }, I = { x: aw + gap, y: 44, w: w - aw - chw - 2 * gap, h: 48 }, CH = { x: w - chw, y: 44, w: chw, h: 148 };
        const Sp = { x: I.x, y: 122, w: I.w * (small ? 0.6 : 0.72), h: 70 }, down = i === 1;
        const sent = i === 0 ? SEND.filter((s) => t >= s + 0.6).length : 0, drained = i === 2 ? DRAIN.filter((s) => t >= s + 0.4).length : 0;
        const fill = i === 0 ? 2 + (t % 1.4 > 0.7) : i === 1 ? 2 + Math.floor(7 * lin(t, 0.4, 4.6)) : 9 - drained;
        C.pill(ctx, 0, 0, ['평소', 'ClickHouse 멈춤', '재전송과 중복'][i]);
        C.text(ctx, `스풀 ${fill}묶음`, w, 11, { size: 11, weight: 700, color: fill > 5 ? ORANGE[1] : U.text, align: 'right', base: 'middle' });
        unit(ctx, A, '에이전트', null, { size: small ? 10 : 11 });
        unit(ctx, I, 'intake', down ? '계속 받음' : '받고 응답', { subColor: down ? ORANGE[1] : U.muted });
        C.line(ctx, [[aw, 68], [I.x, 68]], LINE, 1);
        for (let j = 0; j < 3; j++) dot(ctx, mix([aw + 3, 68], [I.x - 3, 68], (t * 0.9 + j / 3) % 1), U.blue, 2.6);
        // Spool on the intake's local disk: one cell per batch waiting to go out.
        C.box(ctx, Sp.x, Sp.y, Sp.w, Sp.h, { fill: U.plot, r: 8 });
        C.text(ctx, small ? '스풀 (디스크)' : '스풀 (로컬 디스크)', Sp.x + 8, Sp.y + 14, { size: 10, weight: 600, color: U.text, base: 'middle' });
        const cg = 2, cw = (Sp.w - 16 - (N - 1) * cg) / N;
        for (let j = 0; j < N; j++) {
          ctx.fillStyle = j < fill ? (fill > 5 ? ORANGE[2] : BLUE[2]) : '#fff';
          ctx.fillRect(Sp.x + 8 + j * (cw + cg), Sp.y + 30, cw, 22);
        }
        C.line(ctx, [[I.x + I.w / 2, I.y + I.h], [I.x + I.w / 2, Sp.y]], LINE, 1);
        dot(ctx, mix([I.x + I.w / 2, I.y + I.h + 3], [I.x + I.w / 2, Sp.y - 3], (t * 0.9) % 1), U.blue, 2.4);
        // ClickHouse with the batches it has stored.
        if (down) hatchBox(ctx, CH); else C.box(ctx, CH.x, CH.y, CH.w, CH.h, { r: 8 });
        C.text(ctx, 'ClickHouse', CH.x + CH.w / 2, CH.y + 16, { size: 11, weight: 700, color: down ? RED[1] : U.text, align: 'center', base: 'middle' });
        if (down) C.text(ctx, '응답 없음', CH.x + CH.w / 2, CH.y + 34, { size: 10, weight: 600, color: RED[1], align: 'center', base: 'middle' });
        const stored = i === 0 ? [1, 2, 3].slice(0, sent) : i === 2 ? [1, 2, 3, 4, 5, 6, 7, 8].slice(0, drained) : [];
        if (i === 2 && t >= RESEND + 0.6) stored.push(-4);
        const per = small ? 4 : 6, bw = (CH.w - 16 - (per - 1) * 4) / per;
        if (!down) stored.forEach((b, j) => {
          const x = CH.x + 8 + (j % per) * (bw + 4), y = CH.y + 40 + Math.floor(j / per) * 24, dup = b === -4 || (b === 4 && stored.includes(-4));
          tag(ctx, String(Math.abs(b)), x + bw / 2, y + 9, dup ? ORANGE : BLUE, { w: bw, size: 9 });
        });
        if (i === 2 && t >= RESEND + 0.6) C.text(ctx, '4가 두 번', CH.x + CH.w / 2, CH.y + CH.h - 14, { size: 10, weight: 700, color: ORANGE[1], align: 'center', base: 'middle' });
        const go = [[Sp.x + Sp.w, 170], [CH.x, 170]], back = [[CH.x, 150], [Sp.x + Sp.w, 150]];
        C.line(ctx, go, LINE, 1);
        C.line(ctx, back, '#e2e8f0', 1);
        if (i === 0) SEND.forEach((s, j) => {
          const k = lin(t, s, s + 0.6), a = lin(t, s + 0.6, s + 1.1);
          if (k > 0 && k < 1) tag(ctx, small ? String(j + 1) : `묶음 ${j + 1}`, ...at(go, k), BLUE, { size: 9 });
          if (a > 0 && a < 1) tag(ctx, 'ok', ...at(back, a), BLUE, { size: 9 });
        });
        if (i === 1) [1.2, 3.4].forEach((s) => {
          const k = lin(t, s, s + 0.6);
          if (k > 0 && k < 1) tag(ctx, '묶음', ...at(go, k), BLUE, { size: 9 });
          if (t >= s + 0.6 && t < s + 1.4) tag(ctx, '실패', CH.x - 22, 170, RED, { size: 9 });
        });
        if (i === 2) {
          DRAIN.forEach((s, j) => {
            const k = lin(t, s, s + 0.4), a = lin(t, s + 0.4, s + 0.8);
            if (k > 0 && k < 1) tag(ctx, String(j + 1), ...at(go, k), BLUE, { size: 9 });
            if (a > 0 && a < (j === 3 ? 0.45 : 1)) tag(ctx, 'ok', ...at(back, a), BLUE, { size: 9 });
          });
          const lostAt = DRAIN[3] + 0.58;
          if (t >= lostAt && t < RESEND + 0.6) C.text(ctx, '응답 끊김', (Sp.x + Sp.w + CH.x) / 2, 140, { size: 9, weight: 700, color: RED[1], align: 'center', base: 'middle' });
          const k = lin(t, RESEND, RESEND + 0.6);
          if (k > 0 && k < 1) tag(ctx, small ? '4' : '4 재전송', ...at(go, k), ORANGE, { size: 9 });
        }
        const stamp = [['묶어서 INSERT, 파트 수는 낮게', 'info'], ['수집은 계속, 스풀에 쌓임', 'warn'], ['같은 묶음이 두 번 들어감', 'warn']][i];
        C.stamp(ctx, w / 2, 226, stamp[0], stamp[1], (t - 4.7) / 0.4);
        say(notes[i]);
      },
    });
  });

  each('granules', (root) => {
    const STEP = 2.6, HOLD = 2.6, N = 5, G = 10;
    const SVC = ['api', 'api', 'api', 'auth', 'auth', 'auth', 'db', 'db', 'web', 'web'];
    const TM = ['00:00', '08:00', '16:00', '05:00', '13:00', '21:00', '03:00', '15:00', '02:00', '14:00'];
    const TM2 = ['00:00', '02:24', '04:48', '07:12', '09:36', '12:00', '14:24', '16:48', '19:12', '21:36'];
    const SV2 = ['api', 'db', 'auth', 'web', 'api', 'db', 'auth', 'web', 'api', 'db'];
    const PICK = [null, null, [2, 3, 4, 5], [4, 5], [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]];
    const Q = ['ORDER BY (service, time)', 'ORDER BY (service, time)', "WHERE service = 'auth'", "WHERE service = 'auth' AND time >= '14:00'", "ORDER BY (time, service) / WHERE service = 'auth'"];
    const TITLE = ['8,192행씩 그래뉼', 'primary.idx 마크', '첫 열로 거르기', '둘째 열까지 거르기', '순서를 바꾼 키'];
    const notes = [
      '정렬된 행을 8,192행씩 끊은 묶음이 그래뉼이다. 10개면 약 8만 행이다.',
      'primary.idx는 그래뉼마다 첫 행의 키 하나만 적는다. 행이 아니라 그래뉼을 가리키는 희소 인덱스다.',
      "service = 'auth': auth가 걸칠 수 있는 그래뉼 4개만 읽는다. 그래뉼 2는 끝부분에 auth가 있을 수 있어 포함된다.",
      "time >= '14:00'을 더하면 auth 구간 안에서 시각이 정렬되어 있어 그래뉼 2개로 줄어든다.",
      'ORDER BY (time, service)면 그래뉼마다 모든 서비스가 섞여 service 조건으로는 하나도 건너뛰지 못한다.',
    ];
    hwa.scene(root, {
      height: 312, still: N * STEP + 0.5, scenes: hwa.stepScenes(N, STEP, HOLD), notes,
      frame: (ctx, w, h, time, say) => {
        const t = time % (N * STEP + HOLD), cur = Math.min(N - 1, Math.floor(t / STEP)), tt = t >= N * STEP ? STEP : t - cur * STEP;
        const f = t >= N * STEP ? 1 : hwa.smooth(tt / (STEP * 0.5)), small = w < 480;
        const pick = PICK[cur], swap = cur === 4, shown = pick ? pick.length : G;
        C.pill(ctx, 0, 0, TITLE[cur]);
        const metric = cur === 0 ? `${num(G * 8192)}행` : cur === 1 ? '인덱스 10줄' : `읽을 그래뉼 ${shown}/10`;
        C.text(ctx, metric, w, 11, { size: 11, weight: 700, color: cur === 4 ? ORANGE[1] : cur > 1 ? U.accent : U.text, align: 'right', base: 'middle' });
        const qs = small && Q[cur].includes(' / ') ? Q[cur].split(' / ') : [Q[cur]];
        qs.forEach((s, j) => C.text(ctx, s, 0, 32 + j * 13, { size: 10, weight: 600, color: cur > 1 ? U.text : U.muted, base: 'middle' }));
        const mw = small ? 84 : 120, gx = mw + (small ? 12 : 22), bw = w - gx, y0 = 78, rh = 20;
        C.text(ctx, 'primary.idx', 0, y0 - 9, { size: 10, weight: 600, color: cur >= 1 ? U.text : U.muted });
        C.text(ctx, '그래뉼 (열 파일의 행 묶음)', gx, y0 - 9, { size: 10, weight: 600, color: U.text });
        for (let g = 0; g < G; g++) {
          const y = y0 + g * rh, kr = cur === 0 ? ease(tt, g * 0.1, g * 0.1 + 0.4) : 1;
          const mark = swap ? `${TM2[g]}, ${SV2[g]}` : `${SVC[g]}, ${TM[g]}`;
          if (cur >= 1) fade(ctx, cur === 1 ? ease(tt, g * 0.08, g * 0.08 + 0.4) : 1, () => {
            C.box(ctx, 0, y + 1, mw, rh - 4, { fill: cur === 1 ? hwa.ui.accentSoft : '#fff', stroke: cur === 1 ? hwa.ui.accentLine : U.grid, r: 4 });
            C.text(ctx, mark, 8, y + rh / 2 - 1, { size: small ? 9 : 10, color: U.text, base: 'middle' });
            C.line(ctx, [[mw, y + rh / 2 - 1], [gx, y + rh / 2 - 1]], LINE, 1);
          });
          fade(ctx, kr, () => {
            const on = pick && pick.includes(g), off = pick && !on, k = pick ? f : 0;
            if (on) C.box(ctx, gx, y + 1, bw, rh - 4, { fill: k > 0.5 ? BLUE[0] : U.cell, stroke: k > 0.5 ? BLUE[2] : U.cell, r: 4 });
            else C.box(ctx, gx, y + 1, bw, rh - 4, { fill: off && k > 0.5 ? '#fff' : U.cell, stroke: off && k > 0.5 ? U.grid : U.cell, dash: off && k > 0.5 ? [3, 3] : null, r: 4 });
            C.text(ctx, `그래뉼 ${g}`, gx + 8, y + rh / 2 - 1, { size: 9, weight: 600, color: on && k > 0.5 ? BLUE[1] : off && k > 0.5 ? '#adb5bd' : U.text, base: 'middle' });
            const right = pick && k > 0.5 ? (on ? '읽음' : '건너뜀') : '8,192행';
            C.text(ctx, right, gx + bw - 8, y + rh / 2 - 1, { size: 9, color: on && k > 0.5 ? BLUE[1] : U.muted, align: 'right', base: 'middle' });
          });
        }
        const st = [null, ['마크 10개로 약 8만 행을 가리킴', 'info'], ['10개 중 4개만 읽음', 'info'], ['2개, 16,384행만 읽음', 'info'], ['service로는 못 거름, 10/10', 'warn']][cur];
        if (st) C.stamp(ctx, w / 2, 296, st[0], st[1], (tt - 1.2) / 0.4);
        say(notes[cur]);
      },
    });
  });

  // TTL and the rollup window are two figures for two steps; i picks the scene.
  [['ttl', 0], ['rollup', 1]].forEach(([id, i]) => each(id, (root) => {
    const SEC = 6.5, HOLD = 2, D = 16, B = 10, LATE = 3.4;
    const RAW = [98, 103, 101, 97, 100, 102, 99, 104, 100, 96];
    const notes = [
      'TTL 15일, 일 단위 파티션: 기한을 넘긴 날의 파티션은 행을 골라 지우지 않고 파트째 지운다. 새 날이 오른쪽에 붙는다.',
      'worker는 1분마다 최근 5분을 다시 집계한다. 10:07에 도착한 10:01 행은 창 밖이라 롤업에 들어가지 못한다.',
    ];
    hwa.scene(root, {
      height: 246, still: SEC, notes: [notes[i]],
      frame: (ctx, w, h, time, say) => {
        const { t } = hwa.loop(time, SEC, HOLD), small = w < 480;
        C.pill(ctx, 0, 0, i ? '롤업과 늦은 행' : 'TTL 15일, 일 단위 파티션');
        if (i === 0) {
          const sw = w / D, bw = sw - (small ? 3 : 5), y = 70, s = ease(t, 3.0, 4.0), gone = ease(t, 1.6, 2.6);
          C.text(ctx, `파티션 ${t >= 2.6 ? 15 : 16}개`, w, 11, { size: 11, weight: 700, color: U.text, align: 'right', base: 'middle' });
          // TTL bracket over the newest 15 days.
          const bx0 = sw, bx1 = w - (sw - bw);
          C.line(ctx, [[bx0, 52], [bx0, 46], [bx1, 46], [bx1, 52]], U.accent, 1);
          C.text(ctx, 'TTL 15일', (bx0 + bx1) / 2, 39, { size: 10, weight: 700, color: U.accent, align: 'center', base: 'middle' });
          ctx.save();
          ctx.beginPath(); ctx.rect(0, 56, w, 60); ctx.clip();
          for (let j = 0; j <= D; j++) {
            const x = (j - (j === 0 ? 0 : s)) * sw;
            if (j === 0) {
              fade(ctx, 1 - gone, () => C.box(ctx, x, y, bw, 40, { fill: '#fff', stroke: '#adb5bd', dash: [3, 3], r: 4 }));
              continue;
            }
            fade(ctx, j === D ? s : 1, () => C.box(ctx, x, y, bw, 40, { fill: BLUE[0], stroke: j === D ? U.accent : BLUE[2], r: 4 }));
          }
          ctx.restore();
          C.text(ctx, '오래된 날', 0, 126, { size: 9, base: 'middle' });
          C.text(ctx, '오늘', w, 126, { size: 9, align: 'right', base: 'middle' });
          if (t < 1.6) tag(ctx, '기한 지남', Math.max(34, sw / 2), 144, WHITE, { size: 9, a: ease(t, 0.3, 0.7) });
          if (t >= 1.6 && t < 3.2) tag(ctx, '파트째 삭제', Math.max(40, sw / 2), 144, PURPLE, { size: 9 });
          if (t >= 3.6) tag(ctx, '새 날', w - Math.max(26, sw / 2), 144, BLUE, { size: 9, a: ease(t, 3.6, 4.0) });
          ['PARTITION BY toDate(time)', 'TTL time + INTERVAL 15 DAY', 'SETTINGS ttl_only_drop_parts = 1'].forEach((c, j) => C.text(ctx, c, 0, 170 + j * 16, { size: 10, color: U.text, base: 'middle' }));
          C.stamp(ctx, w / 2, 226, '행을 골라 지우지 않고 파트째 삭제', 'info', (t - 4.5) / 0.4);
        } else {
          const now = 5 + 4 * lin(t, 0, 5.2), fl = Math.floor(now), late = t >= LATE;
          const lw = small ? 34 : 76, cw = (w - lw) / B, X = (b) => lw + b * cw, y1 = 74, y2 = 112, ch = 28;
          C.text(ctx, `지금 10:0${Math.min(9, fl)}`, w, 11, { size: 11, weight: 700, color: U.text, align: 'right', base: 'middle' });
          C.text(ctx, small ? '원본' : '원본 spans', 0, y1 + ch / 2, { size: 10, weight: 600, color: U.text, base: 'middle' });
          C.text(ctx, small ? '롤업' : '롤업 1분', 0, y2 + ch / 2, { size: 10, weight: 600, color: U.text, base: 'middle' });
          // Backfill window: the last five finished minutes, recomputed on every run.
          const wx0 = X(Math.max(0, fl - 5)), wx1 = X(fl);
          C.box(ctx, wx0, y2 - 4, wx1 - wx0, ch + 8, { fill: hwa.ui.accentSoft, stroke: hwa.ui.accentLine, r: 6 });
          C.text(ctx, '백필 창 5분', (wx0 + wx1) / 2, y2 + ch + 16, { size: 10, weight: 700, color: U.accent, align: 'center', base: 'middle' });
          const flash = now - fl < 0.22 && t < 5.2;
          for (let b = 0; b < B; b++) {
            const x = X(b) + 2, cwi = cw - 4, cx = x + cwi / 2;
            C.text(ctx, `:0${b}`, cx, 62, { size: 9, align: 'center', base: 'middle' });
            const lateCell = b === 1 && late;
            if (b < fl) {
              C.box(ctx, x, y1, cwi, ch, { fill: lateCell ? ORANGE[0] : U.cell, stroke: lateCell ? ORANGE[2] : U.cell, r: 4 });
              C.text(ctx, String(RAW[b] + (lateCell ? 1 : 0)), cx, y1 + ch / 2, { size: small ? 9 : 10, weight: 600, color: lateCell ? ORANGE[1] : U.text, align: 'center', base: 'middle' });
              const inWin = b >= fl - 5, miss = b === 1 && late;
              C.box(ctx, x, y2, cwi, ch, { fill: '#fff', stroke: miss ? ORANGE[1] : flash && inWin ? U.accent : BLUE[2], dash: miss ? [3, 2] : null, r: 4 });
              C.text(ctx, String(RAW[b]), cx, y2 + ch / 2, { size: small ? 9 : 10, weight: 600, color: miss ? ORANGE[1] : BLUE[1], align: 'center', base: 'middle' });
            } else if (b === fl) {
              C.box(ctx, x, y1, cwi, ch, { fill: '#fff', stroke: U.grid, dash: [2, 2], r: 4 });
              C.text(ctx, '…', cx, y1 + ch / 2, { size: 10, align: 'center', base: 'middle' });
            }
          }
          C.event(ctx, X(now), 50, y2 + ch + 4, '', U.accent);
          const lk = ease(t, LATE - 0.7, LATE);
          if (t > LATE - 0.7 && t < LATE + 0.3) tag(ctx, '10:01 행', ...mix([X(1.5) + 30, 34], [X(1.5), y1 + ch / 2], lk), ORANGE, { size: 9, a: 1 - lin(t, LATE, LATE + 0.3) });
          C.text(ctx, 'worker가 1분마다 창 안의 분을 다시 집계', 0, 184, { size: 10, base: 'middle' });
          C.stamp(ctx, w / 2, 222, '10:01 원본 104, 롤업 103', 'warn', (t - 4.6) / 0.4);
        }
        say(notes[i]);
      },
    });
  }));

  each('isolation', (root) => {
    const T = 7.5, DOWN = [1.6, 6.0];
    const notes = [
      '한 프로세스: UI 쿼리가 스택 오버플로로 프로세스를 죽이자 같은 프로세스의 intake도 멈춰 수집이 끊긴다.',
      'web 분리와 쿼리 제한: 같은 쿼리가 읽는 양 한도에 걸려 에러로 끝나고 intake는 그대로 받는다.',
    ];
    hwa.scene(root, {
      height: 300, still: T + 0.5, notes, demo: { modes: ['한 프로세스', 'web 분리 + 쿼리 제한'], sec: T + 0.5, hold: 2.5 },
      frame: (ctx, w, h, time, say, ui) => {
        const m = ui.mode, r = time - ui.runAt, rr = Math.min(r, T), small = w < 480;
        const dead = m === 0 && rr >= DOWN[0] && rr < DOWN[1];
        const lw = small ? 50 : 76, gap = small ? 14 : 30, chw = small ? 86 : 140, mx = lw + gap, mw = w - lw - chw - 2 * gap;
        const AG = { x: 0, y: 46, w: lw, h: 40 }, UI = { x: 0, y: 108, w: lw, h: 40 }, CH = { x: w - chw, y: 32, w: chw, h: 128 };
        const IN = m ? { x: mx, y: 44, w: mw, h: 44 } : { x: mx + 8, y: 49, w: mw - 16, h: 34 };
        const WEB = m ? { x: mx, y: 106, w: mw, h: 44 } : { x: mx + 8, y: 111, w: mw - 16, h: 34 };
        C.pill(ctx, 0, 0, m ? 'web 분리 + 쿼리 제한' : '한 프로세스');
        C.text(ctx, dead ? '수집 멈춤' : '수집 중', w, 11, { size: 11, weight: 700, color: dead ? RED[1] : U.text, align: 'right', base: 'middle' });
        unit(ctx, AG, '에이전트', dead ? '재시도' : null, { size: small ? 10 : 11, subColor: ORANGE[1] });
        unit(ctx, UI, 'UI', null, { size: small ? 10 : 11 });
        C.line(ctx, [[lw, 66], [IN.x, 66]], LINE, 1);
        C.line(ctx, [[IN.x + IN.w, 66], [CH.x, 66]], LINE, 1);
        C.line(ctx, [[lw, 128], [WEB.x, 128]], LINE, 1);
        C.line(ctx, [[WEB.x + WEB.w, 128], [CH.x, 128]], LINE, 1);
        if (m === 0) {
          const G = { x: mx, y: 30, w: mw, h: 130 };
          if (dead) hatchBox(ctx, G); else C.box(ctx, G.x, G.y, G.w, G.h, { fill: U.plot, r: 8 });
          C.text(ctx, '백엔드 프로세스', G.x + 8, G.y + 11, { size: 9, weight: 600, color: dead ? RED[1] : U.muted, base: 'middle' });
          if (dead) {
            C.text(ctx, '프로세스 종료', G.x + G.w / 2, G.y + G.h / 2, { size: 11, weight: 700, color: RED[1], align: 'center', base: 'middle' });
          } else {
            const over = rr >= 1.0 && rr < DOWN[0];
            unit(ctx, IN, 'intake', null, { size: small ? 10 : 11 });
            unit(ctx, WEB, 'web', over ? '스택 오버플로' : null, { size: small ? 10 : 11, subColor: RED[1], subSize: 9 });
            if (rr >= DOWN[1] && rr < DOWN[1] + 1.2) tag(ctx, '재시작', G.x + G.w / 2, G.y + G.h / 2, WHITE, { size: 9 });
          }
        } else {
          unit(ctx, IN, 'intake', small ? '프로세스' : 'intake 프로세스', { size: small ? 10 : 11, subSize: 9 });
          unit(ctx, WEB, 'web', '쿼리 제한', { size: small ? 10 : 11, subSize: 9, subColor: U.accent });
        }
        // ClickHouse: in the limited mode, the heavy query reads until it hits max_bytes_to_read.
        C.box(ctx, CH.x, CH.y, CH.w, CH.h, { r: 8 });
        C.text(ctx, 'ClickHouse', CH.x + CH.w / 2, CH.y + 16, { size: 11, weight: 700, color: U.text, align: 'center', base: 'middle' });
        if (m === 1 && r >= 1.8) {
          const k = lin(rr, 1.8, 2.8), bx = CH.x + 10, bw = CH.w - 20, by = CH.y + 80;
          C.text(ctx, '쿼리가 읽은 양', bx, by - 10, { size: 9, base: 'middle' });
          ctx.fillStyle = U.cell; ctx.fillRect(bx, by, bw, 10);
          ctx.fillStyle = k >= 1 ? U.red : PURPLE[2]; ctx.fillRect(bx, by, bw * 0.8 * k, 10);
          C.dashed(ctx, bx + bw * 0.8, by - 4, bx + bw * 0.8, by + 14, U.red);
          if (k >= 1) C.text(ctx, '한도 초과, 중단', CH.x + CH.w / 2, by + 26, { size: 9, weight: 700, color: RED[1], align: 'center', base: 'middle' });
        }
        // Ingest flow, stopped while the shared process is down.
        if (!dead) for (let j = 0; j < 3; j++) {
          const p = (time * 0.9 + j / 3) % 1;
          dot(ctx, mix([lw + 3, 66], [IN.x - 3, 66], p), U.blue, 2.6);
          dot(ctx, mix([IN.x + IN.w + 3, 66], [CH.x - 3, 66], p), U.blue, 2.6);
        }
        const q1 = lin(rr, 0.2, 1.0);
        if (q1 > 0 && q1 < 1) tag(ctx, '쿼리', ...mix([lw + 18, 128], [WEB.x - 18, 128], q1), PURPLE, { size: 9 });
        if (m === 1) {
          const q2 = lin(rr, 1.0, 1.8), e1 = lin(rr, 2.9, 3.5), e2 = lin(rr, 3.5, 4.1);
          if (q2 > 0 && q2 < 1) tag(ctx, '쿼리', ...mix([WEB.x + WEB.w + 18, 128], [CH.x - 18, 128], q2), PURPLE, { size: 9 });
          if (e1 > 0 && e1 < 1) tag(ctx, '에러', ...mix([CH.x - 18, 128], [WEB.x + WEB.w + 18, 128], e1), RED, { size: 9 });
          if (e2 > 0 && e2 < 1) tag(ctx, '에러', ...mix([WEB.x - 18, 128], [lw + 18, 128], e2), RED, { size: 9 });
        }
        // Ingest rate: a gap only when the shared process is down.
        const x0 = 34, gy = 196, gh = 52, gw = w - x0 - 2, X = (s) => x0 + (s / T) * gw;
        const Y = C.panel(ctx, x0, gy, gw, gh, { title: '수집 속도', right: '행/초', max: 1.25, ticks: [[0, '0'], [1, '평소']] });
        const rate = (s) => (m === 0 && s >= DOWN[0] && s < DOWN[1] ? 0 : 1);
        const pts = [];
        for (let s = 0; s <= rr; s += 0.02) pts.push([X(s), Y(rate(s))]);
        C.line(ctx, pts, U.blue, 1.8);
        if (m === 0 && rr > DOWN[0]) {
          const e = Math.min(rr, DOWN[1]);
          hatchRect(ctx, X(DOWN[0]), Y(1), X(e) - X(DOWN[0]), Y(0) - Y(1));
          if (rr >= DOWN[1]) C.text(ctx, '약 14분 (사례)', (X(DOWN[0]) + X(DOWN[1])) / 2, gy + gh + 12, { size: 9, weight: 700, color: RED[1], align: 'center', base: 'middle' });
        }
        if (r >= T) C.stamp(ctx, w / 2, 284, m ? '쿼리만 실패, 수집은 계속' : '수집 약 14분 멈춤', m ? 'ok' : 'bad', (r - T) / 0.4);
        say(notes[m]);
      },
    });
  });

  each('replica', (root) => {
    const SEC = 6, HOLD = 2, S = hwa.loopScenes(SEC, HOLD, 2);
    const notes = [
      '레플리카 1이 파트를 쓰고 Keeper 로그에 적는다. 레플리카 2는 로그를 읽고 그 파트를 레플리카 1에서 HTTP로 내려받는다.',
      '응답을 못 받은 수집기가 같은 블록을 다시 보내면 해시가 Keeper에 이미 있어 새 파트를 만들지 않는다.',
    ];
    hwa.scene(root, {
      height: 262, still: S.at(0) + SEC, scenes: S, notes,
      frame: (ctx, w, h, time, say) => {
        const { i, t } = hwa.loop(time, SEC, HOLD, 2), small = w < 480;
        const cw = small ? 44 : 72, gap = small ? 22 : 30, rx = cw + gap, rw = (w - rx - gap) / 2;
        const R1 = { x: rx, y: 150, w: rw, h: 70 }, R2 = { x: rx + rw + gap, y: 150, w: rw, h: 70 }, K = { x: rx, y: 34, w: w - rx, h: 76 };
        const app = { x: 0, y: 162, w: cw, h: 46 };
        const wrote = i === 1 || t >= 1.2, logged = i === 1 || t >= 2.4, fetched = i === 1 || t >= 5.0;
        C.pill(ctx, 0, 0, i ? '같은 블록 재전송' : '파트 복제');
        unit(ctx, app, '수집기', null, { size: small ? 10 : 11 });
        C.line(ctx, [[cw, 185], [R1.x, 185]], LINE, 1);
        // Keeper: replication log and block hashes.
        C.box(ctx, K.x, K.y, K.w, K.h, { fill: U.plot, r: 8 });
        C.text(ctx, 'ClickHouse Keeper', K.x + 10, K.y + 15, { size: 11, weight: 700, color: U.text, base: 'middle' });
        C.text(ctx, small ? 'Raft' : 'Raft로 합의', K.x + K.w - 10, K.y + 15, { size: 9, align: 'right', base: 'middle' });
        C.text(ctx, '복제 로그', K.x + 10, K.y + 38, { size: 10, base: 'middle' });
        C.text(ctx, '블록 해시', K.x + 10, K.y + 60, { size: 10, base: 'middle' });
        const lx = K.x + (small ? 66 : 80);
        tag(ctx, 'log-4', lx + 24, K.y + 38, WHITE, { size: 9, w: 46 });
        tag(ctx, 'c71e', lx + 24, K.y + 60, WHITE, { size: 9, w: 46 });
        if (logged) {
          const a = i === 1 ? 1 : ease(t, 2.4, 2.8), hit = i === 1 && t >= 1.8 && t < 4.4;
          tag(ctx, small ? 'log-5' : 'log-5 all_5_5_0', lx + (small ? 76 : 100), K.y + 38, BLUE, { size: 9, a, w: small ? 46 : 94 });
          tag(ctx, '9f3a', lx + (small ? 76 : 76), K.y + 60, BLUE, { size: 9, a, w: 46 });
          if (hit) C.box(ctx, lx + 76 - 26, K.y + 49, 52, 22, { fill: 'transparent', stroke: U.accent, r: 6 });
        }
        // Replicas with their parts on disk.
        const parts = (b, has5, fresh) => {
          C.box(ctx, b.x, b.y, b.w, b.h, { r: 8 });
          const pw = (b.w - 24) / 2;
          tag(ctx, small ? '1_4_1' : 'all_1_4_1', b.x + 8 + pw / 2, b.y + 46, WHITE, { size: 9, w: pw });
          if (has5) tag(ctx, small ? '5_5_0' : 'all_5_5_0', b.x + 16 + pw * 1.5, b.y + 46, BLUE, { size: 9, w: pw, a: fresh });
        };
        parts(R1, wrote, i === 1 ? 1 : ease(t, 1.2, 1.5));
        parts(R2, fetched, i === 1 ? 1 : ease(t, 5.0, 5.3));
        C.text(ctx, '레플리카 1', R1.x + 10, R1.y + 16, { size: 11, weight: 700, color: U.text, base: 'middle' });
        C.text(ctx, '레플리카 2', R2.x + 10, R2.y + 16, { size: 11, weight: 700, color: U.text, base: 'middle' });
        const up1 = [[R1.x + R1.w / 2, R1.y], [R1.x + R1.w / 2, K.y + K.h]], dn2 = [[R2.x + R2.w / 2, K.y + K.h], [R2.x + R2.w / 2, R2.y]];
        const hop = [[R1.x + R1.w, R1.y + 46], [R2.x, R2.y + 46]];
        C.line(ctx, up1, LINE, 1);
        C.line(ctx, dn2, LINE, 1);
        if (i === 0) {
          const k0 = lin(t, 0.3, 1.1), k1 = lin(t, 1.6, 2.4), k2 = lin(t, 2.9, 3.7), k3 = lin(t, 3.9, 5.0);
          if (k0 > 0 && k0 < 1) tag(ctx, small ? '블록' : 'INSERT', ...mix([cw + 22, 185], [R1.x - 22, 185], k0), BLUE, { size: 9 });
          if (k1 > 0 && k1 < 1) tag(ctx, '로그', ...at(up1, k1), BLUE, { size: 9 });
          if (k2 > 0 && k2 < 1) tag(ctx, 'GET_PART', ...at(dn2, k2), PURPLE, { size: 9 });
          if (k3 > 0 && k3 < 1) { C.line(ctx, hop, U.accent, 1.5); tag(ctx, '파트', ...at(hop, k3), BLUE, { size: 9 }); }
          if (t >= 3.9) C.text(ctx, 'HTTP', (hop[0][0] + hop[1][0]) / 2, R1.y + 30, { size: 9, weight: 600, color: U.accent, align: 'center', base: 'middle' });
          C.stamp(ctx, w / 2, 244, '레플리카 2가 파트를 내려받음', 'info', (t - 5.1) / 0.4);
        } else {
          const k0 = lin(t, 0.3, 1.1), k1 = lin(t, 1.2, 1.8), k2 = lin(t, 2.6, 3.2);
          if (k0 > 0 && k0 < 1) tag(ctx, small ? '블록' : '재전송', ...mix([cw + 22, 185], [R1.x - 22, 185], k0), ORANGE, { size: 9 });
          if (k1 > 0 && k1 < 1) tag(ctx, '9f3a', ...at(up1, k1), ORANGE, { size: 9 });
          if (k2 > 0 && k2 < 1) tag(ctx, 'ok', ...mix([R1.x - 22, 185], [cw + 22, 185], k2), BLUE, { size: 9 });
          if (t >= 1.8) C.text(ctx, '이미 있음, 건너뜀', R1.x + R1.w / 2, R1.y + R1.h - 10, { size: 9, weight: 700, color: U.accent, align: 'center', base: 'middle' });
          C.stamp(ctx, w / 2, 244, '같은 해시, 새 파트 없음', 'info', (t - 3.6) / 0.4);
        }
        say(notes[i]);
      },
    });
  });

  // ---- One frame for the whole path: agent, intake pod, web, worker and ClickHouse. Overview and alternatives share it.
  const cy = (b) => b.y + b.h / 2, cx = (b) => b.x + b.w / 2;
  const card = (ctx, b, t, s, o = {}) => C.card(ctx, { ...b, t, s, size: o.size || 10 }, o);
  const badge = (ctx, [x, y], n, color) => {
    ctx.beginPath(); ctx.arc(x, y, 8, 0, TAU); ctx.fillStyle = color; ctx.fill();
    C.text(ctx, '①②③④⑤⑥⑦'[n - 1], x, y + 0.5, { size: 11, weight: 700, color: '#fff', align: 'center', base: 'middle' });
  };
  const topo = (w) => {
    const small = w < 480, lw = small ? 48 : 84, mx = lw + (small ? 14 : 44), mw = small ? 74 : 132;
    const x0 = mx + mw + (small ? 24 : 60), cw = w - x0, SPN = { x: x0 + 10, y: 36, w: cw - 20, h: 171 }, ro = small ? 30 : 60;
    const dw = small ? 62 : 110, sx = x0 + dw + (small ? 14 : 30), sw = w - sx;
    return {
      small, x0, cw, gx: mx + mw + (small ? 12 : 30),
      AG: { x: 0, y: 36, w: lw, h: 36 }, UI: { x: 0, y: 142, w: lw, h: 36 },
      POD: { x: mx, y: 12, w: mw, h: 116 }, IN: { x: mx + 8, y: 36, w: mw - 16, h: 36 }, SP: { x: mx + 8, y: 84, w: mw - 16, h: 36 },
      K: { x: mx, y: 84, w: mw, h: 36 }, WEB: { x: mx, y: 142, w: mw, h: 36 }, WK: { x: mx, y: 220, w: mw, h: 36 },
      SPN, IDX: { x: SPN.x + 8, y: 149, w: SPN.w - 16, h: 22 }, COL: { x: SPN.x + 8, y: 177, w: SPN.w - 16, h: 22 },
      RU: { x: SPN.x + ro, y: 220, w: SPN.w - ro, h: 36 },
      R1: { x: x0, y: 12, w: cw, h: 112 }, R1c: { x: x0 + 10, y: 40, w: cw - 20, h: 78 }, KP: { x: x0 + 10, y: 132, w: cw - 46, h: 24 },
      R2: { x: x0, y: 164, w: cw, h: 104 }, R2c: { x: x0 + 10, y: 188, w: cw - 20, h: 70 },
      D: { x: x0, y: 80, w: dw, h: 104 }, S1: { x: sx, y: 12, w: sw, h: 112 }, S1c: { x: sx + 8, y: 40, w: sw - 16, h: 76 },
      S2: { x: sx, y: 140, w: sw, h: 128 }, S2c: { x: sx + 8, y: 168, w: sw - 16, h: 76 },
    };
  };
  // Paths by name: [points, kind]. w = write (blue), r = read (purple), n = both.
  const routes = (T, v) => {
    const { AG, IN, SP, K, UI, WEB, WK, SPN, RU } = T, src = v === 'kafka' ? K : SP;
    const dst = v === 'replicated' ? T.R1c : v === 'shard' ? T.D : SPN, y = cy(SP), q = cy(WEB);
    const R = {
      ag: [[[AG.x + AG.w, cy(AG)], [IN.x, cy(IN)]], 'w'],
      sp: [[[cx(IN), IN.y + IN.h], [cx(IN), SP.y]], 'w'],
      ins: [[[src.x + src.w, y], [dst.x, y]], 'w'],
      ui: [[[UI.x + UI.w, cy(UI)], [WEB.x, cy(WEB)]], 'r'],
    };
    if (v === 'replicated') {
      R.q = [[[WEB.x + WEB.w, q], [T.gx, q], [T.gx, 210], [T.R2c.x, 210]], 'r'];
      R.rep = [[[T.x0 + T.cw - 18, T.R1c.y + T.R1c.h], [T.x0 + T.cw - 18, T.R2c.y]], 'w'];
    } else if (v === 'shard') {
      R.q = [[[WEB.x + WEB.w, q], [T.D.x, q]], 'r'];
      R.s1 = [[[T.D.x + T.D.w, 98], [T.S1c.x, 98]], 'n'];
      R.s2 = [[[T.D.x + T.D.w, 176], [T.S2c.x, 176]], 'n'];
    } else {
      R.q = [[[WEB.x + WEB.w, q], [SPN.x, q]], 'r'];
      if (v === 'mv') R.mv = [[[cx(RU), SPN.y + SPN.h], [cx(RU), RU.y]], 'w'];
      else {
        R.wkIn = [[[SPN.x + 14, SPN.y + SPN.h], [SPN.x + 14, cy(WK) - 6], [WK.x + WK.w, cy(WK) - 6]], 'r'];
        R.wkOut = [[[WK.x + WK.w, cy(WK) + 6], [RU.x, cy(WK) + 6]], 'w'];
      }
    }
    return R;
  };
  const spansBox = (ctx, T) => {
    const b = T.SPN, n = T.small ? 5 : 9, bw = (b.w - 16 - (n - 1) * 4) / n;
    C.box(ctx, b.x, b.y, b.w, b.h, { r: 8 });
    C.text(ctx, 'spans', b.x + 10, b.y + 16, { size: 11, weight: 700, color: U.text, base: 'middle' });
    C.text(ctx, 'MergeTree', b.x + b.w - 10, b.y + 16, { size: 9, align: 'right', base: 'middle' });
    C.text(ctx, '일 파티션', b.x + b.w - 10, b.y + 38, { size: 9, align: 'right', base: 'middle' });
    for (let j = 0; j < n; j++) C.box(ctx, b.x + 8 + j * (bw + 4), 86, bw, 32, j ? { fill: U.cell, stroke: U.grid, r: 4 } : { stroke: '#adb5bd', dash: [3, 3], r: 4 });
    [[T.IDX, 'primary.idx'], [T.COL, '열 파일 .bin']].forEach(([r, s]) => {
      C.box(ctx, r.x, r.y, r.w, r.h, { r: 4 });
      C.text(ctx, s, r.x + 8, cy(r), { size: 10, color: U.text, base: 'middle' });
    });
  };
  const drawFrame = (ctx, T, v, strong) => {
    const { small } = T, R = routes(T, v), col = { w: strong ? U.blue : BLUE[2], r: strong ? U.purple : PURPLE[2], n: '#adb5bd' };
    C.group(ctx, T.POD.x, T.POD.y, T.POD.w, v === 'kafka' ? 66 : T.POD.h, small ? '파드' : 'intake 파드');
    if (v === 'replicated') [[T.R1, '레플리카 1'], [T.R2, '레플리카 2']].forEach(([b, s]) => C.group(ctx, b.x, b.y, b.w, b.h, s));
    else if (v === 'shard') [[T.S1, '샤드 1'], [T.S2, '샤드 2']].forEach(([b, s]) => C.group(ctx, b.x, b.y, b.w, b.h, s));
    else C.group(ctx, T.x0, 12, T.cw, 256, 'ClickHouse');
    Object.values(R).forEach(([p, k]) => C.arrow(ctx, p, 1, col[k], { width: 1.6 }));
    card(ctx, T.AG, '에이전트');
    card(ctx, T.UI, 'UI');
    card(ctx, T.IN, v === 'kafka' ? 'intake ×N' : 'intake');
    if (v === 'kafka') card(ctx, T.K, 'Kafka', '메시지 큐', { lit: true }); else card(ctx, T.SP, '스풀', small ? '디스크' : '로컬 디스크');
    card(ctx, T.WEB, 'web', '쿼리 제한');
    const far = v === 'replicated' || v === 'shard';
    card(ctx, T.WK, 'worker', v === 'mv' ? '모니터만' : null, { dim: far, lit: v === 'mv', dash: far ? [3, 3] : null });
    if (v === 'replicated') {
      card(ctx, T.R1c, 'spans', 'INSERT 받음');
      card(ctx, T.KP, small ? 'Keeper' : 'Keeper 복제 로그');
      card(ctx, T.R2c, 'spans', '조회 받음', { lit: true });
    } else if (v === 'shard') {
      card(ctx, T.D, 'Distributed', '데이터 없음', { lit: true, size: small ? 9 : 10 });
      card(ctx, T.S1c, 'spans', small ? '일부' : '데이터 일부');
      card(ctx, T.S2c, 'spans', small ? '일부' : '데이터 일부');
    } else {
      spansBox(ctx, T);
      card(ctx, T.RU, '롤업', v === 'mv' ? '구체화 뷰' : '1분 집계', { lit: v === 'mv' });
    }
    return R;
  };

  each('overview', (root) => {
    hwa.scene(root, {
      height: 276, fixed: true,
      frame: (ctx, w) => {
        const T = topo(w), R = drawFrame(ctx, T, '', true), mid = (k) => at(R[k][0], 0.5);
        const [a, b, c, d] = [mid('ag'), mid('ins'), mid('wkOut'), mid('q')];
        badge(ctx, [a[0], a[1] - 12], 1, U.blue);
        badge(ctx, [b[0], b[1] - 12], 2, U.blue);
        badge(ctx, [T.SPN.x + 12, 84], 3, U.blue);
        badge(ctx, [c[0], c[1] + 12], 4, U.blue);
        badge(ctx, [d[0], d[1] - 12], 5, U.purple);
        badge(ctx, [T.IDX.x + T.IDX.w - 12, cy(T.IDX)], 6, U.purple);
        badge(ctx, [T.COL.x + T.COL.w - 12, cy(T.COL)], 7, U.purple);
      },
    });
  });

  // Alternatives: the same frame with one part swapped; chips replay the path that changed.
  const altFig = (v, still, moves) => each(v, (root) => {
    const SEC = 5, HOLD = 1.5, cap = root.querySelector('figcaption')?.textContent || '';
    hwa.scene(root, {
      height: 276, still,
      frame: (ctx, w, h, time, say) => {
        const T = topo(w), t = time % (SEC + HOLD), R = drawFrame(ctx, T, v, false);
        moves.forEach(([k, s, c, a, b]) => { const p = lin(t, a, b); if (p > 0 && p < 1) tag(ctx, s, ...at(R[k][0], p), c, { size: 9 }); });
        say(cap);
      },
    });
  });
  altFig('kafka', 1.8, [['ag', '데이터', BLUE, 0.2, 1.2], ['ins', 'INSERT', BLUE, 1.4, 2.6]]);
  altFig('mv', 1.8, [['ag', '데이터', BLUE, 0.2, 1.2], ['ins', 'INSERT', BLUE, 1.4, 2.6], ['mv', '집계', BLUE, 2.7, 3.5]]);
  altFig('replicated', 1.6, [['ins', 'INSERT', BLUE, 0.2, 1.2], ['rep', '파트', BLUE, 1.3, 2.4], ['ui', '쿼리', PURPLE, 2.4, 3.2], ['q', '쿼리', PURPLE, 3.2, 4.4]]);
  altFig('shard', 0.9, [['ins', 'INSERT', BLUE, 0.2, 0.8], ['s1', 'INSERT', BLUE, 0.8, 1.4], ['ins', 'INSERT', BLUE, 1.6, 2.2], ['s2', 'INSERT', BLUE, 2.2, 2.8],
    ['q', '쿼리', PURPLE, 3.0, 3.8], ['s1', '쿼리', PURPLE, 3.8, 4.5], ['s2', '쿼리', PURPLE, 3.8, 4.5]]);
})();
