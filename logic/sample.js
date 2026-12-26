// サンプルデータ(架空)。実データができたらこのファイルだけ差し替える。
const make = (name, desc, body, cm) => ({ name, desc, cm, text: `${body.trim()}\nEND\n` });
export const SAMPLES = [
  make('1. 自己保持', '起動を押すと運転が続き、停止で止まります。', `
LD X0
OR M0
ANI X1
OUT M0
LD M0
OUT Y0
OUT Y1`, { X0: '起動PB', X1: '停止PB', M0: '運転中', Y0: 'モーター', Y1: '運転ランプ' }),
  make('2. 正転・逆転インターロック', '片方の運転中は反対側を起動できません。停止してから切り替えます。', `
LD X0
OR M0
ANI X2
ANI M1
OUT M0
LD X1
OR M1
ANI X2
ANI M0
OUT M1
LD M0
OUT Y0
LD M1
OUT Y1`, { X0: '正転PB', X1: '逆転PB', X2: '停止PB', M0: '正転中', M1: '逆転中', Y0: '正転モーター', Y1: '逆転モーター' }),
  make('3. オンディレイタイマ', '起動の3秒後にモーターが回ります。', `
LD X0
OR M0
ANI X1
OUT M0
LD M0
OUT T0 K30
LD T0
OUT Y0
LD M0
OUT Y1`, { X0: '起動PB', X1: '停止PB', M0: '運転中', T0: '起動遅延', Y0: 'モーター', Y1: '準備ランプ' }),
  make('4. フリッカ(点滅)', 'スイッチON中、ランプが0.5秒ごとに点滅します。', `
LD X0
ANI T1
OUT T0 K5
LD T0
OUT T1 K5
LD T0
OUT Y0`, { X0: '点滅スイッチ', T0: '消灯時間', T1: '点灯時間', Y0: '点滅ランプ' }),
  make('5. 異常停止とリセット', '異常ボタンで停止し、リセットするまで再起動できません。', `
LD X0
OR M0
ANI X1
ANI M100
OUT M0
LD M0
OUT Y0
LD X2
SET M100
LD X3
ANI X2
RST M100
LD M100
OUT Y1`, { X0: '起動PB', X1: '停止PB', X2: '異常検出', X3: '異常リセット', M0: '運転中', M100: '異常保持', Y0: 'モーター', Y1: '異常ランプ' }),
  make('6. 不具合例: 二重コイル', '起動してもモーターが回りません。後ろのOUT Y0が上書きするためです。', `
LD X0
OR M0
ANI X1
OUT M0
LD M0
OUT Y0
LD X2
OUT Y0`, { X0: '起動PB', X1: '停止PB', X2: '手動スイッチ', M0: '運転中', Y0: 'モーター' }),
  make('7. 不具合例: インターロック漏れ', 'インターロックがなく、正転中に逆転も起動できます。「検証する」で手順が分かります。', `
LD X0
OR M0
ANI X2
OUT M0
LD X1
OR M1
ANI X2
OUT M1
LD M0
OUT Y0
LD M1
OUT Y1`, { X0: '正転PB', X1: '逆転PB', X2: '停止PB', M0: '正転中', M1: '逆転中', Y0: '正転モーター', Y1: '逆転モーター' }),
  make('8. 個数カウントと比較', '「ワーク検知」を押すたびにD0が増え、5個で満杯ランプが点きます。C0は同じ数をカウンタで数えます。', `
LDP X0
INC D0
LD X0
OUT C0 K5
LD>= D0 K5
OUT Y0
LD C0
OUT Y1
LD X1
MOV K0 D0
RST C0`, { X0: 'ワーク検知', X1: 'リセット', D0: '個数', C0: '回数', Y0: '満杯ランプ', Y1: 'カウント完了' }),
];
