import { type RefObject, useEffect, useLayoutEffect } from 'react';

const REVEAL_ATTR = 'data-focus-reveal';
const CARD_SELECTOR =
  '.luxury-card, .luxury-card-gold, .luxury-gold-glass, section, article, [class*="grid-cols-"] > div';
const CARD_CORE_SELECTOR =
  '.luxury-card, .luxury-card-gold, .luxury-gold-glass, section, article';

const SKIP_TAGS = new Set([
  'BUTTON',
  'A',
  'INPUT',
  'SELECT',
  'TEXTAREA',
  'LABEL',
  'SPAN',
  'P',
  'H1',
  'H2',
  'H3',
  'H4',
  'H5',
  'H6',
  'UL',
  'OL',
  'LI',
  'TABLE',
  'THEAD',
  'TBODY',
  'TR',
  'TD',
  'TH',
  'SVG',
]);

function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

function isSurfaceCard(el: HTMLElement): boolean {
  return (
    el.classList.contains('luxury-card') ||
    el.classList.contains('luxury-card-gold') ||
    el.classList.contains('luxury-gold-glass')
  );
}

function isInsideSkippedContext(el: HTMLElement, root: HTMLElement): boolean {
  if (el.closest('[role="dialog"], [aria-modal="true"], [data-no-reveal], table, svg')) {
    return true;
  }
  let cur: HTMLElement | null = el.parentElement;
  while (cur && cur !== root) {
    if (cur.hasAttribute(REVEAL_ATTR)) return true;
    const pos = window.getComputedStyle(cur).position;
    if (pos === 'fixed' || pos === 'sticky') return true;
    cur = cur.parentElement;
  }
  return false;
}

function isEligibleRevealTarget(el: HTMLElement, root: HTMLElement): boolean {
  if (!el.isConnected || el === root) return false;
  if (SKIP_TAGS.has(el.tagName)) return false;
  if (el.hasAttribute(REVEAL_ATTR) || el.hasAttribute('data-no-reveal')) return false;
  // Do not double-animate elements already controlled by motion/react
  if (el.hasAttribute('data-projection-id')) return false;

  const style = window.getComputedStyle(el);
  if (style.display === 'none' || style.position === 'fixed' || style.position === 'sticky') {
    return false;
  }

  if (isInsideSkippedContext(el, root)) return false;

  const rect = el.getBoundingClientRect();
  if (rect.height < 48 || rect.width < 48) return false;

  // Allow individual cards/sections inside structural wrappers to stagger independently
  if (!isSurfaceCard(el)) {
    const nestedCards = el.querySelectorAll(CARD_CORE_SELECTOR);
    let nestedCount = 0;
    for (let i = 0; i < nestedCards.length; i += 1) {
      const child = nestedCards[i] as HTMLElement;
      if (!SKIP_TAGS.has(child.tagName) && child.getBoundingClientRect().height >= 48) {
        nestedCount += 1;
        if (nestedCount >= 2) return false;
      }
    }
  }

  return true;
}

function promoteToDone(el: HTMLElement, delayMs: number): void {
  let finished = false;
  const finish = () => {
    if (finished) return;
    finished = true;
    el.removeEventListener('transitionend', onEnd);
    if (el.getAttribute(REVEAL_ATTR) === 'visible') {
      el.setAttribute(REVEAL_ATTR, 'done');
      el.style.removeProperty('--reveal-delay');
    }
  };
  const onEnd = (e: TransitionEvent) => {
    if (e.target === el && (e.propertyName === 'transform' || e.propertyName === 'opacity')) {
      finish();
    }
  };
  el.addEventListener('transitionend', onEnd);
  window.setTimeout(finish, delayMs + 600);
}

function revealElement(el: HTMLElement, delayMs: number): void {
  if (!el.isConnected) return;
  const state = el.getAttribute(REVEAL_ATTR);
  if (state === 'visible' || state === 'done') return;

  if (delayMs > 0) {
    el.style.setProperty('--reveal-delay', `${delayMs}ms`);
  } else {
    el.style.removeProperty('--reveal-delay');
  }
  el.setAttribute(REVEAL_ATTR, 'visible');
  promoteToDone(el, delayMs);
}

export function useGlobalScrollReveal(
  containerRef: RefObject<HTMLElement | null>,
  resetKey: string
): void {
  useLayoutEffect(() => {
    const root = containerRef.current;
    if (!root) return;

    if (prefersReducedMotion() || typeof IntersectionObserver === 'undefined') {
      const existing = root.querySelectorAll<HTMLElement>(`[${REVEAL_ATTR}]`);
      existing.forEach((el) => el.setAttribute(REVEAL_ATTR, 'done'));
      return;
    }

    const tracked = new Set<HTMLElement>();
    const pendingVisibleBatch: HTMLElement[] = [];
    let batchRaf: number | null = null;

    const flushVisibleBatch = () => {
      batchRaf = null;
      if (pendingVisibleBatch.length === 0) return;

      const batch = pendingVisibleBatch.splice(0, pendingVisibleBatch.length);
      batch.sort((a, b) => {
        const ra = a.getBoundingClientRect();
        const rb = b.getBoundingClientRect();
        if (Math.abs(ra.top - rb.top) > 16) return ra.top - rb.top;
        return ra.left - rb.left;
      });

      batch.forEach((el, idx) => {
        const delayMs = Math.min(idx, 5) * 55;
        revealElement(el, delayMs);
      });
    };

    const queueReveal = (el: HTMLElement) => {
      if (!pendingVisibleBatch.includes(el)) {
        pendingVisibleBatch.push(el);
      }
      if (batchRaf === null) {
        batchRaf = window.requestAnimationFrame(flushVisibleBatch);
      }
    };

    const observer = new IntersectionObserver(
      (entries) => {
        const newlyVisible: HTMLElement[] = [];
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          const el = entry.target as HTMLElement;
          observer.unobserve(el);
          newlyVisible.push(el);
        }
        if (newlyVisible.length === 0) return;

        newlyVisible.sort((a, b) => {
          const ra = a.getBoundingClientRect();
          const rb = b.getBoundingClientRect();
          if (Math.abs(ra.top - rb.top) > 16) return ra.top - rb.top;
          return ra.left - rb.left;
        });

        newlyVisible.forEach((el, idx) => {
          const delayMs = Math.min(idx, 5) * 55;
          revealElement(el, delayMs);
        });
      },
      {
        threshold: 0.01,
        rootMargin: '0px 0px -20px 0px',
      }
    );

    const scanCandidates = (scope: HTMLElement) => {
      const candidates: HTMLElement[] = [];
      if (scope !== root && scope.matches(CARD_SELECTOR)) {
        candidates.push(scope);
      }
      scope.querySelectorAll<HTMLElement>(CARD_SELECTOR).forEach((el) => {
        candidates.push(el);
      });

      const viewportThreshold = window.innerHeight * 0.94;
      for (const el of candidates) {
        if (!isEligibleRevealTarget(el, root)) continue;
        tracked.add(el);
        el.setAttribute(REVEAL_ATTR, 'pending');

        const rect = el.getBoundingClientRect();
        if (rect.top < viewportThreshold && rect.bottom > 0) {
          queueReveal(el);
        } else {
          observer.observe(el);
        }
      }
    };

    scanCandidates(root);

    const mutationObserver = new MutationObserver((mutations) => {
      const scopes = new Set<HTMLElement>();
      for (const mutation of mutations) {
        for (let i = 0; i < mutation.addedNodes.length; i += 1) {
          const node = mutation.addedNodes[i];
          if (node instanceof HTMLElement && node.isConnected) {
            scopes.add(node);
          }
        }
      }
      if (scopes.size === 0) return;

      for (const scope of scopes) {
        scanCandidates(scope);
      }
    });

    mutationObserver.observe(root, { childList: true, subtree: true });

    return () => {
      observer.disconnect();
      mutationObserver.disconnect();
      if (batchRaf !== null) window.cancelAnimationFrame(batchRaf);
      tracked.clear();
    };
  }, [containerRef, resetKey]);

  // Safety fallback if resize expands the viewport and exposes pending items
  useEffect(() => {
    const handleResize = () => {
      const root = containerRef.current;
      if (!root) return;
      const pending = root.querySelectorAll<HTMLElement>(`[${REVEAL_ATTR}="pending"]`);
      pending.forEach((el) => {
        const rect = el.getBoundingClientRect();
        if (rect.top < window.innerHeight * 0.96 && rect.bottom > 0) {
          revealElement(el, 0);
        }
      });
    };
    window.addEventListener('resize', handleResize, { passive: true });
    return () => window.removeEventListener('resize', handleResize);
  }, [containerRef]);
}
