import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { SafeImage } from './SafeImage';

const original = 'https://res.cloudinary.com/demo-cloud/image/upload/v1/folder/photo.jpg';

describe('SafeImage', () => {
  it('asks Cloudinary for a resized, compressed version when it knows the display width', () => {
    render(<SafeImage src={original} alt="Turf" maxWidth={480} />);
    expect(screen.getByRole('img').getAttribute('src')).toBe('https://res.cloudinary.com/demo-cloud/image/upload/f_auto,q_auto,c_limit,w_960/v1/folder/photo.jpg');
  });

  it('uses the address as it is without a width, and for anything that is not a Cloudinary upload', () => {
    const { unmount } = render(<SafeImage src={original} alt="Turf" />);
    expect(screen.getByRole('img').getAttribute('src')).toBe(original);
    unmount();
    render(<SafeImage src="https://example.com/p.jpg" alt="Turf" maxWidth={480} />);
    expect(screen.getByRole('img').getAttribute('src')).toBe('https://example.com/p.jpg');
  });

  it('tries the original when the optimised version fails, then shows the placeholder', () => {
    render(<SafeImage src={original} alt="Turf" maxWidth={480} />);
    fireEvent.error(screen.getByRole('img'));
    expect(screen.getByRole('img').getAttribute('src')).toBe(original);
    fireEvent.error(screen.getByRole('img'));
    // No <img> any more: a labelled placeholder stands in for it.
    expect(screen.getByRole('img', { name: 'Turf' }).tagName).toBe('DIV');
  });

  it('goes straight to the placeholder when an unoptimised image fails', () => {
    render(<SafeImage src="https://example.com/p.jpg" alt="Turf" maxWidth={480} />);
    fireEvent.error(screen.getByRole('img'));
    expect(screen.getByRole('img', { name: 'Turf' }).tagName).toBe('DIV');
  });
});
