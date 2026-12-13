// Memory post figures: an overview map of the eight steps and one picture per idea.
(() => {
  const U = hwa.ui, C = hwa.cv;
  const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
  const mv = (k, a, b) => hwa.smooth((k - a) / (b - a));
  const tw = (ctx, s, size, weight = 400) => { ctx.font = U.font(size, weight); return ctx.measureText(s).width; };
  const fig = (id, fn) => document.querySelectorAll(`[data-figure="${id}"]`).forEach(fn);
  const still = (id, height, draw) => fig(id, (root) => hwa.scene(root, { height, fixed: true, frame: (ctx, w, h) => draw(ctx, w, h) }));
  const APP = U.blue, PUR = U.purple, CACHE = '#c4b5fd', NAT = '#64748b', OTHER = '#dee2e6';
  const RED = '#c92a2a', GREEN = '#2b8a3e', DBLUE = '#1864ab', DORANGE = '#d9480f', DPUR = '#5f3dc4', INK = U.strong;
  const MUTE = [U.cell, U.text, '#ced4da'], BAD = ['#fff5f5', RED, '#ffa8a8'];
  const rect = (ctx, x, y, w, h, fill, r = 3) => {
    if (w <= 0.5) return;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, Math.min(r, w / 2));
    ctx.fillStyle = fill;
    ctx.fill();
  };
  const T = (ctx, s, x, y, o = {}) => C.text(ctx, s, x, y, { size: 11, ...o });
  // Chip centred at (x, y). col = [bg, fg, line].
  const tag = (ctx, s, x, y, col) => {
    const cw = tw(ctx, s, 11, 700) + 16;
    ctx.beginPath();
    ctx.roundRect(x - cw / 2 + 0.5, y - 9.5, cw - 1, 19, 6);
    ctx.fillStyle = col[0];
    ctx.fill();
    ctx.strokeStyle = col[2];
    ctx.lineWidth = 1;
    ctx.stroke();
    T(ctx, s, x, y + 0.5, { weight: 700, color: col[1], align: 'center', base: 'middle' });
  };
  // Bold interpretation note, kept inside width w; '\n' splits lines, box puts it on a white card so it reads over a plot.
  const note = (ctx, s, x, y, color, { align = 'center', box = false, w = 1e4 } = {}) => {
    const lines = s.split('\n'), lh = 17;
    const nw = Math.max(...lines.map((l) => tw(ctx, l, 12.5, 700)));
    const left = clamp(align === 'center' ? x - nw / 2 : align === 'right' ? x - nw : x, box ? 6 : 1, w - nw - (box ? 6 : 1));
    if (box) {
      ctx.beginPath();
      ctx.roundRect(left - 6, y - 11, nw + 12, lines.length * lh + 5, 6);
      ctx.fillStyle = 'rgba(255,255,255,0.94)';
      ctx.fill();
      ctx.strokeStyle = color;
      ctx.lineWidth = 1;
      ctx.stroke();
    }
    lines.forEach((l, i) => T(ctx, l, left, y + i * lh, { size: 12.5, weight: 700, color, base: 'middle' }));
    return { left, right: left + nw };
  };
  const lead = (ctx, x0, y0, x1, y1, color) => {
    C.line(ctx, [[x0, y0], [x1, y1]], color, 1.2);
    ctx.beginPath(); ctx.arc(x1, y1, 2.5, 0, Math.PI * 2); ctx.fillStyle = color; ctx.fill();
  };
  // Card with an 11px second line (hwa.cv.card draws it at 10px).
  const card = (ctx, b, opts) => {
    C.card(ctx, { ...b, t: '', s: null }, opts);
    const cy = b.y + b.h / 2;
    T(ctx, b.t, b.x + b.w / 2, b.s ? cy - 7 : cy, { size: b.size || 12, weight: 600, color: INK, align: 'center', base: 'middle' });
    if (b.s) T(ctx, b.s, b.x + b.w / 2, cy + 9, { color: U.text, align: 'center', base: 'middle' });
  };
  const legend = (ctx, x, y, items) => {
    let lx = x;
    items.forEach(([s, fill]) => {
      rect(ctx, lx, y - 5, 10, 10, fill, 2);
      T(ctx, s, lx + 14, y, { color: U.text, base: 'middle' });
      lx += 26 + tw(ctx, s, 11);
    });
    return lx - x;
  };
  const legendW = (ctx, items) => items.reduce((a, [s]) => a + 26 + tw(ctx, s, 11), 0) - 12;
  // Plot box with grid lines at the ticks and 11px labels on the left. Returns the value-to-y mapping.
  const plot = (ctx, x, y, w, h, max, ticks) => {
    ctx.fillStyle = U.plot;
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = U.grid;
    ctx.lineWidth = 1;
    ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
    const Y = (v) => y + h - clamp(v, 0, max) / max * h;
    ticks.forEach(([v, s]) => {
      const yy = Math.round(Y(v)) + 0.5;
      if (v > 0 && v < max) { ctx.beginPath(); ctx.moveTo(x, yy); ctx.lineTo(x + w, yy); ctx.stroke(); }
      T(ctx, s, x - 5, yy, { align: 'right', base: 'middle' });
    });
    return Y;
  };
  const event = (ctx, x, y0, y1, s, color, align = 'center') => {
    C.dashed(ctx, x, y0, x, y1, color);
    T(ctx, s, x, y0 - 5, { weight: 700, color, align });
  };

  // Animated figure: one run of sec seconds, held hold seconds on its last frame. draw gets k 0..1.
  const anim = (id, height, sec, hold, draw) => fig(id, (root) => hwa.scene(root, {
    height, still: sec,
    frame: (ctx, w, h, t, say) => { draw(ctx, w, hwa.loop(t, sec, hold).k); say(root.querySelector('figcaption')?.textContent || ''); },
  }));
  const chips = (ctx, x, y, items) => items.reduce((cx, [s, col]) => { const cw = tw(ctx, s, 11, 700) + 16; tag(ctx, s, cx + cw / 2, y, col); return cx + cw + 6; }, x);

  // Overcommit: four malloc calls reserve 24GB on a 16GB server; each succeeds, the part past 16GB is hatched red.
  anim('memory-overcommit', 160, 5, 2.5, (ctx, w, k) => {
    const X = (v) => v / 25 * w, ty = 18, by = 96, bh = 26, n = clamp(k * 4.4, 0, 4), sum = 6 * n;
    T(ctx, 'MemTotal', 0, ty - 6, { weight: 600, color: INK });
    rect(ctx, 0, ty, X(16), bh, OTHER, 3);
    T(ctx, '16GB', X(16) - 8, ty + bh / 2 + 0.5, { weight: 700, color: INK, align: 'right', base: 'middle' });
    T(ctx, 'Committed_AS', 0, by - 8, { weight: 600, color: INK });
    T(ctx, `${Math.round(sum)}GB`, Math.max(X(sum), tw(ctx, 'Committed_AS', 11, 600) + 40), by - 8, { weight: 700, color: sum > 16 ? RED : INK, align: 'right' });
    C.dashed(ctx, X(16), ty - 4, X(16), by + bh + 4, RED);
    for (let i = 0; i < 4; i++) {
      const a = clamp(n - i);
      if (a <= 0) continue;
      rect(ctx, X(6 * i), by, (X(6) - 2) * a, bh, APP, 3);
      if (6 * i + 6 * a > 16) { ctx.fillStyle = C.hatch(ctx, '#ffc9c9'); ctx.fillRect(Math.max(X(16), X(6 * i)), by, X(6 * i) + (X(6) - 2) * a - Math.max(X(16), X(6 * i)), bh); }
      if (a < 0.95) continue;
      T(ctx, 'malloc 6GB', X(6 * i + 3) - 1, by + bh / 2 + 0.5, { weight: 700, color: '#fff', align: 'center', base: 'middle' });
      T(ctx, '성공', X(6 * i + 3) - 1, by + bh + 15, { weight: 700, color: DBLUE, align: 'center' });
    }
    if (n >= 4) {
      C.line(ctx, [[X(16), by - 26], [X(16), by - 31], [X(24) - 2, by - 31], [X(24) - 2, by - 26]], RED, 1.4);
      T(ctx, '+8GB', X(20), by - 38, { size: 12.5, weight: 700, color: RED, align: 'center' });
    }
  });

  // malloc reserves virtual pages only; the first write to each page faults (orange) and the kernel attaches a frame.
  const pagesFig = (id, done) => anim(id, 252, done ? 6 : 2, 2.5, (ctx, w, k) => {
    const small = w < 480, top = 44, sh = 19, sg = 4, OCC = [0, 1, 4, 6, 9, 10, 13], MAP = [12, 2, 7], p = done ? clamp(k * 3.4, 0, 3) : 0;
    const st = (j) => (p - j >= 0.6 ? 2 : p - j > 0 ? 1 : 0), mapped = MAP.filter((_, j) => st(j) === 2);
    const vw = small ? 84 : 130, tx = vw + 10, tWd = small ? 76 : 136, px0 = tx + tWd + 12;
    const fs = Math.min(32, (w - px0 - 12) / 4), gw = 4 * fs + 12, px = px0 + (w - px0 - gw) / 2;
    C.pill(ctx, 0, 0, `VSZ 32KB   RSS ${mapped.length * 4}KB`);
    [['가상 주소', 0], ['페이지 테이블', tx], ['물리 메모리', px]].forEach(([s, x]) => T(ctx, s, x, top - 10, { weight: 700, color: INK }));
    const frameAt = (q) => [px + (q % 4) * (fs + 4), top + Math.floor(q / 4) * (fs + 4)];
    for (let q = 0; q < 16; q++) {
      const [x, y] = frameAt(q), m = mapped.includes(q);
      C.box(ctx, x, y, fs, fs, { fill: OCC.includes(q) ? OTHER : m ? APP : '#fff', stroke: OCC.includes(q) ? OTHER : '#ced4da', r: 4 });
      if (m) T(ctx, String(q), x + fs / 2, y + fs / 2 + 0.5, { weight: 700, color: '#fff', align: 'center', base: 'middle' });
    }
    for (let j = 0; j < 8; j++) {
      const y = top + j * (sh + sg), s = j < 3 ? st(j) : 0, col = s === 1 ? DORANGE : APP;
      C.box(ctx, 0, y, vw, sh, { fill: s === 1 ? '#fff4e6' : s ? '#d0ebff' : '#fff', stroke: s ? col : '#adb5bd', dash: s ? null : [3, 2], r: 4 });
      T(ctx, `0x${(0x7f10000 + j * 0x1000).toString(16)}`, vw / 2, y + sh / 2 + 0.5, { weight: s ? 700 : 400, color: s === 1 ? DORANGE : s ? DBLUE : U.text, align: 'center', base: 'middle' });
      C.box(ctx, tx, y, tWd, sh, { fill: '#fff', stroke: s ? col : U.grid, r: 4 });
      const cellS = s === 2 ? `${small ? '' : '프레임 '}${MAP[j]}` : s === 1 ? '폴트' : '없음';
      T(ctx, cellS, tx + tWd / 2, y + sh / 2 + 0.5, { weight: s ? 700 : 400, color: s === 1 ? DORANGE : s ? DBLUE : U.muted, align: 'center', base: 'middle' });
      if (s === 2) { const [fx, fy] = frameAt(MAP[j]); C.arrow(ctx, [[tx + tWd + 2, y + sh / 2], [fx - 3, fy + fs / 2]], 1, APP); }
    }
    legend(ctx, 0, 240, [['다른 프로세스', OTHER], ['이 프로세스', APP]]);
  });
  pagesFig('memory-pages-fault', true);

  // Page cache fills free RAM as files are read, then gives way when the app asks for more. One cell is 1GB.
  const cacheFig = (id, give) => fig(id, (root) => {
    const SEC = 5, HOLD = 2.5;
    hwa.scene(root, {
      height: (w) => 78 + 2 * Math.min(40, (w - 28) / 8) + 4 + 34, still: SEC,
      frame: (ctx, w, h, time, say) => {
        const { k } = hwa.loop(time, SEC, HOLD);
        const app = give ? 4 + 4 * mv(k, 0.15, 0.7) : 4, cache = give ? 11 - (app - 4) : 11 * mv(k, 0.08, 0.75), free = 16 - app - cache;
        C.pill(ctx, 0, 0, 'free -h');
        const cw = w / 4;
        [['used', app, INK], ['buff/cache', cache, DPUR], ['free', free, INK], ['available', free + cache, GREEN]].forEach(([s, v, c], j) => {
          T(ctx, s, j * cw, 42, { color: U.text });
          T(ctx, `${Math.round(v)}GB`, j * cw, 61, { size: 15, weight: 700, color: c });
        });
        const gap = 4, cs = Math.min(40, (w - 7 * gap) / 8), gy = 78;
        for (let q = 0; q < 16; q++) {
          const x = (q % 8) * (cs + gap), y = gy + Math.floor(q / 8) * (cs + gap);
          rect(ctx, x, y, cs, cs, U.cell, 5);
          const c = clamp(app + cache - q), a = clamp(app - q);
          if (c > 0) { ctx.globalAlpha = c; rect(ctx, x, y, cs, cs, CACHE, 5); }
          if (a > 0) { ctx.globalAlpha = a; rect(ctx, x, y, cs, cs, APP, 5); }
          ctx.globalAlpha = 1;
          if (give && q >= 4 && q < 8) C.box(ctx, x - 2, y - 2, cs + 4, cs + 4, { fill: 'rgba(0,0,0,0)', stroke: DORANGE, dash: [3, 2], r: 6 });
        }
        const ly = gy + 2 * cs + gap + 20, lw = legend(ctx, 0, ly, [['앱', APP], ['페이지 캐시', CACHE], ['빈 칸', U.cell]]);
        T(ctx, '칸 하나 = 1GB', Math.max(lw + 6, 8 * cs + 7 * gap), ly, { color: U.text, base: 'middle', align: lw + 6 > 8 * cs + 7 * gap - 70 ? 'left' : 'right' });
        say(`used ${Math.round(app)}GB, buff/cache ${Math.round(cache)}GB, free ${Math.round(free)}GB, available ${Math.round(free + cache)}GB.`);
      },
    });
  });
  cacheFig('memory-page-cache', false);
  cacheFig('memory-page-cache-give', true);

  // One limit 2Gi container read three ways: usage counts the cache, working set drops inactive_file, rss is anon only.
  const SEG = [['anon', 1.1, APP], ['active_file', 0.4, PUR], ['inactive_file', 0.4, CACHE]];
  const WS = [['usage', 'container_memory_usage_bytes', 3, '1.9Gi  95%', DORANGE], ['working set', 'container_memory_working_set_bytes', 2, '1.5Gi  75%', DBLUE], ['rss', 'container_memory_rss', 1, '1.1Gi  55%', RED]];
  // The parts grow left to right, then one bracket per metric shows which parts it adds up.
  anim('memory-working-set', 212, 4, 2.5, (ctx, w, k) => {
    const X = (v) => v / 2.03 * w, by = 32, bh = 30, ny = by + bh + 16, wide = w >= 480;
    rect(ctx, 0, by, X(2), bh, U.cell, 4);
    let x = 0, prev = -1e4;
    SEG.forEach(([s, size, c], j) => {
      const sw = X(size) - 2, cx = x + sw / 2, g = mv(k, j * 0.15, j * 0.15 + 0.15);
      rect(ctx, x, by, sw * g, bh, c, 3);
      if (g > 0.9) T(ctx, `${size}Gi`, cx, by + bh / 2 + 0.5, { weight: 700, color: j === 2 ? DPUR : '#fff', align: 'center', base: 'middle' });
      const lw = tw(ctx, s, 11, 600), row = cx - lw / 2 < prev + 4 ? 1 : 0;
      T(ctx, s, cx, ny + row * 15, { weight: 600, color: INK, align: 'center' });
      if (!row) prev = cx + lw / 2;
      x += X(size);
    });
    C.dashed(ctx, X(2), by - 10, X(2), 206, RED);
    T(ctx, 'limit 2Gi', X(2) - 4, by - 14, { weight: 700, color: RED, align: 'right' });
    WS.forEach(([short, full, n, sum, col], i) => {
      const a = mv(k, 0.5 + i * 0.15, 0.62 + i * 0.15);
      if (a <= 0) return;
      const v = SEG.slice(0, n).reduce((t, s) => t + s[1], 0), y = 124 + i * 34;
      ctx.save();
      ctx.globalAlpha = a;
      T(ctx, wide ? full : short, 0, y, { weight: 700, color: INK });
      T(ctx, sum, X(v) - 2, y, { weight: 700, color: col, align: 'right' });
      C.line(ctx, [[0, y + 12], [0, y + 6], [X(v) - 2, y + 6], [X(v) - 2, y + 12]], col, 1.4);
      ctx.restore();
    });
  });

  // anon grows in a limit 2Gi container: the page cache is reclaimed first, response time rises once it is nearly gone, then OOM.
  // Shape only: values are made up to show the order of events. The lines draw up to `end` minutes.
  const T_OOM = 10.4, T_END = 11.5;
  const anon = (t) => 0.6 + 0.135 * t, cache = (t) => (t < T_OOM ? clamp(2 - anon(t), 0, 0.6) : 0);
  const lat = (t) => 40 + 400 * clamp((0.3 - cache(t)) / 0.3) ** 2;
  const reclaimFig = (id, end, title, notes) => anim(id, 284, 6, 2.5, (ctx, w, k) => {
    const x0 = 46, x1 = w - 8, y0 = 46, H = 120, y1 = 200, H2 = 62, X = (v) => x0 + v / T_END * (x1 - x0), now = end * k;
    C.pill(ctx, 0, 0, title);
    const lg = [['anon', APP], ['페이지 캐시', PUR]];
    legend(ctx, w - legendW(ctx, lg), 11, lg);
    const Y = plot(ctx, x0, y0, x1 - x0, H, 2.4, [[0, '0'], [1, '1Gi'], [2, '2Gi']]);
    T(ctx, '응답 시간', x0, y1 - 8, { weight: 700, color: INK });
    const Y2 = plot(ctx, x0, y1, x1 - x0, H2, 500, [[0, '0'], [500, '500ms']]);
    C.dashed(ctx, x0, Y(2), x1, Y(2), RED);
    T(ctx, 'limit 2Gi', x0 + 4, Y(2) - 5, { weight: 700, color: RED });
    const e = Math.min(now, T_OOM), pts = [];
    for (let v = 0; v <= e + 1e-6; v += 0.05) pts.push(v);
    const a = pts.map((v) => [X(v), Y(anon(v))]), top = pts.map((v) => [X(v), Y(anon(v) + cache(v))]);
    C.area(ctx, a, Y(0), 'rgba(34,139,230,0.16)');
    C.area(ctx, top, a, 'rgba(121,80,242,0.2)');
    C.line(ctx, top, PUR, 1.8);
    C.line(ctx, a, APP, 2);
    C.line(ctx, pts.map((v) => [X(v), Y2(lat(v))]), DORANGE, 2);
    [0, 5, 10].forEach((v) => T(ctx, `${v}분`, X(v), y1 + H2 + 16, { color: U.text, align: v ? 'center' : 'left' }));
    if (now >= 5.9) event(ctx, X(5.9), y0 + 14, y1 + H2, 'limit 도달', DORANGE);
    if (now >= T_OOM) event(ctx, X(T_OOM), y0 + 14, y1 + H2, 'OOM', RED);
    if (now < T_END) C.dashed(ctx, X(now), y0, X(now), y1 + H2, U.now);
    C.dot(ctx, X(e), Y2(lat(e)), DORANGE);
    T(ctx, `${Math.round(lat(e))}ms`, X(e) + (X(e) > x1 - 50 ? -7 : 7), Y2(lat(e)) - 9, { weight: 700, color: DORANGE, align: X(e) > x1 - 50 ? 'right' : 'left' });
    if (k > 0.97) notes(ctx, { X, Y, Y2, x0, x1, w });
  });
  reclaimFig('memory-reclaim-oom', T_END, '회수', (ctx, { X, Y2, w }) => {
    const r = note(ctx, '40ms → 440ms', X(3.6), Y2(380), RED, { box: true, w });
    lead(ctx, r.right + 6, Y2(380), X(9.6), Y2(lat(9.6)), RED);
  });

  // Two ceilings, heap limit 1.5G and container limit 2Gi. A leak hits the first, a buffer burst hits the second.
  const saw = (k) => (k * 7) % 1;
  const build = (mode) => {
    const heap = [], rss = [];
    for (let j = 0; j <= 240; j++) {
      const k = j / 240, hp = mode ? 0.5 + 0.15 * saw(k) : 0.42 + 1.25 * k + 0.16 * (1 - k) * saw(k);
      heap.push(hp);
      rss.push(hp + (mode ? 0.3 + 1.5 * k : 0.35));
      if ((mode ? rss[j] : hp) >= (mode ? 2 : 1.5)) break;
    }
    return { heap, rss };
  };
  const oomFig = (id, mode) => anim(id, 256, 6, 2.5, (ctx, w, k) => {
    const d = build(mode), n = d.heap.length - 1, m = Math.round(n * mv(k, 0, 0.85)), x0 = 34, x1 = w - 8, y0 = 46, H = 160, X = (j) => x0 + j / (n * 1.08) * (x1 - x0);
    C.pill(ctx, 0, 0, mode ? '큰 버퍼' : '캐시 누수');
    const lg = [['heapUsed', APP], ['rss', PUR]];
    legend(ctx, w - legendW(ctx, lg), 11, lg);
    const Y = plot(ctx, x0, y0, x1 - x0, H, 2.3, [[0, '0'], [1, '1G'], [2, '2G']]);
    C.dashed(ctx, x0, Y(2), x1, Y(2), RED);
    T(ctx, 'limit 2Gi', x0 + 4, Y(2) - 5, { weight: 700, color: RED });
    C.dashed(ctx, x0, Y(1.5), x1, Y(1.5), APP);
    T(ctx, '힙 상한 1.5G', x0 + 4, Y(1.5) - 5, { weight: 700, color: DBLUE });
    C.line(ctx, d.rss.slice(0, m + 1).map((v, j) => [X(j), Y(v)]), PUR, 2);
    C.line(ctx, d.heap.slice(0, m + 1).map((v, j) => [X(j), Y(v)]), APP, 2);
    T(ctx, '시간', x1, y0 + H + 15, { color: U.text, align: 'right' });
    if (m < n) return;
    const hx = X(n), hy = Y(mode ? d.rss[n] : d.heap[n]);
    event(ctx, hx, y0 + 14, y0 + H, mode ? 'SIGKILL' : 'FATAL ERROR', RED, 'right');
    ctx.beginPath(); ctx.arc(hx, hy, 4, 0, Math.PI * 2); ctx.fillStyle = RED; ctx.fill();
    chips(ctx, 0, y0 + H + 38, mode ? [['로그 없음', MUTE], ['exit 137', BAD], ['OOMKilled', BAD]] : [['FATAL ERROR', BAD], ['exit 134', BAD], ['Error', BAD]]);
  });
  oomFig('memory-node-oom', 0);
  oomFig('memory-node-oom-buffer', 1);

  // OOM killer on node OOM: score = share of node memory as 0..1000 plus oom_score_adj; the highest gets SIGKILL.
  anim('memory-oom-killer', 194, 4, 2.5, (ctx, w, k) => {
    const P = [['sshd', 0.1, -1000], ['mysql', 5, 0], ['app', 9.5, 0]], score = ([, r, a]) => Math.max(0, Math.round(r / 16 * 1000) + a);
    const bx = Math.min(150, w * 0.36), bw = w - bx - 44, BX = (v) => bx + v / 1000 * bw, g = mv(k, 0.05, 0.6), done = k > 0.75;
    C.pill(ctx, 0, 0, '노드 OOM  16GB');
    T(ctx, '점수 = RSS / 16GB × 1000 + oom_score_adj', 0, 42, { color: U.text });
    P.forEach((p, j) => {
      const y = 66 + j * 46, s = score(p), kill = j === 2 && done;
      T(ctx, p[0], 0, y + 4, { size: 13, weight: 700, color: kill ? RED : INK });
      T(ctx, `RSS ${p[1]}GB, adj ${p[2]}`, 0, y + 21, { color: U.text });
      rect(ctx, bx, y - 6, bw, 20, U.cell, 3);
      if (!s) {
        ctx.fillStyle = C.hatch(ctx, '#ced4da'); ctx.fillRect(bx, y - 6, bw, 20);
        T(ctx, '제외', bx + 6, y + 4.5, { weight: 700, color: U.text, base: 'middle' });
        return;
      }
      rect(ctx, bx, y - 6, (BX(s) - bx) * g, 20, kill ? RED : NAT, 3);
      if (g < 1) return;
      T(ctx, String(s), BX(s) + 6, y + 4.5, { size: 12, weight: 700, color: kill ? RED : INK, base: 'middle' });
      if (kill) T(ctx, 'SIGKILL', BX(s) + 12 + tw(ctx, String(s), 12, 700), y + 4.5, { size: 12, weight: 700, color: RED, base: 'middle' });
    });
  });

  // cgroup OOM: only the processes in the container that hit memory.max are candidates, even with 10GB left on the node.
  anim('memory-oom-killer-cgroup', 206, 4, 2.5, (ctx, w, k) => {
    const gy = 30, NX = (v) => 10 + v / 16 * (w - 20), g = mv(k, 0.05, 0.7), done = k > 0.75;
    C.pill(ctx, 0, 0, 'cgroup OOM');
    C.group(ctx, 0, gy, w, 170, '노드 16GB');
    rect(ctx, 10, gy + 28, w - 20, 14, '#fff', 3);
    [[2, APP], [1, PUR], [3, OTHER]].reduce((x, [v, c]) => { rect(ctx, NX(x), gy + 28, NX(x + v) - NX(x) - 1, 14, c, 2); return x + v; }, 0);
    T(ctx, '남은 10GB', NX(11), gy + 35.5, { weight: 700, color: INK, align: 'center', base: 'middle' });
    const bw = (w - 30) / 2, small = w < 480;
    [['api 파드', '2Gi', 1, 2], ['batch 파드', '4Gi', 0.25, 4]].forEach(([n, lim, u, max], j) => {
      const x = 10 + j * (bw + 10), y = gy + 54, hit = j === 0 && done, uu = u * (j ? 1 : 0.5 + 0.5 * g);
      C.box(ctx, x, y, bw, 104, { fill: '#fff', stroke: hit ? RED : U.grid });
      if (hit) { ctx.save(); ctx.lineWidth = 2; ctx.strokeStyle = RED; ctx.beginPath(); ctx.roundRect(x + 1, y + 1, bw - 2, 102, 8); ctx.stroke(); ctx.restore(); }
      T(ctx, n, x + 10, y + 18, { size: 12, weight: 700, color: hit ? RED : INK });
      T(ctx, `${small ? 'max' : 'memory.max'} ${lim}`, x + 10, y + 34, { color: U.text });
      rect(ctx, x + 10, y + 44, bw - 20, 12, U.cell, 3);
      rect(ctx, x + 10, y + 44, (bw - 20) * uu, 12, hit ? RED : j ? PUR : APP, 3);
      T(ctx, `${+(uu * max).toFixed(1)}Gi / ${lim}`, x + bw - 10, y + 34, { weight: 700, color: hit ? RED : U.text, align: 'right' });
      C.box(ctx, x + 10, y + 66, bw - 20, 26, { fill: hit ? '#fff5f5' : U.plot, stroke: hit ? RED : U.grid, r: 6 });
      if (hit) { ctx.save(); ctx.beginPath(); ctx.roundRect(x + 10, y + 66, bw - 20, 26, 6); ctx.fillStyle = C.hatch(ctx, '#ffc9c9'); ctx.fill(); ctx.restore(); }
      T(ctx, hit ? `node${small ? '' : ' 프로세스'}: SIGKILL` : `node${small ? '' : ' 프로세스'}`, x + bw / 2, y + 79.5, { weight: 700, color: hit ? RED : U.text, align: 'center', base: 'middle' });
    });
  });

  // Node memory runs low; the kubelet evicts the pod whose usage exceeds its request the most.
  const evictFig = (id, guaranteed) => anim(id, 246, 5, 2.5, (ctx, w, k) => {
    const NODE = 3, PODS = [
      { n: 'API', req: guaranteed ? 1.2 : 0.25, sub: guaranteed ? 'request = limit 1.2Gi' : 'request 256Mi', u: 1.0, col: APP },
      { n: 'batch', req: 0, sub: 'request 없음', u: 0.5, col: PUR },
      { n: 'db', req: 1.5, sub: 'request 1.5Gi', u: 1.45, col: NAT },
    ];
    const g = 0.6 + 0.4 * mv(k, 0.05, 0.55), low = k > 0.6, out = k > 0.75;
    const over = (p) => p.u - p.req, victim = PODS.filter((p) => over(p) > 0).reduce((a, b) => (over(b) > over(a) ? b : a));
    C.pill(ctx, 0, 0, '노드 3Gi');
    const NY = 50, NX = (v) => v / NODE * w;
    T(ctx, '노드 사용량', 0, NY - 8, { weight: 700, color: INK });
    if (low) T(ctx, 'memory.available 50Mi', w, NY - 8, { size: 12, weight: 700, color: RED, align: 'right' });
    rect(ctx, 0, NY, w, 16, U.cell, 3);
    PODS.reduce((x, p) => { rect(ctx, NX(x), NY, NX(p.u * g) - 1, 16, p.col, 2); return x + p.u * g; }, 0);
    C.dashed(ctx, NX(NODE - 100 / 1024), NY - 4, NX(NODE - 100 / 1024), NY + 22, RED);
    T(ctx, '축출 기준 100Mi', w, NY + 32, { weight: 600, color: RED, align: 'right' });
    const bx = Math.min(150, w * 0.37), MAX = 1.6, BX = (v) => bx + v / MAX * (w - bx - 40);
    PODS.forEach((p, j) => {
      const y = 104 + j * 48, isV = p === victim && out, u = p.u * g, o = u - p.req;
      rect(ctx, 0, y - 4, 10, 10, p.col, 2);
      T(ctx, p.n, 15, y + 5, { size: 13, weight: 700, color: isV ? RED : INK });
      T(ctx, p.sub, 0, y + 22, { color: U.text });
      rect(ctx, bx, y - 6, BX(MAX) - bx, 20, U.cell, 3);
      rect(ctx, bx, y - 6, BX(Math.min(u, p.req)) - bx, 20, p.col, 3);
      if (o > 0) {
        rect(ctx, BX(p.req), y - 6, BX(u) - BX(p.req), 20, isV ? RED : '#ffa94d', 3);
        if (BX(u) - BX(p.req) > 44) T(ctx, `+${o.toFixed(2)}Gi`, (BX(p.req) + BX(u)) / 2, y + 4.5, { weight: 700, color: isV ? '#fff' : INK, align: 'center', base: 'middle' });
      }
      if (isV) T(ctx, '축출', BX(u) + 6, y + 4.5, { size: 12.5, weight: 700, color: RED, base: 'middle' });
      if (p.req > 0) {
        C.line(ctx, [[BX(p.req), y - 10], [BX(p.req), y + 18]], INK, 2);
        T(ctx, 'request', BX(p.req), y + 30, { color: U.text, align: 'center' });
      }
    });
  });
  evictFig('memory-eviction', false);
  evictFig('memory-eviction-guaranteed', true);

  // Sequence diagram drawn message by message: msg = [from, to, y, text or [wide, narrow], color, dashed], note = [col, y, text, color, after msgs].
  const COLS = [['kubectl', '사용자'], ['kubelet', '노드'], ['cgroup', 'memory.max'], ['Node.js', 'V8 힙']];
  const seqFig = (id, height, msgs, notes) => anim(id, height, msgs.length * 1.2, 2.5, (ctx, w, k) => {
    const small = w < 480, n = COLS.length, X = (c) => (w / n) * (c + 0.5), hh = 38, bw = Math.min(w / n - 8, 130), shown = k * (msgs.length + 0.4);
    COLS.forEach(([t, s], c) => {
      C.line(ctx, [[X(c), hh], [X(c), height - 8]], '#ced4da', 1);
      card(ctx, { x: X(c) - bw / 2, y: 0, w: bw, h: hh, t, s, size: 12 });
    });
    msgs.forEach(([a, b, y, text, col = APP, dash], i) => {
      const g = clamp((shown - i) / 0.7);
      if (g <= 0) return;
      const x0 = X(a) + (b > a ? 4 : -4), x1 = X(b) + (b > a ? -4 : 4), lines = (Array.isArray(text) ? text[small ? 1 : 0] : text).split('\n');
      C.arrow(ctx, [[x0, y], [x1, y]], g, col, { width: 1.8, dash: dash ? [4, 3] : null });
      lines.forEach((l, li) => {
        const ly = y - 8 - (lines.length - 1 - li) * 14, lw = tw(ctx, l, 11, 700);
        ctx.fillStyle = '#fff'; ctx.fillRect((x0 + x1) / 2 - lw / 2 - 2, ly - 11, lw + 4, 14);
        T(ctx, l, (x0 + x1) / 2, ly, { weight: 700, color: col, align: 'center' });
      });
    });
    notes.forEach(([c, y, text, col, after]) => shown >= after && note(ctx, text, X(c), y, col, { box: true, w }));
  });
  seqFig('memory-resize', 266, [
    [3, 2, 74, ['memory.max 읽기', '읽기:\nmemory.max']],
    [2, 3, 106, '2Gi', APP, true],
    [0, 1, 176, ['resize 2Gi → 4Gi', 'resize\n2Gi → 4Gi'], INK],
    [1, 2, 216, ['memory.max = 4Gi', 'memory.max\n= 4Gi'], DORANGE],
  ], [[3, 134, '힙 1GiB', DBLUE, 2], [3, 248, '힙 1GiB', RED, 4]]);

  // ---- One frame for the whole path: container, kernel, physical memory and disk, drawn as the overview map.
  const MAPH = 290;
  const cy = (b) => b.y + b.h / 2, cx = (b) => b.x + b.w / 2;
  const topo = (w) => {
    const small = w < 480, aw = small ? 70 : 150, gap = small ? 18 : 48, kw = small ? 112 : 220, kx = aw + gap, px = kx + kw + gap;
    const box = (y, h = 40) => ({ x: kx + 8, y, w: kw - 16, h });
    return {
      small, mx: aw + gap / 2,
      CT: { x: 0, y: 0, w: aw, h: 110 }, NJ: { x: 8, y: 30, w: aw - 16, h: 44 }, KB: { x: 0, y: 204, w: aw, h: 40 },
      K: { x: kx, y: 0, w: kw, h: 256 }, VM: box(30, 44), CG: box(88), RC: box(146), OK: box(204),
      PM: { x: px, y: 30, w: w - px, h: 156 }, DK: { x: px, y: 204, w: w - px, h: 40 },
    };
  };
  // Overview paths by step number; 6 and 7 start with the short hop inside the kernel.
  const paths = (M) => {
    const { NJ, VM, CG, RC, OK, PM, DK, KB, CT, mx } = M, p8 = KB.x + KB.w * 0.4;
    return {
      2: [[[NJ.x + NJ.w, cy(NJ) - 6], [VM.x, cy(NJ) - 6]]],
      3: [[[VM.x + VM.w, cy(VM)], [PM.x, cy(VM)]]],
      4: [[[cx(DK), DK.y], [cx(DK), PM.y + PM.h]]],
      5: [[[PM.x, cy(CG)], [CG.x + CG.w, cy(CG)]]],
      6: [[[cx(CG), CG.y + CG.h], [cx(CG), RC.y]], [[RC.x + RC.w, cy(RC)], [PM.x, cy(RC)]]],
      7: [[[cx(RC), RC.y + RC.h], [cx(RC), OK.y]], [[OK.x, cy(OK)], [mx, cy(OK)], [mx, cy(NJ) + 8], [NJ.x + NJ.w, cy(NJ) + 8]]],
      8: [[[p8, KB.y], [p8, CT.y + CT.h]]],
    };
  };
  const COL = { 2: U.blue, 3: U.blue, 4: U.purple, 5: U.blue, 6: U.red, 7: U.red, 8: U.red };
  const num = (ctx, [x, y], n, color) => {
    ctx.beginPath(); ctx.arc(x, y, 8, 0, Math.PI * 2); ctx.fillStyle = color; ctx.fill();
    T(ctx, String(n), x, y + 0.5, { weight: 700, color: '#fff', align: 'center', base: 'middle' });
  };
  // Badge spot per step: beside the numbered segment, off the line.
  const spot = (M, P) => {
    const up = (p) => { const [x, y] = C.pathAt(p, 0.5).slice(-1)[0]; return [x, y - 12]; };
    return {
      1: [M.NJ.x + M.NJ.w - 2, M.NJ.y - 2], 2: up(P[2][0]), 3: up(P[3][0]), 5: up(P[5][0]), 6: up(P[6][1]),
      4: [cx(M.DK) + 14, (M.DK.y + M.PM.y + M.PM.h) / 2], 7: [M.mx - 12, 160], 8: [P[8][0][0][0] - 14, 157],
    };
  };
  // Groups go under the paths, cards over them. sub overrides a card's second line, lit outlines changed cards.
  const drawGroups = (ctx, M, limit = '2Gi') => {
    C.group(ctx, M.CT.x, M.CT.y, M.CT.w, M.CT.h, M.small ? '컨테이너' : `컨테이너  limit ${limit}`);
    C.group(ctx, M.K.x, M.K.y, M.K.w, M.K.h, '커널');
  };
  const drawTopo = (ctx, M, { sub = {}, lit = [] } = {}) => {
    const s = M.small, put = (k, t, d) => card(ctx, { ...M[k], t, s: sub[k] ?? d, size: 12 }, { lit: lit.includes(k) });
    put('NJ', 'Node.js', s ? 'V8 힙' : 'V8 힙 상한');
    put('VM', '가상 메모리', '페이지 테이블');
    put('CG', 'cgroup', s ? 'memory.max' : 'memory.max 2Gi');
    put('RC', '회수', 'kswapd');
    put('OK', 'OOM killer', null);
    put('KB', 'kubelet', null);
    put('DK', '디스크', null);
    const { x, y, w, h } = M.PM, cols = s ? 4 : 8, n = cols * (s ? 4 : 3), cs = Math.min(s ? 18 : 24, (w - 20 - (cols - 1) * 4) / cols);
    C.box(ctx, x, y, w, h, {});
    T(ctx, '물리 메모리', x + 10, y + 18, { size: 12, weight: 700, color: INK });
    for (let q = 0; q < n; q++) rect(ctx, x + 10 + (q % cols) * (cs + 4), y + 28 + Math.floor(q / cols) * (cs + 4), cs, cs, q < n * 0.4 ? APP : q < n * 0.8 ? CACHE : U.cell, 4);
    if (s) [['앱', APP], ['캐시', CACHE]].forEach((it, j) => legend(ctx, x + 10, y + h - 30 + j * 16, [it]));
    else legend(ctx, x + 10, y + h - 14, [['앱', APP], ['페이지 캐시', CACHE]]);
  };

  // A server memory module name split into its parts; each tag below shares its part's colour.
  const MOD = [['DDR5', '-', '세대', DBLUE], ['4800', ' ', '초당 48억 번 전송', DPUR], ['RDIMM', ' ', '레지스터 모듈', DORANGE], ['64GB', ' ', '용량', GREEN], ['ECC', '', '오류 정정', INK]];
  still('memory-module-name', (w) => (w < 420 ? 118 : 92), (ctx, w) => {
    let x = 0;
    T(ctx, '모듈 이름', 0, 12, { color: U.text });
    MOD.forEach(([s, sep, , c]) => {
      T(ctx, s, x, 40, { size: 18, weight: 700, color: c, base: 'middle' });
      x += tw(ctx, s, 18, 700);
      if (sep) { T(ctx, sep, x, 40, { size: 18, color: U.muted, base: 'middle' }); x += tw(ctx, sep, 18); }
    });
    let tx = 0, ty = 78;
    MOD.forEach(([, , mean, c]) => {
      const cw = tw(ctx, mean, 11, 700) + 16;
      if (tx + cw > w && tx > 0) { tx = 0; ty += 26; }
      tag(ctx, mean, tx + cw / 2, ty, ['#fff', c, c]);
      tx += cw + 6;
    });
  });

  // Wafer -> DRAM chip -> module -> board: the chip maker cuts dies and packages them, the module brand puts
  // eight chips on a board with gold contacts, and the module drops into a slot next to the CPU.
  const PCB = ['#d3f9d8', '#2b8a3e'], CHIP = '#343a40', GOLD = '#f08c00';
  const drawModule = (ctx, x, y, mw, mh, n) => {
    rect(ctx, x, y, mw, mh, PCB[0], 3);
    C.box(ctx, x, y, mw, mh, { fill: 'rgba(0,0,0,0)', stroke: PCB[1], r: 3 });
    const cw = (mw - 12) / 8;
    for (let i = 0; i < n; i++) rect(ctx, x + 6 + i * cw + 1, y + 6, cw - 3, mh - 20, CHIP, 2);
    for (let i = 0; i < Math.floor(mw / 5); i++) rect(ctx, x + 4 + i * 5, y + mh - 8, 3, 6, GOLD, 1);
  };
  anim('memory-chip-to-module', (w) => (w < 560 ? 290 : 150), 6, 3, (ctx, w, k) => {
    const two = w < 560, cy1 = 70, cy2 = two ? 220 : 70;
    const st = two
      ? { wafer: [w * 0.22, cy1], chip: [w * 0.72, cy1], mod: [w * 0.25, cy2], board: [w * 0.74, cy2] }
      : { wafer: [w * 0.08, cy1], chip: [w * 0.27, cy1], mod: [w * 0.5, cy1], board: [w * 0.82, cy1] };
    const mw = two ? Math.min(140, w * 0.42) : Math.min(170, w * 0.24), mh = 42, bw = two ? Math.min(140, w * 0.42) : Math.min(190, w * 0.28);
    const a1 = mv(k, 0, 0.15), a2 = mv(k, 0.15, 0.3), a3 = mv(k, 0.3, 0.65), a4 = mv(k, 0.7, 0.9);
    // Group labels.
    const grp = (s, x0, x1, y, c) => { C.line(ctx, [[x0, y + 6], [x0, y], [x1, y], [x1, y + 6]], c, 1.2); T(ctx, s, (x0 + x1) / 2, y - 8, { weight: 700, color: c, align: 'center' }); };
    const [wx, wy] = st.wafer, [cx, cy] = st.chip, [mx, my] = st.mod, [bx, by] = st.board, r = 30;
    grp('칩 제조사', wx - r, cx + 22, 18, DBLUE);
    grp('모듈 브랜드', mx - mw / 2, mx + mw / 2, (two ? cy2 : cy1) - 52, PCB[1]);
    grp('서버', bx - bw / 2, bx + bw / 2, (two ? cy2 : cy1) - 52, INK);
    // Wafer with a die grid; one die lights up and is cut out.
    ctx.save(); ctx.beginPath(); ctx.arc(wx, wy, r, 0, Math.PI * 2); ctx.fillStyle = '#e9ecef'; ctx.fill(); ctx.clip();
    for (let gx = -r; gx < r; gx += 8) for (let gy = -r; gy < r; gy += 8) rect(ctx, wx + gx + 1, wy + gy + 1, 6, 6, '#ced4da', 1);
    ctx.restore();
    ctx.beginPath(); ctx.arc(wx, wy, r, 0, Math.PI * 2); ctx.strokeStyle = '#adb5bd'; ctx.lineWidth = 1; ctx.stroke();
    if (a1 > 0) rect(ctx, wx + 1, wy - 7, 6, 6, DPUR, 1);
    // Packaged chip.
    C.arrow(ctx, [[wx + r + 6, wy], [cx - 26, cy]], 1, '#adb5bd');
    ctx.globalAlpha = a2;
    rect(ctx, cx - 18, cy - 13, 36, 26, CHIP, 3);
    for (let i = 0; i < 5; i++) { rect(ctx, cx - 16 + i * 7, cy - 17, 3, 4, '#adb5bd', 1); rect(ctx, cx - 16 + i * 7, cy + 13, 3, 4, '#adb5bd', 1); }
    ctx.globalAlpha = 1;
    // Chips land on the module one by one.
    const n = Math.round(a3 * 8);
    if (two) C.arrow(ctx, [[cx, cy + 44], [cx, cy + 62], [mx + mw / 2 - 10, cy + 62], [mx + mw / 2 - 10, cy2 - 58]], 1, '#adb5bd');
    else C.arrow(ctx, [[cx + 26, cy], [mx - mw / 2 - 6, my]], 1, '#adb5bd');
    const mTop = my - mh / 2;
    drawModule(ctx, mx - mw / 2, mTop, mw, mh, n);
    // Board: a bar with the CPU and a slot; the module drops into the slot.
    const barY = by + 34, sx = bx + bw * 0.12;
    C.arrow(ctx, [[mx + mw / 2 + 6, my], [bx - bw / 2 - 6, my]], 1, '#adb5bd');
    rect(ctx, bx - bw / 2, barY, bw, 12, '#e9ecef', 3);
    C.box(ctx, bx - bw / 2 + 8, barY - 30, 40, 30, { fill: '#fff', stroke: '#adb5bd', r: 4 });
    T(ctx, 'CPU', bx - bw / 2 + 28, barY - 15, { weight: 700, color: INK, align: 'center', base: 'middle' });
    rect(ctx, sx - 4, barY - 6, bw * 0.42 + 8, 6, '#868e96', 2);
    if (a4 > 0) {
      const smw = bw * 0.42, smh = 32, yTop = barY - 6 - smh - (1 - a4) * 40;
      ctx.globalAlpha = Math.min(1, a4 * 2);
      drawModule(ctx, sx, yTop, smw, smh, 8);
      ctx.globalAlpha = 1;
    }
    // Stage names.
    const lbl = (s, x, y) => T(ctx, s, x, y, { color: U.text, align: 'center' });
    lbl('웨이퍼', wx, wy + r + 18); lbl('DRAM 칩', cx, cy + 36); lbl('모듈', mx, my + mh / 2 + 18); lbl('메인보드', bx, barY + 28);
  });

  // One process's 16 virtual pages: 10 sit in frames (RSS), 4 of those keep getting touched (WSS, blinking).
  // Then reclaim takes the 6 untouched resident pages and RSS drops to WSS without slowing the process.
  const RES = [0, 1, 2, 3, 5, 6, 8, 9, 11, 12], HOT = [1, 2, 5, 8];
  anim('memory-rss-wss', (w) => (w < 480 ? 178 : 132), 6, 2.5, (ctx, w, k) => {
    const small = w < 480, cols = small ? 8 : 16, gap = 4, cs = Math.min(40, (w - 6 - (cols - 1) * gap) / cols), top = 26;
    const gone = mv(k, 0.55, 0.8), at = (q) => [3 + (q % cols) * (cs + gap), top + Math.floor(q / cols) * (cs + gap)];
    const pulse = 0.5 + 0.5 * Math.sin(k * Math.PI * 14);
    for (let q = 0; q < 16; q++) {
      const [x, y] = at(q), res = RES.includes(q), hot = HOT.includes(q);
      C.box(ctx, x, y, cs, cs, { fill: '#fff', stroke: '#adb5bd', dash: [3, 2], r: 4 });
      if (res) { ctx.globalAlpha = hot ? 1 : 1 - gone; rect(ctx, x, y, cs, cs, APP, 4); ctx.globalAlpha = 1; }
      if (hot) { ctx.beginPath(); ctx.roundRect(x - 2, y - 2, cs + 4, cs + 4, 6); ctx.strokeStyle = DORANGE; ctx.lineWidth = 1.5 + 1.5 * pulse; ctx.stroke(); }
    }
    const rss = Math.round(10 - 6 * gone) * 4;
    T(ctx, 'VSZ 64KB', 0, top - 12, { weight: 700, color: U.text });
    const rows = small ? 2 : 1, ly = top + rows * (cs + gap) + 16;
    const items = [[`RSS ${rss}KB`, APP], ['WSS 16KB', DORANGE]];
    T(ctx, items[0][0], 0, ly, { weight: 700, color: DBLUE, base: 'middle' });
    T(ctx, items[1][0], tw(ctx, 'RSS 40KB', 11, 700) + 18, ly, { weight: 700, color: DORANGE, base: 'middle' });
    let lx = 0;
    [['예약만', 0], ['프레임에 있음', 1], ['최근에 씀', 2]].forEach(([lab, kind]) => {
      if (kind === 0) C.box(ctx, lx, ly + 17, 10, 10, { fill: '#fff', stroke: '#adb5bd', dash: [2, 2], r: 2 });
      else rect(ctx, lx, ly + 17, 10, 10, APP, 2);
      if (kind === 2) { ctx.beginPath(); ctx.roundRect(lx - 1.5, ly + 15.5, 13, 13, 3); ctx.strokeStyle = DORANGE; ctx.lineWidth = 2; ctx.stroke(); }
      T(ctx, lab, lx + 16, ly + 22, { color: U.text, base: 'middle' });
      lx += 30 + tw(ctx, lab, 11);
    });
    if (gone > 0.5) T(ctx, '회수', w, ly, { weight: 700, color: DPUR, align: 'right', base: 'middle' });
  });

  // Snapshot tween: each snapshot maps item id -> [x, y]; items missing from the next snapshot leave to the right and fade.
  const tween = (snaps, k, hold = 0.15) => {
    const n = snaps.length - 1, t = clamp(k / (1 - hold)) * n, i = Math.min(n - 1, Math.floor(t)), f = hwa.smooth(clamp(t - i));
    const a = snaps[i], b = snaps[i + 1], out = {};
    Object.keys(a).forEach((id) => {
      const p = a[id], q = b[id];
      out[id] = q ? { x: p[0] + (q[0] - p[0]) * f, y: p[1] + (q[1] - p[1]) * f, o: 1 } : { x: p[0] + 40 * f, y: p[1], o: 1 - f, gone: true };
    });
    Object.keys(b).forEach((id) => { if (!a[id]) out[id] = { x: b[id][0] - 30 * (1 - f), y: b[id][1], o: f }; });
    return { pos: out, step: i, f };
  };

  // Classic LRU: active and inactive lists, head on the left. A new page enters inactive, a page read again moves
  // up to active, the active tail drops back to inactive, and reclaim takes the inactive tail.
  const LRU_S = [
    [['a1', 'a2', 'a3', 'a4'], ['i1', 'i2', 'i3', 'i4', 'i5']],
    [['a1', 'a2', 'a3', 'a4'], ['n', 'i1', 'i2', 'i3', 'i4', 'i5']],
    [['i2', 'a1', 'a2', 'a3', 'a4'], ['n', 'i1', 'i3', 'i4', 'i5']],
    [['i2', 'a1', 'a2', 'a3'], ['a4', 'n', 'i1', 'i3', 'i4', 'i5']],
    [['i2', 'a1', 'a2', 'a3'], ['a4', 'n', 'i1', 'i3', 'i4']],
  ];
  const LRU_EV = ['새 페이지', '다시 읽힘', '밀려남', '회수'];
  anim('memory-lru', (w) => 44 + 2 * Math.min(40, (w - 134) / 6) + 34 + 30, 8, 2.5, (ctx, w, k) => {
    const lx = 64, gap = 4, cs = Math.min(40, (w - lx - 50 - 5 * gap) / 6), ys = [44, 44 + cs + 34];
    const at = (row, j) => [lx + j * (cs + gap), ys[row]];
    const snaps = LRU_S.map(([act, ina]) => { const m = {}; act.forEach((id, j) => { m[id] = at(0, j); }); ina.forEach((id, j) => { m[id] = at(1, j); }); return m; });
    const { pos, step, f } = tween(snaps, k);
    [['active', 0], ['inactive', 1]].forEach(([s, r]) => {
      T(ctx, s, 0, ys[r] + cs / 2, { weight: 700, color: INK, base: 'middle' });
      for (let j = 0; j < 6; j++) C.box(ctx, ...at(r, j), cs, cs, { fill: '#fff', stroke: '#e9ecef', r: 4 });
    });
    T(ctx, '머리', lx, ys[0] - 10, { color: U.text });
    T(ctx, '꼬리', lx + 6 * (cs + gap) - gap, ys[0] - 10, { color: U.text, align: 'right' });
    C.arrow(ctx, [[lx + 6 * (cs + gap) + 2, ys[1] + cs / 2], [w - 2, ys[1] + cs / 2]], 1, '#adb5bd');
    T(ctx, '회수', w, ys[1] + cs + 14, { weight: 700, color: DPUR, align: 'right' });
    const hot = { 1: 'i2', 2: 'a4', 3: 'i5' }[step], fresh = step === 0 ? 'n' : null;
    Object.entries(pos).forEach(([id, p]) => {
      ctx.globalAlpha = clamp(p.o);
      rect(ctx, p.x, p.y, cs, cs, p.gone ? CACHE : APP, 4);
      if (id === hot || id === fresh) { ctx.beginPath(); ctx.roundRect(p.x - 2, p.y - 2, cs + 4, cs + 4, 6); ctx.strokeStyle = DORANGE; ctx.lineWidth = 2; ctx.stroke(); }
      ctx.globalAlpha = 1;
    });
    if (k < 0.85) tag(ctx, LRU_EV[step], w - tw(ctx, LRU_EV[step], 11, 700) / 2 - 10, 14, ['#fff4e6', DORANGE, '#ffc078']);
  });

  // MGLRU: pages sit in generations, youngest on the left. Aging walks page tables, moves the pages found accessed
  // to the youngest generation and opens a new one; eviction empties the oldest generation, file and anon alike.
  const MG_S = [
    { 4: ['f1', 'a1'], 3: ['a2', 'f2', 'a3'], 2: ['f3', 'a4', 'f4'], 1: ['a5', 'f5', 'f6'] },
    { 4: ['f1', 'a1'], 3: ['a2', 'f2', 'a3'], 2: ['f3', 'a4', 'f4'], 1: ['a5', 'f5', 'f6'] },
    { 4: ['f1', 'a1', 'a4', 'f5'], 3: ['a2', 'f2', 'a3'], 2: ['f3', 'f4'], 1: ['a5', 'f6'] },
    { 5: [], 4: ['f1', 'a1', 'a4', 'f5'], 3: ['a2', 'f2', 'a3'], 2: ['f3', 'f4'], 1: ['a5', 'f6'] },
    { 5: [], 4: ['f1', 'a1', 'a4', 'f5'], 3: ['a2', 'f2', 'a3'], 2: ['f3', 'f4'] },
  ];
  const MG_EV = ['페이지 테이블 확인', '최신 세대로', '새 세대', '가장 오래된 세대 회수'];
  anim('memory-mglru', (w) => (w < 480 ? 236 : 214), 8, 2.5, (ctx, w, k) => {
    const cols = 5, gap = Math.min(14, w * 0.02), cw = (w - 40 - (cols - 1) * gap) / cols, ch = 22, top = 52;
    const snaps = MG_S.map((g2, si) => {
      const m = {}, sh = si >= 3 ? 1 : 0;
      Object.entries(g2).forEach(([g, ids]) => ids.forEach((id, j) => { m[id] = [(4 - g + sh) * (cw + gap) + 4, top + 20 + j * (ch + 4)]; }));
      return m;
    });
    const { pos, step, f } = tween(snaps, k);
    const cur = step === 3 || (step === 2 && f > 0.5) ? 5 : 4, oldest = step === 3 && f > 0.6 ? 2 : 1;
    for (let c = 0; c < cols; c++) {
      const x = c * (cw + gap), g = cur - c, live = g >= oldest;
      C.box(ctx, x, top, cw, 4 * (ch + 4) + 26, { fill: '#fff', stroke: live ? '#ced4da' : '#f1f3f5', r: 6 });
      if (live) T(ctx, `세대 ${g}`, x + cw / 2, top + 11, { weight: 700, color: INK, align: 'center', base: 'middle' });
    }
    T(ctx, '최신', 0, top - 12, { weight: 700, color: DBLUE });
    T(ctx, '오래됨', (cols - 1) * (cw + gap) + cw, top - 12, { weight: 700, color: DPUR, align: 'right' });
    C.arrow(ctx, [[cols * (cw + gap) - gap + 4, top + 60], [w - 2, top + 60]], 1, '#adb5bd');
    const hotIds = step <= 1 ? ['a4', 'f5'] : [];
    Object.entries(pos).forEach(([id, p]) => {
      ctx.globalAlpha = clamp(p.o);
      const anon = id[0] === 'a';
      rect(ctx, p.x, p.y, cw - 8, ch, anon ? APP : CACHE, 4);
      if (hotIds.includes(id) && (step > 0 || f > 0.4)) { ctx.beginPath(); ctx.roundRect(p.x - 2, p.y - 2, cw - 4, ch + 4, 6); ctx.strokeStyle = DORANGE; ctx.lineWidth = 2; ctx.stroke(); }
      ctx.globalAlpha = 1;
    });
    if (step === 0) { const sx = (cols - 1) * (cw + gap) + cw - f * ((cols - 1) * (cw + gap) + cw); C.line(ctx, [[sx, top + 18], [sx, top + 4 * (ch + 4) + 22]], DORANGE, 2); }
    if (k < 0.85) tag(ctx, MG_EV[step], w - tw(ctx, MG_EV[step], 11, 700) / 2 - 10, 14, ['#fff4e6', DORANGE, '#ffc078']);
    legend(ctx, 0, top + 4 * (ch + 4) + 46, [['anon', APP], ['파일 캐시', CACHE]]);
  });

  // swappiness=1, same memcg, what reclaim takes: one figure per LRU. Dots leave memory for "버림" (file) or "스왑" (anon)
  // in the measured ratio; the bar is the anon share of reclaimed pages.
  const swapFig = (id, anonShare) => anim(id, 196, 5, 2.5, (ctx, w, k) => {
    const top = 30, mh = 110, mw = Math.min(150, w * 0.36), bx = w - Math.min(110, w * 0.3), bw = w - bx, col = anonShare > 0.5 ? RED : DBLUE;
    C.pill(ctx, 0, 0, 'vm.swappiness = 1');
    C.box(ctx, 0, top, mw, mh, { fill: '#fff', stroke: '#adb5bd', r: 6 });
    T(ctx, '메모리', mw / 2, top + 14, { weight: 700, color: INK, align: 'center', base: 'middle' });
    rect(ctx, 8, top + 26, mw - 16, 34, APP, 4);
    T(ctx, 'anon', mw / 2, top + 43, { weight: 700, color: '#fff', align: 'center', base: 'middle' });
    rect(ctx, 8, top + 64, mw - 16, 38, CACHE, 4);
    T(ctx, '파일 캐시', mw / 2, top + 83, { weight: 700, color: DPUR, align: 'center', base: 'middle' });
    const bins = [['스왑', top + 6, APP], ['버림', top + mh - 46, CACHE]];
    bins.forEach(([s, y, c]) => { C.box(ctx, bx, y, bw, 40, { fill: '#fff', stroke: c === APP && anonShare > 0.5 ? RED : '#adb5bd', r: 6 }); T(ctx, s, bx + bw / 2, y + 20, { weight: 700, color: INK, align: 'center', base: 'middle' }); });
    // 20 dots, ordered so the ratio holds at every moment.
    const N = 20, done = Math.floor(mv(k, 0, 0.85) * N + 1e-6);
    for (let i = 0; i < N; i++) {
      const isAnon = Math.floor((i + 1) * anonShare) > Math.floor(i * anonShare);
      const s = clamp(mv(k, 0, 0.85) * N - i), [sy] = isAnon ? [top + 43] : [top + 83], ty = isAnon ? bins[0][1] + 20 : bins[1][1] + 20;
      if (s <= 0) continue;
      if (s < 1) rect(ctx, mw + (bx - mw) * s - 4, sy + (ty - sy) * s - 4, 8, 8, isAnon ? APP : DPUR, 2);
    }
    const prog = mv(k, 0, 0.85), share = anonShare * prog, ry = top + mh + 34;
    T(ctx, '회수한 페이지 중 anon', 0, ry - 14, { color: U.text });
    rect(ctx, 0, ry - 6, w, 14, U.cell, 4);
    rect(ctx, 0, ry - 6, Math.max(3, w * share), 14, col, 4);
    T(ctx, `${done ? Math.round(anonShare * 100) : 0}%`, w, ry - 14, { weight: 700, color: col, align: 'right' });
  });
  swapFig('memory-swappiness-lru', 0.29);
  swapFig('memory-swappiness-mglru', 0.77);

  // NUMA: two sockets, each CPU with its own memory. The app's data sits in node 0's memory. Local: the app runs
  // on CPU 0 and the data goes straight up. Remote: the app runs on CPU 1 and the data also crosses the link.
  // The bar is the read time on one scale, numactl distance 10 vs 21.
  const numaFig = (id, remote) => anim(id, 214, 4, 2.5, (ctx, w, k) => {
    const gap = Math.min(70, w * 0.14), nw = (w - gap) / 2, top = 22, nh = 150, cpuH = 44, memH = 40;
    const nx = [0, nw + gap], cpuY = top + 28, memY = top + nh - memH - 24, dist = remote ? 21 : 10, col = remote ? RED : DBLUE;
    nx.forEach((x, i) => {
      C.box(ctx, x, top, nw, nh, { fill: '#fff', stroke: '#ced4da', dash: [4, 3], r: 8 });
      T(ctx, `노드 ${i}`, x + 10, top + 14, { weight: 700, color: U.text, base: 'middle' });
      C.box(ctx, x + 12, cpuY, nw - 24, cpuH, { fill: '#f8f9fa', stroke: '#adb5bd', r: 5 });
      T(ctx, `CPU ${i}`, x + 22, cpuY + cpuH / 2, { size: 12, weight: 700, color: INK, base: 'middle' });
      const dw = (nw - 24 - 12) / 4;
      for (let d = 0; d < 4; d++) rect(ctx, x + 18 + d * dw, memY, dw - 4, memH, PCB[0], 3);
      T(ctx, '메모리', x + nw / 2, memY + memH / 2, { weight: 700, color: PCB[1], align: 'center', base: 'middle' });
      C.line(ctx, [[x + nw / 2, cpuY + cpuH], [x + nw / 2, memY]], '#adb5bd', 2);
    });
    // Link between the two CPUs.
    C.line(ctx, [[nx[0] + nw - 12, cpuY + cpuH / 2], [nx[1] + 12, cpuY + cpuH / 2]], remote ? RED : '#adb5bd', 2);
    T(ctx, '연결', w / 2, cpuY + cpuH / 2 - 9, { color: remote ? RED : U.text, align: 'center' });
    // The app on its CPU; the data block lives in node 0's memory.
    const ai = remote ? 1 : 0;
    tag(ctx, '앱', nx[ai] + nw - 36, cpuY + cpuH / 2, ['#fff4e6', DORANGE, '#ffc078']);
    rect(ctx, nx[0] + 18, memY, (nw - 36) / 4 - 4, memH, '#ffc078', 3);
    T(ctx, '데이터', nx[0] + 18 + ((nw - 36) / 4 - 4) / 2, memY + memH + 12, { color: DORANGE, align: 'center' });
    // Data travels memory -> CPU 0 (-> link -> CPU 1). Path length is in distance units so both runs share a speed.
    const pts = [[nx[0] + nw / 2, memY], [nx[0] + nw / 2, cpuY + cpuH / 2]];
    if (remote) pts.push([nx[1] + nw - 36, cpuY + cpuH / 2]);
    else pts[1] = [nx[0] + nw / 2, cpuY + cpuH / 2];
    const t = clamp(k / 0.9), p = clamp(t * 21 / dist), seg = remote ? (p < 10 / 21 ? 0 : 1) : 0;
    const f = remote ? (seg ? (p - 10 / 21) / (11 / 21) : p / (10 / 21)) : p;
    const [ax, ay] = pts[seg], [bx, by] = pts[seg + 1];
    if (p < 1) rect(ctx, ax + (bx - ax) * f - 6, ay + (by - ay) * f - 6, 12, 12, '#fd7e14', 2);
    // Read time bar on the 0..21 scale.
    const ry = top + nh + 34, v = Math.min(dist, t * 21);
    T(ctx, '읽는 시간', 0, ry - 14, { color: U.text });
    rect(ctx, 0, ry - 6, w, 14, U.cell, 4);
    rect(ctx, 0, ry - 6, Math.max(3, w * v / 21), 14, col, 4);
    T(ctx, `거리 ${Math.round(v)}`, w, ry - 14, { weight: 700, color: col, align: 'right' });
  });
  numaFig('memory-numa-local', false);
  numaFig('memory-numa-remote', true);

  // Memory to GPU: the same frame for DDR5 and HBM. Lane count stands for bus width, the gap for distance,
  // and the bar below fills with what one second of reading moves (same 0..819GB scale in both).
  const busFig = (id, hbm) => anim(id, 182, 4, 2.5, (ctx, w, k) => {
    const top = 22, bh = 104, gw = Math.min(110, w * 0.26), gx = w - gw, mw = Math.min(96, w * 0.24);
    const mx = hbm ? gx - 34 - mw : 0, lanes = hbm ? 24 : 3, gbs = hbm ? 819 : 38.4, col = hbm ? DPUR : DBLUE;
    C.box(ctx, gx, top, gw, bh, { fill: '#fff', stroke: '#adb5bd', r: 6 });
    T(ctx, 'GPU', gx + gw / 2, top + bh / 2, { size: 13, weight: 700, color: INK, align: 'center', base: 'middle' });
    if (hbm) {
      for (let i = 0; i < 8; i++) rect(ctx, mx, top + 6 + i * 12, mw, 9, i % 2 ? '#d0bfff' : '#b197fc', 2);
    } else {
      C.box(ctx, mx, top + 18, mw, bh - 36, { fill: '#e7f5ff', stroke: '#74c0fc', r: 4 });
      for (let i = 0; i < 8; i++) rect(ctx, mx + 6 + i * (mw - 12) / 8, top + 40, (mw - 12) / 8 - 3, 24, '#74c0fc', 2);
    }
    T(ctx, hbm ? 'HBM3 칩 8층 × 128비트' : 'DDR5 칩 8개 × 8비트', mx, top - 9, { weight: 700, color: col });
    const x0 = mx + mw + 2, x1 = gx - 2, step = 22, run = k * 4 * step * 6;
    for (let j = 0; j < lanes; j++) {
      const y = top + 8 + (bh - 16) * (lanes === 1 ? 0.5 : j / (lanes - 1));
      ctx.strokeStyle = '#dee2e6'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(x0, y); ctx.lineTo(x1, y); ctx.stroke();
      for (let d = (run + j * 7) % step; d < x1 - x0; d += step) rect(ctx, x0 + d - 2, y - 1.5, 4, 3, col, 1);
    }
    const by = 166, max = 819, v = gbs * k;
    T(ctx, '1초에 읽는 양', 0, by - 14, { color: U.text });
    rect(ctx, 0, by - 6, w, 14, U.cell, 4);
    rect(ctx, 0, by - 6, Math.max(3, w * v / max), 14, col, 4);
    T(ctx, `${v >= 100 ? Math.round(v) : v.toFixed(1)}GB`, w, by - 14, { weight: 700, color: col, align: 'right' });
  });
  busFig('memory-bus-ddr5', false);
  busFig('memory-bus-hbm', true);

  // RAM is one row of 4KB frames; the kernel hands each frame to one user. A slice of the bar is zoomed into frames.
  const FR = [['커널', 1, NAT], ['앱', 4, APP], ['페이지 캐시', 6, CACHE], ['빈 칸', 5, U.cell]];
  still('memory-frames', (w) => (w < 330 ? 210 : 186), (ctx, w) => {
    const X = (v) => v / 16 * w, by = 26, bh = 28;
    T(ctx, 'RAM 16GB', 0, by - 10, { weight: 700, color: INK });
    let x = 0;
    FR.forEach(([s, gb, c]) => {
      rect(ctx, x, by, X(gb) - 2, bh, c, 3);
      const lbl = `${gb}GB`;
      if (tw(ctx, lbl, 11, 700) + 8 < X(gb)) T(ctx, lbl, x + X(gb) / 2 - 1, by + bh / 2 + 0.5, { weight: 700, color: c === APP || c === NAT ? '#fff' : INK, align: 'center', base: 'middle' });
      x += X(gb);
    });
    // Zoom: a thin slice across the app and cache boundary becomes a row of frames.
    const n = Math.min(12, Math.floor((w + 4) / 34)), gap = 4, fs = (w - (n - 1) * gap) / n, fy = 104;
    const zx = X(5) - 6, zw = 12, half = Math.ceil(n / 2), own = (q) => (q < half ? APP : CACHE);
    C.box(ctx, zx, by - 3, zw, bh + 6, { fill: 'rgba(0,0,0,0)', stroke: INK, r: 2 });
    C.line(ctx, [[zx, by + bh + 3], [0, fy - 6]], '#adb5bd', 1);
    C.line(ctx, [[zx + zw, by + bh + 3], [w, fy - 6]], '#adb5bd', 1);
    for (let q = 0; q < n; q++) {
      const fx = q * (fs + gap), c = own(q);
      rect(ctx, fx, fy, fs, 30, c, 4);
      const num = String(1310720 - half + q);
      if (fs > tw(ctx, num, 11) + 6) T(ctx, num, fx + fs / 2, fy + 46, { color: U.text, align: 'center' });
      else if (q === 0 || q === n - 1) T(ctx, num, q ? fx + fs : fx, fy + 46, { color: U.text, align: q ? 'right' : 'left' });
    }
    C.line(ctx, [[0, fy + 58], [0, fy + 63], [fs, fy + 63], [fs, fy + 58]], INK, 1.2);
    T(ctx, '프레임 4KB', 0, fy + 77, { weight: 700, color: INK, base: 'middle' });
    const items = FR.map(([s, , c]) => [s, c]), lw = legendW(ctx, items), one = tw(ctx, '프레임 4KB', 11, 700) + 24 + lw <= w;
    legend(ctx, one ? w - lw : 0, one ? fy + 77 : fy + 101, items);
  });

  // Overview: the eight steps as a numbered map.
  still('memory-overview', MAPH, (ctx, w) => {
    const M = topo(w), P = paths(M), S = spot(M, P);
    drawGroups(ctx, M);
    Object.entries(P).forEach(([n, ps]) => ps.forEach((p) => C.arrow(ctx, p, 1, COL[n], { width: 1.8 })));
    drawTopo(ctx, M);
    Object.entries(S).forEach(([n, at]) => num(ctx, at, +n, COL[n] || U.blue));
    note(ctx, '7번에서 끝나면 앱 로그 없이 137만 남는다', w / 2, MAPH - 16, RED, { w });
  });

})();
