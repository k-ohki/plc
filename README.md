# MELSECラダー編集 試作

三菱MELSEC iQ-F(FX5U)風のニモニックをラダー図で表示・編集し、装置の動きを操作しながら確認して、AIにレビューしてもらうWebアプリの試作です。
GX Works3の全命令には対応していません(docs/mitsubishi.md参照)。実機の代わりにはならず、安全回路の確認にも使えません。

## 公開ページ
https://k-ohki.github.io/plc/

mainの`web/`を更新すると`gh-pages`ブランチへ自動反映されます。このページではAI確認・AI作成は使えません。

## 使い方
```sh
pnpm serve        # http://localhost:8765
pnpm test         # ロジックと画面操作のテスト(Node 22以上、PythonのPlaywright)
pnpm eval         # UIの自動計測
pnpm build:core   # Rustの判定部分を再ビルド(wasm32ターゲットが必要。sccacheがあれば使う)
```

## 構成
| 場所 | 内容 |
|---|---|
| `web/` | 画面(素のJavaScript、依存パッケージなし) |
| `web/logic/` | ニモニックの解析、グリッド変換、サンプル、課題、装置例 |
| `core/` | スキャン実行と不具合検証(Rust → WebAssembly) |
| `docs/` | [仕様](docs/spec.md) / [参考UI](docs/ui-references.md) / [UI評価](docs/ui-evaluation.md) |

AI確認・AI作成はclaude.aiのアーティファクト上でのみ動きます。
