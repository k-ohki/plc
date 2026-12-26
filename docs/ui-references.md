# 参考にしたUI・指針(調査日 2026-12-27)

形を真似るのではなく、採る考え方を記録する。

| 参考 | 要点 | この設計での使い方 |
|---|---|---|
| [Apple HIG Toolbars](https://developer.apple.com/design/human-interface-guidelines/toolbars) | 項目を詰め込まない。グループは3つまでが目安。記号を優先し、低頻度の操作はMoreへ | 上部1段を「選択(左)・作図道具(中央)・操作(右)」の3群にする。読込やコピーは⋯へ |
| [Apple Design Tips](https://developer.apple.com/design/tips) | タップ領域は44×44pt以上 | バーと入力ボタンは44px |
| [WCAG 2.2 2.5.8](https://w3.org/WAI/standards-guidelines/wcag/new-in-22/) | ポインタ対象は最低24×24px | 密度が必要な回路マスの下限。28px以上を目標にする |
| [WCAG 1.4.11](https://w3.org/WAI/WCAG22/Understanding/non-text-contrast) | 意味のある図形は背景と3:1以上(文字は4.5:1) | 線・記号・選択状態の色を数値で確認する |
| [ISA-101系の高性能HMI](https://control.com/technical-articles/going-gray/) | 画面は無彩色を基本にし、色は注意が必要な所だけ。画面前にスタイルを決め、一貫させる | 色は「通電(緑)」「選択(青)」「異常(赤)」だけ。色を先に変数で定義 |
| [Figma UI3の経緯](https://feedme.design/figmas-ui3-balancing-bold-moves-with-user-feedback) | 作業面を主役にする。浮動パネルは不評で固定に戻された | 常設の浮動パネルは作らない。詳細は固定の右ドロワー |
| [OpenPLC Editor](https://edge.autonomylogic.com/docs/openplc-editor/workspace-overview/workspace-layout) | 中央が編集面。左の帯で機能を切替え、LD用の道具は編集中だけ出る | 機能は右端のタブで切替え、同時に1つだけ開く |
| KV STUDIOなどのラダーエディタ([画面構成](https://www.manualsdir.com/manuals/658146/keyence-kv-series.html?page=51)) | 左右の母線、行番号、部品をアイコンで入力 | 母線を全行で連続させ、行番号は欄外に小さく置く |
| 印刷されたシーケンス図 | 線と記号が主で、文字はデバイス名程度。余白が行を区切る | 行の枠線をなくし、命令語を回路に書かない |
