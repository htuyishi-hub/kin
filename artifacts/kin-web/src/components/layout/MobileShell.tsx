import React from 'react';

interface MobileShellProps {
  children: React.ReactNode;
}

/**
 * Full-screen app layout.
 * Do not simulate a phone frame, Android/iOS status bar, device notch,
 * system indicators, or home indicator inside the web application.
 * The operating system owns those elements in native builds.
 */
export function MobileShell({ children }: MobileShellProps) {
  return (
    <main className="min-h-[100svh] w-full overflow-x-hidden bg-[#101010] text-[#F7F5EF] selection:bg-[#FFC629]/30">
      {children}
    </main>
  );
}
