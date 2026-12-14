import { Router } from 'express';
import { requirePermission } from '../../middleware/authenticate.js';
import {
  createUser,
  getUser,
  issuePasswordLink,
  listUsers,
  updateUser,
  updateUserStatus,
} from './users.controller.js';

/** Platform user management. Mounted under /platform, which already requires a signed-in user. */
export const usersRouter: Router = Router();

const canRead = requirePermission('platform.users.read');
const canManage = requirePermission('platform.users.manage');

usersRouter.get('/', canRead, listUsers);
usersRouter.post('/', canManage, createUser);
usersRouter.get('/:id', canRead, getUser);
usersRouter.patch('/:id', canManage, updateUser);
usersRouter.patch('/:id/status', canManage, updateUserStatus);
usersRouter.post('/:id/password-link', canManage, issuePasswordLink);
