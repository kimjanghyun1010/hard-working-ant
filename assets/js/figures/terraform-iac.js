(() => {
  const U = hwa.ui, C = hwa.cv;
  const RED = '#c92a2a', GREEN = '#2b8a3e', ORANGE = '#d9480f', BLUE = '#1864ab', GRAY = '#adb5bd';
  const all = (id, fn) => document.querySelectorAll(`[data-figure="terraform-iac-${id}"]`).forEach(fn);
  // data-scene="k" picks step k of a figure; every figure here is one still picture.
  const sceneOf = (root, n) => Math.max(1, Math.min(n, Number(root.dataset.scene || 1))) - 1;
  const OLD = ['#f1f3f5', U.text, '#adb5bd'];
  const TONE = { chg: ['#fff4e6', ORANGE, '#ffc078'], del: ['#fff5f5', RED, '#ffa8a8'], add: ['#e7f5ff', BLUE, '#74c0fc'] };
  const tw = (ctx, s, size, weight = 400) => { ctx.font = U.font(size, weight); return ctx.measureText(s).width; };
  const node = (ctx, b, { stroke = U.grid, fill = '#fff', lw = 1 } = {}) => {
    ctx.beginPath(); ctx.roundRect(b.x + 0.5, b.y + 0.5, b.w - 1, b.h - 1, 8);
    ctx.fillStyle = fill; ctx.fill(); ctx.strokeStyle = stroke; ctx.lineWidth = lw; ctx.stroke();
    const cy = b.y + b.h / 2;
    C.text(ctx, b.t, b.x + b.w / 2, b.s ? cy - 8 : cy, { size: b.size || 12, weight: 700, color: U.strong, align: 'center', base: 'middle' });
    if (b.s) C.text(ctx, b.s, b.x + b.w / 2, cy + 9, { size: 11, color: U.text, align: 'center', base: 'middle' });
  };
  const note = (ctx, s, cx, y, w, color) => C.wrap(ctx, s, cx, y, w, { size: 12.5, weight: 700, color });
  const backed = (ctx, s, x, y, o) => {
    const ww = tw(ctx, s, o.size, o.weight), x0 = o.align === 'center' ? x - ww / 2 : o.align === 'right' ? x - ww : x;
    ctx.fillStyle = '#fff'; ctx.fillRect(x0 - 3, y - o.size / 2 - 3, ww + 6, o.size + 6);
    C.text(ctx, s, x, y, { ...o, base: 'middle' });
  };

  // Key/value card. Narrow cards put the value under the key. Returns row centre y and bottom.
  const table = (ctx, x, y, w, title, rows, two = w < 120) => {
    const rh = two ? 40 : 30, top = y + 30;
    C.box(ctx, x, y, w, 34 + rows.length * rh, { fill: '#fff' });
    C.text(ctx, title, x + 9, y + 16, { size: 12, weight: 700, color: U.strong, base: 'middle' });
    rows.forEach((r, i) => {
      const ry = top + i * rh, tone = r.tone && TONE[r.tone];
      ctx.beginPath(); ctx.roundRect(x + 4, ry, w - 8, rh - 4, 5);
      ctx.fillStyle = tone ? tone[0] : U.cell; ctx.fill();
      if (tone) { ctx.strokeStyle = tone[2]; ctx.lineWidth = 1; ctx.stroke(); }
      const vc = tone ? tone[1] : U.strong;
      if (two) {
        C.text(ctx, r.k, x + 10, ry + 11, { size: 11, color: U.text, base: 'middle' });
        C.text(ctx, r.v, x + 10, ry + 26, { size: 12, weight: 700, color: vc, base: 'middle' });
      } else {
        C.text(ctx, r.k, x + 10, ry + (rh - 4) / 2, { size: 11.5, color: U.text, base: 'middle' });
        C.text(ctx, r.v, r.k ? x + w - 10 : x + w / 2, ry + (rh - 4) / 2, { size: 12, weight: 700, color: vc, align: r.k ? 'right' : 'center', base: 'middle' });
      }
      if (r.strike) C.line(ctx, [[x + 8, ry + (rh - 4) / 2], [x + w - 8, ry + (rh - 4) / 2]], RED, 1.5);
    });
    return { rowY: (i) => top + i * rh + (rh - 4) / 2, bot: y + 34 + rows.length * rh };
  };

  // Sequence diagram. Items carry a step s; earlier steps turn grey, later ones are hidden.
  // { m: [from, to], y, t, c, dash } message, { act: col, y0, y1, label, side, dx, c } busy bar, { x: col, y, dx } removal, { note, y, at }
  const seq = (id, cols, items, n = 1) => all(id, (root) => {
    const k = sceneOf(root, n), vis = items.filter((it) => (it.s || 0) <= k);
    const height = Math.max(...vis.map((it) => (it.note ? it.y + (it.lines || 1) * 17 : it.y1 || it.y))) + 18;
    hwa.scene(root, {
      height, fixed: true,
      frame: (ctx, w) => {
        const small = w < 480, X = (c) => (w / cols.length) * (c + 0.5), past = (it) => (it.s || 0) < k;
        cols.forEach(([name, sub], c) => {
          C.line(ctx, [[X(c), 40], [X(c), height - 4]], '#ced4da', 1);
          const bw = Math.min(w / cols.length - 8, 140);
          node(ctx, { x: X(c) - bw / 2, y: 0, w: bw, h: sub ? 42 : 36, t: name, s: sub });
        });
        vis.filter((it) => it.act !== undefined).forEach((it) => {
          const x = X(it.act) + (it.dx || 0), col = it.c || TONE.add;
          ctx.beginPath(); ctx.roundRect(x - 6, it.y, 12, it.y1 - it.y, 3);
          ctx.fillStyle = col[0]; ctx.fill(); ctx.strokeStyle = col[2]; ctx.lineWidth = 1; ctx.stroke();
          if (it.label) {
            const r = it.side !== 'l';
            backed(ctx, it.label, x + (r ? 11 : -11), (it.y + it.y1) / 2, { size: 11, weight: 700, color: col[1], align: r ? 'left' : 'right' });
          }
        });
        vis.filter((it) => it.m).forEach((it) => {
          const [a, b] = it.m, d = b > a ? 1 : -1, x0 = X(a) + 7 * d, x1 = X(b) - 7 * d, col = past(it) ? GRAY : it.c || U.blue;
          C.arrow(ctx, [[x0, it.y], [x1, it.y]], 1, col, { width: past(it) ? 1.4 : 1.8, dash: it.dash ? [4, 3] : null });
          backed(ctx, it.t, (x0 + x1) / 2, it.y - 10, { size: small ? 11.5 : 12, weight: 700, color: past(it) ? U.muted : it.tc || it.c || BLUE, align: 'center' });
        });
        vis.filter((it) => it.x !== undefined).forEach((it) => {
          const x = X(it.x) + (it.dx || 0);
          C.line(ctx, [[x - 6, it.y - 6], [x + 6, it.y + 6]], RED, 2.2);
          C.line(ctx, [[x - 6, it.y + 6], [x + 6, it.y - 6]], RED, 2.2);
        });
        vis.filter((it) => it.note && !past(it)).forEach((it) => {
          const cx = it.at === undefined ? w / 2 : X(it.at);
          const nw = Math.min(tw(ctx, it.note, 12.5, 700), w - 8) + 10;
          ctx.fillStyle = '#fff'; ctx.fillRect(cx - nw / 2, it.y - 10, nw, (it.lines || 1) * 17 + 2);
          note(ctx, it.note, cx, it.y, w - 8, it.c || BLUE);
        });
      },
    });
  });

  // ---- One frame for the whole run: tools on the left, backend in the middle, the cloud on the right.
  const NUM = '①②③④⑤⑥', READ = [1, 2];
  const topo = (w) => {
    const small = w < 480, LW = small ? 70 : 128, BW = small ? 62 : 130, g = small ? 10 : 44;
    const P = { x: 0, y: 20, w: LW, h: 40 }, TF = { x: 0, y: 136, w: LW, h: 54 }, A = { x: 0, y: 214, w: LW, h: 40 };
    const B = { x: LW + g, y: 70, w: BW, h: 54 }, S = { x: LW + g + 6, y: 92, w: BW - 12, h: 26 };
    const G = { x: B.x + BW + g, y: 0, h: 266 };
    G.w = w - G.x;
    const IM = { x: G.x + 10, y: 24, w: G.w - 20, h: 30 }, VM = { x: G.x + 10, y: 108, w: G.w - 20, h: 150 };
    const rw = (IM.w - 12) / 3, RES = small ? [{ x: IM.x, y: 62, w: IM.w, h: 38, t: '네트워크', s: 'VPC, 서브넷, 방화벽' }]
      : ['VPC', '서브넷', '방화벽'].map((t, j) => ({ x: IM.x + j * (rw + 6), y: 64, w: rw, h: 34, t }));
    const OS = { x: VM.x + 10, y: VM.y + 26, w: VM.w - 20, h: 34 }, CF = { x: VM.x + 10, y: small ? 212 : 216, w: VM.w - 20, h: small ? 40 : 34 };
    return { small, P, TF, A, B, S, G, IM, VM, RES, OS, CF, rx: B.x + BW / 2 - 8, wx: B.x + BW / 2 + 8 };
  };
  // ① Packer, ② state read, ③ refresh, ④ apply, ⑤ state write, ⑥ Ansible.
  const paths = ({ P, TF, A, B, IM, VM, CF, rx, wx }) => {
    const r = TF.x + TF.w, bb = B.y + B.h, py = P.y + P.h / 2, ay = A.y + A.h / 2;
    return [
      [[P.x + P.w, py], [IM.x, py]],
      [[rx, bb], [rx, TF.y + 10], [r, TF.y + 10]],
      [[VM.x, TF.y + 30], [r, TF.y + 30]],
      [[r, TF.y + 42], [VM.x, TF.y + 42]],
      [[r, TF.y + 20], [wx, TF.y + 20], [wx, bb]],
      [[A.x + A.w, ay], [CF.x, ay]],
    ];
  };
  const badges = ({ P, TF, A, B, IM, VM, rx, wx }) => {
    const bb = B.y + B.h, mx = (wx + VM.x) / 2;
    return [
      [(P.x + P.w + IM.x) / 2, P.y + P.h / 2 - 12], [rx - 12, (bb + TF.y + 10) / 2], [mx, TF.y + 18],
      [mx, TF.y + 54], [wx + 12, bb + 8], [(A.x + A.w + VM.x) / 2, A.y + A.h / 2 - 12],
    ];
  };
  const num = (ctx, [x, y], n, color) => {
    ctx.beginPath(); ctx.arc(x, y, 8, 0, Math.PI * 2); ctx.fillStyle = color; ctx.fill();
    C.text(ctx, NUM[n], x, y + 0.5, { size: 11, weight: 700, color: '#fff', align: 'center', base: 'middle' });
  };

  // Overview: the six steps of one run as a numbered map.
  all('overview', (root) => {
    hwa.scene(root, {
      height: 312, fixed: true,
      frame: (ctx, w) => {
        const T = topo(w);
        C.group(ctx, T.G.x, T.G.y, T.G.w, T.G.h, '클라우드');
        C.group(ctx, T.B.x, T.B.y, T.B.w, T.B.h, 'backend');
        C.box(ctx, T.VM.x, T.VM.y, T.VM.w, T.VM.h, { fill: '#fff' });
        C.text(ctx, 'VM', T.VM.x + 10, T.VM.y + 16, { weight: 700, color: U.strong, base: 'middle' });
        paths(T).forEach((p, j) => C.arrow(ctx, p, 1, READ.includes(j) ? U.purple : U.blue, { width: 1.8 }));
        node(ctx, { ...T.P, t: 'Packer', s: '이미지 빌드' });
        node(ctx, { ...T.TF, t: 'Terraform', s: '코드 .tf' });
        node(ctx, { ...T.A, t: 'Ansible', s: '플레이북' });
        node(ctx, { ...T.S, t: 'state', size: 11 });
        node(ctx, { ...T.IM, t: '이미지', size: 11 });
        T.RES.forEach((b) => node(ctx, { ...b, size: 11 }));
        node(ctx, { ...T.OS, t: 'OS, 패키지', size: 11 });
        node(ctx, { ...T.CF, ...(T.small ? { t: '설정 파일', s: '서비스' } : { t: '설정 파일, 서비스' }), size: 11 });
        badges(T).forEach((p, j) => num(ctx, p, j, READ.includes(j) ? U.purple : U.blue));
        note(ctx, '② state와 ③ 실제 자원을 함께 읽고 차이만 ④로 바꾼다', w / 2, 286, w - 8, BLUE);
      },
    });
  });

  // Layers of one VM and the tool that owns each. API-visible parts are the only ones plan sees.
  all('layers', (root) => {
    hwa.scene(root, {
      height: 296, fixed: true,
      frame: (ctx, w) => {
        const tw0 = Math.min(104, Math.round(w * 0.27)), gx = tw0 + 22, gw = w - gx, nw = (gw - 32) / 3;
        C.group(ctx, gx, 0, gw, 238, '클라우드 프로젝트');
        ['VPC', '서브넷', '방화벽'].forEach((t, j) => node(ctx, { x: gx + 10 + j * (nw + 6), y: 26, w: nw, h: 34, t, size: 11.5 }));
        C.box(ctx, gx + 10, 70, gw - 20, 158, { fill: '#fff', stroke: U.text });
        C.text(ctx, 'VM', gx + 20, 86, { weight: 700, color: U.strong, base: 'middle' });
        const cfg = { x: gx + 20, y: 98, w: gw - 40, h: 52, t: '설정 파일, 서비스', s: '앱 설정, 계정, 배포' };
        const os = { x: gx + 20, y: 162, w: gw - 40, h: 54, t: 'OS 이미지', s: 'OS, 패키지, 에이전트' };
        node(ctx, cfg, { stroke: RED, fill: '#fff5f5' });
        node(ctx, os, { stroke: RED, fill: '#fff5f5' });
        [['Terraform', 'API로 생성', 43, gx + 10], ['Ansible', '서버가 뜬 뒤', 124, cfg.x], ['Packer', '빌드 때', 189, os.x]].forEach(([t, s, y, to]) => {
          node(ctx, { x: 0, y: y - 21, w: tw0, h: 42, t, s });
          C.arrow(ctx, [[tw0 + 2, y], [to - 3, y]], 1, U.text, { width: 1.5 });
        });
        C.line(ctx, [[gx + gw / 2, 216], [gx + gw / 2, 252]], RED, 1.2);
        note(ctx, 'VM 안쪽은 API에 없어 plan에 나오지 않는다', gx + gw / 2 - (w < 480 ? tw0 / 2 + 11 : 0), 266, w - 8, RED);
      },
    });
  });

  // Two applies seconds apart on one state file. Seconds are rough.
  const WAIT = ['#fff4e6', ORANGE, '#ffc078'];
  const LOCK = [['A apply'], ['state', 'backend'], ['B apply']];
  seq('lock', LOCK, [
    { act: 0, y: 72, y1: 152, label: 'VM a 생성' },
    { act: 2, y: 102, y1: 188, label: 'VM b 생성', side: 'l' },
    { m: [0, 1], y: 70, t: '읽기 v5' },
    { m: [2, 1], y: 100, t: '읽기 v5' },
    { m: [0, 1], y: 150, t: '쓰기 v6 (a)' },
    { m: [2, 1], y: 186, t: '쓰기 v6 (b)', c: RED },
    { note: 'B가 a 없는 v5 위에 덮어써 VM a가 state에서 사라진다', y: 222, lines: 2, c: RED },
  ]);
  seq('lock-on', LOCK, [
    { act: 0, y: 72, y1: 160, label: 'VM a 생성' },
    { act: 2, y: 108, y1: 188, label: '25초 대기', side: 'l', c: WAIT },
    { act: 2, y: 192, y1: 262, label: 'VM b 생성', side: 'l' },
    { m: [0, 1], y: 70, t: '잠금, 읽기 v5' },
    { m: [2, 1], y: 106, t: '잠금 요청', c: ORANGE },
    { m: [1, 2], y: 134, t: '잠금 중', c: ORANGE, dash: true },
    { m: [0, 1], y: 158, t: '쓰기 v6, 해제' },
    { m: [2, 1], y: 194, t: '잠금, 읽기 v6' },
    { m: [2, 1], y: 260, t: '쓰기 v7 (a, b)' },
    { note: 'B가 25초 늦는 대신 a와 b가 모두 남는다', y: 292, lines: 2, c: GREEN },
  ]);

  // plan: refresh state from the cloud, then diff code against state.
  all('plan', (root) => {
    const BASE = [['web', 'e2-small'], ['ssh', '사내망'], ['logs', '서울']];
    const SC = [
      { row: 0, code: { v: 'e2-medium', tone: 'add' }, state: { tone: 'chg' }, line: '~ web  e2-small → e2-medium', lt: 'chg', note: ['바꾼 한 줄만 plan에 나온다', BLUE] },
      { row: 1, cloud: { v: '0.0.0.0/0', tone: 'chg' }, state: { v: '0.0.0.0/0', tone: 'chg' }, code: { tone: 'add' }, line: '~ ssh  0.0.0.0/0 → 사내망', lt: 'chg', tag: '콘솔에서 변경', note: ['콘솔에서 바꾼 값이 되돌아간다', RED] },
      { row: 2, code: { v: '지움', strike: true, tone: 'del' }, state: { tone: 'del' }, line: '- logs  destroy', lt: 'del', note: ['state에만 남은 logs를 지운다', RED] },
    ];
    const sc = SC[sceneOf(root, 3)];
    hwa.scene(root, {
      height: 300, fixed: true,
      frame: (ctx, w) => {
        const gap = 16, cw = (w - 2 * gap) / 3, X = (j) => j * (cw + gap), top = cw < 120 ? 22 : 42;
        const rows = (side) => BASE.map(([k, v], r) => (r === sc.row && sc[side] ? { k, v, ...sc[side] } : { k, v }));
        const { rowY, bot } = table(ctx, X(0), top, cw, '코드', rows('code'));
        table(ctx, X(1), top, cw, 'state', rows('state'));
        table(ctx, X(2), top, cw, '클라우드', rows('cloud'));
        if (sc.tag) C.text(ctx, sc.tag, X(2) + cw / 2, top - 12, { size: 11.5, weight: 700, color: ORANGE, align: 'center', base: 'middle' });
        C.text(ctx, '≠', cw + gap / 2, rowY(sc.row) + 1, { size: 16, weight: 700, color: RED, align: 'center', base: 'middle' });
        const hot = !!sc.tag, rc = hot ? ORANGE : U.muted;
        C.arrow(ctx, [[X(2) + cw / 2, bot + 2], [X(2) + cw / 2, bot + 14], [X(1) + cw / 2, bot + 14], [X(1) + cw / 2, bot + 2]], 1, rc, { width: hot ? 2 : 1.4 });
        C.text(ctx, 'refresh', (X(1) + X(2) + cw) / 2, bot + 27, { size: 11, weight: 700, color: rc, align: 'center', base: 'middle' });
        const py = bot + 40;
        C.box(ctx, 0, py, w, 34, { fill: U.plot });
        C.text(ctx, 'plan', 10, py + 17.5, { size: 11, weight: 700, color: U.text, base: 'middle' });
        C.text(ctx, sc.line, 48, py + 17.5, { size: 12, weight: 700, color: TONE[sc.lt][1], base: 'middle' });
        note(ctx, sc.note[0], w / 2, py + 56, w - 8, sc.note[1]);
      },
    });
  });

  // Drop b from a list. count addresses by position (c shifts into [1]); for_each addresses by key.
  all('foreach', (root) => {
    const byKey = sceneOf(root, 2) === 1;
    const R = byKey
      ? { rows: [{ k: 'user["a"]', v: 'a' }, { k: 'user["b"]', v: '- 삭제', tone: 'del' }, { k: 'user["c"]', v: 'c' }], link: [[0, 0], [2, 2]], note: ['b 하나만 지우고 a와 c는 그대로 둔다', GREEN] }
      : { rows: [{ k: 'user[0]', v: 'a' }, { k: 'user[1]', v: '~ b → c', tone: 'chg' }, { k: 'user[2]', v: '- 삭제', tone: 'del' }], link: [[0, 0], [2, 1]], note: ['c가 user[1]로 당겨져 자원 2개가 바뀐다', RED] };
    hwa.scene(root, {
      height: 172, fixed: true,
      frame: (ctx, w) => {
        const lw = Math.min(120, Math.round(w * 0.28)), gap = Math.max(44, w * 0.12), rx = lw + gap, rw = w - rx;
        const { rowY, bot } = table(ctx, 0, 0, lw, 'var.users', [{ k: '', v: 'a' }, { k: '', v: 'b', tone: 'del', strike: true }, { k: '', v: 'c' }], false);
        table(ctx, rx, 0, rw, 'state 주소', R.rows, false);
        R.link.forEach(([a, b]) => C.arrow(ctx, [[lw + 3, rowY(a)], [rx - 3, rowY(b)]], 1, U.blue, { width: 1.8 }));
        note(ctx, R.note[0], w / 2, bot + 28, w - 8, R.note[1]);
      },
    });
  });

  // apply walks the graph: a node starts once everything it references is done.
  all('graph', (root) => {
    hwa.scene(root, {
      height: 224, fixed: true,
      frame: (ctx, w) => {
        const nw = Math.min(124, (w - 36) / 4), g = (w - 4 * nw) / 3, X = (j) => j * (nw + g), h = 46;
        ['1', '2', '3', '4'].forEach((s, j) => C.text(ctx, `순서 ${s}`, X(j) + nw / 2, 10, { size: 11, weight: 700, color: U.text, align: 'center', base: 'middle' }));
        const N = {
          vpc: { x: X(0), y: 78, w: nw, h, t: 'VPC' },
          sub: { x: X(1), y: 36, w: nw, h, t: '서브넷', s: 'VPC 참조' },
          fw: { x: X(1), y: 120, w: nw, h, t: '방화벽', s: 'VPC 참조' },
          vm: { x: X(2), y: 36, w: nw, h, t: 'VM', s: '서브넷 참조' },
          dns: { x: X(3), y: 36, w: nw, h, t: 'DNS', s: 'VM IP 참조' },
        };
        const R = (b) => [b.x + b.w, b.y + b.h / 2], L = (b) => [b.x, b.y + b.h / 2];
        C.box(ctx, X(1) - 5, 30, nw + 10, 142, { fill: 'rgba(0,0,0,0)', stroke: BLUE, dash: [4, 3] });
        [['vpc', 'sub'], ['vpc', 'fw'], ['sub', 'vm'], ['vm', 'dns']].forEach(([a, b]) => {
          const [x0, y0] = R(N[a]), [x1, y1] = L(N[b]), mx = (x0 + x1) / 2;
          C.arrow(ctx, y0 === y1 ? [[x0, y0], [x1 - 2, y1]] : [[x0, y0], [mx, y0], [mx, y1], [x1 - 2, y1]], 1, U.blue, { width: 1.8 });
        });
        Object.values(N).forEach((b) => node(ctx, b));
        C.text(ctx, '(known after apply)', X(3) + nw, 96, { size: 11, weight: 700, color: ORANGE, align: 'right', base: 'middle' });
        C.text(ctx, 'IP를 모르는 동안 대기', X(3) + nw, 113, { size: 11, color: U.text, align: 'right', base: 'middle' });
        note(ctx, 'VPC가 끝나면 서브넷과 방화벽이 함께 출발한다', w / 2, 200, w - 8, BLUE);
      },
    });
  });

  // apply once: code is compared with an empty state, the API creates the VM, its ID lands in state, later runs refresh by ID.
  seq('state', [['state', 'backend'], ['Terraform', '코드 web'], ['클라우드', 'API']], [
    { m: [1, 0], y: 70, t: 'web 읽기', c: U.purple },
    { m: [0, 1], y: 100, t: '없음', c: U.purple, dash: true },
    { note: '코드에만 있다: + create web', y: 130, at: 1, c: BLUE },
    { s: 1, m: [1, 2], y: 166, t: 'VM 만들기' },
    { s: 1, m: [2, 1], y: 202, t: 'ID 4721', dash: true },
    { s: 1, note: 'ID는 클라우드가 붙인다', y: 232, c: BLUE },
    { s: 2, m: [1, 0], y: 270, t: 'web = ID 4721' },
    { s: 2, note: '주소 web과 ID를 짝지어 적는다', y: 300, c: BLUE },
    { s: 3, m: [1, 0], y: 340, t: 'web 읽기', c: U.purple },
    { s: 3, m: [0, 1], y: 370, t: 'ID 4721', c: U.purple, dash: true },
    { s: 3, m: [1, 2], y: 400, t: 'ID로 읽기', c: U.purple },
    { s: 3, note: '이름 web이 아니라 ID로 찾는다', y: 430, c: BLUE },
  ], 4);

  // One playbook on three hosts. First run changes all tasks; the second finds nothing to change.
  all('ansible', (root) => {
    const second = sceneOf(root, 2) === 1, TASK = ['nginx 설치', '설정 파일', 'nginx 시작'];
    hwa.scene(root, {
      height: 206, fixed: true,
      frame: (ctx, w) => {
        const hn = 52, rc = w < 480 ? 66 : 96, cw = (w - hn - rc - 12) / 3, cx = (k) => hn + 4 + k * (cw + 4);
        TASK.forEach((s, k) => {
          const [a, b] = w < 480 ? s.split(' ') : [s];
          C.text(ctx, a, cx(k) + cw / 2, b ? 8 : 16, { size: 11, weight: 700, color: U.text, align: 'center', base: 'middle' });
          if (b) C.text(ctx, b, cx(k) + cw / 2, 23, { size: 11, weight: 700, color: U.text, align: 'center', base: 'middle' });
        });
        ['web-1', 'web-2', 'web-3'].forEach((h, j) => {
          const y = 36 + j * 40;
          C.text(ctx, h, 0, y + 15, { size: 12, weight: 700, color: U.strong, base: 'middle' });
          TASK.forEach((_, k) => {
            ctx.beginPath(); ctx.roundRect(cx(k), y, cw, 30, 5);
            ctx.fillStyle = second ? '#fff' : TONE.chg[0]; ctx.fill();
            ctx.strokeStyle = second ? U.grid : TONE.chg[2]; ctx.lineWidth = 1; ctx.stroke();
            C.text(ctx, second ? 'ok' : 'changed', cx(k) + cw / 2, y + 15.5, { size: 11.5, weight: 700, color: second ? U.text : ORANGE, align: 'center', base: 'middle' });
          });
          C.text(ctx, second ? 'changed=0' : 'changed=3', w, y + 15.5, { size: 11.5, weight: 700, color: second ? U.text : ORANGE, align: 'right', base: 'middle' });
        });
        note(ctx, second ? '이미 그 상태라 바뀐 것이 없다' : '작업 9개가 모두 서버를 바꿨다', w / 2, 184, w - 8, second ? GREEN : ORANGE);
      },
    });
  });

  // create_before_destroy: new VM first, old VM removed once the new one runs, then state points at the new ID.
  seq('cbd', [['state', 'backend'], ['Terraform'], ['클라우드', 'VM']], [
    { act: 2, dx: -9, y: 48, y1: 150, c: OLD },
    { act: 2, dx: 9, y: 76, y1: 150 },
    { s: 1, act: 2, dx: -9, y: 150, y1: 190, c: OLD },
    { s: 1, act: 2, dx: 9, y: 150, y1: 290 },
    { m: [1, 2], y: 74, t: '새 VM 만들기' },
    { m: [2, 1], y: 108, t: 'ID 5803 실행', dash: true },
    { note: '두 대가 잠시 함께 있다', y: 136, at: 1, c: ORANGE },
    { s: 1, m: [1, 2], y: 186, t: '옛 VM 4721 삭제', c: RED },
    { s: 1, x: 2, dx: -9, y: 192 },
    { s: 1, note: '새 VM이 뜬 뒤라 끊기지 않는다', y: 218, c: GREEN },
    { s: 2, m: [1, 0], y: 260, t: 'web = ID 5803' },
    { s: 2, note: '주소 web은 그대로, ID만 바뀐다', y: 290, at: 0.8, c: BLUE },
  ], 3);

  // Replacing a VM: running VM count over an example apply. Seconds are an example.
  all('replace', (root) => {
    const cbd = sceneOf(root, 2) === 1;
    const S = cbd
      ? { pts: [[0, 1], [10, 1], [10, 2], [13, 2], [13, 1], [20, 1]], ev: [[2, 'apply 시작', U.text], [13, '옛 VM 삭제', U.text]], band: [10, 13, 'rgba(34,139,230,0.12)'], seg: [[0, 10, '옛 VM'], [13, 20, '새 VM']], note: ['실행 중인 VM이 0대로 떨어지지 않는다', GREEN] }
      : { pts: [[0, 1], [2, 1], [2, 0], [13, 0], [13, 1], [20, 1]], ev: [[2, '옛 VM 삭제', RED], [13, '새 VM 실행', U.text]], band: [2, 13, 'rgba(224,49,49,0.12)'], seg: [[13, 20, '새 VM']], note: ['11초 동안 VM 0대: 서비스가 끊긴다', RED] };
    hwa.scene(root, {
      height: 226, fixed: true,
      frame: (ctx, w) => {
        const x0 = 40, x1 = w - 6, top = 42, base = 156, X = (t) => x0 + (t / 20) * (x1 - x0), Y = (v) => base - (v / 2) * (base - top - 14);
        C.text(ctx, '실행 중인 VM', 0, 10, { size: 11.5, weight: 700, color: U.strong, base: 'middle' });
        ctx.fillStyle = U.plot; ctx.fillRect(x0, top, x1 - x0, base - top);
        [0, 1, 2].forEach((v) => {
          if (v) C.line(ctx, [[x0, Y(v)], [x1, Y(v)]], U.grid, 1);
          C.text(ctx, `${v}대`, x0 - 6, Y(v), { size: 11, color: U.text, align: 'right', base: 'middle' });
        });
        [0, 5, 10, 15, 20].forEach((t) => C.text(ctx, `${t}초`, X(t), base + 14, { size: 11, color: U.text, align: t === 20 ? 'right' : 'center', base: 'middle' }));
        const [b0, b1, bf] = S.band;
        ctx.fillStyle = bf; ctx.fillRect(X(b0), top, X(b1) - X(b0), base - top);
        S.ev.forEach(([t, s, c]) => C.event(ctx, X(t), top, base, s, c, t < 5 ? 'left' : 'center'));
        C.line(ctx, S.pts.map(([t, v]) => [X(t), Y(v)]), U.blue, 2.5);
        S.seg.forEach(([a, b, s]) => C.text(ctx, s, (X(a) + X(b)) / 2, Y(1) - 10, { size: 11, weight: 700, color: BLUE, align: 'center', base: 'middle' }));
        if (cbd) C.text(ctx, '3초 동안 2대', X(10) - 5, Y(2) + 12, { size: 11, weight: 700, color: BLUE, align: 'right', base: 'middle' });
        else C.text(ctx, '0대', (X(2) + X(13)) / 2, Y(0) - 12, { size: 12, weight: 700, color: RED, align: 'center', base: 'middle' });
        note(ctx, S.note[0], w / 2, base + 44, w - 8, S.note[1]);
      },
    });
  });

  // Image swap: Packer bakes v2, plan shows -/+ for the image change, apply replaces the VM without Ansible.
  seq('image', [['Packer'], ['Terraform', '코드 image'], ['클라우드', '이미지, VM']], [
    { act: 0, y: 46, y1: 92, label: '패키지 설치' },
    { m: [0, 2], y: 104, t: '이미지 v2 저장' },
    { note: '서버 안쪽 변경이 값 하나(v2)가 된다', y: 134, c: BLUE },
    { s: 1, m: [1, 2], y: 168, t: 'refresh', c: U.purple },
    { s: 1, m: [2, 1], y: 200, t: 'image = v1', c: U.purple, dash: true },
    { s: 1, note: '코드는 v2라서 plan에 -/+ 교체', y: 230, c: ORANGE },
    { s: 2, m: [1, 2], y: 270, t: 'v2로 새 VM 생성' },
    { s: 2, m: [1, 2], y: 304, t: '옛 VM(v1) 삭제', c: RED },
    { s: 2, note: '⑥ Ansible을 거치지 않는다', y: 334, c: BLUE },
  ], 3);
})();
