#!/usr/bin/env python3
"""docs/ui-evaluation.md の自動計測。 usage: eval_ui.py <webディレクトリ> [スクリーンショット出力先]"""
import functools, http.server, json, sys, threading
from playwright.sync_api import sync_playwright

VIEWPORTS = [(1366, 1024), (1194, 834), (834, 1194)]
MEASURE = r"""() => {
  const vw = innerWidth, vh = innerHeight, q = s => [...document.querySelectorAll(s)];
  const shown = e => { const r = e.getBoundingClientRect(), s = getComputedStyle(e);
    if (!r.width || !r.height || s.visibility === 'hidden' || r.bottom <= 0 || r.right <= 0 || r.top >= vh || r.left >= vw) return false;
    const at = document.elementFromPoint(Math.min(vw - 1, Math.max(0, r.x + r.width / 2)), Math.min(vh - 1, Math.max(0, r.y + r.height / 2)));
    return !!at && (e === at || e.contains(at) || at.contains(e)); };
  const L = document.querySelector('#ladder').getBoundingClientRect();
  const area = Math.max(0, Math.min(L.right, vw) - Math.max(L.left, 0)) * Math.max(0, Math.min(L.bottom, vh) - Math.max(L.top, 0));
  const rungs = q('#ladder .rung');
  const inside = rungs.filter(e => { const r = e.getBoundingClientRect(); return r.top >= L.top - 1 && r.bottom <= Math.min(L.bottom, vh) + 1 && r.right <= vw + 1; });
  const controls = q('button,select,input:not([type=file]),textarea,summary,label.file').filter(e => !e.closest('#ladder') && shown(e));
  const big = controls.filter(e => { const r = e.getBoundingClientRect(); return Math.min(r.width, r.height) >= 43.5; });
  const cells = q('#ladder .cell > rect:first-child').map(e => { const r = e.getBoundingClientRect(); return Math.min(r.width, r.height); }).filter(v => v > 0); // 非表示のマスは除く
  const rgb = c => { const m = c.match(/[\d.]+/g); if (!m) return null; const k = c.startsWith('color(') ? 255 : 1; return [m[0] * k, m[1] * k, m[2] * k, m[3] === undefined ? 1 : +m[3]]; };
  const lum = c => { const f = v => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }; return .2126 * f(c[0]) + .7152 * f(c[1]) + .0722 * f(c[2]); };
  const bg = e => { for (; e; e = e.parentElement) { const c = rgb(getComputedStyle(e).backgroundColor); if (c && c[3] > .5) return c; } return [255, 255, 255]; };
  let minFont = 99; const low = [];
  for (const e of q('body *')) {
    const own = [...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim()) || (e.tagName === 'SELECT');
    if (!own || e.tagName === 'OPTION' || e.tagName === 'OPTGROUP' || !shown(e) || e.disabled) continue;
    const s = getComputedStyle(e), svg = e.ownerSVGElement;
    const scale = svg ? svg.getBoundingClientRect().width / svg.viewBox.baseVal.width : 1;
    minFont = Math.min(minFont, parseFloat(s.fontSize) * scale);
    const fg = rgb(svg ? s.fill : s.color), back = bg(svg ? svg.parentElement : e);
    const [a, b] = [lum(fg), lum(back)].sort((x, y) => y - x);
    if ((a + .05) / (b + .05) < 4.5) low.push(e.textContent.trim().slice(0, 12));
  }
  const m = document.querySelector('#machine svg');
  return { area: area / (vw * vh), rungs: inside.length / rungs.length, top: Math.max(0, L.top), targets: big.length / controls.length,
    cell: Math.min(...cells), minFont, low: low.length, lowList: low.slice(0, 6), noScroll: document.documentElement.scrollHeight <= vh + 1,
    both: !!m && shown(m) && inside.length > 0, controls: controls.length };
}"""

def score(m):
    cap = lambda v: max(0, min(1, v))
    return {'M1': 20 * cap(m['area'] / .55), 'M2': 15 * m['rungs'], 'M3': 10 * (m['top'] <= 64), 'M4': 15 * m['targets'],
            'M5': 10 * cap(m['cell'] / 28), 'M6': 10 * cap(m['minFont'] / 10), 'M7': max(0, 10 - m['low']),
            'M8': 5 * m['noScroll'], 'M9': 5 * m['both']}

class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass

def serve(path):
    handler = functools.partial(Quiet, directory=path)
    srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, f'http://127.0.0.1:{srv.server_port}/'

def main(web, shots=None):
    srv, url = serve(web)
    totals = []
    with sync_playwright() as p:
        browser = p.chromium.launch()
        for w, h in VIEWPORTS:
            page = browser.new_page(viewport={'width': w, 'height': h})
            page.goto(url)
            page.wait_for_selector('#ladder .rung')
            page.select_option('#pick', label='UFOキャッチャー')
            page.wait_for_timeout(500)
            m = page.evaluate(MEASURE)
            s = score(m)
            totals.append(sum(s.values()))
            print(f'{w}x{h}: {sum(s.values()):.1f}点', json.dumps({k: round(v, 1) for k, v in s.items()}))
            print('   ', json.dumps({k: round(v, 2) if isinstance(v, float) else v for k, v in m.items()}, ensure_ascii=False))
            if shots:
                page.screenshot(path=f'{shots}/{w}x{h}.png')
            page.close()
        browser.close()
    srv.shutdown()
    print(f'平均 {sum(totals) / len(totals):.1f} / 100')

if __name__ == '__main__':
    main(*sys.argv[1:])
