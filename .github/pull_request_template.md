<!--
Agent: fill in this template as the PR body. Follow the instruction in each
comment, then delete that comment. Delete optional sections that do not apply
rather than leaving them empty.
-->

## Intent

<!-- Agent: write one or two sentences on the overarching goal of this change: what it is for, not how it works. -->

**Door:** `two-way` | `one-way`
<!--
Agent: keep one value and delete the other.
`two-way`: cheap to reverse; ship it and change it if it is wrong.
`one-way`: expensive to undo (files stow adopts or overwrites in `$HOME`, anything `scripts/setup.sh` installs or deletes on a machine). Say under Why what makes it hard to undo.
-->

**Cleanup:** `none` | `needed` | `done`
<!--
Agent: keep one value and delete the others.
`none`: the change leaves no old path behind.
`needed`: a migration left something to delete later; fill in What to delete.
`done`: this PR already removes the leftovers.
-->

**What to delete:** <!-- Agent: list what to remove later and when it is safe to remove it. Delete this line unless Cleanup is `needed`. -->

## Why

<!-- Agent: explain the problem or need behind this change. Do not repeat the Summary. -->

## Summary

<!-- Agent: list what changed as short bullets, what the user notices first, then notable internals. -->

### May break machines

<!--
Agent: keep this heading only when the change can break an existing machine after it pulls: stow conflicts, removed or renamed files, shell startup, Homebrew packages. Say what
breaks, who it affects and how to fix it. Otherwise delete the heading and
this comment.
-->

## Evidence

<!--
Agent: show proof that it works, before and after: shell output showing the change working, stow dry-run output, a screenshot for prompt or theme changes. Include only
what you observed. Delete this section when nothing observable changed, and
say so under Testing.
-->

## Referenced issues and PRs

<!--
Agent: write `Closes #1234` for each issue this PR fixes, so merging closes
it, and `Part of #1234` for one it only partly fixes. A bare #1234 does not
close anything. Never write "does not close #N": GitHub still reads the
substring "close #N" as a closing keyword. Never invent an issue; delete this
section when there is none.
-->

## Testing

<!--
Agent: list each command you ran and each check you made by hand, with its
result (`fish -n` on changed fish files, `shellcheck` on changed scripts, `stow -n` for a dry run). Report failures and skipped checks plainly. When this PR
changes what an existing test expects, say why the old expectation was wrong.
-->

### New tests

No new tests needed.

<!--
Agent: keep the line above only when you added no long-lived tests. Otherwise
replace it with, for each new test, the behaviour it protects and why existing
tests do not cover it.
-->

### Variants checked

<!--
Agent: for security fixes only, list where else the same pattern could live
and what you found there. Otherwise delete this heading and this comment.
-->

## System changes

<!--
Agent: for non-trivial work, name the parts of the system this touches and
the risk to each; a diagram helps. Otherwise delete this section.
-->
