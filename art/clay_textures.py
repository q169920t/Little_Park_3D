"""小園長：黏土質感貼圖包產生器（2026-12-13）

產生 4 張可以無縫重複的灰階高度貼圖（128＝平，越白越凸、越黑越凹）：
  clay_print.webp   指紋：一圈圈細紋，只散在部分位置
  clay_smear.webp   拇指抹痕、手捏起伏
  clay_scrape.webp  刮刀痕：一道道平行刮痕（崖壁、岩塊、建築切面）
  clay_clod.webp    土塊紋：地面的細碎土粒

兩種跑法，結果完全一樣（同一組亂數種子）：
  blender -b -P art/clay_textures.py -- 輸出資料夾      （用 Blender 存檔）
  python art/clay_textures.py 輸出資料夾                （用 Pillow 存檔）
不給資料夾就存到 assets/clay/。
所有圖案都在「甜甜圈」座標上算（左右、上下接起來），所以貼起來看不到接縫。
"""
import os, sys
import numpy as np

SIZE = 1024
SEED = 20261213


# ---------- 可無縫重複的基本雜訊 ----------
def grid(n=SIZE):
    v = (np.arange(n) + 0.5) / n
    return np.meshgrid(v, v)          # x, y 都在 0～1，邊界會接回去


def value_noise(x, y, cells, rng):
    """格點雜訊，格點數 cells，邊界繞回去（可無縫）"""
    g = rng.random((cells, cells))
    fx, fy = x * cells, y * cells
    ix, iy = np.floor(fx).astype(int), np.floor(fy).astype(int)
    tx, ty = fx - ix, fy - iy
    tx, ty = tx * tx * (3 - 2 * tx), ty * ty * (3 - 2 * ty)
    a = g[iy % cells, ix % cells]; b = g[iy % cells, (ix + 1) % cells]
    c = g[(iy + 1) % cells, ix % cells]; d = g[(iy + 1) % cells, (ix + 1) % cells]
    return (a + (b - a) * tx) + ((c + (d - c) * tx) - (a + (b - a) * tx)) * ty


def fbm(x, y, cells, rng, octaves=4, gain=0.5):
    s, a, t = 0.0, 1.0, 0.0
    for _ in range(octaves):
        s = s + a * value_noise(x, y, cells, rng); t += a
        a *= gain; cells *= 2
    return s / t


def worley(x, y, cells, rng, jitter=0.85):
    """可無縫的 Worley：回傳最近、第二近距離（以格為單位）與最近點的編號"""
    pts = rng.random((cells, cells, 2)) * jitter + (1 - jitter) / 2
    fx, fy = x * cells, y * cells
    ix, iy = np.floor(fx).astype(int), np.floor(fy).astype(int)
    d1 = np.full(x.shape, 9.0); d2 = np.full(x.shape, 9.0); idx = np.zeros(x.shape, int)
    for oy in (-1, 0, 1):
        for ox in (-1, 0, 1):
            cx, cy = ix + ox, iy + oy
            p = pts[cy % cells, cx % cells]
            dx, dy = cx + p[..., 0] - fx, cy + p[..., 1] - fy
            d = np.sqrt(dx * dx + dy * dy)
            closer = d < d1
            d2 = np.where(closer, d1, np.minimum(d2, d))
            idx = np.where(closer, (cy % cells) * cells + (cx % cells), idx)
            d1 = np.where(closer, d, d1)
    return d1, d2, idx


def wrap_delta(a, b):
    """甜甜圈上兩點的最短差（-0.5～0.5）"""
    d = a - b
    return d - np.round(d)


def smooth(e0, e1, v):
    t = np.clip((v - e0) / (e1 - e0), 0, 1)
    return t * t * (3 - 2 * t)


def normalize(h, lo=0.04, hi=0.96):
    """把高度拉到 0～1，平均值放在 0.5（128＝平）"""
    h = h - h.mean()
    m = max(np.percentile(np.abs(h), 99.7), 1e-6)
    return np.clip(0.5 + 0.5 * h / m * (hi - 0.5) / 0.5, 0, 1)


# ---------- 四張圖 ----------
def tex_print(rng):
    """指紋：零星幾枚，每枚是一圈圈略歪的細紋，中心漸淡、邊緣漸淡"""
    x, y = grid()
    h = 0.15 * (fbm(x, y, 8, rng, 3) - 0.5)
    warp_x, warp_y = fbm(x, y, 16, rng, 3) - 0.5, fbm(x, y, 16, rng, 3) - 0.5
    for _ in range(16):
        cx, cy = rng.random(2)
        r = 0.04 + 0.04 * rng.random()
        ang = rng.random() * np.pi
        asp = 0.65 + 0.25 * rng.random()
        dx, dy = wrap_delta(x, cx), wrap_delta(y, cy)
        u = dx * np.cos(ang) + dy * np.sin(ang)
        v = -dx * np.sin(ang) + dy * np.cos(ang)
        d = np.sqrt((u / asp) ** 2 + v ** 2) / r                  # 1＝這枚的邊緣
        d = d * (1 + 0.5 * (warp_x * np.cos(ang * 3) + warp_y)) + 0.25 * np.clip(v / r, -1, 1) ** 2 * np.tanh(u / r * 3)   # 紋路歪成箕形，不是同心圓
        ridges = np.sin(d * 2 * np.pi * (11 + 4 * rng.random()))  # 11～15 圈
        mask = smooth(1.05, 0.55, d) * smooth(0.0, 0.25, d)
        # 有的指紋只按到一半（像手指斜著碰到）
        side = smooth(-0.6, 0.4, (u * np.cos(rng.random() * 6.3) + v) / r + rng.random() - 0.5)
        h += (0.18 + 0.17 * rng.random()) * ridges * mask * side
    return normalize(h)


def tex_smear(rng):
    """拇指抹痕：一道道往同一方向抹開的淺凹，尾端擠出一點凸起；底下是手捏的大起伏"""
    x, y = grid()
    h = 0.6 * (fbm(x, y, 4, rng, 4) - 0.5)
    for _ in range(40):
        cx, cy = rng.random(2)
        ang = rng.random() * 2 * np.pi
        L = 0.08 + 0.1 * rng.random()         # 抹的長度
        W = 0.03 + 0.025 * rng.random()       # 拇指寬度
        dx, dy = wrap_delta(x, cx), wrap_delta(y, cy)
        u = dx * np.cos(ang) + dy * np.sin(ang)
        v = -dx * np.sin(ang) + dy * np.cos(ang)
        t = u / L
        along = np.exp(-((t - 0.45) / 0.5) ** 4)                            # 兩端淡入淡出
        body = np.exp(-(v / (W * (1.2 - 0.45 * np.clip(t, 0, 1)))) ** 2) * along
        lip = np.exp(-(v / (W * 0.9)) ** 2) * np.exp(-((t - 0.97) / 0.12) ** 2)   # 尾端擠出的土
        streak = 1 + 0.12 * np.sin(v / W * 5 + rng.random() * 6)              # 指腹抹出來的淡條紋
        h += -(0.18 + 0.14 * rng.random()) * body * streak + 0.14 * lip
    return normalize(h)


def tex_scrape(rng):
    """刮刀痕：幾片區域，每片是一組平行的細溝；方向用整數向量，才能無縫"""
    x, y = grid()
    h = 0.2 * (fbm(x, y, 6, rng, 3) - 0.5)
    dirs = [(1, 0), (0, 1), (1, 1), (1, -1), (2, 1), (1, 2), (2, -1), (1, -2)]
    rd1, rd2, region = worley(x, y, 4, rng)        # 分成 16 片，每片一個方向
    n_reg = 16
    for k in range(n_reg):
        a, b = dirs[rng.integers(len(dirs))]
        freq = rng.integers(18, 34)                 # 每單位幾條刀痕
        phase = (a * x + b * y) * freq
        wob = 0.25 * (fbm(x, y, 8, rng, 2) - 0.5)
        s = phase + wob * 6
        grooves = -np.abs(np.sin(s * np.pi)) ** 0.8 + 0.35 * np.sin(s * np.pi * 0.5) ** 8   # 溝、兩側小脊
        strength = 0.0 if rng.random() < 0.35 else 0.35 + 0.4 * rng.random()   # 約三分之一的片沒有刮痕
        h += np.where(region == k, grooves * strength * smooth(0.0, 0.22, rd2 - rd1), 0.0)   # 片與片的交界淡一點，像換一刀
    return normalize(h)


def tex_clod(rng):
    """土塊紋：大小不一的土粒（凸）、粒與粒之間的縫（凹），再加細砂"""
    x, y = grid()
    h = np.zeros_like(x)
    for cells, amp in ((10, 0.55), (22, 0.35), (48, 0.2)):
        d1, d2, idx = worley(x, y, cells, rng, 0.9)
        lump = smooth(0.0, 0.55, d2 - d1)                       # 粒的中間高、縫低
        hgt = rng.random(cells * cells)[idx] * 0.6 + 0.4        # 每粒高度不同
        h += amp * lump * hgt
    h += 0.12 * (fbm(x, y, 64, rng, 2) - 0.5)                   # 細砂
    return normalize(h)


TEXTURES = [("clay_print", tex_print), ("clay_smear", tex_smear), ("clay_scrape", tex_scrape), ("clay_clod", tex_clod)]


def make_all():
    out = {}
    for i, (name, fn) in enumerate(TEXTURES):
        out[name] = fn(np.random.default_rng(SEED + 100 * i))
    return out


# ---------- 存檔 ----------
def save_blender(imgs, folder):
    import bpy
    os.makedirs(folder, exist_ok=True)
    for name, h in imgs.items():
        img = bpy.data.images.get(name) or bpy.data.images.new(name, SIZE, SIZE, alpha=False)
        img.scale(SIZE, SIZE)
        g = np.flipud(h).astype(np.float32)            # Blender 的圖片從下往上存
        rgba = np.stack([g, g, g, np.ones_like(g)], -1)
        img.colorspace_settings.name = "Non-Color"
        img.pixels.foreach_set(rgba.ravel())
        img.filepath_raw = os.path.join(folder, name + ".webp")
        img.file_format = "WEBP"
        bpy.context.scene.render.image_settings.quality = 85
        img.save()
        img.reload()
    return folder


def save_pil(imgs, folder):
    from PIL import Image
    os.makedirs(folder, exist_ok=True)
    for name, h in imgs.items():
        Image.fromarray((h * 255 + 0.5).astype(np.uint8), "L").save(os.path.join(folder, name + ".webp"), quality=85, method=6)
    return folder


if __name__ == "__main__":
    in_blender = "bpy" in sys.modules
    args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else ([] if in_blender else sys.argv[1:])
    here = os.path.dirname(os.path.abspath(__file__)) if "__file__" in globals() else os.getcwd()
    folder = args[0] if args else os.path.join(here, "..", "assets", "clay")
    imgs = make_all()
    print("saved to", (save_blender if in_blender else save_pil)(imgs, folder))
