"""CITA website Telegram bot.

Manage the whole site from Telegram: team members, research fellows, patrons and
advisors, projects and news posts. Every change shows a preview card, and is only
written, committed and deployed after you tap Save / Publish / Delete.

Everything is buttons: a main menu (/start), and on long texts (bios, descriptions, posts)
one-tap AI edits (Polish, Shorter, …) that are shown as a suggestion to accept or not.
The LLM (Ollama, local) only drafts text. It never touches files, git or the shell.
"""

from __future__ import annotations

import asyncio
import io
import json
import logging
import os
import re
import secrets
import shlex
import shutil
import tempfile
from datetime import datetime
from functools import wraps
from pathlib import Path
from zoneinfo import ZoneInfo

import httpx
from PIL import Image
from telegram import BotCommand, InlineKeyboardButton as Btn, InlineKeyboardMarkup, InputFile, InputMediaPhoto, Update
from telegram.error import TelegramError
from telegram.ext import (
    Application,
    CallbackQueryHandler,
    CommandHandler,
    ContextTypes,
    MessageHandler,
    filters,
)

from content import Field, Item, Store, has_html, stores
from news_kinds import KINDS, Kind
from portrait import normalise_portrait, upload_background
from site_writer import Draft, write_post
from users import Users, parse_ids
from errors import diagnose, explain
from publish import fingerprint, live_version, new_release_id, page_for, page_status

logging.basicConfig(format="%(asctime)s %(levelname)s %(name)s: %(message)s", level=logging.INFO)
logging.getLogger("httpx").setLevel(logging.WARNING)
log = logging.getLogger("cita-bot")

TOKEN = os.environ["TELEGRAM_BOT_TOKEN"]
# The admin (ADMIN_IDS, or the first ALLOWED_USER_IDS entry) can add and remove users in
# Telegram; everyone else only manages website content.
USERS = Users(
    Path(os.environ.get("USERS_FILE") or Path.home() / "cita-bot-users.json"),
    parse_ids(os.environ.get("ALLOWED_USER_IDS")),
    parse_ids(os.environ.get("ADMIN_IDS")),
)
REPO = Path(os.environ.get("REPO_DIR", "/home/cita/citawebsite"))
OLLAMA_URL = os.environ.get("OLLAMA_URL", "http://127.0.0.1:11434")
MODEL = os.environ.get("OLLAMA_MODEL", "qwen3:1.7b")
SITE_URL = os.environ.get("SITE_URL", "https://cita.unitar.my").rstrip("/")
WEB_URL = os.environ.get("WEB_URL", "http://web").rstrip("/")  # the nginx container, inside compose
STATE_FILE = Path(os.environ.get("STATE_FILE") or Path.home() / "cita-bot-state.json")
WATCH_EVERY, WATCH_QUIET = 20, 60  # seconds: look for copied files / wait until copying has stopped
GIT_PUSH = os.environ.get("GIT_PUSH", "false").lower() == "true"
GIT_AUTHOR = os.environ.get("GIT_AUTHOR", "")

TZ = ZoneInfo(os.environ.get("TIMEZONE", "Asia/Kuala_Lumpur"))
MAX_PHOTOS = 12
MAX_GALLERY = 40  # photos in one post's gallery (editing an existing post)
PAGE_SIZE = 8

STORES: dict[str, Store] = stores(REPO)
TYPE_ORDER = ["member", "advisor", "project", "news"]

# Server size (4 vCPU / 16 GB): the AI uses LLM_THREADS cores and the website build the rest,
# so both can run at once. On a small server (2 vCPU) set ONE_JOB_AT_A_TIME=true and
# LLM_THREADS=2 to run AI, photo processing and builds one after another.
LLM_THREADS = int(os.environ.get("LLM_THREADS") or 3)
LLM_CONTEXT = int(os.environ.get("LLM_CONTEXT") or 8192)  # tokens: long posts + their rewrite fit
ONE_JOB = os.environ.get("ONE_JOB_AT_A_TIME", "false").lower() == "true"
llm_lock = asyncio.Lock()  # one AI answer at a time (Ollama runs one at a time anyway)
photo_lock = llm_lock if ONE_JOB else asyncio.Lock()
build_lock = llm_lock if ONE_JOB else asyncio.Lock()
deploy = {"running": False, "pending": False, "waiting": {}, "tried": None}

TEXT_PROMPT = """You edit short texts for the website of CITA (Centre for Innovation and Technology Adoption) at UNITAR International University, Malaysia.
Follow the instruction. Use ONLY facts present in the current text or the instruction; never invent names, titles, numbers, dates or achievements.
Professional, concise British English, written in the third person for bios. Plain text paragraphs, no headings, no Markdown, no preamble.
Reply with the new text only."""
# Post bodies are Markdown: keep their structure.
POST_PROMPT = TEXT_PROMPT.replace("Plain text paragraphs, no headings, no Markdown, no preamble.",
                                  "Keep the Markdown structure: ## headings, lists, links and marker lines such as "
                                  "{: .lead}. No preamble.")

# One-tap AI edits for long texts (bio, description, post text): code -> (button, instruction).
AI_PRESETS = {
    "polish": ("✨ Polish", "Polish the text: fix grammar, spelling and flow. Keep every fact and about the same length."),
    "short": ("✂️ Shorter", "Make it about half as long. Keep the most important facts."),
    "long": ("➕ Longer", "Make it somewhat longer by explaining the facts already there more fully. Add no new facts."),
    "formal": ("🎩 More formal", "Make the tone more formal and professional."),
}
# The same idea for a news draft under review: code -> (button, feedback for the AI).
DRAFT_PRESETS = {
    "short": ("✂️ Shorter", "Make the whole post noticeably shorter."),
    "lively": ("✨ More engaging", "Make it more engaging and lively to read, without adding any facts."),
    "formal": ("🎩 More formal", "Make the tone more formal and professional."),
}

HELP = (
    "CITA website bot – everything works with the buttons below.\n\n"
    "✍️ News post: pick the kind, send your notes and photos (the first photo is the cover, "
    "the rest become the gallery), tap \"Write the draft\", then fine-tune it with the buttons "
    "(Shorter, More engaging, Title, …) or just type what to change.\n\n"
    "➕ Add / ✏️ Edit: tap a field, then type the new value. On long texts (bio, description, "
    "post text) the AI can help: ✨ Polish, ✂️ Shorter, ➕ Longer, 🎩 More formal, write it from "
    "your notes, or follow your own instruction. You always see the suggestion first and choose "
    "\"Use this\" or \"Keep old\".\n\n"
    "🖼 Photos of a published post: ✏️ Edit → News post → Gallery photos. You see numbered "
    "previews; tap 🗑 + number to remove one, or ➕ Add photos, then ✅ Done and 💾 Save.\n\n"
    "Every change goes live by itself: you get a ✅ message with the link (the website stays "
    "online while it updates). ↩ Undo reverses the last change.\n\n"
    "Shortcuts: /start (menu), /news [title], /add, /edit, /remove, /list, /status, /undo, "
    "/deploy (publish again), /cancel."
)

ADMIN_HELP = (
    "\n\nAdmin (only you see this):\n"
    "/users – who can use the bot (tap to remove)\n"
    "/adduser <id> [name] – give someone access\n"
    "/removeuser <id> – take access away\n"
    "When someone new messages the bot, you get an \"Allow\" button. Added users can manage "
    "website content, but not users."
)


# --------------------------------------------------------------------------- plumbing

def git_author(value: str) -> tuple[str, str]:
    """GIT_AUTHOR 'Name <email>' -> (name, email). A bare name or bare email works too."""
    value = (value or "").strip().strip('"\'').strip()
    m = re.fullmatch(r"(.*?)\s*<\s*([^<>\s]+)\s*>", value)
    if m:
        return m[1] or "CITA Bot", m[2]
    if re.fullmatch(r"[^@\s<>]+@[^@\s<>]+", value):
        return "CITA Bot", value
    return value or "CITA Bot", "cita-bot@cita.unitar.my"


def restricted(handler):
    @wraps(handler)
    async def wrapper(update: Update, context: ContextTypes.DEFAULT_TYPE):
        user = update.effective_user
        if not user or not USERS.is_allowed(user.id):
            log.warning("Rejected user %s (%s)", user and user.id, user and user.username)
            if update.callback_query:
                await update.callback_query.answer("Not authorised.")
            elif update.effective_message and user:
                asked = await request_access(context, user)
                await update.effective_message.reply_text(
                    f"Not authorised. Your Telegram ID is {user.id}."
                    + (" The admin has been asked to give you access." if asked else ""))
            return
        return await handler(update, context)
    return wrapper


def admin_only(handler):
    @wraps(handler)
    async def wrapper(update: Update, context: ContextTypes.DEFAULT_TYPE):
        user = update.effective_user
        if not user or not USERS.is_admin(user.id):
            log.warning("Non-admin %s tried %s", user and user.id, handler.__name__)
            if update.callback_query:
                await update.callback_query.answer("Only the admin can manage users.")
            elif update.effective_message:
                await update.effective_message.reply_text("Only the admin can manage users.")
            return
        return await handler(update, context)
    return wrapper


def start_session(context, **kw) -> dict:
    end_session(context)
    s = {"nonce": secrets.token_hex(3), "tmp": tempfile.mkdtemp(prefix="cita-bot-"), **kw}
    context.user_data["s"] = s
    return s


def end_session(context) -> None:
    s = context.user_data.pop("s", None)
    if s:
        s["closed"] = True  # an AI answer arriving later for this session is dropped
        shutil.rmtree(s["tmp"], ignore_errors=True)


def cb(s: dict, action: str, arg="") -> str:
    """Callback data carries the session nonce, so buttons on old cards can't act on new state."""
    return f"{s['nonce']}|{action}|{arg}"[:64]


def keyboard(rows) -> InlineKeyboardMarkup:
    return InlineKeyboardMarkup([[b for b in r if b] for r in rows if any(r)])


async def strip_buttons(message) -> None:
    """Take the buttons off an older message, so only the newest ones can be tapped."""
    if message:
        try:
            await message.edit_reply_markup(None)
        except TelegramError:
            pass  # already gone, unchanged, or too old to edit


def menu_keyboard(uid: int) -> InlineKeyboardMarkup:
    rows = [[Btn("✍️ Write a news post", callback_data="g|m|news")],
            [Btn("➕ Add", callback_data="g|m|add"), Btn("✏️ Edit", callback_data="g|m|edit"),
             Btn("🗑 Remove", callback_data="g|m|remove")],
            [Btn("📋 What's on the site", callback_data="g|m|list"), Btn("📊 Status", callback_data="g|m|status")],
            [Btn("↩ Undo last change", callback_data="g|undo|"), Btn("❓ Help", callback_data="g|m|help")]]
    if USERS.is_admin(uid):
        rows.append([Btn("👥 Users", callback_data="g|m|users")])
    return keyboard(rows)


def help_text(uid: int) -> str:
    return HELP + (ADMIN_HELP if USERS.is_admin(uid) else "")


async def run(cmd: str, timeout: int = 1800) -> tuple[int, str]:
    try:
        proc = await asyncio.create_subprocess_exec(
            *shlex.split(cmd), cwd=REPO,
            stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.STDOUT,
        )
    except OSError as e:  # program missing, or not allowed to run it
        return 127, f"{type(e).__name__}: {e}"
    try:
        out, _ = await asyncio.wait_for(proc.communicate(), timeout)
    except asyncio.TimeoutError:
        proc.kill()
        return -1, f"timed out after {timeout}s"
    return proc.returncode, out.decode(errors="replace")


def tail(text: str, lines: int = 15) -> str:
    return "\n".join(text.strip().splitlines()[-lines:])[-3000:]


async def download(msg, s: dict) -> Path:
    tg_file = await (msg.photo[-1].get_file() if msg.photo else msg.document.get_file())
    path = Path(s["tmp"]) / f"upload-{secrets.token_hex(4)}"
    await tg_file.download_to_drive(path)
    return path


# --------------------------------------------------------------------------- git + deploy

async def commit(paths: list[Path], message: str) -> tuple[bool, str]:
    """Commit exactly these paths (including deletions). Returns (ok, message)."""
    quoted = " ".join(shlex.quote(str(p)) for p in paths)
    code, out = await run(f"git status --porcelain -uall -- {quoted}", timeout=60)
    if code != 0:
        return False, tail(out)
    changed = [line[3:].strip('"') for line in out.splitlines() if line.strip()]
    if not changed:
        return True, "No changes to commit."
    quoted = " ".join(shlex.quote(p) for p in changed)
    name, email = git_author(GIT_AUTHOR)
    git = f"git -c user.name={shlex.quote(name)} -c user.email={shlex.quote(email)}"
    code, out = await run(f"git add -A -- {quoted}", timeout=60)
    if code == 0:
        code, out = await run(f"{git} commit -m {shlex.quote(message)} -- {quoted}", timeout=60)
    if code != 0:
        return False, tail(out)
    if GIT_PUSH:
        code, out = await run("git push", timeout=120)
        if code != 0:
            return True, "Committed on the server.\n" + explain("Could not send it to GitHub", out)
    return True, "Committed."


async def record_first(store, item_id: str) -> str | None:
    """Commit an existing item's files as they are now if git doesn't know them yet (files
    copied to the server by hand). Otherwise the bot's commit would *add* them, and undoing
    it would delete them. Returns None if fine, or why it failed."""
    try:
        files = store.files(item_id)
    except Exception as e:
        return f"{type(e).__name__}: {e}"
    if not files:
        return None
    quoted = " ".join(shlex.quote(str(p)) for p in files)
    code, out = await run(f"git ls-files --others --exclude-standard -- {quoted}", timeout=60)
    if code != 0:
        return tail(out)
    new = [line for line in out.splitlines() if line.strip()]
    if not new:
        return None
    quoted = " ".join(shlex.quote(p) for p in new)
    code, out = await run(f"git add -- {quoted}", timeout=60)
    if code == 0:
        code, out = await run("git -c user.name=CITA-Bot -c user.email=cita-bot@cita.unitar.my commit -m "
                              + shlex.quote(f"Record {store.label.lower()} {item_id} as it was (copied to the server)")
                              + f" -- {quoted}", timeout=60)
    return None if code == 0 else tail(out)


def load_state() -> dict:
    try:
        return json.loads(STATE_FILE.read_text())
    except (OSError, ValueError):
        return {}


def save_state(**kw) -> None:
    try:
        STATE_FILE.write_text(json.dumps({**load_state(), **kw}))
    except OSError as e:
        log.warning("Could not save %s: %s", STATE_FILE, e)


def _took(seconds: float) -> str:
    m, s = divmod(int(seconds), 60)
    return f"{m} min {s} s" if m else f"{s} s"


async def build_and_release(release: str) -> tuple[int, str]:
    """Build the site (the live one keeps serving), then switch to it in one atomic step."""
    code, out = await run("docker compose build site", timeout=1800)
    if code != 0:
        return code, out
    return await run(f"docker compose run --rm -e RELEASE_ID={release} site", timeout=300)


async def wait_live(release: str, tries: int = 15) -> tuple[bool, str]:
    """Ask the website itself which version it serves; True once it is the new one."""
    seen = "nothing"
    for _ in range(tries):
        try:
            seen = await live_version(WEB_URL) or "no version"
            if seen == release:
                return True, seen
        except Exception as e:
            seen = f"{type(e).__name__}: {e}"
        await asyncio.sleep(2)
    return False, seen


async def request_rebuild(bot, chat_id: int, page: str | None = None, gone: bool = False,
                          what: str = "your change") -> None:
    """Publish the website and tell everyone waiting when their change is really live.

    Changes saved while a build runs are batched into one more build. The old version stays
    online the whole time; "live" is only reported after the website itself confirms it."""
    deploy["waiting"].setdefault(chat_id, []).append({"page": page, "gone": gone, "what": what})
    if deploy["running"]:
        deploy["pending"] = True
        await bot.send_message(chat_id, "🔧 The website is being updated right now – your change will go "
                                        "live in the next update, straight after it. You'll get a message.")
        return
    deploy["running"] = True
    waiting: dict = {}
    try:
        while True:
            deploy["pending"] = False
            waiting, deploy["waiting"] = deploy["waiting"], {}
            release, started = new_release_id(), datetime.now().timestamp()
            files = await asyncio.to_thread(fingerprint, REPO)  # what this build contains
            deploy["tried"] = files
            status = {}
            for c in waiting:
                status[c] = await bot.send_message(
                    c, "🔧 Publishing to the website… (usually 1–3 minutes)\n"
                       "The website stays online meanwhile. I'll message you when it's live.")
            if build_lock.locked():
                for m in status.values():
                    await m.edit_text(m.text + "\n⏳ Waiting for the AI to finish first.")
            async with build_lock:
                code, out = await build_and_release(release)
            live, seen = (await wait_live(release)) if code == 0 else (False, "")
            took = _took(datetime.now().timestamp() - started)
            for m in status.values():
                try:
                    await m.delete()
                except Exception:
                    pass
            if code == 0 and live:
                save_state(built=files, release=release, at=datetime.now(TZ).isoformat(timespec="minutes"))
            for c, items in waiting.items():
                if code != 0:
                    await bot.send_message(
                        c, explain("Saved, but the website could not be updated", out if out.strip() else f"exit {code}",
                                   default_fix="Tap Undo to roll back the last change, or ask the admin to check the "
                                               "server.")
                        + "\n\nThe website still shows the previous version.",
                        reply_markup=keyboard([[Btn("↩ Undo last change", callback_data="g|undo|")]]))
                elif not live:
                    await bot.send_message(c, explain(
                        "Saved and built, but the website is not showing the new version yet", seen,
                        default_fix="Ask the admin to check the website container: sudo docker compose up -d web"))
                else:
                    await bot.send_message(c, await live_report(items, took), disable_web_page_preview=True)
            if not deploy["pending"]:
                break
    except Exception as e:  # never leave people waiting with no answer
        log.exception("Publishing crashed")
        for c in set(waiting) | set(deploy["waiting"]):
            try:
                await bot.send_message(c, explain("Publishing stopped unexpectedly", e)
                                       + "\n\nThe website still shows the previous version.")
            except Exception:
                pass
        deploy["waiting"].clear()
    finally:
        deploy["running"] = False


async def live_report(items: list[dict], took: str) -> str:
    """'✅ Live' message, with a link to each changed page after checking it really loads."""
    lines = [f"✅ Live on the website now (took {took})."]
    for it in items:
        page = it["page"]
        if not page:
            lines.append(f"• {it['what']}: {SITE_URL}/")
            continue
        try:
            code = await page_status(WEB_URL, page)
        except Exception as e:
            code = f"{type(e).__name__}"
        if it["gone"]:
            lines.append(f"• {it['what']}: removed ✓" if code == 404 else
                         f"• {it['what']}: ⚠️ its page still answers ({code}) – reload in a minute.")
        elif code == 200:
            lines.append(f"• {it['what']}: {SITE_URL}{page}")
        else:
            lines.append(f"• {it['what']}: ⚠️ {SITE_URL}{page} answered {code}. Check it, or send /status.")
    lines.append("\nIf you still see the old version, reload the page.")
    return "\n".join(lines)


async def commit_and_deploy(msg, context, paths: list[Path], message: str, gone: bool = False) -> None:
    ok, info = await commit(paths, message)
    if ok:
        await msg.reply_text(f"💾 Saved: {message}.\nI'll message you when it is live. Meanwhile:",
                             reply_markup=menu_keyboard(msg.chat_id))
        if info.startswith("Committed on the server"):  # push to GitHub failed
            await msg.reply_text(info)
    else:
        await msg.reply_text("⚠️ The files were written, but the change could not be recorded in git "
                             "(so /undo can't reverse it).\n" + explain("Could not record the change", info))
    asyncio.create_task(request_rebuild(context.bot, msg.chat_id, page_for(paths), gone, message))


async def watch_files(app: Application) -> None:
    """Publish automatically when site files change on the server (e.g. copied in by hand).

    Waits until nothing has changed for WATCH_QUIET seconds, so a half-finished copy is never
    published, and never retries a version that already failed (the admin was told)."""
    bot = app.bot
    tools_seen = await asyncio.to_thread(fingerprint, REPO / "tools", set())
    last, since = None, 0.0
    while True:
        await asyncio.sleep(WATCH_EVERY)
        try:
            now = datetime.now().timestamp()
            files = await asyncio.to_thread(fingerprint, REPO)
            if deploy["running"] or files in (load_state().get("built"), deploy["tried"]):
                last = None
            elif files != last:
                last, since = files, now  # still changing: wait for it to settle
            elif now - since >= WATCH_QUIET:
                last = None
                log.info("Site files changed on the server: publishing")
                admins = sorted(USERS.admins)
                for admin in admins[1:]:  # one build, everyone told
                    deploy["waiting"].setdefault(admin, []).append(
                        {"page": None, "gone": False, "what": "Files changed on the server"})
                await request_rebuild(bot, admins[0], what="Files changed on the server")
            tools = await asyncio.to_thread(fingerprint, REPO / "tools", set())
            if tools != tools_seen:
                tools_seen = tools
                for admin in USERS.admins:
                    await bot.send_message(admin, "ℹ️ The bot's own files changed on the server. To use the new "
                                                  "version: sudo docker compose up -d --build bot")
        except Exception:
            log.exception("File watcher")


# --------------------------------------------------------------------------- LLM

async def ollama_chat(messages: list[dict], schema: dict | None = None) -> str:
    payload = {
        "model": MODEL,
        "messages": messages,
        "think": False,
        "stream": False,
        "keep_alive": "10m",
        "options": {"num_ctx": LLM_CONTEXT, "num_thread": LLM_THREADS, "temperature": 0.6},
    }
    if schema:
        payload["format"] = schema
    async with httpx.AsyncClient(timeout=httpx.Timeout(600, connect=10)) as client:
        r = await client.post(f"{OLLAMA_URL}/api/chat", json=payload)
        r.raise_for_status()
    return re.sub(r"<think>.*?</think>", "", r.json()["message"]["content"], flags=re.S).strip()


async def ollama_draft(kind: Kind, notes: str, title_hint: str | None,
                       previous: Draft | None, feedback: str | None) -> Draft:
    user = f"Notes:\n{notes}"
    if title_hint:
        user += f"\n\nUse this title: {title_hint}"
    if previous and feedback:
        user += (f"\n\nPrevious draft (JSON):\n{json.dumps(previous.data, ensure_ascii=False)}"
                 f"\n\nRewrite the draft applying this feedback: {feedback}")
    content = await ollama_chat(
        [{"role": "system", "content": kind.prompt}, {"role": "user", "content": user}], kind.schema)
    data = json.loads(content)
    title = title_hint or str(data.get("title", "")).strip() or "CITA News"
    tags = data.get("tags") if isinstance(data.get("tags"), list) else []
    return Draft(title=title, body=kind.render(data, notes).strip(), tags=[str(t) for t in tags],
                 kind=kind.key, data=data)


async def ollama_rewrite(label: str, subject: str, current: str, instruction: str, markdown: bool = False) -> str:
    user = f"Field: {label} for {subject}\n\nCurrent text:\n{current or '(empty)'}\n\nInstruction: {instruction}"
    system = POST_PROMPT if markdown else TEXT_PROMPT
    text = await ollama_chat([{"role": "system", "content": system}, {"role": "user", "content": user}])
    return text.strip().strip('"')


async def with_llm(msg, coro):
    if llm_lock.locked():
        await msg.reply_text("⏳ The AI is busy with another request – this will start when it finishes.")
    async with llm_lock:
        status = await msg.reply_text(f"✍️ The AI ({MODEL}) is writing… this can take a minute.")
        try:
            return await coro
        except Exception as e:
            log.exception("LLM call failed")
            await msg.reply_text(explain("The AI could not write the text", e, MODEL,
                                         default_fix="Try again, or type the text yourself."))
            return None
        finally:
            await status.delete()


# --------------------------------------------------------------------------- pickers

def type_buttons(s: dict, purpose: str) -> InlineKeyboardMarkup:
    types = [k for k in TYPE_ORDER if not (purpose == "add" and k == "news")]
    rows = [[Btn(STORES[k].label, callback_data=cb(s, "type", k))] for k in types]
    if purpose == "add":
        rows.append([Btn("News post (AI draft)", callback_data=cb(s, "type", "news"))])
    return keyboard(rows)


async def ask_type(msg, context, purpose: str) -> None:
    s = start_session(context, purpose=purpose)
    verb = {"add": "add", "edit": "edit", "remove": "remove", "list": "list"}[purpose]
    await msg.reply_text(f"What do you want to {verb}?", reply_markup=type_buttons(s, purpose))


async def show_items(msg, s: dict, page: int = 0, edit_message=None) -> None:
    store = STORES[s["type"]]
    items = store.items()
    s["ids"] = [i.id for i in items]
    if not items:
        await msg.reply_text(f"There are no {store.label.lower()}s yet.")
        return
    start = page * PAGE_SIZE
    rows = [[Btn(store.title(it)[:60], callback_data=cb(s, "item", start + n))]
            for n, it in enumerate(items[start:start + PAGE_SIZE])]
    nav = []
    if page > 0:
        nav.append(Btn("◀ Prev", callback_data=cb(s, "page", page - 1)))
    if start + PAGE_SIZE < len(items):
        nav.append(Btn("Next ▶", callback_data=cb(s, "page", page + 1)))
    rows.append(nav)
    action = "edit" if s["purpose"] == "edit" else "remove"
    text = f"Choose the {store.label.lower()} to {action} ({len(items)} total):"
    if edit_message:
        await edit_message.edit_text(text, reply_markup=keyboard(rows))
    else:
        await msg.reply_text(text, reply_markup=keyboard(rows))


def list_text(store: Store) -> str:
    items = store.items()
    if not items:
        return f"No {store.label.lower()}s yet."
    lines = [f"{store.label}s ({len(items)}):"]
    for it in items:
        extra = ""
        if store.key == "member":
            extra = f" – {it.data.get('position', '')}"
        elif store.key == "advisor":
            extra = f" – {it.data.get('group', '')}, {it.data.get('position', '')}"
        elif store.key == "project":
            extra = f" – {it.data.get('status', '')}"
        lines.append(f"• {store.title(it)}{extra}")
    return "\n".join(lines)[:4000]


# --------------------------------------------------------------------------- editor card

def card_text(store: Store, item: Item, is_new: bool) -> str:
    head = f"{'➕ New' if is_new else '✏️ Editing'} {store.label.lower()}: {store.title(item) if not is_new or item.data.get(store.title_key) else ''}"
    lines = [head.rstrip(": "), ""]
    for f in store.fields:
        if f.key == "body":
            body = item.data.get("body") or ""
            lines.append(f"• {f.label}: {len(body.split())} words")
        else:
            lines.append(f"• {f.label}: {item.show(f)}")
    lines.append("\nTap a field to change it, then 💾 Save.")
    return "\n".join(lines)[:4000]


def item_page(store: Store, item: Item) -> str | None:
    """Where an existing item is on the website."""
    if item.id is None:
        return None
    return page_for([{"member": f"_members/{item.id}.md", "advisor": f"_advisors/{item.id}.md",
                      "news": f"_posts/{item.id}.md", "project": "_data/projects.yml"}[store.key]])


def card_keyboard(s: dict, store: Store) -> InlineKeyboardMarkup:
    btns = [Btn(f.label, callback_data=cb(s, "field", f.key)) for f in store.fields]
    rows = [btns[i:i + 2] for i in range(0, len(btns), 2)]
    rows.append([Btn("💾 Save", callback_data=cb(s, "save")), Btn("✖ Cancel", callback_data=cb(s, "cancel"))])
    page = None if s["is_new"] else item_page(store, s["item"])
    if page:
        rows.append([Btn("🌐 View on the website", url=SITE_URL + page)])
    return keyboard(rows)


async def show_card(msg, s: dict) -> None:
    store = STORES[s["type"]]
    s.update(awaiting=None, ai_mode=None)
    await strip_buttons(s.pop("card_msg", None))
    s["card_msg"] = await msg.reply_text(card_text(store, s["item"], s["is_new"]),
                                         reply_markup=card_keyboard(s, store))


def _clip(text: str, n: int) -> str:
    text = text.strip()
    return text if len(text) <= n else text[:n].rstrip() + " …"


async def ask_field(msg, s: dict, f: Field) -> None:
    item = s["item"]
    current = item.data.get(f.key)
    s.update(ai_mode=None)
    back = Btn("⬅ Back", callback_data=cb(s, "back"))
    clear = (Btn("🗑 Clear", callback_data=cb(s, "clr", f.key))
             if not f.required and (current or f.key in item.photos) else None)
    if f.kind == "gallery":
        await show_gallery(msg, s, preview_from=0)
        return
    if f.kind == "choice":
        s["choice_field"] = f.key
        rows = [[Btn(("● " if v == current else "") + label, callback_data=cb(s, "choice", n))]
                for n, (v, label) in enumerate(f.choices)]
        await msg.reply_text(f"Choose {f.label}:", reply_markup=keyboard(rows + [[back]]))
        return
    s["awaiting"] = f.key
    rows = []
    if f.kind in ("photo", "logo"):
        prompt = [f"Send the {f.label.lower()} as an image" + (", or a link to it." if f.kind == "logo" else "."), f.hint]
    elif f.kind == "longtext":
        text = str(current or "")
        if f.key == "body" and has_html(text):
            prompt = [f"Type the new {f.label.lower()}.",
                      "This post contains HTML (e.g. a photo carousel), so the AI can't rewrite it, and "
                      "sending new text replaces the whole post body."]
        elif text.strip():
            prompt = [f"Type the new {f.label.lower()} to replace it, or let the AI edit it:",
                      f"\nCurrent:\n{_clip(text, 1500 if f.key == 'body' else 3000)}"]
            presets = [Btn(label, callback_data=cb(s, "ai", f"{f.key}.{code}")) for code, (label, _) in AI_PRESETS.items()]
            rows += [presets[:2], presets[2:]]
        else:
            prompt = [f"Type the {f.label.lower()}, or tap 📝 and send a few notes for the AI to write it from."]
        if not (f.key == "body" and has_html(text)):
            rows.append([Btn("📝 Write from my notes…", callback_data=cb(s, "aiq", f"{f.key}.notes")),
                         Btn("✍️ Own instruction…", callback_data=cb(s, "aiq", f"{f.key}.instr"))])
    else:
        prompt = [f"Type the new {f.label.lower()}.", f.hint]
        if current not in (None, "", []):
            shown = "\n".join(map(str, current)) if isinstance(current, list) and f.kind == "lines" else item.show(f)
            prompt.append(f"\nCurrent: {_clip(shown, 3000)}")
    rows.append([clear, back])
    await msg.reply_text("\n".join(x for x in prompt if x), reply_markup=keyboard(rows))


async def open_editor(msg, s: dict, item: Item, is_new: bool) -> None:
    s.update(item=item, is_new=is_new, awaiting=None)
    if is_new:
        store = STORES[s["type"]]
        await ask_field(msg, s, store.field(store.title_key))
    else:
        await show_card(msg, s)


# ---- photo gallery of an existing news post. Edits are kept on the item until 💾 Save.

def _thumb(path: Path) -> bytes:
    """A small JPEG for the preview (originals can be too big for Telegram)."""
    with Image.open(path) as im:
        im = im.convert("RGB")
        im.thumbnail((900, 900))
        buf = io.BytesIO()
        im.save(buf, "JPEG", quality=80)
        return buf.getvalue()


def gallery_path(s: dict, g: dict) -> Path:
    if "upload" in g:
        return g["upload"]
    item = s["item"]
    return REPO / STORES["news"].gallery_dir(item.data, item.id) / g["file"]


async def show_gallery(msg, s: dict, preview_from: int = 0) -> None:
    """Numbered previews (from photo `preview_from` on), then the add / remove buttons."""
    gallery = s["item"].data.setdefault("gallery", [])
    s.update(awaiting="gallery", ai_mode=None)
    shots = []
    for n, g in enumerate(gallery[preview_from:], preview_from + 1):
        try:
            shots.append((n, await asyncio.to_thread(_thumb, gallery_path(s, g))))
        except Exception as e:
            log.warning("Gallery preview of %s failed: %s", g, e)
    for i in range(0, len(shots), 10):  # Telegram albums hold 2-10 photos
        chunk = shots[i:i + 10]
        if len(chunk) == 1:
            await msg.reply_photo(chunk[0][1], caption=str(chunk[0][0]))
        else:
            await msg.reply_media_group([InputMediaPhoto(data, caption=str(n)) for n, data in chunk])
    await strip_buttons(s.pop("gallery_msg", None))
    s["gallery_msg"] = await msg.reply_text(gallery_text(s), reply_markup=gallery_keyboard(s))


def gallery_text(s: dict) -> str:
    gallery = s["item"].data.get("gallery") or []
    if not gallery:
        return ("🖼 This post has no gallery yet. Tap ➕ Add photos and send them (an album is fine); "
                "they appear under the post as \"Photo highlights\".")
    marked = [str(n) for n, g in enumerate(gallery, 1) if g.get("remove")]
    return ("🖼 Gallery photos – the numbers match the previews above.\n"
            "Tap 🗑 and a number to remove that photo (tap again to keep it), or ➕ Add photos.\n"
            + (f"Marked for removal: {', '.join(marked)}\n" if marked else "")
            + "Nothing changes on the website until you tap ✅ Done and then 💾 Save.")


def gallery_keyboard(s: dict) -> InlineKeyboardMarkup:
    gallery = s["item"].data.get("gallery") or []
    s["gal_ver"] = s.get("gal_ver", 0) + 1  # buttons from an older list can't hit the wrong photo
    btns = [Btn(("↩ " if g.get("remove") else "🗑 ") + str(n), callback_data=cb(s, "grm", f"{s['gal_ver']}.{n - 1}"))
            for n, g in enumerate(gallery, 1)]
    rows = [btns[i:i + 5] for i in range(0, len(btns), 5)]
    rows.append([Btn("➕ Add photos", callback_data=cb(s, "gadd")), Btn("✅ Done", callback_data=cb(s, "gdone"))])
    return keyboard(rows)


async def gallery_photo(msg, s: dict) -> None:
    """A photo sent while the gallery is open: queue it, then add the whole batch in sent order."""
    gallery = s["item"].data.setdefault("gallery", [])
    pending = s.setdefault("gal_pending", [])
    active = sum(1 for g in gallery if not g.get("remove")) + len(pending)
    if active >= MAX_GALLERY:
        s["gal_skipped"] = s.get("gal_skipped", 0) + 1
    else:
        slot = {"order": msg.message_id, "path": None}
        pending.append(slot)  # before any await: albums arrive in parallel
        try:
            slot["path"] = await download(msg, s)
        except Exception:
            pending.remove(slot)
            raise
    s["gal_seq"] = s.get("gal_seq", 0) + 1
    s["gal_task"] = asyncio.create_task(_gallery_added(msg, s, s["gal_seq"]))


async def _gallery_added(msg, s: dict, seq: int) -> None:
    await asyncio.sleep(1.5)
    if seq != s.get("gal_seq") or s.get("closed") or s.get("awaiting") != "gallery":
        return
    gallery = s["item"].data.setdefault("gallery", [])
    ready = sorted((p for p in s.get("gal_pending", []) if p["path"]), key=lambda p: p["order"])
    s["gal_pending"] = [p for p in s.get("gal_pending", []) if not p["path"]]
    first = len(gallery)
    gallery += [{"upload": p["path"]} for p in ready]
    skipped = s.pop("gal_skipped", 0)
    if ready:
        await msg.reply_text(f"📷 Added {len(ready)} photo{'s' if len(ready) != 1 else ''}"
                             + (f" ({skipped} skipped: the maximum is {MAX_GALLERY})." if skipped else "."))
    elif skipped:
        await msg.reply_text(f"⚠️ {skipped} photo(s) skipped: the maximum is {MAX_GALLERY}.")
    await show_gallery(msg, s, preview_from=first)


async def gallery_button(query, s: dict, action: str, arg: str) -> None:
    msg = query.message
    if action == "gadd":
        await msg.reply_text("Send the photos now (several at once is fine). They are added at the end of the gallery.")
    elif action == "gdone":
        await strip_buttons(s.pop("gallery_msg", None))
        await show_card(msg, s)
    elif action == "grm":
        ver, _, idx = arg.partition(".")
        gallery = s["item"].data.get("gallery") or []
        if ver != str(s.get("gal_ver")) or not idx.isdigit() or int(idx) >= len(gallery):
            await msg.reply_text("Those buttons are out of date – here is the current gallery.")
            await show_gallery(msg, s, preview_from=len(gallery))
            return
        g = gallery[int(idx)]
        g["remove"] = not g.get("remove")
        await msg.edit_text(gallery_text(s), reply_markup=gallery_keyboard(s))


# ---- AI on long texts: the answer is a suggestion, applied only when "Use this" is tapped

async def ai_edit(msg, s: dict, key: str, instruction: str, base: str | None = None) -> None:
    """Ask the AI to rework field `key` (or `base`, e.g. an earlier suggestion) and offer the result."""
    store, item = STORES[s["type"]], s["item"]
    f = store.field(key)
    current = str(item.data.get(key) or "") if base is None else base
    if key == "body" and has_html(current):
        await msg.reply_text("The AI can't rewrite a post that contains HTML. Type the new text instead.")
        return
    if s.get("ai_busy"):
        await msg.reply_text("✍️ The AI is still writing the previous suggestion – one moment.")
        return
    subject = store.title(item) if item.data.get(store.title_key) else "a new entry"
    s["ai_busy"] = True
    try:
        new = await with_llm(msg, ollama_rewrite(f.label, subject, current, instruction, markdown=(key == "body")))
    finally:
        s["ai_busy"] = False
    if not new or s.get("closed"):
        return  # error already explained, or the user cancelled meanwhile
    sid = secrets.token_hex(2)
    s["suggest"] = {"id": sid, "key": key, "text": new, "instruction": instruction, "base": current}
    if s.get("awaiting") == key:  # still on this field: a typed reply adjusts the suggestion
        s["ai_mode"] = "adjust"
    kb = keyboard([[Btn("✅ Use this", callback_data=cb(s, "aiu", sid)), Btn("🔄 Try again", callback_data=cb(s, "air", sid))],
                   [Btn("✏️ Adjust…", callback_data=cb(s, "aia", sid)), Btn("↩ Keep old", callback_data=cb(s, "aik", sid))]])
    head = f"✨ AI suggestion for {f.label.lower()}:"
    foot = "\n\nUse it, try again, or type what to change (e.g. \"mention the IoT work first\")."
    await strip_buttons(s.pop("suggest_msg", None))
    if len(head) + len(new) + len(foot) < 4000:
        s["suggest_msg"] = await msg.reply_text(f"{head}\n\n{new}{foot}", reply_markup=kb)
    else:
        s["suggest_msg"] = await msg.reply_document(
            InputFile(io.BytesIO(new.encode()), filename=f"{key}.md"),
            caption=f"{head} it is long, so it is in the attached file.{foot}", reply_markup=kb)


async def ai_button(query, s: dict, action: str, arg: str) -> None:
    msg = query.message
    store = STORES[s["type"]]
    if action in ("ai", "aiq"):
        key, _, code = arg.partition(".")
        f = store.field(key)
        s["awaiting"] = key
        if action == "ai":
            await ai_edit(msg, s, key, AI_PRESETS[code][1])
        else:
            s["ai_mode"] = code
            ask = ("Send your notes in one message – facts only, e.g. \"PhD Monash 2015, works on IoT security, "
                   "leads the smart-campus project\". The AI writes the text from them."
                   if code == "notes" else
                   "What should the AI do? e.g. \"rewrite it for a general audience\" or \"add that she joined in 2024\".")
            await msg.reply_text(f"{f.label}: {ask}", reply_markup=keyboard([[Btn("⬅ Back", callback_data=cb(s, "back"))]]))
        return
    sug = s.get("suggest")
    if not sug or sug["id"] != arg:
        await strip_buttons(msg)
        await msg.reply_text("That suggestion is out of date.")
        return
    f = store.field(sug["key"])
    if action == "aiu":
        text = sug["text"]
        s["item"].data[f.key] = text.rstrip("\n") + "\n" if f.key == "body" or "\n" in text else text
        s.pop("suggest", None)
        await strip_buttons(msg)
        await msg.reply_text(f"✅ {f.label} updated – tap 💾 Save on the card to publish it.")
        await show_card(msg, s)
    elif action == "air":
        await strip_buttons(msg)
        s["awaiting"] = f.key
        await ai_edit(msg, s, f.key, sug["instruction"], base=sug["base"])
    elif action == "aia":
        s.update(awaiting=f.key, ai_mode="adjust")
        await msg.reply_text("What should change? e.g. \"shorter\", \"mention the award first\", \"less formal\".",
                             reply_markup=keyboard([[Btn("⬅ Back", callback_data=cb(s, "back"))]]))
    elif action == "aik":
        s.pop("suggest", None)
        await strip_buttons(msg)
        await msg.reply_text(f"Kept the old {f.label.lower()}.")
        await show_card(msg, s)


async def editor_text(update: Update, context, s: dict, text: str) -> None:
    msg = update.message
    store, item = STORES[s["type"]], s["item"]
    f = store.field(s["awaiting"])
    if f.kind in ("photo",):
        await msg.reply_text(f"Please send an image for {f.label.lower()} (or tap ⬅ Back).")
        return
    if f.kind == "gallery":
        await msg.reply_text("Send photos to add them, or use the buttons under the gallery (✅ Done when finished).")
        return
    mode = s.get("ai_mode")
    if f.kind == "longtext" and (mode or text[:3].lower() == "ai:"):
        sug = s.get("suggest") if mode == "adjust" else None
        if sug and sug["key"] == f.key:  # change the suggestion, not the saved text
            await ai_edit(msg, s, f.key, text, base=sug["text"])
        elif mode == "notes":
            await ai_edit(msg, s, f.key, f"Write the {f.label.lower()} from these notes: {text}")
        else:  # own instruction, or the old "AI: …" shortcut
            await ai_edit(msg, s, f.key, text[3:].strip() if text[:3].lower() == "ai:" else text)
        return
    try:
        value = f.parse(text)
    except ValueError as e:
        await msg.reply_text(f"❌ {e}")
        return
    item.photos.pop(f.key, None)
    item.data[f.key] = value
    await show_card(msg, s)


async def editor_photo(update: Update, context, s: dict) -> None:
    msg = update.message
    store = STORES[s["type"]]
    f = store.field(s["awaiting"])
    if f.kind not in ("photo", "logo"):
        await msg.reply_text(f"{f.label} expects text, not an image.")
        return
    upload = await download(msg, s)
    if f.key == "photo" and store.key in ("member", "advisor"):
        s["portrait_src"] = upload
        try:
            bg = await asyncio.to_thread(upload_background, upload)
        except Exception:
            bg = "normal"
        bg_btn = Btn("✂️ Remove background", callback_data=cb(s, "portrait", "bg"))
        if bg == "transparent":
            text = "✅ The background is already transparent – I'll keep it that way."
            rows = [[Btn("👍 Keep it transparent", callback_data=cb(s, "portrait", "keep"))], [bg_btn]]
        elif bg == "plain" and msg.photo:
            # A cut-out sent as a normal (compressed) Telegram photo arrives flattened onto a colour.
            text = ("This photo has a plain one-colour background.\n\n"
                    "If you already removed the background yourself: Telegram fills the transparent part "
                    "with a colour when an image is sent as a photo. Send it again as a file "
                    "(📎 → File, or uncheck \"Compress\") to keep it transparent.\n\n"
                    "Or tap ✂️ Remove background and I'll cut it out.")
            rows = [[bg_btn, Btn("Keep this background", callback_data=cb(s, "portrait", "keep"))]]
        else:
            text = "Remove the background? (Recommended.)"
            rows = [[bg_btn, Btn("Keep background", callback_data=cb(s, "portrait", "keep"))]]
        await msg.reply_text(text, reply_markup=keyboard(rows))
        return
    s["item"].photos[f.key] = upload
    note = ""
    if f.kind == "logo" and msg.photo:
        note = ("\nIf the logo has a transparent background, send it as a file instead (📎 → File): "
                "Telegram fills transparency with a colour when an image is sent as a photo.")
    await msg.reply_text("📷 Image received." + note)
    await show_card(msg, s)


async def make_portrait(msg, s: dict, remove_bg: bool) -> None:
    """Frame the uploaded portrait like all the others, show a preview, then the card."""
    src = s.pop("portrait_src", None)
    if not src:
        await msg.reply_text("Please send the photo again.")
        return
    if photo_lock.locked():
        await msg.reply_text("⏳ The server is busy – the photo will be processed when it finishes.")
    async with photo_lock:
        status = await msg.reply_text("🖼 Framing the photo" + (" and removing the background…" if remove_bg else "…"))
        try:
            dest = Path(s["tmp"]) / f"portrait-{secrets.token_hex(4)}"
            path, face = await asyncio.to_thread(normalise_portrait, src, dest, remove_bg)
        except Exception as e:
            log.exception("Portrait processing failed")
            s["portrait_src"] = src  # keep the upload so a retry needs no new photo
            await msg.reply_text(
                explain("Could not process the photo", e, default_fix=(
                    "Tap a button to try again. If removing the background keeps failing, "
                    "choose \"Keep background\", or send a different photo.")),
                reply_markup=keyboard([[Btn("✂️ Remove background", callback_data=cb(s, "portrait", "bg")),
                                        Btn("Keep background", callback_data=cb(s, "portrait", "keep"))]]))
            return
        finally:
            await status.delete()
    s["item"].photos["photo"] = path
    # Preview on the site's dark background, so transparency is visible.
    with Image.open(path) as im:
        im = im.convert("RGBA")
        bg = Image.new("RGBA", im.size, (15, 12, 41, 255))
        bg.alpha_composite(im)
        buf = io.BytesIO()
        bg.convert("RGB").save(buf, "JPEG", quality=85)
    buf.seek(0)
    caption = "Preview – this is how it will appear." if face else (
        "⚠️ No face found, so a standard crop was used. A clearer, front-facing photo will look better.")
    await msg.reply_photo(buf, caption=caption)
    await show_card(msg, s)


async def undo_safe(msg, s: dict, store, item_id: str) -> bool:
    """Record the item's current files first; refuse the change if that fails (Undo could
    otherwise delete the item instead of restoring it)."""
    err = await record_first(store, item_id)
    if err is None:
        return True
    s["state"] = None
    log.warning("Could not record %s %s before changing it: %s", store.key, item_id, err)
    await msg.reply_text(explain("Could not record the current version first, so Undo would not be safe",
                                 err, default_fix="Nothing was changed. Ask the admin to check git on the server."))
    return False


async def save_item(query, context, s: dict) -> None:
    msg = query.message
    store, item = STORES[s["type"]], s["item"]
    missing = store.missing(item)
    if missing:
        await msg.reply_text(f"Please fill in: {', '.join(missing)}")
        return
    s["state"] = "saving"  # before any await, so a double tap can't save twice
    await query.edit_message_reply_markup(None)
    if not s["is_new"] and not await undo_safe(msg, s, store, item.id):
        await show_card(msg, s)
        return
    try:
        paths = store.save(item)
    except Exception as e:
        log.exception("Save failed")
        s["state"] = None
        await msg.reply_text(explain("Could not save", e) + "\n\nNothing was changed on the website.")
        await show_card(msg, s)
        return
    verb = "Add" if s["is_new"] else "Update"
    end_session(context)
    await commit_and_deploy(msg, context, paths, f"{verb} {store.label.lower()}: {store.title(item)}")


# --------------------------------------------------------------------------- news drafting

def photo_paths(s: dict) -> list[Path]:
    """Uploaded photos in the order they were sent (albums arrive in parallel)."""
    return [p["path"] for p in sorted(s["photos"], key=lambda p: p["order"]) if p["path"]]


def collect_ack(msg, s: dict) -> None:
    """One short "got it" message after a burst of notes/photos (e.g. an album), not one per item."""
    s["ack_seq"] = s.get("ack_seq", 0) + 1
    s["ack_task"] = asyncio.create_task(_ack_later(msg, s, s["ack_seq"]))  # keep a reference


async def _ack_later(msg, s: dict, seq: int) -> None:
    await asyncio.sleep(1.5)
    if seq != s.get("ack_seq") or s.get("closed") or s.get("state") != "collect":
        return  # something newer arrived, or the draft is being written
    old = s.pop("ack_msg", None)
    if old:
        try:
            await old.delete()
        except TelegramError:
            pass
    n, photos = len(s["notes"]), len(photo_paths(s))
    got = [f"{n} note{'s' if n != 1 else ''}"]
    if photos:
        got.append(f"{photos} photo{'s' if photos != 1 else ''}" + (" (the first is the cover)" if photos > 1 else " (cover)"))
    text = f"📥 Got {' and '.join(got)}.\nSend more, or tap ✍️ Write the draft."
    if s.get("skipped"):
        limit = KINDS[s["kind"]].max_photos
        text += (f"\n⚠️ {s['skipped']} photo(s) skipped: " +
                 ("this kind of post has one cover image only." if limit == 1 else f"the maximum is {limit}."))
    s["ack_msg"] = await msg.reply_text(text, reply_markup=keyboard([[
        Btn("✍️ Write the draft", callback_data=cb(s, "draft")), Btn("✖ Cancel", callback_data=cb(s, "cancel"))]]))


async def start_draft(msg, s: dict) -> None:
    if not s["notes"]:
        await msg.reply_text("Send at least one message of notes first (who, what, when, where).")
        return
    await strip_buttons(s.pop("ack_msg", None))
    await make_draft(msg, s)


async def make_draft(msg, s: dict, feedback: str | None = None) -> None:
    if s.get("ai_busy"):
        await msg.reply_text("✍️ The AI is already writing – one moment.")
        return
    kind = KINDS[s["kind"]]
    s["ai_busy"] = True
    try:
        draft = await with_llm(msg, ollama_draft(kind, "\n\n".join(s["notes"]), s["title"], s.get("draft"), feedback))
    finally:
        s["ai_busy"] = False
    if not draft or s.get("closed"):
        return
    if not draft.body:
        await msg.reply_text("❌ The AI returned an empty draft (this happens now and then with a small model).",
                             reply_markup=keyboard([[Btn("🔄 Try again", callback_data=cb(s, "regen")),
                                                     Btn("✖ Cancel", callback_data=cb(s, "cancel"))]]))
        return
    s.update(draft=draft, state="review")
    await show_draft(msg, s)


async def show_draft(msg, s: dict) -> None:
    kind, draft = KINDS[s["kind"]], s["draft"]
    s["review_input"] = None
    n = len(photo_paths(s))
    header = (f"📝 PREVIEW · {kind.label.split(' ', 1)[1]}\n\nTitle: {draft.title}\nTags: {', '.join(draft.tags) or '-'}\n"
              f"Photos: {n} ({'first is cover' if n else 'none'})\n{'─' * 20}\n\n")
    footer = "\n\nTap a button, or type what to change (e.g. \"mention the MoU signing\")."
    presets = [Btn(label, callback_data=cb(s, "dr", code)) for code, (label, _) in DRAFT_PRESETS.items()]
    kb = keyboard([[Btn("✅ Publish", callback_data=cb(s, "publish")), Btn("🔄 Rewrite", callback_data=cb(s, "regen"))],
                   presets,
                   [Btn("✏️ Title", callback_data=cb(s, "dt", "title")), Btn("🏷 Tags", callback_data=cb(s, "dt", "tags")),
                    Btn("✖ Cancel", callback_data=cb(s, "cancel"))]])
    await strip_buttons(s.pop("draft_msg", None))
    text = header + draft.body + footer
    if len(text) <= 4000:
        s["draft_msg"] = await msg.reply_text(text, reply_markup=kb)
    else:
        s["draft_msg"] = await msg.reply_document(
            InputFile(io.BytesIO(draft.body.encode()), filename="draft.md"),
            caption=(header + "Draft is long – see the attached file." + footer)[:1000], reply_markup=kb)


async def review_text(msg, s: dict, text: str) -> None:
    """A message while a draft is shown: a new title/tags if asked for, otherwise feedback for the AI."""
    what = s.get("review_input")
    if what == "title":
        s["title"] = s["draft"].title = text.strip()  # kept by later rewrites too
        await show_draft(msg, s)
    elif what == "tags":
        s["draft"].tags = [t.strip() for t in re.split(r"[,\n]", text) if t.strip()]
        await show_draft(msg, s)
    else:
        await make_draft(msg, s, feedback=text)


async def publish_news(query, context, s: dict) -> None:
    s["state"] = "publishing"
    await query.edit_message_reply_markup(None)
    draft: Draft = s["draft"]
    try:
        paths = write_post(REPO, draft, photo_paths(s), datetime.now(TZ))
    except Exception as e:
        log.exception("Writing post failed")
        s["state"] = "review"
        await query.message.reply_text(explain("Could not write the post", e)
                                       + "\n\nYour draft is kept: tap Publish again once it is fixed.")
        await show_draft(query.message, s)
        return
    end_session(context)
    await commit_and_deploy(query.message, context, paths, f"News: {draft.title}")


# --------------------------------------------------------------------------- commands

@restricted
async def cmd_help(update: Update, context: ContextTypes.DEFAULT_TYPE):
    uid = update.effective_user.id
    await update.message.reply_text(help_text(uid), reply_markup=menu_keyboard(uid))


@restricted
async def cmd_start(update: Update, context: ContextTypes.DEFAULT_TYPE):
    end_session(context)
    uid = update.effective_user.id
    await update.message.reply_text("👋 CITA website bot. What would you like to do?", reply_markup=menu_keyboard(uid))


@restricted
async def cmd_add(update: Update, context: ContextTypes.DEFAULT_TYPE):
    await ask_type(update.message, context, "add")


@restricted
async def cmd_edit(update: Update, context: ContextTypes.DEFAULT_TYPE):
    await ask_type(update.message, context, "edit")


@restricted
async def cmd_remove(update: Update, context: ContextTypes.DEFAULT_TYPE):
    await ask_type(update.message, context, "remove")


@restricted
async def cmd_list(update: Update, context: ContextTypes.DEFAULT_TYPE):
    await ask_type(update.message, context, "list")


async def begin_news(msg, context, title: str | None) -> None:
    s = start_session(context, purpose="news", state="kind", title=title, notes=[], photos=[])
    rows = [[Btn(k.label, callback_data=cb(s, "kind", k.key))] for k in KINDS.values()]
    await msg.reply_text("📰 What kind of post?", reply_markup=keyboard(rows + [[Btn("✖ Cancel", callback_data=cb(s, "cancel"))]]))


async def choose_kind(msg, s: dict, key: str) -> None:
    s.update(kind=key, state="collect")
    k = KINDS[key]
    photos = ("Photos: up to {} – the first is the cover, the rest become the gallery.".format(k.max_photos)
              if k.max_photos > 1 else "Photo: one cover image (optional).")
    await msg.reply_text(f"{k.label}\n\n{k.ask}\n\n{photos}\nSend as many messages as you like (an album is fine), "
                         "then tap ✍️ Write the draft.",
                         reply_markup=keyboard([[Btn("✖ Cancel", callback_data=cb(s, "cancel"))]]))


@restricted
async def cmd_news(update: Update, context: ContextTypes.DEFAULT_TYPE):
    await begin_news(update.message, context, " ".join(context.args).strip() or None)


@restricted
async def cmd_done(update: Update, context: ContextTypes.DEFAULT_TYPE):
    s = context.user_data.get("s")
    if not s or s.get("purpose") != "news" or s.get("state") != "collect":
        await update.message.reply_text("No news post in progress.", reply_markup=menu_keyboard(update.effective_user.id))
        return
    await start_draft(update.message, s)


@restricted
async def cmd_cancel(update: Update, context: ContextTypes.DEFAULT_TYPE):
    end_session(context)
    await update.message.reply_text("Cancelled. Nothing was changed.", reply_markup=menu_keyboard(update.effective_user.id))


async def status_text() -> str:
    _, log_out = await run("git log --oneline -8", timeout=30)
    _, ps_out = await run("docker compose ps", timeout=30)
    building = "yes" if deploy["running"] else "no"
    st = load_state()
    try:
        serving = await live_version(WEB_URL) or "unknown"
    except Exception as e:
        serving = f"not reachable ({type(e).__name__})"
    up_to_date = "yes" if st.get("built") == await asyncio.to_thread(fingerprint, REPO) else "no – an update is due"
    return (f"Recent changes:\n{log_out.strip()}\n\n"
            f"Website serving version: {serving}\nLast published: {st.get('at', 'unknown')}\n"
            f"Website up to date with the files: {up_to_date}\nUpdate running now: {building}\n\n"
            f"Containers:\n{tail(ps_out, 8)}")


@restricted
async def cmd_status(update: Update, context: ContextTypes.DEFAULT_TYPE):
    await update.message.reply_text(await status_text())


@restricted
async def cmd_deploy(update: Update, context: ContextTypes.DEFAULT_TYPE):
    asyncio.create_task(request_rebuild(context.bot, update.message.chat_id, what="Website rebuild"))


@restricted
async def cmd_undo(update: Update, context: ContextTypes.DEFAULT_TYPE):
    await offer_undo(update.message)


async def offer_undo(msg) -> None:
    code, out = await run("git log -1 --format=%h%x09%an%x09%s", timeout=30)
    if code != 0 or not out.strip():
        await msg.reply_text("Could not read the last change.")
        return
    sha, author, subject = out.strip().split("\t", 2)
    added, removed = await undo_effect(sha)
    if subject.startswith(("Update ", "Remove ", "Record ")) and added:
        # Made before the bot recorded hand-copied files first: undoing it would delete them.
        await msg.reply_text(
            f"⚠️ I can't undo this one safely:\n{subject}\n\n"
            f"Undoing it would delete {', '.join(added)} (that file was never recorded before this "
            "change). Use ✏️ Edit to change it back instead.",
            reply_markup=menu_keyboard(msg.chat_id))
        return
    lines = [f"Undo the last change?\n\n{subject}\n(by {author}, {sha})"]
    if added:
        lines.append("\nThis removes: " + ", ".join(added))
    if removed:
        lines.append("\nThis brings back: " + ", ".join(removed))
    await msg.reply_text(
        "\n".join(lines),
        reply_markup=keyboard([[Btn("↩ Yes, undo it", callback_data=f"g|undoyes|{sha}"),
                                Btn("Keep it", callback_data="g|noop|")]]),
    )


CONTENT_FILE = re.compile(r"^(_members|_advisors|_posts)/[^/]+\.md$|^_data/[^/]+\.ya?ml$")


async def undo_effect(sha: str) -> tuple[list[str], list[str]]:
    """Content files (profiles, posts, data lists) a commit added and deleted; undoing it does
    the opposite. New images are left out: removing those is harmless."""
    code, out = await run(f"git show --name-status --format= {sha}", timeout=30)
    added, removed = [], []
    for line in out.splitlines() if code == 0 else []:
        status, _, path = line.partition("\t")
        if CONTENT_FILE.match(path):
            (added if status == "A" else removed if status == "D" else []).append(path)
    return added, removed


# --------------------------------------------------------------------------- messages

@restricted
async def on_text(update: Update, context: ContextTypes.DEFAULT_TYPE):
    s = context.user_data.get("s")
    msg = update.message
    text = msg.text.strip()
    if not s:
        await msg.reply_text("What would you like to do?", reply_markup=menu_keyboard(update.effective_user.id))
    elif s.get("purpose") == "news" and s["state"] == "collect":
        s["notes"].append(text)
        collect_ack(msg, s)
    elif s.get("purpose") == "news" and s["state"] == "review":
        await review_text(msg, s, text)
    elif s.get("awaiting"):
        await editor_text(update, context, s, text)
    else:
        await msg.reply_text("Use the buttons above, or start over:", reply_markup=menu_keyboard(update.effective_user.id))


@restricted
async def on_photo(update: Update, context: ContextTypes.DEFAULT_TYPE):
    s = context.user_data.get("s")
    msg = update.message
    if s and s.get("purpose") == "news" and s["state"] == "collect":
        # Album photos arrive in parallel: take a slot before any await, so the limit holds
        # and the order is the order they were sent (message id), not download order.
        if len(s["photos"]) >= min(MAX_PHOTOS, KINDS[s["kind"]].max_photos):
            s["skipped"] = s.get("skipped", 0) + 1
        else:
            slot = {"order": msg.message_id, "path": None}
            s["photos"].append(slot)
            try:
                slot["path"] = await download(msg, s)
            except Exception:
                s["photos"].remove(slot)
                raise
            if msg.caption:
                s["notes"].append(msg.caption)
        collect_ack(msg, s)
    elif s and s.get("ai_mode"):
        await msg.reply_text("Please send your text as a message (or tap ⬅ Back).")
    elif s and s.get("awaiting") == "gallery":
        await gallery_photo(msg, s)
    elif s and s.get("awaiting"):
        await editor_photo(update, context, s)
    else:
        await msg.reply_text("Not expecting an image right now. To add photos to a new post, start one:",
                             reply_markup=menu_keyboard(update.effective_user.id))


@restricted
async def on_button(update: Update, context: ContextTypes.DEFAULT_TYPE):
    query = update.callback_query
    await query.answer()
    nonce, action, arg = (query.data.split("|", 2) + ["", ""])[:3]
    msg = query.message
    uid = update.effective_user.id

    if nonce == "g":  # global buttons, not tied to a session
        if action == "m":  # main menu
            if arg in ("add", "edit", "remove", "list"):
                await ask_type(msg, context, arg)
            elif arg == "news":
                await begin_news(msg, context, None)
            elif arg == "status":
                await msg.reply_text(await status_text())
            elif arg == "help":
                await msg.reply_text(help_text(uid), reply_markup=menu_keyboard(uid))
            elif arg == "users" and USERS.is_admin(uid):
                text, kb = users_card()
                await msg.reply_text(text, reply_markup=kb)
        elif action == "undo":
            await offer_undo(msg)
        elif action == "undoyes":
            await query.edit_message_reply_markup(None)
            code, head = await run("git rev-parse --short HEAD", timeout=30)
            if head.strip() != arg:
                await msg.reply_text("Something else changed since – nothing undone. Use /undo again.")
                return
            code, out = await run(f"git -c user.name=CITA-Bot -c user.email=cita-bot@cita.unitar.my revert --no-edit {arg}", timeout=60)
            if code != 0:
                await msg.reply_text(explain("Could not undo the last change", out))
                return
            if GIT_PUSH:
                await run("git push", timeout=120)
            await msg.reply_text("↩ Change reverted.")
            asyncio.create_task(request_rebuild(context.bot, msg.chat_id, what="Undo"))
        elif action == "noop":
            await query.edit_message_reply_markup(None)
        return

    s = context.user_data.get("s")
    if not s or s["nonce"] != nonce or s.get("state") in ("saving", "publishing"):
        await strip_buttons(msg)
        await msg.reply_text("Those buttons are out of date. Start again:", reply_markup=menu_keyboard(uid))
        return

    if action == "cancel":
        end_session(context)
        await strip_buttons(msg)
        await msg.reply_text("Cancelled. Nothing was changed.", reply_markup=menu_keyboard(uid))

    elif action == "type":
        await query.edit_message_reply_markup(None)
        s["type"] = arg
        store = STORES[arg]
        if s["purpose"] == "list":
            await msg.reply_text(list_text(store))
            end_session(context)
        elif s["purpose"] == "add":
            if arg == "news":
                await begin_news(msg, context, None)
            else:
                await open_editor(msg, s, store.new(), is_new=True)
        else:
            await show_items(msg, s)

    elif action == "page":
        await show_items(msg, s, int(arg), edit_message=msg)

    elif action == "item":
        await query.edit_message_reply_markup(None)
        store = STORES[s["type"]]
        item = store.get(s["ids"][int(arg)])
        if s["purpose"] == "edit":
            await open_editor(msg, s, item, is_new=False)
        else:
            s["item"] = item
            await msg.reply_text(
                f"🗑 Delete this {store.label.lower()} from the website?\n\n{store.title(item)}",
                reply_markup=keyboard([[Btn("🗑 Yes, delete", callback_data=cb(s, "delyes", item.id)),
                                        Btn("Keep", callback_data=cb(s, "cancel"))]]),
            )

    elif action == "delyes":
        store, item = STORES[s["type"]], s["item"]
        if item.id != arg:
            await msg.reply_text("That item doesn't match – nothing deleted.")
            return
        s["state"] = "saving"
        await query.edit_message_reply_markup(None)
        if not await undo_safe(msg, s, store, item.id):
            end_session(context)
            return
        try:
            paths = store.delete(item.id)
        except Exception as e:
            log.exception("Delete failed")
            await msg.reply_text(explain("Could not delete it", e) + "\n\nNothing was removed from the website.")
            end_session(context)
            return
        end_session(context)
        await commit_and_deploy(msg, context, paths, f"Remove {store.label.lower()}: {store.title(item)}", gone=True)

    elif action == "field" and s.get("item") is not None:
        await ask_field(msg, s, STORES[s["type"]].field(arg))

    elif action == "back" and s.get("item") is not None:
        await strip_buttons(msg)
        await show_card(msg, s)

    elif action == "clr" and s.get("item") is not None:
        f = STORES[s["type"]].field(arg)
        if f.required:
            await msg.reply_text(f"{f.label} is required, so it can't be cleared.")
            return
        s["item"].data[f.key] = None
        s["item"].photos.pop(f.key, None)
        await strip_buttons(msg)
        await show_card(msg, s)

    elif action in ("gadd", "gdone", "grm") and s.get("item") is not None:
        await gallery_button(query, s, action, arg)

    elif action in ("ai", "aiq", "aiu", "air", "aia", "aik") and s.get("item") is not None:
        await ai_button(query, s, action, arg)

    elif action == "choice" and s.get("choice_field"):
        f = STORES[s["type"]].field(s["choice_field"])
        s["item"].data[f.key] = f.choices[int(arg)][0]
        await query.edit_message_reply_markup(None)
        await show_card(msg, s)

    elif action == "portrait":
        await query.edit_message_reply_markup(None)
        await make_portrait(msg, s, remove_bg=(arg == "bg"))

    elif action == "save":
        await save_item(query, context, s)

    elif action == "kind" and s.get("state") == "kind" and arg in KINDS:
        await query.edit_message_reply_markup(None)
        await choose_kind(msg, s, arg)

    elif action == "draft" and s.get("state") == "collect":
        await start_draft(msg, s)

    elif action == "publish" and s.get("state") == "review":
        await publish_news(query, context, s)

    elif action == "regen" and s.get("purpose") == "news" and s.get("state") in ("collect", "review"):
        await strip_buttons(msg)
        await make_draft(msg, s)

    elif action == "dr" and s.get("state") == "review" and arg in DRAFT_PRESETS:
        await strip_buttons(msg)
        await make_draft(msg, s, feedback=DRAFT_PRESETS[arg][1])

    elif action == "dt" and s.get("state") == "review":
        if arg == "back":
            await strip_buttons(msg)
            await show_draft(msg, s)
            return
        s["review_input"] = arg
        now = s["draft"].title if arg == "title" else ", ".join(s["draft"].tags) or "-"
        await msg.reply_text(f"Send the new {'title' if arg == 'title' else 'tags, separated by commas'}.\n\nCurrent: {now}",
                             reply_markup=keyboard([[Btn("⬅ Back", callback_data=cb(s, "dt", "back"))]]))


# --------------------------------------------------------------------------- users (admin)

ASK_AGAIN_AFTER = 12 * 3600  # seconds before the same stranger can ping the admin again


def _who(user) -> str:
    name = " ".join(x for x in [user.first_name, user.last_name] if x) or "Unknown"
    return f"{name} (@{user.username})" if user.username else name


async def request_access(context: ContextTypes.DEFAULT_TYPE, user) -> bool:
    """Tell the admin(s) that someone unknown wants in, with Allow / Ignore buttons."""
    asked = context.bot_data.setdefault("asked", {})
    now = datetime.now().timestamp()
    if now - asked.get(user.id, 0) < ASK_AGAIN_AFTER:
        return True
    for uid in [u for u, t in asked.items() if now - t > ASK_AGAIN_AFTER]:
        asked.pop(uid, None)
    if len(asked) > 200:  # many strangers at once: stop pinging until things calm down
        return False
    asked[user.id] = now
    names = context.bot_data.setdefault("names", {})
    names[user.id] = _who(user)
    sent = False
    for admin in USERS.admins:
        try:
            await context.bot.send_message(
                admin, f"🔔 Access request\n{_who(user)}\nTelegram ID: {user.id}\n\nAllow them to manage website content?",
                reply_markup=keyboard([[Btn("✅ Allow", callback_data=f"usr|allow|{user.id}"),
                                        Btn("✖ Ignore", callback_data=f"usr|ignore|{user.id}")]]))
            sent = True
        except Exception as e:  # the admin never started the bot, or blocked it
            log.warning("Could not notify admin %s: %s", admin, e)
    return sent


def users_card() -> tuple[str, InlineKeyboardMarkup | None]:
    lines, rows = ["People who can use the bot:"], []
    label = {"admin": "admin", "server": "set on the server", "added": "added in Telegram"}
    for uid, name, role in USERS.everyone():
        lines.append(f"• {name + ' – ' if name else ''}{uid} ({label[role]})")
        if role == "added":
            rows.append([Btn(f"🗑 Remove {name or uid}"[:40], callback_data=f"usr|rm|{uid}")])
    lines.append("\nAdd someone: /adduser <telegram id> [name]. They can get their ID by messaging this bot.")
    return "\n".join(lines), keyboard(rows) if rows else None


@admin_only
async def cmd_users(update: Update, context: ContextTypes.DEFAULT_TYPE):
    text, kb = users_card()
    await update.message.reply_text(text, reply_markup=kb)


async def _welcome(context, uid: int) -> None:
    try:
        await context.bot.send_message(uid, "✅ You now have access to the CITA website bot. Send /start to begin.")
    except Exception as e:
        log.info("Could not greet new user %s: %s", uid, e)


@admin_only
async def cmd_adduser(update: Update, context: ContextTypes.DEFAULT_TYPE):
    args = context.args or []
    if not args or not args[0].isdigit():
        await update.message.reply_text("Usage: /adduser <telegram id> [name]\ne.g. /adduser 123456789 Dr Jane Tan")
        return
    uid, name = int(args[0]), " ".join(args[1:])
    if not USERS.add(uid, name, update.effective_user.id):
        await update.message.reply_text(f"{uid} can already use the bot.")
        return
    log.info("Admin %s added user %s (%s)", update.effective_user.id, uid, name)
    await update.message.reply_text(f"✅ Added {name or uid}. They can manage website content now.")
    await _welcome(context, uid)


async def _remove(uid: int, by: int) -> str:
    result = USERS.remove(uid)
    if result == "ok":
        log.info("Admin %s removed user %s", by, uid)
        return f"🗑 Removed {uid}. They can no longer use the bot."
    if result == "server":
        return (f"{uid} is set on the server (ALLOWED_USER_IDS / ADMIN_IDS in /etc/cita-bot/env), "
                "so remove them there and restart the bot.")
    return f"{uid} was not on the list."


@admin_only
async def cmd_removeuser(update: Update, context: ContextTypes.DEFAULT_TYPE):
    args = context.args or []
    if not args or not args[0].isdigit():
        text, kb = users_card()
        await update.message.reply_text("Usage: /removeuser <telegram id>, or tap a name:\n\n" + text, reply_markup=kb)
        return
    await update.message.reply_text(await _remove(int(args[0]), update.effective_user.id))


@admin_only
async def on_user_button(update: Update, context: ContextTypes.DEFAULT_TYPE):
    query = update.callback_query
    _, action, arg = (query.data.split("|") + ["", ""])[:3]
    if not arg.isdigit():
        await query.answer()
        return
    uid = int(arg)
    await query.answer()
    if action == "allow":
        name = context.bot_data.get("names", {}).get(uid, "")
        added = USERS.add(uid, name, update.effective_user.id)
        await query.edit_message_text(f"✅ {name or uid} can now manage website content." if added
                                      else f"{name or uid} already had access.")
        if added:
            log.info("Admin %s allowed user %s (%s)", update.effective_user.id, uid, name)
            await _welcome(context, uid)
    elif action == "ignore":
        await query.edit_message_text(f"Ignored the request from {context.bot_data.get('names', {}).get(uid, uid)}.")
    elif action == "rm":
        await query.edit_message_reply_markup(None)
        await query.message.reply_text(await _remove(uid, update.effective_user.id))


COMMANDS = [("start", "Main menu"), ("news", "Write a news post"), ("add", "Add a person or project"),
            ("edit", "Change anything on the site"), ("remove", "Delete something"), ("list", "What is on the site"),
            ("status", "Website and server status"), ("undo", "Undo the last change"), ("cancel", "Stop what you are doing"),
            ("help", "How the bot works")]


async def on_startup(app: Application) -> None:
    try:  # the "/" menu in Telegram
        await app.bot.set_my_commands([BotCommand(c, d) for c, d in COMMANDS])
    except TelegramError as e:
        log.warning("Could not set the command menu: %s", e)
    app.bot_data["watcher"] = asyncio.create_task(watch_files(app))


async def on_error(update: object, context: ContextTypes.DEFAULT_TYPE) -> None:
    """Last resort: anything that wasn't handled still gets a plain answer, never silence."""
    err = context.error
    log.error("Unhandled error", exc_info=err)
    if not isinstance(update, Update):
        return  # e.g. a network hiccup while polling Telegram; it retries by itself
    if update.callback_query:
        try:
            await update.callback_query.answer("Something went wrong – see the message below.")
        except Exception:
            pass
    msg = update.effective_message
    if not msg:
        return
    try:
        await msg.reply_text(explain("Sorry, that did not work", err, MODEL, default_fix=(
            "Try again. If you were in the middle of something, send /cancel and start again. "
            "If it keeps happening, send this message to the admin.")))
    except Exception:
        log.exception("Could not report the error to the user")
    user = update.effective_user
    if user and not USERS.is_admin(user.id):  # the admin hears about it too, with who and what
        for admin in USERS.admins:
            try:
                await context.bot.send_message(admin, f"⚠️ Error for {_who(user)} ({user.id}):\n"
                                                      f"{type(err).__name__}: {str(err)[:500]}")
            except Exception:
                pass


def check_writable() -> None:
    """Log loudly if the bot can't write where it needs to (repo, model cache)."""
    places = [REPO / "assets/images", REPO / "_posts", REPO / ".git"]
    if os.environ.get("U2NET_HOME"):
        places.append(Path(os.environ["U2NET_HOME"]).parent)
    for d in places:
        try:
            d.mkdir(parents=True, exist_ok=True)
            with tempfile.NamedTemporaryFile(dir=d):
                pass
        except OSError as e:
            log.error("NOT WRITABLE for uid %s: %s (%s). Fix ownership/permissions, see README.", os.getuid(), d, e)


def main() -> None:
    check_writable()
    app = Application.builder().token(TOKEN).concurrent_updates(True).post_init(on_startup).build()
    app.add_handler(CommandHandler("start", cmd_start))
    app.add_handler(CommandHandler("help", cmd_help))
    app.add_handler(CommandHandler("add", cmd_add))
    app.add_handler(CommandHandler("edit", cmd_edit))
    app.add_handler(CommandHandler("remove", cmd_remove))
    app.add_handler(CommandHandler("list", cmd_list))
    app.add_handler(CommandHandler("news", cmd_news))
    app.add_handler(CommandHandler("done", cmd_done))
    app.add_handler(CommandHandler("cancel", cmd_cancel))
    app.add_handler(CommandHandler("status", cmd_status))
    app.add_handler(CommandHandler("deploy", cmd_deploy))
    app.add_handler(CommandHandler("undo", cmd_undo))
    app.add_handler(CommandHandler("users", cmd_users))
    app.add_handler(CommandHandler("adduser", cmd_adduser))
    app.add_handler(CommandHandler("removeuser", cmd_removeuser))
    app.add_handler(CallbackQueryHandler(on_user_button, pattern=r"^usr\|"))  # before on_button
    app.add_handler(MessageHandler(filters.PHOTO | filters.Document.IMAGE, on_photo))
    app.add_handler(MessageHandler(filters.TEXT & ~filters.COMMAND, on_text))
    app.add_handler(CallbackQueryHandler(on_button))
    app.add_error_handler(on_error)
    log.info("Starting bot: model=%s repo=%s admins=%s users=%s", MODEL, REPO, sorted(USERS.admins),
             [u for u, _, _ in USERS.everyone()])
    app.run_polling(allowed_updates=Update.ALL_TYPES)


if __name__ == "__main__":
    main()
