import {
  REVIEW_HONEYPOT_FIELD,
  REVIEW_TEXT_MAX_LENGTH,
  REVIEW_THANK_YOU_MESSAGE,
  REVIEW_NAME_MAX_LENGTH,
  submitWebsiteReviewSchema,
} from '@bookmyboxcricket/shared';
import { Star } from 'lucide-react';
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { FormField } from '@/components/ui/FormField';
import { Input, Textarea } from '@/components/ui/Input';
import { ApiClientError } from '@/lib/api-client';
import { cn } from '@/lib/cn';
import { describedBy } from '@/lib/form-errors';
import type { ReviewsSource } from './reviews-source';
import { useSubmitReview } from './use-reviews';

type Field = 'customerName' | 'rating' | 'review';
type FieldErrors = Partial<Record<Field, string>>;

/** The order of the fields on screen: the first one with a problem is the one that receives focus. */
const FIELD_ORDER: readonly Field[] = ['customerName', 'rating', 'review'];
const FIELD_LABELS: Record<Field, string> = { customerName: 'Your name', rating: 'Your rating', review: 'Your review' };

/** Where focus goes after a failed attempt: a field with a problem, or the submit button when the problem is not a field's. */
type FocusTarget = Field | 'submit';

/** What a visitor is told for each way sending can fail. Never the server's own wording for anything unexpected. */
function failureMessage(error: unknown): string {
  if (error instanceof ApiClientError) {
    if (error.status === 429) return 'You have sent several reviews recently. Please try again a little later.';
    if (error.status === 404) return 'This website is not accepting reviews right now.';
    if (error.code === 'NETWORK_ERROR' || error.code === 'OFFLINE') return 'We could not reach the server. Check your internet connection and try again.';
  }
  return 'We could not send your review. Please try again.';
}

/** What a screen reader says after an attempt: how many fields need attention and what is wrong with each. */
function problemSummary(errors: FieldErrors): string {
  const problems = FIELD_ORDER.flatMap((field) => (errors[field] ? [`${FIELD_LABELS[field]}: ${errors[field]}`] : []));
  if (problems.length === 0) return '';
  return `${problems.length === 1 ? '1 problem' : `${problems.length} problems`} to fix. ${problems.join('. ')}`;
}

/**
 * The "Write a Review" form, in a modal. Checked here with the same schema the API uses (so the rules cannot drift), and
 * again by the API. Nothing is shown publicly after sending: the review waits for the business to approve it.
 *
 * Accessibility: every error is tied to its field (`aria-invalid`, `aria-describedby`); after a failed attempt focus
 * moves to the first field with a problem and a live region announces what is wrong; while a review is being sent the
 * dialog cannot be closed (Escape included), so the outcome is never hidden.
 */
export function ReviewFormDialog({ source, open, onClose }: { source: NonNullable<ReviewsSource>; open: boolean; onClose: () => void }) {
  const formId = useId();
  const submit = useSubmitReview(source);
  const [name, setName] = useState('');
  const [rating, setRating] = useState(0);
  const [text, setText] = useState('');
  const [honeypot, setHoneypot] = useState('');
  const [errors, setErrors] = useState<FieldErrors>({});
  const [focusRequest, setFocusRequest] = useState<{ target: FocusTarget; count: number } | null>(null);

  const nameRef = useRef<HTMLInputElement>(null);
  const textRef = useRef<HTMLTextAreaElement>(null);
  const ratingRef = useRef<HTMLDivElement>(null);
  const focusedCount = useRef(0);

  const sent = submit.isSuccess;
  const sending = submit.isPending;

  const nameId = `${formId}-name`;
  const textId = `${formId}-text`;
  const ratingId = `${formId}-rating`;
  const submitId = `${formId}-submit`;

  // Moves focus once the form can take it again (its fields are disabled while a review is being sent).
  useEffect(() => {
    if (!focusRequest || sending || focusRequest.count === focusedCount.current) return;
    focusedCount.current = focusRequest.count;
    const element =
      focusRequest.target === 'customerName'
        ? nameRef.current
        : focusRequest.target === 'review'
          ? textRef.current
          : focusRequest.target === 'rating'
            ? ratingRef.current?.querySelector<HTMLInputElement>('input[type="radio"]')
            : document.getElementById(submitId);
    element?.focus();
  }, [focusRequest, sending, submitId]);

  const requestFocus = (target: FocusTarget) => setFocusRequest((previous) => ({ target, count: (previous?.count ?? 0) + 1 }));

  const showProblems = (next: FieldErrors) => {
    setErrors(next);
    const first = FIELD_ORDER.find((field) => next[field]);
    if (first) requestFocus(first);
  };

  const close = () => {
    // A review being sent cannot be closed on: the visitor would never see whether it arrived.
    if (sending) return;
    // Keep what was typed after a failure; start fresh after a review was sent.
    if (sent) {
      setName('');
      setRating(0);
      setText('');
      setHoneypot('');
    }
    setErrors({});
    setFocusRequest(null);
    submit.reset();
    onClose();
  };

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (sending) return;
    const parsed = submitWebsiteReviewSchema.safeParse({ customerName: name, rating, review: text });
    if (!parsed.success) {
      const next: FieldErrors = {};
      for (const issue of parsed.error.issues) {
        const field = issue.path[0];
        if (field === 'customerName' || field === 'rating' || field === 'review') next[field] ??= issue.message;
      }
      showProblems(next);
      return;
    }
    setErrors({});
    submit.mutate(
      { customerName: parsed.data.customerName, rating: parsed.data.rating, review: parsed.data.review, [REVIEW_HONEYPOT_FIELD]: honeypot },
      {
        onError: (error) => {
          // Field problems the server found (it applies the same rules) go back onto the fields.
          const next: FieldErrors = {};
          if (error instanceof ApiClientError && error.status === 400 && error.details) {
            for (const detail of error.details) {
              if (detail.path === 'customerName' || detail.path === 'rating' || detail.path === 'review') next[detail.path] ??= detail.message;
            }
          }
          if (Object.keys(next).length > 0) showProblems(next);
          else requestFocus('submit');
        },
      },
    );
  };

  // Spoken, not shown: the field messages are already on screen next to each field.
  const announcement = sending ? 'Sending your review.' : problemSummary(errors);

  return (
    <Dialog
      open={open}
      onClose={close}
      locked={sending}
      title={sent ? 'Review sent' : 'Write a review'}
      description={sent ? undefined : 'Tell others what you thought. Your review will appear on the website after the business approves it.'}
      footer={
        sent ? (
          // A key of its own: without one React reuses the Cancel button's element and never auto-focuses this one.
          <Button key="close" autoFocus onClick={close}>
            Close
          </Button>
        ) : (
          <>
            <Button variant="secondary" onClick={close} disabled={sending}>
              Cancel
            </Button>
            <Button id={submitId} type="submit" form={formId} disabled={sending}>
              {sending ? 'Sending…' : 'Submit review'}
            </Button>
          </>
        )
      }
    >
      <div aria-live="assertive" aria-atomic="true" className="sr-only">
        {announcement}
      </div>
      {sent ? (
        <Alert tone="success">{REVIEW_THANK_YOU_MESSAGE}</Alert>
      ) : (
        <form id={formId} noValidate aria-busy={sending || undefined} onSubmit={onSubmit} className="space-y-4">
          {submit.isError && Object.keys(errors).length === 0 && <Alert tone="error">{failureMessage(submit.error)}</Alert>}

          <FormField id={nameId} label="Your name" error={errors.customerName}>
            <Input
              ref={nameRef}
              id={nameId}
              value={name}
              maxLength={REVIEW_NAME_MAX_LENGTH}
              autoComplete="name"
              disabled={sending}
              aria-required="true"
              aria-invalid={errors.customerName ? true : undefined}
              aria-describedby={describedBy(nameId, { error: Boolean(errors.customerName) })}
              onChange={(event) => setName(event.target.value)}
            />
          </FormField>

          <fieldset disabled={sending}>
            <legend className="mb-1.5 text-sm font-medium text-slate-700">Your rating</legend>
            <div
              ref={ratingRef}
              className="flex gap-1"
              role="radiogroup"
              aria-label="Rating from 1 to 5 stars"
              aria-required="true"
              aria-invalid={errors.rating ? true : undefined}
              aria-describedby={errors.rating ? `${ratingId}-error` : undefined}
            >
              {[1, 2, 3, 4, 5].map((value) => (
                <label key={value} className="cursor-pointer rounded p-0.5 has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-emerald-600 max-lg:p-1">
                  <input
                    type="radio"
                    name={ratingId}
                    value={value}
                    checked={rating === value}
                    className="sr-only"
                    onChange={() => setRating(value)}
                  />
                  <Star className={cn('size-8 text-amber-500', rating >= value ? 'fill-current' : 'opacity-40')} aria-hidden="true" />
                  <span className="sr-only">{value === 1 ? '1 star' : `${value} stars`}</span>
                </label>
              ))}
            </div>
            {errors.rating && (
              <p id={`${ratingId}-error`} className="mt-1.5 text-xs font-medium text-red-600">
                {errors.rating}
              </p>
            )}
          </fieldset>

          <FormField id={textId} label="Your review" error={errors.review} hint={`${text.length}/${REVIEW_TEXT_MAX_LENGTH}`}>
            <Textarea
              ref={textRef}
              id={textId}
              rows={5}
              value={text}
              maxLength={REVIEW_TEXT_MAX_LENGTH}
              disabled={sending}
              aria-required="true"
              aria-invalid={errors.review ? true : undefined}
              aria-describedby={describedBy(textId, { hint: true, error: Boolean(errors.review) })}
              onChange={(event) => setText(event.target.value)}
            />
          </FormField>

          {/*
            Honeypot: people never see or fill this; simple bots do. Not announced, not focusable, and named and marked
            so that browsers and password managers leave it alone (an autofilled honeypot would drop a real review).
          */}
          <div aria-hidden="true" className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
            <label>
              Leave this field empty
              <input
                type="text"
                name={REVIEW_HONEYPOT_FIELD}
                tabIndex={-1}
                autoComplete="off"
                data-lpignore="true"
                data-1p-ignore="true"
                data-bwignore="true"
                data-form-type="other"
                value={honeypot}
                onChange={(event) => setHoneypot(event.target.value)}
              />
            </label>
          </div>
        </form>
      )}
    </Dialog>
  );
}
