import * as React from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import { AppShell, Button, cn } from '@gestormilhas/ui';
import { useAuth } from '../auth/useAuth.js';

interface SidebarItem {
  label: string;
  href: string;
}

const SIDEBAR_ITEMS: SidebarItem[] = [
  { label: 'Clientes', href: '/clientes' },
  { label: 'Onboarding', href: '/onboarding' },
  { label: 'Gerar link', href: '/onboarding/links' },
];

function SidebarNav({ items }: { items: SidebarItem[] }) {
  return (
    <nav className="flex flex-col gap-1">
      {items.map((item) => (
        <NavLink
          key={item.href}
          to={item.href}
          className={({ isActive }) =>
            cn(
              'px-3 py-2 rounded-md text-sm font-medium transition-colors',
              isActive
                ? 'bg-primary-50 text-primary-700'
                : 'text-neutral-900 hover:bg-neutral-100',
            )
          }
        >
          {item.label}
        </NavLink>
      ))}
    </nav>
  );
}

function UserMenu() {
  const { user } = useAuth();
  const navigate = useNavigate();
  if (!user) {
    return null;
  }
  return (
    <div className="flex items-center gap-3">
      <div className="hidden sm:flex flex-col items-end leading-tight">
        <span className="text-sm text-neutral-900">{user.nome}</span>
        {user.tenant && (
          <span className="text-xs text-neutral-500">{user.tenant.nome}</span>
        )}
      </div>
      <Button
        variant="ghost"
        size="sm"
        onClick={() => navigate('/logout')}
        aria-label="Sair"
      >
        Sair
      </Button>
    </div>
  );
}

export interface AuthenticatedLayoutProps {
  children: React.ReactNode;
}

export function AuthenticatedLayout({ children }: AuthenticatedLayoutProps) {
  return (
    <AppShell sidebar={<SidebarNav items={SIDEBAR_ITEMS} />} topbarRight={<UserMenu />}>
      {children}
    </AppShell>
  );
}
