"""Make every people photo look the same: find the face, frame it identically,
and optionally remove the background.

All portraits come out as a SIZE x SIZE square where the face has the same height,
is centred horizontally, and sits at the same height from the top.
"""

from __future__ import annotations

import logging
import os
from pathlib import Path

import numpy as np
from PIL import Image, ImageOps

log = logging.getLogger("cita-bot.portrait")

SIZE = 600
FACE_HEIGHT = 0.36  # detected face height as a share of the square
EYE_LINE = 0.40     # eyes sit this far down from the top of the square
BG_MODEL = os.environ.get("BG_MODEL", "u2net_human_seg")
YUNET = Path(__file__).parent / "models" / "face_detection_yunet_2023mar.onnx"

_session = None


def find_face(im: Image.Image) -> tuple[float, float, float] | None:
    """Return (eye_centre_x, eye_centre_y, face_height) of the largest face, or None."""
    import cv2
    flat = Image.new("RGB", im.size, "white")
    flat.paste(im, mask=im.getchannel("A") if im.mode == "RGBA" else None)
    scale = min(1.0, 1000 / max(im.size))
    small = flat.resize((round(im.width * scale), round(im.height * scale))) if scale < 1 else flat
    bgr = cv2.cvtColor(np.asarray(small), cv2.COLOR_RGB2BGR)
    detector = cv2.FaceDetectorYN.create(str(YUNET), "", small.size, score_threshold=0.7)
    _, faces = detector.detect(bgr)
    if faces is None or len(faces) == 0:
        return None
    f = max(faces, key=lambda r: r[2] * r[3])
    eye_x = (f[4] + f[6]) / 2
    eye_y = (f[5] + f[7]) / 2
    return eye_x / scale, eye_y / scale, f[3] / scale


def upload_background(path: Path) -> str:
    """'transparent', 'plain' (one flat colour round the edges, e.g. a cut-out flattened to
    white because it was sent as a compressed Telegram photo) or 'normal'."""
    with Image.open(path) as im:
        im = ImageOps.exif_transpose(im)
        if im.mode in ("RGBA", "LA") or (im.mode == "P" and "transparency" in im.info):
            if im.convert("RGBA").getchannel("A").getextrema()[0] < 250:
                return "transparent"
        im = im.convert("RGB")
        im.thumbnail((400, 400))
    a = np.asarray(im, dtype=np.int16)
    d = max(2, round(min(a.shape[:2]) * 0.03))
    edge = np.concatenate([a[:d].reshape(-1, 3), a[:, :d].reshape(-1, 3), a[:, -d:].reshape(-1, 3)])
    # top, left and right only: the bottom is usually the person's shoulders
    near = np.abs(edge - np.median(edge, axis=0)).max(axis=1) <= 16
    return "plain" if near.mean() >= 0.9 else "normal"


def remove_background(im: Image.Image) -> Image.Image:
    global _session
    from rembg import new_session, remove
    if _session is None:
        _session = new_session(BG_MODEL)  # downloads the model on first use (~170 MB)
    return defringe(remove(im.convert("RGB"), session=_session, post_process_mask=True))


def defringe(im: Image.Image, shrink: int = 1, reach: int = 6) -> Image.Image:
    """Remove the light halo a cut-out keeps from its old background (most visible around
    hair on the site's dark cards): shave the edge by a pixel and recolour the edge pixels
    from the solid subject just inside them."""
    import cv2
    rgba = np.asarray(im.convert("RGBA")).astype(np.float32)
    rgb, a = rgba[..., :3], rgba[..., 3] / 255
    if shrink:
        a = cv2.GaussianBlur(cv2.erode(a, np.ones((2 * shrink + 1,) * 2, np.uint8)), (0, 0), 0.6)
    solid = (cv2.erode(rgba[..., 3], np.ones((2 * reach + 1,) * 2, np.uint8)) > 240).astype(np.float32)
    sigma = reach * 1.5
    w = cv2.GaussianBlur(solid, (0, 0), sigma) + 1e-4
    inside = cv2.GaussianBlur(rgb * solid[..., None], (0, 0), sigma) / w[..., None]
    edge = ((a > 0) & (solid < 1) & (w > 0.01))[..., None]
    mix = np.clip((1 - a) * 2 + 0.5, 0, 1)[..., None] * edge  # the more see-through, the more recoloured
    out = np.dstack([rgb * (1 - mix) + inside * mix, a * 255]).clip(0, 255).astype(np.uint8)
    return Image.fromarray(out, "RGBA")


def frame(im: Image.Image, face: tuple[float, float, float] | None) -> Image.Image:
    """Crop `im` (RGBA) to the standard square around the face."""
    if face:
        eye_x, eye_y, face_h = face
        side = face_h / FACE_HEIGHT
        left = eye_x - side / 2
        top = eye_y - EYE_LINE * side
    else:
        # No face found: square from the top of the subject (or of the photo), centred.
        box = im.getchannel("A").getbbox() or (0, 0, im.width, im.height)
        side = min(box[2] - box[0], box[3] - box[1]) * 1.05
        left = (box[0] + box[2]) / 2 - side / 2
        top = box[1] - side * 0.03

    transparent = im.getchannel("A").getextrema()[0] < 255
    if not transparent:
        # An opaque photo can't be padded invisibly, so keep the crop inside the image,
        # shrinking it if needed (the face stays centred as far as possible).
        side = min(side, im.width, im.height)
        left = min(max(left, 0), im.width - side)
        top = min(max(top, 0), im.height - side)

    canvas = Image.new("RGBA", (round(side), round(side)), (0, 0, 0, 0))
    canvas.paste(im, (round(-left), round(-top)))
    return fade_cut_edge(canvas.resize((SIZE, SIZE), Image.LANCZOS))


def fade_cut_edge(im: Image.Image, depth: float = 0.14) -> Image.Image:
    """If a cut-out subject stops above the bottom of the square (the source photo was
    cropped at the shoulders), fade that hard edge out so it doesn't look like a cut."""
    alpha = im.getchannel("A")
    box = alpha.getbbox()
    if not box or box[3] >= im.height - 2:
        return im
    bottom = box[3]
    ramp = round(depth * im.height)
    a = np.asarray(alpha, dtype=np.float32)
    rows = np.arange(im.height, dtype=np.float32)
    a *= np.clip((bottom - rows) / ramp, 0, 1)[:, None]
    out = im.copy()
    out.putalpha(Image.fromarray(a.astype(np.uint8)))
    return out


def normalise_portrait(src: Path, dest: Path, remove_bg: bool) -> tuple[Path, bool]:
    """Write the standardised portrait (WebP, keeps transparency) and return (path, face_found)."""
    with Image.open(src) as raw:
        im = ImageOps.exif_transpose(raw).convert("RGBA")
    im.thumbnail((2000, 2000))
    if remove_bg:
        im = remove_background(im)
    face = find_face(im)
    out = frame(im, face)
    dest = dest.with_suffix(".webp")
    dest.parent.mkdir(parents=True, exist_ok=True)
    out.save(dest, "WEBP", quality=85, method=6)
    return dest, face is not None
