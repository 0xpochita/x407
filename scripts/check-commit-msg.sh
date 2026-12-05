#!/bin/sh
msg=$(cat "$1")

if printf '%s' "$msg" | grep -qiE 'claude|anthropic|co-authored-by:.*(ai|bot)|generated with'; then
  echo "commit-msg: AI/agent mentions not allowed in commit messages." >&2
  exit 1
fi

if ! printf '%s' "$msg" | head -1 | grep -qE '^(feat|fix|chore|docs|refactor|perf|test|ci|build|style|revert)(\([a-z0-9-]+\))?!?: .+'; then
  echo "commit-msg: use Conventional Commits, e.g. 'feat: add login page'." >&2
  exit 1
fi
