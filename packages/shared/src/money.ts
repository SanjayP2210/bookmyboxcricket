/**
 * Money rules:
 * - Every amount is stored, transferred and computed as an integer number of paise (1 INR = 100 paise).
 * - Convert to/from rupees only at the UI boundary, using the helpers below.
 * - Never use floating-point rupee values in business logic or persistence.
 */
export type Paise = number;

export const PAISE_PER_RUPEE = 100;

const RUPEE_INPUT_PATTERN = /^(-)?(\d+)(?:\.(\d{1,2}))?$/;

export function isValidPaise(value: unknown): value is Paise {
  return typeof value === 'number' && Number.isSafeInteger(value);
}

export function assertValidPaise(value: number, label = 'amount'): void {
  if (!isValidPaise(value)) {
    throw new RangeError(`${label} must be a safe integer number of paise`);
  }
}

/** Converts a rupee number to paise, rounding half away from zero and correcting float artefacts (1.005 → 101). */
export function rupeesToPaise(rupees: number): Paise {
  if (!Number.isFinite(rupees)) {
    throw new RangeError('Rupee amount must be a finite number');
  }
  const scaled = Number((Math.abs(rupees) * PAISE_PER_RUPEE).toPrecision(15));
  const paise = Math.sign(rupees) * Math.round(scaled);
  assertValidPaise(paise);
  return paise === 0 ? 0 : paise;
}

/** Parses user-entered rupees ("1250", "1250.5", "1250.50") exactly, without floating-point maths. */
export function parseRupeesToPaise(input: string): Paise {
  const match = RUPEE_INPUT_PATTERN.exec(input.trim());
  if (!match) {
    throw new RangeError('Enter a valid amount with at most 2 decimal places');
  }
  const [, sign, whole = '0', fraction = ''] = match;
  const paise = Number(whole) * PAISE_PER_RUPEE + Number(fraction.padEnd(2, '0'));
  assertValidPaise(paise);
  return sign && paise !== 0 ? -paise : paise;
}

export function paiseToRupees(paise: Paise): number {
  assertValidPaise(paise);
  return paise / PAISE_PER_RUPEE;
}

export function sumPaise(amounts: readonly Paise[]): Paise {
  let total = 0;
  for (const amount of amounts) {
    assertValidPaise(amount);
    total += amount;
  }
  assertValidPaise(total, 'total');
  return total;
}

/** Paise as a plain rupee amount for files such as CSV, without float maths: 150050 → "1500.50", -5 → "-0.05". */
export function paiseToDecimalString(paise: Paise): string {
  assertValidPaise(paise);
  const absolute = Math.abs(paise);
  const rupees = Math.trunc(absolute / PAISE_PER_RUPEE);
  const fraction = String(absolute % PAISE_PER_RUPEE).padStart(2, '0');
  return `${paise < 0 ? '-' : ''}${rupees}.${fraction}`;
}

const inrFormatters = new Map<boolean, Intl.NumberFormat>();

function getInrFormatter(showDecimals: boolean): Intl.NumberFormat {
  let formatter = inrFormatters.get(showDecimals);
  if (!formatter) {
    formatter = new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency: 'INR',
      minimumFractionDigits: showDecimals ? 2 : 0,
      maximumFractionDigits: showDecimals ? 2 : 0,
    });
    inrFormatters.set(showDecimals, formatter);
  }
  return formatter;
}

/** Formats paise as Indian Rupees with Indian digit grouping, e.g. 12345678 → "₹1,23,456.78". */
export function formatPaise(paise: Paise, options: { showDecimals?: boolean } = {}): string {
  return getInrFormatter(options.showDecimals ?? true).format(paiseToRupees(paise));
}
