/** Strict parsing for small, closed licensing envelopes. No logging of input. */
export class LicenseDataError extends Error {
  constructor() {
    super('Invalid license data');
    this.name = 'LicenseDataError';
  }
}

export const decodeBase64Url = (value: string): Buffer => {
  if (!/^[A-Za-z0-9_-]+$/.test(value)) throw new LicenseDataError();
  const bytes = Buffer.from(value, 'base64url');
  if (bytes.toString('base64url') !== value) throw new LicenseDataError();
  return bytes;
};

export const parseLicenseJson = (text: string, maxBytes = 32768): unknown => {
  if (Buffer.byteLength(text, 'utf8') > maxBytes) throw new LicenseDataError();
  try {
    const parsed: unknown = JSON.parse(text);
    // JSON.parse validates syntax but silently accepts duplicate keys. Scan the
    // already valid JSON, decoding member names so escaped duplicates count too.
    let index = 0;
    const whitespace = () => {
      while (/\s/.test(text[index] ?? '') && index < text.length) index++;
    };
    const string = (): string => {
      const start = index++;
      while (index < text.length) {
        const char = text[index++];
        if (char === '\\') index++;
        else if (char === '"') break;
      }
      return JSON.parse(text.slice(start, index)) as string;
    };
    const value = (depth: number): void => {
      if (depth > 8) throw new LicenseDataError();
      whitespace();
      if (text[index] === '"') {
        string();
      } else if (text[index] === '{') {
        index++;
        whitespace();
        const names = new Set<string>();
        while (text[index] !== '}') {
          whitespace();
          const name = string();
          if (names.has(name)) throw new LicenseDataError();
          names.add(name);
          whitespace();
          index++; // colon, already syntax-checked by JSON.parse
          value(depth + 1);
          whitespace();
          if (text[index] !== ',') break;
          index++;
        }
        index++;
      } else if (text[index] === '[') {
        index++;
        whitespace();
        while (text[index] !== ']') {
          value(depth + 1);
          whitespace();
          if (text[index] !== ',') break;
          index++;
        }
        index++;
      } else {
        while (index < text.length && !/[\s,}\]]/.test(text[index])) index++;
      }
    };
    value(0);
    return parsed;
  } catch {
    throw new LicenseDataError();
  }
};
