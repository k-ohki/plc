// 装置例。回路(il)、装置の動き(step)、センサー(sense)、絵(draw)を1件にまとめる。
// 配線の割当: X0番台=操作、X10番台=センサー、Y0番台=出力。実機の手順や安全回路を示すものではない。
const R = (x, y, w, h, cls = '') => `<rect x="${x}" y="${y}" width="${w}" height="${h}" class="${cls}"/>`;
const C = (x, y, r, cls = '') => `<circle cx="${x}" cy="${y}" r="${r}" class="${cls}"/>`;
const L = (x1, y1, x2, y2, cls = '') => `<path d="M${x1} ${y1}L${x2} ${y2}" class="${cls}"/>`;
const T = (x, y, s, cls = '') => `<text x="${x}" y="${y}" class="${cls}">${s}</text>`;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lamp = (x, y, on, color, label) => C(x, y, 20, on ? color : 'off') + T(x, y + 36, label);
const D = (name, desc, sensors, il, cm, init, sense, step, draw, rules = []) =>
  ({ name, desc, sensors, cm, init, sense, step, draw, rules, level: '装置例', text: `${il.trim()}\nEND\n` });
const none = () => ({}), noSense = () => [];

export const DEVICES = [
  D('早押しボタン', '先に押した方のランプだけが点きます。リセットで戻ります。(相手をロックする回路)', [], `
LD X0
ANI M1
OR M0
ANI X2
OUT M0
LD X1
ANI M0
OR M1
ANI X2
OUT M1
LD M0
OUT Y0
LD M1
OUT Y1`, { X0: '回答者A', X1: '回答者B', X2: 'リセット', M0: 'A確定', M1: 'B確定', Y0: 'Aランプ', Y1: 'Bランプ' },
    none, noSense, () => {}, (s, on) => lamp(220, 70, on('Y0'), 'yellow', 'A') + lamp(380, 70, on('Y1'), 'yellow', 'B'), [['Y0', 'Y1']]),

  D('信号機', '運転スイッチで青3秒→黄1秒→赤3秒を繰り返します。(タイマの連鎖)', [], `
LD X0
ANI T2
OUT T0 K30
LD T0
OUT T1 K10
LD T1
OUT T2 K30
LD X0
ANI T0
OUT Y0
LD T0
ANI T1
OUT Y1
LD T1
OUT Y2`, { X0: '運転スイッチ', T0: '青時間', T1: '黄時間', T2: '赤時間', Y0: '青', Y1: '黄', Y2: '赤' },
    none, noSense, () => {}, (s, on) => R(190, 35, 220, 80, 'frame') + lamp(230, 70, on('Y0'), 'green', '青') + lamp(300, 70, on('Y1'), 'yellow', '黄') + lamp(370, 70, on('Y2'), 'red', '赤'), [['Y0', 'Y2']]),

  D('給水タンク', '下限を下回るとポンプが回り、上限で止まります。蛇口を開けて水を使ってみてください。', ['X10', 'X11'], `
LDI X10
OR M0
ANI X11
AND X0
OUT M0
LD M0
OUT Y0
LD X0
ANI X10
OUT Y1`, { X0: '自動運転スイッチ', X1: '蛇口スイッチ', X10: '下限センサ', X11: '上限センサ', M0: '給水中', Y0: '給水ポンプ', Y1: '渇水ランプ' },
    () => ({ v: 10 }), s => [...(s.v >= 20 ? ['X10'] : []), ...(s.v >= 90 ? ['X11'] : [])],
    (s, on, pressed, dt) => { s.v = clamp(s.v + ((on('Y0') ? 22 : 0) - (pressed('X1') ? 12 : 0)) * dt, 0, 100); },
    (s, on) => R(230, 15, 140, 130, 'frame') + R(231, 145 - s.v * 1.3, 138, s.v * 1.3, 'water') + L(220, 28, 380, 28, 'mark') + T(410, 32, '上限') + L(220, 119, 380, 119, 'mark') + T(410, 123, '下限') + T(300, 90, `${Math.round(s.v)}%`) + T(150, 40, on('Y0') ? '給水中 ▶' : '停止'), []),

  D('自動ドア', '人検知で開き、全開で人がいなくなって2秒後に閉まります。(正逆モーターとリミットスイッチ)', ['X10', 'X11'], `
LD X0
SET M0
LD X10
ANI X0
OUT T0 K20
LD T0
RST M0
LD M0
ANI X10
ANI Y1
OUT Y0
LDI M0
ANI X11
ANI Y0
OUT Y1`, { X0: '人検知スイッチ', X10: '全開LS', X11: '全閉LS', M0: '開要求', T0: '閉待ち', Y0: '開モーター', Y1: '閉モーター' },
    () => ({ p: 0 }), s => [...(s.p >= 1 ? ['X10'] : []), ...(s.p <= 0 ? ['X11'] : [])],
    (s, on, pressed, dt) => { s.p = clamp(s.p + ((on('Y0') ? 1 : 0) - (on('Y1') ? 1 : 0)) * 0.6 * dt, 0, 1); },
    (s, on, pressed) => R(180, 15, 240, 130, 'frame') + R(181, 16, 119 - s.p * 100, 128, 'part') + R(300 + s.p * 100, 16, 119 - s.p * 100, 128, 'part') + (pressed('X0') ? C(470, 80, 14, 'blue') + R(458, 96, 24, 40, 'blue') : ''), [['Y0', 'Y1']]),

  D('搬送と押し出し', '運転中にワークを投入すると、センサー位置で停止し、シリンダが押し出して戻ります。', ['X10', 'X11', 'X12'], `
LD X1
OR M0
ANI X2
OUT M0
LD X10
AND M0
SET M1
LD X11
RST M1
LD M1
OUT Y1
LD M0
ANI X10
AND X12
OUT Y0`, { X0: 'ワーク投入', X1: '起動PB', X2: '停止PB', X10: '到着センサ', X11: '前進端', X12: '後退端', M0: '運転中', M1: '押出し中', Y0: 'コンベア', Y1: 'シリンダ出' },
    () => ({ x: null, c: 0, n: 0 }), s => [...(s.x !== null && s.x >= 70 ? ['X10'] : []), ...(s.c >= 1 ? ['X11'] : []), ...(s.c <= 0 ? ['X12'] : [])],
    (s, on, pressed, dt) => {
      if (pressed('X0') && s.x === null) s.x = 0;
      if (s.x !== null && on('Y0')) s.x = Math.min(70, s.x + 30 * dt);
      s.c = clamp(s.c + (on('Y1') ? 2 : -2) * dt, 0, 1);
      if (s.x !== null && s.x >= 70 && s.c > 0.8) { s.x = null; s.n++; }
    },
    (s, on) => R(80, 90, 380, 18, on('Y0') ? 'run' : 'frame') + (s.x === null ? '' : R(90 + s.x * 4.5, 64, 30, 26, 'part')) + R(400, 4, 40, 24, 'frame') + R(412, 28, 16, s.c * 52, 'blue') + C(420, 116, 5, s.x !== null && s.x >= 70 ? 'red' : 'off') + T(420, 136, 'センサ') + T(530, 60, `排出 ${s.n}個`)),

  D('UFOキャッチャー', '「右」を押している間は右へ、離すと次に「奥」を操作。離すと自動で下降→つかむ→上昇→戻る。景品は右60・奥50の位置です。', ['X10', 'X11', 'X12', 'X13', 'X14', 'X15'], `
LDP X0
ANI M10
SET M1
LD M1
SET M10
LD M1
LDI X0
OR X14
ANB
SET M2
RST M1
LD M2
ANDP X1
SET M3
RST M2
LD M3
LDI X1
OR X15
ANB
SET M4
RST M3
LD M4
AND X13
SET M5
RST M4
LD M5
OUT T0 K10
LD T0
SET M6
RST M5
LD M6
AND X12
SET M7
RST M6
LD M7
AND X10
AND X11
SET M8
RST M7
LD M8
OUT T1 K10
LD T1
RST M8
RST M10
LD M1
ANI X14
OUT Y0
LD M7
ANI X10
OUT Y1
LD M3
ANI X15
OUT Y2
LD M7
ANI X11
OUT Y3
LD M4
ANI X13
OUT Y4
LD M6
ANI X12
OUT Y5
LD M5
OR M6
OR M7
OUT Y6`, { X0: '右ボタン', X1: '奥ボタン', X10: '左端', X11: '手前端', X12: '上端', X13: '下端', X14: '右端', X15: '奥端', M1: '右移動', M2: '奥待ち', M3: '奥移動', M4: '下降', M5: 'つかみ', M6: '上昇', M7: '戻り', M8: '放す', M10: 'プレイ中', T0: 'つかみ時間', T1: '放し時間', Y0: '右モーター', Y1: '左モーター', Y2: '奥モーター', Y3: '手前モーター', Y4: '下降モーター', Y5: '上昇モーター', Y6: '爪閉' },
    () => ({ x: 0, y: 0, z: 0, got: 0, px: 60, py: 50, hold: false, closed: false }),
    s => [['X10', s.x <= 0], ['X11', s.y <= 0], ['X12', s.z <= 0], ['X13', s.z >= 100], ['X14', s.x >= 100], ['X15', s.y >= 100]].filter(a => a[1]).map(a => a[0]),
    (s, on, pressed, dt) => {
      const mv = (v, plus, minus, speed) => clamp(v + ((on(plus) ? 1 : 0) - (on(minus) ? 1 : 0)) * speed * dt, 0, 100);
      s.x = mv(s.x, 'Y0', 'Y1', 40); s.y = mv(s.y, 'Y2', 'Y3', 40); s.z = mv(s.z, 'Y4', 'Y5', 80);
      if (on('Y6') && !s.closed && s.z > 90) s.hold = Math.abs(s.x - s.px) <= 10 && Math.abs(s.y - s.py) <= 12;
      if (!on('Y6') && s.closed && s.hold) { s.px = s.x; s.py = s.y; s.hold = false; if (s.x < 5 && s.y < 5) { s.got++; s.px = 60; s.py = 50; } }
      if (s.hold) { s.px = s.x; s.py = s.y; }
      s.closed = on('Y6');
    },
    (s, on) => {
      const X = v => 40 + v * 2.2, Y = v => 130 - v * 1.1, Z = v => 30 + v * 0.95, claw = on('Y6') ? 5 : 13;
      return T(150, 12, '上から') + R(30, 16, 240, 124, 'frame') + C(X(s.px), Y(s.py), 8, 'yellow') + L(X(s.x), 16, X(s.x), 140, 'mark') + C(X(s.x), Y(s.y), 11, 'ring') +
        T(440, 12, '横から') + R(320, 16, 240, 124, 'frame') + L(X(s.x) + 290, 16, X(s.x) + 290, Z(s.z)) + L(X(s.x) + 290, Z(s.z), X(s.x) + 290 - claw, Z(s.z) + 14) + L(X(s.x) + 290, Z(s.z), X(s.x) + 290 + claw, Z(s.z) + 14) +
        C(X(s.px) + 290, s.hold ? Z(s.z) + 14 : 130, 8, 'yellow') + T(590, 80, `獲得${s.got}`);
    }, [['Y0', 'Y1'], ['Y2', 'Y3'], ['Y4', 'Y5']]),

  D('スパッタ装置(簡略)', '扉閉スイッチON→自動開始。粗引き→高真空→Ar導入→成膜→排気停止→大気開放。停止や扉開で中断します。学習用の簡略モデルです。', ['X10', 'X11', 'X12'], `
LDP X0
AND X2
ANI M10
SET M1
SET M10
RST M9
LD X1
ORI X2
AND M10
ANI M6
RST M1
RST M2
RST M3
RST M4
SET M5
LD M1
AND X10
SET M2
RST M1
LD M2
AND X11
SET M3
RST M2
LD M3
OUT T0 K30
LD T0
SET M4
RST M3
LD M4
OUT T1 K50
LD T1
SET M5
RST M4
LD M5
OUT T2 K30
LD T2
SET M6
RST M5
LD M6
AND X12
SET M9
RST M6
RST M10
LD M1
OR M2
OR M3
OR M4
OR M5
OUT Y0
LD M1
OUT Y1
LD M2
OR M3
OR M4
OR M5
OUT Y2
LD M2
OR M3
OR M4
OUT Y3
OUT Y4
LD M3
OR M4
OUT Y5
LD M4
AND X2
OUT Y6
LD M6
ANI Y4
OUT Y7
LD M9
OUT Y10`, { X0: '自動開始', X1: '停止PB', X2: '扉閉スイッチ', X10: '粗引き到達', X11: '高真空到達', X12: '大気圧', M1: '粗引き', M2: '高真空排気', M3: 'ガス安定', M4: '成膜', M5: '排気停止', M6: '大気開放', M9: '完了', M10: '工程中', T0: '安定時間', T1: '成膜時間', T2: 'TMP減速', Y0: 'ロータリーポンプ', Y1: '粗引き弁', Y2: '背圧弁', Y3: 'ターボポンプ', Y4: '主弁', Y5: 'Ar弁', Y6: 'RF電源', Y7: 'ベント弁', Y10: '完了ランプ' },
    () => ({ p: 5, film: 0 }), s => [...(s.p <= 1 ? ['X10'] : []), ...(s.p <= -3 ? ['X11'] : []), ...(s.p >= 5 ? ['X12'] : [])],
    (s, on, pressed, dt) => {
      // p は圧力(Pa)の常用対数
      const to = (target, speed) => { s.p += clamp(target - s.p, -speed * dt, speed * dt); };
      if (on('Y7')) to(5, 2.5);
      else if (on('Y5')) to(-0.3, 3);
      else if (on('Y3') && on('Y4') && on('Y2') && on('Y0') && s.p <= 1.2) to(-3.5, 1.5);
      else if (on('Y1') && on('Y0')) to(0.8, 1.6);
      if (on('Y6') && on('Y5')) s.film += 20 * dt;
      if (!pressed('X2') && s.p >= 5) s.film = 0;
    },
    (s, on, pressed) => {
      const v = (x, y, id, label) => R(x - 11, y - 9, 22, 18, on(id) ? 'run' : 'frame') + T(x, y + 24, label);
      return R(200, 20, 160, 90, 'frame') + R(230, 28, 100, 12, on('Y6') ? 'red' : 'off') + (on('Y6') ? [250, 265, 280, 295, 310].map(x => L(x, 42, x, 88 - s.film * 0.05, 'plasma')).join('') : '') +
        R(240, 92, 80, 6, 'part') + R(240, 92 - Math.min(14, s.film * 0.14), 80, Math.min(14, s.film * 0.14), 'blue') + T(280, 66, pressed('X2') ? '扉 閉' : '扉 開') +
        L(360, 45, 430, 45) + v(395, 45, 'Y5', 'Ar') + T(455, 49, 'ガス') + L(200, 45, 130, 45) + v(165, 45, 'Y7', 'ベント') +
        L(280, 110, 280, 135) + L(280, 135, 90, 135) + v(230, 135, 'Y4', '主弁') + C(180, 135, 14, on('Y3') ? 'run' : 'frame') + T(180, 160, 'TMP') + v(130, 135, 'Y2', '背圧弁') + C(80, 135, 14, on('Y0') ? 'run' : 'frame') + T(80, 160, 'RP') +
        L(340, 110, 340, 150) + L(340, 150, 80, 150, 'mark') + v(340, 130, 'Y1', '粗引き') +
        T(510, 90, `圧力 ${s.p >= 0 ? Math.round(10 ** s.p).toLocaleString() : (10 ** s.p).toExponential(1)} Pa`) + T(510, 112, `膜厚 ${Math.round(s.film)} nm`);
    }, [['Y6', 'Y7'], ['Y4', 'Y7'], ['Y1', 'Y4']]),
];
