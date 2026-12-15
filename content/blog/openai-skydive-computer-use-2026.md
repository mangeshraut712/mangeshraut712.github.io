---
id: openai-skydive-computer-use-2026
title: 'OpenAI Skydive Field Notes: Fast Computer Use and the Cost of Correction'
kicker: Computer use and interaction design
summary: 'Skydive makes desktop interaction a useful December case study in latency, human steering, recovery, and evidence of completed work.'
readerPromise: 'A worked task-time budget and a repeatable evaluation worksheet, with launch claims separated from original engineering analysis.'
pullQuote: 'A fast action earns its value when the resulting state is easy to verify and correct.'
highlights:
  - Task-time budget
  - Interruption and recovery
  - Evidence of completion
tags:
  - OpenAI
  - Skydive
  - AI Agents
  - System Design
date: '2026-12-16'
updatedAt: '2026-12-16'
---

Watching an assistant move through a desktop raises an engineering question that a chat transcript rarely makes visible: how quickly can a person notice a mistake, redirect the work, and recover a trustworthy result? Faster clicks help, but they only account for part of the experience.

OpenAI's December Skydive announcement is a useful starting point for that question. These field notes examine its published capabilities and then build a small evaluation method around them. The timing exercise below is my own hypothetical example. I have not run an independent Skydive benchmark or inspected its internal implementation.

## What the December launch establishes

:::figure
src: assets/images/blog/original-sources/openai-skydive-source.webp
alt: OpenAI's official Skydive announcement artwork
caption: Official Skydive announcement artwork from OpenAI. Product imagery does not establish independently measured task performance.
credit: OpenAI
source: https://openai.com/index/meet-skydive/
width: 1600
height: 900
fit: contain
:::

OpenAI's [December 14 announcement](https://openai.com/index/meet-skydive/) describes computer use in the ChatGPT Mac app: Skydive observes the screen, accepts typed or spoken direction, and operates applications. It uses continuous desktop video and audio rather than repeatedly requesting individual screenshots. OpenAI reports 17× faster response on its Default setting against existing GPT-6.1 Terra computer use on Fast; its OSWorld2.1 comparison reports roughly two minutes versus eleven with similar success. Those are vendor results under stated conditions, rather than a promise about every desktop workflow.

**TL;DR:** evaluate the full task, including review and repair. A useful desktop assistant should leave a result that a person can inspect, interrupt, and resume without guessing which changes already happened.

My interest is the interaction loop. A desktop contains partially loaded pages, overlapping windows, accidental focus changes, and files with similar names. Measuring successful outcomes requires observing those transitions as carefully as the final screen.

## Separate response latency from elapsed task time

A useful starting equation is:

`task time = observation and decision + application waits + human review + recovery`

This is a planning model, not a claim that every term can be measured independently. In practice, some operations overlap. Still, the decomposition prevents one impressive latency number from standing in for the whole workflow.

Imagine a local exercise: use a supplied spreadsheet to prepare six slides in a duplicate presentation, save the draft to a specified folder, and stop before sharing it. The spreadsheet contains invented sales data. The acceptance conditions require six slides, correct totals, a visible reporting period, and a saved file that opens successfully.

Assume 24 sequential interaction steps. In the first scenario, observation and decision take 2.5 seconds per step. In a second scenario, that component falls to 0.5 seconds. Application waits remain 1.5 seconds per step, and human inspection takes 30 seconds in both scenarios.

:::table
title: Illustrative timing budget, not Skydive measurements

| Component                        | Scenario A        | Scenario B        |
| -------------------------------- | ----------------- | ----------------- |
| Observation and decision         | 24 × 2.5 s = 60 s | 24 × 0.5 s = 12 s |
| Application waits                | 24 × 1.5 s = 36 s | 24 × 1.5 s = 36 s |
| Human review                     | 30 s              | 30 s              |
| Recovery in the first comparison | 0 s               | 0 s               |
| Total                            | 126 s             | 78 s              |

:::

The fivefold improvement in one component produces a total-time improvement of about 1.62×. That arithmetic is the point of the exercise. Once application waits and review dominate, reducing model latency has diminishing influence on elapsed time.

Now add a 60-second repair to Scenario B because a chart uses the wrong reporting period. Its total becomes 138 seconds. A single correction reverses the apparent advantage in this constructed example. Before selecting an assistant for repeated work, I would measure the frequency and cost of repairs alongside successful-run speed.

## Steering needs an observable state

An interruption should answer three questions: what has completed, what is still pending, and what will happen when work resumes? A moving pointer alone cannot communicate that contract.

:::diagram
title: An editorial model for supervised desktop work
nodes: Scope|Define the draft and acceptance checks, Observe|Confirm the active app and source, Act|Make one bounded change, Verify|Inspect the resulting state, Review|Accept or revise before continuing
note: A proposed evaluation model, not a disclosed diagram of Skydive's architecture.
:::

For the presentation exercise, I would keep a short checkpoint after importing the data and another after generating the charts. Each checkpoint names the saved artifact and identifies unfinished checks. If the user changes the requested date range halfway through, the assistant should revisit dependent totals and charts instead of changing only the slide title.

The [Mac help guide](https://help.openai.com/en/articles/20001745-using-skydive-on-your-mac) makes a particularly useful distinction: moving the mouse or typing can pause Skydive, but some actions may continue and pointer control can resume. Stop ends the current task. I would use that explicit control before switching contexts or handling a sensitive screen, rather than assume that briefly moving the pointer has ended all work.

A recovery record can be small. “Slides one through three saved; chart labels still unchecked; nothing shared” gives a person more useful information than “almost done.” The record should describe visible evidence and avoid guessing about changes the assistant cannot confirm.

## Build a repeatable evaluation worksheet

I would begin with ten copies of the same harmless input and record the starting application state for each run. Keep the initial window arrangement, data, target folder, and acceptance conditions consistent. Record app versions and connectivity because they can change waiting time independently of the assistant.

Then vary one condition at a time. Move the presentation window before a run. Introduce a slow-loading chart. Ask for a different reporting period after the initial draft. These are ordinary usability variations, useful for learning whether the workflow remains understandable when the first plan no longer fits.

For each run, record total elapsed time, active human review time, correction count, and whether every acceptance condition passed. A result that requires an unrecorded manual repair belongs in a different category from an independently acceptable draft. Report the number of attempts as well as the number of successes.

The most revealing artifact may be a short failure note. If three runs save to the wrong folder, better destination confirmation could matter more than a faster action loop. If users repeatedly interrupt while charts load, clearer progress feedback might reduce unnecessary corrections. The worksheet should help choose the next product improvement.

## Permissions, availability, and the working environment

Eligibility is a deployment constraint. OpenAI's [help page](https://help.openai.com/en/articles/20001745-using-skydive-on-your-mac) specifies macOS 26 or later and eligible Pro or Business Premium access; Plus and Business Standard are not included. Pro access excludes the EEA, UK, and Switzerland. Screen recording, accessibility control, and microphone access are separate permissions. Listening also consumes the shared ChatGPT Work and Codex allowance.

For my proposed exercise, I would start with duplicate files in a dedicated folder and close unrelated windows. That makes the input easier to reproduce and the output easier to review. It also reduces ambiguity when the assistant encounters similarly named documents.

Privacy claims need equally precise wording. OpenAI's [launch explanation](https://openai.com/index/meet-skydive/) says it does not retain Skydive images, video, or audio, while flagged interactions may retain text transcripts, screen summaries, and action logs. “No recording retained” would therefore be an incomplete description of the policy. Review the current documentation before choosing what information to expose during a task.

## December 2026 evidence update

Reviewed December 16, 2026. This article uses OpenAI's launch announcement and Mac setup documentation. The launch describes Windows support as planned; I have not treated it as generally available. Availability, allowances, and controls can change after this review.

My engineering conclusion is that fast computer use deserves a broader acceptance test: completed state, understandable interruption, and affordable correction. The next useful experiment is a small, repeatable task with saved evidence of every acceptance condition. That produces a better decision than replaying a particularly smooth demo.

### Sources

- [OpenAI: Meet Skydive](https://openai.com/index/meet-skydive/) — launch scope, interaction model, vendor timing comparison, and retention explanation.
- [OpenAI Help: Using Skydive on your Mac](https://help.openai.com/en/articles/20001745-using-skydive-on-your-mac) — requirements, permissions, stopping behavior, and usage limits.

### Related reading

- [OpenAI DevDay 2026: Models, Ongoing Agents, and Reliable Workflows](openai-devday-2026.html)
- [Google Gemini Agent Field Notes: Persistent Context and Background Work](google-gemini-agent-2026.html)
