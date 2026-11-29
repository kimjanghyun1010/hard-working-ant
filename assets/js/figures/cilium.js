// Cilium post: BGP LB IP, eBPF service hooks, map lookup cost, native routing, DSR.
(() => {
  const U = hwa.ui, C = hwa.cv, TAU = Math.PI * 2;
  const ease = (t, a, b) => hwa.smooth((t - a) / (b - a));
  const along = (pts, k) => C.pathAt(pts, k).slice(-1)[0];
  const tw = (ctx, s, size = 10, weight = 600) => { ctx.font = U.font(size, weight); return ctx.measureText(s).width; };
  const fmt = (n) => Math.round(n).toLocaleString('en-US');
  const BLUE = ['#dbeafe', '#1d4ed8', '#93c5fd'], GREEN = ['#dcfce7', '#15803d', '#86efac'], ORANGE = ['#fef3c7', '#b45309', '#fcd34d'];
  const RED = ['#fee2e2', '#dc2626', '#fca5a5'], PURPLE = ['#ede9fe', '#6d28d9', '#c4b5fd'];
  const LINK = '#cbd5e1';
  // Scenes of unequal length, each followed by the same hold.
  const seq = (lens, hold) => {
    const L = lens.map((l) => l + hold), T = L.reduce((a, b) => a + b, 0);
    const at = (i) => L.slice(0, i).reduce((a, b) => a + b, 0);
    const of = (time) => { let x = time % T, i = 0; while (i < L.length - 1 && x >= L[i]) x -= L[i++]; return i; };
    return { n: lens.length, at, of, pos: (time) => { const i = of(time), run = (time % T) - at(i); return { i, run, t: Math.min(run, lens[i]) }; } };
  };
  // Fraction of the path length reached at each point, to light a box when a moving dot gets there.
  const reach = (pts) => {
    const d = [0];
    for (let j = 1; j < pts.length; j++) d.push(d[j - 1] + Math.hypot(pts[j][0] - pts[j - 1][0], pts[j][1] - pts[j - 1][1]));
    return d.map((v) => v / (d[d.length - 1] || 1));
  };
  // Chip centred at (x, y), kept inside 0..maxX when given. col = [bg, fg, line].
  const tag = (ctx, s, x, y, col, { a = 1, size = 10, maxX } = {}) => {
    if (a <= 0) return;
    const cw = tw(ctx, s, size) + 14;
    if (maxX) x = Math.max(cw / 2, Math.min(maxX - cw / 2, x));
    ctx.globalAlpha = Math.min(1, a);
    ctx.beginPath();
    ctx.roundRect(x - cw / 2, y - 9, cw, 18, 5);
    ctx.fillStyle = col[0];
    ctx.fill();
    ctx.strokeStyle = col[2];
    ctx.lineWidth = 1;
    ctx.stroke();
    C.text(ctx, s, x, y + 0.5, { size, weight: 600, color: col[1], align: 'center', base: 'middle' });
    ctx.globalAlpha = 1;
  };
  const dot = (ctx, p, color = U.blue, r = 5, a = 1) => {
    if (a <= 0) return;
    ctx.globalAlpha = Math.min(1, a);
    ctx.beginPath();
    ctx.arc(p[0], p[1], r, 0, TAU);
    ctx.fillStyle = color;
    ctx.fill();
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.globalAlpha = 1;
  };
  const link = (ctx, pts, color = LINK, width = 1) => C.line(ctx, pts, color, width);
  const on = (id, fn) => document.querySelectorAll(`[data-figure="cilium-${id}"]`).forEach(fn);

  // BGP: nodes peer with two routers, advertise each LB IP as a /32, then receive the traffic the routers send them.
  on('bgp', (root) => {
    const LENS = [5, 5.6, 6], S = seq(LENS, 1.8);
    const notes = [
      'Cilium이 BGP를 켠 노드마다 라우터와 TCP 179로 세션(피어)을 맺는다.',
      '노드가 풀에서 받은 LB IP를 /32로 광고하면, 라우터가 그 IP로 가는 길을 노드 둘로 배운다.',
      '사용자가 LB IP로 보낸 요청을 라우터가 배운 두 경로로 나눠 보낸다(ECMP를 켠 경우).',
    ];
    hwa.scene(root, {
      height: 250, still: S.at(2) + LENS[2] + 1, scenes: S, notes,
      frame: (ctx, w, h, time, say) => {
        const { i, t, run } = S.pos(time), narrow = w < 480;
        const cw = narrow ? 54 : 84, rw = narrow ? 90 : 130, ww = narrow ? 100 : 150, rx = cw + (narrow ? 14 : 44), wx = w - ww, RY = [50, 148], H = 52;
        C.pill(ctx, 0, 0, ['BGP 피어', 'LB IP 광고', '트래픽'][i], 'info');
        C.text(ctx, narrow ? 'LB IP .10' : 'LB IP 203.0.113.10 (풀 /27)', w, 11, { size: 10, weight: 600, color: U.text, align: 'right', base: 'middle' });
        const peer = (a, b) => [[wx, RY[b] + H / 2], [rx + rw, RY[a] + H / 2]];
        RY.forEach((y) => link(ctx, [[cw, 124], [rx, y + H / 2]]));
        [0, 1].forEach((a) => [0, 1].forEach((b) => {
          const idx = a * 2 + b, up = i ? 1 : ease(t, 0.6 + idx * 0.8, 1.1 + idx * 0.8);
          C.dashed(ctx, ...peer(a, b)[0], ...peer(a, b)[1], LINK);
          if (up > 0) { ctx.globalAlpha = up; C.line(ctx, peer(a, b), PURPLE[2], 1.5); ctx.globalAlpha = 1; }
        }));
        C.text(ctx, 'TCP 179', (rx + rw + wx) / 2, RY[0] + H / 2 - 8,{ size: 9, weight: 600, color: PURPLE[1], align: 'center' });
        const learned = i === 2 || (i === 1 && t > 3.6);
        RY.forEach((y, a) => C.card(ctx, { x: rx, y, w: rw, h: H, t: `라우터 ${a + 1}`, s: learned ? '/32 경로 2개' : 'AS 64513' }, { lit: i === 1 && learned }));
        RY.forEach((y, b) => C.card(ctx, { x: wx, y, w: ww, h: H, t: `worker ${b + 1}`, s: 'Cilium AS 64512' }, { lit: i === 2 && t > 1.2 }));
        C.card(ctx, { x: 0, y: 98, w: cw, h: 52, t: '사용자', size: 11 });
        if (i === 1) [0, 1].forEach((a) => [0, 1].forEach((b) => {
          const idx = a * 2 + b, k = ease(t, 0.5 + idx * 0.4, 2.3 + idx * 0.4);
          if (k > 0 && k < 1) tag(ctx, narrow ? '/32' : '203.0.113.10/32', ...along(peer(a, b), k), PURPLE, { size: 9 });
        }));
        if (i === 2) for (let q = 0; q < 10; q++) {
          const k = (t - 0.3 - q * 0.5) / 1.6, a = q % 2, b = (q >> 1) % 2;
          if (k > 0 && k < 1) dot(ctx, along([[cw, 124], [rx, RY[a] + H / 2], [rx + rw, RY[a] + H / 2], [wx, RY[b] + H / 2]], k), U.blue, 4.5);
        }
        if (i) C.stamp(ctx, w / 2, 228, i === 1 ? '라우터가 LB IP 경로를 배움' : '두 노드로 나눠 들어옴', i === 1 ? 'info' : 'ok', (run - LENS[i]) / 0.4);
        say(notes[i]);
      },
    });
  });
  // One node: the agent fills the Service map; outside traffic is rewritten at the tc hook, in-cluster connect() at the socket hook.
  on('datapath', (root) => {
    const LENS = [4.4, 5.6, 5.6], S = seq(LENS, 1.8);
    const notes = [
      'cilium-agent가 API 서버에서 Service와 엔드포인트를 받아 커널의 Service 맵에 적는다.',
      '밖에서 온 패킷은 eth0의 tc 훅에서 맵을 찾아 목적지를 파드 IP로 바꾼다.',
      '노드 안 파드가 connect()를 부르면 소켓 훅이 그때 한 번 주소를 바꿔, 패킷은 처음부터 파드 IP로 나간다.',
    ];
    hwa.scene(root, {
      height: 300, still: S.at(1) + LENS[1] + 1, scenes: S, notes,
      frame: (ctx, w, h, time, say) => {
        const { i, t, run } = S.pos(time), narrow = w < 480;
        const cw = narrow ? 50 : 76, nx = cw + 12, nw = w - nx, colW = (nw - 32) / 3, cx = (c) => nx + 8 + c * (colW + 8), cm = (c) => cx(c) + colW / 2;
        C.pill(ctx, 0, 0, ['맵 채우기', '밖에서 온 패킷', '노드 안 connect()'][i]);
        C.text(ctx, 'Service 10.96.0.20:80', w, 11, { size: 10, weight: 600, color: U.text, align: 'right', base: 'middle' });
        C.group(ctx, nx, 32, nw, 74, '사용자 공간');
        C.group(ctx, nx, 116, nw, 150, narrow ? '커널' : '커널 (eBPF)');
        const pod = { x: cx(1), y: 52, w: colW, h: 44, t: '파드 A', s: 'connect()' }, agent = { x: cx(2), y: 52, w: colW, h: 44, t: narrow ? 'agent' : 'cilium-agent', s: 'API 서버 감시' };
        const tc = { x: cx(0), y: 140, w: colW, h: 44, t: 'tc 훅', s: 'eth0 수신' }, sock = { x: cx(1), y: 140, w: colW, h: 44, t: '소켓 훅', s: 'connect()' };
        const map = { x: cx(0), y: 202, w: nw - 16, h: 50, t: 'Service 맵', s: '10.96.0.20:80 → 파드 3개' };
        const client = { x: 0, y: 140, w: cw, h: 44, t: '밖', s: narrow ? '' : '클라이언트', size: 11 };
        link(ctx, [[cw, 162], [tc.x, 162]]);
        link(ctx, [[cm(0), 184], [cm(0), 202]]);
        link(ctx, [[cm(1), 96], [cm(1), 140]]);
        link(ctx, [[cm(1), 184], [cm(1), 202]]);
        link(ctx, [[cm(2), 96], [cm(2), 202]]);
        const k = ease(t, 0.5, LENS[i] - 1.2);
        const pts = i === 0 ? [[cm(2), 96], [cm(2), 202]]
          : i === 1 ? [[cw, 162], [cm(0), 162], [cm(0), 227], [w + 6, 227]]
          : [[cm(1), 96], [cm(1), 162], [cm(1), 227], [w + 6, 227]], f = reach(pts);
        const hit = i === 0 ? k >= 1 : k >= f[2];
        C.card(ctx, client);
        C.card(ctx, pod, { lit: i === 2 && k < f[1] });
        C.card(ctx, agent, { lit: i === 0 && k < 1 });
        C.card(ctx, tc, { lit: i === 1 && k >= f[1] && k < f[2] });
        C.card(ctx, sock, { lit: i === 2 && k >= f[1] && k < f[2] });
        C.card(ctx, map, { lit: hit && run < LENS[i] });
        if (i === 0 && k > 0 && k < 1) tag(ctx, narrow ? '엔드포인트' : 'Service, 엔드포인트', ...along(pts, k), PURPLE, { size: 9, maxX: w });
        if (i > 0 && k > 0 && k < 1) {
          const p = along(pts, k);
          dot(ctx, p);
          tag(ctx, hit ? '목적지 10.244.2.7:8080' : '목적지 10.96.0.20:80', w / 2, 284, BLUE);
        }
        if (i) C.stamp(ctx, w / 2, 284, i === 1 ? 'NIC에서 목적지를 바꿈' : 'connect() 때 한 번만 바꿈', 'info', (run - LENS[i]) / 0.4);
        say(notes[i]);
      },
    });
  });

  // Pod A on node 1 to pod C on node 2: a tunnel wraps the packet in node addresses, native routing follows a route per PodCIDR.
  on('routing', (root) => {
    const LENS = [6, 6], S = seq(LENS, 1.8);
    const notes = [
      '터널: 노드 1이 파드 패킷을 노드 주소의 UDP로 한 번 더 감싸 보내고, 노드 2가 벗긴다. 감싼 50바이트만큼 파드 MTU가 줄어든다.',
      '네이티브 라우팅: 노드 1 라우팅 표의 "10.244.2.0/24 via 노드 2" 한 줄을 보고 감싸지 않고 보낸다.',
    ];
    hwa.scene(root, {
      height: 292, still: S.at(1) + LENS[1] + 1, scenes: S, notes,
      frame: (ctx, w, h, time, say) => {
        const { i, t, run } = S.pos(time), narrow = w < 480, gap = 16, gw = (w - gap) / 2, gx = [0, gw + gap], nat = i === 1;
        const PY = 58, KY = 124, EY = 196, nc = (j) => gx[j] + gw / 2;
        C.pill(ctx, 0, 0, nat ? '네이티브 라우팅' : '터널 (VXLAN)');
        C.text(ctx, `파드 MTU ${nat ? '1,500' : '1,450'}`, w, 11, { size: 10, weight: 600, color: U.text, align: 'right', base: 'middle' });
        [0, 1].forEach((j) => {
          C.group(ctx, gx[j], 32, gw, 210, narrow ? `노드 ${j + 1}` : `노드 ${j + 1}  192.168.0.1${j + 1}`);
          link(ctx, [[nc(j), PY + 44], [nc(j), KY]]);
          link(ctx, [[nc(j), KY + 52], [nc(j), EY]]);
        });
        link(ctx, [[nc(0) + 28, EY + 15], [nc(1) - 28, EY + 15]]);
        const route = nat ? (narrow ? '10.244.2.0/24 → 노드 2' : '10.244.2.0/24 via 노드 2') : (narrow ? 'VXLAN 감싸기' : 'cilium_vxlan 감싸기');
        const k = ease(t, 0.5, LENS[i] - 1.2), pts = [[nc(0), PY + 44], [nc(0), EY + 15], [nc(1), EY + 15], [nc(1), PY + 44]], f = reach(pts);
        [0, 1].forEach((j) => {
          C.card(ctx, { x: gx[j] + 8, y: PY, w: gw - 16, h: 44, t: `파드 ${'AC'[j]}`, s: `10.244.${j + 1}.${j ? 7 : 5}` }, { lit: j === 1 && k >= 1 });
          C.card(ctx, { x: gx[j] + 8, y: KY, w: gw - 16, h: 52, t: j ? (nat ? '라우팅' : 'VXLAN 벗기기') : '라우팅', s: j ? '' : route }, { lit: j === 0 ? k > 0.05 && k < f[1] : k > f[2] && k < 1 });
          C.card(ctx, { x: nc(j) - 28, y: EY, w: 56, h: 30, t: 'eth0', size: 11 });
        });
        if (k > 0 && k < 1) {
          const p = along(pts, k), wrapped = !nat && k > f[1] * 0.6 && k < f[2] + (1 - f[2]) * 0.4;
          dot(ctx, p);
          if (wrapped) tag(ctx, narrow ? '+50B 노드 주소' : '+50B  192.168.0.11 → .12', p[0], p[1] + 22, ORANGE, { size: 9, maxX: w });
          tag(ctx, '10.244.1.5 → 10.244.2.7', p[0], p[1] - 20, BLUE, { size: 9, maxX: w });
        }
        C.stamp(ctx, w / 2, 270, nat ? '감싸지 않음, 라우팅 표 한 줄' : '패킷마다 50바이트 더', nat ? 'info' : 'warn', (run - LENS[i]) / 0.4);
        say(notes[i]);
      },
    });
  });

  // Rules compared per new connection as Services grow: iptables scans KUBE-SERVICES, eBPF does one map lookup.
  on('ebpf', (root) => {
    const SEC = 6, HOLD = 2.4, MAX = 10000;
    hwa.scene(root, {
      height: 250, still: SEC + 1,
      frame: (ctx, w, h, time, say) => {
        const { k } = hwa.loop(time, SEC, HOLD, 1), run = time % (SEC + HOLD), N = MAX * k;
        C.pill(ctx, 0, 0, `Service ${fmt(N)}개`, N > 5000 ? 'warn' : 'info');
        ctx.font = U.font(10);
        C.legend(ctx, w - ctx.measureText('iptables eBPF').width - 48, 11, [['iptables', U.red], ['eBPF', U.blue]]);
        const x0 = 42, x1 = w - 64, y0 = 54, H = 158, X = (v) => x0 + (v / MAX) * (x1 - x0);
        const Y = C.panel(ctx, x0, y0, x1 - x0, H, { title: '새 연결 하나가 비교하는 규칙 수', max: 5000, ticks: [[0, '0'], [2500, '2,500'], [5000, '5,000']] });
        [[0, '0'], [5000, '5천'], [10000, '1만']].forEach(([v, s]) => C.text(ctx, s, X(v), y0 + H + 15, { size: 10, align: v ? (v === MAX ? 'right' : 'center') : 'left' }));
        C.text(ctx, 'Service 수', x1, y0 + H + 30, { size: 10, align: 'right' });
        const xs = Array.from({ length: 41 }, (_, j) => (N * j) / 40);
        C.line(ctx, xs.map((v) => [X(v), Y(v / 2)]), U.red);
        C.line(ctx, xs.map((v) => [X(v), Y(1)]), U.blue);
        const yr = Y(N / 2), yb = Y(1);
        C.dot(ctx, X(N), yr, U.red, `${fmt(N / 2)}번`, Math.min(yr, yb - 14));
        C.dot(ctx, X(N), yb, U.blue, '1번');
        C.stamp(ctx, (x0 + x1) / 2, Y(3600), '5,000번 대 1번', 'info', (run - SEC) / 0.4);
        say(`Service ${fmt(N)}개. iptables는 평균 ${fmt(N / 2)}줄을 훑고, eBPF는 맵을 한 번 찾는다.`);
      },
    });
  });

  // Demo: an external request lands on node 1 and the pod runs on node 2. SNAT hides the client; DSR keeps it and replies directly.
  on('dsr', (root) => {
    const REQ = 2.0, BACK = 2.2, DONE = REQ + 0.3 + BACK;
    const notes = [
      'SNAT에서는 노드 1이 출발 주소를 자기 IP로 바꿔 넘긴다. 파드는 노드 1의 IP만 보고, 응답도 노드 1을 거쳐 돌아간다.',
      'DSR에서는 출발 주소를 그대로 두고 Service IP를 IP 옵션에 실어 넘긴다. 파드는 클라이언트 IP를 보고, 응답은 노드 2의 eBPF가 출발 주소를 LB IP로 바꿔 노드 2에서 바로 내보낸다.',
    ];
    hwa.scene(root, {
      height: 272, still: 6, notes, demo: { modes: ['SNAT (Cluster)', 'DSR'], sec: 5.5, hold: 2.5 },
      frame: (ctx, w, h, time, say, ui) => {
        const narrow = w < 480, dsr = ui.mode === 1, r = time - ui.runAt;
        const cw = narrow ? 70 : 100, g = narrow ? 12 : 30, rest = w - cw - 2 * g, n1w = Math.round(rest * 0.42), n2w = rest - n1w;
        const n1x = cw + g, n2x = n1x + n1w + g, LY = 126, pcx = n2x + n2w / 2;
        C.pill(ctx, 0, 0, dsr ? 'DSR' : 'SNAT', 'info');
        C.text(ctx, dsr ? '응답: 노드 2 → 클라이언트' : '응답: 노드 2 → 노드 1 → 클라이언트', w, 11, { size: 10, weight: 600, color: U.text, align: 'right', base: 'middle' });
        C.group(ctx, n1x, 40, n1w, 160, '노드 1');
        C.group(ctx, n2x, 40, n2w, 160, '노드 2');
        const req = [[cw, LY], [n1x + 8, LY], [n1x + n1w - 8, LY], [n2x + 8, LY], [pcx, LY], [pcx, 152]], fq = reach(req);
        // DSR reply still passes node 2's eBPF, which swaps the pod IP source for the LB IP, then leaves node 2 directly.
        const gx = n2x - g / 2, back = dsr ? [[pcx, 152], [pcx, LY + 12], [n2x + 8, LY + 12], [gx, LY + 12], [gx, 222], [cw / 2, 222], [cw / 2, LY + 26]] :[[pcx, 152], [pcx, LY + 12], [n2x + 8, LY + 12], [n1x + n1w - 8, LY + 12], [n1x + 8, LY + 12], [cw, LY + 12]];
        link(ctx, [[cw, LY], [n1x + 8, LY]]);
        link(ctx, [[n1x + n1w - 8, LY], [n2x + 8, LY]]);
        if (dsr) C.line(ctx, back, LINK, 1);
        const fb = reach(back);
        const kq = r < 0 ? 0 : Math.min(1, r / REQ), kb = r < 0 ? 0 : Math.min(1, (r - REQ - 0.3) / BACK);
        C.card(ctx, { x: 0, y: LY - 26, w: cw, h: 52, t: narrow ? '사용자' : '클라이언트', s: '203.0.113.7' }, { lit: kb >= 1 });
        C.card(ctx, { x: n1x + 8, y: LY - 22, w: n1w - 16, h: 44, t: 'Cilium', s: 'LB IP 받음' }, { lit: kq > fq[1] && kq < fq[3] });
        C.card(ctx, { x: n2x + 8, y: LY - 22, w: n2w - 16, h: 44, t: 'Cilium', s: dsr ? '출발 IP → LB IP' : '' }, { lit: dsr && kb > fb[0] && kb < fb[3] });
        C.card(ctx, { x: n2x + 8, y: 152, w: n2w - 16, h: 40, t: '파드', s: '10.244.2.7' }, { lit: kq >= 1 && kb <= 0 });
        if (kq > 0 && kq < 1) {
          const p = along(req, kq), moved = kq >= fq[2], src = moved && !dsr ? 'src 192.168.0.11' : 'src 203.0.113.7';
          dot(ctx, p, U.blue);
          tag(ctx, src, p[0], p[1] - 22, moved && !dsr ? ORANGE : BLUE, { size: 9, maxX: w });
          if (moved && dsr) tag(ctx, 'IP 옵션: LB IP', p[0], p[1] + 20, PURPLE, { size: 9, maxX: w });
        }
        if (kq >= 1) tag(ctx, dsr ? '본 IP 203.0.113.7' : '본 IP 192.168.0.11', pcx, 82, dsr ? GREEN : RED, { maxX: w });
        if (kb > 0 && kb < 1) {
          const p = along(back, kb);
          dot(ctx, p, '#16a34a');
          if (dsr) tag(ctx, kb < fb[2] ? 'src 10.244.2.7' : 'src 203.0.113.10 (LB IP)', p[0], p[1] - 16, kb < fb[2] ? ORANGE : GREEN, { size: 9, maxX: w });
        }
        C.stamp(ctx, w / 2, 250, dsr ? '클라이언트 IP 그대로' : '파드는 노드 1 IP만 봄', dsr ? 'ok' : 'bad', (r - DONE - 0.2) / 0.4);
        say(`${dsr ? 'DSR' : 'SNAT'}. ${notes[ui.mode]}`);
      },
    });
  });

})();
