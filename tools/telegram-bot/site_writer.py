"""Writes approved news posts into the Jekyll repo.

Everything here is deterministic: file names, paths and front matter are built
in code. The LLM only ever supplies the title, tags and Markdown body text.
"""

from __future__ import annotations

import re
import unicodedata
from dataclasses import dataclass, field
from datetime import datetime
from pathlib import Path

import yaml
from PIL import Image, ImageOps

MAX_IMAGE_SIDE = 1600


@dataclass
class Draft:
    title: str
    body: str
    tags: list[str] = field(default_factory=list)
    kind: str = "cita"                         # Jekyll category: cita, news or tutorial
    data: dict = field(default_factory=dict)   # the model's raw fields, for revisions


def slugify(text: str, max_len: int = 60) -> str:
    text = unicodedata.normalize("NFKD", text).encode("ascii", "ignore").decode()
    text = re.sub(r"[^a-zA-Z0-9]+", "-", text).strip("-").lower()
    return text[:max_len].rstrip("-") or "post"


def clean_tag(tag: str) -> str:
    tag = slugify(str(tag), max_len=30)
    return "" if tag == "post" else tag


def neutralise_liquid(text: str) -> str:
    """Stop LLM text from being interpreted as Liquid and breaking the build."""
    return text.replace("{{", "{ {").replace("}}", "} }").replace("{%", "{ %").replace("%}", "% }")


def clean_body(body: str) -> str:
    body = re.sub(r"<think>.*?</think>", "", body, flags=re.S).strip()
    # Drop a leading H1 (the layout already shows the title) and any stray front matter.
    body = re.sub(r"\A---\n.*?\n---\n", "", body, flags=re.S)
    body = re.sub(r"\A#\s+[^\n]*\n+", "", body)
    return neutralise_liquid(body.strip()) + "\n"


def save_image(src: Path, dest: Path, keep_alpha: bool = False) -> Path:
    """Re-encode an upload: fixes rotation, shrinks, and drops EXIF (incl. GPS).

    `dest` is given without caring about the extension: transparent images are saved
    as WebP when keep_alpha is set (e.g. remove.bg portraits), everything else as JPEG.
    Returns the path actually written.
    """
    with Image.open(src) as im:
        im = ImageOps.exif_transpose(im)
        im.thumbnail((MAX_IMAGE_SIDE, MAX_IMAGE_SIDE))
        has_alpha = im.mode in ("RGBA", "LA") or (im.mode == "P" and "transparency" in im.info)
        dest.parent.mkdir(parents=True, exist_ok=True)
        if keep_alpha and has_alpha:
            dest = dest.with_suffix(".webp")
            im.convert("RGBA").save(dest, "WEBP", quality=85, method=6)
        else:
            dest = dest.with_suffix(".jpg")
            im.convert("RGB").save(dest, "JPEG", quality=85, optimize=True)
    return dest


def write_post(repo: Path, draft: Draft, photos: list[Path], now: datetime) -> list[Path]:
    """Write the post (and its images) and return every path created, relative to repo."""
    day = now.strftime("%Y-%m-%d")
    base = f"{day}-{slugify(draft.title)}"
    name, n = base, 2
    while (repo / "_posts" / f"{name}.md").exists() or (repo / "assets/img/blog" / name).exists():
        name, n = f"{base}-{n}", n + 1

    created: list[Path] = []
    front = {
        "title": draft.title.strip(),
        "categories": [draft.kind],
        "tags": [t for t in (clean_tag(t) for t in draft.tags) if t][:6],
    }

    if photos:
        img_rel = Path("assets/img/blog") / name
        (repo / img_rel).mkdir(parents=True)
        for i, photo in enumerate(photos):
            fname = "hero" if i == 0 else f"photo{i:02d}"  # 2 digits: photo10 must sort after photo09
            created.append(save_image(photo, repo / img_rel / fname).relative_to(repo))
        front["image"] = f"/{img_rel}/hero.jpg"
        if len(photos) > 1 and draft.kind == "cita":
            # post-gallery.html shows every image in this folder except hero.
            front["gallery_dir"] = f"/{img_rel}/"

    # Full timestamp with offset so the UTC build container never sees a "future" post.
    date_line = f"date: {now.strftime('%Y-%m-%d %H:%M:%S %z')}\n"
    fm = yaml.safe_dump(front, sort_keys=False, allow_unicode=True)
    post_rel = Path("_posts") / f"{name}.md"
    (repo / post_rel).write_text(f"---\n{fm}{date_line}---\n\n{clean_body(draft.body)}", encoding="utf-8")
    created.insert(0, post_rel)
    return created
