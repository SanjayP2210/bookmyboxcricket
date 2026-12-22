import { Router } from 'express';
import { requirePermission } from '../../middleware/authenticate.js';
import {
  getWebsite,
  listAudit,
  listWebsites,
  publishWebsite,
  restoreWebsite,
  suspendWebsite,
  unpublishWebsite,
  updateHostname,
} from './platform-websites.controller.js';

/**
 * Platform management of every business's website. Mounted under /platform, which already requires a signed-in user.
 * Platform permissions only: business roles hold none of them, and these routes give no access to business data.
 */
export const platformWebsitesRouter: Router = Router();

const canView = requirePermission('platform.websites.view');
const canManage = requirePermission('platform.websites.manage');
const canPublish = requirePermission('platform.websites.publish');
const canSuspend = requirePermission('platform.websites.suspend');

platformWebsitesRouter.get('/', canView, listWebsites);
// Before '/:id', so "audit" is never read as a website id.
platformWebsitesRouter.get('/audit', canView, listAudit);
platformWebsitesRouter.get('/:id', canView, getWebsite);
platformWebsitesRouter.post('/:id/publish', canPublish, publishWebsite);
platformWebsitesRouter.post('/:id/unpublish', canPublish, unpublishWebsite);
platformWebsitesRouter.post('/:id/suspend', canSuspend, suspendWebsite);
platformWebsitesRouter.post('/:id/restore', canSuspend, restoreWebsite);
platformWebsitesRouter.put('/:id/hostname', canManage, updateHostname);
