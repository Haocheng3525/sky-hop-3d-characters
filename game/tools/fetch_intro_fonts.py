# -*- coding: utf-8 -*-
"""拾星跃迁 · 开机影片字体子集下载（Noto Serif SC，SIL OFL 1.1）
从 Google Fonts css2 接口按 text= 取子集 woff2，写入 assets/fonts/*.woff2 并生成 assets/intro-fonts.js（data URI）。
用法：python tools/fetch_intro_fonts.py
"""
import io, os, re, sys, json, urllib.parse, subprocess

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
INTRO = os.path.join(ROOT, 'assets', 'intro.js')
OUTJS = os.path.join(ROOT, 'assets', 'intro-fonts.js')
FDIR = os.path.join(ROOT, 'assets', 'fonts')
UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36'

TITLE = '拾星跃迁'
NAMES = '黄色胶囊憨豆先生奶龙怪兽伙伴超人强波比猪猪侠'
MODES = '星轨闯关限时竞速星蚀逃生怪兽清剿符文解谜星核坚守'
BADGES = '闯关竞速逃生清剿解谜坚守'
TITLES = '七位跃迁者星海就在脚下无垠一跃千里'
DISPLAY = ''.join(dict.fromkeys(TITLE + TITLES + NAMES + MODES + BADGES + '0123456789· '))

def text_chars():
    src = io.open(INTRO, encoding='utf-8').read()
    # 去掉块注释，逐行去行注释，再取单引号字符串内容
    src = re.sub(r'/\*.*?\*/', '', src, flags=re.S)
    chars = set(DISPLAY)
    for line in src.split('\n'):
        line = re.sub(r'(^|[^:])//.*$', r'\1', line)
        for m in re.finditer(r"'([^'\\]*(?:\\.[^'\\]*)*)'", line):
            s = m.group(1)
            if '\\' in s:
                continue
            chars.update(s)
    chars.update('，。！？：；、（）《》“”‘’…—·')
    chars.update(chr(c) for c in range(0x20, 0x7F))
    chars.discard('\n'); chars.discard('\r'); chars.discard('\t')
    return ''.join(sorted(chars))

def fetch(weight, chars):
    q = urllib.parse.quote(''.join(sorted(set(chars))))
    url = 'https://fonts.googleapis.com/css2?family=Noto+Serif+SC:wght@%d&text=%s' % (weight, q)
    css = subprocess.run(['curl', '-sS', '--max-time', '40', '-A', UA, url], capture_output=True, check=True).stdout.decode('utf-8')
    m = re.search(r'url\((https://fonts\.gstatic\.com/[^)]+)\)', css)
    if not m:
        raise SystemExit('no font url in css: ' + css[:300])
    data = subprocess.run(['curl', '-sS', '--max-time', '60', '-A', UA, m.group(1)], capture_output=True, check=True).stdout
    return data

def main():
    os.makedirs(FDIR, exist_ok=True)
    text = text_chars()
    print('title chars', len(TITLE), 'display chars', len(DISPLAY), 'text chars', len(text))
    out = []
    for key, weight, chars, fname in [
        ('title', 900, TITLE, 'noto-serif-sc-900-title.woff2'),
        ('display', 900, DISPLAY, 'noto-serif-sc-900-display.woff2'),
        ('text', 600, text, 'noto-serif-sc-600-text.woff2'),
    ]:
        data = fetch(weight, chars)
        p = os.path.join(FDIR, fname)
        with open(p, 'wb') as f:
            f.write(data)
        print('%-8s %6d bytes  %s' % (key, len(data), fname))
        out.append((key, data))
    import base64
    lines = ["/* 拾星跃迁 · 开机影片内嵌字体（Noto Serif SC 子集，SIL Open Font License 1.1）",
             " * 由 tools/fetch_intro_fonts.py 生成：title=标题四字(900) / display=大字字号(900) / text=正文(600) */",
             "window.__SKY_INTRO_FONTS = {"]
    for i, (key, data) in enumerate(out):
        b64 = base64.b64encode(data).decode('ascii')
        lines.append("  %s: 'data:font/woff2;base64,%s'%s" % (key, b64, ',' if i < len(out) - 1 else ''))
    lines.append('};')
    io.open(OUTJS, 'w', encoding='utf-8', newline='\n').write('\n'.join(lines) + '\n')
    print('intro-fonts.js', os.path.getsize(OUTJS), 'bytes')

if __name__ == '__main__':
    main()
