# Booking interval and slots

Each business sets its **booking slots** under **Settings → Booking Configuration**. The same slots apply to every facility (ground) of that business. Different businesses can use different slots. There is no per-facility setting.

| Setting | Values | Default | Stored on the business as |
|---|---|---|---|
| Booking Time Interval | 30 min, 1 h, 1 h 30, 2 h, 2 h 30, 3 h | 30 min | `bookingTimeStepMinutes` (30, 60, 90, 120, 150, 180) |
| First slot starts at | any hour or half hour | 00:00 | `bookingFirstSlotTime` (`HH:mm`) |

No migration is needed: a business record without a value, or with one no longer offered, is read as the default.

## The slots

Slots are **back to back**, each one interval long, counted from the first slot time in the business's timezone. They are the same every day.

| Interval | First slot 00:00 | First slot 10:00 |
|---|---|---|
| 30 min | 00:00–00:30, 00:30–01:00, … | 10:00–10:30, 10:30–11:00, … |
| 1 hour | 00:00–01:00, 01:00–02:00, … | 10:00–11:00, 11:00–12:00, … |
| 1 h 30 min | 00:00–01:30, 01:30–03:00, … | 10:00–11:30, 11:30–13:00, … |
| 2 hours | 00:00–02:00, 02:00–04:00, … | 10:00–12:00, 12:00–14:00, … |
| 2 h 30 min | 00:00–02:30, 02:30–05:00, … | 10:00–12:30, 12:30–15:00, … |
| 3 hours | 00:00–03:00, 03:00–06:00, … | 10:00–13:00, 13:00–16:00, … |

- **One booking takes one slot, or several in a row.** It has one price, one reference and one customer. With 1-hour slots, 10:00–11:00 and 11:00–12:00 together are one booking, 10:00–12:00. Slots with a gap between them need separate bookings.
- **A booking is shorter than 24 hours.**
- **Past midnight:** slots run for 24 hours from the first one, so with 1 h 30 min from 10:00 the last slot of the day is 23:30–01:00. The slots after it (01:00–02:30, …) are shown on the day they start.
- **2 h 30 min does not divide 24 hours.** Nine slots fit, and the last 1 h 30 min before the next day's first slot cannot be booked (22:30–00:00 when the first slot is at 00:00). A booking cannot run across that time.

The rule is in `packages/shared/src/booking-time.ts`: `bookingSlots` lists the slots, `bookingSlotRuns` lists what can be booked from a start, and `bookingSlotsToUtc` checks a booking's times. The calendar, the forms and the API all use them.

## Where it applies

- **New bookings** must take whole slots in a row. The API checks this whatever the client sends, then checks for overlaps as before.
- **Reschedules** must take whole current slots, like a new booking.
- **Imports are not held to the slots**, so past bookings can be brought in at the times they were played. A row must start on the hour or half hour and last a whole number of intervals; otherwise it is refused with the reason, never moved. See [booking-import.md](./booking-import.md).

## The calendar

| Slot | Meaning |
|---|---|
| Available | Click to select it. Right before or after the selected slots, it is added to them. Anywhere else, the selection starts again from it. |
| Selected | Part of the booking being made. Click to remove it. In the middle of the selection, the slots after it are removed too, so no gap is left. |
| Booked | A booking covers the slot or part of it. Part of it happens with bookings made under earlier settings, or imported. |
| Unavailable | The time does not exist on that date (a clock change). |

The start and end are filled in from the selection. They can also be chosen from the lists: the start list has every slot's start, and the end list has the ends one slot later, two slots later, and so on. Choosing another start keeps the length when that is still whole slots; otherwise the booking becomes one slot. The reschedule form works the same way.

The calendar shows one day, so **for a booking that continues past midnight, choose its end from the end list**. Times past midnight are also checked against the next day's bookings.

## Existing bookings

Changing these settings never changes existing bookings: their times, prices, payments, references and statuses stay as stored, and they still block every slot they touch. Price, notes, status and payment changes on an older booking are not held to the current slots. Only moving it (reschedule) is: two hours fit 1-hour slots, but not 1 h 30 min ones.

## Who can change it

| Role | Read | Change |
|---|---|---|
| Business Owner, Business Admin | Yes | Yes (`settings.manage`) |
| Facility Manager, Staff | Yes | No: the fields are read-only and the API answers `403 FORBIDDEN` |

The business always comes from the signed-in session. A `tenantId` or any other field in the request body is refused.

## API

| Endpoint | Access | Body / response |
|---|---|---|
| `GET /api/v1/business-settings` | any member of the active business | `{ "bookingTimeStepMinutes": 30, "bookingFirstSlotTime": "00:00" }` |
| `PATCH /api/v1/business-settings` | `settings.manage` (+ CSRF header) | either or both fields; returns the saved settings |

Other values give `400 VALIDATION_ERROR`. Each change is recorded in the audit log as `business.settings_updated`, with the old and new values. The session's `activeBusiness` reflects the new values on the next request.
