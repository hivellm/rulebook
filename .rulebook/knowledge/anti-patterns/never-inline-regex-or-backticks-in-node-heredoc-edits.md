# Never inline regex escapes or backticks in node heredoc edits

**Category**: tooling
**Tags**: none

## Description

Anti-pattern: editing TS/MD via `node - <<'EOF'` with JS template literals. `\d` inside a template literal becomes `d`, so regexes like `/^\d{4}$/` silently lose their escapes, and shell-quoted variants (`node -e "..."`) expand backticks. Use the Edit tool for any replacement containing backslashes or backticks; keep heredoc scripts for plain-text swaps, and grep the result.
