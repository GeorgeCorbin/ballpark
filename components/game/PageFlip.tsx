'use client';
import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';

type Box = { top: number; left: number; width: number; height: number };
type Leaf = { id: number; page: HTMLElement; style: CSSProperties; cast: Box };
const measure = (el: HTMLElement): Box => ({ top: el.offsetTop, left: el.offsetLeft, width: el.offsetWidth, height: el.offsetHeight });

/* Turns the scorebook page whenever `pageKey` changes. The keyed wrapper makes
   React drop the old page's DOM intact; that detached page becomes the leaf that
   lifts off the binding in front of the new, already-usable page underneath. */
export function PageFlip({ pageKey, children }: { pageKey: string; children: ReactNode }) {
  const host = useRef<HTMLDivElement>(null);
  const front = useRef<HTMLSpanElement>(null);
  const last = useRef<{ key: string; page: HTMLElement; box: Box } | null>(null);
  const [leaf, setLeaf] = useState<Leaf | null>(null);

  useLayoutEffect(() => {
    const page = host.current?.firstElementChild as HTMLElement | null;
    const previous = last.current;
    if (page && previous && previous.key !== pageKey && !previous.page.isConnected) {
      // The leaf hangs from the new page's binding; it starts where the old page
      // sat and slides up to the rings as it lifts.
      const next = measure(page), old = previous.box;
      const style = { top: next.top, left: old.left, width: old.width, height: old.height, '--page-from': `${old.top - next.top}px` } as CSSProperties;
      setLeaf(current => ({ id: (current?.id ?? 0) + 1, page: previous.page, style, cast: next }));
    }
    last.current = page ? { key: pageKey, page, box: measure(page) } : null;
  });

  useLayoutEffect(() => {
    if (!leaf || !front.current) return;
    leaf.page.querySelectorAll('[id]').forEach(el => el.removeAttribute('id'));
    front.current.replaceChildren(leaf.page);
    const done = setTimeout(() => setLeaf(current => (current?.id === leaf.id ? null : current)), 1600);
    return () => clearTimeout(done);
  }, [leaf]);

  return <>
    <div key={pageKey} ref={host} className={leaf ? 'play-page play-page-under' : 'play-page'}>{children}</div>
    {leaf && <span key={leaf.id} className="play-page-motion" aria-hidden="true">
      <span className="play-page-cast" style={leaf.cast} />
      <span className="play-page-turn" inert style={leaf.style}
        onAnimationEnd={e => { if (e.target === e.currentTarget) setLeaf(current => (current?.id === leaf.id ? null : current)); }}>
        <span ref={front} className="play-page-front" />
        <span className="play-page-back" />
      </span>
    </span>}
  </>;
}
