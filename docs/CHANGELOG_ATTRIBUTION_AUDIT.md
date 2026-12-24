# Changelog attribution audit — October 1, 2026

## Scope and evidence

The audit checked all **282 existing changelog commit references** and **87 entries with coding attribution** against local Git commit messages. One commit absent locally was retrieved from GitHub by its full SHA. GitHub returned HTTP 422 for the nonexistent `70aa6988cdd2e5cbe7109c500a065cd7cc980f34` reference.

The [per-entry audit manifest](CHANGELOG_ATTRIBUTION_AUDIT.json) preserves original model/tool claims, corrected commit references, retained attribution, and the supporting commit-message lines. This manifest is an audit record: its previous values are not endorsed runtime facts.

## Corrections

| Entry                           | Previous reference              | Correct implementation reference                                   |
| ------------------------------- | ------------------------------- | ------------------------------------------------------------------ |
| Critical browser test migration | `39e89a34` (telemetry changes)  | `f4ef742a` (explicit migration description and removed unit suite) |
| Anti-slop installation          | `c7377474` (analytics snapshot) | `147052bc` (tooling installation)                                  |
| Separate AI-tool cards          | `d794dac6`                      | `e70c5e57` (landed tool-card implementation)                       |
| E2E and monitor resilience      | `90df6244`                      | `da6062ad` (landed resilience implementation)                      |

Dates for these four entries now use the implementation commit date. The missing visual-edition reference and the Tokenization dashboard's unrelated analytics-formatting reference no longer produce verified commit links. Their historical descriptions remain visible with an explicit verification limitation.

Of the 87 existing attribution records, **48 have model-family evidence** and **34 have coding-tool evidence** in commit attribution lines. **39 lack both** and now show “Not recorded.” One explicitly recorded reasoning string is retained as a contributor report; four unsupported “High / Extended Thinking” claims are cleared. No task token usage was recorded.

For the original-publisher media entry, the commit explicitly records **GPT-6 / Codex** and its image-verification purpose. It does not explicitly record “Codex desktop,” so the displayed tool is reduced to **Codex**. The model field shows the recorded **GPT-6** family without an invented variant.

## What verification means

- A verified commit link confirms that the commit reference resolves.
- A model or tool in a commit message is **contributor-reported attribution**, not provider-authenticated telemetry.
- For verified references, engineering scope uses the commit’s explicit purpose or its change subject. It is not evidence of a particular model’s abilities.
- Missing reasoning modes, exact model variants, and task token counts are not inferred from names, tool choice, account totals, or change complexity.
- The portfolio chatbot runtime is configured separately and is not the coding model that produced a change.

## Maintenance

Record the exposed model family, coding tool, and purpose in the implementation commit. Use `unavailable` in stored metadata when reasoning or task usage is not exposed; the UI renders one plain-language explanation. Keep historical attribution tied to that specific commit rather than copying the current agent into old entries.

Coding agent: **GPT-6 / Codex** in **Codex desktop**. Purpose: changelog provenance audit and accessible presentation. Exact variant, reasoning mode, and task token usage: **unavailable**.

## Verification

All retained model strings and non-empty reasoning records were checked against the per-entry commit evidence. Every published verified commit reference resolves. The expanded details were inspected at 1440px and 390px in light and dark themes: no horizontal overflow, no raw unavailable rows, and no links for the two unverified implementation records.

## December 24, 2026 update

The October manifest above remains a historical snapshot. The December review checked 474 published entries. Of those, 471 have implementation links. Git history supplied 466 references and GitHub resolved five additional commits outside the current branch history. The three unlinked entries remain searchable.

For the December 23–24 portfolio changes in PRs #159 and #162 through #171, the coding session recorded GPT-6.3 Astra, Medium reasoning and Codex Desktop. GitHub CLI handled the merges. The MCP server delivered as part of the portfolio is a feature, so it does not receive a development credit.

Use the following sources when updating the timeline.

- Record the model and reasoning selection for the specific work. Keep family-only credits when the exact variant is unavailable. A client selection describes the session setting and makes no claim about provider routing.
- Record the editor or app in `ide`, the command-line client in `cli` and any MCP service used for the work in `mcp`. Leave unknown fields empty.
- Use `session`, `commit-message` or `project-record` for the source. Publish only the relevant credit fields. Keep local session logs and identifiers private.
- Check the implementation commit and its scope before enabling a link. One commit may credit different contributors for separate changes, as in `f9a1dcf9`.

## Automatic updates

The Pages build reads all commits reachable from the deployed revision after `85b74516`. Each entry uses the Git subject, committer date and full commit ID. A curated entry with the same commit takes precedence. The generated file is `dist/mangeshrautarchive/js/data/changelog-commits.json` on Pages and `dist/js/data/changelog-commits.json` locally. The empty file in `src` supports development without a build. Vercel mirrors the Pages file and the deployment check compares both copies. The browser retains the curated archive if the file cannot load.

The build reads Git trailers named `Model`, `Reasoning`, `Tool` or `IDE`, `CLI`, and `MCP`. The Pages workflow also checks GitHub for squashed commits without credits. It requires a matching merge ID and a complete list of up to 100 source commits. Only fields that agree across every source commit are used. A failed lookup leaves the Git entry in place and the next deployment retries it.

### Local capture

Run `npm run changelog:install` once in a new checkout. The installer leaves the pre-commit checks intact and refuses to overwrite a different commit-msg hook. It requires Node 22 or later. No local installation is required for publication of new commit subjects.

In a Codex-launched Git process, the hook matches the active thread and repository, then reads the latest model selection, reasoning effort, client and successful structured MCP server events for that turn. Other integrations can supply public labels through `CHANGELOG_MODEL`, `CHANGELOG_REASONING`, `CHANGELOG_IDE`, `CHANGELOG_CLI` and `CHANGELOG_MCP`. Pass the actual values for each invocation. Existing trailer values take precedence. The hook never writes session identifiers, chat transcripts, tool arguments or results to Git.

Commits created without a hook, including web edits, still appear. Missing credits stay empty. The records reflect the committing session and cannot establish which model wrote every line. For squash merges with different contributors, preserve the relevant credits in the final commit message.
