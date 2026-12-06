// Cilium post: an outside request reaches ingress-nginx through a BGP node, then the app pod, and the reply leaves by DSR.
// Every figure shares one frame: client, router, node A (BGP peer) and node B (no BGP). Phones stack the nodes as two columns.
(() => {
  const U = hwa.ui, C = hwa.cv, TAU = Math.PI * 2;
  const ease = (t, a, b) => hwa.smooth((t - a) / (b - a));
  const tw = (ctx, s, size = 11, weight = 600) => { ctx.font = U.font(size, weight); return ctx.measureText(s).width; };
  const BLUE = ['#dbeafe', '#1d4ed8', '#93c5fd'], PURPLE = ['#ede9fe', '#6d28d9', '#c4b5fd'];
  const NOTE = '#d9480f', LINK = '#cbd5e1';
  const NUM = '①②③④⑤⑥⑦⑧⑨';
  const cy = (b) => b.y + b.h / 2, cx = (b) => b.x + b.w / 2;
  const at = (pts, k) => C.pathAt(pts, k).slice(-1)[0];

  const tag = (ctx, s, x, y, col) => {
    const cw = tw(ctx, s) + 14;
    ctx.beginPath(); ctx.roundRect(x - cw / 2, y - 10, cw, 20, 6);
    ctx.fillStyle = col[0]; ctx.fill(); ctx.strokeStyle = col[2]; ctx.lineWidth = 1; ctx.stroke();
    C.text(ctx, s, x, y + 0.5, { size: 11, weight: 600, color: col[1], align: 'center', base: 'middle' });
  };
  const dot = (ctx, [x, y], color) => {
    ctx.beginPath(); ctx.arc(x, y, 5, 0, TAU); ctx.fillStyle = color; ctx.fill();
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5; ctx.stroke();
  };
  const num = (ctx, [x, y], n, color) => {
    ctx.beginPath(); ctx.arc(x, y, 8, 0, TAU); ctx.fillStyle = color; ctx.fill();
    C.text(ctx, NUM[n - 1], x, y + 0.5, { size: 11, weight: 700, color: '#fff', align: 'center', base: 'middle' });
  };
  const card = (ctx, b, t, s, { on = false, dim = false, dash } = {}) => {
    ctx.beginPath(); ctx.roundRect(b.x + 0.5, b.y + 0.5, b.w - 1, b.h - 1, 8);
    ctx.fillStyle = '#fff'; ctx.fill();
    ctx.setLineDash(dash || []);
    ctx.strokeStyle = on ? U.accent : '#ced4da'; ctx.lineWidth = on ? 2 : 1; ctx.stroke();
    ctx.setLineDash([]);
    C.text(ctx, t, cx(b), s ? cy(b) - 8 : cy(b), { size: 12, weight: 700, color: dim ? U.muted : U.strong, align: 'center', base: 'middle' });
    if (s) C.text(ctx, s, cx(b), cy(b) + 9, { size: 11, weight: 500, color: dim ? U.muted : '#5f6b76', align: 'center', base: 'middle' });
  };
  const note = (ctx, s, x, y, align = 'left') => C.text(ctx, s, x, y, { size: 12.5, weight: 700, color: NOTE, align, base: 'middle' });
  // What the step looked up: a grey label chip and the real entry.
  const lookup = (ctx, x, y, k, v) => {
    const kw = tw(ctx, k, 11, 700) + 14;
    ctx.beginPath(); ctx.roundRect(x, y - 10, kw, 20, 6); ctx.fillStyle = U.cell; ctx.fill();
    C.text(ctx, k, x + 7, y + 0.5, { size: 11, weight: 700, color: U.text, base: 'middle' });
    C.text(ctx, v, x + kw + 8, y + 0.5, { size: 11.5, weight: 700, color: U.strong, base: 'middle' });
  };
  // Packet card. With cols each row is [field, before, after]; the after value is orange unless it is '그대로'.
  const packetH = (rows, cols) => (cols ? 44 : 28) + rows.length * 19 + 4;
  const packet = (ctx, x, y, w, { title = '패킷 주소', resp = false, cols, rows, hi = -1 }) => {
    const lw = w < 480 ? 50 : 72, c1 = x + 10 + lw, c2 = c1 + Math.min((w - 20 - lw) * 0.54, 190), top = cols ? 44 : 28;
    C.box(ctx, x, y, w, packetH(rows, cols), { fill: U.plot, r: 8 });
    C.text(ctx, title, x + 10, y + 15, { size: 11.5, weight: 700, color: U.strong, base: 'middle' });
    C.text(ctx, resp ? '응답' : '요청', x + w - 10, y + 15, { size: 11, weight: 700, color: resp ? PURPLE[1] : BLUE[1], align: 'right', base: 'middle' });
    if (cols) cols.forEach((s, j) => C.text(ctx, s, j ? c2 : c1, y + 34, { size: 11, weight: 600, color: U.muted, base: 'middle' }));
    rows.forEach(([k, a, b], j) => {
      const ry = y + top + 8 + j * 19;
      C.text(ctx, k, x + 10, ry, { size: 11, weight: 600, color: U.text, base: 'middle' });
      if (b === undefined) return C.text(ctx, a, c1, ry, { size: 11.5, weight: 700, color: j === hi ? NOTE : U.strong, base: 'middle' });
      C.text(ctx, a, c1, ry, { size: 11, weight: 500, color: U.text, base: 'middle' });
      C.text(ctx, b, c2, ry, { size: 11.5, weight: 700, color: b === '그대로' ? U.muted : NOTE, base: 'middle' });
    });
  };
  const table = (ctx, x, y, w, title, rows, { lit = -1, rh = 21 } = {}) => {
    C.box(ctx, x, y, w, 24 + rows.length * rh + 6, { r: 8 });
    C.text(ctx, title, x + 10, y + 14, { size: 11.5, weight: 700, color: U.strong, base: 'middle' });
    rows.forEach(([a, b], j) => {
      const ry = y + 26 + j * rh, on = j === lit;
      if (on) { ctx.fillStyle = BLUE[0]; ctx.fillRect(x + 4, ry, w - 8, rh - 2); }
      C.text(ctx, a, x + 10, ry + rh / 2, { size: 11, weight: on ? 700 : 500, color: on ? BLUE[1] : U.text, base: 'middle' });
      C.text(ctx, b, x + w - 10, ry + rh / 2, { size: 11, weight: on ? 700 : 500, color: on ? BLUE[1] : U.text, align: 'right', base: 'middle' });
    });
  };

  // Addresses used throughout the post.
  const CLI = '198.51.100.7:52000', LB = '203.0.113.10:80', ING = '10.244.2.7:80', INGC = '10.244.2.7:41000', APP = '10.244.1.5:8080';

  // ---- The shared frame, 244px tall. ingA puts ingress-nginx on node A (the Local alternative).
  const MAP = 244;
  const topo = (w, { ingA = false } = {}) => {
    const small = w < 480;
    let CL, RT, NA, NB, EA, EB, PA, PB, mx = 0;
    if (!small) {
      CL = { x: 0, y: 100, w: 96, h: 48 }; RT = { x: 140, y: 100, w: 90, h: 48 };
      const x0 = RT.x + RT.w + 60, nw = w - x0, ex = x0 + 130, px = ex + 84 + 32;
      NA = { x: x0, y: 16, w: nw, h: 86 }; NB = { x: x0, y: 140, w: nw, h: 96 };
      EA = { x: ex, y: 46, w: 84, h: 40 }; EB = { x: ex, y: 180, w: 84, h: 40 };
      PA = { x: px, y: 42, w: x0 + nw - 10 - px, h: 48 }; PB = { x: px, y: 176, w: PA.w, h: 48 };
      mx = RT.x + RT.w + 30;
    } else {
      const cw = (w - 24) / 2, R = w - cw;
      CL = { x: 0, y: 4, w: cw, h: 44 }; RT = { x: R, y: 4, w: cw, h: 44 };
      NB = { x: 0, y: 72, w: cw, h: 168 }; NA = { x: R, y: 72, w: cw, h: 168 };
      EB = { x: 8, y: 98, w: cw - 16, h: 42 }; EA = { x: R + 8, y: 98, w: cw - 16, h: 42 };
      PB = { x: 8, y: 178, w: cw - 16, h: 48 }; PA = { x: R + 8, y: 178, w: cw - 16, h: 48 };
    }
    return { small, CL, RT, NA, NB, EA, EB, PA, PB, APP: ingA ? PB : PA, ING: ingA ? PA : PB, ingA, mx };
  };
  // Link segments. Requests run 4px above (or left of) a centre line, responses 4px below.
  const segs = (T) => {
    const { CL, RT, EA, EB, PA, PB, mx } = T;
    const s = { cl_rt: [[CL.x + CL.w, cy(CL) - 4], [RT.x, cy(RT) - 4]], rt_cl: [[RT.x, cy(RT) + 4], [CL.x + CL.w, cy(CL) + 4]] };
    if (!T.small) {
      const ea = cx(EA), xi = cx(PB) - 14;
      return Object.assign(s, {
        rt_ea: [[RT.x + RT.w, cy(RT) - 4], [mx, cy(RT) - 4], [mx, cy(EA) - 4], [EA.x, cy(EA) - 4]],
        ea_rt: [[EA.x, cy(EA) + 4], [mx + 6, cy(EA) + 4], [mx + 6, cy(RT) + 4], [RT.x + RT.w, cy(RT) + 4]],
        eb_rt: [[EB.x, cy(EB) + 4], [mx + 6, cy(EB) + 4], [mx + 6, cy(RT) + 4], [RT.x + RT.w, cy(RT) + 4]],
        ea_eb: [[ea - 6, EA.y + EA.h], [ea - 6, EB.y]], eb_ea: [[ea + 6, EB.y], [ea + 6, EA.y + EA.h]],
        eb_pb: [[EB.x + EB.w, cy(EB) - 4], [PB.x, cy(EB) - 4]], pb_eb: [[PB.x, cy(EB) + 4], [EB.x + EB.w, cy(EB) + 4]],
        ea_pa: [[EA.x + EA.w, cy(EA) - 4], [PA.x, cy(EA) - 4]], pa_ea: [[PA.x, cy(EA) + 4], [EA.x + EA.w, cy(EA) + 4]],
        pb_pa: [[xi - 6, PB.y], [xi - 6, PA.y + PA.h]], pa_pb: [[xi + 6, PA.y + PA.h], [xi + 6, PB.y]],
      });
    }
    const xa = EA.x + EA.w - 14, xb = EB.x + EB.w - 14, yb = (CL.y + CL.h + T.NB.y) / 2;
    return Object.assign(s, {
      rt_ea: [[xa, RT.y + RT.h], [xa, EA.y]], ea_rt: [[xa - 12, EA.y], [xa - 12, RT.y + RT.h]],
      eb_rt: [[xb, EB.y], [xb, yb], [RT.x + 14, yb], [RT.x + 14, RT.y + RT.h]],
      ea_eb: [[EA.x, cy(EA) - 4], [EB.x + EB.w, cy(EA) - 4]], eb_ea: [[EB.x + EB.w, cy(EA) + 4], [EA.x, cy(EA) + 4]],
      eb_pb: [[cx(EB) - 6, EB.y + EB.h], [cx(EB) - 6, PB.y]], pb_eb: [[cx(EB) + 6, PB.y], [cx(EB) + 6, EB.y + EB.h]],
      ea_pa: [[cx(EA) - 6, EA.y + EA.h], [cx(EA) - 6, PA.y]], pa_ea: [[cx(EA) + 6, PA.y], [cx(EA) + 6, EA.y + EA.h]],
      pb_pa: [[PB.x + PB.w, cy(PB) - 4], [PA.x, cy(PA) - 4]], pa_pb: [[PA.x, cy(PA) + 4], [PB.x + PB.w, cy(PB) + 4]],
    });
  };
  const MAIN = { 1: ['cl_rt'], 2: ['rt_ea'], 4: ['ea_eb'], 5: ['eb_pb'], 7: ['pb_pa'], 8: ['pa_pb'], 9: ['pb_eb', 'eb_rt', 'rt_cl'] };
  const ALL = Object.values(MAIN).flat();
  const badgeAt = (T, S, n) => {
    const m = (k, f = 0.5) => at(S[k], f), off = ([x, y], dx, dy) => [x + dx, y + dy], { EA, ING } = T;
    if (!T.small) return [null, off(m('cl_rt'), 0, -12), off(m('rt_ea', 0.25), 0, -12), [EA.x + EA.w - 2, EA.y - 2], off(m('ea_eb'), -14, 0),
      off(m('eb_pb'), 0, -12), [ING.x + ING.w - 2, ING.y + ING.h + 2], off(m('pb_pa'), -14, 0), off(m('pa_pb'), 14, 0),
      [T.mx - 6, (cy(T.EB) + cy(T.RT)) / 2]][n];
    return [null, off(m('cl_rt'), 0, -12), off(m('rt_ea'), 12, 0), [EA.x + EA.w - 2, EA.y + EA.h + 2], off(m('ea_eb'), 0, -13),
      off(m('eb_pb'), -13, 0), [ING.x + 2, ING.y + ING.h + 2], off(m('pb_pa'), 0, -13), off(m('pa_pb'), 0, 13), m('eb_rt', 0.5)][n];
  };
  const drawGroups = (ctx, T) => {
    C.group(ctx, T.NA.x, T.NA.y, T.NA.w, T.NA.h, T.small ? '노드 A  BGP' : '노드 A  BGP 피어');
    C.group(ctx, T.NB.x, T.NB.y, T.NB.w, T.NB.h, '노드 B  BGP 없음');
  };
  const drawCards = (ctx, T, { on = [], dimB = false } = {}) => {
    const o = (k) => on.includes(k), A = T.ingA ? ['10.244.2.5:8080', '10.244.1.9:80'] : [APP, ING];
    card(ctx, T.CL, '클라이언트', '198.51.100.7', { on: o('CL') });
    card(ctx, T.RT, '라우터', null, { on: o('RT') });
    card(ctx, T.EA, 'eBPF', 'eth0', { on: o('EA') });
    card(ctx, T.EB, 'eBPF', 'eth0', { on: o('EB'), dim: dimB });
    card(ctx, T.APP, '앱 파드', A[0], { on: o('APP'), dim: dimB && T.ingA });
    card(ctx, T.ING, 'ingress-nginx', A[1], { on: o('ING') });
  };
  const chain = (ctx, S, keys, color, width = 1.8) => keys.forEach((k) => C.arrow(ctx, S[k], 1, color, { width }));

  // Overview: the nine steps as a numbered map.
  document.querySelectorAll('[data-figure="cilium-overview"]').forEach((root) => {
    hwa.scene(root, {
      height: MAP + 26, fixed: true,
      frame: (ctx, w) => {
        const T = topo(w), S = segs(T);
        drawGroups(ctx, T);
        chain(ctx, S, [...MAIN[1], ...MAIN[2], ...MAIN[4], ...MAIN[5], ...MAIN[7]], U.blue);
        chain(ctx, S, [...MAIN[8], ...MAIN[9]], U.purple);
        drawCards(ctx, T);
        for (let n = 1; n <= 9; n++) num(ctx, badgeAt(T, S, n), n, n >= 8 ? U.purple : U.blue);
        note(ctx, '④와 ⑦에서 노드를 두 번 건넌다', 0, MAP + 14);
      },
    });
  });

  // One still per step on the same frame: the step's link, what it looked up, and the packet then.
  const STEPS = {
    1: { lit: ['CL'], rows: [['출발', CLI], ['목적', LB]], note: '아직 주소는 바뀌지 않는다',
      aria: '클라이언트가 LB IP 203.0.113.10:80으로 요청을 보낸다.' },
    2: { lit: ['RT', 'EA'], look: ['라우터 경로', '203.0.113.10 → 192.168.0.11 (노드 A)', '203.0.113.10 → 노드 A'], rows: [['출발', CLI], ['목적', LB]],
      note: '노드 B로는 요청이 오지 않는다', aria: '라우터의 경로 표에는 BGP를 맺은 노드 A만 있다.' },
    3: { lit: ['EA'], look: ['Service 맵', '203.0.113.10:80 → 10.244.2.7:80'], cols: ['바뀌기 전', '바뀐 뒤'],
      rows: [['출발', CLI, '그대로'], ['목적', LB, ING], ['IP 옵션', '-', LB]], note: '출발지는 클라이언트 그대로다',
      aria: '노드 A의 eBPF가 Service 맵에서 ingress-nginx 파드를 고르고 목적지를 바꾼다. LB IP는 IP 옵션에 싣는다.' },
    4: { lit: ['EA', 'EB'], look: ['ip route', '10.244.2.0/24 via 192.168.0.12'], rows: [['출발', CLI], ['목적', ING], ['IP 옵션', LB]],
      note: '감싸지 않고 그대로 보낸다', aria: '노드 A가 PodCIDR 경로를 보고 감싸지 않은 채 노드 B로 보낸다.' },
    5: { lit: ['EB', 'ING'], look: ['ipcache', '10.244.2.7 → 이 노드의 파드'], rows: [['출발', CLI], ['목적', ING]],
      note: '파드 안 eth0에 바로 넣는다', aria: '노드 B의 eBPF가 이 노드의 파드인 것을 확인하고 파드 안 eth0으로 바로 넣는다.' },
    6: { lit: ['ING'], look: ['Ingress 규칙', 'shop.example.com/api → Service api', 'shop.example.com/api → api'], cols: ['받은 연결', '새 연결'],
      rows: [['출발', CLI, INGC], ['목적', ING, APP], ['XFF', '-', '198.51.100.7']], note: '앱이 보는 출발지는 ingress 파드다',
      aria: 'ingress-nginx가 앱 파드를 고르고 새 연결을 연다. 클라이언트 IP는 X-Forwarded-For 헤더로 넘긴다.' },
    7: { lit: ['ING', 'APP'], look: ['ipcache', '10.244.1.5 → 노드 A의 파드'], rows: [['출발', INGC], ['목적', APP]],
      note: '파드 주소라 Service 변환이 없다', aria: 'ingress 파드가 노드 A의 앱 파드로 보낸다.' },
    8: { resp: true, lit: ['APP', 'ING'], rows: [['출발', APP], ['목적', INGC]], note: '⑦과 같은 연결을 거꾸로 지난다',
      aria: '앱이 같은 연결로 ingress 파드에 응답한다.' },
    9: { resp: true, lit: ['ING', 'EB', 'CL'], look: ['CT 맵', '이 연결의 LB IP 203.0.113.10:80', 'LB IP 203.0.113.10:80'], cols: ['바뀌기 전', '바뀐 뒤'],
      rows: [['출발', ING, LB], ['목적', CLI, '그대로']], note: '노드 A를 거치지 않고 바로 나간다',
      aria: '노드 B의 eBPF가 출발지를 LB IP로 바꿔 라우터로 바로 보낸다. 노드 A는 거치지 않는다.' },
  };
  // Bottom block shared by step and alternative stills: lookup line, packet card, bold note.
  const bottomH = (s) => 8 + (s.look ? 28 : 0) + packetH(s.rows, s.cols) + 32;
  const bottom = (ctx, w, s) => {
    let y = MAP + 8;
    if (s.look) { lookup(ctx, 0, y + 10, s.look[0], w < 480 && s.look[2] ? s.look[2] : s.look[1]); y += 28; }
    packet(ctx, 0, y, w, s);
    note(ctx, s.note, 0, y + packetH(s.rows, s.cols) + 17);
  };
  Object.entries(STEPS).forEach(([n, s]) => {
    document.querySelectorAll(`[data-figure="cilium-step-${n}"]`).forEach((root) => {
      hwa.scene(root, {
        height: MAP + bottomH(s), fixed: true,
        frame: (ctx, w, h, time, say) => {
          const T = topo(w), S = segs(T), col = s.resp ? U.purple : U.blue;
          drawGroups(ctx, T);
          ALL.forEach((k) => C.line(ctx, S[k], LINK, 1));
          chain(ctx, S, MAIN[n] || [], col, 2.4);
          drawCards(ctx, T, { on: s.lit });
          num(ctx, badgeAt(T, S, +n), +n, col);
          bottom(ctx, w, s);
          say(s.aria);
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
      height: 270, still: SEC,
      frame: (ctx, w, h, time, say) => {
        const small = w < 480, t = Math.min(1, (time % (SEC + HOLD)) / SEC), k = t * 4, st = Math.min(3, Math.floor(k));
        C.group(ctx, 0, 8, w, 254, small ? '노드 B' : '노드 B  192.168.0.12');
        const ew = small ? 58 : 80, E = { x: 10, y: 40, w: ew, h: 44 };
        const bx = E.x + ew + (small ? 12 : 24), B = { x: bx, y: 34, w: w - bx - 10, h: 96 };
        card(ctx, E, 'eth0', 'TCX 훅', { on: st === 0 });
        C.box(ctx, B.x, B.y, B.w, B.h, { fill: '#fff', r: 8 });
        C.text(ctx, small ? 'eBPF' : 'eBPF (from-netdev)', B.x + 10, B.y + 14, { size: 12, weight: 700, color: U.strong, base: 'middle' });
        const rows = [['ipcache', small ? '10.244.2.7: 이 노드' : '10.244.2.7: 이 노드의 엔드포인트'], [small ? '엔드포인트' : '엔드포인트 맵', small ? 'lxc, 정책' : 'lxc 번호, 정책 프로그램'], ['정책 검사', '허용']];
        rows.forEach(([a, b], j) => {
          const ry = B.y + 36 + j * 21, on = st === j + 1 || (st === 3 && j === 2);
          if (on) { ctx.fillStyle = BLUE[0]; ctx.fillRect(B.x + 4, ry - 10, B.w - 8, 20); }
          C.text(ctx, a, B.x + 10, ry, { size: 11, weight: on ? 700 : 600, color: on ? BLUE[1] : U.text, base: 'middle' });
          C.text(ctx, b, B.x + B.w - 10, ry, { size: 11, weight: on ? 700 : 500, color: on ? BLUE[1] : U.text, align: 'right', base: 'middle' });
        });
        const HS = { x: 10, y: 160, w: small ? 92 : 170, h: 46 }, lx = HS.x + HS.w + (small ? 8 : 24), LX = { x: lx, y: 160, w: small ? 44 : 76, h: 46 };
        const ppx = LX.x + LX.w + (small ? 8 : 24), Pd = { x: ppx, y: 146, w: w - ppx - 10, h: 104 };
        card(ctx, HS, small ? '호스트 스택' : '호스트 네트워크 스택', 'netfilter, 라우팅', { dim: true, dash: [3, 3] });
        card(ctx, LX, 'lxc', small ? 'veth' : 'veth 노드 쪽', { dim: true });
        C.box(ctx, Pd.x, Pd.y, Pd.w, Pd.h, { fill: '#fff', r: 9, dash: [3, 3] });
        C.text(ctx, small ? 'ingress 파드' : 'ingress-nginx 파드', Pd.x + 8, Pd.y + 14, { size: 11, weight: 700, color: U.text, base: 'middle' });
        const PE = { x: Pd.x + 8, y: Pd.y + 38, w: Pd.w - 16, h: 46 };
        card(ctx, PE, 'eth0', small ? null : 'veth 파드 쪽', { on: k > 3.9 });
        C.line(ctx, [[LX.x + LX.w, cy(LX) - 2], [PE.x, cy(LX) - 2]], U.now, 1.2);
        C.line(ctx, [[LX.x + LX.w, cy(LX) + 2], [PE.x, cy(LX) + 2]], U.now, 1.2);
        note(ctx, small ? '둘 다 거치지 않는다' : '호스트 스택과 lxc를 거치지 않는다', HS.x, HS.y + HS.h + 18);
        const inP = [[E.x + E.w, cy(E)], [B.x, cy(E)]];
        C.line(ctx, inP, LINK, 1);
        const jx = Math.max(cx(PE), B.x + 20), jump = [[jx, B.y + B.h], [jx, PE.y]];
        C.arrow(ctx, jump, 1, U.blue, { width: 1.8 });
        C.text(ctx, 'bpf_redirect_peer', jx - 8, (B.y + B.h + Pd.y) / 2, { size: 11, weight: 700, color: BLUE[1], align: 'right', base: 'middle' });
        if (k < 1) dot(ctx, at(inP, ease(k, 0.2, 1)), U.blue);
        else if (k < 3) dot(ctx, [B.x + B.w - 14, B.y + 36 + (Math.floor(k) - 1 + (k % 1)) * 21], U.blue);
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
    const NEW = [['출발', INGC], ['목적', APP], ['XFF', '198.51.100.7']];
    hwa.scene(root, {
      height: 306, still: SEC,
      frame: (ctx, w, h, time, say) => {
        const small = w < 480, t = Math.min(1, (time % (SEC + HOLD)) / SEC), st = Math.min(2, Math.floor(t * 3));
        tag(ctx, small ? 'GET /api  Host: shop.example.com' : '받은 요청  GET /api  Host: shop.example.com  출발 198.51.100.7', w / 2, 11, BLUE);
        table(ctx, 0, 30, w, small ? 'Ingress 규칙' : 'Ingress 규칙 (Host, 경로 → Service)', [
          [small ? 'shop.example.com/api' : 'shop.example.com  /api', small ? 'api:8080' : 'Service api:8080'],
          [small ? 'shop.example.com/' : 'shop.example.com  /', small ? 'web:80' : 'Service web:80'],
        ], { lit: 0 });
        table(ctx, 0, 108, w, small ? 'Service api의 파드' : 'upstream: Service api의 EndpointSlice', [
          [small ? '노드 A' : '노드 A의 파드', APP],
          [small ? '노드 B' : '노드 B의 파드', '10.244.2.9:8080'],
        ], { lit: st >= 1 ? 0 : -1 });
        if (st >= 2) packet(ctx, 0, 186, w, { title: '새 연결', rows: NEW, hi: 2 });
        else C.box(ctx, 0, 186, w, packetH(NEW), { dash: [3, 3], r: 8 });
        if (st >= 2) note(ctx, small ? '앱은 출발지로 ingress 파드를 본다' : '앱이 보는 출발지는 ingress 파드다. 클라이언트 IP는 헤더에만 있다', 0, 186 + packetH(NEW) + 17);
        say(NOTES[st]);
      },
    });
  });

  // Alternatives: one still with the request (blue) and the reply (purple) on the same frame.
  const altFig = (id, s) => document.querySelectorAll(`[data-figure="${id}"]`).forEach((root) => {
    hwa.scene(root, {
      height: MAP + bottomH(s), fixed: true,
      frame: (ctx, w, h, time, say) => {
        const T = topo(w, s.opts), S = segs(T);
        drawGroups(ctx, T);
        chain(ctx, S, s.req, U.blue, 2);
        chain(ctx, S, s.res, U.purple, 2);
        drawCards(ctx, T, { dimB: s.dimB });
        bottom(ctx, w, s);
        say(s.aria);
      },
    });
  });
  altFig('cilium-snat', {
    req: ['cl_rt', 'rt_ea', 'ea_eb', 'eb_pb'], res: ['pb_eb', 'eb_ea', 'ea_rt', 'rt_cl'],
    look: ['SNAT', '출발지 198.51.100.7 → 192.168.0.11'], title: 'ingress가 받은 요청',
    rows: [['출발', '192.168.0.11:41000 (노드 A)'], ['목적', ING]], hi: 0, note: '응답이 노드 A를 다시 거친다',
    aria: 'SNAT이면 노드 A가 출발지를 자기 주소로 바꾸고, 응답이 노드 A로 돌아가 주소를 되돌린 뒤 라우터로 나간다.',
  });
  altFig('cilium-local', {
    opts: { ingA: true }, dimB: true, req: ['cl_rt', 'rt_ea', 'ea_pa'], res: ['pa_ea', 'ea_rt', 'rt_cl'],
    look: ['BGP 광고', 'ingress가 있는 노드 A만'], title: 'ingress가 받은 요청',
    rows: [['출발', CLI], ['목적', '10.244.1.9:80']], note: 'ingress까지 노드를 건너지 않는다',
    aria: 'Local이면 라우터가 ingress가 있는 BGP 노드로만 보내고 응답도 그 노드에서 바로 나간다.',
  });
})();
