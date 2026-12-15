import { dashboardQuerySchema, hasPermission, type DashboardDto } from '@bookmyboxcricket/shared';
import type { RequestHandler } from 'express';
import { getAuth } from '../../middleware/authenticate.js';
import { getTenant } from '../../middleware/tenant.js';
import { sendSuccess } from '../../utils/api-response.js';
import * as dashboardService from './dashboard.service.js';

export const getDashboard: RequestHandler = async (req, res) => {
  const query = dashboardQuerySchema.parse(req.query);
  const includeMoney = hasPermission(getAuth(req).user.permissions, 'payments.read');
  sendSuccess<DashboardDto>(res, await dashboardService.getDashboard(getTenant(req), query, { includeMoney }));
};
