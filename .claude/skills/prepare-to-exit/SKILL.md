---
name: prepare-to-exit
description: Checkpoint the session and prepare to exit. Commit only your own paths on main, check what you changed, push, make the plans and the hand-over true, put every leftover into a plan, close what you started, clean the scratch, report, then print the BYE / OOPS banner. User-invoked only.
disable-model-invocation: true
---

# Prepare to exit

Taken from the Wildshard repo-kit on 28 December 2026 and fitted to this
repo. Execute in order; don't paraphrase or shortcut.

## What is different here

- **Everything goes on `main`.** No feature branches. Several agents may
  work in clones of their own; the shared checkout is only for commits
  that are ready.
- **This repo is public.** Before every push read the diff for private
  paths, addresses, names of machines, tokens and agents' internal IDs.
- **No git hooks and no journal.** Nothing checks a commit for you, so
  step 2 is yours to run.
- **A release pushes `main` by itself.** Don't push while one is going
  online.

## Steps

1. **Commit only your paths.** `git status`: list exactly which paths you
   and your subagents wrote this session. New files: `git add path/new`
   first. Then commit with a subject, a why, the paths after `--`, and
   one last line `Assisted-by: Claude:<actual model>`. Never
   `git add -A`, `git commit -a` or a bare `git commit`. Never a
   `Co-Authored-By:` for an AI. `git show --stat HEAD` must list only
   your paths; if it doesn't, stop and say so.
   A file with somebody else's changes in it: ask them to commit first,
   or leave yours uncommitted and say so in the report.
2. **Check what you changed.** Rust: `cargo clippy` and `cargo test` for
   the crates you touched. TypeScript: the types and the tests of the
   folders you touched. Docs only: the links. Red on your commit: fix it
   forward with a new commit, never by rewriting a pushed one.
3. **Push.** `git push origin main`. Rejected: `git fetch origin`, then
   `git merge origin/main` (never rebase or stash a shared `main`), then
   push again. `git log origin/main..main` empty means shipped. An
   unpushed commit of yours at exit is an OOPS.
4. **The release is whole.** If this session put something online: the
   page and the multiplayer server show the same new version, the
   release's notes are on `main`, and the way back is written in them.
   Half online is an OOPS.
5. **Plans and hand-over tell the truth.** The live plan
   (`docs/engine-<version>.md`), `docs/DONE.md` and `NEXT.md` say what is
   true now, rewritten, not appended. A box in `docs/DONE.md` is ticked
   only with its proof beside it.
6. **Leftover work: build it, or it is an open item of a plan.** What
   this session found, deferred or didn't finish is built now, or it
   becomes an open item, with what "done" means, in the live plan it
   belongs to. A commit body, a subagent's report, a memory note or a
   chat message is a RECORD, not a QUEUE. This is the step most likely to
   be skipped because everything *looks* clean; it is a banner
   precondition.
7. **Close what you started; empty your scratch.** Every process you
   started, by its number, looked at first: servers, headless browsers,
   simulators, watchers, scheduled jobs, jobs on other machines. Never by
   a name pattern, and never one that somebody else owns. Then delete
   your scratch with literal paths: trial builds, copies of worlds,
   clones whose commits are on `main` and which no other clone reads
   from. Keep pictures, films and numbers that a doc points to. Never
   delete Claude's or Codex's session logs.
8. **Agents and clones.** Don't kill running subagents to exit. List
   every agent still alive and what it holds. Work that nobody will
   finish is an OOPS.
9. **Memory.** What the next session must know and the repo doesn't
   record (a rule of the owner's, a tool's trap, a decision's why) goes
   into this project's memory folder, with a line in `MEMORY.md`.
10. **Report**, then the banner. The report names: commits (SHAs, one
    line each), check results, what is online, what is left local, every
    live agent, plans that changed, leftovers and the plan items that
    hold them, processes closed and scratch left, so that the owner knows
    whether it is safe to close.

Guardrails: never `git push --force`, never rewrite pushed or shared
history, never `git stash` / `checkout` / `restore` / `reset` files you
didn't author: other agents' dirty and staged files are theirs.
Don't
`AskUserQuestion` on the way out: the banner is the answer.

## Last step: the sign-off banner

End your final message, after the report, with one of the two banners
below, copied exactly, inside a fenced code block. Nothing follows it:
no sign-off prose, no further tool calls.

Print one however the run went. Jake reads from across the room, by
the banner's outline, whether this skill ran, and a run that ends
without a banner looks like a session that never ran it. A failed
checkpoint switches the banner to OOPS; it doesn't remove it.

The two banners answer **one** question — not "did the git commands succeed" but:

> **Is it safe to KILL this pane right now?**

- **BYE — safe to close.** Your work is committed on `main` and pushed, the checks for what you changed are
  green, no release is half online, the processes you started are closed, your scratch is emptied, and every
  finding or deferral of this session is built or is an open item of a live plan. A BYE is a claim that
  nothing here will be lost.
- **OOPS — do NOT close.** Any of these, and they weigh the same:
  1. **Something is wrong.** A gate is red on HEAD, a push is refused, a stranded commit with no queued reason —
     or you simply **don't know** whether it's sound. Uncertainty is an OOPS: the banner is a safety signal, so
     it fails *loud*, not *optimistic*.
  2. **Leftover work has no queue.** Something this session ruled, found or deferred lives only in a commit
     body, a journal line, a subagent report, a memory note or a chat message. Build it, or make it an open item of a plan,
     and *then* BYE; if you cannot, OOPS and name it.
  3. **The session is half-built.** Run too early — mid-implementation, an agent mid-round with uncommitted
     edits that nobody else will finish, a feature wired but unreachable, a server still running. **A clean
     `git status` does NOT mean done.** Ask it straight: *if this pane were killed right now, would anything be
     left half-implemented?* If yes → **OOPS**, and the report names exactly what's half-done and where to
     resume.

Never print BYE over either case — a BYE on a half-finished session is a false green, and it is the *report*,
not the banner, that carries the detail.

Both banners are fixed signals and only work if they never change. Copy
them character for character: no restyling, no personal touches, no run
summary inside the box. They differ in outline on purpose, so Jake can
tell them apart from a distance.

**BYE — checkpoint clean:**

```
   ┌──────────────────────────────────────────────────────────────┐
   │  ██████╗ ██╗   ██╗███████╗██╗                                │
   │  ██╔══██╗╚██╗ ██╔╝██╔════╝██║  prepare-to-exit is complete.  │
   │  ██████╔╝ ╚████╔╝ █████╗  ██║  committed - verified - pushed │
   │  ██╔══██╗  ╚██╔╝  ██╔══╝  ╚═╝                                │
   │  ██████╔╝   ██║   ███████╗██╗  you may close this session.   │
   │  ╚═════╝    ╚═╝   ╚══════╝╚═╝                                │
   └──────────────────────────────────────────────────────────────┘
```

**OOPS — prepare-to-exit ran, but this session is NOT safe to close:**

```
   ╔═════════════════════════════════════════════════════════════════════╗
   ║   ██████╗  ██████╗ ██████╗ ███████╗                                 ║
   ║  ██╔═══██╗██╔═══██╗██╔══██╗██╔════╝  prepare-to-exit ran, but       ║
   ║  ██║   ██║██║   ██║██████╔╝███████╗  this session is NOT done.      ║
   ║  ██║   ██║██║   ██║██╔═══╝ ╚════██║                                 ║
   ║  ╚██████╔╝╚██████╔╝██║     ███████║  something is red or half-done  ║
   ║   ╚═════╝  ╚═════╝ ╚═╝     ╚══════╝  read the report; DON'T close.  ║
   ╚═════════════════════════════════════════════════════════════════════╝
```
