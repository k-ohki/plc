// よく使う回路。追加はこのファイルに1件足すだけ。
const T = (group, name, note, il, cm = {}) => ({ group, name, note, il, cm });
const io = { R000: '起動PB', R001: '停止PB', MR000: '運転中', R500: 'モーター' };
export const TEMPLATES = [
  T('基本', '自己保持(停止優先)', '起動と停止が同時なら停止', 'LD R000\nOR MR000\nANB R001\nOUT MR000\nLD MR000\nOUT R500', io),
  T('基本', '自己保持(起動優先)', '起動と停止が同時なら起動', 'LD MR000\nANB R001\nOR R000\nOUT MR000', io),
  T('基本', 'セット・リセット', 'SETで保持しRESで解除', 'LD R000\nSET MR000\nLD R001\nRES MR000', io),
  T('基本', '2か所操作', '起動・停止を2か所から', 'LD R000\nOR R002\nOR MR000\nANB R001\nANB R003\nOUT MR000', { ...io, R002: '起動PB2', R003: '停止PB2' }),
  T('基本', 'インターロック(正逆)', '相手の運転中は起動不可', 'LD R000\nOR MR000\nANB R002\nANB MR001\nOUT MR000\nLD R001\nOR MR001\nANB R002\nANB MR000\nOUT MR001', { R000: '正転PB', R001: '逆転PB', R002: '停止PB', MR000: '正転中', MR001: '逆転中' }),
  T('タイマ', 'オンディレイ', '2秒後にON', 'LD R000\nTMR T0 #20\nLD T0\nOUT R500'),
  T('タイマ', 'オフディレイ', 'OFFしてから2秒後に切れる', 'LD R000\nOR R500\nANB T0\nOUT R500\nLD R500\nANB R000\nTMR T0 #20'),
  T('タイマ', '一定時間だけON', '押すと2秒間ON', 'LD R000\nDIFU MR001\nLD MR001\nOR MR000\nANB T0\nOUT MR000\nLD MR000\nTMR T0 #20\nLD MR000\nOUT R500'),
  T('タイマ', 'フリッカ(点滅)', '0.5秒ごとに点滅', 'LD R000\nANB T1\nTMR T0 #5\nLD T0\nTMR T1 #5\nLD T0\nOUT R500'),
  T('タイマ', '順序起動', '1台目の2秒後に2台目', 'LD MR000\nOUT R500\nTMR T0 #20\nLD T0\nOUT R501', { MR000: '運転中', T0: '順序待ち' }),
  T('パルス・回数', '立上りパルス', 'ONの瞬間だけ1スキャン', 'LD R000\nDIFU MR000'),
  T('パルス・回数', '立下りパルス', 'OFFの瞬間だけ1スキャン', 'LD R000\nDIFD MR000'),
  T('パルス・回数', '押すたびに切替', '1回押すごとにON/OFF', 'LD R000\nDIFU MR001\nLD MR001\nANB R500\nLD R500\nANB MR001\nORL\nOUT R500'),
  T('パルス・回数', 'カウンタ', '3回数えてON(書式は要確認)', 'LDB R001\nCNT C0 #3 R000\nLD C0\nOUT R500', { R001: 'カウンタ解除' }),
  T('運転・異常', '寸動と連続', 'R002を押す間だけ寸動', 'LD R000\nOR MR000\nANB R001\nANB R002\nOUT MR000\nLD R002\nOR MR000\nOUT R500', { ...io, R002: '寸動PB' }),
  T('運転・異常', '異常の保持とリセット', '原因が消えてから解除', 'LD R002\nSET MR100\nLD R003\nANB R002\nRES MR100', { R002: '異常検出', R003: '異常リセット', MR100: '異常保持' }),
  T('運転・異常', '異常ランプ点滅', '異常中は0.5秒点滅', 'LD MR100\nANB T1\nTMR T0 #5\nLD T0\nTMR T1 #5\nLD MR100\nAND T0\nOUT R501', { MR100: '異常保持', R501: '異常ランプ' }),
  T('運転・異常', '起動条件の確認', '条件がそろうときだけ起動', 'LD R002\nAND R003\nANB MR100\nOUT MR002\nLD R000\nAND MR002\nOR MR000\nANB R001\nOUT MR000', { ...io, R002: '原位置', R003: '準備完了', MR002: '起動条件', MR100: '異常保持' }),
];
