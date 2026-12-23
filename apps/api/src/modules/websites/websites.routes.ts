import { Router } from 'express';
import { requireAuth, requirePermission } from '../../middleware/authenticate.js';
import { noStore } from '../../middleware/no-store.js';
import { requireDatabase } from '../../middleware/require-database.js';
import { requireTenant, requireWebsiteAccess } from '../../middleware/tenant.js';
import { websiteMediaRateLimit } from './website-media.rate-limit.js';
import { deleteReview, getReviewsSummary, listReviews, updateReviewStatus } from '../website-reviews/website-reviews.controller.js';
import {
  applyTemplate,
  deleteMedia,
  getWebsite,
  listMedia,
  previewWebsite,
  publishWebsite,
  checkMediaDuplicate,
  registerMedia,
  reorderMedia,
  signUpload,
  unpublishWebsite,
  updateMedia,
  updateWebsite,
} from './websites.controller.js';

/**
 * The session business's website (draft configuration and images). The business comes only from the session. Reading
 * needs `website.view`, every change `website.manage`. Business roles only: platform roles hold neither.
 */
export const websitesRouter: Router = Router();

websitesRouter.use(requireDatabase, noStore, requireAuth, requireTenant, requireWebsiteAccess);

const canView = requirePermission('website.view');
const canManage = requirePermission('website.manage');
const canPublish = requirePermission('website.publish');
const canManageReviews = requirePermission('website.reviews.manage');

websitesRouter.get('/', canView, getWebsite);
websitesRouter.put('/', canManage, updateWebsite);
// Switches the draft's template only; content is never touched and nothing is published.
websitesRouter.put('/template', canManage, applyTemplate);
websitesRouter.get('/preview', canView, previewWebsite);
websitesRouter.post('/publish', canPublish, publishWebsite);
websitesRouter.post('/unpublish', canPublish, unpublishWebsite);
// Customer review moderation: its own permission, scoped to the session's business like everything here.
websitesRouter.get('/reviews', canManageReviews, listReviews);
websitesRouter.get('/reviews/summary', canManageReviews, getReviewsSummary);
websitesRouter.patch('/reviews/:id/status', canManageReviews, updateReviewStatus);
websitesRouter.delete('/reviews/:id', canManageReviews, deleteReview);
websitesRouter.get('/media', canView, listMedia);
// The two endpoints that call Cloudinary are rate limited, after the permission check.
websitesRouter.post('/media/upload-signature', canManage, websiteMediaRateLimit('sign'), signUpload);
websitesRouter.post('/media/check-duplicate', canManage, websiteMediaRateLimit('check'), checkMediaDuplicate);
websitesRouter.post('/media', canManage, websiteMediaRateLimit('register'), registerMedia);
websitesRouter.put('/media/reorder', canManage, reorderMedia);
websitesRouter.patch('/media/:id', canManage, updateMedia);
websitesRouter.delete('/media/:id', canManage, deleteMedia);
