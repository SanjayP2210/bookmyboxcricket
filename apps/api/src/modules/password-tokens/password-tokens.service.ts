import type { PasswordLink, PasswordLinkPurpose } from '@bookmyboxcricket/shared';
import type { Types } from 'mongoose';
import { generateToken, hashToken } from '../../utils/tokens.js';
import { AUTH_CONFIG } from '../auth/auth.config.js';
import { PasswordToken } from './password-tokens.model.js';

/** Issues a new one-time link for a user, invalidating any earlier unused link. */
export async function issuePasswordToken(
  userId: Types.ObjectId,
  purpose: PasswordLinkPurpose,
  createdBy: Types.ObjectId | null,
): Promise<PasswordLink> {
  await PasswordToken.deleteMany({ userId });
  const token = generateToken();
  const expiresAt = new Date(Date.now() + AUTH_CONFIG.passwordLinkTtlMs);
  await PasswordToken.create({ userId, tokenHash: hashToken(token), purpose, expiresAt, createdBy });
  return { purpose, token, expiresAt: expiresAt.toISOString() };
}

/** Atomically uses up a token: it can succeed only once. Returns null when unknown, used or expired. */
export function consumePasswordToken(token: string) {
  return PasswordToken.findOneAndDelete({ tokenHash: hashToken(token), expiresAt: { $gt: new Date() } });
}

export async function revokePasswordTokens(userId: Types.ObjectId | string): Promise<void> {
  await PasswordToken.deleteMany({ userId });
}
