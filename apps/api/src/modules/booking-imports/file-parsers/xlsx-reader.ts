import { posix } from 'node:path';
import {
  BOOKING_IMPORT_LIMITS,
  BOOKING_IMPORT_TEMPLATE_SHEET_NAME,
  isBlankCell,
  type BookingImportCell,
  type BookingImportSheetRow,
  type SpreadsheetDateSystem,
} from '@bookmyboxcricket/shared';
import { unzipSync } from 'fflate';
import { ImportFileError, limitCellText, RowCollector } from './sheet.js';
import { parseXml } from './xml.js';

/** Zip-bomb guards: the most one part, and all parts read together, may expand to. */
const MAX_PART_BYTES = 32 * 1024 * 1024;
const MAX_TOTAL_BYTES = 64 * 1024 * 1024;

const ZIP_SIGNATURE = [0x50, 0x4b, 0x03, 0x04];

const UNREADABLE = 'This file could not be read as an Excel workbook (.xlsx). Open it in Excel and save it again as .xlsx';

export function looksLikeZip(data: Uint8Array): boolean {
  return ZIP_SIGNATURE.every((byte, index) => data[index] === byte);
}

/** A workbook's parts (XML files), read on demand with size limits. */
class WorkbookPackage {
  private readBytes = 0;

  constructor(private readonly data: Uint8Array) {}

  /** The named parts that exist. Missing parts are simply absent. */
  read(names: string[]): Map<string, string> {
    const wanted = new Set(names);
    let files: Record<string, Uint8Array>;
    try {
      files = unzipSync(this.data, {
        filter: (file) => {
          if (!wanted.has(file.name)) return false;
          this.readBytes += file.originalSize;
          if (file.originalSize > MAX_PART_BYTES || this.readBytes > MAX_TOTAL_BYTES) {
            throw new ImportFileError('The workbook is too large to read. Keep only the bookings sheet and try again');
          }
          return true;
        },
      });
    } catch (error) {
      if (error instanceof ImportFileError) throw error;
      throw new ImportFileError(UNREADABLE);
    }

    const decoder = new TextDecoder('utf-8', { fatal: true });
    const parts = new Map<string, string>();
    for (const [name, bytes] of Object.entries(files)) {
      try {
        parts.set(name, decoder.decode(bytes));
      } catch {
        throw new ImportFileError(UNREADABLE);
      }
    }
    return parts;
  }

  readOne(name: string): string | undefined {
    return this.read([name]).get(name);
  }
}

function parsePart(xml: string, handlers: Parameters<typeof parseXml>[1]): void {
  try {
    parseXml(xml, handlers);
  } catch (error) {
    if (error instanceof ImportFileError) throw error;
    throw new ImportFileError(UNREADABLE);
  }
}

interface Relationship {
  type: string;
  /** Resolved package path, without a leading slash. */
  path: string;
}

/** The relationships of the part at `sourcePath` (the package itself when ""), keyed by relationship ID. */
function readRelationships(pkg: WorkbookPackage, sourcePath: string): Map<string, Relationship> {
  const directory = posix.dirname(sourcePath);
  const relsPath = posix.join(directory, '_rels', `${posix.basename(sourcePath)}.rels`).replace(/^\.\//, '');
  const xml = pkg.readOne(sourcePath === '' ? '_rels/.rels' : relsPath);
  const relationships = new Map<string, Relationship>();
  if (xml === undefined) return relationships;

  parsePart(xml, {
    open: (name, attributes) => {
      const { Id: id, Type: type, Target: target, TargetMode: mode } = attributes;
      if (name !== 'Relationship' || !id || !type || !target || mode === 'External') return;
      const path = target.startsWith('/') ? target.slice(1) : posix.normalize(posix.join(directory, target));
      relationships.set(id, { type, path: path.replace(/^\.\//, '') });
    },
  });
  return relationships;
}

const findByType = (relationships: Map<string, Relationship>, suffix: string) =>
  [...relationships.values()].find((relationship) => relationship.type.endsWith(suffix));

interface SheetEntry {
  name: string;
  relationshipId: string;
  hidden: boolean;
}

function readWorkbook(xml: string): { sheets: SheetEntry[]; dateSystem: SpreadsheetDateSystem } {
  const sheets: SheetEntry[] = [];
  let dateSystem: SpreadsheetDateSystem = '1900';
  parsePart(xml, {
    open: (name, attributes) => {
      if (name === 'workbookPr' && ['1', 'true'].includes(attributes.date1904 ?? '')) dateSystem = '1904';
      if (name !== 'sheet') return;
      // The relationship ID attribute is namespaced ("r:id"); the prefix varies between writers.
      const idKey = Object.keys(attributes).find((key) => key.endsWith(':id'));
      const relationshipId = idKey ? attributes[idKey] : undefined;
      if (relationshipId) {
        sheets.push({ name: attributes.name ?? '', relationshipId, hidden: (attributes.state ?? 'visible') !== 'visible' });
      }
    },
  });
  return { sheets, dateSystem };
}

/** Collects text from <t> elements, skipping phonetic hints (<rPh>), as Excel shows it. */
function createRichTextReader() {
  let inText = false;
  let phoneticDepth = 0;
  let value = '';
  return {
    open(name: string) {
      if (name === 'rPh') phoneticDepth += 1;
      else if (name === 't' && phoneticDepth === 0) inText = true;
    },
    close(name: string) {
      if (name === 'rPh') phoneticDepth -= 1;
      else if (name === 't') inText = false;
    },
    text(text: string) {
      if (inText) value += text;
    },
    take(): string {
      const taken = value;
      value = '';
      return taken;
    },
  };
}

function readSharedStrings(xml: string | undefined): string[] {
  const strings: string[] = [];
  if (xml === undefined) return strings;
  const richText = createRichTextReader();
  parsePart(xml, {
    open: (name) => {
      if (name === 'si') richText.take();
      richText.open(name);
    },
    close: (name) => {
      richText.close(name);
      if (name === 'si') strings.push(limitCellText(richText.take()));
    },
    text: (text) => richText.text(text),
  });
  return strings;
}

/** "BC12" → column index 54 (0-based). Undefined when the reference has no column letters. */
function columnIndexFromReference(reference: string): number | undefined {
  const letters = /^[A-Z]+/i.exec(reference)?.[0];
  if (!letters) return undefined;
  let index = 0;
  for (const letter of letters.toUpperCase()) index = index * 26 + (letter.charCodeAt(0) - 64);
  return index - 1;
}

function cellValue(type: string, raw: string, inline: string, sharedStrings: string[]): BookingImportCell {
  switch (type) {
    case 's':
      return sharedStrings[Number(raw)] ?? null;
    case 'inlineStr':
      return limitCellText(inline);
    case 'b':
      return raw === '1' || raw === 'true';
    case 'str':
    case 'e':
    case 'd':
      return limitCellText(raw);
    default: {
      if (raw.trim() === '') return null;
      const number = Number(raw);
      return Number.isFinite(number) ? number : limitCellText(raw);
    }
  }
}

function readWorksheet(xml: string, sharedStrings: string[]): { headers: string[]; rows: BookingImportSheetRow[] } {
  const collector = new RowCollector();
  const richText = createRichTextReader();
  let rowNumber = 0;
  let cells: BookingImportCell[] = [];
  let column = -1;
  let cellType = 'n';
  let raw = '';
  let inValue = false;
  let inInline = false;

  parsePart(xml, {
    open: (name, attributes) => {
      if (name === 'row') {
        const declared = Number(attributes.r);
        rowNumber = Number.isInteger(declared) && declared > rowNumber ? declared : rowNumber + 1;
        cells = [];
        column = -1;
      } else if (name === 'c') {
        column = (attributes.r ? columnIndexFromReference(attributes.r) : undefined) ?? column + 1;
        cellType = attributes.t ?? 'n';
        raw = '';
        richText.take();
      } else if (name === 'v') {
        inValue = true;
      } else if (name === 'is') {
        inInline = true;
      } else if (inInline) {
        richText.open(name);
      }
    },
    close: (name) => {
      if (name === 'v') inValue = false;
      else if (name === 'is') inInline = false;
      else if (inInline) richText.close(name);
      else if (name === 'c') {
        const value = cellValue(cellType, raw, richText.take(), sharedStrings);
        if (column < BOOKING_IMPORT_LIMITS.maxColumns) cells[column] = value;
        else if (!isBlankCell(value)) {
          throw new ImportFileError(`Row ${rowNumber} has more than ${BOOKING_IMPORT_LIMITS.maxColumns} columns`);
        }
      } else if (name === 'row') {
        collector.add(rowNumber, Array.from(cells, (cell) => cell ?? null));
      }
    },
    text: (text) => {
      if (inValue) raw += text;
      else if (inInline) richText.text(text);
    },
  });

  return collector.toSheet();
}

export interface ParsedWorkbook {
  sheetName: string;
  headers: string[];
  rows: BookingImportSheetRow[];
  dateSystem: SpreadsheetDateSystem;
}

/**
 * Reads the bookings from an .xlsx workbook: the sheet named "Bookings" if there is one, otherwise the first
 * visible sheet. Cells keep their type, so dates and times may arrive as Excel serial numbers.
 */
export function parseXlsx(data: Uint8Array): ParsedWorkbook {
  if (!looksLikeZip(data)) throw new ImportFileError(UNREADABLE);
  const pkg = new WorkbookPackage(data);

  const workbookPath = findByType(readRelationships(pkg, ''), '/officeDocument')?.path;
  const workbookXml = workbookPath ? pkg.readOne(workbookPath) : undefined;
  if (!workbookPath || workbookXml === undefined) throw new ImportFileError(UNREADABLE);

  const { sheets, dateSystem } = readWorkbook(workbookXml);
  const visible = sheets.filter((sheet) => !sheet.hidden);
  const sheet =
    visible.find((entry) => entry.name.trim().toLowerCase() === BOOKING_IMPORT_TEMPLATE_SHEET_NAME.toLowerCase()) ??
    visible[0];
  if (!sheet) throw new ImportFileError('The workbook has no visible sheets');

  const relationships = readRelationships(pkg, workbookPath);
  const sheetPath = relationships.get(sheet.relationshipId)?.path;
  const sharedStringsPath = findByType(relationships, '/sharedStrings')?.path;
  if (!sheetPath) throw new ImportFileError(UNREADABLE);

  const parts = pkg.read(sharedStringsPath ? [sheetPath, sharedStringsPath] : [sheetPath]);
  const sheetXml = parts.get(sheetPath);
  if (sheetXml === undefined) throw new ImportFileError(UNREADABLE);
  const sharedStrings = readSharedStrings(sharedStringsPath ? parts.get(sharedStringsPath) : undefined);

  return { sheetName: sheet.name, dateSystem, ...readWorksheet(sheetXml, sharedStrings) };
}
