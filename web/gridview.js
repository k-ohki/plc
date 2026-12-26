// グリッドの表示と操作
import { COLS, emptyRung, isEmpty, fromText, toText, lineMap, compileRung } from './grid.js';
const W = 56, OW = 76;
const pref = (k, d) => { try { return localStorage.getItem(k) ?? d; } catch { return d; } };
const keep = (k, v) => { try { localStorage.setItem(k, v); } catch {} };
const TOOLS = [['sel', '↖', '選択'], ['A', '┤├', 'a接点'], ['B', '┤/├', 'b接点'], ['P', '┤↑├', '立上り'], ['F', '┤↓├', '立下り'], ['wire', '─', '横線'], ['vl', '│', '縦線'], ['out', '( )', '出力'], ['del', '⌫', '消去']];
const OUTS = ['OUT', 'SET', 'RES', 'TMR', 'CNT', 'DIFU', 'DIFD'];
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const line = (a, b, c, d, cls = '') => `<path class="${cls}" d="M${a} ${b}L${c} ${d}"/>`;
const text = (x, y, s, cls) => `<text x="${x}" y="${y}" class="${cls}">${esc(s)}</text>`;
const cut = (s, n) => s.length > n ? s.slice(0, n - 1) + '…' : s;

export function createGrid({ root, bar, state, commit, onSave, onRevise }) {
  let tool = 'sel', sel = null, map = [], errors = [], last = { contact: 'R000', out: 'R500' };
  let showCm = pref('kv-cm', '0') === '1', zoom = +pref('kv-zoom', '1') || 1, two = pref('kv-two', '1') === '1';
  let busy = false, note = '';
  const grid = () => state().grid;
  // 文字列側が変わったらグリッドを作り直す
  function sync() {
    const S = state();
    if (!S.grid || S.grid.src !== S.text) { S.grid = { ...fromText(S.text), src: S.text }; sel = null; }
    const rungs = S.grid.rungs;
    if (!rungs.length || !isEmpty(rungs.at(-1))) rungs.push(emptyRung());
    ({ map, errors } = lineMap(S.grid, S.text));
  }
  function change(fn) {
    commit(() => {
      fn(grid());
      const t = toText(grid()).text;
      state().text = t; grid().src = t;
    });
  }
  // 使っている列+空き2列だけ描いて横幅を詰める
  const cols = () => Math.max(8, Math.min(COLS, 2 + Math.max(0, ...grid().rungs.flatMap(g => g.raw ? [] : g.rows.map(r => r.length)))), ...grid().rungs.flatMap(g => g.raw ? [] : g.rows.map(r => r.length)));
  // 出力は回路図の記号で描く。コイル=丸、中の文字はS/R/↑/↓/タイマ秒/カウント値
  function coil(o, x, my) {
    const [d = '', v = ''] = o.args, num = +v.replace('#', '');
    const unit = { TMR: 0.1, TMH: 0.01, TMS: 0.001 }[o.op];
    const inner = unit ? (v.startsWith('#') ? `${+(num * unit).toFixed(3)}s` : v) : o.op === 'CNT' ? v.replace('#', '') : { OUT: '', SET: 'S', RES: 'R', DIFU: '↑', DIFD: '↓' }[o.op];
    if (inner === undefined) return `<rect class="box" x="${x - 30}" y="${my - 8}" width="60" height="16"/>` + text(x, my + 3, cut(`${o.op} ${o.args.join(' ')}`, 14), 'il');
    const r = unit || o.op === 'CNT' ? 15 : 9;
    return `<path class="box" d="M${x - r + 4} ${my - 8}Q${x - r - 4} ${my} ${x - r + 4} ${my + 8}M${x + r - 4} ${my - 8}Q${x + r + 4} ${my} ${x + r - 4} ${my + 8}"/>` +
      text(x, my - 9, d, 'dev') + (inner ? text(x, my + 3, inner, 'il') : '');
  }
  function rungSvg(g, n, C) {
    const cm = state().cm, width = C * W + OW, H = showCm ? 38 : 28, MY = 18, h = g.rows.length * H;
    let s = line(1, 0, 1, h, 'bus') + line(width - 1, 0, width - 1, h, 'bus');
    g.rows.forEach((row, r) => {
      const y = r * H, my = y + MY;
      for (let c = 0; c < C; c++) {
        const x = c * W, cell = row[c], at = `${r},${c}`;
        const on = sel && sel.n === n && sel.at === at;
        s += `<g class="cell${on ? ' sel' : ''}" data-n="${n}" data-at="${at}"><rect x="${x}" y="${y}" width="${W}" height="${H}"/>`;
        if (cell?.w) s += line(x, my, x + W, my);
        else if (cell) {
          const m = x + W / 2;
          s += line(x, my, m - 5, my) + line(m + 5, my, x + W, my) + line(m - 5, my - 8, m - 5, my + 8) + line(m + 5, my - 8, m + 5, my + 8);
          if (cell.k === 'B') s += line(m - 8, my + 7, m + 8, my - 7);
          if (cell.k === 'P' || cell.k === 'F') s += text(m, my + 3, cell.k === 'P' ? '↑' : '↓', 'il');
          s += text(m, my - 10, cell.d, 'dev') + (showCm ? text(m, my + 17, cut(cm[cell.d] || '', 6), 'cm') : '');
        }
        s += '</g>';
      }
      const o = g.out[r], at = `o,${r}`, on = sel && sel.n === n && sel.at === at, ox = C * W;
      s += `<g class="cell out${on ? ' sel' : ''}" data-n="${n}" data-at="${at}"><rect x="${ox}" y="${y}" width="${OW}" height="${H}"/>`;
      if (o) {
        let reach = 0;
        row.forEach((c, x) => { if (c) reach = x + 1; });
        for (const v of g.vl) { const [vr, vx] = v.split(',').map(Number); if (vr === r || vr === r - 1) reach = Math.max(reach, vx); }
        const m = ox + OW / 2, half = /^(TM|CNT)/.test(o.op) ? 15 : /^(OUT|SET|RES|DIF)/.test(o.op) ? 9 : 30;
        s += line(reach * W, my, m - half, my, 'lead') + line(m + half, my, width - 1, my) + coil(o, m, my) +
          (showCm ? text(m, my + 17, cut(cm[o.args[0]] || '', 8), 'cm') : '');
      }
      s += '</g>';
    });
    for (const v of g.vl) { const [r, x] = v.split(',').map(Number); s += line(x * W, r * H + MY, x * W, r * H + MY + H, 'vl'); }
    return `<svg viewBox="0 0 ${width} ${h}" style="max-width:${Math.round(width * zoom)}px">${s}</svg>`;
  }
  function draw() {
    sync();
    const C = cols(), rungs = grid().rungs;
    root.classList.toggle('two', two && zoom === 1);
    root.innerHTML = rungs.map((g, n) => {
      const err = errors.find(e => e.n === n), isNew = n === rungs.length - 1;
      const body = g.raw ? `<pre>${esc(g.raw.join('\n'))}</pre><small>グリッド編集不可(ニモニック欄で編集)</small>` : rungSvg(g, n, C);
      return `<div class="rung${err ? ' bad' : ''}${sel?.n === n && sel.at === null ? ' picked' : ''}"><button class="gutter" data-n="${n}" aria-label="回路${n + 1}を選択">${isNew ? '＊' : n + 1}</button><div class="body">${body}${err ? `<div class="err">⚠ ${err.msg}</div>` : ''}</div></div>`;
    }).join('');
    drawBar();
  }
  function rowAction(n, a) {
    if (a === 'save') {
      const g = grid().rungs[n], res = compileRung(g);
      if (res.error || !res.lines.length) return;
      const il = res.lines.map(l => l.t).join('\n'), cm = state().cm;
      const used = Object.fromEntries(il.split(/\s+/).filter(d => cm[d]).map(d => [d, cm[d]]));
      const out = g.out?.find(Boolean)?.args[0];
      return onSave(cm[out] || out || '回路', il, used);
    }
    const to = a === 'up' ? n - 1 : a === 'down' ? n + 1 : n;
    if (to < 0 || to >= grid().rungs.length - 1) return;
    change(G => {
      if (a === 'row') { G.rungs[n].rows.push([]); G.rungs[n].out.push(null); }
      if (a === 'del') G.rungs.splice(n, 1);
      if (a === 'copy') G.rungs.splice(n + 1, 0, structuredClone(G.rungs[n]));
      if (a === 'up' || a === 'down') [G.rungs[n], G.rungs[to]] = [G.rungs[to], G.rungs[n]];
      sel = a === 'del' ? null : { n: to, at: null };
    });
  }
  // 選んだ回路を言葉の指示で直す
  async function revise(n, want) {
    const g = grid().rungs[n], res = compileRung(g);
    const il = g.raw ? g.raw.join('\n') : res.lines.map(l => l.t).join('\n');
    const before = state().text;
    busy = true; note = '作成中…'; drawBar();
    try {
      const out = await onRevise(il, want);
      if (state().text !== before) throw new Error('作成中に回路が変わったため適用しませんでした');
      busy = false; note = out.note || '置き換えました(↶で戻せます)';
      change(G => {
        for (const [d, c] of Object.entries(out.cm)) state().cm[d] ??= c;
        const made = fromText(out.il + '\n').rungs;
        G.rungs.splice(n, n === G.rungs.length - 1 ? 0 : 1, ...made);
        sel = { n, at: null };
      });
    } catch (e) { busy = false; note = e.message || 'AIの実行に失敗しました'; drawBar(); }
  }
  function devices(filter) {
    const cm = state().cm;
    const used = grid().rungs.flatMap(g => g.raw ? [] : [...g.rows.flat().filter(c => c?.d).map(c => c.d), ...g.out.filter(Boolean).map(o => o.args[0])]);
    return [...new Set([...Object.keys(cm), ...used, 'R000', 'R001', 'R002', 'MR000', 'MR001', 'T0', 'T1', 'C0', 'R500', 'R501'])].filter(d => d && filter.test(d)).sort();
  }
  const cellOf = () => { if (!sel?.at) return null; const g = grid().rungs[sel.n]; if (!g || g.raw) return null; const [a, b] = sel.at.split(','); return a === 'o' ? { g, r: +b, o: g.out[+b] } : { g, r: +a, c: +b, cell: g.rows[+a]?.[+b] }; };
  function drawBar() {
    const el = (tag, props, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
    const view = (label, title, on, fn) => el('button', { textContent: label, title, ariaLabel: title, className: on ? 'on' : '', onclick: () => { fn(); draw(); } });
    const tools = el('div', { className: 'row tools' }, ...TOOLS.map(([id, icon, name]) => el('button', { textContent: icon, title: name, ariaLabel: name, className: tool === id ? 'on' : '', ariaPressed: tool === id, onclick: () => { tool = id; drawBar(); } })),
      el('span', { className: 'gap' }),
      view('💬', 'コメント表示', showCm, () => { showCm = !showCm; keep('kv-cm', showCm ? '1' : '0'); }),
      view('◫', '2列表示', two, () => { two = !two; keep('kv-two', two ? '1' : '0'); if (two) zoom = 1; keep('kv-zoom', zoom); }),
      view('🔍', '拡大', zoom > 1, () => { zoom = zoom > 1 ? 1 : 1.6; keep('kv-zoom', zoom); }));
    const prop = el('div', { className: 'row prop' });
    const t = cellOf();
    const chips = (list, value, pick) => {
      const input = el('input', { size: 7, placeholder: '他のデバイス', ariaLabel: 'デバイス名' });
      input.onchange = () => { const d = input.value.trim().toUpperCase(); if (/^[A-Z]+\d+$/.test(d)) pick(d); };
      return [...list.map(d => el('button', { textContent: state().cm[d] ? `${d} ${state().cm[d]}` : d, className: d === value ? 'on' : '', onclick: () => pick(d) })), input];
    };
    const comment = d => {
      const i = el('input', { size: 9, value: state().cm[d] || '', placeholder: 'コメント', ariaLabel: 'コメント' });
      i.onchange = () => commit(() => { if (i.value) state().cm[d] = i.value; else delete state().cm[d]; });
      return i;
    };
    if (sel && sel.at === null && grid().rungs[sel.n]) {
      const n = sel.n, g = grid().rungs[n], isNew = n === grid().rungs.length - 1;
      const act = (icon, name, a) => el('button', { textContent: icon, title: name, ariaLabel: name, onclick: () => rowAction(n, a) });
      const input = el('input', { placeholder: isNew ? '作りたい回路をAIに指示' : `回路${n + 1}への指示(例: 停止条件にR002を追加)`, ariaLabel: 'AIへの指示', style: 'flex:1;min-width:220px' });
      const go = el('button', { textContent: '✨', title: 'AIに指示', ariaLabel: 'AIに指示', disabled: busy });
      go.onclick = () => { if (input.value.trim() && !busy) revise(n, input.value.trim()); };
      input.onkeydown = e => { if (e.key === 'Enter' && !e.isComposing) go.click(); };
      prop.append(el('b', { textContent: isNew ? '新規' : `回路${n + 1}` }), ...(isNew ? [] : [g.raw ? '' : act('⤓', '行を追加', 'row'), act('↑', '上へ', 'up'), act('↓', '下へ', 'down'), act('⧉', '複製', 'copy'), g.raw ? '' : act('★', 'よく使う回路に保存', 'save'), act('🗑', '削除', 'del')]), input, go, note);
    } else if (t?.cell && !t.cell.w) {
      prop.append(...chips(devices(/^(R|MR|T|C|CR)\d/), t.cell.d, d => { last.contact = d; change(() => { cellOf().cell.d = d; }); }), comment(t.cell.d));
    } else if (t?.o) {
      const o = t.o, kind = o.op;
      const set = fn => change(() => fn(cellOf().o));
      const sel_ = el('select', { ariaLabel: '出力の種類' }, ...[...new Set([...OUTS, kind])].map(v => new Option(v, v, false, v === kind)));
      sel_.onchange = () => set(x => {
        x.op = sel_.value;
        const d = x.op === 'TMR' ? 'T0' : x.op === 'CNT' ? 'C0' : /^[TC]\d/.test(x.args[0]) ? 'R500' : x.args[0];
        x.args = x.op === 'TMR' ? [d, '#10'] : x.op === 'CNT' ? [d, '#3', 'R000'] : [d];
      });
      const filter = kind === 'TMR' ? /^T\d/ : kind === 'CNT' ? /^C\d/ : kind === 'RES' ? /^(R|MR|T|C)\d/ : /^(R|MR)\d/;
      prop.append(sel_, ...chips(devices(filter), o.args[0], d => { last.out = d; set(x => x.args[0] = d); }));
      if (/^#\d+$/.test(o.args[1] || '')) {
        const v = el('input', { type: 'number', min: 1, value: o.args[1].slice(1), ariaLabel: '設定値', style: 'width:5em' });
        v.onchange = () => set(x => x.args[1] = '#' + Math.max(1, Math.floor(+v.value) || 1));
        prop.append(v, kind === 'CNT' ? '回' : '(設定値)');
      }
      if (kind === 'CNT') {
        const s = el('select', { ariaLabel: '数える入力' }, ...devices(/^(R|MR)\d/).map(d => new Option(`入力 ${d}`, d, false, d === o.args[2])));
        s.onchange = () => set(x => x.args[2] = s.value); prop.append(s);
      }
      prop.append(comment(o.args[0]));
    }
    bar.replaceChildren(tools, prop);
  }
  root.addEventListener('click', e => {
    const b = e.target.closest('button.gutter');
    if (b) { const n = +b.dataset.n; sel = sel?.n === n && sel.at === null ? null : { n, at: null }; note = ''; return draw(); }
    const cell = e.target.closest('.cell'); if (!cell) return;
    const n = +cell.dataset.n, at = cell.dataset.at, [a, c] = at.split(',');
    sel = { n, at };
    const isOut = a === 'o';
    if (tool === 'sel') return draw();
    if (tool === 'vl') {
      if (isOut) return;
      const box = cell.getBoundingClientRect(), x = +c + (e.clientX > box.left + box.width / 2 ? 1 : 0);
      if (!x) return;
      return change(G => {
        const g = G.rungs[n], key = `${a},${x}`, i = g.vl.indexOf(key);
        if (i >= 0) g.vl.splice(i, 1);
        else { g.vl.push(key); if (+a + 1 >= g.rows.length) { g.rows.push([]); g.out.push(null); } }
      });
    }
    const t = cellOf();
    if (tool === 'del') {
      return change(() => {
        if (isOut) t.g.out[t.r] = null; else t.g.rows[t.r][t.c] = null;
        // 使わなくなった末尾の行を詰める
        const g = t.g;
        while (g.rows.length > 1 && !g.out.at(-1) && g.rows.at(-1).every(x => !x) && !g.vl.some(v => +v.split(',')[0] === g.rows.length - 2)) { g.rows.pop(); g.out.pop(); }
      });
    }
    if (tool === 'out') { if (!isOut) return; return change(() => { t.g.out[t.r] ??= { op: 'OUT', args: [last.out] }; }); }
    if (isOut) return draw();
    change(() => { t.g.rows[t.r][t.c] = tool === 'wire' ? { w: true } : { k: tool, d: t.cell?.d || last.contact }; });
  });
  return {
    draw,
    add(mnemonic) { change(G => { const made = fromText(mnemonic).rungs; G.rungs.splice(G.rungs.length - 1, 0, ...made); }); },
    invalid: () => errors.length,
    // 通電中の行をセルに反映する
    show(lines) {
      const on = new Set();
      map.forEach((m, i) => { if (m && lines.has(String(i))) on.add(`${m.n}|${m.at}`); });
      root.querySelectorAll('.cell').forEach(e => e.classList.toggle('on', on.has(`${e.dataset.n}|${e.dataset.at}`)));
    },
    selectLine(i) { const m = map[i]; if (!m) return; tool = 'sel'; sel = m; draw(); root.querySelector('.cell.sel')?.scrollIntoView({ block: 'center' }); },
  };
}
