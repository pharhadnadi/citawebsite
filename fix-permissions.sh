#!/usr/bin/env bash
# Fix every file permission the CITA website + Telegram bot need, then check them.
# Safe to run as often as you like (for example after copying new files to the server).
#
#   cd /home/cita/citawebsite
#   sudo ./fix-permissions.sh            # owner = current owner of this folder (cita)
#   sudo ./fix-permissions.sh cita       # or name the owner explicitly
#   sudo ./fix-permissions.sh --no-restart
#
# What it does:
#   1. gives the whole repo to the owner (the bot runs as that user and commits as it)
#   2. writes CITA_UID / CITA_GID / DOCKER_GID into .env (other lines in .env are kept)
#   3. locks down the bot secrets file /etc/cita-bot/env (root only, mode 600)
#   4. gives the bot's /data volume (background-removal model, git HOME) to the owner
#   5. recreates the bot container so it picks up the new user
#   6. checks, from inside the bot, that it can write everything it needs
set -euo pipefail

[ "$(id -u)" -eq 0 ] || exec sudo -- "$0" "$@"

REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$REPO"

RESTART=1
OWNER=""
for a in "$@"; do
  case "$a" in
    --no-restart) RESTART=0 ;;
    -h|--help) sed -n '2,17p' "$0"; exit 0 ;;
    *) OWNER="$a" ;;
  esac
done
OWNER="${OWNER:-$(stat -c %U "$REPO")}"

ok()   { printf '  \033[32m✔\033[0m %s\n' "$*"; }
warn() { printf '  \033[33m!\033[0m %s\n' "$*"; }
fail() { printf '  \033[31m✘\033[0m %s\n' "$*"; }
step() { printf '\n\033[1m%s\033[0m\n' "$*"; }

if ! id "$OWNER" >/dev/null 2>&1; then
  fail "User '$OWNER' does not exist. Run: sudo $0 <owner>"; exit 1
fi
if [ "$OWNER" = "root" ]; then
  fail "The repo is owned by root. Run: sudo $0 cita"; exit 1
fi
[ -f docker-compose.yaml ] || { fail "No docker-compose.yaml in $REPO"; exit 1; }

UID_="$(id -u "$OWNER")"
GID_="$(id -g "$OWNER")"
SOCK=/var/run/docker.sock
[ -S "$SOCK" ] || { fail "Docker socket $SOCK not found. Is Docker running?"; exit 1; }
DOCKER_GID="$(stat -c %g "$SOCK")"   # the group that may use Docker, as the socket sees it

echo "Repo:   $REPO"
echo "Owner:  $OWNER (uid $UID_, gid $GID_)"
echo "Docker: socket group $DOCKER_GID"

step "1. Repo ownership"
chown -R "$UID_:$GID_" "$REPO"
chmod -R u+rwX "$REPO"
chmod +x "$REPO/fix-permissions.sh"
ok "Everything in $REPO now belongs to $OWNER"

step "2. .env (user and group the bot runs as)"
touch .env
tmp="$(mktemp)"
grep -vE '^(CITA_UID|CITA_GID|DOCKER_GID)=' .env > "$tmp" || true
{ cat "$tmp"; echo "CITA_UID=$UID_"; echo "CITA_GID=$GID_"; echo "DOCKER_GID=$DOCKER_GID"; } > .env
rm -f "$tmp"
chown "$UID_:$GID_" .env
chmod 644 .env
ok "$(grep -E '^(CITA_UID|CITA_GID|DOCKER_GID)=' .env | tr '\n' ' ')"

step "3. Bot secrets (/etc/cita-bot/env)"
if [ -f /etc/cita-bot/env ]; then
  chown root:root /etc/cita-bot/env
  chmod 600 /etc/cita-bot/env
  ok "root only, mode 600"
else
  warn "/etc/cita-bot/env is missing: the bot has no token. Create it with: sudo ./setup-bot-env.sh"
fi

step "4. Docker Compose"
CV="$(docker compose version --short 2>/dev/null || true)"
if [ -z "$CV" ]; then
  fail "'docker compose' is not available"; exit 1
fi
if [ "$(printf '%s\n2.24.0\n' "${CV#v}" | sort -V | head -n1)" != "2.24.0" ]; then
  warn "docker compose $CV is older than 2.24; the compose file needs 2.24 or newer"
else
  ok "docker compose $CV"
fi

step "5. Bot data volume (/data)"
docker compose run --rm --no-deps -u 0 --entrypoint sh bot -c "chown -R $UID_:$GID_ /data && chmod 755 /data" \
  && ok "/data belongs to uid $UID_" \
  || fail "could not fix /data (does the bot image build? try: sudo docker compose build bot)"

if [ "$RESTART" -eq 0 ]; then
  step "Done (bot not restarted: --no-restart)"
  exit 0
fi

step "6. Restart the bot as $OWNER"
docker compose up -d --force-recreate bot >/dev/null
ok "bot recreated"
sleep 3

step "7. Check, from inside the bot"
ID_IN="$(docker compose exec -T bot id 2>/dev/null || true)"
echo "  bot runs as: ${ID_IN:-?}"
bad=0
for d in /repo/assets/images /repo/_posts /repo/_members /repo/_advisors /repo/_data /repo/.git /data; do
  if docker compose exec -T bot sh -c "[ ! -e '$d' ] || { t='$d/.write-test.\$\$'; touch \"\$t\" && rm -f \"\$t\"; }" 2>/dev/null; then
    ok "writable: $d"
  else
    fail "NOT writable: $d"; bad=1
  fi
done
if docker compose exec -T bot docker version --format '{{.Server.Version}}' >/dev/null 2>&1; then
  ok "can use Docker (to rebuild the website)"
else
  fail "cannot use Docker: check DOCKER_GID in .env"; bad=1
fi

echo
if [ "$bad" -eq 0 ]; then
  printf '\033[32mAll good.\033[0m\n'
else
  printf '\033[31mSome checks failed; see above.\033[0m Logs: sudo docker compose logs --tail 50 bot\n'
  exit 1
fi
