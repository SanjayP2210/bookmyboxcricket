/** `https://res.cloudinary.com/<cloud>/image/upload/<rest>`: a plain delivery URL of an uploaded image. */
const UPLOAD_URL = /^(https:\/\/res\.cloudinary\.com\/[^/?#]+\/image\/upload\/)([^?#]+)$/;
/** A transformation segment such as `w_800,h_600` or `f_auto`: short option names joined by commas. */
const TRANSFORMATION = /^[a-z]{1,3}_[^/,]+(?:,[a-z]{1,3}_[^/,]+)*$/;

const MIN_WIDTH = 64;
const MAX_WIDTH = 2400;

/**
 * The same image as a Cloudinary delivery URL that is resized (never enlarged) and compressed, in the best format the
 * browser supports (`f_auto,q_auto,c_limit,w_<width>`). The published address is a full-size original that can be several
 * megabytes; a phone needs a few hundred kilobytes. `maxWidth` is the widest the image is shown, in CSS pixels: twice
 * that is requested for sharp screens.
 *
 * Returns the URL unchanged when it is not a plain Cloudinary upload URL, or already carries a transformation. The
 * stored address is never changed: this only builds what the browser asks for, and `SafeImage` falls back to the
 * original if the optimised one fails (for example if the account restricts unsigned transformations).
 */
export function optimizedImageUrl(url: string, maxWidth: number): string {
  const match = UPLOAD_URL.exec(url);
  const rest = match?.[2];
  if (!match?.[1] || !rest) return url;
  const [firstSegment = ''] = rest.split('/');
  if (TRANSFORMATION.test(firstSegment)) return url;
  const width = Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, Math.round(maxWidth * 2)));
  return `${match[1]}f_auto,q_auto,c_limit,w_${width}/${rest}`;
}
