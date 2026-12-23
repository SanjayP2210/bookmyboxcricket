import { REVIEW_HONEYPOT_FIELD, REVIEW_THANK_YOU_MESSAGE, WEBSITE_THEMES, type PublicWebsiteReviewsDto } from '@bookmyboxcricket/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { jsonResponse } from '@/test/render';
import { SiteShell } from '../SiteShell';
import { sampleWebsite } from '../templates/sample-content';
import { ReviewsSourceProvider, type ReviewsSource } from './reviews-source';

const reviews = (overrides: Partial<PublicWebsiteReviewsDto> = {}): PublicWebsiteReviewsDto => ({
  summary: { averageRating: 4.5, totalReviews: 2 },
  reviews: [
    { customerName: 'Asha Patel', rating: 5, review: 'Brilliant turf and lights.', createdAt: '2030-03-02T10:00:00.000Z' },
    { customerName: 'Rohan Shah', rating: 4, review: 'Great fun with friends.', createdAt: '2030-03-01T10:00:00.000Z' },
  ],
  ...overrides,
});

const envelope = (data: unknown) => jsonResponse(200, { success: true, data });
const failure = (status: number, code: string) => jsonResponse(status, { success: false, error: { code, message: 'server wording' } });

interface Call {
  method: string;
  url: string;
  body: Record<string, unknown> | null;
}

/** A public API for `boundarybox`: `list` answers GETs, `post` answers submissions. */
function stubApi({ list = () => envelope(reviews()), post = () => jsonResponse(201, { success: true, data: { message: REVIEW_THANK_YOU_MESSAGE } }) }: { list?: (url: string) => Response | Promise<Response>; post?: () => Response | Promise<Response> } = {}) {
  const calls: Call[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      const method = init?.method ?? 'GET';
      calls.push({ method, url, body: init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : null });
      return method === 'POST' ? post() : list(url);
    }),
  );
  return calls;
}

/** The few user actions the tests need, on testing-library's events (the project has no user-event dependency). */
const shim = {
  click: async (element: Element) => {
    fireEvent.click(element);
  },
  type: async (element: Element, text: string) => {
    fireEvent.change(element, { target: { value: text } });
  },
};

const source: ReviewsSource = { kind: 'slug', slug: 'boundarybox' };

function renderSite(props: { source?: ReviewsSource; theme?: (typeof WEBSITE_THEMES)[number]; sections?: Parameters<typeof sampleWebsite>[0] } = {}) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false, networkMode: 'always' } } });
  const site = sampleWebsite({ theme: props.theme ?? 'ARENA_PRO', ...(props.sections ?? {}) });
  return render(
    <QueryClientProvider client={client}>
      <ReviewsSourceProvider source={props.source === undefined ? source : props.source}>
        <SiteShell site={site} showSampleMarks={false} />
      </ReviewsSourceProvider>
    </QueryClientProvider>,
  );
}

const section = () => document.querySelector<HTMLElement>('#reviews');

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('Reviews section', () => {
  it('shows the heading, the average with stars, the total and a card for each approved review', async () => {
    stubApi();
    renderSite();
    expect(await screen.findByRole('heading', { level: 2, name: 'What Our Customers Say' })).toBeTruthy();
    expect(await screen.findByText('Brilliant turf and lights.')).toBeTruthy();
    expect(screen.getByTestId('reviews-average').textContent).toBe('4.5');
    expect(screen.getByText('Based on 2 reviews')).toBeTruthy();
    expect(within(section() as HTMLElement).getAllByRole('img', { name: '4.5 out of 5 stars' })).toHaveLength(1);
    expect(screen.getAllByRole('img', { name: '5 out of 5 stars' })).toHaveLength(1);
    expect(screen.getByText('Asha Patel')).toBeTruthy();
    expect(screen.getByText('Rohan Shah')).toBeTruthy();
    expect(screen.getByRole('button', { name: /Write a Review/ })).toBeTruthy();
    expect(section()?.querySelectorAll('time')).toHaveLength(2);
  });

  it('uses the heading and description the business set', async () => {
    stubApi();
    renderSite({ sections: { reviews: { heading: 'Kind words', description: 'Tell us how it went' } } });
    expect(await screen.findByRole('heading', { level: 2, name: 'Kind words' })).toBeTruthy();
    expect(screen.getByText('Tell us how it went')).toBeTruthy();
  });

  it('says so, and offers the form, when there are no approved reviews yet', async () => {
    stubApi({ list: () => envelope(reviews({ summary: { averageRating: null, totalReviews: 0 }, reviews: [] })) });
    renderSite();
    expect(await screen.findByText(/No reviews yet/)).toBeTruthy();
    expect(screen.queryByTestId('reviews-average')).toBeNull();
    expect(screen.getByRole('button', { name: /Write a Review/ })).toBeTruthy();
  });

  it('shows a loading state, then an error with a way to retry', async () => {
    let attempts = 0;
    // The first attempt and its one automatic retry fail; the visitor's own retry works.
    stubApi({ list: () => (++attempts <= 2 ? failure(500, 'INTERNAL_ERROR') : envelope(reviews())) });
    renderSite();
    expect(screen.getByText('Loading reviews…')).toBeTruthy();
    expect(await screen.findByText('We could not load the reviews.')).toBeTruthy();
    expect(screen.queryByText('server wording')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Brilliant turf and lights.')).toBeTruthy();
  });

  it('loads further pages on request and stops when everything is shown', async () => {
    const calls = stubApi({
      list: (url) =>
        envelope(
          url.includes('page=2')
            ? reviews({ summary: { averageRating: 4.5, totalReviews: 3 }, reviews: [{ customerName: 'Third Person', rating: 4, review: 'Page two review.', createdAt: '2030-02-01T10:00:00.000Z' }] })
            : reviews({ summary: { averageRating: 4.5, totalReviews: 3 } }),
        ),
    });
    renderSite();
    fireEvent.click(await screen.findByRole('button', { name: 'Show more reviews' }));
    expect(await screen.findByText('Page two review.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Show more reviews' })).toBeNull();
    expect(calls.filter((call) => call.method === 'GET').map((call) => call.url.match(/page=(\d+)/)?.[1])).toEqual(['1', '2']);
  });

  it('draws only the design, asking the server for nothing, where there is no live website (an admin preview)', () => {
    const calls = stubApi();
    renderSite({ source: null });
    expect(screen.getByRole('heading', { level: 2, name: 'What Our Customers Say' })).toBeTruthy();
    expect(screen.getByText(/appear here once you approve them/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Write a Review/ })).toBeNull();
    expect(calls).toHaveLength(0);
  });

  it('is absent, and asks for nothing, when the business has not switched the section on', () => {
    const calls = stubApi();
    renderSite({ sections: { sections: ['HERO', 'ABOUT', 'CONTACT'] } });
    expect(section()).toBeNull();
    expect(screen.queryByText('What Our Customers Say')).toBeNull();
    expect(calls).toHaveLength(0);
  });

  it('renders as text only: markup in a review is shown, never run', async () => {
    stubApi({ list: () => envelope(reviews({ reviews: [{ customerName: '<b>Eve</b>', rating: 3, review: '<img src=x onerror=alert(1)> hello', createdAt: '2030-03-02T10:00:00.000Z' }] })) });
    renderSite();
    expect(await screen.findByText('<img src=x onerror=alert(1)> hello')).toBeTruthy();
    expect(section()?.querySelector('img')).toBeNull();
    expect(section()?.querySelector('b')).toBeNull();
  });

  it.each(WEBSITE_THEMES)('works in %s, on the page between its other sections, with the same data', async (theme) => {
    stubApi();
    const { container } = renderSite({ theme });
    expect(await screen.findByText('Brilliant turf and lights.')).toBeTruthy();
    const reviewsSection = container.querySelector('#reviews') as HTMLElement;
    expect(reviewsSection).toBeTruthy();
    expect(reviewsSection.getAttribute('aria-labelledby')).toBe('reviews-title');
    expect(container.querySelectorAll('#reviews')).toHaveLength(1);
    expect(within(reviewsSection).getByRole('heading', { level: 2, name: 'What Our Customers Say' })).toBeTruthy();
    // It follows the business's section order (after "Why choose us", before Contact) and is in the menu where the design has one.
    const order = [...container.querySelectorAll('[id="about"], [id="reviews"], [id="contact"]')].map((element) => element.id);
    expect(order.indexOf('reviews')).toBeGreaterThan(order.indexOf('about'));
    expect(order.indexOf('reviews')).toBeLessThan(order.indexOf('contact'));
    // Other sections are untouched.
    expect(container.querySelector('#about')).toBeTruthy();
    expect(container.querySelector('#contact')).toBeTruthy();
    expect(container.querySelectorAll('h1')).toHaveLength(1);
  });
});

describe('Write a Review form', () => {
  const open = async () => {
    const user = shim;
    renderSite();
    await user.click(await screen.findByRole('button', { name: /Write a Review/ }));
    return { user, dialog: await screen.findByRole('dialog') };
  };

  it('opens as a labelled dialog with the three fields, usable by keyboard', async () => {
    stubApi();
    const { user, dialog } = await open();
    expect(within(dialog).getByRole('heading', { name: 'Write a review' })).toBeTruthy();
    expect(within(dialog).getByLabelText('Your name')).toBeTruthy();
    expect(within(dialog).getByLabelText('Your review')).toBeTruthy();
    const radios = within(dialog).getAllByRole('radio');
    expect(radios.map((radio) => radio.getAttribute('value'))).toEqual(['1', '2', '3', '4', '5']);
    expect(within(dialog).getByRole('radio', { name: '4 stars' })).toBeTruthy();
    // The honeypot is hidden from people and assistive technology.
    const honeypot = dialog.querySelector(`input[name="${REVIEW_HONEYPOT_FIELD}"]`);
    expect(honeypot?.closest('[aria-hidden="true"]')).toBeTruthy();
    expect(honeypot?.getAttribute('tabindex')).toBe('-1');
    expect(honeypot?.getAttribute('autocomplete')).toBe('off');
    // Password managers are told to leave it alone, and no autofill-friendly name is used for it.
    expect(honeypot?.getAttribute('data-lpignore')).toBe('true');
    expect(honeypot?.getAttribute('data-1p-ignore')).not.toBeNull();
    expect(honeypot?.getAttribute('data-bwignore')).not.toBeNull();
    expect(dialog.querySelector('input[name="website"], input[name="url"], input[name="email"], input[name="phone"]')).toBeNull();
    await user.click(within(dialog).getByRole('radio', { name: '4 stars' }));
    expect((within(dialog).getByRole('radio', { name: '4 stars' }) as HTMLInputElement).checked).toBe(true);
  });

  it('checks the fields before sending anything', async () => {
    const calls = stubApi();
    const { user, dialog } = await open();
    await user.click(within(dialog).getByRole('button', { name: 'Submit review' }));
    // Each message is on screen next to its field, and again in the live region that is spoken to screen readers.
    expect((await within(dialog).findAllByText(/Enter your name/)).length).toBeGreaterThanOrEqual(1);
    expect(within(dialog).getAllByText('Choose a rating from 1 to 5 stars')).toHaveLength(1);
    expect(within(dialog).getAllByText(/Write a few words/).length).toBeGreaterThanOrEqual(1);
    expect(within(dialog).getByLabelText('Your name').getAttribute('aria-invalid')).toBe('true');
    expect(calls.filter((call) => call.method === 'POST')).toHaveLength(0);

    await user.type(within(dialog).getByLabelText('Your name'), 'Asha');
    await user.type(within(dialog).getByLabelText('Your review'), '<b>hi</b> there');
    await user.click(within(dialog).getByRole('radio', { name: '5 stars' }));
    await user.click(within(dialog).getByRole('button', { name: 'Submit review' }));
    expect((await within(dialog).findAllByText('HTML is not allowed in a review')).length).toBeGreaterThanOrEqual(1);
    expect(calls.filter((call) => call.method === 'POST')).toHaveLength(0);
  });

  it('sends the review, then thanks the visitor and shows nothing new on the page', async () => {
    const calls = stubApi();
    const { user, dialog } = await open();
    await user.type(within(dialog).getByLabelText('Your name'), '  Meera  Joshi ');
    await user.click(within(dialog).getByRole('radio', { name: '4 stars' }));
    await user.type(within(dialog).getByLabelText('Your review'), 'Lovely ground, friendly staff.');
    await user.click(within(dialog).getByRole('button', { name: 'Submit review' }));

    expect(await within(dialog).findByText(REVIEW_THANK_YOU_MESSAGE)).toBeTruthy();
    const posts = calls.filter((call) => call.method === 'POST');
    expect(posts).toHaveLength(1);
    expect(posts[0]?.url).toMatch(/\/public\/websites\/boundarybox\/reviews$/);
    // Exactly what the visitor typed (cleaned): no status, no tenant, no date.
    expect(posts[0]?.body).toEqual({ customerName: 'Meera Joshi', rating: 4, review: 'Lovely ground, friendly staff.', [REVIEW_HONEYPOT_FIELD]: '' });
    // The pending review is not shown, and the list was not changed.
    expect(screen.queryByText('Lovely ground, friendly staff.')).toBeNull();

    await user.click(within(dialog).getByRole('button', { name: 'Close' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    // Opening it again gives a fresh form.
    await user.click(screen.getByRole('button', { name: /Write a Review/ }));
    expect((await screen.findByLabelText('Your name') as HTMLInputElement).value).toBe('');
  });

  it('disables the buttons and fields while sending, and sends once', async () => {
    let finish: (response: Response) => void = () => undefined;
    const calls = stubApi({ post: () => new Promise<Response>((resolve) => (finish = resolve)) });
    const { user, dialog } = await open();
    await user.type(within(dialog).getByLabelText('Your name'), 'Meera');
    await user.click(within(dialog).getByRole('radio', { name: '5 stars' }));
    await user.type(within(dialog).getByLabelText('Your review'), 'Excellent place to play.');
    await user.click(within(dialog).getByRole('button', { name: 'Submit review' }));

    const sending = await within(dialog).findByRole('button', { name: 'Sending…' });
    expect((sending as HTMLButtonElement).disabled).toBe(true);
    expect((within(dialog).getByRole('button', { name: 'Cancel' }) as HTMLButtonElement).disabled).toBe(true);
    expect((within(dialog).getByLabelText('Your name') as HTMLInputElement).disabled).toBe(true);
    fireEvent.click(sending);
    expect(calls.filter((call) => call.method === 'POST')).toHaveLength(1);
    finish(jsonResponse(201, { success: true, data: { message: REVIEW_THANK_YOU_MESSAGE } }));
    expect(await within(dialog).findByText(REVIEW_THANK_YOU_MESSAGE)).toBeTruthy();
  });

  it.each([
    [429, 'RATE_LIMITED', /several reviews recently/],
    [404, 'NOT_FOUND', /not accepting reviews/],
    [500, 'INTERNAL_ERROR', /could not send your review/],
  ])('explains a %i answer in plain words, keeps what was typed and allows another try', async (status, code, message) => {
    stubApi({ post: () => failure(status, code) });
    const { user, dialog } = await open();
    await user.type(within(dialog).getByLabelText('Your name'), 'Meera');
    await user.click(within(dialog).getByRole('radio', { name: '5 stars' }));
    await user.type(within(dialog).getByLabelText('Your review'), 'Excellent place to play.');
    await user.click(within(dialog).getByRole('button', { name: 'Submit review' }));
    const alert = await within(dialog).findByRole('alert');
    expect(alert.textContent).toMatch(message);
    expect(alert.textContent).not.toContain('server wording');
    expect((within(dialog).getByLabelText('Your name') as HTMLInputElement).value).toBe('Meera');
    expect((within(dialog).getByRole('button', { name: 'Submit review' }) as HTMLButtonElement).disabled).toBe(false);
  });

  it('says so when the connection is lost', async () => {
    stubApi({
      post: () => {
        throw new TypeError('Failed to fetch');
      },
    });
    const { user, dialog } = await open();
    await user.type(within(dialog).getByLabelText('Your name'), 'Meera');
    await user.click(within(dialog).getByRole('radio', { name: '5 stars' }));
    await user.type(within(dialog).getByLabelText('Your review'), 'Excellent place to play.');
    await user.click(within(dialog).getByRole('button', { name: 'Submit review' }));
    expect((await within(dialog).findByRole('alert')).textContent).toMatch(/internet connection/);
  });

  it('puts the server’s field messages back on the fields', async () => {
    stubApi({
      post: () => jsonResponse(400, { success: false, error: { code: 'VALIDATION_ERROR', message: 'Request validation failed', details: [{ path: 'review', message: 'Please remove the extra links' }] } }),
    });
    const { user, dialog } = await open();
    await user.type(within(dialog).getByLabelText('Your name'), 'Meera');
    await user.click(within(dialog).getByRole('radio', { name: '5 stars' }));
    await user.type(within(dialog).getByLabelText('Your review'), 'Excellent place to play.');
    await user.click(within(dialog).getByRole('button', { name: 'Submit review' }));
    expect(await within(dialog).findByText('Please remove the extra links')).toBeTruthy();
  });

  describe('accessibility', () => {
    /** The text of whatever a field points to with aria-describedby: what a screen reader reads after its label. */
    const describedText = (element: Element) =>
      (element.getAttribute('aria-describedby') ?? '')
        .split(' ')
        .map((id) => document.getElementById(id)?.textContent ?? '')
        .join(' ');
    const liveRegion = (dialog: HTMLElement) => dialog.querySelector('[aria-live="assertive"]')?.textContent ?? '';

    const fillAndSubmit = async (user: typeof shim, dialog: HTMLElement) => {
      await user.type(within(dialog).getByLabelText('Your name'), 'Meera');
      await user.click(within(dialog).getByRole('radio', { name: '5 stars' }));
      await user.type(within(dialog).getByLabelText('Your review'), 'Excellent place to play.');
      await user.click(within(dialog).getByRole('button', { name: 'Submit review' }));
    };

    it('moves focus to the first field with a problem, then to the next one, after each failed attempt', async () => {
      stubApi();
      const { user, dialog } = await open();
      await user.click(within(dialog).getByRole('button', { name: 'Submit review' }));
      await waitFor(() => expect(document.activeElement).toBe(within(dialog).getByLabelText('Your name')));

      await user.type(within(dialog).getByLabelText('Your name'), 'Asha');
      await user.click(within(dialog).getByRole('button', { name: 'Submit review' }));
      // The rating is next in line: focus lands on the first star of the group.
      await waitFor(() => expect(document.activeElement).toBe(within(dialog).getAllByRole('radio')[0]));

      await user.click(within(dialog).getByRole('radio', { name: '5 stars' }));
      await user.click(within(dialog).getByRole('button', { name: 'Submit review' }));
      await waitFor(() => expect(document.activeElement).toBe(within(dialog).getByLabelText('Your review')));
    });

    it('ties every message to its own field and keeps the valid ones free of errors', async () => {
      stubApi();
      const { user, dialog } = await open();
      await user.type(within(dialog).getByLabelText('Your name'), 'Asha');
      await user.click(within(dialog).getByRole('button', { name: 'Submit review' }));

      const nameField = within(dialog).getByLabelText('Your name');
      expect(nameField.getAttribute('aria-invalid')).toBeNull();
      expect(nameField.getAttribute('aria-describedby')).toBeNull();

      const stars = within(dialog).getByRole('radiogroup');
      expect(stars.getAttribute('aria-invalid')).toBe('true');
      expect(describedText(stars)).toBe('Choose a rating from 1 to 5 stars');

      const review = within(dialog).getByLabelText('Your review');
      expect(review.getAttribute('aria-invalid')).toBe('true');
      expect(describedText(review)).toMatch(/Write a few words/);
      // The error is the field's description, not text that merely sits near it.
      expect(review.getAttribute('aria-describedby')).toMatch(/-text-error$/);
    });

    it('announces what is wrong in a live region, which is spoken but not shown', async () => {
      stubApi();
      const { user, dialog } = await open();
      const region = dialog.querySelector('[aria-live="assertive"]');
      expect(region?.getAttribute('aria-atomic')).toBe('true');
      expect(region?.classList).toContain('sr-only');
      expect(liveRegion(dialog)).toBe('');

      await user.click(within(dialog).getByRole('button', { name: 'Submit review' }));
      expect(liveRegion(dialog)).toMatch(/^3 problems to fix\./);
      expect(liveRegion(dialog)).toContain('Your name: Enter your name');
      expect(liveRegion(dialog)).toContain('Your rating: Choose a rating from 1 to 5 stars');
      expect(liveRegion(dialog)).toContain('Your review: ');

      await user.type(within(dialog).getByLabelText('Your name'), 'Asha');
      await user.click(within(dialog).getByRole('radio', { name: '3 stars' }));
      await user.click(within(dialog).getByRole('button', { name: 'Submit review' }));
      expect(liveRegion(dialog)).toMatch(/^1 problem to fix\. Your review: /);
    });

    it('moves focus to the field the server complained about and announces it', async () => {
      stubApi({
        post: () => jsonResponse(400, { success: false, error: { code: 'VALIDATION_ERROR', message: 'Request validation failed', details: [{ path: 'review', message: 'Please remove the extra links' }] } }),
      });
      const { user, dialog } = await open();
      await fillAndSubmit(user, dialog);
      expect(await within(dialog).findByText('Please remove the extra links')).toBeTruthy();
      const review = within(dialog).getByLabelText('Your review');
      await waitFor(() => expect(document.activeElement).toBe(review));
      expect(describedText(review)).toContain('Please remove the extra links');
      expect(liveRegion(dialog)).toContain('Your review: Please remove the extra links');
    });

    it('returns focus to the Submit button after a failure that is not a field’s, with the alert announcing it', async () => {
      stubApi({ post: () => failure(500, 'INTERNAL_ERROR') });
      const { user, dialog } = await open();
      await fillAndSubmit(user, dialog);
      expect((await within(dialog).findByRole('alert')).textContent).toMatch(/could not send your review/);
      await waitFor(() => expect(document.activeElement).toBe(within(dialog).getByRole('button', { name: 'Submit review' })));
    });

    it('says it is sending, and moves focus to Close once the review was sent', async () => {
      let finish: (response: Response) => void = () => undefined;
      stubApi({ post: () => new Promise<Response>((resolve) => (finish = resolve)) });
      const { user, dialog } = await open();
      await fillAndSubmit(user, dialog);
      await within(dialog).findByRole('button', { name: 'Sending…' });
      expect(liveRegion(dialog)).toBe('Sending your review.');
      expect(dialog.querySelector('form')?.getAttribute('aria-busy')).toBe('true');

      finish(jsonResponse(201, { success: true, data: { message: REVIEW_THANK_YOU_MESSAGE } }));
      expect(await within(dialog).findByText(REVIEW_THANK_YOU_MESSAGE)).toBeTruthy();
      await waitFor(() => expect(document.activeElement).toBe(within(dialog).getByRole('button', { name: 'Close' })));
    });
  });

  describe('closing while a review is being sent', () => {
    const sendAndHold = async () => {
      let finish: (response: Response) => void = () => undefined;
      const calls = stubApi({ post: () => new Promise<Response>((resolve) => (finish = resolve)) });
      const { user, dialog } = await open();
      await user.type(within(dialog).getByLabelText('Your name'), 'Meera');
      await user.click(within(dialog).getByRole('radio', { name: '5 stars' }));
      await user.type(within(dialog).getByLabelText('Your review'), 'Excellent place to play.');
      await user.click(within(dialog).getByRole('button', { name: 'Submit review' }));
      await within(dialog).findByRole('button', { name: 'Sending…' });
      return { dialog: dialog as HTMLDialogElement, calls, user, finish: () => finish(jsonResponse(201, { success: true, data: { message: REVIEW_THANK_YOU_MESSAGE } })) };
    };

    it('ignores Escape, and still shows the thank-you when the answer arrives', async () => {
      const { dialog, finish, calls } = await sendAndHold();
      const notPrevented = fireEvent(dialog, new Event('cancel', { cancelable: true }));
      expect(notPrevented).toBe(false);
      expect(screen.getByRole('dialog')).toBe(dialog);
      expect(dialog.open).toBe(true);
      // Still the same request: nothing was reset or sent twice.
      expect(calls.filter((call) => call.method === 'POST')).toHaveLength(1);

      finish();
      expect(await within(dialog).findByText(REVIEW_THANK_YOU_MESSAGE)).toBeTruthy();
      expect(dialog.open).toBe(true);
    });

    it('shows the dialog again when a browser closes it anyway (a second Escape in Chrome cannot be cancelled)', async () => {
      const { dialog, finish } = await sendAndHold();
      dialog.open = false;
      fireEvent(dialog, new Event('close'));
      expect(dialog.open).toBe(true);
      finish();
      expect(await within(dialog).findByText(REVIEW_THANK_YOU_MESSAGE)).toBeTruthy();
    });

    it('keeps the Cancel button unusable until the answer arrives', async () => {
      const { dialog, finish } = await sendAndHold();
      const cancel = within(dialog).getByRole('button', { name: 'Cancel' }) as HTMLButtonElement;
      expect(cancel.disabled).toBe(true);
      fireEvent.click(cancel);
      expect(screen.getByRole('dialog')).toBe(dialog);
      finish();
      expect(await within(dialog).findByText(REVIEW_THANK_YOU_MESSAGE)).toBeTruthy();
    });

    it('still closes on Escape when nothing is being sent, and when a send failed', async () => {
      stubApi({ post: () => failure(500, 'INTERNAL_ERROR') });
      const { user, dialog } = await open();
      fireEvent(dialog, new Event('cancel', { cancelable: true }));
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

      await user.click(screen.getByRole('button', { name: /Write a Review/ }));
      const reopened = await screen.findByRole('dialog');
      await user.type(within(reopened).getByLabelText('Your name'), 'Meera');
      await user.click(within(reopened).getByRole('radio', { name: '5 stars' }));
      await user.type(within(reopened).getByLabelText('Your review'), 'Excellent place to play.');
      await user.click(within(reopened).getByRole('button', { name: 'Submit review' }));
      await within(reopened).findByRole('alert');
      fireEvent(reopened, new Event('cancel', { cancelable: true }));
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    });
  });
});
