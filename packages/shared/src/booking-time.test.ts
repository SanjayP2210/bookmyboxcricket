import { describe, expect, it } from 'vitest';
import {
  addDaysToIsoDate,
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

  it('rejects equal times, times off the step and bad values', () => {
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
    // The step is the business's setting, not a constant.
    expect(fails('2026-12-15', '20:15', '21:45', { timeZone: 'Asia/Kolkata', stepMinutes: 15 })).toBeNull();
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
    const options = timeOptions(30);
    expect(options).toHaveLength(48);
    expect(options.slice(0, 2)).toEqual(['00:00', '00:30']);
    expect(options.at(-1)).toBe('23:30');
  });
});
