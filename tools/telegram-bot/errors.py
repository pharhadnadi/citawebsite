"""Turn technical failures into messages people can act on.

explain(what_failed, error) gives:
    ❌ <what failed>.
    <why, in plain words>
    👉 <what to do>
    Details: <one short technical line, for the admin>
Unknown errors still say what failed and what to try, so the user is never left guessing.
"""

from __future__ import annotations

import re

FIX_PERMS = "Ask the admin to run on the server:  sudo ./fix-permissions.sh"

# (pattern in the error text, why, what to do). First match wins, so specific ones go first.
RULES: list[tuple[str, str, str]] = [
    # files and the server
    (r"No space left on device|Errno 28",
     "The server's disk is full.",
     "Ask the admin to free some disk space, e.g. remove unused website builds with: "
     "sudo docker image prune -f  (this does not touch other services such as Laurel)."),
    (r"permission denied while trying to connect to the docker|docker\.sock.*permission denied",
     "The bot is not allowed to use Docker, so it cannot rebuild the website.",
     FIX_PERMS),
    (r"Permission denied|Errno 13|system error number 13|Operation not permitted|Read-only file system",
     "The bot is not allowed to change a file on the server (wrong file owner or permissions).",
     FIX_PERMS),
    (r"dubious ownership|safe\.directory",
     "Git refuses to work in the website folder because it belongs to another user.",
     FIX_PERMS),
    (r"index\.lock",
     "Another save was still running, or an earlier one was interrupted and left a lock file.",
     "Wait a minute and try again. If it keeps happening, the admin can delete .git/index.lock in the website folder."),
    (r"required variable .* is missing|create \.env",
     "The server is missing its .env settings file.",
     FIX_PERMS),
    # the AI
    (r"model .*not found|pull model",
     "The AI model is not downloaded on the server.",
     "Ask the admin to run: sudo docker compose exec ollama ollama pull {model}"),
    (r"ReadTimeout|ReadTimeoutError|timed out|TimeoutException",
     "It took too long and was stopped.",
     "Try again in a moment. If the server is busy with a rebuild, wait for it to finish."),
    (r"ConnectError|Connection refused|Name or service not known|nodename nor servname|ollama:11434",
     "The AI service (Ollama) is not reachable.",
     "Try again in a minute. If it keeps failing, ask the admin to run: sudo docker compose up -d ollama"),
    (r"out of memory|\bOOM\b|\bKilled\b|exit 137|exit code: 137",
     "The server ran out of memory.",
     "Try again when nothing else is running. Smaller photos also help."),
    # building the site
    (r"Cannot connect to the Docker daemon|Is the docker daemon running",
     "Docker is not running on the server.",
     "Ask the admin to start it: sudo systemctl start docker"),
    (r"Temporary failure in name resolution|Could not resolve|TLS handshake timeout|i/o timeout|Network is unreachable|getaddrinfo",
     "The server could not reach the internet to download what the build needs.",
     "Try /deploy again later. If it keeps failing, the admin should check the server's internet/DNS."),
    (r"Liquid (?:Exception|syntax error|Warning)|Liquid::|YAML Exception|could not find expected ':'|did not find expected key|mapping values are not allowed",
     "Some page text broke the website template (for example an unclosed {{ or an odd character in a field).",
     "Tap Undo below to roll back the last change, or edit the item and fix its text."),
    (r"Conversion error|Jekyll::Converters|Error:.*\.md",
     "A page could not be converted to HTML.",
     "Tap Undo below to roll back the last change, then check the text you added."),
    (r"unable to prepare context|failed to read dockerfile|Dockerfile.*no such file",
     "The website's build settings on the server are incomplete.",
     "Ask the admin to copy docker-compose.yaml and dockerfile to the server again."),
    (r"port is already allocated|address already in use",
     "Another program is already using the website's port.",
     "Ask the admin to check: sudo docker compose ps  and  sudo docker ps"),
    # git push
    (r"Authentication failed|could not read Username|Permission denied \(publickey\)",
     "The change is saved on the server, but it could not be sent to GitHub (no access).",
     "Nothing is lost. The admin can set up GitHub access, or set GIT_PUSH=false."),
    (r"\[rejected\]|non-fast-forward|fetch first",
     "The change is saved on the server, but GitHub has newer changes, so it was not sent there.",
     "Nothing is lost. The admin should run git pull on the server, then git push."),
    # photos and Telegram
    (r"cannot identify image file|UnidentifiedImageError|truncated|not a valid image",
     "That file is not a photo the bot can read.",
     "Send it as a JPG or PNG photo."),
    (r"File is too big",
     "The file is larger than Telegram lets bots download (20 MB).",
     "Send a smaller photo (send it as a photo, not as a file, and Telegram shrinks it)."),
    (r"Message is too long",
     "The reply was too long for Telegram.",
     "Try again with a shorter text."),
]


def _short(text: str, limit: int = 300) -> str:
    lines = [ln.strip() for ln in str(text).strip().splitlines() if ln.strip()]
    # prefer a line that looks like the actual error
    for ln in reversed(lines):
        if re.search(r"error|denied|failed|fatal|not found|exception|refused|timed out|unable|cannot|could not|no such file|killed", ln, re.I):
            return ln[:limit]
    return (lines[-1] if lines else "")[:limit]


def diagnose(error: BaseException | str, model: str = "the model") -> tuple[str, str] | None:
    text = f"{type(error).__name__}: {error}" if isinstance(error, BaseException) else str(error)
    for pattern, why, fix in RULES:
        if re.search(pattern, text, re.I):
            return why, fix.format(model=model)
    return None


def explain(what_failed: str, error: BaseException | str, model: str = "the model",
            default_fix: str = "Try again. If it keeps happening, send this message to the admin.") -> str:
    found = diagnose(error, model)
    why, fix = found if found else ("Something unexpected went wrong.", default_fix)
    detail = _short(f"{type(error).__name__}: {error}" if isinstance(error, BaseException) else error)
    msg = f"❌ {what_failed.rstrip('.')}.\n{why}\n👉 {fix}"
    if detail:
        msg += f"\n\nDetails: {detail}"
    return msg
