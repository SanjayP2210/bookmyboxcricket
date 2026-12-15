import {
  changePasswordSchema,
  forgotPasswordSchema,
  loginSchema,
  resetPasswordSchema,
  switchBusinessSchema,
  type AuthSession,
  type MessageResult,
} from '@bookmyboxcricket/shared';
import type { RequestHandler } from 'express';
import { assertCsrfToken, getAuth } from '../../middleware/authenticate.js';
import { sendSuccess } from '../../utils/api-response.js';
import { getRequestContext } from '../../utils/request-context.js';
import * as authService from './auth.service.js';
import { clearSessionCookie, readSessionToken, setSessionCookie } from './session-cookie.js';

export const login: RequestHandler = async (req, res) => {
  const input = loginSchema.parse(req.body);
  const { session, auth } = await authService.login(input, getRequestContext(req), readSessionToken(req));
  setSessionCookie(res, session);
  sendSuccess<AuthSession>(res, auth);
};

export const logout: RequestHandler = async (req, res) => {
  const token = readSessionToken(req);
  const auth = token ? await authService.authenticateSessionToken(token) : null;
  if (auth) {
    // A live session can only be ended by the app itself, never by a forged cross-site request.
    assertCsrfToken(req, auth.csrfToken);
    await authService.logout(auth, getRequestContext(req));
  }
  clearSessionCookie(res);
  sendSuccess<MessageResult>(res, { message: 'Signed out' });
};

export const me: RequestHandler = async (req, res) => {
  sendSuccess<AuthSession>(res, await authService.describeSession(getAuth(req)));
};

export const switchBusiness: RequestHandler = async (req, res) => {
  const input = switchBusinessSchema.parse(req.body);
  sendSuccess<AuthSession>(res, await authService.switchActiveBusiness(getAuth(req), input));
};

export const forgotPassword: RequestHandler = async (req, res) => {
  const input = forgotPasswordSchema.parse(req.body);
  await authService.requestPasswordReset(input, getRequestContext(req));
  sendSuccess<MessageResult>(res, {
    message:
      'If an account exists for this address, the request has been recorded for your platform administrator. Ask them for a password reset link.',
  });
};

export const resetPassword: RequestHandler = async (req, res) => {
  const input = resetPasswordSchema.parse(req.body);
  await authService.resetPassword(input, getRequestContext(req));
  clearSessionCookie(res);
  sendSuccess<MessageResult>(res, { message: 'Your password has been set. You can now sign in.' });
};

export const changePassword: RequestHandler = async (req, res) => {
  const input = changePasswordSchema.parse(req.body);
  await authService.changePassword(getAuth(req), input, getRequestContext(req));
  sendSuccess<MessageResult>(res, { message: 'Your password has been changed. Other sessions were signed out.' });
};
