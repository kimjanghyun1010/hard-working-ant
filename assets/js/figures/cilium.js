// Cilium post: one LoadBalancer request from the client to a pod on another node and the response back,
// split into nine hops. Every step of every hop is its own small figure (`cilium-hop-N-S`), one per paragraph.
(() => {
  const U = hwa.ui, C = hwa.cv, TAU = Math.PI * 2;
  const ease = (t, a, b) => hwa.smooth((t - a) / (b - a));
  const tw = (ctx, s, size = 10, weight = 600) => { ctx.font = U.font(size, weight); return ctx.measureText(s).width; };
  const BLUE = ['#dbeafe', '#1d4ed8', '#93c5fd'], ORANGE = ['#fef3c7', '#b45309', '#fcd34d'], PURPLE = ['#ede9fe', '#6d28d9', '#c4b5fd'];
  const WHITE = ['#fff', U.text, U.grid], LINK = '#cbd5e1', RED_LINE = '#fca5a5';
  const NUM = '①②③④⑤⑥⑦⑧⑨';

  // Chip centred at (x, y). col = [bg, fg, line].
  const tag = (ctx, s, x, y, col, { size = 9, a = 1 } = {}) => {
    if (a <= 0) return;
    const cw = tw(ctx, s, size) + 12;
    ctx.save();
    ctx.globalAlpha = Math.min(1, a);
    ctx.beginPath();
    ctx.roundRect(x - cw / 2, y - 8, cw, 16, 5);
    ctx.fillStyle = col[0];
    ctx.fill();
    ctx.strokeStyle = col[2];
    ctx.lineWidth = 1;
    ctx.stroke();
    C.text(ctx, s, x, y + 0.5, { size, weight: 600, color: col[1], align: 'center', base: 'middle' });
    ctx.restore();
  };
  const dot = (ctx, [x, y], color) => {
    ctx.beginPath();
    ctx.arc(x, y, 5, 0, TAU);
    ctx.fillStyle = color;
    ctx.fill();
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 1.5;
    ctx.stroke();
  };
  const at = (pts, k) => C.pathAt(pts, k).slice(-1)[0];
  const lit = (ctx, b) => { ctx.beginPath(); ctx.roundRect(b.x + 1, b.y + 1, b.w - 2, b.h - 2, 6); ctx.strokeStyle = U.accent; ctx.lineWidth = 2; ctx.stroke(); ctx.lineWidth = 1; };

  // Addresses used throughout the post.
  const CLI = '198.51.100.7:52000', LB = '203.0.113.10:80', N1 = '192.168.0.11:41000', POD = '10.244.2.7:8080';
  const TITLE = [
    '클라이언트 → 라우터', '라우터 → 노드 1', '노드 1의 eBPF', '노드 1 → 노드 2', '노드 2 → 파드',
    '파드 → 노드 2', '노드 2 → 노드 1', '노드 1의 eBPF', '노드 1 → 클라이언트',
  ];
  const cy = (b) => b.y + b.h / 2, cx = (b) => b.x + b.w / 2;

  // ---- One figure per hop. Each figure steps through the paragraphs of that hop's 흐름, one step per paragraph.
  const STEP = 2.4, SHOLD = 2.6;
  // Packet header card: 출발 / 목적 rows; hi = 'src' | 'dst' | 'both' marks the row eBPF just changed.
  const header = (ctx, x, y, w, src, dst, { hi = '', resp = false, title = '패킷 주소' } = {}) => {
    C.box(ctx, x, y, w, 58, { fill: U.plot, r: 8 });
    C.text(ctx, title, x + 10, y + 13, { size: 9, weight: 600, base: 'middle' });
    C.text(ctx, resp ? '응답' : '요청', x + w - 10, y + 13, { size: 9, weight: 700, color: resp ? PURPLE[1] : BLUE[1], align: 'right', base: 'middle' });
    [['출발', src, hi === 'src' || hi === 'both'], ['목적', dst, hi === 'dst' || hi === 'both']].forEach(([k, v, on], j) => {
      C.text(ctx, k, x + 10, y + 31 + j * 16, { size: 10, weight: 600, base: 'middle' });
      C.text(ctx, v, x + 44, y + 31 + j * 16, { size: 10.5, weight: 700, color: on ? ORANGE[1] : U.text, base: 'middle' });
    });
  };
  // A small table: rows of [left, right], lit row index, dim rows.
  const table = (ctx, x, y, w, title, rows, { lit: li = -1, dim = [], col = BLUE, rh = 20, rightOnly = false } = {}) => {
    C.box(ctx, x, y, w, 22 + rows.length * rh + 6, { r: 8 });
    C.text(ctx, title, x + 10, y + 13, { size: 10, weight: 700, color: U.text, base: 'middle' });
    rows.forEach(([a, b], j) => {
      const ry = y + 24 + j * rh, on = j === li, off = dim.includes(j);
      if (on) { ctx.fillStyle = col[0]; ctx.fillRect(x + 4, ry, w - 8, rh - 2); }
      const c = on ? col[1] : off ? U.muted : U.text;
      if (!rightOnly) C.text(ctx, a, x + 10, ry + rh / 2, { size: 9.5, weight: on ? 700 : 500, color: c, base: 'middle' });
      C.text(ctx, b, x + w - 10, ry + rh / 2, { size: 9.5, weight: on ? 700 : 500, color: c, align: 'right', base: 'middle' });
    });
  };
  const box = (ctx, b, t, s, { on = false, dim = false, size = 10 } = {}) => C.card(ctx, { ...b, t, s, size }, { lit: on, dim });
  const move = (ctx, pts, k, resp, trail = true) => {
    if (k <= 0) return;
    if (trail) C.line(ctx, C.pathAt(pts, Math.min(1, k)), resp ? PURPLE[2] : BLUE[2], 2);
    dot(ctx, at(pts, Math.min(1, k)), resp ? U.purple : U.blue);
  };
  // Each step of a hop is its own figure (`cilium-hop-N-S`), placed right above the paragraph it shows.
  const hopFig = (n, height, notes, frame) => {
    const N = notes.length;
    for (let st = 0; st < N; st++) {
      document.querySelectorAll(`[data-figure="cilium-hop-${n}-${st + 1}"]`).forEach((root) => {
        hwa.scene(root, {
          height, still: STEP,
          frame: (ctx, w, h, time, say) => {
            const t = time % (STEP + SHOLD);
            const k = (i) => (i < st ? 1 : i > st ? 0 : ease(t, 0.2, STEP - 0.3));
            C.pill(ctx, 0, 0, `${NUM[n - 1]} ${TITLE[n - 1]} (${st + 1}/${N})`);
            frame(ctx, w, h, st, k, w < 480);
            say(notes[st]);
          },
        });
      });
    }
  };

  // ① Client → router: the router looks up the /32 it learned by BGP and picks one of two nodes.
  hopFig(1, 236, [
    '클라이언트가 203.0.113.10:80으로 요청을 보낸다.',
    '라우터가 목적지로 가는 경로를 표에서 찾는다. BGP로 배운 /32 경로가 노드 1, 노드 2 두 줄이다.',
    '경로가 둘이라 연결마다 하나를 고른다(ECMP). 이번 연결은 노드 1이다. 주소는 바뀌지 않는다.',
  ], (ctx, w, h, cur, k, small) => {
    const cw = small ? 70 : 104, rw = small ? 70 : 104, tx = cw + rw + (small ? 30 : 70), tw2 = w - tx;
    const CLB = { x: 0, y: 46, w: cw, h: 52 }, RTB = { x: cw + (small ? 18 : 40), y: 46, w: rw, h: 52 };
    box(ctx, CLB, '클라이언트', small ? '.100.7' : '198.51.100.7', { on: cur === 0 && k(0) < 0.2 });
    box(ctx, RTB, '라우터', null, { on: cur >= 1 });
    C.line(ctx, [[CLB.x + CLB.w, cy(CLB)], [RTB.x, cy(RTB)]], LINK, 1);
    move(ctx, [[CLB.x + CLB.w, cy(CLB)], [RTB.x, cy(RTB)]], k(0), false);
    if (k(1) > 0) {
      C.line(ctx, [[RTB.x + RTB.w, cy(RTB)], [tx, cy(RTB)]], LINK, 1);
      table(ctx, tx, 34, tw2, small ? '경로 표' : '라우터의 경로 표', [
        [small ? '.10/32' : '203.0.113.10/32', small ? '노드 1' : '노드 1 (BGP)'],
        [small ? '.10/32' : '203.0.113.10/32', small ? '노드 2' : '노드 2 (BGP)'],
      ], { lit: cur === 2 ? 0 : -1, dim: cur === 2 ? [1] : [] });
    }
    if (cur === 2) tag(ctx, 'ECMP: 노드 1', tx + tw2 / 2, 116, BLUE);
    header(ctx, 0, 160, w, CLI, LB);
  });

  // ② Router → node 1 eth0: the tc hook hands the packet to eBPF; the node itself has no LB IP.
  hopFig(2, 236, [
    '라우터가 패킷을 노드 1의 eth0으로 보낸다. 목적지는 아직 LB IP다.',
    'eth0에 들어오자마자 tc 훅이 eBPF를 부른다. 패킷은 다른 처리보다 eBPF를 먼저 만난다.',
    '노드 1에는 203.0.113.10이 없다. 이 주소를 아는 것은 eBPF뿐이다.',
  ], (ctx, w, h, cur, k, small) => {
    const rw = small ? 66 : 96, RTB = { x: 0, y: 60, w: rw, h: 52 };
    const G = { x: rw + (small ? 18 : 44), y: 28, w: w - rw - (small ? 18 : 44), h: 120 };
    box(ctx, RTB, '라우터', null, {});
    C.group(ctx, G.x, G.y, G.w, G.h, small ? '노드 1' : '노드 1  192.168.0.11');
    const ew = small ? 70 : 100, E = { x: G.x + 10, y: G.y + 44, w: ew, h: 40 }, B = { x: E.x + ew + (small ? 16 : 40), y: G.y + 30, w: G.x + G.w - 10 - (E.x + ew + (small ? 16 : 40)), h: 68 };
    box(ctx, E, 'eth0', 'tc 훅', { on: cur === 1 && k(1) < 0.5 });
    C.box(ctx, B.x, B.y, B.w, B.h, { r: 7 });
    if (cur >= 1 && k(1) > 0.5) lit(ctx, B);
    C.text(ctx, 'eBPF', B.x + 10, B.y + 14, { size: 10, weight: 700, color: U.text, base: 'middle' });
    C.text(ctx, small ? 'LB IP를 앎' : 'Service 맵에 LB IP가 있다', B.x + 10, B.y + 34, { size: 9, color: cur === 2 ? BLUE[1] : U.muted, weight: cur === 2 ? 700 : 400, base: 'middle' });
    C.line(ctx, [[RTB.x + RTB.w, cy(RTB)], [E.x, cy(E)]], LINK, 1);
    C.line(ctx, [[E.x + E.w, cy(E)], [B.x, cy(E)]], LINK, 1);
    move(ctx, [[RTB.x + RTB.w, cy(RTB)], [E.x, cy(E)]], k(0), false);
    if (k(1) > 0) move(ctx, [[E.x + E.w, cy(E)], [B.x, cy(E)]], k(1), false);
    C.text(ctx, small ? 'eth0: .0.11만, LB IP 없음' : 'eth0 주소: 192.168.0.11  (203.0.113.10은 없음)', G.x + 10, G.y + G.h - 14, { size: 9, weight: cur === 2 ? 700 : 400, color: cur === 2 ? ORANGE[1] : U.muted, base: 'middle' });
    header(ctx, 0, 164, w, CLI, LB);
  });

  // ③ Node 1 eBPF: Service map lookup, pick a pod, rewrite dst then src, write the CT entry, send out eth0.
  hopFig(3, 244, [
    '목적지 203.0.113.10:80을 키로 Service 맵을 찾는다.',
    '값에 있는 파드 목록에서 하나를 고른다. 이번에는 노드 2의 10.244.2.7이다.',
    '목적지를 LB IP에서 파드 IP 10.244.2.7:8080으로 바꾼다.',
    '출발지를 클라이언트에서 노드 1의 192.168.0.11:41000으로 바꾼다(SNAT).',
    '바꾼 내용을 CT 맵에 적는다. 같은 연결의 다음 패킷은 이 기록을 따른다.',
    '주소가 바뀐 패킷이 다시 eth0으로 나간다. 목적지가 다른 노드의 파드다.',
  ], (ctx, w, h, cur, k, small) => {
    table(ctx, 0, 30, w, 'Service 맵', [
      ['키', '203.0.113.10:80'],
      ['파드', '10.244.1.5:8080'],
      ['파드', '10.244.2.7:8080'],
    ], { lit: cur === 0 ? 0 : cur >= 1 ? 2 : -1, dim: cur >= 1 ? [1] : [] });
    if (cur === 1) tag(ctx, '무작위로 고름', w - 70, 116, BLUE);
    const src = cur >= 3 ? N1 : CLI, dst = cur >= 2 ? POD : LB, hi = cur === 2 ? 'dst' : cur === 3 ? 'src' : '';
    header(ctx, 0, 128, w, src, dst, { hi });
    table(ctx, 0, 194, w, 'CT 맵', [
      cur >= 4 ? [small ? '.100.7:52000 → .10:80' : '198.51.100.7:52000 → 203.0.113.10:80', small ? '.0.11:41000 → 파드' : '192.168.0.11:41000 → 10.244.2.7:8080'] : ['', '(비어 있음)'],
    ], { lit: cur === 4 ? 0 : -1, col: ORANGE });
    if (cur === 5) tag(ctx, 'eth0으로 →', w - 44, 13, BLUE);
  });

  // ④ Node 1 → node 2: route table lookup, then the packet crosses the node network unwrapped.
  hopFig(4, 236, [
    '노드 1이 목적지 10.244.2.7로 가는 경로를 라우팅 표에서 찾는다. 10.244.2.0/24는 노드 2로 간다.',
    '패킷이 노드 사이 네트워크를 건너 노드 2의 eth0에 닿는다. 주소는 ③에서 바꾼 그대로다.',
  ], (ctx, w, h, cur, k, small) => {
    const gw = small ? (w - 16) * 0.62 : (w - 40) * 0.58, G1 = { x: 0, y: 28, w: gw, h: 116 };
    const G2 = { x: gw + (small ? 16 : 40), y: 28, w: w - gw - (small ? 16 : 40), h: 116 };
    C.group(ctx, G1.x, G1.y, G1.w, G1.h, '노드 1');
    C.group(ctx, G2.x, G2.y, G2.w, G2.h, '노드 2');
    table(ctx, G1.x + 8, G1.y + 24, G1.w - 16, small ? '라우팅 표' : '노드 1의 라우팅 표', [
      ['10.244.1.0/24', small ? '이 노드' : '이 노드의 파드'],
      ['10.244.2.0/24', small ? '→ .0.12' : 'via 192.168.0.12'],
    ], { lit: 1, dim: [0] });
    const E2 = { x: G2.x + 8, y: G2.y + 40, w: G2.w - 16, h: 40 };
    box(ctx, E2, 'eth0', small ? '.0.12' : '192.168.0.12', { on: cur === 1 && k(1) > 0.9 });
    const wire = [[G1.x + G1.w, 104], [E2.x, cy(E2)]];
    C.line(ctx, wire, LINK, 1);
    move(ctx, wire, k(1), false);
    C.text(ctx, small ? '감싸지 않음' : '감싸지 않고 그대로 (네이티브 라우팅)', (G1.x + G1.w + E2.x) / 2, 154, { size: 9, align: 'center', base: 'middle' });
    header(ctx, 0, 164, w, N1, POD);
  });

  // ⑤ Node 2 → pod: eBPF finds the local pod and hands the packet to its veth; the app sees node 1 as the source.
  const podLayout = (w, small) => {
    const G = { x: 0, y: 28, w, h: 124 };
    const ew = small ? 52 : 76, bw = small ? 58 : 90, lw = small ? 44 : 64;
    const E = { x: 8, y: 66, w: ew, h: 40 }, B = { x: E.x + ew + 12, y: 66, w: bw, h: 40 }, L = { x: B.x + bw + 12, y: 66, w: lw, h: 40 };
    const P = { x: L.x + lw + 14, y: 44, w: w - (L.x + lw + 14) - 8, h: 96 };
    const PE = { x: P.x + 8, y: 66, w: small ? 48 : 64, h: 40 }, AP = { x: PE.x + PE.w + 10, y: 66, w: P.x + P.w - 8 - (PE.x + PE.w + 10), h: 40 };
    return { G, E, B, L, P, PE, AP };
  };
  const drawPod = (ctx, L, small, on) => {
    C.group(ctx, L.G.x, L.G.y, L.G.w, L.G.h, small ? '노드 2' : '노드 2  192.168.0.12');
    box(ctx, L.E, 'eth0', null, { on: on.E });
    box(ctx, L.B, 'eBPF', null, { on: on.B });
    box(ctx, L.L, 'lxc', small ? 'veth' : 'veth 한쪽', { on: on.L, size: 9.5 });
    C.box(ctx, L.P.x, L.P.y, L.P.w, L.P.h, { fill: '#fff', r: 9, dash: [3, 3] });
    C.text(ctx, small ? '파드' : '파드  10.244.2.7', L.P.x + 8, L.P.y + 12, { size: 9, weight: 600, base: 'middle' });
    box(ctx, L.PE, 'eth0', small ? null : 'veth 반대쪽', { on: on.PE, size: 9.5 });
    box(ctx, L.AP, '앱', ':8080', { on: on.AP });
    const y = cy(L.E);
    [[L.E, L.B], [L.B, L.L]].forEach(([a, b]) => C.line(ctx, [[a.x + a.w, y], [b.x, y]], LINK, 1));
    C.line(ctx, [[L.L.x + L.L.w, y - 2], [L.PE.x, y - 2]], U.now, 1.2);
    C.line(ctx, [[L.L.x + L.L.w, y + 2], [L.PE.x, y + 2]], U.now, 1.2);
    C.line(ctx, [[L.PE.x + L.PE.w, y], [L.AP.x, y]], LINK, 1);
  };
  hopFig(5, 236, [
    '노드 2의 eBPF가 패킷을 먼저 보고 목적지 10.244.2.7이 이 노드의 파드인지 확인한다.',
    'eBPF가 패킷을 파드의 veth로 바로 넘긴다. veth 한쪽은 노드(lxc), 다른 쪽은 파드 안(eth0)에 있다.',
    '앱이 10.244.2.7:8080에서 요청을 받는다. 앱이 보는 출발지는 노드 1(192.168.0.11:41000)이다.',
  ], (ctx, w, h, cur, k, small) => {
    const L = podLayout(w, small), y = cy(L.E);
    drawPod(ctx, L, small, { E: cur === 0 && k(0) < 0.3, B: cur === 0 && k(0) > 0.6, L: false, PE: false, AP: cur === 2 });
    move(ctx, [[L.E.x + L.E.w, y], [L.B.x, y]], k(0), false);
    if (k(1) > 0) move(ctx, [[L.B.x + L.B.w, y], [L.L.x, y], [L.L.x + L.L.w, y], [L.PE.x, y], [L.PE.x + L.PE.w, y], [L.AP.x, y]], k(1), false, false);
    if (cur === 0) tag(ctx, '이 노드의 파드', cx(L.B), L.B.y - 12, BLUE);
    if (cur === 2) tag(ctx, small ? '출발: 노드 1' : '보이는 출발지: 노드 1', cx(L.AP), L.AP.y + L.AP.h + 14, ORANGE);
    header(ctx, 0, 164, w, N1, POD, { title: small ? '앱이 받은 주소' : '앱이 받은 패킷 주소' });
  });

  // ⑥ Pod → node 2: the app answers to node 1's address; the reply leaves through veth, eBPF and eth0.
  hopFig(6, 236, [
    '앱이 받은 패킷의 출발지로 응답을 보낸다. 출발지는 파드, 목적지는 노드 1이다.',
    '응답이 veth를 지나 노드 2로 나오고 eBPF를 거쳐 eth0으로 나간다.',
  ], (ctx, w, h, cur, k, small) => {
    const L = podLayout(w, small), y = cy(L.E);
    drawPod(ctx, L, small, { AP: cur === 0, E: cur === 1 && k(1) > 0.9 });
    if (k(1) > 0) move(ctx, [[L.AP.x, y], [L.PE.x + L.PE.w, y], [L.PE.x, y], [L.L.x + L.L.w, y], [L.L.x, y], [L.B.x + L.B.w, y], [L.B.x, y], [L.E.x + L.E.w, y]], k(1), true, false);
    if (cur === 0) tag(ctx, '응답 만듦', cx(L.AP), L.AP.y + L.AP.h + 14, PURPLE);
    header(ctx, 0, 164, w, POD, N1, { resp: true });
  });

  // ⑦ Node 2 → node 1: the reply goes back to node 1; sending it straight to the client would be dropped.
  hopFig(7, 236, [
    '노드 2가 목적지 192.168.0.11을 보고 응답을 노드 1로 보낸다. 노드 1의 eth0에 닿는다.',
    '주소는 ⑥ 그대로다. 클라이언트로 바로 보내면 출발지가 파드 IP라 클라이언트가 버린다.',
  ], (ctx, w, h, cur, k, small) => {
    const bw = small ? 86 : 120;
    const N2 = { x: 0, y: 92, w: bw, h: 52 }, N1b = { x: w - bw, y: 92, w: bw, h: 52 }, CLB = { x: w - bw, y: 30, w: bw, h: 44 };
    box(ctx, N2, '노드 2', 'eth0', { on: cur === 0 && k(0) < 0.2 });
    box(ctx, N1b, '노드 1', small ? 'eth0, CT 맵' : 'eth0  (CT 기록 있음)', { on: k(0) > 0.9 });
    box(ctx, CLB, '클라이언트', null, { dim: true });
    const wire = [[N2.x + N2.w, cy(N2)], [N1b.x, cy(N1b)]];
    C.line(ctx, wire, LINK, 1);
    move(ctx, wire, k(0), true);
    if (cur === 1) {
      const bad = [[N2.x + N2.w, N2.y + 8], [CLB.x, cy(CLB)]];
      C.dashed(ctx, ...bad[0], ...bad[1], RED_LINE);
      const m = at(bad, 0.5);
      C.text(ctx, '✕', m[0], m[1], { size: 14, weight: 700, color: '#dc2626', align: 'center', base: 'middle' });
      C.text(ctx, small ? '바로 보내면 버려짐' : '바로 보내면 모르는 주소라 버려짐', m[0], m[1] - 14, { size: 9, weight: 600, color: '#dc2626', align: 'center', base: 'middle' });
    }
    header(ctx, 0, 164, w, POD, N1, { resp: true });
  });

  // ⑧ Node 1 eBPF: find the CT entry and restore the source, then the destination, then send out eth0.
  hopFig(8, 184, [
    '응답이 노드 1의 eth0에 들어오자 eBPF가 CT 맵에서 이 연결의 기록을 찾는다.',
    '출발지를 파드에서 LB IP 203.0.113.10:80으로 되돌린다.',
    '목적지를 노드 1에서 클라이언트 198.51.100.7:52000으로 되돌린다.',
    '주소를 되돌린 응답이 다시 eth0으로 나간다.',
  ], (ctx, w, h, cur, k, small) => {
    table(ctx, 0, 30, w, 'CT 맵', [
      ['원래', small ? '.100.7:52000 → .10:80' : '198.51.100.7:52000 → 203.0.113.10:80'],
      ['바꾼 뒤', small ? '.0.11:41000 → 파드' : '192.168.0.11:41000 → 10.244.2.7:8080'],
    ], { lit: cur === 0 ? 1 : cur >= 1 ? 0 : -1, col: ORANGE });
    if (cur === 0) tag(ctx, '응답과 짝이 맞음', w - 70, 96, ORANGE);
    const src = cur >= 1 ? LB : POD, dst = cur >= 2 ? CLI : N1, hi = cur === 1 ? 'src' : cur === 2 ? 'dst' : '';
    header(ctx, 0, 112, w, src, dst, { hi, resp: true });
    if (cur === 3) tag(ctx, 'eth0으로 →', w - 44, 13, PURPLE);
  });

  // ⑨ Node 1 → router → client: the client gets a reply from the address it called.
  hopFig(9, 236, [
    '응답이 노드 1의 eth0을 나와 라우터로 간다. 라우터는 목적지 198.51.100.7로 넘긴다.',
    '응답이 클라이언트에 닿는다. 출발지가 203.0.113.10:80이라 요청을 보낸 주소에서 온 응답으로 받는다.',
  ], (ctx, w, h, cur, k, small) => {
    const bw = small ? 84 : 116, gap = (w - 3 * bw) / 2;
    const N1b = { x: 0, y: 60, w: bw, h: 52 }, RTB = { x: bw + gap, y: 60, w: bw, h: 52 }, CLB = { x: w - bw, y: 60, w: bw, h: 52 };
    box(ctx, N1b, '노드 1', 'eth0', {});
    box(ctx, RTB, '라우터', null, { on: cur === 0 && k(0) > 0.9 });
    box(ctx, CLB, '클라이언트', small ? '.100.7' : '198.51.100.7', { on: cur === 1 && k(1) > 0.9 });
    const a = [[N1b.x + N1b.w, cy(N1b)], [RTB.x, cy(RTB)]], b = [[RTB.x + RTB.w, cy(RTB)], [CLB.x, cy(CLB)]];
    C.line(ctx, a, LINK, 1); C.line(ctx, b, LINK, 1);
    move(ctx, a, k(0), true);
    if (k(1) > 0) move(ctx, b, k(1), true);
    if (cur === 1 && k(1) > 0.9) tag(ctx, small ? '보낸 주소에서 온 응답' : '요청을 보낸 203.0.113.10에서 온 응답', cx(CLB) - (small ? 30 : 60), CLB.y + CLB.h + 16, PURPLE);
    header(ctx, 0, 164, w, LB, CLI, { resp: true });
  });

  // ---- One frame for the whole path: client, router, node 1 and node 2 with the pod. Overview, DSR and Local share it.
  const topo = (w) => {
    const small = w < 480, CL = { x: 0, y: 100, w: small ? 54 : 96, h: 48 };
    const RT = { x: CL.w + (small ? 14 : 48), y: 100, w: small ? 50 : 90, h: 48 }, x0 = RT.x + RT.w + (small ? 24 : 64), nw = w - x0;
    const N1 = { x: x0, y: 16, w: nw, h: 82 }, N2 = { x: x0, y: 140, w: nw, h: 96 };
    const ex = x0 + (small ? 34 : 130), E1 = { x: ex, y: 46, w: small ? 44 : 84, h: 40 }, E2 = { x: ex, y: 180, w: E1.w, h: 40 };
    const P = { x: E2.x + E2.w + (small ? 24 : 32), y: 176, w: 0, h: 48 };
    P.w = x0 + nw - 10 - P.x;
    return { small, CL, RT, N1, N2, E1, E2, P, mx: RT.x + RT.w + (small ? 14 : 32) };
  };
  // Groups go under the paths, cards over them.
  const drawGroups = (ctx, T) => {
    C.group(ctx, T.N1.x, T.N1.y, T.N1.w, T.N1.h, T.small ? '노드 1' : '노드 1  192.168.0.11');
    C.group(ctx, T.N2.x, T.N2.y, T.N2.w, T.N2.h, T.small ? '노드 2' : '노드 2  192.168.0.12');
  };
  const drawTopo = (ctx, T, { dimN1 = false, n1Note = '' } = {}) => {
    box(ctx, T.CL, '클라이언트', T.small ? null : '198.51.100.7', {});
    box(ctx, T.RT, '라우터', null, {});
    box(ctx, T.E1, 'eBPF', null, { dim: dimN1 });
    box(ctx, T.E2, 'eBPF', null, {});
    box(ctx, T.P, '파드', T.small ? '.2.7' : '10.244.2.7:8080', {});
    if (n1Note) C.text(ctx, n1Note, T.E1.x + T.E1.w + 12, cy(T.E1), { size: 9, weight: 600, color: '#dc2626', base: 'middle' });
  };
  const num = (ctx, [x, y], n, color) => {
    ctx.beginPath(); ctx.arc(x, y, 8, 0, TAU); ctx.fillStyle = color; ctx.fill();
    C.text(ctx, NUM[n - 1], x, y + 0.5, { size: 11, weight: 700, color: '#fff', align: 'center', base: 'middle' });
  };
  // Paths of the default SNAT case. Requests run 4px above the centre lines, responses 4px below.
  const snatPaths = (T) => {
    const { CL, RT, E1, E2, P, mx } = T, e1 = cx(E1), q = -4, r = 4;
    return {
      req: [
        [[CL.x + CL.w, cy(CL) + q], [RT.x, cy(RT) + q]],
        [[RT.x + RT.w, cy(RT) + q], [mx, cy(RT) + q], [mx, cy(E1) + q], [E1.x, cy(E1) + q]],
        null,
        [[e1 - 6, E1.y + E1.h], [e1 - 6, E2.y]],
        [[E2.x + E2.w, cy(E2) + q], [P.x, cy(E2) + q]],
      ],
      res: [
        [[P.x, cy(E2) + r], [E2.x + E2.w, cy(E2) + r]],
        [[e1 + 6, E2.y], [e1 + 6, E1.y + E1.h]],
        null,
        [[E1.x, cy(E1) + r], [mx + 6, cy(E1) + r], [mx + 6, cy(RT) + r], [RT.x + RT.w, cy(RT) + r], [RT.x, cy(RT) + r], [CL.x + CL.w, cy(CL) + r]],
      ],
    };
  };

  // Overview: the nine steps as a numbered map.
  document.querySelectorAll('[data-figure="cilium-overview"]').forEach((root) => {
    hwa.scene(root, {
      height: 250, fixed: true,
      frame: (ctx, w) => {
        const T = topo(w), S = snatPaths(T);
        drawGroups(ctx, T);
        S.req.forEach((p) => p && C.arrow(ctx, p, 1, U.blue, { width: 1.8 }));
        S.res.forEach((p) => p && C.arrow(ctx, p, 1, U.purple, { width: 1.8 }));
        drawTopo(ctx, T);
        const mid = (p) => at(p, 0.5);
        [[1, mid(S.req[0]), -12], [2, at(S.req[1], 0.25), -12], [4, mid(S.req[3]), 0], [5, mid(S.req[4]), -12]].forEach(([n, [x, y], dy]) => num(ctx, [n === 4 ? x - 14 : x, y + dy], n, U.blue));
        [[6, mid(S.res[0]), 12], [7, mid(S.res[1]), 0], [9, at(S.res[3], 0.9), 12]].forEach(([n, [x, y], dy]) => num(ctx, [n === 7 ? x + 14 : x, y + dy], n, U.purple));
        num(ctx, [T.E1.x + T.E1.w - 2, T.E1.y - 2], 3, U.blue);
        num(ctx, [T.E1.x + T.E1.w - 2, T.E1.y + T.E1.h + 2], 8, U.purple);
      },
    });
  });

  // DSR and Local replay one request and its response on the same frame and show what the app sees.
  const altFig = (id, { req, res, dimN1, n1Note, notes }) => {
    document.querySelectorAll(`[data-figure="${id}"]`).forEach((root) => {
      const SEC = 7, HOLD = 2.5;
      hwa.scene(root, {
        height: 306, still: SEC,
        frame: (ctx, w, h, time, say) => {
          const T = topo(w), t = Math.min(1, (time % (SEC + HOLD)) / SEC);
          const R = req(T), S = res(T), kq = Math.min(1, t * 2), ks = Math.max(0, t * 2 - 1);
          drawGroups(ctx, T);
          C.line(ctx, R, BLUE[2], 1.5); C.line(ctx, S, PURPLE[2], 1.5);
          drawTopo(ctx, T, { dimN1, n1Note: n1Note && T.small ? '광고 안 함' : n1Note });
          if (kq < 1) move(ctx, R, kq, false, false);
          if (ks > 0) move(ctx, S, ks, true, false);
          const back = ks > 0;
          header(ctx, 0, 246, w, back ? LB : CLI, back ? CLI : POD, { title: back ? '클라이언트가 받은 응답' : '파드가 받은 요청', resp: back });
          say(back ? notes[1] : notes[0]);
        },
      });
    });
  };
  altFig('cilium-dsr', {
    req: (T) => { const S = snatPaths(T), x = cx(T.E1) - 6; return [...S.req[0], ...S.req[1].slice(1), [x, cy(T.E1) - 4], [x, cy(T.E2) - 4], [T.P.x, cy(T.E2) - 4]]; },
    res: (T) => [[T.P.x, cy(T.E2) + 4], [T.E2.x + T.E2.w, cy(T.E2) + 4], [T.E2.x, cy(T.E2) + 4], [T.mx, cy(T.E2) + 4], [T.mx, cy(T.RT) + 8], [T.RT.x + T.RT.w, cy(T.RT) + 8], [T.RT.x, cy(T.RT) + 4], [T.CL.x + T.CL.w, cy(T.CL) + 4]],
    notes: ['노드 1은 출발지를 바꾸지 않고 LB IP를 IP 옵션에 실어 노드 2로 넘긴다. 파드는 클라이언트 IP를 본다.', '노드 2가 출발지를 LB IP로 바꿔 라우터로 바로 보낸다. 노드 1을 거치지 않는다.'],
  });
  altFig('cilium-local', {
    req: (T) => [[T.CL.x + T.CL.w, cy(T.CL) - 4], [T.RT.x, cy(T.RT) - 4], [T.RT.x + T.RT.w, cy(T.RT) - 4], [T.mx, cy(T.RT) - 4], [T.mx, cy(T.E2) - 4], [T.E2.x, cy(T.E2) - 4], [T.E2.x + T.E2.w, cy(T.E2) - 4], [T.P.x, cy(T.E2) - 4]],
    res: (T) => [[T.P.x, cy(T.E2) + 4], [T.E2.x + T.E2.w, cy(T.E2) + 4], [T.E2.x, cy(T.E2) + 4], [T.mx + 6, cy(T.E2) + 4], [T.mx + 6, cy(T.RT) + 4], [T.RT.x + T.RT.w, cy(T.RT) + 4], [T.RT.x, cy(T.RT) + 4], [T.CL.x + T.CL.w, cy(T.CL) + 4]],
    dimN1: true, n1Note: '파드 없음: LB IP를 광고하지 않음',
    notes: ['파드가 있는 노드 2만 LB IP를 광고해 라우터가 노드 2로만 보낸다. SNAT 없이 파드에 닿는다.', '응답도 노드 2에서 라우터로 바로 나간다. 파드는 클라이언트 IP를 본다.'],
  });
})();
