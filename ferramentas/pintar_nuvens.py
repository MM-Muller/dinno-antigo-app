"""Nuvens cúmulo: bolotas bem sobrepostas (cada uma um domo), juntas e suavizadas.
Base reta e azulada, topo claro com luz de cima à esquerda."""
import numpy as np, sys, cv2
from PIL import Image
OUT = sys.argv[1] if len(sys.argv) > 1 else 'cenario-pintado'
def cloud(seed, W=1100, H=560):
    r = np.random.default_rng(seed)
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    base = H * 0.82
    lobes = []
    n = r.integers(8, 11)
    for i in range(n):                                    # fileira de baixo
        t = i / (n - 1); cx = W * (0.16 + 0.68 * t) + r.uniform(-10, 10)
        rad = r.uniform(58, 74) * (0.8 + 0.4 * (1 - abs(t - 0.5) * 2))
        lobes.append((cx, base - rad * 0.55, rad))
    m = r.integers(4, 6)
    for i in range(m):                                    # meio
        t = i / (m - 1); cx = W * (0.22 + 0.56 * t) + r.uniform(-20, 20)
        rad = r.uniform(62, 88) * (0.8 + 0.4 * (1 - abs(t - 0.5) * 2))
        lobes.append((cx, base - 70 - rad * 0.6 + r.uniform(-10, 10), rad))
    for i in range(r.integers(2, 4)):                     # topo
        cx = W * r.uniform(0.35, 0.65); rad = r.uniform(80, 112)
        lobes.append((cx, base - 150 - rad * 0.5 + r.uniform(-15, 15), rad))
    hgt = np.zeros((H, W), np.float32)
    # corpo largo e baixo, para as bolotas formarem uma nuvem só
    ex, ey = ((xx - W / 2) / (W * 0.36)) ** 2, ((yy - (base - 30)) / 70) ** 2
    hgt = np.sqrt(np.clip(1 - ex - ey, 0, None)) * 70
    for cx, cy, rad in lobes:
        d2 = ((xx - cx) ** 2 + (yy - cy) ** 2) / rad ** 2
        hgt = np.maximum(hgt, np.sqrt(np.clip(1 - d2, 0, None)) * rad)
    cut = yy > base
    hgt[cut] = 0
    a = np.clip(hgt / 2.0, 0, 1)
    a = cv2.GaussianBlur(a, (0, 0), 0.8)
    hs = cv2.GaussianBlur(hgt, (0, 0), 11)
    gy, gx = np.gradient(hs)
    nx, ny, nz = -gx, -gy, np.full_like(hs, 1.0)
    nl = np.sqrt(nx * nx + ny * ny + nz * nz); nx /= nl; ny /= nl; nz /= nl
    L = np.array([0.4, -0.8, 0.45]); L /= np.linalg.norm(L)
    lam = np.clip(nx * L[0] + ny * L[1] + nz * L[2], 0, 1)
    # dobras entre bolotas (onde a altura suavizada passa da real)
    occ = np.clip((cv2.GaussianBlur(hgt, (0, 0), 10) - hgt) / 25, 0, 1)
    vert = np.clip((base - yy) / 230, 0, 1) ** 0.8
    shade = np.clip(0.5 * lam + 0.5 * vert - occ * 0.22, 0, 1)
    top = np.array([255, 255, 255], np.float32); mid = np.array([234, 240, 252], np.float32); low = np.array([170, 190, 230], np.float32)
    s = shade[..., None]
    col = np.where(s > 0.55, mid + (top - mid) * ((s - 0.55) / 0.45), low + (mid - low) * (s / 0.55))
    # base mais escura e reta
    b = np.clip(1 - (base - yy) / 26, 0, 1)[..., None]
    col = col * (1 - b * 0.18)
    img = Image.fromarray(np.dstack([col, a * 255]).clip(0, 255).astype(np.uint8), 'RGBA')
    return img.crop(img.getbbox())
for i in range(4):
    c = cloud(40 + i); c.save(f'{OUT}/nuvem{i + 1}.png'); print(c.size)
