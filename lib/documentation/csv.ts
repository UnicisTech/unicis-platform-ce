export const ROSTER_CSV_TEMPLATE =
  'name,email\nJane Doe,jane.doe@example.com\n';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const isValidEmail = (value: string) =>
  value.length <= 254 && EMAIL_RE.test(value);

/** Minimal RFC 4180 parser: quoted fields, escaped quotes, CRLF/LF. */
export const parseCsv = (input: string): string[][] => {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;
  const text = input.replace(/^﻿/, '');

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"' && text[i + 1] === '"') {
        field += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i += 1;
      row.push(field);
      field = '';
      if (row.some((cell) => cell.trim() !== '')) rows.push(row);
      row = [];
    } else {
      field += ch;
    }
  }
  row.push(field);
  if (row.some((cell) => cell.trim() !== '')) rows.push(row);
  return rows;
};

export type RosterRowResult = {
  line: number;
  name: string;
  email: string;
  error?: 'INVALID_EMAIL' | 'DUPLICATE' | 'MISSING_NAME' | 'EXISTING';
};

export type RosterParseResult = {
  valid: RosterRowResult[];
  invalid: RosterRowResult[];
  headerOk: boolean;
};

/** Validate roster rows, rejecting invalid and duplicate emails (spec 7.3). */
export const parseRosterCsv = (
  input: string,
  existingEmails: Iterable<string> = []
): RosterParseResult => {
  const rows = parseCsv(input);
  const existing = new Set([...existingEmails].map((e) => e.toLowerCase()));
  const seen = new Set<string>();
  const valid: RosterRowResult[] = [];
  const invalid: RosterRowResult[] = [];

  const header = rows[0]?.map((c) => c.trim().toLowerCase()) ?? [];
  const headerOk = header[0] === 'name' && header[1] === 'email';
  const dataRows = headerOk ? rows.slice(1) : rows;
  const offset = headerOk ? 2 : 1;

  dataRows.forEach((cells, index) => {
    let name = (cells[0] ?? '').trim();
    let email = (cells[1] ?? '').trim().toLowerCase();
    // Forgiving input: a single email column, or "email,name" order
    if (!email && isValidEmail(name.toLowerCase())) {
      email = name.toLowerCase();
      name = email.split('@')[0];
    } else if (isValidEmail(name.toLowerCase()) && !isValidEmail(email)) {
      [name, email] = [(cells[1] ?? '').trim(), name.toLowerCase()];
    }
    const entry: RosterRowResult = { line: index + offset, name, email };
    if (!name) entry.error = 'MISSING_NAME';
    else if (!isValidEmail(email)) entry.error = 'INVALID_EMAIL';
    else if (existing.has(email)) entry.error = 'EXISTING';
    else if (seen.has(email)) entry.error = 'DUPLICATE';
    if (entry.error) {
      invalid.push(entry);
    } else {
      seen.add(email);
      valid.push(entry);
    }
  });

  return { valid, invalid, headerOk };
};

/** Escape a cell and neutralise spreadsheet formula injection. */
export const csvCell = (value: unknown) => {
  let text = value === null || value === undefined ? '' : String(value);
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};

export const toCsv = (header: string[], rows: unknown[][]) =>
  [header, ...rows].map((r) => r.map(csvCell).join(',')).join('\n') + '\n';
