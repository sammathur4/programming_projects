# Workspace conventions

## Hard rule: code lives here

All coding work — new projects, scripts, edits, generated code, deliverables —
happens inside this tree (`/media/saksham/phone data/programming_projects/`).
Do not create or edit code under `/home/saksham`, `/tmp`, or any other path
unless the user explicitly names that path. `/tmp/opencode` is only for
disposable runtime junk (logs, DB copies, test artifacts), never for
deliverables and never left behind.

## Default output directory

All files created for the user — documents, PRDs, plans, research, scripts, generated data, assets, and verification screenshots — belong under:

```
/media/saksham/phone data/programming_projects/
```

Put each file inside the project that owns it:

| Project | Path |
|---|---|
| UPSC app / PRDs / strategy | `upsc_app/` |
| Mission 2026 habit tracker | `mission2026/` |
| WhatsApp check-in bot | `whatsapp_bot/` |
| Subliminal video generator | `sub_gen/` |
| YouTube downloader | `yt_downloader/` |
| Other experiments | `side_projects/` |

Rules:

- Never create deliverables in `/home/saksham`, the filesystem root, or a project's `dist/`/`build/` output.
- Prefer the owning project's existing folder (`strategy/`, `docs/`, `notes/`, etc.) over creating a new top-level directory.
- Throwaway runtime files may go to `/tmp/opencode`, but they are not deliverables and must be cleaned up.
- If the right location is genuinely unclear, put the file in `programming_projects/side_projects/` and say so rather than writing outside the tree.
- Only write outside the tree when the user explicitly asks for that exact path or when editing tool configuration (for example `~/.config/opencode/`).

## Writing style

Always apply the `human-writing` skill to any prose you produce for the user —
blog posts, docs, READMEs, reports, PRDs, emails, notes. Load it before writing:
`.opencode/skills/human-writing/SKILL.md`. Code and code comments are exempt.

## Current deliverables

- UPSC UI/UX PRD: `upsc_app/strategy/PRD.md`
- Local YouTube recommender: `side_projects/yt_rec/`
