import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { UnavailableAction } from './UnavailableAction';

describe('UnavailableAction', () => {
  it('renders a disabled button whose visible reason is its accessible description', () => {
    render(<UnavailableAction label="New booking" reason="Booking creation is coming soon" />);

    const button = screen.getByRole('button', { name: 'New booking' });
    const reason = screen.getByText('Booking creation is coming soon');

    expect(button.hasAttribute('disabled')).toBe(true);
    expect(button.getAttribute('aria-describedby')).toBe(reason.id);
    expect(button.hasAttribute('title')).toBe(false);
  });
});
