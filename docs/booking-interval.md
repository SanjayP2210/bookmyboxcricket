# Booking interval

Each business sets one **booking interval** under **Settings → Booking Configuration**. The same interval applies to every facility (ground) of that business. Different businesses can use different intervals. There is no per-facility interval.

## Values

| Display | Stored value (minutes) |
|---|---:|
| 30 minutes (default) | 30 |
| 1 hour | 60 |
| 1 hour 30 minutes | 90 |
| 2 hours | 120 |
| 2 hours 30 minutes | 150 |
| 3 hours | 180 |

The value is stored on the business as `bookingTimeStepMinutes`, a field that already existed. No migration was needed. A business record without the field, or with a value no longer offered, is read as 30 minutes.

## What it controls

- Bookings **start and end on 30-minute marks** (`:00` or `:30`) in the business's timezone.
- A booking **lasts a whole number of intervals**, counted from its own start. Nothing is counted from midnight, an opening time or a "first slot": with 1 h 30 min, 10:00–11:30, 10:30–12:00 and 11:00–12:30 are all valid.

| Interval | Allowed (examples) | Refused |
|---|---|---|
| 30 min | 10:00–10:30, 10:30–12:00 | 10:15–11:00 (off the marks) |
| 1 hour | 10:00–11:00, 10:30–12:30 | 10:00–11:30 |
| 1 h 30 min | 10:00–11:30, 10:00–13:00, 10:30–12:00 | 10:00–11:00 |
| 2 hours | 10:00–12:00, 14:00–18:00 | 10:00–11:00 |
| 2 h 30 min | 22:30–01:00 (next day) | 22:30–00:30 |
| 3 hours | 10:00–13:00, 22:00–04:00 (next day) | 10:00–12:00 |

An end at or before the start still means the booking ends the next day. Overlap checks, facility locks, cancelled bookings (which never block a slot), references, prices and payments work as before.

## Where it applies

- **New bookings.** See [the calendar](#the-calendar). The API checks every booking again (`localSlotToUtc` in `packages/shared/src/booking-time.ts`).
- **Reschedules** use the business's current interval.
- **Historical imports** check each new row against the current interval. A misaligned row is refused with a reason such as *"Bookings last a multiple of 1 hour 30 minutes (the business's booking interval), e.g. 10:00–11:30 or 10:00–13:00"*. Its time is never adjusted to fit.

## The calendar

The booking calendar shows one slot for every 30-minute start, each one interval long. With 1 h 30 min: 10:00–11:30, 10:30–12:00, 11:00–12:30, and so on. Slots overlap when the interval is longer than 30 minutes, because they are the possible starts, not a fixed division of the day.

| Slot | Meaning |
|---|---|
| Available | One interval can be booked from this start. Click to select it. |
| Extend to … | Shown after a selection, on slots a whole number of intervals later with no booking in between. Click to make the booking longer. |
| Booked | A booking, at its own times. It appears once in each part of the day it covers. |
| Only … free | The start is free, but the next booking begins before one interval has passed. |

Clicking any other free slot moves the selection there. The start list offers every 30-minute mark and the end list only whole intervals after the start. Slots that run past midnight are also checked against the next day's bookings.

## Existing bookings

Changing the interval never changes existing bookings: their times, prices, payments, references and statuses stay as stored. Price, notes, status and payment changes on an older booking are not held to the new interval. Only moving it (reschedule) must fit the current interval.

## Who can change it

| Role | Read | Change |
|---|---|---|
| Business Owner, Business Admin | Yes | Yes (`settings.manage`) |
| Facility Manager, Staff | Yes | No: the field is read-only and the API answers `403 FORBIDDEN` |

The business always comes from the signed-in session. A `tenantId` or any other field in the request body is refused.

## API

| Endpoint | Access | Body / response |
|---|---|---|
| `GET /api/v1/business-settings` | any member of the active business | `{ "bookingTimeStepMinutes": 30 }` |
| `PATCH /api/v1/business-settings` | `settings.manage` (+ CSRF header) | body `{ "bookingTimeStepMinutes": 90 }`; returns the saved settings |

Other values give `400 VALIDATION_ERROR`. Each change is recorded in the audit log as `business.settings_updated`, with the old and new values. The session's `activeBusiness.bookingTimeStepMinutes` reflects the new value on the next request.
