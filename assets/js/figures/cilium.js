// Cilium post: an outside request reaches ingress-nginx through a BGP node, then the app pod, and the reply leaves by DSR.
// Every figure shares one frame: client, router, node A (BGP peer) and node B (no BGP).
(() => {
  const U = hwa.ui, C = hwa.cv, TAU = Math.PI * 2;
  const ease = (t, a, b) => hwa.smooth((t - a) / (b - a));
  const tw = (ctx, s, size = 10, weight = 600) => { ctx.font = U.font(size, weight); return ctx.measureText(s).width; };
  const BLUE = ['#dbeafe', '#1d4ed8', '#93c5fd'], ORANGE = ['#fef3c7', '#b45309', '#fcd34d'], PURPLE = ['#ede9fe', '#6d28d9', '#c4b5fd'];
  const LINK = '#cbd5e1';
  const NUM = '①②③④⑤⑥⑦⑧⑨';
  const cy = (b) => b.y + b.h / 2, cx = (b) => b.x + b.w / 2;
  const at = (pts, k) => C.pathAt(pts, k).slice(-1)[0];

  // Chip centred at (x, y). col = [bg, fg, line].
  const tag = (ctx, s, x, y, col, { size = 9 } = {}) => {
    const cw = tw(ctx, s, size) + 12;
    ctx.beginPath(); ctx.roundRect(x - cw / 2, y - 8, cw, 16, 5);
    ctx.fillStyle = col[0]; ctx.fill(); ctx.strokeStyle = col[2]; ctx.lineWidth = 1; ctx.stroke();
    C.text(ctx, s, x, y + 0.5, { size, weight: 600, color: col[1], align: 'center', base: 'middle' });
  };
  const dot = (ctx, [x, y], color) => {
    ctx.beginPath(); ctx.arc(x, y, 5, 0, TAU); ctx.fillStyle = color; ctx.fill();
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5; ctx.stroke();
  };
  const num = (ctx, [x, y], n, color) => {
    ctx.beginPath(); ctx.arc(x, y, 8, 0, TAU); ctx.fillStyle = color; ctx.fill();
    C.text(ctx, NUM[n - 1], x, y + 0.5, { size: 11, weight: 700, color: '#fff', align: 'center', base: 'middle' });
  };
  const box = (ctx, b, t, s, { on = false, dim = false, size = 10, dash } = {}) => C.card(ctx, { ...b, t, s, size }, { lit: on, dim, dash });
  // Packet header card: one row per field; hi marks the row that just changed.
  const header = (ctx, x, y, w, rows, { hi = -1, resp = false, title = '패킷 주소' } = {}) => {
    C.box(ctx, x, y, w, 26 + rows.length * 16, { fill: U.plot, r: 8 });
    C.text(ctx, title, x + 10, y + 13, { size: 9, weight: 600, base: 'middle' });
    C.text(ctx, resp ? '응답' : '요청', x + w - 10, y + 13, { size: 9, weight: 700, color: resp ? PURPLE[1] : BLUE[1], align: 'right', base: 'middle' });
    rows.forEach(([k, v], j) => {
      C.text(ctx, k, x + 10, y + 31 + j * 16, { size: 10, weight: 600, base: 'middle' });
      C.text(ctx, v, x + 58, y + 31 + j * 16, { size: 10.5, weight: 700, color: j === hi ? ORANGE[1] : U.text, base: 'middle' });
    });
  };
  const table = (ctx, x, y, w, title, rows, { lit = -1, col = BLUE, rh = 20 } = {}) => {
    C.box(ctx, x, y, w, 22 + rows.length * rh + 6, { r: 8 });
    C.text(ctx, title, x + 10, y + 13, { size: 10, weight: 700, color: U.text, base: 'middle' });
    rows.forEach(([a, b], j) => {
      const ry = y + 24 + j * rh, on = j === lit;
      if (on) { ctx.fillStyle = col[0]; ctx.fillRect(x + 4, ry, w - 8, rh - 2); }
      C.text(ctx, a, x + 10, ry + rh / 2, { size: 9.5, weight: on ? 700 : 500, color: on ? col[1] : U.text, base: 'middle' });
      C.text(ctx, b, x + w - 10, ry + rh / 2, { size: 9.5, weight: on ? 700 : 500, color: on ? col[1] : U.text, align: 'right', base: 'middle' });
    });
  };

  // Addresses used throughout the post.
  const CLI = '198.51.100.7:52000', LB = '203.0.113.10:80', ING = '10.244.2.7:80', INGC = '10.244.2.7:41000', APP = '10.244.1.5:8080';

  // ---- The shared frame. ingA puts ingress-nginx on node A (the Local alternative).
  const topo = (w, { ingA = false } = {}) => {
    const small = w < 480, CL = { x: 0, y: 100, w: small ? 54 : 96, h: 48 };
    const RT = { x: CL.w + (small ? 14 : 44), y: 100, w: small ? 50 : 90, h: 48 }, x0 = RT.x + RT.w + (small ? 24 : 60), nw = w - x0;
    const NA = { x: x0, y: 16, w: nw, h: 86 }, NB = { x: x0, y: 140, w: nw, h: 96 };
    const ex = x0 + (small ? 34 : 130), EA = { x: ex, y: 46, w: small ? 44 : 84, h: 40 }, EB = { x: ex, y: 180, w: EA.w, h: 40 };
    const px = EA.x + EA.w + (small ? 22 : 32), pw = x0 + nw - 10 - px;
    const top = { x: px, y: 42, w: pw, h: 48 }, bot = { x: px, y: 176, w: pw, h: 48 };
    return { small, CL, RT, NA, NB, EA, EB, APP: ingA ? bot : top, ING: ingA ? top : bot, ingA, mx: RT.x + RT.w + (small ? 14 : 30) };
  };
  const drawGroups = (ctx, T) => {
    C.group(ctx, T.NA.x, T.NA.y, T.NA.w, T.NA.h, T.small ? '노드 A  BGP' : '노드 A  BGP 피어');
    C.group(ctx, T.NB.x, T.NB.y, T.NB.w, T.NB.h, T.small ? '노드 B' : '노드 B  BGP 없음');
  };
  const drawCards = (ctx, T, { on = [], dimB = false } = {}) => {
    const o = (k) => on.includes(k);
    box(ctx, T.CL, '클라이언트', T.small ? null : '198.51.100.7', { on: o('CL') });
    box(ctx, T.RT, '라우터', null, { on: o('RT') });
    box(ctx, T.EA, 'eBPF', T.small ? null : 'eth0', { on: o('EA') });
    box(ctx, T.EB, 'eBPF', T.small ? null : 'eth0', { on: o('EB'), dim: dimB });
    box(ctx, T.APP, T.small ? '앱' : '앱 파드', T.small ? (T.ingA ? '.2.5' : '.1.5') : (T.ingA ? '10.244.2.5:8080' : APP), { on: o('APP'), dim: dimB && T.ingA });
    box(ctx, T.ING, T.small ? 'ingress' : 'ingress-nginx', T.small ? (T.ingA ? '.1.9' : '.2.7') : (T.ingA ? '10.244.1.9:80' : ING), { on: o('ING') });
  };
  // Main path (DSR). Requests 4px above the centre lines, responses 4px below.
  const paths = (T) => {
    const { CL, RT, EA, EB, APP, ING, mx } = T, ea = cx(EA), xi = cx(ING) - 14;
    return {
      1: [[CL.x + CL.w, cy(CL) - 4], [RT.x, cy(RT) - 4]],
      2: [[RT.x + RT.w, cy(RT) - 4], [mx, cy(RT) - 4], [mx, cy(EA) - 4], [EA.x, cy(EA) - 4]],
      4: [[ea - 6, EA.y + EA.h], [ea - 6, EB.y]],
      5: [[EB.x + EB.w, cy(EB) - 4], [ING.x, cy(EB) - 4]],
      7: [[xi - 6, ING.y], [xi - 6, APP.y + APP.h]],
      8: [[xi + 6, APP.y + APP.h], [xi + 6, ING.y]],
      9: [[ING.x, cy(ING) + 4], [EB.x + EB.w, cy(EB) + 4], [EB.x, cy(EB) + 4], [mx + 6, cy(EB) + 4], [mx + 6, cy(RT) + 4], [RT.x + RT.w, cy(RT) + 4], [RT.x, cy(RT) + 4], [CL.x + CL.w, cy(CL) + 4]],
    };
  };

  // Overview: the nine steps as a numbered map.
  document.querySelectorAll('[data-figure="cilium-overview"]').forEach((root) => {
    hwa.scene(root, {
      height: 250, fixed: true,
      frame: (ctx, w) => {
        const T = topo(w), P = paths(T);
        drawGroups(ctx, T);
        [1, 2, 4, 5, 7].forEach((k) => C.arrow(ctx, P[k], 1, U.blue, { width: 1.8 }));
        [8, 9].forEach((k) => C.arrow(ctx, P[k], 1, U.purple, { width: 1.8 }));
        drawCards(ctx, T);
        const m = (k, f = 0.5) => at(P[k], f);
        num(ctx, [m(1)[0], m(1)[1] - 12], 1, U.blue);
        num(ctx, [m(2, 0.25)[0], m(2, 0.25)[1] - 12], 2, U.blue);
        num(ctx, [T.EA.x + T.EA.w - 2, T.EA.y - 2], 3, U.blue);
        num(ctx, [m(4)[0] - 14, m(4)[1]], 4, U.blue);
        num(ctx, [m(5)[0], m(5)[1] - 12], 5, U.blue);
        num(ctx, [T.ING.x + T.ING.w - 2, T.ING.y + T.ING.h + 2], 6, U.blue);
        num(ctx, [m(7)[0] - 14, m(7)[1]], 7, U.blue);
        num(ctx, [m(8)[0] + 14, m(8)[1]], 8, U.purple);
        num(ctx, [m(9, 0.62)[0] - 12, m(9, 0.62)[1]], 9, U.purple);
      },
    });
  });

  // One figure per step on the same frame: the step's path lights up, a dot runs along it, the header shows the packet then.
  const STEPS = {
    1: { path: 1, on: ['CL'], rows: [['출발', CLI], ['목적', LB]], note: '클라이언트가 LB IP 203.0.113.10:80으로 요청을 보낸다.' },
    2: { path: 2, on: ['RT', 'EA'], rows: [['출발', CLI], ['목적', LB]], chip: ['라우터 표: LB IP → 노드 A만', 'RT'], note: '라우터의 경로 표에는 BGP를 맺은 노드 A만 있다. 노드 B로는 오지 않는다.' },
    3: { on: ['EA'], rows: [['출발', CLI], ['목적', ING], ['IP 옵션', LB]], hi: 1, chip: ['DNAT, IP 옵션에 LB IP', 'EA'], title: '바꾼 뒤', note: '노드 A의 eBPF가 Service 맵에서 ingress-nginx 파드를 고르고 목적지를 바꾼다. 출발지는 그대로 두고 LB IP를 IP 옵션에 싣는다.' },
    4: { path: 4, on: ['EA', 'EB'], rows: [['출발', CLI], ['목적', ING], ['IP 옵션', LB]], chip: ['감싸지 않고 라우팅', 'mid4'], note: '노드 A가 PodCIDR 경로를 보고 노드 B로 보낸다. 감싸지 않은 그대로다.' },
    5: { path: 5, on: ['EB', 'ING'], rows: [['출발', CLI], ['목적', ING]], chip: ['bpf_redirect_peer', 'mid5'], note: '노드 B의 eBPF가 이 노드의 파드인 것을 확인하고 파드 안 eth0으로 바로 넣는다.' },
    6: { on: ['ING'], rows: [['출발', INGC], ['목적', APP], ['XFF', '198.51.100.7']], hi: 2, title: '새 연결', chip: ['규칙으로 앱 파드 고름', 'INGup'], note: 'ingress-nginx가 Host와 경로로 앱 파드를 고르고 새 연결을 연다. 클라이언트 IP는 X-Forwarded-For 헤더로 넘긴다.' },
    7: { path: 7, on: ['ING', 'APP'], rows: [['출발', INGC], ['목적', APP]], note: 'ingress 파드가 노드 A의 앱 파드로 보낸다. 노드 B와 노드 A의 eBPF를 지나 앱 파드 eth0에 닿는다.' },
    8: { path: 8, resp: true, on: ['APP', 'ING'], rows: [['출발', APP], ['목적', INGC]], note: '앱이 ingress 파드로 응답한다. 같은 연결을 거꾸로 지난다.' },
    9: { path: 9, resp: true, on: ['ING', 'CL'], rows: [['출발', LB], ['목적', CLI]], hi: 0, chip: ['DSR: 출발지를 LB IP로', 'EBdown'], note: 'ingress가 클라이언트에 응답한다. 노드 B의 eBPF가 출발지를 LB IP로 바꿔 라우터로 바로 보낸다. 노드 A는 거치지 않는다.' },
  };
  const chipAt = (T, P, where) => {
    if (where === 'mid4') return [at(P[4], 0.5)[0] + (T.small ? 44 : 70), at(P[4], 0.5)[1]];
    if (where === 'mid5') return [cx(T.ING), T.ING.y - 12];
    if (where === 'INGup') return [cx(T.ING), T.ING.y - 12];
    if (where === 'EBdown') return [cx(T.EB), T.EB.y + T.EB.h + 10];
    const b = T[where]; return [cx(b), b.y + b.h + 12];
  };
  Object.entries(STEPS).forEach(([n, s]) => {
    document.querySelectorAll(`[data-figure="cilium-step-${n}"]`).forEach((root) => {
      const SEC = 2.6, HOLD = 2.4;
      hwa.scene(root, {
        height: 330, still: SEC,
        frame: (ctx, w, h, time, say) => {
          const T = topo(w), P = paths(T), k = Math.min(1, (time % (SEC + HOLD)) / SEC), e = ease(k, 0.1, 0.9);
          drawGroups(ctx, T);
          [1, 2, 4, 5, 7, 8, 9].forEach((j) => C.line(ctx, P[j], LINK, 1));
          if (s.path) C.line(ctx, C.pathAt(P[s.path], e), s.resp ? PURPLE[2] : BLUE[2], 2.4);
          drawCards(ctx, T, { on: !s.path || k > 0.9 ? s.on : s.on.slice(0, 1) });
          if (s.path) dot(ctx, at(P[s.path], e), s.resp ? U.purple : U.blue);
          if (s.chip && k > 0.6) {
            const [txt, where] = s.chip, [x, y] = chipAt(T, P, where);
            tag(ctx, T.small && txt.includes(':') ? txt.split(':')[0] : txt, x, y, s.resp ? PURPLE : ORANGE);
          }
          header(ctx, 0, 252, w, s.rows, { hi: s.hi ?? -1, resp: !!s.resp, title: s.title || '패킷 주소' });
          say(s.note);
        },
      });
    });
  });

  // ⑤ in detail: what the eBPF program on node B checks before handing the packet to the pod.
  document.querySelectorAll('[data-figure="cilium-redirect"]').forEach((root) => {
    const SEC = 6, HOLD = 2.4, NOTES = [
      'eth0의 TCX 훅에서 eBPF가 패킷을 받는다.',
      'ipcache에서 목적지 10.244.2.7이 이 노드의 엔드포인트인 것을 찾는다.',
      '엔드포인트 맵에서 그 파드의 lxc 번호와 정책 프로그램을 찾고 정책을 검사한다.',
      'bpf_redirect_peer로 파드 안 eth0에 바로 넣는다. 호스트의 netfilter와 라우팅, 노드 쪽 lxc를 거치지 않는다.',
    ];
    hwa.scene(root, {
      height: 262, still: SEC,
      frame: (ctx, w, h, time, say) => {
        const small = w < 480, t = Math.min(1, (time % (SEC + HOLD)) / SEC), k = t * 4, st = Math.min(3, Math.floor(k));
        C.group(ctx, 0, 8, w, 246, small ? '노드 B' : '노드 B  192.168.0.12');
        const ew = small ? 54 : 80, E = { x: 10, y: 40, w: ew, h: 44 };
        const bx = E.x + ew + (small ? 12 : 24), B = { x: bx, y: 34, w: w - bx - 10, h: 96 };
        box(ctx, E, 'eth0', 'TCX 훅', { on: st === 0 });
        C.box(ctx, B.x, B.y, B.w, B.h, { fill: '#fff', r: 8 });
        C.text(ctx, small ? 'eBPF' : 'eBPF (from-netdev)', B.x + 10, B.y + 14, { size: 10, weight: 700, color: U.text, base: 'middle' });
        const rows = [['ipcache', small ? '.2.7: 이 노드' : '10.244.2.7: 이 노드의 엔드포인트'], ['엔드포인트 맵', small ? 'lxc, 정책' : 'lxc 번호, 정책 프로그램'], ['정책 검사', '허용']];
        rows.forEach(([a, b], j) => {
          const ry = B.y + 34 + j * 21, on = st === j + 1 || (st === 3 && j === 2);
          if (on) { ctx.fillStyle = BLUE[0]; ctx.fillRect(B.x + 4, ry - 9, B.w - 8, 19); }
          C.text(ctx, a, B.x + 10, ry, { size: 9.5, weight: on ? 700 : 500, color: on ? BLUE[1] : U.text, base: 'middle' });
          C.text(ctx, b, B.x + B.w - 10, ry, { size: 9.5, weight: on ? 700 : 500, color: on ? BLUE[1] : U.muted, align: 'right', base: 'middle' });
        });
        const HS = { x: 10, y: 160, w: small ? 92 : 170, h: 44 }, lx = HS.x + HS.w + (small ? 10 : 24), LX = { x: lx, y: 160, w: small ? 46 : 76, h: 44 };
        const ppx = LX.x + LX.w + (small ? 10 : 24), Pd = { x: ppx, y: 146, w: w - ppx - 10, h: 100 };
        box(ctx, HS, small ? '호스트 스택' : '호스트 네트워크 스택', small ? '안 거침' : 'netfilter, 라우팅', { dim: true, dash: [3, 3] });
        box(ctx, LX, 'lxc', small ? null : 'veth 노드 쪽', { dim: true });
        C.box(ctx, Pd.x, Pd.y, Pd.w, Pd.h, { fill: '#fff', r: 9, dash: [3, 3] });
        C.text(ctx, small ? 'ingress 파드' : 'ingress-nginx 파드', Pd.x + 8, Pd.y + 13, { size: 9, weight: 600, base: 'middle' });
        const PE = { x: Pd.x + 8, y: Pd.y + 36, w: Pd.w - 16, h: 44 };
        box(ctx, PE, 'eth0', small ? null : 'veth 파드 쪽', { on: k > 3.9 });
        C.line(ctx, [[LX.x + LX.w, cy(LX) - 2], [PE.x, cy(LX) - 2]], U.now, 1.2);
        C.line(ctx, [[LX.x + LX.w, cy(LX) + 2], [PE.x, cy(LX) + 2]], U.now, 1.2);
        const inP = [[E.x + E.w, cy(E)], [B.x, cy(E)]];
        C.line(ctx, inP, LINK, 1);
        const jx = Math.max(cx(PE), B.x + 20), jump = [[jx, B.y + B.h], [jx, PE.y]];
        C.arrow(ctx, jump, 1, BLUE[2], { width: 1.6 });
        C.text(ctx, 'bpf_redirect_peer', jx - 6, (B.y + B.h + Pd.y) / 2, { size: 9, weight: 700, color: BLUE[1], align: 'right', base: 'middle' });
        if (k < 1) dot(ctx, at(inP, ease(k, 0.2, 1)), U.blue);
        else if (k < 3) dot(ctx, [B.x + B.w - 14, B.y + 34 + (Math.floor(k) - 1 + (k % 1)) * 21], U.blue);
        else dot(ctx, at(jump, ease(k - 3, 0, 0.9)), U.blue);
        say(NOTES[st]);
      },
    });
  });

  // ⑥ in detail: ingress-nginx matches Host and path, picks an upstream pod and opens a new connection.
  document.querySelectorAll('[data-figure="cilium-ingress"]').forEach((root) => {
    const SEC = 5.5, HOLD = 2.4, NOTES = [
      '요청의 Host와 경로를 Ingress 규칙과 맞춘다. shop.example.com/api는 Service api로 간다.',
      'Service api의 EndpointSlice에서 받은 파드 목록에서 하나를 고른다. ClusterIP를 거치지 않는다.',
      'ingress 파드 주소로 앱 파드에 새 연결을 열고 클라이언트 IP를 X-Forwarded-For에 담는다.',
    ];
    hwa.scene(root, {
      height: 294, still: SEC,
      frame: (ctx, w, h, time, say) => {
        const small = w < 480, t = Math.min(1, (time % (SEC + HOLD)) / SEC), st = Math.min(2, Math.floor(t * 3));
        tag(ctx, small ? 'GET /api  Host: shop.example.com' : '받은 요청  GET /api  Host: shop.example.com  출발 198.51.100.7', w / 2, 10, BLUE);
        table(ctx, 0, 28, w, small ? 'Ingress 규칙' : 'Ingress 규칙 (Host, 경로 → Service)', [
          [small ? 'shop /api' : 'shop.example.com  /api', 'Service api:8080'],
          [small ? 'shop /' : 'shop.example.com  /', 'Service web:80'],
        ], { lit: 0 });
        table(ctx, 0, 102, w, small ? 'upstream' : 'upstream: Service api의 EndpointSlice', [
          [small ? '노드 A' : '노드 A의 파드', APP],
          [small ? '노드 B' : '노드 B의 파드', '10.244.2.9:8080'],
        ], { lit: st >= 1 ? 0 : -1 });
        if (st >= 2) header(ctx, 0, 176, w, [['출발', INGC], ['목적', APP], ['XFF', '198.51.100.7']], { hi: 2, title: '새 연결' });
        else C.box(ctx, 0, 176, w, 74, { dash: [3, 3], r: 8 });
        C.text(ctx, small ? '앱은 출발지로 ingress 파드를 본다' : '앱이 보는 출발지는 ingress 파드다. 클라이언트 IP는 헤더에만 있다', w / 2, 270, { size: 9.5, weight: 600, color: st >= 2 ? ORANGE[1] : U.muted, align: 'center', base: 'middle' });
        say(NOTES[st]);
      },
    });
  });

  // Alternatives replay one request and its reply on the same frame.
  const altFig = (id, { req, res, opts, dimB, chip, rowsReq, rowsRes, notes }) => {
    document.querySelectorAll(`[data-figure="${id}"]`).forEach((root) => {
      const SEC = 7, HOLD = 2.5;
      hwa.scene(root, {
        height: 330, still: SEC,
        frame: (ctx, w, h, time, say) => {
          const T = topo(w, opts), t = Math.min(1, (time % (SEC + HOLD)) / SEC);
          const R = req(T), S = res(T), kq = Math.min(1, t * 2), ks = Math.max(0, t * 2 - 1), back = ks > 0;
          drawGroups(ctx, T);
          C.line(ctx, R, BLUE[2], 1.5); C.line(ctx, S, PURPLE[2], 1.5);
          drawCards(ctx, T, { dimB });
          if (!back) dot(ctx, at(R, kq), U.blue); else dot(ctx, at(S, ks), U.purple);
          if (chip) tag(ctx, T.small ? chip[3] : chip[0], chip[1](T), chip[2](T), ORANGE);
          header(ctx, 0, 252, w, back ? rowsRes : rowsReq, { title: back ? '클라이언트가 받은 응답' : 'ingress가 받은 요청', resp: back, hi: back ? -1 : 0 });
          say(back ? notes[1] : notes[0]);
        },
      });
    });
  };
  altFig('cilium-snat', {
    req: (T) => { const P = paths(T), x = cx(T.EA) - 6; return [...P[1], ...P[2].slice(1), [x, cy(T.EA) - 4], [x, cy(T.EB) - 4], [T.ING.x, cy(T.EB) - 4]]; },
    res: (T) => { const x = cx(T.EA) + 6; return [[T.ING.x, cy(T.EB) + 4], [x, cy(T.EB) + 4], [x, cy(T.EA) + 4], [T.mx + 6, cy(T.EA) + 4], [T.mx + 6, cy(T.RT) + 4], [T.RT.x + T.RT.w, cy(T.RT) + 4], [T.RT.x, cy(T.RT) + 4], [T.CL.x + T.CL.w, cy(T.CL) + 4]]; },
    chip: ['SNAT: 출발지를 노드 A로', (T) => cx(T.EA) + (T.small ? 40 : 90), (T) => T.EA.y + T.EA.h + 14, 'SNAT'],
    rowsReq: [['출발', '192.168.0.11:41000'], ['목적', ING]], rowsRes: [['출발', LB], ['목적', CLI]],
    notes: ['SNAT이면 노드 A가 출발지를 자기 주소로 바꾼다. ingress가 보는 출발지는 노드 A다.', '응답이 노드 A로 돌아가 주소를 되돌린 뒤 라우터로 나간다. 노드 사이를 한 번 더 건넌다.'],
  });
  altFig('cilium-local', {
    opts: { ingA: true }, dimB: true,
    req: (T) => [[T.CL.x + T.CL.w, cy(T.CL) - 4], [T.RT.x, cy(T.RT) - 4], [T.RT.x + T.RT.w, cy(T.RT) - 4], [T.mx, cy(T.RT) - 4], [T.mx, cy(T.EA) - 4], [T.EA.x, cy(T.EA) - 4], [T.EA.x + T.EA.w, cy(T.EA) - 4], [T.ING.x, cy(T.EA) - 4]],
    res: (T) => [[T.ING.x, cy(T.EA) + 4], [T.EA.x + T.EA.w, cy(T.EA) + 4], [T.EA.x, cy(T.EA) + 4], [T.mx + 6, cy(T.EA) + 4], [T.mx + 6, cy(T.RT) + 4], [T.RT.x + T.RT.w, cy(T.RT) + 4], [T.RT.x, cy(T.RT) + 4], [T.CL.x + T.CL.w, cy(T.CL) + 4]],
    chip: ['ingress가 있는 BGP 노드만 광고', (T) => cx(T.RT) + (T.small ? 10 : 30), (T) => T.RT.y + T.RT.h + 16, 'ingress 노드만'],
    rowsReq: [['출발', CLI], ['목적', '10.244.1.9:80']], rowsRes: [['출발', LB], ['목적', CLI]],
    notes: ['ingress 파드를 BGP 노드에 두고 Local을 걸면 라우터가 그 노드로만 보내고 eBPF는 같은 노드의 ingress만 고른다.', '응답도 노드 A에서 바로 나간다. 노드 사이를 건너지 않는다.'],
  });
})();
