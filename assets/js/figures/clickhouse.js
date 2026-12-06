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

  // Sequence diagram: participants as columns, messages top to bottom with their real text.
  // items: ['msg', from, to, y, text, color, { dash, lost }], ['box', col, y, text, chipColors], ['note', col, y, text, color, align], ['time', y, text]
  // A text can be [desktop, phone]; col may be fractional to sit between two lifelines.
  const seq = (root, { cols, height, end = height - 4, items, gut = [0, 0] }) => still(root, height, (ctx, w) => {
    const small = w < 480, g = gut[small ? 1 : 0], n = cols.length, cw = (w - g) / n, X = (c) => g + cw * (c + 0.5), hh = 34;
    const pick = (s) => (Array.isArray(s) ? s[small ? 1 : 0] : s), fs = small ? 11 : 12;
    cols.forEach((name, c) => {
      C.line(ctx, [[X(c), hh], [X(c), end]], LINE, 1);
      const bw = Math.min(cw - 8, 150);
      card(ctx, { x: X(c) - bw / 2, y: 0, w: bw, h: hh }, pick(name));
    });
    items.forEach(([kind, ...a]) => {
      if (kind === 'time') pick(a[1]).split('\n').forEach((s, j) => C.text(ctx, s, 0, a[0] + j * 13, { size: 11, weight: 700, color: U.strong, base: 'middle' }));
      if (kind === 'msg') {
        const [p, q, y, s, col = INK.blue, { dash, lost } = {}] = a;
        const x0 = X(p) + (q > p ? 4 : -4), x1 = X(q) + (q > p ? -4 : 4);
        if (lost) {
          const xm = x0 + (x1 - x0) * 0.55;
          ctx.save(); ctx.setLineDash([4, 3]); C.line(ctx, [[x0, y], [xm, y]], col, 1.6); ctx.restore();
          cross(ctx, xm, y);
          C.text(ctx, pick(s), (x0 + xm) / 2, y - 7, { size: fs, weight: 700, color: col, align: 'center' });
          C.text(ctx, lost, xm, y + 16, { size: 11, weight: 700, color: INK.red, align: 'center', base: 'middle' });
          return;
        }
        C.arrow(ctx, [[x0, y], [x1, y]], 1, col, { width: 1.6, dash: dash ? [4, 3] : null });
        C.text(ctx, pick(s), (x0 + x1) / 2, y - 7, { size: fs, weight: 700, color: col, align: 'center' });
      }
      if (kind === 'box') tag(ctx, pick(a[2]), X(a[0]), a[1], a[3]);
      if (kind === 'note') {
        const [c, y, s, col, align = 'center'] = a;
        note(ctx, pick(s), X(c) + (align === 'left' ? 12 : align === 'right' ? -12 : 0), y, col, align, small ? 12 : 13);
      }
    });
  });

  // ① intake: answer after the spool write, fill the spool while ClickHouse is down, resend after it returns.
  const spoolSend = (root) => seq(root, {
    cols: ['에이전트', 'intake', '스풀 파일', 'ClickHouse'], height: 318, end: 300,
    items: [
      ['msg', 0, 1, 62, '데이터'],
      ['msg', 1, 2, 96, '파일에 쓰기'],
      ['msg', 1, 0, 130, '응답', INK.blue, { dash: true }],
      ['note', 1, 130, 'ClickHouse를 기다리지 않는다', INK.green, 'left'],
      ['box', 1, 188, '별도 루프', WHITE],
      ['msg', 2, 1, 222, '한 묶음 읽기', INK.blue, { dash: true }],
      ['msg', 1, 3, 254, 'INSERT 묶음 1개'],
      ['msg', 3, 1, 284, 'ok', INK.blue, { dash: true }],
      ['box', 2, 300, ['보낸 구간 삭제', '구간 삭제'], WHITE],
    ],
  });
  const spoolFill = (root) => {
    const cap = say0(root);
    hwa.scene(root, {
      height: 224, still: 5,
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
        card(ctx, A, '에이전트');
        card(ctx, I, 'intake', '계속 받음', { subColor: INK.orange });
        hatchBox(ctx, CH);
        C.text(ctx, 'ClickHouse', cx(CH), cy(CH) - 7, { size: 11, weight: 700, color: INK.red, align: 'center', base: 'middle' });
        C.text(ctx, '응답 없음', cx(CH), cy(CH) + 8, { size: 11, color: INK.red, align: 'center', base: 'middle' });
        ctx.save(); ctx.setLineDash([4, 3]); C.line(ctx, [[cx(CH), SP.y], [cx(CH), CH.y + CH.h]], INK.red, 1.6); ctx.restore();
        const my = (SP.y + CH.y + CH.h) / 2;
        cross(ctx, cx(CH), my);
        C.text(ctx, 'INSERT 실패', cx(CH) - 12, my, { size: 11, weight: 700, color: INK.red, align: 'right', base: 'middle' });
        C.box(ctx, SP.x, SP.y, SP.w, SP.h, { fill: U.plot, r: 8 });
        C.text(ctx, small ? '스풀 파일 (로컬 디스크)' : '스풀 파일 (intake 파드의 로컬 디스크)', SP.x + 10, SP.y + 14, { size: 11, weight: 700, color: U.strong, base: 'middle' });
        const N = 10, cg = 3, cw = (SP.w - 20 - (N - 1) * cg) / N;
        for (let j = 0; j < N; j++) {
          const x = SP.x + 10 + j * (cw + cg), y = SP.y + 28;
          C.box(ctx, x, y, cw, 26, j < n ? { fill: ORANGE[0], stroke: ORANGE[2], r: 4 } : { stroke: U.grid, r: 4 });
          if (j < n) C.text(ctx, String(j + 1), x + cw / 2, y + 13.5, { size: 11, weight: 600, color: ORANGE[1], align: 'center', base: 'middle' });
        }
        note(ctx, '수집은 계속되고 스풀만 늘어난다', w / 2, 204, INK.orange, 'center', small ? 12 : 13);
        say(cap);
      },
    });
  };
  const spoolResend = (root) => seq(root, {
    cols: ['intake 스풀', 'ClickHouse'], height: 352, end: 318,
    items: [
      ['box', 1, 56, 'ClickHouse 복구', WHITE],
      ['msg', 0, 1, 92, 'INSERT 묶음 3'],
      ['msg', 1, 0, 120, 'ok', INK.blue, { dash: true }],
      ['box', 0, 144, '묶음 3 삭제', WHITE],
      ['msg', 0, 1, 184, 'INSERT 묶음 4'],
      ['box', 1, 208, '묶음 4 저장', BLUE],
      ['msg', 1, 0, 236, 'ok', INK.blue, { lost: '응답 끊김' }],
      ['msg', 0, 1, 282, 'INSERT 묶음 4 (재전송)', INK.orange],
      ['box', 1, 306, '묶음 4 한 번 더 저장', RED],
      ['note', 0.5, 338, '같은 행이 두 번 들어간다', INK.red],
    ],
  });
  each('spool', (root) => [spoolSend, spoolFill, spoolResend][Math.min(2, sceneOf(root))](root));

  // ② Active parts over time; the shape is simplified, the thresholds are the MergeTree defaults.
  each('parts', (root) => {
    const m = Math.min(1, sceneOf(root)), T = 7, THROW = 1.5 + 2004 / 400;
    const count = (r) => (m === 1 ? 6 + Math.floor((r % 3.2) / 0.8) : r < 1.5 ? 6 + 660 * r : Math.min(3000, 996 + 400 * (r - 1.5)));
    still(root, 222, (ctx, w) => {
      const small = w < 480, x0 = small ? 40 : 48, gy = 52, gh = 136, gw = w - x0 - 4, X = (s) => x0 + (s / T) * gw;
      C.pill(ctx, 0, 0, m ? 'INSERT 1만 행씩 초당 1번' : 'INSERT 100행씩 초당 100번');
      C.text(ctx, '활성 파트 수 (파티션 하나)', 0, 34, { size: 11, weight: 600, color: U.text, base: 'middle' });
      const Y = C.panel(ctx, x0, gy, gw, gh, { max: 3300, ticks: [] });
      [[0, '0'], [1000, '1,000'], [3000, '3,000']].forEach(([v, s]) => C.text(ctx, s, x0 - 6, Y(v), { size: 11, align: 'right', base: 'middle' }));
      const edge = m ? x0 + gw - 6 : X(THROW) - 6;
      C.dashed(ctx, x0, Y(1000), x0 + gw, Y(1000), U.orange);
      C.dashed(ctx, x0, Y(3000), x0 + gw, Y(3000), U.red);
      C.text(ctx, 'parts_to_delay_insert', edge, Y(1000) - 7, { size: 11, weight: 600, color: ORANGE[1], align: 'right', base: 'middle' });
      C.text(ctx, 'parts_to_throw_insert', edge, Y(3000) - 7, { size: 11, weight: 600, color: RED[1], align: 'right', base: 'middle' });
      if (!m) { ctx.fillStyle = RED[0]; ctx.fillRect(X(THROW), gy + 1, X(T) - X(THROW) - 1, gh - 2); }
      const pts = [];
      for (let s = 0; s <= T; s += 0.02) pts.push([X(s), Y(count(s))]);
      C.line(ctx, pts, U.blue, 2);
      if (!m) {
        C.dot(ctx, X(1.5), Y(1000), U.orange);
        C.dot(ctx, X(THROW), Y(3000), U.red);
        const fs = small ? 12 : 13, red = small ? '3,000개 넘자 INSERT 거부' : '3,000개 넘자 Too many parts로 거부', end = x0 + 8 + tw(ctx, red, fs, 700) + 6;
        note(ctx, red, x0 + 8, Y(2650), INK.red, 'left', fs);
        C.line(ctx, [[end, Y(2650)], [X(THROW) - 5, Y(3000) + 3]], INK.red, 1);
        note(ctx, '1,000개 넘자 INSERT 지연', X(1.5) + 10, Y(1000) + 16, INK.orange, 'left', fs);
      } else {
        C.line(ctx, [[X(3.5), Y(450)], [X(3.5), Y(30)]], INK.green, 1);
        note(ctx, '머지가 따라가 파트 6~9개에 머문다', X(3.5), Y(600), INK.green, 'center', small ? 12 : 13);
      }
      C.text(ctx, '시간 →', x0 + gw, gy + gh + 14, { size: 11, color: U.muted, align: 'right', base: 'middle' });
      C.text(ctx, '곡선 모양은 단순화', x0, gy + gh + 14, { size: 11, color: U.muted, base: 'middle' });
    });
  });

  // ③ Day partitions under a 15-day TTL: the oldest goes as a whole directory.
  each('ttl', (root) => still(root, 176, (ctx, w) => {
    const small = w < 480, D = 16, sw = w / D, bw = sw - (small ? 3 : 5), y = 62, bh = 40;
    C.pill(ctx, 0, 0, small ? 'spans 일 파티션 (11월)' : 'spans 일 단위 파티션, 2026년 11월');
    const bx0 = sw, bx1 = w - (sw - bw);
    C.line(ctx, [[bx0, 54], [bx0, 46], [bx1, 46], [bx1, 54]], INK.blue, 1.2);
    C.text(ctx, 'TTL 15일: 11-04 ~ 11-18 보존', (bx0 + bx1) / 2, 37, { size: 11, weight: 700, color: INK.blue, align: 'center', base: 'middle' });
    for (let j = 0; j < D; j++) {
      const x = j * sw, day = 3 + j, label = small ? String(day) : `11-${String(day).padStart(2, '0')}`;
      if (j === 0) hatchBox(ctx, { x, y, w: bw, h: bh });
      else C.box(ctx, x, y, bw, bh, { stroke: j === D - 1 ? U.accent : '#adb5bd', r: 4 });
      if (j === D - 1) lit2(ctx, { x, y, w: bw, h: bh });
      C.text(ctx, label, x + bw / 2, y + bh / 2, { size: 11, weight: 600, color: j === 0 ? INK.red : U.strong, align: 'center', base: 'middle' });
    }
    C.line(ctx, [[bw / 2, y + bh], [bw / 2, 128]], INK.red, 1);
    note(ctx, '11-03: 15일 지남, 행을 고르지 않고 파티션째 삭제', 0, 136, INK.red, 'left', small ? 11.5 : 12.5);
    C.line(ctx, [[w - (sw - bw) - bw / 2, y + bh], [w - (sw - bw) - bw / 2, 152]], INK.blue, 1);
    note(ctx, '11-18: 오늘 행이 쌓이는 파티션', w - (sw - bw), 162, INK.blue, 'right', small ? 11.5 : 12.5);
  }));

  // ④ worker recomputes the last five minutes each minute; a row later than that misses the rollup.
  each('rollup', (root) => seq(root, {
    cols: ['에이전트', ['spans 원본', '원본'], 'worker', ['롤업 1분', '롤업']], height: 310, end: 270, gut: [64, 44],
    items: [
      ['time', 62, '10:01'], ['msg', 0, 1, 62, ['10:01 행 103개', '103행']],
      ['time', 102, ['10:02\n~10:06', '10:02\n~06']], ['msg', 2, 3, 102, ['10:01 = 103 씀', '10:01=103']],
      ['note', 2.5, 126, ['매분 최근 5분을 다시 집계', '매분 최근 5분'], INK.blue],
      ['time', 170, '10:07'], ['msg', 0, 1, 170, ['늦은 10:01 행 1개', '늦은 1행'], INK.orange],
      ['box', 1, 196, '10:01=104', ORANGE],
      ['msg', 2, 3, 232, ['10:02~10:06만 집계', '10:02~06'], INK.blue],
      ['box', 3, 256, '10:01=103', RED],
      ['note', 2, 294, '10:01은 창 밖: 원본 104, 롤업 103', INK.red],
    ],
  }));

  // ⑤ Ingest rate around one heavy UI query, with and without the web split. 14 minutes is the case's figure.
  each('isolation', (root) => {
    const m = Math.min(1, sceneOf(root)), END = 20, HIT = 3, BACK = 17;
    still(root, 232, (ctx, w) => {
      const small = w < 480, half = (w - 12) / 2;
      C.pill(ctx, 0, 0, m ? 'web 분리 + 쿼리 제한' : '한 프로세스');
      const box = (x, label) => ({ x: x + 8, y: 52, w: (m ? half : w / 2) - 16, h: 34, label });
      if (m === 0) {
        hatchBox(ctx, { x: 0, y: 26, w, h: 66 });
        C.text(ctx, '백엔드 프로세스 하나', 10, 39, { size: 11, weight: 700, color: INK.red, base: 'middle' });
        card(ctx, box(0), 'intake', '함께 종료', { subColor: INK.red });
        card(ctx, box(w / 2), 'web', '스택 오버플로', { subColor: INK.red });
      } else {
        C.group(ctx, 0, 26, half, 66, 'intake 프로세스', 39);
        C.group(ctx, half + 12, 26, half, 66, 'web 프로세스', 39);
        card(ctx, box(0), 'intake', '그대로 받음');
        card(ctx, box(half + 12), 'web', '읽는 양 한도 초과', { subColor: INK.red });
      }
      const x0 = small ? 36 : 42, gy = 138, gh = 66, gw = w - x0 - 4, X = (s) => x0 + (s / END) * gw;
      C.text(ctx, 'intake 수집 속도 (행/초)', 0, 110, { size: 11, weight: 600, color: U.text, base: 'middle' });
      const Y = C.panel(ctx, x0, gy, gw, gh, { max: 1.3, ticks: [] });
      [[0, '0'], [1, '평소']].forEach(([v, s]) => C.text(ctx, s, x0 - 6, Y(v), { size: 11, align: 'right', base: 'middle' }));
      if (m === 0) {
        ctx.fillStyle = RED[0]; ctx.fillRect(X(HIT), gy + 1, X(BACK) - X(HIT), gh - 2);
        ctx.fillStyle = C.hatch(ctx, '#fecaca'); ctx.fillRect(X(HIT), gy + 1, X(BACK) - X(HIT), gh - 2);
        C.line(ctx, [[X(0), Y(1)], [X(HIT), Y(1)], [X(HIT), Y(0)], [X(BACK), Y(0)], [X(BACK), Y(1)], [X(END), Y(1)]], U.blue, 2);
        C.event(ctx, X(HIT), gy - 2, gy + gh, '', INK.red);
        C.event(ctx, X(BACK), gy - 2, gy + gh, '', U.strong);
        C.text(ctx, 'UI 쿼리로 프로세스 종료', X(HIT) + 4, gy - 8, { size: 11, weight: 700, color: INK.red });
        C.text(ctx, '재시작', X(BACK), gy - 8, { size: 11, weight: 700, color: U.strong, align: 'center' });
        note(ctx, '약 14분 수집 끊김 (사례)', X((HIT + BACK) / 2), Y(0.5), INK.red, 'center', small ? 12 : 13);
      } else {
        C.line(ctx, [[X(0), Y(1)], [X(END), Y(1)]], U.blue, 2);
        C.event(ctx, X(HIT), gy - 2, gy + gh, '', INK.purple);
        C.text(ctx, '같은 UI 쿼리, web만 에러', X(HIT) + 4, gy - 8, { size: 11, weight: 700, color: INK.purple });
        note(ctx, '수집 속도는 그대로', X(11), Y(0.5), INK.green, 'center', small ? 12 : 13);
      }
      C.text(ctx, '시간 →', x0 + gw, gy + gh + 14, { size: 11, color: U.muted, align: 'right', base: 'middle' });
    });
  });

  // ⑥ primary.idx marks one key per 8,192-row granule; a WHERE on the key reads only the granules it can touch.
  each('granules', (root) => {
    const G = 10, cur = Math.min(4, sceneOf(root));
    const SVC = ['api', 'api', 'api', 'auth', 'auth', 'auth', 'db', 'db', 'web', 'web'];
    const TM = ['00:00', '08:00', '16:00', '05:00', '13:00', '21:00', '03:00', '15:00', '02:00', '14:00'];
    const TM2 = ['00:00', '02:24', '04:48', '07:12', '09:36', '12:00', '14:24', '16:48', '19:12', '21:36'];
    const SV2 = ['api', 'db', 'auth', 'web', 'api', 'db', 'auth', 'web', 'api', 'db'];
    const PICK = [null, null, [2, 3, 4, 5], [4, 5], [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]][cur];
    const Q = ['ORDER BY (service, time)', 'ORDER BY (service, time)', "WHERE service = 'auth'", "WHERE service = 'auth' AND time >= '14:00'", "ORDER BY (time, service) / WHERE service = 'auth'"][cur];
    const TITLE = ['8,192행씩 그래뉼', 'primary.idx 마크', '첫 열로 거르기', '둘째 열까지 거르기', '순서를 바꾼 키'][cur];
    const SIDE = { 2: { 2: [['첫 행 api, 끝에 auth가 있을 수 있음', '끝에 auth 가능'], INK.orange] }, 3: { 3: [['auth지만 13:00 전에 끝남', '13:00 전에 끝남'], U.strong] } }[cur] || {};
    const END = [['10개 = 81,920행', INK.blue], ['인덱스 10줄이 81,920행을 가리킨다', INK.blue], ['10개 중 4개만 읽는다', INK.blue],
      ['2개, 16,384행만 읽는다', INK.blue], ['그래뉼마다 auth가 섞여 10개를 다 읽는다', INK.red]][cur];
    still(root, 352, (ctx, w) => {
      const small = w < 480, swap = cur === 4;
      C.pill(ctx, 0, 0, TITLE);
      const metric = cur === 0 ? '81,920행' : cur === 1 ? '인덱스 10줄' : `읽을 그래뉼 ${PICK.length}/10`;
      note(ctx, metric, w, 11, cur === 4 ? INK.red : cur > 1 ? INK.blue : U.strong, 'right', 12);
      (small && Q.includes(' / ') ? Q.split(' / ') : [Q.replace(' / ', '   ')]).forEach((s, j) => C.text(ctx, s, 0, 36 + j * 15, { size: 11, weight: 600, color: U.strong, base: 'middle' }));
      const mw = small ? 92 : 130, gx = cur ? mw + (small ? 12 : 22) : 0, bw = w - gx, y0 = 86, rh = 24;
      if (cur >= 1) C.text(ctx, 'primary.idx', 0, y0 - 10, { size: 11, weight: 700, color: U.strong });
      C.text(ctx, '그래뉼 (8,192행씩)', gx, y0 - 10, { size: 11, weight: 700, color: U.strong });
      for (let g = 0; g < G; g++) {
        const y = y0 + g * rh, my = y + rh / 2 - 1, on = PICK && PICK.includes(g), off = PICK && !on;
        if (cur >= 1) {
          C.box(ctx, 0, y + 1, mw, rh - 4, { stroke: '#adb5bd', r: 4 });
          C.text(ctx, swap ? `${TM2[g]}, ${SV2[g]}` : `${SVC[g]}, ${TM[g]}`, 8, my, { size: 11, color: U.strong, base: 'middle' });
          C.line(ctx, [[mw, my], [gx, my]], LINE, 1);
        }
        if (on) C.box(ctx, gx, y + 1, bw, rh - 4, { fill: BLUE[0], stroke: BLUE[2], r: 4 });
        else C.box(ctx, gx, y + 1, bw, rh - 4, off ? { stroke: U.grid, dash: [3, 3], r: 4 } : { fill: U.cell, stroke: U.cell, r: 4 });
        C.text(ctx, `그래뉼 ${g}`, gx + 8, my, { size: 11, weight: 600, color: on ? BLUE[1] : off ? U.muted : U.strong, base: 'middle' });
        const side = SIDE[g] || [PICK ? (on ? '읽음' : '건너뜀') : '8,192행', on ? BLUE[1] : U.muted];
        C.text(ctx, Array.isArray(side[0]) ? side[0][small ? 1 : 0] : side[0], gx + bw - 8, my, { size: 11, weight: SIDE[g] ? 700 : 400, color: side[1], align: 'right', base: 'middle' });
      }
      note(ctx, END[0], w / 2, y0 + G * rh + 16, END[1], 'center', small ? 12 : 13);
    });
  });

  // ⑦ One aggregate over five rows: which cells each layout has to read off disk.
  each('columns', (root) => {
    const col = sceneOf(root) === 1, R = 5, USE = [0, 1, 3];
    const NAMES = ['time', 'service', 'trace_id', 'duration', 'status', 'attrs'];
    const VALS = [['10:00', 'api', 'a1f3', '120', '200', '{…}'], ['10:00', 'auth', 'b7c2', '45', '200', '{…}'], ['10:01', 'db', 'c9e1', '310', '500', '{…}'],
      ['10:01', 'api', 'd4a8', '98', '200', '{…}'], ['10:02', 'web', 'e2b5', '67', '200', '{…}']];
    still(root, 282, (ctx, w) => {
      const small = w < 480, gx0 = 3, gw = w - 6, cg = small ? 4 : 8, cw = (gw - 5 * cg) / 6, ch = 24, rg = 5, gy = 62;
      const X = (c) => gx0 + c * (cw + cg), Y = (r) => gy + r * (ch + rg), bottom = Y(R) - rg;
      C.pill(ctx, 0, 0, col ? '컬럼 저장' : '행 지향 저장');
      note(ctx, `읽은 칸 ${col ? 15 : 30}/30`, w, 11, col ? INK.blue : INK.orange, 'right', 12);
      NAMES.forEach((s, c) => C.text(ctx, s, X(c) + cw / 2, 48, { size: 11, weight: USE.includes(c) ? 700 : 400, color: USE.includes(c) ? U.strong : U.muted, align: 'center', base: 'middle' }));
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 1;
      for (let j = 0; j < (col ? 6 : R); j++) {
        ctx.beginPath();
        if (col) ctx.roundRect(X(j) - 2.5, gy - 2.5, cw + 5, bottom - gy + 5, 5);
        else ctx.roundRect(gx0 - 2.5, Y(j) - 2.5, gw + 5, ch + 5, 5);
        ctx.stroke();
      }
      for (let r = 0; r < R; r++) for (let c = 0; c < 6; c++) {
        const use = USE.includes(c), skip = col && !use;
        C.box(ctx, X(c), Y(r), cw, ch, use ? { fill: BLUE[0], stroke: BLUE[2], r: 3 } : skip ? { stroke: U.grid, dash: [2, 2], r: 3 } : { fill: ORANGE[0], stroke: ORANGE[2], r: 3 });
        C.text(ctx, VALS[r][c], X(c) + cw / 2, Y(r) + ch / 2 + 0.5, { size: 11, weight: 600, color: use ? BLUE[1] : skip ? U.muted : ORANGE[1], align: 'center', base: 'middle' });
      }
      C.text(ctx, col ? '열마다 파일 하나: time.bin, service.bin …' : '파일 하나에 행을 차례로 이어 붙인다', 0, bottom + 20, { size: 11, color: U.strong, base: 'middle' });
      let lx = 0;
      [['필요한 값', BLUE], col ? ['안 읽는 파일', WHITE] : ['버리는 값', ORANGE]].forEach(([s, c]) => {
        C.box(ctx, lx, bottom + 36, 12, 12, { fill: c[0], stroke: c[2], dash: c === WHITE ? [2, 2] : null, r: 2 });
        C.text(ctx, s, lx + 17, bottom + 42.5, { size: 11, base: 'middle' });
        lx += 34 + tw(ctx, s, 11);
      });
      note(ctx, col ? 'time, service, duration 파일만 연다' : '안 쓰는 열 15칸도 함께 읽는다', w / 2, bottom + 70, col ? INK.blue : INK.orange, 'center', small ? 12 : 13);
    });
  });

  // ReplicatedMergeTree: the part spreads through the Keeper log; a resent block stops at its hash.
  each('replica', (root) => (sceneOf(root) === 0 ? seq(root, {
    cols: ['수집기', '레플리카 1', 'Keeper', '레플리카 2'], height: 370, end: 340,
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
      ['note', 1.5, 360, ['INSERT를 다시 실행하지 않고 파트를 내려받는다', 'INSERT 재실행 없이 파트를 받는다'], INK.blue],
    ],
  }) : seq(root, {
    cols: ['수집기', '레플리카 1', 'Keeper'], height: 324, end: 290,
    items: [
      ['msg', 0, 1, 62, ['INSERT 블록 (해시 9f3a)', 'INSERT 9f3a']],
      ['msg', 1, 2, 94, ['해시 9f3a 등록', '9f3a 등록']],
      ['msg', 1, 0, 126, 'ok', INK.blue, { lost: '응답 끊김' }],
      ['msg', 0, 1, 180, ['같은 블록 재전송', '재전송'], INK.orange],
      ['msg', 1, 2, 212, ['9f3a 있나?', '9f3a?']],
      ['msg', 2, 1, 242, '이미 있음', INK.blue, { dash: true }],
      ['msg', 1, 0, 274, 'ok', INK.blue, { dash: true }],
      ['note', 1, 310, ['새 파트를 만들지 않고 ok만 돌려준다', '새 파트 없이 ok만 돌려준다'], INK.green],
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
    const dw = small ? 70 : 110, sx = x0 + dw + (small ? 12 : 30), sw = w - sx;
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

  // Alternatives: the same frame with one part swapped (accent border) and the gain written under it.
  const NOTES = {
    kafka: [['큐가 받아 두니 intake를 여러 개 띄운다', 'intake를 여러 개 띄운다'], INK.blue],
    mv: [['블록이 들어올 때마다 롤업, 백필 창이 없다', '블록마다 롤업, 백필 창 없음'], INK.blue],
    replicated: [['무거운 조회는 레플리카 2에서만 돈다', '무거운 조회는 레플리카 2에서'], INK.blue],
    shard: [['쿼리는 가장 느린 샤드를 기다린다', '쿼리는 가장 느린 샤드를 기다린다'], INK.orange],
  };
  Object.keys(NOTES).forEach((v) => each(v, (root) => still(root, 300, (ctx, w) => {
    drawFrame(ctx, topo(w), v);
    const [s, col] = NOTES[v];
    note(ctx, s[w < 480 ? 1 : 0], w / 2, 288, col, 'center', w < 480 ? 12 : 13);
  })));
})();
