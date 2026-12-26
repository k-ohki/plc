// ラダー図の描画と編集。画面の実寸で描くので、文字は拡大縮小されない
import { COLS, emptyRung, isEmpty, fromText, toText, lineMap, compileRung } from './logic/grid.js';
import { $, el, iconButton } from './dom.js';
import { icon } from './icons.js';

export const TOOLS = [['select', '選択'], ['A', 'a接点'], ['B', 'b接点'], ['P', '立上り'], ['F', '立下り'], ['wire', '横線'], ['vl', '縦線'], ['out', '出力'], ['del', '消去']];
// 出力の種類: [表示名, 命令, 引数の初期値]
const OUTS = [['コイル OUT', 'OUT', ['Y0']], ['SET', 'SET', ['M0']], ['RST', 'RST', ['M0']], ['PLS', 'PLS', ['M0']], ['PLF', 'PLF', ['M0']], ['タイマ', 'OUT', ['T0', 'K10']], ['カウンタ', 'OUT', ['C0', 'K3']], ['ALTP', 'ALTP', ['M0']], ['MOV', 'MOV', ['K0', 'D0']], ['INCP', 'INCP', ['D0']], ['ADDP', 'ADDP', ['D0', 'K1', 'D0']], ['SUBP', 'SUBP', ['D0', 'K1', 'D0']]];
const CMPS = ['=', '<>', '>', '>=', '<', '<='];
const GLYPH = { '<>': '≠', '>=': '≥', '<=': '≤' };
const GUTTER = 32, MIN_COLUMN = 360;
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const cut = (s, n) => s.length > n ? s.slice(0, n - 1) + '…' : s;
const path = (d, cls = '') => `<path class="${cls}" d="${d}"/>`;
const text = (x, y, s, cls) => `<text x="${x}" y="${y}" class="${cls}">${esc(s)}</text>`;
// 配線は接続点(行r, 列x)を持たせ、通電を色で示せるようにする
const wire = (d, r, x) => `<path class="wire" data-r="${r}" data-x="${x}" d="${d}"/>`;

const current = (x, y, d) => `<text x="${x}" y="${y + 20}" class="value" data-d="${esc(d)}">0</text>`;
const isTimer = o => /^OUT/.test(o.op) && /^(T|ST)\d/.test(o.args[0] || '');
const isCounter = o => o.op === 'OUT' && /^C\d/.test(o.args[0] || '');
const isWord = o => /^(MOV|INC|DEC|ADD|SUB|MUL|DIV)P?$/.test(o.op);
// コイルの下に現在値を出す命令。その行は高さを広げる
const hasValue = o => isTimer(o) || isCounter(o) || isWord(o), VALUE_H = 15;
const boxText = o => o.args.join(' ');
const isBox = o => !isTimer(o) && !isCounter(o) && !/^(OUT|SET|RST|PLS|PLF)$/.test(o.op);
const boxWidth = o => Math.max(o.op.length, boxText(o).length) * 6 + 12;

// 出力は記号で描く。コイルの中は S / R / ↑ / ↓ / 設定値。応用命令は枠に命令とオペランドを書く
function coil(o, x, y) {
  const [d = '', v = ''] = o.args;
  if (isBox(o)) {
    const half = boxWidth(o) / 2;
    return { half, svg: `<rect class="sym" x="${x - half}" y="${y - 8}" width="${half * 2}" height="16" rx="3"/>` + text(x, y - 12, o.op, 'dev') + text(x, y + 3.5, boxText(o), 'in') + (isWord(o) ? current(x, y, o.args.at(-1)) : '') };
  }
  // タイマ・カウンタは角丸の枠(中は設定値)、それ以外は丸いコイル。現在値は下に出す
  const wide = isTimer(o) || isCounter(o), attr = `data-d="${esc(d)}"`;
  const inner = wide ? (o.op === 'OUTH' ? 'H ' : o.op === 'OUTHS' ? 'HS ' : '') + v : { SET: 'S', RST: 'R', PLS: '↑', PLF: '↓' }[o.op];
  const half = wide ? Math.max(16, inner.length * 3.2 + 5) : 9;
  const shape = wide ? `<rect class="coil" ${attr} x="${x - half}" y="${y - 8}" width="${half * 2}" height="16" rx="8"/>` : `<circle class="coil" ${attr} cx="${x}" cy="${y}" r="9"/>`;
  return { half, svg: shape + text(x, y - 12, d, 'dev') + (inner ? text(x, y + 3.5, inner, 'in') : '') + (wide ? current(x, y, d) : '') };
}

const key = d => d.toUpperCase().replace(/^([A-Z]+)0*(?=\d)/, '$1');

export function createLadder({ root, state, commit, onSave, onRevise, readonly = false }) {
  let tool = 'select', sel = null, map = [], errors = [], live = new Set(), values = new Map(), active = new Set();
  let showComments = false, density = 'auto', busy = false, note = '', locked = false;
  const last = { contact: 'X0', out: 'Y0' };
  const grid = () => state().grid;

  function sync() {
    const S = state();
    if (!S.grid || S.grid.src !== S.text) { S.grid = { ...fromText(S.text), src: S.text }; sel = null; }
    const rungs = S.grid.rungs;
    if (!readonly && (!rungs.length || !isEmpty(rungs.at(-1)))) rungs.push(emptyRung());
    ({ map, errors } = lineMap(S.grid, S.text));
  }
  const change = fn => commit(() => { fn(grid()); const t = toText(grid()).text; state().text = t; grid().src = t; });

  // 画面に合わせて、列数・マスの幅・行の高さを決める
  function measure() {
    const rungs = grid().rungs;
    const used = Math.max(0, ...rungs.flatMap(g => g.raw ? [] : g.rows.map(r => r.length)));
    const n = Math.max(8, Math.min(COLS, used + 2), used);
    // 末尾の空の回路は数えない
    const rows = rungs.reduce((a, g) => a + (g.raw ? g.raw.length : isEmpty(g) ? 0 : g.rows.length + 0.4 * g.out.filter(o => o && hasValue(o)).length), 0);
    const width = root.clientWidth - 16, height = root.clientHeight - 16, low = showComments ? 44 : 34, min = low + 2;
    const max = Math.max(1, Math.min(3, Math.floor(width / MIN_COLUMN)));
    const columns = readonly ? 1 : rows * min <= height ? 1 : max;
    const room = readonly || !height ? min : Math.floor(height * columns / (rows + 1));
    const H = density === 'large' ? min + 14 : Math.max(low, Math.min(min + 10, room));
    const column = (width - (columns - 1) * 16) / columns;
    // 応用命令の枠が入る幅を確保する
    const boxes = rungs.flatMap(g => g.raw ? [] : g.out.filter(o => o && isBox(o)).map(o => boxWidth(o) + 12));
    const OW = Math.max(column < 440 ? 56 : 80, ...boxes);
    const W = Math.max(30, Math.min(64, Math.floor((column - GUTTER - OW) / n)));
    return { n, W, H, OW, columns };
  }

  function rungSvg(g, index, { n, W, H, OW }) {
    const cm = state().cm, width = n * W + OW, MY = showComments ? H - 22 : H - 11;
    const extra = g.rows.map((_, r) => g.out[r] && hasValue(g.out[r]) ? VALUE_H : 0);
    const top = extra.reduce((list, e) => [...list, list.at(-1) + H + e], [0]), height = top.at(-1);
    let s = path(`M1 0V${height}M${width - 1} 0V${height}`, 'bus');
    g.rows.forEach((row, r) => {
      const y = top[r], my = y + MY, tall = H + extra[r];
      const cellGroup = (at, x, w, body, extra = '') =>
        `<g class="cell${extra}${sel?.n === index && sel.at === at ? ' sel' : ''}" data-n="${index}" data-at="${at}"><rect x="${x}" y="${y}" width="${w}" height="${tall}" rx="4"/>${body}</g>`;
      for (let c = 0; c < n; c++) {
        const x = c * W, cell = row[c], m = x + W / 2;
        let body = '';
        if (cell?.w) body = wire(`M${x} ${my}h${W}`, r, c);
        else if (cell?.k === 'CMP') {
          // 比較接点: 上に1つ目の値、枠の中に比較記号と2つ目の値
          const inner = (GLYPH[cell.cmp] || cell.cmp) + cell.args[1], half = Math.min(W / 2 - 1, inner.length * 3 + 3);
          body = `<rect class="state" x="${m - half}" y="${my - 7}" width="${half * 2}" height="14"/>` + wire(`M${x} ${my}H${m - half}`, r, c) + wire(`M${m + half} ${my}H${x + W}`, r, c + 1) +
            path(`M${m - half + 3} ${my - 8}h-3v16h3M${m + half - 3} ${my - 8}h3v16h-3`, 'sym') + text(m, my + 3.5, inner, 'in') + text(m, my - 11, cell.args[0], 'dev') +
            (showComments ? text(m, my + 18, cut(cm[cell.args[0]] || '', Math.floor((W - 4) / 10)), 'cm') : '');
        } else if (cell) {
          body = `<rect class="state" x="${m - 5}" y="${my - 6}" width="10" height="12"/>` + wire(`M${x} ${my}H${m - 5}`, r, c) + wire(`M${m + 5} ${my}H${x + W}`, r, c + 1) + path(`M${m - 5} ${my - 8}v16M${m + 5} ${my - 8}v16`, 'sym') +
            (cell.k === 'B' ? path(`M${m - 9} ${my + 7}L${m + 9} ${my - 7}`, 'sym') : '') +
            (cell.k === 'P' || cell.k === 'F' ? text(m, my + 4, cell.k === 'P' ? '↑' : '↓', 'in') : '') +
            text(m, my - 11, cell.d, 'dev') + (showComments ? text(m, my + 18, cut(cm[cell.d] || '', Math.floor((W - 4) / 10)), 'cm') : '');
        }
        s += cellGroup(`${r},${c}`, x, W, body);
      }
      const o = g.out[r], ox = n * W;
      let body = '';
      if (o) {
        let reach = 0;
        row.forEach((c, x) => { if (c) reach = x + 1; });
        for (const v of g.vl) { const [vr, vx] = v.split(',').map(Number); if (vr === r || vr === r - 1) reach = Math.max(reach, vx); }
        const m = ox + OW / 2, c = coil(o, m, my);
        body = wire(`M${reach * W} ${my}H${m - c.half}`, r, reach) + path(`M${m + c.half} ${my}H${width - 1}`) + c.svg +
          (showComments ? text(m, my + 18 + extra[r], cut(cm[o.args[0]] || '', 8), 'cm') : '');
      }
      s += cellGroup(`o,${r}`, ox, OW, body, ' out');
    });
    for (const v of g.vl) { const [r, x] = v.split(',').map(Number); s += wire(`M${x * W} ${top[r] + MY}V${(top[r + 1] ?? top[r] + H) + MY}`, r, x); }
    return `<svg data-rung="${index}" class="rung-svg${W < 40 ? ' narrow' : ''}" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${s}</svg>`;
  }

  function draw() {
    sync();
    const m = measure(), rungs = grid().rungs;
    // 段組みは内側の要素で行う(スクロール枠を段組みにすると横に列があふれる)
    root.innerHTML = `<div class="sheet" style="column-count:${m.columns}">` + rungs.map((g, i) => {
      const err = errors.find(e => e.n === i), isNew = !readonly && i === rungs.length - 1;
      const body = g.raw ? `<pre>${g.raw.map((t, k) => `<span data-n="${i}" data-at="raw,${k}">${esc(t)}</span><em></em>`).join('\n')}</pre>` : rungSvg(g, i, m);
      return `<div class="rung${err ? ' bad' : ''}${isNew ? ' new' : ''}${sel?.n === i && sel.at === null ? ' picked' : ''}">` +
        (readonly ? '' : `<button type="button" class="gutter" data-n="${i}" aria-label="${isNew ? '新しい回路' : `回路${i + 1}`}を選択">${isNew ? '+' : i + 1}</button>`) +
        `<div class="body">${body}${err ? `<div class="err">${esc(err.msg)}</div>` : ''}</div></div>`;
    }).join('') + '</div>';
    paint();
    popover();
  }
  // 左の母線から電気が届いている接続点を求める
  function powered(g, conducts) {
    const links = new Map();
    const link = (a, b) => { for (const [x, y] of [[a, b], [b, a]]) { if (!links.has(x)) links.set(x, []); links.get(x).push(y); } };
    const node = (r, x) => x ? `${r},${x}` : 'bus';
    g.rows.forEach((row, r) => row.forEach((c, x) => { if (c && (c.w || conducts(`${r},${x}`))) link(node(r, x), node(r, x + 1)); }));
    for (const v of g.vl) { const [r, x] = v.split(',').map(Number); link(node(r, x), node(r + 1, x)); }
    const seen = new Set(['bus']);
    for (const a of seen) for (const b of links.get(a) || []) seen.add(b);
    return { has: (r, x) => seen.has(node(r, x)) };
  }
  // モニタ: 導通中の接点、電気が届いた配線、ONのコイル、現在値を反映する
  function paint() {
    if (!locked) return; // 編集中は通電を表示しない
    const conducting = new Set(), coils = new Set();
    map.forEach((m, i) => { if (m && live.has(String(i))) (m.at.startsWith('o,') ? coils : conducting).add(`${m.n}|${m.at}`); });
    for (const e of root.querySelectorAll('.cell')) {
      const k = `${e.dataset.n}|${e.dataset.at}`;
      e.classList.toggle('on', conducting.has(k) || coils.has(k));
    }
    for (const svg of root.querySelectorAll('.rung-svg')) {
      const i = svg.dataset.rung, g = grid().rungs[i];
      if (!g || g.raw) continue;
      const power = powered(g, at => conducting.has(`${i}|${at}`));
      for (const w of svg.querySelectorAll('.wire')) w.classList.toggle('flow', power.has(+w.dataset.r, +w.dataset.x));
    }
    // コイルの塗り = デバイスがON。現在値は停止中も常に表示する
    for (const e of root.querySelectorAll('.coil[data-d]')) e.classList.toggle('lit', active.has(key(e.dataset.d)));
    for (const t of root.querySelectorAll('.value')) t.textContent = values.get(key(t.dataset.d))?.text ?? '0';
    for (const e of root.querySelectorAll('pre span')) {
      e.classList.toggle('on', conducting.has(`${e.dataset.n}|${e.dataset.at}`) || coils.has(`${e.dataset.n}|${e.dataset.at}`));
      const found = e.textContent.split(/\s+/).slice(1).filter(d => values.has(key(d))).map(d => `${d}=${values.get(key(d)).text}`);
      e.nextElementSibling.textContent = found.join(' ');
    }
  }

  // ---- 選択した部品・回路の操作(その場に出す) ----
  function close() { if (!sel) return; sel = null; note = ''; draw(); }
  function cellOf() {
    if (!sel?.at) return null;
    const g = grid().rungs[sel.n]; if (!g || g.raw) return null;
    const [a, b] = sel.at.split(',');
    return a === 'o' ? { g, r: +b, o: g.out[+b] } : { g, r: +a, c: +b, cell: g.rows[+a]?.[+b] };
  }
  function devices(filter) {
    const used = grid().rungs.flatMap(g => g.raw ? [] : [...g.rows.flat().filter(c => c?.d).map(c => c.d), ...g.out.filter(Boolean).flatMap(o => o.args)]);
    return [...new Set([...Object.keys(state().cm), ...used, 'X0', 'X1', 'X2', 'M0', 'M1', 'T0', 'T1', 'C0', 'D0', 'Y0', 'Y1'])]
      .filter(d => d && filter.test(d)).sort();
  }
  function chips(list, value, pick) {
    const other = el('input', { size: 8, placeholder: '他のデバイス', 'aria-label': 'デバイス名' });
    other.onchange = () => { const d = other.value.trim().toUpperCase(); if (/^[A-Z]+\d+$/.test(d)) pick(d); };
    return el('div', { className: 'chips' }, ...list.map(d => el('button', { type: 'button', className: d === value ? 'on' : '', onclick: () => pick(d) },
      el('b', { textContent: d }), state().cm[d] ? el('small', { textContent: state().cm[d] }) : null)), other);
  }
  function commentInput(d) {
    const i = el('input', { value: state().cm[d] || '', placeholder: `${d} のコメント`, 'aria-label': 'コメント', className: 'wide' });
    i.onchange = () => commit(() => { if (i.value) state().cm[d] = i.value; else delete state().cm[d]; });
    return i;
  }
  function rungPanel(i) {
    const g = grid().rungs[i], isNew = i === grid().rungs.length - 1;
    const act = (name, label, a) => iconButton(name, label, () => rowAction(i, a));
    const input = el('input', { placeholder: isNew ? '作りたい回路をAIに伝える' : '例: 停止条件にX2を追加', 'aria-label': 'AIへの指示', className: 'grow' });
    const go = iconButton('send', 'AIに指示', () => { if (input.value.trim() && !busy) revise(i, input.value.trim()); }, { disabled: busy, className: 'icon primary' });
    input.onkeydown = e => { if (e.key === 'Enter' && !e.isComposing) go.click(); };
    return [
      el('header', {}, el('strong', { textContent: isNew ? '新しい回路' : `回路 ${i + 1}` }), iconButton('close', '閉じる', close)),
      isNew ? null : el('div', { className: 'actions' }, g.raw ? null : act('rowAdd', '行を追加', 'row'), act('moveUp', '上へ', 'up'), act('moveDown', '下へ', 'down'),
        act('copy', '複製', 'copy'), g.raw ? null : act('star', 'よく使う回路に保存', 'save'), act('trash', '削除', 'del')),
      el('div', { className: 'line' }, input, go),
      note ? el('p', { textContent: note, role: 'status' }) : null,
    ];
  }
  // 値やデバイスを直接入力する欄
  function field(value, label, apply) {
    const i = el('input', { value, size: 6, 'aria-label': label });
    i.onchange = () => { const v = i.value.trim().toUpperCase(); if (/^(K-?\d+|H[0-9A-F]+|[A-Z]+\d+)$/.test(v)) apply(v); else i.value = value; };
    return i;
  }
  function partPanel(t) {
    if (t.cell?.k === 'CMP') {
      const set = fn => change(() => fn(cellOf().cell));
      const select = el('select', { 'aria-label': '比較の種類' }, ...CMPS.map(v => new Option(GLYPH[v] || v, v, false, v === t.cell.cmp)));
      select.onchange = () => set(c => c.cmp = select.value);
      return [
        el('header', {}, el('strong', { textContent: '比較接点' }), iconButton('close', '閉じる', close)),
        el('div', { className: 'line' }, field(t.cell.args[0], '比較する値1', v => set(c => c.args[0] = v)), select, field(t.cell.args[1], '比較する値2', v => set(c => c.args[1] = v))),
        el('button', { type: 'button', textContent: '接点に戻す', onclick: () => change(() => { t.g.rows[t.r][t.c] = { k: 'A', d: last.contact }; }) }),
        commentInput(t.cell.args[0]),
      ];
    }
    if (t.cell && !t.cell.w) return [
      el('header', {}, el('strong', { textContent: '接点' }), iconButton('close', '閉じる', close)),
      el('div', { className: 'segment' }, ...['A', 'B', 'P', 'F'].map(k => iconButton(k, TOOLS.find(x => x[0] === k)[1], () => change(() => { cellOf().cell.k = k; }), { className: `icon${t.cell.k === k ? ' on' : ''}` })),
        el('button', { type: 'button', textContent: '比較', onclick: () => change(() => { t.g.rows[t.r][t.c] = { k: 'CMP', cmp: '=', args: ['D0', 'K1'] }; }) })),
      chips(devices(/^(X|Y|M|L|B|S|T|ST|C|SM)\d/), t.cell.d, d => { last.contact = d; change(() => { cellOf().cell.d = d; }); }),
      commentInput(t.cell.d),
    ];
    if (!t.o) return null;
    const o = t.o, set = fn => change(() => fn(cellOf().o));
    const type = OUTS.findIndex(x => isTimer(o) ? x[0] === 'タイマ' : isCounter(o) ? x[0] === 'カウンタ' : x[1] === o.op && x[2].length === o.args.length);
    const select = el('select', { 'aria-label': '出力の種類' }, ...(type < 0 ? [new Option(o.op, -1, true, true)] : []), ...OUTS.map((x, k) => new Option(x[0], k, false, k === type)));
    select.onchange = () => set(x => {
      const [, op, args] = OUTS[+select.value];
      // コイルの仲間どうしならデバイスを引き継ぐ
      const keepDevice = args.length === 1 && x.args.length === 1 && /^(Y|M)\d/.test(x.args[0]);
      x.op = op; x.args = keepDevice ? [x.args[0]] : [...args];
    });
    const header = el('header', {}, el('strong', { textContent: '出力' }), iconButton('close', '閉じる', close));
    if (isWord(o)) return [header,
      el('div', { className: 'line' }, select, ...o.args.map((v, k) => field(v, `オペランド${k + 1}`, n => set(x => x.args[k] = n)))),
      commentInput(o.args.at(-1))];
    const filter = isTimer(o) ? /^(T|ST)\d/ : isCounter(o) ? /^C\d/ : o.op === 'RST' ? /^(Y|M|T|ST|C|D)\d/ : /^(Y|M|L|B|S)\d/;
    const extra = isTimer(o) || isCounter(o) ? [field(o.args[1], '設定値', v => set(x => x.args[1] = v)), el('span', { textContent: isCounter(o) ? '回' : o.op === 'OUTH' ? '×10ms' : o.op === 'OUTHS' ? '×1ms' : '×100ms' })] : [];
    return [header,
      el('div', { className: 'line' }, select, ...extra),
      chips(devices(filter), o.args[0], d => { last.out = d; set(x => x.args[0] = d); }),
      commentInput(o.args[0]),
    ];
  }
  function popover() {
    if (readonly) return;
    const pop = $('pop');
    let parts = null, anchor = null;
    if (sel && grid().rungs[sel.n]) {
      if (sel.at === null) { parts = rungPanel(sel.n); anchor = root.querySelector(`.gutter[data-n="${sel.n}"]`); }
      else if (tool === 'select') {
        const t = cellOf();
        if (t) { parts = partPanel(t); anchor = root.querySelector(`.cell[data-n="${sel.n}"][data-at="${sel.at}"]`); }
      }
    }
    pop.hidden = !parts || !anchor;
    if (pop.hidden) return;
    pop.replaceChildren(...parts.filter(Boolean));
    // 選んだものを隠さない位置に置く
    const a = anchor.getBoundingClientRect(), w = pop.offsetWidth, h = pop.offsetHeight;
    const below = a.bottom + 8 + h <= innerHeight - 8;
    const top = below ? a.bottom + 8 : Math.max(8, a.top - h - 8);
    const overlap = !below && a.top - h - 8 < 8;
    const left = overlap ? (a.right + 8 + w <= innerWidth ? a.right + 8 : a.left - w - 8) : a.left;
    pop.style.top = `${top}px`;
    pop.style.left = `${Math.max(8, Math.min(left, innerWidth - w - 8))}px`;
  }

  function rowAction(i, a) {
    if (a === 'save') {
      const g = grid().rungs[i], res = compileRung(g);
      if (res.error || !res.lines.length) return;
      const il = res.lines.map(l => l.t).join('\n'), cm = state().cm;
      const out = g.out.find(Boolean)?.args[0];
      return onSave(cm[out] || out || '回路', il, Object.fromEntries(il.split(/\s+/).filter(d => cm[d]).map(d => [d, cm[d]])));
    }
    const to = a === 'up' ? i - 1 : a === 'down' ? i + 1 : i;
    if (to < 0 || to >= grid().rungs.length - 1) return;
    change(G => {
      if (a === 'row') { G.rungs[i].rows.push([]); G.rungs[i].out.push(null); }
      if (a === 'del') G.rungs.splice(i, 1);
      if (a === 'copy') G.rungs.splice(i + 1, 0, structuredClone(G.rungs[i]));
      if (a === 'up' || a === 'down') [G.rungs[i], G.rungs[to]] = [G.rungs[to], G.rungs[i]];
      sel = a === 'del' ? null : { n: to, at: null };
    });
  }
  // 選んだ回路を言葉の指示で直す
  async function revise(i, want) {
    const g = grid().rungs[i], res = compileRung(g);
    const il = g.raw ? g.raw.join('\n') : res.lines.map(l => l.t).join('\n');
    const before = state().text;
    busy = true; note = '作成中…'; popover();
    try {
      const out = await onRevise(il, want);
      if (state().text !== before) throw new Error('作成中に回路が変わったため適用しませんでした');
      busy = false; note = out.note || '置き換えました(元に戻せます)';
      change(G => {
        for (const [d, c] of Object.entries(out.cm)) state().cm[d] ??= c;
        G.rungs.splice(i, i === G.rungs.length - 1 ? 0 : 1, ...fromText(out.il + '\n').rungs);
        sel = { n: i, at: null };
      });
    } catch (e) { busy = false; note = e.message || 'AIの実行に失敗しました'; popover(); }
  }

  if (!readonly) root.addEventListener('click', e => {
    if (locked) return; // モニタ中は編集しない
    const b = e.target.closest('button.gutter');
    if (b) { const i = +b.dataset.n; sel = sel?.n === i && sel.at === null ? null : { n: i, at: null }; note = ''; return draw(); }
    const cell = e.target.closest('.cell'); if (!cell) return close();
    const i = +cell.dataset.n, at = cell.dataset.at, [a, c] = at.split(','), isOut = a === 'o';
    sel = { n: i, at };
    if (tool === 'select') {
      const t = cellOf();
      if (!t || (!isOut && (!t.cell || t.cell.w)) || (isOut && !t.o)) sel = null;
      return draw();
    }
    if (tool === 'vl') {
      if (isOut) return draw();
      const box = cell.getBoundingClientRect(), x = +c + (e.clientX > box.left + box.width / 2 ? 1 : 0);
      if (!x) return draw();
      return change(G => {
        const g = G.rungs[i], key = `${a},${x}`, k = g.vl.indexOf(key);
        if (k >= 0) g.vl.splice(k, 1);
        else { g.vl.push(key); if (+a + 1 >= g.rows.length) { g.rows.push([]); g.out.push(null); } }
      });
    }
    const t = cellOf();
    if (!t) return draw();
    if (tool === 'del') return change(() => {
      if (isOut) t.g.out[t.r] = null; else t.g.rows[t.r][t.c] = null;
      const g = t.g;
      while (g.rows.length > 1 && !g.out.at(-1) && g.rows.at(-1).every(x => !x) && !g.vl.some(v => +v.split(',')[0] === g.rows.length - 2)) { g.rows.pop(); g.out.pop(); }
    });
    if (tool === 'out') { if (!isOut) return draw(); return change(() => { t.g.out[t.r] ??= { op: 'OUT', args: [last.out] }; }); }
    if (isOut) return draw();
    change(() => { t.g.rows[t.r][t.c] = tool === 'wire' ? { w: true } : { k: tool, d: t.cell?.d || last.contact }; });
  });

  return {
    draw, close,
    setTool(name) { tool = name; sel = null; draw(); },
    set locked(v) { locked = v; sel = null; draw(); },
    set comments(v) { showComments = v; draw(); }, get comments() { return showComments; },
    set density(v) { density = v; draw(); }, get density() { return density; },
    add(mnemonic) { change(G => { G.rungs.splice(G.rungs.length - 1, 0, ...fromText(mnemonic).rungs); }); },
    invalid: () => errors.length,
    show(lines, current = values, on = active) { live = lines; values = current; active = on; paint(); },
    selectLine(i) { const m = map[i]; if (!m) return; tool = 'select'; sel = m; draw(); root.querySelector('.cell.sel')?.scrollIntoView({ block: 'center' }); },
  };
}
