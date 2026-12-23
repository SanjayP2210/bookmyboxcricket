import { publicWebsiteParamsSchema, type PublicWebsiteDto } from '@bookmyboxcricket/shared';
import type { RequestHandler } from 'express';
import { sendSuccess } from '../../utils/api-response.js';
import { requestHost } from '../../utils/request-host.js';
import * as publicWebsitesService from './public-websites.service.js';

export const getPublicWebsite: RequestHandler = async (req, res) => {
  const { slug } = publicWebsiteParamsSchema.parse(req.params);
  const website = await publicWebsitesService.getPublicWebsite(slug);
  // Always revalidated: the browser (and any shared cache) must ask again before reuse, so a publish, unpublish or
  // suspension is never hidden behind a stale copy. Express adds an ETag, so an unchanged page is a cheap 304.
  res.setHeader('Cache-Control', 'public, max-age=0, must-revalidate');
  sendSuccess<PublicWebsiteDto>(res, website);
};

/** The published website of the host this request was made to (`boundarybox.bookmybox.in`). No parameters. */
export const getPublicSiteByHost: RequestHandler = async (req, res) => {
  const website = await publicWebsitesService.getPublicWebsiteByHost(requestHost(req));
  // Private: one URL serves a different website per host, so no shared cache may reuse it across hosts.
  res.setHeader('Cache-Control', 'private, max-age=0, must-revalidate');
  res.setHeader('Vary', 'Host, X-Forwarded-Host');
  sendSuccess<PublicWebsiteDto>(res, website);
};
