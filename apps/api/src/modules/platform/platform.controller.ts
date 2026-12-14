import type { PlatformDashboard } from '@bookmyboxcricket/shared';
import type { RequestHandler } from 'express';
import { sendSuccess } from '../../utils/api-response.js';
import { getPlatformDashboard } from './platform.service.js';

export const getDashboard: RequestHandler = async (_req, res) => {
  sendSuccess<PlatformDashboard>(res, await getPlatformDashboard());
};
