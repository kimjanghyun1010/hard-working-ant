// Cilium post: client → LB IP → BGP node-1 → ingress-nginx on node-3 (no BGP) → app pod, and the DSR reply.
// Addresses: client 198.51.100.7, LB 203.0.113.10, node-N = 192.168.0.1N with PodCIDR 10.244.N.0/24.
(() => {
  const U = hwa.ui, C = hwa.cv, TAU = Math.PI * 2;
  const ease = (t, a, b) => hwa.smooth((t - a) / (b - a));
  const tw = (ctx, s, size = 11, weight = 600) => { ctx.font = U.font(size, weight); return ctx.measureText(s).width; };
  const BLUE = ['#dbeafe', '#1d4ed8', '#93c5fd'], PURPLE = ['#ede9fe', '#6d28d9', '#c4b5fd'], ORANGE = ['#fff4e6', '#d9480f', '#ffc078'];
  const NOTE = '#d9480f', LINK = '#cbd5e1', BUS = '#adb5bd';
  const cy = (b) => b.y + b.h / 2, cx = (b) => b.x + b.w / 2;
  const at = (pts, k) => C.pathAt(pts, k).slice(-1)[0];
  const each = (id, fn) => document.querySelectorAll(`[data-figure="${id}"]`).forEach(fn);
  const pick = (s, small) => (Array.isArray(s) ? s[small ? 1 : 0] : s);
  const ink = (col) => (col === U.blue ? BLUE[1] : col === U.purple ? PURPLE[1] : col === U.orange ? ORANGE[1] : col);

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
    C.text(ctx, String(n), x, y + 0.5, { size: 11, weight: 700, color: '#fff', align: 'center', base: 'middle' });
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
  // Text on a plate of the background colour, so a line passing behind it does not cut the letters.
  const lbl = (ctx, s, x, y, color, { align = 'center', bg = '#fff', size = 11, weight = 700 } = {}) => {
    const wd = tw(ctx, s, size, weight), x0 = align === 'center' ? x - wd / 2 : align === 'right' ? x - wd : x;
    ctx.fillStyle = bg; ctx.fillRect(x0 - 3, y - size / 2 - 3, wd + 6, size + 6);
    C.text(ctx, s, x, y, { size, weight, color, align, base: 'middle' });
  };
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
      if (b === undefined) return C.text(ctx, a, c1, ry, { size: 11.5, weight: 700, color: [].concat(hi).includes(j) ? NOTE : U.strong, base: 'middle' });
      C.text(ctx, a, c1, ry, { size: 11, weight: 500, color: U.text, base: 'middle' });
      C.text(ctx, b, c2, ry, { size: 11.5, weight: 700, color: b === '그대로' ? U.muted : NOTE, base: 'middle' });
    });
  };
  const tableH = (n, rh = 21) => 24 + n * rh + 6;
  const table = (ctx, x, y, w, title, rows, { lit = -1, rh = 21 } = {}) => {
    C.box(ctx, x, y, w, tableH(rows.length, rh), { r: 8 });
    C.text(ctx, title, x + 10, y + 14, { size: 11.5, weight: 700, color: U.strong, base: 'middle' });
    rows.forEach(([a, b], j) => {
      const ry = y + 26 + j * rh, on = j === lit;
      if (on) { ctx.fillStyle = BLUE[0]; ctx.fillRect(x + 4, ry, w - 8, rh - 2); }
      C.text(ctx, a, x + 10, ry + rh / 2, { size: 11, weight: on ? 700 : 500, color: on ? BLUE[1] : U.text, base: 'middle' });
      C.text(ctx, b, x + w - 10, ry + rh / 2, { size: 11, weight: on ? 700 : 500, color: on ? BLUE[1] : U.text, align: 'right', base: 'middle' });
    });
  };
  const AR = (ctx, pts, col, width = 2) => C.arrow(ctx, pts, 1, col, { width });

  // ---- Sequence diagram that plays row by row. rows: ['msg', from, to, text, colour, dashed] | ['act', col, text, colour].
  // Any text may be [desktop, phone]. An act in U.muted is greyed and dashed: nothing happens on that column.
  const ROW = { msg: 38, act: 34 }, STEP = 1.1, HOLD = 2.6;
  const seq = (id, cols, rows, aria) => each(id, (root) => hwa.scene(root, {
    height: 58 + rows.reduce((s, r) => s + ROW[r[0]], 0) + 6, still: rows.length * STEP + 0.5,
    frame: (ctx, w, h, time, say) => {
      const small = w < 480, n = cols.length, X = (c) => (w / n) * (c + 0.5), bw = Math.min(w / n - 8, 180);
      const st = hwa.steps(time, rows.length, STEP, HOLD);
      cols.forEach((c, i) => C.line(ctx, [[X(i), 48], [X(i), h - 4]], LINK, 1));
      // A name too wide for its column gives way to the short second name, shown alone.
      cols.forEach(([t, s], i) => {
        const tight = s && tw(ctx, pick(t, small), 12, 700) > bw - 8;
        card(ctx, { x: X(i) - bw / 2, y: 2, w: bw, h: 44 }, tight ? pick(s, small) : pick(t, small), tight || !s || pick(t, small).includes(pick(s, small)) ? null : pick(s, small));
      });
      let y = 58;
      rows.forEach(([k, ...a], i) => {
        const kk = st.k(i);
        if (kk > 0) {
          ctx.save(); ctx.globalAlpha = Math.min(1, kk * 1.5);
          if (k === 'msg') {
            const [f, to, s, col = U.blue, dash] = a, d = to > f ? 1 : -1, x0 = X(f) + d * 4, x1 = X(to) - d * 4, ay = y + 27;
            C.arrow(ctx, [[x0, ay], [x1, ay]], kk, col, { width: st.active === i ? 2.4 : 1.8, dash: dash ? [5, 4] : undefined });
            const txt = pick(s, small), half = tw(ctx, txt, 11.5, 700) / 2, mx = Math.max(half + 2, Math.min(w - half - 2, (x0 + x1) / 2));
            C.text(ctx, txt, mx, ay - 11, { size: 11.5, weight: 700, color: ink(col), align: 'center', base: 'middle' });
          } else {
            const [c, s, col = U.strong] = a, txt = pick(s, small), bwid = tw(ctx, txt, 11.5, 700) + 18;
            const bx = Math.max(0, Math.min(w - bwid, X(c) - bwid / 2)), off = col === U.muted;
            ctx.beginPath(); ctx.roundRect(bx + 0.5, y + 5.5, bwid - 1, 24, 6);
            ctx.fillStyle = col === U.purple ? PURPLE[0] : off ? U.plot : col === U.orange ? ORANGE[0] : U.cell; ctx.fill();
            ctx.setLineDash(off ? [3, 3] : []);
            ctx.strokeStyle = col === U.purple ? PURPLE[2] : col === U.orange ? ORANGE[2] : off ? '#adb5bd' : U.grid; ctx.lineWidth = 1; ctx.stroke();
            ctx.setLineDash([]);
            C.text(ctx, txt, bx + bwid / 2, y + 18, { size: 11.5, weight: 700, color: ink(col), align: 'center', base: 'middle' });
          }
          ctx.restore();
        }
        y += ROW[k];
      });
      say(aria);
    },
  }));

  // ---- Overview: control plane, two routers, three nodes on one VLAN, and the request and reply as nine numbered steps.
  const ovLayout = (w) => {
    const small = w < 480, lw = small ? 70 : 118, bus = lw + (small ? 12 : 30), x0 = bus + (small ? 12 : 30), nw = w - x0;
    const ac = small ? 96 : 150, px = x0 + 10 + ac + (small ? 10 : 40), pw = x0 + nw - 10 - px;
    const N = [0, 1, 2].map((i) => {
      const y = 84 + i * 138, AG = { x: x0 + 10, y: y + 26, w: ac, h: 34 }, EB = { x: x0 + 10, y: y + 76, w: ac, h: 38 };
      return { G: { x: x0, y, w: nw, h: 124 }, AG, EB, P: { x: px, y: EB.y - 3, w: pw, h: 44 }, R: { x: 0, y: AG.y, w: lw, h: EB.y + EB.h - AG.y } };
    });
    return { small, bus, CL: { x: 0, y: 8, w: lw, h: 46 }, CP: { x: x0, y: 0, w: nw, h: 70 }, N };
  };
  each('cilium-overview', (root) => hwa.scene(root, {
    height: 534, fixed: true,
    frame: (ctx, w, h, time, say) => {
      const { small, bus, CL, CP, N } = ovLayout(w), [n1, n2, n3] = N, e1 = cy(n1.EB), e3 = cy(n3.EB), R1 = n1.R, xc = cx(CL);
      C.group(ctx, CP.x, CP.y, CP.w, CP.h, '컨트롤 플레인');
      const cw = (CP.w - 30) / 2, API = { x: CP.x + 10, y: 24, w: cw, h: 40 }, OP = { x: CP.x + 20 + cw, y: 24, w: cw, h: 40 };
      const HEAD = [['node-1  192.168.0.11', 'node-1'], ['node-2  192.168.0.12', 'node-2'], ['node-3  192.168.0.13', 'node-3']];
      const LABEL = [['enable-bgp, bgp-peer=core1', 'bgp-peer=core1'], ['enable-bgp, bgp-peer=core2', 'bgp-peer=core2'], ['라벨 없음, BGP 없음', 'BGP 없음']];
      N.forEach((n, i) => C.group(ctx, n.G.x, n.G.y, n.G.w, n.G.h, pick(HEAD[i], small)));
      // Wires: the VLAN bus, each eth0 and router port on it, BGP sessions, the API watch and agent → eBPF map writes.
      C.line(ctx, [[bus, R1.y - 8], [bus, n3.G.y + n3.G.h]], BUS, 3);
      N.forEach((n) => C.line(ctx, [[bus, cy(n.EB)], [n.EB.x, cy(n.EB)]], BUS, 1.5));
      [n1, n2].forEach((n) => C.line(ctx, [[n.R.x + n.R.w, cy(n.R)], [bus, cy(n.R)]], BUS, 1.5));
      [n1, n2].forEach((n) => C.arrow(ctx, [[n.R.x + n.R.w, cy(n.AG)], [n.AG.x, cy(n.AG)]], 1, U.orange, { width: 1.6, dash: [5, 4] }));
      const xw = n1.AG.x + n1.AG.w - 16;
      C.arrow(ctx, [[xw, API.y + API.h], [xw, n1.AG.y]], 1, U.muted, { width: 1.2, dash: [3, 3] });
      N.forEach((n) => C.arrow(ctx, [[n.AG.x + 24, n.AG.y + n.AG.h], [n.AG.x + 24, n.EB.y]], 1, U.muted, { width: 1.2 }));
      // Request (blue) and reply (purple).
      AR(ctx, [[xc - 5, CL.y + CL.h], [xc - 5, R1.y]], U.blue);
      AR(ctx, [[R1.x + R1.w, e1 - 6], [n1.EB.x, e1 - 6]], U.blue);
      AR(ctx, [[n1.EB.x, e1 + 6], [bus - 4, e1 + 6], [bus - 4, e3 - 6], [n3.EB.x, e3 - 6]], U.blue);
      AR(ctx, [[n3.EB.x + n3.EB.w, e3 - 4], [n3.P.x, e3 - 4]], U.blue);
      const xp = cx(n1.P);
      AR(ctx, [[xp - 6, n3.P.y], [xp - 6, n1.P.y + n1.P.h]], U.blue);
      AR(ctx, [[xp + 6, n1.P.y + n1.P.h], [xp + 6, n3.P.y]], U.purple);
      AR(ctx, [[n3.P.x, e3 + 4], [n3.EB.x + n3.EB.w, e3 + 4]], U.purple);
      AR(ctx, [[n3.EB.x, e3 + 6], [bus + 4, e3 + 6], [bus + 4, e1 + 14], [R1.x + R1.w, e1 + 14]], U.purple);
      AR(ctx, [[xc + 5, R1.y], [xc + 5, CL.y + CL.h]], U.purple);
      // Cards and labels on top of the wires.
      card(ctx, API, small ? 'API 서버' : 'kube-apiserver', small ? null : 'Service, CRD 저장');
      card(ctx, OP, small ? 'operator' : 'cilium-operator', small ? null : 'LB IP, PodCIDR 할당');
      card(ctx, CL, '클라이언트', '198.51.100.7');
      [n1, n2].forEach((n, i) => card(ctx, n.R, small ? `core${i + 1}` : `라우터 core${i + 1}`, small ? '라우터' : 'AS 65133'));
      N.forEach((n, i) => {
        lbl(ctx, pick(LABEL[i], small), n.G.x + n.G.w - 10, n.G.y + 16, i < 2 ? ORANGE[1] : U.muted, { align: 'right', bg: U.plot });
        card(ctx, n.AG, 'cilium-agent');
        card(ctx, n.EB, 'eBPF', small ? 'eth0' : 'eth0 TCX 훅');
        lbl(ctx, '맵 기록', n.AG.x + 32, n.AG.y + n.AG.h + 8, U.muted, { align: 'left', bg: U.plot, weight: 600 });
      });
      [n1, n2].forEach((n) => lbl(ctx, 'BGP', (n.R.x + n.R.w + n.AG.x) / 2, cy(n.AG) - 10, ORANGE[1]));
      lbl(ctx, 'watch', xw + 6, (API.y + API.h + n1.AG.y) / 2 + 6, U.muted, { align: 'left', bg: '#fff', weight: 600 });
      card(ctx, n1.P, '앱 파드', '10.244.1.5:8080');
      card(ctx, n3.P, 'ingress-nginx', '10.244.3.7:80');
      if (!small) lbl(ctx, '목적 203.0.113.10:80', xc + 12, (CL.y + CL.h + R1.y) / 2, BLUE[1], { align: 'left' });
      C.text(ctx, small ? 'VLAN' : '노드 네트워크 VLAN', bus, n3.G.y + n3.G.h + 14, { size: 11, weight: 600, color: U.muted, align: 'center', base: 'middle' });
      const B = [
        [xc - 17, (CL.y + CL.h + R1.y) / 2], [(R1.x + R1.w + n1.EB.x) / 2, e1 - 18], [n1.EB.x + n1.EB.w - 2, n1.EB.y - 2], [bus - 4, n2.G.y + 4],
        small ? [n3.P.x + 2, n3.P.y - 2] : [(n3.EB.x + n3.EB.w + n3.P.x) / 2, e3 - 18], [n3.P.x + n3.P.w - 2, n3.P.y + n3.P.h + 2],
        [xp - 19, cy(n2.EB)], [xp + 19, cy(n2.EB)], [bus + 4, n3.G.y + 22],
      ];
      B.forEach((p, i) => num(ctx, p, i + 1, i >= 7 ? U.purple : U.blue));
      note(ctx, small ? '4번과 7번에서 노드를 건넌다' : '4번에서 node-1 → node-3, 7번에서 node-3 → node-1로 노드를 두 번 건넌다', 0, 522);
      say('라우터 core1과 BGP를 맺은 node-1이 요청을 받고 eBPF가 node-3의 ingress-nginx로 보낸다. ingress가 node-1의 앱 파드로 새 연결을 열고 응답은 node-3에서 라우터로 바로 나간다.');
    },
  }));

  // ---- Parts: operator and API server for the cluster; on a node the agent in user space writes maps,
  // and the eBPF programs in the kernel read them while the packet goes eth0 → eBPF → pod without the agent.
  each('cilium-parts', (root) => hwa.scene(root, {
    height: 340, fixed: true,
    frame: (ctx, w, h, time, say) => {
      const small = w < 480, cw = (w - 30) / 2, API = { x: 10, y: 24, w: cw, h: 40 }, OP = { x: 20 + cw, y: 24, w: cw, h: 40 };
      C.group(ctx, 0, 0, w, 70, '컨트롤 플레인');
      C.group(ctx, 0, 84, w, h - 88, 'node-1');
      const US = { x: 10, y: 106, w: w - 20, h: 66 }, KS = { x: 10, y: 182, w: w - 20, h: 144 };
      [[US, '사용자 공간'], [KS, '커널']].forEach(([b, s]) => {
        C.box(ctx, b.x, b.y, b.w, b.h, { fill: '#fff', r: 8 });
        C.text(ctx, s, b.x + b.w - 8, b.y + 12, { size: 11, weight: 600, color: U.muted, align: 'right', base: 'middle' });
      });
      const aw = small ? 130 : 180, AG = { x: 20, y: US.y + 20, w: aw, h: 40 };
      const MAP = { x: 20, y: KS.y + 24, w: KS.w - 20, h: 54 }, ry = MAP.y + MAP.h + 20, g = small ? 22 : 40, ew = small ? 56 : 80;
      const ETH = { x: 20, y: ry, w: ew, h: 40 }, rest = MAP.w - ew - 2 * g;
      const EB = { x: ETH.x + ew + g, y: ry, w: rest / 2, h: 40 }, PE = { x: ETH.x + ew + 2 * g + rest / 2, y: ry, w: rest / 2, h: 40 };
      // Wires under the cards: watch, map writes, map reads, and the packet.
      const xa = cx(AG);
      C.arrow(ctx, [[xa, API.y + API.h], [xa, AG.y]], 1, U.muted, { width: 1.2, dash: [3, 3] });
      C.arrow(ctx, [[xa, AG.y + AG.h], [xa, MAP.y]], 1, U.muted, { width: 1.6 });
      C.arrow(ctx, [[cx(EB), EB.y], [cx(EB), MAP.y + MAP.h]], 1, U.blue, { width: 1.6 });
      AR(ctx, [[ETH.x + ETH.w, cy(ETH)], [EB.x, cy(ETH)]], U.blue);
      AR(ctx, [[EB.x + EB.w, cy(EB)], [PE.x, cy(EB)]], U.blue);
      card(ctx, API, small ? 'API 서버' : 'kube-apiserver');
      card(ctx, OP, 'cilium-operator', 'Deployment');
      card(ctx, AG, 'cilium-agent', 'DaemonSet');
      card(ctx, ETH, 'eth0');
      card(ctx, EB, small ? 'eBPF' : 'eBPF 프로그램', 'TCX 훅');
      card(ctx, PE, '파드 eth0', small ? null : '10.244.1.5');
      C.box(ctx, MAP.x, MAP.y, MAP.w, MAP.h, { fill: U.plot, r: 8 });
      C.text(ctx, 'eBPF 맵', MAP.x + 10, MAP.y + 14, { size: 11.5, weight: 700, color: U.strong, base: 'middle' });
      const MC = ['Service', 'CT', 'ipcache', '엔드포인트'], mw = (MAP.w - 20 - 6 * 3) / 4;
      MC.forEach((s, j) => {
        const x = MAP.x + 10 + j * (mw + 6);
        C.box(ctx, x, MAP.y + 26, mw, 22, { fill: '#fff', r: 5 });
        C.text(ctx, s, x + mw / 2, MAP.y + 37.5, { size: 11, weight: 600, color: U.text, align: 'center', base: 'middle' });
      });
      lbl(ctx, 'watch', xa + 6, (API.y + API.h + US.y) / 2 + 4, U.muted, { align: 'left', bg: U.plot, weight: 600 });
      lbl(ctx, '기록', xa + 6, (AG.y + AG.h + MAP.y) / 2, U.muted, { align: 'left', weight: 600 });
      lbl(ctx, '조회', cx(EB) + 6, (MAP.y + MAP.h + EB.y) / 2, BLUE[1], { align: 'left' });
      say(root.querySelector('figcaption')?.textContent || '');
    },
  }));

  // ---- LB IPAM: who picks the address, and the pool as cells.
  seq('cilium-lbipam', [['kubectl'], ['API 서버'], ['cilium-operator', 'operator'], ['cilium-agent', 'agent'], ], [
    ['msg', 0, 1, ['Service ingress-nginx  type: LoadBalancer', 'LoadBalancer']],
    ['msg', 1, 2, ['watch  EXTERNAL-IP <pending>', 'watch']],
    ['act', 2, ['lb-pool-lab → 203.0.113.10', '203.0.113.10']],
    ['msg', 2, 1, ['status.loadBalancer.ingress  203.0.113.10', 'status .10'], U.purple],
    ['msg', 1, 3, ['watch  LB IP 203.0.113.10', 'watch']],
    ['act', 3, ['BGP 광고, eBPF Service 맵', 'BGP, eBPF 맵']],
  ], 'Service를 만들면 operator가 풀에서 빈 주소를 골라 status에 쓰고, 노드마다 도는 agent가 그 변경을 받아 BGP 광고와 eBPF 맵을 고친다.');

  each('cilium-pool', (root) => hwa.scene(root, {
    height: (w) => (w < 480 ? 222 : 136), still: 10 * 0.45 + 0.5,
    frame: (ctx, w, h, time, say) => {
      // Cells .1 to .9 fill one by one for other Services, then .10 goes to ingress-nginx; hold, then the pool empties and refills.
      const small = w < 480, per = small ? 8 : 16, gap = 4, cw = (w - (per - 1) * gap) / per, ch = 32, st = hwa.steps(time, 10, 0.45, 2.6);
      C.text(ctx, small ? 'lb-pool-lab  203.0.113.0/27' : 'lb-pool-lab  203.0.113.0/27  주소 32개', 0, 11, { size: 12, weight: 700, color: U.strong, base: 'middle' });
      C.text(ctx, '할당 가능 30', w, 11, { size: 12, weight: 700, color: BLUE[1], align: 'right', base: 'middle' });
      for (let i = 0; i < 32; i++) {
        const x = (i % per) * (cw + gap), y = 26 + Math.floor(i / per) * (ch + gap), edge = i === 0 || i === 31, used = i > 0 && i < 10 && st.k(i - 1) > 0.5, mine = i === 10 && st.k(9) > 0.5;
        ctx.beginPath(); ctx.roundRect(x + 0.5, y + 0.5, cw - 1, ch - 1, 5);
        ctx.fillStyle = mine ? BLUE[0] : used ? '#e9ecef' : edge ? U.plot : '#fff'; ctx.fill();
        ctx.setLineDash(edge ? [3, 3] : []); ctx.strokeStyle = mine ? BLUE[1] : '#ced4da'; ctx.lineWidth = mine ? 2 : 1; ctx.stroke(); ctx.setLineDash([]);
        C.text(ctx, `.${i}`, x + cw / 2, y + ch / 2 + 0.5, { size: 11, weight: mine ? 700 : 600, color: mine ? BLUE[1] : edge ? '#adb5bd' : U.text, align: 'center', base: 'middle' });
        if (edge) C.line(ctx, [[x + 6, y + ch - 6], [x + cw - 6, y + 6]], '#adb5bd', 1);
      }
      const ly = 26 + (32 / per) * (ch + gap) + 12;
      const LEG = [['#fff', '빈 주소'], ['#e9ecef', '다른 Service'], [BLUE[0], 'ingress-nginx'], [U.plot, small ? '주지 않음' : '주지 않음 allowFirstLastIPs: "No"']];
      let lx = 0, row = 0;
      LEG.forEach(([fill, s]) => {
        const iw = 22 + tw(ctx, s, 11, 600) + 16;
        if (lx + iw > w) { lx = 0; row += 1; }
        const yy = ly + row * 22;
        ctx.beginPath(); ctx.roundRect(lx + 0.5, yy - 6.5, 14, 14, 3); ctx.fillStyle = fill; ctx.fill(); ctx.strokeStyle = '#ced4da'; ctx.lineWidth = 1; ctx.stroke();
        C.text(ctx, s, lx + 20, yy + 0.5, { size: 11, weight: 600, color: U.text, base: 'middle' });
        lx += iw;
      });
      say('203.0.113.0/27 풀의 주소 32개 가운데 첫 주소와 마지막 주소는 주지 않는다. .1부터 .9는 다른 Service가 쓰고 ingress-nginx는 .10을 받았다.');
    },
  }));

  // ---- BGP: which node peers with which router, the session, and the advertised route.
  each('cilium-bgp-select', (root) => hwa.scene(root, {
    height: 216, still: 5 * 1.1 + 0.5,
    frame: (ctx, w, h, time, say) => {
      // Steps: core1 picks node-1, node-1 opens BGP, the same for core2 and node-2, then node-3 stays without a config.
      const small = w < 480, cw = small ? 100 : 190, nw = small ? 118 : 210, rw = small ? 62 : 130, st = hwa.steps(time, 5, 1.1, 2.6);
      const g = (w - cw - nw - rw) / 2, X = [0, cw + g, cw + g + nw + g];
      const ROWS = [
        ['cilium-bgp-core1', 'bgp-core1', 'node-1', ['enable-bgp=true, bgp-peer=core1', 'bgp-peer=core1'], 'core1'],
        ['cilium-bgp-core2', 'bgp-core2', 'node-2', ['enable-bgp=true, bgp-peer=core2', 'bgp-peer=core2'], 'core2'],
        [null, null, 'node-3', '라벨 없음', null],
      ];
      ROWS.forEach(([cf, cfs, node, labels, rt], i) => {
        const y = 4 + i * 72, CF = { x: X[0], y, w: cw, h: 54 }, ND = { x: X[1], y, w: nw, h: 54 }, RT = { x: X[2], y, w: rw, h: 54 };
        const ks = st.k(i * 2), kb = cf ? st.k(i * 2 + 1) : 0, sel = [[CF.x + CF.w, cy(CF)], [ND.x, cy(CF)]], bgp = [[ND.x + ND.w, cy(ND)], [RT.x, cy(ND)]];
        if (cf) {
          C.line(ctx, sel, LINK, 1);
          C.line(ctx, bgp, LINK, 1);
          C.arrow(ctx, sel, ks, U.slate, { width: 1.4 });
          C.arrow(ctx, bgp, kb, U.orange, { width: 1.6, dash: [5, 4] });
          if (st.active === i * 2) dot(ctx, at(sel, ks), U.slate);
          if (st.active === i * 2 + 1) dot(ctx, at(bgp, kb), U.orange);
          card(ctx, CF, small ? cfs : cf, 'ClusterConfig', { on: st.active === i * 2 });
          card(ctx, RT, small ? rt : `라우터 ${rt}`, small ? '라우터' : 'AS 65133', { on: st.active === i * 2 + 1 });
          if (!small && kb > 0.5) lbl(ctx, 'BGP', (ND.x + ND.w + RT.x) / 2, cy(ND) - 10, ORANGE[1]);
        } else {
          ctx.save(); ctx.globalAlpha = 0.25 + 0.75 * ks;
          card(ctx, CF, small ? '없음' : '고르는 설정 없음', null, { dim: true, dash: [3, 3] });
          ctx.restore();
        }
        card(ctx, ND, node, pick(labels, small), { dim: !cf, on: cf && st.active === i * 2 });
      });
      if (!small) C.text(ctx, 'nodeSelector', X[0] + cw + g / 2, 4 + 27 - 10, { size: 11, weight: 600, color: U.muted, align: 'center', base: 'middle' });
      say('cilium-bgp-core1은 bgp-peer=core1 라벨의 node-1을 골라 라우터 core1과 BGP를 맺게 하고, core2도 같은 방식으로 node-2를 고른다. 라벨이 없는 node-3은 BGP를 맺지 않는다.');
    },
  }));

  seq('cilium-bgp-session', [['node-1 cilium-agent', 'node-1 agent'], ['라우터 core1', 'core1']], [
    ['act', 0, ['CiliumBGPNodeConfig node-1 → BGP 스피커', 'BGP 스피커']],
    ['msg', 0, 1, ['TCP 179  192.168.0.11 → 192.168.0.1  TTL 2', 'TCP 179  TTL 2'], U.orange],
    ['msg', 0, 1, ['OPEN  AS 65130  hold 9초', 'OPEN  AS 65130'], U.orange],
    ['msg', 1, 0, ['OPEN  AS 65133', 'OPEN  AS 65133'], U.orange],
    ['msg', 0, 1, 'KEEPALIVE  3초', U.orange, true],
    ['msg', 1, 0, 'KEEPALIVE  3초', U.orange, true],
    ['act', 1, ['hold 9초  KEEPALIVE 0개 → 세션 끊김', '9초 무응답 → 끊김'], U.orange],
  ], 'node-1의 agent가 라우터 core1과 TCP 179로 연결하고 OPEN으로 AS 번호와 hold time을 주고받은 뒤 3초마다 KEEPALIVE를 보낸다.');

  seq('cilium-bgp-advert', [['node-1 cilium-agent', 'node-1'], ['라우터 core1', 'core1'], ['node-3 cilium-agent', 'node-3']], [
    ['act', 0, ['LB IP → 203.0.113.0/27', '/27 집계']],
    ['msg', 0, 1, ['UPDATE  203.0.113.0/27  next-hop 192.168.0.11', 'UPDATE .0/27'], U.orange],
    ['act', 1, ['경로 표  203.0.113.0/27 → 192.168.0.11', '/27 → .11']],
    ['act', 2, ['BGP 없음  광고 없음', '광고 없음'], U.muted],
  ], 'node-1의 agent가 LB IP 대역 203.0.113.0/27을 UPDATE로 광고하고 core1은 이 대역을 node-1로 보내는 경로를 표에 넣는다. node-3은 광고하지 않는다.');

  // ---- kube-proxy replacement: the agent fills the maps, the eBPF program on eth0 reads them.
  each('cilium-svc-lookup', (root) => hwa.scene(root, {
    height: (w) => (w < 480 ? 282 : 200), still: 5.5,
    frame: (ctx, w, h, time, say) => {
      // Steps: Service map, backend map, CT entry written, then the next packet of the same connection hits CT only.
      const small = w < 480, st = hwa.steps(time, 4, 1.3, 2.4), on = (i) => st.k(i) > 0.5, next = on(3);
      const first = !next ? (small ? '첫 패킷 → 203.0.113.10:80' : '첫 패킷  198.51.100.7:52000 → 203.0.113.10:80') : (small ? '다음 패킷 → 203.0.113.10:80' : '다음 패킷  198.51.100.7:52000 → 203.0.113.10:80');
      tag(ctx, first, w / 2, 11, next ? PURPLE : BLUE);
      const SV = [['203.0.113.10:80 TCP', '백엔드 21'], ['10.96.0.10:53 UDP', '백엔드 3, 4']], BE = [['21', '10.244.3.7:80'], ['3', '10.244.1.8:53']];
      const CT = [on(2) ? [small ? '198.51.100.7:52000 → LB' : '198.51.100.7:52000 → 203.0.113.10:80 TCP', '백엔드 21'] : ['', '']];
      const l0 = on(0) && !next ? 0 : -1, l1 = on(1) && !next ? 0 : -1, k1 = next ? 0 : st.k(1), k2 = next ? 0 : st.k(2);
      let ctY;
      if (!small) {
        const tw2 = (w - 50) / 2, sy = 32;
        table(ctx, 0, sy, tw2, 'Service 맵  프런트엔드 → 백엔드', SV, { lit: l0 });
        table(ctx, tw2 + 50, sy, tw2, '백엔드 맵  ID → 파드', BE, { lit: l1 });
        C.arrow(ctx, [[tw2 + 4, sy + 36], [tw2 + 46, sy + 36]], k1, U.blue, { width: 1.8 });
        ctY = sy + tableH(2) + 28;
        C.arrow(ctx, [[tw2 + 50 + tw2 / 2, sy + tableH(2)], [tw2 + 50 + tw2 / 2, ctY]], k2, U.blue, { width: 1.8 });
        if (k2 > 0.5) lbl(ctx, '기록', tw2 + 50 + tw2 / 2 + 8, sy + tableH(2) + 14, BLUE[1], { align: 'left' });
      } else {
        table(ctx, 0, 30, w, 'Service 맵', SV, { lit: l0 });
        C.arrow(ctx, [[30, 30 + tableH(2)], [30, 120]], k1, U.blue, { width: 1.8 });
        if (k1 > 0.5) lbl(ctx, '백엔드 21', 40, 112, BLUE[1], { align: 'left' });
        table(ctx, 0, 120, w, '백엔드 맵', BE, { lit: l1 });
        C.arrow(ctx, [[30, 120 + tableH(2)], [30, 210]], k2, U.blue, { width: 1.8 });
        if (k2 > 0.5) lbl(ctx, '기록', 40, 202, BLUE[1], { align: 'left' });
        ctY = 210;
      }
      table(ctx, 0, ctY, w, small ? 'CT 맵' : 'CT 맵  연결 추적', CT, { lit: next ? 0 : -1 });
      if (next) {
        // The next packet skips both service tables: a purple ring around the CT entry.
        ctx.beginPath(); ctx.roundRect(1, ctY + 1, w - 2, tableH(1) - 2, 8); ctx.strokeStyle = PURPLE[1]; ctx.lineWidth = 2; ctx.stroke();
      }
      say('node-1의 eBPF가 Service 맵에서 203.0.113.10:80의 백엔드 21을 고르고 백엔드 맵에서 10.244.3.7:80을 찾는다. 고른 결과는 CT 맵에 적고 같은 연결의 다음 패킷은 CT 맵만 본다.');
    },
  }));

  // ---- DSR: the IP header before and after node-1 rewrites it.
  each('cilium-dsr-header', (root) => hwa.scene(root, {
    height: (w) => (w < 480 ? 334 : 196), still: 3 * 1.2 + 0.5,
    frame: (ctx, w, h, time, say) => {
      // Steps: the packet passes node-1 eBPF, the destination IP is rewritten, then the original destination goes into the IP option.
      const small = w < 480, st = hwa.steps(time, 3, 1.2, 2.6), done = (i) => st.k(i) > 0.5;
      const F = [
        ['출발 IP', '198.51.100.7', '198.51.100.7', 0], ['목적 IP', '203.0.113.10', '10.244.3.7', 1],
        ['IP 옵션', '없음', '203.0.113.10:80', 1], ['TCP 포트', '52000 → 80', '52000 → 80', 0], ['데이터', 'GET /api', 'GET /api', 0],
      ];
      const block = (y, title, k) => {
        C.text(ctx, title, 0, y + 8, { size: 12, weight: 700, color: U.strong, base: 'middle' });
        if (!small) {
          const ws = [1.15, 1.15, 1.45, 1.05, 0.9], sum = ws.reduce((a, b) => a + b), unit = (w - 16) / sum;
          let x = 0;
          F.forEach((f, i) => {
            const cw = ws[i] * unit, chg = k === 2 && f[3] && done(i), v = chg || k === 1 ? f[k] : f[1];
            ctx.beginPath(); ctx.roundRect(x + 0.5, y + 20.5, cw - 1, 48, 6);
            ctx.fillStyle = chg ? ORANGE[0] : i < 3 ? '#fff' : U.plot; ctx.fill();
            ctx.strokeStyle = chg ? NOTE : '#ced4da'; ctx.lineWidth = chg ? 2 : 1; ctx.stroke();
            C.text(ctx, f[0], x + 10, y + 34, { size: 11, weight: 600, color: U.muted, base: 'middle' });
            C.text(ctx, v, x + 10, y + 54, { size: 12, weight: 700, color: chg ? NOTE : U.strong, base: 'middle' });
            x += cw + 4;
          });
          return;
        }
        C.box(ctx, 0, y + 18, w, 5 * 22 + 8, { r: 8 });
        F.forEach((f, i) => {
          const ry = y + 22 + i * 22, chg = k === 2 && f[3] && done(i), v = chg || k === 1 ? f[k] : f[1];
          if (chg) { ctx.fillStyle = ORANGE[0]; ctx.fillRect(4, ry, w - 8, 20); }
          C.text(ctx, f[0], 10, ry + 10.5, { size: 11, weight: 600, color: U.muted, base: 'middle' });
          C.text(ctx, v, w - 10, ry + 10.5, { size: 11.5, weight: 700, color: chg ? NOTE : U.strong, align: 'right', base: 'middle' });
        });
      };
      const bh = small ? 136 : 72;
      block(0, 'node-1 eth0에 들어온 패킷', 1);
      const ay = bh + 2;
      const down = [[w / 2, ay], [w / 2, ay + 34]];
      C.line(ctx, down, LINK, 1);
      C.arrow(ctx, down, st.k(0), U.blue, { width: 2 });
      if (st.active === 0) dot(ctx, at(down, st.k(0)), U.blue);
      lbl(ctx, 'node-1 eBPF  DNAT', w / 2 + 10, ay + 17, BLUE[1], { align: 'left' });
      block(ay + 40, 'node-3으로 나가는 패킷', 2);
      say('node-1의 eBPF는 목적 IP만 ingress 파드 10.244.3.7로 바꾸고 출발 IP는 클라이언트 그대로 둔다. 원래 목적지 203.0.113.10:80은 IP 옵션 칸에 싣는다.');
    },
  }));

  // ---- Native routing: the operator splits PodCIDRs, the agent turns them into kernel routes.
  seq('cilium-node-routes', [['cilium-operator', 'operator'], ['API 서버'], ['node-1 cilium-agent', 'agent'], ['node-1 커널', '커널']], [
    ['act', 0, ['10.244.0.0/16 → /24 × 256', '/16 → /24']],
    ['msg', 0, 1, ['CiliumNode node-3  podCIDRs 10.244.3.0/24', '10.244.3.0/24']],
    ['msg', 1, 2, ['watch  node-3  192.168.0.13', 'watch']],
    ['msg', 2, 3, ['ip route add 10.244.3.0/24', 'route add']],
    ['act', 3, ['10.244.3.0/24 via 192.168.0.13 dev eth0', '→ 192.168.0.13']],
  ], 'operator가 10.244.0.0/16을 노드마다 /24로 나눠 CiliumNode에 적고, node-1의 agent가 이를 받아 10.244.3.0/24를 node-3으로 보내는 경로를 커널에 넣는다.');

  // ---- Pod delivery: what the agent prepares when the ingress pod starts, then the redirect itself.
  seq('cilium-endpoint', [['cilium-cni', 'CNI'], ['node-3 cilium-agent', 'agent'], ['eBPF 맵', '맵'], ['API 서버']], [
    ['act', 0, ['kubelet → CNI ADD', 'CNI ADD']],
    ['msg', 0, 1, 'IP 요청'],
    ['msg', 1, 0, ['10.244.3.7  (10.244.3.0/24)', '10.244.3.7'], U.purple],
    ['act', 0, ['veth  lxc ↔ 파드 eth0', 'veth']],
    ['msg', 0, 1, '엔드포인트'],
    ['msg', 1, 2, ['엔드포인트 맵, ipcache, 정책 프로그램', '맵 3개']],
    ['msg', 1, 3, ['CiliumEndpoint  10.244.3.7 → node-3', 'CiliumEndpoint']],
  ], 'ingress 파드가 뜰 때 cilium-cni가 agent에서 IP를 받고 veth를 만든다. agent는 엔드포인트 맵과 ipcache, 정책 프로그램을 적고 CiliumEndpoint를 등록한다.');

  each('cilium-redirect', (root) => {
    const SEC = 6, HOLD = 2.4, NOTES = [
      'eth0의 TCX 훅에서 eBPF가 패킷을 받는다.',
      'ipcache에서 목적지 10.244.3.7이 이 노드의 엔드포인트인 것을 찾는다.',
      '엔드포인트 맵에서 그 파드의 lxc 번호와 정책 프로그램을 찾고 정책을 검사한다.',
      'bpf_redirect_peer로 파드 안 eth0에 바로 넣는다. 호스트의 netfilter와 라우팅, 노드 쪽 lxc를 거치지 않는다.',
    ];
    hwa.scene(root, {
      height: 270, still: SEC,
      frame: (ctx, w, h, time, say) => {
        const small = w < 480, t = Math.min(1, (time % (SEC + HOLD)) / SEC), k = t * 4, st = Math.min(3, Math.floor(k));
        C.group(ctx, 0, 8, w, 254, small ? 'node-3' : 'node-3  192.168.0.13');
        const ew = small ? 58 : 80, E = { x: 10, y: 40, w: ew, h: 44 };
        const bx = E.x + ew + (small ? 12 : 24), B = { x: bx, y: 34, w: w - bx - 10, h: 96 };
        card(ctx, E, 'eth0', 'TCX 훅', { on: st === 0 });
        C.box(ctx, B.x, B.y, B.w, B.h, { fill: '#fff', r: 8 });
        C.text(ctx, small ? 'eBPF' : 'eBPF (from-netdev)', B.x + 10, B.y + 14, { size: 12, weight: 700, color: U.strong, base: 'middle' });
        const rows = [['ipcache', '10.244.3.7 → 이 노드'], [small ? '엔드포인트' : '엔드포인트 맵', small ? 'lxc, 정책' : 'lxc 번호, 정책 프로그램'], ['정책 검사', '허용']];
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
        // Bypassed hops: struck through in grey once the redirect jumps past them.
        if (k > 3) [HS, LX].forEach((b) => C.line(ctx, [[b.x + 6, b.y + b.h - 6], [b.x + b.w - 6, b.y + 6]], '#adb5bd', 1.5));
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

  // ---- ingress-nginx matches Host and path, picks an upstream pod and opens a new connection.
  each('cilium-ingress', (root) => {
    const SEC = 5.5, HOLD = 2.4, NOTES = [
      '요청의 Host와 경로를 Ingress 규칙과 맞춘다. shop.example.com/api는 Service api로 간다.',
      'Service api의 EndpointSlice에서 받은 파드 목록에서 하나를 고른다. ClusterIP를 거치지 않는다.',
      'ingress 파드 주소로 앱 파드에 새 연결을 열고 클라이언트 IP를 X-Forwarded-For에 담는다.',
    ];
    const NEW = [['출발', '10.244.3.7:41000'], ['목적', '10.244.1.5:8080'], ['XFF', '198.51.100.7']];
    hwa.scene(root, {
      height: 282, still: SEC,
      frame: (ctx, w, h, time, say) => {
        const small = w < 480, t = Math.min(1, (time % (SEC + HOLD)) / SEC), st = Math.min(2, Math.floor(t * 3));
        tag(ctx, small ? 'GET /api  Host: shop.example.com' : '198.51.100.7  GET /api  Host: shop.example.com', w / 2, 11, BLUE);
        table(ctx, 0, 30, w, small ? 'Ingress 규칙' : 'Ingress 규칙 (Host, 경로 → Service)', [
          [small ? 'shop.example.com/api' : 'shop.example.com  /api', small ? 'api:8080' : 'Service api:8080'],
          [small ? 'shop.example.com/' : 'shop.example.com  /', small ? 'web:80' : 'Service web:80'],
        ], { lit: 0 });
        table(ctx, 0, 108, w, small ? 'Service api의 파드' : 'upstream: Service api의 EndpointSlice', [
          [small ? 'node-1' : 'node-1의 파드', '10.244.1.5:8080'],
          [small ? 'node-2' : 'node-2의 파드', '10.244.2.9:8080'],
        ], { lit: st >= 1 ? 0 : -1 });
        if (st >= 2) packet(ctx, 0, 186, w, { title: '새 연결', rows: NEW, hi: [0, 2] });
        else C.box(ctx, 0, 186, w, packetH(NEW), { dash: [3, 3], r: 8 });
        say(NOTES[st]);
      },
    });
  });

  // ---- Whole trip in one frame: DSR (the post's setup), SNAT and externalTrafficPolicy Local.
  const TRIP = [['클라이언트'], ['라우터 core1', 'core1'], ['node-1', 'node-1'], ['node-3', 'node-3']];
  const TRIP_SUB = (a, b) => [TRIP[0], TRIP[1], [TRIP[2][0], a], [TRIP[3][0], b]];
  seq('cilium-trip-dsr', TRIP_SUB('BGP', 'ingress'), [
    ['msg', 0, 1, ['목적 203.0.113.10:80', '→ LB IP']],
    ['msg', 1, 2, 'BGP 경로'],
    ['act', 2, ['DNAT → 10.244.3.7:80  옵션 LB IP', 'DNAT  옵션 LB IP']],
    ['msg', 2, 3, ['출발 198.51.100.7  목적 10.244.3.7', '출발 198.51.100.7']],
    ['act', 3, ['CT 맵  LB IP 기록', 'CT 맵']],
    ['act', 3, ['응답 출발 10.244.3.7 → 203.0.113.10', '출발 → LB IP'], U.purple],
    ['msg', 3, 1, ['응답  출발 203.0.113.10:80', '응답  LB IP'], U.purple],
    ['msg', 1, 0, '응답', U.purple],
  ], 'DSR: node-1은 목적지만 바꿔 node-3으로 넘기고, node-3이 응답의 출발지를 LB IP로 바꿔 라우터로 바로 보낸다.');
  seq('cilium-trip-snat', TRIP_SUB('BGP', 'ingress'), [
    ['msg', 0, 1, ['목적 203.0.113.10:80', '→ LB IP']],
    ['msg', 1, 2, 'BGP 경로'],
    ['act', 2, ['DNAT + SNAT  출발 → 192.168.0.11', 'DNAT + SNAT']],
    ['msg', 2, 3, ['출발 192.168.0.11  목적 10.244.3.7', '출발 192.168.0.11'], U.orange],
    ['act', 3, ['XFF 192.168.0.11', 'XFF node-1'], U.orange],
    ['msg', 3, 2, '응답', U.purple],
    ['act', 2, ['출발 → 203.0.113.10', '출발 → LB IP'], U.purple],
    ['msg', 2, 1, '응답', U.purple],
    ['msg', 1, 0, '응답', U.purple],
  ], 'SNAT: node-1이 출발지를 자기 주소로 바꿔 넘기고, 응답은 node-1로 돌아가 주소를 되돌린 뒤 라우터로 나간다.');
  seq('cilium-trip-local', TRIP_SUB('BGP, ingress', 'BGP'), [
    ['msg', 0, 1, ['목적 203.0.113.10:80', '→ LB IP']],
    ['msg', 1, 2, ['BGP 경로  /32', 'BGP /32']],
    ['act', 2, ['DNAT → ingress 10.244.1.9:80', 'DNAT → 10.244.1.9']],
    ['act', 3, ['광고 없음  요청 없음', '요청 없음'], U.muted],
    ['act', 2, ['응답 출발 → 203.0.113.10', '출발 → LB IP'], U.purple],
    ['msg', 2, 1, ['응답  출발 203.0.113.10:80', '응답'], U.purple],
    ['msg', 1, 0, '응답', U.purple],
  ], 'Local: 라우터가 ingress 파드가 있는 node-1로만 보내고 node-1이 같은 노드의 ingress 파드로 넘긴다. 응답도 node-1에서 바로 나간다.');
})();
