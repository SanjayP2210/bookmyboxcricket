import { summarizePayments, type BookingDto } from '@bookmyboxcricket/shared';
import { describe, expect, it } from 'vitest';
import {
  buildDaySlots,
  findConflict,
  groupIntoSections,
  nextSelection,
  selectionFromTimes,
  selectionToTimes,
  type DaySlot,
} from './availability';

const TZ = 'Asia/Kolkata';

function booking(id: string, startAt: string, endAt: string, facilityId = 'f1'): BookingDto {
  return {
    id,
    reference: `BK-${id}`,
    status: 'confirmed',
    facility: { id: facilityId, name: 'Box' },
    customer: { id: 'c1', name: 'Priya', mobile: null },
    startAt,
    endAt,
    local: { date: '2030-06-15', startTime: '00:00', endTime: '00:00', endsNextDay: false },
    payment: summarizePayments({ pricePaise: 0, paidPaise: 0, refundedPaise: 0, status: 'confirmed' }),
    source: 'manual',
    notes: null,
    createdAt: startAt,
    updatedAt: startAt,
    createdBy: null,
    updatedBy: null,
    statusChangedAt: null,
    statusChangedBy: null,
    cancelledAt: null,
    cancelledBy: null,
    cancellationReason: null,
  };
}

// 2030-06-15 20:00–22:00 IST = 14:30–16:30 UTC.
const evening = booking('1', '2030-06-15T14:30:00.000Z', '2030-06-15T16:30:00.000Z');
// From the previous night 23:00 to 01:00 IST on the 15th.
const overnight = booking('2', '2030-06-14T17:30:00.000Z', '2030-06-14T19:30:00.000Z');
const otherFacility = booking('3', '2030-06-15T04:30:00.000Z', '2030-06-15T06:30:00.000Z', 'f2');

const slots = buildDaySlots({ date: '2030-06-15', timeZone: TZ, stepMinutes: 30, facilityId: 'f1', bookings: [evening, overnight, otherFacility] });
const at = (time: string): DaySlot => {
  const slot = slots.find((candidate) => candidate.startTime === time);
  if (!slot) throw new Error(`no slot ${time}`);
  return slot;
};

describe('buildDaySlots', () => {
  it('splits the local day into cells of the time step', () => {
    expect(slots).toHaveLength(48);
    expect(at('00:00').endTime).toBe('00:30');
    expect(slots.at(-1)?.endTime).toBe('00:00');
  });

  it('marks cells covered by the facility’s bookings, including one from the night before', () => {
    expect(at('19:30').state).toBe('available');
    expect(at('20:00').booking?.id).toBe('1');
    expect(at('21:30').state).toBe('booked');
    expect(at('22:00').state).toBe('available');
    expect(at('00:30').booking?.id).toBe('2');
    expect(at('01:00').state).toBe('available');
  });

  it('ignores other facilities', () => {
    expect(at('10:00').state).toBe('available');
  });

  it('follows the business’s step', () => {
    expect(buildDaySlots({ date: '2030-06-15', timeZone: TZ, stepMinutes: 60, facilityId: 'f1', bookings: [] })).toHaveLength(24);
  });

  it('marks local times skipped by a clock change as unavailable', () => {
    // 2030-03-10 02:00–03:00 does not exist in New York.
    const dst = buildDaySlots({ date: '2030-03-10', timeZone: 'America/New_York', stepMinutes: 30, facilityId: 'f1', bookings: [] });
    expect(dst.find((slot) => slot.startTime === '02:00')?.state).toBe('unavailable');
    expect(dst.find((slot) => slot.startTime === '03:00')?.state).toBe('available');
  });
});

describe('groupIntoSections', () => {
  it('groups every cell exactly once', () => {
    const sections = groupIntoSections(slots);
    expect(sections.map((section) => section.label)).toEqual(['Late night', 'Morning', 'Afternoon', 'Evening', 'Night']);
    expect(sections.reduce((total, section) => total + section.slots.length, 0)).toBe(48);
  });
});

describe('selection', () => {
  it('reads and writes times, past midnight too', () => {
    expect(selectionFromTimes('22:00', '01:00')).toEqual({ start: 1320, end: 1500 });
    expect(selectionFromTimes('22:00', '22:00')).toBeNull();
    expect(selectionFromTimes('', '22:00')).toBeNull();
    expect(selectionToTimes({ start: 1410, end: 1440 })).toEqual({ startTime: '23:30', endTime: '00:00' });
  });

  it('picks, extends, shortens and clears', () => {
    const first = nextSelection(null, at('17:00'), slots);
    expect(first).toEqual({ start: 1020, end: 1050 });
    const extended = nextSelection(first, at('18:30'), slots);
    expect(extended).toEqual({ start: 1020, end: 1140 });
    expect(nextSelection(extended, at('17:30'), slots)).toEqual({ start: 1020, end: 1080 });
    expect(nextSelection(first, at('17:00'), slots)).toBeNull();
  });

  it('starts again on an earlier cell or across a booking', () => {
    const first = nextSelection(null, at('19:00'), slots);
    expect(nextSelection(first, at('18:00'), slots)).toEqual({ start: 1080, end: 1110 });
    expect(nextSelection(first, at('22:30'), slots)).toEqual({ start: 1350, end: 1380 });
  });

  it('never selects a booked cell', () => {
    expect(nextSelection(null, at('20:30'), slots)).toBeNull();
  });
});

describe('findConflict', () => {
  const base = { date: '2030-06-15', timeZone: TZ, facilityId: 'f1', bookings: [evening, overnight] };

  it('finds an overlapping booking and allows touching ones', () => {
    expect(findConflict({ ...base, selection: { start: 1170, end: 1230 } })?.id).toBe('1');
    expect(findConflict({ ...base, selection: { start: 1320, end: 1380 } })).toBeNull();
    expect(findConflict({ ...base, selection: { start: 1200, end: 1230 } })?.id).toBe('1');
  });

  it('checks ranges past midnight against the next day', () => {
    // 2030-06-16 00:30–01:30 IST
    const nextDay = booking('4', '2030-06-15T19:00:00.000Z', '2030-06-15T20:00:00.000Z');
    expect(findConflict({ ...base, bookings: [nextDay], selection: { start: 1380, end: 1500 } })?.id).toBe('4');
    expect(findConflict({ ...base, bookings: [nextDay], selection: { start: 1380, end: 1470 } })).toBeNull();
  });
});
