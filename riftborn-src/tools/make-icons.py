#!/usr/bin/env python3
"""Draw the Riftborn Updates app icons (a glowing rift tear on a dark sky) into public/icons and public/favicon.svg.

    python3 tools/make-icons.py
"""
import math, os
from PIL import Image, ImageDraw, ImageFilter

OUT = os.path.join(os.path.dirname(__file__), '..', 'public')
S = 1024


def lerp(a, b, t):
    return tuple(int(a[i] + (b[i] - a[i]) * t) for i in range(3))


def draw():
    img = Image.new('RGB', (S, S))
    d = ImageDraw.Draw(img)
    top, bottom = (20, 16, 44), (8, 10, 20)
    for y in range(S):
        d.line([(0, y), (S, y)], fill=lerp(top, bottom, y / S))
    # The rift: a jagged vertical tear, glowing violet → cyan.
    pts = [(560, 120), (470, 300), (585, 420), (455, 560), (575, 690), (480, 900)]
    glow = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    g = ImageDraw.Draw(glow)
    for w, col in ((150, (124, 92, 255, 70)), (90, (124, 92, 255, 130)), (46, (34, 211, 238, 200))):
        g.line(pts, fill=col, width=w, joint='curve')
    glow = glow.filter(ImageFilter.GaussianBlur(28))
    img.paste(glow, (0, 0), glow)
    core = ImageDraw.Draw(img)
    core.line(pts, fill=(235, 250, 255), width=16, joint='curve')
    # A few sparks.
    for i, (x, y) in enumerate([(380, 260), (680, 330), (360, 640), (700, 760), (640, 180)]):
        r = 10 + (i % 3) * 4
        core.ellipse([x - r, y - r, x + r, y + r], fill=(200, 230, 255))
    # Speech-bubble notch in the corner: it's a "post updates" app.
    core.rounded_rectangle([700, 760, 930, 930], radius=48, fill=(124, 92, 255))
    core.polygon([(720, 900), (700, 980), (790, 925)], fill=(124, 92, 255))
    for k, x in enumerate((760, 815, 870)):
        core.ellipse([x - 18, 827, x + 18, 863], fill=(255, 255, 255))
    return img


def main():
    os.makedirs(os.path.join(OUT, 'icons'), exist_ok=True)
    big = draw()
    for size, name in ((512, 'icon-512.png'), (192, 'icon-192.png'), (180, 'apple-touch-icon.png')):
        big.resize((size, size), Image.LANCZOS).save(os.path.join(OUT, 'icons', name), optimize=True)
    with open(os.path.join(OUT, 'favicon.svg'), 'w') as f:
        f.write('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1">'
                '<stop offset="0" stop-color="#7c5cff"/><stop offset="1" stop-color="#22d3ee"/></linearGradient></defs>'
                '<rect width="64" height="64" rx="14" fill="#0b0d14"/>'
                '<path d="M35 8 L29 19 L37 26 L28 35 L36 43 L30 56" fill="none" stroke="url(#g)" stroke-width="6" stroke-linejoin="round" stroke-linecap="round"/></svg>')
    print('icons written')


if __name__ == '__main__':
    main()
