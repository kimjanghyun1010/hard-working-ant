// Versions v2..v4 of the Terraform post figures (v1 is terraform-iac.js). v2 real output (terminal, state file,
// console list), v3 flow (sequence or node graph), v4 one metric. hwa.defaults picks the version each figure shows.
(() => {
  const U = hwa.ui, C = hwa.cv;
  const clip = (t, a, b) => Math.max(0, Math.min(1, (t - a) / (b - a)));
  const lerp = (a, b, k) => a + (b - a) * k;
  const play = (time, T, sec, hold = 2.6) => Math.min((time % (sec + hold)) / sec, 1) * T;
  const vary = (id, n, o) => hwa.variant(`terraform-iac-${id}`, n, o);
  // Terminal versions play 1.3 times faster than the shared pace.
  const fast = (id, n, o) => vary(id, n, { ...o, still: o.still / 1.3, frame: (ctx, w, h, t, say) => o.frame(ctx, w, h, t * 1.3, say) });
  const RED = U.tones.bad[1], ORANGE = U.tones.warn[1], BLUE = U.tones.info[1], INK = '#495057', PUR = U.purple;
  const SOFT = { [U.blue]: '#e7f5ff', [BLUE]: '#e7f5ff', [PUR]: '#f3f0ff', [INK]: '#f1f3f5', [U.orange]: '#fff4e6', [ORANGE]: '#fff4e6', [RED]: '#fff5f5' };
  const MONO = (size = 12, weight = 500) => `${weight} ${size}px "JetBrains Mono", ui-monospace, Menlo, monospace`;
  const mtext = (ctx, s, x, y, col, { size = 12, weight = 500, align = 'left' } = {}) => {
    ctx.font = MONO(size, weight); ctx.fillStyle = col; ctx.textAlign = align; ctx.textBaseline = 'middle'; ctx.fillText(s, x, y);
  };
  const dots = (p) => '.'.repeat(1 + (Math.floor(p * 3) % 3));
  const val = (v, p) => (Array.isArray(v) ? v.filter(([a]) => p >= a).pop()?.[1] : v);
  const tw = (ctx, s, size, weight = 700) => { ctx.font = U.font(size, weight); return ctx.measureText(s).width; };
  const backed = (ctx, s, x, y, { size = 11, color = INK, align = 'center' } = {}) => {
    const ww = tw(ctx, s, size), x0 = align === 'center' ? x - ww / 2 : align === 'right' ? x - ww : x;
    ctx.fillStyle = '#fff'; ctx.fillRect(x0 - 3, y - size / 2 - 3, ww + 6, size + 6);
    C.text(ctx, s, x, y, { size, weight: 700, color, align, base: 'middle' });
  };
  const cross = (ctx, x, y, r = 7) => { C.line(ctx, [[x - r, y - r], [x + r, y + r]], RED, 2.2); C.line(ctx, [[x - r, y + r], [x + r, y - r]], RED, 2.2); };

  // ---------- v2: terminal or file window with lines that appear over time ----------
  const term = (ctx, x, y, w, h, title) => {
    C.box(ctx, x, y, w, h, { r: 8 });
    ctx.fillStyle = U.plot; ctx.fillRect(x + 1, y + 1, w - 2, 22);
    C.line(ctx, [[x, y + 23.5], [x + w, y + 23.5]], U.grid, 1);
    [0, 1, 2].forEach((i) => { ctx.beginPath(); ctx.arc(x + 13 + i * 11, y + 12, 3.2, 0, Math.PI * 2); ctx.fillStyle = '#ced4da'; ctx.fill(); });
    if (title) C.text(ctx, title, x + w / 2, y + 12.5, { size: 11, weight: 600, color: U.muted, align: 'center', base: 'middle' });
  };
  // rows: { at, text, col, run?, end?, wait?, hi?, right?, rcol?, nodots? }. A run row shows run until end, then text.
  const logRows = (ctx, x, y, w, p, rows, lh, size) => {
    let i = 0;
    rows.forEach((r) => {
      if (p < r.at) return;
      const yy = y + i * lh + lh / 2;
      i++;
      ctx.globalAlpha = clip(p, r.at, r.at + 0.25);
      if (r.hi && (r.end === undefined || p >= r.end)) { ctx.fillStyle = SOFT[r.hi]; ctx.fillRect(x - 6, yy - lh / 2 + 1, w + 12, lh - 2); }
      if (r.wait) {
        mtext(ctx, r.text, x, yy, ORANGE, { size, weight: 700 });
        ctx.font = MONO(size, 700);
        const x0 = x + ctx.measureText(r.text).width + 8, full = Math.min(90, w - (x0 - x) - 4), ww = full * clip(p, r.at, r.end);
        if (ww > 1) { ctx.fillStyle = C.hatch(ctx, U.orange); ctx.fillRect(x0, yy - 5, ww, 10); ctx.strokeStyle = U.orange; ctx.lineWidth = 1; ctx.strokeRect(x0 + 0.5, yy - 4.5, ww - 1, 9); }
      } else {
        const running = r.end !== undefined && p < r.end;
        mtext(ctx, running ? r.run + (r.nodots ? '' : dots(p)) : r.text, x, yy, running ? U.muted : r.col || INK, { size, weight: running ? 500 : 700 });
        if (r.strike && !running) { ctx.font = MONO(size, 700); C.line(ctx, [[x, yy], [x + ctx.measureText(r.text).width, yy]], RED, 1.6); }
        if (r.right && !running) C.text(ctx, r.right, x + w, yy, { size: 11, weight: 700, color: r.rcol || U.muted, align: 'right', base: 'middle' });
      }
      ctx.globalAlpha = 1;
    });
  };
  const termV = (id, { title, T, sec = T * 0.6, rows, lh = 20, size = 12 }) => fast(id, 2, {
    height: 42 + rows.length * lh, still: sec,
    frame: (ctx, w, h, time) => {
      const p = play(time, T, sec);
      term(ctx, 0, 0, w, h - 2, title);
      logRows(ctx, 14, 32, w - 28, p, rows, lh, size);
    },
  });
  const PLAN = (a, c, d) => `Plan: ${a} to add, ${c} to change, ${d} to destroy.`;

  // ---------- v3: sequence diagram ----------
  const seqCols = (ctx, w, names, bottom) => {
    const n = names.length, X = (c) => (w / n) * (c + 0.5), bw = Math.min(w / n - 10, 130);
    names.forEach((s, c) => {
      C.line(ctx, [[X(c), 30], [X(c), bottom]], '#dee2e6', 1);
      C.card(ctx, { x: X(c) - bw / 2, y: 2, w: bw, h: 28, t: s, size: 11 });
    });
    return X;
  };
  const smsg = (ctx, X, a, b, y, s, col, k, dash) => {
    if (k <= 0) return;
    const dir = b > a ? 1 : -1, x0 = X(a) + 7 * dir, x1 = X(b) - 7 * dir;
    C.arrow(ctx, [[x0, y], [x1, y]], k, col, { width: 1.6, dash: dash ? [4, 3] : null });
    if (k > 0.4 && s) {
      ctx.globalAlpha = clip(k, 0.4, 0.9);
      backed(ctx, s, (x0 + x1) / 2, y - 10, { color: col });
      ctx.globalAlpha = 1;
    }
  };
  const act = (ctx, x, y0, y1, col) => { if (y1 > y0) { ctx.fillStyle = SOFT[col] || '#fff'; ctx.fillRect(x - 6, y0, 12, y1 - y0); ctx.strokeStyle = col; ctx.lineWidth = 1; ctx.strokeRect(x - 5.5, y0 + 0.5, 11, y1 - y0 - 1); } };
  const ctag = (ctx, s, cx, y, col, bad) => {
    const cw = tw(ctx, s, 11) + 14;
    ctx.beginPath(); ctx.roundRect(cx - cw / 2, y - 11, cw, 22, 6);
    ctx.fillStyle = SOFT[col] || '#fff'; ctx.fill(); ctx.strokeStyle = col; ctx.lineWidth = bad ? 2 : 1; ctx.stroke();
    if (bad) { ctx.fillStyle = C.hatch(ctx, '#ffc9c9'); ctx.fill(); }
    C.text(ctx, s, cx, y + 0.5, { size: 11, weight: 700, color: col, align: 'center', base: 'middle' });
  };
  // items: { m: [a, b], y, t, at, col, dash } | { act: c, y0, y1, at, d, col, dx } | { tag, c, y, at, col, bad }
  // | { note, c, y, at, col, align, dx } | { band: [c0, c1], y0, y1, at, d, col, label }. Y draws a time cursor.
  const seqV = (id, { cols, T, sec = T * 0.6, items, h, Y }) => vary(id, 3, {
    height: h, still: sec,
    frame: (ctx, w, hh, time) => {
      const p = play(time, T, sec), X = seqCols(ctx, w, cols, hh - 4);
      items.filter((it) => it.band).forEach((it) => {
        const k = clip(p, it.at, it.at + (it.d || 0.5));
        if (k <= 0) return;
        const x0 = X(it.band[0]) + 10, x1 = X(it.band[1]) - 10, y1 = lerp(it.y0, it.y1, k);
        ctx.fillStyle = it.col === RED ? C.hatch(ctx, '#ffa8a8') : SOFT[it.col]; ctx.fillRect(x0, it.y0, x1 - x0, y1 - it.y0);
        if (k >= 1) backed(ctx, it.label, (x0 + x1) / 2, (it.y0 + it.y1) / 2, { size: 12, color: it.col });
      });
      items.forEach((it) => {
        const k = clip(p, it.at, it.at + (it.d || 0.5));
        if (it.act !== undefined) return act(ctx, X(it.act) + (it.dx || 0), it.y0, lerp(it.y0, it.y1, k), it.col || U.blue);
        if (it.m) return smsg(ctx, X, it.m[0], it.m[1], it.y, it.t, it.col || U.blue, k, it.dash);
        if (k <= 0 || it.band) return;
        ctx.globalAlpha = k;
        if (it.tag) ctag(ctx, it.tag, X(it.c) + (it.dx || 0), it.y, it.col || U.blue, it.bad);
        if (it.note) C.text(ctx, it.note, X(it.c) + (it.dx || 0), it.y, { size: 11, weight: 700, color: it.col || INK, align: it.align || 'left', base: 'middle' });
        if (it.x) cross(ctx, X(it.c) + (it.dx || 0), it.y);
        ctx.globalAlpha = 1;
      });
      if (Y && p < T) C.dashed(ctx, 0, Y(p), w, Y(p), '#ced4da');
    },
  });

  // ---------- v3: node graph ----------
  const STY = {
    '': [U.grid, '#fff', U.strong], dash: ['#ced4da', '#fff', U.muted], bad: [RED, '#fff5f5', RED],
    wait: [ORANGE, '#fff4e6', ORANGE], chg: [ORANGE, '#fff4e6', ORANGE], add: [U.blue, '#e7f5ff', BLUE],
  };
  const drawNode = (ctx, b, p) => {
    const st = val(b.st, p) || '', [stroke, fill, col] = STY[st], t = val(b.t, p), s = val(b.s, p);
    ctx.beginPath(); ctx.roundRect(b.x + 0.5, b.y + 0.5, b.w - 1, b.h - 1, 8);
    ctx.fillStyle = fill; ctx.fill();
    if (st === 'bad') { ctx.fillStyle = C.hatch(ctx, '#ffc9c9'); ctx.fill(); }
    ctx.setLineDash(st === 'dash' ? [4, 3] : []); ctx.strokeStyle = stroke; ctx.lineWidth = st && st !== 'dash' ? 1.6 : 1; ctx.stroke(); ctx.setLineDash([]);
    const cy = b.y + b.h / 2;
    C.text(ctx, t, b.x + b.w / 2, s ? cy - 8 : cy, { size: 12, weight: 700, color: col, align: 'center', base: 'middle' });
    if (s) C.text(ctx, s, b.x + b.w / 2, cy + 9, { size: 11, weight: 600, color: st && st !== 'dash' ? col : U.text, align: 'center', base: 'middle' });
    if (b.x0 !== undefined && p >= b.x0) cross(ctx, b.x + b.w - 10, b.y + 10, 6);
  };
  // nodes: { id, fx, y, fw, mw, h, t, s, st, at, x0 }; t, s, st may be [[at, value], ...]. fx is the centre as a share of the width.
  // edges: { from, to, at, t, col, dash, dy, vert, lx, ly }.
  const flowV = (id, { h, T, sec = T * 0.6, nodes, edges }) => vary(id, 3, {
    height: h, still: sec,
    frame: (ctx, w, hh, time) => {
      const p = play(time, T, sec), B = {};
      nodes.forEach((n) => {
        const bw = Math.min(n.mw || 130, w * (n.fw || 0.28));
        B[n.id] = { ...n, x: Math.max(0, Math.min(w - bw, n.fx * w - bw / 2)), w: bw, h: n.h || 44 };
      });
      edges.forEach((e) => {
        const k = clip(p, e.at, e.at + 0.6);
        if (k <= 0) return;
        const a = B[e.from], b = B[e.to], acx = a.x + a.w / 2, bcx = b.x + b.w / 2, dy = e.dy || 0;
        const acy = a.y + a.h / 2 + dy, bcy = b.y + b.h / 2 + dy;
        let pts, lab;
        if (e.vert) {
          const down = bcy > acy, y0 = down ? a.y + a.h : a.y, y1 = down ? b.y : b.y + b.h, my = (y0 + y1) / 2;
          pts = Math.abs(acx - bcx) < 1 ? [[acx, y0], [bcx, y1 - (down ? 2 : -2)]] : [[acx, y0], [acx, my], [bcx, my], [bcx, y1 - (down ? 2 : -2)]];
          lab = [Math.abs(acx - bcx) < 1 ? acx + 8 : (acx + bcx) / 2, my, Math.abs(acx - bcx) < 1 ? 'left' : 'center'];
        } else {
          const r = bcx > acx, x0 = r ? a.x + a.w : a.x, x1 = r ? b.x : b.x + b.w, mx = (x0 + x1) / 2;
          pts = Math.abs(acy - bcy) < 1 ? [[x0, acy], [x1 - (r ? 2 : -2), bcy]] : [[x0, acy], [mx, acy], [mx, bcy], [x1 - (r ? 2 : -2), bcy]];
          lab = Math.abs(acy - bcy) < 1 ? [mx, acy - 10, 'center'] : [mx, (acy + bcy) / 2, 'center'];
        }
        const col = e.col || U.blue;
        C.arrow(ctx, pts, k, col, { width: 1.7, dash: e.dash ? [4, 3] : null });
        if (e.t && k > 0.5) { ctx.globalAlpha = clip(k, 0.5, 1); backed(ctx, e.t, lab[0] + (e.lx || 0), lab[1] + (e.ly || 0), { color: col, align: lab[2] }); ctx.globalAlpha = 1; }
      });
      nodes.forEach((n) => {
        const a = clip(p, n.at || 0, (n.at || 0) + 0.4);
        if (a <= 0) return;
        ctx.globalAlpha = a; drawNode(ctx, B[n.id], p); ctx.globalAlpha = 1;
      });
    },
  });

  // ---------- v4: one metric ----------
  const big = (ctx, label, value, x, y, col, align = 'left') => {
    C.text(ctx, label, x, y, { size: 12, weight: 600, color: U.muted, align, base: 'middle' });
    C.text(ctx, value, x, y + 34, { size: 40, weight: 700, color: col, align, base: 'middle' });
  };
  // Plan summary as three counters: +add ~change -destroy. Zero stays grey.
  const planCount = (ctx, w, y, vals, k) => {
    const cw = w / 3, COL = [BLUE, ORANGE, RED];
    ['+', '~', '-'].forEach((sym, i) => {
      const n = Math.round(vals[i] * k), cx = cw * (i + 0.5), col = n ? COL[i] : U.now;
      C.text(ctx, `${sym}${n}`, cx, y, { size: 40, weight: 700, color: col, align: 'center', base: 'middle' });
      C.text(ctx, ['to add', 'to change', 'to destroy'][i], cx, y + 32, { size: 11, weight: 600, color: n ? col : U.muted, align: 'center', base: 'middle' });
    });
  };
  const metric = (id, { h, T, sec = T * 0.6, draw }) => vary(id, 4, { height: h, still: sec, frame: (ctx, w, hh, time) => draw(ctx, w, play(time, T, sec)) });
  const planV = (id, vals, note, noteCol) => metric(id, {
    h: 132, T: 3, draw: (ctx, w, p) => {
      planCount(ctx, w, 38, vals, clip(p, 0.4, 2));
      if (p >= 2) C.text(ctx, note, w / 2, 112, { size: 12, weight: 700, color: noteCol || INK, align: 'center', base: 'middle' });
    },
  });
  // Cells in a row: [label, style] with style '' | 'chg' | 'bad' | 'add' | 'dash'.
  const cells = (ctx, x, y, w, list, ch = 40) => {
    const g = 8, cw = (w - g * (list.length - 1)) / list.length;
    list.forEach(([t, st, s], i) => drawNode(ctx, { x: x + i * (cw + g), y, w: cw, h: ch, t, s, st }, 0));
  };

  // ================= layers =================
  termV('layers', {
    title: 'bash', T: 8, lh: 21, size: 11.5, rows: [
      { at: 0, text: '$ packer build web.pkr.hcl', col: BLUE },
      { at: 0.4, end: 1.8, run: '==> 패키지 설치', text: '==> 이미지 web-v1', right: 'OS, 패키지' },
      { at: 2.1, text: '$ terraform apply', col: BLUE },
      { at: 2.5, end: 3.9, run: 'Creating', text: '+ VPC, 서브넷, 방화벽, VM', right: 'API' },
      { at: 4.2, text: '$ ansible-playbook site.yml', col: BLUE },
      { at: 4.6, end: 6, run: 'SSH 접속', text: 'changed: 설정 파일, 서비스', col: ORANGE },
      { at: 6.3, text: '$ terraform plan', col: BLUE },
      { at: 6.7, end: 7.6, run: 'Refreshing', text: 'No changes.', right: 'OS, 설정 파일 안 봄', rcol: RED, hi: RED },
    ],
  });
  seqV('layers', {
    cols: ['Packer', 'Terraform', 'Ansible', 'VM'], T: 6, h: 222, items: [
      { act: 0, y0: 44, y1: 76, at: 0, d: 1, col: INK },
      { m: [0, 3], y: 76, t: 'OS, 패키지 이미지', at: 1 },
      { m: [1, 3], y: 116, t: 'API로 생성', at: 2 },
      { m: [2, 3], y: 156, t: 'SSH 설정 파일', at: 3 },
      { m: [1, 3], y: 196, t: 'plan: API 속성만', at: 4.4, col: PUR, dash: true },
      { note: 'OS, 설정 파일 밖', c: 3, dx: -10, y: 212, at: 5.2, col: RED, align: 'right' },
    ],
  });
  metric('layers', {
    h: 168, T: 5.5, draw: (ctx, w, p) => {
      const L = Math.min(130, w * 0.32), bw = w - L - 4, rows = [['서버 설정', 'Ansible', 2], ['클라우드 자원', 'Terraform', 1], ['OS 이미지', 'Packer', 0]];
      const out = p >= 4;
      rows.forEach(([t, s, i], r) => {
        const y = 10 + r * 50, k = clip(p, i * 1.2, i * 1.2 + 0.6);
        drawNode(ctx, { x: L, y, w: bw, h: 42, t: '', st: 'dash' }, 0);
        if (k > 0) { ctx.globalAlpha = k; drawNode(ctx, { x: L, y, w: bw, h: 42, t, s, st: out && i !== 1 ? 'bad' : '' }, 0); ctx.globalAlpha = 1; }
      });
      if (out) C.box(ctx, L - 4, 56, bw + 8, 50, { fill: 'rgba(0,0,0,0)', stroke: BLUE, dash: [5, 3] });
      big(ctx, 'plan 범위', out ? '1/3층' : '-', 0, 50, out ? BLUE : U.now);
    },
  });

  // ================= lock (no lock) =================
  termV('lock', {
    title: 'A, B 터미널', T: 7, rows: [
      { at: 0, text: 'A$ terraform apply', col: BLUE },
      { at: 0.4, text: 'A  state v5 읽기' },
      { at: 0.9, text: 'B$ terraform apply', col: PUR },
      { at: 1.3, text: 'B  state v5 읽기' },
      { at: 1.8, end: 3, run: 'A  VM a 생성', text: 'A  state v6 쓰기 (a)' },
      { at: 2.3, end: 3.9, run: 'B  VM b 생성', text: 'B  state v6 쓰기 (b)', col: RED, hi: RED },
      { at: 4.4, text: '$ terraform state list', col: BLUE },
      { at: 4.9, text: 'google_compute_instance.b' },
      { at: 5.4, text: 'google_compute_instance.a', col: RED, strike: true, right: 'VM a 없음', rcol: RED },
    ],
  });
  flowV('lock', {
    h: 160, T: 5, nodes: [
      { id: 'v5', fx: 0.12, y: 56, fw: 0.22, t: 'state v5' },
      { id: 'a', fx: 0.5, y: 4, fw: 0.26, t: 'A apply', s: 'VM a', at: 0.5 },
      { id: 'b', fx: 0.5, y: 110, fw: 0.26, t: 'B apply', s: 'VM b', at: 1 },
      { id: 'v6', fx: 0.88, y: 56, fw: 0.24, t: 'state v6', s: [[2, 'VM a'], [3.2, 'VM b만']], st: [[3.2, 'bad']], at: 2 },
    ],
    edges: [
      { from: 'v5', to: 'a', at: 0.4, t: '읽기' },
      { from: 'v5', to: 'b', at: 0.9, t: '읽기', col: PUR },
      { from: 'a', to: 'v6', at: 1.8, t: '쓰기' },
      { from: 'b', to: 'v6', at: 2.8, t: '덮어쓰기', col: RED },
    ],
  });
  metric('lock', {
    h: 120, T: 4, draw: (ctx, w, p) => {
      const done = p >= 3;
      big(ctx, 'state의 VM', done ? '1/2' : p >= 1.5 ? '1/1' : '0', 0, 20, done ? RED : BLUE);
      const L = Math.min(150, w * 0.42);
      cells(ctx, L, 34, w - L, [['VM a', done ? 'bad' : p >= 1.5 ? '' : 'dash', done ? '덮어씀' : ''], ['VM b', p >= 3 ? '' : 'dash']], 46);
    },
  });

  // ================= lock-on =================
  termV('lock-on', {
    title: 'B 터미널', T: 7, rows: [
      { at: 0, text: '$ terraform apply -lock-timeout=5m', col: PUR },
      { at: 0.4, text: 'Acquiring state lock...' },
      { at: 0.8, end: 3.3, wait: true, text: '  대기 25초' },
      { at: 3.5, text: '  state v6 읽기' },
      { at: 3.9, end: 5.1, run: '  VM b 생성', text: '  VM b 생성 완료' },
      { at: 5.4, text: '  state v7 쓰기 (a, b)', col: BLUE, hi: BLUE },
      { at: 5.9, text: 'Releasing state lock...' },
    ],
  });
  flowV('lock-on', {
    h: 150, T: 5, nodes: [
      { id: 'v5', fx: 0.12, y: 90, fw: 0.22, t: 'state v5' },
      { id: 'v6', fx: 0.5, y: 90, fw: 0.24, t: 'state v6', s: 'VM a', at: 1.2 },
      { id: 'v7', fx: 0.88, y: 90, fw: 0.24, t: 'state v7', s: 'VM a, VM b', at: 3.6 },
      { id: 'w', fx: 0.3, y: 0, fw: 0.3, t: 'B 대기', s: '25초', st: 'wait', at: 0.6 },
    ],
    edges: [
      { from: 'v5', to: 'v6', at: 0.6, t: 'A 쓰기' },
      { from: 'w', to: 'v6', at: 2.2, t: '해제 뒤 읽기', col: PUR, dash: true, vert: true, lx: 0, ly: 0 },
      { from: 'v6', to: 'v7', at: 3, t: 'B 쓰기', col: PUR },
    ],
  });
  metric('lock-on', {
    h: 128, T: 4, draw: (ctx, w, p) => {
      const k = clip(p, 0.3, 2.8), half = w / 2;
      big(ctx, 'B 대기', `${Math.round(25 * k)}초`, 0, 20, ORANGE);
      ctx.fillStyle = C.hatch(ctx, U.orange); ctx.fillRect(0, 96, (half - 20) * k, 12);
      C.box(ctx, 0, 95, half - 20, 14, { fill: 'rgba(0,0,0,0)', r: 3 });
      big(ctx, 'state의 VM', p >= 3.2 ? '2/2' : p >= 1 ? '1/2' : '0', half, 20, p >= 3.2 ? BLUE : U.now);
    },
  });

  // ================= plan (console change) =================
  {
    const S = { refresh: 'ssh: Refreshing state...', lines: [
      { text: '  # ssh will be updated in-place', col: ORANGE },
      { text: '  ~ source_ranges: 0.0.0.0/0 -> 사내망', col: ORANGE },
    ], plan: [0, 1, 0], cloud: '0.0.0.0/0', code: '사내망', tag: '~ ssh', col: ORANGE, note: 'ssh 0.0.0.0/0 → 사내망' };
    termV('plan', {
      title: 'terraform plan', T: 5, size: 11, lh: 20, rows: [
        { at: 0, text: '$ terraform plan', col: BLUE },
        { at: 0.4, end: 1.4, run: S.refresh, text: S.refresh, nodots: true },
        { at: 1.6, text: 'Note: Objects have changed outside', col: ORANGE, hi: ORANGE },
        ...S.lines.map((l, j) => ({ at: 2 + j * 0.5, ...l })),
        { at: 3.4, text: PLAN(...S.plan), col: S.col, hi: S.col },
      ],
    });
    seqV('plan', {
      cols: ['코드', 'Terraform', 'state', '클라우드'], T: 6, h: 234, items: [
        { m: [1, 3], y: 64, t: 'id로 읽기', at: 0, col: PUR },
        { m: [3, 1], y: 98, t: S.cloud, at: 0.8, col: ORANGE, dash: true },
        { m: [1, 2], y: 132, t: 'refresh', at: 1.6, col: PUR },
        { m: [1, 0], y: 166, t: '읽기', at: 2.6 },
        { m: [0, 1], y: 196, t: S.code, at: 3.2, col: BLUE, dash: true },
        { tag: S.tag, c: 1, y: 220, at: 4.2, col: S.col },
      ],
    });
    planV('plan', S.plan, S.note, S.col);
  }

  // ================= foreach (count, for_each) =================
  const FE = [
    { addr: ['user[0]', 'user[1]', 'user[2]'], plan: [0, 1, 1], lines: [
      { text: '  # user[1] will be updated in-place', col: ORANGE },
      { text: '  ~ account_id = "b" -> "c"', col: ORANGE },
      { text: '  # user[2] will be destroyed', col: RED },
    ], after: [['a', ''], ['c', 'chg'], ['', 'bad']], n: 2 },
    { addr: ['user["a"]', 'user["b"]', 'user["c"]'], plan: [0, 0, 1], lines: [
      { text: '  # user["b"] will be destroyed', col: RED },
    ], after: [['a', ''], ['', 'bad'], ['c', '']], n: 1 },
  ];
  FE.forEach((S, i) => {
    const id = `foreach#${i + 1}`;
    termV(id, {
      title: 'terraform plan', T: 4.5, size: 11, rows: [
        { at: 0, text: '$ terraform plan', col: BLUE },
        ...S.lines.map((l, j) => ({ at: 0.8 + j * 0.6, ...l })),
        { at: 3, text: PLAN(...S.plan), col: S.n > 1 ? RED : BLUE, hi: S.n > 1 ? RED : BLUE },
      ],
    });
    const top = (j) => ({ id: `t${j}`, fx: 0.18 + j * 0.32, y: 16, fw: 0.29, t: S.addr[j], s: 'abc'[j], st: j === 1 ? [[0.8, 'bad']] : '', x0: j === 1 ? 0.8 : undefined });
    const bot = (j) => ({ id: `b${j}`, fx: 0.18 + j * 0.32, y: 120, fw: 0.29, t: S.addr[j], s: S.after[j][0] || (S.after[j][1] === 'bad' ? '삭제' : ''), st: S.after[j][1], at: 2.4 + j * 0.2 });
    flowV(id, {
      h: 168, T: 4.5, nodes: [0, 1, 2].map(top).concat([0, 1, 2].map(bot)),
      edges: i === 0
        ? [{ from: 't0', to: 'b0', at: 1.4, vert: true, col: U.now }, { from: 't2', to: 'b1', at: 1.6, vert: true, col: ORANGE, t: 'c가 1번으로' }]
        : [{ from: 't0', to: 'b0', at: 1.4, vert: true, col: U.now }, { from: 't2', to: 'b2', at: 1.6, vert: true, col: U.now }],
    });
    metric(id, {
      h: 120, T: 3.5, draw: (ctx, w, p) => {
        const done = p >= 2;
        big(ctx, '바뀌는 자원', done ? `${S.n}개` : '-', 0, 20, S.n > 1 ? RED : BLUE);
        const L = Math.min(150, w * 0.4);
        cells(ctx, L, 34, w - L, S.after.map(([v, st], j) => [S.addr[j], done ? st : '', done ? (st === 'bad' ? '삭제' : v) : 'abc'[j]]), 46);
      },
    });
  });

  // ================= graph =================
  termV('graph', {
    title: 'terraform apply', T: 7, size: 11, lh: 20, rows: [
      { at: 0, text: '$ terraform apply', col: BLUE },
      { at: 0.3, text: '  dns ip = (known after apply)', col: ORANGE },
      { at: 0.8, end: 1.8, run: 'network.vpc: Creating', text: 'network.vpc: Creation complete', right: '순서 1' },
      { at: 2, end: 3, run: 'subnetwork.app: Creating', text: 'subnetwork.app: Creation complete', right: '순서 2' },
      { at: 2, end: 3.2, run: 'firewall.ssh: Creating', text: 'firewall.ssh: Creation complete', right: '순서 2' },
      { at: 3.4, end: 4.4, run: 'instance.web: Creating', text: 'instance.web: Creation complete', right: '순서 3' },
      { at: 4.5, text: '  ip = 10.0.1.5', col: BLUE },
      { at: 4.8, end: 5.8, run: 'dns.web: Creating', text: 'dns.web: Creation complete', right: '순서 4' },
      { at: 6, text: 'Apply complete! Resources: 5 added.', col: BLUE, hi: BLUE },
    ],
  });
  seqV('graph', {
    cols: ['Terraform', '클라우드 API'], T: 6, h: 300, items: [
      { m: [0, 1], y: 60, t: 'VPC 생성', at: 0 },
      { m: [1, 0], y: 88, t: '완료', at: 0.8, col: INK, dash: true },
      { m: [0, 1], y: 122, t: '서브넷 생성', at: 1.4 },
      { m: [0, 1], y: 148, t: '방화벽 생성', at: 1.4 },
      { note: '동시', c: 0, dx: -10, y: 135, at: 1.4, col: BLUE, align: 'right' },
      { m: [1, 0], y: 176, t: '완료 2개', at: 2.2, col: INK, dash: true },
      { m: [0, 1], y: 210, t: 'VM 생성', at: 2.8 },
      { m: [1, 0], y: 238, t: 'IP 10.0.1.5', at: 3.6, col: BLUE, dash: true },
      { m: [0, 1], y: 274, t: 'DNS 10.0.1.5', at: 4.4 },
    ],
  });
  metric('graph', {
    h: 150, T: 5, draw: (ctx, w, p) => {
      const n = [0.5, 1.5, 2.5, 3.5].filter((t) => p >= t).length;
      big(ctx, '자원 5개', `${n}단계`, 0, 20, n ? BLUE : U.now);
      const L = Math.min(130, w * 0.34), g = 6, cw = (w - L - 3 * g) / 4;
      [['VPC'], ['서브넷', '방화벽'], ['VM'], ['DNS']].forEach((list, j) => {
        const x = L + j * (cw + g);
        C.text(ctx, `순서 ${j + 1}`, x + cw / 2, 140, { size: 11, weight: 600, color: U.muted, align: 'center', base: 'middle' });
        list.forEach((t, r) => drawNode(ctx, { x, y: 92 - r * 46, w: cw, h: 40, t, st: j < n ? '' : 'dash' }, 0));
      });
    },
  });

  // ================= state (create, record, refresh by id) =================
  // A GCE instance id is projects/.../zones/.../instances/web, shortened to its tail.
  termV('state', {
    title: 'bash', T: 7, size: 11, rows: [
      { at: 0, text: '$ terraform plan', col: BLUE },
      { at: 0.4, text: '  # web will be created', col: BLUE },
      { at: 0.8, text: PLAN(1, 0, 0), col: BLUE },
      { at: 1.4, text: '$ terraform apply', col: BLUE },
      { at: 1.8, end: 3.4, run: 'web: Creating', text: 'web: Creation complete', col: BLUE },
      { at: 3.6, text: '  [id=…/instances/web]', col: BLUE, hi: BLUE },
      { at: 4.2, text: '$ terraform plan', col: BLUE },
      { at: 4.6, end: 5.8, run: 'web: Refreshing state...', text: 'web: Refreshing state...', nodots: true, col: PUR },
      { at: 5.8, text: '  [id=…/instances/web]', col: PUR },
      { at: 6.3, text: 'No changes.', hi: INK },
    ],
  });
  flowV('state', {
    h: 150, T: 5, nodes: [
      { id: 'code', fx: 0.14, y: 0, fw: 0.27, t: '코드', s: 'web' },
      { id: 'st', fx: 0.14, y: 104, fw: 0.27, t: 'state', s: [[0, '비어 있음'], [3, 'web = id']], st: [[0, 'dash'], [3, 'add']] },
      { id: 'tf', fx: 0.5, y: 52, fw: 0.26, t: 'Terraform', s: [[0, ''], [0.9, '+ create']] },
      { id: 'vm', fx: 0.87, y: 52, fw: 0.24, t: 'VM', s: '…/web', at: 1.8 },
    ],
    edges: [
      { from: 'code', to: 'tf', at: 0.2 },
      { from: 'tf', to: 'vm', at: 1.3, t: '만들기', dy: -10 },
      { from: 'vm', to: 'tf', at: 2.2, t: 'id', dy: 10, col: BLUE, dash: true },
      { from: 'tf', to: 'st', at: 2.8, col: BLUE },
    ],
  });
  metric('state', {
    h: 120, T: 4.5, draw: (ctx, w, p) => {
      const made = p >= 1.6, kept = p >= 2.8;
      big(ctx, 'state의 자원', kept ? '1' : '0', 0, 20, kept ? BLUE : U.now);
      const L = Math.min(150, w * 0.4);
      cells(ctx, L, 34, w - L, [['VM', made ? 'add' : 'dash', made ? '…/web' : ''], ['state', kept ? 'add' : 'dash', kept ? 'web = id' : '비어 있음']], 46);
    },
  });

  // ================= ansible (first run, second run) =================
  const TASK = ['nginx 설치', '설정 파일', 'nginx 시작'], HOST = ['web-1', 'web-2', 'web-3'];
  [false, true].forEach((second, i) => {
    const id = `ansible#${i + 1}`, res = second ? 'ok' : 'changed', rc = second ? INK : ORANGE;
    termV(id, {
      title: 'ansible-playbook site.yml', T: 6, size: 11, lh: 17, rows: [
        ...TASK.flatMap((t, k) => [{ at: k * 1.4, text: `TASK [${t}] ***`, col: U.muted },
          ...HOST.map((hn, j) => ({ at: k * 1.4 + 0.4 + j * 0.25, text: `${res}: [${hn}]`, col: rc }))]),
        { at: 4.4, text: 'PLAY RECAP ***', col: U.muted },
        ...HOST.map((hn, j) => ({ at: 4.7 + j * 0.2, text: `${hn} : ok=3 changed=${second ? 0 : 3}`, col: rc, hi: second ? undefined : ORANGE })),
      ],
    });
    seqV(id, {
      cols: ['Ansible', ...HOST], T: 5, h: 236, items: TASK.flatMap((t, k) => [
        { m: [0, 3], y: 62 + k * 62, t, at: k * 1.4, col: INK },
        ...HOST.map((hn, j) => ({ tag: res, c: j + 1, y: 88 + k * 62, at: k * 1.4 + 0.5 + j * 0.15, col: rc })),
      ]),
    });
    metric(id, {
      h: 156, T: 5, draw: (ctx, w, p) => {
        // Rows are hosts, columns are tasks; colour alone carries changed vs ok, with one legend swatch.
        const on = (k, j) => p >= k * 1.4 + 0.5 + j * 0.15, n = TASK.reduce((m, _, k) => m + HOST.filter((__, j) => on(k, j)).length, 0);
        big(ctx, second ? 'changed (ok 9)' : 'changed', `${second ? 0 : n}`, 0, 20, second || !n ? U.now : ORANGE);
        const L = Math.min(150, w * 0.34), hw = 44, g = 6, x0 = L + hw, cw = (w - x0 - 2 * g) / 3;
        ['설치', '설정', '시작'].forEach((t, k) => C.text(ctx, t, x0 + k * (cw + g) + cw / 2, 10, { size: 11, weight: 600, color: U.muted, align: 'center', base: 'middle' }));
        HOST.forEach((hn, j) => {
          const y = 22 + j * 36;
          C.text(ctx, hn, L, y + 15, { size: 11, weight: 700, color: U.strong, base: 'middle' });
          TASK.forEach((_, k) => drawNode(ctx, { x: x0 + k * (cw + g), y, w: cw, h: 30, t: '', st: on(k, j) ? (second ? '' : 'chg') : 'dash' }, 0));
        });
        const ly = 142;
        drawNode(ctx, { x: x0, y: ly - 8, w: 22, h: 16, t: '', st: second ? '' : 'chg' }, 0);
        C.text(ctx, res, x0 + 30, ly, { size: 11, weight: 700, color: rc, base: 'middle' });
      },
    });
  });

  const vmMetric = (id, label, steps, cellsAt) => metric(id, {
    h: 120, T: 3.5, draw: (ctx, w, p) => {
      const [n, col] = val(steps, p);
      big(ctx, label, n, 0, 20, col);
      const L = Math.min(150, w * 0.42);
      cells(ctx, L, 34, w - L, val(cellsAt, p), 46);
    },
  });

  // ================= replace (default, create_before_destroy) =================
  const RP = [
    { rows: [
      { at: 0, text: '$ terraform apply', col: BLUE },
      { at: 2, end: 2.6, run: '[00:02] web: Destroying', text: '[00:02] web: Destruction complete', col: RED },
      { at: 2.7, end: 13, run: '[00:02] web: Creating', text: '[00:13] web: Creation complete' },
      { at: 13.4, text: '실행 중인 VM 0대: 11초', col: RED, hi: RED },
    ], gap: [2, 13, RED, '0대 11초'], old: [0, 2], neu: [13, 20],
    msgs: [[1, 2, '옛 VM 삭제', RED], [2, 2.6, '새 VM 생성', U.blue], [2, 13, '실행', INK, true]], down: 11 },
    { rows: [
      { at: 0, text: '$ terraform apply', col: BLUE },
      { at: 2, end: 10, run: '[00:02] web: Creating', text: '[00:10] web: Creation complete' },
      { at: 10.1, end: 13, run: '[00:10] web (deposed): Destroying', text: '[00:13] web (deposed): Destroyed' },
      { at: 13.4, text: '실행 중인 VM 0대: 0초', col: BLUE, hi: BLUE },
    ], gap: [10, 13, U.blue, '2대 3초'], old: [0, 13], neu: [10, 20],
    msgs: [[2, 2, '새 VM 생성', U.blue], [2, 10, '실행', INK, true], [1, 13, '옛 VM 삭제', RED]], down: 0 },
  ];
  RP.forEach((S, i) => {
    const id = `replace#${i + 1}`, Y = (t) => 50 + t * 11;
    termV(id, { title: 'terraform apply', T: 15, sec: 6.5, size: 11, rows: S.rows });
    seqV(id, {
      cols: ['Terraform', '옛 VM', '새 VM'], T: 20, sec: 6.25, h: 280, Y, items: [
        { band: [1, 2], y0: Y(S.gap[0]), y1: Y(S.gap[1]), at: S.gap[0], d: S.gap[1] - S.gap[0], col: S.gap[2], label: S.gap[3] },
        { act: 1, y0: Y(S.old[0]), y1: Y(S.old[1]), at: S.old[0], d: S.old[1] - S.old[0], col: INK },
        { act: 2, y0: Y(S.neu[0]), y1: Y(S.neu[1]), at: S.neu[0], d: S.neu[1] - S.neu[0], col: U.blue },
        ...S.msgs.map(([c, t, s, col, back]) => (back ? { m: [c, 0], y: Y(t), t: s, at: t, col, dash: true } : { m: [0, c], y: Y(t) + (c === 2 && t < 3 && i === 0 ? 30 : 0), t: s, at: t, col })),
      ],
    });
    metric(id, {
      h: 130, T: 20, sec: 6.25, draw: (ctx, w, p) => {
        const gone = S.down ? Math.round(clip(p, 2, 13) * 11) : 0;
        big(ctx, '서비스 중단', `${gone}초`, 0, 20, S.down ? RED : INK);
        const x0 = 0, bw = w, y = 92, X = (t) => x0 + (t / 20) * bw, now = Math.min(p, 20);
        C.box(ctx, x0, y, bw, 16, { r: 3 });
        const [a, b] = S.gap.slice(0, 2);
        if (now > a) { ctx.fillStyle = S.down ? C.hatch(ctx, RED) : SOFT[U.blue]; ctx.fillRect(X(a), y + 1, X(Math.min(b, now)) - X(a), 14); }
        if (now >= b) C.text(ctx, S.gap[3], (X(a) + X(b)) / 2, y + 30, { size: 12, weight: 700, color: S.down ? RED : BLUE, align: 'center', base: 'middle' });
        [0, 10, 20].forEach((t) => C.text(ctx, `${t}초`, X(t), y - 8, { size: 11, color: U.muted, align: t ? (t === 20 ? 'right' : 'center') : 'left', base: 'middle' }));
        C.line(ctx, [[X(now), y - 2], [X(now), y + 18]], U.strong, 1.5);
      },
    });
  });

  // ================= image (bake, plan, replace) =================
  termV('image', {
    title: 'bash', T: 7.5, size: 11, lh: 19, rows: [
      { at: 0, text: '$ packer build web.pkr.hcl', col: BLUE },
      { at: 0.3, end: 1.4, run: '==> 패키지 설치', text: '==> 패키지 설치 완료' },
      { at: 1.6, text: '--> image: web-v2', col: BLUE, hi: BLUE },
      { at: 2.2, text: '$ terraform apply', col: BLUE },
      { at: 2.6, text: '-/+ resource "google_compute_instance" "web"', col: ORANGE },
      { at: 3, text: '    ~ image = "v1" -> "v2"', col: ORANGE },
      { at: 3.3, text: '      # forces replacement', col: ORANGE },
      { at: 3.6, text: PLAN(1, 0, 1), col: ORANGE, hi: ORANGE },
      { at: 4.2, end: 5.4, run: 'web: Creating... [image=v2]', text: 'web: Creation complete [image=v2]', nodots: true, col: BLUE },
      { at: 5.6, end: 6.6, run: 'web (deposed): Destroying', text: 'web (deposed): Destroyed [image=v1]', col: RED },
      { at: 6.9, text: 'Apply complete! 1 added, 1 destroyed.', hi: INK },
    ],
  });
  flowV('image', {
    h: 190, T: 5, nodes: [
      { id: 'pk', fx: 0.13, y: 0, fw: 0.25, t: 'Packer', s: '패키지 설치' },
      { id: 'im', fx: 0.5, y: 0, fw: 0.26, t: '이미지', s: 'v2', st: [[1, 'add']], at: 0.8 },
      { id: 'tf', fx: 0.5, y: 100, fw: 0.3, t: 'plan', s: '-/+ web', st: [[2, 'chg']], at: 1.6 },
      { id: 'new', fx: 0.87, y: 54, fw: 0.24, t: '새 VM', s: 'v2', st: [[0, 'dash'], [3, '']], at: 2.6 },
      { id: 'old', fx: 0.87, y: 146, fw: 0.24, t: '옛 VM', s: 'v1', st: [[4, 'bad']], x0: 4 },
    ],
    edges: [
      { from: 'pk', to: 'im', at: 0.3, t: '굽기' },
      { from: 'im', to: 'tf', at: 1.2, vert: true },
      { from: 'tf', to: 'new', at: 2.4 },
      { from: 'tf', to: 'old', at: 3.6, col: RED },
    ],
  });
  vmMetric('image', '실행 중인 VM', [[0, ['1대', INK]], [1.2, ['2대', BLUE]], [2.6, ['1대', INK]]],
    [[0, [['VM v1', ''], ['VM v2', 'dash', '생성 중']]], [1.2, [['VM v1', ''], ['VM v2', 'add']]], [2.6, [['VM v1', 'bad', '삭제'], ['VM v2', 'add']]]]);
})();
