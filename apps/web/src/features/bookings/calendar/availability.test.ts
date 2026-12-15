import { summarizePayments, type BookingDto } from '@bookmyboxcricket/shared';
import { describe, expect, it } from 'vitest';
import {
  buildDaySlots,
  extendsSelection,
  findConflict,
  groupIntoSections,
  isSlotSelected,
  mergeSchedules,
  nextSelection,
  selectionFromTimes,
  selectionToTimes,
  slotsReachNextDay,
  timesFromStart,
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

const INTERVALS = [30, 60, 90, 120, 150, 180];
const DATE = '2030-06-15';

const daySlots = (stepMinutes: number, bookings: BookingDto[] = [evening, overnight, otherFacility], facilityId = 'f1') =>
  buildDaySlots({ date: DATE, rules: { timeZone: TZ, stepMinutes }, facilityId, bookings });

const at = (slots: readonly DaySlot[], time: string): DaySlot => {
  const slot = slots.find((candidate) => candidate.startTime === time);
  if (!slot) throw new Error(`no slot ${time}`);
  return slot;
};

describe('buildDaySlots', () => {
  it.each(INTERVALS)('with %i minutes: a slot on every 30-minute mark, each one interval long', (interval) => {
    const slots = daySlots(interval, []);
    expect(slots).toHaveLength(48);
    expect(slots.map((slot) => slot.startMinutes)).toEqual(Array.from({ length: 48 }, (_, index) => index * 30));
    expect(slots.every((slot) => slot.endMinutes - slot.startMinutes === interval && slot.state === 'available')).toBe(true);
  });

  it('with 90 minutes: 10:00–11:30, 10:30–12:00 and 11:00–12:30 are all slots', () => {
    const slots = daySlots(90, []);
    expect(['10:00', '10:30', '11:00'].map((time) => at(slots, time).endTime)).toEqual(['11:30', '12:00', '12:30']);
    expect(at(slots, '23:30').endTime).toBe('01:00');
  });

  it('marks starts inside the facility’s bookings as booked, including one from the night before', () => {
    const slots = daySlots(30);
    expect(at(slots, '19:30').state).toBe('available');
    expect(at(slots, '20:00')).toMatchObject({ state: 'booked', booking: { id: '1' } });
    expect(at(slots, '21:30').state).toBe('booked');
    expect(at(slots, '22:00').state).toBe('available');
    expect(at(slots, '00:30')).toMatchObject({ state: 'booked', booking: { id: '2' } });
    expect(at(slots, '01:00').state).toBe('available');
  });

  it('marks free starts too close to the next booking as too short, with the time that is free', () => {
    const slots = daySlots(90);
    // Ends exactly when the 20:00 booking starts.
    expect(at(slots, '18:30').state).toBe('available');
    expect(at(slots, '19:00')).toMatchObject({ state: 'too-short', freeMinutes: 60, booking: { id: '1' } });
    expect(at(slots, '19:30')).toMatchObject({ state: 'too-short', freeMinutes: 30 });
    expect(at(slots, '20:00').state).toBe('booked');
    expect(at(slots, '22:00').state).toBe('available');
  });

  it.each(INTERVALS)('with %i minutes: a slot is available exactly when it overlaps no booking', (interval) => {
    const bookings = [evening, overnight];
    for (const slot of daySlots(interval, bookings)) {
      const selection = { start: slot.startMinutes, end: slot.endMinutes };
      const conflict = findConflict({ date: DATE, selection, timeZone: TZ, facilityId: 'f1', bookings });
      expect([slot.startTime, slot.state === 'available']).toEqual([slot.startTime, conflict === null]);
    }
  });

  it('checks slots past midnight against the next day’s bookings', () => {
    // 2030-06-16 00:30–01:30 IST.
    const nextDay = booking('4', '2030-06-15T19:00:00.000Z', '2030-06-15T20:00:00.000Z');
    const slots = daySlots(90, mergeSchedules([evening], [nextDay]));
    expect(at(slots, '23:00').state).toBe('available');
    expect(at(slots, '23:30')).toMatchObject({ state: 'too-short', freeMinutes: 60, booking: { id: '4' } });
    expect(slotsReachNextDay(30)).toBe(false);
    expect(INTERVALS.slice(1).every(slotsReachNextDay)).toBe(true);
  });

  it('keeps a booking that is in both days’ schedules once', () => {
    expect(mergeSchedules([evening, overnight], [overnight]).map((each) => each.id)).toEqual(['1', '2']);
  });

  it('ignores other facilities', () => {
    expect(at(daySlots(90), '10:00').state).toBe('available');
    const onOther = daySlots(90, [evening, overnight, otherFacility], 'f2');
    expect(at(onOther, '10:00')).toMatchObject({ state: 'booked', booking: { id: '3' } });
    expect(at(onOther, '20:00').state).toBe('available');
  });

  it('marks local times skipped by a clock change as unavailable', () => {
    // 2030-03-10 02:00–03:00 does not exist in New York.
    const rules = { timeZone: 'America/New_York', stepMinutes: 30 };
    const dst = buildDaySlots({ date: '2030-03-10', rules, facilityId: 'f1', bookings: [] });
    expect(at(dst, '02:00').state).toBe('unavailable');
    expect(at(dst, '03:00').state).toBe('available');
  });
});

describe('groupIntoSections', () => {
  it('places every slot once by its start, under the section’s own times', () => {
    const sections = groupIntoSections(daySlots(90, []));
    expect(sections.map((section) => `${section.label} ${section.fromTime}–${section.toTime}`)).toEqual([
      'Late night 00:00–06:00',
      'Morning 06:00–12:00',
      'Afternoon 12:00–17:00',
      'Evening 17:00–21:00',
      'Night 21:00–00:00',
    ]);
    expect(sections.reduce((total, section) => total + section.slots.length, 0)).toBe(48);
    expect(sections.reduce((total, section) => total + section.availableCount, 0)).toBe(48);
  });

  it('shows a booking once in each section it covers', () => {
    // 2030-06-15 16:00–22:00 IST: the end of the afternoon, the whole evening and the start of the night.
    const long = booking('5', '2030-06-15T10:30:00.000Z', '2030-06-15T16:30:00.000Z');
    const sections = groupIntoSections(daySlots(60, [long]));
    const shown = sections.map((section) => section.slots.filter((slot) => slot.booking?.id === '5' && slot.state === 'booked').length);
    expect(shown).toEqual([0, 0, 1, 1, 1]);
    expect(sections.map((section) => section.fullyBooked)).toEqual([false, false, false, true, false]);
    expect(sections.at(2)?.availableCount).toBe(7);
  });
});

describe('selection', () => {
  const free = (interval: number) => daySlots(interval, []);

  it('reads and writes times, past midnight too', () => {
    expect(selectionFromTimes('22:00', '01:00')).toEqual({ start: 1320, end: 1500 });
    expect(selectionFromTimes('22:00', '22:00')).toBeNull();
    expect(selectionFromTimes('', '22:00')).toBeNull();
    expect(selectionToTimes({ start: 1410, end: 1440 })).toEqual({ startTime: '23:30', endTime: '00:00' });
  });

  it('picks, extends, shortens and clears with a 30-minute interval', () => {
    const slots = daySlots(30);
    const first = nextSelection(null, at(slots, '17:00'), slots);
    expect(first).toEqual({ start: 1020, end: 1050 });
    const extended = nextSelection(first, at(slots, '18:30'), slots);
    expect(extended).toEqual({ start: 1020, end: 1140 });
    expect(nextSelection(extended, at(slots, '17:30'), slots)).toEqual({ start: 1020, end: 1080 });
    expect(nextSelection(first, at(slots, '17:00'), slots)).toBeNull();
  });

  it.each(INTERVALS)('with %i minutes: every free start picks one interval, and one interval later extends it', (interval) => {
    const slots = free(interval);
    for (const slot of slots) {
      const first = nextSelection(null, slot, slots);
      expect(first).toEqual({ start: slot.startMinutes, end: slot.startMinutes + interval });
      const later = slots.find((candidate) => candidate.startMinutes === slot.startMinutes + interval);
      if (!first || !later) continue;
      expect(extendsSelection(later, first, slots)).toBe(true);
      expect(nextSelection(first, later, slots)).toEqual({ start: first.start, end: first.start + 2 * interval });
    }
  });

  it('with 90 minutes: extends in whole intervals, and moves to any other start', () => {
    const slots = free(90);
    const first = nextSelection(null, at(slots, '10:00'), slots);
    expect(first && selectionToTimes(first)).toEqual({ startTime: '10:00', endTime: '11:30' });
    const longer = nextSelection(first, at(slots, '13:00'), slots);
    expect(longer && selectionToTimes(longer)).toEqual({ startTime: '10:00', endTime: '14:30' });
    expect(nextSelection(longer, at(slots, '11:30'), slots)).toEqual({ start: 600, end: 780 });

    // 10:30 and 12:00 are not whole intervals after 10:00: they start again, never a 10:00–12:00 booking.
    for (const [time, endTime] of [['10:30', '12:00'], ['12:00', '13:30']] as const) {
      expect(extendsSelection(at(slots, time), first, slots)).toBe(false);
      const moved = nextSelection(first, at(slots, time), slots);
      expect(moved && selectionToTimes(moved)).toEqual({ startTime: time, endTime });
    }
  });

  it('highlights only the intervals that make up the selection', () => {
    const slots = free(90);
    const selection = { start: 600, end: 780 };
    expect(slots.filter((slot) => isSlotSelected(slot, selection)).map((slot) => slot.startTime)).toEqual(['10:00', '11:30']);
    expect(slots.some((slot) => isSlotSelected(slot, null))).toBe(false);
  });

  it('runs past midnight from a late start', () => {
    const slots = free(150);
    const late = nextSelection(null, at(slots, '23:30'), slots);
    expect(late).toEqual({ start: 1410, end: 1560 });
    expect(late && selectionToTimes(late)).toEqual({ startTime: '23:30', endTime: '02:00' });
  });

  it('starts again on an earlier slot or across a booking', () => {
    const slots = daySlots(30);
    const first = nextSelection(null, at(slots, '19:00'), slots);
    expect(nextSelection(first, at(slots, '18:00'), slots)).toEqual({ start: 1080, end: 1110 });
    expect(nextSelection(first, at(slots, '22:30'), slots)).toEqual({ start: 1350, end: 1380 });
    const hours = daySlots(60);
    const before = nextSelection(null, at(hours, '18:00'), hours);
    expect(extendsSelection(at(hours, '22:00'), before, hours)).toBe(false);
    expect(nextSelection(before, at(hours, '22:00'), hours)).toEqual({ start: 1320, end: 1380 });
  });

  it('never selects a booked start or one that is too short', () => {
    const slots = daySlots(60);
    expect(nextSelection(null, at(slots, '20:30'), slots)).toBeNull();
    expect(nextSelection(null, at(slots, '19:30'), slots)).toBeNull();
    const current = { start: 1080, end: 1140 };
    expect(nextSelection(current, at(slots, '19:30'), slots)).toEqual(current);
  });

  it('choosing another start in the form keeps the end only while it is whole intervals later', () => {
    expect(timesFromStart('10:00', null, 90)).toEqual({ startTime: '10:00', endTime: '11:30' });
    expect(timesFromStart('11:30', { start: 600, end: 780 }, 90)).toEqual({ startTime: '11:30', endTime: '13:00' });
    expect(timesFromStart('10:30', { start: 600, end: 780 }, 90)).toEqual({ startTime: '10:30', endTime: '12:00' });
    expect(timesFromStart('14:00', { start: 600, end: 780 }, 90)).toEqual({ startTime: '14:00', endTime: '15:30' });
    expect(timesFromStart('', { start: 600, end: 780 }, 90)).toEqual({ startTime: '', endTime: '' });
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
