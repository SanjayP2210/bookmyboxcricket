import { fireEvent, render, screen } from '@testing-library/react';
import { createRef, type ComponentProps } from 'react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import { BUSINESS_NAVIGATION } from './navigation';
import { Sidebar } from './Sidebar';

type SidebarProps = ComponentProps<typeof Sidebar>;

function renderSidebar(props: Partial<SidebarProps> = {}) {
  const returnFocusRef = createRef<HTMLButtonElement>();
  const onClose = vi.fn();
  const view = (overrides: Partial<SidebarProps>) => (
    <MemoryRouter>
      <button ref={returnFocusRef} type="button">
        Open navigation
      </button>
      <Sidebar navigation={BUSINESS_NAVIGATION} variant="drawer" open onClose={onClose} returnFocusRef={returnFocusRef} {...props} {...overrides} />
    </MemoryRouter>
  );
  const result = render(view({}));
  return { ...result, onClose, returnFocusRef, rerenderWith: (o: Partial<SidebarProps>) => result.rerender(view(o)) };
}

describe('Sidebar (mobile drawer)', () => {
  it('is exposed as a modal dialog and moves focus inside when opened', () => {
    renderSidebar();
    const dialog = screen.getByRole('dialog', { name: 'Navigation menu' });

    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(dialog.hasAttribute('inert')).toBe(false);
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Close navigation' }));
    expect(screen.getByRole('navigation', { name: 'Main navigation' })).toBeTruthy();
  });

  it('closes on Escape', () => {
    const { onClose } = renderSidebar();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('stays open on Escape while a dialog is on top of it', () => {
    const { onClose } = renderSidebar();
    const dialog = document.body.appendChild(document.createElement('dialog'));
    dialog.open = true;
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).not.toHaveBeenCalled();
    dialog.remove();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('closes when the close button is pressed', () => {
    const { onClose } = renderSidebar();
    fireEvent.click(screen.getByRole('button', { name: 'Close navigation' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('returns focus to the trigger and becomes inert when closed', () => {
    const { rerenderWith, returnFocusRef, onClose } = renderSidebar();
    rerenderWith({ open: false });

    expect(document.activeElement).toBe(returnFocusRef.current);
    expect(document.getElementById('app-sidebar')?.hasAttribute('inert')).toBe(true);

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).not.toHaveBeenCalled();
  });
});

describe('Sidebar (desktop)', () => {
  it('renders a permanent, non-modal sidebar', () => {
    renderSidebar({ variant: 'static', open: false });

    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Close navigation' })).toBeNull();
    expect(document.getElementById('app-sidebar')?.hasAttribute('inert')).toBe(false);
    expect(screen.getByRole('link', { name: 'Settings' })).toBeTruthy();
  });
});
