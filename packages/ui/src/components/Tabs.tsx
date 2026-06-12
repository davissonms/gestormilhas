/**
 * <Tabs> — acessível com ARIA tablist/tab/tabpanel + keyboard nav (← →).
 * Implementação leve sem deps externas.
 */
import * as React from 'react';
import { cn } from '../lib/cn.js';

export interface TabDef {
  id: string;
  label: React.ReactNode;
  content: React.ReactNode;
  disabled?: boolean;
}

export interface TabsProps {
  tabs: TabDef[];
  defaultId?: string;
  activeId?: string;
  onChange?: (id: string) => void;
  className?: string;
  'aria-label'?: string;
}

export function Tabs({
  tabs,
  defaultId,
  activeId,
  onChange,
  className,
  'aria-label': ariaLabel,
}: TabsProps) {
  const [internal, setInternal] = React.useState(
    () => defaultId ?? tabs.find((t) => !t.disabled)?.id ?? tabs[0]?.id ?? '',
  );
  const current = activeId ?? internal;

  const setCurrent = (id: string) => {
    if (activeId === undefined) setInternal(id);
    onChange?.(id);
  };

  const tabRefs = React.useRef<Record<string, HTMLButtonElement | null>>({});

  const onKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>, idx: number) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft' && e.key !== 'Home' && e.key !== 'End')
      return;
    e.preventDefault();
    const enabledIdxs = tabs
      .map((t, i) => ({ t, i }))
      .filter(({ t }) => !t.disabled)
      .map(({ i }) => i);
    const pos = enabledIdxs.indexOf(idx);
    let nextPos = pos;
    if (e.key === 'ArrowRight') nextPos = (pos + 1) % enabledIdxs.length;
    if (e.key === 'ArrowLeft') nextPos = (pos - 1 + enabledIdxs.length) % enabledIdxs.length;
    if (e.key === 'Home') nextPos = 0;
    if (e.key === 'End') nextPos = enabledIdxs.length - 1;
    const nextIdx = enabledIdxs[nextPos];
    if (nextIdx === undefined) return;
    const id = tabs[nextIdx]!.id;
    setCurrent(id);
    tabRefs.current[id]?.focus();
  };

  return (
    <div className={cn('flex flex-col gap-4', className)}>
      <div
        role="tablist"
        aria-label={ariaLabel}
        className="flex gap-1 border-b border-neutral-200"
      >
        {tabs.map((t, idx) => {
          const selected = t.id === current;
          return (
            <button
              key={t.id}
              ref={(el) => {
                tabRefs.current[t.id] = el;
              }}
              role="tab"
              type="button"
              id={`tab-${t.id}`}
              aria-controls={`tabpanel-${t.id}`}
              aria-selected={selected}
              tabIndex={selected ? 0 : -1}
              disabled={t.disabled}
              data-testid={`tab-${t.id}`}
              onClick={() => !t.disabled && setCurrent(t.id)}
              onKeyDown={(e) => onKeyDown(e, idx)}
              className={cn(
                'px-4 py-2 text-sm font-medium -mb-px border-b-2 transition-colors',
                'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500',
                selected
                  ? 'border-primary-500 text-primary-700'
                  : 'border-transparent text-neutral-500 hover:text-neutral-900',
                t.disabled && 'opacity-50 cursor-not-allowed',
              )}
            >
              {t.label}
            </button>
          );
        })}
      </div>
      {tabs.map((t) => (
        <div
          key={t.id}
          role="tabpanel"
          id={`tabpanel-${t.id}`}
          aria-labelledby={`tab-${t.id}`}
          hidden={t.id !== current}
        >
          {t.id === current && t.content}
        </div>
      ))}
    </div>
  );
}
