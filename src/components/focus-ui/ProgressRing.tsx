import React, { useId } from 'react';

interface ProgressRingProps {
  value: number;
  max: number;
  size?: number;
  strokeWidth?: number;
  strokeClassName?: string;
  trackClassName?: string;
  label?: string;
  children?: React.ReactNode;
}

export function ProgressRing({
  value,
  max,
  size = 112,
  strokeWidth = 8,
  strokeClassName,
  trackClassName = 'stroke-[#E2DED5] dark:stroke-white/[0.08]',
  label,
  children,
}: ProgressRingProps) {
  const gradId = useId();
  const safeMax = max > 0 ? max : 1;
  const clampedRatio = Math.max(0, Math.min(1, value / safeMax));
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - clampedRatio);

  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={safeMax}
      aria-valuenow={Math.min(safeMax, Math.max(0, Math.round(value)))}
      className="relative inline-flex shrink-0 items-center justify-center"
      style={{ width: size, height: size }}
    >
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        className="-rotate-90 transform drop-shadow-[0_0_10px_rgba(245,197,24,0.28)]"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#FFF2B0" />
            <stop offset="55%" stopColor="#F5C518" />
            <stop offset="100%" stopColor="#C49014" />
          </linearGradient>
        </defs>
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          strokeWidth={strokeWidth}
          className={trackClassName}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={strokeClassName ? undefined : `url(#${gradId})`}
          strokeWidth={strokeWidth}
          strokeDasharray={circumference}
          strokeDashoffset={dashOffset}
          strokeLinecap="round"
          className={`${strokeClassName ?? ''} transition-[stroke-dashoffset] duration-300 ease-out`}
        />
      </svg>
      {children && (
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
          {children}
        </div>
      )}
    </div>
  );
}
