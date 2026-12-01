import Papa from 'papaparse';

export const UTF8_BOM = '\uFEFF';

export interface RawCsvRow {
  readonly rowNumber: number;
  readonly values: Record<string, string>;
}

export interface ParsedCsvResult {
  readonly headers: string[];
  readonly rows: RawCsvRow[];
  readonly parseErrors: string[];
}

export function normalizeText(value: string): string {
  return value.trim().replace(/\s+/g, ' ').toLowerCase();
}

export function normalizeHeader(header: string): string {
  return header
    .replace(/^\uFEFF/, '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

export function parseCsvText(rawText: string): ParsedCsvResult {
  const cleaned = rawText.replace(/^\uFEFF/, '');
  if (cleaned.trim().length === 0) {
    return { headers: [], rows: [], parseErrors: ['The CSV file is empty.'] };
  }

  const parsed = Papa.parse<Record<string, unknown>>(cleaned, {
    header: true,
    skipEmptyLines: 'greedy',
    transformHeader: (header) => header.replace(/^\uFEFF/, '').trim(),
  });

  const headers = (parsed.meta.fields ?? []).map((h) => h.trim()).filter((h) => h.length > 0);
  const parseErrors: string[] = [];

  for (const err of parsed.errors) {
    if (err.code === 'UndetectableDelimiter' && headers.length === 1) {
      continue;
    }
    const rowInfo = typeof err.row === 'number' ? `Row ${err.row + 1}: ` : '';
    parseErrors.push(`${rowInfo}${err.message}`);
  }

  const rows: RawCsvRow[] = [];
  parsed.data.forEach((rawRecord, index) => {
    const values: Record<string, string> = {};
    let hasAnyValue = false;
    for (const [key, rawVal] of Object.entries(rawRecord)) {
      if (key === '__parsed_extra') {
        continue;
      }
      const text = typeof rawVal === 'string' ? rawVal.trim() : String(rawVal ?? '').trim();
      values[key.trim()] = text;
      if (text.length > 0) {
        hasAnyValue = true;
      }
    }
    if (hasAnyValue) {
      rows.push({ rowNumber: index + 1, values });
    }
  });

  return { headers, rows, parseErrors };
}

export function getColumnValue(
  values: Record<string, string>,
  aliases: readonly string[]
): string {
  const normalizedAliases = new Set(aliases.map(normalizeHeader));
  for (const [header, val] of Object.entries(values)) {
    if (normalizedAliases.has(normalizeHeader(header))) {
      return val.trim();
    }
  }
  return '';
}

export function serializeCsv(
  headers: readonly string[],
  rows: readonly Record<string, string | number | boolean | null | undefined>[]
): string {
  const matrix = rows.map((row) =>
    headers.map((header) => {
      const value = row[header];
      if (value === null || value === undefined) {
        return '';
      }
      return String(value);
    })
  );

  const csvBody = Papa.unparse(
    {
      fields: [...headers],
      data: matrix,
    },
    {
      newline: '\r\n',
    }
  );

  return `${UTF8_BOM}${csvBody}`;
}

export function downloadCsvFile(filename: string, csvContent: string): void {
  const withBom = csvContent.startsWith(UTF8_BOM) ? csvContent : `${UTF8_BOM}${csvContent}`;
  const blob = new Blob([withBom], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename.endsWith('.csv') ? filename : `${filename}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

const MONTH_NAMES: Record<string, number> = {
  jan: 1,
  january: 1,
  feb: 2,
  february: 2,
  mar: 3,
  march: 3,
  apr: 4,
  april: 4,
  may: 5,
  jun: 6,
  june: 6,
  jul: 7,
  july: 7,
  aug: 8,
  august: 8,
  sep: 9,
  sept: 9,
  september: 9,
  oct: 10,
  october: 10,
  nov: 11,
  november: 11,
  dec: 12,
  december: 12,
};

function buildIsoDate(year: number, month: number, day: number): string | null {
  if (year < 1900 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) {
    return null;
  }
  const candidate = new Date(Date.UTC(year, month - 1, day));
  if (
    candidate.getUTCFullYear() !== year ||
    candidate.getUTCMonth() !== month - 1 ||
    candidate.getUTCDate() !== day
  ) {
    return null;
  }
  const mm = String(month).padStart(2, '0');
  const dd = String(day).padStart(2, '0');
  return `${year}-${mm}-${dd}`;
}

export function parseFlexibleDate(raw: string): string | null {
  const value = raw.trim();
  if (value.length === 0) {
    return null;
  }

  // ISO: YYYY-MM-DD or YYYY/MM/DD
  const isoMatch = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/.exec(value);
  if (isoMatch) {
    return buildIsoDate(
      Number(isoMatch[1]),
      Number(isoMatch[2]),
      Number(isoMatch[3])
    );
  }

  // Day-first: DD/MM/YYYY or DD-MM-YYYY
  const dmyMatch = /^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/.exec(value);
  if (dmyMatch) {
    return buildIsoDate(
      Number(dmyMatch[3]),
      Number(dmyMatch[2]),
      Number(dmyMatch[1])
    );
  }

  // Text month: DD Mon YYYY (e.g. 14 May 2011)
  const textMatch = /^(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})$/.exec(value);
  if (textMatch) {
    const month = MONTH_NAMES[(textMatch[2] ?? '').toLowerCase()];
    if (!month) {
      return null;
    }
    return buildIsoDate(Number(textMatch[3]), month, Number(textMatch[1]));
  }

  return null;
}

const EMAIL_PATTERN = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;

export function isValidEmailAddress(email: string): boolean {
  const trimmed = email.trim();
  return trimmed.length > 0 && trimmed.length <= 254 && EMAIL_PATTERN.test(trimmed);
}

export function parseBooleanFlag(raw: string): boolean | null {
  const normalized = raw.trim().toLowerCase();
  if (normalized === '' || normalized === 'false' || normalized === 'no' || normalized === '0') {
    return false;
  }
  if (
    normalized === 'true' ||
    normalized === 'yes' ||
    normalized === '1' ||
    normalized === 'abs' ||
    normalized === 'absent'
  ) {
    return true;
  }
  return null;
}

export function parseScoreValue(
  raw: string
): { readonly ok: true; readonly score: number } | { readonly ok: false; readonly reason: string } {
  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    return { ok: false, reason: 'Missing score (or mark as absent)' };
  }
  if (!/^-?\d+(?:\.\d+)?$/.test(trimmed)) {
    return { ok: false, reason: 'Score must be a number between 0 and 20' };
  }
  if (!/^\d+(?:\.\d{1,2})?$/.test(trimmed)) {
    if (trimmed.startsWith('-')) {
      return { ok: false, reason: 'Score cannot be negative' };
    }
    return { ok: false, reason: 'Score can have at most 2 decimal places' };
  }
  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed) || parsed < 0 || parsed > 20) {
    return { ok: false, reason: 'Score must be between 0 and 20' };
  }
  return { ok: true, score: parsed };
}
