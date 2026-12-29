"""Who may use the bot.

- Admins (ADMIN_IDS, or the first ALLOWED_USER_IDS entry) manage users and content.
- ALLOWED_USER_IDS from the env file can always manage content; they are changed on the
  server only.
- Users the admin adds in Telegram (/adduser or the "Allow" button) are kept in a small
  JSON file in the bot's data volume, NOT in the website repo (which is committed).
"""

from __future__ import annotations

import json
import os
import tempfile
import time
from pathlib import Path


def parse_ids(text: str | None) -> list[int]:
    out = []
    for x in (text or "").replace(" ", "").split(","):
        if x:
            out.append(int(x))
    return out


class Users:
    def __init__(self, path: Path, env_users: list[int], admins: list[int]):
        self.path = path
        self.admins = set(admins or env_users[:1])
        self.env_users = set(env_users) | self.admins
        self.added: dict[int, dict] = {}
        self.load()

    # ---- storage
    def load(self) -> None:
        try:
            raw = json.loads(self.path.read_text())
            self.added = {int(k): v for k, v in raw.get("users", {}).items()}
        except FileNotFoundError:
            self.added = {}

    def _save(self) -> None:
        self.path.parent.mkdir(parents=True, exist_ok=True)
        data = {"users": {str(k): v for k, v in sorted(self.added.items())}}
        fd, tmp = tempfile.mkstemp(dir=self.path.parent, prefix=".users-")
        with os.fdopen(fd, "w") as f:
            json.dump(data, f, indent=2, ensure_ascii=False)
        os.replace(tmp, self.path)

    # ---- queries
    def is_admin(self, uid: int) -> bool:
        return uid in self.admins

    def is_allowed(self, uid: int) -> bool:
        return uid in self.env_users or uid in self.added

    def everyone(self) -> list[tuple[int, str, str]]:
        """(id, name, role) for display: admins, then server-config users, then added users."""
        rows = [(u, self.added.get(u, {}).get("name", ""), "admin") for u in sorted(self.admins)]
        rows += [(u, "", "server") for u in sorted(self.env_users - self.admins)]
        rows += [(u, v.get("name", ""), "added") for u, v in sorted(self.added.items()) if u not in self.env_users]
        return rows

    # ---- changes (admin only; checked by the caller)
    def add(self, uid: int, name: str, by: int) -> bool:
        """False if the user could already use the bot."""
        if self.is_allowed(uid):
            return False
        self.added[uid] = {"name": name.strip()[:60], "added_by": by, "added_at": int(time.time())}
        self._save()
        return True

    def remove(self, uid: int) -> str:
        """'ok', 'missing', or 'server' (set in the env file, so it can't be removed here)."""
        if uid in self.env_users:
            return "server"
        if uid not in self.added:
            return "missing"
        del self.added[uid]
        self._save()
        return "ok"
