#!/usr/bin/env bash
# Night guard (the owner's order of 2026-12-31, D-763): the PermissionRequest hook, run when Claude Code is about to open a
# permission window — for the session and for its subagents. While the file .claude/state/owner-away exists (a folder outside git), nobody
# is there to answer: the window is answered at once with "deny" and what to do instead. Without the file it prints nothing and the window
# opens as always. It never answers "allow". Bash alone, no Python: at night nothing else may have to start first.
[ -e "${CLAUDE_PROJECT_DIR:-.}/.claude/state/owner-away" ] || exit 0
printf '%s\n' '{"hookSpecificOutput":{"hookEventName":"PermissionRequest","decision":{"behavior":"deny","message":"The owner is away. Do not retry. Find another allowed way that is just as safe, or write it down and take the next item."}}}'
