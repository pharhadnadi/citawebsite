#!/usr/bin/env bash
# Create or update the Telegram bot's settings file, /etc/cita-bot/env (secrets: root only).
# Asks a few questions; press Enter to keep the value shown in [brackets].
#
#   cd /home/cita/citawebsite
#   sudo ./setup-bot-env.sh
#
# Then run  sudo ./fix-permissions.sh  (it also restarts the bot with the new settings).
# More users can be added later from Telegram by the admin: /adduser or the "Allow" button.
set -euo pipefail

[ "$(id -u)" -eq 0 ] || exec sudo -- "$0" "$@"

ENV_DIR=/etc/cita-bot
ENV_FILE=$ENV_DIR/env
REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

ok()   { printf '  \033[32m✔\033[0m %s\n' "$*"; }
warn() { printf '  \033[33m!\033[0m %s\n' "$*"; }
step() { printf '\n\033[1m%s\033[0m\n' "$*"; }

# current value of KEY in the existing file (empty if none)
cur() { [ -f "$ENV_FILE" ] && sed -n "s/^$1=//p" "$ENV_FILE" | tail -n1 || true; }

ask() {  # ask VAR "question" "default"
  local __var=$1 q=$2 def=${3-} ans
  if [ -n "$def" ]; then read -r -p "  $q [$def]: " ans; else read -r -p "  $q: " ans; fi
  printf -v "$__var" '%s' "${ans:-$def}"
}

is_ids() { [[ "$1" =~ ^[0-9]+(,[0-9]+)*$ ]]; }

echo "Bot settings file: $ENV_FILE"
[ -f "$ENV_FILE" ] && echo "(it exists; Enter keeps the current values)"

# ---- 1. token
step "1. Telegram bot token (from @BotFather)"
OLD_TOKEN="$(cur TELEGRAM_BOT_TOKEN)"
[ "$OLD_TOKEN" = "123456:replace-me" ] && OLD_TOKEN=""
while :; do
  if [ -n "$OLD_TOKEN" ]; then
    read -r -s -p "  Token (hidden; Enter keeps the current one ending …${OLD_TOKEN: -4}): " TOKEN; echo
    TOKEN="${TOKEN:-$OLD_TOKEN}"
  else
    read -r -s -p "  Token (hidden): " TOKEN; echo
  fi
  TOKEN="$(printf '%s' "$TOKEN" | tr -d '[:space:]')"
  if [[ ! "$TOKEN" =~ ^[0-9]+:[A-Za-z0-9_-]{30,}$ ]]; then
    warn "That doesn't look like a bot token (it looks like 123456789:AAH...). Try again."; continue
  fi
  # Check it with Telegram. The token goes in curl's config on stdin, not on the command line.
  if command -v curl >/dev/null; then
    RESP="$(printf 'url = "https://api.telegram.org/bot%s/getMe"\n' "$TOKEN" | curl -s -m 15 -K - || true)"
    if printf '%s' "$RESP" | grep -q '"ok":true'; then
      ok "Token works: @$(printf '%s' "$RESP" | sed -n 's/.*"username":"\([^"]*\)".*/\1/p')"
    elif [ -z "$RESP" ]; then
      warn "Could not reach Telegram to check the token (no internet?). Keeping it anyway."
    else
      warn "Telegram rejected this token. Copy it again from @BotFather."; continue
    fi
  else
    warn "curl is not installed, so the token was not checked with Telegram."
  fi
  break
done

# ---- 2. admin
step "2. Main admin (can add and remove other bot users)"
echo "  Telegram user ID: message @userinfobot in Telegram to get it."
OLD_ADMIN="$(cur ADMIN_IDS)"
OLD_ALLOWED="$(cur ALLOWED_USER_IDS)"
[ "$OLD_ALLOWED" = "111111111" ] && OLD_ALLOWED=""
DEF_ADMIN="${OLD_ADMIN:-${OLD_ALLOWED%%,*}}"
while :; do
  ask ADMIN "Admin's Telegram ID (several: separate with commas)" "$DEF_ADMIN"
  ADMIN="$(printf '%s' "$ADMIN" | tr -d '[:space:]')"
  is_ids "$ADMIN" && break
  warn "Numbers only, like 5283906586."
done

# ---- 3. other users fixed on the server (optional)
step "3. Other users set on the server (optional)"
echo "  Usually leave this empty: the admin adds people from Telegram with /adduser."
echo "  People listed here can manage website content, and can only be removed by editing this file."
DEF_OTHERS="$(printf '%s' "$OLD_ALLOWED" | tr ',' '\n' | grep -vxF -f <(printf '%s' "$ADMIN" | tr ',' '\n') | paste -sd, - || true)"
while :; do
  ask OTHERS "Other Telegram IDs (comma separated, or empty)" "$DEF_OTHERS"
  OTHERS="$(printf '%s' "$OTHERS" | tr -d '[:space:]')"
  [ "$OTHERS" = "-" ] && OTHERS=""
  [ -z "$OTHERS" ] || is_ids "$OTHERS" && break
  warn "Numbers separated by commas, or leave empty (type - to clear the current list)."
done
ALLOWED="$ADMIN${OTHERS:+,$OTHERS}"

# ---- 4. the rest
step "4. Other settings (Enter keeps the default)"
ask MODEL    "AI model"                          "$(cur OLLAMA_MODEL | grep . || echo qwen3:1.7b)"
ask TIMEZONE "Time zone"                         "$(cur TIMEZONE | grep . || echo Asia/Kuala_Lumpur)"
ask GIT_PUSH "Push each change to GitHub? (true/false)" "$(cur GIT_PUSH | grep . || echo false)"
[ "$GIT_PUSH" = "true" ] || GIT_PUSH=false
ask GIT_AUTHOR "Name on the bot's git commits"   "$(cur GIT_AUTHOR | grep . || echo 'CITA Bot <cita-bot@cita.unitar.my>')"
GIT_AUTHOR="$(printf '%s' "$GIT_AUTHOR" | sed -e 's/^["'\'']//' -e 's/["'\'']$//')"
case "$GIT_AUTHOR" in
  *"<"*"@"*">"*) ;;                                              # Name <email>: fine
  *@*) GIT_AUTHOR="CITA Bot <$GIT_AUTHOR>" ;;                    # just an email
  *) GIT_AUTHOR="${GIT_AUTHOR:-CITA Bot} <cita-bot@cita.unitar.my>" ;;  # just a name
esac

# ---- write (only root can read it: the token controls the bot)
step "5. Saving"
mkdir -p "$ENV_DIR"
chmod 700 "$ENV_DIR"
if [ -f "$ENV_FILE" ]; then
  cp -p "$ENV_FILE" "$ENV_FILE.bak"
  ok "Old file kept as $ENV_FILE.bak"
fi
umask 077
TMP="$(mktemp "$ENV_DIR/.env.XXXXXX")"
cat > "$TMP" <<EOF
# CITA Telegram bot settings. Created by setup-bot-env.sh on $(date '+%Y-%m-%d %H:%M').
# Keep this file secret (root only). Never commit it. Re-run setup-bot-env.sh to change it.
TELEGRAM_BOT_TOKEN=$TOKEN
# The admin can add/remove bot users from Telegram (/users, /adduser, /removeuser).
ADMIN_IDS=$ADMIN
# Always allowed (admin included). Users added from Telegram are stored by the bot, not here.
ALLOWED_USER_IDS=$ALLOWED
OLLAMA_MODEL=$MODEL
TIMEZONE=$TIMEZONE
GIT_PUSH=$GIT_PUSH
GIT_AUTHOR=$GIT_AUTHOR
EOF
chown root:root "$TMP"
chmod 600 "$TMP"
mv "$TMP" "$ENV_FILE"
ok "Saved $ENV_FILE (root only, mode 600)"
echo "  Admin: $ADMIN    Always allowed: $ALLOWED    Model: $MODEL"

# ---- next steps
step "Next"
if [ -x "$REPO/fix-permissions.sh" ]; then
  read -r -p "  Run fix-permissions.sh now (fixes permissions and restarts the bot)? [Y/n]: " go
  if [[ ! "${go:-y}" =~ ^[Nn] ]]; then
    exec "$REPO/fix-permissions.sh"
  fi
fi
echo "  Restart the bot to use the new settings:  cd $REPO && sudo docker compose up -d --force-recreate bot"
if [ "$MODEL" != "qwen3:1.7b" ]; then
  echo "  New AI model: download it once with  sudo docker compose exec ollama ollama pull $MODEL"
fi
