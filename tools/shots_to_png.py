"""Turn OLED screenshots (from oled_shots.ps1) into one PNG contact sheet.

Usage: python shots_to_png.py shots.txt sheet.png
"""
import struct
import sys
import zlib

W, H, SCALE, GAP, COLS = 128, 64, 3, 12, 3

shots = [bytes.fromhex(line.split()[1]) for line in open(sys.argv[1]) if line.strip()]
rows = -(-len(shots) // COLS)
sheet_w = COLS * (W * SCALE + GAP) + GAP
sheet_h = rows * (H * SCALE + GAP) + GAP
img = [bytearray([70] * sheet_w) for _ in range(sheet_h)]

for n, shot in enumerate(shots):
    ox = GAP + (n % COLS) * (W * SCALE + GAP)
    oy = GAP + (n // COLS) * (H * SCALE + GAP)
    for y in range(H):
        for x in range(W):
            # each byte is a column of 8 pixels, lowest bit on top
            on = shot[(y // 8) * W + x] >> (y % 8) & 1
            for dy in range(SCALE):
                start = ox + x * SCALE
                img[oy + y * SCALE + dy][start:start + SCALE] = bytes([255 if on else 0] * SCALE)


def chunk(tag, data):
    return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data))


raw = b"".join(b"\0" + bytes(r) for r in img)
with open(sys.argv[2], "wb") as f:
    f.write(b"\x89PNG\r\n\x1a\n")
    f.write(chunk(b"IHDR", struct.pack(">IIBBBBB", sheet_w, sheet_h, 8, 0, 0, 0, 0)))
    f.write(chunk(b"IDAT", zlib.compress(raw)))
    f.write(chunk(b"IEND", b""))
print(f"{len(shots)} faces -> {sys.argv[2]}")
