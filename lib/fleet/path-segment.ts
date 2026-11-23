/**
 * Makes a value safe to place in one path segment of a Fleet API URL.
 * Identifiers come from request bodies and query strings, so they are encoded
 * and "." / ".." are refused to keep a request from leaving its intended path.
 */
export const fleetPathSegment = (value: string | number): string => {
  const encoded = encodeURIComponent(String(value));
  if (!encoded || encoded === '.' || encoded === '..') {
    throw new Error('Invalid Fleet identifier');
  }
  return encoded;
};
