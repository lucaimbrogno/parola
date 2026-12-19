#!/usr/bin/env python3
"""Generate crisp SVG and PNG PWA icons for Parola without external dependencies."""

import math
import struct
import zlib
from pathlib import Path

PUBLIC = Path(__file__).resolve().parent.parent / "public"
PUBLIC.mkdir(parents=True, exist_ok=True)

SVG = """<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#0f766e"/>
      <stop offset="100%" stop-color="#115e59"/>
    </linearGradient>
  </defs>
  <rect width="128" height="128" rx="28" fill="url(#bg)"/>
  <rect x="28" y="30" width="72" height="52" rx="12" fill="#ffffff" fill-opacity="0.96"/>
  <rect x="38" y="46" width="34" height="7" rx="3.5" fill="#0f766e"/>
  <rect x="38" y="60" width="50" height="6" rx="3" fill="#99f6e4"/>
  <circle cx="40" cy="98" r="5" fill="#f87171"/>
  <circle cx="52" cy="98" r="5" fill="#fb923c"/>
  <circle cx="64" cy="98" r="5" fill="#facc15"/>
  <circle cx="76" cy="98" r="5" fill="#4ade80"/>
  <circle cx="88" cy="98" r="5" fill="#34d399"/>
</svg>
"""


def write_png(path: Path, width: int, height: int, rgba_rows: list[bytes]) -> None:
    def chunk(tag: bytes, data: bytes) -> bytes:
        crc = zlib.crc32(tag + data) & 0xFFFFFFFF
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", crc)

    raw = b"".join(b"\x00" + row for row in rgba_rows)
    ihdr = struct.pack(">IIBBBBB", width, height, 8, 6, 0, 0, 0)
    png = b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", ihdr) + chunk(b"IDAT", zlib.compress(raw, 9)) + chunk(b"IEND", b"")
    path.write_bytes(png)


def in_rounded_rect(x: float, y: float, rx: float, ry: float, rw: float, rh: float, r: float) -> bool:
    if x < rx or x > rx + rw or y < ry or y > ry + rh:
        return False
    cx = min(max(x, rx + r), rx + rw - r)
    cy = min(max(y, ry + r), ry + rh - r)
    return (x - cx) ** 2 + (y - cy) ** 2 <= r ** 2


def render_icon(size: int, maskable: bool = False) -> list[bytes]:
    dots = [
        (40, 98, (248, 113, 113)),
        (52, 98, (251, 146, 60)),
        (64, 98, (250, 204, 21)),
        (76, 98, (74, 222, 128)),
        (88, 98, (52, 211, 153)),
    ]
    rows: list[bytes] = []
    ss = 2  # 2x2 supersampling
    scale = 128.0 / size
    for py in range(size):
        row = bytearray(size * 4)
        for px in range(size):
            tr = tg = tb = ta = 0.0
            for sy in range(ss):
                for sx in range(ss):
                    u = (px + (sx + 0.5) / ss) * scale
                    v = (py + (sy + 0.5) / ss) * scale
                    if maskable:
                        u = (u - 64.0) * 1.18 + 64.0
                        v = (v - 64.0) * 1.18 + 64.0
                    in_bg = True if maskable else in_rounded_rect(u, v, 0, 0, 128, 128, 28)
                    if not in_bg:
                        continue
                    t = max(0.0, min(1.0, (u + v) / 256.0))
                    r = 15 * (1 - t) + 17 * t
                    g = 118 * (1 - t) + 94 * t
                    b = 110 * (1 - t) + 89 * t
                    a = 255.0

                    if in_rounded_rect(u, v, 28, 30, 72, 52, 12):
                        r, g, b = 252.0, 253.0, 253.0
                        if in_rounded_rect(u, v, 38, 46, 34, 7, 3.5):
                            r, g, b = 15.0, 118.0, 110.0
                        elif in_rounded_rect(u, v, 38, 60, 50, 6, 3.0):
                            r, g, b = 153.0, 246.0, 228.0
                    else:
                        for dx, dy, col in dots:
                            if (u - dx) ** 2 + (v - dy) ** 2 <= 25.0:
                                r, g, b = float(col[0]), float(col[1]), float(col[2])
                                break
                    tr += r
                    tg += g
                    tb += b
                    ta += a
            inv = 1.0 / (ss * ss)
            idx = px * 4
            if ta > 0:
                row[idx] = int(round(tr * inv))
                row[idx + 1] = int(round(tg * inv))
                row[idx + 2] = int(round(tb * inv))
                row[idx + 3] = int(round(ta * inv))
        rows.append(bytes(row))
    return rows


def main() -> None:
    (PUBLIC / "icon.svg").write_text(SVG, encoding="utf-8")
    for fname, sz, mask in [
        ("icon-192.png", 192, False),
        ("icon-512.png", 512, False),
        ("icon-maskable-512.png", 512, True),
        ("apple-touch-icon.png", 180, True),
    ]:
        write_png(PUBLIC / fname, sz, sz, render_icon(sz, maskable=mask))
        print(f"Generated {fname} ({sz}x{sz})")


if __name__ == "__main__":
    main()
