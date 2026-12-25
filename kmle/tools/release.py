#!/usr/bin/env python3
"""app.js·style.css·덱을 바꾼 뒤 실행: 캐시 버전을 새로 찍어 index.html, sw.js를 만든다."""
import hashlib, json, os
os.chdir(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
vault = json.load(open('vault.json')); h = hashlib.sha256()
for f in ('app.js', 'style.css', 'vault.json', 'tools/index.src.html', 'tools/sw.src.js', 'icon-192.png'): h.update(open(f, 'rb').read())
v = h.hexdigest()[:10]
for a, b in (('tools/index.src.html', 'index.html'), ('tools/sw.src.js', 'sw.js')):
    open(b, 'w').write(open(a).read().replace('__V__', v).replace('__D__', vault['v']).replace('__N__', str(vault['images'])))
print('release', v)
