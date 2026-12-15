import { Router } from 'express';
import { requireAuth } from '../../middleware/authenticate.js';
import { noStore } from '../../middleware/no-store.js';
import { requireDatabase } from '../../middleware/require-database.js';
import { changePassword, forgotPassword, login, logout, me, resetPassword, switchBusiness } from './auth.controller.js';

export const authRouter: Router = Router();

authRouter.use(requireDatabase, noStore);

authRouter.post('/login', login);
authRouter.post('/logout', logout);
authRouter.get('/me', requireAuth, me);
// Selects among the user's own active memberships; the server checks access before changing the session.
authRouter.post('/active-business', requireAuth, switchBusiness);
authRouter.post('/forgot-password', forgotPassword);
authRouter.post('/reset-password', resetPassword);
authRouter.post('/change-password', requireAuth, changePassword);
