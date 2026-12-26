// サンプルデータ(架空)。実データができたらこのファイルだけ差し替える。
const make = (name, desc, body, cm) => ({ name, desc, cm, text: `DEVICE:135\n;MODULE:Main\n;MODULE_TYPE:0\n${body.trim()}\nEND\nENDH\n` });
export const SAMPLES = [
  make('1. 自己保持', '起動を押すと運転が続き、停止で止まります。', `
LD R000
OR MR000
ANB R001
OUT MR000
LD MR000
OUT R500
OUT R501`, { R000: '起動PB', R001: '停止PB', MR000: '運転中', R500: 'モーター', R501: '運転ランプ' }),
  make('2. 正転・逆転インターロック', '片方の運転中は反対側を起動できません。停止してから切り替えます。', `
LD R000
OR MR000
ANB R002
ANB MR001
OUT MR000
LD R001
OR MR001
ANB R002
ANB MR000
OUT MR001
LD MR000
OUT R500
LD MR001
OUT R501`, { R000: '正転PB', R001: '逆転PB', R002: '停止PB', MR000: '正転中', MR001: '逆転中', R500: '正転モーター', R501: '逆転モーター' }),
  make('3. オンディレイタイマ', '起動の3秒後にモーターが回ります。', `
LD R000
OR MR000
ANB R001
OUT MR000
LD MR000
TMR T0 #30
LD T0
OUT R500
LD MR000
OUT R501`, { R000: '起動PB', R001: '停止PB', MR000: '運転中', T0: '起動遅延', R500: 'モーター', R501: '準備ランプ' }),
  make('4. フリッカ(点滅)', 'スイッチON中、ランプが0.5秒ごとに点滅します。', `
LD R000
ANB T1
TMR T0 #5
LD T0
TMR T1 #5
LD T0
OUT R500`, { R000: '点滅スイッチ', T0: '消灯時間', T1: '点灯時間', R500: '点滅ランプ' }),
  make('5. 異常停止とリセット', '異常ボタンで停止し、リセットするまで再起動できません。', `
LD R000
OR MR000
ANB R001
ANB MR100
OUT MR000
LD MR000
OUT R500
LD R002
SET MR100
LD R003
ANB R002
RES MR100
LD MR100
OUT R501`, { R000: '起動PB', R001: '停止PB', R002: '異常検出', R003: '異常リセット', MR000: '運転中', MR100: '異常保持', R500: 'モーター', R501: '異常ランプ' }),
  make('6. 不具合例: 二重コイル', '起動してもモーターが回りません。後ろのOUT R500が上書きするためです。', `
LD R000
OR MR000
ANB R001
OUT MR000
LD MR000
OUT R500
LD R002
OUT R500`, { R000: '起動PB', R001: '停止PB', R002: '手動スイッチ', MR000: '運転中', R500: 'モーター' }),
  make('7. 不具合例: インターロック漏れ', 'インターロックがなく、正転中に逆転も起動できます。「検証する」で手順が分かります。', `
LD R000
OR MR000
ANB R002
OUT MR000
LD R001
OR MR001
ANB R002
OUT MR001
LD MR000
OUT R500
LD MR001
OUT R501`, { R000: '正転PB', R001: '逆転PB', R002: '停止PB', MR000: '正転中', MR001: '逆転中', R500: '正転モーター', R501: '逆転モーター' }),
];
