import {
  BOOKING_IMPORT_COLUMNS,
  BOOKING_IMPORT_LIMITS,
  suggestBookingImportMapping,
  validateBookingImportRows,
} from '@bookmyboxcricket/shared';
import { strToU8, unzipSync, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { buildXlsxTemplate } from '../booking-imports.templates.js';
import { parseXlsx } from './xlsx-reader.js';
import { buildXlsx, columnLetters } from './xlsx-writer.js';

const MAIN = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const PKG = 'http://schemas.openxmlformats.org/package/2006/relationships';

interface WorkbookParts {
  sheets?: Array<{ name: string; xml: string; hidden?: boolean }>;
  sharedStrings?: string[] | string;
  workbookPr?: string;
  prefix?: string;
}

/** A hand-built workbook, the way Excel and other tools lay one out. */
function makeXlsx({ sheets = [], sharedStrings, workbookPr = '', prefix = '' }: WorkbookParts): Uint8Array {
  const p = prefix ? `${prefix}:` : '';
  const ns = prefix ? `xmlns:${prefix}="${MAIN}"` : `xmlns="${MAIN}"`;
  const files: Record<string, Uint8Array> = {
    '_rels/.rels': strToU8(
      `<Relationships xmlns="${PKG}"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="/xl/workbook.xml"/></Relationships>`,
    ),
    'xl/workbook.xml': strToU8(
      `<${p}workbook ${ns} xmlns:rel="${REL}">${workbookPr}<${p}sheets>` +
        sheets
          .map((sheet, index) => `<${p}sheet name="${sheet.name}" sheetId="${index + 1}" rel:id="s${index}"${sheet.hidden ? ' state="hidden"' : ''}/>`)
          .join('') +
        `</${p}sheets></${p}workbook>`,
    ),
    'xl/_rels/workbook.xml.rels': strToU8(
      `<Relationships xmlns="${PKG}">` +
        sheets.map((_sheet, index) => `<Relationship Id="s${index}" Type="${REL}/worksheet" Target="worksheets/data${index}.xml"/>`).join('') +
        (sharedStrings === undefined ? '' : `<Relationship Id="ss" Type="${REL}/sharedStrings" Target="../xl/strings.xml"/>`) +
        '</Relationships>',
    ),
  };
  sheets.forEach((sheet, index) => {
    files[`xl/worksheets/data${index}.xml`] = strToU8(`<${p}worksheet ${ns}><${p}sheetData>${sheet.xml}</${p}sheetData></${p}worksheet>`);
  });
  if (sharedStrings !== undefined) {
    files['xl/strings.xml'] = strToU8(
      typeof sharedStrings === 'string'
        ? sharedStrings
        : `<sst xmlns="${MAIN}">${sharedStrings.map((text) => `<si><t>${text}</t></si>`).join('')}</sst>`,
    );
  }
  return zipSync(files);
}

const headerRow = (row = 1) =>
  `<row r="${row}">${BOOKING_IMPORT_COLUMNS.map((column, index) => `<c r="${columnLetters(index)}${row}" t="inlineStr"><is><t>${column.header}</t></is></c>`).join('')}</row>`;

describe('XLSX writer and reader', () => {
  it('round-trips the template: Bookings sheet first, header and examples intact', () => {
    const workbook = parseXlsx(buildXlsxTemplate());
    expect(workbook.sheetName).toBe('Bookings');
    expect(workbook.dateSystem).toBe('1900');
    expect(workbook.headers).toEqual(BOOKING_IMPORT_COLUMNS.map((column) => column.header));
    expect(workbook.rows).toHaveLength(3);
    expect(workbook.rows[0]).toEqual({
      rowNumber: 2,
      cells: ['2026-12-13', 'Box No. 1', 'Vishal', '9876543210', '20:00', '22:00', 300, 0, 1000, 'Old booking', null],
    });
    expect(workbook.rows[1]?.cells[9]).toBeNull();
    // The optional Price column, stored as a number.
    expect(workbook.rows[2]?.cells[10]).toBe(1200);
  });

  it('writes an Instructions sheet that explains every column', () => {
    const bytes = buildXlsxTemplate();
    const workbookXml = readEntry(bytes, 'xl/workbook.xml');
    expect(workbookXml).toContain('<sheet name="Bookings" sheetId="1"');
    expect(workbookXml).toContain('<sheet name="Instructions" sheetId="2"');
    const instructions = readEntry(bytes, 'xl/worksheets/sheet2.xml');
    for (const column of BOOKING_IMPORT_COLUMNS) {
      expect(instructions).toContain(column.header);
      expect(instructions).toContain(column.description.replaceAll("'", '&apos;'));
    }
    // Dates, times and mobile numbers are text columns so Excel keeps what is typed.
    expect(readEntry(bytes, 'xl/worksheets/sheet1.xml')).toContain('<col min="1" max="1" width="14" style="2"');
  });

  it('escapes text and refuses invalid sheet names', () => {
    const bytes = buildXlsx([{ name: 'S', columns: [], rows: [[{ value: 'Header' }], [{ value: '<b>&"\u0001' }]] }]);
    expect(parseXlsx(bytes).rows[0]?.cells).toEqual(['<b>&"']);
    expect(() => buildXlsx([{ name: 'a/b', columns: [], rows: [] }])).toThrow(RangeError);
  });

  it('names columns like Excel', () => {
    expect([0, 25, 26, 51, 52, 701, 702].map(columnLetters)).toEqual(['A', 'Z', 'AA', 'AZ', 'BA', 'ZZ', 'AAA']);
  });
});

describe('parseXlsx', () => {
  it('reads shared strings, rich text, numbers, booleans and formula results', () => {
    const sharedStrings =
      `<sst xmlns="${MAIN}"><si><t>Name</t></si><si><r><t>Ra</t></r><r><t>vi</t></r><rPh><t>ignored</t></rPh></si></sst>`;
    const xml =
      '<row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="inlineStr"><is><t>Paid</t></is></c><c r="C1" t="inlineStr"><is><t>Total</t></is></c><c r="D1" t="inlineStr"><is><t>Err</t></is></c></row>' +
      '<row r="2"><c r="A2" t="s"><v>1</v></c><c r="B2" t="b"><v>1</v></c><c r="C2"><f>SUM(1,2)</f><v>3.5</v></c><c r="D2" t="e"><v>#N/A</v></c></row>';
    expect(parseXlsx(makeXlsx({ sheets: [{ name: 'Data', xml }], sharedStrings })).rows).toEqual([
      { rowNumber: 2, cells: ['Ravi', true, 3.5, '#N/A'] },
    ]);
  });

  it('keeps sparse rows and columns in place and skips empty rows', () => {
    const xml =
      '<row r="3"><c r="A3" t="inlineStr"><is><t>A</t></is></c><c r="C3" t="inlineStr"><is><t>C</t></is></c></row>' +
      '<row r="4"><c r="A4"/></row>' +
      '<row r="7"><c r="C7"><v>5</v></c></row>';
    const workbook = parseXlsx(makeXlsx({ sheets: [{ name: 'Data', xml }] }));
    expect(workbook.headers).toEqual(['A', '', 'C']);
    expect(workbook.rows).toEqual([{ rowNumber: 7, cells: [null, null, 5] }]);
  });

  it('reads Excel date and time serials, which validate as dates and times', () => {
    const xml =
      headerRow() +
      '<row r="2"><c r="A2"><v>46369</v></c><c r="B2" t="inlineStr"><is><t>Box 1</t></is></c><c r="C2" t="inlineStr"><is><t>Asha</t></is></c>' +
      '<c r="E2"><v>0.91666666666666663</v></c><c r="F2"><v>4.1666666666666664E-2</v></c><c r="G2"><v>500</v></c></row>';
    const workbook = parseXlsx(makeXlsx({ sheets: [{ name: 'Bookings', xml }] }));
    const { rows } = validateBookingImportRows(workbook, suggestBookingImportMapping(workbook.headers));
    expect(rows[0]?.issues).toEqual([]);
    expect(rows[0]?.values).toMatchObject({
      bookingDate: '2026-12-13',
      startTime: '22:00',
      endTime: '01:00',
      durationMinutes: 180,
      crossesMidnight: true,
      amounts: { advance: 50000, cash: null, online: null },
    });
  });

  it('detects the 1904 date system', () => {
    const xml = headerRow() + '<row r="2"><c r="A2"><v>44907</v></c></row>';
    const workbook = parseXlsx(makeXlsx({ sheets: [{ name: 'S', xml }], workbookPr: '<workbookPr date1904="1"/>' }));
    expect(workbook.dateSystem).toBe('1904');
    const { rows } = validateBookingImportRows(workbook, suggestBookingImportMapping(workbook.headers));
    expect(rows[0]?.values.bookingDate).toBe('2026-12-13');
  });

  it('prefers the Bookings sheet, otherwise the first visible sheet', () => {
    const sheet = (name: string, hidden = false) => ({
      name,
      hidden,
      xml: `<row r="1"><c r="A1" t="inlineStr"><is><t>${name}</t></is></c></row><row r="2"><c r="A2"><v>1</v></c></row>`,
    });
    expect(parseXlsx(makeXlsx({ sheets: [sheet('Notes'), sheet('bookings')] })).sheetName).toBe('bookings');
    expect(parseXlsx(makeXlsx({ sheets: [sheet('Hidden', true), sheet('Second')] })).sheetName).toBe('Second');
    expect(() => parseXlsx(makeXlsx({ sheets: [sheet('Hidden', true)] }))).toThrow(/no visible sheets/);
  });

  it('accepts namespace prefixes on elements', () => {
    const xml = '<x:row r="1"><x:c r="A1" t="inlineStr"><x:is><x:t>H</x:t></x:is></x:c></x:row><x:row r="2"><x:c r="A2"><x:v>2</x:v></x:c></x:row>';
    expect(parseXlsx(makeXlsx({ sheets: [{ name: 'S', xml }], prefix: 'x' })).rows).toEqual([{ rowNumber: 2, cells: [2] }]);
  });

  it('refuses DOCTYPE declarations (no XML entity expansion)', () => {
    const sharedStrings = `<?xml version="1.0"?><!DOCTYPE sst [<!ENTITY a "aaaaaaaaaa">]><sst xmlns="${MAIN}"><si><t>&a;</t></si></sst>`;
    const xml = '<row r="1"><c r="A1" t="s"><v>0</v></c></row><row r="2"><c r="A2"><v>1</v></c></row>';
    expect(() => parseXlsx(makeXlsx({ sheets: [{ name: 'S', xml }], sharedStrings }))).toThrow(/could not be read/);
  });

  it('rejects files that are not workbooks, or are malformed', () => {
    expect(() => parseXlsx(strToU8('Booking Date,Ground Name'))).toThrow(/could not be read/);
    expect(() => parseXlsx(new Uint8Array([0x50, 0x4b, 0x03, 0x04, 1, 2, 3]))).toThrow(/could not be read/);
    expect(() => parseXlsx(zipSync({ 'hello.txt': strToU8('hi') }))).toThrow(/could not be read/);
    expect(() => parseXlsx(makeXlsx({ sheets: [{ name: 'S', xml: '<row r="1"><c r="A1"><v>1</v></row>' }] }))).toThrow(
      /could not be read/,
    );
  });

  it('refuses parts that expand beyond the size limit (zip bombs)', () => {
    const huge = new Uint8Array(33 * 1024 * 1024).fill(0x20);
    const bomb = zipSync({
      '_rels/.rels': strToU8(`<Relationships xmlns="${PKG}"><Relationship Id="r" Type="${REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>`),
      'xl/workbook.xml': huge,
    });
    expect(bomb.length).toBeLessThan(BOOKING_IMPORT_LIMITS.maxFileBytes);
    expect(() => parseXlsx(bomb)).toThrow(/too large to read/);
  });

  it('enforces the row and column limits', () => {
    const rows = Array.from({ length: BOOKING_IMPORT_LIMITS.maxDataRows + 2 }, (_, index) => `<row r="${index + 1}"><c r="A${index + 1}"><v>1</v></c></row>`);
    expect(() => parseXlsx(makeXlsx({ sheets: [{ name: 'S', xml: rows.join('') }] }))).toThrow(/more than 5,000 bookings/);

    const far = '<row r="1"><c r="A1"><v>1</v></c><c r="ZZ1"><v>1</v></c></row>';
    expect(() => parseXlsx(makeXlsx({ sheets: [{ name: 'S', xml: far }] }))).toThrow(/more than 50 columns/);
  });

  it('reports an empty sheet or a header with no bookings', () => {
    expect(() => parseXlsx(makeXlsx({ sheets: [{ name: 'S', xml: '' }] }))).toThrow(/The file is empty/);
    expect(() => parseXlsx(makeXlsx({ sheets: [{ name: 'S', xml: headerRow() }] }))).toThrow(/no bookings/);
  });
});

function readEntry(bytes: Uint8Array, name: string): string {
  const entry = unzipSync(bytes, { filter: (file) => file.name === name })[name];
  if (!entry) throw new Error(`Missing ${name}`);
  return new TextDecoder().decode(entry);
}
