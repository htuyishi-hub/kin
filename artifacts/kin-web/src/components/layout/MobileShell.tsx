import React from 'react';
import { Link } from 'wouter';

interface MobileShellProps {
  children: React.ReactNode;
}

export function MobileShell({ children }: MobileShellProps) {

  return (
    <div className="min-h-screen bg-[#101010] text-[#F7F5EF] flex flex-col items-center justify-center sm:py-8 sm:px-4 selection:bg-[#FFC629]/30">
      {/* Desktop Top Control Bar */}
      <header className="hidden sm:flex items-center justify-between w-full max-w-[420px] mb-3 px-2 text-xs text-[#B7B4AC]">
        <div className="flex items-center gap-2">
          <span className="flex h-2 w-2 rounded-full bg-[#3FB950] animate-pulse" />
          <span className="font-semibold text-[#F7F5EF] tracking-wide">kinn Live Mobile View</span>
        </div>
        <div className="flex items-center gap-3">
          <Link
            href="/landing"
            className="hover:text-[#F7F5EF] transition-colors underline-offset-4 hover:underline"
          >
            Landing Page
          </Link>
          <span className="text-[#353535]">|</span>
          <span className="text-[#B7B4AC]/70 font-mono">v1.0.0</span>
        </div>
      </header>

      {/* Device Frame */}
      <div className="w-full sm:max-w-[420px] sm:min-h-[850px] sm:h-[860px] sm:rounded-[48px] sm:border-[8px] sm:border-[#2D2D2D] sm:shadow-[0_25px_70px_rgba(0,0,0,0.85)] bg-[#101010] flex flex-col relative overflow-hidden flex-1 sm:flex-none">
        {/* Inner Screen Content */}
        <div className="flex-1 flex flex-col overflow-y-auto overflow-x-hidden relative">
          {children}
        </div>

        {/* iOS Home Indicator Bar */}
        <div className="w-full py-2 flex justify-center items-center select-none bg-[#101010] pointer-events-none">
          <div className="w-36 h-1 rounded-full bg-white/25" />
        </div>
      </div>
    </div>
  );
}
