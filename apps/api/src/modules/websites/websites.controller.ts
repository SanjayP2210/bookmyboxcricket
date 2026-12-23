import {
  applyWebsiteTemplateSchema,
  checkWebsiteMediaDuplicateSchema,
  registerWebsiteMediaSchema,
  reorderWebsiteMediaSchema,
  signWebsiteUploadSchema,
  updateWebsiteMediaSchema,
  updateWebsiteSchema,
  type BusinessWebsiteDto,
  type PublicWebsiteDto,
  type WebsiteMediaDto,
  type WebsiteMediaDuplicateDto,
  type WebsiteUploadSignatureDto,
} from '@bookmyboxcricket/shared';
import type { RequestHandler } from 'express';
import { getAuth } from '../../middleware/authenticate.js';
import { getTenant } from '../../middleware/tenant.js';
import { sendSuccess } from '../../utils/api-response.js';
import { getRequestContext } from '../../utils/request-context.js';
import { objectIdParamsSchema } from '../../utils/validation.js';
import * as mediaService from './website-media.service.js';
import * as publishingService from './website-publishing.service.js';
import * as websitesService from './websites.service.js';

export const getWebsite: RequestHandler = async (req, res) => {
  sendSuccess<BusinessWebsiteDto>(
    res,
    await websitesService.getWebsite(getTenant(req), getAuth(req).user.id, getRequestContext(req)),
  );
};

export const updateWebsite: RequestHandler = async (req, res) => {
  const input = updateWebsiteSchema.parse(req.body);
  sendSuccess<BusinessWebsiteDto>(
    res,
    await websitesService.updateWebsite(getTenant(req), getAuth(req).user.id, input, getRequestContext(req)),
  );
};

export const applyTemplate: RequestHandler = async (req, res) => {
  const input = applyWebsiteTemplateSchema.parse(req.body);
  sendSuccess<BusinessWebsiteDto>(
    res,
    await websitesService.applyTemplate(getTenant(req), getAuth(req).user.id, input, getRequestContext(req)),
  );
};

export const previewWebsite: RequestHandler = async (req, res) => {
  sendSuccess<PublicWebsiteDto>(
    res,
    await publishingService.previewWebsite(getTenant(req), getAuth(req).user.id, getRequestContext(req)),
  );
};

export const publishWebsite: RequestHandler = async (req, res) => {
  sendSuccess<BusinessWebsiteDto>(
    res,
    await publishingService.publishWebsite(getTenant(req), getAuth(req).user.id, getRequestContext(req)),
  );
};

export const unpublishWebsite: RequestHandler = async (req, res) => {
  sendSuccess<BusinessWebsiteDto>(
    res,
    await publishingService.unpublishWebsite(getTenant(req), getAuth(req).user.id, getRequestContext(req)),
  );
};

export const listMedia: RequestHandler = async (req, res) => {
  sendSuccess<WebsiteMediaDto[]>(
    res,
    await mediaService.listMedia(getTenant(req), getAuth(req).user.id, getRequestContext(req)),
  );
};

export const signUpload: RequestHandler = async (req, res) => {
  const input = signWebsiteUploadSchema.parse(req.body);
  sendSuccess<WebsiteUploadSignatureDto>(
    res,
    await mediaService.signUpload(getTenant(req), getAuth(req).user.id, input, getRequestContext(req)),
  );
};

export const checkMediaDuplicate: RequestHandler = async (req, res) => {
  const input = checkWebsiteMediaDuplicateSchema.parse(req.body);
  sendSuccess<WebsiteMediaDuplicateDto>(
    res,
    await mediaService.checkDuplicate(getTenant(req), getAuth(req).user.id, input, getRequestContext(req)),
  );
};

export const registerMedia: RequestHandler = async (req, res) => {
  const input = registerWebsiteMediaSchema.parse(req.body);
  res.status(201);
  sendSuccess<WebsiteMediaDto>(
    res,
    await mediaService.registerMedia(getTenant(req), getAuth(req).user.id, input, getRequestContext(req)),
  );
};

export const reorderMedia: RequestHandler = async (req, res) => {
  const input = reorderWebsiteMediaSchema.parse(req.body);
  sendSuccess<WebsiteMediaDto[]>(
    res,
    await mediaService.reorderMedia(getTenant(req), getAuth(req).user.id, input, getRequestContext(req)),
  );
};

export const updateMedia: RequestHandler = async (req, res) => {
  const { id } = objectIdParamsSchema.parse(req.params);
  const input = updateWebsiteMediaSchema.parse(req.body);
  sendSuccess<WebsiteMediaDto>(
    res,
    await mediaService.updateMedia(getTenant(req), getAuth(req).user.id, id, input, getRequestContext(req)),
  );
};

export const deleteMedia: RequestHandler = async (req, res) => {
  const { id } = objectIdParamsSchema.parse(req.params);
  const { retained } = await mediaService.deleteMedia(getTenant(req), getAuth(req).user.id, id, getRequestContext(req));
  sendSuccess<{ deleted: true; retained: boolean }>(res, { deleted: true, retained });
};
