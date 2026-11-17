# Focused gameplay

Questions, answer reveals, and the final scorecard use a single screen. The homepage and personal statistics retain their normal page layout.

Each new question starts with 35 seconds. A reference adds 10 seconds to its existing deadline, capped at 45 seconds remaining. Existing active deadlines are preserved across updates and refreshes. The server, displayed countdown, progress bar and public rules use the same centralized settings; the urgent clock cue starts at eight seconds.

- During play, a small brand bar replaces the site navigation and footer. The question screen contains the question number, progress diamonds, countdown, numeric guess with units, reference, and submit action. The scoring and server deadlines are unchanged.
- Reveals show points, the guess and answer, and one short discovery. “Why this answer?” opens a keyboard-accessible native dialog containing the full question, exact numbers, explanation, uncertainty, scoring breakdown, and sources. This optional dialog can scroll.
- Large values use compact notation on reveals; their accessible labels and the detail dialog retain the complete decimal strings. Input and server scoring do not use abbreviated or rounded values.
- The scorecard emphasizes the total, five individual scores, references, streak, sharing, and next reset. The share emoji thresholds remain those in `lib/game/rules.ts`.
- The focused shell follows `visualViewport` changes to make room for a mobile keyboard. Mobile questions use one compact layout from first paint: top-anchored card, reserved question space, and reference/submit actions beside each other. Opening or closing the keyboard never changes the card position, type size, or button arrangement. Focus highlights the writing line instead of boxing the input. Submitting dismisses the numeric keyboard. Leaving the screen restores page scrolling; returning resumes the original server deadline.

Browser checks cover the complete game at 320×568, 375×667, 390×844, and 1440×900, plus question entry at 320×360 and 375×360 to simulate the space above a keyboard. Geometry tests compare every essential element before focus, with a visual-viewport-only resize (iOS style), with a layout-viewport resize, and after keyboard dismissal at 320, 375, and 390 pixels wide. They assert that essential controls and content fit, check dialog dismissal, and scan the question, reveal, and scorecard for automated WCAG AA violations. Physical iOS/Android keyboard behavior still merits a device check.

Keep published questions and references brief: aim for 140 characters or fewer for questions and 110 for references. Full context belongs in the explanation. Longer future content and enlarged browser text need previewing before publication; hiding overflow is not a substitute for checking that the content fits.

Current mobile previews are in `docs/previews/compact-*.png`.

## Scorebook refinement and page turns

The question screen uses the clubhouse’s spiral binding, ruled paper, red pencil margin, handwritten numbers, printed at-bat counter and circled clock. Input units stay in a separate scorecard column. These decorations do not introduce another instruction row or take over the mobile keyboard layout.

Advancing starts a 950 ms decorative ruled-paper turn around the top spiral binding, behind the new question’s ink. A shaded underside, curved edge, and cast shadow stay visibly in frame through the turn. The question and controls are visible and interactive on the first frame. The animation has no JavaScript timeout, never extends or delays the server deadline, and cannot intercept pointer events. It runs only on explicit advancement, not on initial entry, refresh or reference use. Reduced-motion preferences remove the animation. Browser tests seek multiple animation frames to verify that the visible fold moves and stays in frame, then slow playback to prove guesses can still be entered and submitted during it.

The homepage keeps “A new lineup. Every single day.” above its countdown; the About page identifies the shared daily reset as midnight Pacific Time. Countdowns use the server’s next reset instant and can display 25 hours on the autumn clock-change day. Scheduling and streaks use the same Pacific calendar; browser location does not change anyone’s daily lineup.

## Homepage welcome

The headline underline draws in on arrival. The existing flat baseball mascot gives two little hops, the pencil tilts, and the drawn stars gently pop when the scorebook kit first enters the viewport. An IntersectionObserver triggers this once per mount so the mobile illustration does not finish moving before the player scrolls to it. All movement finishes within two seconds, leaves the layout in its original position, and is removed under reduced motion. Nothing loops, blocks the Play button, or makes sounds.

## Answer and source presentation

Reveals say “Answer” and display the reported target, or a range only when the source itself gives one. The source publisher appears below the value and its prominent unit, including on the detail dialog. For example, the National Chicken Council's projection appears as “1.48 billion wings”; Smithsonian's National Zoo's elephant pregnancy range appears as “18–22 months.” An editorial scoring tolerance does not become the headline answer. Tolerances remain explicit in the optional scoring explanation.

Editors choose `answerDisplay` (`value` or `range`) and `answerSource` independently from target/scoring bounds. Range presentation requires both boundaries. Seeding updates these two presentation fields for already scheduled questions while preserving their scoring data and recorded results. Full number magnitudes use readable words such as “billion.” Input units retain the original plain side label and thin divider, with solid ink and a modest font increase. The input fills the remaining row; labels keep their natural width and wrap between words. A persistent CSS class keeps identical styling on the detached turning sheet, whose accessibility IDs are removed.

The answer details dialog groups the guess, answer, and source with explicit eight-pixel gaps. Explanation and scoring paragraphs use positive margins and consistent line height. Distance ratios use thousands separators. Browser checks verify paragraph geometry, dialog dismissal, unbroken short units, and matching unit typography before and during page turns on desktop and narrow phones.

## Player feedback refinements

Completed scorecards offer “Review your guesses,” an optional scrollable scorebook with all five questions, exact guesses, reported answers or source ranges, units, publishers, individual scores, and reference deductions. Each entry can expand its explanation. This uses the server's completed rounds, survives reloads, and does not add spoilers to sharing or expose unplayed answers. The main results card stays on one screen.

Each new question focuses its input once with `preventScroll`, without stealing focus during typing or reference use. Mobile browsers may restrict opening the software keyboard automatically after asynchronous navigation; physical iOS/Android checks remain useful. The countdown bar is six pixels thick, the circled timer is larger, and small header labels use darker ink. In the final eight seconds the timer turns red with a gentle shadow pulse rather than flashing text. Reduced-motion preferences keep the red cue without animation. Question deadlines and page-turn timing are unchanged.

`docs/previews/feedback-*.png` are rendered mobile previews using controlled sample gameplay; their scores are not real player statistics.
