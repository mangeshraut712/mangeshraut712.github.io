# Portfolio

This repository contains Mangesh Raut's portfolio website.

## Automatic skill selection

Match the task to the table before starting work. Read and apply the linked instructions for each relevant part of the request without waiting for the user to name a skill. Use only the skills that apply. A routine edit with no match needs no extra workflow.

| When the task involves                                                             | Use                                                                  | Expected result                                                                                             |
| ---------------------------------------------------------------------------------- | -------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| A decision about visual hierarchy, navigation, accessibility or feature continuity | [design-principles](.agents/skills/design-principles/SKILL.md)       | Preserve the existing design and visitor actions unless the user requests a change.                         |
| Priorities, success measures or release readiness                                  | [project-goals](.agents/skills/project-goals/SKILL.md)               | Identify the visitor outcome, measurable target and verification method.                                    |
| A bug report, comparison, experiment or uncertain performance claim                | [empirical-research](.agents/skills/empirical-research/SKILL.md)     | Reproduce the behavior and compare evidence under matched conditions.                                       |
| A UI audit, critique or design handoff                                             | [improve-ui](.agents/skills/improve-ui/SKILL.md)                     | Keep the audit read-only on product source. Separate any requested implementation from the audit.           |
| Writing or updating a Field Notes article                                          | [portfolio-blog](.agents/skills/portfolio-blog/SKILL.md)             | Follow the authoring guide below.                                                                           |
| Installing, updating or reconfiguring the vendored anti-slop rules                 | [install-anti-slop](.agents/skills/install-anti-slop/SKILL.md)       | Use the existing-installation path for this repository. Ordinary lint fixes do not require an installation. |
| Reviewing or removing redundant code comments                                      | [remove-dumb-comments](.agents/skills/remove-dumb-comments/SKILL.md) | Preserve explanations of intent and limit removal to the approved scope.                                    |

For example, a report that Tab jumps away from Projects calls for empirical research and design principles. Reproduce the sequence, preserve the current layout and check the next keyboard action. Selecting a skill does not authorize unrelated edits, publishing or deployment.

The first three skills adapt [Lauren’s proposal](https://x.com/poteto/status/2137630422595231887) for this repository.

## Blog changes

Follow [Field Notes authoring](docs/BLOG_AUTHORING.md) for new articles and updates. New posts use `content/blog/<slug>.md` and the existing article renderer and design tokens. Keep primary-source evidence, media provenance, discovery, AssistMe knowledge, and relevant documentation synchronized.

## Repository documentation

See [REPOSITORY_GUIDE.md](REPOSITORY_GUIDE.md) for the documentation map and shared maintenance rules. Keep the project-specific instructions above in force.

## Review guidelines

- Verify article links, evidence and media attribution in the rendered site.
- Compare the change with the base branch and the project's documented behavior. Prioritize regressions, incorrect results, data loss, and changes that break existing callers.
- For each finding, cite the affected file and line, describe the input or condition that triggers it, and explain the impact. Suggest a focused fix or regression test. Skip style preferences and unrelated pre-existing issues.
- Check the changed behavior with a relevant test or example, including a failure case when applicable. State what you ran and what remains unverified.
- Apply the security review guidelines in [SECURITY.md](SECURITY.md). Keep sensitive details out of public review comments.

## Changelog credits

New commits appear through the deployment build. When a coding client cannot run workspace hooks, provide the current client's verified public attribution using the [changelog credit fields](docs/CHANGELOG_ATTRIBUTION_AUDIT.md#local-capture) on the Git command. For Grok Bot, use its own client name only when running in Grok Bot. Omit unknown values, private server names, URLs, prompts and tool arguments. No hand-written timeline entry is needed.
