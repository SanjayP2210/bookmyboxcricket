import { listPaymentsQuerySchema, type PaymentListItemDto } from '@bookmyboxcricket/shared';
import type { RequestHandler } from 'express';
import { getTenant } from '../../middleware/tenant.js';
import { sendSuccess } from '../../utils/api-response.js';
import { listPayments as listPaymentRecords } from '../bookings/payments.service.js';

export const listPayments: RequestHandler = async (req, res) => {
  const query = listPaymentsQuerySchema.parse(req.query);
  const { items, meta } = await listPaymentRecords(getTenant(req), query);
  sendSuccess<PaymentListItemDto[]>(res, items, { meta });
};
