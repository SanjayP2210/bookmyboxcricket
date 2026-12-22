import { describe, expect, it } from 'vitest';
import { directionsHref, directionsQuery, normalizeWhatsappNumber, telHref, whatsappEnquiryMessage, whatsappHref } from './links';

describe('normalizeWhatsappNumber', () => {
  it('strips spaces, brackets, hyphens, dots and slashes from an international number', () => {
    expect(normalizeWhatsappNumber('+91 98765 43210')).toBe('919876543210');
    expect(normalizeWhatsappNumber('+91 (98765) 43-210')).toBe('919876543210');
    expect(normalizeWhatsappNumber('+91.98765.43210')).toBe('919876543210');
    expect(normalizeWhatsappNumber('  +44 20 7946 0958  ')).toBe('442079460958');
    expect(normalizeWhatsappNumber('+1 (415) 555-0132')).toBe('14155550132');
  });

  it('reads a "00" international prefix as the country code marker', () => {
    expect(normalizeWhatsappNumber('0091 98765 43210')).toBe('919876543210');
  });

  it('accepts 11+ digits without a "+" as already including the country code', () => {
    expect(normalizeWhatsappNumber('919876543210')).toBe('919876543210');
  });

  it('never guesses a country code for a local number', () => {
    expect(normalizeWhatsappNumber('98765 43210')).toBeNull();
    expect(normalizeWhatsappNumber('098765 43210')).toBeNull(); // trunk prefix, not a country code
    expect(normalizeWhatsappNumber('09876543210')).toBeNull();
  });

  it('rejects missing, malformed and impossible numbers', () => {
    for (const value of [null, undefined, '', '   ', '+', '+0 98765 43210', '+91 98765', '+1234567890123456', 'call me', '+91 98765 43210 ext 2', '+91 98765+43210', '<script>']) {
      expect(normalizeWhatsappNumber(value), String(value)).toBeNull();
    }
  });
});

describe('whatsappHref', () => {
  it('builds a wa.me link with the enquiry message encoded, for the visitor to review and send', () => {
    const href = whatsappHref('+91 98765 43210', 'Boundary Box & Nets');
    expect(href).toBe(
      'https://wa.me/919876543210?text=Hi%2C%20I%20would%20like%20to%20enquire%20about%20booking%20at%20Boundary%20Box%20%26%20Nets.%20Please%20share%20more%20details.',
    );
    const url = new URL(href ?? '');
    expect(url.origin).toBe('https://wa.me');
    expect(url.pathname).toBe('/919876543210');
    expect(url.searchParams.get('text')).toBe('Hi, I would like to enquire about booking at Boundary Box & Nets. Please share more details.');
    expect([...url.searchParams.keys()]).toEqual(['text']);
  });

  it('keeps characters that could break the URL inside the message', () => {
    const url = new URL(whatsappHref('+919876543210', 'A#B?c=1&d') ?? '');
    expect(url.hash).toBe('');
    expect(url.searchParams.get('text')).toContain('A#B?c=1&d');
  });

  it('is null when the number is missing or cannot be used', () => {
    expect(whatsappHref(null, 'Box')).toBeNull();
    expect(whatsappHref('', 'Box')).toBeNull();
    expect(whatsappHref('98765 43210', 'Box')).toBeNull();
    expect(whatsappHref('not a number', 'Box')).toBeNull();
  });

  it('still reads well without a business name', () => {
    expect(whatsappEnquiryMessage('  ')).toBe('Hi, I would like to enquire about booking. Please share more details.');
    expect(whatsappEnquiryMessage(' Boundarybox ')).toBe('Hi, I would like to enquire about booking at Boundarybox. Please share more details.');
  });
});

describe('directionsHref', () => {
  it('opens the saved Google Maps link first, with or without an address', () => {
    const saved = 'https://maps.app.goo.gl/AbC123xyz';
    expect(directionsHref(saved, '12 Park Road, Surat')).toBe(saved);
    expect(directionsHref(saved, null)).toBe(saved);
    expect(directionsHref('https://www.google.com/maps/place/Boundary+Box/@21.17,72.83,17z', null)).toBe('https://www.google.com/maps/place/Boundary+Box/@21.17,72.83,17z');
  });

  it('ignores an unsafe saved link and falls back to the address', () => {
    const search = 'https://www.google.com/maps/search/?api=1&query=12%20Park%20Road%2C%20Surat';
    for (const bad of ['javascript:alert(1)', 'http://maps.google.com/x', 'https://user:pw@maps.google.com', 'not a url', '', null, undefined]) {
      expect(directionsHref(bad, '12 Park Road, Surat'), String(bad)).toBe(search);
      expect(directionsHref(bad, null), String(bad)).toBeNull();
    }
  });

  it('searches Google Maps for the full published address, encoded', () => {
    expect(directionsHref(null, '12 Park Road, Surat')).toBe('https://www.google.com/maps/search/?api=1&query=12%20Park%20Road%2C%20Surat');
    const url = new URL(directionsHref(null, 'Plot #4, A&B Complex, Surat 395007') ?? '');
    expect(url.origin + url.pathname).toBe('https://www.google.com/maps/search/');
    expect(url.searchParams.get('api')).toBe('1');
    expect(url.searchParams.get('query')).toBe('Plot #4, A&B Complex, Surat 395007');
    expect(url.hash).toBe('');
  });

  it('puts a multi-line address on one line', () => {
    expect(directionsQuery('Boundarybox Arena,\n  12 Park Road\r\n\nSurat  395007 ')).toBe('Boundarybox Arena, 12 Park Road, Surat 395007');
    expect(new URL(directionsHref(null, '12 Park Road\nSurat') ?? '').searchParams.get('query')).toBe('12 Park Road, Surat');
  });

  it('keeps non-Latin addresses', () => {
    expect(new URL(directionsHref(null, '૧૨ પાર્ક રોડ, સુરત') ?? '').searchParams.get('query')).toBe('૧૨ પાર્ક રોડ, સુરત');
  });

  it('is null without a saved link or usable address: it never falls back to a place or the visitor’s location', () => {
    for (const value of [null, undefined, '', '   ', '\n\n', ', ,', '--']) {
      expect(directionsHref(null, value), JSON.stringify(value)).toBeNull();
    }
  });
});

describe('telHref', () => {
  it('dials the number without its formatting', () => {
    expect(telHref('+91 (98765) 43-210')).toBe('tel:+919876543210');
    expect(telHref('call')).toBeNull();
  });
});
