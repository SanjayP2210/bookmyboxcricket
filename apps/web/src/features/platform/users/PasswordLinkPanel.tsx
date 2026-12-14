import type { PasswordLink } from '@bookmyboxcricket/shared';
import { Check, Copy } from 'lucide-react';
import { useState } from 'react';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { formatDateTime } from '@/lib/format';

/** Builds the link with the token in the fragment, so it never reaches server logs or Referer headers. */
export function buildPasswordLinkUrl(link: PasswordLink, origin: string = window.location.origin): string {
  return `${origin}/reset-password#token=${encodeURIComponent(link.token)}`;
}

export function PasswordLinkPanel({ link, recipientName }: { link: PasswordLink; recipientName: string }) {
  const [copied, setCopied] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);
  const url = buildPasswordLinkUrl(link);
  const what = link.purpose === 'invite' ? 'set their password and activate their account' : 'reset their password';

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setCopyFailed(false);
    } catch {
      setCopyFailed(true);
    }
  };

  return (
    <div className="space-y-3">
      <Alert tone="warning" title="Copy this link now. It is shown only once.">
        Send it to {recipientName} privately. It lets them {what}, works once and expires{' '}
        {formatDateTime(link.expiresAt)}. Anyone with the link can use it.
      </Alert>
      <div className="flex gap-2">
        <Input readOnly value={url} aria-label="One-time password link" onFocus={(event) => event.target.select()} />
        <Button variant="secondary" onClick={() => void copy()}>
          {copied ? <Check className="size-4" aria-hidden="true" /> : <Copy className="size-4" aria-hidden="true" />}
          {copied ? 'Copied' : 'Copy'}
        </Button>
      </div>
      {copyFailed && <p className="text-xs text-red-600">Couldn't copy automatically. Select the link and copy it.</p>}
    </div>
  );
}
