"""Read, edit and delete the website's content: team, advisors, projects and news.

Each content type has a schema (its fields) and a store that knows where the files
live. Values that templates filter on (position, group, status, category) are
restricted to fixed choices so nobody silently disappears from the home page.
"""

from __future__ import annotations

import re
import shutil
from dataclasses import dataclass, field
from datetime import datetime
from pathlib import Path

import yaml

from site_writer import save_image, slugify

IMAGE_EXT = {".jpg", ".jpeg", ".png", ".webp", ".gif"}
FRONT_MATTER = re.compile(r"\A---[ \t]*\n(.*?)\n---[ \t]*(?:\n|\Z)(.*)\Z", re.S)


# --------------------------------------------------------------------------- YAML

class _Dumper(yaml.SafeDumper):
    pass


def _str_representer(dumper, value):
    style = "|" if "\n" in value.strip("\n") else None
    return dumper.represent_scalar("tag:yaml.org,2002:str", value, style=style)


_Dumper.add_representer(str, _str_representer)


def dump_yaml(data) -> str:
    return yaml.dump(data, Dumper=_Dumper, sort_keys=False, allow_unicode=True, width=10**6)


def read_front_matter(path: Path) -> tuple[dict, str]:
    m = FRONT_MATTER.match(path.read_text(encoding="utf-8"))
    if not m:
        return {}, path.read_text(encoding="utf-8")
    return yaml.safe_load(m.group(1)) or {}, m.group(2)


def write_front_matter(path: Path, data: dict, body: str = "") -> None:
    text = f"---\n{dump_yaml(data)}---\n"
    if body.strip():
        text += body if body.startswith("\n") else "\n" + body
    path.write_text(text, encoding="utf-8")
    # Re-parse what we wrote; a broken file would take the whole site build down.
    if read_front_matter(path)[0] != data:
        raise ValueError(f"{path.name} did not round-trip cleanly")


# --------------------------------------------------------------------------- schema

@dataclass
class Field:
    key: str
    label: str
    kind: str = "text"  # text | longtext | list | lines | choice | photo | logo | int | gallery
    required: bool = False
    choices: tuple[tuple[str, str], ...] = ()  # (stored value, button label)
    hint: str = ""

    def parse(self, raw: str):
        """Turn a Telegram message into a stored value. '-' clears the field."""
        raw = raw.strip()
        if raw == "-":
            if self.required:
                raise ValueError(f"{self.label} is required.")
            return None
        if self.kind == "int":
            if not re.fullmatch(r"-?\d+", raw):
                raise ValueError(f"{self.label} must be a whole number.")
            return int(raw)
        if self.kind == "list":
            return [x.strip() for x in re.split(r"[,\n]", raw) if x.strip()]
        if self.kind == "lines":
            return [x.strip(" -•\t") for x in raw.splitlines() if x.strip(" -•\t")]
        if self.kind == "logo" and not re.match(r"https?://", raw):
            raise ValueError("Send the logo as an image, or a link starting with https://")
        if self.kind == "longtext":
            return raw + "\n" if "\n" in raw else raw
        return raw


@dataclass
class Item:
    id: str | None  # file name / project id; None until first saved
    data: dict
    body: str = ""
    photos: dict[str, Path] = field(default_factory=dict)  # field key -> new upload

    def show(self, f: Field) -> str:
        if f.key in self.photos:
            return "📷 new image (will be saved)"
        v = self.data.get(f.key)
        if f.kind == "gallery":
            v = v or []
            keep = [g for g in v if not g.get("remove")]
            new = sum(1 for g in keep if "file" not in g)
            gone = sum(1 for g in v if g.get("remove") and "file" in g)
            extra = ", ".join(x for x in (f"{new} new" if new else "", f"{gone} to remove" if gone else "") if x)
            return f"{len(keep)} photo{'s' if len(keep) != 1 else ''}" + (f" ({extra})" if extra else "")
        if v is None or v == "" or v == []:
            return "—"
        if f.choices:
            return dict(f.choices).get(v, str(v))
        if isinstance(v, list):
            v = ", ".join(map(str, v)) if f.kind == "list" else "\n    " + "\n    ".join(map(str, v))
        v = str(v).strip()
        return v if len(v) <= 160 else v[:157] + "…"


MEMBER_POSITIONS = (("Head", "Head"), ("Member", "Member"), ("Research Fellow", "Research Fellow"))
MEMBER_GROUPS = {"Head": "Head of CITA", "Member": "Members", "Research Fellow": "Research Fellows"}
ADVISOR_GROUPS = (("Patron", "Patron"), ("Advisors", "Advisor"))
PROJECT_STATUS = (("ongoing", "In progress"), ("completed", "Completed"))
NEWS_CATEGORIES = (("cita", "CITA News"), ("news", "General News"), ("tutorial", "Tutorial"))

PHOTO_HINT = ("Send a clear, front-facing photo (head and shoulders). It is framed automatically so every "
              "face is the same size, and you can choose to remove the background. Already removed the "
              "background yourself? Send it as a file (📎 → File) so it stays transparent.")


# --------------------------------------------------------------------------- stores

class Store:
    key = ""
    label = ""
    title_key = "name"
    fields: list[Field] = []

    def __init__(self, repo: Path):
        self.repo = repo

    def field(self, key: str) -> Field:
        return next(f for f in self.fields if f.key == key)

    def title(self, item: Item) -> str:
        return str(item.data.get(self.title_key) or item.id or "(untitled)")

    def new(self) -> Item:
        return Item(None, {})

    def missing(self, item: Item) -> list[str]:
        return [f.label for f in self.fields
                if f.required and not item.data.get(f.key) and f.key not in item.photos]

    def _stamp(self) -> str:
        return datetime.now().strftime("%Y%m%d%H%M")

    def files(self, item_id: str) -> list[Path]:
        """The files an existing item lives in (relative), recorded in git before the bot changes
        them, so Undo can restore files that were copied to the server by hand."""
        return []

    def _local(self, value) -> list[Path]:
        """An image field's file, if it is a file of this site (not a link)."""
        v = str(value or "")
        if not v.startswith("/") or "://" in v:
            return []
        p = Path(v.lstrip("/"))
        return [p] if (self.repo / p).is_file() else []


class PeopleStore(Store):
    folder = ""
    layout = ""
    defaults: dict = {}
    order = ["layout", "name", "short_name", "position", "group", "organisation", "sortid", "photo", "logo",
             "email", "website", "bio", "research_interests", "publications"]

    def items(self) -> list[Item]:
        out = []
        for p in sorted((self.repo / self.folder).glob("*.md")):
            data, body = read_front_matter(p)
            out.append(Item(p.stem, data, body))
        return sorted(out, key=lambda i: (_int(i.data.get("sortid")), str(i.data.get("name", ""))))

    def get(self, item_id: str) -> Item:
        data, body = read_front_matter(self.repo / self.folder / f"{item_id}.md")
        return Item(item_id, data, body)

    def new(self) -> Item:
        # New people go after everyone else, so cards never tie on sort order.
        last = max((n for n in (_int(i.data.get("sortid")) for i in self.items()) if n < 999), default=0)
        return Item(None, {**self.defaults, "sortid": max(last + 1, 2)})

    def finalise(self, data: dict) -> None:
        pass

    def save(self, item: Item) -> list[Path]:
        changed = []
        if item.id is None:  # slug only on create, so permalinks never change on rename
            base = slugify(re.sub(r"^((assoc\.?|prof\.?|professor|dr\.?|ir\.?)\s+)+", "", item.data["name"], flags=re.I))
            item.id, n = base, 2
            while (self.repo / self.folder / f"{item.id}.md").exists():
                item.id, n = f"{base}-{n}", n + 1
        for key, src in item.photos.items():
            dest = self.repo / "assets/images" / ("logos" if key == "logo" else "") / f"{item.id}-{self._stamp()}"
            written = save_image(src, dest, keep_alpha=True)
            item.data[key] = "/" + str(written.relative_to(self.repo))
            changed.append(written.relative_to(self.repo))
        item.photos.clear()
        data = {"layout": self.layout, **item.data}
        self.finalise(data)
        if data.get("email") is not None and not isinstance(data["email"], str):
            data.pop("email")  # e.g. a leftover "[EMAIL_ADDRESS]" placeholder parsed as a list
        data = {k: v for k, v in _ordered(data, self.order).items() if v not in (None, "", [])}
        path = Path(self.folder) / f"{item.id}.md"
        write_front_matter(self.repo / path, data, item.body)
        item.data = {k: v for k, v in data.items() if k != "layout"}
        return [path, *changed]

    def delete(self, item_id: str) -> list[Path]:
        path = Path(self.folder) / f"{item_id}.md"
        (self.repo / path).unlink()
        return [path]  # photos are left in place; they may be reused

    def files(self, item_id: str) -> list[Path]:
        path = Path(self.folder) / f"{item_id}.md"
        if not (self.repo / path).is_file():
            return []
        data, _ = read_front_matter(self.repo / path)
        return [path, *self._local(data.get("photo")), *self._local(data.get("logo"))]


class MemberStore(PeopleStore):
    key, label = "member", "Team member"
    folder, layout = "_members", "member"
    defaults = {"position": "Member", "sortid": 2}
    fields = [
        Field("name", "Name", required=True, hint="Full name with title, e.g. Dr. Jane Tan"),
        Field("short_name", "Short name (cards)", hint="Optional shorter name for the home-page card, e.g. without honorifics."),
        Field("position", "Position", "choice", required=True, choices=MEMBER_POSITIONS),
        Field("organisation", "Organisation", hint="Only for people from outside UNITAR, e.g. UiTM."),
        Field("photo", "Photo", "photo", hint=PHOTO_HINT),
        Field("email", "Email"),
        Field("website", "Website"),
        Field("bio", "Bio", "longtext"),
        Field("research_interests", "Research interests", "list", hint="Separate with commas."),
        Field("publications", "Publications", "lines", hint="One publication per line."),
        Field("sortid", "Sort order", "int", hint="Lower numbers are shown first (Head = 1)."),
    ]

    def finalise(self, data: dict) -> None:
        data["group"] = MEMBER_GROUPS.get(data.get("position"), "Members")


class AdvisorStore(PeopleStore):
    key, label = "advisor", "Patron / Advisor"
    folder, layout = "_advisors", "advisor"
    defaults = {"group": "Advisors", "position": "Advisor", "sortid": 10}
    fields = [
        Field("name", "Name", required=True),
        Field("short_name", "Short name (cards)", hint="Optional shorter name for the home-page card, e.g. without honorifics."),
        Field("group", "Section", "choice", required=True, choices=ADVISOR_GROUPS),
        Field("position", "Position / role", hint="e.g. Advisor, Vice Chancellor, CEO of …"),
        Field("organisation", "Organisation", hint="Shown on the card, e.g. Microsoft."),
        Field("photo", "Photo", "photo", hint=PHOTO_HINT),
        Field("logo", "Company logo", "logo", hint="Send an image, or a link to the logo."),
        Field("website", "Website"),
        Field("email", "Email"),
        Field("bio", "Bio", "longtext"),
        Field("sortid", "Sort order", "int", hint="Lower numbers are shown first."),
    ]


class ProjectStore(Store):
    key, label = "project", "Project"
    title_key = "title"
    path = Path("_data/projects.yml")
    order = ["id", "title", "status", "stage", "period", "lead", "partners", "description", "tags", "image", "url"]
    fields = [
        Field("title", "Title", required=True),
        Field("status", "Status", "choice", required=True, choices=PROJECT_STATUS),
        Field("stage", "Stage label", hint="Optional short badge, e.g. Adopted · In use"),
        Field("period", "Period", hint="e.g. 2025 – present"),
        Field("lead", "Lead"),
        Field("partners", "Partners"),
        Field("description", "Description", "longtext"),
        Field("tags", "Tags", "list", hint="Separate with commas."),
        Field("image", "Cover image", "photo"),
        Field("url", "Link", hint="A news post or external page, e.g. https://…"),
    ]

    def _load(self) -> tuple[str, list[dict]]:
        p = self.repo / self.path
        if not p.exists():
            return "", []
        text = p.read_text(encoding="utf-8")
        header = _leading_comments(text)
        projects = yaml.safe_load(text) or []
        for pr in projects:
            pr.setdefault("id", slugify(str(pr.get("title", "project"))))
        return header, projects

    def _write(self, header: str, projects: list[dict]) -> None:
        clean = [{k: v for k, v in _ordered(p, self.order).items() if v not in (None, "", [])} for p in projects]
        p = self.repo / self.path
        p.write_text(header + (dump_yaml(clean) if clean else ""), encoding="utf-8")
        if (yaml.safe_load(p.read_text(encoding="utf-8")) or []) != clean:
            raise ValueError("projects.yml did not round-trip cleanly")

    def items(self) -> list[Item]:
        _, projects = self._load()
        order = {"ongoing": 0, "completed": 1}
        items = [Item(p["id"], {k: v for k, v in p.items() if k != "id"}) for p in projects]
        return sorted(items, key=lambda i: order.get(i.data.get("status"), 2))

    def get(self, item_id: str) -> Item:
        return next(i for i in self.items() if i.id == item_id)

    def save(self, item: Item) -> list[Path]:
        header, projects = self._load()
        if item.id is None:
            ids = {p["id"] for p in projects}
            base = slugify(item.data["title"])
            item.id, n = base, 2
            while item.id in ids:
                item.id, n = f"{base}-{n}", n + 1
        changed = [self.path]
        for key, src in item.photos.items():
            written = save_image(src, self.repo / "assets/img/projects" / f"{item.id}-{self._stamp()}")
            item.data[key] = "/" + str(written.relative_to(self.repo))
            changed.append(written.relative_to(self.repo))
        item.photos.clear()
        entry = {"id": item.id, **item.data}
        for i, p in enumerate(projects):
            if p["id"] == item.id:
                projects[i] = entry
                break
        else:
            projects.append(entry)
        self._write(header, projects)
        return changed

    def delete(self, item_id: str) -> list[Path]:
        header, projects = self._load()
        self._write(header, [p for p in projects if p["id"] != item_id])
        return [self.path]

    def files(self, item_id: str) -> list[Path]:
        # The whole list is one file: if it was never recorded, undoing one edit would delete
        # every project.
        out = [self.path] if (self.repo / self.path).is_file() else []
        for p in self._load()[1]:
            if p["id"] == item_id:
                out += self._local(p.get("image"))
        return out


class NewsStore(Store):
    """Edits existing posts. New posts are created by the /news drafting flow."""
    key, label = "news", "News post"
    title_key = "title"
    fields = [
        Field("title", "Title", required=True),
        Field("category", "Category", "choice", choices=NEWS_CATEGORIES),
        Field("tags", "Tags", "list", hint="Separate with commas."),
        Field("image", "Cover image", "photo"),
        Field("gallery", "Gallery photos", "gallery"),
        Field("body", "Text", "longtext"),
    ]
    order = ["title", "date", "categories", "tags", "image", "gallery_dir"]
    blog = Path("assets/img/blog")

    # ---- photo gallery: the images in the post's own folder, except the cover ("hero")
    def gallery_dir(self, data: dict, item_id: str) -> Path:
        """The post's gallery folder (relative). Only a folder of its own, never the shared blog folder."""
        d = str(data.get("gallery_dir") or "").strip("/")
        if d:
            root, full = (self.repo / self.blog).resolve(), (self.repo / d).resolve()
            if root in full.parents:
                return full.relative_to(self.repo.resolve())
        return self.blog / item_id

    def gallery_files(self, rel: Path) -> list[str]:
        d = self.repo / rel
        if not d.is_dir():
            return []
        return sorted(p.name for p in d.iterdir()  # same order as the website (sorted by path)
                      if p.is_file() and p.suffix.lower() in IMAGE_EXT and p.stem.lower() != "hero")

    def _save_gallery(self, gallery: list[dict], data: dict, item_id: str) -> list[Path]:
        """Apply the gallery edits: remove marked photos, add new ones at the end."""
        rel = self.gallery_dir(data, item_id)
        keep = {g["file"] for g in gallery if "file" in g and not g.get("remove")}
        changed = []
        for name in self.gallery_files(rel):
            if name not in keep:
                (self.repo / rel / name).unlink()
                changed.append(rel / name)
        new = [g for g in gallery if "upload" in g and not g.get("remove")]
        stamp = self._stamp()
        for n, g in enumerate(new, 1):
            # "photo_…" sorts after the older photo1…photo9 / photo01… names, so new ones come last.
            written = save_image(g["upload"], self.repo / rel / f"photo_{stamp}_{n:02d}")
            changed.append(written.relative_to(self.repo))
        data["gallery_dir"] = f"/{rel.as_posix()}/" if self.gallery_files(rel) else None
        return changed

    def items(self) -> list[Item]:
        posts = sorted((self.repo / "_posts").glob("*.md"), reverse=True)
        return [self._item(p) for p in posts]

    def _item(self, p: Path) -> Item:
        data, body = read_front_matter(p)
        cats = data.pop("categories", None) or []
        data["category"] = (cats[0] if isinstance(cats, list) and cats else cats) or None
        data["body"] = body
        data["gallery"] = [{"file": n} for n in self.gallery_files(self.gallery_dir(data, p.stem))]
        return Item(p.stem, data)

    def title(self, item: Item) -> str:
        return f"{item.id[:10]} · {item.data.get('title') or item.id[11:]}"

    def get(self, item_id: str) -> Item:
        return self._item(self.repo / "_posts" / f"{item_id}.md")

    def save(self, item: Item) -> list[Path]:
        if item.id is None:
            raise ValueError("Create news posts with /news.")
        changed = []
        data = dict(item.data)
        body = data.pop("body", "") or ""
        gallery = data.pop("gallery", None)
        cat = data.pop("category", None)
        data["categories"] = [cat] if cat else None
        for key, src in item.photos.items():
            written = save_image(src, self.repo / "assets/img/blog" / item.id / "hero")
            data[key] = "/" + str(written.relative_to(self.repo))
            changed.append(written.relative_to(self.repo))
        item.photos.clear()
        if gallery is not None:
            changed += self._save_gallery(gallery, data, item.id)
        data = {k: v for k, v in _ordered(data, self.order).items() if v not in (None, "", [])}
        path = Path("_posts") / f"{item.id}.md"
        write_front_matter(self.repo / path, data, body)
        return [path, *changed]

    def delete(self, item_id: str) -> list[Path]:
        path = Path("_posts") / f"{item_id}.md"
        (self.repo / path).unlink()
        changed = [path]
        # Only this post's own image folder; shared images (e.g. agentic-ai.png) stay.
        img_dir = Path("assets/img/blog") / item_id
        if (self.repo / img_dir).is_dir():
            changed += [f.relative_to(self.repo) for f in (self.repo / img_dir).rglob("*") if f.is_file()]
            shutil.rmtree(self.repo / img_dir)
        return changed

    def files(self, item_id: str) -> list[Path]:
        path = Path("_posts") / f"{item_id}.md"
        if not (self.repo / path).is_file():
            return []
        data, _ = read_front_matter(self.repo / path)
        out = [path, *self._local(data.get("image"))]
        for d in {self.blog / item_id, self.gallery_dir(data, item_id)}:  # cover and gallery photos
            if (self.repo / d).is_dir():
                out += [f.relative_to(self.repo) for f in sorted((self.repo / d).iterdir()) if f.is_file()]
        return list(dict.fromkeys(out))


def stores(repo: Path) -> dict[str, Store]:
    return {s.key: s for s in (MemberStore(repo), AdvisorStore(repo), ProjectStore(repo), NewsStore(repo))}


def has_html(text: str) -> bool:
    return bool(re.search(r"<(div|img|script|section|span|iframe|table)\b", text or "", re.I))


# --------------------------------------------------------------------------- helpers

def _int(v) -> int:
    try:
        return int(v)
    except (TypeError, ValueError):
        return 999


def _ordered(data: dict, order: list[str]) -> dict:
    return {**{k: data[k] for k in order if k in data}, **{k: v for k, v in data.items() if k not in order}}


def _leading_comments(text: str) -> str:
    lines = []
    for line in text.splitlines(keepends=True):
        if line.startswith("#") or not line.strip():
            lines.append(line)
        else:
            break
    header = "".join(lines).rstrip("\n")
    return header + "\n\n" if header else ""
