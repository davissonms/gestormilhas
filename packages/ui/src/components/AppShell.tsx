/**
 * <AppShell> — authenticated app shell (D-22, D-23).
 *
 * Layout: sidebar (left) + topbar (top) + main content slot.
 * Below the `md` breakpoint the sidebar collapses behind a drawer
 * toggled by a hamburger button (D-23 responsive contract).
 *
 * Huashu reference: built in the spirit of editorial calm dashboards —
 * single accent, hairline dividers, plenty of breathing room.
 */
import * as React from 'react';
import { cn } from '../lib/cn.js';
import { Logo } from './Logo.js';

export interface AppShellProps {
  /** Sidebar content (nav items, etc.). */
  sidebar: React.ReactNode;
  /** Optional topbar right-side slot (user menu, etc.). */
  topbarRight?: React.ReactNode;
  /** Main content. */
  children: React.ReactNode;
}

export function AppShell({ sidebar, topbarRight, children }: AppShellProps) {
  const [drawerOpen, setDrawerOpen] = React.useState(false);
  const closeDrawer = React.useCallback(() => setDrawerOpen(false), []);

  return (
    <div className="min-h-screen bg-neutral-50 text-neutral-900 flex flex-col">
      {/* Topbar */}
      <header
        className={cn(
          'h-14 flex items-center justify-between gap-4 px-4 md:px-6',
          'border-b border-neutral-200 bg-neutral-0',
        )}
      >
        <div className="flex items-center gap-3">
          <button
            type="button"
            aria-label="Abrir menu"
            aria-expanded={drawerOpen}
            aria-controls="app-shell-drawer"
            data-testid="app-shell-hamburger"
            className={cn(
              'md:hidden inline-flex h-9 w-9 items-center justify-center',
              'rounded-md hover:bg-neutral-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500',
            )}
            onClick={() => setDrawerOpen((v) => !v)}
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path
                d="M3 6h18M3 12h18M3 18h18"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
              />
            </svg>
          </button>
          <Logo size={24} />
        </div>
        <div className="flex items-center gap-3">{topbarRight}</div>
      </header>

      <div className="flex flex-1 min-h-0">
        {/* Sidebar — desktop */}
        <aside
          className={cn(
            'hidden md:flex md:w-60 lg:w-64 flex-col gap-1',
            'border-r border-neutral-200 bg-neutral-0 p-4',
          )}
        >
          {sidebar}
        </aside>

        {/* Drawer — mobile overlay */}
        {drawerOpen && (
          <div
            className="md:hidden fixed inset-0 z-40 bg-neutral-900/40"
            data-testid="app-shell-drawer-backdrop"
            onClick={closeDrawer}
          />
        )}
        <aside
          id="app-shell-drawer"
          data-testid="app-shell-drawer"
          aria-hidden={!drawerOpen}
          className={cn(
            'md:hidden fixed inset-y-0 left-0 z-50 w-72 bg-neutral-0',
            'border-r border-neutral-200 p-4 transition-transform duration-base ease-standard',
            drawerOpen ? 'translate-x-0' : '-translate-x-full',
          )}
        >
          <div className="flex items-center justify-between mb-4">
            <Logo size={24} />
            <button
              type="button"
              aria-label="Fechar menu"
              data-testid="app-shell-drawer-close"
              className="h-9 w-9 inline-flex items-center justify-center rounded-md hover:bg-neutral-100"
              onClick={closeDrawer}
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <path
                  d="M6 6l12 12M6 18L18 6"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                />
              </svg>
            </button>
          </div>
          <div className="flex flex-col gap-1" onClick={closeDrawer}>
            {sidebar}
          </div>
        </aside>

        {/* Main */}
        <main className="flex-1 min-w-0 p-4 md:p-6">{children}</main>
      </div>
    </div>
  );
}
