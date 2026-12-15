import { bookingSlotRuns, summarizePayments, type BookingDto, type BookingSlot } from '@bookmyboxcricket/shared';
import { describe, expect, it } from 'vitest';
import {
  buildDaySlots,
  findConflict,
  groupIntoSections,
  isSlotSelected,
  mergeSchedules,
  slotsReachNextDay,
  timesFromStart,
  toggleSlot,
  type DaySlot,
} from './availability';

const TZ = 'Asia/Kolkata';

function booking(id: string, startAt: string, endAt: string, facilityId = 'f1'): BookingDto {
  return {
    id,
    reference: `BK-00000${id}`,
    source: 'manual',
    status: 'confirmed',
    startAt,
    endAt,
    local: { date: '2030-06-15', startTime: '00:00', endTime: '00:00', endsNextDay: false },
    facility: { id: facilityId, name: 'Box A' },
    customer: { id: 'c1', name: 'Priya Sharma', mobile: null },
    payment: summarizePayments({ status: 'confirmed', pricePaise: 100_000, paidPaise: 0, refundedPaise: 0 }),
    notes: null,
    cancelledAt: null,
    cancelledBy: null,
    cancellationReason: null,
    statusChangedAt: null,
    statusChangedBy: null,
    createdBy: null,
    updatedBy: null,
    createdAt: '2030-06-01T00:00:00.000Z',
    updatedAt: '2030-06-01T00:00:00.000Z',
  };
}

// 2030-06-15 20:00–22:00 IST.
const evening = booking('1', '2030-06-15T14:30:00.000Z', '2030-06-15T16:30:00.000Z');
// 2030-06-14 23:00 – 2030-06-15 01:00 IST: runs in from the night before.
const overnight = booking('2', '2030-06-14T17:30:00.000Z', '2030-06-14T19:30:00.000Z');
const otherFacility = booking('3', '2030-06-15T04:30:00.000Z', '2030-06-15T06:30:00.000Z', 'f2');

const daySlots = (stepMinutes: number, bookings: BookingDto[] = [], firstSlotTime = '00:00', facilityId = 'f1') =>
  buildDaySlots({ date: '2030-06-15', rules: { timeZone: TZ, stepMinutes, firstSlotTime }, facilityId, bookings });

const times = (slots: readonly DaySlot[]) => slots.map((slot) => `${slot.startTime}–${slot.endTime}`);
const bookedTimes = (slots: readonly DaySlot[]) => times(slots.filter((slot) => slot.state === 'booked'));

describe('buildDaySlots', () => {
  it.each([
    [30, ['00:00–00:30', '00:30–01:00', '01:00–01:30']],
    [60, ['00:00–01:00', '01:00–02:00', '02:00–03:00']],
    [90, ['00:00–01:30', '01:30–03:00', '03:00–04:30']],
    [120, ['00:00–02:00', '02:00–04:00', '04:00–06:00']],
    [150, ['00:00–02:30', '02:30–05:00', '05:00–07:30']],
    [180, ['00:00–03:00', '03:00–06:00', '06:00–09:00']],
  ])('with %i minutes: slots one interval long, back to back, all free', (interval, first) => {
    const slots = daySlots(interval);
    expect(times(slots).slice(0, 3)).toEqual(first);
    expect(slots.every((slot) => slot.state === 'available')).toBe(true);
    expect(slots.slice(1).every((slot, index) => slot.startMinutes === slots[index]?.endMinutes)).toBe(true);
  });

  it('marks slots booked when a booking covers them, including one from the night before', () => {
    const bookings = [evening, overnight];
    expect(bookedTimes(daySlots(60, bookings))).toEqual(['00:00–01:00', '20:00–21:00', '21:00–22:00']);
    expect(bookedTimes(daySlots(30, [evening]))).toHaveLength(4);
    expect(daySlots(60, bookings).find((slot) => slot.startTime === '20:00')?.booking?.id).toBe('1');
  });

  it('marks a slot booked when an older booking covers only part of it', () => {
    // 20:00–22:00 against 90-minute slots: 19:30–21:00 and 21:00–22:30.
    expect(bookedTimes(daySlots(90, [evening]))).toEqual(['19:30–21:00', '21:00–22:30']);
  });

  it('ignores other facilities', () => {
    expect(bookedTimes(daySlots(60, [otherFacility]))).toEqual([]);
    expect(bookedTimes(daySlots(60, [otherFacility], '00:00', 'f2'))).toEqual(['10:00–11:00', '11:00–12:00']);
  });

  it('checks a slot past midnight against the next day’s bookings', () => {
    // 2030-06-16 00:30–01:30 IST.
    const nextDay = booking('4', '2030-06-15T19:00:00.000Z', '2030-06-15T20:00:00.000Z');
    const slots = daySlots(90, mergeSchedules([evening], [nextDay]), '10:00');
    expect(slots.at(-1)).toMatchObject({ startTime: '23:30', endTime: '01:00', state: 'booked', booking: { id: '4' } });
    // The same time on this day is free.
    expect(slots.find((slot) => slot.startTime === '01:00')?.state).toBe('available');
  });

  it('needs the next day’s bookings only when a slot runs past midnight', () => {
    const reaches = (stepMinutes: number, firstSlotTime: string) => slotsReachNextDay({ timeZone: TZ, stepMinutes, firstSlotTime });
    expect([30, 60, 90, 120, 150, 180].some((interval) => reaches(interval, '00:00'))).toBe(false);
    expect(reaches(90, '10:00')).toBe(true);
  });

  it('keeps a booking that is in both days’ schedules once', () => {
    expect(mergeSchedules([evening, overnight], [overnight]).map((each) => each.id)).toEqual(['1', '2']);
  });

  it('marks local times skipped by a clock change as unavailable', () => {
    // 2030-03-10 02:00–03:00 does not exist in New York.
    const rules = { timeZone: 'America/New_York', stepMinutes: 30, firstSlotTime: '00:00' };
    const dst = buildDaySlots({ date: '2030-03-10', rules, facilityId: 'f1', bookings: [] });
    expect(dst.find((slot) => slot.startTime === '02:00')?.state).toBe('unavailable');
    expect(dst.find((slot) => slot.startTime === '03:00')?.state).toBe('available');
  });
});

describe('picking slots', () => {
  const rulesOf = (stepMinutes: number, firstSlotTime = '00:00') => ({ timeZone: TZ, stepMinutes, firstSlotTime });
  /** The times after clicking the slots that start then, one after another. */
  const pick = (stepMinutes: number, starts: string[], firstSlotTime = '00:00') => {
    const slots = daySlots(stepMinutes, [], firstSlotTime);
    return starts.reduce<BookingSlot | null>((selection, start) => {
      const slot = slots.find((candidate) => candidate.startTime === start);
      if (!slot) throw new Error(`no slot ${start}`);
      return toggleSlot(selection, slot);
    }, null);
  };
  const range = (selection: BookingSlot | null) => (selection ? `${selection.startTime}–${selection.endTime}` : null);

  it.each([
    [30, ['10:00', '10:30', '11:00'], '10:00–11:30'],
    [60, ['10:00', '11:00', '12:00'], '10:00–13:00'],
    [90, ['10:00', '11:30', '13:00'], '10:00–14:30'],
    [120, ['10:00', '12:00', '14:00'], '10:00–16:00'],
    [150, ['10:00', '12:30', '15:00'], '10:00–17:30'],
    [180, ['10:00', '13:00', '16:00'], '10:00–19:00'],
  ])('with %i minutes: slots in a row become one range, in whichever order they are clicked', (stepMinutes, starts, expected) => {
    expect(range(pick(stepMinutes, starts, '10:00'))).toBe(expected);
    expect(range(pick(stepMinutes, [...starts].reverse(), '10:00'))).toBe(expected);
  });

  it('removes a picked slot, with the ones after it when it is in the middle', () => {
    const three = ['10:00', '11:00', '12:00'];
    expect(range(pick(60, [...three, '10:00']))).toBe('11:00–13:00');
    expect(range(pick(60, [...three, '12:00']))).toBe('10:00–12:00');
    expect(range(pick(60, [...three, '11:00']))).toBe('10:00–11:00');
    expect(pick(60, ['10:00', '10:00'])).toBeNull();
  });

  it('starts again from a slot that is not right next to the picked ones', () => {
    expect(range(pick(60, ['10:00', '12:00']))).toBe('12:00–13:00');
    // 150 minutes from 10:00 leaves 08:30–10:00 in no slot, so the slots around it are not in a row.
    expect(range(pick(150, ['06:00', '10:00'], '10:00'))).toBe('10:00–12:30');
    // The early slots of the same date do not follow its last one: that would be the next day.
    expect(range(pick(60, ['23:00', '00:00']))).toBe('00:00–01:00');
  });

  it('highlights only this day’s slots of times that run past midnight', () => {
    const late = bookingSlotRuns(rulesOf(60), '22:00')[2] ?? null;
    expect(range(late)).toBe('22:00–01:00');
    expect(times(daySlots(60).filter((slot) => isSlotSelected(slot, late)))).toEqual(['22:00–23:00', '23:00–00:00']);
    expect(daySlots(60).some((slot) => isSlotSelected(slot, null))).toBe(false);
  });

  it('finds the booking in the way of the picked times, on this day or the next', () => {
    // 2030-06-16 00:30–01:30 IST.
    const nextDay = booking('4', '2030-06-15T19:00:00.000Z', '2030-06-15T20:00:00.000Z');
    const conflict = (startTime: string, slotCount: number, facilityId = 'f1') => {
      const selection = bookingSlotRuns(rulesOf(60), startTime)[slotCount - 1];
      if (!selection) throw new Error('no such times');
      const bookings = [evening, otherFacility, nextDay];
      return findConflict(selection, { date: '2030-06-15', rules: rulesOf(60), facilityId, bookings })?.id ?? null;
    };
    expect(conflict('18:00', 3)).toBe('1');
    // Touching it on either side is fine.
    expect(conflict('18:00', 2)).toBeNull();
    expect(conflict('22:00', 2)).toBeNull();
    expect(conflict('22:00', 3)).toBe('4');
    expect(conflict('18:00', 3, 'f2')).toBeNull();
  });

  it('keeps the length for another start in a form when it is whole slots, and otherwise takes one slot', () => {
    const from = (stepMinutes: number, start: string, current: [string, string] | null) =>
      range(timesFromStart(rulesOf(stepMinutes), start, current && { startTime: current[0], endTime: current[1] }));
    expect(from(60, '14:00', null)).toBe('14:00–15:00');
    expect(from(60, '14:00', ['10:00', '13:00'])).toBe('14:00–17:00');
    expect(from(60, '22:00', ['10:00', '13:00'])).toBe('22:00–01:00');
    expect(from(60, '10:00', ['22:00', '01:00'])).toBe('10:00–13:00');
    // Two hours are not whole 90-minute slots.
    expect(from(90, '10:30', ['20:00', '22:00'])).toBe('10:30–12:00');
    // Only one 150-minute slot is left before the end of the day's slots.
    expect(from(150, '20:00', ['10:00', '15:00'])).toBe('20:00–22:30');
    expect(from(60, '', ['10:00', '13:00'])).toBeNull();
  });
});

describe('groupIntoSections', () => {
  it('groups every slot exactly once, by its start', () => {
    const sections = groupIntoSections(daySlots(90));
    expect(sections.map((section) => `${section.label} ${section.fromTime}–${section.toTime}`)).toEqual([
      'Late night 00:00–06:00',
      'Morning 06:00–12:00',
      'Afternoon 12:00–18:00',
      'Evening 18:00–21:00',
      'Night 21:00–00:00',
    ]);
    expect(sections.reduce((total, section) => total + section.slots.length, 0)).toBe(16);
  });
});
