// Claude Code habits: /goal, /loop, /q, cbase, ponytail. Each figure stands alone and reads without the text.
(() => {
  const U = hwa.ui, C = hwa.cv;
  const clip = (t, a, b) => Math.max(0, Math.min(1, (t - a) / (b - a)));
  const ease = (t, a, b) => hwa.smooth((t - a) / (b - a));
  const lerp = (a, b, k) => a + (b - a) * k;
  // Playhead: runs 0..T over sec seconds, then holds the last frame for hold seconds.
  const play = (time, T, sec, hold = 2.6) => Math.min((time % (sec + hold)) / sec, 1) * T;
  const fig = (id, o) => document.querySelectorAll(`[data-figure="${id}"]`).forEach((root) => hwa.scene(root, o));
  const RED = U.tones.bad[1], INK = '#495057';
  const SOFT = { [U.blue]: '#e7f5ff', [U.purple]: '#f3f0ff', [INK]: '#f1f3f5' };
  const lane = (ctx, name, y, L, R) => {
    C.text(ctx, name, 0, y, { size: 11, weight: 600, color: U.text, base: 'middle' });
    C.line(ctx, [[L, y], [R, y]], U.grid, 1);
  };
  // Outlined chip; align says where x sits on the chip.
  const tag = (ctx, s, x, y, col, k = 1, { fill = '#fff', align = 'center', w, font } = {}) => {
    if (k <= 0) return 0;
    ctx.font = font || U.font(11, 700);
    const cw = w || ctx.measureText(s).width + 14;
    const x0 = align === 'center' ? x - cw / 2 : align === 'right' ? x - cw : x;
    // A prompt wider than a fixed-width tag wraps at the space nearest the middle.
    let lines = [s];
    if (w && ctx.measureText(s).width > w - 10 && s.includes(' ')) {
      const sp = [...s].map((c, i) => (c === ' ' ? i : -1)).filter((i) => i > 0);
      const cut = sp.reduce((a, b) => (Math.abs(b - s.length / 2) < Math.abs(a - s.length / 2) ? b : a));
      lines = [s.slice(0, cut), s.slice(cut + 1)];
    }
    const th = lines.length > 1 ? 36 : 22;
    ctx.save();
    ctx.globalAlpha = Math.min(1, k);
    ctx.beginPath(); ctx.roundRect(x0, y - th / 2, cw, th, 6);
    ctx.fillStyle = fill; ctx.fill(); ctx.strokeStyle = col; ctx.lineWidth = 1; ctx.stroke();
    ctx.fillStyle = col; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    lines.forEach((l, i) => ctx.fillText(l, x0 + cw / 2, y + 0.5 + (i - (lines.length - 1) / 2) * 14));
    ctx.restore();
    return cw;
  };
  const dot = (ctx, x, y, col, r = 5) => { ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fillStyle = col; ctx.fill(); };
  const bar = (ctx, x, y, w, h, col) => { ctx.fillStyle = SOFT[col] || '#fff'; ctx.fillRect(x, y, w, h); ctx.strokeStyle = col; ctx.lineWidth = 1; ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1); };

  // /goal: the same three turns, with a person typing again between them, or a judge model checking the goal.
  const goalFig = (id, auto) => fig(id, {
    height: auto ? 200 : 150, still: 9.6,
    frame: (ctx, w, h, time, say) => {
      const p = play(time, 16, 9.6), L = 58, R = w - 8, X = (u) => L + (u / 16) * (R - L);
      const yU = 26, yC = 78, yJ = 132;
      lane(ctx, '사용자', yU, L, R);
      lane(ctx, 'Claude', yC, L, R);
      if (auto) lane(ctx, '판정', yJ, L, R);
      const turns = auto ? [[0.5, 3.5], [4.1, 7.1], [7.7, 10.7]] : [[0.5, 3.5], [6.5, 9.5], [12.5, 15.5]];
      const res = [['실패 3', RED], ['실패 1', RED], ['통과', U.strong]];
      const send = (u, k) => C.arrow(ctx, [[X(u), yU + 12], [X(u), yC - 15]], k, U.blue, { width: 1.6 });
      const first = auto ? '/goal test/auth 테스트 전부 통과' : '깨진 테스트 고쳐줘';
      ctx.font = U.font(11, 700);
      // The first prompt must end before the next prompt's tag; past that it wraps onto two lines.
      const room = auto ? R - L : X(turns[1][0]) - L - 52, fw = ctx.measureText(first).width + 14;
      tag(ctx, first, L, yU, U.blue, clip(p, 0, 0.3), { align: 'left', w: fw > room ? Math.max(room, fw / 2 + 14) : undefined });
      send(0.5, clip(p, 0.2, 0.5));
      turns.forEach(([a, b], i) => {
        const k = clip(p, a, b);
        if (k > 0) {
          bar(ctx, X(a), yC - 13, Math.max(2, (X(b) - X(a)) * k), 26, U.blue);
          const [s, col] = p >= b ? res[i] : [`턴 ${i + 1}`, U.blue];
          if (k > 0.5) C.text(ctx, s, (X(a) + X(b)) / 2, yC + 0.5, { size: 11, weight: 700, color: col, align: 'center', base: 'middle' });
        }
        if (i === 2) return;
        const n = turns[i + 1][0];
        if (!auto) {
          // Claude has stopped; nothing runs until a person reads the result and types again.
          const kw = clip(p, b, n);
          if (kw > 0) {
            const x0 = X(b) + 2, ww = (X(n) - 2 - x0) * kw;
            ctx.fillStyle = C.hatch(ctx, U.orange); ctx.fillRect(x0, yC - 7, ww, 14);
            ctx.strokeStyle = U.orange; ctx.lineWidth = 1; ctx.strokeRect(x0 + 0.5, yC - 6.5, ww - 1, 13);
          }
          tag(ctx, '마저 고쳐줘', X(n), yU, U.blue, clip(p, n - 1, n - 0.6));
          send(n, clip(p, n - 0.6, n));
        } else {
          C.arrow(ctx, [[X(b), yC + 14], [X(b), yJ - 12]], clip(p, b, b + 0.25), U.purple, { width: 1.4 });
          C.arrow(ctx, [[X(n), yJ - 12], [X(n), yC + 14]], clip(p, b + 0.35, n), U.purple, { width: 1.4 });
        }
      });
      if (auto) turns.forEach(([, b], i) => tag(ctx, i < 2 ? '아직' : '달성', X(b), yJ, i < 2 ? U.orange : U.strong, clip(p, b + 0.15, b + 0.45)));
      const T = auto ? 11.3 : 15.5;
      C.stamp(ctx, X(8), h - 18, auto ? '사람 입력 1번' : '사람 입력 3번', auto ? 'info' : 'warn', clip(p, T, T + 0.4));
      say(auto ? '/goal을 걸면 턴마다 판정 모델이 아직이라고 답해 Claude가 이어서 돌고, 통과하면 멈춘다. 사람 입력은 한 번이다.'
        : '/goal 없이는 턴이 끝날 때마다 Claude가 멈추고 사람이 다시 입력해야 다음 턴이 돈다. 사람 입력은 세 번이다.');
    },
  });
  goalFig('claude-goal-manual', false);
  goalFig('claude-goal-auto', true);

  // /loop: a timer fires every 5 minutes; a tick that lands while Claude is busy waits for the turn to end.
  fig('claude-loop-ticks', {
    height: 176, still: 10.5,
    frame: (ctx, w, h, time, say) => {
      const p = play(time, 22, 10.5), L = 58, R = w - 12, X = (u) => L + (u / 22) * (R - L);
      const yT = 56, yC = 122;
      C.pill(ctx, 0, 0, '/loop 5m 배포 끝났는지 확인해줘');
      lane(ctx, '타이머', yT, L, R);
      lane(ctx, 'Claude', yC, L, R);
      const kb = clip(p, 7.4, 11.2);
      if (kb > 0) {
        bar(ctx, X(7.4), yC - 13, (X(11.2) - X(7.4)) * kb, 26, U.purple);
        ctx.font = U.font(11, 700);
        // The label sits inside the bar when it fits, under it on a narrow screen.
        const inside = ctx.measureText('다른 작업').width < X(11.2) - X(7.4) - 6;
        if (kb > 0.6) C.text(ctx, '다른 작업', (X(7.4) + X(11.2)) / 2, inside ? yC + 0.5 : yC + 26, { size: 11, weight: 700, color: U.purple, align: 'center', base: 'middle' });
      }
      const runs = [[0, 0], [5, 5], [10, 11.4], [15, 15], [20, 20]];
      runs.forEach(([tk, at]) => {
        const on = p >= tk;
        ctx.beginPath(); ctx.arc(X(tk), yT, 4.5, 0, Math.PI * 2);
        ctx.fillStyle = on ? U.blue : '#fff'; ctx.fill(); ctx.strokeStyle = on ? U.blue : U.now; ctx.lineWidth = 1.2; ctx.stroke();
        C.text(ctx, `${tk}분`, X(tk), yT - 15, { size: 11, color: on ? U.blue : U.muted, align: 'center', base: 'middle' });
        if (at > tk) {
          const yw = yC - 24;
          const kw = clip(p, tk + 0.2, at);
          if (p >= tk) C.line(ctx, [[X(tk), yT + 6], [X(tk), lerp(yT + 6, yw, clip(p, tk, tk + 0.2))]], U.blue, 1.5);
          if (kw > 0) {
            ctx.save(); ctx.setLineDash([3, 3]);
            C.line(ctx, [[X(tk), yw], [lerp(X(tk), X(at), kw), yw]], U.orange, 1.6);
            ctx.restore();
            if (kw > 0.3) C.text(ctx, '대기', (X(tk) + X(at)) / 2 + 4, yw - 9, { size: 11, weight: 700, color: U.orange, align: 'center', base: 'middle' });
          }
          C.arrow(ctx, [[X(at), yw], [X(at), yC - 15]], clip(p, at - 0.1, at), U.blue, { width: 1.5 });
        } else C.arrow(ctx, [[X(tk), yT + 6], [X(tk), yC - 15]], clip(p, tk, tk + 0.3), U.blue, { width: 1.5 });
        const kr = clip(p, at, at + 1.4);
        if (kr > 0) bar(ctx, X(at), yC - 13, Math.max(2, (X(at + 1.4) - X(at)) * kr), 26, U.blue);
      });
      say('타이머가 5분마다 배포 확인을 돌린다. 10분 시점에는 Claude가 다른 작업 중이라 그 작업이 끝날 때까지 기다렸다가 돈다.');
    },
  });

  // /q: messages typed during a turn either land inside that turn, or wait in a queue and go one per turn end.
  const qFig = (id, queued) => fig(id, {
    height: 186, still: 11,
    frame: (ctx, w, h, time, say) => {
      const p = play(time, 11, 11), small = w < 480;
      const uw = small ? 100 : 150, qw = small ? 72 : 120, gap = small ? 8 : 24;
      const qx = uw + gap, cx = qx + qw + gap, cw = w - cx, bx = cx + 4, bu = (w - 2 - bx) / 8;
      const Y = [62, 108, 154], slotY = (i) => 90 + i * 30;
      C.card(ctx, { x: 0, y: 0, w: uw, h: 28, t: '사용자', size: 11 });
      C.card(ctx, { x: cx, y: 0, w: cw, h: 28, t: 'Claude', size: 11 });
      if (queued) {
        C.card(ctx, { x: qx, y: 0, w: qw, h: 28, t: '대기열', size: 11 });
        C.box(ctx, qx, 44, qw, 132, { fill: U.plot, dash: [3, 3] });
      }
      const M = [
        { t: '로그인 500 에러 고쳐줘', s: '', col: U.blue, at: 0 },
        { t: `${queued ? '/q ' : ''}테스트도 추가해줘`, s: small ? '테스트' : '테스트 추가', col: U.purple, at: queued ? 2 : 2.5 },
        { t: `${queued ? '/q ' : ''}끝나면 커밋해줘`, s: '커밋', col: INK, at: queued ? 3 : 4 },
      ];
      M.forEach((m, i) => tag(ctx, m.t, uw / 2, Y[i], m.col, clip(p, m.at, m.at + 0.3), { w: uw - 4 }));
      const fly = (from, to, a, b, col) => {
        const k = clip(p, a, b);
        C.arrow(ctx, [from, to], k, col, { width: 1.4 });
        if (k > 0 && k < 1) { const e = hwa.smooth(k); dot(ctx, lerp(from[0], to[0], e), lerp(from[1], to[1], e), col); }
      };
      const row = (r, segs) => {
        C.text(ctx, `턴 ${r + 1}`, bx, Y[r] - 18, { size: 11, weight: 600, color: U.text, base: 'middle' });
        C.box(ctx, bx, Y[r] - 9, w - 2 - bx, 18, { r: 3 });
        segs.forEach(([a, b, col, x0]) => {
          if (p <= a) return;
          ctx.fillStyle = col;
          ctx.fillRect(x0 + 1, Y[r] - 8, (Math.min(p, b) - a) * bu, 16);
        });
      };
      if (!queued) {
        const at = (t) => bx + (t - 1) * bu;
        fly([uw, Y[0]], [bx, Y[0]], 0.3, 1, U.blue);
        row(0, [[1, 3.5, U.blue], [3.5, 5, U.purple], [5, 6, INK], [6, 9, U.blue]].map(([a, b, c]) => [a, b, c, at(a)]));
        fly([uw, Y[1]], [at(3.5), Y[0] + 8], 2.8, 3.5, U.purple);
        fly([uw, Y[2]], [at(5), Y[0] + 8], 4.3, 5, INK);
        const k = clip(p, 9.3, 9.7);
        if (k > 0) {
          // The commit landed while the fix was still half done: the only out-of-line thing, so the only red.
          ctx.globalAlpha = k;
          ctx.fillStyle = U.tones.bad[0]; ctx.fillRect(at(5) + 1, Y[0] - 8, bu, 16);
          ctx.fillStyle = C.hatch(ctx, RED); ctx.fillRect(at(5) + 1, Y[0] - 8, bu, 16);
          ctx.strokeStyle = RED; ctx.lineWidth = 2; ctx.strokeRect(at(5) - 1, Y[0] - 11, bu + 2, 22);
          ctx.globalAlpha = 1;
        }
        say('그냥 입력한 테스트 추가와 커밋 요청이 버그 수정 턴 도중에 섞여 고치기 전에 커밋이 실행된다.');
        return;
      }
      fly([uw, Y[0]], [bx, Y[0]], 0.3, 1, U.blue);
      row(0, [[1, 6.5, U.blue, bx]]);
      fly([uw, Y[1]], [qx, slotY(0)], 2.3, 3, U.purple);
      fly([uw, Y[2]], [qx, slotY(1)], 3.3, 4, INK);
      if (p >= 3 && p < 6.5) tag(ctx, M[1].s, qx + qw / 2, slotY(0), U.purple, 1, { w: qw - 10, fill: SOFT[U.purple] });
      if (p >= 4 && p < 8.5) tag(ctx, M[2].s, qx + qw / 2, lerp(slotY(1), slotY(0), ease(p, 6.5, 7)), INK, 1, { w: qw - 10, fill: SOFT[INK] });
      if (p >= 6.5) { fly([qx + qw, slotY(0)], [bx, Y[1]], 6.5, 7, U.purple); row(1, [[7, 8.5, U.purple, bx]]); }
      if (p >= 8.5) { fly([qx + qw, slotY(0)], [bx, Y[2]], 8.5, 9, INK); row(2, [[9, 10, INK, bx]]); }
      say('/q로 넣은 지시는 대기열에 쌓였다가 턴이 끝날 때마다 하나씩 Claude로 넘어가 각자 한 턴이 된다.');
    },
  });
  qFig('claude-queue-direct', false);
  qFig('claude-queue-queued', true);

  // cbase: context window as 20 cells. One long session chains every task until it fills and gets summarized;
  // cbase copies the base session for each task, so every task starts from the same 3 cells.
  const cbFig = (id, fork) => fig(id, {
    height: 172, still: 11,
    frame: (ctx, w, h, time, say) => {
      const p = play(time, 11, 11), N = 20, L = 56, R = w - 4, cw = (R - L) / N;
      const rowY = (r) => 4 + r * 34, add = [4, 5, 5, 5], cols = [U.blue, U.purple, U.blue, U.purple];
      const base = ['b', 'b', 'b'];
      const content = [base];
      for (let r = 1; r <= 4; r++) content.push([...(fork ? base : content[r - 1]), ...Array(add[r - 1]).fill(r)]);
      const fillOf = (c) => (c === 'b' ? U.now : cols[c - 1]);
      const cells = (y, list, n = list.length, alpha = 1) => {
        ctx.globalAlpha = alpha;
        list.slice(0, Math.min(n, N)).forEach((c, i) => { ctx.fillStyle = fillOf(c); ctx.fillRect(L + i * cw + 1, y + 1, cw - 2, 20); });
        ctx.globalAlpha = 1;
      };
      const track = (y, stroke = U.grid) => { ctx.strokeStyle = stroke; ctx.lineWidth = stroke === U.grid ? 1 : 2; ctx.strokeRect(L + 0.5, y + 0.5, R - L - 1, 21); };
      const label = (s, y) => C.text(ctx, s, 0, y + 11, { size: 11, weight: 600, color: U.text, base: 'middle' });
      label(fork ? 'base' : '시작', rowY(0));
      track(rowY(0));
      cells(rowY(0), base, Math.floor(3 * clip(p, 0, 0.6) + 0.001));
      if (p >= 0.6) C.text(ctx, '규칙, 구조', L + cw * 3 + 8, rowY(0) + 11.5, { size: 11, weight: 600, color: U.muted, base: 'middle' });
      for (let r = 1; r <= 4; r++) {
        const s = 0.9 + (r - 1) * 2.1, y = rowY(r);
        if (p < s) continue;
        const src = fork ? 0 : r - 1, copy = fork ? base : content[r - 1], kc = ease(p, s, s + 0.6);
        label(`작업 ${r}`, y);
        if (kc < 1) { cells(lerp(rowY(src), y, kc), copy, copy.length, 0.55); track(y); continue; }
        const over = !fork && r === 4;
        if (!over) {
          track(y);
          cells(y, content[r], copy.length + Math.floor(add[r - 1] * clip(p, s + 0.6, s + 1.6) + 0.001));
          continue;
        }
        // The window fills up, then the older turns collapse into a short summary.
        const kf = clip(p, s + 0.6, s + 0.9), kz = ease(p, s + 1.8, s + 2.4);
        track(y, p >= s + 0.9 && kz < 1 ? RED : U.grid);
        if (kz <= 0) cells(y, content[3].concat([4, 4, 4]), 17 + Math.floor(3 * kf + 0.001));
        else {
          const sw = lerp(N, 5, kz) * cw;
          ctx.fillStyle = '#f1f3f5'; ctx.fillRect(L + 1, y + 1, sw - 2, 20);
          ctx.fillStyle = C.hatch(ctx, U.muted); ctx.fillRect(L + 1, y + 1, sw - 2, 20);
          if (kz >= 1) {
            C.text(ctx, '요약', L + sw / 2, y + 11.5, { size: 11, weight: 700, color: U.text, align: 'center', base: 'middle' });
            const n = Math.floor(5 * clip(p, s + 2.4, s + 3.2) + 0.001);
            ctx.fillStyle = cols[3];
            for (let i = 0; i < n; i++) ctx.fillRect(L + (5 + i) * cw + 1, y + 1, cw - 2, 20);
          }
        }
      }
      say(fork ? '작업마다 base 세션의 3칸을 복제해 시작한다. 작업이 몇 개든 창이 차지 않고 base는 그대로다.'
        : '세션 하나로 작업을 이어 가면 대화가 계속 쌓여 네 번째 작업에서 창이 가득 차고 앞 대화가 요약으로 줄어든다.');
    },
  });
  cbFig('claude-cbase-long', false);
  cbFig('claude-cbase-fork', true);

  // ponytail: a request walks down the ladder and stops at the first rung that solves it.
  fig('claude-ponytail-ladder', {
    height: 294, still: 7,
    frame: (ctx, w, h, time, say) => {
      const p = play(time, 7, 7);
      const rungs = ['안 만들기', '이미 있는 코드', '표준 라이브러리, 플랫폼 기능', '설치된 의존성', '한 줄', '최소 코드 + 테스트'];
      const hit = 2, top = 52, gy = 40, rx = 28, rw = w - rx - 2, rh = 30, arrive = (i) => 0.9 + i * 1.1;
      const code = '[...new Set(arr)]', mono = '600 12px ui-monospace, SFMono-Regular, Menlo, monospace';
      tag(ctx, '배열 중복 제거하는 함수 만들어줘', 0, 16, U.blue, clip(p, 0, 0.3), { align: 'left' });
      C.line(ctx, [[10, 28], [10, top + 5 * gy + rh / 2]], U.grid, 2);
      const stopped = p >= arrive(hit) + 0.4;
      rungs.forEach((s, i) => {
        const y = top + i * gy, cy = y + rh / 2, past = p >= arrive(i) + 0.4, dim = i > hit && stopped, lit = i === hit && stopped;
        C.line(ctx, [[10, cy], [rx, cy]], U.grid, 1);
        C.box(ctx, rx, y, rw, rh, { fill: lit ? U.accentSoft : '#fff', stroke: lit ? U.accent : U.grid, dash: dim ? [3, 3] : null, r: 6 });
        C.text(ctx, s, rx + 30, cy + 0.5, { size: 12, weight: 600, color: dim ? U.muted : U.text, base: 'middle' });
        if (!past || i > hit) return;
        const mx = rx + 14;
        if (i < hit) C.line(ctx, [[mx - 4, cy - 4], [mx + 4, cy + 4]], U.muted, 1.8), C.line(ctx, [[mx + 4, cy - 4], [mx - 4, cy + 4]], U.muted, 1.8);
        else C.line(ctx, [[mx - 5, cy], [mx - 1, cy + 4], [mx + 6, cy - 5]], U.accent, 2.2);
      });
      let my = lerp(28, top + rh / 2, ease(p, 0.4, arrive(0)));
      for (let i = 1; i <= hit; i++) my += gy * ease(p, arrive(i) - 0.5, arrive(i));
      dot(ctx, 10, my, U.blue, 6);
      const kr = clip(p, arrive(hit) + 0.5, arrive(hit) + 1);
      if (kr > 0) {
        ctx.font = mono;
        const cw = ctx.measureText(code).width + 16, ax = w - 16, ay = top + hit * gy;
        C.arrow(ctx, [[ax, ay], [ax, 28]], kr, U.accent, { width: 1.6 });
        tag(ctx, code, w, 16, U.accent, kr, { align: 'right', w: cw, font: mono, fill: U.accentSoft });
      }
      say('중복 제거 함수 요청이 사다리를 내려가다 표준 라이브러리 칸에서 멈추고 한 줄 [...new Set(arr)]로 끝난다. 아래 칸은 가지 않는다.');
    },
  });
  // /subtask x3: each subagent starts with a copy of the main conversation (4 grey cells), reads its files in its
  // own window in parallel, and hands back one result cell. The main window only grows by the results.
  const SUBS = [['로그인 흐름', 0.3, 5.0], ['결제 실패', 0.9, 6.3], ['느린 쿼리', 1.5, 7.4]];
  fig('claude-subagent-delegate', {
    height: 236, still: 9.4,
    frame: (ctx, w, h, time, say) => {
      const p = play(time, 9.4, 9.4), N = 20, fw = 78, L = fw + 12, R = w - 4, cw = (R - L) / N, B = 4;
      const yM = 26, yS = (i) => 92 + i * 52;
      const cells = (y, n, col, from = 0) => { ctx.fillStyle = col; for (let i = 0; i < Math.min(n, N - from); i++) ctx.fillRect(L + (from + i) * cw + 1, y + 1, cw - 2, 20); };
      const track = (y) => { ctx.strokeStyle = U.grid; ctx.lineWidth = 1; ctx.strokeRect(L + 0.5, y + 0.5, R - L - 1, 21); };
      const fly = (from, to, a, b, col) => {
        const k = clip(p, a, b);
        if (k > 0 && k < 1) { const e = hwa.smooth(k); dot(ctx, lerp(from[0], to[0], e), lerp(from[1], to[1], e), col); }
      };
      C.text(ctx, '메인 세션', 0, yM + 11.5, { size: 11, weight: 700, color: U.text, base: 'middle' });
      track(yM);
      cells(yM, B, U.now);
      SUBS.forEach(([name, a, b], i) => {
        const y = yS(i);
        if (p < a) return;
        const fade = 1 - 0.7 * ease(p, b + 0.6, b + 1.2);
        ctx.globalAlpha = fade;
        tag(ctx, name, fw / 2, y + 11, U.purple, clip(p, a, a + 0.3), { w: fw });
        track(y);
        // Copy of the conversation so far, then three files read in its own window.
        fly([L + B * cw / 2, yM + 11], [L + B * cw / 2, y + 11], a, a + 0.5, U.now);
        cells(y, Math.floor(B * clip(p, a + 0.3, a + 0.6) + 0.001), U.now);
        cells(y, Math.floor(9 * clip(p, a + 0.8, b) + 0.001), U.blue, B);
        ctx.globalAlpha = 1;
        fly([L + (B + 9) * cw, y + 11], [L + (B + i + 0.5) * cw, yM + 11], b, b + 0.5, U.purple);
      });
      const done = SUBS.filter(([, , b]) => p >= b + 0.5).length;
      cells(yM, done, U.purple, B);
      if (done) C.text(ctx, `결과 ${done}`, L + (B + done) * cw + 8, yM + 11.5, { size: 11, weight: 600, color: U.purple, base: 'middle' });
      say('/subtask 세 개가 각각 메인 대화 4칸을 복사한 subagent로 뜬다. 셋이 동시에 파일을 개별 세션에서 읽고, 메인 세션에는 끝나는 대로 결과 한 칸씩만 돌아온다.');
    },
  });
})();
