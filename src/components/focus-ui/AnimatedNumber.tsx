import { useEffect, useState } from 'react';

export function AnimatedNumber({
  value,
  durationMs = 550,
  className = '',
}: {
  value: number;
  durationMs?: number;
  className?: string;
}) {
  const [displayValue, setDisplayValue] = useState(value);

  useEffect(() => {
    const startVal = displayValue;
    const diff = value - startVal;
    if (diff === 0) return;

    let rafId = 0;
    const startTime = performance.now();

    const tick = (now: number) => {
      const progress = Math.min(1, (now - startTime) / durationMs);
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplayValue(Math.round(startVal + diff * eased));
      if (progress < 1) {
        rafId = requestAnimationFrame(tick);
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [value, durationMs]);

  return (
    <span className={`font-mono tabular-nums ${className}`}>
      {displayValue.toLocaleString()}
    </span>
  );
}
