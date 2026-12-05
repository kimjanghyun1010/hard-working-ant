// Cilium post: one LoadBalancer request from the client to a pod on another node and the response back,
// split into nine hops. `cilium-path` plays all hops in turn; `cilium-hop-N` loops hop N only, next to its text.
(() => {
  const U = hwa.ui, C = hwa.cv, TAU = Math.PI * 2;
  const ease = (t, a, b) => hwa.smooth((t - a) / (b - a));
  const tw = (ctx, s, size = 10, weight = 600) => { ctx.font = U.font(size, weight); return ctx.measureText(s).width; };
  const BLUE = ['#dbeafe', '#1d4ed8', '#93c5fd'], ORANGE = ['#fef3c7', '#b45309', '#fcd34d'], PURPLE = ['#ede9fe', '#6d28d9', '#c4b5fd'];
  const WHITE = ['#fff', U.text, U.grid], LINK = '#cbd5e1', RED_LINE = '#fca5a5';
  const NUM = '①②③④⑤⑥⑦⑧⑨';
  const SEC = 3.4, HOLD = 1.4;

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
  // The packet header on each hop: [src, dst, changed?]. Hop 3 and 8 change it halfway through.
  const HDR = [
    [CLI, LB], [CLI, LB], [N1, POD], [N1, POD], [N1, POD],
    [POD, N1], [POD, N1], [LB, CLI], [LB, CLI],
  ];
  const TITLE = [
    '클라이언트 → 라우터', '라우터 → 노드 1', '노드 1의 eBPF', '노드 1 → 노드 2', '노드 2 → 파드',
    '파드 → 노드 2', '노드 2 → 노드 1', '노드 1의 eBPF', '노드 1 → 클라이언트',
  ];
  const NOTE = [
    '클라이언트가 LB IP 203.0.113.10:80으로 요청을 보낸다. 라우터는 BGP로 배운 /32 경로에서 노드 하나를 고른다.',
    '라우터가 패킷을 노드 1의 랜카드(eth0)로 넘긴다. 목적 주소는 아직 LB IP다.',
    '노드 1의 eBPF가 Service 맵에서 파드 10.244.2.7을 고르고, 목적지를 파드로, 출발지를 노드 1로 바꾼다. 연결 추적(CT) 맵에 기록한다.',
    '노드 1의 라우팅 표가 10.244.2.0/24를 노드 2로 보낸다. 네이티브 라우팅이라 감싸지 않는다.',
    '노드 2의 eBPF가 패킷을 파드의 가상 랜선(veth)으로 넘긴다. 파드는 출발지를 노드 1로 본다.',
    '앱이 응답을 노드 1의 주소로 보낸다. 응답은 veth를 지나 노드 2의 eth0로 나간다.',
    '노드 2가 응답을 노드 1로 보낸다. 주소를 되돌릴 기록이 노드 1의 CT 맵에 있기 때문이다.',
    '노드 1의 eBPF가 CT 맵의 기록대로 출발지를 LB IP로, 목적지를 클라이언트로 되돌린다.',
    '응답이 라우터를 거쳐 클라이언트에 닿는다. 클라이언트는 자기가 보낸 LB IP에서 온 응답으로 받는다.',
  ];

  // Layout: client | router | node 1 | node 2, request flows right, response flows back.
  const layout = (w) => {
    const small = w < 480, g = small ? 6 : 20;
    const cw = small ? 52 : 78, rw = small ? 44 : 88, nw = (w - cw - rw - 3 * g) / 2;
    const CL = { x: 0, y: 92, w: cw, h: 52 }, RT = { x: cw + g, y: 92, w: rw, h: 52 };
    const NG = [0, 1].map((k) => ({ x: cw + rw + 2 * g + k * (nw + g), y: 30, w: nw, h: 204 }));
    const inner = (G) => ({
      eth: { x: G.x + 8, y: G.y + 24, w: G.w - 16, h: 26 },
      ebpf: { x: G.x + 8, y: G.y + 74, w: G.w - 16, h: 54 },
      pod: { x: G.x + 8, y: G.y + 150, w: G.w - 16, h: 44 },
    });
    return { small, CL, RT, NG, I: NG.map(inner) };
  };
  const cy = (b) => b.y + b.h / 2, cx = (b) => b.x + b.w / 2;
  const paths = (L) => {
    const { CL, RT, I } = L, [a, b] = I;
    const up = (B, dx) => [[cx(B.eth) + dx, B.eth.y + B.eth.h], [cx(B.eth) + dx, B.ebpf.y + B.ebpf.h / 2]];
    return [
      [[CL.x + CL.w, cy(CL) - 6], [RT.x, cy(RT) - 6]],
      [[RT.x + RT.w, cy(RT) - 6], [a.eth.x, cy(a.eth) - 5]],
      [...up(a, -14), [cx(a.eth) + 14, a.ebpf.y + a.ebpf.h / 2], [cx(a.eth) + 14, a.eth.y + a.eth.h]],
      [[a.eth.x + a.eth.w, cy(a.eth) - 5], [b.eth.x, cy(b.eth) - 5]],
      [[cx(b.eth) - 14, b.eth.y + b.eth.h], [cx(b.eth) - 14, b.pod.y]],
      [[cx(b.eth) + 14, b.pod.y], [cx(b.eth) + 14, b.eth.y + b.eth.h]],
      [[b.eth.x, cy(b.eth) + 5], [a.eth.x + a.eth.w, cy(a.eth) + 5]],
      [[cx(a.eth) + 14, a.eth.y + a.eth.h], [cx(a.eth) + 14, a.ebpf.y + a.ebpf.h / 2], [cx(a.eth) - 14, a.ebpf.y + a.ebpf.h / 2], [cx(a.eth) - 14, a.eth.y + a.eth.h]],
      [[a.eth.x, cy(a.eth) + 5], [RT.x + RT.w, cy(RT) + 6], [CL.x + CL.w, cy(CL) + 6]],
    ];
  };

  // One frame: the whole map, every hop numbered, hop `h` lit with the packet at fraction k.
  const draw = (ctx, w, h, hop, k) => {
    const L = layout(w), { small, CL, RT, NG, I } = L, P = paths(L), resp = hop >= 5;
    C.pill(ctx, 0, 0, `${NUM[hop]} ${TITLE[hop]}`);
    C.text(ctx, resp ? '응답' : '요청', w, 11, { size: 11, weight: 700, color: resp ? PURPLE[1] : BLUE[1], align: 'right', base: 'middle' });
    // Base: boxes and wires.
    C.line(ctx, [[CL.x + CL.w, cy(CL)], [RT.x, cy(RT)]], LINK, 1);
    C.line(ctx, [[RT.x + RT.w, cy(RT)], [I[0].eth.x, cy(I[0].eth)]], LINK, 1);
    C.line(ctx, [[I[0].eth.x + I[0].eth.w, cy(I[0].eth)], [I[1].eth.x, cy(I[1].eth)]], LINK, 1);
    C.card(ctx, { ...CL, t: '클라이언트', s: small ? '.7' : '198.51.100.7', size: small ? 8.5 : 11 }, { lit: hop === 0 && k < 0.1 || hop === 8 && k > 0.9 });
    C.card(ctx, { ...RT, t: '라우터', s: small ? 'BGP' : 'BGP /32 경로', size: small ? 10 : 11 }, { lit: hop === 0 && k > 0.9 || hop === 1 && k < 0.15 });
    NG.forEach((G, n) => {
      C.group(ctx, G.x, G.y, G.w, G.h, small ? `노드 ${n + 1}` : `노드 ${n + 1}  192.168.0.1${n + 1}`);
      const B = I[n];
      C.card(ctx, { ...B.eth, t: 'eth0', size: 10 }, {});
      C.box(ctx, B.ebpf.x, B.ebpf.y, B.ebpf.w, B.ebpf.h, { r: 7 });
      C.text(ctx, 'eBPF', B.ebpf.x + 8, B.ebpf.y + 13, { size: 10, weight: 700, color: U.text, base: 'middle' });
      if (n === 0) {
        const svcOn = hop === 2 && k > 0.3, ctOn = (hop === 2 && k > 0.55) || (hop === 7 && k > 0.3);
        tag(ctx, small ? 'Service 맵' : 'Service 맵  LB → 파드', cx(B.ebpf), B.ebpf.y + 30, svcOn ? BLUE : WHITE);
        tag(ctx, small ? 'CT 맵' : 'CT 맵  주소 바꾼 기록', cx(B.ebpf), B.ebpf.y + 46, ctOn ? ORANGE : WHITE);
      } else {
        tag(ctx, small ? '→ veth' : 'veth로 넘기기', cx(B.ebpf), B.ebpf.y + 36, (hop === 4 || hop === 5) && k > 0.2 && k < 0.8 ? BLUE : WHITE);
      }
      const mine = n === 1;
      C.card(ctx, { ...B.pod, t: '파드', s: mine ? '10.244.2.7' : '10.244.1.5', size: 10 }, { lit: mine && ((hop === 4 && k > 0.9) || (hop === 5 && k < 0.15)), dim: !mine });
    });
    // Hop numbers on every segment; the current one filled.
    // In-node hops put their number on the short leg between eth0 and eBPF, clear of the map chips.
    const SIDE = ['up', 'up', 'left', 'up', 'left', 'right', 'down', 'right', 'down'];
    const AT = [0.5, 0.5, 0.1, 0.5, 0.18, 0.82, 0.5, 0.1, 0.5];
    P.forEach((pts, j) => C.badge(ctx, pts, j + 1, j === hop, SIDE[j], AT[j]));
    // The packet.
    const pts = P[hop];
    C.line(ctx, C.pathAt(pts, k), resp ? PURPLE[2] : BLUE[2], 2);
    dot(ctx, at(pts, k), resp ? U.purple : U.blue);
    // Header panel: source and destination as they are on this hop.
    const changing = (hop === 2 || hop === 7), after = !changing || k > 0.5;
    const [src, dst] = changing && !after ? HDR[hop === 2 ? 1 : 6] : HDR[hop];
    const hy = 244;
    C.box(ctx, 0, hy, w, 44, { fill: U.plot, r: 8 });
    const lx = 12, vx = small ? 48 : 64, col = changing && after ? ORANGE[1] : U.text;
    C.text(ctx, '출발', lx, hy + 14, { size: 10, weight: 600, base: 'middle' });
    C.text(ctx, '목적', lx, hy + 31, { size: 10, weight: 600, base: 'middle' });
    C.text(ctx, src, vx, hy + 14, { size: small ? 10 : 11, weight: 700, color: col, base: 'middle' });
    C.text(ctx, dst, vx, hy + 31, { size: small ? 10 : 11, weight: 700, color: col, base: 'middle' });
    if (changing && after) C.text(ctx, small ? '바뀜' : 'eBPF가 바꿈', w - 10, hy + 22, { size: 10, weight: 700, color: ORANGE[1], align: 'right', base: 'middle' });
  };

  // All nine hops in turn, with scene buttons 1..9.
  document.querySelectorAll('[data-figure="cilium-path"]').forEach((root) => {
    const S = hwa.loopScenes(SEC, HOLD, 9);
    hwa.scene(root, {
      height: 292, still: S.at(2) + SEC, scenes: S, notes: NOTE,
      frame: (ctx, w, h, time, say) => {
        const { i, t } = hwa.loop(time, SEC, HOLD, 9);
        draw(ctx, w, h, i, ease(t, 0.3, SEC - 0.3));
        say(NOTE[i]);
      },
    });
  });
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
  const hopFig = (n, height, notes, frame) => {
    document.querySelectorAll(`[data-figure="cilium-hop-${n}"]`).forEach((root) => {
      const N = notes.length, S = hwa.stepScenes(N, STEP, SHOLD);
      hwa.scene(root, {
        height, still: N * STEP + 0.5, scenes: S, notes,
        frame: (ctx, w, h, time, say) => {
          const s = hwa.steps(time, N, STEP, SHOLD), cur = s.done ? N - 1 : s.active;
          const k = (i) => (s.done || i < cur ? 1 : i > cur ? 0 : ease((time % (N * STEP + SHOLD)) - i * STEP, 0.15, STEP - 0.4));
          C.pill(ctx, 0, 0, `${NUM[n - 1]} ${TITLE[n - 1]}`);
          frame(ctx, w, h, cur, k, w < 480);
          say(notes[cur]);
        },
      });
    });
  };

  // ① Client → router: the router looks up the /32 it learned by BGP and picks one of two nodes.
  hopFig(1, 236, [
    '클라이언트가 203.0.113.10:80으로 요청을 보낸다.',
    '라우터가 목적지로 가는 길을 표에서 찾는다. BGP로 배운 /32 경로가 노드 1, 노드 2 두 줄이다.',
    '길이 둘이라 연결마다 하나를 고른다(ECMP). 이번 연결은 노드 1이다. 주소는 바뀌지 않는다.',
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
    '노드 1이 목적지 10.244.2.7로 가는 길을 라우팅 표에서 찾는다. 10.244.2.0/24는 노드 2로 간다.',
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
    '노드 2의 eBPF가 패킷을 먼저 보고, 목적지 10.244.2.7이 이 노드의 파드인 것을 확인한다.',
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
    '응답이 veth를 지나 노드 2로 나오고, eBPF를 거쳐 eth0으로 나간다.',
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
    '응답이 클라이언트에 닿는다. 출발지가 203.0.113.10:80이라, 요청을 보낸 주소에서 온 응답으로 받는다.',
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
})();
