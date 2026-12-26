// 部品パネル: よく使う形、自分の回路、AIで作成
import { TEMPLATES } from './logic/templates.js';
import { createLadder } from './ladder.js';
import { generate, cleanCm } from './ai.js';
import { el, iconButton, toast } from './dom.js';
const LOCAL = 'mel-my-circuits';

export function createLibrary({ root, insert, afterCheck }) {
  let mine = [], store = null, abort = null;
  const saved = el('div', { className: 'list' }), status = el('p', { role: 'status' }), preview = el('div');
  const put = t => { insert(t.il, t.cm); toast(`「${t.name}」を追加しました`); };

  // 保存先: claude.aiでは自分専用のデータベース、使えなければこのブラウザ内
  async function connect() {
    try {
      const db = await window.claude?.use?.('db'), user = await window.claude?.use?.('user');
      const id = db && user ? await user.id() : null;
      if (id) {
        const col = db.collection('data/users/' + id);
        store = { add: t => col.doc(t.id).set(t), remove: t => col.doc(t.id).delete() };
        col.onSnapshot(s => { mine = s.docs.map(d => ({ ...d.data() })).filter(t => typeof t.il === 'string' && t.plc === 'fx5'); drawMine(); }, () => toast('保存した回路を読み込めませんでした'));
        return;
      }
    } catch {}
    const read = () => { try { return JSON.parse(localStorage.getItem(LOCAL)) || []; } catch { return []; } };
    const write = () => { try { localStorage.setItem(LOCAL, JSON.stringify(mine)); } catch { toast('この環境では保存できません'); } };
    mine = read(); drawMine();
    store = { add: async t => { mine.push(t); write(); drawMine(); }, remove: async t => { mine = mine.filter(x => x.id !== t.id); write(); drawMine(); } };
  }
  const ready = connect();
  async function save(name, il, cm) {
    await ready;
    try { await store.add({ id: 'c' + Date.now().toString(36), name: name.slice(0, 30), il, cm: cleanCm(cm), plc: 'fx5' }); toast(`「${name}」を保存しました`); }
    catch { toast('保存できませんでした'); }
  }
  function drawMine() {
    saved.replaceChildren(...(mine.length ? mine.map(t => {
      const del = iconButton('trash', `${t.name}を削除`, async () => {
        // 誤操作を防ぐため2回押しで削除
        if (!del.classList.contains('danger')) { del.classList.add('danger'); toast('もう一度押すと削除します'); setTimeout(() => del.classList.remove('danger'), 3000); }
        else await store.remove(t).catch(() => toast('削除できませんでした'));
      });
      return el('span', { className: 'pair' }, el('button', { type: 'button', textContent: String(t.name), onclick: () => put({ name: t.name, il: t.il, cm: cleanCm(t.cm) }) }), del);
    }) : [el('p', { className: 'sub', textContent: '回路番号を押して★で保存できます。' })]));
  }

  const ask = el('textarea', { rows: 2, placeholder: '例: 2台のポンプを交互に運転', 'aria-label': '作りたい回路' });
  const go = el('button', { type: 'button', textContent: 'AIで作成', className: 'primary' });
  go.onclick = async () => {
    const want = ask.value.trim(); if (!want) return ask.focus();
    preview.replaceChildren(); status.textContent = '作成中…'; go.disabled = true;
    try {
      abort?.abort(); abort = new AbortController();
      showPreview(await generate(want, '', abort.signal));
    } catch (e) { status.textContent = e.message; }
    finally { go.disabled = false; afterCheck(); }
  };
  function showPreview(result) {
    status.textContent = '';
    const box = el('div', { className: 'ladder preview' }), tmp = { text: result.il + '\n', cm: result.cm };
    preview.replaceChildren(el('h3', { textContent: result.name }), el('p', { textContent: result.note }), box,
      el('p', { className: 'sub', textContent: '意図と違うことがあります。追加後に操作と検証で確かめてください。' }),
      el('div', { className: 'line' }, el('button', { type: 'button', textContent: '回路に追加', className: 'primary', onclick: () => put(result) }),
        el('button', { type: 'button', textContent: '保存', onclick: () => save(result.name, result.il, result.cm) })));
    createLadder({ root: box, state: () => tmp, commit: () => {}, readonly: true }).draw();
  }
  root.replaceChildren(
    el('h3', { textContent: 'よく使う形' }),
    ...[...new Set(TEMPLATES.map(t => t.group))].flatMap(g => [el('h4', { textContent: g }), el('div', { className: 'list' },
      ...TEMPLATES.filter(t => t.group === g).map(t => el('button', { type: 'button', textContent: t.name, title: t.note, onclick: () => put(t) })))]),
    el('h3', { textContent: '自分の回路' }), saved,
    el('h3', { textContent: 'AIで作成' }), ask, el('div', { className: 'line' }, go), status, preview);
  return { save };
}
