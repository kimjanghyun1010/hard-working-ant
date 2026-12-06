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

    // Sequence diagrams: participants as columns, messages top to bottom with their real text.
  // items: ['act', col, y0, y1] Claude busy, ['msg', from, to, y, text, color, dashed], ['note', col, y, text, color, side]
  const seqFig = (id, { cols, height, items }) => document.querySelectorAll(`[data-figure="${id}"]`).forEach((root) => {
    hwa.scene(root, {
      height, fixed: true,
      frame: (ctx, w) => {
        const small = w < 480, n = cols.length, X = (c) => (w / n) * (c + 0.5), top = 8, hh = 34;
        cols.forEach((name, c) => {
          C.line(ctx, [[X(c), top + hh], [X(c), height - 6]], '#cbd5e1', 1);
          const bw = Math.min(w / n - 12, 150);
          C.card(ctx, { x: X(c) - bw / 2, y: top, w: bw, h: hh, t: name, size: small ? 11 : 12 });
        });
        items.filter((it) => it[0] === 'act').forEach(([, c, y0, y1, label]) => {
          ctx.beginPath(); ctx.roundRect(X(c) - 7, y0, 14, y1 - y0, 3); ctx.fillStyle = BLUE[0]; ctx.fill();
          ctx.strokeStyle = BLUE[2]; ctx.lineWidth = 1; ctx.stroke();
          if (label) C.text(ctx, label, X(c) + 12, y0 + 8, { size: 10, weight: 600, color: BLUE[1], base: 'middle' });
        });
        items.filter((it) => it[0] === 'msg').forEach(([, a, b, y, text, col = U.blue, dash]) => {
          const x0 = X(a) + (b > a ? 7 : -7), x1 = X(b) + (b > a ? -7 : 7);
          if (dash) { ctx.save(); ctx.setLineDash([4, 3]); }
          C.arrow(ctx, [[x0, y], [x1, y]], 1, col, { width: 1.8 });
          if (dash) ctx.restore();
          C.text(ctx, text, (x0 + x1) / 2, y - 8, { size: small ? 10.5 : 11.5, weight: 700, color: col, align: 'center', base: 'alphabetic' });
        });
        items.filter((it) => it[0] === 'note').forEach(([, c, y, text, col, side = 'right']) => {
          const sz = small ? 11 : 12.5;
          if (side === 'under') return C.text(ctx, text, (X(0) + X(c)) / 2, y + 17, { size: sz, weight: 700, color: col, align: 'center', base: 'middle' });
          C.text(ctx, text, X(c) + (side === 'right' ? 14 : -14), y, { size: sz, weight: 700, color: col, align: side === 'right' ? 'left' : 'right', base: 'middle' });
        });
      },
    });
  });
  const RED = '#c92a2a', GREEN = '#2b8a3e';
  seqFig('claude-queue-direct', {
    cols: ['사용자', 'Claude'], height: 286,
    items: [
      ['act', 1, 62, 262, '작업 1'],
      ['msg', 0, 1, 60, '작업 1: 로그인 버그 고쳐'],
      ['msg', 0, 1, 118, 'A: 테스트도 추가해', U.orange],
      ['note', 1, 118, '고치는 도중에 끼어든다', RED, 'under'],
      ['msg', 0, 1, 170, 'B: 커밋해', U.orange],
      ['note', 1, 170, '고치기 전에 커밋할 수 있다', RED, 'under'],
      ['msg', 1, 0, 250, '작업 1, A, B를 섞어 처리한 결과', U.purple],
    ],
  });
  seqFig('claude-queue-queued', {
    cols: ['사용자', '대기열', 'Claude'], height: 380,
    items: [
      ['act', 2, 62, 150, '턴 1'], ['act', 2, 196, 260, '턴 2'], ['act', 2, 306, 362, '턴 3'],
      ['msg', 0, 2, 60, '작업 1: 로그인 버그 고쳐'],
      ['msg', 0, 1, 100, '/q 테스트도 추가해', U.orange],
      ['msg', 0, 1, 132, '/q 커밋해', U.orange],
      ['note', 1, 116, '쌓아 둔다', U.orange, 'right'],
      ['msg', 2, 0, 160, '작업 1 결과', U.purple],
      ['msg', 1, 2, 194, '턴 끝: 테스트도 추가해', U.blue, true],
      ['msg', 2, 0, 270, '테스트 결과', U.purple],
      ['msg', 1, 2, 304, '턴 끝: 커밋해', U.blue, true],
      ['note', 2, 334, '하나씩 한 턴', GREEN, 'left'],
    ],
  });
})();
