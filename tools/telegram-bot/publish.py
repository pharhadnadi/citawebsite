"""Helpers for publishing the website: which page a change shows up on, whether the live
site really serves the new build, and a fingerprint of the site files (so files copied to
the server by hand are noticed and published automatically).
"""

from __future__ import annotations

import hashlib
import os
import re
import secrets
from datetime import datetime
from pathlib import Path

import httpx

# Not part of the website, or rewritten all the time: changes here never trigger a rebuild.
SKIP_DIRS = {".git", "tools", "_site", ".jekyll-cache", ".sass-cache", "citawebsite", "vendor",
             ".bundle", "node_modules", ".github", ".idea", ".vscode", "__pycache__"}
SKIP_FILE = re.compile(r"(^\.env$|\.bak|\.swp$|~$|^\.DS_Store$|^\.write-test)")


def fingerprint(root: Path, skip_dirs: set[str] = SKIP_DIRS) -> str:
    """Hash of every site file's path, size and modification time.

    A list, not just the newest time: rsync -a keeps the original times, so a copied file
    can be older than the one it replaced."""
    h = hashlib.sha1()
    for dirpath, dirnames, filenames in os.walk(root):
        dirnames[:] = sorted(d for d in dirnames if d not in skip_dirs)
        for name in sorted(filenames):
            if SKIP_FILE.search(name):
                continue
            p = os.path.join(dirpath, name)
            try:
                st = os.stat(p)
            except OSError:
                continue  # deleted while we looked
            h.update(f"{os.path.relpath(p, root)}\0{st.st_size}\0{st.st_mtime_ns}\n".encode())
    return h.hexdigest()


def new_release_id() -> str:
    return datetime.now().strftime("%Y%m%d-%H%M%S-") + secrets.token_hex(2)


def page_for(paths: list[Path | str]) -> str | None:
    """Website path where a saved change appears (None if unknown)."""
    for p in map(str, paths):
        m = re.fullmatch(r"_(members|advisors)/([^/]+)\.md", p)
        if m:
            return f"/{m[1]}/{m[2]}/"
        m = re.fullmatch(r"_posts/(\d{4})-(\d{2})-(\d{2})-([^/]+)\.md", p)
        if m:  # permalink in _config.yml: /:year:month:day_:title/
            return f"/{m[1]}{m[2]}{m[3]}_{m[4]}/"
        if p == "_data/projects.yml":
            return "/#projects"
    return None


async def live_version(web: str) -> str | None:
    """The release id the website is serving right now (None if it can't be reached)."""
    async with httpx.AsyncClient(timeout=5) as c:
        r = await c.get(f"{web}/version.txt", headers={"Cache-Control": "no-cache"})
        return r.text.strip() if r.status_code == 200 else None


async def page_status(web: str, page: str) -> int:
    async with httpx.AsyncClient(timeout=10, follow_redirects=True) as c:
        return (await c.get(web + page.split("#")[0])).status_code
