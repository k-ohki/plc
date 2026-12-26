// タイムチャート。デバイスのON/OFFを時間軸で表示する
const KEEP_MS = 60000;
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const ORDER = [/^R[01]\d\d$/, /^R[5-9]\d\d$/, /^R/, /^MR/, /^T/, /^C/];
const rank = d => { const i = ORDER.findIndex(r => r.test(d)); return i < 0 ? ORDER.length : i; };

export function createScope(root) {
  let samples = [], time = 0, span = 10000, devices = [], comments = {};
  return {
    reset(list, cm) {
      samples = []; time = 0; comments = cm;
      devices = [...list].sort((a, b) => rank(a) - rank(b) || a.localeCompare(b, 'en', { numeric: true }));
    },
    // 変化したときだけ記録する
    push(dt, on, key) {
      time += dt;
      const state = devices.map(d => on.has(key(d)) ? 1 : 0).join('');
      if (samples.at(-1)?.state !== state) samples.push({ time, state });
      while (samples.length > 1 && samples[1].time < time - KEEP_MS) samples.shift();
    },
    set span(ms) { span = ms; }, get span() { return span; },
    get time() { return time; },
    // back: 最新から何ミリ秒さかのぼって表示するか
    draw(back = 0) {
      const width = Math.max(240, root.clientWidth), left = 92, H = 26, top = 16, plot = width - left - 4;
      const start = Math.max(0, time - back - span), end = start + span, x = t => +(left + plot * (t - start) / span).toFixed(1);
      let s = '';
      const step = span <= 5000 ? 1000 : span <= 10000 ? 2000 : 10000;
      for (let t = Math.ceil(start / step) * step; t <= end; t += step) {
        s += `<path class="grid" d="M${x(t)} ${top}V${top + devices.length * H}"/><text x="${x(t)}" y="11" text-anchor="middle" class="sub-text">${t / 1000}s</text>`;
      }
      devices.forEach((d, i) => {
        const y = top + i * H, hi = y + 6, lo = y + H - 5;
        const level = sample => sample.state[i] === '1' ? hi : lo;
        let line = '', fill = '';
        for (let k = 0; k < samples.length; k++) {
          const from = Math.max(samples[k].time, start), to = Math.min(k + 1 < samples.length ? samples[k + 1].time : time, end);
          if (to < start || from > end) continue;
          line += `${line ? 'V' : `M${x(from)} `}${level(samples[k])}H${x(to)}`;
          if (samples[k].state[i] === '1') fill += `<rect class="high" x="${x(from)}" y="${hi}" width="${Math.max(0, x(to) - x(from))}" height="${lo - hi}"/>`;
        }
        // 名前の強調は表示範囲の右端の状態
        const now = samples.findLast(p => p.time <= end)?.state[i] === '1';
        const note = comments[d] || '';
        s += `<path class="grid" d="M0 ${y + H}H${width}"/><text x="0" y="${y + (note ? 12 : 17)}" font-weight="${now ? 700 : 400}">${esc(d)}</text>` +
          (note ? `<text x="0" y="${y + 23}" class="sub-text">${esc(note.length > 8 ? note.slice(0, 8) + '…' : note)}</text>` : '') +
          fill + (line ? `<path class="wave${now ? ' now' : ''}" d="${line}"/>` : '');
      });
      const height = top + devices.length * H + 2;
      root.innerHTML = `<svg viewBox="0 0 ${width} ${height}" height="${height}" role="img" aria-label="タイムチャート">${s}</svg>`;
    },
  };
}
