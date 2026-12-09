// Versions v2..v4 of the memory post figures (v1 is memory.js). v2 the real thing (terminal, memory.stat, dmesg),
// v3 flow (sequence or node graph), v4 one metric. hwa.defaults picks the version each figure shows in the post.
(() => {
  const U = hwa.ui, C = hwa.cv;
  const clip = (t, a, b) => Math.max(0, Math.min(1, (t - a) / (b - a)));
  const ease = (t, a, b) => hwa.smooth((t - a) / (b - a));
  const lerp = (a, b, k) => a + (b - a) * k;
  const K = (time, sec) => hwa.loop(time, sec, 2.5).k;
  const vary = (id, n, o) => hwa.variant(id, n, o);
  // Terminal versions play 1.3 times faster than the shared pace.
  const fast = (id, n, o) => vary(id, n, { ...o, still: o.still / 1.3, frame: (ctx, w, h, t, say) => o.frame(ctx, w, h, t * 1.3, say) });
  const RED = U.tones.bad[1], INK = '#495057', DBLUE = '#1864ab', DORANGE = '#d9480f', DPUR = '#5f3dc4', CACHE = '#c4b5fd';
  const SOFT = { [U.blue]: '#e7f5ff', [DBLUE]: '#e7f5ff', [U.purple]: '#f3f0ff', [DPUR]: '#f3f0ff', [INK]: '#f1f3f5', [U.orange]: '#fff4e6', [DORANGE]: '#fff4e6', [RED]: '#fff5f5' };
  const MONO = (size = 11, weight = 500) => `${weight} ${size}px "JetBrains Mono", ui-monospace, Menlo, monospace`;
  const mtext = (ctx, s, x, y, col, { size = 11, weight = 500, align = 'left' } = {}) => {
    ctx.font = MONO(size, weight); ctx.fillStyle = col; ctx.textAlign = align; ctx.textBaseline = 'middle'; ctx.fillText(s, x, y);
  };
  const dots = (p) => '.'.repeat(1 + (Math.floor(p * 3) % 3));

  // v2 parts: a light terminal window and its lines.
  const term = (ctx, x, y, w, h, title) => {
    C.box(ctx, x, y, w, h, { r: 8 });
    ctx.fillStyle = U.plot; ctx.fillRect(x + 1, y + 1, w - 2, 22);
    C.line(ctx, [[x, y + 23.5], [x + w, y + 23.5]], U.grid, 1);
    [0, 1, 2].forEach((i) => { ctx.beginPath(); ctx.arc(x + 13 + i * 11, y + 12, 3.2, 0, Math.PI * 2); ctx.fillStyle = '#ced4da'; ctx.fill(); });
    if (title) C.text(ctx, title, x + w / 2, y + 12.5, { size: 11, weight: 600, color: U.muted, align: 'center', base: 'middle' });
  };
  // rows: { at, text, col, run?, end?, hi?, right?, rcol? } with at on a 0..10 scale. A run row shows run... until end.
  const logRows = (ctx, x, y, w, p, rows, lh = 20) => {
    let i = 0;
    rows.forEach((r) => {
      if (p < r.at) return;
      const yy = y + i * lh + lh / 2;
      i++;
      ctx.globalAlpha = clip(p, r.at, r.at + 0.25);
      const running = r.end !== undefined && p < r.end;
      if (r.hi && !running) { ctx.fillStyle = SOFT[r.hi]; ctx.fillRect(x - 6, yy - lh / 2 + 1, w + 12, lh - 2); }
      mtext(ctx, running ? r.run + dots(p) : r.text, x, yy, running ? U.muted : r.col || INK, { weight: running || r.light ? 500 : 700 });
      if (r.right && !running) C.text(ctx, r.right, x + w, yy + 0.5, { size: 11, weight: 700, color: r.rcol || U.muted, align: 'right', base: 'middle' });
      ctx.globalAlpha = 1;
    });
  };
  const termV = (id, sec, title, rows, extra) => fast(id, 2, {
    height: 34 + rows.length * 20 + (extra ? extra.h : 0), still: sec,
    frame: (ctx, w, h, time) => {
      const p = K(time, sec) * 10;
      term(ctx, 0, 0, w, h - 2, title);
      logRows(ctx, 14, 28, w - 28, p, rows);
      if (extra) extra.draw(ctx, w, p, 28 + rows.length * 20);
    },
  });
  const cmd = (at, text, o = {}) => ({ at, text, col: U.blue, ...o });
  const out = (at, text, o = {}) => ({ at, text, col: INK, light: true, ...o });

  // v3 parts: sequence columns, messages, and chips on a lifeline.
  const seqCols = (ctx, w, names, bottom) => {
    const n = names.length, X = (c) => (w / n) * (c + 0.5), bw = Math.min(w / n - 8, 130);
    names.forEach((s, c) => {
      C.line(ctx, [[X(c), 30], [X(c), bottom]], '#dee2e6', 1);
      C.card(ctx, { x: X(c) - bw / 2, y: 2, w: bw, h: 28, t: s, size: 11 });
    });
    return X;
  };
  const pad = (ctx, s, x, y, col) => {
    ctx.font = U.font(11, 700);
    const tw = ctx.measureText(s).width;
    ctx.fillStyle = '#fff'; ctx.fillRect(x - tw / 2 - 3, y - 8, tw + 6, 15);
    C.text(ctx, s, x, y, { size: 11, weight: 700, color: col, align: 'center', base: 'middle' });
  };
  const chip = (ctx, s, x, y, col) => {
    ctx.font = U.font(11, 700);
    const cw = ctx.measureText(s).width + 14, W = ctx.canvas.clientWidth;
    x = Math.max(cw / 2 + 1, Math.min(W - cw / 2 - 1, x));
    ctx.beginPath(); ctx.roundRect(x - cw / 2, y - 10, cw, 20, 6);
    ctx.fillStyle = col === RED ? SOFT[RED] : '#fff'; ctx.fill();
    ctx.strokeStyle = col; ctx.lineWidth = col === RED ? 1.6 : 1; ctx.stroke();
    C.text(ctx, s, x, y + 0.5, { size: 11, weight: 700, color: col, align: 'center', base: 'middle' });
  };
  // rows: [from, to, text, color, dashed]; from === to puts a chip on that lifeline. Rows appear one by one.
  const seqV = (id, sec, cols, rows, dy = 30) => vary(id, 3, {
    height: 48 + rows.length * dy, still: sec,
    frame: (ctx, w, h, time) => {
      const shown = K(time, sec) * (rows.length + 0.3), X = seqCols(ctx, w, cols, h - 2);
      rows.forEach(([a, b, s, col = U.blue, dash], i) => {
        const g = clip(shown, i, i + 0.7), y = 46 + (i + 0.6) * dy;
        if (g <= 0) return;
        if (a === b) { ctx.globalAlpha = g; chip(ctx, s, X(a), y - 3, col); ctx.globalAlpha = 1; return; }
        const dir = b > a ? 1 : -1, x0 = X(a) + 6 * dir, x1 = X(b) - 6 * dir;
        C.arrow(ctx, [[x0, y], [x1, y]], g, col, { width: 1.6, dash: dash ? [4, 3] : null });
        if (g > 0.4) { ctx.globalAlpha = clip(g, 0.4, 0.9); pad(ctx, s, (x0 + x1) / 2, y - 9, col); ctx.globalAlpha = 1; }
      });
    },
  });
  // Flow node: white card with a name and an optional value line, outlined in col when lit.
  const node = (ctx, x, y, w, h, t, s, col, k = 1) => {
    ctx.globalAlpha = Math.max(0.35, k);
    C.box(ctx, x, y, w, h, { fill: col === RED ? SOFT[RED] : '#fff', stroke: col && k >= 1 ? col : U.grid });
    if (col === RED && k >= 1) { ctx.beginPath(); ctx.roundRect(x + 1, y + 1, w - 2, h - 2, 8); ctx.strokeStyle = RED; ctx.lineWidth = 1.6; ctx.stroke(); }
    C.text(ctx, t, x + w / 2, s ? y + h / 2 - 8 : y + h / 2 + 0.5, { size: 11, weight: 700, color: INK, align: 'center', base: 'middle' });
    if (s) C.text(ctx, s, x + w / 2, y + h / 2 + 9, { size: 11, weight: 700, color: col || U.muted, align: 'center', base: 'middle' });
    ctx.globalAlpha = 1;
  };

  // v4 parts: big number, semicircle gauge, labelled bar.
  const big = (ctx, label, value, x, y, col, align = 'left') => {
    C.text(ctx, label, x, y, { size: 12, weight: 600, color: U.muted, base: 'middle', align });
    C.text(ctx, value, x, y + 34, { size: 36, weight: 700, color: col, base: 'middle', align });
  };
  const gauge = (ctx, cx, cy, r, f, col, value, label) => {
    ctx.lineCap = 'butt';
    ctx.beginPath(); ctx.arc(cx, cy, r, Math.PI, Math.PI * 2); ctx.strokeStyle = U.cell; ctx.lineWidth = 16; ctx.stroke();
    if (f > 0) { ctx.beginPath(); ctx.arc(cx, cy, r, Math.PI, Math.PI + Math.PI * Math.min(1, f)); ctx.strokeStyle = col; ctx.stroke(); }
    C.text(ctx, value, cx, cy - 16, { size: 28, weight: 700, color: col, align: 'center', base: 'middle' });
    if (label) C.text(ctx, label, cx, cy + 14, { size: 12, weight: 600, color: U.muted, align: 'center', base: 'middle' });
  };
  const hbar = (ctx, x, y, w, f, col, label, value, vcol = col) => {
    C.text(ctx, label, x, y - 8, { size: 11, weight: 600, color: INK });
    C.text(ctx, value, x + w, y - 8, { size: 12, weight: 700, color: vcol, align: 'right' });
    ctx.beginPath(); ctx.roundRect(x, y, w, 14, 3); ctx.fillStyle = U.cell; ctx.fill();
    if (f > 0) { ctx.beginPath(); ctx.roundRect(x, y, w * Math.min(1, f), 14, 3); ctx.fillStyle = col; ctx.fill(); }
    if (col === RED && f > 0) { ctx.fillStyle = C.hatch(ctx, '#ffc9c9'); ctx.fillRect(x, y, w * Math.min(1, f), 14); }
  };
  const g1 = (v) => `${v.toFixed(1)}G`;

  // ---------- two ceilings: heap limit 1.5G and container limit 2Gi ----------
  // mode 0: a leak hits the heap limit (V8 ends, 134). mode 1: buffers push rss to the limit (SIGKILL, 137).
  const heapAt = (mode, k) => (mode ? 0.55 + 0.1 * Math.sin(k * 9) : 0.42 + 1.08 * k);
  const rssAt = (mode, k) => (mode ? heapAt(1, k) + 0.25 + (2 - 0.8) * k : heapAt(0, k) + 0.35);
  const oomV = (id, mode, env) => {
    const S = [0.1, 0.4, 0.7, 1], pre = env ? [out(0, 'NODE_OPTIONS=--max-old-space-size=1536')] : [];
    const rows = [...pre, cmd(0.2, '$ node app.js'),
      ...S.map((k, i) => out(1 + i * 1.4, `heapUsed ${g1(heapAt(mode, k))}  rss ${g1(rssAt(mode, k))}`,
        i === 3 ? { col: RED, light: false } : {})),
      ...(mode
        ? [out(6.8, '(앱 로그 없음)', { col: U.muted }), cmd(7.4, '$ kubectl describe pod api'), out(8.1, 'Reason:     OOMKilled', { col: RED, hi: RED, light: false }), out(8.6, 'Exit Code:  137', { col: RED, light: false })]
        : [out(7, 'FATAL ERROR: Reached heap limit', { col: RED, hi: RED, light: false }), out(8, 'exit 134', { col: RED, light: false, right: 'Error', rcol: RED })]),
    ];
    termV(id, 6, 'node app', rows);
    seqV(id, 6, ['앱 코드', mode ? 'V8 힙' : 'V8 힙 1.5G', mode ? '커널 2Gi' : '커널'], mode
      ? [[1, 1, 'heap 0.6G', INK], [0, 2, 'Buffer 할당'], [2, 2, 'rss 1.3G', INK], [0, 2, 'Buffer 할당'], [2, 2, 'rss 2.0G', RED], [2, 0, 'SIGKILL', RED], [0, 0, 'exit 137', RED]]
      : [[0, 1, '캐시 추가'], [1, 1, 'heap 1.0G', INK], [0, 1, '캐시 추가'], [1, 1, 'heap 1.5G', RED], [1, 0, 'FATAL ERROR', RED], [2, 2, 'rss 1.9G', INK], [0, 0, 'exit 134', RED]]);
    vary(id, 4, {
      height: 170, still: 6,
      frame: (ctx, w, h, time) => {
        const k = K(time, 6), m = ease(k, 0, 0.85), done = k > 0.9, hp = heapAt(mode, m), rs = rssAt(mode, m);
        big(ctx, '종료 코드', done ? (mode ? 'exit 137' : 'exit 134') : '-', 0, 12, done ? RED : U.muted);
        if (done) C.text(ctx, mode ? 'SIGKILL, 로그 없음' : 'FATAL ERROR', w, 46, { size: 12, weight: 700, color: RED, align: 'right', base: 'middle' });
        const hitH = !mode && done, hitR = mode && done;
        hbar(ctx, 0, 100, w, hp / 1.5, hitH ? RED : U.blue, 'heapUsed / 힙 상한 1.5G', g1(hp), hitH ? RED : INK);
        hbar(ctx, 0, 146, w, rs / 2, hitR ? RED : U.purple, 'rss / limit 2Gi', g1(rs), hitR ? RED : INK);
      },
    });
  };
  oomV('memory-node-oom', 0);
  oomV('memory-node-oom-buffer', 1);

  // ---------- overcommit: four malloc 6GB on a 16GB server ----------
  termV('memory-overcommit', 5, 'bash', [
    ...[0, 1, 2, 3].map((i) => out(0.3 + i * 1.3, `malloc(6GB) = 0x7f${3 + i}a000000`, { right: '성공', rcol: DBLUE })),
    cmd(5.8, '$ cat /proc/meminfo'),
    out(6.6, 'MemTotal:       16303428 kB', { light: false }),
    out(7.4, 'Committed_AS:   23986532 kB', { col: RED, hi: RED, light: false, right: '+8GB', rcol: RED }),
  ]);
  seqV('memory-overcommit', 6, ['프로세스', '커널', 'RAM 16GB'], [
    ...[6, 12, 18, 24].flatMap((s) => [[0, 1, 'malloc 6GB'], [1, 0, `성공, 합 ${s}GB`, s > 16 ? RED : DBLUE, true]]),
    [2, 2, '칸 0개', INK], [1, 1, '24GB > 16GB', RED],
  ], 27);
  vary('memory-overcommit', 4, {
    height: 132, still: 5,
    frame: (ctx, w, h, time) => {
      const k = K(time, 5), n = Math.min(4, Math.floor(k * 4.4)), sum = 6 * n, X = (v) => (v / 25) * w, y = 78;
      big(ctx, 'Committed_AS', `${sum}GB`, 0, 12, sum > 16 ? RED : DBLUE);
      C.text(ctx, '/ MemTotal 16GB', w, 46, { size: 12, weight: 700, color: INK, align: 'right', base: 'middle' });
      ctx.beginPath(); ctx.roundRect(0, y, w, 18, 3); ctx.fillStyle = U.cell; ctx.fill();
      ctx.fillStyle = U.blue; ctx.fillRect(0, y, X(Math.min(sum, 16)), 18);
      if (sum > 16) { ctx.fillStyle = '#fff5f5'; ctx.fillRect(X(16), y, X(sum - 16), 18); ctx.fillStyle = C.hatch(ctx, '#ffa8a8'); ctx.fillRect(X(16), y, X(sum - 16), 18); }
      for (let i = 1; i < n; i++) { ctx.fillStyle = '#fff'; ctx.fillRect(X(6 * i) - 1, y, 2, 18); }
      C.dashed(ctx, X(16), y - 6, X(16), y + 24, RED);
      C.text(ctx, '16GB', X(16), y + 38, { size: 11, weight: 700, color: RED, align: 'center' });
      if (sum > 16) C.text(ctx, '+8GB', X(20), y + 38, { size: 12, weight: 700, color: RED, align: 'center' });
    },
  });

  // ---------- page fault: malloc reserves 8 pages, the first write to each page attaches a frame ----------
  const pagesV = (id, done) => {
    const FR = [12, 2, 7];
    termV(id, done ? 6 : 3, 'bash', done ? [
      out(0.2, 'p = malloc(32KB)', { right: '0x7f10000' }),
      ...FR.map((f, j) => out(1.2 + j * 1.6, `p[0x${j}000] = 1`, { right: `page fault → 프레임 ${f}`, rcol: DORANGE })),
      cmd(6.2, '$ ps -o vsz,rss -p 4121'),
      out(7, '  VSZ   RSS'),
      out(7.6, '   32    12', { light: false, hi: U.blue }),
    ] : [
      out(0.5, 'p = malloc(32KB)', { right: '0x7f10000' }),
      cmd(3, '$ ps -o vsz,rss -p 4121'),
      out(5, '  VSZ   RSS'),
      out(6.5, '   32     0', { light: false }),
    ]);
    seqV(id, done ? 7 : 3, ['프로세스', '커널', '물리 메모리'], done
      ? FR.flatMap((f, j) => [[0, 1, `page fault ${j + 1}`, DORANGE], [1, 2, `프레임 ${f}`], [1, 0, '재개', INK, true]]).concat([[0, 0, 'RSS 12KB', DBLUE]])
      : [[0, 1, 'malloc 32KB'], [1, 1, '페이지 8개 예약', INK], [1, 0, '0x7f10000', DBLUE, true], [2, 2, '칸 0개', INK]]);
    vary(id, 4, {
      height: 140, still: done ? 6 : 2,
      frame: (ctx, w, h, time) => {
        const k = K(time, done ? 6 : 2), n = done ? Math.min(3, Math.floor(k * 3.4)) : 0;
        big(ctx, 'RSS', `${n * 4}KB`, 0, 12, n ? DBLUE : INK);
        big(ctx, 'VSZ', '32KB', w, 12, INK, 'right');
        const cw = Math.min(40, (w - 7 * 6) / 8);
        for (let i = 0; i < 8; i++) {
          const x = i * (cw + 6), on = i < n;
          C.box(ctx, x, 92, cw, cw * 0.8, { fill: on ? U.blue : '#fff', stroke: on ? U.blue : '#adb5bd', dash: on ? null : [3, 2], r: 4 });
          if (on) C.text(ctx, `${FR[i]}`, x + cw / 2, 92 + cw * 0.4 + 0.5, { size: 11, weight: 700, color: '#fff', align: 'center', base: 'middle' });
        }
        C.text(ctx, '페이지 8개', 0, 82, { size: 11, color: U.muted });
      },
    });
  };
  pagesV('memory-pages-fault', true);

  // ---------- page cache: reading files fills free cells with cache; the app's 4GB request takes it back ----------
  const cacheAt = (give, k) => {
    const app = give ? 4 + 4 * ease(k, 0.15, 0.7) : 4, cache = give ? 11 - (app - 4) : 11 * ease(k, 0.08, 0.75), free = 16 - app - cache;
    return { app, cache, free, avail: free + cache };
  };
  const GB = (v) => `${Math.round(v)}Gi`;
  const freeTable = (give) => ({
    h: 46,
    draw: (ctx, w, p, y) => {
      if (p < 1) return;
      // Narrow screens drop the Mem: label and the total column so buff/cache keeps its own room.
      const m = cacheAt(give, p / 10), x0 = 14, small = w < 480, lx = small ? 0 : 34;
      const all = [['total', '16Gi'], ['used', GB(m.app)], ['free', GB(m.free)], ['buff/cache', GB(m.cache)], ['available', GB(m.avail)]], cols = small ? all.slice(1) : all;
      const R = (i) => x0 + lx + ((w - 28 - lx) / cols.length) * (i + 1);
      if (!small) mtext(ctx, 'Mem:', x0, y + 30, INK, { weight: 700 });
      cols.forEach(([s, v], i) => {
        mtext(ctx, s, R(i), y + 10, U.muted, { size: 11, align: 'right' });
        const hot = give ? s === 'used' || s === 'buff/cache' : s === 'free' || s === 'buff/cache';
        mtext(ctx, v, R(i), y + 30, hot ? (s === 'buff/cache' ? DPUR : DBLUE) : INK, { weight: 700, align: 'right' });
      });
    },
  });
  termV('memory-page-cache', 5, 'bash', [cmd(0.2, '$ cat app-*.log > /dev/null', { end: 8, run: '$ cat app-*.log > /dev/null ' }), cmd(0.8, '$ watch free -h')], freeTable(false));
  termV('memory-page-cache-give', 5, 'bash', [cmd(0.2, '$ node app.js', { right: '+4GB', rcol: DBLUE }), cmd(0.8, '$ watch free -h')], freeTable(true));
  seqV('memory-page-cache', 6, ['앱', '커널', '디스크'], [
    [0, 1, 'read a.log'], [1, 2, '읽기', INK], [2, 1, '파일 내용', INK, true], [1, 1, '페이지 캐시 +1', DPUR], [1, 0, '데이터', U.blue, true],
    [0, 1, 'read a.log'], [1, 0, '캐시에서', DPUR, true], [1, 1, 'buff/cache 11Gi', DPUR],
  ]);
  seqV('memory-page-cache-give', 5, ['앱', '커널', '페이지 캐시'], [
    [2, 2, '11Gi', DPUR], [0, 1, '4GB 요청'], [1, 2, '4GB 버림', DORANGE], [2, 1, '빈 칸 4GB', INK, true], [1, 0, '4GB', U.blue, true], [2, 2, '7Gi', DPUR], [0, 0, 'used 8Gi', DBLUE],
  ]);
  [['memory-page-cache', false], ['memory-page-cache-give', true]].forEach(([id, give]) => vary(id, 4, {
    height: (w) => 100 + 2 * Math.min(20, (w - 7 * 4) / 8) + 4,
    still: 5,
    frame: (ctx, w, h, time) => {
      const m = cacheAt(give, K(time, 5));
      if (give) { big(ctx, 'used', GB(m.app), 0, 12, DBLUE); big(ctx, 'buff/cache', GB(m.cache), w, 12, DPUR, 'right'); } else { big(ctx, 'free', GB(m.free), 0, 12, INK); big(ctx, 'available', GB(m.avail), w, 12, DBLUE, 'right'); }
      const ch = Math.min(20, (w - 7 * 4) / 8);
      const cs = (w - 7 * 4) / 8;
      for (let q = 0; q < 16; q++) {
        const x = (q % 8) * (cs + 4), y = 84 + Math.floor(q / 8) * (ch + 4);
        ctx.beginPath(); ctx.roundRect(x, y, cs, ch, 3); ctx.fillStyle = q < Math.round(m.app) ? U.blue : q < Math.round(m.app + m.cache) ? CACHE : U.cell; ctx.fill();
      }
    },
  }));

  // ---------- cgroup usage read three ways, in one figure ----------
  const SEG = [['anon', 1.1], ['active_file', 0.4], ['inactive_file', 0.4]];
  const WSM = [['usage', 3, '1.9Gi', '95%', DORANGE], ['working set', 2, '1.5Gi', '75%', DBLUE], ['rss', 1, '1.1Gi', '55%', RED]];
  termV('memory-working-set', 6, 'memory.stat', [
    cmd(0.2, '$ cat memory.stat'),
    ...SEG.map(([s, v], j) => out(1.2 + j * 1.0, `${s.padEnd(15)}${v}Gi`, { light: false })),
    ...WSM.map(([s, , sum, pct, col], i) => out(4.6 + i * 1.2, `${s.padEnd(13)}= ${sum}`, { col, light: false, right: pct, rcol: col })),
  ]);
  vary('memory-working-set', 3, {
    height: 156, still: 5,
    frame: (ctx, w, h, time) => {
      const k = K(time, 5), small = w < 480, lw = small ? 100 : 150, rw = small ? 104 : 170, rx = w - rw;
      SEG.forEach(([s, v], j) => {
        const y = j * 52;
        C.box(ctx, 0, y, lw, 44, { fill: '#fff', stroke: U.grid });
        C.text(ctx, s, lw / 2, y + 15, { size: 11, weight: 700, color: INK, align: 'center', base: 'middle' });
        C.text(ctx, `${v}Gi`, lw / 2, y + 31, { size: 11, weight: 700, color: DBLUE, align: 'center', base: 'middle' });
      });
      WSM.forEach(([s, n, sum, pct, col], i) => {
        const g = ease(k, 0.1 + i * 0.25, 0.3 + i * 0.25), y = i * 52;
        for (let j = 0; j < n; j++) C.arrow(ctx, [[lw + 2, j * 52 + 16 + i * 6], [rx - 3, y + 22]], g, col, { width: 1.4 });
        node(ctx, rx, y, rw, 44, s, g >= 1 ? `${sum}  ${pct}` : '', col, g >= 1 ? 1 : 0.35);
      });
    },
  });
  vary('memory-working-set', 4, {
    height: 152, still: 4,
    frame: (ctx, w, h, time) => {
      const k = K(time, 4);
      WSM.forEach(([s, , sum, pct, col], i) => {
        const f = ease(k, i * 0.2, i * 0.2 + 0.4) * parseInt(pct, 10) / 100;
        hbar(ctx, 0, 24 + i * 50, w, f, col, `${s} / limit 2Gi`, `${sum}  ${pct}`);
      });
    },
  });

  // ---------- reclaim in a limit 2Gi container: cache goes first, latency rises when it is nearly gone, then OOM ----------
  const T_OOM = 10.4;
  const anon = (t) => 0.6 + 0.135 * t, cache = (t) => (t < T_OOM ? Math.max(0, Math.min(0.6, 2 - anon(t))) : 0);
  const lat = (t) => 40 + 400 * Math.max(0, Math.min(1, (0.3 - cache(t)) / 0.3)) ** 2;
  const RSEQ = [
    [0, 1, 'anon 할당'], [1, 0, '여유', INK, true], [2, 2, '캐시 0.6Gi', DPUR], [0, 0, '40ms', INK],
    [0, 1, 'anon 할당'], [1, 0, 'limit 2Gi', DORANGE, true], [0, 2, '직접 회수', DORANGE], [2, 0, '캐시 비움', DPUR, true], [2, 2, '캐시 0.3Gi', DPUR], [0, 0, '40ms', INK],
    [0, 2, '직접 회수', DORANGE], [2, 2, '캐시 0Gi', RED], [0, 0, '440ms', RED], [1, 0, 'SIGKILL', RED],
  ];
  const reclaimV = (id, end, mins, nseq) => {
    const p2 = (v) => v.toFixed(2);
    termV(id, 6, 'memory.stat', [
      out(0, '시각   anon  cache  응답', { col: U.muted }),
      ...mins.map((t, i) => {
        const at = 0.4 + (i / mins.length) * 8.6;
        if (t >= T_OOM) return out(at, `${Math.floor(t)}분   OOMKilled`, { col: RED, hi: RED, light: false, right: 'exit 137', rcol: RED });
        const l = Math.round(lat(t)), full = anon(t) + cache(t) >= 1.99;
        return out(at, `${String(t).padStart(2, '0')}분   ${p2(anon(t))}  ${p2(cache(t))}   ${l}ms`, { light: false, col: l > 100 ? DORANGE : INK, hi: l > 100 ? DORANGE : null, right: full ? 'limit 2Gi' : '', rcol: DORANGE });
      }),
    ]);
    seqV(id, nseq * 0.6, ['앱', 'cgroup 2Gi', '페이지 캐시'], RSEQ.slice(0, nseq), 28);
    vary(id, 4, {
      height: 150, still: 6,
      frame: (ctx, w, h, time) => {
        const now = end * K(time, 6), oom = now >= T_OOM, l = Math.round(lat(now)), c = cache(now);
        big(ctx, '응답 시간', `${l}ms`, 0, 12, oom || l > 300 ? RED : l > 100 ? DORANGE : INK);
        if (oom) chip(ctx, 'OOMKilled', w - 44, 46, RED);
        else C.text(ctx, `${Math.floor(now)}분`, w, 46, { size: 12, weight: 700, color: U.muted, align: 'right', base: 'middle' });
        hbar(ctx, 0, 116, w, c / 0.6, c < 0.05 ? RED : CACHE, '남은 페이지 캐시', `${c.toFixed(2)}Gi`, c < 0.05 ? RED : DPUR);
      },
    });
  };
  reclaimV('memory-reclaim-oom', 11.5, [0, 2, 4, 6, 8, 9, 10, 10.4], 14);

  // ---------- OOM killer: node OOM scores every process, cgroup OOM only the pod at its limit ----------
  termV('memory-oom-killer', 5, 'dmesg', [
    out(0, 'pid   name   rss   adj    score', { col: U.muted }),
    out(1, '812   sshd   0.1G  -1000  제외'),
    out(2, '2051  mysql  5.0G  0      313'),
    out(3, '4121  app    9.5G  0      594', { light: false }),
    out(5, 'Out of memory: Killed process 4121 (app)', { col: RED, hi: RED, light: false }),
  ]);
  seqV('memory-oom-killer', 5, ['커널', 'sshd', 'mysql', 'app'], [
    [0, 1, '점수', INK], [1, 0, '제외', U.muted, true], [0, 2, '점수', INK], [2, 0, '313', INK, true], [0, 3, '점수', INK], [3, 0, '594', RED, true], [0, 3, 'SIGKILL', RED],
  ]);
  vary('memory-oom-killer', 4, {
    height: 150, still: 4,
    frame: (ctx, w, h, time) => {
      const k = K(time, 4), f = ease(k, 0.05, 0.6) * 0.594, done = k > 0.75, r = Math.min(80, w * 0.24);
      gauge(ctx, r + 8, 120, r, f, done ? RED : '#64748b', `${Math.round(f * 1000)}`, 'app 점수 / 1000');
      big(ctx, '노드 OOM', done ? 'SIGKILL' : '-', w, 50, done ? RED : U.muted, 'right');
    },
  });
  termV('memory-oom-killer-cgroup', 5, 'bash', [
    cmd(0, '$ dmesg'),
    out(0.8, 'memory: usage 2097152kB, limit 2097152kB', { col: DORANGE, light: false }),
    out(1.8, 'Memory cgroup out of memory:', { col: RED, light: false }),
    out(2.4, 'Killed process 311 (node)', { col: RED, hi: RED, light: false }),
    cmd(4, '$ kubectl get pod'),
    out(4.8, 'api     OOMKilled', { col: RED, light: false }),
    out(5.4, 'batch   Running'),
    cmd(6.6, '$ free -g'),
    out(7.4, 'available  10G', { light: false }),
  ]);
  seqV('memory-oom-killer-cgroup', 4, ['api 파드', '커널', 'batch 파드'], [
    [0, 1, '할당'], [1, 1, '2Gi / 2Gi', RED], [1, 0, 'SIGKILL', RED], [2, 2, '후보 아님', INK], [1, 1, '노드 10GB 남음', INK],
  ]);
  vary('memory-oom-killer-cgroup', 4, {
    height: 150, still: 4,
    frame: (ctx, w, h, time) => {
      const k = K(time, 4), f = 0.5 + 0.5 * ease(k, 0.05, 0.7), done = k > 0.75, r = Math.min(80, w * 0.24);
      gauge(ctx, r + 8, 120, r, f, done ? RED : U.blue, `${(f * 2).toFixed(1)}Gi`, 'api memory.max 2Gi');
      big(ctx, '노드 남은 메모리', '10GB', w, 50, INK, 'right');
    },
  });

  // ---------- kubelet eviction: the pod furthest over its request goes first ----------
  const evictV = (id, g) => {
    const req = g ? '1.2Gi' : '256Mi', victim = g ? 'batch' : 'api';
    termV(id, 5, 'bash', [
      cmd(0, '$ kubectl top pod'),
      out(0.8, 'api     1.00Gi', { right: `request ${req}` }),
      out(1.4, 'batch   0.50Gi', { right: 'request 없음' }),
      out(2, 'db      1.45Gi', { right: 'request 1.5Gi' }),
      cmd(3.6, '$ kubectl get events'),
      out(4.4, 'threshold 100Mi, available 50Mi', { col: DORANGE, light: false }),
      out(5.2, `Evicted   pod/${victim}`, { col: RED, hi: RED, light: false }),
    ]);
    const over = g ? ['-0.20Gi', '+0.50Gi', '-0.05Gi'] : ['+0.75Gi', '+0.50Gi', '-0.05Gi'];
    seqV(id, 5, ['kubelet', 'API', 'batch', 'db'], [
      [0, 0, 'available 50Mi', RED],
      ...over.map((s, j) => [j + 1, 0, `${s}`, s[0] === '+' ? DORANGE : INK, true]),
      [0, g ? 2 : 1, '축출', RED], [g ? 2 : 1, g ? 2 : 1, 'Evicted', RED],
    ]);
    vary(id, 4, {
      height: 120, still: 5,
      frame: (ctx, w, h, time) => {
        const k = K(time, 5), av = lerp(1.23 * 1024, 50, ease(k, 0.05, 0.55)), out2 = k > 0.75;
        big(ctx, 'memory.available', av >= 1024 ? `${(av / 1024).toFixed(2)}Gi` : `${Math.round(av)}Mi`, 0, 12, av < 100 ? RED : INK);
        big(ctx, '축출', out2 ? (g ? 'batch' : 'API') : '-', w, 12, out2 ? RED : U.muted, 'right');
        if (out2) C.text(ctx, `request 초과 ${g ? '+0.50Gi' : '+0.75Gi'}`, w, 84, { size: 12, weight: 700, color: RED, align: 'right', base: 'middle' });
        C.text(ctx, '축출 기준 100Mi', 0, 84, { size: 11, weight: 600, color: U.muted, base: 'middle' });
      },
    });
  };
  evictV('memory-eviction', false);
  evictV('memory-eviction-guaranteed', true);

  // ---------- in-place resize: memory.max changes, the heap limit only after a restart ----------
  const resizeV = (id, restart) => {
    termV(id, 6, 'bash', [
      cmd(0.2, '$ kubectl patch pod api \\'),
      cmd(0.3, '    --subresource resize   # 4Gi'),
      out(1.2, 'pod/api patched'),
      ...(restart ? [cmd(2.2, '$ kubectl get pod api'), out(3, 'api   Running   RESTARTS 1', { col: DORANGE, light: false })] : []),
      cmd(restart ? 4.2 : 2.6, '$ cat memory.max'),
      out(restart ? 4.9 : 3.4, '4294967296', { light: false, right: '4Gi' }),
      cmd(restart ? 6.1 : 5, '> v8.getHeapStatistics().heap_size_limit'),
      out(restart ? 7 : 6.4, restart ? '2.0GiB' : '1.0GiB', { col: restart ? DBLUE : RED, hi: restart ? U.blue : RED, light: false }),
    ]);
    vary(id, 3, {
      height: 176, still: 5,
      frame: (ctx, w, h, time) => {
        const k = K(time, 5), gap = w < 480 ? 30 : 40, bw = (w - 2 * gap) / 3, X = (i) => i * (bw + gap), y1 = 0, y2 = 118, nh = 46;
        const a1 = ease(k, 0.05, 0.3), a2 = ease(k, 0.3, 0.55), a3 = ease(k, 0.55, 0.75), a4 = ease(k, 0.75, 0.9);
        node(ctx, X(0), y1, bw, nh, 'kubectl', 'resize 4Gi', INK);
        C.arrow(ctx, [[X(0) + bw + 2, y1 + nh / 2], [X(1) - 3, y1 + nh / 2]], a1, INK, { width: 1.6 });
        node(ctx, X(1), y1, bw, nh, 'kubelet', '', null, a1 >= 1 ? 1 : 0.35);
        C.arrow(ctx, [[X(1) + bw + 2, y1 + nh / 2], [X(2) - 3, y1 + nh / 2]], a2, DORANGE, { width: 1.6 });
        node(ctx, X(2), y1, bw, nh, 'memory.max', a2 >= 1 ? '4Gi' : '2Gi', a2 >= 1 ? DORANGE : INK);
        const nx = X(2), cxN = nx + bw / 2;
        if (restart) {
          C.arrow(ctx, [[X(1) + bw / 2, y1 + nh + 2], [X(1) + bw / 2, y2 + nh / 2], [nx - 3, y2 + nh / 2]], a3, DORANGE, { width: 1.6 });
          if (a3 > 0.5) pad(ctx, '재시작', X(1) + bw / 2, (y1 + nh + y2 + nh / 2) / 2, DORANGE);
          C.arrow(ctx, [[cxN, y1 + nh + 2], [cxN, y2 - 3]], a4, U.blue, { width: 1.6 });
          if (a4 > 0.5) pad(ctx, '읽기 4Gi', cxN, (y1 + nh + y2) / 2, U.blue);
          node(ctx, nx, y2, bw, nh, 'Node.js 힙', a4 >= 1 ? '2GiB' : '1GiB', a4 >= 1 ? DBLUE : INK);
        } else {
          C.arrow(ctx, [[cxN, y1 + nh + 2], [cxN, y2 - 3]], 1, '#ced4da', { width: 1.4, dash: [4, 3] });
          if (a3 > 0) pad(ctx, '다시 읽지 않음', cxN, (y1 + nh + y2) / 2, a3 >= 1 ? RED : U.muted);
          node(ctx, nx, y2, bw, nh, 'Node.js 힙', '1GiB', a4 > 0 ? RED : INK);
        }
      },
    });
    vary(id, 4, {
      height: 140, still: 5,
      frame: (ctx, w, h, time) => {
        const k = K(time, 5), up = k > 0.3, heap = restart && k > 0.75;
        big(ctx, 'limit', up ? '4Gi' : '2Gi', 0, 12, up ? DORANGE : INK);
        big(ctx, '힙 상한', heap ? '2GiB' : '1GiB', w, 12, heap ? DBLUE : k > 0.75 ? RED : INK, 'right');
        const X = (v) => (v / 4) * w;
        ctx.beginPath(); ctx.roundRect(0, 100, X(up ? 4 : 2), 16, 3); ctx.fillStyle = U.cell; ctx.fill();
        ctx.fillStyle = U.blue; ctx.fillRect(0, 100, X(heap ? 2 : 1), 16);
        C.dashed(ctx, X(up ? 4 : 2) - 1, 92, X(up ? 4 : 2) - 1, 122, DORANGE);
        C.text(ctx, '힙', 6, 108.5, { size: 11, weight: 700, color: '#fff', base: 'middle' });
        if (!restart && k > 0.75) C.text(ctx, '2Gi 쓰이지 않음', X(3), 136, { size: 12, weight: 700, color: RED, align: 'center' });
      },
    });
  };
  resizeV('memory-resize', false);

})();
