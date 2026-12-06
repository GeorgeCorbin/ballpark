# Question bank and editorial checklist

See the [question writing guide](QUESTION-GUIDE.md) for question types, categories, good and bad examples, and a step-by-step workflow for adding questions.

## How questions get into the game

1. Questions live in `content/questions.json`. Each has a stable `id` (lowercase letters, digits, hyphens), text, category, difficulty (`easy`, `medium`, `hard`), unit, target, optional `low`/`high` accepted range, reference, explanation, fact, sources, `verifiedAt` and `status`.
2. `npm run db:seed` (run on every deploy) validates the file with the same rules as the admin studio and syncs it:
   - New ids are created. Unscheduled questions are updated to match the file.
   - Scheduled questions keep their gameplay and scoring content. Only post-answer `fact`, `sources`, `answerSource` and `answerDisplay` may be refreshed in place. The seed warns and skips edits to protected fields, including question text, target, range and reference. To revise those, retire the old id and add the new version under a new id. Improving a bonus fact does not alter saved guesses, scores or lineups.
   - Ids under `retired` are deleted if they were never scheduled and are still drafts. Otherwise they leave future selection immediately but stay in the database, so past results still display. Existing scheduled slots, including today's, are preserved.
   - Questions created in `/admin` (ids not in the file) are left alone.
   - `status: "approved"` questions in the file are published automatically; drafts and `review` items are not.
3. Each day, `lib/game/schedule.ts` fills any unscheduled date from the published pool. It picks never-used questions first, then the least recently used, one per category where possible, ordered easy to hard, and never reuses a question within seven days. Admin scheduling still works and takes precedence for any date it fills first.

At five questions a day, the 191-question bank contains 38 complete lineups' worth of content, plus one question. Category balancing and prior scheduling affect when an individual question repeats. Repeats then rotate oldest-first. Add questions regularly to keep repeats rare. A pool that can't supply five questions outside the seven-day window shows the controlled unavailable state and logs a warning.

## Writing questions (summary)

The goal is light-hearted, logical and interesting. A player should be able to make a reasonable gut-feel guess without doing math.

- Ask for one well-known number in the unit people already use (feet, pounds, minutes). Don't ask for conversions or multi-step calculations.
- Prefer everyday, sports, food, animals, landmarks and pop culture over specialist science. Keep the category mix broad.
- Keep question text under about 75 characters and references under about 65 so they fit a 320 px phone with the keyboard open.
- The reference is a true, nearby fact that helps calibrate the guess without giving the answer away.
- The explanation names the source and, if there's a range, says why.
- The fact is a short extra delight on the reveal screen. It must also be sourced.

## Verification

Research the exact interpretation first. Use credible primary sources (official sites, government agencies, the organization that owns the fact). Record what each source says in its description, not just the URL. Every number in the reference, explanation and fact must be backed by a listed source. Use a sensible accepted range for estimates, and make sure the target lies inside it. Set `verifiedAt` to the date you checked the sources. It must not be in the future.

The original 50 questions were checked against the listed sources on 2026-11-14; 22 additions were checked on 2026-11-17, bringing the bank to 72. The additions strengthen History, Human Body and Everyday Life and add international landmarks, food, sports and pop culture. Existing question records and scheduled lineups were preserved. Each question records its own verification date. Some answers change over time: contest records, annual production figures, the Old Faithful interval, the Times Square Ball and the Federal Reserve's bill lifespans. Re-verify those before reusing them a year or more later. When a figure changes, retire the question and add a corrected one under a new id.

The original 30 seed questions (5 approved space and earth-science questions and 25 placeholder drafts) are retired: the approved ones leaned on unit conversions and specialist science, and the drafts never had verified answers. The good draft ideas (ants on Earth, flowers per pound of honey, the tallest tree) were rewritten into the new bank with sources.

Answer presentation: use `answerDisplay: "value"` for a single reported figure even if scoring has a tolerance interval. Use `"range"` only for a defensible source-reported range, and provide a short `answerSource` publisher name for the reveal byline. The displayed answer range and scoring tolerance are distinct concepts; never label an editorial tolerance as a fact reported by the source.

`tests/content.test.ts` checks the real bank for publication-schema validity, duplicate or retired ids, duplicate text, publisher attribution, documented HTTPS sources, and the mobile copy budget. These automated checks do not verify the truth of source claims; editorial research remains required.

On 2026-12-01, another 50 source-checked questions were added, bringing the published bank to 122. Existing question records and scheduled lineups were preserved. The deployment seed publishes these additions to the shared rotation; never-used questions take priority for future unscheduled days.

On 2026-12-01, owner review retired 15 of the latest 50 additions, leaving 107 active questions. Relatability takes precedence over filling category gaps: familiar subjects, surprising quantities, and a satisfying gut-feel guess. See the rejection examples in [QUESTION-GUIDE.md](QUESTION-GUIDE.md). A credible source is required, but does not by itself make a question worth publishing.

## December 1, 2026 shortlist review

The 300-item brainstorm was a screening list, not a publication-ready bank. A researched subset of **35** passed the seven checks and was appended to rotation, bringing the approved bank from 107 to **142**. See [`content/reviews/2026-12-01-shortlist.json`](../content/reviews/2026-12-01-shortlist.json) for retained candidate numbers, guessing paths, source interpretation and calculations. Other ideas remain unpublished; this does not claim that all 300 were source-verified.

The review corrected the 2024 Oscars carpet to 700 feet, distinguished original Friends episodes from combined streaming entries, specified total Eras Tour attendance rather than unique fans, and replaced an outdated penguin endurance-record question with a typical 3–6 minute dive. London Eye timing remains on hold because official pages conflict; tiger meal size remains on hold because the primary fact-sheet URL no longer fetches.

Player thumbs-up/down totals appear alongside each question in the private admin bank. Each anonymous identity has one editable vote per question, available only after its reveal; selecting the same vote again removes it. Treat this as self-selected editorial feedback, not a representative survey. Cookie resets permit a new identity, and ratings do not automatically approve or retire content.

## Follow-up on the recorded holds

The three saved holdovers were researched and resolved in [`content/reviews/2026-12-01-held-followup.json`](../content/reviews/2026-12-01-held-followup.json). Three questions were approved, bringing the live bank to **145**: London Eye rotation duration, a tiger’s heavy feeding night and the approximate New York–Singapore nonstop flight duration. The flight-distance superlative was replaced with a clearer duration estimate supported by the airline. All targets, reference facts and derived comparisons have cited sources; scoring tolerances are editorial and displayed answers remain single reported benchmarks.

The first review’s London Eye hold is resolved: current official sources agree on approximately 30 minutes per rotation. The 25/28-person pod-capacity figures are a different measurement. The inaccessible tiger PDF was replaced with Smithsonian’s overnight feeding benchmark, rather than republishing an indexed snippet.

At that point the follow-up closed only the **three explicitly recorded holds**; the other 262 original entries were unavailable. That limitation is now resolved by the recovered original list and completed review below. The older review files retain their historical scope.

## Completed review of the recovered 300 candidates

The owner supplied the original numbered brainstorm. It is now preserved unchanged in [`content/candidates/original-300.txt`](../content/candidates/original-300.txt), with its SHA-256 recorded in [`content/reviews/full-300.json`](../content/reviews/full-300.json). The ledger accounts for **all 300**: **38 already published**, **46 newly approved**, **187 rejected during editorial screening**, and **29 rejected after research**. None remains pending. Early editorial rejections were not verified for publication; a completed review does not mean all brainstorm claims were proven true.

The 46 additions bring the approved bank from **145 to 191**, preserving every earlier record and scheduled lineup. The deployment seed adds them to the eligible, never-used-first pool for future unscheduled dates. The [readable review and complete additions table](ORIGINAL-300-REVIEW.md) includes final wording, answers and publisher links. Each new ledger entry records the seven checks, its research sources and any derived calculation.

Important corrections include pinning the paper-plane duration to its new 2026 record, keeping the pumpkin record explicitly in 2025, identifying the giant Disney jigsaw without a stale largest-puzzle claim, replacing unsupported Oreo sales with dated manufacturer production, and defining Coca-Cola's brands and serving size before the guess. Conflicting album-sales totals, undefined package sizes and near-duplicate tasks remain excluded. Rejected candidates are review records, not fabricated database drafts or silently eligible questions.

## Bonus-fact review of the recent additions

All **84 retained questions** from the original 300 received a separate fun-fact review: **40 missing facts added, 36 weak facts replaced and 8 retained**. The bank still contains **191 questions**. Each fact offers a specific extra discovery, carries supporting evidence in the question’s sources, and fits the reveal in one sentence of at most 160 characters. See the [complete readable review](FUN-FACT-REVIEW.md) and [before/after audit](../content/reviews/fun-facts.json). Fact-review timestamps are recorded separately from the original answer-verification dates.

The real-content tests also check that these reviewed facts are present, carry their evidence, and will not be cut short by the reveal’s first-sentence teaser. Automated checks enforce the presentation contract; they cannot judge whether a claim is true or interesting.
