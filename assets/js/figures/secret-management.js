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

  // Sequence diagrams: participants as columns, messages top to bottom with their real text.
  // items: ['msg', from, to, y, text, color, dashed], ['box', col, y, text, color], ['note', col, y, text, color, align], ['div', y, text, color]
  const seqFig = (id, { cols, height, items }) => document.querySelectorAll(`[data-figure="${id}"]`).forEach((root) => {
    hwa.scene(root, {
      height, fixed: true,
      frame: (ctx, w, h, t, say) => {
        const small = w < 480, n = cols.length, X = (c) => (w / n) * (c + 0.5), bw = Math.min(w / n - 8, 150), ms = small ? 11 : 12;
        cols.forEach((name, c) => {
          C.line(ctx, [[X(c), 42], [X(c), height - 4]], '#cbd5e1', 1);
          C.card(ctx, { x: X(c) - bw / 2, y: 6, w: bw, h: 34, t: name, size: fitSize(ctx, name, bw - 6, small ? 12 : 13, 600) });
        });
        const label = (s, cx, y, color, size) => {
          const half = tw(ctx, s, size, 700) / 2, x = clamp(cx, half + 3, w - half - 3);
          ctx.fillStyle = '#fff'; ctx.fillRect(x - half - 3, y - size - 2, half * 2 + 6, size + 5);
          C.text(ctx, s, x, y, { size, weight: 700, color, align: 'center' });
        };
        items.forEach(([kind, ...a]) => {
          if (kind === 'msg') {
            const [from, to, y, s, color, dash] = a, d = to > from ? 1 : -1, x0 = X(from) + 4 * d, x1 = X(to) - 4 * d;
            if (dash) { ctx.save(); ctx.setLineDash([5, 4]); }
            C.arrow(ctx, [[x0, y], [x1, y]], 1, color, { width: 1.8 });
            if (dash) ctx.restore();
            label(s, (x0 + x1) / 2, y - 6, color, ms);
          } else if (kind === 'box') {
            const [c, y, s, color] = a, bwid = tw(ctx, s, ms, 700) + 18, x = clamp(X(c) - bwid / 2, 1, w - bwid - 1);
            ctx.beginPath(); ctx.roundRect(x, y - 12, bwid, 24, 6); ctx.fillStyle = '#fff'; ctx.fill();
            ctx.strokeStyle = color; ctx.lineWidth = 1.5; ctx.stroke();
            C.text(ctx, s, x + bwid / 2, y + 0.5, { size: ms, weight: 700, color, align: 'center', base: 'middle' });
          } else if (kind === 'note') {
            const [c, y, s, color, align = 'center'] = a;
            note(ctx, w, s, align === 'left' ? X(c) + 10 : X(c), y, color, align);
          } else if (kind === 'div') {
            const [y, s, color] = a;
            C.dashed(ctx, 0, y, w, y, color);
            label(s, w / 2, y + 5, color, ms);
          }
        });
        say(items.filter((it) => it[0] !== 'div').map((it) => it[it[0] === 'msg' ? 4 : 3]).join('. '));
      },
    });
  });

  // ③ ESO: Argo CD applies only the reference; the value moves between ESO and the store.
  seqFig('secret-management-eso', {
    cols: ['Argo CD', 'ESO', '외부 저장소', 'API 서버'], height: 318,
    items: [
      ['msg', 0, 1, 70, 'ExternalSecret 적용', REF],
      ['msg', 1, 2, 110, 'company/dev 조회', REF],
      ['msg', 2, 1, 150, 'redis-password: s3cr3t', PLAIN],
      ['note', 1, 176, '여기서 평문이 생긴다', PLAIN, 'left'],
      ['msg', 1, 3, 218, 'Secret 생성: s3cr3t', PLAIN],
      ['msg', 1, 2, 258, 'refreshInterval 1h마다 다시 조회', REF, true],
      ['note', 1.5, 296, 'Argo CD는 참조만 다루고 값을 보지 않는다', REF],
    ],
  });

  // ④ base64 is not encryption: the value is stored and read back without any key.
  seqFig('secret-management-base64', {
    cols: ['ESO', 'API 서버', 'etcd', 'kubectl get'], height: 290,
    items: [
      ['msg', 0, 1, 70, 'password: czNjcjN0', PLAIN],
      ['msg', 1, 2, 110, 'czNjcjN0 그대로 저장', PLAIN],
      ['msg', 3, 1, 150, 'Secret 읽기 요청', INFO],
      ['msg', 1, 3, 190, 'czNjcjN0', PLAIN],
      ['box', 3, 228, 'base64 -d → s3cr3t', RED],
      ['note', 1.5, 268, '어느 단계에도 암호 키가 없다', RED],
    ],
  });

  // The same Secret in an etcd backup, without encryption and with a KMS v2 provider.
  seqFig('secret-management-etcd-plain', {
    cols: ['kubectl', 'API 서버', 'etcd', '백업 파일'], height: 250,
    items: [
      ['msg', 0, 1, 70, 'password: s3cr3t', PLAIN],
      ['msg', 1, 2, 110, 's3cr3t 그대로 쓰기', PLAIN],
      ['msg', 2, 3, 150, '스냅숏 복사', PLAIN],
      ['box', 3, 188, 'etcdctl get → s3cr3t', RED],
      ['note', 1.5, 228, '백업 파일만으로 비밀번호가 보인다', RED],
    ],
  });
  seqFig('secret-management-etcd-kms', {
    cols: ['kubectl', 'API 서버', 'KMS', 'etcd', '백업 파일'], height: 374,
    items: [
      ['msg', 1, 2, 70, '기동 때 DEK 감싸기', INFO],
      ['msg', 2, 1, 110, '감싼 DEK', ENC],
      ['msg', 0, 1, 150, 'password: s3cr3t', PLAIN],
      ['note', 1, 178, '메모리의 DEK로 암호화한다. KMS는 부르지 않는다', INFO, 'left'],
      ['msg', 1, 3, 230, 'k8s:enc:kms:v2:…', ENC],
      ['msg', 3, 4, 270, '스냅숏 복사', ENC],
      ['box', 4, 308, 'etcdctl get → 암호문', GREEN],
      ['note', 2, 348, 'KEK가 클러스터 밖이라 백업만으로는 못 읽는다', GREEN],
    ],
  });

  // argocd-vault-plugin: the placeholder becomes the value inside repo-server, and the manifest is cached.
  seqFig('secret-management-avp', {
    cols: ['repo-server', '외부 저장소', 'Redis', '클러스터'], height: 372,
    items: [
      ['box', 0, 66, 'git의 <path:company/dev#redis-password>', REF],
      ['box', 0, 104, 'helm template', U.text],
      ['msg', 0, 1, 146, 'company/dev 조회', REF],
      ['msg', 1, 0, 186, 's3cr3t', PLAIN],
      ['note', 0, 212, 'repo-server 안에서 평문이 된다', PLAIN, 'left'],
      ['msg', 0, 2, 254, '완성된 매니페스트 캐시', PLAIN],
      ['note', 2, 280, 'Redis에 평문이 남는다', RED],
      ['msg', 0, 3, 322, 'Secret 적용: s3cr3t', PLAIN],
      ['note', 1.5, 350, '같은 커밋이면 24시간 캐시를 쓴다', RED],
    ],
  });

  // CSI rotation polls Key Vault every 2 minutes; a file reader sees it, an env var waits for a restart.
  seqFig('secret-management-rotation-file', {
    cols: ['Key Vault', 'CSI 드라이버', '볼륨 파일', '앱'], height: 318,
    items: [
      ['box', 0, 70, '값을 v2로 바꿈', INFO],
      ['msg', 1, 0, 114, '2분마다 폴링', U.text],
      ['msg', 0, 1, 154, 'v2', INFO],
      ['msg', 1, 2, 194, '파일을 v2로 고침', INFO],
      ['msg', 3, 2, 234, '파일 다시 읽기', U.text],
      ['msg', 2, 3, 274, 'v2', INFO],
      ['note', 1.5, 302, '다음 폴링에서 2분 안에 새 값을 쓴다', GREEN],
    ],
  });
  seqFig('secret-management-rotation-env', {
    cols: ['Key Vault', 'CSI 드라이버', 'Secret', '앱'], height: 360,
    items: [
      ['msg', 2, 3, 70, '파드 시작: 환경 변수 v1', U.text],
      ['box', 0, 108, '값을 v2로 바꿈', INFO],
      ['msg', 1, 0, 152, '2분마다 폴링', U.text],
      ['msg', 0, 1, 192, 'v2', INFO],
      ['msg', 1, 2, 232, 'Secret을 v2로 고침', INFO],
      ['box', 3, 268, '환경 변수는 v1 그대로', RED],
      ['msg', 2, 3, 312, '재시작 뒤에야 v2', INFO, true],
      ['note', 1.5, 342, '재시작 전까지 옛 값을 쓴다', RED],
    ],
  });

  // Vault dynamic DB credentials: the account dies with its lease unless an agent renews it (TTL 1h example).
  seqFig('secret-management-lease-once', {
    cols: ['앱', 'Vault', 'DB'], height: 348,
    items: [
      ['msg', 0, 1, 70, 'read database/creds/app', U.text],
      ['msg', 1, 2, 110, 'CREATE ROLE v-app-x7k2', INFO],
      ['msg', 1, 0, 150, 'v-app-x7k2, TTL 1h', INFO],
      ['msg', 0, 2, 190, '접속', U.text],
      ['div', 226, '1시간 뒤 TTL 만료', RED],
      ['msg', 1, 2, 268, '계정 삭제', RED],
      ['msg', 2, 0, 308, '접속 끊김', RED],
      ['note', 1, 334, '한 번 읽은 값은 만료와 함께 끊긴다', RED],
    ],
  });
  seqFig('secret-management-lease-agent', {
    cols: ['앱', 'Vault Agent', 'Vault', 'DB'], height: 400,
    items: [
      ['msg', 1, 2, 70, 'read database/creds/app', U.text],
      ['msg', 2, 3, 110, 'CREATE ROLE v-app-x7k2', INFO],
      ['msg', 2, 1, 150, 'v-app-x7k2, TTL 1h', INFO],
      ['msg', 1, 0, 190, '/vault/secrets 파일', INFO],
      ['msg', 0, 3, 230, '접속', U.text],
      ['div', 264, '40분 뒤: TTL의 2/3', INFO],
      ['msg', 1, 2, 306, '리스 연장 요청', INFO],
      ['msg', 2, 1, 346, 'TTL 연장', GREEN],
      ['note', 1.5, 382, '계정이 그대로라 접속이 이어진다', GREEN],
    ],
  });

  // Where the value is plaintext along git -> render -> cluster -> pod, one approach per figure.
  const STAGES = [['git', 'YAML'], ['렌더링', 'repo-server'], ['클러스터', 'etcd'], ['파드', '볼륨 파일']];
  const stageFig = (id, { cells, text }) => document.querySelectorAll(`[data-figure="${id}"]`).forEach((root) => {
    hwa.scene(root, {
      height: 132, fixed: true,
      frame: (ctx, w, h, t, say) => {
        const gap = w < 480 ? 12 : 26, bw = (w - 3 * gap) / 4, X = (i) => i * (bw + gap), y = 6, bh = 74;
        cells.forEach((k, i) => {
          const [title, sub] = STAGES[i], plain = k === 'plain', cx = X(i) + bw / 2;
          C.box(ctx, X(i), y, bw, bh, { fill: plain ? KIND.plain[0] : '#fff', stroke: plain ? KIND.plain[2] : U.grid });
          C.text(ctx, title, cx, y + 17, { size: fitSize(ctx, title, bw - 6, 12.5, 700), weight: 700, color: U.strong, align: 'center', base: 'middle' });
          C.text(ctx, sub, cx, y + 34, { size: fitSize(ctx, sub, bw - 6, 11.5, 400), color: U.muted, align: 'center', base: 'middle' });
          C.text(ctx, NAME[k], cx, y + 56, { size: 13, weight: 700, color: KIND[k][1], align: 'center', base: 'middle' });
          if (i) C.arrow(ctx, [[X(i) - gap + 2, y + bh / 2], [X(i) - 2, y + bh / 2]], 1, '#94a3b8', { width: 1.5 });
        });
        const a = X(cells.indexOf('plain')), b = X(3) + bw, by = y + bh + 10;
        C.line(ctx, [[a + 2, by - 5], [a + 2, by], [b - 2, by], [b - 2, by - 5]], RED, 1.5);
        note(ctx, w, text, (a + b) / 2, by + 20, RED);
        say(`${cells.map((k, i) => `${STAGES[i][0]} ${NAME[k]}`).join(', ')}. ${text}`);
      },
    });
  });
  stageFig('secret-management-timing-sealed', { cells: ['enc', 'enc', 'plain', 'plain'], text: '평문 2곳: 클러스터와 파드' });
  stageFig('secret-management-timing-avp', { cells: ['ref', 'plain', 'plain', 'plain'], text: '평문 3곳: 렌더링부터 파드까지' });
  stageFig('secret-management-timing-csi', { cells: ['ref', 'ref', 'ref', 'plain'], text: '평문 1곳: 파드 파일에만' });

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
  const mapFig = (id, { cards = {}, lines: ls, nums = [], ghost = false, mark, say }) => document.querySelectorAll(`[data-figure="${id}"]`).forEach((root) => {
    const kms = !!cards.kms, height = kms ? 432 : 380;
    hwa.scene(root, {
      height, fixed: true,
      frame: (ctx, w, h, t, tell) => {
        const T = topo(w, kms), E = edges(T), cs = { ...BASE, ...cards };
        C.box(ctx, T.CL.x, T.CL.y, T.CL.w, T.CL.h, { fill: U.plot, r: 10 });
        C.text(ctx, '클러스터', T.etcd.x, T.CL.y + T.CL.h - 9, { size: 11, weight: 700, color: U.text });
        C.box(ctx, T.NODE.x, T.NODE.y, T.NODE.w, T.NODE.h, { fill: '#fff', dash: [4, 3], stroke: '#adb5bd' });
        C.text(ctx, '노드', T.NODE.x + 8, T.NODE.y + 14, { size: 11, weight: 700, color: U.text });
        C.box(ctx, T.POD.x, T.POD.y, T.POD.w, T.POD.h, { fill: U.plot, stroke: '#adb5bd' });
        C.text(ctx, '파드', T.POD.x + 8, T.POD.y + 16, { size: 11, weight: 700, color: U.text });
        if (ghost) MAIN.forEach(([e]) => C.line(ctx, E[e].p, '#dee2e6', 1.2));
        ls.forEach(([e, k]) => C.arrow(ctx, E[e].p, 1, KIND[k][2], { width: 2 }));
        Object.entries(cs).forEach(([key, c]) => c && card(ctx, T[key], c, mark && mark[0] === key ? mark[2] : null));
        ls.forEach(([e, k]) => nums.includes(e) && E[e].n && num(ctx, E[e].at, E[e].n, KIND[k][2]));
        const used = [...new Set([...ls.map((l) => l[1]), ...Object.values(cs).map((c) => c && c[2])])].filter((k) => NAME[k]);
        const by = (kms ? T.kms.y + T.kms.h : T.CL.y + T.CL.h) + 18;
        legend(ctx, 0, by, used.map((k) => [NAME[k], KIND[k][2]]));
        if (mark) note(ctx, w, mark[1], 0, by + 28, mark[2], 'left');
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
