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
PROTECTED_DIRS=("data" ".chronicle")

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
  read -rp "       Continue anyway? [y/N] " answer
  [[ "${answer,,}" =~ ^y ]] || exit 0
fi

say ""
say "+------------------------------------------+" "$BOLD"
say "| Chronicle - upstream update              |" "$BOLD"
say "+------------------------------------------+" "$BOLD"
say ""
say "-> Upstream: $UPSTREAM_URL"

# Fetch into FETCH_HEAD. No remote is created, so this works for a repo that
# was generated from a template and only has `origin` pointing at itself.
UPSTREAM_BRANCH=""
for candidate in main master; do
  if git fetch --no-tags "$UPSTREAM_URL" "$candidate" >/dev/null 2>&1; then
    UPSTREAM_BRANCH="$candidate"
    break
  fi
done
if [ -z "$UPSTREAM_BRANCH" ]; then
  err "Could not fetch main or master from $UPSTREAM_URL"
  err "Check the network and the upstream URL."
  exit 1
fi
UPSTREAM_REF="FETCH_HEAD"
success "Fetched upstream/$UPSTREAM_BRANCH"

CURRENT_BRANCH=$(git rev-parse --abbrev-ref HEAD)
if [ "$CURRENT_BRANCH" != "$UPSTREAM_BRANCH" ]; then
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
    cp -r "$d" "$BACKUP_DIR/"
    success "$d/ backed up"
  else
    warn "$d/ not found - nothing to back up"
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
  fi
done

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
