import {
  addMemberSchema,
  createBusinessSchema,
  listBusinessesQuerySchema,
  updateBusinessSchema,
  updateBusinessStatusSchema,
  updateWebsiteAccessSchema,
  updateMemberSchema,
  transferOwnershipSchema,
  type AddMemberResult,
  type BusinessDto,
  type MembershipDto,
  type OwnershipTransferResult,
} from '@bookmyboxcricket/shared';
import type { RequestHandler } from 'express';
import { getAuth } from '../../middleware/authenticate.js';
import { sendSuccess } from '../../utils/api-response.js';
import { getRequestContext } from '../../utils/request-context.js';
import { objectIdParamsSchema, objectIdSchema } from '../../utils/validation.js';
import * as businessesService from './businesses.service.js';
import * as ownershipTransferService from './ownership-transfer.service.js';

const memberParamsSchema = objectIdParamsSchema.extend({ membershipId: objectIdSchema });

export const listBusinesses: RequestHandler = async (req, res) => {
  const query = listBusinessesQuerySchema.parse(req.query);
  const { items, meta } = await businessesService.listBusinesses(query);
  sendSuccess<BusinessDto[]>(res, items, { meta });
};

export const getBusiness: RequestHandler = async (req, res) => {
  const { id } = objectIdParamsSchema.parse(req.params);
  sendSuccess<BusinessDto>(res, await businessesService.getBusiness(id));
};

export const createBusiness: RequestHandler = async (req, res) => {
  const input = createBusinessSchema.parse(req.body);
  const business = await businessesService.createBusiness(getAuth(req).user, input, getRequestContext(req));
  sendSuccess<BusinessDto>(res, business, { statusCode: 201 });
};

export const updateBusiness: RequestHandler = async (req, res) => {
  const { id } = objectIdParamsSchema.parse(req.params);
  const input = updateBusinessSchema.parse(req.body);
  sendSuccess<BusinessDto>(
    res,
    await businessesService.updateBusiness(getAuth(req).user, id, input, getRequestContext(req)),
  );
};

export const updateBusinessStatus: RequestHandler = async (req, res) => {
  const { id } = objectIdParamsSchema.parse(req.params);
  const input = updateBusinessStatusSchema.parse(req.body);
  sendSuccess<BusinessDto>(
    res,
    await businessesService.setBusinessStatus(getAuth(req).user, id, input, getRequestContext(req)),
  );
};

export const updateWebsiteAccess: RequestHandler = async (req, res) => {
  const { id } = objectIdParamsSchema.parse(req.params);
  const input = updateWebsiteAccessSchema.parse(req.body);
  sendSuccess<BusinessDto>(
    res,
    await businessesService.setWebsiteAccess(getAuth(req).user, id, input, getRequestContext(req)),
  );
};

export const listMembers: RequestHandler = async (req, res) => {
  const { id } = objectIdParamsSchema.parse(req.params);
  sendSuccess<MembershipDto[]>(res, await businessesService.listMembers(id));
};

export const addMember: RequestHandler = async (req, res) => {
  const { id } = objectIdParamsSchema.parse(req.params);
  const input = addMemberSchema.parse(req.body);
  const result = await businessesService.addMember(getAuth(req).user, id, input, getRequestContext(req));
  sendSuccess<AddMemberResult>(res, result, { statusCode: 201 });
};

export const updateMember: RequestHandler = async (req, res) => {
  const { id, membershipId } = memberParamsSchema.parse(req.params);
  const input = updateMemberSchema.parse(req.body);
  sendSuccess<MembershipDto>(
    res,
    await businessesService.updateMember(getAuth(req).user, id, membershipId, input, getRequestContext(req)),
  );
};

export const transferOwnership: RequestHandler = async (req, res) => {
  const { id } = objectIdParamsSchema.parse(req.params);
  const input = transferOwnershipSchema.parse(req.body);
  sendSuccess<OwnershipTransferResult>(
    res,
    await ownershipTransferService.transferOwnership(getAuth(req).user, id, input, getRequestContext(req)),
  );
};
