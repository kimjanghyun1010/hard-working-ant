// Versions v2..v4 of the Claude post figures (v1 is claude-way.js). v2 real UI (terminal, files), v3 flow
// (sequence, graph), v4 one metric. hwa.defaults picks the version each figure shows in the post.
(() => {
  const U = hwa.ui, C = hwa.cv;
  const clip = (t, a, b) => Math.max(0, Math.min(1, (t - a) / (b - a)));
  const ease = (t, a, b) => hwa.smooth((t - a) / (b - a));
  const lerp = (a, b, k) => a + (b - a) * k;
  const play = (time, T, sec, hold = 2.6) => Math.min((time % (sec + hold)) / sec, 1) * T;
  const vary = (id, n, o) => hwa.variant(id, n, o);
  // Chat-window versions play 1.3 times faster than the shared pace.
  const fast = (id, n, o) => vary(id, n, { ...o, still: o.still / 1.3, frame: (ctx, w, h, t, say) => o.frame(ctx, w, h, t * 1.3, say) });
  Object.assign(hwa.defaults, {
    'claude-cbase-long': 1, 'claude-cbase-fork': 2, 'claude-goal-manual': 2, 'claude-goal-auto': 2, 'claude-loop-ticks': 2,
    'claude-queue-direct': 2, 'claude-queue-queued': 3, 'claude-ponytail-ladder': 2, 'claude-subagent-delegate': 2,
  });
  const RED = U.tones.bad[1], INK = '#495057';
  const SOFT = { [U.blue]: '#e7f5ff', [U.purple]: '#f3f0ff', [INK]: '#f1f3f5', [U.orange]: '#fff4e6', [RED]: '#fff5f5' };
  const MONO = (size = 12, weight = 500) => `${weight} ${size}px "JetBrains Mono", ui-monospace, Menlo, monospace`;
  const mtext = (ctx, s, x, y, col, { size = 12, weight = 500, align = 'left' } = {}) => {
    ctx.font = MONO(size, weight); ctx.fillStyle = col; ctx.textAlign = align; ctx.textBaseline = 'middle'; ctx.fillText(s, x, y);
  };
  const dots = (p) => '.'.repeat(1 + (Math.floor(p * 3) % 3));

  // v2 parts: a light terminal window and its log lines.
  const term = (ctx, x, y, w, h, title) => {
    C.box(ctx, x, y, w, h, { r: 8 });
    ctx.fillStyle = U.plot; ctx.fillRect(x + 1, y + 1, w - 2, 22);
    C.line(ctx, [[x, y + 23.5], [x + w, y + 23.5]], U.grid, 1);
    [0, 1, 2].forEach((i) => { ctx.beginPath(); ctx.arc(x + 13 + i * 11, y + 12, 3.2, 0, Math.PI * 2); ctx.fillStyle = '#ced4da'; ctx.fill(); });
    if (title) C.text(ctx, title, x + w / 2, y + 12.5, { size: 11, weight: 600, color: U.muted, align: 'center', base: 'middle' });
  };
  // rows: { at, text, col, run?, end?, wait?, hi?, right? }. A run row shows run... until end, then text. A wait row grows a hatched bar.
  const logRows = (ctx, x, y, w, p, rows, lh = 20) => {
    let i = 0;
    rows.forEach((r) => {
      if (p < r.at) return;
      const yy = y + i * lh + lh / 2;
      i++;
      ctx.globalAlpha = clip(p, r.at, r.at + 0.25);
      if (r.hi && (r.end === undefined || p >= r.end)) { ctx.fillStyle = SOFT[r.hi]; ctx.fillRect(x - 6, yy - lh / 2 + 1, w + 12, lh - 2); }
      if (r.wait) {
        mtext(ctx, r.text, x, yy, U.orange, { weight: 700 });
        ctx.font = MONO(12, 700);
        const x0 = x + ctx.measureText(r.text).width + 8, full = Math.min(90, w - (x0 - x) - 4), ww = full * clip(p, r.at, r.end);
        if (ww > 1) { ctx.fillStyle = C.hatch(ctx, U.orange); ctx.fillRect(x0, yy - 5, ww, 10); ctx.strokeStyle = U.orange; ctx.lineWidth = 1; ctx.strokeRect(x0 + 0.5, yy - 4.5, ww - 1, 9); }
      } else {
        const running = r.end !== undefined && p < r.end;
        mtext(ctx, running ? r.run + dots(p) : r.text, x, yy, running ? U.muted : r.col || INK, { weight: running ? 500 : 700 });
        if (r.right && !running) mtext(ctx, r.right, x + w, yy, U.muted, { size: 11, align: 'right' });
      }
      ctx.globalAlpha = 1;
    });
  };
  const counter = (ctx, x, y, label, n, col) => {
    ctx.font = U.font(11, 700);
    const s = `${label} ${n}`, cw = ctx.measureText(s).width + 16;
    ctx.beginPath(); ctx.roundRect(x - cw, y - 9, cw, 18, 9); ctx.fillStyle = SOFT[col] || '#fff'; ctx.fill();
    C.text(ctx, s, x - cw / 2, y + 0.5, { size: 11, weight: 700, color: col, align: 'center', base: 'middle' });
  };
  // Cells meter: n of 20 filled, for context windows.
  const meter = (ctx, x, y, w, n, col, label) => {
    const cw = w / 20;
    for (let i = 0; i < 20; i++) {
      ctx.fillStyle = i < n ? col : '#fff'; ctx.fillRect(x + i * cw + 0.5, y, cw - 1.5, 9);
      if (i >= n) { ctx.strokeStyle = U.grid; ctx.lineWidth = 1; ctx.strokeRect(x + i * cw + 1, y + 0.5, cw - 2.5, 8); }
    }
    if (label) C.text(ctx, label, x + w, y - 8, { size: 11, weight: 700, color: col, align: 'right', base: 'middle' });
  };

  // v3 parts: sequence columns and messages.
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
      C.text(ctx, s, (x0 + x1) / 2, y - 7, { size: 11, weight: 700, color: col, align: 'center' });
      ctx.globalAlpha = 1;
    }
  };
  const act = (ctx, x, y0, y1, col) => { if (y1 > y0) { ctx.fillStyle = SOFT[col] || '#fff'; ctx.fillRect(x - 6, y0, 12, y1 - y0); ctx.strokeStyle = col; ctx.lineWidth = 1; ctx.strokeRect(x - 5.5, y0 + 0.5, 11, y1 - y0 - 1); } };

  // v4 parts: big number and semicircle gauge.
  const big = (ctx, label, value, x, y, col) => {
    C.text(ctx, label, x, y, { size: 12, weight: 600, color: U.muted, base: 'middle' });
    C.text(ctx, value, x, y + 34, { size: 40, weight: 700, color: col, base: 'middle' });
  };
  const gauge = (ctx, cx, cy, r, f, col, value, label) => {
    ctx.lineCap = 'butt';
    ctx.beginPath(); ctx.arc(cx, cy, r, Math.PI, Math.PI * 2); ctx.strokeStyle = U.cell; ctx.lineWidth = 16; ctx.stroke();
    if (f > 0) { ctx.beginPath(); ctx.arc(cx, cy, r, Math.PI, Math.PI + Math.PI * Math.min(1, f)); ctx.strokeStyle = col; ctx.stroke(); }
    C.text(ctx, value, cx, cy - 16, { size: 30, weight: 700, color: col, align: 'center', base: 'middle' });
    if (label) C.text(ctx, label, cx, cy + 14, { size: 12, weight: 600, color: U.muted, align: 'center', base: 'middle' });
  };
  const tagW = (ctx, s, x, y, col, k, bad) => {
    ctx.font = U.font(11, 700);
    const cw = ctx.measureText(s).width + 14;
    ctx.globalAlpha = k;
    ctx.beginPath(); ctx.roundRect(x, y - 12, cw, 24, 6);
    ctx.fillStyle = bad ? SOFT[RED] : SOFT[col] || '#fff'; ctx.fill(); ctx.strokeStyle = col; ctx.lineWidth = bad ? 2 : 1; ctx.stroke();
    C.text(ctx, s, x + cw / 2, y + 0.5, { size: 11, weight: 700, color: col, align: 'center', base: 'middle' });
    ctx.globalAlpha = 1;
    return cw;
  };

  // ---------- /goal ----------
  const GOAL = {
    false: { turns: [[0.5, 3.5], [6.5, 9.5], [12.5, 15.5]], inputs: [[0, '깨진 테스트 고쳐줘'], [6, '마저 고쳐줘'], [12, '마저 고쳐줘']], T: 15.5 },
    true: { turns: [[0.5, 3.5], [4.1, 7.1], [7.7, 10.7]], inputs: [[0, '/goal test/auth 테스트 전부 통과']], T: 11.3 },
  };
  const RES = [['실패 3', RED], ['실패 1', RED], ['통과', U.strong]];
  [['claude-goal-manual', false], ['claude-goal-auto', true]].forEach(([id, auto]) => {
    const G = GOAL[auto];
    fast(id, 2, {
      height: 214, still: 9.6,
      frame: (ctx, w, h, time) => {
        const p = play(time, 16, 9.6);
        term(ctx, 0, 0, w, h - 2, 'claude');
        const rows = [];
        G.turns.forEach(([a, b], i) => {
          const inp = G.inputs.find(([t]) => t < a && t > (i ? G.turns[i - 1][1] - 0.01 : -1));
          if (inp) rows.push({ at: inp[0], text: `> ${inp[1]}`, col: U.blue });
          rows.push({ at: a, end: b, run: '● 수정 중', text: `● ${RES[i][0]}`, col: RES[i][1] });
          if (i < 2 && !auto) rows.push({ at: b, end: G.turns[i + 1][0] - 0.5, wait: true, text: '  입력 대기' });
          if (auto) rows.push({ at: b, text: `◆ 판정: ${i < 2 ? '아직' : '달성'}`, col: i < 2 ? U.orange : U.purple });
        });
        logRows(ctx, 14, 32, w - 28, p, rows);
        counter(ctx, w - 8, 12, '사람 입력', G.inputs.filter(([t]) => p >= t).length, auto ? U.blue : U.orange);
      },
    });
    vary(id, 3, {
      height: 270, still: 9.6,
      frame: (ctx, w, h, time) => {
        const p = play(time, 16, 9.6), Y = (t) => 44 + t * 13.5;
        const X = seqCols(ctx, w, auto ? ['사용자', 'Claude', '판정'] : ['사용자', 'Claude'], h - 4);
        G.inputs.forEach(([t, s]) => smsg(ctx, X, 0, 1, Y(t + 0.4), s, U.blue, clip(p, t, t + 0.4)));
        G.turns.forEach(([a, b], i) => {
          act(ctx, X(1), Y(a), lerp(Y(a), Y(b), clip(p, a, b)), U.blue);
          if (!auto) {
            smsg(ctx, X, 1, 0, Y(b), RES[i][0], RES[i][1], clip(p, b, b + 0.3));
            if (i < 2) {
              const n = G.turns[i + 1][0], k = clip(p, b + 0.2, n - 0.6);
              if (k > 0) { ctx.fillStyle = C.hatch(ctx, U.orange); ctx.fillRect(X(0) - 4, Y(b + 0.2), 8, (Y(n - 0.6) - Y(b + 0.2)) * k); }
              if (k > 0.5) C.text(ctx, '대기', X(0) - 10, Y((b + n) / 2), { size: 11, weight: 700, color: U.orange, align: 'right', base: 'middle' });
            }
          } else {
            smsg(ctx, X, 1, 2, Y(b), RES[i][0], RES[i][1], clip(p, b, b + 0.3));
            smsg(ctx, X, 2, 1, Y(b + 0.6) + 12, i < 2 ? '아직' : '달성', i < 2 ? U.orange : U.purple, clip(p, b + 0.3, b + 0.6), true);
          }
        });
      },
    });
    vary(id, 4, {
      height: 132, still: 9.6,
      frame: (ctx, w, h, time) => {
        const p = play(time, 16, 9.6), n = G.inputs.filter(([t]) => p >= t).length;
        big(ctx, '사람 입력', `${n}번`, 0, 22, auto ? U.blue : U.orange);
        const L = 120, R = w - 4, X = (u) => L + (u / 16) * (R - L), y = 62;
        C.text(ctx, '끝나기까지', L, 22, { size: 12, weight: 600, color: U.muted, base: 'middle' });
        C.box(ctx, L, y - 9, R - L, 18, { r: 4 });
        G.turns.forEach(([a, b]) => { const k = clip(p, a, b); if (k > 0) { ctx.fillStyle = U.blue; ctx.fillRect(X(a), y - 8, (X(b) - X(a)) * k, 16); } });
        if (!auto) G.turns.slice(0, 2).forEach(([, b], i) => {
          const n2 = G.turns[i + 1][0], k = clip(p, b, n2);
          if (k > 0) { ctx.fillStyle = C.hatch(ctx, U.orange); ctx.fillRect(X(b), y - 8, (X(n2) - X(b)) * k, 16); }
        });
        G.inputs.forEach(([t]) => { if (p >= t) { ctx.beginPath(); ctx.arc(X(t + 0.25), y + 20, 4, 0, Math.PI * 2); ctx.fillStyle = auto ? U.blue : U.orange; ctx.fill(); } });
        if (p >= G.T) C.event(ctx, X(G.T), y - 14, y + 12, '끝', U.strong);
      },
    });
  });

  // ---------- /loop ----------
  const RUNS = [[0, 0, 1], [5, 5, 2], [10, 11.4, 4], [15, 15, 5], [20, 20, 5]];
  const mm = (u) => `${String(Math.floor(u)).padStart(2, '0')}:${String(Math.round((u % 1) * 60)).padStart(2, '0')}`;
  fast('claude-loop-ticks', 2, {
    height: 226, still: 10.5,
    frame: (ctx, w, h, time) => {
      const p = play(time, 22, 10.5);
      term(ctx, 0, 0, w, h - 2, 'claude');
      const rows = [{ at: 0, text: '> /loop 5m 배포 끝났는지 확인해줘', col: U.blue }];
      RUNS.forEach(([tk, at, n]) => {
        if (tk === 10) {
          rows.push({ at: 7.4, text: '> 그동안 README 오타도 고쳐줘', col: U.blue }, { at: 7.5, end: 11.2, run: '● 작업 중', text: '● 작업 끝', col: U.purple });
          rows.push({ at: 10, end: 11.4, wait: true, text: `[${mm(tk)}] 대기` });
        }
        rows.push({ at: at + 0.05, end: at + 1.4, run: `[${mm(at)}] 확인 중`, text: `[${mm(at)}] 배포 ${n}/5`, col: INK });
      });
      logRows(ctx, 14, 30, w - 28, p, rows, 19);
    },
  });
  vary('claude-loop-ticks', 3, {
    height: 330, still: 10.5,
    frame: (ctx, w, h, time) => {
      const p = play(time, 22, 10.5), Y = (t) => 44 + t * 12.6;
      const X = seqCols(ctx, w, ['타이머', 'Claude', '배포'], h - 4);
      const kb = clip(p, 7.4, 11.2);
      act(ctx, X(1), Y(7.4), lerp(Y(7.4), Y(11.2), kb), U.purple);
      if (kb > 0.3) C.text(ctx, '다른 작업', X(1) + 12, Y(9.3), { size: 11, weight: 700, color: U.purple, base: 'middle' });
      RUNS.forEach(([tk, at, n]) => {
        smsg(ctx, X, 0, 1, Y(tk), `${tk}분`, U.blue, clip(p, tk, tk + 0.3));
        if (at > tk) {
          const k = clip(p, tk + 0.3, at);
          if (k > 0) { ctx.fillStyle = C.hatch(ctx, U.orange); ctx.fillRect(X(1) - 18, Y(tk), 8, (Y(at) - Y(tk)) * k); }
        }
        act(ctx, X(1), Y(at), lerp(Y(at), Y(at + 1.4), clip(p, at, at + 1.4)), U.blue);
        smsg(ctx, X, 2, 1, Y(at + 1.4), `${n}/5`, INK, clip(p, at + 1.1, at + 1.4), true);
      });
    },
  });
  vary('claude-loop-ticks', 4, {
    height: 196, still: 10.5,
    frame: (ctx, w, h, time) => {
      const p = play(time, 22, 10.5), cx = Math.min(100, w * 0.3), cy = 98, r = 68;
      const A = (u) => -Math.PI / 2 + (u / 20) * Math.PI * 2;
      ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.strokeStyle = U.grid; ctx.lineWidth = 10; ctx.stroke();
      if (p > 7.4) { ctx.beginPath(); ctx.arc(cx, cy, r, A(7.4), A(Math.min(p, 11.2))); ctx.strokeStyle = U.purple; ctx.lineWidth = 10; ctx.stroke(); }
      if (p > 10) { ctx.save(); ctx.setLineDash([3, 3]); ctx.beginPath(); ctx.arc(cx, cy, r - 14, A(10), A(Math.min(p, 11.4))); ctx.strokeStyle = U.orange; ctx.lineWidth = 3; ctx.stroke(); ctx.restore(); }
      [0, 5, 10, 15].forEach((u) => {
        const a = A(u);
        C.text(ctx, `${u}분`, cx + Math.cos(a) * (r + 18), cy + Math.sin(a) * (r + 16), { size: 11, color: U.muted, align: 'center', base: 'middle' });
      });
      RUNS.forEach(([, at]) => { if (p >= at) { const a = A(at); ctx.beginPath(); ctx.arc(cx + Math.cos(a) * r, cy + Math.sin(a) * r, 6, 0, Math.PI * 2); ctx.fillStyle = U.blue; ctx.fill(); ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.stroke(); } });
      const a = A(Math.min(p, 21.4));
      C.line(ctx, [[cx, cy], [cx + Math.cos(a) * (r - 22), cy + Math.sin(a) * (r - 22)]], U.strong, 2.5);
      const n = RUNS.filter(([, at]) => p >= at + 1.4).reduce((m, [, , k]) => k, 0);
      big(ctx, '배포', `${n}/5`, cx + r + 46, 70, U.blue);
    },
  });

  // ---------- /q ----------
  const QROWS = {
    false: [
      { at: 0, text: '> 로그인 500 에러 고쳐줘', col: U.blue },
      { at: 1, end: 3.5, run: '● 버그 수정 중', text: '● 버그 수정 (중단)', col: U.blue },
      { at: 3.5, text: '> 테스트도 추가해줘', col: U.purple },
      { at: 3.6, end: 5, run: '● 테스트 작성 중', text: '● 테스트 작성', col: U.purple },
      { at: 5, text: '> 끝나면 커밋해줘', col: INK },
      { at: 5.1, end: 6, run: '● 커밋 중', text: '● 커밋 (수정 전)', col: RED, hi: RED },
      { at: 6, end: 9, run: '● 버그 수정 계속', text: '● 버그 수정 끝', col: U.blue },
    ],
    true: [
      { at: 0, text: '> 로그인 500 에러 고쳐줘', col: U.blue },
      { at: 1, end: 6.5, run: '● 버그 수정 중', text: '● 버그 수정 끝', col: U.blue },
      { at: 6.6, text: '> 테스트도 추가해줘', col: U.purple },
      { at: 7, end: 8.5, run: '● 테스트 작성 중', text: '● 테스트 작성 끝', col: U.purple },
      { at: 8.6, text: '> 끝나면 커밋해줘', col: INK },
      { at: 9, end: 10, run: '● 커밋 중', text: '● 커밋 끝', col: INK },
    ],
  };
  [['claude-queue-direct', false], ['claude-queue-queued', true]].forEach(([id, queued]) => {
    fast(id, 2, {
      height: 256, still: 11,
      frame: (ctx, w, h, time) => {
        const p = play(time, 11, 11);
        term(ctx, 0, 0, w, h - 2, 'claude');
        logRows(ctx, 14, 30, w - 28, p, QROWS[queued]);
        // Input line at the bottom, with the queue above it.
        const yi = h - 24;
        C.line(ctx, [[10, yi - 14], [w - 10, yi - 14]], U.grid, 1);
        const typing = queued ? [[2, 3, '/q 테스트도 추가해줘'], [3, 4, '/q 끝나면 커밋해줘']] : [[2.5, 3.5, '테스트도 추가해줘'], [4, 5, '끝나면 커밋해줘']];
        const cur = typing.find(([a, b]) => p >= a && p < b);
        mtext(ctx, `> ${cur ? cur[2].slice(0, Math.ceil(cur[2].length * clip(p, cur[0], cur[1] - 0.2))) : ''}`, 14, yi, U.blue, { weight: 600 });
        if (queued) {
          let x = 14;
          [[3, 6.6, '테스트도 추가해줘'], [4, 8.6, '끝나면 커밋해줘']].filter(([a, b]) => p >= a && p < b)
            .forEach(([, , t]) => { x += C.tag(ctx, x, yi - 44, t, 'info') + 6; });
        }
      },
    });
    vary(id, 3, {
      height: 270, still: 11,
      frame: (ctx, w, h, time) => {
        const p = play(time, 11, 11), Y = (t) => 46 + t * 20;
        const X = seqCols(ctx, w, queued ? ['사용자', '대기열', 'Claude'] : ['사용자', 'Claude'], h - 4), c = queued ? 2 : 1;
        smsg(ctx, X, 0, c, Y(0.6), '로그인 500 에러 고쳐줘', U.blue, clip(p, 0.3, 0.8));
        if (!queued) {
          [[1, 3.5, U.blue], [3.5, 5, U.purple], [5, 6, RED], [6, 9, U.blue]].forEach(([a, b, col]) => act(ctx, X(1), Y(a), lerp(Y(a), Y(b), clip(p, a, b)), col));
          smsg(ctx, X, 0, 1, Y(3.4), '테스트도 추가해줘', U.purple, clip(p, 3, 3.4));
          smsg(ctx, X, 0, 1, Y(4.9), '끝나면 커밋해줘', INK, clip(p, 4.5, 4.9));
          if (p >= 6) C.text(ctx, '수정 중 커밋', X(1) + 12, Y(5.5), { size: 12, weight: 700, color: RED, base: 'middle' });
          return;
        }
        smsg(ctx, X, 0, 1, Y(2.6), '/q 테스트도 추가해줘', U.purple, clip(p, 2.2, 2.6));
        smsg(ctx, X, 0, 1, Y(3.6), '/q 끝나면 커밋해줘', INK, clip(p, 3.2, 3.6));
        [[1, 6.5, U.blue], [7, 8.5, U.purple], [9, 10, INK]].forEach(([a, b, col]) => act(ctx, X(2), Y(a), lerp(Y(a), Y(b), clip(p, a, b)), col));
        smsg(ctx, X, 1, 2, Y(6.8), '테스트도 추가해줘', U.purple, clip(p, 6.5, 6.8), true);
        smsg(ctx, X, 1, 2, Y(8.8), '끝나면 커밋해줘', INK, clip(p, 8.5, 8.8), true);
        const n = [[2.6, 6.8], [3.6, 8.8]].filter(([a, b]) => p >= a && p < b).length;
        if (n) C.text(ctx, `${n}개`, X(1) + 10, Y(4.8), { size: 11, weight: 700, color: U.muted, base: 'middle' });
      },
    });
    vary(id, 4, {
      height: 132, still: 11,
      frame: (ctx, w, h, time) => {
        const p = play(time, 11, 11);
        const steps = queued ? [[1, '버그 수정', U.blue], [7, '테스트', U.purple], [9, '커밋', INK]]
          : [[1, '버그 수정', U.blue], [3.5, '테스트', U.purple], [5, '커밋', RED], [6, '버그 수정', U.blue]];
        const turns = queued ? [1, 7, 9].filter((t) => p >= t).length : (p >= 1 ? 1 : 0);
        big(ctx, '턴', `${turns}`, 0, 20, U.blue);
        C.text(ctx, '실행 순서', 0, 82, { size: 12, weight: 600, color: U.muted, base: 'middle' });
        let x = 0;
        const y = 112;
        steps.forEach(([t, s, col], i) => {
          const k = clip(p, t, t + 0.3);
          if (k <= 0) return;
          if (i) C.arrow(ctx, [[x - 13, y], [x - 3, y]], k, U.muted, { width: 1.2 });
          const cw = tagW(ctx, s, x, y, col, k, col === RED);
          if (col === RED && p >= 6) C.text(ctx, '수정 중', x + cw / 2, y - 22, { size: 11, weight: 700, color: RED, align: 'center', base: 'middle' });
          x += cw + 16;
        });
      },
    });
  });

  // ---------- base session fork ----------
  // Context cells after task r: one long session keeps adding; the fork starts each task from the 3 base cells.
  const ADD = [4, 5, 5, 5], COLS = [U.blue, U.purple, U.blue, U.purple], S = (r) => 0.9 + (r - 1) * 2.1;
  [['claude-cbase-long', false], ['claude-cbase-fork', true]].forEach(([id, fork]) => {
    // fill(r, p): cells in task r's window at playhead p, and whether it got summarized.
    const fill = (r, p) => {
      const before = fork ? 3 : 3 + ADD.slice(0, r - 1).reduce((a, b) => a + b, 0), s = S(r);
      const grown = before + ADD[r - 1] * clip(p, s + 0.6, s + 1.6);
      if (fork || r < 4) return { n: grown, sum: false };
      if (p < s + 1.8) return { n: Math.min(20, before + ADD[3] * clip(p, s + 0.6, s + 1.4)), sum: false, full: p >= s + 1.2 };
      return { n: lerp(20, 5, ease(p, s + 1.8, s + 2.4)) + ADD[3] * clip(p, s + 2.4, s + 3.2), sum: true };
    };
    vary(id, 2, {
      height: 232, still: 11,
      frame: (ctx, w, h, time) => {
        const p = play(time, 11, 11), lh = 8, top = 34;
        const doc = (ctx, x, y, dw, name, lines, { red = false, sumN = 0, k = 1 } = {}) => {
          ctx.globalAlpha = k;
          C.box(ctx, x, y, dw, 20 * lh + top + 6, { stroke: red ? RED : U.grid, r: 6 });
          mtext(ctx, name, x + dw / 2, y + 13, U.muted, { size: 11, align: 'center' });
          C.line(ctx, [[x, y + 25.5], [x + dw, y + 25.5]], U.grid, 1);
          if (sumN) { ctx.fillStyle = C.hatch(ctx, U.muted); ctx.fillRect(x + 6, y + top, dw - 12, sumN * lh - 2); }
          lines.forEach((c, i) => { ctx.fillStyle = c; ctx.fillRect(x + 6, y + top + (sumN + i) * lh, (dw - 12) * (0.55 + ((i * 37) % 40) / 100), lh - 3); });
          ctx.globalAlpha = 1;
        };
        const baseLines = [U.now, U.now, U.now];
        if (!fork) {
          const dw = Math.min(150, w * 0.42), x = (w - dw) / 2;
          let lines = [...baseLines], sumN = 0, red = false;
          const add = (n, col) => { lines = lines.concat(Array(Math.floor(n + 0.001)).fill(col)); };
          for (let r = 1; r <= 3; r++) if (p >= S(r)) add(ADD[r - 1] * clip(p, S(r) + 0.6, S(r) + 1.6), COLS[r - 1]);
          const s4 = S(4);
          if (p >= s4 && p < s4 + 1.8) { add(3 * clip(p, s4 + 0.6, s4 + 1.2), COLS[3]); red = p >= s4 + 1.2; }
          if (p >= s4 + 1.8) {
            const kz = ease(p, s4 + 1.8, s4 + 2.4);
            sumN = Math.round(lerp(20, 5, kz));
            lines = [];
            if (kz >= 1) add(5 * clip(p, s4 + 2.4, s4 + 3.2), COLS[3]);
          }
          doc(ctx, x, 4, dw, 'a1f3.jsonl', lines.slice(0, 20), { red, sumN });
          if (sumN) C.text(ctx, '요약', x + dw + 8, 4 + top + sumN * lh / 2, { size: 11, weight: 700, color: U.muted, base: 'middle' });
          const cur = [1, 2, 3, 4].filter((r) => p >= S(r)).pop();
          if (cur) C.text(ctx, `작업 ${cur}`, x - 10, 4 + top + 4, { size: 12, weight: 700, color: COLS[cur - 1], align: 'right', base: 'middle' });
          return;
        }
        const gap = 8, dw = (w - gap * 4) / 5;
        doc(ctx, 0, 4, dw, 'base', baseLines);
        for (let r = 1; r <= 4; r++) {
          if (p < S(r)) continue;
          const x = r * (dw + gap), kc = ease(p, S(r), S(r) + 0.6);
          if (kc < 1) { ctx.globalAlpha = 0.6; baseLines.forEach((c, i) => { ctx.fillStyle = c; ctx.fillRect(lerp(6, x + 6, kc), 4 + top + i * lh, (dw - 12) * 0.6, lh - 3); }); ctx.globalAlpha = 1; }
          const n = Math.floor(fill(r, p).n + 0.001);
          doc(ctx, x, 4, dw, `작업 ${r}`, kc < 1 ? [] : baseLines.concat(Array(Math.max(0, n - 3)).fill(COLS[r - 1])));
        }
      },
    });
    vary(id, 3, {
      height: 170, still: 11,
      frame: (ctx, w, h, time) => {
        const p = play(time, 11, 11), R = (n) => 7 + n * 1.15, cy = 84;
        const node = (x, y, n, col, label, { sum = 0, red = false } = {}) => {
          const r = R(n);
          ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fillStyle = SOFT[col] || '#f1f3f5'; ctx.fill();
          ctx.strokeStyle = red ? RED : col; ctx.lineWidth = red ? 2.5 : 1.5; ctx.stroke();
          if (sum) { ctx.beginPath(); ctx.arc(x, y, R(sum), 0, Math.PI * 2); ctx.fillStyle = C.hatch(ctx, U.muted); ctx.fill(); }
          C.text(ctx, label, x, y + r + 13, { size: 11, weight: 600, color: U.text, align: 'center', base: 'middle' });
        };
        if (!fork) {
          const xs = [0, 1, 2, 3, 4].map((i) => 24 + i * ((w - 54) / 4));
          node(xs[0], cy, 3, U.now, '시작');
          for (let r = 1; r <= 4; r++) {
            if (p < S(r)) break;
            C.arrow(ctx, [[xs[r - 1] + R(3), cy], [xs[r] - R(7), cy]], clip(p, S(r), S(r) + 0.5), U.muted, { width: 1.4 });
            const f = fill(r, p);
            node(xs[r], cy, Math.min(20, f.n), COLS[r - 1], `작업 ${r}`, { red: !!f.full && !f.sum, sum: f.sum ? Math.min(5, f.n) : 0 });
          }
          return;
        }
        const bx = 28, xs = w - 74, ys = [0, 1, 2, 3].map((i) => 20 + i * 40);
        node(bx, cy, 3, U.now, 'base');
        for (let r = 1; r <= 4; r++) {
          if (p < S(r)) continue;
          C.arrow(ctx, [[bx + R(3), cy], [xs - R(8) - 2, ys[r - 1]]], clip(p, S(r), S(r) + 0.5), U.muted, { width: 1.4 });
          const r0 = R(fill(r, p).n);
          ctx.beginPath(); ctx.arc(xs, ys[r - 1], r0, 0, Math.PI * 2); ctx.fillStyle = SOFT[COLS[r - 1]]; ctx.fill(); ctx.strokeStyle = COLS[r - 1]; ctx.lineWidth = 1.5; ctx.stroke();
          C.text(ctx, `작업 ${r}`, xs + R(8) + 8, ys[r - 1], { size: 11, weight: 600, color: U.text, base: 'middle' });
        }
      },
    });
    vary(id, 4, {
      height: 170, still: 11,
      frame: (ctx, w, h, time) => {
        const p = play(time, 11, 11), cur = [1, 2, 3, 4].filter((r) => p >= S(r)).pop() || 0;
        const f = cur ? fill(cur, p) : { n: 3 * clip(p, 0, 0.6) }, pct = Math.round((f.n / 20) * 100);
        const red = !!f.full && !f.sum;
        gauge(ctx, w / 2, 118, 86, f.n / 20, red ? RED : f.sum ? U.muted : U.blue, `${pct}%`, cur ? `작업 ${cur}${f.sum ? ' (요약됨)' : ''}` : '시작');
        for (let r = 1; r <= 4; r++) {
          if (p < S(r) + 1.6) continue;
          const v = fork ? 3 + ADD[r - 1] : r < 4 ? 3 + ADD.slice(0, r).reduce((a, b) => a + b, 0) : (p >= S(4) + 3.2 ? 10 : 20);
          C.text(ctx, `${Math.round(v * 5)}%`, w / 2 - 90 + (r - 1) * 60, 160, { size: 11, weight: 700, color: v >= 20 ? RED : U.muted, align: 'center', base: 'middle' });
        }
      },
    });
  });

  // ---------- ponytail ----------
  const RUNG = ['안 만들기', '이미 있는 코드', '표준 라이브러리, 플랫폼 기능', '설치된 의존성', '한 줄', '최소 코드 + 테스트'];
  const ARR = (i) => 0.9 + i * 1.1;
  fast('claude-ponytail-ladder', 2, {
    height: 196, still: 7,
    frame: (ctx, w, h, time) => {
      const p = play(time, 7, 7);
      term(ctx, 0, 0, w, h - 2, 'claude');
      logRows(ctx, 14, 30, w - 28, p, [
        { at: 0, text: '> 배열 중복 제거하는 함수 만들어줘', col: U.blue },
        { at: ARR(0) - 0.3, end: ARR(0) + 0.3, run: '  안 만들기', text: '✗ 안 만들기', col: U.muted },
        { at: ARR(1) - 0.3, end: ARR(1) + 0.3, run: '  이미 있는 코드', text: '✗ 이미 있는 코드', col: U.muted },
        { at: ARR(2) - 0.3, end: ARR(2) + 0.3, run: '  표준 라이브러리', text: '✓ 표준 라이브러리, 플랫폼 기능', col: U.accent },
        { at: ARR(2) + 0.6, text: '  [...new Set(arr)]', col: U.accent, hi: U.blue },
        { at: ARR(2) + 1.2, text: '  의존성, 한 줄, 최소 코드 건너뜀', col: U.now },
      ], 22);
    },
  });
  const tag0 = (ctx, s, x, y, col) => {
    ctx.font = U.font(11, 700);
    const cw = ctx.measureText(s).width + 14;
    ctx.beginPath(); ctx.roundRect(x, y - 11, cw, 22, 6); ctx.fillStyle = '#fff'; ctx.fill(); ctx.strokeStyle = col; ctx.lineWidth = 1; ctx.stroke();
    C.text(ctx, s, x + cw / 2, y + 0.5, { size: 11, weight: 700, color: col, align: 'center', base: 'middle' });
  };
  vary('claude-ponytail-ladder', 3, {
    height: 236, still: 7,
    frame: (ctx, w, h, time) => {
      const p = play(time, 7, 7), g = 10, bw = (w - 2 * g) / 3, by = 54, bh = 40;
      const short = ['안 만들기', '이미 있는 코드', '표준 라이브러리'];
      tag0(ctx, '배열 중복 제거하는 함수 만들어줘', 0, 16, U.blue);
      C.arrow(ctx, [[bw / 2, 28], [bw / 2, by - 2]], clip(p, 0.2, 0.7), U.blue, { width: 1.6 });
      short.forEach((s, i) => {
        const x = i * (bw + g), done = p >= ARR(i) + 0.4, hit = i === 2 && done;
        C.box(ctx, x, by, bw, bh, { fill: hit ? U.accentSoft : '#fff', stroke: hit ? U.accent : U.grid, r: 6 });
        C.text(ctx, s, x + bw / 2, by + bh / 2 + 0.5, { size: 12, weight: 600, color: U.text, align: 'center', base: 'middle' });
        if (done && i < 2) { C.text(ctx, '✗', x + bw - 10, by + 10, { size: 11, weight: 700, color: U.muted, align: 'center', base: 'middle' }); C.arrow(ctx, [[x + bw, by + bh / 2], [x + bw + g, by + bh / 2]], clip(p, ARR(i) + 0.4, ARR(i + 1) - 0.2), U.blue, { width: 1.6 }); }
        if (hit) C.text(ctx, '✓', x + bw - 10, by + 10, { size: 12, weight: 700, color: U.accent, align: 'center', base: 'middle' });
      });
      const kr = clip(p, ARR(2) + 0.5, ARR(2) + 1);
      if (kr > 0) {
        const x = 2 * (bw + g) + bw / 2;
        C.arrow(ctx, [[x, by + bh], [x, 128]], kr, U.accent, { width: 1.6 });
        ctx.globalAlpha = kr;
        mtext(ctx, '[...new Set(arr)]', w - 2, 142, U.accent, { size: 12, weight: 700, align: 'right' });
        ctx.globalAlpha = 1;
      }
      const k3 = clip(p, ARR(2) + 1, ARR(2) + 1.5);
      if (k3 > 0) {
        ctx.globalAlpha = k3;
        ['설치된 의존성', '한 줄', '최소 코드'].forEach((s, i) => {
          const x = i * (bw + g);
          C.box(ctx, x, 182, bw, 34, { dash: [3, 3], r: 6 });
          C.text(ctx, s, x + bw / 2, 199.5, { size: 11, color: U.muted, align: 'center', base: 'middle' });
        });
        ctx.globalAlpha = 1;
      }
    },
  });
  vary('claude-ponytail-ladder', 4, {
    height: 120, still: 7,
    frame: (ctx, w, h, time) => {
      const p = play(time, 7, 7), done = p >= ARR(2) + 0.6;
      big(ctx, '새 코드', done ? '1줄' : '-', 0, 20, U.accent);
      const L = 110, cw = Math.min(40, (w - L - 4) / 6 - 6);
      C.text(ctx, '따진 칸', L, 20, { size: 12, weight: 600, color: U.muted, base: 'middle' });
      RUNG.forEach((s, i) => {
        const x = L + i * (cw + 6), y = 44, on = p >= ARR(i) + 0.4 && i <= 2, skip = i > 2 && done;
        C.box(ctx, x, y, cw, cw, { fill: on ? (i === 2 ? U.accentSoft : U.cell) : '#fff', stroke: on && i === 2 ? U.accent : U.grid, dash: skip ? [3, 3] : null, r: 4 });
        if (on) C.text(ctx, i === 2 ? '✓' : '✗', x + cw / 2, y + cw / 2 + 0.5, { size: 13, weight: 700, color: i === 2 ? U.accent : U.muted, align: 'center', base: 'middle' });
      });
      if (done) mtext(ctx, '[...new Set(arr)]', L, 44 + cw + 18, U.accent, { size: 12, weight: 700 });
    },
  });

  // ---------- /subtask x3 ----------
  // Same timings as v1: [name, prompt, launched at, done at]. Each subagent copies the 4-cell conversation and reads 3 files.
  const SUBS = [['로그인 흐름', '로그인 처리 흐름 정리해줘', 0.3, 5.0], ['결제 실패', '결제 실패 원인 찾아줘', 0.9, 6.3], ['느린 쿼리', '느린 쿼리 찾아줘', 1.5, 7.4]];
  const done = (p) => SUBS.filter(([, , , b]) => p >= b + 0.5).length;
  const subN = (p, [, , a, b]) => 4 * clip(p, a + 0.3, a + 0.6) + 9 * clip(p, a + 0.8, b);
  fast('claude-subagent-delegate', 2, {
    height: 268, still: 9.4,
    frame: (ctx, w, h, time) => {
      const p = play(time, 9.4, 9.4);
      term(ctx, 0, 0, w, h - 2, '메인 세션');
      const rows = [];
      SUBS.forEach(([name, prompt, a]) => rows.push({ at: a - 0.3, text: `> /subtask ${prompt}`, col: U.blue }));
      SUBS.forEach(([name, , , b]) => rows.push({ at: b + 0.5, text: `● subtask 결과: ${name}`, col: U.purple }));
      logRows(ctx, 14, 30, w - 28, p, rows);
      // Panel under the prompt: one line per running subagent with its own window.
      const py = h - 96;
      C.line(ctx, [[10, py - 8], [w - 10, py - 8]], U.grid, 1);
      SUBS.forEach(([name, , a, b], i) => {
        if (p < a) return;
        const y = py + i * 20, fin = p >= b + 0.5, n = Math.floor(subN(p, SUBS[i]) + 0.001);
        ctx.globalAlpha = fin ? 0.45 : 1;
        mtext(ctx, `${fin ? '✓' : '◐'} ${name}`, 14, y, fin ? U.muted : U.purple, { size: 11, weight: 700 });
        meter(ctx, Math.max(120, w * 0.4), y - 4, w - 28 - Math.max(106, w * 0.4 - 14), n, U.purple);
        ctx.globalAlpha = 1;
      });
      const m = 4 + done(p);
      meter(ctx, 14, h - 24, w - 28, m, U.blue, `메인 창 ${m}/20`);
    },
  });
  vary('claude-subagent-delegate', 3, {
    height: 300, still: 9.4,
    frame: (ctx, w, h, time) => {
      const p = play(time, 9.4, 9.4), Y = (t) => 48 + t * 26;
      const X = seqCols(ctx, w, ['메인', ...SUBS.map(([n]) => n)], h - 4);
      SUBS.forEach(([, , a, b], i) => {
        smsg(ctx, X, 0, i + 1, Y(a + 0.3), i ? '' : '대화+작업', U.purple, clip(p, a, a + 0.3));
        act(ctx, X(i + 1), Y(a + 0.3), lerp(Y(a + 0.3), Y(b), clip(p, a + 0.3, b)), U.purple);
        smsg(ctx, X, i + 1, 0, Y(b + 0.4), '결과', U.purple, clip(p, b, b + 0.4), true);
      });
    },
  });
  vary('claude-subagent-delegate', 4, {
    height: 170, still: 9.4,
    frame: (ctx, w, h, time) => {
      const p = play(time, 9.4, 9.4), n = 4 + done(p), run = SUBS.filter(([, , a, b]) => p >= a && p < b + 0.5).length;
      gauge(ctx, w / 2, 118, 86, n / 20, U.blue, `${n * 5}%`, '메인 세션 창');
      C.text(ctx, `subtask 실행 ${run}  완료 ${done(p)}`, w / 2, 158, { size: 12, weight: 700, color: U.purple, align: 'center', base: 'middle' });
    },
  });
})();
