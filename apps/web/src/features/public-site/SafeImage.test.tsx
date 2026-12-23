import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { SafeImage } from './SafeImage';

const original = 'https://res.cloudinary.com/demo-cloud/image/upload/v1/folder/photo.jpg';

describe('SafeImage', () => {
  it('asks Cloudinary for a resized, compressed version when it knows the display width', () => {
    render(<SafeImage src={original} alt="Turf" maxWidth={480} />);
    const image = screen.getByRole('img');
    expect(image.getAttribute('src')).toBe('https://res.cloudinary.com/demo-cloud/image/upload/f_auto,q_auto,c_limit,w_800/v1/folder/photo.jpg');
    expect(image.getAttribute('srcset')).toBe(
      [320, 480, 800].map((w) => `https://res.cloudinary.com/demo-cloud/image/upload/f_auto,q_auto,c_limit,w_${w}/v1/folder/photo.jpg ${w}w`).join(', '),
    );
    expect(image.getAttribute('sizes')).toBe('(min-width: 480px) 480px, 100vw');
    expect(image.getAttribute('loading')).toBe('lazy');
  });

  it('loads an above-the-fold hero eagerly with high priority, from the hero profile', () => {
    render(<SafeImage src={original} alt="Hero" eager maxWidth={1600} />);
    const image = screen.getByRole('img');
    expect(image.getAttribute('loading')).toBe('eager');
    expect(image.getAttribute('fetchpriority')).toBe('high');
    expect(image.getAttribute('srcset')).toContain('w_1920/');
    expect(image.getAttribute('srcset')).not.toContain('w_160/');
  });

  it('does not optimise an image twice', () => {
    const optimised = 'https://res.cloudinary.com/demo-cloud/image/upload/f_auto,q_auto,c_limit,w_960/v1/folder/photo.jpg';
    render(<SafeImage src={optimised} alt="Turf" maxWidth={480} />);
    const image = screen.getByRole('img');
    expect(image.getAttribute('src')).toBe(optimised);
    expect(image.hasAttribute('srcset')).toBe(false);
  });

  it('lets a caller choose the delivery profile', () => {
    render(<SafeImage src={original} alt="Turf" maxWidth={300} profile="content" />);
    expect(screen.getByRole('img').getAttribute('srcset')).toContain('w_1280/');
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
    expect(screen.getByRole('img').hasAttribute('srcset')).toBe(false);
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
