// ボタン(外部入力)と出力機器を回路から拾う。
export function io(model, cm, inputNames) {
  const written = new Set();
  for (const r of model.rungs) for (const b of r.branches) b.outs.forEach(o => written.add(o.args[0]));
  return {
    inputs: inputNames.map(d => ({ d, name: cm[d] || d, hold: /スイッチ|SW|手動/i.test(cm[d] || '') })),
    outputs: [...written].filter(d => /^Y\d+$/.test(d)).sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))
      .map(d => ({ d, name: cm[d] || d, motor: /モータ|コンベア|ポンプ|ファン/.test(cm[d] || ''), reverse: /逆/.test(cm[d] || '') })),
  };
}
export const key = d => d.toUpperCase().replace(/^([A-Z]+)0*(?=\d)/, '$1');
