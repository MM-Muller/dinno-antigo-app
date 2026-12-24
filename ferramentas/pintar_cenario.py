"""Pinta as camadas do cenário do site do Dino (estilo ilustrado, camadas com névoa por distância).
Cada camada é um PNG/WebP com fundo transparente: o morro, com árvores na crista, flores no campo."""
import numpy as np, math, os, sys
from PIL import Image, ImageDraw, ImageFilter
OUT = sys.argv[1] if len(sys.argv) > 1 else 'cenario-pintado'
os.makedirs(OUT, exist_ok=True)
rng = np.random.default_rng(42)

def fbm1(n, octaves=6, seed=0, base=3.0):
    r = np.random.default_rng(seed)
    x = np.linspace(0, 1, n)
    v = np.zeros(n)
    amp, freq = 1.0, base
    for o in range(octaves):
        ph = r.uniform(0, 100)
        pts = r.uniform(-1, 1, int(freq) + 3)
        xi = x * freq + 0
        i0 = np.floor(xi).astype(int); f = xi - i0; f = f * f * (3 - 2 * f)
        v += amp * (pts[i0] * (1 - f) + pts[i0 + 1] * f)
        amp *= 0.5; freq *= 2.1
    return v

def hexrgb(h): h = h.lstrip('#'); return np.array([int(h[i:i + 2], 16) for i in (0, 2, 4)], np.float32)

def grain(h, w, amt, seed):
    r = np.random.default_rng(seed)
    g = r.normal(0, 1, (h // 4 + 1, w // 4 + 1)).astype(np.float32)
    g = np.asarray(Image.fromarray(((g * 40) + 128).clip(0, 255).astype(np.uint8)).resize((w, h), Image.BICUBIC)).astype(np.float32) / 128 - 1
    fine = r.normal(0, 1, (h, w)).astype(np.float32) * 0.5
    return (g + fine) * amt

def layer(name, W, H, ridge_y, top_col, bot_col, rim_col, seed, trees=None, flowers=0, patches=0.0, haze_bottom=0.0, haze_col=None, light_from=-1, conifers=None, inner=0, bushes=0, brachios=None):
    """ridge_y: altura da crista em px (array W) medida do topo da imagem."""
    S = 2  # pinta em dobro e reduz (bordas suaves)
    w, h = W * S, H * S
    yy = np.arange(h)[:, None].astype(np.float32)
    ridge = np.repeat(ridge_y, S)[:w].astype(np.float32) * S
    inside = yy >= ridge[None, :]
    # cor: gradiente da crista para baixo
    t = np.clip((yy - ridge[None, :]) / (h * 0.55), 0, 1)[..., None]
    col = hexrgb(top_col)[None, None] * (1 - t) + hexrgb(bot_col)[None, None] * t
    # manchas de sombra (ondulação do terreno)
    if patches:
        r = np.random.default_rng(seed + 7)
        n = r.normal(0, 1, (12, 40)).astype(np.float32)
        n = np.asarray(Image.fromarray(((n * 50) + 128).clip(0, 255).astype(np.uint8)).resize((w, h), Image.BICUBIC)).astype(np.float32) / 255 - 0.5
        col *= (1 + n[..., None] * patches)
    # borda iluminada na crista (o sol vem de um lado)
    d = yy - ridge[None, :]
    slope = np.gradient(ridge)[None, :] * light_from
    rim = np.clip(1 - d / (6 * S), 0, 1) * np.clip(0.55 + slope * 0.35, 0, 1)
    col = col * (1 - rim[..., None] * 0.6) + hexrgb(rim_col)[None, None] * rim[..., None] * 0.6
    for k in range(inner):
        off = (k + 1) * h * 0.11
        line = ridge + off + 45 * S * fbm1(w, 5, seed + 60 + k, 3.0)
        dd = yy - line[None, :]
        band = np.where(dd > 0, np.exp(-dd / (26 * S)), 0) * (yy > ridge[None, :] + 6 * S)
        shadow = np.where(dd < 0, np.exp(dd / (10 * S)), 0) * (yy > ridge[None, :] + 6 * S)
        col = col * (1 - band[..., None] * 0.16) + hexrgb(rim_col)[None, None] * band[..., None] * 0.16
        col *= (1 - shadow[..., None] * 0.07)
    col += grain(h, w, 4.0, seed)[..., None]
    if haze_bottom:
        hz = np.clip((yy / h - (1 - haze_bottom)) / haze_bottom, 0, 1)[..., None] ** 1.5
        col = col * (1 - hz * 0.55) + hexrgb(haze_col)[None, None] * hz * 0.55
    alpha = inside.astype(np.float32)
    img = Image.fromarray(np.dstack([col.clip(0, 255), alpha * 255]).astype(np.uint8), 'RGBA')
    dr = ImageDraw.Draw(img)
    r = np.random.default_rng(seed + 1)
    # árvores redondas (copas de bolinhas) ao longo da crista, com um lado claro e outro escuro
    if trees:
        size0, size1, density, tcol, tdark, tlight, rows = trees
        for row in range(rows):
            x = r.uniform(0, 40) * S
            while x < w:
                if r.random() < density:
                    s = r.uniform(size0, size1) * S * (1 - row * 0.15)
                    xi = int(min(w - 1, max(0, x)))
                    base = ridge[xi] + row * s * 1.1 + s * 0.15
                    # tronco
                    dr.rectangle([x - s * 0.06, base - s * 0.3, x + s * 0.06, base + s * 0.3], fill=tuple(int(c) for c in hexrgb(tdark)) + (255,))
                    blobs = [(x + r.uniform(-0.35, 0.35) * s, base - s * (0.55 + r.uniform(0, 0.35)), s * r.uniform(0.38, 0.55)) for _ in range(r.integers(3, 6))]
                    shade = r.uniform(0.9, 1.08)
                    for bx, by, br in blobs:
                        c = hexrgb(tcol) * shade
                        dr.ellipse([bx - br, by - br, bx + br, by + br], fill=tuple(int(v) for v in c.clip(0, 255)) + (255,))
                    for bx, by, br in blobs:   # luz do lado do sol
                        c = hexrgb(tlight) * shade
                        o = -light_from * br * 0.28
                        dr.ellipse([bx - br * 0.62 + o, by - br * 0.75, bx + br * 0.5 + o, by + br * 0.25], fill=tuple(int(v) for v in c.clip(0, 255)) + (255,))
                    x += s * r.uniform(0.55, 1.1)
                else:
                    x += r.uniform(20, 90) * S
    # dinossauros pescoçudos ao longe (silhueta com um lado mais claro)
    for (bx, bs, face, bcol, blit) in (brachios or []):
        bx *= S; bs *= S
        xi = int(min(w - 1, max(0, bx)))
        gy = ridge[xi] + 70 * S
        c1 = tuple(int(v) for v in hexrgb(bcol)) + (255,); c2 = tuple(int(v) for v in hexrgb(blit)) + (255,)
        f = face
        def P(px, py): return (bx + f * px * bs, gy - py * bs)
        # pernas (colunas grossas, as de trás um pouco mais escuras)
        dark = tuple(int(v * 0.86) for v in hexrgb(bcol)) + (255,)
        for lx, cc in ((-0.36, dark), (0.3, dark), (-0.48, c1), (0.42, c1)):
            px = P(lx, 0)[0]
            dr.rounded_rectangle([px - 0.1 * bs, gy - 0.6 * bs, px + 0.1 * bs, gy], radius=0.07 * bs, fill=cc)
        # cauda grossa que afina
        tail = [P(-0.55, 0.95), P(-0.95, 0.78), P(-1.35, 0.5), P(-1.45, 0.44), P(-1.1, 0.56), P(-0.6, 0.6)]
        dr.polygon(tail, fill=c1)
        # corpo
        cx, cy = P(0, 0.78)
        dr.ellipse([cx - 0.68 * bs, cy - 0.34 * bs, cx + 0.66 * bs, cy + 0.26 * bs], fill=c1)
        # pescoço (afina até a cabeça) e cabeça
        for k in range(30):
            t = k / 29
            nx = 0.42 + 0.3 * t + 0.1 * math.sin(t * 2.6)
            ny = 0.9 + 1.1 * t
            rr = (0.22 - 0.15 * t) * bs
            px, py = P(nx, ny)
            dr.ellipse([px - rr, py - rr, px + rr, py + rr], fill=c1)
        hx, hy = P(0.86, 2.0)
        dr.ellipse([hx - 0.13 * bs, hy - 0.08 * bs, hx + 0.13 * bs, hy + 0.07 * bs], fill=c1)
        # luz nas costas
        dr.ellipse([cx - 0.5 * bs, cy - 0.32 * bs, cx + 0.4 * bs, cy - 0.14 * bs], fill=c2)
    # pinheirinhos (triângulos de ponta redonda) na serra distante
    if conifers:
        c0, c1, dens, ccol, clight, crow = conifers
        for row in range(crow):
            x = r.uniform(0, 20) * S
            while x < w:
                hgt = r.uniform(c0, c1) * S * (1 - row * 0.12)
                xi = int(min(w - 1, max(0, x)))
                base = ridge[xi] + row * hgt * 0.45 + hgt * 0.1
                wdt = hgt * 0.42
                c = hexrgb(ccol) * r.uniform(0.9, 1.06)
                dr.polygon([(x, base - hgt), (x - wdt, base), (x + wdt, base)], fill=tuple(int(v) for v in c.clip(0, 255)) + (255,))
                c2 = hexrgb(clight) * r.uniform(0.95, 1.05)
                dr.polygon([(x, base - hgt), (x - wdt, base), (x - wdt * 0.1, base)], fill=tuple(int(v) for v in c2.clip(0, 255)) + (255,))
                x += wdt * r.uniform(0.7, 1.6) if r.random() < dens else r.uniform(30, 120) * S
    # arbustos redondos no campo
    for _ in range(bushes):
        x = r.uniform(0, w); xi = int(x)
        y = r.uniform(ridge[xi] + 30 * S, h * 0.7)
        rr = r.uniform(7, 16) * S * (0.6 + 0.8 * (y - ridge[xi]) / h)
        for j in range(3):
            bx = x + (j - 1) * rr * 0.7; by = y - (rr * 0.25 if j == 1 else 0)
            dr.ellipse([bx - rr * 0.7, by - rr * 0.7, bx + rr * 0.7, by + rr * 0.5], fill=(78, 150, 62, 255))
            dr.ellipse([bx - rr * 0.55 + light_from * -rr * 0.15, by - rr * 0.68, bx + rr * 0.25, by - rr * 0.1], fill=(132, 200, 96, 255))
    # flores no campo
    for _ in range(flowers):
        x = r.uniform(0, w); xi = int(x)
        y = r.uniform(ridge[xi] + 10 * S, h - 4 * S)
        c = [(255, 255, 255), (255, 224, 102), (201, 182, 255), (255, 179, 199), (255, 243, 168)][r.integers(0, 5)]
        rr = r.uniform(1.2, 2.6) * S * (0.6 + 0.8 * (y - ridge[xi]) / h)
        dr.ellipse([x - rr, y - rr, x + rr, y + rr], fill=c + (255,))
    img = img.resize((W, H), Image.LANCZOS)
    img.save(f'{OUT}/{name}.png')
    return img

W = 3000
x = np.arange(W)
# montanhas lá longe (lavanda, picos claros, cristas internas)
r1 = 250 + 160 * fbm1(W, 7, 1, 3.0) - 110 * np.exp(-((x - 900) / 240) ** 2) - 80 * np.exp(-((x - 2150) / 300) ** 2)
layer('montanhas', W, 700, r1, '#b3bcec', '#cdd8f4', '#f1f3ff', 1, haze_bottom=0.6, haze_col='#d8eefc', patches=0.07, inner=3)
# serra azulada com pinheirinhos
r2 = 300 + 120 * fbm1(W, 6, 2, 4.0)
layer('serra', W, 700, r2, '#86aebb', '#a9c9d2', '#d4ebf0', 2, conifers=(16, 30, 0.8, '#759fab', '#9cc3cd', 3), haze_bottom=0.55, haze_col='#cfe8f0', patches=0.1, inner=2)
# morros com floresta fechada (várias fileiras de árvores redondas)
r3 = 300 + 90 * fbm1(W, 5, 3, 3.5)
layer('floresta', W, 700, r3, '#5d9c50', '#80b96a', '#b8e08e', 3, trees=(16, 28, 0.92, '#4c8d44', '#3d6c35', '#7cc05f', 5), haze_bottom=0.45, haze_col='#c2e5c6', patches=0.14, brachios=[(1060, 58, 1, '#9b93c4', '#b9b3dc'), (1190, 32, -1, '#9b93c4', '#b9b3dc'), (2250, 55, -1, '#9b93c4', '#b9b3dc')])
# morro perto: campo com flores, arbustos e árvores grandes
r4 = 330 + 70 * fbm1(W, 5, 4, 2.5)
layer('campo', W, 700, r4, '#78c257', '#8fcf64', '#c9ef98', 4, trees=(46, 70, 0.12, '#58a646', '#3f6f36', '#8ed46a', 1), flowers=1400, patches=0.16, bushes=40)
print('ok')
