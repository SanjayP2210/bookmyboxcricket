import { fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { Dialog } from './Dialog';
import { Input, Select, Textarea } from './Input';

const LONG_TEXT = 'a-very-long-label-without-any-space-that-must-wrap@an-equally-long-domain-name.example.com';

function renderDialog() {
  const onClose = vi.fn();
  render(
    <Dialog open onClose={onClose} title="Long form" description={LONG_TEXT} footer={<button type="button">Save</button>}>
      <Input aria-label="Email" />
      <Select aria-label="Role" />
      <Textarea aria-label="Notes" />
    </Dialog>,
  );
  return { onClose, dialog: screen.getByRole('dialog', { name: 'Long form' }) };
}

// jsdom has no layout: these check the classes that keep a dialog on screen.
describe('Dialog size', () => {
  it('is sized by the screen, not by a page wider than it, and wraps long words', () => {
    const { dialog } = renderDialog();
    expect(dialog.classList).toContain('w-[calc(100vw-2rem)]');
    expect(dialog.classList).toContain('max-w-md');
    expect(dialog.classList).toContain('break-words');
    expect(dialog.className).toContain('max-h-[calc(100dvh-');
  });

  it('scrolls the fields between a title and buttons that stay in reach', () => {
    const { dialog } = renderDialog();
    const scroller = screen.getByLabelText('Email').closest('.overflow-y-auto');
    expect(scroller?.parentElement).toBe(dialog);
    expect(scroller?.classList).toContain('min-h-0');
    expect(scroller?.classList).toContain('overscroll-contain');
    expect(scroller?.contains(screen.getByText(LONG_TEXT))).toBe(true);
    expect(scroller?.contains(screen.getByRole('heading', { name: 'Long form' }))).toBe(false);
    expect(scroller?.contains(screen.getByRole('button', { name: 'Save' }))).toBe(false);
  });

  it('lets inputs, selects and text areas shrink to the dialog', () => {
    renderDialog();
    for (const label of ['Email', 'Role', 'Notes']) {
      expect(screen.getByLabelText(label).classList).toContain('w-full');
      expect(screen.getByLabelText(label).classList).toContain('min-w-0');
    }
  });
});

describe('Dialog behaviour', () => {
  it('asks its owner to close on Escape, and stays open on a click on the overlay', () => {
    const { dialog, onClose } = renderDialog();
    // A click on the backdrop reaches the dialog element itself.
    fireEvent.click(dialog);
    expect(onClose).not.toHaveBeenCalled();
    // The browser turns Escape into a cancel event.
    const notPrevented = fireEvent(dialog, new Event('cancel', { cancelable: true }));
    expect(notPrevented).toBe(false);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('opens as a modal, which traps focus and gives it back, and closes the native way', () => {
    const showModal = vi.spyOn(HTMLDialogElement.prototype, 'showModal');
    const close = vi.spyOn(HTMLDialogElement.prototype, 'close');
    const view = (open: boolean) => <Dialog open={open} onClose={() => undefined} title="Modal" footer={null} />;
    const { rerender } = render(view(true));
    expect(showModal).toHaveBeenCalledTimes(1);
    rerender(view(false));
    expect(close).toHaveBeenCalledTimes(1);
    vi.restoreAllMocks();
  });

  it('keeps the page locked until the last of several dialogs closes', () => {
    function Nested() {
      const [outer, setOuter] = useState(true);
      const [inner, setInner] = useState(true);
      return (
        <>
          <Dialog open={outer} onClose={() => setOuter(false)} title="Outer" footer={null} />
          <Dialog open={inner} onClose={() => setInner(false)} title="Inner" footer={null} />
        </>
      );
    }
    document.body.style.overflow = '';
    render(<Nested />);
    const cancel = (name: string) => fireEvent(screen.getByRole('dialog', { name }), new Event('cancel', { cancelable: true }));
    expect(document.body.style.overflow).toBe('hidden');
    cancel('Outer');
    expect(document.body.style.overflow).toBe('hidden');
    cancel('Inner');
    expect(document.body.style.overflow).toBe('');
  });
});

describe('Dialog locked', () => {
  const lockedDialog = (locked: boolean) => {
    const onClose = vi.fn();
    render(<Dialog open locked={locked} onClose={onClose} title="Busy" footer={null} />);
    return { onClose, dialog: screen.getByRole('dialog', { name: 'Busy' }) as HTMLDialogElement };
  };

  it('refuses Escape without asking its owner to close while locked', () => {
    const { dialog, onClose } = lockedDialog(true);
    const notPrevented = fireEvent(dialog, new Event('cancel', { cancelable: true }));
    expect(notPrevented).toBe(false);
    expect(onClose).not.toHaveBeenCalled();
  });

  it('is shown again if the browser closes it anyway while locked, and left closed when not locked', () => {
    const locked = lockedDialog(true);
    locked.dialog.open = false;
    fireEvent(locked.dialog, new Event('close'));
    expect(locked.dialog.open).toBe(true);
  });

  it('does nothing different when not locked (the default)', () => {
    const { dialog, onClose } = lockedDialog(false);
    fireEvent(dialog, new Event('cancel', { cancelable: true }));
    expect(onClose).toHaveBeenCalledTimes(1);
    dialog.open = false;
    fireEvent(dialog, new Event('close'));
    expect(dialog.open).toBe(false);
  });
});
