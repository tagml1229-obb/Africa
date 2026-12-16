"""index.html + style.css + map-data.js + game.js 를 파일 하나로 묶는다.
결과물(africa-conference.html)은 서버 없이 브라우저로 바로 열 수 있어 메일·메신저로 보내 테스트할 수 있다.
사용법: python3 tools/build_single.py
"""
import pathlib
root = pathlib.Path(__file__).resolve().parent.parent
html = (root / 'index.html').read_text(encoding='utf8')
css = (root / 'style.css').read_text(encoding='utf8')
html = html.replace('<link rel="stylesheet" href="style.css">', '<style>\n' + css + '\n</style>')
for js in ['map-data.js', 'mapgen.js', 'engine.js', 'client.js']:
    code = (root / js).read_text(encoding='utf8').replace('</script', '<\\/script')
    html = html.replace(f'<script src="{js}"></script>', '<script>\n' + code + '\n</script>')
assert 'src="client.js"' not in html and 'href="style.css"' not in html
out = root / 'africa-conference.html'
out.write_text(html, encoding='utf8')
print(out, len(html.encode('utf8')) // 1024, 'KB')
