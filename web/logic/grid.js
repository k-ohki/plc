// グリッド回路のデータと、ニモニックとの相互変換。画面には依存しない。
// 回路 = { rows: [[cell|null]], out: [output|null], vl: ["行,列境界"] } または { raw: [行] }
import { parse, CONTACTS } from './mnm.js';
export const COLS = 12;
const NAMES = Object.fromEntries(Object.entries(CONTACTS).map(([name, [join, k]]) => [join + k, name]));
// セル1個分の命令。比較接点は {k:'CMP', cmp, args}
const inst = (join, c) => c.k === 'CMP' ? `${join}${c.cmp} ${c.args.join(' ')}` : `${NAMES[join + c.k]} ${c.d}`;
const BOX = /^(MOV|INC|DEC|ADD|SUB|MUL|DIV|ALT|ZRST)P?$|^MC$/;
const COIL = /^(OUT|OUTH|OUTHS|SET|RST|PLS|PLF)$/;
export const emptyRung = () => ({ rows: [[]], out: [null], vl: [] });
export const isEmpty = g => !g.raw && !g.vl.length && g.out.every(o => !o) && g.rows.every(r => r.every(c => !c));

// ---- ニモニック → グリッド ----
const isPlain = n => !n ? false : n.items ? n.items.every(isPlain) : n.cmp ? n.args.length === 2 : 'kind' in n && n.args.length === 1;
const width = n => !n.items ? 1 : n.items.map(width).reduce((a, b) => n.t === 's' ? a + b : Math.max(a, b), 0);
const height = n => !n.items ? 1 : n.items.map(height).reduce((a, b) => n.t === 's' ? Math.max(a, b) : a + b, 0);
function layoutRung(rung) {
  const branches = rung.branches;
  if (!branches.every(b => isPlain(b.cond) && b.outs.every(o => COIL.test(o.op) || BOX.test(o.op)))) return null;
  const g = { rows: [], out: [], vl: [] };
  const row = r => { while (g.rows.length <= r) { g.rows.push([]); g.out.push(null); } return g.rows[r]; };
  const down = (from, to, x) => { if (x > 0) for (let r = from; r < to; r++) if (!g.vl.includes(`${r},${x}`)) g.vl.push(`${r},${x}`); };
  function put(n, r, c) {
    if (!n.items) { row(r)[c] = n.cmp ? { k: 'CMP', cmp: n.cmp, args: [...n.args] } : { k: n.kind, d: n.args[0] }; return; }
    if (n.t === 's') { for (const k of n.items) { put(k, r, c); c += width(k); } return; }
    const w = width(n); let y = r, last = r;
    for (const k of n.items) {
      put(k, y, c);
      for (let x = c + width(k); x < c + w; x++) row(y)[x] = { w: true };
      last = y; y += height(k);
    }
    row(last); down(r, last, c); down(r, last, c + w);
  }
  const series = n => n.t === 's' ? n.items : [n];
  const lists = branches.map(b => series(b.cond));
  let n = 0;
  if (lists.length > 1) while (lists.every(l => l[n] && l[n] === lists[0][n])) n++;
  let c = 0;
  for (const item of lists[0].slice(0, n)) { put(item, 0, c); c += width(item); }
  let y = 0, prevTop = 0;
  branches.forEach((b, k) => {
    let x = c; const top = y; let h = 1;
    if (k) down(prevTop, top, c);
    for (const item of lists[k].slice(n)) { put(item, top, x); x += width(item); h = Math.max(h, height(item)); }
    row(top);
    b.outs.forEach((o, j) => {
      const oy = top + j; row(oy); down(top, oy, x);
      g.out[oy] = { op: o.op, args: [...o.args] };
    });
    prevTop = top;
    y = top + Math.max(h, b.outs.length);
  });
  return g;
}
export function fromText(text) {
  const model = parse(text), lines = text.replace(/\n+$/, '').split('\n');
  const end = lines.findIndex(l => /^\s*F?END\s*$/i.test(l));
  const stop = end < 0 ? lines.length : end;
  const first = model.rungs[0]?.from ?? stop;
  const rungs = model.rungs.map(r => {
    const bad = model.errors.some(e => e.i >= r.from && e.i <= r.to);
    return (!bad && layoutRung(r)) || { raw: lines.slice(r.from, r.to + 1) };
  });
  return { head: lines.slice(0, first), tail: lines.slice(stop), rungs };
}

// ---- グリッド → ニモニック ----
const sig = e => e.c ? inst('', e.c) : `${e.s ? 's' : 'p'}(${(e.s || e.p).map(sig)})`;
function emit(e) {
  if (e.c) return [{ t: inst('LD', e.c), at: e.at }];
  const [first, ...rest] = e.s || e.p, out = emit(first);
  for (const x of rest) {
    if (x.c) out.push({ t: inst(e.s ? 'AND' : 'OR', x.c), at: x.at });
    else out.push(...emit(x), { t: e.s ? 'ANB' : 'ORB' });
  }
  return out;
}
export function compileRung(g) {
  if (g.raw) return { lines: g.raw.map((t, k) => ({ t, at: `raw,${k}` })) };
  if (isEmpty(g)) return { lines: [] };
  const fail = (error, at) => ({ lines: [], error, at });
  // 接続点をまとめる。左母線はすべて同じ点
  const parent = {};
  const find = a => parent[a] === undefined || parent[a] === a ? a : (parent[a] = find(parent[a]));
  const union = (a, b) => { parent[find(a)] = find(b); };
  const node = (r, x) => x === 0 ? 'bus' : `${r},${x}`;
  const reach = g.rows.map(() => 0);
  g.rows.forEach((row, r) => row.forEach((c, x) => { if (c) { reach[r] = Math.max(reach[r], x + 1); if (c.w) union(node(r, x), node(r, x + 1)); } }));
  for (const v of g.vl) {
    const [r, x] = v.split(',').map(Number);
    union(node(r, x), node(r + 1, x));
    reach[r] = Math.max(reach[r], x); reach[r + 1] = Math.max(reach[r + 1] ?? 0, x);
  }
  let edges = [];
  g.rows.forEach((row, r) => row.forEach((c, x) => { if (c && !c.w) edges.push({ u: find(node(r, x)), v: find(node(r, x + 1)), e: { c, at: `${r},${x}` }, x }); }));
  const src = find('bus'), used = new Set(), outs = [];
  const closure = (start, from, to) => {
    const seen = new Set([start]);
    for (let grew = true; grew;) { grew = false; for (const e of edges) if (seen.has(e[from]) && !seen.has(e[to])) { seen.add(e[to]); grew = true; } }
    return seen;
  };
  for (let r = 0; r < g.out.length; r++) {
    const o = g.out[r]; if (!o) continue;
    const at = `o,${r}`, sink = find(node(r, reach[r]));
    if (sink === src) return fail('出力の前に接点がありません', at);
    const a = closure(src, 'u', 'v'), b = closure(sink, 'v', 'u');
    if (!a.has(sink)) return fail('出力が左の母線につながっていません', at);
    let sub = edges.filter(e => a.has(e.u) && b.has(e.v) && e.u !== sink);
    sub.forEach(e => used.add(e.e.at));
    sub = sub.map(e => ({ ...e }));
    // 直列と並列を1本になるまでまとめる
    for (let changed = true; changed;) {
      changed = false;
      for (let i = 0; i < sub.length && !changed; i++) {
        const same = sub.filter(e => e.u === sub[i].u && e.v === sub[i].v);
        if (same.length > 1) {
          sub = sub.filter(e => !same.includes(e));
          sub.push({ u: same[0].u, v: same[0].v, e: { p: same.flatMap(s => s.e.p || [s.e]) } });
          changed = true;
        }
      }
      for (const e of sub) {
        if (changed || e.v === sink) continue;
        const into = sub.filter(x => x.v === e.v), from = sub.filter(x => x.u === e.v);
        if (into.length === 1 && from.length === 1) {
          sub = sub.filter(x => x !== e && x !== from[0]);
          sub.push({ u: e.u, v: from[0].v, e: { s: [e.e, from[0].e].flatMap(x => x.s || [x]) } });
          changed = true;
        }
      }
    }
    if (sub.length !== 1 || sub[0].u !== src) return fail('この縦線のつなぎ方はニモニックにできません(橋渡しの形)', at);
    const [name, ...args] = [o.op, ...o.args];
    if (!args[0]) return fail('出力のデバイスが未設定です', at);
    outs.push({ expr: sub[0].e, line: { t: [name, ...args].join(' '), at } });
  }
  const loose = edges.find(e => !used.has(e.e.at));
  if (!outs.length) return fail('出力がありません');
  if (loose) return fail('どの出力にもつながらない接点があります', loose.e.at);
  // 共通する前半はMPSで分岐する
  const lists = outs.map(o => o.expr.s || [o.expr]);
  const same = lists.every(l => sig(outs[0].expr) === sig(l.length > 1 ? { s: l } : l[0]));
  if (same) return { lines: [...emit(outs[0].expr), ...outs.map(o => o.line)] };
  let n = 0;
  while (lists.every(l => l[n] && sig(l[n]) === sig(lists[0][n]))) n++;
  const lines = [];
  if (n) {
    lines.push(...emit(n > 1 ? { s: lists[0].slice(0, n) } : lists[0][0]));
    outs.forEach((o, k) => {
      lines.push({ t: k === 0 ? 'MPS' : k === outs.length - 1 ? 'MPP' : 'MRD' });
      for (const x of lists[k].slice(n)) {
        if (x.c) lines.push({ t: inst('AND', x.c), at: x.at });
        else lines.push(...emit(x), { t: 'ANB' });
      }
      lines.push(o.line);
    });
  } else outs.forEach(o => lines.push(...emit(o.expr), o.line));
  return { lines };
}
export function toText(grid) {
  const all = [...grid.head], map = [], errors = [];
  grid.rungs.forEach((g, n) => {
    const res = compileRung(g);
    if (res.error) errors.push({ n, msg: res.error, at: res.at });
    for (const l of res.lines) { if (l.at) map[all.length] = { n, at: l.at }; all.push(l.t); }
  });
  return { text: [...all, ...grid.tail].join('\n') + '\n', map, errors };
}
// 行番号とセルの対応(読み込んだニモニックのままの場合も使う)
export function lineMap(grid, text) {
  const made = toText(grid), lines = text.split('\n'), map = [];
  let from = 0;
  made.text.split('\n').forEach((t, i) => {
    const j = lines.indexOf(t, from);
    if (j >= 0) { if (made.map[i]) map[j] = made.map[i]; from = j + 1; }
  });
  return { map, errors: made.errors };
}
