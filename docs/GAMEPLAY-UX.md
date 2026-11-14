# Focused gameplay

Questions, answer reveals, and the final scorecard use a single screen. The homepage and personal statistics retain their normal page layout.

- During play, a small brand bar replaces the site navigation and footer. The question screen contains the question number, progress diamonds, countdown, numeric guess with units, reference, and submit action. The scoring and server deadlines are unchanged.
- Reveals show points, the guess and answer, and one short discovery. “Why this answer?” opens a keyboard-accessible native dialog containing the full question, exact numbers, explanation, uncertainty, scoring breakdown, and sources. This optional dialog can scroll.
- Large values use compact notation on reveals; their accessible labels and the detail dialog retain the complete decimal strings. Input and server scoring do not use abbreviated or rounded values.
- The scorecard emphasizes the total, five individual scores, references, streak, sharing, and next reset. The share emoji thresholds remain those in `lib/game/rules.ts`.
- The focused shell follows `visualViewport` changes to make room for a mobile keyboard. In short viewports, reference and submit actions sit beside each other. Submitting dismisses the numeric keyboard. Leaving the screen restores page scrolling; returning resumes the original server deadline.

Browser checks cover the complete game at 320×568, 375×667, 390×844, and 1440×900, plus question entry at 375×360 to simulate the space above a keyboard. They assert that essential controls and content fit, check dialog dismissal, and scan the question, reveal, and scorecard for automated WCAG AA violations. Physical iOS/Android keyboard behavior still merits a device check.

Keep published questions and references brief: aim for 140 characters or fewer for questions and 110 for references. Full context belongs in the explanation. Longer future content and enlarged browser text need previewing before publication; hiding overflow is not a substitute for checking that the content fits.

Current mobile previews are in `docs/previews/compact-*.png`.
