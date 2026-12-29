#!/bin/sh
# Runs inside the one-shot "site" container (see dockerfile / docker-compose.yaml).
# Copies the freshly built website (/new) into the shared "site" volume as a new release,
# then points "current" at it in one atomic rename. nginx ("web") keeps serving the old
# release until that instant, so visitors never see the site go down.
set -eu
ROOT=/srv/site
ID="${RELEASE_ID:-$(date -u +%Y%m%d-%H%M%S)}"
case "$ID" in *[!A-Za-z0-9_-]*|"") echo "release-site: bad RELEASE_ID '$ID'" >&2; exit 2 ;; esac

mkdir -p "$ROOT/releases"
rm -rf "$ROOT/releases/.tmp-$ID"
cp -a /new "$ROOT/releases/.tmp-$ID"
echo "$ID" > "$ROOT/releases/.tmp-$ID/version.txt"   # the bot checks this to confirm it is live
rm -rf "$ROOT/releases/$ID"
mv "$ROOT/releases/.tmp-$ID" "$ROOT/releases/$ID"

ln -sfn "releases/$ID" "$ROOT/.current.tmp"
mv -T "$ROOT/.current.tmp" "$ROOT/current"          # the switch: atomic

# Keep the newest 3 releases (the live one is the newest).
ls -1 "$ROOT/releases" | grep -v '^\.' | sort | head -n -3 | while read -r old; do
  rm -rf "$ROOT/releases/$old"
done
echo "release-site: live release is $ID"
