// 装置例。回路(il)、装置の動き(step)、センサー(sense)、絵(draw)を1件にまとめる。
// 配線の割当: R000番台=操作、R100番台=センサー、R500番台=出力。実機の手順や安全回路を示すものではない。
const R = (x, y, w, h, cls = '') => `<rect x="${x}" y="${y}" width="${w}" height="${h}" class="${cls}"/>`;
const C = (x, y, r, cls = '') => `<circle cx="${x}" cy="${y}" r="${r}" class="${cls}"/>`;
const L = (x1, y1, x2, y2, cls = '') => `<path d="M${x1} ${y1}L${x2} ${y2}" class="${cls}"/>`;
const T = (x, y, s, cls = '') => `<text x="${x}" y="${y}" class="${cls}">${s}</text>`;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lamp = (x, y, on, color, label) => C(x, y, 20, on ? color : 'off') + T(x, y + 36, label);
const D = (name, desc, sensors, il, cm, init, sense, step, draw, rules = []) =>
  ({ name, desc, sensors, cm, init, sense, step, draw, rules, level: '装置例', text: `DEVICE:135\n;MODULE:Main\n;MODULE_TYPE:0\n${il.trim()}\nEND\nENDH\n` });
const none = () => ({}), noSense = () => [];

export const DEVICES = [
  D('早押しボタン', '先に押した方のランプだけが点きます。リセットで戻ります。(相手をロックする回路)', [], `
LD R000
ANB MR001
OR MR000
ANB R002
OUT MR000
LD R001
ANB MR000
OR MR001
ANB R002
OUT MR001
LD MR000
OUT R500
LD MR001
OUT R501`, { R000: '回答者A', R001: '回答者B', R002: 'リセット', MR000: 'A確定', MR001: 'B確定', R500: 'Aランプ', R501: 'Bランプ' },
    none, noSense, () => {}, (s, on) => lamp(220, 70, on('R500'), 'yellow', 'A') + lamp(380, 70, on('R501'), 'yellow', 'B'), [['R500', 'R501']]),

  D('信号機', '運転スイッチで青3秒→黄1秒→赤3秒を繰り返します。(タイマの連鎖)', [], `
LD R000
ANB T2
TMR T0 #30
LD T0
TMR T1 #10
LD T1
TMR T2 #30
LD R000
ANB T0
OUT R500
LD T0
ANB T1
OUT R501
LD T1
OUT R502`, { R000: '運転スイッチ', T0: '青時間', T1: '黄時間', T2: '赤時間', R500: '青', R501: '黄', R502: '赤' },
    none, noSense, () => {}, (s, on) => R(190, 35, 220, 80, 'frame') + lamp(230, 70, on('R500'), 'green', '青') + lamp(300, 70, on('R501'), 'yellow', '黄') + lamp(370, 70, on('R502'), 'red', '赤'), [['R500', 'R502']]),

  D('給水タンク', '下限を下回るとポンプが回り、上限で止まります。蛇口を開けて水を使ってみてください。', ['R100', 'R101'], `
LDB R100
OR MR000
ANB R101
AND R000
OUT MR000
LD MR000
OUT R500
LD R000
ANB R100
OUT R501`, { R000: '自動運転スイッチ', R001: '蛇口スイッチ', R100: '下限センサ', R101: '上限センサ', MR000: '給水中', R500: '給水ポンプ', R501: '渇水ランプ' },
    () => ({ v: 10 }), s => [...(s.v >= 20 ? ['R100'] : []), ...(s.v >= 90 ? ['R101'] : [])],
    (s, on, pressed, dt) => { s.v = clamp(s.v + ((on('R500') ? 22 : 0) - (pressed('R001') ? 12 : 0)) * dt, 0, 100); },
    (s, on) => R(230, 15, 140, 130, 'frame') + R(231, 145 - s.v * 1.3, 138, s.v * 1.3, 'water') + L(220, 28, 380, 28, 'mark') + T(410, 32, '上限') + L(220, 119, 380, 119, 'mark') + T(410, 123, '下限') + T(300, 90, `${Math.round(s.v)}%`) + T(150, 40, on('R500') ? '給水中 ▶' : '停止'), []),

  D('自動ドア', '人検知で開き、全開で人がいなくなって2秒後に閉まります。(正逆モーターとリミットスイッチ)', ['R100', 'R101'], `
LD R000
SET MR000
LD R100
ANB R000
TMR T0 #20
LD T0
RES MR000
LD MR000
ANB R100
ANB R501
OUT R500
LDB MR000
ANB R101
ANB R500
OUT R501`, { R000: '人検知スイッチ', R100: '全開LS', R101: '全閉LS', MR000: '開要求', T0: '閉待ち', R500: '開モーター', R501: '閉モーター' },
    () => ({ p: 0 }), s => [...(s.p >= 1 ? ['R100'] : []), ...(s.p <= 0 ? ['R101'] : [])],
    (s, on, pressed, dt) => { s.p = clamp(s.p + ((on('R500') ? 1 : 0) - (on('R501') ? 1 : 0)) * 0.6 * dt, 0, 1); },
    (s, on, pressed) => R(180, 15, 240, 130, 'frame') + R(181, 16, 119 - s.p * 100, 128, 'part') + R(300 + s.p * 100, 16, 119 - s.p * 100, 128, 'part') + (pressed('R000') ? C(470, 80, 14, 'blue') + R(458, 96, 24, 40, 'blue') : ''), [['R500', 'R501']]),

  D('搬送と押し出し', '運転中にワークを投入すると、センサー位置で停止し、シリンダが押し出して戻ります。', ['R100', 'R101', 'R102'], `
LD R001
OR MR000
ANB R002
OUT MR000
LD R100
AND MR000
SET MR001
LD R101
RES MR001
LD MR001
OUT R501
LD MR000
ANB R100
AND R102
OUT R500`, { R000: 'ワーク投入', R001: '起動PB', R002: '停止PB', R100: '到着センサ', R101: '前進端', R102: '後退端', MR000: '運転中', MR001: '押出し中', R500: 'コンベア', R501: 'シリンダ出' },
    () => ({ x: null, c: 0, n: 0 }), s => [...(s.x !== null && s.x >= 70 ? ['R100'] : []), ...(s.c >= 1 ? ['R101'] : []), ...(s.c <= 0 ? ['R102'] : [])],
    (s, on, pressed, dt) => {
      if (pressed('R000') && s.x === null) s.x = 0;
      if (s.x !== null && on('R500')) s.x = Math.min(70, s.x + 30 * dt);
      s.c = clamp(s.c + (on('R501') ? 2 : -2) * dt, 0, 1);
      if (s.x !== null && s.x >= 70 && s.c > 0.8) { s.x = null; s.n++; }
    },
    (s, on) => R(80, 90, 380, 18, on('R500') ? 'run' : 'frame') + (s.x === null ? '' : R(90 + s.x * 4.5, 64, 30, 26, 'part')) + R(400, 4, 40, 24, 'frame') + R(412, 28, 16, s.c * 52, 'blue') + C(420, 116, 5, s.x !== null && s.x >= 70 ? 'red' : 'off') + T(420, 136, 'センサ') + T(530, 60, `排出 ${s.n}個`)),

  D('UFOキャッチャー', '「右」を押している間は右へ、離すと次に「奥」を操作。離すと自動で下降→つかむ→上昇→戻る。景品は右60・奥50の位置です。', ['R100', 'R101', 'R102', 'R103', 'R104', 'R105'], `
LDP R000
ANB MR010
SET MR001
LD MR001
SET MR010
LD MR001
LDB R000
OR R104
ANL
SET MR002
RES MR001
LD MR002
ANP R001
SET MR003
RES MR002
LD MR003
LDB R001
OR R105
ANL
SET MR004
RES MR003
LD MR004
AND R103
SET MR005
RES MR004
LD MR005
TMR T0 #10
LD T0
SET MR006
RES MR005
LD MR006
AND R102
SET MR007
RES MR006
LD MR007
AND R100
AND R101
SET MR008
RES MR007
LD MR008
TMR T1 #10
LD T1
RES MR008
RES MR010
LD MR001
ANB R104
OUT R500
LD MR007
ANB R100
OUT R501
LD MR003
ANB R105
OUT R502
LD MR007
ANB R101
OUT R503
LD MR004
ANB R103
OUT R504
LD MR006
ANB R102
OUT R505
LD MR005
OR MR006
OR MR007
OUT R506`, { R000: '右ボタン', R001: '奥ボタン', R100: '左端', R101: '手前端', R102: '上端', R103: '下端', R104: '右端', R105: '奥端', MR001: '右移動', MR002: '奥待ち', MR003: '奥移動', MR004: '下降', MR005: 'つかみ', MR006: '上昇', MR007: '戻り', MR008: '放す', MR010: 'プレイ中', T0: 'つかみ時間', T1: '放し時間', R500: '右モーター', R501: '左モーター', R502: '奥モーター', R503: '手前モーター', R504: '下降モーター', R505: '上昇モーター', R506: '爪閉' },
    () => ({ x: 0, y: 0, z: 0, got: 0, px: 60, py: 50, hold: false, closed: false }),
    s => [['R100', s.x <= 0], ['R101', s.y <= 0], ['R102', s.z <= 0], ['R103', s.z >= 100], ['R104', s.x >= 100], ['R105', s.y >= 100]].filter(a => a[1]).map(a => a[0]),
    (s, on, pressed, dt) => {
      const mv = (v, plus, minus, speed) => clamp(v + ((on(plus) ? 1 : 0) - (on(minus) ? 1 : 0)) * speed * dt, 0, 100);
      s.x = mv(s.x, 'R500', 'R501', 40); s.y = mv(s.y, 'R502', 'R503', 40); s.z = mv(s.z, 'R504', 'R505', 80);
      if (on('R506') && !s.closed && s.z > 90) s.hold = Math.abs(s.x - s.px) <= 10 && Math.abs(s.y - s.py) <= 12;
      if (!on('R506') && s.closed && s.hold) { s.px = s.x; s.py = s.y; s.hold = false; if (s.x < 5 && s.y < 5) { s.got++; s.px = 60; s.py = 50; } }
      if (s.hold) { s.px = s.x; s.py = s.y; }
      s.closed = on('R506');
    },
    (s, on) => {
      const X = v => 40 + v * 2.2, Y = v => 130 - v * 1.1, Z = v => 30 + v * 0.95, claw = on('R506') ? 5 : 13;
      return T(150, 12, '上から') + R(30, 16, 240, 124, 'frame') + C(X(s.px), Y(s.py), 8, 'yellow') + L(X(s.x), 16, X(s.x), 140, 'mark') + C(X(s.x), Y(s.y), 11, 'ring') +
        T(440, 12, '横から') + R(320, 16, 240, 124, 'frame') + L(X(s.x) + 290, 16, X(s.x) + 290, Z(s.z)) + L(X(s.x) + 290, Z(s.z), X(s.x) + 290 - claw, Z(s.z) + 14) + L(X(s.x) + 290, Z(s.z), X(s.x) + 290 + claw, Z(s.z) + 14) +
        C(X(s.px) + 290, s.hold ? Z(s.z) + 14 : 130, 8, 'yellow') + T(590, 80, `獲得${s.got}`);
    }, [['R500', 'R501'], ['R502', 'R503'], ['R504', 'R505']]),

  D('スパッタ装置(簡略)', '扉閉スイッチON→自動開始。粗引き→高真空→Ar導入→成膜→排気停止→大気開放。停止や扉開で中断します。学習用の簡略モデルです。', ['R100', 'R101', 'R102'], `
LDP R000
AND R002
ANB MR010
SET MR001
SET MR010
RES MR009
LD R001
ORB R002
AND MR010
ANB MR006
RES MR001
RES MR002
RES MR003
RES MR004
SET MR005
LD MR001
AND R100
SET MR002
RES MR001
LD MR002
AND R101
SET MR003
RES MR002
LD MR003
TMR T0 #30
LD T0
SET MR004
RES MR003
LD MR004
TMR T1 #50
LD T1
SET MR005
RES MR004
LD MR005
TMR T2 #30
LD T2
SET MR006
RES MR005
LD MR006
AND R102
SET MR009
RES MR006
RES MR010
LD MR001
OR MR002
OR MR003
OR MR004
OR MR005
OUT R500
LD MR001
OUT R501
LD MR002
OR MR003
OR MR004
OR MR005
OUT R502
LD MR002
OR MR003
OR MR004
OUT R503
OUT R504
LD MR003
OR MR004
OUT R505
LD MR004
AND R002
OUT R506
LD MR006
ANB R504
OUT R507
LD MR009
OUT R508`, { R000: '自動開始', R001: '停止PB', R002: '扉閉スイッチ', R100: '粗引き到達', R101: '高真空到達', R102: '大気圧', MR001: '粗引き', MR002: '高真空排気', MR003: 'ガス安定', MR004: '成膜', MR005: '排気停止', MR006: '大気開放', MR009: '完了', MR010: '工程中', T0: '安定時間', T1: '成膜時間', T2: 'TMP減速', R500: 'ロータリーポンプ', R501: '粗引き弁', R502: '背圧弁', R503: 'ターボポンプ', R504: '主弁', R505: 'Ar弁', R506: 'RF電源', R507: 'ベント弁', R508: '完了ランプ' },
    () => ({ p: 5, film: 0 }), s => [...(s.p <= 1 ? ['R100'] : []), ...(s.p <= -3 ? ['R101'] : []), ...(s.p >= 5 ? ['R102'] : [])],
    (s, on, pressed, dt) => {
      // p は圧力(Pa)の常用対数
      const to = (target, speed) => { s.p += clamp(target - s.p, -speed * dt, speed * dt); };
      if (on('R507')) to(5, 2.5);
      else if (on('R505')) to(-0.3, 3);
      else if (on('R503') && on('R504') && on('R502') && on('R500') && s.p <= 1.2) to(-3.5, 1.5);
      else if (on('R501') && on('R500')) to(0.8, 1.6);
      if (on('R506') && on('R505')) s.film += 20 * dt;
      if (!pressed('R002') && s.p >= 5) s.film = 0;
    },
    (s, on, pressed) => {
      const v = (x, y, id, label) => R(x - 11, y - 9, 22, 18, on(id) ? 'run' : 'frame') + T(x, y + 24, label);
      return R(200, 20, 160, 90, 'frame') + R(230, 28, 100, 12, on('R506') ? 'red' : 'off') + (on('R506') ? [250, 265, 280, 295, 310].map(x => L(x, 42, x, 88 - s.film * 0.05, 'plasma')).join('') : '') +
        R(240, 92, 80, 6, 'part') + R(240, 92 - Math.min(14, s.film * 0.14), 80, Math.min(14, s.film * 0.14), 'blue') + T(280, 66, pressed('R002') ? '扉 閉' : '扉 開') +
        L(360, 45, 430, 45) + v(395, 45, 'R505', 'Ar') + T(455, 49, 'ガス') + L(200, 45, 130, 45) + v(165, 45, 'R507', 'ベント') +
        L(280, 110, 280, 135) + L(280, 135, 90, 135) + v(230, 135, 'R504', '主弁') + C(180, 135, 14, on('R503') ? 'run' : 'frame') + T(180, 160, 'TMP') + v(130, 135, 'R502', '背圧弁') + C(80, 135, 14, on('R500') ? 'run' : 'frame') + T(80, 160, 'RP') +
        L(340, 110, 340, 150) + L(340, 150, 80, 150, 'mark') + v(340, 130, 'R501', '粗引き') +
        T(510, 90, `圧力 ${s.p >= 0 ? Math.round(10 ** s.p).toLocaleString() : (10 ** s.p).toExponential(1)} Pa`) + T(510, 112, `膜厚 ${Math.round(s.film)} nm`);
    }, [['R506', 'R507'], ['R504', 'R507'], ['R501', 'R504']]),
];
