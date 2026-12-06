(() => {
  const U = hwa.ui, C = hwa.cv;
  const JSFILL = '#e7f5ff', JSLINE = '#74c0fc';

  // Group: figures drawn for one situation each (a bar with zooms, a dot grid, a queue, gauges, paired rows).
  {
    const TAU = Math.PI * 2;
    const block = (ctx, x, y, w, h, color, label) => {
      if (w <= 0) return;
      ctx.beginPath(); ctx.roundRect(x, y, w, h, Math.min(4, w / 2)); ctx.fillStyle = color; ctx.fill();
      if (label) { ctx.font = U.font(10, 700); if (ctx.measureText(label).width + 8 < w) C.text(ctx, label, x + w / 2, y + h / 2 + 0.5, { size: 10, weight: 700, color: '#fff', align: 'center', base: 'middle' }); }
    };
    const hatchRect = (ctx, x, y, w, h, color) => {
      if (w <= 0) return;
      ctx.fillStyle = C.hatch(ctx, color); ctx.fillRect(x, y, w, h);
      ctx.strokeStyle = color; ctx.lineWidth = 1; ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
    };
    const bracket = (ctx, x0, x1, y, label, color) => {
      if (x1 - x0 < 2) return;
      C.line(ctx, [[x0, y - 4], [x0, y], [x1, y], [x1, y - 4]], color, 1.2);
      if (label) C.text(ctx, label, (x0 + x1) / 2, y + 13, { size: 10, weight: 700, color, align: 'center' });
    };
    // Vertical gauge: how much quota is left this period. Empty turns its outline red.
    const tank = (ctx, x, y, w, h, frac, title, value) => {
      const empty = frac <= 0.001;
      C.text(ctx, title, x + w / 2, y - 8, { size: 10, weight: 700, color: U.strong, align: 'center' });
      C.box(ctx, x, y, w, h, { fill: '#fff', stroke: empty ? U.red : U.grid, r: 6 });
      const fh = (h - 6) * Math.max(0, Math.min(1, frac));
      ctx.beginPath(); ctx.roundRect(x + 3, y + h - 3 - fh, w - 6, fh, 4); ctx.fillStyle = U.blue; ctx.fill();
      C.text(ctx, value, x + w / 2, y + h + 15, { size: 11, weight: 700, color: empty ? U.red : U.text, align: 'center' });
    };
    // Half-circle gauge with the value in the middle.
    const gauge = (ctx, cx, cy, r, frac, value, label, color) => {
      ctx.lineCap = 'round';
      ctx.lineWidth = 10;
      ctx.strokeStyle = U.cell; ctx.beginPath(); ctx.arc(cx, cy, r, Math.PI, TAU); ctx.stroke();
      ctx.strokeStyle = color; ctx.beginPath(); ctx.arc(cx, cy, r, Math.PI, Math.PI + Math.PI * Math.max(0.001, Math.min(1, frac))); ctx.stroke();
      ctx.lineCap = 'butt';
      C.text(ctx, value, cx, cy - 6, { size: 18, weight: 700, color, align: 'center' });
      C.text(ctx, label, cx, cy + 16, { size: 10, weight: 600, color: U.text, align: 'center' });
    };

    // One request on a 100ms bar: two short CPU parts at the ends, magnified below; the long middle is waiting.
    document.querySelectorAll('[data-figure="cpu-os-threads"]').forEach((root) => {
      const SEC = 4, HOLD = 3, PARTS = [[0, 6, 'cpu', '읽기', '요청 읽기 6ms'], [6, 92, 'wait', 'DB 응답 대기 86ms'], [92, 100, 'cpu', '응답', '응답 만들기 8ms']];
      hwa.scene(root, {
        height: 186, still: SEC + HOLD - 0.1,
        frame: (ctx, w, h, time, say) => {
          const run = time % (SEC + HOLD), t = Math.min(1, run / SEC) * 100, z = Math.max(0, (run - SEC) / 0.5);
          const x0 = 0, x1 = w, X = (v) => x0 + (v / 100) * (x1 - x0), by = 26, bh = 30;
          C.pill(ctx, 0, 0, '요청 하나, 100ms');
          C.text(ctx, '스레드', w, 11, { size: 10, align: 'right', base: 'middle' });
          PARTS.forEach(([a, b, kind, label]) => {
            const e = Math.min(b, t);
            if (e <= a) return;
            if (kind === 'cpu') block(ctx, X(a), by, X(e) - X(a), bh, U.blue, label);
            else { C.box(ctx, X(a), by, X(e) - X(a), bh, { fill: U.cell, stroke: U.cell, r: 4 }); if (e >= b) C.text(ctx, label, (X(a) + X(b)) / 2, by + bh / 2 + 0.5, { size: 11, weight: 600, color: U.muted, align: 'center', base: 'middle' }); }
          });
          [0, 50, 100].forEach((v) => C.text(ctx, `${v}ms`, Math.min(w - 14, Math.max(14, X(v))), by + bh + 14, { size: 9, align: 'center' }));
          if (z > 0) {
            ctx.save(); ctx.globalAlpha = Math.min(1, z);
            const zw = Math.min(170, w * 0.42), zy = by + bh + 40, zh = 46;
            [[PARTS[0], 0], [PARTS[2], w - zw]].forEach(([[a, b, , , note], zx]) => {
              ctx.fillStyle = 'rgba(34,139,230,.08)';
              ctx.beginPath(); ctx.moveTo(X(a), by + bh); ctx.lineTo(X(b), by + bh); ctx.lineTo(zx + zw, zy); ctx.lineTo(zx, zy); ctx.closePath(); ctx.fill();
              C.box(ctx, zx, zy, zw, zh, { fill: U.accentSoft, stroke: U.accentLine, r: 6 });
              C.text(ctx, note, zx + zw / 2, zy + 18, { size: 11, weight: 700, color: '#1864ab', align: 'center' });
              C.text(ctx, 'CPU 위에서 계산', zx + zw / 2, zy + 35, { size: 10, align: 'center' });
            });
            C.stamp(ctx, w / 2, w < 480 ? zy + zh + 22 : zy + zh / 2, 'CPU 14ms', 'info');
            ctx.restore();
          }
          say('100ms 걸린 요청에서 스레드가 CPU를 쓴 시간은 처음 6ms와 마지막 8ms뿐이다. 가운데 86ms는 DB 응답을 기다린다.');
        },
      });
    });

    // Threads that exist against logical CPUs: 717 dots, 12 CPU slots, and only one or two on a CPU at any moment.
    document.querySelectorAll('[data-figure="cpu-threads-grid"]').forEach((root) => {
      const N = 717, CPUS = 12, GAP = 9;
      // shortcut: grid columns are fixed at load from the width; a resize keeps the first grid.
      const cols = Math.max(20, Math.floor((root.clientWidth - 40) / GAP)), rows = Math.ceil(N / cols), top = 92;
      const picks = Array.from({ length: 40 }, (_, i) => Math.floor(((Math.sin(i * 12.9898) * 43758.5453) % 1 + 1) % 1 * N));
      hwa.scene(root, {
        height: top + rows * GAP + 34, still: 2.2,
        frame: (ctx, w, h, time, say) => {
          C.pill(ctx, 0, 0, '논리 CPU 12개');
          const sw = Math.min(46, (w - 11 * 4) / CPUS), sx = (i) => i * (sw + 4), sy = 22;
          const cyc = 1.6, i = Math.floor(time / cyc), f = (time % cyc) / cyc;
          const live = [picks[i % picks.length]], slot = i % CPUS;
          if (i % 3 === 0) live.push(picks[(i + 7) % picks.length]);
          for (let c = 0; c < CPUS; c++) C.box(ctx, sx(c), sy, sw, 26, { fill: '#fff', r: 4 });
          const gx = (k) => (k % cols) * GAP + 4, gy = (k) => top + Math.floor(k / cols) * GAP + 4;
          C.text(ctx, `스레드 ${N}개`, 0, top - 12, { size: 11, weight: 700, color: U.strong });
          C.text(ctx, '대부분 네트워크, 디스크, 타이머를 기다린다', w, top - 12, { size: 10, align: 'right' });
          for (let k = 0; k < N; k++) {
            ctx.beginPath(); ctx.arc(gx(k), gy(k), 2.4, 0, TAU);
            ctx.fillStyle = live.includes(k) ? U.blue : '#ced4da'; ctx.fill();
          }
          // A live thread rises to a CPU slot, runs, and drops back to the grid.
          live.forEach((k, j) => {
            const s = (slot + j * 5) % CPUS, up = hwa.smooth(Math.min(1, f / 0.25)), down = hwa.smooth(Math.max(0, (f - 0.7) / 0.25)), m = up - down;
            const x = gx(k) + (sx(s) + sw / 2 - gx(k)) * m, y = gy(k) + (sy + 13 - gy(k)) * m;
            if (m > 0.98) { ctx.beginPath(); ctx.roundRect(sx(s) + 2, sy + 2, sw - 4, 22, 3); ctx.fillStyle = U.accentSoft; ctx.fill(); }
            ctx.beginPath(); ctx.arc(x, y, 4, 0, TAU); ctx.fillStyle = U.blue; ctx.fill();
          });
          C.text(ctx, `CPU 위: ${live.length}개`, w, 11, { size: 11, weight: 700, color: U.blue, align: 'right', base: 'middle' });
          say(`스레드 ${N}개 가운데 지금 CPU에 오른 것은 ${live.length}개다. 논리 CPU는 12개다.`);
        },
      });
    });

    // Run queue on one vCPU: slices end, threads leave to wait for I/O and come back to the tail of the queue.
    document.querySelectorAll('[data-figure="cpu-runqueue"]').forEach((root) => {
      const STATES = [
        { run: 1, q: [2, 3, 4], io: [5], note: '스레드 1이 vCPU에서 돈다. 나머지는 대기열에서 차례를 기다린다.' },
        { run: 2, q: [3, 4, 1], io: [5], ev: 'slice', note: '1이 받은 시간을 다 쓰고 대기열 끝으로 간다. 2가 오른다. 교체에 수 µs가 든다.' },
        { run: 3, q: [4, 1], io: [5, 2], ev: 'io', note: '2가 DB 응답을 기다리러 CPU에서 내려가고 3이 오른다.' },
        { run: 3, q: [4, 1, 5], io: [2], ev: 'wake', note: '5가 기다리던 응답이 와서 대기열 끝에 선다.' },
        { run: 4, q: [1, 5, 3], io: [2], ev: 'slice', note: '3이 받은 시간을 다 쓰고 대기열 끝으로 간다. 4가 오른다.' },
        { run: 4, q: [1, 5, 3, 2], io: [], ev: 'wake', note: '2의 응답도 와서 대기열 끝에 선다.' },
      ];
      const STEP = 2.2, MOVE = 0.6;
      hwa.scene(root, {
        height: 196, still: STEP * 0.9, scenes: hwa.stepScenes(STATES.length, STEP, 0), notes: STATES.map((s) => s.note),
        frame: (ctx, w, h, time, say) => {
          const i = Math.floor(time / STEP) % STATES.length, f = (time % STEP) / STEP, cur = STATES[i], prev = STATES[(i + STATES.length - 1) % STATES.length];
          const cw = Math.min(52, (w - 150) / 5), vx = w - 96, vy = 30, qy = 70, iy = 150;
          const pos = (st, id) => {
            if (st.run === id) return [vx + 48, qy];
            const qi = st.q.indexOf(id);
            if (qi >= 0) return [vx - 30 - (qi + 0.5) * (cw + 6), qy];
            const ii = st.io.indexOf(id);
            return [vx - 30 - (ii + 0.5) * (cw + 6), iy];
          };
          C.text(ctx, '실행 대기열', vx - 30, qy - 26, { size: 10, weight: 700, color: U.text, align: 'right' });
          C.arrow(ctx, [[vx - 26, qy], [vx - 4, qy]], 1, '#ced4da');
          C.box(ctx, vx, vy, 96, 80, { fill: U.plot, r: 8 });
          C.text(ctx, 'vCPU', vx + 48, vy + 14, { size: 10, weight: 700, color: U.text, align: 'center' });
          C.group(ctx, 0, iy - 26, vx - 20, 52, '대기: 네트워크, 디스크 응답', iy - 30);
          // Slice timer: a ring around the running thread fills while it runs.
          const runK = cur.run, ring = Math.min(1, f / 0.9);
          ctx.lineWidth = 3; ctx.strokeStyle = U.cell; ctx.beginPath(); ctx.arc(vx + 48, qy, 24, 0, TAU); ctx.stroke();
          ctx.strokeStyle = U.accentLine; ctx.beginPath(); ctx.arc(vx + 48, qy, 24, -Math.PI / 2, -Math.PI / 2 + TAU * ring); ctx.stroke();
          if (cur.ev === 'slice' && f < 0.25) { ctx.strokeStyle = U.red; ctx.lineWidth = 2; ctx.strokeRect(vx + 0.5, vy + 0.5, 95, 79); C.text(ctx, '교체', vx + 48, vy + 76, { size: 10, weight: 700, color: U.red, align: 'center' }); }
          const m = hwa.smooth(Math.min(1, (f * STEP) / MOVE));
          [1, 2, 3, 4, 5].forEach((id) => {
            const [ax, ay] = pos(prev, id), [bx, by] = pos(cur, id), x = ax + (bx - ax) * m, y = ay + (by - ay) * m, on = id === runK && m > 0.9;
            ctx.beginPath(); ctx.roundRect(x - cw / 2, y - 13, cw, 26, 6); ctx.fillStyle = on ? U.blue : '#fff'; ctx.fill();
            ctx.strokeStyle = on ? U.blue : U.grid; ctx.lineWidth = 1; ctx.stroke();
            C.text(ctx, `${id}`, x, y + 0.5, { size: 12, weight: 700, color: on ? '#fff' : U.text, align: 'center', base: 'middle' });
          });
          say(cur.note);
        },
      });
    });

    // A time strip with a playhead: lanes of [start, end, kind, label] over span ms.
    const strip = (ctx, x0, x1, y, lanes, span, t, { lh = 26, gap = 6, labelW = 0 } = {}) => {
      const X = (v) => x0 + labelW + (v / span) * (x1 - x0 - labelW);
      lanes.forEach(([name, segs], j) => {
        const ly = y + j * (lh + gap);
        if (name) C.text(ctx, name, x0, ly + lh / 2, { size: 10, weight: 600, color: U.text, base: 'middle' });
        C.box(ctx, X(0), ly, X(span) - X(0), lh, { fill: U.plot, stroke: U.plot, r: 4 });
        segs.forEach(([a, b, kind, label]) => {
          const e = Math.min(b, t);
          if (e <= a) return;
          if (kind === 'thr') hatchRect(ctx, X(a), ly, X(e) - X(a), lh, U.red);
          else if (kind === 'wait') { ctx.fillStyle = '#ffe8cc'; ctx.fillRect(X(a), ly + lh / 2 - 3, X(e) - X(a), 6); }
          else block(ctx, X(a) + 1, ly, X(e) - X(a) - 2, lh, { cpu: U.blue, cpu2: U.purple, heavy: U.orange }[kind], e >= b ? label : '');
        });
      });
      return X;
    };

    // request on one vCPU: A and B request 500m each, B wants 800m. Every 100ms A asks for 100m more and B gets the rest.
    document.querySelectorAll('[data-figure="cpu-share"]').forEach((root) => {
      const AS = [200, 300, 400, 500], BW = 800, SEC = 9, HOLD = 2.5, SPAN = AS.length * 100, segs = [];
      AS.forEach((v, p) => {
        for (let j = 0; j < 10; j++) segs.push([p * 100 + j * 10, p * 100 + j * 10 + 10, Math.floor((j + 1) * v / 1000) > Math.floor(j * v / 1000) ? 'cpu' : 'cpu2', '']);
      });
      const notes = AS.map((v) => {
        const b = Math.min(BW, 1000 - v);
        if (b === BW) return `A가 ${v}m만 써서 B가 남는 CPU를 빌려 ${BW}m을 다 쓴다.`;
        return v === 500 ? `A가 request만큼 ${v}m을 쓰자 B는 자기 request ${b}m까지 밀려나 ${BW - b}m을 기다린다.` : `A가 ${v}m으로 늘자 B는 ${b}m만 받고 ${BW - b}m은 기다린다.`;
      });
      hwa.scene(root, {
        height: 196, still: SEC,
        frame: (ctx, w, h, time, say) => {
          const t = Math.min(1, (time % (SEC + HOLD)) / SEC) * SPAN, p = Math.min(AS.length - 1, Math.floor(t / 100)), from = AS[Math.max(0, p - 1)];
          const a = from + (AS[p] - from) * hwa.smooth(Math.min(1, (t - p * 100) / 30)), b = Math.min(BW, 1000 - a), miss = BW - b;
          C.pill(ctx, 0, 0, 'vCPU 1개, A와 B 모두 request 500m');
          const X = strip(ctx, 0, w, 46, [['vCPU', segs]], SPAN, t, { lh: 32, labelW: 40 });
          AS.forEach((v, q) => {
            if (q) C.dashed(ctx, X(q * 100), 42, X(q * 100), 82, '#ced4da');
            if (t >= q * 100) C.text(ctx, `A ${v}m`, X(q * 100 + 50), 40, { size: 10, weight: 700, color: q === p ? U.blue : U.muted, align: 'center' });
          });
          C.dashed(ctx, X(t), 42, X(t), 82, U.now);
          const M = (m) => 40 + (m / 1000) * (w - 40);
          [['A', a, 108, U.blue], ['B', b, 150, U.purple]].forEach(([name, v, y, color]) => {
            C.text(ctx, name, 0, y + 11, { size: 10, weight: 600, color: U.text, base: 'middle' });
            C.box(ctx, M(0), y, M(1000) - M(0), 22, { fill: U.plot, stroke: U.plot, r: 4 });
            block(ctx, M(0) + 1, y, M(v) - M(0) - 2, 22, color, `${Math.round(v)}m`);
          });
          C.box(ctx, M(0) - 3, 147, M(BW) - M(0) + 6, 28, { fill: 'rgba(0,0,0,0)', stroke: U.purple, dash: [4, 3], r: 6 });
          C.text(ctx, `원하는 양 ${BW}m`, M(BW), 143, { size: 10, weight: 700, color: U.purple, align: 'right' });
          hatchRect(ctx, M(b) + 1, 150, M(BW) - M(b) - 1, 22, U.red);
          if (miss > 1) C.text(ctx, `대기 ${Math.round(miss)}m`, M((b + BW) / 2), 190, { size: 10, weight: 700, color: U.red, align: 'center' });
          C.dashed(ctx, M(500), 104, M(500), 176, U.strong);
          C.text(ctx, 'request 500m', M(500), 100, { size: 10, weight: 700, color: U.strong, align: 'center' });
          say(notes[p]);
        },
      });
    });

    // limit 500m: a 50ms quota tank drains while the container runs and refills at each 100ms period.
    document.querySelectorAll('[data-figure="cpu-cfs"]').forEach((root) => {
      const PER = 100, Q = 50, SEC = 7, HOLD = 2;
      hwa.scene(root, {
        height: 170, still: SEC,
        frame: (ctx, w, h, time, say) => {
          const N = w < 500 ? 2 : 3, SPAN = N * PER, t = Math.min(1, (time % (SEC + HOLD)) / SEC) * SPAN, inP = t % PER;
          const left = t >= SPAN ? 0 : Math.max(0, Q - inP);
          C.pill(ctx, 0, 0, 'limit 500m: 100ms마다 쿼터 50ms');
          tank(ctx, 0, 44, 56, 96, left / Q, '남은 쿼터', `${Math.round(left)}ms`);
          const segs = [];
          for (let p = 0; p < N; p++) segs.push([p * PER, p * PER + Q, 'cpu', '실행'], [p * PER + Q, (p + 1) * PER, 'thr', '']);
          const X = strip(ctx, 80, w, 62, [['', segs]], SPAN, t, { lh: 44 });
          for (let p = 1; p <= N; p++) { C.line(ctx, [[X(p * PER), 54], [X(p * PER), 114]], U.muted, 1); C.text(ctx, `${p * PER}ms`, X(p * PER), 128, { size: 9, align: p === N ? 'right' : 'center' }); }
          for (let p = 0; p < N; p++) if (t >= p * PER + Q + 8) C.text(ctx, '쓰로틀', X(p * PER + Q + (PER - Q) / 2), 50, { size: 10, weight: 700, color: U.red, align: 'center' });
          C.dashed(ctx, X(t), 54, X(t), 114, U.now);
          C.text(ctx, '주기가 바뀌면 쿼터가 다시 찬다', w, 152, { size: 10, align: 'right' });
          say(`limit 500m: 100ms마다 쿼터 50ms를 쓰고 바닥나면 주기가 끝날 때까지 멈춘다. 지금 ${Math.round(t)}ms, 남은 쿼터 ${Math.round(left)}ms.`);
        },
      });
    });

    // Same burst under limit 1000m and with no limit, side by side in time: the limit adds a 50ms stop.
    document.querySelectorAll('[data-figure="cpu-burst"]').forEach((root) => {
      const SPAN = 300, SEC = 7, HOLD = 2.5;
      const ROWS = [
        { name: 'limit 1000m', end: 230, lanes: [['작업 1', [[0, 20, 'cpu', ''], [100, 150, 'cpu', '50ms'], [150, 200, 'thr', ''], [200, 230, 'cpu', '']]], ['작업 2', [[100, 150, 'cpu2', '50ms'], [150, 200, 'thr', ''], [200, 230, 'cpu2', '']]]] },
        { name: 'limit 없음', end: 180, lanes: [['작업 1', [[0, 20, 'cpu', ''], [100, 180, 'cpu', '80ms']]], ['작업 2', [[100, 180, 'cpu2', '80ms']]]] },
      ];
      hwa.scene(root, {
        height: 264, still: SEC,
        frame: (ctx, w, h, time, say) => {
          const t = Math.min(1, (time % (SEC + HOLD)) / SEC) * SPAN, lw = 52;
          let X;
          ROWS.forEach((r, i) => {
            const y = i * 112;
            C.text(ctx, r.name, 0, y + 10, { size: 11, weight: 700, color: U.strong });
            X = strip(ctx, 0, w, y + 22, r.lanes, SPAN, t, { lh: 22, labelW: lw });
            if (t >= r.end) {
              C.line(ctx, [[X(r.end), y + 18], [X(r.end), y + 72]], i ? U.green : U.red, 2);
              C.text(ctx, `${r.end - 100}ms에 끝`, X(r.end) + 4, y + 86, { size: 10, weight: 700, color: i ? '#2f9e44' : U.red });
            }
          });
          [100, 200].forEach((v) => C.dashed(ctx, X(v), 18, X(v), 196, '#ced4da'));
          if (t >= 100) C.text(ctx, '요청 몰림', X(100), 232, { size: 10, weight: 700, color: U.text, align: 'center' });
          if (t >= SPAN) bracket(ctx, X(180), X(230), 214, '50ms 차이', U.red);
          C.dashed(ctx, X(t), 18, X(t), 196, U.now);
          say('같은 일이 limit 1000m에서는 쿼터를 다 쓰고 50ms 멈춰 130ms에, limit이 없으면 80ms에 끝난다.');
        },
      });
    });

    // One heavy callback on the main thread, whole and in 5ms pieces: how long request B waits in each.
    document.querySelectorAll('[data-figure="cpu-eventloop"]').forEach((root) => {
      const SPAN = 60, SEC = 6, HOLD = 2.5;
      const chunks = Array.from({ length: 8 }, (_, j) => { const a = j ? 8 + (j - 1) * 5.6 : 0; return [a, a + 5, 'heavy', '']; });
      const ROWS = [
        { name: '통째로 계산', segs: [[0, 40, 'heavy', 'A 무거운 계산'], [40, 43, 'cpu2', 'B']], b: [3, 40], tone: U.red, label: 'B 37ms 대기' },
        { name: '5ms씩 쪼개서', segs: [...chunks, [5, 8, 'cpu2', 'B']], b: [3, 5], tone: '#2f9e44', label: 'B 2ms 대기' },
      ];
      hwa.scene(root, {
        height: 214, still: SEC,
        frame: (ctx, w, h, time, say) => {
          const t = Math.min(1, (time % (SEC + HOLD)) / SEC) * SPAN;
          let X;
          ROWS.forEach((r, i) => {
            const y = i * 96;
            C.text(ctx, r.name, 0, y + 10, { size: 11, weight: 700, color: U.strong });
            X = strip(ctx, 0, w, y + 22, [['메인 스레드', r.segs]], SPAN, t, { lh: 28, labelW: 64 });
            if (t >= r.b[0]) {
              C.event(ctx, X(r.b[0]), y + 22, y + 50, i ? '' : 'B 도착', U.purple, 'left');
              bracket(ctx, X(r.b[0]), X(Math.min(t, r.b[1])), y + 60, t >= r.b[1] ? r.label : '', r.tone);
            }
          });
          C.dashed(ctx, X(t), 18, X(t), 196, U.now);
          say('통째로 계산하면 3ms에 온 B가 37ms를 기다린다. 5ms씩 쪼개면 2ms만 기다린다. A가 끝나는 시각은 거의 같다.');
        },
      });
    });

    // Node.js under limit 1000m: the JS thread and a GC helper drain one 100ms quota together, empty at 50ms.
    document.querySelectorAll('[data-figure="cpu-node-limit"]').forEach((root) => {
      const SPAN = 100, Q = 100, SEC = 6, HOLD = 2.5;
      hwa.scene(root, {
        height: 176, still: SEC,
        frame: (ctx, w, h, time, say) => {
          const t = Math.min(1, (time % (SEC + HOLD)) / SEC) * SPAN, left = Math.max(0, Q - 2 * Math.min(t, 50));
          C.pill(ctx, 0, 0, 'limit 1000m: 100ms마다 쿼터 100ms');
          tank(ctx, 0, 44, 56, 96, left / Q, '남은 쿼터', `${Math.round(left)}ms`);
          const X = strip(ctx, 80, w, 50, [['JS 메인', [[0, 50, 'cpu', 'JS'], [50, 100, 'thr', '']]], ['V8 헬퍼', [[0, 50, 'cpu2', 'GC'], [50, 100, 'thr', '']]]], SPAN, t, { lh: 30, gap: 10, labelW: 56 });
          if (t >= 50) { C.event(ctx, X(50), 46, 120, '쿼터 바닥', U.red); }
          C.text(ctx, '50ms', X(50), 136, { size: 9, align: 'center' });
          C.text(ctx, '100ms', X(100), 136, { size: 9, align: 'right' });
          C.dashed(ctx, X(t), 46, X(t), 120, U.now);
          if (t >= SPAN) C.text(ctx, '두 스레드가 한 쿼터를 같이 써서 50ms 만에 바닥난다', w, 162, { size: 10, weight: 600, color: U.red, align: 'right' });
          say('limit 1000m에서 JS 메인 스레드와 GC 헬퍼 스레드가 같이 돌아 50ms 만에 쿼터 100ms를 다 쓴다. 남은 50ms는 멈춘다.');
        },
      });
    });

    // ELU against CPU utilisation at three loads: the loop fills up while the server-wide CPU stays low.
    document.querySelectorAll('[data-figure="cpu-elu"]').forEach((root) => {
      const LOADS = [
        { busy: 1, elu: 0.11, cpu: 1.0, note: '요청마다 1ms 계산: ELU 0.11, 서버 CPU 1.0%' },
        { busy: 5, elu: 0.51, cpu: 4.5, note: '요청마다 5ms 계산: ELU 0.51, 서버 CPU 4.5%' },
        { busy: 9, elu: 0.90, cpu: 8.0, note: '요청마다 9ms 계산: ELU 0.90, 서버 CPU 8.0%' },
      ];
      const SEC = 3, HOLD = 1.2;
      hwa.scene(root, {
        height: 200, still: 2 * (SEC + HOLD) + SEC, scenes: hwa.loopScenes(SEC, HOLD, LOADS.length), notes: LOADS.map((l) => l.note),
        frame: (ctx, w, h, time, say) => {
          const { i, k } = hwa.loop(time, SEC, HOLD, LOADS.length), L = LOADS[i], P = LOADS[(i + LOADS.length - 1) % LOADS.length], g = hwa.smooth(Math.min(1, k * 2));
          const elu = P.elu + (L.elu - P.elu) * g, cpu = P.cpu + (L.cpu - P.cpu) * g;
          C.pill(ctx, 0, 0, '이벤트 루프 100ms');
          const segs = [];
          for (let s = 0; s < 100; s += 10) segs.push([s, s + L.busy, 'cpu', '']);
          strip(ctx, 0, w, 22, [['', segs]], 100, k * 100 + (k >= 1 ? 0 : 0), { lh: 26 });
          C.text(ctx, '파랑: 콜백을 도는 시간, 빈칸: epoll_wait에서 쉬는 시간', 0, 64, { size: 10 });
          const r = Math.min(62, w / 6);
          gauge(ctx, w * 0.27, 160, r, elu, elu.toFixed(2), 'ELU', elu > 0.8 ? U.red : U.blue);
          gauge(ctx, w * 0.73, 160, r, cpu / 100, `${cpu.toFixed(1)}%`, 'CPU 사용률 (vCPU 12개)', U.muted);
          say(L.note);
        },
      });
    });
  }

  // request/limit from the Pod spec down to the kernel: a fixed numbered map over control plane, node user space, kernel and hardware.
  document.querySelectorAll('[data-figure="cpu-cgroup-path"]').forEach((root) => {
    hwa.scene(root, {
      height: 362,
      fixed: true,
      frame: (ctx, w, h, time, say) => {
        const cw = Math.min(210, (w - 40) / 2), lx = 0, rx = w - cw, cl = lx + cw * 0.72, cr = rx + cw / 2;
        const band = (y, label) => {
          if (y) { ctx.save(); ctx.setLineDash([4, 4]); C.line(ctx, [[0, y], [w, y]], '#ced4da', 1); ctx.restore(); }
          C.text(ctx, label, 0, y + 14, { size: 10, weight: 600 });
        };
        band(0, '컨트롤 플레인');
        band(100, '노드: 사용자 공간');
        band(196, '노드: 커널');
        band(292, '하드웨어');
        const B = {
          api: { x: lx, y: 26, w: cw, h: 56, t: 'API 서버', s: 'request 500m, limit 1000m' },
          kubelet: { x: lx, y: 124, w: cw, h: 52, t: 'kubelet', s: '노드 관리 프로그램' },
          rt: { x: rx, y: 124, w: cw, h: 52, t: '런타임', s: 'containerd, runc' },
          sched: { x: lx, y: 220, w: cw, h: 52, t: 'CPU 스케줄러', s: '스레드 차례 배분' },
          cg: { x: rx, y: 220, w: cw, h: 52, t: 'cgroup 파일', s: 'cpu.weight, cpu.max' },
        };
        C.card(ctx, B.api);
        C.card(ctx, B.kubelet);
        C.card(ctx, B.rt);
        C.card(ctx, B.sched, { fill: U.cell });
        C.card(ctx, B.cg, { fill: U.cell });
        const n = w < 500 ? 4 : 8, gap = 6, vw = (w - gap * (n - 1)) / n;
        for (let i = 0; i < n; i++) C.card(ctx, { x: i * (vw + gap), y: 316, w: vw, h: 40, t: `vCPU ${i}`, size: 11 }, { lit: cl >= i * (vw + gap) && cl <= i * (vw + gap) + vw });
        const P = [
          [[cl, 82], [cl, 124]],
          [[lx + cw, 150], [rx, 150]],
          [[cr, 176], [cr, 220]],
          [[rx, 246], [lx + cw, 246]],
          [[cl, 272], [cl, 316]],
        ];
        P.forEach((p) => C.arrow(ctx, p, 1, U.accent, { width: 2 }));
        P.forEach((p, i) => C.badge(ctx, p, i + 1, true));
        say('request와 limit이 커널까지 가는 길: 1 API 서버에서 kubelet, 2 kubelet에서 런타임, 3 런타임이 cgroup 파일에 씀, 4 스케줄러가 cgroup 값을 읽음, 5 스레드를 vCPU에 올림');
      },
    });
  });

  // Node.js process: main thread, kernel, libuv pool and V8 helpers. data-path picks the numbered path drawn on it.
  document.querySelectorAll('[data-figure="cpu-node-arch"]').forEach((root) => {
    const PATHS = {
      net: ['v8>bind', 'bind>sock', 'loop>epoll', 'sock>epoll', 'epoll>loop', 'loop>v8'],
      file: ['v8>bind', 'bind>pool', 'pool>sock', 'pool>epoll', 'epoll>loop', 'loop>v8'],
      gc: ['v8>gc', 'v8>jit'],
    };
    const PHASES = ['timers', 'poll', 'check'], SIDE = { 'v8>bind': 'down', 'bind>pool': 'left', 'v8>gc': 'left', 'loop>epoll': 'left' };
    const steps = PATHS[root.dataset.path] || PATHS.net, phase = root.dataset.path === 'gc' ? '' : 'poll';
    hwa.scene(root, {
      height: 312,
      fixed: true,
      frame: (ctx, w, h, time, say) => {
        const R = w - 18, g = 24, ix = 12, bw = (R - 2 * ix - 2 * g) / 3, col = (i) => ix + i * (bw + g), cx = (i) => col(i) + bw / 2;
        const poolX = col(1) - ix, ww = (R - poolX - 34) / 4, gw = (poolX - 28) / 2;
        const workers = [0, 1, 2, 3].map((i) => ({ x: poolX + 8 + i * (ww + 6), y: 238, w: ww, h: 40, t: `워커 ${i + 1}` }));
        const B = {
          v8: { x: col(0), y: 58, w: bw, h: 62, t: 'V8', s: 'JS 실행' },
          loop: { x: col(1), y: 58, w: bw, h: 62, t: '이벤트 루프' },
          bind: { x: col(2), y: 58, w: bw, h: 62, t: 'C++ 바인딩', s: 'net, fs, http' },
          epoll: { x: col(1), y: 168, w: bw, h: 44, t: 'epoll', s: '감시 목록' },
          sock: { x: col(2), y: 168, w: bw, h: 44, t: '소켓, 파일', s: '커널 버퍼' },
          gc: { x: 8, y: 238, w: gw, h: 40, t: 'GC' },
          jit: { x: 14 + gw, y: 238, w: gw, h: 40, t: 'JIT' },
          pool: workers[3],
        };
        const wx = B.pool.x + ww / 2, gcx = B.gc.x + gw / 2, jitx = B.jit.x + gw / 2;
        const P = {
          'v8>bind': [[cx(0), 120], [cx(0), 128], [cx(2) - 14, 128], [cx(2) - 14, 120]],
          'bind>sock': [[cx(2) + 10, 120], [cx(2) + 10, 168]],
          'loop>epoll': [[cx(1) - 10, 120], [cx(1) - 10, 168]],
          'sock>epoll': [[col(2), 190], [col(1) + bw, 190]],
          'epoll>loop': [[cx(1) + 10, 168], [cx(1) + 10, 120]],
          'loop>v8': [[col(1), 89], [col(0) + bw, 89]],
          'bind>pool': [[col(2) + bw, 89], [w - 8, 89], [w - 8, 258], [R, 258]],
          'pool>sock': [[wx, 238], [wx, 212]],
          'pool>epoll': [[wx - 16, 238], [wx - 16, 222], [cx(1) + 22, 222], [cx(1) + 22, 212]],
          'v8>gc': [[cx(0) - 8, 120], [cx(0) - 8, 224], [gcx, 224], [gcx, 238]],
          'v8>jit': [[cx(0) + 8, 120], [cx(0) + 8, 228], [jitx, 228], [jitx, 238]],
        };
        const lit = new Set(steps.flatMap((k) => k.split('>')));
        C.text(ctx, 'Node.js 프로세스 하나', w, 11, { size: 10, align: 'right', base: 'middle' });
        C.group(ctx, 0, 34, R, 100, '메인 스레드', 49);
        ['v8', 'loop', 'bind'].forEach((k) => C.card(ctx, B[k], { lit: lit.has(k), fill: k === 'v8' ? JSFILL : '#fff', stroke: k === 'v8' ? JSLINE : U.grid }));
        const L = B.loop;
        ctx.font = hwa.ui.font(10, 600);
        const chips = PHASES.map((p) => ctx.measureText(p).width + 12), cw = chips.reduce((a, b) => a + b, 0) + 8;
        if (cw < L.w - 12) {
          let x = L.x + (L.w - cw) / 2;
          PHASES.forEach((p, i) => {
            ctx.beginPath();
            ctx.roundRect(x, L.y + 36, chips[i], 17, 8);
            ctx.fillStyle = p === phase ? '#e7f5ff' : U.cell;
            ctx.fill();
            C.text(ctx, p, x + chips[i] / 2, L.y + 45, { size: 10, weight: 600, color: p === phase ? '#1971c2' : U.muted, align: 'center', base: 'middle' });
            x += chips[i] + 4;
          });
        } else if (phase) C.text(ctx, `${phase} 단계`, L.x + L.w / 2, L.y + 45, { size: 10, weight: 600, color: '#1971c2', align: 'center', base: 'middle' });
        ctx.save();
        ctx.setLineDash([4, 4]);
        C.line(ctx, [[0, 146], [R, 146]], '#ced4da', 1);
        ctx.restore();
        C.text(ctx, '커널', 0, 162, { weight: 600 });
        ['epoll', 'sock'].forEach((k) => C.card(ctx, B[k], { lit: lit.has(k), fill: U.cell }));
        C.group(ctx, 0, 228, poolX - 6, 78, 'V8 헬퍼', 298);
        C.group(ctx, poolX, 228, R - poolX, 78, 'libuv 스레드 풀', 298);
        ['gc', 'jit'].forEach((k) => C.card(ctx, B[k], { lit: lit.has(k) }));
        workers.forEach((wk, i) => C.card(ctx, wk, { lit: i === 3 && lit.has('pool') }));
        steps.forEach((k) => C.arrow(ctx, P[k], 1, U.accent, { width: 2 }));
        const gap = col(1) + bw + g / 2, BADGE = { 'pool>epoll': [[gap, 222], [gap + 1, 222]] };
        steps.forEach((k, i) => C.badge(ctx, BADGE[k] || P[k], i + 1, true, SIDE[k], k === 'v8>bind' ? 0.25 : 0.5));
        say(`Node.js 프로세스 구성 위에 번호 붙은 경로 ${steps.length}개: ${steps.join(', ')}`);
      },
    });
  });
  // One DB query as a sequence: the JS thread works only at the two ends and sleeps in epoll_wait in between.
  document.querySelectorAll('[data-figure="cpu-request-flow"]').forEach((root) => {
    const SEC = 7, HOLD = 1.8, Y0 = 102, Y1 = 352;
    const lanes = [['JS 스레드', '이벤트 루프'], ['epoll', '감시 목록'], ['소켓', '송수신 큐'], ['MySQL', ':3306']];
    const acts = [[0, 108, 146, 'run'], [2, 120, 146], [3, 140, 256], [1, 168, 304, 'watch'], [0, 176, 296, 'sleep'], [2, 256, 286], [0, 312, 346, 'run']];
    const arrows = [[0, 2, 124, 'write(21, 쿼리)'], [2, 3, 140, '쿼리 전송'], [0, 1, 164, 'epoll_wait'], [3, 2, 256, '응답 패킷', 'dash'], [2, 1, 280, 'fd 21 준비됨'], [1, 0, 304, 'wake_up', 'wake']];
    const steps = [
      ['① 보냄', 108, 160, '쿼리를 write(21)로 소켓에 쓴 뒤 기다리지 않고 바로 돌아온다.'],
      ['② 대기', 160, 256, 'epoll_wait를 부르고 대기한다. 대기하는 동안 CPU를 하나도 안 쓴다.'],
      ['③ 도착', 256, 296, '응답이 오면 커널이 수신 큐에 넣고 fd 21을 준비됨으로 올린다.'],
      ['④ 깨움', 296, 312, 'epoll이 대기 중인 메인 스레드를 깨운다.'],
      ['⑤ 콜백', 312, 352, 'read(21)로 응답을 가져와 콜백을 실행한다.'],
    ];
    hwa.scene(root, {
      height: 402,
      still: SEC,
      frame: (ctx, w, h, time, say) => {
        const y = Y0 + (Y1 - Y0) * hwa.loop(time, SEC, HOLD).k;
        const x0 = 52, lw = (w - x0) / 4, LX = (i) => x0 + lw * (i + 0.5), m = lw < 90 ? 3 : 8;
        const found = steps.findIndex((s) => y < s[2]), si = found < 0 ? steps.length - 1 : found;
        C.pill(ctx, 0, 0, steps[si][0], si === 1 ? 'ok' : 'info');
        C.text(ctx, 'DB 쿼리 한 건, 커넥션 fd 21', w, 11, { size: 10, align: 'right', base: 'middle' });
        C.group(ctx, LX(1) - lw / 2 + 4, 30, lw * 2 - 8, 330, '커널', 45);
        lanes.forEach(([t, s], i) => {
          C.card(ctx, { x: LX(i) - lw / 2 + m, y: 54, w: lw - 2 * m, h: 40, t, s, size: lw < 90 ? 11 : 12 }, { fill: i === 0 ? JSFILL : '#fff', stroke: i === 0 ? JSLINE : U.grid });
          ctx.save();
          ctx.setLineDash([3, 4]);
          C.line(ctx, [[LX(i), 94], [LX(i), 356]], '#ced4da', 1);
          ctx.restore();
        });
        steps.forEach(([label, a, b], i) => C.text(ctx, label, 0, (a + b) / 2, { size: 11, weight: i === si ? 700 : 500, color: i === si ? U.accent : i < si ? U.text : '#ced4da', base: 'middle' }));
        acts.forEach(([lane, a, b, kind]) => {
          if (a >= y) return;
          const e = Math.min(b, y), x = LX(lane);
          if (kind === 'sleep') {
            const sw = Math.min(lw - 12, 76);
            ctx.fillStyle = U.cell;
            ctx.fillRect(x - sw / 2, a, sw, e - a);
            if (e - a > 44) {
              C.text(ctx, '대기', x, a + (e - a) / 2 - 8, { size: 11, weight: 700, color: U.muted, align: 'center', base: 'middle' });
              C.text(ctx, 'CPU 0', x, a + (e - a) / 2 + 9, { size: 10, color: U.muted, align: 'center', base: 'middle' });
            }
            return;
          }
          ctx.fillStyle = kind === 'run' ? U.blue : kind === 'watch' ? '#e9ecef' : '#fff';
          ctx.fillRect(x - 6, a, 12, e - a);
          ctx.strokeStyle = kind === 'run' ? U.blue : '#adb5bd';
          ctx.lineWidth = 1;
          ctx.strokeRect(x - 5.5, a + 0.5, 11, Math.max(0, e - a - 1));
        });
        arrows.forEach(([from, to, ay, label, style]) => {
          const k = Math.max(0, Math.min(1, (y - ay) / 14));
          if (!k) return;
          const dir = Math.sign(LX(to) - LX(from)), color = style === 'wake' ? U.blue : '#868e96';
          C.arrow(ctx, [[LX(from) + dir * 7, ay], [LX(to) - dir * 7, ay]], k, color, { dash: style === 'dash' ? [4, 3] : null });
          ctx.globalAlpha = k;
          C.text(ctx, label, (LX(from) + LX(to)) / 2, ay - 7, { size: 10, color: style === 'wake' ? U.blue : U.text, align: 'center' });
          ctx.globalAlpha = 1;
        });
        C.dashed(ctx, x0 - 6, y, w, y, '#a5d8ff');
        C.wrap(ctx, steps[si][3], w / 2, 380, w - 20, { color: U.text });
        say(steps[si][3]);
      },
    });
  });
  // One core without and with SMT: A and B each compute, then wait on memory. Ratios are illustrative.
  document.querySelectorAll('[data-figure="cpu-ht"]').forEach((root) => {
    const SEC = 7, HOLD = 2.2, SPAN = 100, TONE = { A: U.blue, B: U.purple };
    const HALVES = [
      { title: '하이퍼스레딩 없음', sub: '코어 1개 = 논리 CPU 1개', slots: [['논리 CPU 0', 'A', 60, 'B']],
        run: { A: [[0, 15], [30, 45]], B: [[64, 79], [94, 100]] },
        mem: { A: [[15, 30], [45, 60]], B: [[79, 94]] }, queue: { A: [[60, 100]], B: [[0, 64]] }, sw: [60, 64], busy: '약 50%' },
      { title: '하이퍼스레딩', sub: '코어 1개 = 논리 CPU 2개', slots: [['논리 CPU 0', 'A'], ['논리 CPU 1', 'B']],
        run: { A: [[0, 15], [30, 45], [60, 75], [90, 100]], B: [[20, 32], [50, 58], [78, 90]] },
        mem: { A: [[15, 30], [45, 60], [75, 90]], B: [[0, 20], [32, 50], [58, 78], [90, 100]] }, queue: {}, busy: '약 85%' },
    ];
    const union = (h) => { const all = [...h.run.A, ...h.run.B, ...(h.sw ? [h.sw] : [])].sort((a, b) => a[0] - b[0]), out = [];
      all.forEach(([a, b]) => { const l = out[out.length - 1]; if (l && a <= l[1]) l[1] = Math.max(l[1], b); else out.push([a, b]); }); return out; };
    const gaps = (u) => { const g = []; let x = 0; u.forEach(([a, b]) => { if (a > x) g.push([x, a]); x = b; }); if (x < SPAN) g.push([x, SPAN]); return g; };
    const half = (ctx, h, ox, oy, hw, t, k) => {
      C.text(ctx, h.title, ox, oy + 12, { size: 12, weight: 700, color: U.strong });
      C.text(ctx, h.sub, ox, oy + 28, { size: 10 });
      const sy = oy + 40, gap = 6, sw = (hw - gap * (h.slots.length - 1)) / h.slots.length;
      h.slots.forEach(([name, first, at, next], i) => {
        const x = ox + i * (sw + gap), who = at !== undefined && t >= at ? next : first;
        C.box(ctx, x, sy, sw, 34, { fill: U.plot });
        C.text(ctx, name, x + 8, sy + 17, { size: 10, weight: 600, color: U.text, base: 'middle' });
        C.text(ctx, `스레드 ${who}`, x + sw - 10, sy + 17, { size: 11, weight: 700, color: TONE[who], align: 'right', base: 'middle' });
      });
      const lx = ox + 46, rx = ox + hw, X = (v) => lx + (v / SPAN) * (rx - lx), L = { A: sy + 58, B: sy + 84, core: sy + 116 };
      const clip = ([a, b]) => [a, Math.min(b, t)];
      ['A', 'B'].forEach((id) => {
        C.text(ctx, `스레드 ${id}`, ox, L[id], { size: 10, weight: 600, color: U.text, base: 'middle' });
        (h.mem[id] || []).forEach((r) => { const [a, b] = clip(r); if (b > a) C.dashed(ctx, X(a), L[id], X(b), L[id], '#adb5bd'); });
        (h.queue[id] || []).forEach((r) => { const [a, b] = clip(r); if (b > a) { ctx.fillStyle = '#ffe8cc'; ctx.fillRect(X(a), L[id] - 3, X(b) - X(a), 6); } });
        h.run[id].forEach((r) => { const [a, b] = clip(r); if (b > a) { ctx.fillStyle = TONE[id]; ctx.beginPath(); ctx.roundRect(X(a), L[id] - 8, X(b) - X(a), 16, 3); ctx.fill(); } });
      });
      C.text(ctx, '코어', ox, L.core, { size: 10, weight: 700, color: U.strong, base: 'middle' });
      C.box(ctx, lx, L.core - 10, rx - lx, 20, { r: 4 });
      ['A', 'B'].forEach((id) => h.run[id].forEach((r) => { const [a, b] = clip(r); if (b > a) { ctx.fillStyle = TONE[id]; ctx.fillRect(X(a), L.core - 9, X(b) - X(a), 18); } }));
      if (h.sw) { const [a, b] = clip(h.sw); if (b > a) { ctx.fillStyle = U.red; ctx.fillRect(X(a), L.core - 9, X(b) - X(a), 18); } }
      gaps(union(h)).forEach((r) => { const [a, b] = clip(r); if (b > a) { ctx.fillStyle = C.hatch(ctx, '#ced4da'); ctx.fillRect(X(a), L.core - 9, X(b) - X(a), 18); } });
      if (t > 0 && t < SPAN) C.dashed(ctx, X(t), sy + 46, X(t), L.core + 10, U.now);
      if (h.sw && t >= h.sw[0]) C.text(ctx, '스레드 교체', X(h.sw[0]) + 2, L.core + 22, { size: 9, weight: 600, color: U.red });
      C.stamp(ctx, ox + hw / 2, L.core + 44, `코어가 계산한 시간 ${h.busy}`, h.sw ? 'warn' : 'ok', k);
    };
    // shortcut: side-by-side or stacked is fixed at load; resizing across 560px keeps the first layout.
    const side = root.clientWidth >= 560;
    hwa.scene(root, {
      height: side ? 230 : 470,
      still: SEC + 0.6,
      frame: (ctx, w, h, time, say) => {
        const { t: run } = hwa.loop(time, SEC, HOLD), t = (run / SEC) * SPAN, k = (time % (SEC + HOLD) - SEC) / 0.4;
        const hw = side ? (w - 32) / 2 : w;
        HALVES.forEach((hf, i) => half(ctx, hf, side ? i * (hw + 32) : 0, side ? 0 : i * 235, hw, t, k));
        if (side) C.line(ctx, [[hw + 16, 0], [hw + 16, 220]], U.grid, 1);
        say('하이퍼스레딩이 없으면 스레드 A가 메모리를 기다리는 동안 코어가 논다. 하이퍼스레딩이면 A가 기다리는 중에 스레드 B가 계산한다.');
      },
    });
  });
  // CPU model names split into columns: each part of the name above what it means.
  document.querySelectorAll('[data-figure="cpu-model-name"]').forEach((root) => {
    const ROWS = [
      [['Intel Core', '브랜드', 'PC용'], ['i9', '등급', 'i3 < i5 < i7 < i9'], ['12', '세대', '12세대'], ['900', '모델 번호', '클수록 상위'], ['K', '접미사', '배수 잠금 해제']],
      [['Intel Xeon', '브랜드', '서버용'], ['Gold', '등급', 'Silver < Gold < Platinum'], ['6', '등급 숫자', '5, 6은 Gold'], ['3', '세대', '3세대'], ['38', '모델 번호', '클수록 상위']],
      [['AMD EPYC', '브랜드', '서버용'], ['9654', '모델 번호', '9004 시리즈(4세대), 코어 96개, 스레드 192개']],
    ];
    // shortcut: row height is fixed at load from the width (notes wrap to three lines on a phone).
    const RH = root.clientWidth < 480 ? 128 : 104, MONO = '"JetBrains Mono", ui-monospace, monospace';
    hwa.scene(root, {
      height: ROWS.length * RH - 12,
      fixed: true,
      frame: (ctx, w) => {
        ROWS.forEach((row, r) => {
          const y = r * RH, nameSize = w < 480 ? 14 : 17;
          ctx.font = `700 ${nameSize}px ${MONO}`;
          const want = row.map(([t]) => Math.max(ctx.measureText(t).width + 20, w < 480 ? 58 : 84)), sum = want.reduce((a, b) => a + b, 0);
          const cols = want.map((x) => (x / sum) * w);
          let x = 0;
          row.forEach(([t, label, note], i) => {
            const cw = cols[i], cx = x + cw / 2;
            C.box(ctx, x + 2, y, cw - 4, 34, { fill: i ? U.accentSoft : U.plot, stroke: i ? U.accentLine : U.grid, r: 6 });
            ctx.font = `700 ${nameSize}px ${MONO}`;
            ctx.fillStyle = i ? '#1864ab' : U.text; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
            ctx.fillText(t, cx, y + 17.5);
            if (i) { ctx.save(); ctx.setLineDash([3, 3]); C.line(ctx, [[x, y + 2], [x, y + RH - 26]], '#ced4da', 1); ctx.restore(); }
            C.text(ctx, label, cx, y + 52, { size: 11, weight: 700, color: U.strong, align: 'center' });
            C.wrap(ctx, note, cx, y + 70, cw - 10, { size: 10, weight: 400, color: U.muted });
            x += cw;
          });
        });
      },
    });
  });

  // ---- One frame for a request's path to a vCPU: pod threads, kernel run queue, scheduler, quota, cores. Overview and alternatives share it.
  const cxOf = (b) => b.x + b.w / 2, cyOf = (b) => b.y + b.h / 2;
  const frameOf = (w) => {
    const small = w < 480, x0 = small ? 54 : 104, ix = x0 + 8, iw = w - x0 - 16;
    const mw = small ? 78 : 130, hw = small ? 66 : 130, kw = small ? 60 : 110, gq = small ? 16 : 36, cw = (iw - 2 * gq) / 3;
    const kcard = (i, t, s) => ({ x: ix + i * (cw + gq), y: 136, w: cw, h: 44, t, s });
    const n = small ? 3 : 6, corew = (iw - (n - 1) * 6) / n, vw = (corew - 16) / 2;
    const cores = Array.from({ length: n }, (_, i) => ({ x: ix + i * (corew + 6), y: 218, w: corew, h: 58 }));
    return {
      small, x0, ix, cores,
      vcpus: cores.flatMap((c, i) => [0, 1].map((j) => ({ x: c.x + 6 + j * (vw + 4), y: 224, w: vw, h: 32, t: String(i * 2 + j), size: 11, core: i }))),
      RQ: { x: 0, y: 52, w: x0 - (small ? 14 : 30), h: 40, t: '요청' },
      POD: { x: ix, y: 26, w: mw + hw + 22, h: 74 },
      MAIN: { x: ix + 8, y: 52, w: mw, h: 40, t: '메인 스레드', s: small ? '' : '이벤트 루프' },
      HELP: { x: ix + 14 + mw, y: 52, w: hw, h: 40, t: small ? '헬퍼' : '헬퍼 스레드', s: small ? '' : 'GC, 스레드 풀' },
      KUB: { x: w - 8 - kw, y: 52, w: kw, h: 40, t: 'kubelet', s: small ? '' : 'request, limit 전달' },
      Q: kcard(0, '실행 대기열', small ? '' : '차례를 기다리는 스레드'), S: kcard(1, '스케줄러', 'cpu.weight'), T: kcard(2, '쿼터', 'cpu.max'),
    };
  };
  const nearestV = (F, x) => F.vcpus.reduce((a, v) => (Math.abs(cxOf(v) - x) < Math.abs(cxOf(a) - x) ? v : a));
  const stepNum = (ctx, x, y, n) => {
    ctx.beginPath(); ctx.arc(x, y, 8, 0, Math.PI * 2); ctx.fillStyle = U.accent; ctx.fill();
    C.text(ctx, String(n), x, y + 0.5, { size: 10, weight: 700, color: '#fff', align: 'center', base: 'middle' });
  };
  // Draws groups, the config and helper lines, the numbered request path and then the cards on top.
  // o: pod label, hardware label, card overrides, which vCPUs light up, and skip:4 to drop the quota step.
  const drawFrame = (ctx, w, F, o = {}) => {
    const { RQ, MAIN, HELP, KUB, Q, S, T } = F, v = nearestV(F, cxOf(o.skip4 ? S : T)), xq = cxOf(Q), kx = cxOf(KUB), qr = Q.x + Q.w - 10;
    C.group(ctx, F.x0, 0, w - F.x0, 284, '노드');
    C.group(ctx, F.POD.x, F.POD.y, F.POD.w, F.POD.h, o.pod || '파드: Node.js');
    [[112, '커널'], [198, o.hw || (F.small ? '하드웨어' : '하드웨어: 코어 6개, 코어마다 vCPU 2개')]].forEach(([y, label]) => {
      ctx.save(); ctx.setLineDash([4, 4]); C.line(ctx, [[F.ix, y], [w - 8, y]], '#ced4da', 1); ctx.restore();
      C.text(ctx, label, F.ix + 2, y + 15, { size: 10, weight: 600, color: o.hwColor && y > 112 ? o.hwColor : U.muted });
    });
    F.cores.forEach((c, i) => C.group(ctx, c.x, c.y, c.w, c.h, o.coreLabel?.(i, v) || `코어 ${i}`, c.y + c.h - 8));
    ctx.save(); ctx.setLineDash([4, 3]);
    C.line(ctx, [[kx, KUB.y + KUB.h], [kx, T.y]], U.muted, 1);
    C.line(ctx, [[kx, 104], [cxOf(S), 104], [cxOf(S), S.y]], U.muted, 1);
    ctx.restore();
    C.arrow(ctx, HELP.x + 10 <= qr ? [[HELP.x + 10, 92], [HELP.x + 10, Q.y]] : [[HELP.x + 14, 92], [HELP.x + 14, 104], [qr, 104], [qr, Q.y]], 1, '#adb5bd', { width: 1.2 });
    const req = [
      [1, [[RQ.x + RQ.w, cyOf(MAIN)], [MAIN.x, cyOf(MAIN)]], [(RQ.x + RQ.w + MAIN.x) / 2, cyOf(MAIN) - 14]],
      [2, [[xq, MAIN.y + MAIN.h], [xq, Q.y]], [xq - 14, 104]],
      [3, [[Q.x + Q.w, cyOf(Q)], [S.x, cyOf(Q)]], [(Q.x + Q.w + S.x) / 2, Q.y - 10]],
      [4, [[S.x + S.w, cyOf(Q)], [T.x, cyOf(Q)]], [(S.x + S.w + T.x) / 2, Q.y - 10]],
      [5, [[cxOf(v), (o.skip4 ? S : T).y + 44], [cxOf(v), v.y]], [cxOf(v) - 14, 208]],
    ].filter(([n]) => !(o.skip4 && n === 4));
    req.forEach(([, p]) => C.arrow(ctx, p, 1, U.blue, { width: 2 }));
    C.card(ctx, RQ);
    C.card(ctx, { ...MAIN, ...o.main }, { fill: JSFILL, stroke: o.mainStroke || JSLINE });
    C.card(ctx, { ...HELP, ...o.help }, { stroke: o.helpStroke });
    C.card(ctx, KUB);
    C.card(ctx, Q, { fill: U.cell });
    C.card(ctx, S, { fill: U.cell });
    C.card(ctx, { ...T, ...(typeof o.quota === 'function' ? o.quota(F) : o.quota) }, { fill: o.quota ? '#fff' : U.cell, dash: o.quota ? [4, 3] : null, dim: !!o.quota });
    const lit = o.lit ? o.lit(v, F) : [v];
    F.vcpus.forEach((c) => C.card(ctx, c, { lit: lit.includes(c), dim: !!o.dimOthers && !lit.includes(c) }));
    req.forEach(([n, , [x, y]]) => stepNum(ctx, x, y, n));
  };
  const frameFig = (id, o, aria) => document.querySelectorAll(`[data-figure="${id}"]`).forEach((root) => {
    hwa.scene(root, { height: 284, fixed: true, frame: (ctx, w, h, time, say) => { drawFrame(ctx, w, frameOf(w), o); say(aria); } });
  });

  frameFig('cpu-overview', {}, '요청이 vCPU에 오르는 다섯 단계: 1 요청이 메인 스레드를 깨움, 2 실행 대기열에 섬, 3 스케줄러가 weight로 고름, 4 쿼터 확인, 5 vCPU에서 실행. 점선은 kubelet이 cgroup 파일에 값을 적는 경로.');
  frameFig('cpu-nolimit', {
    skip4: true, quota: (F) => ({ t: '쿼터 없음', s: F.small ? 'max' : 'cpu.max = max' }),
    help: { s: '워커 12개' }, helpStroke: U.red,
  }, 'limit을 빼면 쿼터 단계가 사라져 스케줄러가 고른 스레드가 바로 vCPU에 오른다. 대신 런타임이 노드의 vCPU 12개를 보고 워커를 12개 띄운다.');
  frameFig('cpu-pinned', {
    pod: '파드: request = limit = 2',
    lit: (v, F) => F.vcpus.filter((c) => c.core === v.core), dimOthers: true,
    coreLabel: (i, v) => (i === v.core ? `코어 ${i}: 전용` : `코어 ${i}`),
  }, 'request와 limit을 같은 정수 2로 두고 CPU Manager static 정책을 켜면 이 파드는 코어 하나의 vCPU 2개를 통째로 받는다.');
  frameFig('cpu-elu-hpa', {
    main: { s: 'ELU 0.90' }, mainStroke: U.red,
    hw: '하드웨어: CPU 사용률 8%', hwColor: U.strong,
  }, '메인 스레드의 ELU는 0.90인데 vCPU 12개 노드의 CPU 사용률은 8%다. HPA가 보는 값을 CPU 사용률에서 ELU로 바꾼다.');
})();
