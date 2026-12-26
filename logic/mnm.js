// ニモニックの読込・回路化・検査(三菱 MELSEC iQ-F)。画面には依存しない。
// 書式が実データと違った場合はこのファイルを直す。
export const CONTACTS = { LD: ['LD', 'A'], LDI: ['LD', 'B'], LDP: ['LD', 'P'], LDF: ['LD', 'F'], AND: ['AND', 'A'], ANI: ['AND', 'B'], ANDP: ['AND', 'P'], ANDF: ['AND', 'F'], OR: ['OR', 'A'], ORI: ['OR', 'B'], ORP: ['OR', 'P'], ORF: ['OR', 'F'] };
const COMPARE = /^(LD|AND|OR)(>=|<=|<>|=|>|<)(_U)?$/;
export function parseLine(raw) {
  const t = raw.trim();
  if (!t || t.startsWith(';')) return null;
  const [op, ...args] = t.split(/\s+/);
  return { op: op.toUpperCase(), args };
}
export function contactInfo(op) {
  const m = op.match(COMPARE);
  if (m) return { join: m[1], cmp: m[2] + (m[3] || '') };
  return CONTACTS[op] ? { join: CONTACTS[op][0], kind: CONTACTS[op][1] } : null;
}
// GX Worksから書き出した命令一覧(CSV/タブ区切り)を、1行1命令のテキストにする。該当しなければそのまま返す
export function fromGxCsv(text) {
  const sep = text.includes('\t') ? '\t' : ',';
  const rows = text.split(/\r?\n/).map(r => r.split(sep).map(c => c.trim().replace(/^"|"$/g, '')));
  const head = rows.findIndex(r => r.some(c => /^(命令|Instruction)$/i.test(c)));
  if (head < 0) return text;
  const op = rows[head].findIndex(c => /^(命令|Instruction)$/i.test(c)), dev = rows[head].findIndex(c => /デバイス|Device/i.test(c));
  const out = [];
  for (const r of rows.slice(head + 1)) {
    if (r[op]) out.push([r[op], r[dev]].filter(Boolean).join(' '));
    else if (r[dev] && out.length) out[out.length - 1] += ' ' + r[dev];
  }
  return out.join('\n') + '\n';
}
const group = (t, a, b) => ({ t, items: [...(a.t === t ? a.items : [a]), ...(b.t === t ? b.items : [b])] });
export function parse(text) {
  const lines = text.split(/\r?\n/), rungs = [], errors = [];
  let rung = null, cur = null, blocks = [], mps = [], branch = null, ended = false;
  lines.forEach((raw, i) => {
    const p = parseLine(raw);
    if (ended || !p) return;
    if (p.op === 'END' || p.op === 'FEND') { ended = true; return; }
    const c = contactInfo(p.op), leaf = { t: 'c', i, ...p, ...c };
    const fail = m => errors.push({ i, msg: m });
    if (c) {
      if (c.join === 'LD') {
        if (!rung || (branch && !mps.length)) { rung = { branches: [], from: i, to: i }; rungs.push(rung); blocks = []; }
        else if (cur && !branch) blocks.push(cur);
        cur = leaf;
      } else if (!cur) return fail(`${p.op}の前にLDがありません`);
      else cur = group(c.join === 'OR' ? 'p' : 's', cur, leaf);
      branch = null;
    } else if (p.op === 'ANB' || p.op === 'ORB') {
      const a = blocks.pop();
      if (!a || !cur) return fail(`${p.op}の対象ブロックがありません`);
      cur = group(p.op === 'ORB' ? 'p' : 's', a, cur); branch = null;
    } else if (p.op === 'MPS') { mps.push(cur); }
    else if (p.op === 'MRD' || p.op === 'MPP') {
      if (!mps.length) return fail(`${p.op}に対応するMPSがありません`);
      cur = p.op === 'MPP' ? mps.pop() : mps[mps.length - 1]; branch = null;
    } else if (['INV', 'MEP', 'MEF'].includes(p.op)) { if (cur) cur = group('s', cur, leaf); branch = null; }
    else if (p.op === 'MCR') {
      // MCRは条件を持たない独立した回路
      branch = { cond: null, outs: [{ i, ...p }] }; rung = { branches: [branch], from: i, to: i }; rungs.push(rung); cur = null;
    } else {
      if (!rung) { rung = { branches: [], from: i, to: i }; rungs.push(rung); }
      if (!branch) { branch = { cond: cur, outs: [] }; rung.branches.push(branch); }
      branch.outs.push({ i, ...p });
    }
  });
  rungs.forEach((r, n) => {
    const next = rungs[n + 1]?.from ?? lines.findIndex(l => /^\s*F?END\s*$/i.test(l));
    r.to = (next < 0 ? lines.length : next) - 1;
    while (r.to > r.from && !parseLine(lines[r.to])) r.to--;
  });
  if (rung && !branch) errors.push({ i: lines.length - 1, msg: '出力のない回路があります' });
  return { lines, rungs, errors };
}
const DEVICE = /^(X|Y|M|L|B|S|F|T|ST|C|D|W|R)\d+$/i;
export function check({ rungs, errors }, comments) {
  const found = [...errors], coil = {}, set = {}, counters = {}, res = new Set(), ranges = [], used = {};
  const note = (d, i) => { if (DEVICE.test(d) && !/^M8\d{3}$/i.test(d)) used[d] ??= i; };
  const walk = n => { if (!n) return; if (n.items) n.items.forEach(walk); else n.args.forEach(a => note(a, n.i)); };
  for (const r of rungs) for (const b of r.branches) {
    walk(b.cond);
    for (const o of b.outs) {
      const d = o.args[0]; if (!d) continue;
      o.args.forEach(a => note(a, o.i));
      if (/^(OUT|OUTH|OUTHS|PLS|PLF)$/.test(o.op)) (coil[d] ??= []).push(o.i);
      if (o.op === 'OUT' && /^C\d/.test(d)) counters[d] ??= o.i;
      if (o.op === 'SET') set[d] ??= o.i;
      if (o.op === 'RST') res.add(d);
      if (/^ZRSTP?$/.test(o.op)) ranges.push(o.args);
    }
  }
  const split = d => d.match(/^([A-Z]+)(\d+)$/i)?.slice(1) || [];
  const reset = d => res.has(d) || ranges.some(([a, b]) => { const [h, n] = split(d), [h1, n1] = split(a), [, n2] = split(b); return h === h1 && +n >= +n1 && +n <= +n2; });
  for (const [d, a] of Object.entries(coil)) if (a.length > 1) found.push({ i: a[1], msg: `二重コイルの可能性: ${d}(${a.length}か所)` });
  for (const [d, i] of Object.entries(set)) if (!reset(d)) found.push({ i, msg: `${d}はSETされますがRSTがありません` });
  for (const [d, i] of Object.entries(counters)) if (!reset(d)) found.push({ i, msg: `カウンタ${d}をRSTする回路がありません` });
  for (const [d, i] of Object.entries(used)) if (!comments[d]) found.push({ i, msg: `${d}のコメント未設定` });
  return found;
}
export function parseCsv(text) {
  const out = {};
  for (const row of text.split(/\r?\n/)) {
    const [d, c] = row.split(/[,\t]/).map(s => s?.trim().replace(/^"|"$/g, ''));
    if (d && c && /^[A-Z]+\d+$/i.test(d)) out[d.toUpperCase()] = c;
  }
  return out;
}
