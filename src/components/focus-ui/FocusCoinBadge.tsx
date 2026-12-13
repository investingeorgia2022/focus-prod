interface FocusCoinMarkProps {
  className?: string;
}

/**
 * Custom geometric FocusCoin medallion mark representing internal non-monetary recognition points.
 */
export function FocusCoinMark({ className = 'h-5 w-5' }: FocusCoinMarkProps) {
  return (
    <svg
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden="true"
      className={`${className} drop-shadow-[0_0_8px_rgba(245,197,24,0.4)]`}
    >
      <defs>
        <linearGradient id="focusCoinGrad" x1="4" y1="4" x2="28" y2="28" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFF2B0" />
          <stop offset="50%" stopColor="#F5C518" />
          <stop offset="100%" stopColor="#B88714" />
        </linearGradient>
      </defs>
      <circle cx="16" cy="16" r="14" fill="url(#focusCoinGrad)" />
      <circle cx="16" cy="16" r="11" stroke="#090909" strokeOpacity="0.32" strokeWidth="1.25" />
      <circle cx="16" cy="16" r="5" fill="#12100A" />
      <circle cx="16" cy="16" r="2.2" fill="#FFE26A" />
    </svg>
  );
}

interface FocusCoinBalanceProps {
  amount: number;
  label?: string;
  size?: 'sm' | 'md' | 'lg';
}

export function FocusCoinBalance({
  amount,
  label,
  size = 'md',
}: FocusCoinBalanceProps) {
  const valueClass =
    size === 'lg'
      ? 'text-3xl font-bold'
      : size === 'sm'
      ? 'text-base font-semibold'
      : 'text-xl font-bold';

  const markClass =
    size === 'lg' ? 'h-8 w-8' : size === 'sm' ? 'h-4 w-4' : 'h-6 w-6';

  return (
    <div className="inline-flex items-center gap-2.5">
      <FocusCoinMark className={`${markClass} shrink-0`} />
      <div className="flex flex-col">
        <span
          className={`font-mono tabular-nums tracking-tight text-slate-950 dark:text-[#FFFFFF] ${valueClass}`}
        >
          {amount.toLocaleString()}
        </span>
        {label && <span className="text-xs text-slate-500 dark:text-[#A3A3A3]">{label}</span>}
      </div>
    </div>
  );
}
