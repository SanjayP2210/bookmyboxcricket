import {
  createFacilitySchema,
  listFacilitiesQuerySchema,
  updateFacilitySchema,
  updateFacilityStatusSchema,
  type FacilityDto,
} from '@bookmyboxcricket/shared';
import type { RequestHandler } from 'express';
import { getAuth } from '../../middleware/authenticate.js';
import { getTenant } from '../../middleware/tenant.js';
import { sendSuccess } from '../../utils/api-response.js';
import { getRequestContext } from '../../utils/request-context.js';
import { objectIdParamsSchema } from '../../utils/validation.js';
import * as facilitiesService from './facilities.service.js';

export const listFacilities: RequestHandler = async (req, res) => {
  const query = listFacilitiesQuerySchema.parse(req.query);
  sendSuccess<FacilityDto[]>(res, await facilitiesService.listFacilities(getTenant(req), query));
};

export const getFacility: RequestHandler = async (req, res) => {
  const { id } = objectIdParamsSchema.parse(req.params);
  sendSuccess<FacilityDto>(res, await facilitiesService.getFacility(getTenant(req), id));
};

export const createFacility: RequestHandler = async (req, res) => {
  const input = createFacilitySchema.parse(req.body);
  const facility = await facilitiesService.createFacility(getTenant(req), getAuth(req).user.id, input, getRequestContext(req));
  sendSuccess<FacilityDto>(res, facility, { statusCode: 201 });
};

export const updateFacility: RequestHandler = async (req, res) => {
  const { id } = objectIdParamsSchema.parse(req.params);
  const input = updateFacilitySchema.parse(req.body);
  sendSuccess<FacilityDto>(
    res,
    await facilitiesService.updateFacility(getTenant(req), getAuth(req).user.id, id, input, getRequestContext(req)),
  );
};

export const updateFacilityStatus: RequestHandler = async (req, res) => {
  const { id } = objectIdParamsSchema.parse(req.params);
  const input = updateFacilityStatusSchema.parse(req.body);
  sendSuccess<FacilityDto>(
    res,
    await facilitiesService.setFacilityStatus(getTenant(req), getAuth(req).user.id, id, input, getRequestContext(req)),
  );
};
