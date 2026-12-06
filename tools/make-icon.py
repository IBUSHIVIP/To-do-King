#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
To-do King · 图标生成（第二步）
--------------------------------
输入：assets/icon-master.png（1024×1024，由 tools/render-svg-icon.js 从 assets/icon.svg 渲出来）
输出：
  assets/icon.png            512×512，窗口图标
  assets/icon.ico            16~256 多尺寸，安装包 / 快捷方式 / 任务栏用
  assets/tray.png            32×32，托盘用
  docs/icon-preview.png      各尺寸缩略对照，肉眼检查小尺寸糊不糊

设计稿就是 assets/icon.svg —— 想改图标改那个文件，别直接改 png。改完跑：

    npm run icon

（只跑这一步：python tools/make-icon.py，需要 Pillow）
"""

import os
import struct

from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ASSETS = os.path.join(ROOT, 'assets')
MASTER = os.path.join(ASSETS, 'icon-master.png')
SIZES = [16, 24, 32, 48, 64, 128, 256]


def load_master():
    if not os.path.exists(MASTER):
        raise SystemExit('缺少 assets/icon-master.png，先跑：npx electron tools/render-svg-icon.js')
    img = Image.open(MASTER).convert('RGBA')
    if img.size != (1024, 1024):
        img = img.resize((1024, 1024), Image.LANCZOS)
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
        frames.append((s, hdr + bytes(xor) + and_mask))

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


def build_preview(master, tray):
    """大图 + 逐级缩小，专门用来检查 16px 下还能不能看出是 T/D/勾/皇冠"""
    pad = 20
    small = 64
    width = pad * 2 + 256 + 24 + (small + 12) * 5
    canvas = Image.new('RGBA', (width, 256 + pad * 2), (255, 255, 255, 255))
    canvas.alpha_composite(master.resize((256, 256), Image.LANCZOS), (pad, pad))
    x = pad + 256 + 24
    for s in (64, 48, 32, 24, 16):
        canvas.alpha_composite(master.resize((s, s), Image.LANCZOS), (x, pad + (small - s) // 2))
        x += s + 12
    canvas.alpha_composite(tray, (pad + 256 + 24, pad + small + 40))
    return canvas


def main():
    master = load_master()

    master.resize((512, 512), Image.LANCZOS).save(os.path.join(ASSETS, 'icon.png'))
    write_ico(master, os.path.join(ASSETS, 'icon.ico'), SIZES)

    tray = master.resize((32, 32), Image.LANCZOS)
    tray.save(os.path.join(ASSETS, 'tray.png'))

    preview = build_preview(master, tray)
    preview.convert('RGB').save(os.path.join(ROOT, 'docs', 'icon-preview.png'))

    print('icon.png / icon.ico / tray.png / docs/icon-preview.png 已生成')
    print('ico 尺寸：' + ', '.join(str(s) for s in SIZES))


if __name__ == '__main__':
    main()