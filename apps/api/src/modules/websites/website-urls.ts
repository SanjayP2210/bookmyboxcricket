/** Node's URL parser, on top of the shared regex: https only, a real host, no embedded credentials. */
export function isSafeHttpsUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && url.hostname.includes('.') && !url.username && !url.password;
  } catch {
    return false;
  }
}

/** True for the Cloudinary delivery URLs the API itself stored after verifying an upload. */
export function isCloudinaryUrl(value: string): boolean {
  return isSafeHttpsUrl(value) && new URL(value).hostname === 'res.cloudinary.com';
}
