#!/usr/bin/env python3
"""
Generate unified Windows PC application icons and gold-framed installer icons
from the original mobile app icon (assets/icon.png).

Outputs in desktop/build/:
  - icon.png            (1024x1024 RGBA, mobile app icon with clean rounded mask)
  - icon.ico            (Windows multi-size ICO: 16,24,32,48,64,128 BMP/DIB + 256 PNG)
  - installer-icon.png  (1024x1024 RGBA, mobile app icon with metallic gold frame)
  - installer-icon.ico  (Windows multi-size ICO: 16,24,32,48,64,128 BMP/DIB + 256 PNG)
"""

import io
import math
import os
import struct
from PIL import Image, ImageDraw, ImageFilter

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
DESKTOP_DIR = os.path.dirname(SCRIPT_DIR)
REPO_ROOT = os.path.dirname(DESKTOP_DIR)
SRC_ICON = os.path.join(REPO_ROOT, "assets", "icon.png")
BUILD_DIR = os.path.join(DESKTOP_DIR, "build")

ICO_SIZES = [16, 24, 32, 48, 64, 128, 256]


def make_rounded_mask(size: int, inset: int, radius: int, supersample: int = 4) -> Image.Image:
    """Create a smooth anti-aliased rounded rectangle alpha mask."""
    big = size * supersample
    mask = Image.new("L", (big, big), 0)
    draw = ImageDraw.Draw(mask)
    m = inset * supersample
    r = radius * supersample
    draw.rounded_rectangle([m, m, big - 1 - m, big - 1 - m], radius=r, fill=255)
    return mask.resize((size, size), Image.Resampling.LANCZOS)


def build_mobile_icon_rgba(src_path: str, size: int = 1024) -> Image.Image:
    """Load the original mobile icon and cleanly mask away the outer square corner background."""
    src = Image.open(src_path).convert("RGBA")
    if src.size != (size, size):
        src = src.resize((size, size), Image.Resampling.LANCZOS)
    # Match the exact outer rounded bezel of assets/icon.png (measured: inset=8, radius=204 on 1024px)
    scale = size / 1024.0
    mask = make_rounded_mask(size, int(round(8 * scale)), int(round(204 * scale)))
    out = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    out.paste(src, (0, 0), mask)
    return out


def lerp(a: float, b: float, t: float) -> float:
    return a + (b - a) * t


def sample_gold_gradient(t: float) -> tuple[int, int, int]:
    """Rich multi-stop brushed metallic gold gradient along [0, 1]."""
    stops = [
        (0.00, (255, 244, 194)),  # bright champagne specular
        (0.18, (242, 206, 108)),  # warm light gold
        (0.38, (198, 148, 44)),   # classic antique gold
        (0.54, (250, 224, 134)),  # secondary metallic sheen
        (0.76, (176, 124, 28)),   # deep metallic gold
        (0.92, (226, 184, 84)),   # rim bounce light
        (1.00, (148, 100, 20)),   # warm bronze shadow
    ]
    t = max(0.0, min(1.0, t))
    for i in range(len(stops) - 1):
        t0, c0 = stops[i]
        t1, c1 = stops[i + 1]
        if t <= t1:
            u = (t - t0) / max(1e-6, (t1 - t0))
            return (
                int(round(lerp(c0[0], c1[0], u))),
                int(round(lerp(c0[1], c1[1], u))),
                int(round(lerp(c0[2], c1[2], u))),
            )
    return stops[-1][1]


def make_metallic_gold_sheet(size: int) -> Image.Image:
    """Create a diagonal brushed metallic gold gradient texture."""
    # Generate at 256x256 and smoothly upscale for speed + silky anti-aliasing
    small = 256
    img = Image.new("RGBA", (small, small))
    px = img.load()
    for y in range(small):
        for x in range(small):
            # Diagonal metallic sweep from top-left to bottom-right + subtle wave
            diag = (x * 0.58 + y * 0.42) / (small - 1)
            shimmer = 0.035 * math.sin((x - y) * 0.075)
            r, g, b = sample_gold_gradient(diag + shimmer)
            px[x, y] = (r, g, b, 255)
    return img.resize((size, size), Image.Resampling.BICUBIC)


def build_gold_framed_installer_icon(mobile_rgba: Image.Image, size: int = 1024) -> Image.Image:
    """
    Wrap the original mobile app icon in a distinct, sharp metallic gold frame (金框)
    so the Windows installer (.exe) is unified with the app icon yet immediately recognizable.
    """
    canvas = Image.new("RGBA", (size, size), (0, 0, 0, 0))

    # 1. Outer dark bronze hairline silhouette (ensures crisp contrast on light Explorer backgrounds)
    outer_mask = make_rounded_mask(size, inset=8, radius=212)
    outer_dark = Image.new("RGBA", (size, size), (38, 27, 10, 255))
    canvas.paste(outer_dark, (0, 0), outer_mask)

    # 2. Main metallic gold border frame
    gold_outer_mask = make_rounded_mask(size, inset=18, radius=204)
    gold_sheet = make_metallic_gold_sheet(size)
    canvas.paste(gold_sheet, (0, 0), gold_outer_mask)

    # 3. Top-left specular highlight rim & bottom-right bevel shadow on the gold frame
    bevel = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    bdraw = ImageDraw.Draw(bevel)
    # Bright inner-top-left gold highlight ring
    bdraw.rounded_rectangle(
        [24, 24, size - 25, size - 25],
        radius=198,
        outline=(255, 248, 214, 175),
        width=8,
    )
    # Subtle warm bronze bevel along the outer-inner transition
    bdraw.rounded_rectangle(
        [72, 72, size - 73, size - 73],
        radius=162,
        outline=(118, 78, 16, 220),
        width=8,
    )
    bevel = bevel.filter(ImageFilter.GaussianBlur(radius=1.2))
    canvas = Image.alpha_composite(canvas, bevel)

    # 4. Recessed dark groove separating the gold frame from the inner mobile icon
    groove_mask = make_rounded_mask(size, inset=76, radius=158)
    groove = Image.new("RGBA", (size, size), (22, 18, 12, 255))
    canvas.paste(groove, (0, 0), groove_mask)

    # 5. Thin bright gold inner pinstripe just around the mobile icon
    pin_layer = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    pdraw = ImageDraw.Draw(pin_layer)
    pdraw.rounded_rectangle(
        [80, 80, size - 81, size - 81],
        radius=154,
        outline=(245, 214, 124, 190),
        width=4,
    )
    canvas = Image.alpha_composite(canvas, pin_layer)

    # 6. Paste the scaled original mobile icon cleanly inside the gold frame
    inner_margin = 86
    inner_size = size - inner_margin * 2
    inner_icon = mobile_rgba.resize((inner_size, inner_size), Image.Resampling.LANCZOS)
    inner_clip = make_rounded_mask(inner_size, inset=0, radius=148)
    inner_clipped = Image.new("RGBA", (inner_size, inner_size), (0, 0, 0, 0))
    inner_clipped.paste(inner_icon, (0, 0), inner_clip)
    canvas.paste(inner_clipped, (inner_margin, inner_margin), inner_clipped)

    return canvas


def encode_bmp_dib_frame(im: Image.Image) -> bytes:
    """
    Encode an RGBA Pillow Image into a 32-bit uncompressed Windows ICO DIB (BITMAPINFOHEADER +
    bottom-up BGRA pixels + 1bpp AND mask). Universally supported by NSIS, Explorer, and Win32 APIs.
    """
    im = im.convert("RGBA")
    w, h = im.size
    # BITMAPINFOHEADER: 40 bytes (height is doubled for XOR + AND masks)
    header = struct.pack(
        "<IIIHHIIIIII",
        40,          # biSize
        w,           # biWidth
        h * 2,       # biHeight (XOR + AND)
        1,           # biPlanes
        32,          # biBitCount (BGRA)
        0,           # biCompression (BI_RGB)
        w * h * 4,   # biSizeImage
        0, 0, 0, 0,  # ppm / colors
    )

    pixels = im.tobytes("raw", "BGRA")
    row_stride = w * 4
    # Flip vertically (bottom-up DIB)
    xor_rows = [pixels[y * row_stride : (y + 1) * row_stride] for y in range(h - 1, -1, -1)]
    xor_data = b"".join(xor_rows)

    # 1bpp AND mask (padded to 32-bit boundary per scanline), bottom-up
    and_row_bytes = ((w + 31) // 32) * 4
    alpha = im.getchannel("A").tobytes()
    and_rows = []
    for y in range(h - 1, -1, -1):
        row = bytearray(and_row_bytes)
        base = y * w
        for x in range(w):
            if alpha[base + x] == 0:
                row[x >> 3] |= 0x80 >> (x & 7)
        and_rows.append(bytes(row))
    and_data = b"".join(and_rows)

    return header + xor_data + and_data


def encode_png_frame(im: Image.Image) -> bytes:
    buf = io.BytesIO()
    im.save(buf, format="PNG", optimize=True)
    return buf.getvalue()


def save_windows_ico(src_rgba: Image.Image, out_path: str) -> None:
    """
    Save a spec-compliant Windows .ico:
    - 16, 24, 32, 48, 64, 128 as 32-bit uncompressed BMP/DIB (for NSIS & legacy Win32 loaders)
    - 256 as PNG (for crisp HiDPI Windows Explorer / taskbar)
    """
    frames: list[tuple[int, bytes]] = []
    for sz in ICO_SIZES:
        resized = src_rgba.resize((sz, sz), Image.Resampling.LANCZOS)
        if sz >= 256:
            payload = encode_png_frame(resized)
        else:
            payload = encode_bmp_dib_frame(resized)
        frames.append((sz, payload))

    header = struct.pack("<HHH", 0, 1, len(frames))
    offset = 6 + 16 * len(frames)
    entries = []
    blobs = []
    for sz, payload in frames:
        dim = 0 if sz >= 256 else sz
        entries.append(struct.pack("<BBBBHHII", dim, dim, 0, 0, 1, 32, len(payload), offset))
        blobs.append(payload)
        offset += len(payload)

    with open(out_path, "wb") as f:
        f.write(header)
        for e in entries:
            f.write(e)
        for b in blobs:
            f.write(b)


def main() -> None:
    os.makedirs(BUILD_DIR, exist_ok=True)
    if not os.path.exists(SRC_ICON):
        raise FileNotFoundError(f"Original mobile icon not found: {SRC_ICON}")

    mobile_icon = build_mobile_icon_rgba(SRC_ICON, 1024)
    installer_icon = build_gold_framed_installer_icon(mobile_icon, 1024)

    app_png = os.path.join(BUILD_DIR, "icon.png")
    app_ico = os.path.join(BUILD_DIR, "icon.ico")
    public_png = os.path.join(DESKTOP_DIR, "public", "app-icon.png")
    inst_png = os.path.join(BUILD_DIR, "installer-icon.png")
    inst_ico = os.path.join(BUILD_DIR, "installer-icon.ico")

    mobile_icon.save(app_png, format="PNG", optimize=True)
    mobile_icon.save(public_png, format="PNG", optimize=True)
    save_windows_ico(mobile_icon, app_ico)

    installer_icon.save(inst_png, format="PNG", optimize=True)
    save_windows_ico(installer_icon, inst_ico)

    print(f"[generate-icons] Wrote {app_png} ({os.path.getsize(app_png)} B)")
    print(f"[generate-icons] Wrote {app_ico} ({os.path.getsize(app_ico)} B)")
    print(f"[generate-icons] Wrote {inst_png} ({os.path.getsize(inst_png)} B)")
    print(f"[generate-icons] Wrote {inst_ico} ({os.path.getsize(inst_ico)} B)")


if __name__ == "__main__":
    main()
