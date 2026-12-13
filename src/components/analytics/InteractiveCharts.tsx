import { useId, useState } from 'react';
import { useI18n } from '../../i18n/I18nContext';

export interface ChartContainerProps {
  title: string;
  subtitle?: string;
  emptyLabel: string;
  isEmpty?: boolean;
  children: React.ReactNode;
}

export function ChartCard({
  title,
  subtitle,
  emptyLabel,
  isEmpty = false,
  children,
}: ChartContainerProps) {
  return (
    <section className="luxury-card flex flex-col rounded-2xl p-5">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="font-display truncate text-sm font-bold text-slate-950 dark:text-[#FFFFFF]">
            {title}
          </h3>
          {subtitle && (
            <p className="mt-0.5 truncate text-xs text-slate-500 dark:text-[#A3A3A3]">
              {subtitle}
            </p>
          )}
        </div>
      </div>
      {isEmpty ? (
        <div className="mt-4 flex h-44 items-center justify-center rounded-xl border border-dashed border-[#E2DED5] bg-[#F7F6F2] px-4 text-center text-xs text-slate-500 dark:border-white/[0.1] dark:bg-[#0B0B0B] dark:text-[#A3A3A3]">
          {emptyLabel}
        </div>
      ) : (
        <div className="mt-4 flex-1">{children}</div>
      )}
    </section>
  );
}

export interface SeriesPoint {
  label: string;
  primary: number;
  secondary?: number;
}

export function AreaLineChart({
  data,
  primaryLabel,
  secondaryLabel,
  unit = '',
  strokeColor = '#F5C518',
  secondaryColor = '#B89635',
}: {
  data: SeriesPoint[];
  primaryLabel: string;
  secondaryLabel?: string;
  unit?: string;
  strokeColor?: string;
  secondaryColor?: string;
}) {
  const { dir } = useI18n();
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const gradPrimaryId = useId();
  const gradSecondaryId = useId();

  if (data.length === 0) return null;

  const width = 460;
  const height = 172;
  const padX = 28;
  const padTop = 20;
  const padBottom = 26;
  const plotW = width - padX * 2;
  const plotH = height - padTop - padBottom;

  const maxVal = Math.max(
    1,
    ...data.map((d) => Math.max(d.primary, d.secondary ?? 0))
  );

  const ordered = dir === 'rtl' ? [...data].reverse() : data;

  const coords = ordered.map((pt, i) => {
    const x =
      ordered.length === 1
        ? padX + plotW / 2
        : padX + (i / (ordered.length - 1)) * plotW;
    const y1 = padTop + plotH - (pt.primary / maxVal) * plotH;
    const y2 =
      pt.secondary !== undefined
        ? padTop + plotH - (pt.secondary / maxVal) * plotH
        : undefined;
    return { ...pt, x, y1, y2, i };
  });

  const linePath = coords
    .map((c, idx) => `${idx === 0 ? 'M' : 'L'}${c.x.toFixed(1)},${c.y1.toFixed(1)}`)
    .join(' ');
  const areaPath =
    coords.length > 1
      ? `${linePath} L${coords[coords.length - 1].x.toFixed(1)},${(padTop + plotH).toFixed(1)} L${coords[0].x.toFixed(1)},${(padTop + plotH).toFixed(1)} Z`
      : '';

  const secondaryPath =
    secondaryLabel && coords.some((c) => c.y2 !== undefined)
      ? coords
          .map(
            (c, idx) =>
              `${idx === 0 ? 'M' : 'L'}${c.x.toFixed(1)},${(c.y2 ?? padTop + plotH).toFixed(1)}`
          )
          .join(' ')
      : '';

  const secondaryAreaPath =
    secondaryPath && coords.length > 1
      ? `${secondaryPath} L${coords[coords.length - 1].x.toFixed(1)},${(padTop + plotH).toFixed(1)} L${coords[0].x.toFixed(1)},${(padTop + plotH).toFixed(1)} Z`
      : '';

  const activeIndex = hoverIdx !== null ? hoverIdx : coords.length - 1;
  const activePoint = coords[activeIndex] ?? null;
  const labelStep = Math.max(1, Math.ceil(coords.length / 5));

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-3">
          <span className="inline-flex items-center gap-1.5 font-medium text-slate-700 dark:text-[#CFCFCF]">
            <span
              className="inline-block h-2.5 w-2.5 rounded-full shadow-[0_0_8px_rgba(245,197,24,0.65)]"
              style={{ backgroundColor: strokeColor }}
            />
            {primaryLabel}
          </span>
          {secondaryLabel && (
            <span className="inline-flex items-center gap-1.5 font-medium text-slate-700 dark:text-[#A3A3A3]">
              <span
                className="inline-block h-2.5 w-2.5 rounded-full"
                style={{ backgroundColor: secondaryColor }}
              />
              {secondaryLabel}
            </span>
          )}
        </div>
        {activePoint && (
          <span className="rounded-lg border border-[#F5C518]/35 bg-[#F5C518]/12 px-2 py-0.5 font-mono text-[11px] font-bold tabular-nums text-[#8B6D1B] dark:text-[#FFE26A]">
            {activePoint.label} · {activePoint.primary}
            {unit}
            {activePoint.secondary !== undefined && secondaryLabel
              ? ` / ${activePoint.secondary}${unit}`
              : ''}
          </span>
        )}
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="h-44 w-full overflow-visible"
        role="img"
        aria-label={primaryLabel}
      >
        <defs>
          <linearGradient id={gradPrimaryId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={strokeColor} stopOpacity="0.38" />
            <stop offset="65%" stopColor={strokeColor} stopOpacity="0.1" />
            <stop offset="100%" stopColor={strokeColor} stopOpacity="0.01" />
          </linearGradient>
          <linearGradient id={gradSecondaryId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={secondaryColor} stopOpacity="0.22" />
            <stop offset="100%" stopColor={secondaryColor} stopOpacity="0.01" />
          </linearGradient>
        </defs>

        {[0, 0.5, 1].map((tick) => {
          const y = padTop + plotH - tick * plotH;
          const val = Math.round(tick * maxVal);
          return (
            <g key={tick}>
              <line
                x1={padX}
                y1={y}
                x2={width - padX}
                y2={y}
                className="stroke-[#E2DED5] dark:stroke-white/[0.08]"
                strokeDasharray="3 3"
                strokeWidth="1"
              />
              <text
                x={padX - 4}
                y={y + 3}
                textAnchor="end"
                className="fill-slate-400 font-mono text-[9px] tabular-nums dark:fill-[#8A8A8A]"
              >
                {val}
              </text>
            </g>
          );
        })}

        {secondaryAreaPath && <path d={secondaryAreaPath} fill={`url(#${gradSecondaryId})`} />}
        {areaPath && <path d={areaPath} fill={`url(#${gradPrimaryId})`} />}

        {secondaryPath && (
          <path
            d={secondaryPath}
            fill="none"
            stroke={secondaryColor}
            strokeWidth="1.6"
            strokeDasharray="4 3"
            strokeLinecap="round"
          />
        )}

        <path
          d={linePath}
          fill="none"
          stroke={strokeColor}
          strokeWidth="2.4"
          strokeLinecap="round"
          style={{ filter: 'drop-shadow(0 0 6px rgba(245, 197, 24, 0.45))' }}
        />

        {coords.map((pt, idx) => {
          const isFocus = idx === activeIndex;
          return (
            <g
              key={`${pt.label}-${idx}`}
              onMouseEnter={() => setHoverIdx(idx)}
              onMouseLeave={() => setHoverIdx(null)}
              className="cursor-pointer"
            >
              {isFocus && (
                <>
                  <line
                    x1={pt.x}
                    y1={pt.y1}
                    x2={pt.x}
                    y2={padTop + plotH}
                    stroke={strokeColor}
                    strokeOpacity="0.35"
                    strokeDasharray="2 2"
                  />
                  <circle cx={pt.x} cy={pt.y1} r={10} fill={strokeColor} fillOpacity="0.22" />
                </>
              )}
              <circle
                cx={pt.x}
                cy={pt.y1}
                r={isFocus ? 4.5 : 2.3}
                fill={isFocus ? '#FFF2B0' : strokeColor}
                stroke={isFocus ? strokeColor : 'none'}
                strokeWidth={isFocus ? 1.5 : 0}
                className="transition-all duration-150"
              />
              {pt.y2 !== undefined && (
                <circle
                  cx={pt.x}
                  cy={pt.y2}
                  r={isFocus ? 3.5 : 1.8}
                  fill={secondaryColor}
                />
              )}
              <rect
                x={pt.x - 10}
                y={padTop}
                width={20}
                height={plotH}
                fill="transparent"
              />
              {(idx % labelStep === 0 || idx === coords.length - 1) && (
                <text
                  x={pt.x}
                  y={height - 6}
                  textAnchor="middle"
                  className="fill-slate-400 font-mono text-[9px] dark:fill-[#8A8A8A]"
                >
                  {pt.label}
                </text>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
}

export function GroupedBarChart({
  data,
  primaryLabel,
  secondaryLabel,
  primaryColor = '#F5C518',
  secondaryColor = '#737373',
  unit = '',
}: {
  data: SeriesPoint[];
  primaryLabel: string;
  secondaryLabel?: string;
  primaryColor?: string;
  secondaryColor?: string;
  unit?: string;
}) {
  const { dir } = useI18n();
  const [activeIdx, setActiveIdx] = useState<number | null>(null);
  const barGradId = useId();

  if (data.length === 0) return null;

  const width = 460;
  const height = 165;
  const padX = 28;
  const padTop = 14;
  const padBottom = 26;
  const plotW = width - padX * 2;
  const plotH = height - padTop - padBottom;

  const maxVal = Math.max(
    1,
    ...data.map((d) => Math.max(d.primary, d.secondary ?? 0))
  );
  const ordered = dir === 'rtl' ? [...data].reverse() : data;
  const slotW = plotW / ordered.length;
  const barW = secondaryLabel
    ? Math.max(4, Math.min(14, slotW * 0.32))
    : Math.max(6, Math.min(24, slotW * 0.56));
  const labelStep = Math.max(1, Math.ceil(ordered.length / 5));

  const inspected =
    activeIdx !== null ? ordered[activeIdx] ?? null : ordered[ordered.length - 1] ?? null;

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-3">
          <span className="inline-flex items-center gap-1.5 font-medium text-slate-700 dark:text-[#CFCFCF]">
            <span
              className="inline-block h-2.5 w-2.5 rounded-full"
              style={{ backgroundColor: primaryColor }}
            />
            {primaryLabel}
          </span>
          {secondaryLabel && (
            <span className="inline-flex items-center gap-1.5 font-medium text-slate-700 dark:text-[#A3A3A3]">
              <span
                className="inline-block h-2.5 w-2.5 rounded-full"
                style={{ backgroundColor: secondaryColor }}
              />
              {secondaryLabel}
            </span>
          )}
        </div>
        {inspected && (
          <span className="rounded-lg border border-[#F5C518]/35 bg-[#F5C518]/12 px-2 py-0.5 font-mono text-[11px] font-bold tabular-nums text-[#8B6D1B] dark:text-[#FFE26A]">
            {inspected.label} · {inspected.primary}
            {unit}
            {inspected.secondary !== undefined && secondaryLabel
              ? ` / ${inspected.secondary}${unit}`
              : ''}
          </span>
        )}
      </div>

      <svg viewBox={`0 0 ${width} ${height}`} className="h-44 w-full" role="img" aria-label={primaryLabel}>
        <defs>
          <linearGradient id={barGradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#FFE570" />
            <stop offset="55%" stopColor={primaryColor} />
            <stop offset="100%" stopColor="#B88714" />
          </linearGradient>
        </defs>

        {[0, 0.5, 1].map((tick) => {
          const y = padTop + plotH - tick * plotH;
          return (
            <g key={tick}>
              <line
                x1={padX}
                y1={y}
                x2={width - padX}
                y2={y}
                className="stroke-[#E2DED5] dark:stroke-white/[0.08]"
                strokeDasharray="3 3"
              />
              <text
                x={padX - 4}
                y={y + 3}
                textAnchor="end"
                className="fill-slate-400 font-mono text-[9px] tabular-nums dark:fill-[#8A8A8A]"
              >
                {Math.round(tick * maxVal)}
              </text>
            </g>
          );
        })}

        {ordered.map((pt, idx) => {
          const cx = padX + slotW * idx + slotW / 2;
          const h1 = (pt.primary / maxVal) * plotH;
          const y1 = padTop + plotH - h1;
          const h2 = pt.secondary !== undefined ? (pt.secondary / maxVal) * plotH : 0;
          const y2 = padTop + plotH - h2;

          return (
            <g
              key={`${pt.label}-${idx}`}
              onMouseEnter={() => setActiveIdx(idx)}
              onMouseLeave={() => setActiveIdx(null)}
              className="cursor-pointer"
            >
              <rect
                x={secondaryLabel ? cx - barW - 1 : cx - barW / 2}
                y={y1}
                width={barW}
                height={Math.max(0, h1)}
                rx={3}
                fill={primaryColor === '#F5C518' || primaryColor === '#D4AF37' ? `url(#${barGradId})` : primaryColor}
                fillOpacity={activeIdx === idx ? 1 : 0.88}
              />
              {secondaryLabel && pt.secondary !== undefined && (
                <rect
                  x={cx + 1}
                  y={y2}
                  width={barW}
                  height={Math.max(0, h2)}
                  rx={3}
                  fill={secondaryColor}
                  fillOpacity={activeIdx === idx ? 1 : 0.82}
                />
              )}
              {(idx % labelStep === 0 || idx === ordered.length - 1) && (
                <text
                  x={cx}
                  y={height - 6}
                  textAnchor="middle"
                  className="fill-slate-400 font-mono text-[9px] dark:fill-[#8A8A8A]"
                >
                  {pt.label}
                </text>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
}

export function HorizontalBarChart({
  items,
  unit = '',
  barColor,
}: {
  items: Array<{ label: string; value: number; secondaryText?: string }>;
  unit?: string;
  barColor?: string;
}) {
  const maxVal = Math.max(1, ...items.map((i) => i.value));

  return (
    <div className="space-y-3">
      {items.slice(0, 7).map((item, idx) => {
        const pct = Math.max(2, Math.round((item.value / maxVal) * 100));
        return (
          <div key={`${item.label}-${idx}`} className="space-y-1.5">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="truncate font-medium text-slate-800 dark:text-[#FFFFFF]">
                {item.label}
              </span>
              <span className="shrink-0 font-mono text-xs font-semibold tabular-nums text-[#8B6D1B] dark:text-[#FFE26A]">
                {item.value.toLocaleString()}
                {unit}
                {item.secondaryText ? ` · ${item.secondaryText}` : ''}
              </span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-[#E2DED5] dark:bg-white/[0.06]">
              <div
                className="h-full rounded-full transition-all duration-300"
                style={{
                  width: `${Math.min(100, pct)}%`,
                  background: barColor
                    ? barColor
                    : 'linear-gradient(90deg, #B88714 0%, #F5C518 60%, #FFE570 100%)',
                }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}

const DONUT_COLORS = ['#F5C518', '#FFE26A', '#C49014', '#8A6B1C', '#E5E5E5', '#525252'];

export function DonutBreakdownChart({
  segments,
}: {
  segments: Array<{ label: string; value: number; color?: string }>;
}) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const total = segments.reduce((sum, s) => sum + s.value, 0);
  if (total === 0) return null;

  const size = 136;
  const cx = size / 2;
  const cy = size / 2;
  const r = 48;
  const circumference = 2 * Math.PI * r;

  let cumulativeOffset = 0;

  return (
    <div className="flex flex-col items-center gap-4 sm:flex-row">
      <div className="relative shrink-0">
        <svg
          viewBox={`0 0 ${size} ${size}`}
          className="h-32 w-32 -rotate-90 drop-shadow-[0_0_12px_rgba(245,197,24,0.2)]"
        >
          {segments.map((seg, idx) => {
            const fraction = seg.value / total;
            const dash = fraction * circumference;
            const strokeColor = seg.color ?? DONUT_COLORS[idx % DONUT_COLORS.length];
            const offset = cumulativeOffset;
            cumulativeOffset += dash;
            return (
              <circle
                key={`${seg.label}-${idx}`}
                cx={cx}
                cy={cy}
                r={r}
                fill="none"
                stroke={strokeColor}
                strokeWidth={hoveredIdx === idx ? 18 : 14}
                strokeDasharray={`${dash} ${circumference}`}
                strokeDashoffset={-offset}
                onMouseEnter={() => setHoveredIdx(idx)}
                onMouseLeave={() => setHoveredIdx(null)}
                className="cursor-pointer transition-all duration-150"
              />
            );
          })}
        </svg>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="font-mono text-base font-bold tabular-nums text-slate-950 dark:text-[#FFE26A]">
            {hoveredIdx !== null ? segments[hoveredIdx]?.value ?? total : total}
          </span>
        </div>
      </div>

      <div className="grid flex-1 grid-cols-1 gap-1.5 sm:grid-cols-2">
        {segments.map((seg, idx) => {
          const pct = Math.round((seg.value / total) * 100);
          const color = seg.color ?? DONUT_COLORS[idx % DONUT_COLORS.length];
          return (
            <div
              key={`${seg.label}-${idx}`}
              onMouseEnter={() => setHoveredIdx(idx)}
              onMouseLeave={() => setHoveredIdx(null)}
              className="flex items-center justify-between gap-2 rounded-lg px-2 py-1 text-xs hover:bg-[#F7F6F2] dark:hover:bg-white/[0.05]"
            >
              <span className="flex min-w-0 items-center gap-1.5">
                <span
                  className="inline-block h-2.5 w-2.5 shrink-0 rounded-full"
                  style={{ backgroundColor: color }}
                />
                <span className="truncate font-medium text-slate-700 dark:text-[#A3A3A3]">
                  {seg.label}
                </span>
              </span>
              <span className="shrink-0 font-mono font-semibold tabular-nums text-slate-900 dark:text-[#FFFFFF]">
                {seg.value} ({pct}%)
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function WeekdayActivityChart({
  days,
  weekdayLabels,
  unit,
  sessionUnit = 's',
  taskUnit = 't',
}: {
  days: Array<{ dayOfWeek: number; minutes: number; sessions: number; tasksCompleted: number }>;
  weekdayLabels: readonly string[];
  unit: string;
  sessionUnit?: string;
  taskUnit?: string;
}) {
  const maxMinutes = Math.max(1, ...days.map((d) => d.minutes));

  return (
    <div className="grid grid-cols-7 gap-2 pt-2">
      {days.map((d) => {
        const intensity = d.minutes / maxMinutes;
        const bgClass =
          d.minutes === 0
            ? 'border-[#E2DED5] bg-[#F7F6F2] text-slate-500 dark:border-white/[0.08] dark:bg-[#0D0D0D] dark:text-[#A3A3A3]'
            : intensity >= 0.7
            ? 'btn-gold-luxury border-[#FFE26A]'
            : intensity >= 0.35
            ? 'border-[#D4AF37]/50 bg-[#F5C518]/20 text-slate-950 dark:bg-[#2A210B] dark:text-[#FFE26A]'
            : 'border-[#A88932]/40 bg-[#E8D59A]/25 text-slate-900 dark:border-white/[0.1] dark:bg-[#191919] dark:text-[#FFFFFF]';
        return (
          <div
            key={d.dayOfWeek}
            className={`flex flex-col items-center justify-between rounded-xl border p-2.5 text-center ${bgClass}`}
          >
            <span className="text-[11px] font-semibold">
              {weekdayLabels[d.dayOfWeek] ?? d.dayOfWeek}
            </span>
            <span className="mt-2 font-mono text-sm font-bold tabular-nums">
              {d.minutes}
              {unit}
            </span>
            <span className="mt-1 font-mono text-[10px] opacity-85 tabular-nums">
              {d.sessions}
              {sessionUnit} · {d.tasksCompleted}
              {taskUnit}
            </span>
          </div>
        );
      })}
    </div>
  );
}
