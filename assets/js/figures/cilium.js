// Cilium post: one LoadBalancer request from the client to a pod on another node and the response back,
// split into nine hops. `cilium-path` plays all hops in turn; `cilium-hop-N` loops hop N only, next to its text.
(() => {
  const U = hwa.ui, C = hwa.cv, TAU = Math.PI * 2;
  const ease = (t, a, b) => hwa.smooth((t - a) / (b - a));
  const tw = (ctx, s, size = 10, weight = 600) => { ctx.font = U.font(size, weight); return ctx.measureText(s).width; };
  const BLUE = ['#dbeafe', '#1d4ed8', '#93c5fd'], ORANGE = ['#fef3c7', '#b45309', '#fcd34d'], PURPLE = ['#ede9fe', '#6d28d9', '#c4b5fd'];
  const WHITE = ['#fff', U.text, U.grid], LINK = '#cbd5e1';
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
  // One hop on repeat, placed next to the text for that hop.
  for (let n = 0; n < 9; n++) {
    document.querySelectorAll(`[data-figure="cilium-hop-${n + 1}"]`).forEach((root) => {
      hwa.scene(root, {
        height: 292, still: SEC,
        frame: (ctx, w, h, time, say) => {
          const t = time % (SEC + HOLD);
          draw(ctx, w, h, n, ease(t, 0.3, SEC - 0.3));
          say(NOTE[n]);
        },
      });
    });
  }
})();
