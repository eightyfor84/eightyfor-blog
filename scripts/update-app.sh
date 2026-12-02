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
for arg in "$@"; do
  case "$arg" in
    --force-latest|--latest) FORCE_LATEST=1 ;;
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

cleanup() {
  if [ -n "${BACKUP_DIR:-}" ] && [ -d "$BACKUP_DIR" ]; then
    rm -rf "$BACKUP_DIR"
  fi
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
if ! git diff-index --quiet HEAD -- . "${EXCLUDE_PATHS[@]}" 2>/dev/null; then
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

# Fetch into FETCH_HEAD. No remote is created, so this works for a repo that
# was generated from a template and only has `origin` pointing at itself.
UPSTREAM_BRANCH=""
UPSTREAM_REF="FETCH_HEAD"
UPSTREAM_LABEL=""

if [ -z "$FORCE_LATEST" ]; then
  say "-> Resolving the latest release tag from $UPSTREAM_URL..."

  LATEST_TAG=$(git ls-remote --tags --refs "$UPSTREAM_URL" 2>/dev/null \
    | awk '{print $2}' \
    | sed 's#^refs/tags/##' \
    | grep -E '^v?[0-9]+\.[0-9]+\.[0-9]+$' \
    | sort -V \
    | tail -1)
  if [ -n "$LATEST_TAG" ]; then
    say "-> Latest release tag: $LATEST_TAG"
    say "-> Fetching refs/tags/$LATEST_TAG..."

    if git fetch --no-tags "$UPSTREAM_URL" "refs/tags/$LATEST_TAG" >/dev/null 2>&1; then
      UPSTREAM_LABEL="tag $LATEST_TAG"
      success "Fetched upstream $UPSTREAM_LABEL"
    else
      LATEST_TAG=""
    fi
  fi
fi

if [ -z "$UPSTREAM_LABEL" ]; then
  if [ -n "$FORCE_LATEST" ]; then
    say "-> --force-latest: tracking the branch head instead of a release tag"
  else
    warn "No release tag found; falling back to the branch head"
  fi

  for candidate in main master; do
    if git fetch --no-tags "$UPSTREAM_URL" "$candidate" >/dev/null 2>&1; then
      UPSTREAM_BRANCH="$candidate"
      break
    fi
  done
  if [ -z "$UPSTREAM_BRANCH" ]; then
    err "Could not fetch a release tag, main or master from $UPSTREAM_URL"
    err "Check the network and the upstream URL."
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
  rm -rf "$d"/
  if [ -d "$BACKUP_DIR/$d" ]; then
    cp -r "$BACKUP_DIR/$d" "$d"
    if git check-ignore -q "$d" 2>/dev/null; then
      success "$d/ restored (untracked, as upstream intends)"
    else
      git add "$d"/
      success "$d/ restored"
    fi
  else
    say "-> $d/ not present locally, upstream copy dropped"
  fi
done
for f in "${PROTECTED_FILES[@]}"; do
  git rm --cached --quiet "$f" 2>/dev/null || true
  if [ -f "$BACKUP_DIR/$f" ]; then
    cp "$BACKUP_DIR/$f" "$f"
    git add "$f" 2>/dev/null || true
    success "$f restored"
  elif [ -f "$f" ]; then
    rm -f "$f"
    say "-> $f not present locally, upstream copy dropped"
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
say "+------------------------------------------+" "$GREEN"
say "| Update complete                          |" "$GREEN"
say "+------------------------------------------+" "$GREEN"
say ""
say "Framework updated to upstream."
say "data/ and .chronicle/ are your local versions."
say ""
say "Review framework changes:"
say "  git log ${PRE_MERGE_REF}..HEAD --oneline -- . ':!data' ':!.chronicle'"

