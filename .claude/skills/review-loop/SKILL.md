---
name: review-loop
description: Build a change in Recipe Box with the write → review → fix loop - the implementer agent writes it, the code-reviewer agent reviews it, and findings go back to the implementer until the reviewer approves. Use for any change bigger than a small fix, or when the user asks for the review loop.
---

# Review loop

You (the main agent) are the orchestrator. Subagents can't message each other, so you carry the messages between them. Keep the user informed with one short line per step.

## 1. Define the task

Before spawning anything, write down:
- **Task**: one scoped change, in a sentence or two.
- **Acceptance criteria**: a short checklist the reviewer can verify, including which tests must exist.
- **Out of scope**: anything nearby that should not be touched.

If the task is ambiguous in a way that changes what gets built, ask the user first. If it's too big for one review (more than about 5 files or several unrelated pieces), split it and run the loop once per piece.

## 2. Implement

Spawn the `implementer` agent with the task, acceptance criteria and out-of-scope list. Wait for its SUMMARY / FILES / CHECKS / NOTES report.

## 3. Review

Spawn the `code-reviewer` agent with the same task and acceptance criteria, plus the implementer's NOTES. Don't pass on the implementer's opinion of its own work: the reviewer should judge the code fresh.

## 4. Iterate

- **APPROVE** → go to step 5.
- **CHANGES_REQUESTED** → send the BLOCKING findings (and any suggestions worth taking) to the **same** implementer with SendMessage, so it keeps its context. Then send the fix report back to the **same** reviewer with SendMessage for a re-review.
- **Disagreement**: if the implementer pushes back on a finding, decide it yourself using CLAUDE.md. If it's a real judgment call about what the user wants, ask the user.
- **Limit**: stop after 3 review rounds. If it still isn't approved, report to the user what's unresolved and ask how to proceed, rather than looping forever.

## 5. Report to the user

Summarize in a few lines:
- what was built and which files changed
- how many review rounds it took, and the most useful finding the reviewer caught
- that tests, typecheck and lint pass (run them yourself once to confirm, rather than trusting the reports)
- any suggestions that were skipped, and anything the user should decide

Don't commit unless the user asks.
