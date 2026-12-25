#!/usr/bin/env python3
"""apkg를 풀어 둔 폴더 -> 암호화된 deck.enc + img/*.enc + vault.json
사용: python3 -I build_deck.py <apkg 푼 폴더> <kmle 폴더> <잠금 코드 파일>
원본 카드와 잠금 코드는 저장소에 올리지 않는다."""
import sys, os, re, io, json, gzip, sqlite3, html, base64, hashlib, shutil
from PIL import Image, ImageOps
from cryptography.hazmat.primitives.ciphers.aead import AESGCM

src, out, codefile = sys.argv[1:4]
code = re.sub(r'[^0-9A-Z]', '', open(codefile).read().upper())
ITER = 600000
vp = os.path.join(out, 'vault.json')
salt = base64.b64decode(json.load(open(vp))['salt']) if os.path.exists(vp) else os.urandom(16)
key = hashlib.pbkdf2_hmac('sha256', code.encode(), salt, ITER, 32)
gcm = AESGCM(key)
def seal(b): iv = os.urandom(12); return iv + gcm.encrypt(iv, b, None)

con = sqlite3.connect(f'file:{src}/collection.anki2?mode=ro', uri=True)
media = {v: k for k, v in json.load(open(f'{src}/media')).items()}
A = 'https://www.allenslibrary.com/study/chapter/'
short = lambda u: html.unescape(u).replace(A, '~')
plain = lambda s: html.unescape(re.sub('<[^>]+>', '', s)).strip()
links = lambda s: [[plain(t), short(u)] for u, t in re.findall(r'<a href="([^"]+)">(.*?)</a>', s)]
block = lambda s, c: re.findall(r'<div class="%s">(.*?)</div>' % c, s, re.S)

subjects, imgs, cards = [], [], []
for f, t in con.execute('select flds,tags from notes order by id'):
    q, a, e, ref, sub, ty, no = f.split('\x1f')
    tags = t.split()
    s = next(x[4:] for x in tags if x.startswith('과목::'))
    if s not in subjects: subjects.append(s)
    m = re.match(r'([^<]*)<span class="ask">([^<]*)</span>(.*)$', q, re.S)
    pics = []
    for name in re.findall(r'<img src="([^"]+)"', m[3]):
        im = ImageOps.exif_transpose(Image.open(f'{src}/{media[name]}')).convert('RGB')
        im.thumbnail((1400, 1400), Image.LANCZOS)
        b = io.BytesIO(); im.save(b, 'WEBP', quality=86, method=6)
        pics.append(len(imgs)); imgs.append(([im.width, im.height], b.getvalue()))
    th = links(block(ref, 'theory')[0])
    for x in block(ref, 'more'): th += links(x)
    ex = []
    for x in block(ref, 'exams'): ex += links(x)
    foot = plain(block(ref, 'foot')[0]).split('·')[0].replace('\xa0', ' ').strip()
    c = dict(i=no, s=subjects.index(s), u=sub, y=ty, q=html.unescape(m[1]).strip(), k=html.unescape(m[2]).strip(),
             a=plain(a), e=plain(e), t=th, x=ex, b=foot)
    if pics: c['p'] = pics
    cr = block(ref, 'credit')
    if cr:
        c['r'] = plain(cr[0])
        if links(cr[0]): c['l'] = links(cr[0])
    cards.append(c)

assert len({c['i'] for c in cards}) == len(cards)
deck = dict(subjects=subjects, dims=[d for d, _ in imgs], cards=cards)
raw = json.dumps(deck, ensure_ascii=False, separators=(',', ':')).encode()
shutil.rmtree(f'{out}/img', ignore_errors=True); os.makedirs(f'{out}/img')
for n, (_, b) in enumerate(imgs): open(f'{out}/img/{n}.enc', 'wb').write(seal(b))
open(f'{out}/deck.enc', 'wb').write(seal(gzip.compress(raw, 9)))
json.dump(dict(v=hashlib.sha256(raw).hexdigest()[:10], salt=base64.b64encode(salt).decode(), iter=ITER, cards=len(cards), images=len(imgs)), open(vp, 'w'))
print(len(cards), 'cards', len(imgs), 'images', os.path.getsize(f'{out}/deck.enc') // 1024, 'KB deck',
      sum(os.path.getsize(f'{out}/img/{n}.enc') for n in range(len(imgs))) // 1024, 'KB images')
