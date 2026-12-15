import { Router } from 'express';
import { requireAuth, requirePermission } from '../../middleware/authenticate.js';
import { noStore } from '../../middleware/no-store.js';
import { requireDatabase } from '../../middleware/require-database.js';
import { requireTenant } from '../../middleware/tenant.js';
import {
  cancelBooking,
  changeBookingStatus,
  createBooking,
  getBooking,
  getSchedule,
  listBookings,
  recordPayment,
  recordRefund,
  rescheduleBooking,
  updateBooking,
  voidPayment,
} from './bookings.controller.js';

/**
 * Bookings and their payment records, in the session's active business. Tenant context comes only from the session.
 * Staff may view and create bookings and record payments (an advance with a new booking also needs payments.record);
 * price and notes changes, rescheduling and status changes need bookings.update, cancelling bookings.cancel, and
 * refunds and voids payments.refund.
 */
export const bookingsRouter: Router = Router();

bookingsRouter.use(requireDatabase, noStore, requireAuth, requireTenant);

const canRead = requirePermission('bookings.read');

bookingsRouter.get('/', canRead, listBookings);
bookingsRouter.get('/schedule', canRead, getSchedule);
bookingsRouter.post('/', requirePermission('bookings.create'), createBooking);
bookingsRouter.get('/:id', canRead, getBooking);
bookingsRouter.patch('/:id', requirePermission('bookings.update'), updateBooking);
bookingsRouter.post('/:id/reschedule', requirePermission('bookings.update'), rescheduleBooking);
bookingsRouter.post('/:id/status', requirePermission('bookings.update'), changeBookingStatus);
bookingsRouter.post('/:id/cancel', requirePermission('bookings.cancel'), cancelBooking);
bookingsRouter.post('/:id/payments', requirePermission('payments.record'), recordPayment);
bookingsRouter.post('/:id/refunds', requirePermission('payments.refund'), recordRefund);
bookingsRouter.post('/:id/payments/:paymentId/void', requirePermission('payments.refund'), voidPayment);
