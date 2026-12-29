"""The three kinds of news post on the site, and how the AI drafts each one.

The model only fills in a small JSON object (lead, sections, ...). The Markdown body is
laid out here in code, so every post of a kind has the same structure whatever the model
does. Boxes use kramdown class markers ({: .lead}) instead of HTML, so the posts stay
editable with "AI:" in the bot afterwards.
"""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from typing import Callable

BASE = """You write posts for the website of CITA (Centre for Innovation and Technology Adoption) at UNITAR International University, Malaysia.
Professional, warm, clear British English. Plain text in every field: no Markdown headings, no HTML, no title in the text.
title: short and specific, max 12 words. tags: 2-5 lowercase keywords.
"""

FACTS_ONLY = "Use ONLY facts found in the notes. Never invent names, numbers, dates, quotes, partners or outcomes."


def _obj(props: dict, required: list[str]) -> dict:
    return {"type": "object", "properties": props, "required": required}


_STR = {"type": "string"}
_TAGS = {"type": "array", "items": _STR}
_SECTIONS = {"type": "array", "items": _obj({"heading": _STR, "text": _STR}, ["heading", "text"])}


@dataclass
class Kind:
    key: str            # also the Jekyll category
    label: str          # button text
    ask: str            # what to send the bot
    prompt: str
    schema: dict
    render: Callable[[dict, str], str]
    max_photos: int
    examples: list[str] = field(default_factory=list)


def _p(text) -> str:
    return re.sub(r"\n{3,}", "\n\n", str(text or "").strip())


def _sections(items, numbered: bool, level: str) -> list[str]:
    out = []
    for i, s in enumerate(x for x in (items or []) if isinstance(x, dict) and _p(x.get("text"))):
        head = _p(s.get("heading")) or f"Point {i + 1}"
        out.append(f"{level} {f'{i + 1}. ' if numbered else ''}{head}\n\n{_p(s.get('text'))}")
    return out


def _lead(data: dict) -> list[str]:
    lead = _p(data.get("lead"))
    # The first paragraph is the excerpt on the news cards, so it is always the lead.
    return [f"{lead}\n{{: .lead}}"] if lead else []


def _sources(notes: str) -> list[str]:
    urls = list(dict.fromkeys(re.findall(r"https?://[^\s<>()\"']+[^\s<>()\"'.,;:!?]", notes)))
    return ["### Sources\n\n" + "\n".join(f"- <{u}>" for u in urls)] if urls else []


def render_cita(data: dict, notes: str) -> str:
    parts = _lead(data) + _sections(data.get("sections"), False, "###")
    highlights = [_p(h) for h in data.get("highlights") or [] if _p(h)]
    if highlights:
        parts.append("### Highlights\n\n" + "\n".join(f"- {h}" for h in highlights))
    return "\n\n".join(parts)


def render_news(data: dict, notes: str) -> str:
    parts = _lead(data)
    points = _sections(data.get("points"), True, "####")
    if points:
        parts.append("### What is changing\n\n" + "\n\n".join(points))
    view = _p(data.get("cita_view"))
    if view:
        parts.append("### The CITA perspective\n\n> " + view.replace("\n", "\n> ") + "\n{: .callout}")
    return "\n\n".join(parts + _sources(notes))


def render_tutorial(data: dict, notes: str) -> str:
    parts = _lead(data)
    if _p(data.get("why")):
        parts.append("### Why it matters\n\n" + _p(data["why"]))
    steps = _sections(data.get("steps"), True, "####")
    if steps:
        parts.append(f"### {_p(data.get('steps_heading')) or 'Step by step'}\n\n" + "\n\n".join(steps))
    if _p(data.get("takeaway")):
        parts.append("> **Try it:** " + _p(data["takeaway"]).replace("\n", " ") + "\n{: .takeaway}")
    return "\n\n".join(parts + _sources(notes))


KINDS: dict[str, Kind] = {k.key: k for k in [
    Kind(
        key="cita", label="📣 CITA news (event, visit, award…)",
        ask=("Send your notes: who, what, when, where and the outcome. Add photos too: the first is the "
             "cover and the rest become the photo gallery."),
        prompt=BASE + FACTS_ONLY + """
This is news about CITA itself: an event, visit, partnership, talk, award or project milestone. 150-350 words in total.
lead: 2-3 sentences that summarise the news (shown as the preview text).
sections: 1-3 short sections, each with a heading and a paragraph.
highlights: 0-5 short bullet points of concrete outcomes from the notes; empty if none.""",
        schema=_obj({"title": _STR, "tags": _TAGS, "lead": _STR, "sections": _SECTIONS,
                     "highlights": {"type": "array", "items": _STR}}, ["title", "tags", "lead", "sections"]),
        render=render_cita, max_photos=12,
    ),
    Kind(
        key="news", label="🌐 General news (tech trends)",
        ask=("Send what the news is about: paste the key points or text of your sources, plus links. Then say "
             "what CITA thinks or is doing about it (this becomes \"The CITA perspective\"). One cover image is optional."),
        prompt=BASE + """
This is a commentary on technology news or a trend, for a general audience. 200-400 words in total.
Base it on the notes. You may explain background concepts in general terms, but never invent specific facts:
no statistics, product names or versions, company announcements, dates or quotes unless they are in the notes.
lead: 2-3 sentences on what is happening and why it matters (shown as the preview text).
points: 2-4 key developments, each with a short heading and a paragraph.
cita_view: CITA's perspective, using ONLY what the notes say about CITA; an empty string if the notes say nothing about CITA.""",
        schema=_obj({"title": _STR, "tags": _TAGS, "lead": _STR, "points": _SECTIONS, "cita_view": _STR},
                    ["title", "tags", "lead", "points", "cita_view"]),
        render=render_news, max_photos=1,
    ),
    Kind(
        key="tutorial", label="🎓 Tutorial (how-to, principles)",
        ask=("Send the topic, who it is for, and the points or steps you want covered (as many as you like). "
             "One cover image is optional."),
        prompt=BASE + """
This is a practical tutorial that teaches one skill or idea. 300-600 words in total.
Follow the points in the notes and their order. You may use well-established general knowledge to explain them,
but never invent statistics, studies, quotes or tool features. Code, if any, goes in Markdown code fences inside the step text.
lead: 2-3 sentences on what the reader will learn (shown as the preview text).
why: one short paragraph on why it matters.
steps_heading: a heading for the list, e.g. "Five core principles" or "Step by step".
steps: 3-7 steps or principles, each with a short heading and a paragraph.
takeaway: one sentence the reader can act on today.""",
        schema=_obj({"title": _STR, "tags": _TAGS, "lead": _STR, "why": _STR, "steps_heading": _STR,
                     "steps": _SECTIONS, "takeaway": _STR},
                    ["title", "tags", "lead", "why", "steps_heading", "steps", "takeaway"]),
        render=render_tutorial, max_photos=1,
    ),
]}
