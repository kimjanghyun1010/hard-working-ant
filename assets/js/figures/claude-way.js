// Claude Code /q queue: a UserPromptSubmit hook stores the message, a Stop hook hands one over at each turn end.
(() => {
  const U = hwa.ui, C = hwa.cv, TAU = Math.PI * 2;
  const BLUE = ['#dbeafe', '#1d4ed8', '#93c5fd'], ORANGE = ['#fef3c7', '#b45309', '#fcd34d'], PURPLE = ['#ede9fe', '#6d28d9', '#c4b5fd'];
  const cy = (b) => b.y + b.h / 2, cx = (b) => b.x + b.w / 2;
  const at = (pts, k) => C.pathAt(pts, k).slice(-1)[0];
  const NUM = '①②③④⑤';
  const num = (ctx, [x, y], n, color) => {
    ctx.beginPath(); ctx.arc(x, y, 8, 0, TAU); ctx.fillStyle = color; ctx.fill();
    C.text(ctx, NUM[n - 1], x, y + 0.5, { size: 11, weight: 700, color: '#fff', align: 'center', base: 'middle' });
  };
  const chip = (ctx, s, x, y, col) => {
    ctx.font = U.font(9, 600);
    const cw = ctx.measureText(s).width + 12;
    ctx.beginPath(); ctx.roundRect(x - cw / 2, y - 8, cw, 16, 5);
    ctx.fillStyle = col[0]; ctx.fill(); ctx.strokeStyle = col[2]; ctx.lineWidth = 1; ctx.stroke();
    C.text(ctx, s, x, y + 0.5, { size: 9, weight: 600, color: col[1], align: 'center', base: 'middle' });
  };

  // Overview: where the message goes, as a numbered map.
  document.querySelectorAll('[data-figure="claude-queue-overview"]').forEach((root) => {
    hwa.scene(root, {
      height: 236, fixed: true,
      frame: (ctx, w) => {
        const small = w < 480, cw = small ? 76 : 120, gap = (w - 3 * cw) / 2;
        const US = { x: 0, y: 34, w: cw, h: 50 }, H1 = { x: cw + gap, y: 34, w: cw, h: 50 }, Q = { x: w - cw, y: 34, w: cw, h: 50 };
        const M = { x: 0, y: 160, w: cw, h: 50 }, H2 = { x: cw + gap, y: 160, w: cw, h: 50 };
        C.group(ctx, H1.x - 8, 6, cw + 16, 216, 'queue.py');
        const P = {
          1: [[US.x + US.w, cy(US)], [H1.x, cy(H1)]],
          2: [[H1.x + H1.w, cy(H1)], [Q.x, cy(Q)]],
          3: [[M.x + M.w, cy(M) - 5], [H2.x, cy(H2) - 5]],
          4: [[cx(Q), Q.y + Q.h], [cx(Q), cy(H2)], [H2.x + H2.w, cy(H2)]],
          5: [[H2.x, cy(H2) + 5], [M.x + M.w, cy(M) + 5]],
        };
        [1, 2, 3, 4].forEach((k) => C.arrow(ctx, P[k], 1, U.blue, { width: 1.8 }));
        C.arrow(ctx, P[5], 1, U.purple, { width: 1.8 });
        C.card(ctx, { ...US, t: '사용자', s: '/q 메시지', size: 11 });
        C.card(ctx, { ...H1, t: small ? 'Prompt 훅' : 'UserPromptSubmit', s: 'capture', size: small ? 10 : 11 });
        C.card(ctx, { ...Q, t: '대기열 파일', s: small ? '세션.json' : '~/.claude/queue', size: 11 });
        C.card(ctx, { ...M, t: 'Claude', s: '턴 진행', size: 11 });
        C.card(ctx, { ...H2, t: 'Stop 훅', s: 'deliver', size: 11 });
        const m = (k) => at(P[k], 0.5);
        num(ctx, [m(1)[0], m(1)[1] - 13], 1, U.blue);
        num(ctx, [m(2)[0], m(2)[1] - 13], 2, U.blue);
        num(ctx, [m(3)[0], m(3)[1] - 14], 3, U.blue);
        num(ctx, [cx(Q) + 14, (Q.y + Q.h + cy(H2)) / 2], 4, U.blue);
        num(ctx, [m(5)[0], m(5)[1] + 14], 5, U.purple);
      },
    });
  });

    // One figure per case: typing mid-turn (m = 0) and /q (m = 1).
  [['claude-queue-direct', 0, 124], ['claude-queue-queued', 1, 180]].forEach(([id, m, height]) => document.querySelectorAll(`[data-figure="${id}"]`).forEach((root) => {
    const SEC = 6, HOLD = 2.5, SPAN = 10;
    const notes = [
      '작업 중에 그냥 입력하면 A와 B가 작업 1 도중에 섞인다.',
      '/q로 넣으면 A와 B가 대기열에 쌓였다가 작업 1이 끝나면 A, A가 끝나면 B가 한 턴씩 넘어간다.',
    ];
    hwa.scene(root, {
      height, still: SEC,
      frame: (ctx, w, h, time, say) => {
        const t = Math.min(SPAN, ((time % (SEC + HOLD)) / SEC) * SPAN), lw = 52, X = (v) => lw + (v / SPAN) * (w - lw);
        const lane = (name, y) => { C.text(ctx, name, 0, y + 13, { size: 10, weight: 600, color: U.text, base: 'middle' }); C.box(ctx, X(0), y, X(SPAN) - X(0), 26, { fill: U.plot, r: 4 }); };
        const block = (a, b, y, label, col, lx = (a + b) / 2) => {
          const e = Math.min(b, t); if (e <= a) return;
          ctx.beginPath(); ctx.roundRect(X(a) + 1, y, X(e) - X(a) - 2, 26, 4); ctx.fillStyle = col; ctx.fill();
          if (e >= b) C.text(ctx, label, X(lx), y + 13.5, { size: 10, weight: 700, color: '#fff', align: 'center', base: 'middle' });
        };
        lane('사용자', 14); lane('Claude', 74); if (m) lane('대기열', 134);
        [[2, 'A'], [4, 'B']].forEach(([v, s]) => {
          if (t < v) return;
          chip(ctx, m ? `/q ${s}` : s, X(v), 27, ORANGE);
          if (m) {
            const out = s === 'A' ? 5 : 7.5;
            if (t < out) chip(ctx, s, X(v), 147, PURPLE);
            else C.line(ctx, [[X(v), 147], [X(out), 147], [X(out), 100]], PURPLE[2], 1.2);
            C.line(ctx, [[X(v), 36], [X(v), 136]], ORANGE[2], 1);
          } else {
            C.line(ctx, [[X(v), 36], [X(v), 74]], ORANGE[2], 1.2);
          }
        });
        if (m) {
          block(0, 5, 74, '작업 1', U.blue); block(5, 7.5, 74, 'A', U.purple); block(7.5, 10, 74, 'B', U.purple);
        } else {
          block(0, 8, 74, '작업 1', U.blue, 6.2);
          [2, 4].forEach((v) => { if (t >= v) { ctx.fillStyle = ORANGE[1]; ctx.fillRect(X(v) - 1.5, 74, 3, 26); } });
          if (t >= 4.4) C.text(ctx, '작업 도중에 섞임', X(3), 116, { size: 10, weight: 700, color: ORANGE[1], align: 'center', base: 'middle' });
        }
        C.dashed(ctx, X(t), 8, X(t), m ? 166 : 106, U.now);
        say(notes[m]);
      },
    });
  }));
})();
