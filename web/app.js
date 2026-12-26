import { SAMPLES as BASIC } from './logic/sample.js';
import { LESSONS } from './logic/lessons.js';
import { DEVICES } from './logic/devices.js';
import { load as compile, scan, verify } from './logic/core.js';
import { io, key } from './logic/io.js';
import { grade } from './logic/grade.js';
import { parse, check, parseCsv, fromGxCsv } from './logic/mnm.js';
import { createLadder, TOOLS } from './ladder.js';
import { createScope } from './scope.js';
import { createLibrary } from './library.js';
import { generate, review } from './ai.js';
import { $, el, iconButton, toast } from './dom.js';
import { icon } from './icons.js';

const SAMPLES = [...BASIC, ...LESSONS, ...DEVICES], FIRST = BASIC.length;
const load = n => ({ n, plc: 'fx5', rules: SAMPLES[n].rules?.map(x => [...x]), text: SAMPLES[n].text, cm: { ...SAMPLES[n].cm } });
const pref = (k, d) => { try { return localStorage.getItem(k) ?? d; } catch { return d; } };
const keep = (k, v) => { try { localStorage.setItem(k, v); } catch {} };

// 初回は回路と装置の動きがそろって見える例を開く
const START = SAMPLES.findIndex(s => s.name === 'UFOキャッチャー');
let S = { ...load(START), spec: '' }, past = [], future = [];
let model, ports = { inputs: [], outputs: [] }, pressed = {}, expire = [], errors = [], last = performance.now();
let plant = null, manual = false, live = new Set(), replaying = 0, paused = false, drawn = 0, lastLines = new Set();
const scope = createScope($('scope'));
let solved = [];
try { solved = JSON.parse(localStorage.getItem('mel-solved')) || []; } catch {}

// ---- 履歴 ----
const push = () => { past.push(JSON.stringify(S)); if (past.length > 100) past.shift(); future = []; };
function travel(from, to) {
  if (!from.length) return;
  to.push(JSON.stringify(S)); S = JSON.parse(from.pop()); replaying++; $('spec').value = S.spec; render();
}

// ---- 回路と部品 ----
const ladder = createLadder({ root: $('ladder'), state: () => S,
  commit: fn => { push(); replaying++; fn(); $('gresult').textContent = ''; render(); },
  onRevise: async (il, want) => { try { return await generate(want, il); } finally { replaying++; buildSim(); } },
  onSave: (name, il, cm) => { openPane('parts'); library.save(name, il, cm); } });
const library = createLibrary({ root: $('pane-parts'),
  insert: (il, cm) => { for (const [d, c] of Object.entries(cm)) S.cm[d] ??= c; ladder.add(il); },
  // AI作成の検査で読み込み直すため、シミュレータを元の回路に戻す
  afterCheck: () => { replaying++; buildSim(); } });

// ---- 上部の道具 ----
function selectTool(name) {
  for (const b of $('tools').children) { const on = b.dataset.tool === name; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); }
  ladder.setTool(name);
}
// 何のボタンか分かるように、アイコンの下に名前を出す
const labeled = (name, text, label, onclick, props) => {
  const b = iconButton(name, label, onclick, { className: 'icon tab', ...props });
  b.append(el('span', { textContent: text }));
  return b;
};
for (const [name, label] of TOOLS) $('tools').append(labeled(name, label, label, () => selectTool(name), { className: `icon tab${name === 'select' ? ' on' : ''}` }));
for (const b of $('tools').children) b.dataset.tool = b.title === '選択' ? 'select' : TOOLS.find(t => t[1] === b.title)[0];
$('history').append(
  labeled('undo', '戻る', '元に戻す', () => travel(past, future), { id: 'undo' }),
  labeled('redo', '進む', 'やり直す', () => travel(future, past), { id: 'redo' }),
  labeled('more', 'その他', 'その他', e => { e.stopPropagation(); $('menu').hidden ? openMenu() : $('menu').hidden = true; }));

function openMenu() {
  const item = (label, fn, checked) => el('button', { type: 'button', role: 'menuitem', textContent: (checked === undefined ? '' : checked ? '✓ ' : '　') + label, onclick: () => { $('menu').hidden = true; fn(); } });
  $('menu').replaceChildren(
    item('コメントを表示', () => { ladder.comments = !ladder.comments; keep('kv-cm', ladder.comments ? '1' : '0'); }, ladder.comments),
    item('回路を大きく表示', () => { ladder.density = ladder.density === 'large' ? 'auto' : 'large'; keep('kv-density', ladder.density); }, ladder.density === 'large'),
    el('hr'),
    item('ニモニックを読み込む', () => $('fm').click()),
    item('コメントCSVを読み込む', () => $('fc').click()),
    item('ニモニックをコピー', copy),
    item('最初の状態に読み直す', () => { push(); S = { ...S, ...load(Math.max(S.n, 0)) }; render(); }));
  $('menu').hidden = false;
}
async function copy() {
  try { await navigator.clipboard.writeText(S.text.replace(/\r?\n/g, '\r\n')); toast('コピーしました'); }
  catch { openPane('code'); $('src').select(); toast('コード欄からコピーしてください'); }
}
async function read(file) {
  const buf = await file.arrayBuffer();
  // GX Worksの書き出しはUTF-16のことがある
  const [x, y] = new Uint8Array(buf);
  if (x === 0xff && y === 0xfe) return new TextDecoder('utf-16le').decode(buf);
  try { return new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch { return new TextDecoder('shift_jis').decode(buf); }
}
$('fm').onchange = async e => { const f = e.target.files[0]; if (!f) return; const t = fromGxCsv(await read(f)); push(); S.text = t.replace(/\r\n/g, '\n'); S.cm = {}; S.n = -1; S.rules = []; render(); e.target.value = ''; };
$('fc').onchange = async e => { const f = e.target.files[0]; if (!f) return; const c = parseCsv(await read(f)); push(); Object.assign(S.cm, c); render(); e.target.value = ''; };

// ---- 右のパネル ----
const PANES = [['book', '説明・課題'], ['monitor', 'タイムチャート'], ['parts', '部品'], ['check', '検証'], ['ai', 'AI確認'], ['code', 'ニモニック']];
let pane = null;
function openPane(name) {
  pane = name;
  $('drawer').hidden = !name;
  drawn = 0;
  for (const [n, label] of PANES) {
    $(`pane-${n}`).hidden = n !== name;
    const b = $(n === 'monitor' ? 'chartbtn' : `rail-${n}`); b.classList.toggle('on', n === name); b.setAttribute('aria-pressed', n === name);
    if (n === name) $('drawer-title').textContent = label;
  }
}
// 右側は上から、モード切替・実行(モニタ中のみ)・パネル
let mode = pref('mel-mode', 'monitor');
function setPaused(v) {
  paused = v; drawn = 0;
  if (!v) $('back').value = 0;
  drawRun();
}
const stepOnce = () => { if (!paused) setPaused(true); tick(100); };
function drawRun() {
  const [name, text] = paused ? ['play', '再開'] : ['pause', '一時停止'];
  $('pause').replaceWith(labeled(name, text, text, () => setPaused(!paused), { id: 'pause', className: `icon tab run${paused ? ' on' : ''}` }));
  $('pause2').innerHTML = `${icon(name)}<span>${text}</span>`;
  $('pause2').classList.toggle('on', paused);
}
function setMode(v) {
  mode = v; keep('mel-mode', v); ladder.close();
  document.body.dataset.mode = v;
  for (const m of ['edit', 'monitor']) { const b = $(`mode-${m}`); b.classList.toggle('on', m === v); b.setAttribute('aria-pressed', m === v); }
  ladder.locked = v === 'monitor';
  if (v === 'edit') selectTool('select');
  // そのモードで使えないパネルは閉じる
  if (pane === (v === 'edit' ? 'monitor' : 'parts')) openPane(null);
  setPaused(false); replaying++; buildSim();
}
$('rail').append(
  el('div', { className: 'modes', role: 'group', 'aria-label': 'モード' },
    labeled('pencil', '編集', '編集モード', () => setMode('edit'), { id: 'mode-edit' }),
    labeled('eye', 'モニタ', 'モニタモード', () => setMode('monitor'), { id: 'mode-monitor', className: 'icon tab run' })),
  el('div', { className: 'runs', role: 'group', 'aria-label': '実行' },
    el('button', { id: 'pause' }),
    labeled('step', 'コマ送り', '0.1秒進める', stepOnce, { id: 'stepbtn', className: 'icon tab run' }),
    labeled('reset', 'リセット', '状態をリセット', () => { replaying++; buildSim(); }, { id: 'simreset', className: 'icon tab run' }),
    labeled('monitor', 'チャート', 'タイムチャート', () => openPane(pane === 'monitor' ? null : 'monitor'), { id: 'chartbtn', className: 'icon tab run' })));
for (const [name, label] of PANES.filter(p => p[0] !== 'monitor')) {
  const b = iconButton(name === 'ai' ? 'ai' : name, label, () => openPane(pane === name ? null : name), { id: `rail-${name}`, className: 'icon tab' });
  b.append(el('span', { textContent: label.replace('説明・', '').replace('AI確認', 'AI').replace('ニモニック', 'コード') }), el('em', { id: `badge-${name}`, hidden: true }));
  $('rail').append(b);
}
$('pause2').onclick = () => setPaused(!paused);
$('step2').innerHTML = icon('step'); $('step2').title = '0.1秒進める'; $('step2').setAttribute('aria-label', '0.1秒進める'); $('step2').onclick = stepOnce;
drawRun();
openPane(null);

// ---- 装置と操作 ----
let dockOpen = pref('kv-dock', '1') === '1';
function drawDockBar() {
  $('dockbar').replaceChildren(
    plant ? iconButton(dockOpen ? 'down' : 'up', dockOpen ? '装置図を隠す' : '装置図を表示', () => { dockOpen = !dockOpen; keep('kv-dock', dockOpen ? '1' : '0'); drawDockBar(); }) : '');
  $('dock').hidden = mode === 'edit';
  $('machine').hidden = !plant || !dockOpen;
  $('dock').classList.toggle('device', !!plant && dockOpen);
}
const has = d => live.has(key(d)), held = d => !!pressed[d];
function drawMachine() {
  $('machine').innerHTML = `<svg viewBox="0 0 620 170" role="img" aria-label="装置の動き">${plant.d.draw(plant.s, has, held)}</svg>`;
}
function buildSim() {
  const d = SAMPLES[S.n]?.sense ? SAMPLES[S.n] : null;
  plant = d ? { d, s: d.init() } : null; manual = false; live = new Set();
  const info = compile(S.text); pressed = {}; expire = [];
  errors = info.filter(x => x[0] === 'error').map(x => ({ i: +x[1], msg: x[2] }));
  ports = io(model, S.cm, info.filter(x => x[0] === 'input').map(x => x[1]));
  const lesson = SAMPLES[S.n];
  if (lesson?.tests) {
    const full = io(parse(lesson.answer), S.cm, []);
    const ins = [...new Set(lesson.tests.flatMap(t => t[0].split(' ').filter(Boolean)))];
    const extra = io(model, S.cm, ins).inputs.filter(p => !ports.inputs.some(q => key(q.d) === key(p.d)));
    ports.inputs = [...ports.inputs, ...extra].sort((a, b) => a.d.localeCompare(b.d));
    ports.outputs.push(...full.outputs.filter(p => !ports.outputs.some(q => key(q.d) === key(p.d))));
  }
  $('inputs').replaceChildren(...ports.inputs.filter(p => !plant?.d.sensors.includes(p.d)).map(p => {
    const b = el('button', { type: 'button', className: p.hold ? 'push toggle' : 'push', 'aria-pressed': false }, el('i'), el('span', { textContent: p.name }));
    b.dataset.d = p.d;
    const set = v => { pressed[p.d] = v; b.classList.toggle('on', v); b.setAttribute('aria-pressed', v); };
    if (p.hold) b.onclick = () => set(!pressed[p.d]);
    else {
      let t = 0;
      // 短いタップでも数スキャン分は入力を保つ
      const up = () => { clearTimeout(t); t = setTimeout(() => set(false), 150); };
      b.onpointerdown = () => { clearTimeout(t); set(true); };
      b.onpointerup = b.onpointercancel = b.onpointerleave = up;
      b.onkeydown = e => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); clearTimeout(t); set(true); } };
      b.onkeyup = b.onblur = up;
      b.oncontextmenu = e => e.preventDefault();
    }
    return b;
  }));
  $('outputs').replaceChildren(...ports.outputs.map(p => {
    const e = el('div', { className: `lamp${p.motor ? ' motor' : ''}${p.reverse ? ' rev' : ''}` }, el('i'), el('span', { textContent: p.name }));
    e.dataset.d = p.d;
    return e;
  }));
  drawDockBar();
  // モニタ対象: 回路に出てくるビットデバイス
  const used = new Map();
  for (const r of model.rungs) for (const b of r.branches) for (const o of b.outs) used.set(key(o.args[0]), o.args[0]);
  for (const x of info) if (x[0] === 'input') used.set(key(x[1]), x[1]);
  scope.reset([...used.values()].filter(d => /^(X|Y|M|L|B|S|F|T|ST|C)\d/.test(d)), S.cm);
  lastLines = new Set(); drawn = 0;
  if (mode === 'edit') ladder.show(new Set(), new Map(), new Set());
  tick(0);
}
// step: 一時停止中に指定ミリ秒だけ進める
function tick(step) {
  const now = performance.now(), elapsed = Math.min(now - last, 200); last = now;
  if (mode === 'edit') return;
  if (paused && step === undefined) return monitor(now);
  const dt = step ?? elapsed;
  const sensed = plant && !manual ? plant.d.sense(plant.s) : [];
  const res = scan([...ports.inputs.filter(p => pressed[p.d]).map(p => p.d), ...sensed, ...expire].join(' '), Math.round(dt));
  expire = [];
  const on = new Set(res.filter(x => x[0] === 'on').map(x => key(x[1])));
  lastLines = new Set(res.filter(x => x[0] === 'line').map(x => x[1]));
  const values = new Map(), words = [];
  for (const [kind, d, v] of res) if (kind === 'value') {
    values.set(key(d), { text: v });
    if (/^[DWR]\d/.test(d)) words.push(`${d} = ${v}`);
  }
  ladder.show(lastLines, values, on0(res));
  scope.push(dt, on0(res), key);
  const list = [...new Set(words)].join('  ');
  if ($('words').textContent !== list) $('words').textContent = list;
  for (const e of $('outputs').children) { const v = on.has(key(e.dataset.d)); e.classList.toggle('on', v); e.setAttribute('aria-label', `${e.textContent} ${v ? 'ON' : 'OFF'}`); }
  live = on;
  if (plant) { plant.d.step(plant.s, has, held, dt / 1000); if (dockOpen) drawMachine(); }
  const warn = errors.length ? '未対応の命令があります。動作と検証の結果は信用できません' : '';
  if ($('warn').textContent !== warn) $('warn').textContent = warn;
  monitor(now);
}
const on0 = res => new Set(res.filter(x => x[0] === 'on').map(x => key(x[1])));
// タイムチャートは開いているときだけ、毎秒10回まで描き直す
function monitor(now) {
  if (pane !== 'monitor' || now - drawn < 100) return;
  drawn = now;
  // 停止中はスライダーで過去(最大60秒)を見返せる
  const slider = $('back'), max = Math.max(0, Math.min(scope.time, 60000) - scope.span), latest = slider.hidden || +slider.value >= +slider.max;
  slider.hidden = !paused || max <= 0;
  slider.max = max;
  if (latest) slider.value = max;
  const back = paused ? max - Math.min(max, +slider.value) : 0;
  scope.draw(back);
  $('clock').textContent = `${((scope.time - back) / 1000).toFixed(1)}秒`;
}
$('span').onchange = () => { scope.span = +$('span').value; drawn = 0; };
$('back').oninput = () => { drawn = 0; };

// ---- 説明・課題 ----
function fillPick() {
  $('pick').replaceChildren(...['装置例', '初級', '中級', 'サンプル'].map(level => {
    const g = el('optgroup', { label: level });
    SAMPLES.forEach((x, n) => { if ((x.level || 'サンプル') === level) g.append(new Option(`${solved.includes(x.name) ? '✓ ' : ''}${x.name}`, n)); });
    return g;
  }));
  $('pick').value = S.n;
  $('progress').textContent = `クリア ${LESSONS.filter(l => solved.includes(l.name)).length} / ${LESSONS.length}`;
}
function showText() {
  const s = SAMPLES[S.n], l = s?.tests ? s : null;
  $('desc').textContent = s?.desc || '';
  $('lesson').hidden = !l; if (!l) return;
  $('learn').textContent = l.learn; $('task').textContent = l.task; $('hint').textContent = l.hint;
  $('next').hidden = S.n >= SAMPLES.length - 1;
}

// ---- 検証 ----
const label = d => S.cm[d] ? `${S.cm[d]}(${d})` : d;
function renderRules() {
  if (!S.rules) {
    const f = ports.outputs.find(p => /正転/.test(p.name)), b = ports.outputs.find(p => /逆転/.test(p.name));
    S.rules = f && b ? [[f.d, b.d]] : [];
  }
  const all = [...ports.inputs, ...ports.outputs];
  for (const [id, n] of [['ra', 0], ['rb', 1]]) $(id).replaceChildren(...all.map((p, k) => new Option(label(p.d), p.d, false, k === n)));
  $('rules').replaceChildren(...S.rules.map((x, k) => el('button', { type: 'button', textContent: `${label(x[0])} と ${label(x[1])} ×`,
    onclick: () => { push(); S.rules.splice(k, 1); renderRules(); } })));
  $('result').textContent = '';
}
$('radd').onclick = () => { const a = $('ra').value, b = $('rb').value; if (a && b && a !== b) { push(); S.rules.push([a, b]); renderRules(); } };
// 検証で見つけた手順をシミュレータ上で1手ずつ再現する
async function replay(steps) {
  if (mode !== 'monitor') setMode('monitor');
  const id = ++replaying; buildSim(); manual = true;
  for (const e of steps) {
    await new Promise(r => setTimeout(r, 700));
    if (id !== replaying) return;
    if (e.startsWith('!')) expire.push(e.slice(1));
    else { pressed[e] = !pressed[e]; document.querySelector(`#inputs [data-d="${e}"]`)?.classList.toggle('on', pressed[e]); }
    tick();
  }
}
const step = e => e.startsWith('!') ? `${label(e.slice(1))}が時間経過` : label(e);
$('verify').onclick = () => {
  if (ladder.invalid()) { $('result').textContent = '未完成の回路があるため検証できません。'; return; }
  if (errors.length) { $('result').textContent = '未対応の命令があるため検証できません。'; return; }
  const res = verify(S.rules.map(x => x.join(',')).join(' '));
  const [, states, complete] = res.find(x => x[0] === 'summary');
  const found = res.filter(x => x[0] === 'finding');
  const head = el('p', { textContent: `${states}状態を調査。${complete === '1' ? '' : '状態が多いため途中で打ち切りました。'}指摘${found.length}件` });
  const bad = res.filter(x => x[0] === 'badrule').map(x => x[1]);
  if (bad.length) head.textContent += `(回路にないデバイスの組は未検証: ${bad.join(' ')})`;
  $('result').replaceChildren(head, ...found.map(([, kind, devs, trace = '']) => {
    const d = devs ? devs.split(',') : [], steps = trace ? trace.split(' ') : [], seen = {};
    const words = steps.map(e => e.startsWith('!') ? step(e) : `${step(e)}を${(seen[e] = !seen[e]) ? 'ON' : 'OFF'}`);
    const msg = { both: () => `${label(d[0])} と ${label(d[1])} が同時にONになります`, never_on: () => `${label(d[0])} はどの操作でもONになりません`,
      never_off: () => `${label(d[0])} は一度ONになるとOFFにできない状態があります`, unstable: () => '入力を変えなくても出力が安定しません(発振)' }[kind]();
    return el('button', { type: 'button', className: 'finding', textContent: msg + (words.length ? `\n手順: ${words.join(' → ')}(押すと再現)` : ''),
      onclick: () => { if (steps.length) replay(steps); } });
  }));
};

// ---- 全体の描き直し ----
function render() {
  model = parse(S.text);
  fillPick(); showText(); buildSim();
  const found = [...errors, ...check(model, S.cm)];
  $('checks').replaceChildren(...found.map(f => el('button', { type: 'button', className: 'finding', textContent: `${f.i + 1}行目: ${f.msg}`, onclick: () => { if (mode !== 'edit') setMode('edit'); ladder.selectLine(f.i); } })));
  if (!found.length) $('checks').textContent = '指摘はありません';
  $('badge-check').hidden = !found.length; $('badge-check').textContent = found.length;
  if ($('src').value !== S.text) $('src').value = S.text;
  renderRules();
  ladder.draw();
  $('undo').disabled = !past.length; $('redo').disabled = !future.length;
}

let typing = false;
$('src').oninput = () => { if (!typing) { push(); typing = true; } S.text = $('src').value; render(); };
$('src').onblur = () => typing = false;
$('spec').oninput = () => S.spec = $('spec').value;
function open_(n) { push(); replaying++; S = { ...S, ...load(n), spec: '' }; $('spec').value = ''; $('gresult').textContent = ''; $('hint').hidden = true; $('ai').hidden = true; render(); $('ladder').scrollTop = 0; }
$('pick').onchange = () => { open_(+$('pick').value); if (SAMPLES[S.n].tests && innerWidth > 700 && pane !== 'monitor') openPane('book'); else if (pane === 'book') openPane(null); };
$('next').onclick = () => open_(S.n + 1);
$('hintb').onclick = () => $('hint').hidden = !$('hint').hidden;
$('ansb').onclick = () => { push(); S.text = SAMPLES[S.n].answer; render(); $('gresult').textContent = '答えを表示しました。上の↶で自分の回路に戻ります。'; };
// この課題の最初の回路に戻す(押し間違えても上の↶で取り消せる)
$('revert').onclick = () => { push(); replaying++; S = { ...S, ...load(S.n) }; $('gresult').textContent = ''; $('hint').hidden = true; render(); };
$('grade').onclick = () => {
  const l = SAMPLES[S.n];
  if (ladder.invalid()) { $('gresult').textContent = '未完成の回路(赤い表示)を直してから採点してください。'; return; }
  const res = grade(S.text, l); replaying++; buildSim();
  if (res.ok && S.text !== l.answer && !solved.includes(l.name)) { solved.push(l.name); keep('mel-solved', JSON.stringify(solved)); fillPick(); }
  $('gresult').textContent = res.msg;
};
let ctrl = null;
$('ask').onclick = async () => {
  const out = $('ai'); out.hidden = false; out.textContent = '準備中…';
  ctrl?.abort(); ctrl = new AbortController();
  try { await review(S, t => out.textContent = t, ctrl.signal); }
  catch (e) { out.textContent = e.message; }
};

document.addEventListener('pointerdown', e => {
  if (!e.target.closest('#menu, #history')) $('menu').hidden = true;
  if (!e.target.closest('#pop, #ladder')) ladder.close();
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') { $('menu').hidden = true; ladder.close(); }
  if (mode === 'edit' && (e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z' && !e.target.closest('input, textarea')) { e.preventDefault(); e.shiftKey ? travel(future, past) : travel(past, future); }
});
$('ladder').addEventListener('scroll', () => ladder.close());
let resizing = 0;
new ResizeObserver(() => { cancelAnimationFrame(resizing); resizing = requestAnimationFrame(() => ladder.draw()); }).observe($('ladder'));
setInterval(() => tick(), 50);
const boot = d => {
  if (d?.plc === 'fx5') S = { n: FIRST, ...d };
  $('spec').value = S.spec; render();
  setMode(mode);
  ladder.comments = pref('kv-cm', '0') === '1'; ladder.density = pref('kv-density', 'auto');
};
window.claude?.hot?.snapshot(() => S);
window.claude?.hot?.ready ? window.claude.hot.ready(boot) : boot(window.claude?.hot?.data);
