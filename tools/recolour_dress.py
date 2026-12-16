"""Paints Naweerah's green dress pink and white, inside web/public/models/naweerah.vrm.

Already done once. Only needed again if the original model is put back.
Needs:  .venv\\Scripts\\python.exe -m pip install pillow numpy
"""
import io
import json
import struct
from pathlib import Path

import numpy as np
from PIL import Image

MODEL = Path(__file__).resolve().parent.parent / "web/public/models/naweerah.vrm"
DRESS = "F00_002_Onepiece_01"


def to_hsv(rgb):
    high, low = rgb.max(-1), rgb.min(-1)
    span = np.where(high > low, high - low, 1)
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    hue = np.where(high == r, (g - b) / span % 6, np.where(high == g, (b - r) / span + 2, (r - g) / span + 4)) * 60
    return np.where(high > low, hue, 0), np.where(high > 0, (high - low) / np.maximum(high, 1e-6), 0), high


def to_rgb(h, s, v):
    k = (np.stack([np.full_like(h, 5), np.full_like(h, 3), np.full_like(h, 1)], -1) + h[..., None] / 60) % 6
    return v[..., None] * (1 - s[..., None] * np.clip(np.minimum(k, 4 - k), 0, 1))


def repaint(image):
    data = np.asarray(image.convert("RGBA"), dtype=np.float64) / 255
    h, s, v = to_hsv(data[..., :3])
    rows = np.arange(h.shape[0])[:, None] / h.shape[0]
    hem = np.broadcast_to(rows > 0.86, h.shape)
    green = (h > 62) & (h < 175)
    cloth = (h > 10) & (h <= 62) & ~((v < 0.74) & (s > 0.16))      # cream and peach, but not the brown buttons
    deep = np.clip((s - 0.5) / 0.2, 0, 1) * np.clip((0.68 - v) / 0.15, 0, 1)        # the dark green trim
    nh, ns, nv = h.copy(), s.copy(), v.copy()
    nh[green] = 344
    ns[green] = (s * 0.62 * (1 - deep) + 0.56 * deep)[green]
    nv[green] = np.clip((1 - (1 - v) * 0.42) * (1 - deep) + (0.6 + v * 0.42) * deep, 0, 1)[green]
    peach = np.clip((s - 0.2) / 0.1, 0, 1)
    nh[cloth] = 346
    ns[cloth] = np.where(hem, s * 0.1, s * (0.22 + 0.5 * peach))[cloth]
    nv[cloth] = np.clip(1 - (1 - v) * 0.6, 0, 1)[cloth]
    data[..., :3] = to_rgb(nh, ns, nv)
    return Image.fromarray((np.clip(data, 0, 1) * 255 + 0.5).astype(np.uint8), "RGBA")


def main():
    raw = MODEL.read_bytes()
    size = struct.unpack("<I", raw[12:16])[0]
    info, body = json.loads(raw[20:20 + size]), raw[28 + size:]
    target = next(i["bufferView"] for i in info["images"] if i.get("name") == DRESS)
    out = bytearray()
    for n, view in enumerate(info["bufferViews"]):
        start = view.get("byteOffset", 0)
        part = body[start:start + view["byteLength"]]
        if n == target:
            png = io.BytesIO()
            repaint(Image.open(io.BytesIO(part))).save(png, "PNG", optimize=True)
            part = png.getvalue()
        out += b"\0" * (-len(out) % 4)
        view["byteOffset"], view["byteLength"] = len(out), len(part)
        out += part
    out += b"\0" * (-len(out) % 4)
    info["buffers"][0]["byteLength"] = len(out)
    head = json.dumps(info, ensure_ascii=False, separators=(",", ":")).encode()
    head += b" " * (-len(head) % 4)
    MODEL.write_bytes(struct.pack("<4sII", b"glTF", 2, 28 + len(head) + len(out)) + struct.pack("<I4s", len(head), b"JSON") + head
                      + struct.pack("<I4s", len(out), b"BIN\0") + bytes(out))
    print("Dress repainted.")


if __name__ == "__main__":
    main()
