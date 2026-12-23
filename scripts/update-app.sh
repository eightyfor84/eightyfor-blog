#!/usr/bin/env bash
# Chronicle - upstream update
#
# Pull the latest Chronicle framework changes into this site while keeping the
# local data/ and .chronicle/ directories untouched.
#
# Template-generated sites do not have an `upstream` remote (and they are not
# forks). The default upstream URL is therefore used directly; no remote needs
# to exist. Override it once with CHRONICLE_UPSTREAM if needed:
#
#   CHRONICLE_UPSTREAM=https://github.com/you/your-template.git npm run update
#
# Strategy:
#   fetch upstream -> merge (theirs for code conflicts) -> restore data/ and
#   .chronicle/ from a temporary backup -> amend the merge commit.

set -euo pipefail

# Default target is the latest *release tag*: `main` may be ahead of the last
# release. Pass --force-latest to track the branch head instead (dev builds).
FORCE_LATEST=""
CHECK_ONLY=""
for arg in "$@"; do
  case "$arg" in
    --force-latest|--latest) FORCE_LATEST=1 ;;
    --check|--ping) CHECK_ONLY=1 ;;
  esac
done

DEFAULT_UPSTREAM_URL="https://github.com/vanvanhasnophi/chronicle.git"
UPSTREAM_URL="${CHRONICLE_UPSTREAM:-}"

if [ -z "$UPSTREAM_URL" ] && git remote get-url upstream >/dev/null 2>&1; then
  UPSTREAM_URL=$(git remote get-url upstream)
fi
if [ -z "$UPSTREAM_URL" ]; then
  UPSTREAM_URL="$DEFAULT_UPSTREAM_URL"
fi

RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BOLD='\033[1m'
NC='\033[0m'

say()     { echo -e "${2:-}$1${NC}"; }
success() { say "[ok] $1" "$GREEN"; }
warn()    { say "[warn] $1" "$YELLOW"; }
err()     { say "[error] $1" "$RED"; }

# Always keep these local. Both are backed up before the merge and restored
# after it, including when the upstream merge had conflicts.
# Everything the downstream owns: site data, local CMS state, and the
# presentation/dev material a site may have customised. None of it comes from
# upstream — the merge result is replaced with the local copy afterwards.
PROTECTED_DIRS=("data" ".chronicle" "docs" "demo" ".github/assets")
PROTECTED_FILES=("README.md" "README.zh.md" "NEXT-SESSION.md")

# Keep the only copy of local data until the update fully succeeds. Windows
# file locks can make rm -rf fail part-way; the previous trap then deleted the
# backup too, turning a display/cleanup error into irreversible data loss.
PRESERVE_BACKUP=1
RESTORE_STAGE=""
PRE_MERGE_REF=""
UPDATE_SETTLED=0
ROLLBACK_RESULT=0
rollback_update() {
  err "Update failed after merging; automatically rolling Git back to ${PRE_MERGE_REF}..."
  if [ -n "${PRE_MERGE_REF:-}" ] && git reset --hard "$PRE_MERGE_REF"; then
    # A reset restores tracked local data from the old commit; overlay the
    # backup as well for ignored/untracked local files and in-place edits.
    for d in "${PROTECTED_DIRS[@]}"; do
      if [ -d "$BACKUP_DIR/$d" ]; then
        mkdir -p "$(dirname "$d")"
        if ! cp -a "$BACKUP_DIR/$d/." "$d/"; then
          err "Git was rolled back, but restoring $d/ from $BACKUP_DIR/$d failed."
          return 1
        fi
      fi
    done
    for f in "${PROTECTED_FILES[@]}"; do
      if [ -f "$BACKUP_DIR/$f" ]; then
        if ! cp -a "$BACKUP_DIR/$f" "$f"; then
          err "Git was rolled back, but restoring $f from backup failed."
          return 1
        fi
      fi
    done
    success "Git rolled back to $PRE_MERGE_REF and local data restored from backup."
    return 0
  fi
  err "Automatic Git rollback failed. Local backup is intact at: $BACKUP_DIR"
  return 1
}
cleanup() {
  local code=$?
  if [ -n "${RESTORE_STAGE:-}" ] && [ -d "$RESTORE_STAGE" ]; then
    rm -rf "$RESTORE_STAGE" 2>/dev/null || true
  fi
  if [ "$code" -ne 0 ] && [ "$code" -ne 2 ] && [ "${UPDATE_SETTLED:-0}" != "1" ] && [ -n "${PRE_MERGE_REF:-}" ]; then
    rollback_update || true
  fi
  if [ -n "${BACKUP_DIR:-}" ] && [ -d "$BACKUP_DIR" ]; then
    if [ "$PRESERVE_BACKUP" = "1" ]; then
      warn "Update did not finish normally; local backup kept at: $BACKUP_DIR"
    else
      rm -rf "$BACKUP_DIR" 2>/dev/null || warn "Could not remove completed-update backup: $BACKUP_DIR"
    fi
  fi
  return $code
}
trap cleanup EXIT

REPO_ROOT=$(git rev-parse --show-toplevel 2>/dev/null) || {
  err "Not in a git repository. Run this from your Chronicle downstream repo."
  exit 1
}
cd "$REPO_ROOT"

# Uncommitted framework changes (data/ and .chronicle/ are handled separately).
EXCLUDE_PATHS=()
for d in "${PROTECTED_DIRS[@]}"; do
  EXCLUDE_PATHS+=(":!$d")
done
if [ -z "$CHECK_ONLY" ] && ! git diff-index --quiet HEAD -- . "${EXCLUDE_PATHS[@]}" 2>/dev/null; then
  warn "You have uncommitted changes outside data/ and .chronicle/."
  if [ ! -t 0 ]; then
    err "Refusing to continue non-interactively. Commit or stash these files, or run the command in a terminal."
    exit 1
  fi
  read -rp "       Continue anyway? [y/N] " answer
  [[ "${answer,,}" =~ ^y ]] || exit 0
fi

say ""
say "+------------------------------------------+" "$BOLD"
say "| Chronicle - upstream update              |" "$BOLD"
say "+------------------------------------------+" "$BOLD"
say ""
  say "-> Upstream: $UPSTREAM_URL"
  say "   mode: release tag by default (--force-latest tracks the branch head)"

# ── Proxy + connectivity ─────────────────────────────────────────────────
# Git does not read the Windows system proxy on its own, so a machine that
# browses through 127.0.0.1:7890 still fails every fetch. Resolve a proxy from
# env → git config → registry, apply it to every network command, and fail
# fast with a readable message instead of falling through to the branch head.
detect_proxy() {
  local candidate="${HTTPS_PROXY:-${https_proxy:-${HTTP_PROXY:-${http_proxy:-}}}}"
  if [ -z "$candidate" ]; then candidate=$(git config --get http.proxy 2>/dev/null || true); fi
  if [ -z "$candidate" ]; then candidate=$(git config --get https.proxy 2>/dev/null || true); fi
  if [ -z "$candidate" ] && command -v reg >/dev/null 2>&1; then
    local raw
    raw=$(reg query "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings" /v ProxyServer 2>/dev/null \
      | sed -n 's/.*ProxyServer[[:space:]]*REG_SZ[[:space:]]*//p' | tr -d '\r' | head -1 || true)
    if [ -n "$raw" ]; then
      case "$raw" in
        *http=*) raw=$(printf '%s' "$raw" | tr ';' '\n' | sed -n 's/^https*=//p' | head -1) ;;
      esac
      if [ -n "$raw" ]; then candidate="http://$raw"; fi
    fi
  fi
  printf '%s' "$candidate"
}

PROXY_URL=$(detect_proxy)
# A bare `host:port` is usually an HTTP proxy, but some setups (Clash on 7891,
# for example) expose SOCKS5 on that port. Retry through SOCKS5 when the HTTP
# attempt is refused instead of declaring the network dead.
PROXY_SOCKS=""
case "$PROXY_URL" in
  http://*|https://*) PROXY_SOCKS="socks5h://${PROXY_URL#*://}" ;;
esac

GIT_TIMEOUT=(-c http.lowSpeedLimit=1000 -c http.lowSpeedTime=20)
git_direct() { GIT_TERMINAL_PROMPT=0 git "${GIT_TIMEOUT[@]}" -c http.proxy= -c https.proxy= "$@"; }
git_proxy()  { local p="$1"; shift; GIT_TERMINAL_PROMPT=0 git "${GIT_TIMEOUT[@]}" -c "http.proxy=$p" -c "https.proxy=$p" "$@"; }

say "-> Checking connectivity..."

# One request doubles as the preflight and as the source of tags/branches.
# Direct first: a stale http.proxy in the repo/global config must not break an
# update that the network would otherwise allow.
REMOTE_REFS=""
CONN_MODE="direct"
if REMOTE_REFS=$(git_direct ls-remote --refs "$UPSTREAM_URL" 2>&1); then
  say "   direct connection"
elif [ -n "$PROXY_URL" ] && REMOTE_REFS=$(git_proxy "$PROXY_URL" ls-remote --refs "$UPSTREAM_URL" 2>&1); then
  CONN_MODE="proxy"
  say "   via proxy $PROXY_URL"
elif [ -n "$PROXY_SOCKS" ] && REMOTE_REFS=$(git_proxy "$PROXY_SOCKS" ls-remote --refs "$UPSTREAM_URL" 2>&1); then
  CONN_MODE="socks"
  say "   via SOCKS5 proxy $PROXY_SOCKS (HTTP proxy on that port did not answer)"
else
  err "Cannot reach $UPSTREAM_URL"
  err "   tried: direct${PROXY_URL:+, http proxy $PROXY_URL}${PROXY_SOCKS:+, socks5 proxy $PROXY_SOCKS}"
  printf '%s\n' "$REMOTE_REFS" | tail -4 | sed 's/^/   /'
  if [ -z "$PROXY_URL" ]; then
    err "No proxy configured. Set HTTPS_PROXY, or run: git config http.proxy http://127.0.0.1:7890"
  fi
  err "Aborting: nothing was changed."
  exit 1
fi

case "$CONN_MODE" in
  proxy) net() { git_proxy "$PROXY_URL" "$@"; } ;;
  socks) net() { git_proxy "$PROXY_SOCKS" "$@"; } ;;
  *)     net() { git_direct "$@"; } ;;
esac

# A link that passed the probe can still reset during the real fetch, so retry
# a couple of times; NET_LOG keeps the last error for the failure message.
NET_LOG=""
net_retry() {
  local attempts="$1"; shift
  local attempt=1
  while [ "$attempt" -le "$attempts" ]; do
    if NET_LOG=$("$@" 2>&1); then return 0; fi
    if [ "$attempt" -lt "$attempts" ]; then
      warn "network attempt $attempt/$attempts failed; retrying..."
      sleep 2
    fi
    attempt=$((attempt + 1))
  done
  return 1
}
success "Upstream reachable"

# --check / --ping: report what an update would pick, then stop. Read-only.
if [ -n "$CHECK_ONLY" ]; then
  say "-> Release tags (newest last):"
  printf '%s\n' "$REMOTE_REFS" | awk '{print $2}' | sed 's#^refs/tags/##' \
    | grep -E '^v?[0-9]+\.[0-9]+\.[0-9]+' | sort -V | tail -8 | sed 's/^/   /' || true
  say "-> Branches:"
  printf '%s\n' "$REMOTE_REFS" | awk '{print $2}' | sed -n 's#^refs/heads/##p' \
    | grep -E '^(main|master)$' | sed 's/^/   /' || true
  say "-> Check only: nothing was fetched or changed."
  exit 0
fi

# Fetch into FETCH_HEAD. No remote is created, so this works for a repo that
# was generated from a template and only has `origin` pointing at itself.
UPSTREAM_BRANCH=""
UPSTREAM_REF="FETCH_HEAD"
UPSTREAM_LABEL=""

if [ -z "$FORCE_LATEST" ]; then
  LATEST_TAG=$(printf '%s\n' "$REMOTE_REFS" \
    | awk '{print $2}' \
    | sed 's#^refs/tags/##' \
    | grep -E '^v?[0-9]+\.[0-9]+\.[0-9]+$' \
    | sort -V \
    | tail -1 || true)

  if [ -z "$LATEST_TAG" ]; then
    err "No release tag found at $UPSTREAM_URL."
    AVAILABLE=$(printf '%s\n' "$REMOTE_REFS" | awk '{print $2}' | sed 's#^refs/tags/##' | grep -E '^v' | sort -V | tail -5 || true)
    if [ -n "$AVAILABLE" ]; then
      say "   tags present: $(printf '%s' "$AVAILABLE" | tr '\n' ' ')"
    fi
    err "Refusing to fall back to the branch head. Use --force-latest to track it deliberately."
    exit 1
  fi

  say "-> Latest release tag: $LATEST_TAG"
  say "-> Fetching refs/tags/$LATEST_TAG..."
  if ! net_retry 3 net fetch --no-tags "$UPSTREAM_URL" "refs/tags/$LATEST_TAG"; then
    err "Fetching tag $LATEST_TAG failed:"
    printf '%s\n' "$NET_LOG" | tail -4 | sed 's/^/   /'
    exit 1
  fi
  UPSTREAM_LABEL="tag $LATEST_TAG"
  success "Fetched upstream $UPSTREAM_LABEL"
else
  say "-> --force-latest: tracking the branch head instead of a release tag"
  for candidate in main master; do
    if printf '%s\n' "$REMOTE_REFS" | grep -qE "refs/heads/$candidate[[:space:]]*$"; then
      UPSTREAM_BRANCH="$candidate"
      break
    fi
  done
  if [ -z "$UPSTREAM_BRANCH" ]; then
    err "Upstream has no main or master branch."
    exit 1
  fi
  say "-> Fetching $UPSTREAM_BRANCH..."
  if ! net_retry 3 net fetch --no-tags "$UPSTREAM_URL" "refs/heads/$UPSTREAM_BRANCH"; then
    err "Fetching $UPSTREAM_BRANCH failed:"
    printf '%s\n' "$NET_LOG" | tail -4 | sed 's/^/   /'
    exit 1
  fi
  UPSTREAM_LABEL="branch $UPSTREAM_BRANCH (latest code)"
  success "Fetched upstream/$UPSTREAM_BRANCH"
fi

CURRENT_BRANCH=$(git rev-parse --abbrev-ref HEAD)
if [ -n "$UPSTREAM_BRANCH" ] && [ "$CURRENT_BRANCH" != "$UPSTREAM_BRANCH" ]; then
  say "-> Switching from $CURRENT_BRANCH to $UPSTREAM_BRANCH..."
  if ! git checkout "$UPSTREAM_BRANCH" 2>/dev/null; then
    err "Cannot switch to $UPSTREAM_BRANCH. Commit or stash your changes first."
    exit 1
  fi
fi

UPSTREAM_COMMITS=$(git rev-list --count "HEAD..$UPSTREAM_REF" 2>/dev/null || echo 0)
if [ "$UPSTREAM_COMMITS" -eq 0 ]; then
  success "Already up to date (no new upstream commits)."
  exit 0
fi
say "-> $UPSTREAM_COMMITS upstream commit(s) to merge"

say ""
say "-> Backing up local directories..."
BACKUP_DIR=$(mktemp -d)
for d in "${PROTECTED_DIRS[@]}"; do
  if [ -d "$d" ]; then
    mkdir -p "$BACKUP_DIR/$(dirname "$d")"
    cp -r "$d" "$BACKUP_DIR/$(dirname "$d")/"
    success "$d/ backed up"
  else
    warn "$d/ not found - nothing to back up"
  fi
done
for f in "${PROTECTED_FILES[@]}"; do
  if [ -f "$f" ]; then
    cp "$f" "$BACKUP_DIR/"
    success "$f backed up"
  fi
done
for d in "${PROTECTED_DIRS[@]}"; do
  if [ -d "$d" ] && [ ! -d "$BACKUP_DIR/$d" ]; then
    err "Backup verification failed: $d/ was not copied."
    exit 1
  fi
done

PRE_MERGE_REF=$(git rev-parse HEAD)
say ""
say "-> Merging upstream/$UPSTREAM_BRANCH..."
if git merge "$UPSTREAM_REF" --no-edit --no-ff --allow-unrelated-histories -X theirs; then
  MERGE_OK=true
else
  MERGE_OK=false
fi

if [ "$MERGE_OK" = false ]; then
  warn "Merge had conflicts; taking upstream for framework files."
  # Resolve every remaining conflict in favour of upstream. data/ and
  # .chronicle/ are restored from backup below regardless.
  git ls-files -u | cut -f2 | sort -u | while IFS= read -r f; do
    git checkout --theirs -- "$f" 2>/dev/null && git add "$f" || git rm -f "$f" 2>/dev/null || true
  done
  if ! GIT_EDITOR=true git merge --continue 2>/dev/null && ! git commit --no-edit 2>/dev/null; then
    err "Could not complete the merge."
    git status --short | head -20
    git merge --abort
    exit 1
  fi
fi
success "Framework merge complete"

say ""
say "-> Restoring local data..."
for d in "${PROTECTED_DIRS[@]}"; do
  # Drop whatever the merge brought in, then restore the local copy (if any).
  git rm -rf --cached --quiet "$d"/ 2>/dev/null || true
  if [ -d "$BACKUP_DIR/$d" ]; then
    # Copy from backup into a verified sibling first. Only swap after the copy
    # succeeded, so a failed/removed rm can never leave the local data gone.
    RESTORE_STAGE="${d}.update-restore-$$"
    RESTORE_OLD="${d}.update-old-$$"
    rm -rf "$RESTORE_STAGE" "$RESTORE_OLD" 2>/dev/null || true
    if ! cp -r "$BACKUP_DIR/$d" "$RESTORE_STAGE"; then
      err "Could not stage restored $d/ from $BACKUP_DIR/$d. Original backup is intact."
      exit 1
    fi
    if [ -e "$d" ]; then
      if ! mv "$d" "$RESTORE_OLD"; then
        err "Could not set aside merged $d/. Local backup is intact at $BACKUP_DIR/$d."
        exit 1
      fi
      if ! mv "$RESTORE_STAGE" "$d"; then
        mv "$RESTORE_OLD" "$d" 2>/dev/null || warn "Could not roll back $d/. Restored copy is at $RESTORE_STAGE and backup at $BACKUP_DIR/$d."
        err "Could not move restored $d/ into place. Local backup is intact."
        exit 1
      fi
      RESTORE_STAGE=""
      if ! rm -rf "$RESTORE_OLD" 2>/dev/null; then
        warn "Restored $d/ successfully, but the merged copy remains at $RESTORE_OLD; remove it after closing file locks."
      fi
    else
      if ! mv "$RESTORE_STAGE" "$d"; then
        err "Could not move restored $d/ into place. Local backup is intact at $BACKUP_DIR/$d."
        exit 1
      fi
      RESTORE_STAGE=""
    fi
    if git check-ignore -q "$d" 2>/dev/null; then
      success "$d/ restored (untracked, as upstream intends)"
    else
      git add "$d"/
      success "$d/ restored"
    fi
  else
    if [ -e "$d" ]; then
      RESTORE_OLD="${d}.update-discard-$$"
      if mv "$d" "$RESTORE_OLD" 2>/dev/null; then
        rm -rf "$RESTORE_OLD" 2>/dev/null || warn "Upstream-only $d/ was removed from the working tree but remains at $RESTORE_OLD."
        say "-> $d/ not present locally, upstream copy dropped"
      else
        warn "Upstream-only $d/ could not be removed and remains at $d/; no local copy existed."
      fi
    else
      say "-> $d/ not present locally, upstream copy already absent"
    fi
  fi
done
for f in "${PROTECTED_FILES[@]}"; do
  git rm --cached --quiet "$f" 2>/dev/null || true
  if [ -f "$BACKUP_DIR/$f" ]; then
    cp "$BACKUP_DIR/$f" "$f"
    git add "$f" 2>/dev/null || true
    success "$f restored"
  elif [ -f "$f" ]; then
    rm -f "$f" 2>/dev/null || warn "Upstream-only $f could not be removed; no local copy existed."
    if [ ! -f "$f" ]; then say "-> $f not present locally, upstream copy dropped"; fi
  fi
done


# ── Version validation + migration chain ────────────────────────────────
# Pre-written and ordered: content-model migration first, then the plugin
# config split. Each step only runs when its precondition still holds, so a
# second update is a no-op.
say ""
say "-> Checking data version..."
LOCAL_MODEL=$(grep -E '^contentModel:[[:space:]]*[0-9]+' data/site.yml 2>/dev/null | grep -oE '[0-9]+' | head -1)
LOCAL_MODEL="${LOCAL_MODEL:-0}"
say "-> data contentModel: $LOCAL_MODEL (code expects 1)"

if [ "$LOCAL_MODEL" -lt 1 ]; then
  say "-> Migrating data to content model 1 (a backup of data/ is written first)"
  if npm run migrate:v4; then
    success "content model migration done"
  else
    warn "content model migration failed — review data/ before committing"
  fi
else
  success "content model already current"
fi

if [ -f data/friends.yml ] || [ -f data/collections.yml ] || [ -f data/friends.json ] || [ -f data/collections.json ]; then
  say "-> Splitting plugin config/content files"
  if node scripts/migrate-plugin-configs.mjs; then
    success "plugin config split done"
  else
    warn "plugin config split failed — review data/plugins/"
  fi
else
  success "plugin config already split"
fi

# Keep the protected dirs correct in the merge commit itself.
git commit --amend --no-edit >/dev/null 2>&1 || warn "Could not amend the merge commit; review git status."

say ""
say "-> Installing refreshed dependencies..."
if npm install; then
  success "dependencies installed; restart services normally"
else
  warn "Partial success: framework update, migrations and git commit completed, but npm install failed."
  say "-> Git state is updated; dependencies were not refreshed. Fix the npm error and run npm install before restarting services."
  UPDATE_SETTLED=1
  exit 2
fi

UPDATE_SETTLED=1
PRESERVE_BACKUP=0
say ""
say "+------------------------------------------+" "$GREEN"
say "| Update complete                          |" "$GREEN"
say "+------------------------------------------+" "$GREEN"
say ""
say "Framework updated to upstream."
say "data/ and .chronicle/ are your local versions."
say ""
say "Review framework changes:"
say "  git log ${PRE_MERGE_REF}..HEAD --oneline -- . ':!data' ':!.chronicle'"
