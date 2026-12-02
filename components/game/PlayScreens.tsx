'use client';
import { useLayoutEffect, useRef } from 'react';
import { ArrowRight, ArrowUpRight, Lightbulb, Share2, ThumbsUp, ThumbsDown, X } from 'lucide-react';
import type { GameState } from '@/lib/game/service';
import { emoji, RULES } from '@/lib/game/rules';

type Available = Extract<GameState, { available: true }>;
type PlayedGame = NonNullable<Available['game']>;
type Round = NonNullable<PlayedGame['rounds']>[number];

function exact(value: string) {
  const [whole, fraction] = value.split('.');
  return whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',') + (fraction !== undefined ? `.${fraction}` : '');
}
function short(value: string) {
  // Display only: scoring and the full explanation retain the exact decimal string.
  if (Number(value) < 1_000_000) return exact(value);
  return new Intl.NumberFormat('en', { notation: Number(value) < 1e15 ? 'compact' : 'scientific', maximumFractionDigits: 2 }).format(Number(value)).replace(/([KMBT])$/, suffix => ({K:' thousand',M:' million',B:' billion',T:' trillion'}[suffix]!));
}

export function QuestionCard({ round, remaining, guess, busy, onGuess, onReference, onSubmit }: {
  round: Round; remaining: number; guess: string; busy: boolean;
  onGuess: (value: string) => void; onReference: () => void; onSubmit: () => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  useLayoutEffect(() => { input.current?.focus({ preventScroll: true }); }, [round.position]);
  return <section className="play-card play-question" aria-labelledby="question-title">
    <div className="play-round">
      <span className="play-at-bat" aria-label={`Question ${round.position + 1} of 5`}><span>AT BAT</span><b>{String(round.position + 1).padStart(2, '0')}</b><span>/ 05</span></span>
      <span className="play-diamonds" aria-hidden="true">{[0, 1, 2, 3, 4].map(i => <i key={i} className={i === round.position ? 'current' : i < round.position ? 'done' : ''} />)}</span>
      <span className={`play-timer ${remaining <= 8 ? 'urgent' : ''}`} role="timer" aria-label={`${Math.ceil(remaining)} seconds remaining`}>{Math.ceil(remaining)}<small>s</small></span>
    </div>
    <div className="play-clock-track" aria-hidden="true"><div style={{ width: `${Math.min(100, remaining / (round.referenceUsed ? RULES.cap : RULES.seconds) * 100)}%` }} /></div>
    <h1 id="question-title">{round.question.text}</h1>
    <form className="play-guess-form" onSubmit={e => { e.preventDefault(); onSubmit(); }}>
      <label className="sr-only" htmlFor="guess">Your educated guess</label>
      <div className="play-input"><span className="play-input-caption" aria-hidden="true">YOUR GUESS</span><input ref={input} id="guess" inputMode="decimal" autoComplete="off" placeholder="Pencil it in…" value={exact(guess)} aria-describedby="guess-unit" onChange={e => {
        const value = e.target.value.replaceAll(',', '');
        if (/^\d*(\.\d*)?$/.test(value) && value.length <= 85) onGuess(value);
      }} /><span id="guess-unit" className="play-input-unit">{round.question.unit}</span></div>
      {round.referenceUsed ? <div className="play-reference" role="status"><Lightbulb size={18} /><p>{round.reference}</p><small>−15 pts</small></div> :
        <button type="button" className="play-reference-button" disabled={busy} onClick={onReference} aria-label="Reveal reference — minus 15 points, plus 10 seconds"><Lightbulb size={18} /><strong>Reference</strong><span>−15 pts / +10s</span></button>}
      <button className="button primary play-primary" disabled={busy || !/^\d+(\.\d+)?$/.test(guess) || !/[1-9]/.test(guess)} type="submit">{busy ? 'Locking in…' : 'Lock in guess'}<ArrowRight size={19} /></button>
    </form>
  </section>;
}

function QuestionRating({ vote, busy, onVote }: { vote: number | null; busy: boolean; onVote: (vote: number) => void }) {
  return <div className="question-rating" role="group" aria-label="Rate this question">
    <span className="question-rating-label" aria-hidden="true">Rate this question</span>
    <button type="button" disabled={busy} aria-label="Like this question" aria-pressed={vote === 1} title="Like this question" onClick={() => onVote(vote === 1 ? 0 : 1)}><ThumbsUp size={17} /></button>
    <button type="button" disabled={busy} aria-label="Dislike this question" aria-pressed={vote === -1} title="Dislike this question" onClick={() => onVote(vote === -1 ? 0 : -1)}><ThumbsDown size={17} /></button>
    <span className="sr-only" role="status">{vote === 1 ? 'Liked. Select again to remove your rating.' : vote === -1 ? 'Disliked. Select again to remove your rating.' : 'No rating selected.'}</span>
  </div>;
}

export function AnswerReveal({ round, busy, onNext, onFeedback }: { round: Round; busy: boolean; onNext: () => void; onFeedback: (vote: number) => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const answer = round.answer!;
  const range = answer.displayRange && answer.low && answer.high;
  const scoringRange = answer.low && answer.high;
  const discovery = (answer.fact || answer.explanation).split(/(?<=[.!?])\s/)[0];
  const teaser = discovery.length > 180 ? discovery.slice(0, 177).replace(/\s+\S*$/, '') + '…' : discovery;
  return <section className="play-card play-reveal" aria-labelledby="reveal-title">
    <p className="play-kicker">Question {round.position + 1} / 5 · In the books</p>
    <div className="play-reveal-heading"><h1 id="reveal-title">{(round.score ?? 0) >= 75 ? 'Nice swing.' : (round.score ?? 0) >= 40 ? 'In the neighborhood.' : 'Now you know.'}</h1><div className="reveal-score play-points">+{round.score}<span>points</span></div></div>
    <div className="play-comparison">
      <div><span>Your guess</span><strong aria-label={round.guess ? exact(round.guess) : 'No guess'}>{round.guess ? short(round.guess) : '—'}</strong></div>
      <div><span>Answer</span><strong aria-label={range ? `${exact(answer.low!)} to ${exact(answer.high!)}` : exact(answer.target)}>{range ? `${short(answer.low!)}–${short(answer.high!)}` : short(answer.target)}</strong></div>
    </div>
    <p className="play-unit">{round.question.unit}</p>
    <p className="play-answer-source">from {answer.source}</p>
    <p className="play-discovery">{teaser}</p>
    {round.referenceUsed && <p className="play-deduction">{round.guess ? <>{round.accuracy} accuracy − 15 reference = {round.score} points{(round.accuracy ?? 0) - RULES.penalty < RULES.minimumGuessScore ? ` (${RULES.minimumGuessScore}-point minimum)` : ''}</> : 'No valid guess · 0 points'}</p>}
    <div className="play-reveal-actions"><button className="play-details-button" onClick={() => dialog.current?.showModal()}>Why this answer?</button><QuestionRating vote={round.feedback} busy={busy} onVote={onFeedback} /></div>
    <button className="button primary play-primary" disabled={busy} onClick={onNext}>{round.position === 4 ? 'See my scorecard' : 'Next question'}<ArrowRight size={19} /></button>
    <dialog ref={dialog} className="answer-dialog" aria-labelledby="answer-detail-title" onClick={e => { if (e.target === e.currentTarget) dialog.current?.close(); }}>
      <div className="answer-dialog-heading"><span className="play-kicker">The scouting report</span><button aria-label="Close answer details" onClick={() => dialog.current?.close()}><X size={21} /></button></div>
      <h2 id="answer-detail-title">{round.question.text}</h2>
      <div className="answer-detail-summary"><p><strong>Your guess:</strong> {round.guess ? exact(round.guess) : 'No valid guess'}</p>
      <p><strong>Answer:</strong> {range ? `${exact(answer.low!)}–${exact(answer.high!)}` : exact(answer.target)} {round.question.unit}</p>
      <p className="answer-detail-source">from {answer.source}</p></div>
      {scoringRange && <p className="answer-scoring-note">For scoring, guesses from {exact(answer.low!)} to {exact(answer.high!)} {round.question.unit} receive full accuracy points. Outside that tolerance, scoring uses the nearest boundary.</p>}
      {round.guess && <p>Your guess was {Math.max(Number(round.guess) / Number(answer.target), Number(answer.target) / Number(round.guess)).toLocaleString('en', { maximumFractionDigits: 2 })}× from the reference value of {exact(answer.target)} {round.question.unit}.</p>}
      <p>{answer.explanation}</p>{answer.fact && <p>{answer.fact}</p>}
      <p>Accuracy: {round.accuracy}/100{round.referenceUsed ? ' · Reference: −15 points' : ''}. Final score: {round.score}. Valid guesses earn at least {RULES.minimumGuessScore} points after any reference deduction; unanswered or invalid guesses earn 0.</p>
      <h3>Sources</h3>{(answer.sources as { url: string; description: string }[])?.map(s => <a key={s.url} href={s.url} target="_blank" rel="noreferrer">{s.description}<ArrowUpRight className="external-link-icon" size={14} aria-hidden="true" focusable="false" /><span className="sr-only"> (opens in a new tab)</span></a>)}
    </dialog>
  </section>;
}

export function ResultCard({ game, number, streak, reset, copied, onShare, onHome, busy, onFeedback }: {
  game: PlayedGame; number: number; streak: number; reset: string; copied: boolean; onShare: () => void; onHome: () => void; busy: boolean; onFeedback: (position: number, vote: number) => void;
}) {
  const review = useRef<HTMLDialogElement>(null);
  const canReview = game.completed && game.rounds?.length === 5 && game.rounds.every(r => r.answer);
  const references = game.rounds?.filter(r => r.referenceUsed).length ?? 0;
  return <section className="play-card play-results" aria-labelledby="result-title">
    <p className="play-kicker">Ballpark It #{String(number).padStart(3, '0')} · Final score</p>
    <h1 id="result-title">One for <em>the books.</em></h1>
    <div className="total play-total">{game.total}<span>/ 500</span></div>
    <div className="play-score-row" aria-label="Individual question scores">{game.rounds?.map((r, i) => <div key={i}><span aria-hidden="true">{emoji(r.score ?? 0)}</span><strong>{r.score}</strong><small>Q{i + 1}</small></div>)}</div>
    <p className="play-result-meta">{references} {references === 1 ? 'reference' : 'references'} <span>·</span> {streak} day streak</p>
    <button className="button primary play-primary" onClick={onShare}><Share2 size={18} />{copied ? 'Result shared!' : 'Share your scorecard'}</button>
    <p className="play-reset">Next first pitch in <strong>{reset}</strong></p>
    <div className="play-result-actions">
      {canReview && <button className="play-details-button" onClick={() => review.current?.showModal()}>Review your guesses</button>}
      <button className="play-details-button" aria-label="Back to the clubhouse" onClick={onHome}>Clubhouse <ArrowRight size={15} /></button>
    </div>
    {canReview && <dialog ref={review} className="answer-dialog scorebook-review" aria-labelledby="review-title" onClick={e => { if (e.target === e.currentTarget) review.current?.close(); }}>
      <div className="review-heading"><div><p className="play-kicker">Ballpark It #{String(number).padStart(3, '0')} · {game.total} / 500</p><h2 id="review-title">Your game, in the books.</h2></div><button aria-label="Close scorebook review" onClick={() => review.current?.close()}><X size={21}/></button></div>
      <p className="review-intro">All five guesses. Plenty to talk about.</p>
      {game.rounds!.map((r,i) => {
        const a = r.answer!;
        const source = (a.sources as {url:string;description:string}[])[0];
        return <article className="review-round" key={i} aria-labelledby={`review-question-${i}`}>
          <div className="review-round-heading"><span>AT BAT {String(i+1).padStart(2,'0')}</span><strong>{r.score} / 100</strong></div>
          <h3 id={`review-question-${i}`}>{r.question.text}</h3>
          <dl className="review-comparison"><div><dt>Your guess</dt><dd>{r.guess ? exact(r.guess) : 'No guess'}<small>{r.question.unit}</small></dd></div><div><dt>Answer</dt><dd>{a.displayRange && a.low && a.high ? `${exact(a.low)}–${exact(a.high)}` : exact(a.target)}<small>{r.question.unit}</small></dd></div></dl>
          <p className="review-source">from {source ? <a href={source.url} target="_blank" rel="noreferrer">{a.source}<ArrowUpRight className="external-link-icon" size={14} aria-hidden="true" focusable="false" /><span className="sr-only"> (opens in a new tab)</span></a> : a.source}</p>
          <QuestionRating vote={r.feedback} busy={busy} onVote={vote => onFeedback(r.position, vote)} />
          {r.referenceUsed && <p className="review-reference">Reference used · −15 points</p>}
          <details><summary>Why this answer?</summary><p>{a.explanation}</p>{a.fact && <p>{a.fact}</p>}</details>
        </article>;
      })}
      <button className="button primary play-primary" onClick={() => review.current?.close()}>Back to my scorecard <ArrowRight size={18}/></button>
    </dialog>}
  </section>;
}
