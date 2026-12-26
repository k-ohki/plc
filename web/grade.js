// 課題の採点。テスト手順どおりに入力し、出力を比べる。
import { load, scan } from './core.js';
import { key } from './io.js';
export function grade(text, lesson) {
  if (load(text).some(x => x[0] === 'error')) return { ok: false, msg: '未対応または書き間違いの命令があります(簡易チェックを確認)。' };
  const done = [];
  for (const [inputs, ms, expect] of lesson.tests) {
    scan(inputs, 0); let r = scan(inputs, 0);
    if (ms) { scan(inputs, ms); r = scan(inputs, 0); }
    const on = new Set(r.filter(x => x[0] === 'on').map(x => key(x[1])));
    const names = inputs ? inputs.split(' ').map(d => lesson.cm[d] || d).join('と') + 'をON' : '全ボタンOFF';
    done.push(names + (ms ? `で${ms / 1000}秒経過` : ''));
    for (const e of expect.split(' ')) {
      const [d, v] = e.split(':');
      if (on.has(key(d)) !== (v === '1')) return { ok: false, msg: `手順: ${done.join(' → ')}\n${lesson.cm[d]}は${v === '1' ? 'ON' : 'OFF'}になるはずです。` };
    }
  }
  return { ok: true, msg: '正解です。' };
}
