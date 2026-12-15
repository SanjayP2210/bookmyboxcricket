import {
  bookingScheduleQuerySchema,
  cancelBookingSchema,
  changeBookingStatusSchema,
  createBookingSchema,
  listBookingsQuerySchema,
  recordPaymentSchema,
  recordRefundSchema,
  rescheduleBookingSchema,
  updateBookingSchema,
  voidPaymentSchema,
  type BookingDetailDto,
  type BookingDto,
} from '@bookmyboxcricket/shared';
import type { RequestHandler } from 'express';
import { getAuth } from '../../middleware/authenticate.js';
import { getTenant } from '../../middleware/tenant.js';
import { sendSuccess } from '../../utils/api-response.js';
import { getRequestContext } from '../../utils/request-context.js';
import { objectIdParamsSchema, objectIdSchema } from '../../utils/validation.js';
import * as bookingsService from './bookings.service.js';
import * as paymentsService from './payments.service.js';

const paymentParamsSchema = objectIdParamsSchema.extend({ paymentId: objectIdSchema });

export const listBookings: RequestHandler = async (req, res) => {
  const query = listBookingsQuerySchema.parse(req.query);
  const { items, meta } = await bookingsService.listBookings(getTenant(req), query);
  sendSuccess<BookingDto[]>(res, items, { meta });
};

export const getSchedule: RequestHandler = async (req, res) => {
  const { date } = bookingScheduleQuerySchema.parse(req.query);
  sendSuccess<BookingDto[]>(res, await bookingsService.getSchedule(getTenant(req), date));
};

export const getBooking: RequestHandler = async (req, res) => {
  const { id } = objectIdParamsSchema.parse(req.params);
  sendSuccess<BookingDetailDto>(res, await bookingsService.getBooking(getTenant(req), id));
};

export const createBooking: RequestHandler = async (req, res) => {
  const input = createBookingSchema.parse(req.body);
  const booking = await bookingsService.createBooking(getTenant(req), getAuth(req).user, input, getRequestContext(req));
  sendSuccess<BookingDetailDto>(res, booking, { statusCode: 201 });
};

export const updateBooking: RequestHandler = async (req, res) => {
  const { id } = objectIdParamsSchema.parse(req.params);
  const input = updateBookingSchema.parse(req.body);
  sendSuccess<BookingDetailDto>(
    res,
    await bookingsService.updateBooking(getTenant(req), getAuth(req).user.id, id, input, getRequestContext(req)),
  );
};

export const rescheduleBooking: RequestHandler = async (req, res) => {
  const { id } = objectIdParamsSchema.parse(req.params);
  const input = rescheduleBookingSchema.parse(req.body);
  sendSuccess<BookingDetailDto>(
    res,
    await bookingsService.rescheduleBooking(getTenant(req), getAuth(req).user.id, id, input, getRequestContext(req)),
  );
};

export const changeBookingStatus: RequestHandler = async (req, res) => {
  const { id } = objectIdParamsSchema.parse(req.params);
  const input = changeBookingStatusSchema.parse(req.body);
  sendSuccess<BookingDetailDto>(
    res,
    await bookingsService.changeBookingStatus(getTenant(req), getAuth(req).user.id, id, input, getRequestContext(req)),
  );
};

export const cancelBooking: RequestHandler = async (req, res) => {
  const { id } = objectIdParamsSchema.parse(req.params);
  const input = cancelBookingSchema.parse(req.body);
  sendSuccess<BookingDetailDto>(
    res,
    await bookingsService.cancelBooking(getTenant(req), getAuth(req).user.id, id, input, getRequestContext(req)),
  );
};

export const recordPayment: RequestHandler = async (req, res) => {
  const { id } = objectIdParamsSchema.parse(req.params);
  const input = recordPaymentSchema.parse(req.body);
  const booking = await paymentsService.recordPayment(getTenant(req), getAuth(req).user.id, id, input, getRequestContext(req));
  sendSuccess<BookingDetailDto>(res, booking, { statusCode: 201 });
};

export const recordRefund: RequestHandler = async (req, res) => {
  const { id } = objectIdParamsSchema.parse(req.params);
  const input = recordRefundSchema.parse(req.body);
  const booking = await paymentsService.recordRefund(getTenant(req), getAuth(req).user.id, id, input, getRequestContext(req));
  sendSuccess<BookingDetailDto>(res, booking, { statusCode: 201 });
};

export const voidPayment: RequestHandler = async (req, res) => {
  const { id, paymentId } = paymentParamsSchema.parse(req.params);
  const input = voidPaymentSchema.parse(req.body);
  sendSuccess<BookingDetailDto>(
    res,
    await paymentsService.voidPayment(getTenant(req), getAuth(req).user.id, id, paymentId, input, getRequestContext(req)),
  );
};
