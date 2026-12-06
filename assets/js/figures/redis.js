// Redis post: overview map, sequence diagrams for the write path, WAIT and failover, cell boxes for queues, keys, backlog and pages.
(() => {
  const U = hwa.ui, C = hwa.cv;
  const tw = (ctx, s, size, weight = 400) => { ctx.font = U.font(size, weight); return ctx.measureText(s).width; };
  const BLUE = ['#dbeafe', '#1d4ed8', '#93c5fd'], ORANGE = ['#fef3c7', '#b45309', '#fcd34d'], RED = ['#fee2e2', '#c92a2a', '#fca5a5'];
  const PURPLE = ['#ede9fe', '#6d28d9', '#c4b5fd'], GRAY = ['#f1f5f9', '#64748b', '#cbd5e1'], PLAIN = ['#fff', U.text, U.grid];
  const LINE = '#cbd5e1', PAST = '#64748b', GREEN = '#2b8a3e', DARK = '#343a40';
  const each = (id, fn) => document.querySelectorAll(`[data-figure="redis-${id}"]`).forEach(fn);
  const at = (pts, k) => C.pathAt(pts, k).pop();
  // data-scene="k" picks which still of a multi-figure sequence this <figure> shows.
  const sceneOf = (root, n) => Math.max(1, Math.min(n, Number(root.dataset.scene) || n));
  // Box with a name and an optional second line; col = [bg, fg, line].
  const unit = (ctx, b, name, sub, { col = PLAIN, dash, lit, size = 12, subSize = 11, subColor = U.muted } = {}) => {
    C.box(ctx, b.x, b.y, b.w, b.h, { fill: col[0], stroke: lit ? U.accent : col[2], dash, r: 7 });
    if (lit) { ctx.beginPath(); ctx.roundRect(b.x + 1, b.y + 1, b.w - 2, b.h - 2, 7); ctx.strokeStyle = U.accent; ctx.lineWidth = 2; ctx.stroke(); ctx.lineWidth = 1; }
    const cy = b.y + b.h / 2;
    C.text(ctx, name, b.x + b.w / 2, sub ? cy - 7 : cy, { size, weight: 600, color: col[1], align: 'center', base: 'middle' });
    if (sub) C.text(ctx, sub, b.x + b.w / 2, cy + 9, { size: subSize, color: subColor, align: 'center', base: 'middle' });
  };
  // Down or failed part: red fill with hatch. The normal state is never painted.
  const downFill = (ctx, x, y, w, h, r = 7) => {
    ctx.beginPath(); ctx.roundRect(x, y, w, h, r);
    ctx.fillStyle = RED[0]; ctx.fill(); ctx.fillStyle = C.hatch(ctx, '#fecaca'); ctx.fill();
  };
  const downUnit = (ctx, b, name, sub, size = 12) => {
    downFill(ctx, b.x, b.y, b.w, b.h);
    unit(ctx, b, name, sub, { col: ['transparent', RED[1], RED[1]], dash: [3, 3], size, subColor: RED[1] });
  };
  // Text on a white backing, kept inside [0, w]. align says where x sits on the text.
  const halo = (ctx, s, x, y, w, { size = 12, weight = 700, color = DARK, align = 'center' } = {}) => {
    const sw = tw(ctx, s, size, weight);
    const x0 = Math.max(2, Math.min(w - sw - 2, align === 'center' ? x - sw / 2 : align === 'right' ? x - sw : x));
    ctx.fillStyle = 'rgba(255,255,255,0.94)'; ctx.fillRect(x0 - 3, y - size / 2 - 3, sw + 6, size + 6);
    C.text(ctx, s, x0, y + 0.5, { size, weight, color, base: 'middle' });
  };
  const pillBox = (ctx, s, x, y, col, size = 11) => {
    const pw = tw(ctx, s, size, 700) + 14;
    ctx.beginPath(); ctx.roundRect(x - pw / 2, y - 10, pw, 20, 6);
    ctx.fillStyle = col[0]; ctx.fill(); ctx.strokeStyle = col[2]; ctx.lineWidth = 1; ctx.stroke();
    C.text(ctx, s, x, y + 0.5, { size, weight: 700, color: col[1], align: 'center', base: 'middle' });
    return pw;
  };

  // Sequence diagram: participants as columns, messages top to bottom with their real text.
  // items: msg [a, b, y, text, color, {dash, lost, sub}], act [c, y0, y1, label, col], self [c, y, text, col, side],
  // note [c, y, text, color, align], span [c, y0, y1, text, color]. c may be fractional; c < 0 centres a note.
  const seq = (root, { cols, height, down = {}, items }) => hwa.scene(root, {
    height, fixed: true,
    frame: (ctx, w) => {
      const sm = w < 480, n = cols.length, X = (c) => (w / n) * (c + 0.5), hh = 40, bw = Math.min(w / n - 8, 150);
      cols.forEach(([name, sub, subSm], c) => {
        C.line(ctx, [[X(c), hh], [X(c), height - 4]], LINE, 1);
        const b = { x: X(c) - bw / 2, y: 0, w: bw, h: hh };
        if (down[c]) downUnit(ctx, b, name, down[c], sm ? 11 : 12);
        else unit(ctx, b, name, sm && subSm !== undefined ? subSm : sub, { size: sm ? 11 : 12 });
      });
      const of = (k) => items.filter((it) => it[0] === k);
      of('act').forEach(([, c, y0, y1, label, col = BLUE]) => {
        ctx.beginPath(); ctx.roundRect(X(c) - 6, y0, 12, y1 - y0, 3); ctx.fillStyle = col[0]; ctx.fill();
        ctx.strokeStyle = col[2]; ctx.lineWidth = 1; ctx.stroke();
        if (label) halo(ctx, label, X(c) + 12, y0 + 10, w, { size: 11, weight: 600, color: col[1], align: 'left' });
      });
      of('span').forEach(([, c, y0, y1, text, col]) => {
        const x = X(c) - 12;
        C.line(ctx, [[x + 5, y0], [x, y0], [x, y1], [x + 5, y1]], col, 1.8);
        halo(ctx, text, x - 6, (y0 + y1) / 2, w, { size: sm ? 12 : 13, color: col, align: 'right' });
      });
      of('msg').forEach(([, a, b, y, text, col = U.blue, o = {}]) => {
        const dir = b > a ? 1 : -1, x0 = X(a) + dir * 7, x1 = X(b) - dir * 7, end = o.lost ? x0 + (x1 - x0) * 0.72 : x1;
        if (o.lost) {
          C.line(ctx, [[x0, y], [end, y]], col, 1.8);
          C.line(ctx, [[end - 5, y - 5], [end + 5, y + 5]], RED[1], 2); C.line(ctx, [[end - 5, y + 5], [end + 5, y - 5]], RED[1], 2);
        } else C.arrow(ctx, [[x0, y], [x1, y]], 1, col, { width: 1.8, dash: o.dash ? [5, 3] : undefined });
        halo(ctx, text, (x0 + end) / 2, y - 10, w, { size: sm ? 11 : 12, color: col });
        if (o.sub) halo(ctx, o.sub, (x0 + end) / 2, y + 12, w, { size: 11, weight: 600, color: col });
      });
      of('self').forEach(([, c, y, text, col, side]) => {
        const pw = pillBox(ctx, text, X(c), y, col);
        if (side) halo(ctx, side, X(c) + pw / 2 + 8, y, w, { size: sm ? 12 : 13, color: col[1], align: 'left' });
      });
      of('note').forEach(([, c, y, text, col, align = 'left']) => {
        const x = c < 0 ? w / 2 : X(c) + (align === 'left' ? 14 : align === 'right' ? -14 : 0);
        halo(ctx, text, x, y, w, { size: sm ? 12 : 13, color: col, align: c < 0 ? 'center' : align });
      });
    },
  });

  // ③ One SET, step by step: the figure for step k shows steps 1..k and colours step k.
  each('write', (root) => {
    const k = sceneOf(root, 6), Y = [72, 108, 150, 196, 244, 300], H = [108, 150, 186, 232, 270, 330];
    const col = (i, c) => (i === k - 1 ? c : PAST);
    const items = [['msg', 0, 1, Y[0], 'SET order:42 paid', col(0, U.blue)]];
    if (k === 1) items.push(['note', 1, Y[0] + 24, '수신 버퍼에서 앞 명령 뒤에 대기', ORANGE[1]]);
    if (k >= 2) items.push(['act', 1, Y[1], k >= 5 ? Y[4] + 6 : H[k - 1] - 8, 'SET 실행', k === 2 ? BLUE : GRAY]);
    if (k === 2) items.push(['note', 1, Y[1] + 30, '실행 중에는 다른 명령이 못 끼어든다', BLUE[1]]);
    if (k >= 3) items.push(['msg', 1, 2, Y[2], 'order:42 = paid', col(2, U.blue)]);
    if (k === 3) items.push(['note', 2, Y[2] + 22, '값이 프라이머리 메모리에만 있다', ORANGE[1]]);
    if (k >= 4) items.push(['msg', 1, 3, Y[3], 'SET order:42 paid 덧붙임', col(3, U.blue), { sub: 'offset 1000 → 1024' }]);
    if (k >= 5) items.push(['msg', 1, 0, Y[4], '+OK', col(4, PURPLE[1])]);
    if (k === 5) items.push(['note', 4, Y[4], '레플리카는 아직 offset 1000', RED[1], 'right']);
    if (k >= 6) items.push(['msg', 3, 4, Y[5], 'SET order:42 paid', U.blue, { dash: true, sub: 'offset 1024' }], ['span', 4, Y[4], Y[5], '이 사이 장애면 쓰기 유실', RED[1]]);
    seq(root, {
      cols: [['앱'], ['메인 스레드', '프라이머리'], ['키 공간', '메모리'], ['복제 백로그', '원형 버퍼 1MB', '1MB'], ['레플리카', 'offset 1000']],
      height: H[k - 1], items,
    });
  });

  // ① Queue as cells: 25 scripts ahead of the payment GET on one main thread, or on separate instances.
  each('queue', (root) => {
    const split = sceneOf(root, 2) === 2, LH = 104;
    const lanes = split ? [{ y: 14, title: 'Redis A (이벤트용)', lua: 25, get: false }, { y: 140, title: 'Redis B (결제용)', lua: 0, get: true }]
      : [{ y: 14, title: 'Redis 하나를 함께 씀', lua: 25, get: true }];
    const height = split ? 300 : 186;
    hwa.scene(root, {
      height, fixed: true,
      frame: (ctx, w) => {
        const sm = w < 480, sw = sm ? 66 : 112, lx = sw + 16, thW = sm ? 64 : 80, g = 16;
        const cyOf = (L) => L.y + 58;
        const srcY = split ? [cyOf(lanes[0]), cyOf(lanes[1])] : [cyOf(lanes[0]) - 26, cyOf(lanes[0]) + 26];
        [['이벤트 API', sm ? 'EVAL 25개' : 'Lua 스크립트 25개'], ['결제 API', sm ? 'GET' : 'GET order:42']].forEach(([t, s], j) => {
          const b = { x: 0, y: srcY[j] - 20, w: sw, h: 40 };
          unit(ctx, b, t, s, { size: sm ? 11 : 12 });
          C.arrow(ctx, [[sw, srcY[j]], [lx, srcY[j]]], 1, PAST, { width: 1.4 });
        });
        lanes.forEach((L) => {
          const cy = cyOf(L), T = { x: w - thW - 8, y: cy - 20, w: thW, h: 40 }, qR = T.x - 8;
          C.box(ctx, lx, L.y, w - lx, LH, { fill: U.plot, r: 10 });
          C.text(ctx, L.title, lx + 10, L.y + 16, { size: 11, weight: 700, color: DARK, base: 'middle' });
          unit(ctx, T, '메인 스레드', '', { size: sm ? 11 : 12 });
          C.arrow(ctx, [[qR, cy], [T.x, cy]], 1, PAST, { width: 1.2 });
          const cw = Math.min(16, (qR - lx - 14 - g - 4) / 25);
          const luaL = qR - L.lua * cw;
          for (let j = 0; j < L.lua; j++) {
            ctx.fillStyle = PURPLE[0]; ctx.fillRect(luaL + j * cw + 0.5, cy - 12, cw - 1, 24);
            ctx.strokeStyle = PURPLE[2]; ctx.lineWidth = 1; ctx.strokeRect(luaL + j * cw + 0.5, cy - 12, cw - 1, 24);
          }
          if (L.lua) {
            C.line(ctx, [[luaL, cy + 16], [luaL, cy + 20], [qR, cy + 20], [qR, cy + 16]], PURPLE[1], 1.2);
            halo(ctx, '스크립트 25개 × 7~10ms', (luaL + qR) / 2, cy + 33, w, { size: 11, color: PURPLE[1] });
          }
          if (L.get) {
            const gx = luaL - (L.lua ? 4 : 0) - g;
            ctx.fillStyle = BLUE[0]; ctx.fillRect(gx, cy - 12, g, 24);
            ctx.strokeStyle = BLUE[1]; ctx.lineWidth = 1.5; ctx.strokeRect(gx + 0.5, cy - 12, g - 1, 24);
            halo(ctx, '결제 GET', gx + g / 2, cy - 22, w, { size: 11, color: BLUE[1] });
          }
        });
        const ny = height - 36;
        if (split) {
          halo(ctx, '결제 GET은 바로 실행된다', w / 2, ny, w, { size: sm ? 12 : 13, color: GREEN });
          halo(ctx, '스크립트가 끝나는 시각은 250ms로 같다', w / 2, ny + 20, w, { size: 11, weight: 600, color: DARK });
        } else {
          halo(ctx, '결제 GET이 스크립트 25개 뒤에서 240ms 대기', w / 2, ny, w, { size: sm ? 12 : 13, color: RED[1] });
          halo(ctx, '클라이언트 타임아웃을 넘겨 실패한다', w / 2, ny + 20, w, { size: 11, weight: 600, color: RED[1] });
        }
      },
    });
  });

  // ② Active expiry: one cycle draws 20 keys, repeats while more than 10% of them had expired.
  const activeExpire = (root) => hwa.scene(root, {
    height: 236, fixed: true,
    frame: (ctx, w) => {
      const sm = w < 480, cs = w / 20;
      C.text(ctx, 'hz 10: 100ms마다 TTL 걸린 키 중 20개를 뽑는다', 0, 12, { size: sm ? 11 : 12, weight: 700, color: DARK, base: 'middle' });
      const rows = [
        { y: 40, label: '1회차 표본 20개', exp: [1, 4, 5, 9, 12, 14, 17, 18], res: '만료 8개 = 40%', next: '10%를 넘어 바로 다시 뽑는다', c: ORANGE[1] },
        { y: 124, label: '2회차 표본 20개', exp: [6, 15], res: '만료 2개 = 10%', next: '10% 이하라 다음 주기(100ms 뒤)까지 멈춘다', c: BLUE[1] },
      ];
      rows.forEach((r) => {
        C.text(ctx, r.label, 0, r.y, { size: 11, weight: 700, color: DARK, base: 'middle' });
        C.text(ctx, r.res, w, r.y, { size: 12, weight: 700, color: RED[1], align: 'right', base: 'middle' });
        for (let j = 0; j < 20; j++) {
          const x = j * cs + 1.5, y = r.y + 12, bw = cs - 3;
          if (r.exp.includes(j)) { downFill(ctx, x, y, bw, 24, 3); C.box(ctx, x, y, bw, 24, { fill: 'transparent', stroke: RED[1], r: 3 }); }
          else C.box(ctx, x, y, bw, 24, { fill: '#fff', stroke: '#94a3b8', r: 3 });
        }
        halo(ctx, r.next, 0, r.y + 54, w, { size: sm ? 12 : 13, color: r.c, align: 'left' });
      });
      halo(ctx, '뽑히지 않은 만료 키는 다음 주기까지 메모리에 남는다', 0, 216, w, { size: sm ? 12 : 13, color: RED[1], align: 'left' });
    },
  });

  // ② Lazy expiry: only the key a GET touches is removed. Names and TTLs are an illustrative key space.
  const KEYS = [['cart:3', 0], ['user:7', 55], ['cart:12', 0], ['tok:9', 120], ['user:2', 0], ['cart:8', 30],
    ['order:4', null], ['tok:4', 0], ['user:5', 90], ['cart:1', 0], ['tok:2', 10], ['user:3', 300]];
  each('expire', (root) => {
    if (sceneOf(root, 2) === 2) return activeExpire(root);
    hwa.scene(root, {
      height: 266, fixed: true,
      frame: (ctx, w) => {
        const sm = w < 480, kw = sm ? 72 : 112, gx = kw + 22, cols = 3, cwid = (w - gx) / cols, ch = 44, gy = 30;
        C.text(ctx, '키 공간: 키 12개, 그중 TTL 지난 키 5개', 0, 12, { size: sm ? 11 : 12, weight: 700, color: DARK, base: 'middle' });
        KEYS.forEach(([name, ttl], j) => {
          const x = gx + (j % cols) * cwid + 3, y = gy + Math.floor(j / cols) * ch + 3, bw = cwid - 6, bh = ch - 6;
          const read = j === 0, exp = ttl === 0;
          if (read) C.box(ctx, x, y, bw, bh, { fill: '#fff', stroke: BLUE[1], dash: [3, 3], r: 6 });
          else if (exp) { downFill(ctx, x, y, bw, bh, 6); C.box(ctx, x, y, bw, bh, { fill: 'transparent', stroke: RED[2], r: 6 }); }
          else C.box(ctx, x, y, bw, bh, { fill: '#fff', stroke: U.grid, r: 6 });
          const s = read ? '삭제됨' : exp ? 'TTL 지남' : ttl === null ? 'TTL 없음' : `TTL ${ttl}초`;
          C.text(ctx, name, x + bw / 2, y + bh / 2 - 7, { size: 11, weight: 700, color: read ? BLUE[1] : exp ? RED[1] : DARK, align: 'center', base: 'middle' });
          C.text(ctx, s, x + bw / 2, y + bh / 2 + 8, { size: 11, weight: exp || read ? 700 : 400, color: read ? BLUE[1] : exp ? RED[1] : U.muted, align: 'center', base: 'middle' });
        });
        const A = { x: 0, y: gy + 3, w: kw, h: ch - 6 };
        unit(ctx, A, '앱', 'GET cart:3', { size: 12, subColor: BLUE[1] });
        C.arrow(ctx, [[kw, A.y + A.h / 2], [gx + 3, A.y + A.h / 2]], 1, BLUE[1], { width: 1.8 });
        C.text(ctx, '응답 (nil)', kw / 2, A.y + A.h + 14, { size: 11, weight: 700, color: BLUE[1], align: 'center', base: 'middle' });
        const ny = gy + 4 * ch + 22;
        halo(ctx, 'GET이 건드린 cart:3만 그때 지워진다', gx, ny, w, { size: sm ? 12 : 13, color: BLUE[1], align: 'left' });
        halo(ctx, '읽히지 않은 만료 키 4개는 메모리에 남는다', gx, ny + 22, w, { size: sm ? 12 : 13, color: RED[1], align: 'left' });
      },
    });
  });
  // ④ Backlog window against the replica's offset. Positions in MB are an illustrative stream.
  each('resync', (root) => {
    const full = sceneOf(root, 2) === 2, head = full ? 6.2 : 5.0, rep = 4.7, bl = head - 1;
    hwa.scene(root, {
      height: 306, fixed: true,
      frame: (ctx, w) => {
        const sm = w < 480, lo = 3, hi = 7, X = (v) => ((v - lo) / (hi - lo)) * w, bh = 22, yP = 34, yR = 92;
        const bar = (y, end) => { ctx.fillStyle = '#e2e8f0'; ctx.fillRect(X(lo), y, X(end) - X(lo), bh); };
        C.text(ctx, '프라이머리가 보낸 복제 스트림', 0, yP - 10, { size: 11, weight: 700, color: DARK, base: 'middle' });
        bar(yP, head);
        if (full) {
          downFill(ctx, X(rep), yP, X(bl) - X(rep), bh, 2);
          C.text(ctx, '덮어써짐', (X(rep) + X(bl)) / 2, yP + bh / 2 + 0.5, { size: 11, weight: 700, color: RED[1], align: 'center', base: 'middle' });
        }
        ctx.fillStyle = BLUE[0]; ctx.fillRect(X(bl), yP, X(head) - X(bl), bh);
        ctx.strokeStyle = BLUE[1]; ctx.lineWidth = 1.5; ctx.strokeRect(X(bl) + 0.5, yP + 0.5, X(head) - X(bl) - 1, bh - 1);
        C.text(ctx, '백로그 1MB', (X(bl) + X(head)) / 2, yP + bh / 2 + 0.5, { size: 11, weight: 700, color: BLUE[1], align: 'center', base: 'middle' });
        C.text(ctx, `${head.toFixed(1)}MB`, X(head) + 4, yP + bh / 2, { size: 11, weight: 700, color: DARK, base: 'middle' });
        C.text(ctx, '레플리카가 받은 곳', 0, yR - 10, { size: 11, weight: 700, color: DARK, base: 'middle' });
        bar(yR, rep);
        C.box(ctx, X(rep), yR, X(head) - X(rep), bh, { fill: '#fff', stroke: full ? RED[1] : ORANGE[1], dash: [4, 3], r: 2 });
        const gap = `빠진 ${(head - rep).toFixed(1)}MB`, inside = X(head) - X(rep) > tw(ctx, gap, 11, 700) + 10;
        C.text(ctx, gap, inside ? (X(rep) + X(head)) / 2 : X(head) + 6, yR + bh / 2 + 0.5, { size: 11, weight: 700, color: full ? RED[1] : ORANGE[1], align: inside ? 'center' : 'left', base: 'middle' });
        C.text(ctx, `${rep}MB`, X(rep) - 4, yR + bh / 2, { size: 11, weight: 700, color: DARK, align: 'right', base: 'middle' });
        [4, 5, 6].forEach((v) => { C.line(ctx, [[X(v), yR + bh + 2], [X(v), yR + bh + 6]], U.muted, 1); C.text(ctx, `${v}MB`, X(v), yR + bh + 16, { size: 11, color: U.muted, align: 'center', base: 'middle' }); });
        // The reconnect handshake under the two bars.
        const top = 156, pa = w * 0.2, pb = w * 0.8, cwid = Math.min(120, w * 0.36);
        unit(ctx, { x: pa - cwid / 2, y: top, w: cwid, h: 34 }, '레플리카', '', { size: sm ? 11 : 12 });
        unit(ctx, { x: pb - cwid / 2, y: top, w: cwid, h: 34 }, '프라이머리', '', { size: sm ? 11 : 12 });
        C.line(ctx, [[pa, top + 34], [pa, 284]], LINE, 1); C.line(ctx, [[pb, top + 34], [pb, 284]], LINE, 1);
        const msg = (y, s, rev, col) => { C.arrow(ctx, rev ? [[pb - 6, y], [pa + 6, y]] : [[pa + 6, y], [pb - 6, y]], 1, col, { width: 1.8 }); halo(ctx, s, w / 2, y - 10, w, { size: sm ? 11 : 12, color: col }); };
        msg(214, `PSYNC <복제 ID> ${rep}MB 지점`, false, U.blue);
        msg(244, full ? '+FULLRESYNC' : '+CONTINUE', true, full ? RED[1] : PURPLE[1]);
        msg(274, full ? 'fork → RDB 스냅숏 전체' : '빠진 0.3MB만', true, full ? RED[1] : PURPLE[1]);
        halo(ctx, full ? '백로그에 없다. 데이터 전체를 다시 받는다' : '백로그 안에 있어 바로 따라잡는다', w / 2, 294, w, { size: sm ? 12 : 13, color: full ? RED[1] : GREEN });
      },
    });
  });

  // ⑤ fork and copy-on-write: parent on top, child below, shared physical pages between them.
  each('fork', (root) => {
    const k = sceneOf(root, 4), MOD = [1, 4, 6], copied = k >= 3, freed = k === 4, child = k >= 2;
    const pages = 8 + (copied && !freed ? 3 : 0);
    hwa.scene(root, {
      height: 300, fixed: true,
      frame: (ctx, w) => {
        const sm = w < 480, NP = 8, pg = Math.min(56, (w - 20 - 7 * 6) / NP), px = (w - (NP * pg + 7 * 6)) / 2, PX = (j) => px + j * (pg + 6);
        const Pp = { x: 0, y: 26, w, h: 40 }, dw = sm ? 80 : 110, Ch = { x: 0, y: 212, w: w - dw - 12, h: 40 }, D = { x: w - dw, y: 212, w: dw, h: 40 };
        const yc = 104, yo = 144, ph = 28;
        C.text(ctx, `메모리 ${pages}페이지${pages > 8 ? ' (+3)' : ''}`, 0, 10, { size: 12, weight: 700, color: pages > 8 ? ORANGE[1] : DARK, base: 'middle' });
        C.group(ctx, 0, 80, w, 104, '');
        for (let j = 0; j < NP; j++) {
          const x = PX(j), cx = x + pg / 2, mod = copied && MOD.includes(j), gone = freed && MOD.includes(j);
          C.line(ctx, [[cx, Pp.y + Pp.h], [cx, mod ? yc : yo]], mod ? ORANGE[1] : '#94a3b8', mod ? 1.6 : 1);
          if (child && !freed) C.line(ctx, [[cx, yo + ph], [cx, Ch.y]], '#94a3b8', 1);
          if (gone) C.box(ctx, x, yo, pg, ph, { fill: '#fff', stroke: RED[1], dash: [3, 3], r: 4 });
          else C.box(ctx, x, yo, pg, ph, { fill: '#fff', stroke: '#64748b', r: 4 });
          C.text(ctx, gone ? '해제' : String(j + 1), cx, yo + ph / 2 + 0.5, { size: 11, weight: 700, color: gone ? RED[1] : DARK, align: 'center', base: 'middle' });
          if (mod) {
            ctx.beginPath(); ctx.roundRect(x, yc, pg, ph - 4, 4); ctx.fillStyle = ORANGE[0]; ctx.fill(); ctx.strokeStyle = ORANGE[1]; ctx.lineWidth = 1; ctx.stroke();
            C.text(ctx, `${j + 1}'`, cx, yc + (ph - 4) / 2 + 0.5, { size: 11, weight: 700, color: ORANGE[1], align: 'center', base: 'middle' });
          }
        }
        halo(ctx, '물리 메모리 (4KB 페이지)', 8, 93, w, { size: 11, weight: 600, color: U.text, align: 'left' });
        unit(ctx, Pp, '부모 프로세스 (Redis 메인 스레드)', k === 3 ? 'SET이 페이지 2, 5, 7을 고친다' : '', { size: sm ? 11 : 12, subColor: ORANGE[1], lit: k === 3 });
        if (child) unit(ctx, Ch, freed ? '자식 프로세스 종료' : '자식 프로세스', freed ? '' : 'RDB 파일로 쓰는 중', { size: sm ? 11 : 12, dash: freed ? [3, 3] : null });
        unit(ctx, D, 'dump.rdb', k === 1 ? '' : freed ? '저장 끝' : '쓰는 중', { size: sm ? 11 : 12, dash: k === 1 ? [3, 3] : null });
        if (child && !freed) C.arrow(ctx, [[Ch.x + Ch.w, Ch.y + Ch.h / 2], [D.x, D.y + D.h / 2]], 1, U.blue, { width: 1.6 });
        const ny = 272, fs = sm ? 12 : 13;
        if (k === 1) halo(ctx, '부모 혼자 페이지 8개를 쓴다', 0, ny, w, { size: fs, color: DARK, align: 'left' });
        if (k === 2) {
          halo(ctx, '페이지 8개를 복사하지 않고 함께 가리킨다', 0, ny, w, { size: fs, color: BLUE[1], align: 'left' });
          halo(ctx, '페이지 테이블을 복사하는 동안 메인 스레드가 멈춘다', 0, ny + 20, w, { size: 11, weight: 600, color: ORANGE[1], align: 'left' });
        }
        if (k === 3) halo(ctx, '부모가 고친 3페이지만 복사되어 늘어난다', 0, ny, w, { size: fs, color: ORANGE[1], align: 'left' });
        if (k === 4) halo(ctx, '자식만 가리키던 옛 페이지 3개가 풀린다', 0, ny, w, { size: fs, color: DARK, align: 'left' });
      },
    });
  });

  // ⑥ Failover. Scenes 1 and 3: offsets per node on one bar frame. Scene 2: the Sentinels' exchange.
  each('failover', (root) => {
    const k = sceneOf(root, 3);
    if (k === 2) {
      return seq(root, {
        cols: [['프라이머리'], ['Sentinel 1'], ['Sentinel 2'], ['Sentinel 3']], down: { 0: '응답 없음' }, height: 452,
        items: [
          ['msg', 1, 0, 74, 'PING', U.blue, { lost: true, sub: '30초 무응답' }],
          ['msg', 2, 0, 120, 'PING', U.blue, { lost: true, sub: '30초 무응답' }],
          ['self', 1, 160, 'SDOWN', ORANGE], ['self', 2, 160, 'SDOWN', ORANGE],
          ['msg', 1, 2, 202, 'is-master-down-by-addr', U.blue],
          ['msg', 2, 1, 236, '다운 맞음', PURPLE[1]],
          ['self', 1, 268, 'ODOWN', RED, '2대 동의, 쿼럼 2'],
          ['msg', 1, 3, 312, '리더 투표 요청', U.blue, { sub: 'Sentinel 2, 3에 보냄' }],
          ['msg', 2, 1, 354, '투표: Sentinel 1', PURPLE[1]],
          ['msg', 3, 1, 386, '투표: Sentinel 1', PURPLE[1]],
          ['self', 1, 418, '리더', BLUE, '과반 득표'],
          ['note', -1, 442, '판정과 선출이 끝날 때까지 쓰기는 실패한다', RED[1]],
        ],
      });
    }
    const lost = k === 3;
    hwa.scene(root, {
      height: 272, fixed: true,
      frame: (ctx, w) => {
        const sm = w < 480, cw = sm ? 92 : 124, bx = cw + 12, bw = w - bx - 4, X = (v) => bx + ((v - 900) / 100) * bw;
        const rows = [
          { name: lost ? '옛 프라이머리' : '프라이머리', sub: lost ? '꺼짐' : '장애, offset 1000', off: 1000, down: true },
          { name: lost ? '새 프라이머리' : '레플리카 1', sub: 'offset 960', off: 960, lit: lost },
          { name: '레플리카 2', sub: 'offset 940', off: 940 },
        ];
        C.text(ctx, lost ? 'Sentinel 1이 레플리카 1에 REPLICAOF NO ONE' : '장애 순간 각 서버가 가진 복제 스트림', 0, 10, { size: sm ? 11 : 12, weight: 700, color: DARK, base: 'middle' });
        rows.forEach((r, j) => {
          const y = 30 + j * 56, b = { x: 0, y, w: cw, h: 44 }, by = y + 12;
          if (r.down) downUnit(ctx, b, r.name, r.sub, sm ? 11 : 12);
          else unit(ctx, b, r.name, r.sub, { size: sm ? 11 : 12, col: r.lit ? BLUE : PLAIN, lit: r.lit });
          ctx.fillStyle = U.cell; ctx.fillRect(bx, by, bw, 20);
          ctx.fillStyle = '#cbd5e1'; ctx.fillRect(bx, by, X(Math.min(r.off, 960)) - bx, 20);
          if (j === 0) {
            if (lost) { downFill(ctx, X(960), by, X(1000) - X(960), 20, 2); ctx.strokeStyle = RED[1]; ctx.lineWidth = 1.5; ctx.strokeRect(X(960) + 0.5, by + 0.5, X(1000) - X(960) - 1, 19); }
            else { ctx.fillStyle = ORANGE[0]; ctx.fillRect(X(960), by, X(1000) - X(960), 20); ctx.strokeStyle = ORANGE[1]; ctx.lineWidth = 1.5; ctx.strokeRect(X(960) + 0.5, by + 0.5, X(1000) - X(960) - 1, 19); }
            C.text(ctx, lost ? (sm ? '유실' : '961~1000 유실') : '961~1000', (X(960) + X(1000)) / 2, by + 10.5, { size: 11, weight: 700, color: lost ? RED[1] : ORANGE[1], align: 'center', base: 'middle' });
          }
          if (lost && j === 2) C.text(ctx, '새 프라이머리를 따름', X(940) + 6, by + 10.5, { size: 11, weight: 600, color: BLUE[1], base: 'middle' });
        });
        C.dashed(ctx, X(960), 34, X(960), 200, PAST);
        [[900, 'left'], [940, 'right'], [960, 'center'], [1000, 'right']].forEach(([v, align]) => C.text(ctx, String(v), X(v), 208, { size: 11, color: U.muted, align, base: 'middle' }));
        C.text(ctx, 'offset', bx - 6, 208, { size: 11, color: U.muted, align: 'right', base: 'middle' });
        const fs = sm ? 12 : 13;
        if (lost) {
          halo(ctx, '961~1000은 새 프라이머리에 없다', 0, 236, w, { size: fs, color: RED[1], align: 'left' });
          halo(ctx, '+OK를 받은 쓰기가 사라진다', 0, 258, w, { size: fs, color: RED[1], align: 'left' });
        } else {
          halo(ctx, '961~1000: 앱은 +OK를 받았다', 0, 236, w, { size: fs, color: ORANGE[1], align: 'left' });
          halo(ctx, '레플리카에는 아직 없다', 0, 258, w, { size: fs, color: ORANGE[1], align: 'left' });
        }
      },
    });
  });

  // WAIT: the SET reply is unchanged; the app then blocks until one replica acknowledges.
  each('wait', (root) => seq(root, {
    cols: [['앱'], ['프라이머리'], ['레플리카', 'offset 1000']], height: 306,
    items: [
      ['msg', 0, 1, 72, 'SET order:42 paid', U.blue],
      ['msg', 1, 0, 104, '+OK', PURPLE[1]],
      ['note', 1, 104, '레플리카를 기다리지 않는다', ORANGE[1]],
      ['msg', 1, 2, 140, 'SET order:42 paid', U.blue, { dash: true }],
      ['act', 0, 176, 282, '', ORANGE],
      ['msg', 0, 1, 176, 'WAIT 1 100', U.blue],
      ['msg', 1, 2, 212, 'REPLCONF GETACK', U.blue],
      ['msg', 2, 1, 246, 'REPLCONF ACK 1024', PURPLE[1]],
      ['msg', 1, 0, 282, ':1', PURPLE[1], { sub: '확인한 레플리카 수' }],
      ['note', 0, 200, '최대 100ms 대기', ORANGE[1]],
    ],
  }));

  // min-replicas-to-write: no replica acknowledged within 10 s, so the SET is refused before it runs.
  each('minrep', (root) => seq(root, {
    cols: [['앱'], ['프라이머리', 'min-replicas-to-write 1', 'min-replicas 1'], ['레플리카']], down: { 2: 'ACK 없음' }, height: 210,
    items: [
      ['self', 1, 70, '확인한 레플리카 0대', RED],
      ['msg', 0, 1, 116, 'SET order:42 paid', U.blue],
      ['msg', 1, 0, 160, '-NOREPLICAS', RED[1], { sub: 'Not enough good replicas to write.' }],
      ['note', -1, 196, '키 공간에 쓰지 않고 거절한다', RED[1]],
    ],
  }));

  // ---- Overview: the whole write path as one numbered map.
  const cx = (b) => b.x + b.w / 2, cy = (b) => b.y + b.h / 2, NUM = '①②③④⑤⑥';
  const topo = (w) => {
    const sm = w < 480, kw = sm ? 52 : 76, gx = kw + 14, gw = w - gx, gap = 18, bw = (gw - 20 - 2 * gap) / 3;
    const y1 = 64, y2 = 132, y3 = 214;
    const Q = { x: gx + 10, y: y1, w: bw, h: 44 }, T = { ...Q, x: Q.x + bw + gap }, M = { ...Q, x: Q.x + 2 * (bw + gap) };
    return {
      sm, Q, T, M, B: { ...T, y: y2, h: 40 }, F: { ...M, y: y2, h: 40 },
      G: { x: gx, y: 20, w: gw, h: y2 + 54 - 20 },
      A: { x: 0, y: y1, w: kw, h: 44 }, S: { x: 0, y: y3, w: Q.x + bw / 2, h: 40 }, R: { x: T.x, y: y3, w: w - T.x, h: 40 },
    };
  };
  const paths = (K) => {
    const { A, Q, T, M, B, F, R, S, G } = K, y = cy(A), up = 50;
    return {
      in: [[A.x + A.w, y], [Q.x, y]], pick: [[Q.x + Q.w, y], [T.x, y]], put: [[T.x + T.w, y], [M.x, y]],
      log: [[cx(T), T.y + T.h], [cx(T), B.y]], ok: [[cx(T), T.y], [cx(T), up], [cx(A), up], [cx(A), A.y]],
      stream: [[cx(B), B.y + B.h], [cx(B), R.y]], fork: [[cx(M), M.y + M.h], [cx(M), F.y]], rdb: [[cx(F), F.y + F.h], [cx(F), R.y]],
      promote: [[S.x + S.w, cy(S)], [R.x, cy(S)]], ping: [[Q.x + 14, S.y], [Q.x + 14, G.y + G.h]], ask: [[cx(A), A.y + A.h], [cx(A), S.y]],
    };
  };
  const num = (ctx, [x, y], n, color) => {
    ctx.beginPath(); ctx.arc(x, y, 9, 0, Math.PI * 2); ctx.fillStyle = color; ctx.fill();
    C.text(ctx, NUM[n - 1], x, y + 0.5, { size: 12, weight: 700, color: '#fff', align: 'center', base: 'middle' });
  };
  each('overview', (root) => {
    hwa.scene(root, {
      height: 292, fixed: true,
      frame: (ctx, w) => {
        const K = topo(w), P = paths(K), mid = (p) => at(p, 0.5), o = { size: K.sm ? 11 : 12, subSize: 11 };
        C.group(ctx, K.G.x, K.G.y, K.G.w, K.G.h, '프라이머리');
        ['in', 'pick', 'put', 'log', 'stream'].forEach((k) => C.arrow(ctx, P[k], 1, U.blue, { width: 1.8 }));
        C.arrow(ctx, P.ok, 1, U.purple, { width: 1.8 });
        ['fork', 'rdb'].forEach((k) => C.arrow(ctx, P[k], 1, ORANGE[1], { width: 1.8 }));
        C.arrow(ctx, P.promote, 1, U.strong, { width: 1.8 });
        C.arrow(ctx, P.ping, 1, U.muted, { width: 1.2, dash: [3, 3] });
        C.arrow(ctx, P.ask, 1, U.muted, { width: 1.2, dash: [3, 3] });
        unit(ctx, K.A, '앱', '', o);
        unit(ctx, K.Q, '수신 버퍼', '소켓', o);
        unit(ctx, K.T, '메인 스레드', K.sm ? '' : '하나씩 실행', o);
        unit(ctx, K.M, '키 공간', '메모리', o);
        unit(ctx, K.B, '복제 백로그', K.sm ? '1MB' : '원형 버퍼 1MB', o);
        unit(ctx, K.F, 'fork 자식', 'RDB 생성', o);
        unit(ctx, K.S, 'Sentinel', '3대', o);
        unit(ctx, K.R, '레플리카', '', o);
        const [px, py] = mid(P.ping), [ax, ay] = mid(P.ask);
        C.text(ctx, 'PING', px + 5, py, { size: 11, color: U.text, base: 'middle' });
        if (!K.sm) C.text(ctx, '주소 묻기', ax + 5, ay, { size: 11, color: U.text, base: 'middle' });
        const off = ([x, y], dx, dy) => [x + dx, y + dy];
        num(ctx, off(mid(P.in), 0, -13), 1, U.blue);
        num(ctx, off(mid(P.put), 0, -13), 2, U.blue);
        num(ctx, mid(P.ok), 3, U.purple);
        num(ctx, off(mid(P.stream), 15, 0), 4, U.blue);
        num(ctx, off(mid(P.rdb), 15, 0), 5, ORANGE[1]);
        num(ctx, off(mid(P.promote), 0, -13), 6, U.strong);
        halo(ctx, '③ +OK가 ④ 복제보다 먼저 나간다', 0, 278, w, { size: K.sm ? 12 : 13, color: RED[1], align: 'left' });
      },
    });
  });
})();
