// ニモニックの読込・回路化・検査。画面には依存しない。
// 書式が実データと違った場合はこのファイルを直す。
const CONTACT = /^(LD|AND|OR)(B|P|F)?$|^ANB$|^ANP$|^ANF$/;
const COMPARE = /^(LD|AND|OR)(>=|<=|<>|=|>|<)(\.\w+)?$/;
export function parseLine(raw) {
  const t = raw.trim();
  if (!t || t.startsWith(';') || /^DEVICE:/i.test(t)) return null;
  const [op, ...args] = t.split(/\s+/);
  return { op: op.toUpperCase(), args };
}
export function contactInfo(op) {
  let m = op.match(COMPARE);
  if (m) return { join: m[1], cmp: m[2] + (m[3] || '') };
  if (!CONTACT.test(op)) return null;
  const join = op.startsWith('LD') ? 'LD' : op.startsWith('OR') ? 'OR' : 'AND';
  const kind = op === 'ANB' ? 'B' : op.startsWith('AN') && op !== 'AND' ? op.slice(2) : op.slice(join.length);
  return { join, kind };
}
const group = (t, a, b) => ({ t, items: [...(a.t === t ? a.items : [a]), ...(b.t === t ? b.items : [b])] });
export function parse(text) {
  const lines = text.split(/\r?\n/), rungs = [], errors = [];
  let rung = null, cur = null, blocks = [], mps = [], branch = null, ended = false;
  lines.forEach((raw, i) => {
    const p = parseLine(raw);
    if (ended || !p) return;
    if (p.op === 'END' || p.op === 'ENDH') { ended = true; return; }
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
    } else if (p.op === 'ANL' || p.op === 'ORL') {
      const a = blocks.pop();
      if (!a || !cur) return fail(`${p.op}の対象ブロックがありません`);
      cur = group(p.op === 'ORL' ? 'p' : 's', a, cur); branch = null;
    } else if (p.op === 'MPS') { mps.push(cur); }
    else if (p.op === 'MRD' || p.op === 'MPP') {
      if (!mps.length) return fail(`${p.op}に対応するMPSがありません`);
      cur = p.op === 'MPP' ? mps.pop() : mps[mps.length - 1]; branch = null;
    } else if (['CON', 'INV', 'MEP', 'MEF'].includes(p.op)) { if (cur) cur = group('s', cur, leaf); branch = null; }
    else if (p.op === 'KEEP') {
      const a = blocks.pop();
      if (!a || !cur) return fail('KEEPにはセット条件とリセット条件が必要です');
      rung.branches.push({ cond: a, outs: [{ i, op: 'KEEP', args: p.args, side: 'セット' }] }, { cond: cur, outs: [{ i, op: 'KEEP', args: p.args, side: 'リセット' }] });
      branch = rung.branches.at(-1);
    } else {
      if (!rung) { rung = { branches: [], from: i, to: i }; rungs.push(rung); }
      if (!branch) { branch = { cond: cur, outs: [] }; rung.branches.push(branch); }
      branch.outs.push({ i, ...p });
    }
  });
  rungs.forEach((r, n) => {
    const next = rungs[n + 1]?.from ?? lines.findIndex(l => /^\s*ENDH?\s*$/i.test(l));
    r.to = (next < 0 ? lines.length : next) - 1;
    while (r.to > r.from && !parseLine(lines[r.to])) r.to--;
  });
  if (rung && !branch) errors.push({ i: lines.length - 1, msg: '出力のない回路があります' });
  return { lines, rungs, errors };
}
export function check({ rungs, errors }, comments) {
  const found = [...errors], coil = {}, set = {}, res = new Set(), used = {};
  const note = (d, i) => { if (/^[A-Z]+\d+$/.test(d)) used[d] ??= i; };
  const walk = n => { if (!n) return; if (n.items) n.items.forEach(walk); else n.args.forEach(a => note(a, n.i)); };
  for (const r of rungs) for (const b of r.branches) {
    walk(b.cond);
    for (const o of b.outs) {
      const d = o.args[0]; if (!d) continue;
      o.args.forEach(a => note(a, o.i));
      if (['OUT', 'OUB', 'DIFU', 'DIFD'].includes(o.op) || o.side === 'セット') (coil[d] ??= []).push(o.i);
      if (o.op === 'SET') set[d] ??= o.i;
      if (o.op === 'RES') res.add(d);
    }
  }
  for (const [d, a] of Object.entries(coil)) if (a.length > 1) found.push({ i: a[1], msg: `二重コイルの可能性: ${d}(${a.length}か所)` });
  for (const [d, i] of Object.entries(set)) if (!res.has(d)) found.push({ i, msg: `${d}はSETされますがRESがありません` });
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
