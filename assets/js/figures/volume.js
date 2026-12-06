// Volume post: overview map and alternatives on one frame, storage stack, pod volumes, CSI, zones, Longhorn, NFS, S3,
// HDD vs SSD reads, SATA vs NVMe queues, DAS/iSCSI/VM volumes, RAID layouts, LVM linear vs striped.
(() => {
  const U = hwa.ui, C = hwa.cv, TAU = Math.PI * 2;
  const ease = (t, a, b) => hwa.smooth((t - a) / (b - a));
  const lin = (t, a, b) => Math.max(0, Math.min(1, (t - a) / (b - a)));
  const mix = (p, q, k) => [p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k];
  const tw = (ctx, s, size, weight = 400) => { ctx.font = U.font(size, weight); return ctx.measureText(s).width; };
  const BLUE = ['#dbeafe', '#1d4ed8', '#93c5fd'], ORANGE = ['#fef3c7', '#b45309', '#fcd34d'];
  const RED = ['#fee2e2', '#dc2626', '#fca5a5'], PURPLE = ['#ede9fe', '#6d28d9', '#c4b5fd'];
  const WHITE = ['#fff', U.text, U.grid], LINE = '#cbd5e1';
  const each = (id, fn) => document.querySelectorAll(`[data-figure="volume-${id}"]`).forEach(fn);
  const num = (n) => Math.round(n).toLocaleString('en-US');
  // Chip centred at (x, y). col = [bg, fg, line].
  const tag = (ctx, s, x, y, col, { w, a = 1, size = 10, h = 18 } = {}) => {
    if (a <= 0) return 0;
    const cw = w || tw(ctx, s, size, 600) + 14;
    ctx.save();
    ctx.globalAlpha = Math.min(1, a);
    ctx.beginPath();
    ctx.roundRect(x - cw / 2 + 0.5, y - h / 2 + 0.5, cw - 1, h - 1, 5);
    ctx.fillStyle = col[0];
    ctx.fill();
    ctx.strokeStyle = col[2];
    ctx.lineWidth = 1;
    ctx.stroke();
    C.text(ctx, s, x, y + 0.5, { size, weight: 600, color: col[1], align: 'center', base: 'middle' });
    ctx.restore();
    return cw;
  };
  const dot = (ctx, [x, y], color = U.blue, r = 3) => { ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fillStyle = color; ctx.fill(); };
  const at = (pts, k) => C.pathAt(pts, k).pop();
  // Dots flowing along pts, n of them spaced evenly.
  const stream = (ctx, pts, time, { n = 3, speed = 0.8, color = U.blue, r = 2.6, off = 0 } = {}) => {
    for (let j = 0; j < n; j++) dot(ctx, at(pts, (time * speed + j / n + off) % 1), color, r);
  };
  const lit2 = (ctx, b, color = U.accent) => { ctx.beginPath(); ctx.roundRect(b.x + 1, b.y + 1, b.w - 2, b.h - 2, 7); ctx.strokeStyle = color; ctx.lineWidth = 2; ctx.stroke(); ctx.lineWidth = 1; };
  // Box with a name and a second line; col = [bg, fg, line].
  const unit = (ctx, b, name, sub, { col = WHITE, lit, size = 11, subSize = 10, subColor = U.muted } = {}) => {
    C.box(ctx, b.x, b.y, b.w, b.h, { fill: col[0], stroke: col[2], r: 7 });
    if (lit) lit2(ctx, b);
    const cy = b.y + b.h / 2;
    C.text(ctx, name, b.x + b.w / 2, sub ? cy - 7 : cy, { size, weight: 600, color: col[1], align: 'center', base: 'middle' });
    if (sub) C.text(ctx, sub, b.x + b.w / 2, cy + 8, { size: subSize, color: subColor, align: 'center', base: 'middle' });
  };
  // Only the broken part is painted: red face and hatch under a dashed red border.
  const hatchBox = (ctx, b, r = 7) => {
    ctx.beginPath(); ctx.roundRect(b.x, b.y, b.w, b.h, r);
    ctx.fillStyle = RED[0]; ctx.fill(); ctx.fillStyle = C.hatch(ctx, '#fecaca'); ctx.fill();
    C.box(ctx, b.x, b.y, b.w, b.h, { fill: 'transparent', stroke: RED[1], dash: [3, 3], r });
  };
  // Horizontal gauge: fill k of the bar, colour turns orange at the cap.
  const gauge = (ctx, x, y, w, k, full) => {
    ctx.fillStyle = U.cell; ctx.fillRect(x, y, w, 8);
    ctx.fillStyle = full ? ORANGE[2] : BLUE[2]; ctx.fillRect(x, y, w * Math.min(1, k), 8);
  };

  // Layers a 4KB write crosses, from the app down to a disk sector.
  each('stack', (root) => {
    const ROWS = [
      ['앱', 'access.log에 이어 쓰기', 'write() 4KB'],
      ['파일시스템', 'ext4, XFS', '파일 위치 → 블록 81920'],
      ['LVM', '논리 볼륨', 'LV 블록 → 디스크 블록'],
      ['RAID', 'md, RAID 카드', '디스크 3과 짝 4에 복사'],
      ['연결 방식', 'DAS, SAN, iSCSI', 'SCSI 쓰기 명령'],
      ['디스크', 'HDD, SSD', '섹터에 기록'],
    ];
    const BANDS = [['사용자', 0, 0], ['커널', 1, 3], ['장치', 4, 5]];
    const band = (i) => (i === 0 ? 0 : i <= 3 ? 1 : 2);
    const N = ROWS.length, STEP = 1.2, HOLD = 2.4;
    hwa.scene(root, {
      height: 286, still: N * STEP + 1,
      frame: (ctx, w, h, time, say) => {
        const s = hwa.steps(time, N, STEP, HOLD), small = w < 480;
        const gut = small ? 44 : 60, top = 34, rh = 32, rg = 6;
        const ry = (i) => top + i * (rh + rg) + band(i) * 10, mid = (i) => ry(i) + rh / 2;
        const lane = gut + (small ? 92 : 250);
        C.pill(ctx, 0, 0, '쓰기 하나가 지나는 저장 계층');
        BANDS.forEach(([name, a, b]) => {
          const y0 = ry(a) - 5, y1 = ry(b) + rh + 5;
          C.box(ctx, 0, y0, w, y1 - y0, { fill: U.plot, r: 9 });
          C.text(ctx, name, gut / 2, (y0 + y1) / 2, { size: small ? 9 : 10, weight: 600, align: 'center', base: 'middle' });
        });
        ROWS.forEach(([name, sub, out], i) => {
          const x = gut, bw = w - gut - 5;
          C.box(ctx, x, ry(i), bw, rh, { on: !s.done && s.active === i, r: 7 });
          C.text(ctx, name, x + 10, mid(i), { size: 11, weight: 600, color: U.text, base: 'middle' });
          if (!small) C.text(ctx, sub, x + 92, mid(i), { size: 10, base: 'middle' });
          C.chip(ctx, out, x + bw - 8, mid(i), 'info', s.k(i));
        });
        C.dashed(ctx, lane, mid(0), lane, mid(N - 1), LINE);
        const cur = s.done ? N - 1 : s.active, kk = s.done ? 1 : s.k(cur);
        const y = cur === 0 ? mid(0) : mid(cur - 1) + (mid(cur) - mid(cur - 1)) * kk;
        tag(ctx, '4KB', lane, y, BLUE, { size: 10 });
        say('앱이 쓴 4KB가 파일시스템, LVM, RAID, 연결 방식을 지나 디스크의 섹터에 기록된다.');
      },
    });
  });

  // Eight scattered 4KB reads on a 7200rpm HDD and on an SSD with four NAND chips.
  each('media', (root) => {
    const T = 5.5, N = 8, REV = 60000 / 7200;
    const SEEK = [6, 9, 4, 10, 7, 8, 5, 9], ROT = [3, 6, 1, 5, 4, 2, 7, 3];
    const TRACK = [0.85, 0.45, 0.7, 0.35, 0.95, 0.55, 0.75, 0.4];
    const HDD = [];
    let acc = 0;
    SEEK.forEach((sk, i) => { HDD.push({ a: acc, seekEnd: acc + sk, end: acc + sk + ROT[i] }); acc += sk + ROT[i]; });
    const SSD = [...Array(N)].map((_, i) => ({ a: Math.floor(i / 4) * 0.1, end: Math.floor(i / 4) * 0.1 + 0.1, ch: i % 4 }));
    const TOTAL = [acc, 0.2];
    const notes = [
      'HDD 7200rpm: 요청마다 헤드가 트랙을 찾아가고(탐색) 칸이 돌아오길 기다려(회전 대기) 8개에 89ms가 걸린다.',
      'SSD: 컨트롤러가 칩 4개에 나눠 읽어 같은 8개가 0.2ms에 끝난다. 시간은 HDD보다 약 450배 늘려 그렸다.',
    ];
    hwa.scene(root, {
      height: 280, still: T + 0.5, notes, demo: { modes: ['HDD 7200rpm', 'SSD'], sec: T + 1, hold: 2.5 },
      frame: (ctx, w, h, time, say, ui) => {
        const m = ui.mode, r = time - ui.runAt, small = w < 480;
        const ms = Math.min(r / T, 1) * TOTAL[m], reqs = m ? SSD : HDD;
        const state = (q) => (ms >= q.end ? 2 : ms >= q.a ? 1 : 0);
        const done = reqs.filter((q) => state(q) === 2).length;
        C.pill(ctx, 0, 0, m ? 'SSD' : 'HDD 7200rpm');
        C.text(ctx, `${m ? ms.toFixed(2) : Math.round(ms)}ms`, w, 11, { size: 11, weight: 700, color: U.text, align: 'right', base: 'middle' });
        C.text(ctx, `끝난 읽기 ${done}/8`, w, 27, { size: 10, align: 'right', base: 'middle' });
        // Request queue on the left.
        const qw = small ? 58 : 92, gap = small ? 18 : 40;
        C.text(ctx, '읽기 요청', qw / 2, 46, { size: 10, weight: 600, align: 'center', base: 'middle' });
        reqs.forEach((q, i) => {
          const st = state(q), y = 66 + i * 22, label = small ? `#${i + 1}` : `4KB #${i + 1}`;
          tag(ctx, label, qw / 2, y, st === 2 ? BLUE : st === 1 ? ['#fff', BLUE[1], U.accent] : WHITE, { w: qw - 10, size: 10 });
        });
        const dx = qw + gap, dw = w - dx, cy = 140;
        C.line(ctx, [[qw, cy], [dx, cy]], LINE, 1);
        if (m === 0) {
          // Platter with tracks; the head swings to the track, then the sector spins under it.
          const R = Math.min(small ? 78 : 96, dw / 2 - 26), cx = dx + (dw - 30) / 2, a0 = -0.35;
          const theta = (ms / REV) * TAU, act = HDD.findIndex((q) => state(q) === 1);
          ctx.beginPath(); ctx.arc(cx, cy, R, 0, TAU); ctx.fillStyle = U.plot; ctx.fill(); ctx.strokeStyle = U.grid; ctx.stroke();
          for (let k = 0.35; k <= 0.96; k += 0.1) { ctx.beginPath(); ctx.arc(cx, cy, R * k, 0, TAU); ctx.strokeStyle = '#e9ecef'; ctx.stroke(); }
          C.line(ctx, [[cx, cy], [cx + R * Math.cos(theta), cy + R * Math.sin(theta)]], '#dee2e6', 1);
          dot(ctx, [cx, cy], U.now, 4);
          HDD.forEach((q, i) => {
            const st = state(q);
            if (st === 0) return;
            const ang = a0 - TAU * (q.end - ms) / REV;
            dot(ctx, [cx + R * TRACK[i] * Math.cos(ang), cy + R * TRACK[i] * Math.sin(ang)], st === 2 ? BLUE[2] : ORANGE[1], st === 2 ? 2.6 : 4);
          });
          let rho = 0.6;
          if (act >= 0) {
            const q = HDD[act], prev = act ? TRACK[act - 1] : 0.6;
            rho = prev + (TRACK[act] - prev) * ease(ms, q.a, q.seekEnd);
          } else if (done === N) rho = TRACK[N - 1];
          const head = [cx + R * rho * Math.cos(a0), cy + R * rho * Math.sin(a0)], pivot = [cx + R + 16, cy + R * 0.6];
          C.line(ctx, [pivot, head], '#868e96', 3);
          dot(ctx, pivot, '#868e96', 5);
          dot(ctx, head, U.strong, 3.5);
          if (act >= 0) {
            const q = HDD[act], seeking = ms < q.seekEnd;
            tag(ctx, seeking ? `탐색 ${SEEK[act]}ms` : `회전 대기 ${ROT[act]}ms`, cx, cy + R + 16, seeking ? BLUE : ORANGE, { size: 10 });
          }
        } else {
          // Controller fans requests out to four NAND chips at once.
          const B = { x: dx, y: 52, w: dw, h: 176 }, cw = small ? 62 : 84;
          C.group(ctx, B.x, B.y, B.w, B.h, 'SSD');
          const CT = { x: B.x + 10, y: cy - 24, w: cw, h: 48 };
          unit(ctx, CT, '컨트롤러', null, { size: small ? 10 : 11 });
          const gx = CT.x + cw + (small ? 24 : 60), chw = Math.min(140, B.x + B.w - 10 - gx), chh = 30;
          const chip = (c) => ({ x: gx, y: 74 + c * (chh + 10), w: chw, h: chh });
          for (let c = 0; c < 4; c++) {
            const b = chip(c), busy = SSD.some((q) => q.ch === c && state(q) === 1);
            C.line(ctx, [[CT.x + cw, cy], [b.x, b.y + chh / 2]], LINE, 1);
            unit(ctx, b, small ? 'NAND' : `NAND ${c + 1}`, null, { lit: busy, size: 10 });
          }
          SSD.forEach((q) => {
            if (state(q) !== 1) return;
            const b = chip(q.ch), p = (ms - q.a) / 0.1, path = [[CT.x + cw, cy], [b.x, b.y + chh / 2]];
            dot(ctx, at(path, p < 0.5 ? p * 2 : 2 - p * 2), U.blue, 3);
          });
        }
        if (r >= T) C.stamp(ctx, w / 2, h - 16, m ? '8개에 0.2ms' : '8개에 89ms', m ? 'info' : 'warn', (r - T) / 0.4);
        say(notes[m]);
      },
    });
  });

  // Four cores push 64 commands: one 32-slot AHCI queue vs one NVMe queue per core.
  each('queue', (root) => {
    const T = 6;
    const notes = [
      'SATA(AHCI): 코어 4개가 큐 하나를 나눠 쓴다. 32칸이 차면 나머지 명령은 커널에서 대기한다.',
      'NVMe: 코어마다 큐가 따로 있고 큐마다 칸이 넉넉해 같은 명령이 기다리지 않고 바로 들어간다.',
    ];
    hwa.scene(root, {
      height: 268, still: T + 0.5, notes, demo: { modes: ['SATA (AHCI)', 'NVMe'], sec: T + 0.5, hold: 2.5 },
      frame: (ctx, w, h, time, say, ui) => {
        const m = ui.mode, r = time - ui.runAt, small = w < 480;
        const want = Math.round(64 * lin(r, 0.3, 2.6)), inq = m ? want : Math.min(32, want), wait = want - inq;
        C.pill(ctx, 0, 0, m ? 'NVMe' : 'SATA (AHCI)');
        C.text(ctx, `대기 중 명령 ${wait}`, w, 11, { size: 11, weight: 700, color: wait ? ORANGE[1] : U.text, align: 'right', base: 'middle' });
        const cw = small ? 50 : 70, dw = small ? 52 : 76, gap = small ? 12 : 26, top = 50, rh = 30, rgp = 14;
        const ry = (i) => top + i * (rh + rgp), cy = top + (4 * rh + 3 * rgp) / 2;
        const D = { x: w - dw, y: top, w: dw, h: 4 * rh + 3 * rgp };
        const mx0 = cw + gap, mx1 = w - dw - gap;
        for (let i = 0; i < 4; i++) unit(ctx, { x: 0, y: ry(i), w: cw, h: rh }, `코어 ${i}`, null, { size: 10 });
        unit(ctx, D, 'SSD', null, { size: 11 });
        const slots = (x, y, sw, cols, rows, n) => {
          const g = 2, cwid = (sw - (cols - 1) * g) / cols, chh = 9;
          for (let k = 0; k < cols * rows; k++) {
            const sx = x + (k % cols) * (cwid + g), sy = y + Math.floor(k / cols) * (chh + g);
            ctx.fillStyle = k < n ? BLUE[2] : '#fff'; ctx.fillRect(sx, sy, cwid, chh);
            ctx.strokeStyle = U.grid; ctx.strokeRect(sx + 0.5, sy + 0.5, cwid - 1, chh - 1);
          }
        };
        if (m === 0) {
          const cols = small ? 8 : 16, rows = 32 / cols, qh = rows * 11 + 26, Q = { x: mx0 + (small ? 22 : 40), y: cy - qh / 2, w: mx1 - mx0 - (small ? 22 : 40), h: qh };
          C.box(ctx, Q.x, Q.y, Q.w, Q.h, { fill: U.plot, r: 8 });
          C.text(ctx, '큐 1개, 32칸', Q.x + 8, Q.y + 11, { size: 9, weight: 600, base: 'middle' });
          slots(Q.x + 8, Q.y + 20, Q.w - 16, cols, rows, inq);
          const entry = [Q.x, cy];
          for (let i = 0; i < 4; i++) {
            const path = [[cw, ry(i) + rh / 2], [mx0 + 6, ry(i) + rh / 2], entry];
            C.line(ctx, path, LINE, 1);
            if (r > 0.3) stream(ctx, path, time, { n: 2, speed: 0.9, off: i * 0.13 });
          }
          C.line(ctx, [[Q.x + Q.w, cy], [D.x, cy]], LINE, 1);
          if (r > 0.3) stream(ctx, [[Q.x + Q.w, cy], [D.x, cy]], time, { n: 2, speed: 1 });
          for (let k = 0; k < Math.ceil(wait / 4); k++) dot(ctx, [Q.x - 8 - (k % 2) * 7, Q.y - 6 - Math.floor(k / 2) * 7], ORANGE[1], 2.8);
          if (wait) tag(ctx, `커널 대기 ${wait}`, Q.x + Q.w / 2, Q.y - 14, ORANGE, { size: 9 });
        } else {
          const cols = small ? 8 : 16, qx = mx0 + (small ? 10 : 24), qw = mx1 - qx;
          C.text(ctx, '코어마다 큐 (큐마다 65,535칸 중 앞부분)', qx, top - 10, { size: 9, base: 'middle' });
          for (let i = 0; i < 4; i++) {
            const y = ry(i), n = Math.min(cols, Math.round((want / 4) * cols / 16));
            C.line(ctx, [[cw, y + rh / 2], [qx, y + rh / 2]], LINE, 1);
            C.box(ctx, qx, y, qw, rh, { fill: U.plot, r: 6 });
            slots(qx + 6, y + 10, qw - 12, cols, 1, n);
            C.line(ctx, [[qx + qw, y + rh / 2], [D.x, D.y + D.h / 2]], LINE, 1);
            if (r > 0.3) {
              stream(ctx, [[cw, y + rh / 2], [qx, y + rh / 2]], time, { n: 2, speed: 0.9, off: i * 0.13 });
              stream(ctx, [[qx + qw, y + rh / 2], [D.x, D.y + D.h / 2]], time, { n: 2, speed: 0.9, off: i * 0.21 });
            }
          }
        }
        if (r >= 2.8) C.stamp(ctx, w / 2, h - 20, m ? '큐 4개에 16개씩, 대기 0' : '32칸이 다 차서 32개 대기', m ? 'info' : 'warn', (r - 2.8) / 0.4);
        say(notes[m]);
      },
    });
  });

  // Three ways a disk reaches the server: DAS cable, SAN/iSCSI over a network, a VM volume behind QoS.
  each('attach', (root) => {
    const SEC = 5.5, HOLD = 1.8, S = hwa.loopScenes(SEC, HOLD, 3);
    const notes = [
      'DAS: 디스크 선반을 SAS 케이블로 서버 한 대에 바로 붙인다. 서버는 선반의 디스크를 /dev/sda부터 하나씩 본다.',
      'iSCSI: 디스크 명령을 TCP에 담아 이더넷으로 보낸다. 저장 장치가 잘라 준 LUN 하나가 서버에 /dev/sdb로 보인다.',
      'VM 볼륨: 여러 VM이 같은 저장 장치를 나눠 써서 볼륨마다 IOPS 상한이 걸린다. 상한을 넘은 쓰기는 대기한다.',
    ];
    const PILL = ['DAS', 'SAN, iSCSI', 'VM 볼륨'];
    hwa.scene(root, {
      height: 252, still: S.at(2) + SEC, scenes: S, notes,
      frame: (ctx, w, h, time, say) => {
        const { i, t } = hwa.loop(time, SEC, HOLD, 3), small = w < 480;
        const sw = small ? 96 : 140, stw = small ? 106 : 160, top = 40, bh = 160, cy = top + 104;
        const L = { x: 0, y: top, w: sw, h: bh }, R = { x: w - stw, y: top, w: stw, h: bh };
        C.pill(ctx, 0, 0, PILL[i]);
        const disks = (x, y, ww, n, cols) => {
          const g = 4, dwid = (ww - (cols - 1) * g) / cols;
          for (let k = 0; k < n; k++) C.box(ctx, x + (k % cols) * (dwid + g), y + Math.floor(k / cols) * 22, dwid, 18, { r: 3 });
        };
        if (i === 0) {
          C.text(ctx, '왕복에 더해지는 시간 거의 없음', w, 11, { size: 10, align: 'right', base: 'middle' });
          C.group(ctx, L.x, L.y, L.w, L.h, '서버');
          const K = { x: 10, y: top + 28, w: sw - 20, h: 36 }, H = { x: 10, y: cy - 18, w: sw - 20, h: 36 };
          unit(ctx, K, '커널', '/dev/sda~sdf', { size: 10, subSize: 9 });
          unit(ctx, H, 'SAS HBA', null, { size: 10 });
          C.group(ctx, R.x, R.y, R.w, R.h, '디스크 선반');
          disks(R.x + 10, top + 30, stw - 20, 12, small ? 3 : 4);
          const path = [[K.x + K.w / 2, K.y + K.h], [H.x + H.w / 2, H.y], [H.x + H.w, cy], [R.x, cy], [R.x + 26, top + 112]];
          C.line(ctx, [[H.x + H.w, cy], [R.x, cy]], U.strong, 2);
          C.text(ctx, 'SAS 케이블', (sw + R.x) / 2, cy - 10, { size: 10, weight: 600, align: 'center', base: 'middle' });
          stream(ctx, path, time, { n: 2, speed: 0.5 });
        } else if (i === 1) {
          C.text(ctx, '왕복마다 네트워크 약 0.1ms', w, 11, { size: 10, align: 'right', base: 'middle' });
          C.group(ctx, L.x, L.y, L.w, L.h, '서버');
          const K = { x: 10, y: top + 28, w: sw - 20, h: 36 }, H = { x: 10, y: cy - 18, w: sw - 20, h: 36 };
          unit(ctx, K, '커널', '/dev/sdb', { size: 10, subSize: 9 });
          unit(ctx, H, small ? 'NIC' : 'NIC (이니시에이터)', null, { size: 10 });
          const swx = (sw + R.x) / 2, SW = { x: swx - 30, y: cy - 16, w: 60, h: 32 };
          C.line(ctx, [[H.x + H.w, cy], [R.x, cy]], LINE, 1.5);
          unit(ctx, SW, '스위치', null, { size: 10 });
          C.group(ctx, R.x, R.y, R.w, R.h, small ? '저장 장치' : '저장 장치 (타깃)');
          unit(ctx, { x: R.x + 10, y: top + 28, w: (stw - 26) / 2, h: 30 }, 'LUN 0', null, { size: 10, lit: true });
          unit(ctx, { x: R.x + 16 + (stw - 26) / 2, y: top + 28, w: (stw - 26) / 2, h: 30 }, 'LUN 1', null, { size: 10 });
          disks(R.x + 10, top + 70, stw - 20, 6, 3);
          const path = [[K.x + K.w / 2, K.y + K.h], [H.x + H.w / 2, H.y], [H.x + H.w, cy], [R.x, cy], [R.x + 30, top + 58]];
          const k = (time * 0.45) % 1, p = at(path, k);
          if (k > 0.3 && k < 0.85) tag(ctx, small ? 'SCSI+TCP' : 'SCSI 명령 + TCP 3260', p[0], cy - 32, BLUE, { size: 9 });
          dot(ctx, p, U.blue, 3);
        } else {
          const iops = Math.round(1500 + 3000 * lin(t, 1.0, 3.0)), over = iops > 3000;
          C.text(ctx, `VM A 볼륨 ${num(Math.min(iops, 3000))} / 상한 3,000 IOPS`, w, 11, { size: small ? 9 : 10, weight: 700, color: over ? ORANGE[1] : U.text, align: 'right', base: 'middle' });
          C.group(ctx, L.x, L.y, L.w, L.h, '호스트');
          const vm = (k) => ({ x: 10, y: top + 26 + k * 42, w: sw - 20, h: 32 });
          ['VM A', 'VM B', 'VM C'].forEach((s, k) => unit(ctx, vm(k), s, null, { size: 10, lit: k === 0, col: k ? ['#fff', U.muted, U.grid] : WHITE }));
          C.group(ctx, R.x, R.y, R.w, R.h, '공유 저장 장치');
          const G = { x: R.x + 10, y: top + 28, w: stw - 20, h: 30 };
          unit(ctx, G, 'QoS', small ? '볼륨별 상한' : '볼륨마다 IOPS 상한', { size: 10, subSize: 9, col: over ? ORANGE : WHITE });
          disks(R.x + 10, top + 74, stw - 20, 6, 3);
          const nx = (sw + R.x) / 2;
          for (let k = 0; k < 3; k++) {
            const b = vm(k), path = [[b.x + b.w, b.y + b.h / 2], [nx, b.y + b.h / 2], [nx, top + 43], [G.x, G.y + 15]];
            C.line(ctx, path, LINE, 1);
            stream(ctx, path, time, { n: k ? 1 : over ? 4 : 2, speed: 0.6, off: k * 0.3, color: k ? U.now : U.blue });
          }
          if (over) for (let k = 0; k < Math.min(6, Math.round((iops - 3000) / 250)); k++) dot(ctx, [G.x - 8 - k * 7, G.y + 4], ORANGE[1], 2.8);
          C.stamp(ctx, w / 2, h - 22, 'VM A 쓰기, 상한에서 대기', 'warn', (t - 3.4) / 0.4);
        }
        say(notes[i]);
      },
    });
  });


  // The same two files on four disks as JBOD, RAID 0 and RAID 10, then disk 2 fails.
  each('raid', (root) => {
    const T = 5.6, FAIL = 3.4, NB = 8;
    const MODES = ['JBOD', 'RAID 0', 'RAID 10'];
    const notes = [
      'JBOD: 파일 A는 디스크 1, 파일 B는 디스크 2에 통째로 있다. 디스크 2가 죽으면 파일 B만 잃는다.',
      'RAID 0: 두 파일을 네 장에 번갈아 썼다. 디스크 2가 죽으면 두 파일 모두 구멍이 나 볼륨 전체를 잃는다.',
      'RAID 10: 디스크 1과 2, 3과 4가 같은 내용을 담은 짝이다. 디스크 2가 죽어도 짝인 디스크 1에서 그대로 읽는다.',
    ];
    const CAP = ['64TB, 볼륨 4개', '64TB, 볼륨 1개', '32TB, 볼륨 1개'];
    // Block k (A1..A4, B1..B4) -> list of [disk, slot].
    const place = (m, k) => {
      if (m === 0) return [[Math.floor(k / 4), k % 4]];
      if (m === 1) return [[k % 4, Math.floor(k / 4)]];
      const p = k % 2, s = Math.floor(k / 2);
      return [[2 * p, s], [2 * p + 1, s]];
    };
    const LOST = [[false, true], [true, true], [false, false]];
    hwa.scene(root, {
      height: 300, still: T + 0.3, notes, demo: { modes: MODES, sec: T + 0.4, hold: 2.5 },
      frame: (ctx, w, h, time, say, ui) => {
        const m = ui.mode, r = time - ui.runAt, small = w < 480, failed = r >= FAIL;
        C.pill(ctx, 0, 0, MODES[m]);
        C.text(ctx, `쓸 수 있는 용량 ${CAP[m]}`, w, 11, { size: small ? 9 : 10, weight: 700, color: U.text, align: 'right', base: 'middle' });
        const fw = small ? 70 : 104, gap = small ? 16 : 34, dx0 = fw + gap, g = small ? 6 : 12, dwid = (w - dx0 - 3 * g) / 4;
        const dtop = 92, sh = 22, sg = 5, dh = 26 + 4 * (sh + sg);
        const disk = (d) => ({ x: dx0 + d * (dwid + g), y: dtop, w: dwid, h: dh });
        const slot = (d, s) => ({ x: disk(d).x + 5, y: dtop + 24 + s * (sh + sg), w: dwid - 10, h: sh });
        // Files on the left, each a 2 by 2 grid of blocks.
        const file = (f) => ({ x: 0, y: 70 + f * 92, w: fw, h: 80 });
        const blockIn = (k) => {
          const F = file(Math.floor(k / 4)), j = k % 4, bw = (fw - 24) / 2;
          return { x: F.x + 8 + (j % 2) * (bw + 8), y: F.y + 26 + Math.floor(j / 2) * 24, w: bw, h: 20 };
        };
        [0, 1].forEach((f) => {
          const F = file(f), lost = failed && r >= FAIL + 0.6 && LOST[m][f];
          if (lost) hatchBox(ctx, F); else C.box(ctx, F.x, F.y, F.w, F.h, { fill: U.plot, r: 7 });
          C.text(ctx, `파일 ${'AB'[f]}`, F.x + 8, F.y + 13, { size: 10, weight: 700, color: lost ? RED[1] : U.text, base: 'middle' });
          if (lost && !small) C.text(ctx, '잃음', F.x + F.w - 8, F.y + 13, { size: 10, weight: 700, color: RED[1], align: 'right', base: 'middle' });
        });
        const name = (k) => `${'AB'[Math.floor(k / 4)]}${(k % 4) + 1}`;
        for (let k = 0; k < NB; k++) { const b = blockIn(k); tag(ctx, name(k), b.x + b.w / 2, b.y + b.h / 2, k < 4 ? BLUE : PURPLE, { w: b.w, size: 9, h: b.h }); }
        // Brackets that show how the OS sees the disks.
        const bracket = (x0, x1, y, s) => {
          C.line(ctx, [[x0, y + 6], [x0, y], [x1, y], [x1, y + 6]], U.now, 1);
          C.text(ctx, s, (x0 + x1) / 2, y - 8, { size: small ? 9 : 10, weight: 600, align: 'center', base: 'middle' });
        };
        if (m === 0) for (let d = 0; d < 4; d++) C.text(ctx, small ? `sd${'abcd'[d]}` : `/dev/sd${'abcd'[d]}`, disk(d).x + dwid / 2, 76, { size: small ? 9 : 10, weight: 600, align: 'center', base: 'middle' });
        else if (m === 1) bracket(disk(0).x, disk(3).x + dwid, 78, '/dev/md0 (RAID 0)');
        else {
          bracket(disk(0).x, disk(3).x + dwid, 50, '/dev/md0 (RAID 10)');
          bracket(disk(0).x, disk(1).x + dwid, 80, '미러');
          bracket(disk(2).x, disk(3).x + dwid, 80, '미러');
        }
        for (let d = 0; d < 4; d++) {
          const D = disk(d), dead = failed && d === 1;
          if (dead) hatchBox(ctx, D); else C.box(ctx, D.x, D.y, D.w, D.h, { r: 7 });
          C.text(ctx, dead ? '고장' : `디스크 ${d + 1}`, D.x + dwid / 2, D.y + 12, { size: small ? 9 : 10, weight: 600, color: dead ? RED[1] : U.text, align: 'center', base: 'middle' });
          for (let s = 0; s < 4; s++) { const b = slot(d, s); if (!dead) C.box(ctx, b.x, b.y, b.w, b.h, { fill: '#fff', stroke: '#e9ecef', dash: [2, 2], r: 3 }); }
        }
        // Blocks fly from the file to every disk slot that holds them.
        for (let k = 0; k < NB; k++) {
          const t0 = 0.3 + k * 0.28, p = ease(r, t0, t0 + 0.6), src = blockIn(k);
          if (p <= 0) continue;
          place(m, k).forEach(([d, s]) => {
            if (failed && d === 1) return;
            const b = slot(d, s), [x, y] = mix([src.x + src.w / 2, src.y + src.h / 2], [b.x + b.w / 2, b.y + b.h / 2], p);
            tag(ctx, name(k), x, y, k < 4 ? BLUE : PURPLE, { w: b.w, size: 9, h: b.h });
          });
        }
        if (failed) C.event(ctx, disk(1).x + dwid / 2, dtop - 4, dtop, '', RED[1]);
        const verdict = [['파일 B만 잃음', 'warn'], ['볼륨 전체를 잃음', 'bad'], ['짝에서 그대로 읽음', 'info']][m];
        C.stamp(ctx, w / 2, h - 18, verdict[0], verdict[1], (r - FAIL - 0.8) / 0.4);
        say(notes[m]);
      },
    });
  });

  // Two VM volumes capped at 3,000 IOPS joined by LVM; 5,000 writes per second land as linear or striped.
  each('lvm', (root) => {
    const T = 5.5, CAPV = 3000, LOAD = 5000;
    const MODES = ['linear', 'striped'];
    const notes = [
      'linear: LV 앞쪽 절반이 vdb라 끝자리에 이어 쓰는 로그가 전부 vdb로 간다. 상한 3,000에서 막히고 2,000이 대기한다.',
      'striped: LV의 칸이 vdb와 vdc에 번갈아 놓여 쓰기가 반씩 나뉜다. 두 볼륨이 2,500씩 받아 5,000을 다 처리한다.',
    ];
    hwa.scene(root, {
      height: 300, still: T + 0.3, notes, demo: { modes: MODES, sec: T + 0.5, hold: 2.5 },
      frame: (ctx, w, h, time, say, ui) => {
        const m = ui.mode, r = time - ui.runAt, small = w < 480;
        const load = Math.round(LOAD * lin(r, 0.4, 2.6));
        const pv = m ? [load / 2, load / 2] : [Math.min(CAPV, load), 0], wait = load - pv[0] - pv[1];
        C.pill(ctx, 0, 0, `LV data/log (${MODES[m]})`);
        C.text(ctx, `처리 ${num(pv[0] + pv[1])} IOPS`, w, 11, { size: 11, weight: 700, color: U.text, align: 'right', base: 'middle' });
        if (wait > 0) C.text(ctx, `대기 ${num(wait)}`, w, 27, { size: 10, weight: 700, color: ORANGE[1], align: 'right', base: 'middle' });
        const aw = small ? 48 : 70, pw = small ? 96 : 150, gap = small ? 12 : 30;
        const lx = aw + gap, lw = w - aw - pw - 2 * gap, px = w - pw;
        const A = { x: 0, y: 112, w: aw, h: 50 };
        unit(ctx, A, '앱', small ? '로그' : '로그 쓰기', { size: 11 });
        // LV: 16 extents in two rows; colour says which PV holds each one.
        const LVB = { x: lx, y: 48, w: lw, h: 178 };
        C.group(ctx, LVB.x, LVB.y, LVB.w, LVB.h, small ? 'LV 2TB' : 'LV 2TB (칸 16개로 줄임)');
        const cols = 4, cg = 4, cw = (lw - 20 - (cols - 1) * cg) / cols, ch = 22;
        const cell = (k) => ({ x: lx + 10 + (k % cols) * (cw + cg), y: 74 + Math.floor(k / cols) * (ch + 15), w: cw, h: ch });
        const owner = (k) => (m ? k % 2 : k < 8 ? 0 : 1);
        const USED = 6;
        for (let k = 0; k < 16; k++) {
          const b = cell(k), o = owner(k), col = o ? PURPLE : BLUE;
          C.box(ctx, b.x, b.y, b.w, b.h, { fill: k < USED ? col[0] : '#fff', stroke: col[2], r: 4 });
          C.text(ctx, o ? 'vdc' : 'vdb', b.x + b.w / 2, b.y + b.h / 2, { size: 9, color: o ? PURPLE[1] : BLUE[1], align: 'center', base: 'middle' });
        }
        // Writes land at the end of the log: extents 4 and 5.
        const tip = [cell(4), cell(5)];
        lit2(ctx, { x: tip[0].x - 2, y: tip[0].y - 2, w: tip[1].x + tip[1].w - tip[0].x + 4, h: ch + 4 });
        C.text(ctx, '지금 쓰는 자리', tip[0].x, tip[0].y + ch + 9, { size: 9, color: U.accent, base: 'middle' });
        const ay = A.y + A.h / 2;
        C.line(ctx, [[aw, ay], [lx, ay]], LINE, 1);
        if (load) stream(ctx, [[aw, ay], [lx, ay]], time, { n: 3, speed: 1 });
        // Two PVs, each with an IOPS gauge against its cap.
        const P = [{ x: px, y: 48, w: pw, h: 76 }, { x: px, y: 150, w: pw, h: 76 }];
        P.forEach((b, j) => {
          const full = pv[j] >= CAPV;
          C.box(ctx, b.x, b.y, b.w, b.h, { r: 7 });
          C.text(ctx, j ? 'vdc 1TB' : 'vdb 1TB', b.x + 10, b.y + 15, { size: 11, weight: 600, color: j ? PURPLE[1] : BLUE[1], base: 'middle' });
          C.text(ctx, `${num(pv[j])} / ${num(CAPV)}`, b.x + 10, b.y + 36, { size: 10, weight: full ? 700 : 400, color: full ? ORANGE[1] : U.muted, base: 'middle' });
          gauge(ctx, b.x + 10, b.y + 50, b.w - 20, pv[j] / CAPV, full);
          C.line(ctx, [[lx + lw, b.y + b.h / 2], [b.x, b.y + b.h / 2]], LINE, 1);
          if (pv[j] > 0) stream(ctx, [[lx + lw, b.y + b.h / 2], [b.x, b.y + b.h / 2]], time, { n: 2, speed: 0.9, off: j * 0.5, color: j ? U.purple : U.blue });
        });
        if (wait > 0) for (let k = 0; k < Math.min(6, Math.round(wait / 330)); k++) dot(ctx, [px - 6 - (k % 2) * 6, P[0].y + P[0].h / 2 + 8 + Math.floor(k / 2) * 6], ORANGE[1], 2.6);
        if (r >= T) C.stamp(ctx, w / 2, h - 18, m ? '두 볼륨에 나눠 5,000 처리' : 'vdb 상한 3,000에서 막힘', m ? 'info' : 'warn', (r - T) / 0.4);
        say(notes[m]);
      },
    });
  });

  // Node A goes down. hostPath: the pod lands on node B's empty directory. local PV: the pod waits for node A.
  const nodeMove = (root, m) => {
    const T = 6.5, DOWN = 1.2, MOVE = 2.4, BACK = 4.2, LEN = T + 3;
    const say0 = [
      'hostPath: 노드 A가 꺼지자 파드가 노드 B로 옮겨 가고 B의 /mnt/data는 비어 있다.',
      'local PV: 파드는 노드 A에만 놓일 수 있어 Pending으로 기다리고 A가 돌아오면 같은 데이터로 뜬다.',
    ][m];
    hwa.scene(root, {
      height: 262, still: T + 0.3,
      frame: (ctx, w, h, time, say) => {
        const r = time % LEN, small = w < 480;
        const aDown = r >= DOWN && !(m === 1 && r >= BACK);
        C.pill(ctx, 0, 0, m ? 'local PV' : 'hostPath');
        const sw = small ? 70 : 104, gap = small ? 10 : 24, nw = (w - sw - 2 * gap) / 2;
        const S = { x: 0, y: 40, w: sw, h: 170 };
        const N = [{ x: sw + gap, y: 40, w: nw, h: 170 }, { x: sw + 2 * gap + nw, y: 40, w: nw, h: 170 }];
        C.group(ctx, S.x, S.y, S.w, S.h, '스케줄러');
        C.text(ctx, '대기', S.x + S.w / 2, S.y + 50, { size: 9, align: 'center', base: 'middle' });
        if (m === 1) C.wrap(ctx, 'PV: 노드 A 전용', S.x + S.w / 2, S.y + 128, S.w - 12, { size: 9, weight: 600, color: BLUE[1] });
        N.forEach((b, i) => {
          const dead = i === 0 && aDown;
          if (dead) hatchBox(ctx, b, 10); else C.group(ctx, b.x, b.y, b.w, b.h);
          C.text(ctx, i ? '노드 B' : (dead ? '노드 A 꺼짐' : '노드 A'), b.x + 10, b.y + 16, { weight: 600, color: dead ? RED[1] : U.muted });
          const D = { x: b.x + 10, y: b.y + 96, w: b.w - 20, h: 62 };
          C.box(ctx, D.x, D.y, D.w, D.h, { r: 6 });
          C.text(ctx, m && i === 0 ? '로컬 디스크' : '/mnt/data', D.x + 8, D.y + 13, { size: 9, weight: 600, base: 'middle' });
          if (i === 0) ['a.log', 'b.log'].forEach((s, j) => tag(ctx, s, D.x + D.w / 2, D.y + 32 + j * 18, WHITE, { size: 9, w: D.w - 20, h: 15 }));
          else C.text(ctx, '비어 있음', D.x + D.w / 2, D.y + 38, { size: 9, align: 'center', base: 'middle' });
        });
        const onA = [N[0].x + nw / 2, N[0].y + 56], onB = [N[1].x + nw / 2, N[1].y + 56], wait = [S.x + S.w / 2, S.y + 74];
        let p = onA, col = BLUE, sub = null;
        if (m === 0) {
          if (r >= MOVE) { p = mix(wait, onB, ease(r, MOVE, MOVE + 0.6)); if (r >= MOVE + 0.6) { col = RED; sub = '빈 디렉터리'; } }
          else if (r >= DOWN) { p = mix(onA, wait, ease(r, DOWN, DOWN + 0.5)); col = ORANGE; }
        } else if (r >= BACK) { p = mix(wait, onA, ease(r, BACK, BACK + 0.6)); if (r >= BACK + 0.6) sub = 'a.log, b.log'; }
        else if (r >= DOWN) { p = mix(onA, wait, ease(r, DOWN, DOWN + 0.5)); col = ORANGE; if (r >= DOWN + 0.5) sub = 'Pending'; }
        tag(ctx, '파드', p[0], p[1], col, { size: 10, w: small ? 54 : 70 });
        if (sub) C.text(ctx, sub, p[0], p[1] + 18, { size: 9, weight: 700, color: col[1], align: 'center', base: 'middle' });
        if (r >= T) C.stamp(ctx, w / 2, h - 20, m ? 'A가 돌아오면 같은 데이터' : 'B에서 빈 디렉터리로 뜸', m ? 'info' : 'bad', (r - T) / 0.4);
        say(say0);
      },
    });
  };
  each('hostpath', (root) => nodeMove(root, 0));
  each('localpv', (root) => nodeMove(root, 1));

  // emptyDir: two containers share it, it survives a container restart, it goes away with the pod.
  each('emptydir', (root) => {
    const SEC = 5, HOLD = 1.6, S = hwa.loopScenes(SEC, HOLD, 3);
    const notes = [
      '앱 컨테이너가 /cache에 쓴 파일을 같은 파드의 사이드카가 읽는다. 실제 파일은 노드 디스크에 있다.',
      '앱 컨테이너가 죽었다 다시 떠도 emptyDir의 파일은 그대로 남는다.',
      '파드를 지우면 emptyDir도 함께 지워진다. 노드 디스크 공간도 비워진다.',
    ];
    const PILL = ['파드 안에서 나눠 쓰기', '컨테이너 재시작', '파드 삭제'];
    hwa.scene(root, {
      height: 250, still: S.at(2) + SEC, scenes: S, notes,
      frame: (ctx, w, h, time, say) => {
        const { i, t } = hwa.loop(time, SEC, HOLD, 3), small = w < 480;
        C.pill(ctx, 0, 0, PILL[i]);
        C.group(ctx, 0, 30, w, 180, '노드');
        const pw = Math.round(w * (small ? 0.64 : 0.6)), P = { x: 10, y: 52, w: pw - 10, h: 148 };
        const gone = i === 2 && t >= 1.2, restarting = i === 1 && t >= 1.0 && t < 2.4;
        if (gone) hatchBox(ctx, P, 9); else C.box(ctx, P.x, P.y, P.w, P.h, { r: 9 });
        C.text(ctx, gone ? '파드 삭제' : '파드', P.x + 10, P.y + 14, { size: 10, weight: 600, color: gone ? RED[1] : U.muted, base: 'middle' });
        const cw = (P.w - 30) / 2, A = { x: P.x + 10, y: P.y + 30, w: cw, h: 40 }, B = { x: P.x + 10, y: P.y + 96, w: cw, h: 40 };
        const E = { x: P.x + P.w - cw - 10, y: P.y + 30, w: cw, h: 106 };
        if (!gone) {
          if (restarting) { hatchBox(ctx, A); C.text(ctx, '재시작 중', A.x + A.w / 2, A.y + A.h / 2, { size: 10, weight: 700, color: RED[1], align: 'center', base: 'middle' }); }
          else unit(ctx, A, '앱', '/cache에 쓰기', { size: 10, subSize: 9 });
          unit(ctx, B, '사이드카', '/cache 읽기', { size: 10, subSize: 9 });
          C.box(ctx, E.x, E.y, E.w, E.h, { fill: U.plot, r: 7 });
          C.text(ctx, 'emptyDir', E.x + 8, E.y + 14, { size: 10, weight: 700, color: U.text, base: 'middle' });
          const n = i === 0 ? Math.min(3, Math.floor(t / 1.1)) : 3;
          for (let k = 0; k < n; k++) tag(ctx, `${k + 1}.tmp`, E.x + E.w / 2, E.y + 38 + k * 22, WHITE, { size: 9, w: E.w - 16, h: 17 });
          if (!restarting) {
            stream(ctx, [[A.x + A.w, A.y + A.h / 2], [E.x, A.y + A.h / 2]], time, { n: 2, speed: 0.8 });
            stream(ctx, [[E.x, B.y + B.h / 2], [B.x + B.w, B.y + B.h / 2]], time, { n: 2, speed: 0.8, color: U.purple });
          }
        }
        const D = { x: P.x + P.w + 12, y: P.y, w: w - P.x - P.w - 22, h: P.h };
        C.box(ctx, D.x, D.y, D.w, D.h, { r: 9 });
        C.wrap(ctx, small ? '노드 디스크' : '노드 디스크 /var/lib/kubelet', D.x + D.w / 2, D.y + 16, D.w - 10, { size: 9, weight: 600, color: U.muted });
        if (!gone) {
          C.box(ctx, D.x + 8, D.y + 56, D.w - 16, 40, { fill: BLUE[0], stroke: BLUE[2], r: 6 });
          C.text(ctx, '실제 파일', D.x + D.w / 2, D.y + 76, { size: 9, weight: 600, color: BLUE[1], align: 'center', base: 'middle' });
          C.dashed(ctx, E.x + E.w, E.y + 60, D.x + 8, D.y + 76, BLUE[2]);
        } else C.text(ctx, '비워짐', D.x + D.w / 2, D.y + 76, { size: 9, align: 'center', base: 'middle' });
        const verdict = [['파드 안 컨테이너끼리 공유', 'info'], ['파일은 그대로', 'info'], ['파드와 함께 사라짐', 'warn']][i];
        C.stamp(ctx, w / 2, h - 18, verdict[0], verdict[1], (t - 3.4) / 0.4);
        say(notes[i]);
      },
    });
  });

  // NFS: pods on two nodes write into one export; the server stops and every pod's file I/O waits.
  each('nfs', (root) => {
    const SEC = 5.5, HOLD = 1.6, S = hwa.loopScenes(SEC, HOLD, 2), STOP = 1.2;
    const notes = [
      '두 노드의 파드가 같은 NFS 디렉터리를 마운트해 함께 쓴다. 파일은 NFS 서버 한 대의 디스크에 모인다.',
      'NFS 서버가 멈추면 hard 마운트는 답이 올 때까지 다시 시도해 두 파드의 파일 I/O가 모두 대기한다.',
    ];
    hwa.scene(root, {
      height: 262, still: S.at(1) + SEC, scenes: S, notes,
      frame: (ctx, w, h, time, say) => {
        const { i, t } = hwa.loop(time, SEC, HOLD, 2), small = w < 480, down = i === 1 && t >= STOP;
        C.pill(ctx, 0, 0, i ? 'NFS 서버 멈춤' : '여러 노드가 함께 쓰기');
        const nw = small ? 104 : 150, sw = small ? 120 : 180;
        const N = [{ x: 0, y: 36, w: nw, h: 80 }, { x: 0, y: 132, w: nw, h: 80 }], SV = { x: w - sw, y: 36, w: sw, h: 176 };
        N.forEach((b, k) => {
          C.group(ctx, b.x, b.y, b.w, b.h, `노드 ${k + 1}`);
          const pod = { x: b.x + 10, y: b.y + 28, w: b.w - 20, h: 40 };
          const sub = down ? (k === 1 && t >= 3 ? 'Terminating에 멈춤' : 'I/O 대기') : '/uploads';
          unit(ctx, pod, `파드 ${k + 1}`, sub, { size: 10, subSize: 9, subColor: down ? ORANGE[1] : U.muted });
        });
        if (down) hatchBox(ctx, SV, 10); else C.group(ctx, SV.x, SV.y, SV.w, SV.h);
        C.text(ctx, down ? 'NFS 서버 응답 없음' : 'NFS 서버', SV.x + 10, SV.y + 16, { weight: 600, color: down ? RED[1] : U.muted });
        const X = { x: SV.x + 10, y: SV.y + 32, w: SV.w - 20, h: 126 };
        C.box(ctx, X.x, X.y, X.w, X.h, { r: 6 });
        C.text(ctx, small ? '/export/pvc-1a2b' : '/export/pvc-1a2b (PVC 하나)', X.x + 8, X.y + 14, { size: 9, weight: 600, base: 'middle' });
        const files = i === 0 ? Math.min(4, Math.floor(t / 0.9)) : 4;
        for (let k = 0; k < files; k++) tag(ctx, `${'abcd'[k]}.jpg (노드 ${k % 2 + 1})`, X.x + X.w / 2, X.y + 36 + k * 22, k % 2 ? PURPLE : BLUE, { size: 9, w: X.w - 16, h: 17 });
        const mid = (N[0].x + N[0].w + SV.x) / 2;
        N.forEach((b, k) => {
          const path = [[b.x + b.w, b.y + 48], [mid, b.y + 48], [mid, SV.y + 96], [SV.x, SV.y + 96]];
          C.line(ctx, path, LINE, 1);
          if (!down) stream(ctx, path, time, { n: 2, speed: 0.6, off: k * 0.4, color: k ? U.purple : U.blue });
          else for (let j = 0; j < Math.min(5, Math.floor((t - STOP) * 2)); j++) dot(ctx, [mid - 10 - j * 7, b.y + 48], ORANGE[1], 2.8);
        });
        C.text(ctx, small ? 'TCP 2049' : '네트워크 (TCP 2049)', mid, SV.y + 210, { size: 9, align: 'center', base: 'middle' });
        if (i === 0) C.stamp(ctx, w / 2, h - 18, '두 노드가 같은 파일을 봄', 'info', (t - 3.8) / 0.4);
        else C.stamp(ctx, w / 2, h - 18, '서버 한 대에 모두 멈춤', 'bad', (t - 3.6) / 0.4);
        say(notes[i]);
      },
    });
  });

  // Appending one 200-byte log line: a block write of 4KB vs a 64MB object read and rewritten.
  each('object', (root) => {
    const T = 5;
    const MODES = ['EBS (블록)', 'S3 (오브젝트)'];
    const notes = [
      '블록 스토리지: 파일시스템이 바뀐 4KB 블록 하나만 디스크에 다시 쓴다.',
      '오브젝트 스토리지: 객체 일부만 고치는 명령이 없어 64MB 객체를 받아 한 줄 붙인 뒤 통째로 다시 올린다.',
    ];
    hwa.scene(root, {
      height: 236, still: T + 0.3, notes, demo: { modes: MODES, sec: T + 0.5, hold: 2.5 },
      frame: (ctx, w, h, time, say, ui) => {
        const m = ui.mode, r = time - ui.runAt, small = w < 480;
        const sent = m ? (r < 0.5 ? 0 : r < 2.3 ? 64 * lin(r, 0.5, 2.3) : 64 + 64 * lin(r, 2.8, 4.6)) : 4 * lin(r, 0.6, 2.0);
        C.pill(ctx, 0, 0, MODES[m]);
        C.text(ctx, `오간 양 ${m ? `${Math.round(sent)}MB` : `${Math.round(sent)}KB`}`, w, 11, { size: 11, weight: 700, color: m && sent > 4 ? ORANGE[1] : U.text, align: 'right', base: 'middle' });
        const aw = small ? 74 : 110, A = { x: 0, y: 60, w: aw, h: 64 };
        unit(ctx, A, '앱', '로그 한 줄 200B', { size: 11, subSize: 9 });
        const R = { x: w - (small ? 150 : 220), y: 36, w: small ? 150 : 220, h: 150 };
        C.group(ctx, R.x, R.y, R.w, R.h, m ? '버킷 logs-archive' : 'EBS 볼륨');
        const cy = A.y + A.h / 2, path = [[A.x + A.w, cy], [R.x, cy]];
        C.line(ctx, path, LINE, 1);
        if (m === 0) {
          const cols = 6, cs = (R.w - 20 - (cols - 1) * 4) / cols;
          for (let k = 0; k < 18; k++) {
            const x = R.x + 10 + (k % cols) * (cs + 4), y = R.y + 30 + Math.floor(k / cols) * 30, hit = k === 8 && r >= 2.0;
            C.box(ctx, x, y, cs, 24, { fill: hit ? BLUE[2] : U.cell, stroke: hit ? BLUE[1] : U.grid, r: 3 });
          }
          C.text(ctx, '4KB 블록', R.x + 10, R.y + 134, { size: 9, base: 'middle' });
          const k = lin(r, 0.6, 2.0);
          if (k > 0 && k < 1) tag(ctx, '4KB', ...at(path, k), BLUE, { size: 9 });
        } else {
          const O = { x: R.x + 12, y: R.y + 34, w: R.w - 24, h: 34 };
          unit(ctx, O, small ? 'app/10시.log' : 'app/2026/12/03/10.log', '64MB 객체', { size: 9, subSize: 9, lit: r >= 4.6 && r < 5.2 });
          C.text(ctx, small ? 'GET, PUT만 있음' : '객체 일부만 고치는 API는 없음', R.x + 12, R.y + 92, { size: 9, base: 'middle' });
          const g = lin(r, 0.5, 2.3), p = lin(r, 2.8, 4.6);
          if (g > 0 && g < 1) tag(ctx, 'GET 64MB', ...at([[R.x, cy], [A.x + A.w, cy]], g), ORANGE, { size: 9 });
          if (r >= 2.3 && r < 2.8) C.text(ctx, '한 줄 붙이기', A.x + A.w / 2, A.y + A.h + 14, { size: 9, weight: 600, color: U.accent, align: 'center', base: 'middle' });
          if (p > 0 && p < 1) tag(ctx, 'PUT 64MB', ...at(path, p), ORANGE, { size: 9 });
        }
        if (r >= T) C.stamp(ctx, w / 2, h - 18, m ? '한 줄에 128MB가 오감' : '바뀐 4KB만 씀', m ? 'warn' : 'info', (r - T) / 0.4);
        say(notes[m]);
      },
    });
  });

  // Numbered map: the three paths a PVC takes to become a path inside the pod.
  each('csi', (root) => {
    hwa.scene(root, {
      height: 262, fixed: true,
      frame: (ctx, w, h, time, say) => {
        const small = w < 480, g = small ? 14 : 34, cw = (w - 2 * g) / 3, X = (c) => c * (cw + g);
        const API = { x: X(0), y: 8, w: cw, h: 84 }, CT = { x: X(1), y: 8, w: cw, h: 84 }, CL = { x: X(2), y: 8, w: cw, h: 84 };
        const KB = { x: X(0) + 8, y: 168, w: cw - 16, h: 56 }, CN = { x: X(1) + 8, y: 168, w: cw - 16, h: 56 }, PD = { x: X(2) + 8, y: 168, w: cw - 16, h: 56 };
        C.box(ctx, API.x, API.y, API.w, API.h, { r: 8 });
        C.text(ctx, 'API 서버', API.x + 8, API.y + 15, { size: 10, weight: 600, color: U.text, base: 'middle' });
        tag(ctx, 'PVC', API.x + API.w / 2, API.y + 42, BLUE, { size: 9, w: API.w - 16 });
        tag(ctx, 'PV', API.x + API.w / 2, API.y + 66, BLUE, { size: 9, w: API.w - 16 });
        unit(ctx, CT, 'CSI 컨트롤러', '클러스터에 하나', { size: small ? 10 : 11, subSize: 9 });
        C.box(ctx, CL.x, CL.y, CL.w, CL.h, { r: 8 });
        C.text(ctx, '클라우드 API', CL.x + 8, CL.y + 15, { size: 10, weight: 600, color: U.text, base: 'middle' });
        tag(ctx, 'EBS 100Gi', CL.x + CL.w / 2, CL.y + 52, WHITE, { size: 9, w: CL.w - 16 });
        C.group(ctx, 0, 140, w, 98, '노드');
        unit(ctx, KB, 'kubelet', null, { size: 10 });
        unit(ctx, CN, 'CSI 노드', '/dev/nvme1n1', { size: 10, subSize: 9, subColor: BLUE[1] });
        unit(ctx, PD, '파드', '/data', { size: 10, subSize: 9, subColor: BLUE[1] });
        const right = (A, B) => [[A.x + A.w, A.y + A.h / 2], [B.x, B.y + B.h / 2]];
        const p1a = right(API, CT), p1b = right(CT, CL);
        const p2 = [[CL.x + CL.w / 2, CL.y + CL.h], [CL.x + CL.w / 2, 120], [CN.x + CN.w / 2, 120], [CN.x + CN.w / 2, CN.y]];
        const p3a = right(KB, CN), p3b = right(CN, PD);
        [p1a, p1b, p2, p3a, p3b].forEach((pts) => C.arrow(ctx, pts, 1, U.accent));
        C.badge(ctx, p1b, 1, true, 'up');
        C.badge(ctx, p2, 2, true, 'up', 0.55);
        C.badge(ctx, p3b, 3, true, 'up');
        say('1. 컨트롤러가 PVC를 보고 클라우드에 디스크를 만든다. 2. 디스크를 파드가 배정된 노드에 붙인다. 3. kubelet이 포맷하고 파드 경로에 마운트한다.');
      },
    });
  });

  // A zonal disk created before the pod has a node: Immediate vs WaitForFirstConsumer.
  each('zone', (root) => {
    const T = 5.5;
    const MODES = ['Immediate', 'WaitForFirstConsumer'];
    const notes = [
      'Immediate: PVC가 생기자 디스크를 존 a에 만든다. 자리는 존 b에만 있어 파드가 Pending에 갇힌다.',
      'WaitForFirstConsumer: 파드를 존 b 노드에 먼저 놓고 그 존에 디스크를 만들어 붙인다.',
    ];
    hwa.scene(root, {
      height: 262, still: T + 0.3, notes, demo: { modes: MODES, sec: T + 0.5, hold: 2.5 },
      frame: (ctx, w, h, time, say, ui) => {
        const m = ui.mode, r = time - ui.runAt, small = w < 480;
        C.pill(ctx, 0, 0, MODES[m]);
        const sw = small ? 70 : 104, gap = small ? 10 : 24, zw = (w - sw - 2 * gap) / 2;
        const S = { x: 0, y: 40, w: sw, h: 168 };
        const Z = [0, 1].map((k) => ({ x: sw + gap + k * (zw + gap), y: 40, w: zw, h: 168 }));
        const node = (k) => ({ x: Z[k].x + 10, y: Z[k].y + 28, w: zw - 20, h: 50 }), disk = (k) => ({ x: Z[k].x + 10, y: Z[k].y + 112, w: zw - 20, h: 34 });
        C.group(ctx, S.x, S.y, S.w, S.h, '스케줄러');
        Z.forEach((b, k) => {
          C.group(ctx, b.x, b.y, b.w, b.h, `존 ${'ab'[k]}`);
          unit(ctx, node(k), `노드 ${'ab'[k]}1`, k ? null : '자리 없음', { size: 10, subSize: 9, subColor: ORANGE[1] });
          const d = disk(k);
          C.box(ctx, d.x, d.y, d.w, d.h, { fill: 'transparent', stroke: '#e9ecef', dash: [2, 2], r: 6 });
        });
        const dz = m ? 1 : 0, dA = m ? ease(r, 2.0, 2.6) : ease(r, 0.8, 1.4);
        if (dA > 0) { const d = disk(dz); tag(ctx, 'EBS 100Gi', d.x + d.w / 2, d.y + d.h / 2, m && r >= 3.2 ? BLUE : WHITE, { size: 9, w: d.w - 8, h: d.h - 8, a: dA }); }
        const wait = [S.x + S.w / 2, S.y + 70], onB = [node(1).x + node(1).w / 2, node(1).y + node(1).h + 14];
        if (m === 0) {
          if (r >= 2.0) {
            const k = lin(r, 2.0, 2.8), tip = mix(wait, onB, k);
            C.arrow(ctx, [wait, tip], 1, RED[2], { dash: [3, 3] });
            if (k >= 1) C.text(ctx, '×', onB[0] - 14, onB[1], { size: 14, weight: 700, color: RED[1], align: 'center', base: 'middle' });
          }
          tag(ctx, r >= 2.8 ? 'Pending' : '파드', wait[0], wait[1], r >= 2.8 ? RED : ORANGE, { size: 10, w: sw - 16 });
          if (r >= 3.0) C.wrap(ctx, small ? 'node affinity conflict' : 'volume node affinity conflict', S.x + S.w / 2, S.y + 104, S.w - 10, { size: 9, weight: 600, color: RED[1] });
        } else {
          const p = mix(wait, onB, ease(r, 0.6, 1.4));
          tag(ctx, '파드', p[0], p[1], BLUE, { size: 10, w: small ? 54 : 70 });
          if (r >= 3.2) { const d = disk(1), n = node(1); C.arrow(ctx, [[d.x + d.w / 2, d.y], [n.x + n.w / 2, n.y + n.h + 24]], lin(r, 3.2, 3.6), U.accent); }
        }
        if (r >= T) C.stamp(ctx, w / 2, h - 20, m ? '존 b에 만들어 바로 붙임' : '디스크는 a, 자리는 b: Pending', m ? 'info' : 'bad', (r - T) / 0.4);
        say(notes[m]);
      },
    });
  });

  // Longhorn: an engine fans writes to three replicas; a node dies; a new replica rebuilds over the network.
  each('longhorn', (root) => {
    const SEC = 5.5, HOLD = 1.8, S = hwa.loopScenes(SEC, HOLD, 3), DOWN = 1.4;
    const notes = [
      '쓰기: 노드 1의 엔진이 쓰기를 세 노드의 레플리카에 보내고 셋 모두 답해야 완료로 돌려준다.',
      '노드 2가 꺼지면 레플리카가 둘만 남아 볼륨이 Degraded가 된다. 쓰기는 남은 둘로 계속 간다.',
      '복구: 남은 레플리카에서 노드 4로 데이터를 네트워크 복사해 다시 레플리카 3개가 된다.',
    ];
    const PILL = ['쓰기 복제', '노드 장애', '레플리카 복구'];
    hwa.scene(root, {
      height: 280, still: S.at(2) + SEC, scenes: S, notes,
      frame: (ctx, w, h, time, say) => {
        const { i, t } = hwa.loop(time, SEC, HOLD, 3), small = w < 480;
        const dead = i === 2 || (i === 1 && t >= DOWN), rb = i === 2 ? lin(t, 0.5, 4.2) : 0, healthy = !dead || rb >= 1;
        const live = (healthy && !dead ? 3 : 2) + (rb >= 1 ? 1 : 0);
        C.pill(ctx, 0, 0, PILL[i]);
        C.text(ctx, `레플리카 ${Math.min(3, live)}/3`, w, 11, { size: 11, weight: 700, color: live < 3 ? ORANGE[1] : U.text, align: 'right', base: 'middle' });
        const g = small ? 6 : 14, nw = (w - 3 * g) / 4, N = (k) => ({ x: k * (nw + g), y: 34, w: nw, h: 196 });
        const POD = { x: 6, y: 58, w: nw - 12, h: 28 }, ENG = { x: 6, y: 104, w: nw - 12, h: 34 };
        const REP = (k) => ({ x: N(k).x + 6, y: 166, w: nw - 12, h: 44 });
        for (let k = 0; k < 4; k++) {
          const b = N(k), off = k === 1 && dead;
          if (off) hatchBox(ctx, b, 10); else C.group(ctx, b.x, b.y, b.w, b.h);
          C.text(ctx, off ? '노드 2 꺼짐' : `노드 ${k + 1}`, b.x + 8, b.y + 14, { size: 10, weight: 600, color: off ? RED[1] : U.muted });
          if (off) continue;
          const R = REP(k);
          if (k < 3) unit(ctx, R, `R${k + 1}`, small ? null : '/var/lib/longhorn', { size: 10, subSize: 8 });
          else if (i === 2) {
            C.box(ctx, R.x, R.y, R.w, R.h, { r: 7 });
            if (rb < 1) lit2(ctx, R, ORANGE[1]);
            C.text(ctx, 'R4', R.x + R.w / 2, R.y + 13, { size: 10, weight: 600, color: U.text, align: 'center', base: 'middle' });
            gauge(ctx, R.x + 6, R.y + 26, R.w - 12, rb, false);
          }
        }
        unit(ctx, POD, '파드', null, { size: 10 });
        unit(ctx, ENG, '엔진', live < 3 ? 'Degraded' : null, { size: 10, subSize: 9, subColor: ORANGE[1] });
        const ex = ENG.x + ENG.w / 2;
        stream(ctx, [[POD.x + POD.w / 2, POD.y + POD.h], [ex, ENG.y]], time, { n: 1, speed: 0.9 });
        for (let k = 0; k < 4; k++) {
          if ((k === 1 && dead) || (k === 3 && rb < 1)) continue;
          const R = REP(k), path = [[ex, ENG.y + ENG.h], [ex, 152], [R.x + R.w / 2, 152], [R.x + R.w / 2, R.y]];
          C.line(ctx, path, LINE, 1);
          stream(ctx, path, time, { n: 2, speed: 0.7 });
        }
        if (i === 2 && rb < 1) {
          const a = REP(2), b = REP(3), path = [[a.x + a.w, a.y + a.h / 2], [b.x, b.y + b.h / 2]];
          C.line(ctx, path, ORANGE[2], 1.5);
          stream(ctx, path, time, { n: 2, speed: 1, color: ORANGE[1] });
        }
        const verdict = [['세 노드에 같은 쓰기', 'info'], ['레플리카 2개로 버팀', 'warn'], ['노드 4에 새 레플리카', 'info']][i];
        C.stamp(ctx, w / 2, h - 18, verdict[0], verdict[1], (t - 4.2) / 0.4);
        say(notes[i]);
      },
    });
  });

  // ---- One frame for the whole write path: pod, kernel layers, cable, disk shelf. Overview and alternatives share it.
  const NUMS = '①②③④⑤⑥⑦⑧';
  const midX = (b) => b.x + b.w / 2, midY = (b) => b.y + b.h / 2;
  const topo = (w) => {
    const small = w < 480, cl = small ? 72 : 118, cm = small ? 84 : 140, gc = small ? 28 : 72;
    const mx = 10 + cl + (small ? 20 : 56), row = (k) => 40 + k * 66, card = (x, k, bw) => ({ x, y: row(k), w: bw, h: 44 });
    const N = { x: 0, y: 0, w: mx + cm + 10, h: 236 }, R = { x: mx + cm + 10 + gc, y: 0, w: w - mx - cm - 10 - gc, h: 236 };
    return { small, N, R, row, gx: N.w + gc / 2, P: card(10, 0, cl), K: card(10, 2, cl), FS: card(mx, 0, cm), LV: card(mx, 1, cm), RD: card(mx, 2, cm), Q: card(R.x + 8, 2, R.w - 16) };
  };
  // Shelf cards: four disks in a 2x2 grid above the queue, one tall card, or a column of three.
  const slots = (T, n) => {
    const { R, row } = T, dw = (R.w - 22) / 2;
    if (n === 4) return [0, 1, 2, 3].map((k) => ({ x: R.x + 8 + (k % 2) * (dw + 6), y: row(k >> 1), w: dw, h: 44 }));
    if (n === 1) return [{ x: R.x + 8, y: row(0), w: R.w - 16, h: row(1) + 44 - row(0) }];
    return [...Array(n)].map((_, k) => ({ x: R.x + 8, y: row(k), w: R.w - 16, h: 44 }));
  };
  // Groups go under the paths, cards over them.
  const drawGroups = (ctx, T, shelf = '디스크 선반', node = '노드') => {
    C.group(ctx, T.N.x, T.N.y, T.N.w, T.N.h, node);
    C.group(ctx, T.R.x, T.R.y, T.R.w, T.R.h, shelf);
  };
  const drawTopo = (ctx, T, { names = {}, dim = [], hide = [], disks = ['HDD 1', 'HDD 2', 'HDD 3', 'HDD 4'], lit = [], heads = true } = {}) => {
    const s = T.small, def = {
      P: ['파드', '/data'], K: [s ? 'CSI' : 'CSI 플러그인', s ? '마운트' : '포맷, 마운트'], FS: ['파일시스템', 'ext4, XFS'],
      LV: ['LVM', s ? 'linear' : 'LV, VG, PV'], RD: ['RAID', s ? 'RAID 10' : 'md, RAID 카드'], Q: ['명령 큐', 'SATA, NVMe'],
    };
    if (heads) { C.text(ctx, '사용자 공간', T.P.x, 31, { size: 9, base: 'middle' }); C.text(ctx, '커널', T.FS.x, 31, { size: 9, base: 'middle' }); }
    Object.keys(def).forEach((k) => {
      if (hide.includes(k)) return;
      const [n, sub] = names[k] || def[k], b = T[k];
      if (!dim.includes(k)) return unit(ctx, b, n, sub, { size: 10, subSize: 9, lit: lit.includes(k) });
      C.box(ctx, b.x, b.y, b.w, b.h, { fill: 'transparent', dash: [3, 3], r: 7 });
      C.text(ctx, n, midX(b), midY(b), { size: 10, color: '#adb5bd', align: 'center', base: 'middle' });
    });
    slots(T, disks.length).forEach((b, k) => unit(ctx, b, disks[k], null, { size: 9, lit: lit.includes(k) }));
  };
  const badge = (ctx, [x, y], n) => {
    ctx.beginPath(); ctx.arc(x, y, 8, 0, TAU); ctx.fillStyle = U.blue; ctx.fill();
    C.text(ctx, NUMS[n - 1], x, y + 0.5, { size: 11, weight: 700, color: '#fff', align: 'center', base: 'middle' });
  };

  // Overview: the eight steps of one 4KB write as a numbered map.
  each('overview', (root) => {
    hwa.scene(root, {
      height: 244, fixed: true,
      frame: (ctx, w, h, time, say) => {
        const T = topo(w), { P, K, FS, LV, RD, Q } = T, D = slots(T, 4);
        drawGroups(ctx, T);
        const p1 = [[P.x + P.w, midY(P)], [FS.x, midY(FS)]], p2 = [[midX(K), K.y], [midX(K), P.y + P.h]];
        const down = (a, b) => [[midX(a), a.y + a.h], [midX(a), b.y]];
        [p1, p2, down(FS, LV), down(LV, RD), [[RD.x + RD.w, midY(RD)], [Q.x, midY(Q)]], ...[2, 3].map((k) => [[midX(D[k]), Q.y], [midX(D[k]), D[k].y + D[k].h]])]
          .forEach((p) => C.arrow(ctx, p, 1, U.blue, { width: 1.8 }));
        drawTopo(ctx, T, { lit: [2, 3] });
        C.text(ctx, T.small ? 'SAS' : 'SAS, iSCSI', T.gx, midY(RD) + 12, { size: 9, align: 'center', base: 'middle' });
        const corner = (b) => [b.x + b.w - 2, b.y - 2];
        [[midX({ x: p1[0][0], w: p1[1][0] - p1[0][0] }), midY(P) - 12], [midX(K) + 12, (K.y + P.y + P.h) / 2], corner(FS), corner(LV), corner(RD), [T.gx, midY(RD) - 12], corner(Q), corner(D[3])]
          .forEach((p, i) => badge(ctx, p, i + 1));
        say('파드가 /data에 쓴 4KB가 파일시스템, LVM, RAID를 지나 SAS 케이블로 디스크 선반의 명령 큐에 들어가고 디스크 두 장에 기록된다.');
      },
    });
  });

  // Alternatives replay one write on the overview frame. paths(T) -> [[points, colour, chip label]].
  const altFig = (id, { height = 248, shelf, node, opts, paths, extra, note }) => each(id, (root) => {
    const SEC = 5, HOLD = 2;
    hwa.scene(root, {
      height, still: SEC,
      frame: (ctx, w, h, time, say) => {
        const T = topo(w), k = hwa.smooth(Math.min(1, (time % (SEC + HOLD)) / SEC)), list = paths(T);
        drawGroups(ctx, T, shelf(T), node);
        if (extra) extra(ctx, T);
        list.forEach(([p, c]) => C.line(ctx, p, c[2], 1.5));
        drawTopo(ctx, T, opts(T));
        // The chip stops 20px short of the card so it never covers the card's name.
        const span = (p) => p.slice(1).reduce((a, q, i) => a + Math.hypot(q[0] - p[i][0], q[1] - p[i][1]), 0);
        list.forEach(([p, c, s]) => tag(ctx, s, ...at(p, k * (1 - 20 / span(p))), c, { size: 9 }));
        say(note);
      },
    });
  });
  const pod2 = (T) => ({ x: T.FS.x, y: 256, w: T.FS.w, h: 32 });
  altFig('shared', {
    height: 300, node: '노드 1', shelf: () => 'NFS 서버',
    extra: (ctx, T) => { C.group(ctx, 0, 248, T.N.w, 48, '노드 2', 276); unit(ctx, pod2(T), '파드', null, { size: 10 }); },
    opts: (T) => ({ names: { FS: [T.small ? 'NFS' : 'NFS 클라이언트', null], Q: ['/export', T.small ? null : 'PVC마다 하위 디렉터리'] }, dim: ['LV', 'RD'], lit: ['Q'], heads: false }),
    paths: (T) => {
      const { P, FS, Q, gx } = T, b = pod2(T);
      return [
        [[[P.x + P.w, midY(P)], [FS.x, midY(FS)], [FS.x + FS.w, midY(FS)], [gx, midY(FS)], [gx, midY(Q)], [Q.x, midY(Q)]], BLUE, '4KB'],
        [[[b.x + b.w, midY(b)], [midX(Q), midY(b)], [midX(Q), Q.y + Q.h]], PURPLE, '4KB'],
      ];
    },
    note: '공유 스토리지: 노드 1과 노드 2의 파드가 네트워크 너머 NFS 서버의 같은 디렉터리에 쓴다.',
  });
  altFig('replicated', {
    node: '노드 1', shelf: (T) => (T.small ? '노드 디스크' : '노드마다 디스크'),
    opts: (T) => ({ names: { RD: [T.small ? '엔진' : 'Longhorn 엔진', T.small ? null : 'RAID 자리'] }, hide: ['Q'], disks: ['R1 노드 1', 'R2 노드 2', 'R3 노드 3'], lit: ['RD'], heads: false }),
    paths: (T) => {
      const { P, FS, RD, gx } = T, base = [[P.x + P.w, midY(P)], [FS.x, midY(FS)], [midX(FS), midY(FS)], [midX(FS), midY(RD)], [RD.x + RD.w, midY(RD)], [gx, midY(RD)]];
      return slots(T, 3).map((d) => [[...base, [gx, midY(d)], [d.x, midY(d)]], BLUE, '4KB']);
    },
    note: '분산 스토리지: RAID 자리의 Longhorn 엔진이 쓰기를 서로 다른 노드의 레플리카 3개에 보낸다.',
  });
  altFig('s3', {
    shelf: (T) => (T.small ? '버킷' : '버킷 logs-archive'),
    opts: (T) => ({ names: { P: ['파드', T.small ? 'SDK' : 'SDK로 HTTP'] }, dim: ['K', 'FS', 'LV', 'RD'], hide: ['Q'], disks: [10, 11, 12].map((x) => (T.small ? `T${x}.log.gz` : `app-2026-12-03T${x}.log.gz`)), lit: [2], heads: false }),
    paths: (T) => {
      const { P, gx } = T, d = slots(T, 3)[2];
      return [[[[midX(P), P.y], [midX(P), 26], [gx, 26], [gx, midY(d)], [d.x, midY(d)]], BLUE, 'PUT']];
    },
    note: '오브젝트 스토리지: 앱이 볼륨과 파일시스템을 거치지 않고 HTTP PUT으로 한 시간 묶음 객체를 통째로 올린다.',
  });
  altFig('cloud', {
    shelf: () => '존 a',
    opts: (T) => ({ names: { Q: ['IOPS 상한', T.small ? '3,000부터' : 'gp3 3,000부터'] }, dim: ['RD'], disks: [T.small ? 'EBS gp3' : 'EBS gp3 100Gi'], lit: [0] }),
    paths: (T) => {
      const { P, FS, LV, Q, gx } = T, d = slots(T, 1)[0];
      return [[[[P.x + P.w, midY(P)], [FS.x, midY(FS)], [midX(FS), midY(FS)], [midX(FS), midY(LV)], [LV.x + LV.w, midY(LV)], [gx, midY(LV)], [gx, midY(Q)], [midX(Q), midY(Q)], [midX(Q), d.y + d.h]], BLUE, '4KB']];
    },
    note: '클라우드 볼륨: RAID와 디스크 선반 대신 존 a의 EBS 볼륨을 네트워크로 붙인다. 쓰기는 볼륨의 IOPS 상한을 지난다.',
  });
})();
