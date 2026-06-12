import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AppShell } from '../AppShell.js';

beforeEach(() => {
  // jsdom does not implement matchMedia; many UI libs touch it.
  if (!window.matchMedia) {
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      value: (query: string) => ({
        matches: false,
        media: query,
        onchange: null,
        addEventListener: () => {},
        removeEventListener: () => {},
        addListener: () => {},
        removeListener: () => {},
        dispatchEvent: () => false,
      }),
    });
  }
});

describe('<AppShell>', () => {
  it('renders children in main', () => {
    render(
      <AppShell sidebar={<nav>nav-items</nav>}>
        <p>main content</p>
      </AppShell>,
    );
    expect(screen.getByText('main content')).toBeInTheDocument();
  });

  it('renders sidebar content', () => {
    render(
      <AppShell sidebar={<a href="/clientes">Clientes</a>}>
        <p>x</p>
      </AppShell>,
    );
    // sidebar content appears in both desktop aside and drawer
    expect(screen.getAllByText('Clientes').length).toBeGreaterThanOrEqual(1);
  });

  it('toggles mobile drawer via the hamburger button', async () => {
    render(
      <AppShell sidebar={<a href="/clientes">Clientes</a>}>
        <p>x</p>
      </AppShell>,
    );
    const drawer = screen.getByTestId('app-shell-drawer');
    expect(drawer).toHaveAttribute('aria-hidden', 'true');

    const hamburger = screen.getByTestId('app-shell-hamburger');
    expect(hamburger).toHaveAttribute('aria-expanded', 'false');

    await userEvent.click(hamburger);

    expect(drawer).toHaveAttribute('aria-hidden', 'false');
    expect(hamburger).toHaveAttribute('aria-expanded', 'true');
    // Backdrop now present
    expect(screen.getByTestId('app-shell-drawer-backdrop')).toBeInTheDocument();
  });

  it('closes drawer when backdrop is clicked', async () => {
    render(
      <AppShell sidebar={<a href="/clientes">Clientes</a>}>
        <p>x</p>
      </AppShell>,
    );
    await userEvent.click(screen.getByTestId('app-shell-hamburger'));
    expect(screen.getByTestId('app-shell-drawer')).toHaveAttribute('aria-hidden', 'false');

    await userEvent.click(screen.getByTestId('app-shell-drawer-backdrop'));
    expect(screen.getByTestId('app-shell-drawer')).toHaveAttribute('aria-hidden', 'true');
  });
});
