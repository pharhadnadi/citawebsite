# CITA website Telegram bot

Manage cita.unitar.my from Telegram: team members (Head, Members, Research Fellows),
patrons and advisors, projects, and news posts. A **local** LLM (Ollama) only drafts
text. File names, front matter, images, git and the rebuild are all handled by fixed
code, and nothing changes until you tap **Save**, **Publish** or **Delete**.

Everything works with buttons: send `/start` (or any message) for the main menu
(✍️ Write a news post, ➕ Add, ✏️ Edit, 🗑 Remove, 📋 What's on the site, 📊 Status,
↩ Undo, and 👥 Users for the admin). The commands below are shortcuts and also appear
in Telegram's `/` menu.

| Command | What it does |
|---|---|
| `/add` | Add a team member, fellow, patron/advisor, project, or news post |
| `/edit` | Change any field of any of those, including existing news posts |
| `/remove` | Delete one, after a confirmation |
| `/list` | Show what is on the site |
| `/news [title]` | Pick the kind of post, send notes (and photos), then tap ✍️ Write the draft (or `/done`); the AI drafts it |
| `/undo` | Revert the last change, then rebuild |
| `/start`, `/status`, `/deploy`, `/cancel`, `/help` | Menu, server status, publish again, stop, help |

**How editing works:** you get a card listing every field. Tap a field and send the
new value (or tap 🗑 Clear / ⬅ Back). Then tap 💾 Save; existing items also have a
🌐 View on the website button. The bot writes the file, commits it,
and rebuilds the site. Edits made during a rebuild are batched into the next one.

- **Position decides placement.** A team member's position (Head / Member / Research Fellow) decides which section they appear in. Patrons and advisors are split into Patron / Advisors.
- **AI help (buttons):** Bio, Description and post Text show one-tap AI edits: ✨ Polish, ✂️ Shorter, ➕ Longer, 🎩 More formal, 📝 Write from my notes… (send facts, the AI writes the text) and ✍️ Own instruction…. The result comes back as a **suggestion**: ✅ Use this, 🔄 Try again, ✏️ Adjust… (or just type what to change), ↩ Keep old. Nothing changes until you tap Use this and then Save. The model is told never to invent facts, but check what it writes. (Typing `AI: <instruction>` still works.)
- **News drafts:** after your notes and photos (albums are fine; one "📥 Got …" reply per batch), tap ✍️ Write the draft. The preview has ✅ Publish, 🔄 Rewrite, ✂️ Shorter, ✨ More engaging, 🎩 More formal, ✏️ Title and 🏷 Tags (title and tags change instantly, no AI), or type any feedback.
- **People photos are standardised automatically.** The bot finds the face (YuNet, a small
  OpenCV model shipped in `models/`) and frames every portrait the same way: a 600×600 square
  with the face the same size, centred, and the eyes at the same height. It then asks whether
  to **remove the background** (rembg `u2net_human_seg`, runs locally, a few seconds per photo)
  and shows a preview before you save. The edge of the cut-out is cleaned so no light halo
  from the old background shows on the site's dark cards. A photo whose background you already
  removed must be sent as a **file** (📎 → File): sent as a photo, Telegram fills the
  transparency with a colour; the bot notices that and says so. If no face is found it falls back to a standard crop and
  says so.
- **Three kinds of post**, each with its own AI instructions and layout (`news_kinds.py`):
  - *CITA news* (category `cita`): events, visits, MoUs, awards. Facts from your notes only; the first photo is the cover, the rest become the gallery.
  - *General news* (category `news`): tech trends. Paste the key points and links of your sources and what CITA thinks; links are listed under "Sources", and "The CITA perspective" only says what you wrote. One cover image.
  - *Tutorial* (category `tutorial`): how-tos and principles. List the points to cover; the AI may explain them from general knowledge, so check it carefully before publishing. One cover image.
  The AI only fills in fields (lead, sections, steps…); the layout is fixed in code, so every post of a kind looks the same.
- **Gallery of a published post:** ✏️ Edit → News post → *Gallery photos* sends numbered previews. Tap 🗑 + a number to mark a photo for removal (tap again to keep it), ➕ Add photos to send more (albums are fine; they go at the end, in the order sent), then ✅ Done and 💾 Save. Only the post's own folder (`assets/img/blog/<post>/`) is ever touched; the cover (`hero`) is changed with *Cover image*. A post without a gallery gets its own folder on the first photo.
- **News posts with HTML** (e.g. hand-made photo carousels) can be edited and deleted, but the AI won't rewrite them.

### Not controlled by the bot (yet)
Home-page hero, "What we do" and contact texts, the menu, and page styling.
These still need a code change.

## Setup on the server (Docker Compose)

The bot, the local LLM (Ollama) and the website all run from the repo's
`docker-compose.yaml`: services `web`, `ollama` and `bot`. Ollama has no published port;
only the bot can reach it.

### 1. Create the bot
1. In Telegram, message **@BotFather** → `/newbot` → copy the token.
2. Message **@userinfobot** to get your numeric user ID (and those of colleagues allowed to post).

### 2. Secrets (outside the repo)
```bash
cd /home/cita/citawebsite
sudo ./setup-bot-env.sh
```
It asks for the bot token (hidden, and checked with Telegram), the main admin's Telegram ID
and a few optional settings, and writes `/etc/cita-bot/env` (root only, mode 600; the old
file is kept as `env.bak`). Run it again any time to change a setting; Enter keeps the
current value. At the end it offers to run `fix-permissions.sh`, which restarts the bot.
`REPO_DIR` and `OLLAMA_URL` are set in `docker-compose.yaml`; you don't need them here.

### 3. Machine settings and first start
The bot commits to the repo, so it runs as the repo's owner; it also needs the docker
group to rebuild the website.
Check two things first:
- `docker compose version` must be **2.24 or newer** (the compose file uses the optional
  `env_file` syntax). Older versions can't read the file at all.
- `docker compose ls`: the compose file fixes the project name to `citawebsite`. If the
  website currently runs under another project name, stop it once with
  `docker compose -p <old-name> down`, or the new `web` will find port 4000 taken.

```bash
cd /home/cita/citawebsite
sudo chown -R cita:cita .                    # one owner for the whole repo
cat > .env <<ENV
CITA_UID=$(id -u cita)
CITA_GID=$(id -g cita)
DOCKER_GID=$(getent group docker | cut -d: -f3)
ENV
docker compose up -d --build                 # web + ollama + bot
docker compose exec ollama ollama pull qwen3:1.7b   # once, ~1.4 GB (kept in a volume)
docker compose logs -f bot                   # logs
```
The background-removal model (~170 MB) downloads on the first "remove background" and is
kept in the `botdata` volume.

**Moving from the earlier setup:** stop the old services first so two bots don't poll
Telegram and two copies of Ollama don't use RAM:
`sudo systemctl disable --now cita-bot ollama`.

### Updating the bot's code
`git pull` (or copy the files) then `sudo docker compose up -d --build bot`. The bot tells the
admin when its own files changed on the server.

### Publishing the website (no downtime)
- `web` (nginx) serves the live release from the `site` volume and is not restarted when
  content changes. The one-shot `site` service builds the site with Jekyll and switches
  `web` to the new build in one atomic step (`release-site.sh`); the last 3 releases are kept.
  If a build fails, the previous version simply stays online.
- The bot publishes after every save (`docker compose build site`, then
  `docker compose run --rm site`). It only reports "✅ Live" once the website itself serves
  the new version (`/version.txt`), with a link to the changed page.
- **Files copied to the server by hand are published automatically:** the bot checks the
  site files every 20 s and publishes once nothing has changed for a minute, and tells the admin.
  Nothing to run. Changes to `nginx.conf` or `dockerfile`'s `web` stage need
  `sudo docker compose up -d --build web` (a one-second restart).
- By hand: `sudo docker compose build site && sudo docker compose run --rm site`.
- **First switch to this setup** (once, from the old single-container website):
  ```bash
  cd /home/cita/citawebsite
  sudo ./fix-permissions.sh
  sudo docker compose up -d --build   # builds and publishes the site, restarts web once
  ```

## Notes

- **Users:** the admin (`ADMIN_IDS`) manages who can use the bot, from Telegram: `/users`
  lists everyone (tap to remove), `/adduser <id> [name]` and `/removeuser <id>`. When someone
  unknown messages the bot, they are told their ID and the admin gets an "Allow" button.
  Added users manage website content only, not users. They are stored in the bot's data
  volume (`/data/cita-bot-users.json`), not in the website repo. Admins and
  `ALLOWED_USER_IDS` are fixed in `/etc/cita-bot/env` (change them with `setup-bot-env.sh`).
- **Errors:** every failure is reported in plain words with what to do next (and a short
  technical "Details" line for the admin); the admin is also told when a user hits an
  unexpected error.
- **Security:** only the admin and allowed users can use the bot. The bot container has the
  Docker socket, which is effectively root on the server, so keep the bot token secret.
- **Git:** every change is a commit on the server's clone, so `/undo` and `git log` show
  what changed and when. Before the bot changes or removes something that was copied to the server
  by hand (and so isn't in git yet), it first commits it as it is ("Record … as it was"), so
  Undo restores it instead of deleting it. The Undo confirmation lists the pages it removes or
  brings back. `GIT_PUSH=false` by default. Recommended once the server is in sync with
  GitHub: set `GIT_PUSH=true` and always `git pull` before editing from a laptop.
- **Performance (4 vCPU / 16 GB):** the AI uses 3 cores (`LLM_THREADS`) with an 8k-token
  context (`LLM_CONTEXT`), and the website can be published while the AI writes. One AI request
  runs at a time. The model stays loaded for 30 minutes after use (`OLLAMA_KEEP_ALIVE` in
  `docker-compose.yaml`). On a 2 vCPU server set `LLM_THREADS=2` and `ONE_JOB_AT_A_TIME=true`
  in `/etc/cita-bot/env` so heavy jobs run one after another.
- **Images** are resized to 1600 px and re-encoded, which strips EXIF data including
  GPS location.
- **Model:** `docker compose exec ollama ollama pull <model>`, set `OLLAMA_MODEL` in
  `/etc/cita-bot/env`, then `docker compose up -d bot`. With 16 GB RAM, `qwen3:4b` (about
  2.5 GB) writes noticeably better drafts than `qwen3:1.7b`, at roughly half the speed.
- **Without Docker:** `cita-bot.service` still works for running the bot directly with
  systemd (Python 3.10+ venv, Ollama installed on the host).

## Troubleshooting

- **"Permission denied" / "NOT WRITABLE" in `docker compose logs bot`**: run
  `sudo ./fix-permissions.sh` in the repo folder. It does all of the steps below and then
  checks, from inside the bot, that everything is writable. Run it again after copying
  files to the server. The manual steps, for reference: the bot runs as
  `CITA_UID:CITA_GID` from `.env` and must be able to write the repo and its `/data` volume:
  ```bash
  sudo chown -R cita:cita /home/cita/citawebsite
  docker compose run --rm -u 0 --entrypoint sh bot -c "chown -R $(id -u cita):$(id -g cita) /data"
  docker compose up -d --force-recreate bot
  ```
  The `/data` step matters after `CITA_UID` changes: files the bot downloaded earlier (such as the
  background-removal model) still belong to the old user, and loading them fails with error 13.
