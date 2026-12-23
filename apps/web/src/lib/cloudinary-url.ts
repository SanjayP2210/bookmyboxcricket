import { responsiveImage, type ImageProfileName } from '@bookmyboxcricket/shared';
import type { ImgHTMLAttributes } from 'react';

/**
 * `src`, `srcSet` and `sizes` for an image shown at most `maxWidth` CSS pixels wide, from the shared Cloudinary delivery
 * profiles, to spread onto an `<img>`. For admin previews: the stored original can be several megabytes. A URL that is not
 * a plain Cloudinary upload is returned as it is.
 */
export function imageAttributes(
  url: string,
  maxWidth: number,
  profile?: ImageProfileName,
): Pick<ImgHTMLAttributes<HTMLImageElement>, 'src' | 'srcSet' | 'sizes'> {
  const { src, srcSet, sizes } = responsiveImage(url, maxWidth, profile);
  return { src, ...(srcSet ? { srcSet } : {}), ...(sizes ? { sizes } : {}) };
}
