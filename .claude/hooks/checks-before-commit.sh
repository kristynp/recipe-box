#!/bin/sh
# Claude Code PreToolUse hook (Bash). Before any `git commit`, run the checks CLAUDE.md
# requires (test, typecheck, lint) in the project. If one fails, exit 2 so Claude
# Code blocks the commit and shows Claude the failure. Other commands pass straight through.
# This hook fails open (if python3 is missing or the input can't be read, the commit goes
# ahead): it's a convenience. Privacy is enforced by the git hooks in .githooks/ and by CI.

input=$(cat)
is_commit=$(printf '%s' "$input" | python3 -I -c '
import json, re, sys
cmd = json.load(sys.stdin).get("tool_input", {}).get("command", "")
# "git commit", also with options before it such as "git -C dir commit" or "git -c k=v commit".
print("yes" if re.search(r"(^|[\s;&|(])git(\s+-[cC]\s+\S+)*\s+commit\b", cmd) else "no")
')
[ "$is_commit" = "yes" ] || exit 0

cd "${CLAUDE_PROJECT_DIR:-.}" || exit 0
if ! command -v npm >/dev/null 2>&1; then
  export NVM_DIR="$HOME/.nvm"
  # shellcheck disable=SC1091
  [ -s "$NVM_DIR/nvm.sh" ] && . "$NVM_DIR/nvm.sh" >/dev/null
fi

for check in test typecheck lint; do
  if ! out=$(npm run "$check" 2>&1); then
    echo "Commit blocked: npm run $check failed. Fix it, then commit again." >&2
    printf '%s\n' "$out" | tail -n 40 >&2
    exit 2
  fi
done
exit 0
