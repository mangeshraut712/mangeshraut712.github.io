# Portfolio

This repository contains Mangesh Raut's portfolio website.

## Blog changes

Follow [Field Notes authoring](docs/BLOG_AUTHORING.md) for new articles and updates. New posts use `content/blog/<slug>.md` and the existing article renderer and design tokens. Keep primary-source evidence, media provenance, discovery, AssistMe knowledge, and relevant documentation synchronized. The local `portfolio-blog` skill points to the same guide.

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
