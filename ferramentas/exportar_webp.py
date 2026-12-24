"""Converte as pinturas (PNG em cenario-pintado/) para os WebP que o site usa (public/cenario/)."""
import os, sys
from PIL import Image
src = sys.argv[1] if len(sys.argv) > 1 else 'cenario-pintado'
dst = sys.argv[2] if len(sys.argv) > 2 else 'public/cenario'
os.makedirs(dst, exist_ok=True)
for n, w in (('montanhas', 2400), ('serra', 2400), ('floresta', 2800), ('campo', 2800)):
    im = Image.open(f'{src}/{n}.png')
    im.resize((w, round(im.size[1] * w / im.size[0])), Image.LANCZOS).save(f'{dst}/{n}.webp', 'WEBP', quality=84, method=6)
for i in range(1, 5):
    im = Image.open(f'{src}/nuvem{i}.png')
    im.resize((im.size[0] * 3 // 4, im.size[1] * 3 // 4), Image.LANCZOS).save(f'{dst}/nuvem{i}.webp', 'WEBP', quality=86, method=6)
Image.open(f'{src}/ptero.png').save(f'{dst}/ptero.webp', 'WEBP', quality=90, method=6)
print('pronto:', dst)
