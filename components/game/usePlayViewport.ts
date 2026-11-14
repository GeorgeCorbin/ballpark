'use client';
import { useEffect } from 'react';

// visualViewport follows the space above a mobile keyboard; dvh alone does not.
export function usePlayViewport(enabled: boolean) {
  useEffect(() => {
    if (!enabled) return;
    const root = document.documentElement;
    const previous = [root.style.overflow, document.body.style.overflow];
    const scrollY = window.scrollY;
    root.style.overflow = document.body.style.overflow = 'hidden';
    window.scrollTo(0, 0);
    let frame = 0;
    const update = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const viewport = window.visualViewport;
        root.style.setProperty('--play-height', `${viewport?.height ?? window.innerHeight}px`);
        root.style.setProperty('--play-top', `${viewport?.offsetTop ?? 0}px`);
        root.dataset.playHeight = (viewport?.height ?? innerHeight) < 450 ? 'short' : 'full';
      });
    };
    update();
    window.addEventListener('resize', update);
    window.visualViewport?.addEventListener('resize', update);
    window.visualViewport?.addEventListener('scroll', update);
    return () => {
      cancelAnimationFrame(frame);
      root.style.overflow = previous[0];
      document.body.style.overflow = previous[1];
      root.style.removeProperty('--play-height');
      root.style.removeProperty('--play-top');
      delete root.dataset.playHeight;
      window.removeEventListener('resize', update);
      window.visualViewport?.removeEventListener('resize', update);
      window.visualViewport?.removeEventListener('scroll', update);
      window.scrollTo(0, scrollY);
    };
  }, [enabled]);
}
