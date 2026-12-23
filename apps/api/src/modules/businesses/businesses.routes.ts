import { Router } from 'express';
import { requirePermission } from '../../middleware/authenticate.js';
import {
  addMember,
  createBusiness,
  getBusiness,
  listBusinesses,
  listMembers,
  transferOwnership,
  updateBusiness,
  updateBusinessStatus,
  updateMember,
  updateWebsiteAccess,
} from './businesses.controller.js';

/** Platform business management. Mounted under /platform, which already requires a signed-in user. */
export const businessesRouter: Router = Router();

const canRead = requirePermission('platform.businesses.read');
const canManage = requirePermission('platform.businesses.manage');

businessesRouter.get('/', canRead, listBusinesses);
businessesRouter.post('/', canManage, createBusiness);
businessesRouter.get('/:id', canRead, getBusiness);
businessesRouter.patch('/:id', canManage, updateBusiness);
businessesRouter.patch('/:id/status', canManage, updateBusinessStatus);
// Its own platform permission: managing a business does not include switching its Website Builder.
businessesRouter.patch('/:id/website-access', requirePermission('platform.businesses.website-access.manage'), updateWebsiteAccess);
businessesRouter.get('/:id/members', canRead, listMembers);
businessesRouter.post('/:id/members', canManage, addMember);
businessesRouter.patch('/:id/members/:membershipId', canManage, updateMember);
// Ownership transfer has its own platform permission: managing members does not include it.
businessesRouter.post('/:id/ownership-transfer', requirePermission('platform.websites.transfer'), transferOwnership);
