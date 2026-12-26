#!/usr/bin/env python3
"""画面操作のテスト。 usage: e2e.py"""
import re, sys, pathlib
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent.parent / 'tools'))
from eval_ui import serve
from playwright.sync_api import sync_playwright

WEB = str(pathlib.Path(__file__).resolve().parent.parent / 'web')
MOCK = """window.claude={use:async k=>k==='sample'?Object.assign(async(p,o)=>o.onText({text:'指摘はありません(模擬)'}),
 {json:async()=>({name:'模擬回路',il:'LD X0\\nAND X2\\nOUT Y0',comments:{X2:'<b>許可</b>'},note:'AND条件を追加'})}):null}"""
OVERLAP = """() => [...document.querySelectorAll('#ladder .rung-svg')].flatMap(s => {
  const t = [...s.querySelectorAll('text')].filter(e => e.textContent).map(e => [e.textContent, e.getBoundingClientRect()]);
  return t.flatMap(([a, r], i) => t.slice(i + 1).filter(([, q]) => Math.min(r.right, q.right) - Math.max(r.left, q.left) > 1 && Math.min(r.bottom, q.bottom) - Math.max(r.top, q.top) > 2).map(([b]) => a + '/' + b)); })"""
failed = []

def ok(name, cond, extra=''):
    print(('ok  ' if cond else 'NG  ') + name + (f'  {extra}' if extra and not cond else ''))
    if not cond:
        failed.append(name)

def in_view(page, sel):
    b = page.locator(sel).bounding_box()
    v = page.viewport_size
    return b and b['x'] >= 0 and b['y'] >= 0 and b['x'] + b['width'] <= v['width'] and b['y'] + b['height'] <= v['height']

def run(browser, url, w, h):
    print(f'--- {w}x{h}')
    page = browser.new_page(viewport={'width': w, 'height': h})
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.add_init_script(MOCK)
    page.goto(url)
    page.wait_for_selector('#ladder .rung')
    src = lambda: page.input_value('#src').split('END')[0].strip().split('\n')
    pick = lambda name: (page.select_option('#pick', label=name), page.wait_for_timeout(150))
    tool = lambda name: page.click(f'#tools [aria-label="{name}"]')
    mode = lambda m: (page.click(f'#mode-{m}'), page.wait_for_timeout(200))
    cell = lambda n, at: page.click(f'.cell[data-n="{n}"][data-at="{at}"]')
    rail = lambda n: page.click(f'#rail-{n}')

    ok('初回表示に回路がある', page.locator('#ladder .rung-svg .dev').count() > 0)
    ok('上部の操作がはみ出さない', page.evaluate("[...document.querySelectorAll('#top button, #top select')].every(e => { const r = e.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth; })"))
    pick('UFOキャッチャー')
    ok('ラベルが重ならない', not page.evaluate(OVERLAP), page.evaluate(OVERLAP)[:5])
    before = page.inner_html('#machine')
    page.hover('#inputs button'); page.mouse.down(); page.wait_for_timeout(800); page.mouse.up()
    ok('ボタンで装置図が動く', page.inner_html('#machine') != before)
    ok('回路が通電表示される', page.locator('.cell.on').count() > 0)

    page.click('#chartbtn'); page.wait_for_timeout(200)
    ok('タイムチャートが表示される', page.locator('#scope .wave').count() > 10)
    page.click('#pause'); page.wait_for_timeout(200); t0 = page.inner_text('#clock'); page.wait_for_timeout(400)
    ok('一時停止で時間が止まる', page.inner_text('#clock') == t0, t0)
    page.click('#stepbtn'); page.wait_for_timeout(250)
    ok('1コマ送りで進む', page.inner_text('#clock') != t0, page.inner_text('#clock'))
    page.click('#pause2'); ok('チャート内のボタンで再開', page.locator('#pause').inner_text() == '一時停止')
    page.select_option('#span', '5000'); page.wait_for_timeout(5600); page.click('#pause2'); page.wait_for_timeout(200)
    t1 = page.inner_text('#clock'); page.fill('#back', '0'); page.wait_for_timeout(200)
    ok('停止中は過去にさかのぼれる', page.is_visible('#back') and page.inner_text('#clock') != t1, t1 + ' -> ' + page.inner_text('#clock'))
    page.click('#pause'); page.select_option('#span', '10000'); page.click('#chartbtn')
    ok('モニタ中は編集ツールを出さない', not page.is_visible('#tools') and not page.is_visible('#undo') and not page.is_visible('#rail-parts'))
    page.click('.cell[data-n="0"][data-at="0,0"]'); ok('モニタ中は回路を編集しない', not page.is_visible('#pop'))
    mode('edit')
    ok('編集モードは編集ツールだけ', page.is_visible('#tools') and not page.is_visible('#pause') and not page.is_visible('#chartbtn') and not page.is_visible('#dock'))
    ok('編集モードは通電表示をしない', page.locator('#ladder .cell.on, #ladder .wire.flow, #ladder .coil.lit').count() == 0)
    ok('編集ツールがはみ出さない', page.evaluate("[...document.querySelectorAll('#top button, #top select')].every(e => { const r = e.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth; })"))
    mode('monitor')
    ok('チャートを閉じられる', not page.is_visible('#pane-monitor'))
    ok('上部バーが横にはみ出さない', page.evaluate('document.getElementById("top").scrollWidth <= document.getElementById("top").clientWidth'))

    pick('3. オンディレイタイマ'); page.hover('#inputs button'); page.mouse.down(); page.wait_for_timeout(700)
    value = page.locator('#ladder .value').first.text_content()
    ok('タイマの現在値が加算で出る', 0 < int(value) < 30, value)
    ok('導通中の接点とONのコイルを塗る', page.locator('#ladder .cell.on .state').count() > 0 and page.locator('#ladder .coil.lit').count() > 0)
    ok('通電した配線が色づく', page.locator('#ladder .wire.flow').count() > 0)
    page.mouse.up(); page.click('#simreset'); page.wait_for_timeout(200)
    ok('リセットで現在値が0に戻る', page.locator('#ladder .value').first.text_content() == '0')
    ok('現在値と他の文字が重ならない', not page.evaluate(OVERLAP), page.evaluate(OVERLAP)[:5])
    rail('code'); page.fill('#src', 'LDP SM412\nINC D0\nLD>= D0 K1\nOUT Y0\nLD SM400\nADD D0 K100 D10\nEND\n'); page.wait_for_timeout(1700)
    ok('データの現在値が出る', int(page.locator('#ladder .value').first.text_content()) >= 1)
    ok('比較接点と応用命令が図になる', page.locator('#ladder pre').count() == 0 and page.locator('#ladder .rung-svg').count() == 4)
    ok('比較接点と出力が導通する', page.locator('#ladder .cell.on .state').count() >= 1 and page.locator('#ladder .coil.lit').count() == 1)
    ok('応用命令の文字が重ならない', not page.evaluate(OVERLAP), page.evaluate(OVERLAP)[:5])
    mode('edit')
    page.click('.cell[data-n="1"][data-at="0,0"]'); page.fill('#pop [aria-label="比較する値2"]', 'K5'); page.press('#pop [aria-label="比較する値2"]', 'Tab'); page.wait_for_timeout(100)
    ok('比較接点を編集できる', 'LD>= D0 K5' in page.input_value('#src'), page.input_value('#src'))
    page.keyboard.press('Escape'); rail('code')

    mode('edit'); pick('4. 自己保持')
    empty = page.locator('.rung.new').get_attribute('class') and page.locator('.rung').count() - 1
    start = src() if page.input_value('#src') else []
    tool('a接点'); cell(empty, '0,0')
    tool('出力'); cell(empty, 'o,0')
    ok('タップで接点と出力を置ける', src()[-2:] == ['LD X0', 'OUT Y0'], src())
    tool('選択'); cell(empty, '0,0')
    ok('部品の操作が画面内に出る', page.is_visible('#pop') and in_view(page, '#pop'))
    page.locator('#pop .chips button').filter(has=page.locator('b', has_text=re.compile('^X1$'))).click()
    ok('デバイスを2タップで変更', src()[-2] == 'LD X1', src())
    page.click('#pop [aria-label="b接点"]')
    ok('接点の種類を変更', src()[-2] == 'LDI X1', src())
    page.keyboard.press('Escape')
    ok('Escapeで閉じる', not page.is_visible('#pop'))
    tool('b接点'); cell(empty, '1,0') if page.locator(f'.cell[data-n="{empty}"][data-at="1,0"]').count() else None
    page.click('#undo'); page.click('#redo')
    ok('元に戻す・やり直す', src()[-2:] == ['LDI X1', 'OUT Y0'], src())
    n = page.locator('.rung').count()
    page.click(f'.gutter[data-n="{empty}"]')
    ok('回路の操作が画面内に出る', page.is_visible('#pop') and in_view(page, '#pop'))
    page.click('#pop [aria-label="複製"]')
    ok('回路を複製', page.locator('.rung').count() == n + 1)
    page.click('#pop [aria-label="削除"]')
    ok('回路を削除', page.locator('.rung').count() == n)
    page.click(f'.gutter[data-n="{empty}"]'); page.fill('#pop [aria-label="AIへの指示"]', '許可条件を追加'); page.click('#pop [aria-label="AIに指示"]'); page.wait_for_timeout(300)
    ok('行を選んでAIに指示', src()[-3:] == ['LD X0', 'AND X2', 'OUT Y0'], src())
    page.click('#pop [aria-label="よく使う回路に保存"]'); page.wait_for_timeout(200)
    ok('回路を保存', page.locator('#pane-parts .pair').count() == 1)
    ok('コメントのHTMLは文字として扱う', page.locator('#pop b b, .chips small b').count() == 0)
    page.keyboard.press('Escape')

    page.click('#pane-parts .list button >> nth=0'); page.wait_for_timeout(150)
    ok('よく使う形を挿入', page.locator('.rung').count() > n)
    page.fill('#pane-parts textarea', 'テスト'); page.click('#pane-parts button:has-text("AIで作成")'); page.wait_for_timeout(300)
    ok('AIで作成のプレビュー', page.locator('#pane-parts .preview .rung-svg').count() == 1)

    mode('monitor'); mode('edit'); pick('4. 自己保持'); rail('book') if not page.is_visible('#pane-book') else None
    page.click('#ansb'); page.click('#grade')
    ok('課題を採点できる', page.inner_text('#gresult').startswith('正解'), page.inner_text('#gresult'))
    page.click('#revert')
    ok('課題を最初の回路に戻せる', src() == ['LD X0', 'OUT M0', 'LD M0', 'OUT Y0'] and page.inner_text('#gresult') == '', src())
    page.click('#history [aria-label="元に戻す"]')
    ok('戻す前の回路にも取り消せる', 'OR M0' in src(), src())
    ok('課題のボタンがはみ出さない', page.evaluate("(() => { const d = document.querySelector('#drawer').getBoundingClientRect(); return [...document.querySelectorAll('#lesson button')].every(b => { const r = b.getBoundingClientRect(); return r.left >= d.left && r.right <= d.right; }); })()"))
    rail('check'); page.click('#verify')
    ok('自動検証', '状態を調査' in page.inner_text('#result'))
    pick('7. 不具合例: インターロック漏れ')
    if not page.is_visible('#pane-check'):
        rail('check')
    page.click('#verify')
    finding = page.locator('#result .finding')
    ok('不具合を検出して再現できる', finding.count() > 0)
    if finding.count():
        finding.first.click(); page.wait_for_timeout(2500)
    rail('ai'); page.click('#ask'); page.wait_for_timeout(200)
    ok('AI確認', '模擬' in page.inner_text('#ai'))
    rail('code')
    page.fill('#src', 'LD X0\nOUT Y0\nEND\n')
    ok('コード欄の変更が回路に反映', page.locator('#ladder .rung').count() == 2)
    rail('code')
    ok('パネルを閉じられる', not page.is_visible('#drawer'))

    mode('edit')
    page.click('#history [aria-label="その他"]')
    ok('メニューが画面内に出る', in_view(page, '#menu'))
    page.click('#menu button:has-text("コメントを表示")')
    ok('コメント表示', page.locator('.rung-svg .cm').count() > 0)
    page.set_input_files('#fm', files=[{'name': 'a.txt', 'mimeType': 'text/plain', 'buffer': 'LD X1\r\nOUT Y1\r\nEND\r\n'.encode('shift_jis')}]); page.wait_for_timeout(200)
    ok('ニモニックを読み込める', 'LD X1' in page.input_value('#src'))

    pick('スパッタ装置(簡略)')
    ok('大きい装置例でもラベルが重ならない', not page.evaluate(OVERLAP), page.evaluate(OVERLAP)[:5])
    ok('ページがはみ出さない', page.evaluate('document.documentElement.scrollWidth <= innerWidth && document.documentElement.scrollHeight <= innerHeight'))
    ok('横スクロールがない', page.evaluate("(() => { const l = document.querySelector('#ladder'); return l.scrollWidth <= l.clientWidth + 1; })()"))
    ok('例外なし', not errors, errors)
    page.close()

srv, url = serve(WEB)
with sync_playwright() as p:
    browser = p.chromium.launch()
    for size in [(1366, 1024), (1194, 834), (834, 1194), (700, 900), (600, 900)]:
        run(browser, url, *size)
    browser.close()
srv.shutdown()
print('NG:', len(failed), sorted(set(failed)))
sys.exit(bool(failed))
