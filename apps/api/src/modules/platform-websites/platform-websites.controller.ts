import {
  listPlatformWebsitesQuerySchema,
  listWebsiteAuditQuerySchema,
  restoreWebsiteSchema,
  suspendWebsiteSchema,
  updateWebsiteHostnameSchema,
  type PlatformWebsiteAuditEntryDto,
  type PlatformWebsiteDto,
} from '@bookmyboxcricket/shared';
import type { RequestHandler } from 'express';
import { getAuth } from '../../middleware/authenticate.js';
import { sendSuccess } from '../../utils/api-response.js';
import { getRequestContext } from '../../utils/request-context.js';
import { objectIdParamsSchema } from '../../utils/validation.js';
import * as platformWebsitesService from './platform-websites.service.js';
import * as websiteAuditService from './website-audit.service.js';

export const listWebsites: RequestHandler = async (req, res) => {
  const query = listPlatformWebsitesQuerySchema.parse(req.query);
  const { items, meta } = await platformWebsitesService.listWebsites(query);
  sendSuccess<PlatformWebsiteDto[]>(res, items, { meta });
};

export const listAudit: RequestHandler = async (req, res) => {
  const query = listWebsiteAuditQuerySchema.parse(req.query);
  const { items, meta } = await websiteAuditService.listWebsiteAudit(query);
  sendSuccess<PlatformWebsiteAuditEntryDto[]>(res, items, { meta });
};

export const getWebsite: RequestHandler = async (req, res) => {
  const { id } = objectIdParamsSchema.parse(req.params);
  sendSuccess<PlatformWebsiteDto>(res, await platformWebsitesService.getWebsite(id));
};

export const publishWebsite: RequestHandler = async (req, res) => {
  const { id } = objectIdParamsSchema.parse(req.params);
  sendSuccess<PlatformWebsiteDto>(
    res,
    await platformWebsitesService.publishWebsite(id, getAuth(req).user.id, getRequestContext(req)),
  );
};

export const unpublishWebsite: RequestHandler = async (req, res) => {
  const { id } = objectIdParamsSchema.parse(req.params);
  sendSuccess<PlatformWebsiteDto>(
    res,
    await platformWebsitesService.unpublishWebsite(id, getAuth(req).user.id, getRequestContext(req)),
  );
};

export const suspendWebsite: RequestHandler = async (req, res) => {
  const { id } = objectIdParamsSchema.parse(req.params);
  const input = suspendWebsiteSchema.parse(req.body);
  sendSuccess<PlatformWebsiteDto>(
    res,
    await platformWebsitesService.suspendWebsite(id, getAuth(req).user.id, input, getRequestContext(req)),
  );
};

export const restoreWebsite: RequestHandler = async (req, res) => {
  const { id } = objectIdParamsSchema.parse(req.params);
  // An empty body is a restore without a note.
  const input = restoreWebsiteSchema.parse(req.body ?? {});
  sendSuccess<PlatformWebsiteDto>(
    res,
    await platformWebsitesService.restoreWebsite(id, getAuth(req).user.id, input, getRequestContext(req)),
  );
};

export const updateHostname: RequestHandler = async (req, res) => {
  const { id } = objectIdParamsSchema.parse(req.params);
  const input = updateWebsiteHostnameSchema.parse(req.body);
  sendSuccess<PlatformWebsiteDto>(
    res,
    await platformWebsitesService.updateHostname(id, getAuth(req).user.id, input, getRequestContext(req)),
  );
};
