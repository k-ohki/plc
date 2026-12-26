# 対象: 三菱 MELSEC iQ-F (FX5U)

実機・GX Works3での照合は未実施。公開情報と一般的なMELSECの仕様からの推測を含む。
キーエンスKV版はコミット `e10c9e3`。

## 対応
- 接点: LD LDI LDP LDF / AND ANI ANDP ANDF / OR ORI ORP ORF、比較(= <> > >= < <=、16ビット)
- ブロック: ANB ORB MPS MRD MPP INV MEP MEF MC MCR
- 出力: OUT SET RST PLS PLF
- タイマ: OUT(100ms) OUTH(10ms) OUTHS(1ms)、積算はST。加算式
- カウンタ: OUT C、RSTするまで値を保持
- 応用(末尾Pは立上り実行): MOV INC DEC ADD SUB MUL DIV ALT ZRST
- デバイス: X Y(8進数) M L B S F T ST C D W R、SM400-403 410 412、M8000-8003 8012 8013

## 未対応
32ビット命令(DMOVなど)、FOR/NEXT、CALL、ステップラダー、インデックス修飾、シフト命令、ST言語、ラベル、特殊データレジスタ。
未対応の命令があると画面に警告を出し、検証を止める。

## 推測した点(実物で確認が必要)
- GX Worksから書き出した命令一覧CSVの列構成(「命令」「I/O(デバイス)」列、2つ目のオペランドは次の行)
- 同一スキャン内のタイマ更新のタイミング、設定値K0のタイマ・カウンタの動き
- MC区間内でのパルス命令の動き
- MUL/DIVの上位・余りのワードは、回路内でそのデバイスを使っている場合だけ書き込む
- 図の見た目はGX Works3の完全な再現ではない
