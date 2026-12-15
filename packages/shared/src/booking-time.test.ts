import { describe, expect, it } from 'vitest';
import {
  addDaysToIsoDate,
  bookingSlotRuns,
  bookingSlots,
  bookingSlotsToUtc,
  describeSlot,
  isIsoDate,
  localDayRange,
  localSlotToUtc,
  timeOptions,
  todayInTimeZone,
  toLocalDateTime,
} from './booking-time.js';

const KOLKATA = { timeZone: 'Asia/Kolkata', stepMinutes: 30 };

function slot(date: string, startTime: string, endTime: string, rules = KOLKATA) {
  const result = localSlotToUtc({ date, startTime, endTime }, rules);
  if (!result.ok) throw new Error(`${result.field}: ${result.message}`);
  return { ...result, start: result.startAt.toISOString(), end: result.endAt.toISOString() };
}

describe('localSlotToUtc', () => {
  it('stores India times in UTC', () => {
    expect(slot('2026-12-15', '20:00', '22:00')).toMatchObject({
      start: '2026-12-15T14:30:00.000Z',
      end: '2026-12-15T16:30:00.000Z',
      endsNextDay: false,
      durationMinutes: 120,
    });
  });

  it('treats an end at or before the start as the next day', () => {
    expect(slot('2026-12-15', '22:00', '01:00')).toMatchObject({
      start: '2026-12-15T16:30:00.000Z',
      end: '2026-12-15T19:30:00.000Z',
      endsNextDay: true,
      durationMinutes: 180,
    });
    expect(slot('2026-12-15', '23:30', '00:00')).toMatchObject({ endsNextDay: true, durationMinutes: 30 });
    // The longest booking: just under a day.
    expect(slot('2026-12-15', '06:00', '05:30').durationMinutes).toBe(23 * 60 + 30);
    // Across a month and a year end.
    expect(slot('2026-12-31', '23:00', '02:00').end).toBe('2026-12-31T20:30:00.000Z');
  });

  it('allows past dates', () => {
    expect(slot('2020-01-01', '06:00', '07:00').start).toBe('2020-01-01T00:30:00.000Z');
  });

  it('rejects equal times, times off the 30-minute marks and bad values', () => {
    const fails = (date: string, startTime: string, endTime: string, rules = KOLKATA) => {
      const result = localSlotToUtc({ date, startTime, endTime }, rules);
      return result.ok ? null : result.field;
    };
    expect(fails('2026-12-15', '20:00', '20:00')).toBe('endTime');
    expect(fails('2026-12-15', '20:15', '22:00')).toBe('startTime');
    expect(fails('2026-12-15', '20:00', '21:45')).toBe('endTime');
    expect(fails('2026-02-30', '20:00', '22:00')).toBe('date');
    expect(fails('2026-12-15', '24:00', '22:00')).toBe('startTime');
    expect(fails('2026-12-15', '8:00', '10:00')).toBe('startTime');
    // Off the marks, whatever the interval.
    expect(fails('2026-12-15', '20:15', '21:45', { timeZone: 'Asia/Kolkata', stepMinutes: 90 })).toBe('startTime');
  });

  it('uses the business timezone, and rejects local times skipped by daylight saving', () => {
    expect(slot('2026-07-01', '20:00', '22:00', { timeZone: 'Europe/London', stepMinutes: 30 }).start).toBe(
      '2026-07-01T19:00:00.000Z',
    );
    const skipped = localSlotToUtc(
      { date: '2026-03-08', startTime: '02:00', endTime: '04:00' },
      { timeZone: 'America/New_York', stepMinutes: 30 },
    );
    expect(skipped).toMatchObject({ ok: false, field: 'startTime' });
  });
});

describe('booking slots', () => {
  const slotTimes = (stepMinutes: number, firstSlotTime = '00:00') =>
    bookingSlots({ stepMinutes, firstSlotTime }).map((slot) => `${slot.startTime}–${slot.endTime}`);

  it.each([
    [30, 48, ['10:00–10:30', '10:30–11:00', '11:00–11:30']],
    [60, 24, ['10:00–11:00', '11:00–12:00', '12:00–13:00']],
    [90, 16, ['10:00–11:30', '11:30–13:00', '13:00–14:30']],
    [120, 12, ['10:00–12:00', '12:00–14:00', '14:00–16:00']],
    [150, 9, ['10:00–12:30', '12:30–15:00', '15:00–17:30']],
    [180, 8, ['10:00–13:00', '13:00–16:00', '16:00–19:00']],
  ])('with %i minutes: %i slots, back to back from the first slot time', (interval, count, fromTen) => {
    const slots = slotTimes(interval, '10:00');
    expect(slots).toHaveLength(count);
    const ten = slots.indexOf(fromTen[0] ?? '');
    expect(slots.slice(ten, ten + 3)).toEqual(fromTen);
    expect(new Set(slots).size).toBe(count);
  });

  it('counts from midnight by default, never past the end of the day', () => {
    expect(slotTimes(90).slice(0, 2)).toEqual(['00:00–01:30', '01:30–03:00']);
    expect(slotTimes(90).at(-1)).toBe('22:30–00:00');
    // 150 minutes does not divide a day: 22:30–00:00 is too short for a slot.
    expect(slotTimes(150).at(-1)).toBe('20:00–22:30');
  });

  it('runs past midnight into the hours before the first slot', () => {
    const slots = slotTimes(90, '10:00');
    expect(slots.slice(0, 2)).toEqual(['01:00–02:30', '02:30–04:00']);
    expect(slots.at(-1)).toBe('23:30–01:00');
    expect(bookingSlots({ stepMinutes: 90, firstSlotTime: '10:00' }).at(-1)).toMatchObject({ startMinutes: 1410, endMinutes: 1500 });
  });

  it.each([
    [30, 47, ['10:30', '11:00', '11:30']],
    [60, 23, ['11:00', '12:00', '13:00']],
    [90, 15, ['11:30', '13:00', '14:30']],
    [120, 11, ['12:00', '14:00', '16:00']],
    [150, 9, ['12:30', '15:00', '17:30']],
    [180, 7, ['13:00', '16:00', '19:00']],
  ])('with %i minutes: a booking from 10:00 takes one to %i slots in a row, under 24 hours', (stepMinutes, count, ends) => {
    const runs = bookingSlotRuns({ stepMinutes, firstSlotTime: '10:00' }, '10:00');
    expect(runs.slice(0, 3).map((run) => run.endTime)).toEqual(ends);
    expect(runs.map((run) => run.endMinutes - run.startMinutes)).toEqual(Array.from({ length: count }, (_, index) => (index + 1) * stepMinutes));
  });

  it('runs on past midnight, but never across time that belongs to no slot', () => {
    const ends = (stepMinutes: number, startTime: string) =>
      bookingSlotRuns({ stepMinutes, firstSlotTime: '00:00' }, startTime).map((run) => run.endTime);
    expect(bookingSlotRuns({ stepMinutes: 60, firstSlotTime: '00:00' }, '22:00')[2]).toEqual({
      startMinutes: 1320,
      endMinutes: 1500,
      startTime: '22:00',
      endTime: '01:00',
    });
    // 150 minutes from midnight: the last slot ends at 22:30 and the next one starts at 00:00.
    expect(ends(150, '17:30')).toEqual(['20:00', '22:30']);
    expect(ends(150, '20:00')).toEqual(['22:30']);
    expect(ends(60, '10:30')).toEqual([]);
  });

  it.each([30, 60, 90, 120, 150, 180])('with %i minutes: accepts exactly the slots in a row, whatever the start', (stepMinutes) => {
    const rules = { timeZone: 'Asia/Kolkata', stepMinutes, firstSlotTime: '10:00' };
    for (const startTime of ['08:30', '10:00', '10:30', '20:00', '23:30']) {
      const lengths = new Map(bookingSlotRuns(rules, startTime).map((run) => [run.endTime, run.endMinutes - run.startMinutes]));
      for (const endTime of timeOptions()) {
        const result = bookingSlotsToUtc({ date: '2026-12-15', startTime, endTime }, rules);
        expect([startTime, endTime, result.ok ? result.durationMinutes : undefined]).toEqual([startTime, endTime, lengths.get(endTime)]);
      }
    }
  });

  it('refuses other starts, parts of slots and bad values, saying what fits', () => {
    const check = (startTime: string, endTime: string, date = '2026-12-15') =>
      bookingSlotsToUtc({ date, startTime, endTime }, { timeZone: 'Asia/Kolkata', stepMinutes: 60, firstSlotTime: '00:00' });
    expect(check('10:30', '11:30')).toEqual({
      ok: false,
      field: 'startTime',
      message: 'No booking slot starts at 10:30. Slots last 1 hour, e.g. 00:00–01:00 or 01:00–02:00',
    });
    const partOfSlot = { ok: false, field: 'endTime', message: 'Bookings take whole slots of 1 hour, e.g. 10:00–11:00 or 10:00–12:00' };
    expect(check('10:00', '10:30')).toEqual(partOfSlot);
    expect(check('10:00', '11:30')).toEqual(partOfSlot);
    // All the day's slots together would end when they start.
    expect(check('10:00', '10:00')).toMatchObject({ ok: false, field: 'endTime', message: expect.stringContaining('shorter than 24 hours') });
    expect(check('10:15', '11:15')).toMatchObject({ ok: false, field: 'startTime' });
    expect(check('', '')).toMatchObject({ ok: false, field: 'startTime' });
    expect(check('10:00', '11:00', '2026-02-30')).toMatchObject({ ok: false, field: 'date' });
    expect(check('23:00', '02:00')).toMatchObject({ ok: true, endsNextDay: true, durationMinutes: 180 });
  });
});

describe('the interval on its own, as imports use it', () => {
  const at = (stepMinutes: number) => ({ timeZone: 'Asia/Kolkata', stepMinutes });
  const check = (startTime: string, endTime: string, stepMinutes: number) =>
    localSlotToUtc({ date: '2026-12-15', startTime, endTime }, at(stepMinutes));

  it.each([
    [30, ['10:00', '10:30'], ['10:30', '11:00', '11:30'], ['10:00', '10:45']],
    [60, ['10:00', '11:00'], ['10:30', '11:30', '12:30'], ['10:00', '11:30']],
    [90, ['10:00', '11:30'], ['10:30', '12:00', '13:30'], ['10:00', '11:00']],
    [120, ['10:00', '12:00'], ['10:30', '12:30', '14:30'], ['10:00', '11:00']],
    [150, ['10:00', '12:30'], ['10:30', '13:00', '15:30'], ['10:00', '12:00']],
    [180, ['10:00', '13:00'], ['10:30', '13:30', '16:30'], ['10:00', '12:00']],
  ])('with %i minutes: one interval, several, a half-hour start, and a misfit', (interval, one, [halfStart = '', oneEnd = '', twoEnd = ''], misfit) => {
    expect(check(one[0] ?? '', one[1] ?? '', interval)).toMatchObject({ ok: true, durationMinutes: interval });
    expect(check(halfStart, oneEnd, interval)).toMatchObject({ ok: true, durationMinutes: interval });
    expect(check(halfStart, twoEnd, interval)).toMatchObject({ ok: true, durationMinutes: 2 * interval });
    const rejected = check(misfit[0] ?? '', misfit[1] ?? '', interval);
    expect(rejected).toMatchObject({ ok: false, field: 'endTime' });
    if (!rejected.ok && interval === 90) {
      expect(rejected.message).toBe(
        "Bookings last a multiple of 1 hour 30 minutes (the business's booking interval), e.g. 10:00–11:30 or 10:00–13:00",
      );
    }
  });

  it('allows bookings across midnight in whole intervals, for every interval', () => {
    expect(check('23:00', '00:30', 90)).toMatchObject({ ok: true, endsNextDay: true, durationMinutes: 90 });
    expect(check('22:30', '01:00', 150)).toMatchObject({ ok: true, endsNextDay: true, durationMinutes: 150 });
    expect(check('22:00', '04:00', 180)).toMatchObject({ ok: true, endsNextDay: true, durationMinutes: 360 });
    expect(check('23:00', '01:00', 90)).toMatchObject({ ok: false, field: 'endTime' });
  });
});

describe('reading stored times back', () => {
  it('describes a slot in the business timezone, including next-day ends', () => {
    expect(describeSlot('2026-12-15T16:30:00.000Z', '2026-12-15T19:30:00.000Z', 'Asia/Kolkata')).toEqual({
      date: '2026-12-15',
      startTime: '22:00',
      endTime: '01:00',
      endsNextDay: true,
    });
    expect(toLocalDateTime('2026-12-15T18:30:00.000Z', 'Asia/Kolkata')).toEqual({ date: '2026-12-16', time: '00:00' });
  });

  it('gives local day boundaries and today in the timezone', () => {
    const { start, end } = localDayRange('2026-12-15', 'Asia/Kolkata');
    expect(start.toISOString()).toBe('2026-12-14T18:30:00.000Z');
    expect(end.toISOString()).toBe('2026-12-15T18:30:00.000Z');
    // 20:00 UTC on the 15th is already the 16th in India.
    expect(todayInTimeZone('Asia/Kolkata', new Date('2026-12-15T20:00:00Z'))).toBe('2026-12-16');
  });

  it('handles dates and pickers', () => {
    expect(addDaysToIsoDate('2026-12-31', 1)).toBe('2027-01-01');
    expect(isIsoDate('2024-02-29')).toBe(true);
    expect(isIsoDate('2026-02-29')).toBe(false);
    const options = timeOptions();
    expect(options).toHaveLength(48);
    expect(options.slice(0, 2)).toEqual(['00:00', '00:30']);
    expect(options.at(-1)).toBe('23:30');
  });
});
