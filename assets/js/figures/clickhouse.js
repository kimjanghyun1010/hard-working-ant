// ClickHouse post: intake spool, parts, TTL, rollup window, query isolation, sparse index, column reads, replication.
(() => {
  const U = hwa.ui, C = hwa.cv, TAU = Math.PI * 2;
  const lin = (t, a, b) => Math.max(0, Math.min(1, (t - a) / (b - a)));
  const mix = (p, q, k) => [p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k];
  const tw = (ctx, s, size, weight = 400) => { ctx.font = U.font(size, weight); return ctx.measureText(s).width; };
  const BLUE = ['#dbeafe', '#1d4ed8', '#93c5fd'], ORANGE = ['#fef3c7', '#b45309', '#fcd34d'];
  const RED = ['#fee2e2', '#dc2626', '#fca5a5'], WHITE = ['#fff', U.strong, '#adb5bd'], LINE = '#cbd5e1';
  // Strong ink for messages and in-figure notes.
  const INK = { blue: '#1971c2', purple: '#6d28d9', orange: '#c2410c', red: '#c92a2a', green: '#2b8a3e' };
  const each = (id, fn) => document.querySelectorAll(`[data-figure="clickhouse-${id}"]`).forEach(fn);
  const sceneOf = (root) => Math.max(1, Number(root.dataset.scene || 1)) - 1;
  const cy = (b) => b.y + b.h / 2, cx = (b) => b.x + b.w / 2;
  const at = (pts, k) => C.pathAt(pts, k).pop();
  const say0 = (root) => root.querySelector('figcaption')?.textContent.trim() || '';
  // One still picture; the caption doubles as the canvas label.
  const still = (root, height, draw) => {
    const cap = say0(root);
    hwa.scene(root, { height, fixed: true, frame: (ctx, w, h, t, say) => { draw(ctx, w); say(cap); } });
  };
  const note = (ctx, s, x, y, color, align = 'left', size = 12.5) => C.text(ctx, s, x, y, { size, weight: 700, color, align, base: 'middle' });
  // Chip centred at (x, y). col = [bg, fg, line].
  const tag = (ctx, s, x, y, col, { w, size = 11, h = 22 } = {}) => {
    const cw = w || tw(ctx, s, size, 600) + 16;
    ctx.beginPath();
    ctx.roundRect(x - cw / 2 + 0.5, y - h / 2 + 0.5, cw - 1, h - 1, 5);
    ctx.fillStyle = col[0];
    ctx.fill();
    ctx.strokeStyle = col[2];
    ctx.lineWidth = 1;
    ctx.stroke();
    C.text(ctx, s, x, y + 0.5, { size, weight: 600, color: col[1], align: 'center', base: 'middle' });
    return cw;
  };
  const dot = (ctx, [x, y], color = U.blue, r = 3) => { ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fillStyle = color; ctx.fill(); };
  const lit2 = (ctx, b, color = U.accent) => { ctx.beginPath(); ctx.roundRect(b.x + 1, b.y + 1, b.w - 2, b.h - 2, 7); ctx.strokeStyle = color; ctx.lineWidth = 2; ctx.stroke(); ctx.lineWidth = 1; };
  // Node with a bold name and an optional second line, both 11px.
  const card = (ctx, b, t, s, { lit, dim, dash, subColor = U.text } = {}) => {
    C.box(ctx, b.x, b.y, b.w, b.h, { stroke: dim ? U.grid : '#adb5bd', dash, r: 7 });
    if (lit) lit2(ctx, b);
    C.text(ctx, t, cx(b), s ? cy(b) - 7 : cy(b), { size: 11, weight: 700, color: dim ? U.muted : U.strong, align: 'center', base: 'middle' });
    if (s) C.text(ctx, s, cx(b), cy(b) + 8, { size: 11, color: subColor, align: 'center', base: 'middle' });
  };
  // Only the broken part is painted: red face and hatch under a dashed red border.
  const hatchBox = (ctx, b) => {
    ctx.beginPath(); ctx.roundRect(b.x, b.y, b.w, b.h, 7);
    ctx.fillStyle = RED[0]; ctx.fill(); ctx.fillStyle = C.hatch(ctx, '#fecaca'); ctx.fill();
    C.box(ctx, b.x, b.y, b.w, b.h, { fill: 'transparent', stroke: RED[1], dash: [3, 3], r: 7 });
  };
  const cross = (ctx, x, y, r = 5) => {
    C.line(ctx, [[x - r, y - r], [x + r, y + r]], INK.red, 2);
    C.line(ctx, [[x - r, y + r], [x + r, y - r]], INK.red, 2);
  };

  // Sequence diagram: participants as columns, messages top to bottom with their real text, revealed one at a time.
  // items: ['msg', from, to, y, text, color, { dash, lost }], ['box', col, y, text, chipColors], ['note', col, y, text, color, align], ['time', y, text]
  // A text can be [desktop, phone]; col may be fractional to sit between two lifelines. 'time' rows show with the next item.
  const seq = (root, { cols, height, end = height - 4, items, gut = [0, 0] }) => {
    const cap = say0(root);
    const shown = items.filter((it) => it[0] !== 'time').length;
    let idx = -1;
    const slot = items.map((it) => (it[0] === 'time' ? idx + 1 : ++idx));
    hwa.scene(root, {
      height, still: shown * 1.1 + 1,
      frame: (ctx, w, h, time, say) => {
        const st = hwa.steps(time, shown, 1.1, 3);
        const small = w < 480, g = gut[small ? 1 : 0], n = cols.length, cw = (w - g) / n, X = (c) => g + cw * (c + 0.5), hh = 34;
        const pick = (s) => (Array.isArray(s) ? s[small ? 1 : 0] : s), fs = small ? 11 : 12;
        cols.forEach((name, c) => {
          C.line(ctx, [[X(c), hh], [X(c), end]], LINE, 1);
          const bw = Math.min(cw - 8, 150);
          card(ctx, { x: X(c) - bw / 2, y: 0, w: bw, h: hh }, pick(name));
        });
        items.forEach(([kind, ...a], i) => {
          const k = st.k(slot[i]);
          if (k <= 0) return;
          ctx.save();
          ctx.globalAlpha = Math.min(1, k * 1.5);
          if (kind === 'time') pick(a[1]).split('\n').forEach((s, j) => C.text(ctx, s, 0, a[0] + j * 13, { size: 11, weight: 700, color: U.strong, base: 'middle' }));
          if (kind === 'msg') {
            const [p, q, y, s, col = INK.blue, { dash, lost } = {}] = a;
            const x0 = X(p) + (q > p ? 4 : -4), x1 = X(q) + (q > p ? -4 : 4);
            if (lost) {
              const xm = x0 + (x1 - x0) * 0.55;
              ctx.save(); ctx.setLineDash([4, 3]); C.line(ctx, C.pathAt([[x0, y], [xm, y]], k), col, 1.6); ctx.restore();
              if (k >= 1) cross(ctx, xm, y);
              C.text(ctx, pick(s), (x0 + xm) / 2, y - 7, { size: fs, weight: 700, color: col, align: 'center' });
            } else {
              C.arrow(ctx, [[x0, y], [x1, y]], k, col, { width: 1.6, dash: dash ? [4, 3] : null });
              C.text(ctx, pick(s), (x0 + x1) / 2, y - 7, { size: fs, weight: 700, color: col, align: 'center' });
            }
          }
          if (kind === 'box') tag(ctx, pick(a[2]), X(a[0]), a[1], a[3]);
          if (kind === 'note') {
            const [c, y, s, col, align = 'center'] = a;
            note(ctx, pick(s), X(c) + (align === 'left' ? 12 : align === 'right' ? -12 : 0), y, col, align, small ? 12 : 13);
          }
          ctx.restore();
        });
        say(cap);
      },
    });
  };

  // ① intake: answer after the spool write, fill the spool while ClickHouse is down, resend after it returns.
  const spoolSend = (root) => seq(root, {
    cols: ['에이전트', 'intake', '스풀 파일', 'ClickHouse'], height: 306, end: 300,
    items: [
      ['msg', 0, 1, 62, '데이터'],
      ['msg', 1, 2, 96, '파일에 쓰기'],
      ['msg', 1, 0, 130, '응답', INK.blue, { dash: true }],
      ['box', 1, 176, '별도 루프', WHITE],
      ['msg', 2, 1, 214, '한 묶음 읽기', INK.blue, { dash: true }],
      ['msg', 1, 3, 246, 'INSERT 묶음 1개'],
      ['msg', 3, 1, 276, 'ok', INK.blue, { dash: true }],
      ['box', 2, 294, '구간 삭제', WHITE],
    ],
  });
  // Agent keeps sending, INSERT fails at the hatched ClickHouse, the spool cells fill one by one.
  const spoolFill = (root) => {
    const cap = say0(root);
    hwa.scene(root, {
      height: 186, still: 5,
      frame: (ctx, w, h, time, say) => {
        const t = time % 7, small = w < 480, n = 2 + Math.round(7 * lin(t, 0.4, 4.6));
        const aw = small ? 62 : 90, gap = small ? 16 : 36, chw = small ? 92 : 140;
        const A = { x: 0, y: 30, w: aw, h: 44 }, CH = { x: w - chw, y: 30, w: chw, h: 44 }, I = { x: aw + gap, y: 30, w: w - aw - chw - 2 * gap, h: 44 };
        const SP = { x: I.x, y: 112, w: w - I.x, h: 64 };
        C.pill(ctx, 0, 0, 'ClickHouse 멈춤');
        note(ctx, `스풀 ${n}묶음`, w, 11, INK.orange, 'right', 12);
        C.arrow(ctx, [[A.x + A.w, cy(A)], [I.x, cy(I)]], 1, INK.blue, { width: 1.6 });
        C.arrow(ctx, [[cx(I), I.y + I.h], [cx(I), SP.y]], 1, INK.blue, { width: 1.6 });
        for (let j = 0; j < 3; j++) dot(ctx, mix([A.x + A.w + 4, cy(A)], [I.x - 8, cy(I)], (t * 0.8 + j / 3) % 1), U.blue, 2.6);
        // One batch drops from intake into the spool each time the count grows.
        const f = (t * 7 / 4.2) % 1;
        if (t < 4.6) dot(ctx, mix([cx(I), I.y + I.h + 4], [cx(I), SP.y - 4], f), U.orange, 3);
        card(ctx, A, '에이전트');
        card(ctx, I, 'intake');
        hatchBox(ctx, CH);
        C.text(ctx, 'ClickHouse', cx(CH), cy(CH), { size: 11, weight: 700, color: INK.red, align: 'center', base: 'middle' });
        ctx.save(); ctx.setLineDash([4, 3]); C.line(ctx, [[cx(CH), SP.y], [cx(CH), CH.y + CH.h]], INK.red, 1.6); ctx.restore();
        const my = (SP.y + CH.y + CH.h) / 2;
        cross(ctx, cx(CH), my);
        C.text(ctx, 'INSERT', cx(CH) - 12, my, { size: 11, weight: 700, color: INK.red, align: 'right', base: 'middle' });
        C.box(ctx, SP.x, SP.y, SP.w, SP.h, { fill: U.plot, r: 8 });
        C.text(ctx, '스풀 파일', SP.x + 10, SP.y + 14, { size: 11, weight: 700, color: U.strong, base: 'middle' });
        const N = 10, cg = 3, cw = (SP.w - 20 - (N - 1) * cg) / N;
        for (let j = 0; j < N; j++) {
          const x = SP.x + 10 + j * (cw + cg), y = SP.y + 28;
          C.box(ctx, x, y, cw, 26, j < n ? { fill: ORANGE[0], stroke: ORANGE[2], r: 4 } : { stroke: U.grid, r: 4 });
          if (j < n) C.text(ctx, String(j + 1), x + cw / 2, y + 13.5, { size: 11, weight: 600, color: ORANGE[1], align: 'center', base: 'middle' });
        }
        say(cap);
      },
    });
  };
  const spoolResend = (root) => seq(root, {
    cols: ['intake 스풀', 'ClickHouse'], height: 324, end: 318,
    items: [
      ['box', 1, 56, '복구', WHITE],
      ['msg', 0, 1, 92, 'INSERT 묶음 3'],
      ['msg', 1, 0, 120, 'ok', INK.blue, { dash: true }],
      ['box', 0, 144, '묶음 3 삭제', WHITE],
      ['msg', 0, 1, 184, 'INSERT 묶음 4'],
      ['box', 1, 208, '묶음 4', BLUE],
      ['msg', 1, 0, 236, 'ok', INK.blue, { lost: true }],
      ['msg', 0, 1, 274, 'INSERT 묶음 4', INK.orange],
      ['box', 1, 300, '묶음 4 (2번째)', RED],
    ],
  });
  each('spool', (root) => [spoolSend, spoolFill, spoolResend][Math.min(2, sceneOf(root))](root));

  // ② Active parts over time, drawn as it grows; the shape is simplified, the thresholds are the MergeTree defaults.
  each('parts', (root) => {
    const m = Math.min(1, sceneOf(root)), T = 7, THROW = 1.5 + 2004 / 400, cap = say0(root);
    const count = (r) => (m === 1 ? 6 + Math.floor((r % 3.2) / 0.8) : r < 1.5 ? 6 + 660 * r : Math.min(3000, 996 + 400 * (r - 1.5)));
    hwa.scene(root, {
      height: 206, still: 8,
      frame: (ctx, w, h, time, say) => {
        const now = Math.min(T, (time % 10) * T / 7.5);
        const small = w < 480, x0 = small ? 40 : 48, gy = 52, gh = 136, gw = w - x0 - 4, X = (s) => x0 + (s / T) * gw;
        C.pill(ctx, 0, 0, m ? 'INSERT 1만 행씩 초당 1번' : 'INSERT 100행씩 초당 100번');
        const c = Math.round(count(now)), over = !m && now >= THROW, slow = !m && now >= 1.5;
        note(ctx, `활성 파트 ${c.toLocaleString()}`, w, 11, over ? INK.red : slow ? INK.orange : U.strong, 'right', 12);
        const Y = C.panel(ctx, x0, gy, gw, gh, { max: 3300, ticks: [] });
        [[0, '0'], [1000, '1,000'], [3000, '3,000']].forEach(([v, s]) => C.text(ctx, s, x0 - 6, Y(v), { size: 11, align: 'right', base: 'middle' }));
        C.dashed(ctx, x0, Y(1000), x0 + gw, Y(1000), U.orange);
        C.dashed(ctx, x0, Y(3000), x0 + gw, Y(3000), U.red);
        C.text(ctx, 'parts_to_delay_insert', (m ? x0 + gw : X(THROW)) - 6, Y(1000) - 8, { size: 11, weight: 600, color: ORANGE[1], align: 'right', base: 'middle' });
        C.text(ctx, 'parts_to_throw_insert', x0 + 6, Y(3000) + 10, { size: 11, weight: 600, color: RED[1], base: 'middle' });
        if (over) {
          ctx.fillStyle = RED[0]; ctx.fillRect(X(THROW), gy + 1, X(now) - X(THROW), gh - 2);
          ctx.fillStyle = C.hatch(ctx, '#fecaca'); ctx.fillRect(X(THROW), gy + 1, X(now) - X(THROW), gh - 2);
        }
        const pts = [];
        for (let s = 0; s <= now; s += 0.02) pts.push([X(s), Y(count(s))]);
        C.line(ctx, pts, U.blue, 2);
        if (slow) C.dot(ctx, X(1.5), Y(1000), U.orange);
        if (over) C.dot(ctx, X(THROW), Y(3000), U.red);
        C.text(ctx, '시간 →', x0 + gw, gy + gh + 14, { size: 11, color: U.muted, align: 'right', base: 'middle' });
        say(cap);
      },
    });
  });

  // ③ Day partitions under a 15-day TTL: the oldest turns red, drops out whole, the row shifts and a new day joins.
  each('ttl', (root) => {
    const cap = say0(root);
    hwa.scene(root, {
      height: 128, still: 1.8,
      frame: (ctx, w, h, time, say) => {
        const t = time % 7, small = w < 480, D = 16, sw = w / D, bw = sw - (small ? 3 : 5), y = 62, bh = 40;
        const red = lin(t, 1, 1.6), gone = lin(t, 2.4, 3.2), shift = lin(t, 3.4, 4.4), add = lin(t, 4.4, 5);
        C.pill(ctx, 0, 0, 'spans 일 파티션 (11월)');
        const bx0 = sw, bx1 = w - (sw - bw);
        C.line(ctx, [[bx0, 54], [bx0, 46], [bx1, 46], [bx1, 54]], INK.blue, 1.2);
        C.text(ctx, 'TTL 15일', (bx0 + bx1) / 2, 37, { size: 11, weight: 700, color: INK.blue, align: 'center', base: 'middle' });
        for (let j = 0; j < D + 1; j++) {
          const label = String(3 + j);
          const x = (j - hwa.smooth(shift)) * sw, newest = j === D;
          const alpha = j === 0 ? 1 - gone : newest ? add : 1;
          if (alpha <= 0) continue;
          ctx.save();
          ctx.globalAlpha = alpha;
          const yy = j === 0 ? y - 18 * gone : y;
          if (j === 0 && red > 0) hatchBox(ctx, { x, y: yy, w: bw, h: bh });
          else C.box(ctx, x, yy, bw, bh, { stroke: '#adb5bd', r: 4 });
          const today = newest ? add >= 1 : j === D - 1 && shift === 0;
          if (today) lit2(ctx, { x, y, w: bw, h: bh });
          C.text(ctx, label, x + bw / 2, yy + bh / 2, { size: 11, weight: 600, color: j === 0 && red > 0 ? INK.red : U.strong, align: 'center', base: 'middle' });
          ctx.restore();
        }
        C.text(ctx, small ? '오늘' : '오늘 쓰는 파티션', w - (sw - bw), 118, { size: 11, weight: 700, color: INK.blue, align: 'right', base: 'middle' });
        say(cap);
      },
    });
  });

  // ④ worker recomputes the last five minutes each minute; a row later than that misses the rollup.
  each('rollup', (root) => seq(root, {
    cols: ['에이전트', ['spans 원본', '원본'], 'worker', ['롤업 1분', '롤업']], height: 276, end: 270, gut: [64, 44],
    items: [
      ['time', 62, '10:01'], ['msg', 0, 1, 62, ['10:01 행 103개', '103행']],
      ['time', 102, ['10:02\n~10:06', '10:02\n~06']], ['msg', 2, 3, 102, ['10:01 = 103 씀', '10:01=103']],
      ['note', 2.5, 126, '최근 5분', INK.blue],
      ['time', 170, '10:07'], ['msg', 0, 1, 170, ['늦은 10:01 행 1개', '늦은 1행'], INK.orange],
      ['box', 1, 196, '10:01=104', ORANGE],
      ['msg', 2, 3, 232, ['10:02~10:06만 집계', '10:02~06'], INK.blue],
      ['box', 3, 256, '10:01=103', RED],
    ],
  }));

  // ⑤ Ingest rate drawn over time around one heavy UI query; the hit turns the failing box red. 14 minutes is the case's figure.
  each('isolation', (root) => {
    const m = Math.min(1, sceneOf(root)), END = 20, HIT = 3, BACK = 17, cap = say0(root);
    const rate = (s) => (m === 0 && s >= HIT && s < BACK ? 0 : 1);
    hwa.scene(root, {
      height: 220, still: 9,
      frame: (ctx, w, h, time, say) => {
        const now = Math.min(END, (time % 12) * END / 9.5), hit = now >= HIT, down = m === 0 && hit && now < BACK;
        const small = w < 480, half = (w - 12) / 2;
        C.pill(ctx, 0, 0, m ? 'web 분리 + 쿼리 제한' : '한 프로세스');
        const box = (x) => ({ x: x + 8, y: 52, w: (m ? half : w / 2) - 16, h: 34 });
        if (m === 0) {
          if (down) hatchBox(ctx, { x: 0, y: 26, w, h: 66 }); else C.group(ctx, 0, 26, w, 66);
          C.text(ctx, '백엔드 프로세스', 10, 39, { size: 11, weight: 700, color: down ? INK.red : U.text, base: 'middle' });
          card(ctx, box(0), 'intake', down ? '종료' : null, { subColor: INK.red });
          card(ctx, box(w / 2), 'web', down ? '스택 오버플로' : null, { subColor: INK.red });
        } else {
          C.group(ctx, 0, 26, half, 66, 'intake 프로세스', 39);
          C.group(ctx, half + 12, 26, half, 66, 'web 프로세스', 39);
          card(ctx, box(0), 'intake');
          const wb = box(half + 12);
          if (hit) { hatchBox(ctx, wb); C.text(ctx, 'web', cx(wb), cy(wb) - 7, { size: 11, weight: 700, color: INK.red, align: 'center', base: 'middle' }); C.text(ctx, '쿼리 중단', cx(wb), cy(wb) + 8, { size: 11, color: INK.red, align: 'center', base: 'middle' }); }
          else card(ctx, wb, 'web');
        }
        const x0 = small ? 36 : 42, gy = 132, gh = 66, gw = w - x0 - 4, X = (s) => x0 + (s / END) * gw;
        C.text(ctx, 'intake 수집 속도', 0, 108, { size: 11, weight: 600, color: U.text, base: 'middle' });
        const Y = C.panel(ctx, x0, gy, gw, gh, { max: 1.3, ticks: [] });
        [[0, '0'], [1, '평소']].forEach(([v, s]) => C.text(ctx, s, x0 - 6, Y(v), { size: 11, align: 'right', base: 'middle' }));
        if (down || (m === 0 && now >= BACK)) {
          const x1 = X(Math.min(now, BACK));
          ctx.fillStyle = RED[0]; ctx.fillRect(X(HIT), gy + 1, x1 - X(HIT), gh - 2);
          ctx.fillStyle = C.hatch(ctx, '#fecaca'); ctx.fillRect(X(HIT), gy + 1, x1 - X(HIT), gh - 2);
          if (now >= BACK) note(ctx, '14분', X((HIT + BACK) / 2), Y(0.5), INK.red, 'center', 13);
        }
        const pts = [];
        for (let s = 0; s <= now; s += 0.02) pts.push([X(s), Y(rate(s))]);
        C.line(ctx, pts, U.blue, 2);
        if (hit) {
          C.event(ctx, X(HIT), gy - 2, gy + gh, '', m ? INK.purple : INK.red);
          C.text(ctx, 'UI 쿼리', X(HIT) + 4, gy - 8, { size: 11, weight: 700, color: m ? INK.purple : INK.red });
        }
        if (m === 0 && now >= BACK) {
          C.event(ctx, X(BACK), gy - 2, gy + gh, '', U.strong);
          C.text(ctx, '재시작', X(BACK), gy - 8, { size: 11, weight: 700, color: U.strong, align: 'center' });
        }
        C.text(ctx, '시간 →', x0 + gw, gy + gh + 14, { size: 11, color: U.muted, align: 'right', base: 'middle' });
        say(cap);
      },
    });
  });

  // ⑥ primary.idx marks one key per 8,192-row granule; a WHERE on the key reads only the granules it can touch.
  // Rows appear one by one: granules, then index marks, then the read set fills blue as the index is checked.
  each('granules', (root) => {
    const G = 10, cur = Math.min(4, sceneOf(root)), cap = say0(root);
    const SVC = ['api', 'api', 'api', 'auth', 'auth', 'auth', 'db', 'db', 'web', 'web'];
    const TM = ['00:00', '08:00', '16:00', '05:00', '13:00', '21:00', '03:00', '15:00', '02:00', '14:00'];
    const TM2 = ['00:00', '02:24', '04:48', '07:12', '09:36', '12:00', '14:24', '16:48', '19:12', '21:36'];
    const SV2 = ['api', 'db', 'auth', 'web', 'api', 'db', 'auth', 'web', 'api', 'db'];
    const PICK = [null, null, [2, 3, 4, 5], [4, 5], [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]][cur];
    const Q = ['ORDER BY (service, time)', 'ORDER BY (service, time)', "WHERE service = 'auth'", "WHERE service = 'auth' AND time >= '14:00'", "ORDER BY (time, service) / WHERE service = 'auth'"][cur];
    const TITLE = ['8,192행씩 그래뉼', 'primary.idx 마크', '첫 열로 거르기', '둘째 열까지 거르기', '순서를 바꾼 키'][cur];
    hwa.scene(root, {
      height: 336, still: 6.5,
      frame: (ctx, w, h, time, say) => {
        const st = hwa.steps(time, G, 0.5, 3), small = w < 480, swap = cur === 4;
        const seen = st.done ? G : st.active + 1;
        C.pill(ctx, 0, 0, TITLE);
        const got = PICK ? PICK.filter((g) => g < seen).length : 0;
        const metric = cur === 0 ? `${(seen * 8192).toLocaleString()}행` : cur === 1 ? `인덱스 ${seen}줄` : `읽을 그래뉼 ${got}/10`;
        note(ctx, metric, w, 11, cur === 4 ? INK.red : cur > 1 ? INK.blue : U.strong, 'right', 12);
        (small && Q.includes(' / ') ? Q.split(' / ') : [Q.replace(' / ', '   ')]).forEach((s, j) => C.text(ctx, s, 0, 36 + j * 15, { size: 11, weight: 600, color: U.strong, base: 'middle' }));
        const mw = small ? 92 : 130, gx = cur ? mw + (small ? 12 : 22) : 0, bw = w - gx, y0 = 86, rh = 24;
        if (cur >= 1) C.text(ctx, 'primary.idx', 0, y0 - 10, { size: 11, weight: 700, color: U.strong });
        C.text(ctx, '그래뉼 (8,192행씩)', gx, y0 - 10, { size: 11, weight: 700, color: U.strong });
        for (let g = 0; g < G; g++) {
          const y = y0 + g * rh, my = y + rh / 2 - 1, k = st.k(g), on = PICK && PICK.includes(g) && k > 0, off = PICK && !PICK.includes(g) && k > 0;
          const showG = cur === 0 ? k > 0 : true, showI = cur === 1 ? k > 0 : cur > 1;
          if (showI) {
            ctx.save(); ctx.globalAlpha = cur === 1 ? Math.min(1, k * 1.5) : 1;
            C.box(ctx, 0, y + 1, mw, rh - 4, { stroke: !PICK || k <= 0 || st.done ? '#adb5bd' : U.accent, r: 4 });
            C.text(ctx, swap ? `${TM2[g]}, ${SV2[g]}` : `${SVC[g]}, ${TM[g]}`, 8, my, { size: 11, color: U.strong, base: 'middle' });
            C.line(ctx, [[mw, my], [gx, my]], on ? BLUE[2] : LINE, 1);
            ctx.restore();
          }
          if (!showG) continue;
          ctx.save(); ctx.globalAlpha = cur === 0 ? Math.min(1, k * 1.5) : 1;
          if (on) C.box(ctx, gx, y + 1, bw, rh - 4, { fill: BLUE[0], stroke: BLUE[2], r: 4 });
          else C.box(ctx, gx, y + 1, bw, rh - 4, off ? { stroke: U.grid, dash: [3, 3], r: 4 } : { fill: U.cell, stroke: U.cell, r: 4 });
          C.text(ctx, `그래뉼 ${g}`, gx + 8, my, { size: 11, weight: 600, color: on ? BLUE[1] : off ? U.muted : U.strong, base: 'middle' });
          if (!PICK) C.text(ctx, '8,192행', gx + bw - 8, my, { size: 11, color: U.muted, align: 'right', base: 'middle' });
          ctx.restore();
        }
        say(cap);
      },
    });
  });

  // ⑦ One aggregate over five rows: the read head sweeps row blocks (row store) or only three column files (column store).
  each('columns', (root) => {
    const col = sceneOf(root) === 1, R = 5, USE = [0, 1, 3], cap = say0(root);
    const NAMES = ['time', 'service', 'trace_id', 'duration', 'status', 'attrs'];
    const VALS = [['10:00', 'api', 'a1f3', '120', '200', '{…}'], ['10:00', 'auth', 'b7c2', '45', '200', '{…}'], ['10:01', 'db', 'c9e1', '310', '500', '{…}'],
      ['10:01', 'api', 'd4a8', '98', '200', '{…}'], ['10:02', 'web', 'e2b5', '67', '200', '{…}']];
    const N = col ? USE.length : R;
    hwa.scene(root, {
      height: 232, still: N + 1.5,
      frame: (ctx, w, h, time, say) => {
        const st = hwa.steps(time, N, 1, 3), seen = st.done ? N : st.active + 1;
        const read = (r, c) => (col ? USE.indexOf(c) >= 0 && USE.indexOf(c) < seen : r < seen);
        const small = w < 480, gx0 = 3, gw = w - 6, cg = small ? 4 : 8, cw = (gw - 5 * cg) / 6, ch = 24, rg = 5, gy = 62;
        const X = (c) => gx0 + c * (cw + cg), Y = (r) => gy + r * (ch + rg), bottom = Y(R) - rg;
        C.pill(ctx, 0, 0, col ? '컬럼 저장' : '행 지향 저장');
        note(ctx, `읽은 칸 ${seen * (col ? R : 6)}/30`, w, 11, col ? INK.blue : INK.orange, 'right', 12);
        NAMES.forEach((s, c) => C.text(ctx, s, X(c) + cw / 2, 48, { size: 11, weight: USE.includes(c) ? 700 : 400, color: USE.includes(c) ? U.strong : U.muted, align: 'center', base: 'middle' }));
        // File boundaries: one block per row, or one file per column.
        for (let j = 0; j < (col ? 6 : R); j++) {
          const cur = !st.done && (col ? USE[st.active] === j : st.active === j);
          ctx.strokeStyle = cur ? U.accent : '#94a3b8';
          ctx.lineWidth = cur ? 2 : 1;
          ctx.beginPath();
          if (col) ctx.roundRect(X(j) - 2.5, gy - 2.5, cw + 5, bottom - gy + 5, 5);
          else ctx.roundRect(gx0 - 2.5, Y(j) - 2.5, gw + 5, ch + 5, 5);
          ctx.stroke();
        }
        ctx.lineWidth = 1;
        for (let r = 0; r < R; r++) for (let c = 0; c < 6; c++) {
          const use = USE.includes(c), got = read(r, c), skip = col && !use;
          const style = !got ? { stroke: U.grid, dash: skip ? [2, 2] : null, r: 3 } : use ? { fill: BLUE[0], stroke: BLUE[2], r: 3 } : { fill: ORANGE[0], stroke: ORANGE[2], r: 3 };
          C.box(ctx, X(c), Y(r), cw, ch, style);
          C.text(ctx, VALS[r][c], X(c) + cw / 2, Y(r) + ch / 2 + 0.5, { size: 11, weight: 600, color: !got ? U.muted : use ? BLUE[1] : ORANGE[1], align: 'center', base: 'middle' });
        }
        let lx = 0;
        [['필요한 값', BLUE], ['버리는 값', ORANGE], ['안 읽음', WHITE]].forEach(([s, c]) => {
          C.box(ctx, lx, bottom + 14, 12, 12, { fill: c[0], stroke: c[2], dash: c === WHITE ? [2, 2] : null, r: 2 });
          C.text(ctx, s, lx + 17, bottom + 20.5, { size: 11, base: 'middle' });
          lx += 34 + tw(ctx, s, 11);
        });
        say(cap);
      },
    });
  });

  // ReplicatedMergeTree: the part spreads through the Keeper log; a resent block stops at its hash.
  each('replica', (root) => (sceneOf(root) === 0 ? seq(root, {
    cols: ['수집기', '레플리카 1', 'Keeper', '레플리카 2'], height: 338, end: 332,
    items: [
      ['msg', 0, 1, 62, ['INSERT 블록', 'INSERT']],
      ['box', 1, 88, ['all_5_5_0 쓰기', '파트 쓰기'], BLUE],
      ['msg', 1, 2, 124, ['log-5: all_5_5_0', 'log-5']],
      ['msg', 1, 0, 154, 'ok', INK.blue, { dash: true }],
      ['msg', 3, 2, 192, ['새 로그 확인', '로그 확인'], INK.blue, { dash: true }],
      ['msg', 2, 3, 222, 'log-5', INK.blue, { dash: true }],
      ['msg', 3, 1, 262, ['GET all_5_5_0 (HTTP)', 'HTTP GET'], INK.purple],
      ['msg', 1, 3, 294, ['파트 파일', '파트 파일']],
      ['box', 3, 320, ['all_5_5_0 저장', '파트 저장'], BLUE],
    ],
  }) : seq(root, {
    cols: ['수집기', '레플리카 1', 'Keeper'], height: 312, end: 306,
    items: [
      ['msg', 0, 1, 62, ['INSERT 블록 (해시 9f3a)', 'INSERT 9f3a']],
      ['msg', 1, 2, 94, ['해시 9f3a 등록', '9f3a 등록']],
      ['msg', 1, 0, 126, 'ok', INK.blue, { lost: true }],
      ['msg', 0, 1, 180, ['같은 블록 재전송', '재전송'], INK.orange],
      ['msg', 1, 2, 212, ['9f3a 있나?', '9f3a?']],
      ['msg', 2, 1, 242, '이미 있음', INK.blue, { dash: true }],
      ['box', 1, 270, ['새 파트 없음', '파트 없음'], WHITE],
      ['msg', 1, 0, 300, 'ok', INK.blue, { dash: true }],
    ],
  })));

  // ---- One frame for the whole path: agent, intake pod, web, worker and ClickHouse. Overview and alternatives share it.
  const badge = (ctx, [x, y], n, color) => {
    ctx.beginPath(); ctx.arc(x, y, 8, 0, TAU); ctx.fillStyle = color; ctx.fill();
    C.text(ctx, '①②③④⑤⑥⑦'[n - 1], x, y + 0.5, { size: 11, weight: 700, color: '#fff', align: 'center', base: 'middle' });
  };
  const topo = (w) => {
    const small = w < 480, lw = small ? 56 : 84, mx = lw + (small ? 12 : 44), mw = small ? 76 : 132;
    const x0 = mx + mw + (small ? 22 : 60), cw = w - x0, SPN = { x: x0 + 10, y: 36, w: cw - 20, h: 171 }, ro = small ? 30 : 60;
    const dw = small ? 78 : 110, sx = x0 + dw + (small ? 12 : 30), sw = w - sx;
    return {
      small, x0, cw, gx: mx + mw + (small ? 11 : 30),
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
    C.box(ctx, b.x, b.y, b.w, b.h, { stroke: '#adb5bd', r: 8 });
    C.text(ctx, 'spans', b.x + 10, b.y + 16, { size: 11, weight: 700, color: U.strong, base: 'middle' });
    C.text(ctx, 'MergeTree', b.x + b.w - 10, b.y + 16, { size: 11, align: 'right', base: 'middle' });
    C.text(ctx, '일 파티션', b.x + b.w - 10, b.y + 36, { size: 11, align: 'right', base: 'middle' });
    for (let j = 0; j < n; j++) C.box(ctx, b.x + 8 + j * (bw + 4), 86, bw, 32, j ? { fill: U.cell, stroke: '#adb5bd', r: 4 } : { stroke: INK.red, dash: [3, 3], r: 4 });
    [[T.IDX, 'primary.idx'], [T.COL, '열 파일 .bin']].forEach(([r, s]) => {
      C.box(ctx, r.x, r.y, r.w, r.h, { stroke: '#adb5bd', r: 4 });
      C.text(ctx, s, r.x + 8, cy(r), { size: 11, color: U.strong, base: 'middle' });
    });
  };
  const drawFrame = (ctx, T, v) => {
    const { small } = T, R = routes(T, v), col = { w: U.blue, r: U.purple, n: '#868e96' };
    C.group(ctx, T.POD.x, T.POD.y, T.POD.w, v === 'kafka' ? 66 : T.POD.h, small ? '파드' : 'intake 파드');
    if (v === 'replicated') [[T.R1, '레플리카 1'], [T.R2, '레플리카 2']].forEach(([b, s]) => C.group(ctx, b.x, b.y, b.w, b.h, s));
    else if (v === 'shard') [[T.S1, '샤드 1'], [T.S2, '샤드 2']].forEach(([b, s]) => C.group(ctx, b.x, b.y, b.w, b.h, s));
    else C.group(ctx, T.x0, 12, T.cw, 256, 'ClickHouse');
    Object.values(R).forEach(([p, k]) => C.arrow(ctx, p, 1, col[k], { width: 1.6 }));
    card(ctx, T.AG, '에이전트');
    card(ctx, T.UI, 'UI');
    card(ctx, T.IN, 'intake', v === 'kafka' ? '여러 개' : null, { lit: v === 'kafka' });
    if (v === 'kafka') card(ctx, T.K, 'Kafka', '메시지 큐', { lit: true }); else card(ctx, T.SP, '스풀', small ? '디스크' : '로컬 디스크');
    card(ctx, T.WEB, 'web', '쿼리 제한');
    const far = v === 'replicated' || v === 'shard';
    card(ctx, T.WK, 'worker', v === 'mv' ? '모니터만' : null, { dim: far, lit: v === 'mv', dash: far ? [3, 3] : null });
    if (v === 'replicated') {
      card(ctx, T.R1c, 'spans', 'INSERT 받음');
      card(ctx, T.KP, small ? 'Keeper' : 'Keeper 복제 로그');
      card(ctx, T.R2c, 'spans', '조회 받음', { lit: true });
    } else if (v === 'shard') {
      card(ctx, T.D, 'Distributed', '데이터 없음', { lit: true });
      card(ctx, T.S1c, 'spans', small ? '일부' : '데이터 일부');
      card(ctx, T.S2c, 'spans', small ? '일부' : '데이터 일부');
    } else {
      spansBox(ctx, T);
      card(ctx, T.RU, '롤업', v === 'mv' ? '구체화 뷰' : '1분 집계', { lit: v === 'mv' });
    }
    return R;
  };

  each('overview', (root) => still(root, 300, (ctx, w) => {
    const T = topo(w), R = drawFrame(ctx, T, ''), mid = (k) => at(R[k][0], 0.5);
    const [a, b, c, d] = [mid('ag'), mid('ins'), mid('wkOut'), mid('q')];
    badge(ctx, [a[0], a[1] - 12], 1, U.blue);
    badge(ctx, [b[0], b[1] - 12], 2, U.blue);
    badge(ctx, [T.SPN.x + 12, 84], 3, U.blue);
    badge(ctx, [c[0], c[1] + 12], 4, U.blue);
    badge(ctx, [d[0], d[1] - 12], 5, U.purple);
    badge(ctx, [T.IDX.x + T.IDX.w - 12, cy(T.IDX)], 6, U.purple);
    badge(ctx, [T.COL.x + T.COL.w - 12, cy(T.COL)], 7, U.purple);
    note(ctx, '①~④ 쓰기', w / 2 - 8, 288, INK.blue, 'right', 12.5);
    note(ctx, '⑤~⑦ 읽기', w / 2 + 8, 288, INK.purple, 'left', 12.5);
  }));

  // Alternatives: the same frame with one part swapped (accent border); dots flow along the write (blue) and read (purple) paths.
  ['kafka', 'mv', 'replicated', 'shard'].forEach((v) => each(v, (root) => {
    const cap = say0(root), col = { w: U.blue, r: U.purple, n: U.slate };
    hwa.scene(root, {
      height: 272, still: 1.2,
      frame: (ctx, w, h, time, say) => {
        const R = drawFrame(ctx, topo(w), v);
        Object.values(R).forEach(([p, k], i) => {
          for (let j = 0; j < 2; j++) dot(ctx, at(p, (time * 0.45 + j / 2 + i * 0.13) % 1), col[k], 3);
        });
        say(cap);
      },
    });
  }));
})();
