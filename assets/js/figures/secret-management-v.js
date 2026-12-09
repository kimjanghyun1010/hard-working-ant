// Versions v2..v4 of the secret management figures (v1 is secret-management.js). v2 real output (terminal, files),
// v3 flow (sequence, node flow), v4 one metric. hwa.defaults picks the version each figure shows in the post.
(() => {
  const U = hwa.ui, C = hwa.cv;
  const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
  const clip = (t, a, b) => clamp((t - a) / (b - a));
  const play = (time, T, sec, hold = 2.6) => Math.min((time % (sec + hold)) / sec, 1) * T;
  const vary = (id, n, o) => hwa.variant(id, n, o);
  // Terminal versions play 1.3 times faster than the shared pace.
  const fast = (id, n, o) => vary(id, n, { ...o, still: o.still / 1.3, frame: (ctx, w, h, t, say) => o.frame(ctx, w, h, t * 1.3, say) });
  const tw = (ctx, s, size, weight = 400, font = U.font) => { ctx.font = font(size, weight); return ctx.measureText(s).width; };
  // Same meaning colours as v1: plaintext, ciphertext, reference, ordinary data.
  const KIND = { plain: ['#fef3c7', '#b45309', '#f59e0b'], enc: ['#dcfce7', '#15803d', '#4ade80'], ref: ['#ede9fe', '#6d28d9', '#a78bfa'], info: ['#dbeafe', '#1d4ed8', '#60a5fa'] };
  const NAME = { plain: '평문', enc: '암호문', ref: '참조', none: '없음' };
  const RED = '#c92a2a', PLAIN = KIND.plain[1], REF = KIND.ref[1], ENC = KIND.enc[1], INFO = KIND.info[1], INK = '#495057';
  const MONO = (size = 12, weight = 500) => `${weight} ${size}px "JetBrains Mono", ui-monospace, Menlo, monospace`;
  const mtext = (ctx, s, x, y, col, { size = 12, weight = 500, align = 'left' } = {}) => {
    ctx.font = MONO(size, weight); ctx.fillStyle = col; ctx.textAlign = align; ctx.textBaseline = 'middle'; ctx.fillText(s, x, y);
  };
  const dots = (p) => '.'.repeat(1 + (Math.floor(p * 3) % 3));
  const redBox = (ctx, x, y, w, h, r = 6) => {
    ctx.beginPath(); ctx.roundRect(x, y, w, h, r); ctx.fillStyle = '#fff5f5'; ctx.fill();
    ctx.fillStyle = C.hatch(ctx, '#ffc9c9'); ctx.fill(); ctx.strokeStyle = RED; ctx.lineWidth = 1.5; ctx.stroke(); ctx.lineWidth = 1;
  };

  // ---------- v2: terminal ----------
  // rows: [text, col?, { wait, run, hi }]. A '$ ' row is a command typed after a pause; wait = seconds of a hatched
  // orange bar; run = seconds the row shows '...' before its text; hi = background tint for the row (red marks exposure).
  const term = (ctx, x, y, w, h, title) => {
    C.box(ctx, x, y, w, h, { r: 8 });
    ctx.fillStyle = U.plot; ctx.fillRect(x + 1, y + 1, w - 2, 22);
    C.line(ctx, [[x, y + 23.5], [x + w, y + 23.5]], U.grid, 1);
    [0, 1, 2].forEach((i) => { ctx.beginPath(); ctx.arc(x + 13 + i * 11, y + 12, 3.2, 0, Math.PI * 2); ctx.fillStyle = '#ced4da'; ctx.fill(); });
    if (title) C.text(ctx, title, x + w / 2, y + 12.5, { size: 11, weight: 600, color: U.muted, align: 'center', base: 'middle' });
  };
  const termV = (id, title, raw, lh = 20) => {
    let t = 0;
    const rows = raw.map(([text, col, o = {}]) => {
      const cmd = text.startsWith('$ ');
      t += cmd ? 0.9 : 0.45;
      const r = { at: t, text, col: col || (cmd ? U.strong : INK), cmd, ...o };
      if (o.wait) { r.end = t + o.wait; t += o.wait; }
      if (o.run) { r.end = t + o.run; t += o.run; }
      return r;
    });
    const T = t + 0.6;
    fast(id, 2, {
      height: 34 + rows.length * lh, still: T,
      frame: (ctx, w, h, time) => {
        const p = play(time, T, T), x = 12, iw = w - 24;
        term(ctx, 0, 0, w, h - 2, title);
        rows.forEach((r, i) => {
          if (p < r.at) return;
          const yy = 30 + i * lh + lh / 2;
          ctx.globalAlpha = clip(p, r.at, r.at + 0.2);
          const done = r.end === undefined || p >= r.end;
          if (r.hi && done) {
            if (r.hi === RED) redBox(ctx, x - 5, yy - lh / 2 + 1.5, iw + 10, lh - 3, 3);
            else { ctx.fillStyle = r.hi; ctx.fillRect(x - 5, yy - lh / 2 + 1, iw + 10, lh - 2); }
          }
          let size = 12;
          while (size > 11 && tw(ctx, r.text, size, 700, MONO) > iw) size -= 0.5;
          if (r.wait) {
            mtext(ctx, r.text, x, yy, U.orange, { weight: 700, size });
            const x0 = x + tw(ctx, r.text, size, 700, MONO) + 8, full = Math.min(110, iw - (x0 - x)), ww = full * clip(p, r.at, r.end);
            if (ww > 1) { ctx.fillStyle = C.hatch(ctx, U.orange); ctx.fillRect(x0, yy - 5, ww, 10); ctx.strokeStyle = U.orange; ctx.lineWidth = 1; ctx.strokeRect(x0 + 0.5, yy - 4.5, ww - 1, 9); }
          } else if (!done) {
            mtext(ctx, `${r.text.slice(0, 2)}${dots(p)}`, x, yy, U.muted, { size });
          } else {
            mtext(ctx, r.text, x, yy, r.hi === RED ? RED : r.col, { weight: r.cmd || r.hi ? 700 : 500, size });
          }
          ctx.globalAlpha = 1;
        });
      },
    });
  };

  // ---------- v3: sequence diagram (participants as columns) ----------
  // items: ['msg', from, to, text, color, dashed], ['box', col, text, color], ['div', text, color].
  const STEP = 1.1, HOLD = 2.6;
  const seqV = (id, cols, items) => {
    const Y = (i) => 64 + i * 36;
    const frame = (ctx, w, h, t) => {
      const n = cols.length, X = (c) => (w / n) * (c + 0.5), bw = Math.min(w / n - 8, 140), ms = w < 480 ? 11 : 12;
      const st = hwa.steps(t, items.length, STEP, HOLD);
      cols.forEach((name, c) => {
        C.line(ctx, [[X(c), 36], [X(c), h - 4]], '#dee2e6', 1);
        let size = w < 480 ? 12 : 13;
        while (size > 11 && tw(ctx, name, size, 600) > bw - 6) size -= 0.5;
        C.card(ctx, { x: X(c) - bw / 2, y: 2, w: bw, h: 32, t: name, size });
      });
      const label = (s, cx, y, color) => {
        const half = tw(ctx, s, ms, 700) / 2, x = clamp(cx, half + 3, w - half - 3);
        ctx.fillStyle = '#fff'; ctx.fillRect(x - half - 3, y - ms - 2, half * 2 + 6, ms + 5);
        C.text(ctx, s, x, y, { size: ms, weight: 700, color, align: 'center' });
      };
      items.forEach(([kind, ...a], i) => {
        const k = st.k(i), y = Y(i);
        if (k <= 0) return;
        ctx.save(); ctx.globalAlpha = Math.min(1, k * 1.5);
        if (kind === 'msg') {
          const [from, to, s, color, dash] = a, d = to > from ? 1 : -1, x0 = X(from) + 4 * d, x1 = X(to) - 4 * d;
          C.arrow(ctx, [[x0, y], [x1, y]], k, color, { width: st.active === i ? 2.4 : 1.8, dash: dash ? [5, 4] : undefined });
          label(s, (x0 + x1) / 2, y - 6, color);
        } else if (kind === 'box') {
          const [c, s, color] = a, bwid = tw(ctx, s, ms, 700) + 18, x = clamp(X(c) - bwid / 2, 1, w - bwid - 1);
          if (color === RED) redBox(ctx, x, y - 12, bwid, 24);
          else { ctx.beginPath(); ctx.roundRect(x, y - 12, bwid, 24, 6); ctx.fillStyle = '#fff'; ctx.fill(); ctx.strokeStyle = color; ctx.lineWidth = 1.5; ctx.stroke(); }
          if (color === RED) { ctx.fillStyle = '#fff'; ctx.fillRect(x + 6, y - 8, bwid - 12, 16); }
          C.text(ctx, s, x + bwid / 2, y + 0.5, { size: ms, weight: 700, color, align: 'center', base: 'middle' });
        } else {
          const [s, color] = a;
          C.dashed(ctx, 0, y, w, y, color);
          label(s, w / 2, y + 5, color);
        }
        ctx.restore();
      });
    };
    vary(id, 3, { height: Y(items.length) - 8, still: items.length * STEP + 0.5, frame });
  };

  // ---------- v3: node flow (nodes in a row, the value travels between them, numbered steps listed below) ----------
  // Same item format as seqV.
  const flowV = (id, nodes, items) => {
    const LY = 96, RH = 25;
    vary(id, 3, {
      height: LY + items.length * RH + 2, still: items.length * STEP + 0.5,
      frame: (ctx, w, h, t) => {
        const n = nodes.length, X = (c) => (w / n) * (c + 0.5), bw = Math.min(w / n - 8, 130), st = hwa.steps(t, items.length, STEP, HOLD), ty = 60;
        const cur = st.active >= 0 ? items[st.active] : [...items].reverse().find((it) => it[0] === 'msg');
        const lit = cur ? (cur[0] === 'msg' ? [cur[1], cur[2]] : cur[0] === 'box' ? [cur[1]] : []) : [];
        C.line(ctx, [[X(0), ty], [X(n - 1), ty]], U.grid, 1.5);
        nodes.forEach((name, c) => {
          let size = w < 480 ? 12 : 13;
          while (size > 11 && tw(ctx, name, size, 600) > bw - 6) size -= 0.5;
          C.line(ctx, [[X(c), 38], [X(c), ty]], U.grid, 1.5);
          C.card(ctx, { x: X(c) - bw / 2, y: 4, w: bw, h: 34, t: name, size }, { lit: lit.includes(c) });
          ctx.beginPath(); ctx.arc(X(c), ty, 3.5, 0, Math.PI * 2); ctx.fillStyle = U.now; ctx.fill();
        });
        if (cur && cur[0] === 'msg') {
          const [, a, b, s, color] = cur, k = st.active >= 0 ? st.k(st.active) : 1, d = b > a ? 1 : -1;
          C.arrow(ctx, [[X(a) + 5 * d, ty], [X(b) - 5 * d, ty]], k, color, { width: 3 });
          const hx = X(a) + (X(b) - X(a)) * clamp(k), half = tw(ctx, s, 12, 700) / 2 + 7, cx = clamp(hx, half + 1, w - half - 1);
          ctx.beginPath(); ctx.roundRect(cx - half, ty + 9, half * 2, 20, 10); ctx.fillStyle = '#fff'; ctx.fill(); ctx.strokeStyle = color; ctx.lineWidth = 1.5; ctx.stroke(); ctx.lineWidth = 1;
          C.text(ctx, s, cx, ty + 19.5, { size: 12, weight: 700, color, align: 'center', base: 'middle' });
        }
        items.forEach(([kind, ...a], i) => {
          const k = st.k(i), y = LY + i * RH + RH / 2;
          if (k <= 0) return;
          ctx.globalAlpha = Math.min(1, k * 1.5);
          const color = kind === 'msg' ? a[3] : kind === 'box' ? a[2] : a[1], s = kind === 'msg' ? a[2] : kind === 'box' ? a[1] : a[0];
          const route = kind === 'msg' ? `${nodes[a[0]]} → ${nodes[a[1]]}` : kind === 'box' ? nodes[a[0]] : '';
          if (color === RED) redBox(ctx, 0, y - RH / 2 + 2, w, RH - 4, 4);
          ctx.beginPath(); ctx.arc(9, y, 8.5, 0, Math.PI * 2); ctx.fillStyle = color === U.text ? U.now : color; ctx.fill();
          C.text(ctx, String(i + 1), 9, y + 0.5, { size: 11, weight: 700, color: '#fff', align: 'center', base: 'middle' });
          let x = 24;
          if (route) { C.text(ctx, route, x, y + 0.5, { size: 11, color: U.muted, base: 'middle' }); x += tw(ctx, route, 11) + 8; }
          else C.dashed(ctx, x, y, x + 10, y, color), x += 16;
          C.text(ctx, s, x, y + 0.5, { size: 12, weight: 700, color, base: 'middle' });
          ctx.globalAlpha = 1;
        });
      },
    });
  };

  // ---------- v4: one number over a row of cells ----------
  const bigText = (ctx, w, label, value, col) => {
    C.text(ctx, label, 0, 12, { size: 12, weight: 600, color: U.muted, base: 'middle' });
    let size = 38;
    while (size > 18 && tw(ctx, value, size, 700) > w) size -= 1;
    C.text(ctx, value, 0, 46, { size, weight: 700, color: col, base: 'middle' });
  };
  // cells: [name, kind, text?]; kinds plain (red, exposed), enc, ref, info, none. value(nPlain, done) -> [text, colour].
  const cellsV4 = (id, label, cells, value) => {
    const lead = cells.some((c) => c[3]) ? 1.5 : 0, S = 0.8, T = (cells.length + lead) * S + 0.6;
    vary(id, 4, {
      height: 146, still: T,
      frame: (ctx, w, h, time) => {
        const p = play(time, T, T), g = 6, cw = (w - g * (cells.length - 1)) / cells.length, y = 84, ch = 56;
        let np = 0;
        cells.forEach(([name, after, text, before], i) => {
          // A cell with a before kind starts in that state and turns into its own kind at its step.
          const x = i * (cw + g), k0 = clip(p, (i + lead) * S, (i + lead) * S + 0.4), swap = before && k0 < 0.5;
          const kind = swap ? before : after, k = before ? Math.abs(k0 * 2 - 1) : k0, on = before ? true : k0 > 0;
          if (swap) text = NAME[before];
          if (kind === 'plain' && on) { np++; redBox(ctx, x + 0.5, y + 0.5, cw - 1, ch - 1, 8); ctx.fillStyle = '#fff'; ctx.fillRect(x + 4, y + 6, cw - 8, ch - 12); }
          else C.box(ctx, x, y, cw, ch, { dash: kind === 'none' && on ? [4, 3] : null });
          let size = 12;
          while (size > 11 && tw(ctx, name, size, 700) > cw - 6) size -= 0.5;
          C.text(ctx, name, x + cw / 2, y + 17, { size, weight: 700, color: U.strong, align: 'center', base: 'middle' });
          if (!on) return;
          ctx.globalAlpha = k;
          const s = text || NAME[kind], col = kind === 'plain' ? RED : kind === 'none' ? U.muted : KIND[kind][1];
          let fs = 12;
          while (fs > 11 && tw(ctx, s, fs, 700) > cw - 6) fs -= 0.5;
          C.text(ctx, s, x + cw / 2, y + 38, { size: fs, weight: 700, color: col, align: 'center', base: 'middle' });
          ctx.globalAlpha = 1;
        });
        const [v, col] = value(np, p >= T - 0.6);
        bigText(ctx, w, label, v, col);
      },
    });
  };
  // A single time bar: segs [a, b, kind, text] with kind ok (grey), new (blue), wait (orange hatch), bad (red hatch);
  // events [u, label, colour]; ticks [u, label]. value(p) -> [text, colour] at playhead p (units of max).
  const barV4 = (id, { label, max, segs, events = [], ticks = [], value, sec = 6 }) => {
    vary(id, 4, {
      height: 150, still: sec,
      frame: (ctx, w, h, time) => {
        const p = play(time, max, sec), X = (u) => 1 + (u / max) * (w - 2), y = 98, bh = 22;
        C.box(ctx, 0, y, w, bh, { r: 4 });
        segs.forEach(([a, b, kind, text]) => {
          const e = Math.min(b, p);
          if (e <= a) return;
          const x0 = X(a), x1 = X(e);
          if (kind === 'ok') { ctx.fillStyle = U.cell; ctx.fillRect(x0, y + 1, x1 - x0, bh - 2); }
          if (kind === 'new') { ctx.fillStyle = '#e7f5ff'; ctx.fillRect(x0, y + 1, x1 - x0, bh - 2); }
          if (kind === 'wait' || kind === 'bad') {
            const col = kind === 'wait' ? U.orange : RED;
            ctx.fillStyle = kind === 'wait' ? '#fff4e6' : '#fff5f5'; ctx.fillRect(x0, y + 1, x1 - x0, bh - 2);
            ctx.fillStyle = C.hatch(ctx, kind === 'wait' ? '#ffd8a8' : '#ffc9c9'); ctx.fillRect(x0, y + 1, x1 - x0, bh - 2);
            ctx.strokeStyle = col; ctx.lineWidth = 1.2; ctx.strokeRect(x0 + 0.5, y + 1.5, x1 - x0 - 1, bh - 3); ctx.lineWidth = 1;
          }
          if (text && p >= b - 0.001) {
            const col = kind === 'wait' ? U.orange : kind === 'bad' ? RED : kind === 'new' ? U.blue : INK, tws = tw(ctx, text, 11, 700);
            if (tws + 8 < x1 - x0) {
              ctx.fillStyle = kind === 'ok' ? U.cell : '#fff'; ctx.fillRect((x0 + x1) / 2 - tws / 2 - 3, y + 4, tws + 6, bh - 8);
              C.text(ctx, text, (x0 + x1) / 2, y + bh / 2 + 0.5, { size: 11, weight: 700, color: col, align: 'center', base: 'middle' });
            }
          }
        });
        events.forEach(([u, s, col]) => {
          if (p < u) return;
          const x = X(u), half = tw(ctx, s, 11, 700) / 2, cx = clamp(x, half + 1, w - half - 1);
          C.dashed(ctx, x, y - 10, x, y + bh + 4, col);
          C.text(ctx, s, cx, y - 16, { size: 11, weight: 700, color: col, align: 'center', base: 'middle' });
        });
        ticks.forEach(([u, s]) => {
          const x = X(u), half = tw(ctx, s, 11) / 2;
          C.text(ctx, s, clamp(x, half, w - half), y + bh + 14, { size: 11, color: U.muted, align: 'center', base: 'middle' });
        });
        const [v, col] = value(p);
        bigText(ctx, w, label, v, col);
      },
    });
  };
  const plainCount = (n) => [`${n}곳`, n ? RED : U.strong];

  // ================= map figures (v1: numbered path map) =================
  // git -> Argo CD
  termV('secret-management-step-1', 'git', [
    ['$ git grep s3cr3t'],
    ['(결과 없음)', U.muted],
    ['$ cat db-secret.yaml'],
    ['kind: ExternalSecret'],
    ['remoteRef:'],
    ['  key: company/dev', REF, { hi: '#f3f0ff' }],
    ['  property: redis-password', REF, { hi: '#f3f0ff' }],
    ['$ argocd app sync app'],
    ['ExternalSecret/db  Synced', INK, { run: 0.6 }],
  ]);
  seqV('secret-management-step-1', ['git', 'Argo CD', '클러스터'], [
    ['box', 0, 'company/dev 참조', REF],
    ['msg', 1, 0, 'git pull', U.text],
    ['msg', 0, 1, 'ExternalSecret', REF],
    ['box', 1, '값 없음', REF],
  ]);
  cellsV4('secret-management-step-1', '평문', [['git', 'ref', 'ExternalSecret', 'plain'], ['Argo CD', 'ref', '참조', 'plain']], plainCount);

  // Argo CD -> ESO
  termV('secret-management-step-2', 'kubectl', [
    ['$ argocd app sync app'],
    ['ExternalSecret/db  created', INK, { run: 0.6 }],
    ['$ kubectl get externalsecret db'],
    ['NAME  STORE      REFRESH', U.muted],
    ['db    aws-store  1h', REF],
    ['$ kubectl logs deploy/external-secrets'],
    ['reconcile ExternalSecret/db', REF, { hi: '#f3f0ff' }],
  ]);
  seqV('secret-management-step-2', ['git', 'Argo CD', 'API 서버', 'ESO'], [
    ['msg', 0, 1, 'ExternalSecret', REF],
    ['box', 1, '참조만', REF],
    ['msg', 1, 2, 'apply', REF],
    ['msg', 2, 3, 'watch', REF],
  ]);
  cellsV4('secret-management-step-2', '평문', [['Argo CD', 'ref', '참조', 'plain'], ['ESO', 'ref', 'ExternalSecret', 'plain']], plainCount);

  // kubelet -> pod volume
  termV('secret-management-step-5', 'kubectl exec app', [
    ['$ kubectl get secret db -w'],
    ['db  Opaque  1  MODIFIED', INK],
    ['syncFrequency 1분', U.orange, { wait: 1.6 }],
    ['캐시 지연', U.orange, { wait: 0.8 }],
    ['$ ls -la /etc/db'],
    ['..2026_11_05_03_00_00.123456789/'],
    ['..data -> ..2026_11_05_03_00_00.123456789', PLAIN, { hi: '#fff4e6' }],
    ['password -> ..data/password'],
  ]);
  seqV('secret-management-step-5', ['API 서버', 'kubelet', '볼륨 파일'], [
    ['msg', 1, 0, 'watch Secret', INFO],
    ['msg', 0, 1, 'password: s3cr3t', PLAIN],
    ['div', 'syncFrequency 1분 + 캐시 지연', U.orange],
    ['msg', 1, 2, '..data 링크 교체', PLAIN],
    ['box', 2, 'password 평문', PLAIN],
  ]);
  barV4('secret-management-step-5', {
    label: '볼륨 파일 반영까지', max: 1.5, ticks: [[0, '0'], [1, '1분']],
    segs: [[0, 1, 'wait', 'syncFrequency'], [1, 1.3, 'wait', ''], [1.3, 1.5, 'new', '']],
    events: [[0, 'Secret 변경', INFO], [1.3, '파일 교체', PLAIN]],
    value: (p) => (p < 1.3 ? ['대기', U.orange] : ['1분 + 캐시 지연', PLAIN]),
  });

  // volume file -> app
  termV('secret-management-step-6', 'kubectl exec app', [
    ['$ kubectl get secret db'],
    ['password: v2', INFO],
    ['$ cat /etc/db/password'],
    ['v2', INFO],
    ['$ printenv DB_PASSWORD'],
    ['v1', RED, { hi: RED }],
  ]);
  seqV('secret-management-step-6', ['Secret', '볼륨 파일', '앱'], [
    ['msg', 0, 2, '시작: 환경 변수 v1', U.text],
    ['box', 0, 'v1 → v2', INFO],
    ['msg', 0, 1, '파일 v2', INFO],
    ['msg', 1, 2, '파일 읽기 v2', INFO],
    ['box', 2, '환경 변수 v1', RED],
  ]);
  barV4('secret-management-step-6', {
    label: '앱의 환경 변수', max: 4, ticks: [[0, '파드 시작']],
    segs: [[0, 1.2, 'ok', 'v1'], [1.2, 4, 'bad', 'v1']],
    events: [[1.2, 'Secret v2', INFO]],
    value: (p) => ['v1', p >= 1.2 ? RED : U.strong],
  });

  // AVP
  termV('secret-management-alt-avp', 'argocd', [
    ['$ cat values.yaml'],
    ['password: <path:company/dev#redis-password>', REF],
    ['$ argocd app manifests app'],
    ['  password: s3cr3t', RED, { hi: RED, run: 0.6 }],
    ['$ etcdctl get /registry/secrets/app/db'],
    ['  password: s3cr3t', RED, { hi: RED }],
    ['$ cat /etc/db/password'],
    ['s3cr3t', RED, { hi: RED }],
  ]);
  seqV('secret-management-alt-avp', ['git', 'repo-server', '외부 저장소', '클러스터'], [
    ['msg', 0, 1, 'values.yaml', REF],
    ['msg', 1, 2, 'company/dev', REF],
    ['msg', 2, 1, 's3cr3t', PLAIN],
    ['box', 1, 'Redis 캐시 평문', RED],
    ['msg', 1, 3, 'Secret s3cr3t', PLAIN],
  ]);
  const COMP = ['git', 'Argo CD', '컨트롤러', 'etcd', '파드'];
  const comp = (kinds, texts = {}) => COMP.map((n, i) => [n, kinds[i], texts[i]]);
  cellsV4('secret-management-alt-avp', '평문', comp(['ref', 'plain', 'none', 'plain', 'plain']), plainCount);

  // Sealed Secrets
  termV('secret-management-alt-sealed', 'kubectl', [
    ['$ kubeseal < secret.yaml > sealed.yaml'],
    ['$ cat sealed.yaml'],
    ['kind: SealedSecret'],
    ['  password: AgBy3i4OJSWK+PiTySYZZA...', ENC],
    ['$ kubectl -n kube-system get secret'],
    ['sealed-secrets-key  kubernetes.io/tls', RED, { hi: RED }],
    ['$ kubectl get secret db -o yaml'],
    ['  password: czNjcjN0', PLAIN],
  ]);
  seqV('secret-management-alt-sealed', ['개발자', 'git', '컨트롤러', 'etcd'], [
    ['box', 2, '키 쌍 생성', INFO],
    ['msg', 2, 0, '공개키', INFO],
    ['msg', 0, 1, 'SealedSecret', ENC],
    ['msg', 1, 2, 'SealedSecret', ENC],
    ['box', 2, '개인키로 풂', RED],
    ['msg', 2, 3, 'Secret s3cr3t', PLAIN],
  ]);
  cellsV4('secret-management-alt-sealed', '평문', comp(['enc', 'enc', 'plain', 'plain', 'plain'], { 2: '개인키' }), plainCount);

  // KMS v2
  termV('secret-management-alt-kms', 'control plane', [
    ['$ cat encryption.yaml'],
    ['kind: EncryptionConfiguration'],
    ['- resources: [secrets]'],
    ['  providers:'],
    ['  - kms: { apiVersion: v2, name: my-kms }', INFO, { hi: '#e7f5ff' }],
    ['  - identity: {}'],
    ['$ etcdctl get /registry/secrets/app/db'],
    ['k8s:enc:kms:v2:my-kms:\\x8a\\x1f\\xc3...', ENC],
  ]);
  seqV('secret-management-alt-kms', ['ESO', 'API 서버', 'KMS', 'etcd'], [
    ['msg', 1, 2, 'DEK 감싸기', INFO],
    ['msg', 2, 1, '감싼 DEK', ENC],
    ['msg', 0, 1, 'Secret s3cr3t', PLAIN],
    ['box', 1, 'DEK로 암호화', INFO],
    ['msg', 1, 3, 'k8s:enc:kms:v2:…', ENC],
    ['box', 2, 'KEK 클러스터 밖', INFO],
  ]);
  cellsV4('secret-management-alt-kms', '평문', comp(['ref', 'ref', 'plain', 'enc', 'plain'], { 2: 'ESO' }), plainCount);

  // CSI Driver
  termV('secret-management-alt-csi', 'kubectl', [
    ['$ kubectl get secret db'],
    ['Error: secrets "db" not found', U.muted],
    ['$ etcdctl get /registry/secrets/app/db'],
    ['(결과 없음)', U.muted],
    ['$ kubectl exec app -- cat /mnt/secrets/db'],
    ['s3cr3t', PLAIN, { hi: '#fff4e6', run: 0.6 }],
  ]);
  seqV('secret-management-alt-csi', ['kubelet', 'CSI 드라이버', '외부 저장소', '볼륨 파일'], [
    ['box', 0, '파드 시작', INFO],
    ['msg', 0, 1, 'mount', INFO],
    ['msg', 1, 2, 'company/dev', REF],
    ['msg', 2, 1, 's3cr3t', PLAIN],
    ['msg', 1, 3, '파일 s3cr3t', PLAIN],
    ['div', 'etcd 거치지 않음', INFO],
  ]);
  cellsV4('secret-management-alt-csi', '평문', comp(['ref', 'ref', 'none', 'none', 'plain']), plainCount);

  // Vault dynamic secrets
  termV('secret-management-alt-vault', 'vault', [
    ['$ vault read database/creds/app'],
    ['username        v-app-x7k2', INFO, { run: 0.5 }],
    ['lease_duration  1h', INFO],
    ['$ vault read database/creds/app'],
    ['username        v-app-9m3q', INFO, { run: 0.5 }],
    ['$ ls /vault/secrets'],
    ['db  (tmpfs)', PLAIN],
  ]);
  seqV('secret-management-alt-vault', ['앱', 'Vault Agent', 'Vault', 'DB'], [
    ['msg', 1, 2, 'database/creds/app', U.text],
    ['msg', 2, 3, 'CREATE ROLE', INFO],
    ['msg', 2, 1, 'v-app-x7k2, TTL 1h', INFO],
    ['msg', 1, 0, '/vault/secrets 파일', PLAIN],
  ]);
  barV4('secret-management-alt-vault', {
    label: 'v-app-x7k2 수명', max: 1, ticks: [[0, '0'], [1, '1h']],
    segs: [[0, 1, 'ok', 'TTL 1h']], events: [[0, 'CREATE ROLE', INFO], [1, '리스 끝', U.text]],
    value: (p) => (p < 1 ? [`${Math.ceil(60 - p * 60)}분 남음`, U.strong] : ['1h', INFO]),
  });

  // ================= sequence figures (v1: sequence diagram) =================
  // ESO -> store
  termV('secret-management-eso', 'kubectl logs deploy/external-secrets', [
    ['reconcile ExternalSecret/db', REF],
    ['GetSecret company/dev', REF],
    ['redis-password: s3cr3t', PLAIN, { hi: '#fff4e6', run: 0.6 }],
    ['create Secret/db', PLAIN],
    ['requeue after 1h', U.muted],
  ]);
  flowV('secret-management-eso', ['Argo CD', 'ESO', '외부 저장소', 'API 서버'], [
    ['msg', 0, 1, 'ExternalSecret', REF],
    ['msg', 1, 2, 'company/dev', REF],
    ['msg', 2, 1, 'redis-password: s3cr3t', PLAIN],
    ['msg', 1, 3, 'Secret s3cr3t', PLAIN],
    ['msg', 1, 2, 'refreshInterval 1h', REF],
  ]);
  cellsV4('secret-management-eso', '평문', [['Argo CD', 'ref'], ['ESO', 'plain'], ['외부 저장소', 'plain'], ['API 서버', 'plain']], plainCount);

  // etcd backup without encryption and with KMS v2
  termV('secret-management-etcd-plain', 'etcdctl', [
    ['$ etcdctl snapshot save backup.db'],
    ['Snapshot saved at backup.db', INK, { run: 0.6 }],
    ['$ etcdctl get /registry/secrets/app/db'],
    ['k8s'],
    ['...password\\x12\\x06s3cr3t', RED, { hi: RED }],
  ]);
  flowV('secret-management-etcd-plain', ['ESO', 'API 서버', 'etcd', '백업 파일'], [
    ['msg', 0, 1, 'password: s3cr3t', PLAIN],
    ['msg', 1, 2, 's3cr3t', PLAIN],
    ['msg', 2, 3, '스냅숏', PLAIN],
    ['box', 3, 'etcdctl get → s3cr3t', RED],
  ]);
  cellsV4('secret-management-etcd-plain', '백업에서 읽은 값', [['API 서버', 'plain', 's3cr3t'], ['etcd', 'plain', 's3cr3t'], ['백업 파일', 'plain', 's3cr3t']], (n, done) => [done ? 's3cr3t' : '-', done ? RED : U.muted]);

  termV('secret-management-etcd-kms', 'etcdctl', [
    ['$ etcdctl snapshot save backup.db'],
    ['Snapshot saved at backup.db', INK, { run: 0.6 }],
    ['$ etcdctl get /registry/secrets/app/db'],
    ['k8s:enc:kms:v2:my-kms:', ENC],
    ['\\x0a\\x8a\\x1f\\xc3\\x07\\xe2\\x5b\\x91...', ENC],
  ]);
  flowV('secret-management-etcd-kms', ['ESO', 'API 서버', 'KMS', 'etcd', '백업'], [
    ['msg', 1, 2, '기동: DEK 감싸기', INFO],
    ['msg', 2, 1, '감싼 DEK', ENC],
    ['msg', 0, 1, 'password: s3cr3t', PLAIN],
    ['box', 1, 'DEK로 암호화', INFO],
    ['msg', 1, 3, 'k8s:enc:kms:v2:…', ENC],
    ['msg', 3, 4, '스냅숏', ENC],
    ['box', 4, 'etcdctl get → 암호문', ENC],
  ]);
  cellsV4('secret-management-etcd-kms', '백업에서 읽은 값', [['API 서버', 'plain', 's3cr3t'], ['etcd', 'enc'], ['백업 파일', 'enc']], (n, done) => [done ? '암호문' : '-', done ? ENC : U.muted]);

  // AVP placeholder
  termV('secret-management-avp', 'repo-server', [
    ['$ cat values.yaml'],
    ['password: <path:company/dev#redis-password>', REF],
    ['$ argocd-vault-plugin generate .'],
    ['password: s3cr3t', PLAIN, { run: 0.6 }],
    ['$ redis-cli TTL mfst|app|a1f3'],
    ['(integer) 86400', RED, { hi: RED }],
  ]);
  flowV('secret-management-avp', ['repo-server', '외부 저장소', 'Redis', '클러스터'], [
    ['box', 0, '<path:company/dev#redis-password>', REF],
    ['box', 0, 'helm template', U.text],
    ['msg', 0, 1, 'company/dev', REF],
    ['msg', 1, 0, 's3cr3t', PLAIN],
    ['msg', 0, 2, '매니페스트 s3cr3t', PLAIN],
    ['box', 2, '캐시 24h', RED],
    ['msg', 0, 3, 'Secret s3cr3t', PLAIN],
  ]);
  barV4('secret-management-avp', {
    label: 'Redis 캐시의 평문', max: 24, ticks: [[0, '0'], [12, '12h'], [24, '24h']],
    segs: [[0, 24, 'bad', 'password: s3cr3t']], events: [[0, '캐시 저장', PLAIN], [24, 'Hard Refresh 전까지', RED]],
    value: (p) => [`${Math.floor(p)}h`, RED],
  });

  // CSI rotation: file reader and env reader on the same 4-minute frame.
  termV('secret-management-rotation-file', 'kubectl', [
    ['$ az keyvault secret set -n db --value v2'],
    ['폴링 2분', U.orange, { wait: 2 }],
    ['$ kubectl exec app -- cat /mnt/secrets/db'],
    ['v2', INFO],
    ['[app] 파일 다시 읽기: v2', INFO, { hi: '#e7f5ff' }],
  ]);
  flowV('secret-management-rotation-file', ['Key Vault', 'CSI 드라이버', '볼륨 파일', '앱'], [
    ['box', 0, '값 v1 → v2', INFO],
    ['msg', 1, 0, '폴링 2분', U.text],
    ['msg', 0, 1, 'v2', INFO],
    ['msg', 1, 2, '파일 v2', INFO],
    ['msg', 3, 2, '파일 다시 읽기', U.text],
    ['msg', 2, 3, 'v2', INFO],
  ]);
  const ROT = { max: 4, ticks: [[0, '0'], [2, '2분'], [4, '4분']] };
  barV4('secret-management-rotation-file', {
    ...ROT, label: '앱이 쓰는 값',
    segs: [[0, 2, 'wait', '폴링 대기'], [2, 4, 'new', 'v2']], events: [[0, 'Key Vault v2', INFO], [2, '파일 v2', INFO]],
    value: (p) => (p < 2 ? ['v1', U.strong] : ['v2', U.blue]),
  });

  termV('secret-management-rotation-env', 'kubectl', [
    ['$ az keyvault secret set -n db --value v2'],
    ['폴링 2분', U.orange, { wait: 2 }],
    ['$ kubectl get secret db'],
    ['password: v2', INFO],
    ['$ kubectl exec app -- printenv DB_PASS'],
    ['v1', RED, { hi: RED }],
  ]);
  flowV('secret-management-rotation-env', ['Key Vault', 'CSI 드라이버', 'Secret', '앱'], [
    ['msg', 2, 3, '시작: 환경 변수 v1', U.text],
    ['box', 0, '값 v1 → v2', INFO],
    ['msg', 1, 0, '폴링 2분', U.text],
    ['msg', 0, 1, 'v2', INFO],
    ['msg', 1, 2, 'Secret v2', INFO],
    ['box', 3, '환경 변수 v1', RED],
    ['msg', 2, 3, '재시작 뒤 v2', INFO],
  ]);
  barV4('secret-management-rotation-env', {
    ...ROT, label: '앱이 쓰는 값',
    segs: [[0, 2, 'wait', '폴링 대기'], [2, 4, 'bad', 'v1']], events: [[0, 'Key Vault v2', INFO], [2, 'Secret v2', INFO]],
    value: (p) => ['v1', p < 2 ? U.strong : RED],
  });

  // Vault leases: read once vs Vault Agent, same 90-minute frame.
  termV('secret-management-lease-once', 'app', [
    ['$ vault read database/creds/app'],
    ['username        v-app-x7k2', INFO, { run: 0.5 }],
    ['lease_duration  1h', INFO],
    ['[00:00] DB 접속'],
    ['TTL 1h', U.orange, { wait: 1.8 }],
    ['[01:00] revoke: DROP ROLE v-app-x7k2', RED],
    ['[01:00] 접속 끊김', RED, { hi: RED }],
  ]);
  flowV('secret-management-lease-once', ['앱', 'Vault', 'DB'], [
    ['msg', 0, 1, 'read database/creds/app', U.text],
    ['msg', 1, 2, 'CREATE ROLE v-app-x7k2', INFO],
    ['msg', 1, 0, 'v-app-x7k2, TTL 1h', INFO],
    ['msg', 0, 2, '접속', U.text],
    ['div', '1시간 뒤 TTL 만료', RED],
    ['msg', 1, 2, '계정 삭제', RED],
    ['msg', 2, 0, '접속 끊김', RED],
  ]);
  const LEASE = { max: 1.5, label: 'DB 접속', ticks: [[0, '0'], [1, '1h'], [1.5, '1.5h']] };
  barV4('secret-management-lease-once', {
    ...LEASE,
    segs: [[0, 1, 'ok', '접속'], [1, 1.5, 'bad', '끊김']], events: [[1, 'TTL 만료', RED]],
    value: (p) => (p < 1 ? [`TTL ${Math.ceil(60 - p * 60)}분`, U.strong] : ['끊김', RED]),
  });

  termV('secret-management-lease-agent', 'vault-agent', [
    ['[00:00] read database/creds/app', INK],
    ['[00:00] rendered /vault/secrets/db', PLAIN],
    ['TTL의 2/3', U.orange, { wait: 1.4 }],
    ['[00:40] renew lease  ttl=1h', INFO, { hi: '#e7f5ff' }],
    ['[01:00] 접속 유지', INK],
    ['[01:20] renew lease  ttl=1h', INFO],
  ]);
  flowV('secret-management-lease-agent', ['앱', 'Vault Agent', 'Vault', 'DB'], [
    ['msg', 1, 2, 'read database/creds/app', U.text],
    ['msg', 2, 3, 'CREATE ROLE v-app-x7k2', INFO],
    ['msg', 2, 1, 'v-app-x7k2, TTL 1h', INFO],
    ['msg', 1, 0, '/vault/secrets 파일', INFO],
    ['msg', 0, 3, '접속', U.text],
    ['div', '40분 뒤: TTL의 2/3', INFO],
    ['msg', 1, 2, '리스 연장', INFO],
    ['msg', 2, 1, 'TTL 1h 연장', INFO],
    ['msg', 0, 3, '접속 유지', U.text],
  ]);
  barV4('secret-management-lease-agent', {
    ...LEASE,
    segs: [[0, 2 / 3, 'ok', '접속'], [2 / 3, 1.5, 'ok', '접속 유지']], events: [[2 / 3, '리스 연장', INFO], [4 / 3, '리스 연장', INFO]],
    value: (p) => [`TTL ${Math.ceil(60 - (p % (2 / 3)) * 60)}분`, U.strong],
  });
})();
