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

  // Typing mid-turn against /q: the same two messages, mixed into the turn or handed over one per turn end.
  document.querySelectorAll('[data-figure="claude-queue-timeline"]').forEach((root) => {
    const SEC = 6, SPAN = 10;
    const notes = [
      '작업 중에 그냥 입력하면 A와 B가 작업 1 도중에 섞인다. 작업 1이 A, B를 반영하느라 방향이 바뀐다.',
      '/q로 넣으면 A와 B가 대기열에 쌓인다. 작업 1이 끝나면 A, A가 끝나면 B가 한 턴씩 전달된다.',
    ];
    hwa.scene(root, {
      height: 196, still: SEC, notes, demo: { modes: ['바로 입력', '/q 대기열'], sec: SEC, hold: 2.5 },
      frame: (ctx, w, h, time, say, ui) => {
        const m = ui.mode, t = Math.min(SPAN, ((time - ui.runAt) / SEC) * SPAN), lw = 52, X = (v) => lw + (v / SPAN) * (w - lw);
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
  });

  // Whole post: a base session forked into short sessions, and the four tools inside one of them.
  document.querySelectorAll('[data-figure="claude-way-overview"]').forEach((root) => {
    hwa.scene(root, {
      height: 286, fixed: true,
      frame: (ctx, w) => {
        const small = w < 480, bw = small ? 112 : 170, fw = small ? 112 : 170;
        const BASE = { x: 0, y: 28, w: bw, h: 58 };
        const F = [0, 1, 2].map((i) => ({ x: w - fw, y: 6 + i * 36, w: fw, h: 28 }));
        F.forEach((f, i) => C.arrow(ctx, [[BASE.x + BASE.w, cy(BASE)], [f.x, cy(f)]], 1, U.blue, { width: 1.5 }));
        C.line(ctx, [[F[0].x + 12, F[0].y + F[0].h], [F[0].x + 12, 128]], BLUE[2], 1.2);
        C.card(ctx, { ...BASE, t: '베이스 세션', s: small ? '설정만 읽어 둠' : '설정만 읽고 멈춰 둠', size: 12 });
        F.forEach((f, i) => C.card(ctx, { ...f, t: `세션 ${'ABC'[i]}  (cbase)`, size: 10 }, { lit: i === 0 }));
        num(ctx, [(BASE.x + BASE.w + F[0].x) / 2, cy(F[0]) - 2], 1, U.blue);

        const G = { x: 0, y: 128, w, h: 152 };
        C.group(ctx, G.x, G.y, G.w, G.h, '세션 A 안에서');
        const L = { x: 10, w: w - 20 }, ly = 206, X = (k) => L.x + k * L.w;
        C.box(ctx, L.x, ly, L.w, 26, { fill: '#fff', r: 4 });
        [[0.01, 0.27, '턴 1'], [0.33, 0.52, '턴 2'], [0.55, 0.76, '턴 3'], [0.82, 0.99, '턴 4']].forEach(([a, b, s]) => {
          ctx.beginPath(); ctx.roundRect(X(a), ly + 2, X(b) - X(a), 22, 4); ctx.fillStyle = U.blue; ctx.fill();
          C.text(ctx, s, (X(a) + X(b)) / 2, ly + 13.5, { size: 10, weight: 700, color: '#fff', align: 'center', base: 'middle' });
        });
        // ② /q: queued during turn 1, handed over when it ends
        chip(ctx, '/q 다음 할 일', X(0.15), 170, ORANGE);
        C.arrow(ctx, [[X(0.15), 178], [X(0.15), 188], [X(0.33), 188], [X(0.33), ly]], 1, ORANGE[2], { width: 1.2 });
        num(ctx, [X(0.15) - (small ? 40 : 52), 170], 2, U.blue);
        // ③ /goal: turns repeat until the condition holds
        chip(ctx, small ? '/goal 조건' : '/goal 테스트 통과까지', X(0.54), 170, PURPLE);
        C.line(ctx, [[X(0.34), ly - 6], [X(0.34), ly - 12], [X(0.75), ly - 12], [X(0.75), ly - 6]], PURPLE[2], 1.2);
        num(ctx, [X(0.54) + (small ? 46 : 64), 170], 3, U.blue);
        // ④ /loop: a prompt fires again on an interval
        chip(ctx, '/loop 5m', X(0.9), 170, BLUE);
        num(ctx, [X(0.9) - (small ? 34 : 38), 170], 4, U.blue);
        // ⑤ ponytail: applies to every turn
        C.box(ctx, L.x, 244, L.w, 22, { fill: '#ecfdf5', stroke: '#6ee7b7', r: 4 });
        C.text(ctx, small ? 'ponytail: 모든 턴에서 코드 덜 쓰기' : 'ponytail: 모든 턴에서 가장 작은 변경을 고르게 한다', w / 2, 255.5, { size: 10, weight: 700, color: '#047857', align: 'center', base: 'middle' });
        num(ctx, [L.x + 14, 255], 5, U.blue);
      },
    });
  });
})();
