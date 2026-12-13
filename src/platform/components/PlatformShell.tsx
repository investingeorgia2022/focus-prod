import React, { useRef } from 'react';
import { Footer } from '../../components/layout/Footer';
import { TopNav } from '../../components/layout/TopNav';
import {
  MobileBottomNav,
  OfflineIndicator,
} from '../../components/pwa/PWAControls';
import { useGlobalScrollReveal } from '../../hooks/useGlobalScrollReveal';
import type { PlatformSection } from '../../types/navigation';

interface PlatformShellProps {
  activeSection: PlatformSection;
  pageKey?: string;
  onNavigate: (section: PlatformSection) => void;
  children: React.ReactNode;
}

export function PlatformShell({
  activeSection,
  pageKey,
  onNavigate,
  children,
}: PlatformShellProps) {
  const mainRef = useRef<HTMLElement | null>(null);
  const transitionKey = pageKey ?? activeSection;
  useGlobalScrollReveal(mainRef, transitionKey);

  return (
    <div className="luxury-canvas flex min-h-screen flex-col overflow-x-clip text-slate-900 transition-colors duration-200 dark:text-[#FFFFFF]">
      <OfflineIndicator />
      <TopNav activeSection={activeSection} onNavigate={onNavigate} />
      <main ref={mainRef} className="flex-1 pb-24 md:pb-0">
        <div key={transitionKey} className="focus-page-enter">
          {children}
        </div>
      </main>
      <Footer onNavigate={onNavigate} />
      <MobileBottomNav activeSection={activeSection} onNavigate={onNavigate} />
    </div>
  );
}
