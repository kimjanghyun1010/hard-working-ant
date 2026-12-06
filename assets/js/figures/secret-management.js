// Secret management post: where a secret lives and when it turns into plaintext on its way to a pod.
(() => {
  const U = hwa.ui, C = hwa.cv;
  const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
  const tw = (ctx, s, size, weight = 400) => { ctx.font = U.font(size, weight); return ctx.measureText(s).width; };
  const fitSize = (ctx, s, maxW, size, weight, min = 11) => { while (size > min && tw(ctx, s, size, weight) > maxW) size -= 0.5; return size; };
  // [bg, fg, line] per meaning: plaintext secret, ciphertext, reference to a store, ordinary data.
  const KIND = { plain: ['#fef3c7', '#b45309', '#f59e0b'], enc: ['#dcfce7', '#15803d', '#4ade80'], ref: ['#ede9fe', '#6d28d9', '#a78bfa'], info: ['#dbeafe', '#1d4ed8', '#60a5fa'] };
  const NAME = { plain: '평문', enc: '암호문', ref: '참조' };
  const RED = '#c92a2a', GREEN = '#2b8a3e', PLAIN = KIND.plain[1], REF = KIND.ref[1], ENC = KIND.enc[1], INFO = KIND.info[1];

  // Words broken at spaces into lines no wider than maxW.
  const lines = (ctx, s, maxW, size, weight) => {
    const out = [''];
    ctx.font = U.font(size, weight);
    s.split(' ').forEach((word) => {
      const l = out[out.length - 1], next = l ? `${l} ${word}` : word;
      if (l && ctx.measureText(next).width > maxW) out.push(word); else out[out.length - 1] = next;
    });
    return out;
  };
  // Bold interpretation note; align 'left' starts at x, 'center' centres each line on x inside the canvas.
  const note = (ctx, w, s, x, y, color, align = 'center', size = w < 480 ? 12 : 13) => {
    const maxW = align === 'left' ? w - x - 2 : w - 8;
    lines(ctx, s, maxW, size, 700).forEach((l, i) => {
      const half = tw(ctx, l, size, 700) / 2, cx = align === 'left' ? x : clamp(x, half + 2, w - half - 2);
      ctx.fillStyle = '#fff'; ctx.fillRect(align === 'left' ? cx - 3 : cx - half - 3, y + i * 17 - 9, half * 2 + 6, 18);
      C.text(ctx, l, cx, y + i * 17, { size, weight: 700, color, align: align === 'left' ? 'left' : 'center', base: 'middle' });
    });
  };
  const legend = (ctx, x, y, items) => items.forEach(([s, fill]) => {
    ctx.fillStyle = fill; ctx.fillRect(x, y - 5, 10, 10);
    C.text(ctx, s, x + 14, y, { size: 11, color: U.text, base: 'middle' });
    x += 28 + tw(ctx, s, 11);
  });

  // Sequence diagrams that play item by item: participants as columns, messages top to bottom with their real text.
  // items: ['msg', from, to, text, color, dashed], ['box', col, text, color], ['div', text, color]; rows are 40px apart.
  // The colours of plaintext, reference and ciphertext are named in a legend under the last row.
  const STEP = 1.1, HOLD = 2.6;
  const seqFig = (id, { cols, items }) => document.querySelectorAll(`[data-figure="${id}"]`).forEach((root) => {
    const Y = (i) => 70 + i * 40, kinds = Object.keys(NAME).filter((k) => items.some((it) => it.includes(KIND[k][1]))), height = Y(items.length) + 4;
    hwa.scene(root, {
      height, still: items.length * STEP + 0.5,
      frame: (ctx, w, h, t, say) => {
        const small = w < 480, n = cols.length, X = (c) => (w / n) * (c + 0.5), bw = Math.min(w / n - 8, 150), ms = small ? 11 : 12;
        const st = hwa.steps(t, items.length, STEP, HOLD);
        cols.forEach((name, c) => {
          C.line(ctx, [[X(c), 42], [X(c), Y(items.length) - 30]], '#cbd5e1', 1);
          C.card(ctx, { x: X(c) - bw / 2, y: 6, w: bw, h: 34, t: name, size: fitSize(ctx, name, bw - 6, small ? 12 : 13, 600) });
        });
        const label = (s, cx, y, color, size) => {
          const half = tw(ctx, s, size, 700) / 2, x = clamp(cx, half + 3, w - half - 3);
          ctx.fillStyle = '#fff'; ctx.fillRect(x - half - 3, y - size - 2, half * 2 + 6, size + 5);
          C.text(ctx, s, x, y, { size, weight: 700, color, align: 'center' });
        };
        items.forEach(([kind, ...a], i) => {
          const k = st.k(i), y = Y(i);
          if (k <= 0) return;
          ctx.save(); ctx.globalAlpha = Math.min(1, k * 1.5);
          if (kind === 'msg') {
            const [from, to, s, color, dash] = a, d = to > from ? 1 : -1, x0 = X(from) + 4 * d, x1 = X(to) - 4 * d;
            C.arrow(ctx, [[x0, y], [x1, y]], k, color, { width: st.active === i ? 2.4 : 1.8, dash: dash ? [5, 4] : undefined });
            label(s, (x0 + x1) / 2, y - 6, color, ms);
          } else if (kind === 'box') {
            const [c, s, color] = a, bwid = tw(ctx, s, ms, 700) + 18, x = clamp(X(c) - bwid / 2, 1, w - bwid - 1), bad = color === RED;
            ctx.beginPath(); ctx.roundRect(x, y - 12, bwid, 24, 6); ctx.fillStyle = bad ? '#fff5f5' : '#fff'; ctx.fill();
            if (bad) { ctx.fillStyle = C.hatch(ctx, '#ffc9c9'); ctx.fill(); }
            ctx.strokeStyle = color; ctx.lineWidth = 1.5; ctx.stroke();
            if (bad) { ctx.fillStyle = '#fff'; ctx.fillRect(x + 6, y - 8, bwid - 12, 16); }
            C.text(ctx, s, x + bwid / 2, y + 0.5, { size: ms, weight: 700, color, align: 'center', base: 'middle' });
          } else {
            const [s, color] = a;
            C.dashed(ctx, 0, y, w, y, color);
            label(s, w / 2, y + 5, color, ms);
          }
          ctx.restore();
        });
        legend(ctx, 0, h - 12, kinds.map((k) => [NAME[k], KIND[k][2]]));
        say(items.map((it) => it[it[0] === 'msg' ? 3 : it[0] === 'box' ? 2 : 1]).join('. '));
      },
    });
  });

  // ③ ESO: Argo CD applies only the reference; the value moves between ESO and the store.
  seqFig('secret-management-eso', {
    cols: ['Argo CD', 'ESO', '외부 저장소', 'API 서버'],
    items: [
      ['msg', 0, 1, 'ExternalSecret', REF],
      ['msg', 1, 2, 'company/dev', REF],
      ['msg', 2, 1, 'redis-password: s3cr3t', PLAIN],
      ['msg', 1, 3, 'Secret  s3cr3t', PLAIN],
      ['msg', 1, 2, 'refreshInterval 1h', REF, true],
    ],
  });

  // ④ base64 is not encryption: the value is stored and read back without any key.
  seqFig('secret-management-base64', {
    cols: ['ESO', 'API 서버', 'etcd', 'kubectl get'],
    items: [
      ['msg', 0, 1, 'password: czNjcjN0', PLAIN],
      ['msg', 1, 2, 'czNjcjN0', PLAIN],
      ['msg', 3, 1, 'get secret', INFO],
      ['msg', 1, 3, 'czNjcjN0', PLAIN],
      ['box', 3, 'base64 -d → s3cr3t', RED],
    ],
  });

  // The same Secret in an etcd backup, without encryption and with a KMS v2 provider.
  seqFig('secret-management-etcd-plain', {
    cols: ['kubectl', 'API 서버', 'etcd', '백업 파일'],
    items: [
      ['msg', 0, 1, 'password: s3cr3t', PLAIN],
      ['msg', 1, 2, 's3cr3t', PLAIN],
      ['msg', 2, 3, '스냅숏', PLAIN],
      ['box', 3, 'etcdctl get → s3cr3t', RED],
    ],
  });
  seqFig('secret-management-etcd-kms', {
    cols: ['kubectl', 'API 서버', 'KMS', 'etcd', '백업 파일'],
    items: [
      ['msg', 1, 2, '기동: DEK 감싸기', INFO],
      ['msg', 2, 1, '감싼 DEK', ENC],
      ['msg', 0, 1, 'password: s3cr3t', PLAIN],
      ['box', 1, 'DEK로 암호화', INFO],
      ['msg', 1, 3, 'k8s:enc:kms:v2:…', ENC],
      ['msg', 3, 4, '스냅숏', ENC],
      ['box', 4, 'etcdctl get → 암호문', ENC],
    ],
  });

  // argocd-vault-plugin: the placeholder becomes the value inside repo-server, and the manifest is cached.
  seqFig('secret-management-avp', {
    cols: ['repo-server', '외부 저장소', 'Redis', '클러스터'],
    items: [
      ['box', 0, '<path:company/dev#redis-password>', REF],
      ['box', 0, 'helm template', U.text],
      ['msg', 0, 1, 'company/dev', REF],
      ['msg', 1, 0, 's3cr3t', PLAIN],
      ['msg', 0, 2, '매니페스트  s3cr3t', PLAIN],
      ['box', 2, '캐시 24h', RED],
      ['msg', 0, 3, 'Secret  s3cr3t', PLAIN],
    ],
  });

  // CSI rotation polls Key Vault every 2 minutes; a file reader sees it, an env var waits for a restart.
  seqFig('secret-management-rotation-file', {
    cols: ['Key Vault', 'CSI 드라이버', '볼륨 파일', '앱'],
    items: [
      ['box', 0, '값 v1 → v2', INFO],
      ['msg', 1, 0, '폴링 2분', U.text],
      ['msg', 0, 1, 'v2', INFO],
      ['msg', 1, 2, '파일 v2', INFO],
      ['msg', 3, 2, '파일 다시 읽기', U.text],
      ['msg', 2, 3, 'v2', INFO],
    ],
  });
  seqFig('secret-management-rotation-env', {
    cols: ['Key Vault', 'CSI 드라이버', 'Secret', '앱'],
    items: [
      ['msg', 2, 3, '파드 시작: 환경 변수 v1', U.text],
      ['box', 0, '값 v1 → v2', INFO],
      ['msg', 1, 0, '폴링 2분', U.text],
      ['msg', 0, 1, 'v2', INFO],
      ['msg', 1, 2, 'Secret v2', INFO],
      ['box', 3, '환경 변수 v1', RED],
      ['msg', 2, 3, '재시작 뒤 v2', INFO, true],
    ],
  });

  // Vault dynamic DB credentials: the account dies with its lease unless an agent renews it (TTL 1h example).
  seqFig('secret-management-lease-once', {
    cols: ['앱', 'Vault', 'DB'],
    items: [
      ['msg', 0, 1, 'read database/creds/app', U.text],
      ['msg', 1, 2, 'CREATE ROLE v-app-x7k2', INFO],
      ['msg', 1, 0, 'v-app-x7k2, TTL 1h', INFO],
      ['msg', 0, 2, '접속', U.text],
      ['div', '1시간 뒤 TTL 만료', RED],
      ['msg', 1, 2, '계정 삭제', RED],
      ['msg', 2, 0, '접속 끊김', RED],
    ],
  });
  seqFig('secret-management-lease-agent', {
    cols: ['앱', 'Vault Agent', 'Vault', 'DB'],
    items: [
      ['msg', 1, 2, 'read database/creds/app', U.text],
      ['msg', 2, 3, 'CREATE ROLE v-app-x7k2', INFO],
      ['msg', 2, 1, 'v-app-x7k2, TTL 1h', INFO],
      ['msg', 1, 0, '/vault/secrets 파일', INFO],
      ['msg', 0, 3, '접속', U.text],
      ['div', '40분 뒤: TTL의 2/3', INFO],
      ['msg', 1, 2, '리스 연장', INFO],
      ['msg', 2, 1, 'TTL 1h 연장', GREEN],
      ['msg', 0, 3, '접속 유지', U.text, true],
    ],
  });

  // Where the value is plaintext along git -> render -> cluster -> pod, one approach per figure.
  const STAGES = [['git', 'YAML'], ['렌더링', 'repo-server'], ['클러스터', 'etcd'], ['파드', '볼륨 파일']];
  const stageFig = (id, { cells, text }) => document.querySelectorAll(`[data-figure="${id}"]`).forEach((root) => {
    hwa.scene(root, {
      height: 132, still: 5 * STEP + 0.5,
      frame: (ctx, w, h, t, say) => {
        // The value moves stage by stage and each box shows its form once reached; the plaintext bracket comes last.
        const gap = w < 480 ? 12 : 26, bw = (w - 3 * gap) / 4, X = (i) => i * (bw + gap), y = 6, bh = 74, st = hwa.steps(t, 5, STEP, HOLD);
        cells.forEach((k, i) => {
          const [title, sub] = STAGES[i], on = st.k(i) > 0.5, plain = on && k === 'plain', cx = X(i) + bw / 2;
          C.box(ctx, X(i), y, bw, bh, { fill: plain ? KIND.plain[0] : '#fff', stroke: plain ? KIND.plain[2] : U.grid });
          C.text(ctx, title, cx, y + 17, { size: fitSize(ctx, title, bw - 6, 12.5, 700), weight: 700, color: U.strong, align: 'center', base: 'middle' });
          C.text(ctx, sub, cx, y + 34, { size: fitSize(ctx, sub, bw - 6, 11.5, 400), color: U.muted, align: 'center', base: 'middle' });
          if (on) C.text(ctx, NAME[k], cx, y + 56, { size: 13, weight: 700, color: KIND[k][1], align: 'center', base: 'middle' });
          if (i) C.arrow(ctx, [[X(i) - gap + 2, y + bh / 2], [X(i) - 2, y + bh / 2]], st.k(i), '#94a3b8', { width: 1.5 });
          if (st.active === i) { ctx.beginPath(); ctx.roundRect(X(i) + 1.5, y + 1.5, bw - 3, bh - 3, 7); ctx.strokeStyle = KIND[k][1]; ctx.lineWidth = 2; ctx.stroke(); ctx.lineWidth = 1; }
        });
        if (st.k(4) <= 0) return say(`${cells.map((k, i) => `${STAGES[i][0]} ${NAME[k]}`).join(', ')}. ${text}`);
        ctx.save();
        ctx.globalAlpha = st.k(4);
        const a = X(cells.indexOf('plain')), b = X(3) + bw, by = y + bh + 10;
        C.line(ctx, [[a + 2, by - 5], [a + 2, by], [b - 2, by], [b - 2, by - 5]], RED, 1.5);
        note(ctx, w, text, (a + b) / 2, by + 20, RED);
        ctx.restore();
        say(`${cells.map((k, i) => `${STAGES[i][0]} ${NAME[k]}`).join(', ')}. ${text}`);
      },
    });
  });
  stageFig('secret-management-timing-sealed', { cells: ['enc', 'enc', 'plain', 'plain'], text: '평문 2곳' });
  stageFig('secret-management-timing-avp', { cells: ['ref', 'plain', 'plain', 'plain'], text: '평문 3곳' });
  stageFig('secret-management-timing-csi', { cells: ['ref', 'ref', 'ref', 'plain'], text: '평문 1곳' });

  // ---- One frame for the whole path: git, Argo CD, ESO, the store, API server, etcd, kubelet and the pod.
  // Phone width moves git above the cluster; KMS always sits below it, beside a narrowed etcd.
  const topo = (w, kms) => {
    const small = w < 480, gw = small ? 0 : 84, x0 = small ? 0 : gw + 40, iw = w - x0 - 20;
    const cw = small ? (iw - 20) / 3 : Math.min(140, (iw - 56) / 3), g = (iw - 3 * cw) / 2, col = (c) => x0 + 10 + c * (cw + g);
    const b = (x, y, bw, h) => ({ x, y, w: bw, h }), c3 = col(2), CL = b(x0, 52, w - x0, 254);
    return {
      small, CL, NODE: b(col(1) - 6, 136, c3 + cw - col(1) + 12, 162), POD: b(c3, 160, cw, 130),
      store: b(col(1), 0, cw, 40), git: small ? b(col(0), 0, cw, 40) : b(0, 80, gw, 40), argo: b(col(0), 80, cw, 40), eso: b(col(1), 80, cw, 40),
      api: b(col(0), 186, cw, 36), etcd: kms ? b(col(0) + 24, 246, cw - 24, 36) : b(col(0), 246, cw, 36), kube: b(col(1), 186, cw, 36),
      file: b(c3 + 6, 186, cw - 12, 36), app: b(c3 + 6, 246, cw - 12, 36), kms: b(col(0), 320, cw, 36),
    };
  };
  const mx = (b) => b.x + b.w / 2, my = (b) => b.y + b.h / 2;
  // Edge -> points. The overview's six numbered steps carry n and a badge spot clear of the cards.
  const edges = (T) => {
    const { git, argo, eso, store, api, etcd, kube, file, app, kms } = T, ey = my(argo), ay = my(api);
    return {
      gitArgo: T.small ? { p: [[mx(git), git.y + git.h], [mx(git), argo.y]], n: 1, at: [mx(git) + 14, 62] } : { p: [[git.w, ey], [argo.x, ey]], n: 1, at: [(git.w + argo.x) / 2, 68] },
      argoEso: { p: [[argo.x + argo.w, ey], [eso.x, ey]], n: 2, at: [(argo.x + argo.w + eso.x) / 2, 68] },
      esoStore: { p: [[mx(eso) - 6, eso.y], [mx(eso) - 6, store.y + store.h]], n: 3, at: [mx(eso) + 22, 60] },
      storeEso: { p: [[mx(eso) + 6, store.y + store.h], [mx(eso) + 6, eso.y]] },
      esoApi: { p: [[eso.x + 14, eso.y + eso.h], [eso.x + 14, 130], [mx(api), 130], [mx(api), api.y]], n: 4, at: [mx(api) + 14, 158] },
      apiEtcd: { p: [[mx(etcd), api.y + api.h], [mx(etcd), etcd.y]] },
      apiKube: { p: [[api.x + api.w, ay], [kube.x, ay]], n: 5, at: [(api.x + api.w + kube.x) / 2, ay - 15] },
      kubeFile: { p: [[kube.x + kube.w, ay], [file.x, ay]] },
      fileApp: { p: [[mx(file), file.y + file.h], [mx(file), app.y]], n: 6, at: [mx(file) + 14, 234] },
      argoStore: { p: [[argo.x + argo.w, ey - 6], [mx(store) - 6, ey - 6], [mx(store) - 6, store.y + store.h]] },
      storeArgo: { p: [[mx(store) + 6, store.y + store.h], [mx(store) + 6, ey + 6], [argo.x + argo.w, ey + 6]] },
      argoApi: { p: [[mx(argo), argo.y + argo.h], [mx(argo), api.y]] },
      storeKube: { p: [[mx(store), store.y + store.h], [mx(kube), kube.y]] },
      storeFile: { p: [[store.x + store.w, 20], [mx(file), 20], [mx(file), file.y]] },
      apiKms: { p: [[api.x + 7, api.y + api.h], [api.x + 7, kms.y]] },
      kmsApi: { p: [[api.x + 17, kms.y], [api.x + 17, api.y + api.h]] },
    };
  };
  const BASE = { store: ['외부 저장소', 'company/dev'], git: ['git', 'ExternalSecret'], argo: ['Argo CD', 'repo-server'], eso: ['ESO', '컨트롤러'], api: ['API 서버', ''], etcd: ['etcd', ''], kube: ['kubelet', ''], file: ['볼륨 파일', '/etc/db'], app: ['앱', 'DB 접속'] };
  const MAIN = [['gitArgo', 'ref'], ['argoEso', 'ref'], ['esoStore', 'ref'], ['storeEso', 'plain'], ['esoApi', 'plain'], ['apiEtcd', 'plain'], ['apiKube', 'plain'], ['kubeFile', 'plain'], ['fileApp', 'plain']];
  const card = (ctx, b, [title, sub, kind], ring) => {
    const tone = kind && KIND[kind], cx = mx(b), cy = my(b);
    C.box(ctx, b.x, b.y, b.w, b.h, { fill: tone ? tone[0] : '#fff', stroke: tone ? tone[2] : '#ced4da' });
    if (ring) { ctx.beginPath(); ctx.roundRect(b.x + 1.5, b.y + 1.5, b.w - 3, b.h - 3, 7); ctx.strokeStyle = ring; ctx.lineWidth = 2.5; ctx.stroke(); ctx.lineWidth = 1; }
    C.text(ctx, title, cx, sub ? cy - 7 : cy, { size: fitSize(ctx, title, b.w - 6, 12, 700), weight: 700, color: U.strong, align: 'center', base: 'middle' });
    if (sub) C.text(ctx, sub, cx, cy + 9, { size: fitSize(ctx, sub, b.w - 4, 11, tone ? 600 : 400), weight: tone ? 600 : 400, color: tone ? tone[1] : U.muted, align: 'center', base: 'middle' });
  };
  const num = (ctx, [x, y], n, color) => {
    ctx.beginPath(); ctx.arc(x, y, 8.5, 0, Math.PI * 2); ctx.fillStyle = color; ctx.fill();
    C.text(ctx, String(n), x, y + 0.5, { size: 11, weight: 700, color: '#fff', align: 'center', base: 'middle' });
  };
  // ghost draws the main path faintly under a step; nums lists the edges whose step number shows; mark = [card, note, color].
  // The lines grow one after another in the order given, then the marked card gets its coloured ring.
  const mapFig = (id, { cards = {}, lines: ls, nums = [], ghost = false, mark, say }) => document.querySelectorAll(`[data-figure="${id}"]`).forEach((root) => {
    const kms = !!cards.kms, height = kms ? 384 : 332, n = ls.length + 1, STEPS = [n, 0.8, 2.6];
    hwa.scene(root, {
      height, still: n * 0.8 + 0.5,
      frame: (ctx, w, h, t, tell) => {
        const T = topo(w, kms), E = edges(T), cs = { ...BASE, ...cards }, st = hwa.steps(t, ...STEPS);
        C.box(ctx, T.CL.x, T.CL.y, T.CL.w, T.CL.h, { fill: U.plot, r: 10 });
        C.text(ctx, '클러스터', T.etcd.x, T.CL.y + T.CL.h - 9, { size: 11, weight: 700, color: U.text });
        C.box(ctx, T.NODE.x, T.NODE.y, T.NODE.w, T.NODE.h, { fill: '#fff', dash: [4, 3], stroke: '#adb5bd' });
        C.text(ctx, '노드', T.NODE.x + 8, T.NODE.y + 14, { size: 11, weight: 700, color: U.text });
        C.box(ctx, T.POD.x, T.POD.y, T.POD.w, T.POD.h, { fill: U.plot, stroke: '#adb5bd' });
        C.text(ctx, '파드', T.POD.x + 8, T.POD.y + 16, { size: 11, weight: 700, color: U.text });
        if (ghost) MAIN.forEach(([e]) => C.line(ctx, E[e].p, '#dee2e6', 1.2));
        ls.forEach(([e, k], i) => C.arrow(ctx, E[e].p, st.k(i), KIND[k][2], { width: 2 }));
        Object.entries(cs).forEach(([key, c]) => c && card(ctx, T[key], c, mark && mark[0] === key && st.k(n - 1) > 0.5 ? mark[2] : null));
        ls.forEach(([e, k], i) => nums.includes(e) && E[e].n && st.k(i) > 0.5 && num(ctx, E[e].at, E[e].n, KIND[k][2]));
        const used = [...new Set([...ls.map((l) => l[1]), ...Object.values(cs).map((c) => c && c[2])])].filter((k) => NAME[k]);
        const by = (kms ? T.kms.y + T.kms.h : T.CL.y + T.CL.h) + 18;
        legend(ctx, 0, by, used.map((k) => [NAME[k], KIND[k][2]]));
        tell(mark ? `${say}. ${mark[1]}` : say);
      },
    });
  });

  mapFig('secret-management-overview', { lines: MAIN, nums: MAIN.map((l) => l[0]), mark: ['etcd', 'etcd: git에서 뺀 평문이 그대로 남는다', RED], say: 'git의 참조가 외부 저장소에서 평문이 되어 etcd, kubelet, 파드 볼륨을 거쳐 앱까지 가는 여섯 단계' });
  mapFig('secret-management-step-1', { ghost: true, lines: [['gitArgo', 'ref']], nums: ['gitArgo'], cards: { git: ['git', 'ExternalSecret', 'ref'], argo: ['Argo CD', '참조', 'ref'] }, mark: ['git', 'git: 값은 없고 "어느 저장소의 어느 값"만 있다', REF], say: 'git에는 값 대신 참조만 있고 Argo CD가 그것을 읽는다' });
  mapFig('secret-management-step-2', { ghost: true, lines: [['argoEso', 'ref']], nums: ['argoEso'], cards: { argo: ['Argo CD', '참조', 'ref'], eso: ['ESO', 'ExternalSecret', 'ref'] }, mark: ['argo', 'Argo CD: 값을 보지 않고 참조만 넘긴다', REF], say: 'Argo CD가 ExternalSecret을 클러스터에 적용하고 ESO가 받는다' });
  mapFig('secret-management-step-5', { ghost: true, lines: [['apiKube', 'plain'], ['kubeFile', 'plain']], nums: ['apiKube'], cards: { etcd: ['etcd', '평문', 'plain'], file: ['볼륨 파일', '평문', 'plain'] }, mark: ['file', '볼륨 파일: 반영까지 syncFrequency 1분에 캐시 지연이 더해진다', PLAIN], say: 'kubelet이 watch로 받은 Secret을 파드 볼륨 파일로 쓴다' });
  mapFig('secret-management-step-6', { ghost: true, lines: [['fileApp', 'plain']], nums: ['fileApp'], cards: { file: ['볼륨 파일', '평문', 'plain'], app: ['앱', '평문', 'plain'] }, mark: ['app', '앱: 환경 변수는 시작 때 복사한 값이라 Secret이 바뀌어도 그대로다', RED], say: '앱이 볼륨 파일에서 비밀번호를 읽는다' });

  const PLAIN_TAIL = [['apiEtcd', 'plain'], ['apiKube', 'plain'], ['kubeFile', 'plain'], ['fileApp', 'plain']];
  mapFig('secret-management-alt-avp', {
    lines: [['gitArgo', 'ref'], ['argoStore', 'ref'], ['storeArgo', 'plain'], ['argoApi', 'plain'], ...PLAIN_TAIL],
    cards: { eso: null, git: ['git', 'values.yaml', 'ref'], argo: ['Argo CD', '평문, Redis', 'plain'], etcd: ['etcd', '평문', 'plain'] },
    mark: ['argo', 'Argo CD: repo-server와 Redis 캐시가 평문을 쥔다', RED],
    say: 'AVP는 repo-server가 저장소에서 값을 받아 Argo CD부터 평문을 쥔다',
  });
  mapFig('secret-management-alt-sealed', {
    lines: [['gitArgo', 'enc'], ['argoEso', 'enc'], ['esoApi', 'plain'], ...PLAIN_TAIL],
    cards: { store: null, git: ['git', 'SealedSecret', 'enc'], argo: ['Argo CD', '암호문', 'enc'], eso: ['Sealed Secrets', '개인키로 풂'], etcd: ['etcd', '평문', 'plain'] },
    mark: ['eso', 'Sealed Secrets: 개인키 하나에 모든 값이 걸린다', RED],
    say: 'Sealed Secrets는 외부 저장소 없이 컨트롤러가 개인키로 암호문을 푼다',
  });
  mapFig('secret-management-alt-kms', {
    lines: [...MAIN, ['apiKms', 'info'], ['kmsApi', 'enc']],
    cards: { kms: ['KMS', 'KEK, 클러스터 밖'], etcd: ['etcd', '암호문', 'enc'] },
    mark: ['etcd', 'etcd: 암호문만 남는다. 푸는 KEK는 클러스터 밖에 있다', GREEN],
    say: 'KMS v2를 켜면 API 서버가 etcd에 쓰기 직전에 암호화하고 KEK는 클러스터 밖 KMS에 있다',
  });
  mapFig('secret-management-alt-csi', {
    lines: [['gitArgo', 'ref'], ['storeKube', 'plain'], ['kubeFile', 'plain'], ['fileApp', 'plain']],
    cards: { eso: null, file: ['볼륨 파일', '평문', 'plain'], etcd: ['etcd', '평문 없음'] },
    mark: ['etcd', 'etcd: 평문이 없다. 값은 파드 파일에만 있다', GREEN],
    say: 'CSI Driver는 kubelet이 파드 시작 때 저장소에서 값을 받아 파드 볼륨에만 둔다',
  });
  mapFig('secret-management-alt-vault', {
    lines: [['storeFile', 'plain'], ['fileApp', 'plain']],
    cards: { eso: null, store: ['Vault', '동적 계정'], file: ['Vault Agent', '메모리 볼륨', 'plain'], app: ['앱', '평문', 'plain'] },
    mark: ['store', 'Vault: 요청마다 수명이 붙은 DB 계정을 새로 만든다', INFO],
    say: 'Vault Agent가 파드 안에서 Vault의 동적 계정을 받아 메모리 볼륨에 파일로 쓴다',
  });
})();
