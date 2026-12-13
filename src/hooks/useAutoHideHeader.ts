import { useEffect, useRef, useState } from 'react';

interface UseAutoHideHeaderOptions {
  /** Minimum scroll offset from the top (px) before auto-hide can engage. */
  topRevealOffset?: number;
  /** Accumulated downward scroll (px) required before hiding the header. */
  hideThreshold?: number;
  /** Accumulated upward scroll (px) required before revealing the header. */
  showThreshold?: number;
  /** Keep the header visible when interactive menus/drawers inside it are open. */
  lockedVisible?: boolean;
  /** Reset visibility to shown whenever the active route/section changes. */
  resetKey?: string;
}

export function useAutoHideHeader({
  topRevealOffset = 56,
  hideThreshold = 10,
  showThreshold = 6,
  lockedVisible = false,
  resetKey,
}: UseAutoHideHeaderOptions = {}): boolean {
  const [visible, setVisible] = useState(true);
  const lastYRef = useRef(0);
  const directionAccumRef = useRef(0);
  const rafRef = useRef<number | null>(null);
  const lockedRef = useRef(lockedVisible);
  lockedRef.current = lockedVisible;

  useEffect(() => {
    setVisible(true);
    const currentY = Math.max(0, window.scrollY || document.documentElement.scrollTop || 0);
    lastYRef.current = currentY;
    directionAccumRef.current = 0;
  }, [resetKey]);

  useEffect(() => {
    if (lockedVisible) {
      setVisible(true);
      directionAccumRef.current = 0;
    }
  }, [lockedVisible]);

  useEffect(() => {
    const getClampedScrollY = () => {
      const maxScroll = Math.max(
        0,
        document.documentElement.scrollHeight - window.innerHeight
      );
      const rawY = window.scrollY || document.documentElement.scrollTop || 0;
      return Math.min(maxScroll, Math.max(0, rawY));
    };

    lastYRef.current = getClampedScrollY();

    const updateVisibility = () => {
      rafRef.current = null;

      if (lockedRef.current) {
        lastYRef.current = getClampedScrollY();
        directionAccumRef.current = 0;
        setVisible(true);
        return;
      }

      const currentY = getClampedScrollY();
      const delta = currentY - lastYRef.current;
      lastYRef.current = currentY;

      if (currentY <= topRevealOffset) {
        directionAccumRef.current = 0;
        setVisible((prev) => (prev ? prev : true));
        return;
      }

      if (Math.abs(delta) < 1.5) {
        return;
      }

      if (delta > 0) {
        if (directionAccumRef.current < 0) {
          directionAccumRef.current = 0;
        }
        directionAccumRef.current += delta;
        if (directionAccumRef.current >= hideThreshold) {
          setVisible((prev) => (prev ? false : prev));
        }
      } else {
        if (directionAccumRef.current > 0) {
          directionAccumRef.current = 0;
        }
        directionAccumRef.current += delta;
        if (directionAccumRef.current <= -showThreshold) {
          setVisible((prev) => (prev ? prev : true));
        }
      }
    };

    const handleScroll = () => {
      if (rafRef.current !== null) return;
      rafRef.current = window.requestAnimationFrame(updateVisibility);
    };

    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', handleScroll);
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [topRevealOffset, hideThreshold, showThreshold]);

  return visible || lockedVisible;
}
