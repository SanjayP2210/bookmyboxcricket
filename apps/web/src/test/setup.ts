import { cleanup, configure } from '@testing-library/react';
import { afterEach } from 'vitest';
import { setScreen } from './screen-size';

// jsdom has no matchMedia; default to a phone (mobile layout). Tests of the desktop layout call `setScreen('desktop')`.
setScreen('phone');

// Whole pages render here, which is slow on a busy machine: wait longer before calling something missing.
configure({ asyncUtilTimeout: 5000 });

afterEach(() => {
  cleanup();
  setScreen('phone');
});

// jsdom lacks the modal <dialog> API; emulate the open state so dialogs render in tests.
if (typeof HTMLDialogElement !== 'undefined' && typeof HTMLDialogElement.prototype.showModal !== 'function') {
  HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
    this.open = false;
  };
}
