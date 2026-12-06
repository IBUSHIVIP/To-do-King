#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
To-do King · 图标生成
--------------------
一次性生成三件套：
  assets/icon.png    512×512，窗口图标 / 文档用
  assets/icon.ico    16~256 多尺寸，Windows 安装包与快捷方式用（BMP 帧，兼容性最好）
  assets/tray.png    32×32，托盘用（实色底，浅色/深色任务栏都能看清）

设计：圆角方（squircle）+ 蓝紫渐变 + 白色几何 K。
K 的两个斜臂从竖笔中点分出，本质上就是一个「✓」挂在竖线上 —— 既是字母也是勾选。

改了形状或颜色之后重跑：python tools/make-icon.py
"""

import os
import struct

from PIL import Image, ImageDraw, ImageFilter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ASSETS = os.path.join(ROOT, 'assets')

S = 1024          # 逻辑尺寸
SS = 4            # 超采样倍数
W = S * SS

C_TOP = (110, 141, 255)     # #6E8DFF
C_MID = (76, 111, 255)      # #4C6FFF  主题强调色
C_BOT = (58, 70, 232)       # #3A46E8

RADIUS = 232                # 圆角半径（逻辑像素）
WHITE = (255, 255, 255, 255)


def lerp(a, b, t):
    return tuple(round(a[i] + (b[i] - a[i]) * t) for i in range(3))


def gradient(w):
    """小图算好渐变再放大，省时间也不会出现色阶断层"""
    small = Image.new('RGB', (256, 256))
    px = small.load()
    for y in range(256):
        for x in range(256):
            t = min(1.0, max(0.0, (x * 0.52 + y * 0.48) / 255))
            # 中段偏亮一点，读起来更像「有光源」而不是纯线性
            px[x, y] = lerp(C_TOP, C_MID, t / 0.55) if t < 0.55 else lerp(C_MID, C_BOT, (t - 0.55) / 0.45)
    return small.resize((w, w), Image.LANCZOS)


def rounded_mask(w, radius):
    m = Image.new('L', (w, w), 0)
    d = ImageDraw.Draw(m)
    d.rounded_rectangle([0, 0, w - 1, w - 1], radius=radius * SS, fill=255)
    return m


def soft_highlight(w):
    """左上角一团白光，让平面的渐变有一点体积感"""
    layer = Image.new('L', (w, w), 0)
    d = ImageDraw.Draw(layer)
    cx, cy = int(w * 0.22), int(w * 0.14)
    r = int(w * 0.62)
    d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=255)
    layer = layer.filter(ImageFilter.GaussianBlur(int(w * 0.10)))
    # 线性衰减：越往下越弱
    fade = Image.new('L', (w, w), 0)
    fp = fade.load()
    for y in range(w):
        v = max(0, int(255 * (1 - y / (w * 0.72))))
        for x in range(w):
            fp[x, y] = v
    layer = Image.composite(layer, Image.new('L', (w, w), 0), fade)
    return layer


def stroke(draw, pts, width, fill):
    """带圆头圆角的折线，K 的三个笔画都用它画"""
    r = width / 2.0
    for i in range(len(pts) - 1):
        draw.line([pts[i], pts[i + 1]], fill=fill, width=int(width))
    for (x, y) in pts:
        draw.ellipse([x - r, y - r, x + r, y + r], fill=fill)


def draw_k(size):
    """K 的字形，坐标按 1024 的逻辑画布定义"""
    img = Image.new('RGBA', (size, size), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    k = size / 1024.0
    bw = 104 * k                    # 笔画粗细

    def P(x, y):
        return (x * k, y * k)

    stem_x = 356
    stem_top, stem_bot = 250, 774
    junction = (stem_x + 46, 512)
    arm_up = (752, 258)
    arm_dn = (752, 766)

    stroke(d, [P(stem_x, stem_top), P(stem_x, stem_bot)], bw, WHITE)
    stroke(d, [P(*junction), P(*arm_up)], bw, WHITE)
    stroke(d, [P(*junction), P(*arm_dn)], bw, WHITE)
    return img


def build_master():
    base = gradient(W).convert('RGBA')

    # 左上柔光
    hi = soft_highlight(W)
    glow = Image.new('RGBA', (W, W), (255, 255, 255, 0))
    glow.putalpha(hi.point(lambda v: int(v * 0.16)))
    base = Image.alpha_composite(base, glow)

    # 右下角压暗，制造一点厚度
    sh = Image.new('L', (W, W), 0)
    sd = ImageDraw.Draw(sh)
    r = int(W * 0.7)
    cx, cy = int(W * 0.95), int(W * 1.02)
    sd.ellipse([cx - r, cy - r, cx + r, cy + r], fill=110)
    sh = sh.filter(ImageFilter.GaussianBlur(int(W * 0.12)))
    dark = Image.new('RGBA', (W, W), (23, 26, 90, 0))
    dark.putalpha(sh)
    base = Image.alpha_composite(base, dark)

    # K
    base = Image.alpha_composite(base, draw_k(W))

    # 内描边：1.5px 白 10%，收住边缘
    rim = Image.new('RGBA', (W, W), (0, 0, 0, 0))
    rd = ImageDraw.Draw(rim)
    inset = 1.5 * SS
    rd.rounded_rectangle(
        [inset, inset, W - 1 - inset, W - 1 - inset],
        radius=RADIUS * SS - inset,
        outline=(255, 255, 255, 26),
        width=int(1.6 * SS),
    )
    base = Image.alpha_composite(base, rim)

    # 圆角裁剪
    out = Image.new('RGBA', (W, W), (0, 0, 0, 0))
    out.paste(base, (0, 0), rounded_mask(W, RADIUS))
    return out.resize((S, S), Image.LANCZOS)


def build_tray_master():
    """托盘：纯色底 + K，去掉渐变，16px 下更实"""
    size = 256
    img = Image.new('RGBA', (size, size), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    d.rounded_rectangle([0, 0, size - 1, size - 1], radius=int(size * 0.23), fill=C_MID + (255,))
    img = Image.alpha_composite(img, draw_k(size))
    return img


def write_ico(img, path, sizes):
    """经典 ICO：32bpp BMP 帧 + 1bpp AND 掩码，Windows 各版本都认"""
    frames = []
    for s in sizes:
        frame = img.resize((s, s), Image.LANCZOS).convert('RGBA')
        pixels = frame.load()

        hdr = struct.pack('<IiiHHIIiiII', 40, s, s * 2, 1, 32, 0, s * s * 4, 0, 0, 0, 0)
        xor = bytearray()
        for y in range(s - 1, -1, -1):
            for x in range(s):
                r, g, b, a = pixels[x, y]
                xor += bytes((b, g, r, a))
        row_bytes = ((s + 31) // 32) * 4
        and_mask = bytes(row_bytes * s)
        data = hdr + bytes(xor) + and_mask
        frames.append((s, data))

    offset = 6 + 16 * len(frames)
    dirs = bytearray()
    blobs = bytearray()
    for s, data in frames:
        dirs += struct.pack('<BBBBHHII', s if s < 256 else 0, s if s < 256 else 0, 0, 0, 1, 32, len(data), offset)
        blobs += data
        offset += len(data)

    with open(path, 'wb') as f:
        f.write(struct.pack('<HHH', 0, 1, len(frames)))
        f.write(dirs)
        f.write(blobs)


def main():
    os.makedirs(ASSETS, exist_ok=True)
    master = build_master()
    master.resize((512, 512), Image.LANCZOS).save(os.path.join(ASSETS, 'icon.png'))

    write_ico(master, os.path.join(ASSETS, 'icon.ico'), [16, 24, 32, 48, 64, 128, 256])

    tray = build_tray_master()
    tray.resize((32, 32), Image.LANCZOS).save(os.path.join(ASSETS, 'tray.png'))

    # 顺带给 README 和肉眼检查用的预览
    preview = Image.new('RGBA', (512 + 24 * 5 + 40, 256 + 40), (255, 255, 255, 0))
    preview.alpha_composite(master.resize((256, 256), Image.LANCZOS), (20, 20))
    x = 300
    for s in (64, 48, 32, 24, 16):
        preview.alpha_composite(master.resize((s, s), Image.LANCZOS), (x, 20 + (64 - s) // 2))
        x += s + 12
    preview.alpha_composite(tray.resize((32, 32), Image.LANCZOS), (300, 140))
    preview.save(os.path.join(ROOT, 'docs', 'icon-preview.png'))

    print('icon.png / icon.ico / tray.png 已生成')


if __name__ == '__main__':
    main()