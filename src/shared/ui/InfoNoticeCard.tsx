import { LucideIcon } from 'lucide-react';

interface InfoNoticeCardProps {
  icon: LucideIcon;
  title: string;
  body: string;
  meta?: string;
}

export function InfoNoticeCard({ icon: Icon, title, body, meta }: InfoNoticeCardProps) {
  return (
    <div className="luxury-card rounded-xl p-6">
      <div className="flex items-center justify-between gap-2 text-slate-900 dark:text-[#FFFFFF]">
        <div className="flex items-center gap-2.5">
          <Icon className="h-4 w-4 text-[#8B6D1B] dark:text-[#FFE26A]" aria-hidden="true" />
          <h3 className="font-display text-sm font-semibold">{title}</h3>
        </div>
        {meta && <span className="text-xs text-slate-500 dark:text-[#A3A3A3]">{meta}</span>}
      </div>
      <p className="mt-2.5 text-sm leading-relaxed text-slate-600 dark:text-[#A3A3A3]">{body}</p>
    </div>
  );
}
