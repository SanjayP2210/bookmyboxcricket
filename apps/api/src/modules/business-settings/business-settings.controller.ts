import { updateBusinessSettingsSchema, type BusinessSettingsDto } from '@bookmyboxcricket/shared';
import type { RequestHandler } from 'express';
import { getAuth } from '../../middleware/authenticate.js';
import { getTenant } from '../../middleware/tenant.js';
import { sendSuccess } from '../../utils/api-response.js';
import { getRequestContext } from '../../utils/request-context.js';
import * as businessSettingsService from './business-settings.service.js';

export const getBusinessSettings: RequestHandler = async (req, res) => {
  sendSuccess<BusinessSettingsDto>(res, await businessSettingsService.getBusinessSettings(getTenant(req)));
};

export const updateBusinessSettings: RequestHandler = async (req, res) => {
  const input = updateBusinessSettingsSchema.parse(req.body);
  sendSuccess<BusinessSettingsDto>(
    res,
    await businessSettingsService.updateBusinessSettings(
      getTenant(req),
      getAuth(req).user.id,
      input,
      getRequestContext(req),
    ),
  );
};
