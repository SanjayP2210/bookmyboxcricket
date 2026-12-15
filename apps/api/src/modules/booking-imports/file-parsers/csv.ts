import type { BookingImportSheetRow } from '@bookmyboxcricket/shared';
import { ImportFileError, limitCellText, RowCollector } from './sheet.js';

function decodeUtf8(data: Uint8Array): string {
  if (data.includes(0)) throw new ImportFileError('This file is not a CSV text file');
  try {
    // Strips a UTF-8 byte-order mark, as Excel's "CSV UTF-8" adds one.
    return new TextDecoder('utf-8', { fatal: true }).decode(data);
  } catch {
    throw new ImportFileError('The CSV is not UTF-8 encoded. In Excel, save it as "CSV UTF-8 (Comma delimited)"');
  }
}

/**
 * Reads a comma-separated file (RFC 4180): quoted fields may contain commas, quotes ("") and line breaks; lines end
 * with CRLF or LF. Row numbers count records, as a spreadsheet numbers rows. Every cell is text.
 */
export function parseCsv(data: Uint8Array): { headers: string[]; rows: BookingImportSheetRow[] } {
  const text = decodeUtf8(data);
  const collector = new RowCollector();
  let record: string[] = [];
  let field = '';
  let inQuotes = false;
  let fieldWasQuoted = false;
  let rowNumber = 1;
  let quoteStartRow = 0;

  const endField = () => {
    record.push(limitCellText(fieldWasQuoted ? field : field.trim()));
    field = '';
    fieldWasQuoted = false;
  };
  const endRecord = () => {
    endField();
    collector.add(rowNumber, record);
    record = [];
    rowNumber += 1;
  };

  for (let index = 0; index < text.length; index += 1) {
    const character = text[index];

    if (inQuotes) {
      if (character !== '"') field += character;
      else if (text[index + 1] === '"') {
        field += '"';
        index += 1;
      } else inQuotes = false;
      continue;
    }

    if (character === '"' && field.trim() === '' && !fieldWasQuoted) {
      // An opening quote; spaces before it are dropped.
      field = '';
      inQuotes = true;
      fieldWasQuoted = true;
      quoteStartRow = rowNumber;
    } else if (character === ',') {
      endField();
    } else if (character === '\n' || character === '\r') {
      if (character === '\r' && text[index + 1] === '\n') index += 1;
      endRecord();
    } else if (fieldWasQuoted) {
      // Text after a closing quote, e.g. "abc"def: keep spaces silent, refuse anything else.
      if (character?.trim()) throw new ImportFileError(`Row ${rowNumber} has text after a closing quote`);
    } else {
      field += character;
    }
  }

  if (inQuotes) throw new ImportFileError(`Row ${quoteStartRow} has a quote that is never closed`);
  if (field !== '' || record.length > 0 || fieldWasQuoted) endRecord();

  return collector.toSheet();
}
