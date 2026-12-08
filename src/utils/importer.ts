import { Customer, ImportPreview, ImportRow } from '../types/jajali';
import { last10Digits } from './api';

export interface ParsedRawRow {
  name?: string;
  phone?: string;
  staff?: string;
  extra?: Record<string, string>;
}

const EXTRA_COLUMN_PATTERNS: ReadonlyArray<[string, RegExp]> = [
  ['country', /country|देश/],
  ['state', /^state|राज्य|प्रदेश/],
  ['district', /dist|जिला/],
  ['address', /addr|^add|पता/],
  ['pincode', /^pin|zip|पिन/],
  ['post', /^post|पोस्ट/],
  ['problem', /problem|issue|समस्या/],
  ['product', /product|item/],
  ['amount', /^(amount|price|rate|rs)|राशि|रकम/],
  ['order_status', /order.*status/],
  ['other', /^(other|remark|note)|अन्य/],
];

export function normalizePhone(value: unknown): string {
  let digits = String(value ?? '').replace(/\D/g, '');
  if (digits.length > 10 && digits.startsWith('0091')) {
    digits = digits.slice(4);
  }
  if (digits.length === 12 && digits.startsWith('91')) {
    digits = digits.slice(2);
  }
  if (digits.length === 11 && digits[0] === '0') {
    digits = digits.slice(1);
  }
  return /^[6-9]\d{9}$/.test(digits) ? digits : '';
}

export function firstValidPhone(value: unknown): string {
  return (
    String(value ?? '')
      .split(/[,/;|\n]+/)
      .map(normalizePhone)
      .find(Boolean) || ''
  );
}

export function normalizeName(value: unknown): string {
  let name = String(value ?? '')
    .replace(/\s+/g, ' ')
    .trim();
  if (name && (name === name.toUpperCase() || name === name.toLowerCase())) {
    name = name
      .toLowerCase()
      .replace(/(^|\s)\S/g, (ch) => ch.toUpperCase());
  }
  return name;
}

function splitCsvRow(line: string): string[] {
  const out: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (const ch of line) {
    if (ch === '"') {
      inQuotes = !inQuotes;
    } else if ((ch === ',' || ch === '\t' || ch === ';') && !inQuotes) {
      out.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}

export function parseGrid(gridInput: unknown[][]): ParsedRawRow[] {
  let grid = gridInput.filter(
    (row) => row && row.some((cell) => String(cell ?? '').trim() !== ''),
  );
  if (!grid.length) return [];

  const width = Math.max(...grid.map((r) => r.length));
  let phoneIdx = -1;
  let nameIdx = -1;
  let staffIdx = -1;
  const extraIdx: Record<string, number> = {};

  const hasHeader = !grid[0].some((cell) => Boolean(firstValidPhone(cell)));
  if (hasHeader) {
    grid[0].forEach((headerCell, idx) => {
      const h = String(headerCell ?? '').toLowerCase().trim();
      if (
        phoneIdx < 0 &&
        /phone|mobile|mob|number|contact|whatsapp|मोबाइल|फोन|नंबर/.test(h) &&
        !/name|naam/.test(h)
      ) {
        phoneIdx = idx;
      } else if (nameIdx < 0 && /name|naam|customer|party|नाम/.test(h)) {
        nameIdx = idx;
      } else if (staffIdx < 0 && /staff|assign|agent|employee/.test(h)) {
        staffIdx = idx;
      }
    });

    grid[0].forEach((headerCell, idx) => {
      if (idx === phoneIdx || idx === nameIdx || idx === staffIdx) return;
      const h = String(headerCell ?? '').toLowerCase().trim();
      for (const [key, regex] of EXTRA_COLUMN_PATTERNS) {
        if (!(key in extraIdx) && regex.test(h)) {
          extraIdx[key] = idx;
          break;
        }
      }
    });

    grid = grid.slice(1);
  }

  if (phoneIdx < 0) {
    let bestCount = 0;
    for (let col = 0; col < width; col++) {
      const count = grid.filter((r) => Boolean(firstValidPhone(r[col]))).length;
      if (count > bestCount) {
        bestCount = count;
        phoneIdx = col;
      }
    }
  }

  if (phoneIdx < 0) return [];

  if (nameIdx < 0) {
    for (let col = 0; col < width; col++) {
      if (
        col !== phoneIdx &&
        col !== staffIdx &&
        grid.some((r) => /[A-Za-z\u0900-\u097F]/.test(String(r[col] ?? '')))
      ) {
        nameIdx = col;
        break;
      }
    }
  }

  return grid.map((row) => {
    const extra: Record<string, string> = {};
    for (const [k, idx] of Object.entries(extraIdx)) {
      const val = String(row[idx] ?? '').trim();
      if (val) extra[k] = val;
    }
    const rawName =
      nameIdx < 0
        ? String(row[phoneIdx] ?? '').replace(/[^A-Za-z\u0900-\u097F .]/g, ' ')
        : String(row[nameIdx] ?? '');
    return {
      name: rawName,
      phone: String(row[phoneIdx] ?? ''),
      staff: staffIdx < 0 ? '' : String(row[staffIdx] ?? ''),
      extra,
    };
  });
}

function parseVerticalBlocks(text: string): ParsedRawRow[] | null {
  const lines = text
    .split(/\r?\n/)
    .map((x) => x.replace(/\s+/g, ' ').trim())
    .filter(Boolean);
  const isPhoneLine = (l: string) =>
    /^(?:\+?91[\s-]*)?[6-9](?:[\s-]?\d){9}$/.test(l);
  const phoneLineIndices = lines
    .map((l, i) => (isPhoneLine(l) ? i : -1))
    .filter((i) => i >= 0);

  if (phoneLineIndices.length < 3 || phoneLineIndices.length * 6 < lines.length) {
    return null;
  }

  return phoneLineIndices.map((idx, k) => {
    const end =
      k + 1 < phoneLineIndices.length ? phoneLineIndices[k + 1] - 1 : lines.length;
    const mid = lines.slice(idx + 1, Math.max(idx + 1, end));
    const name = idx > 0 && !isPhoneLine(lines[idx - 1]) ? lines[idx - 1] : '';
    const extra: Record<string, string> = {};
    if (mid.length >= 2) {
      extra.district = mid[0];
      extra.state = mid[mid.length - 1];
    } else if (mid.length === 1) {
      extra.state = mid[0];
    }
    return { name, phone: lines[idx], extra };
  });
}

export function parseTextData(text: string): ParsedRawRow[] {
  const input = String(text || '');
  const blocks = parseVerticalBlocks(input);
  if (blocks) return blocks;

  const gridRows = parseGrid(input.split(/\r?\n/).map(splitCsvRow));
  if (gridRows.some((r) => Boolean(firstValidPhone(r.phone)))) {
    return gridRows;
  }

  const fallback: ParsedRawRow[] = [];
  for (const line of input.split(/\r?\n/)) {
    const match = line.match(/(?:\+?91[\s-]*)?[6-9](?:[\s-]?\d){9}/);
    if (match) {
      fallback.push({
        phone: match[0],
        name: line
          .replace(match[0], '')
          .replace(/[^A-Za-z\u0900-\u097F .]/g, ' '),
      });
    }
  }
  return fallback;
}

export function parseVcfData(text: string): ParsedRawRow[] {
  return text
    .split(/BEGIN:VCARD/i)
    .slice(1)
    .map((card) => {
      const fnMatch = card.match(/^FN[^:]*:(.*)$/mi);
      const telMatches = [...card.matchAll(/^[^\n]*TEL[^:]*:(.*)$/gmi)]
        .map((m) => m[1]?.trim() || '')
        .filter(Boolean);
      return {
        name: fnMatch?.[1]?.trim() || '',
        phone: telMatches.join(','),
      };
    });
}

function loadSheetJs(): Promise<void> {
  if (window.XLSX) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src =
      'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js';
    script.onload = () => resolve();
    script.onerror = () =>
      reject(new Error('Excel reader ke liye internet chahiye'));
    document.head.appendChild(script);
  });
}

export async function parseUploadedFile(file: File): Promise<ParsedRawRow[]> {
  const name = file.name.toLowerCase();

  if (/\.(pdf|doc|docx|rtf|png|jpe?g|webp|gif|bmp|heic|heif)$/i.test(name)) {
    throw new Error(
      'PDF, Word aur photo ki file seedhe nahi padhi jati. Unhe Excel ya CSV mein save karke dalein.',
    );
  }

  if (/\.(xlsx|xls|xlsm|xlsb|ods)$/i.test(name)) {
    await loadSheetJs();
    const buffer = await file.arrayBuffer();
    const workbook = window.XLSX!.read(buffer, { type: 'array' });
    return workbook.SheetNames.flatMap((sheetName) =>
      parseGrid(
        window.XLSX!.utils.sheet_to_json(workbook.Sheets[sheetName], {
          header: 1,
          raw: false,
          defval: '',
        }),
      ),
    );
  }

  const text = await file.text();

  if (/\.json$/i.test(name)) {
    let json = JSON.parse(text);
    if (!Array.isArray(json)) {
      const firstArr = Object.values(json as Record<string, unknown>).find(
        Array.isArray,
      );
      json = firstArr ?? [json];
    }
    if (!Array.isArray(json) || json.length === 0) return [];
    if (Array.isArray(json[0])) {
      return parseGrid(json as unknown[][]);
    }
    const keys = [
      ...new Set(
        (json as Record<string, unknown>[]).flatMap((obj) => Object.keys(obj)),
      ),
    ];
    return parseGrid([
      keys,
      ...(json as Record<string, unknown>[]).map((obj) =>
        keys.map((k) => obj[k]),
      ),
    ]);
  }

  if (/\.(vcf|vcard)$/i.test(name) || /BEGIN:VCARD/i.test(text.slice(0, 250))) {
    return parseVcfData(text);
  }

  return parseTextData(text);
}

export function buildImportPreview(
  rawRows: ParsedRawRow[],
  existingCustomers: Customer[],
): ImportPreview {
  const seenPhones = new Set(
    existingCustomers.map((c) => last10Digits(c.phone)).filter(Boolean),
  );

  let duplicateCount = 0;
  let invalidCount = 0;
  const validRows: ImportRow[] = [];

  for (const row of rawRows) {
    const phone = firstValidPhone(row.phone);
    if (!phone) {
      invalidCount++;
      continue;
    }
    if (seenPhones.has(phone)) {
      duplicateCount++;
      continue;
    }
    seenPhones.add(phone);

    const cleanName = normalizeName(row.name);
    validRows.push({
      ...(row.extra || {}),
      name: cleanName || phone,
      phone,
      assigned_to: String(row.staff ?? '').trim(),
    });
  }

  return {
    validRows,
    duplicateCount,
    invalidCount,
    totalParsed: rawRows.length,
  };
}
