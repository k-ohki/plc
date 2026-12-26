// 画面に依存しない部分: 全サンプルが往復変換しても判定結果が変わらないこと
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SAMPLES } from '../web/logic/sample.js';
import { LESSONS } from '../web/logic/lessons.js';
import { DEVICES } from '../web/logic/devices.js';
import { TEMPLATES } from '../web/logic/templates.js';
import { fromText, toText } from '../web/logic/grid.js';
import { load, verify } from '../web/logic/core.js';
import { grade } from '../web/logic/grade.js';

const result = text => { assert.equal(load(text).filter(x => x[0] === 'error').length, 0); return JSON.stringify(verify('').filter(x => x[0] === 'finding').map(x => x.slice(1, 3))); };
const programs = [...SAMPLES.map(s => [s.name, s.text]), ...DEVICES.map(s => [s.name, s.text]), ...LESSONS.map(l => [l.name, l.answer]), ...TEMPLATES.map(t => [t.name, t.il + '\n'])];

test('全サンプルがグリッドを往復しても検証結果が同じ', () => {
  for (const [name, text] of programs) {
    const made = toText(fromText(text));
    assert.deepEqual(made.errors, [], name);
    assert.equal(result(made.text), result(text), name);
  }
});
test('課題は答えで正解、初期状態で不正解', () => {
  for (const l of LESSONS) {
    assert.equal(grade(l.answer, l).ok, true, l.name);
    assert.equal(grade(l.text, l).ok, false, l.name);
  }
});
