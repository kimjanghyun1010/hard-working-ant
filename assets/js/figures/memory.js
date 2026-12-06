// Memory post figures: an overview map of the eight steps, one picture per idea, and the alternatives on the same map.
(() => {
  const U = hwa.ui, C = hwa.cv;
  const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
  const mv = (k, a, b) => hwa.smooth((k - a) / (b - a));
  const tw = (ctx, s, size, weight = 400) => { ctx.font = U.font(size, weight); return ctx.measureText(s).width; };
  const fig = (id, fn) => document.querySelectorAll(`[data-figure="${id}"]`).forEach(fn);
  const still = (id, height, draw) => fig(id, (root) => hwa.scene(root, { height, fixed: true, frame: (ctx, w, h) => draw(ctx, w, h) }));
  const APP = U.blue, PUR = U.purple, CACHE = '#c4b5fd', NAT = '#64748b', OTHER = '#dee2e6';
  const RED = '#c92a2a', GREEN = '#2b8a3e', DBLUE = '#1864ab', DORANGE = '#d9480f', DPUR = '#5f3dc4', INK = U.strong;
  const ORANGE = ['#fff4e6', DORANGE, '#ffa94d'], MUTE = [U.cell, U.text, '#ced4da'], BAD = ['#fff5f5', RED, '#ffa8a8'];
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
  pagesFig('memory-pages', false);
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
  // The counted parts grow left to right, the excluded ones fade in hatched, then the total and its brace appear.
  const wsFig = (id, n, metric, sum, col) => anim(id, 142, 3, 2.5, (ctx, w, k) => {
    const X = (v) => v / 2.03 * w, by = 70, bh = 34, ny = by + bh + 17;
    C.pill(ctx, 0, 0, metric);
    rect(ctx, 0, by, X(2), bh, U.cell, 4);
    let x = 0, v = 0, prev = -1e4;
    SEG.forEach(([s, size, c], j) => {
      const on = j < n, sw = X(size) - 2, cx = x + sw / 2, g = mv(k, j * 0.2, j * 0.2 + 0.2);
      ctx.save();
      if (!on) ctx.globalAlpha = g;
      rect(ctx, x, by, on ? sw * g : sw, bh, on ? c : '#e9ecef', 3);
      if (!on) { ctx.beginPath(); ctx.roundRect(x, by, sw, bh, 3); ctx.fillStyle = C.hatch(ctx, '#ced4da'); ctx.fill(); }
      if (g > 0.9) T(ctx, on ? `${size}Gi` : '제외', cx, by + bh / 2 + 0.5, { weight: 700, color: on ? '#fff' : U.text, align: 'center', base: 'middle' });
      ctx.restore();
      const lw = tw(ctx, s, 11, 600), row = cx - lw / 2 < prev + 4 ? 1 : 0;
      T(ctx, s, cx, ny + row * 15, { weight: 600, color: on ? INK : U.muted, align: 'center' });
      if (!row) prev = cx + lw / 2;
      x += X(size);
      if (on) v += size;
    });
    C.dashed(ctx, X(2), by - 22, X(2), by + bh + 4, RED);
    T(ctx, 'limit 2Gi', X(2) - 4, by - 26, { weight: 700, color: RED, align: 'right' });
    if (k < 0.65) return;
    ctx.save();
    ctx.globalAlpha = mv(k, 0.65, 0.8);
    C.line(ctx, [[0, by - 4], [0, by - 10], [X(v) - 2, by - 10], [X(v) - 2, by - 4]], col, 1.4);
    note(ctx, sum, X(v) / 2, by - 24, col, { w: X(2) - tw(ctx, 'limit 2Gi', 11, 700) - 12 });
    ctx.restore();
  });
  wsFig('memory-working-set', 3, 'container_memory_usage_bytes', '1.9Gi  95%', DORANGE);
  wsFig('memory-working-set-ws', 2, 'container_memory_working_set_bytes', '1.5Gi  75%', DBLUE);
  wsFig('memory-working-set-rss', 1, 'container_memory_rss', '1.1Gi  55%', RED);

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
  reclaimFig('memory-reclaim', 5.5, '여유', (ctx, { X, Y, w }) => {
    const r = note(ctx, '캐시 0.6Gi', X(6.5), Y(0.95), DPUR, { align: 'left', box: true, w });
    lead(ctx, r.left - 6, Y(0.95), X(4.9), Y(anon(4.9) + 0.3), DPUR);
  });
  reclaimFig('memory-reclaim-cache', 8.1, '캐시 회수', () => {});
  reclaimFig('memory-reclaim-oom', T_END, '캐시 바닥', (ctx, { X, Y2, w }) => {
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
  seqFig('memory-resize-restart-seq', 272, [
    [0, 1, 74, ['resize 2Gi → 4Gi', 'resize\n2Gi → 4Gi'], INK],
    [1, 2, 106, ['memory.max = 4Gi', 'memory.max\n= 4Gi'], DORANGE],
    [1, 3, 146, '컨테이너 재시작', DORANGE],
    [3, 2, 192, ['memory.max 읽기', '읽기:\nmemory.max']],
    [2, 3, 224, '4Gi', APP, true],
  ], [[3, 254, '힙 2GiB', GREEN, 5]]);

  // ---- One frame for the whole path: container, kernel, physical memory and disk. Overview and alternatives share it.
  const NUM = '①②③④⑤⑥⑦⑧', LINK = '#ced4da', MAPH = 290;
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
    T(ctx, NUM[n - 1], x, y + 0.5, { weight: 700, color: '#fff', align: 'center', base: 'middle' });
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

  // Overview: the eight steps as a numbered map.
  still('memory-overview', MAPH, (ctx, w) => {
    const M = topo(w), P = paths(M), S = spot(M, P);
    drawGroups(ctx, M);
    Object.entries(P).forEach(([n, ps]) => ps.forEach((p) => C.arrow(ctx, p, 1, COL[n], { width: 1.8 })));
    drawTopo(ctx, M);
    Object.entries(S).forEach(([n, at]) => num(ctx, at, +n, COL[n] || U.blue));
    note(ctx, '⑦에서 끝나면 앱 로그 없이 137만 남는다', w / 2, MAPH - 16, RED, { w });
  });

  // Alternatives: the overview paths in grey, with what the setting changes drawn on top.
  // One run: the changed path grows with a dot on its head, its number lights up, then the result shows. limit may depend on k.
  const altFig = (id, draw, limit) => anim(id, MAPH - 30, 4, 2.5, (ctx, w, k) => {
    const M = topo(w), P = paths(M);
    drawGroups(ctx, M, typeof limit === 'function' ? limit(k) : limit);
    draw(ctx, M, P, k);
  });
  const OFF = '#adb5bd';
  const head = (ctx, pts, k, color) => {
    if (k <= 0 || k >= 1) return;
    const [x, y] = C.pathAt(pts, k).slice(-1)[0];
    ctx.beginPath(); ctx.arc(x, y, 5, 0, Math.PI * 2); ctx.fillStyle = color; ctx.fill();
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5; ctx.stroke();
  };
  const fade = (ctx, a, fn) => { if (a <= 0) return; ctx.save(); ctx.globalAlpha = a; fn(); ctx.restore(); };
  const grey = (ctx, P, skip = []) => Object.entries(P).forEach(([n, ps]) => !skip.includes(+n) && ps.forEach((p) => C.arrow(ctx, p, 1, LINK)));
  altFig('memory-request-limit', (ctx, M, P, k) => {
    const by = M.CT.y + M.CT.h + 12, bh = M.KB.y - 18 - by, x8 = P[8][0][0][0], p8 = [[x8, M.KB.y], [x8, by + bh]], g = mv(k, 0.15, 0.65);
    grey(ctx, P, [8]);
    C.group(ctx, 0, by, M.CT.w, bh, M.small ? 'batch' : 'batch 파드');
    (M.small ? ['request', '없음'] : ['request 없음']).forEach((s, i) => T(ctx, s, 10, by + 34 + i * 14, { color: U.text }));
    C.arrow(ctx, p8, 1, LINK);
    C.arrow(ctx, p8, g, RED, { width: 1.8 });
    head(ctx, p8, g, RED);
    drawTopo(ctx, M, { lit: ['NJ'] });
    tag(ctx, 'adj -997', cx(M.CT), M.CT.y + 92, MUTE);
    num(ctx, [x8 + 14, (M.KB.y + by + bh) / 2], 8, g > 0 ? U.red : OFF);
  });
  altFig('memory-heap-ceiling', (ctx, M, P, k) => {
    const g = mv(k, 0.1, 0.5), end = mv(k, 0.55, 0.7);
    grey(ctx, P);
    C.arrow(ctx, P[2][0], g, U.blue, { width: 1.8 });
    head(ctx, P[2][0], g, U.blue);
    drawTopo(ctx, M, { sub: { NJ: M.small ? '힙 1.5G' : '힙 상한 1.5G' }, lit: ['NJ'] });
    fade(ctx, end, () => tag(ctx, M.small ? '134 종료' : 'FATAL ERROR, 134', cx(M.CT), M.CT.y + 92, BAD));
    num(ctx, [M.NJ.x + M.NJ.w - 2, M.NJ.y - 2], 1, end > 0 ? U.red : OFF);
  });
  altFig('memory-resize-restart', (ctx, M, P, k) => {
    const x = M.mx - 6, x8 = P[8][0][0][0], g1 = mv(k, 0.1, 0.45), g2 = mv(k, 0.5, 0.75), set = g1 >= 1, up = g2 >= 1;
    const p1 = [[M.KB.x + M.KB.w, cy(M.KB) - 8], [x, cy(M.KB) - 8], [x, cy(M.CG)], [M.CG.x, cy(M.CG)]];
    grey(ctx, P);
    C.arrow(ctx, p1, 1, LINK);
    C.arrow(ctx, p1, g1, ORANGE[2], { width: 1.8 });
    C.arrow(ctx, P[8][0], g2, ORANGE[2], { width: 1.8 });
    head(ctx, p1, g1, DORANGE);
    head(ctx, P[8][0], g2, DORANGE);
    const sub = {};
    if (set) sub.CG = M.small ? 'max 4Gi' : 'memory.max 4Gi';
    if (up) sub.NJ = '힙 2GiB';
    drawTopo(ctx, M, { sub, lit: [set && 'CG', up && 'NJ'] });
    fade(ctx, mv(k, 0.75, 0.85), () => tag(ctx, '재시작', x8, 157, ORANGE));
  }, (k) => (k >= 0.45 ? '4Gi' : '2Gi'));
})();
