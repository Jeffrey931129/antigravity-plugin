import math
from pathlib import Path

import numpy as np
from PIL import Image

ROOT_DIR = Path(__file__).resolve().parent.parent
ASSETS_DIR = ROOT_DIR / "assets"
THEME_DIR = ASSETS_DIR / "starry-sky"
CHAR_SRC = ASSETS_DIR / "character.png"
HOME_OUT = THEME_DIR / "home.webp"
CHAT_OUT = THEME_DIR / "chat.webp"

W = 2560
H = 1080
NUM_FRAMES = 108
FRAME_MS = 33
CHAR_BRIGHTNESS = 0.40
WEBP_QUALITY = 80
WEBP_METHOD = 4


def build_base_sky() -> np.ndarray:
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    nx = xx / W
    ny = yy / H

    t = (nx + ny) * 0.5
    c0 = np.array([9.0, 13.0, 34.0])
    c1 = np.array([17.0, 22.0, 48.0])
    c2 = np.array([22.0, 25.0, 56.0])
    c3 = np.array([15.0, 18.0, 41.0])

    sky = np.zeros((H, W, 3), dtype=np.float32)
    m1 = t < 0.38
    m2 = (t >= 0.38) & (t < 0.72)
    for c in range(3):
        sky[:, :, c] = np.where(
            m1,
            c0[c] + (c1[c] - c0[c]) * (t / 0.38),
            np.where(
                m2,
                c1[c] + (c2[c] - c1[c]) * ((t - 0.38) / 0.34),
                c2[c] + (c3[c] - c2[c]) * ((t - 0.72) / 0.28),
            ),
        )

    radials = [
        (0.22, 0.22, 0.42, 0.70, (104.0, 178.0, 255.0), 0.20),
        (0.60, 0.32, 0.44, 0.72, (164.0, 144.0, 255.0), 0.16),
        (0.80, 0.18, 0.38, 0.62, (240.0, 152.0, 216.0), 0.15),
        (0.45, 0.70, 0.34, 0.56, (255.0, 217.0, 142.0), 0.06),
    ]
    for cx, cy, rx, ry, color, alpha in radials:
        d2 = ((nx - cx) / rx) ** 2 + ((ny - cy) / ry) ** 2
        g = np.clip(1.0 - np.sqrt(d2), 0.0, 1.0)
        g = g * g * (3.0 - 2.0 * g) * alpha
        for i in range(3):
            sky[:, :, i] = sky[:, :, i] * (1.0 - g) + color[i] * g

    return sky


def stamp_star(
    canvas: np.ndarray,
    cx: float,
    cy: float,
    core_r: float,
    halo_r: float,
    col: tuple[int, int, int],
    intensity: float,
) -> None:
    pad = int(math.ceil(halo_r * 3.0)) + 2
    x0 = max(0, int(cx) - pad)
    x1 = min(W, int(cx) + pad + 1)
    y0 = max(0, int(cy) - pad)
    y1 = min(H, int(cy) + pad + 1)
    if x0 >= x1 or y0 >= y1:
        return
    dy = np.arange(y0, y1, dtype=np.float32)[:, None] - cy
    dx = np.arange(x0, x1, dtype=np.float32)[None, :] - cx
    d2 = dx * dx + dy * dy
    core = np.exp(-d2 / (2.0 * core_r * core_r))
    halo = np.exp(-d2 / (2.0 * halo_r * halo_r)) * 0.35
    w_map = np.clip((core + halo) * intensity, 0.0, 1.0)[:, :, None]
    col_arr = np.array(col, dtype=np.float32)[None, None, :]
    core_w = np.clip(core * intensity, 0.0, 1.0)[:, :, None]
    tint = col_arr * (1.0 - 0.55 * core_w) + 255.0 * (0.55 * core_w)
    canvas[y0:y1, x0:x1] = np.clip(canvas[y0:y1, x0:x1] + tint * w_map, 0.0, 255.0)


def stamp_sparkle(
    canvas: np.ndarray,
    cx: float,
    cy: float,
    length: float,
    col: tuple[int, int, int],
    intensity: float,
) -> None:
    pad = int(math.ceil(length * 1.4)) + 4
    x0 = max(0, int(cx) - pad)
    x1 = min(W, int(cx) + pad + 1)
    y0 = max(0, int(cy) - pad)
    y1 = min(H, int(cy) + pad + 1)
    if x0 >= x1 or y0 >= y1:
        return
    dy = np.abs(np.arange(y0, y1, dtype=np.float32)[:, None] - cy)
    dx = np.abs(np.arange(x0, x1, dtype=np.float32)[None, :] - cx)
    d2 = dx * dx + dy * dy
    h_spike = np.exp(-dx / (length * 0.42)) * np.exp(-(dy * dy) / (2.0 * 0.72 * 0.72))
    v_spike = np.exp(-dy / (length * 0.42)) * np.exp(-(dx * dx) / (2.0 * 0.72 * 0.72))
    core = np.exp(-d2 / (2.0 * 1.7 * 1.7))
    halo = np.exp(-d2 / (2.0 * (length * 0.35) ** 2)) * 0.28
    w_map = np.clip((h_spike + v_spike + core + halo) * intensity, 0.0, 1.0)[:, :, None]
    col_arr = np.array(col, dtype=np.float32)[None, None, :]
    core_w = np.clip((core + 0.6 * (h_spike + v_spike)) * intensity, 0.0, 1.0)[:, :, None]
    tint = col_arr * (1.0 - 0.65 * core_w) + 255.0 * (0.65 * core_w)
    canvas[y0:y1, x0:x1] = np.clip(canvas[y0:y1, x0:x1] + tint * w_map, 0.0, 255.0)


def load_character_layer() -> tuple[np.ndarray, np.ndarray]:
    char_raw = Image.open(CHAR_SRC).convert("RGBA")
    target_h = H
    target_w = int(round(char_raw.width * (target_h / char_raw.height)))
    c_arr = np.array(char_raw, dtype=np.float32)
    a_pre = c_arr[:, :, 3:4] / 255.0
    c_pre = np.concatenate([c_arr[:, :, :3] * a_pre, c_arr[:, :, 3:4]], axis=2)
    c_pre_img = Image.fromarray(np.clip(c_pre, 0, 255).astype(np.uint8)).resize((target_w, target_h), Image.Resampling.LANCZOS)
    r_arr = np.array(c_pre_img, dtype=np.float32)
    ra = r_arr[:, :, 3:4] / 255.0
    r_unpre = np.where(ra > 0.004, np.clip(r_arr[:, :, :3] / np.maximum(ra, 0.004), 0, 255), 0)

    fade_h = 85
    for y in range(target_h - fade_h, target_h):
        t_f = (target_h - y) / float(fade_h)
        r_arr[y, :, 3] *= t_f * t_f * (3.0 - 2.0 * t_f)

    full_alpha = np.zeros((H, W, 1), dtype=np.float32)
    full_rgb = np.zeros((H, W, 3), dtype=np.float32)
    px = (W - target_w) // 2
    full_alpha[:, px : px + target_w, :] = r_arr[:, :, 3:4] / 255.0
    dark_tint = np.array([15.0, 20.0, 46.0], dtype=np.float32)[None, None, :]
    full_rgb[:, px : px + target_w, :] = r_unpre * CHAR_BRIGHTNESS + dark_tint * (1.0 - CHAR_BRIGHTNESS)
    return full_rgb, full_alpha


def main() -> None:
    THEME_DIR.mkdir(parents=True, exist_ok=True)
    sky = build_base_sky()

    rng = np.random.default_rng(2026)
    palette = [
        (250, 252, 255),
        (186, 228, 255),
        (216, 204, 255),
        (255, 224, 156),
        (255, 208, 238),
    ]

    for _ in range(200):
        sx = float(rng.uniform(16, W - 16))
        sy = float(rng.uniform(16, H - 16))
        cr = float(rng.uniform(0.50, 0.95))
        hr = cr * 2.2
        inten = float(rng.uniform(0.32, 0.72))
        col = palette[int(rng.integers(0, len(palette)))]
        stamp_star(sky, sx, sy, cr, hr, col, inten)

    twinkle_stars = []
    for _ in range(120):
        sx = float(rng.uniform(24, W - 24))
        sy = float(rng.uniform(24, H - 24))
        cr = float(rng.uniform(0.85, 1.55))
        hr = cr * 2.7
        phase = float(rng.uniform(0, 2 * math.pi))
        freq = int(rng.choice([1, 2]))
        col = palette[int(rng.integers(0, len(palette)))]
        twinkle_stars.append((sx, sy, cr, hr, phase, freq, col))

    sparkles = [
        (210.0, 190.0, 16.0, 0.0, (255, 255, 255)),
        (520.0, 165.0, 17.0, 1.1, (198, 234, 255)),
        (2320.0, 170.0, 18.0, 1.7, (255, 242, 214)),
        (2040.0, 340.0, 15.0, 3.1, (198, 234, 255)),
        (460.0, 620.0, 15.0, 4.5, (255, 218, 244)),
        (2360.0, 710.0, 14.0, 2.4, (224, 212, 255)),
        (820.0, 130.0, 13.0, 5.2, (190, 232, 255)),
        (1760.0, 120.0, 13.0, 0.9, (255, 230, 192)),
        (180.0, 820.0, 14.0, 3.8, (206, 230, 255)),
        (2140.0, 880.0, 14.0, 2.9, (255, 224, 244)),
    ]

    full_rgb, full_alpha = load_character_layer()
    inv_alpha = 1.0 - full_alpha

    home_frames = []
    chat_frames = []
    for fi in range(NUM_FRAMES):
        theta = (2.0 * math.pi * fi) / NUM_FRAMES
        canvas = sky.copy()
        for sx, sy, cr, hr, phase, freq, col in twinkle_stars:
            v = 0.5 + 0.5 * math.sin(theta * freq + phase)
            inten = 0.22 + 0.78 * v
            stamp_star(canvas, sx, sy, cr * (0.85 + 0.22 * v), hr, col, inten)

        for x, y, length, phase, col in sparkles:
            v = 0.5 + 0.5 * math.sin(theta + phase)
            stamp_sparkle(canvas, x, y, length * (0.76 + 0.30 * v), col, 0.45 + 0.55 * v)

        home_frames.append(Image.fromarray(np.clip(canvas, 0, 255).astype(np.uint8)))
        comp = canvas * inv_alpha + full_rgb * full_alpha
        chat_frames.append(Image.fromarray(np.clip(comp, 0, 255).astype(np.uint8)))

    home_frames[0].save(
        HOME_OUT,
        format="WEBP",
        save_all=True,
        append_images=home_frames[1:],
        duration=FRAME_MS,
        loop=0,
        quality=WEBP_QUALITY,
        method=WEBP_METHOD,
    )
    chat_frames[0].save(
        CHAT_OUT,
        format="WEBP",
        save_all=True,
        append_images=chat_frames[1:],
        duration=FRAME_MS,
        loop=0,
        quality=WEBP_QUALITY,
        method=WEBP_METHOD,
    )
    print(f"Saved {HOME_OUT.name}: {HOME_OUT.stat().st_size} bytes")
    print(f"Saved {CHAT_OUT.name}: {CHAT_OUT.stat().st_size} bytes")


if __name__ == "__main__":
    main()
