import {
  dashboardQuerySchema,
  hasPermission,
  type BookingTimeSlotPerformanceDto,
  type DashboardDto,
  type PaymentMethodDistributionDto,
} from '@bookmyboxcricket/shared';
import type { RequestHandler } from 'express';
import { getAuth } from '../../middleware/authenticate.js';
import { getTenant } from '../../middleware/tenant.js';
import { sendSuccess } from '../../utils/api-response.js';
import * as dashboardService from './dashboard.service.js';
import * as dashboardAnalytics from './dashboard.analytics.js';

export const getDashboard: RequestHandler = async (req, res) => {
  const query = dashboardQuerySchema.parse(req.query);
  const includeMoney = hasPermission(getAuth(req).user.permissions, 'payments.read');
  sendSuccess<DashboardDto>(res, await dashboardService.getDashboard(getTenant(req), query, { includeMoney }));
};

export const getPaymentMethodDistribution: RequestHandler = async (req, res) => {
  const query = dashboardQuerySchema.parse(req.query);
  sendSuccess<PaymentMethodDistributionDto>(res, await dashboardAnalytics.getPaymentMethodDistribution(getTenant(req), query));
};

export const getBookingTimeSlotPerformance: RequestHandler = async (req, res) => {
  const query = dashboardQuerySchema.parse(req.query);
  sendSuccess<BookingTimeSlotPerformanceDto>(res, await dashboardAnalytics.getBookingTimeSlotPerformance(getTenant(req), query));
};
