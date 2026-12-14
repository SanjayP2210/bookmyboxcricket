import { emailSchema, newPasswordSchema, type UserDto } from '@bookmyboxcricket/shared';
import { z } from 'zod';
import { ensureIndexes } from '../../config/indexes.js';
import { hashPassword } from '../../utils/password.js';
import { recordAudit } from '../audit-logs/audit-logs.service.js';
import { getUser } from './users.service.js';
import { User } from './users.model.js';

export const bootstrapSuperAdminSchema = z.object({
  fullName: z.string().trim().min(2, 'Enter the full name').max(100),
  email: emailSchema,
  password: newPasswordSchema,
});

export type BootstrapSuperAdminInput = z.infer<typeof bootstrapSuperAdminSchema>;

/** A refusal the bootstrap command reports as-is (no stack trace). */
export class BootstrapRefusedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'BootstrapRefusedError';
  }
}

const ALREADY_BOOTSTRAPPED =
  'A Platform Super Admin already exists. Sign in with that account and create other users from the dashboard.';

function isDuplicateKeyError(error: unknown): boolean {
  return error instanceof Error && 'code' in error && error.code === 11000;
}

/**
 * Creates the first Platform Super Admin. Runs only from the CLI, never over HTTP. Refuses when any Super Admin
 * exists; the partial unique index on `isBootstrapAdmin` also stops two concurrent runs from both succeeding.
 */
export async function bootstrapSuperAdmin(rawInput: BootstrapSuperAdminInput): Promise<UserDto> {
  const input = bootstrapSuperAdminSchema.parse(rawInput);
  await ensureIndexes();

  if (await User.exists({ platformRole: 'PLATFORM_SUPER_ADMIN' })) {
    throw new BootstrapRefusedError(ALREADY_BOOTSTRAPPED);
  }
  if (await User.exists({ email: input.email })) {
    throw new BootstrapRefusedError(`A user with the email ${input.email} already exists.`);
  }

  const passwordHash = await hashPassword(input.password);
  let userId: string;
  try {
    const user = await User.create({
      fullName: input.fullName,
      email: input.email,
      platformRole: 'PLATFORM_SUPER_ADMIN',
      status: 'active',
      passwordHash,
      passwordSetAt: new Date(),
      isBootstrapAdmin: true,
    });
    userId = user.id;
  } catch (error) {
    if (isDuplicateKeyError(error)) throw new BootstrapRefusedError(ALREADY_BOOTSTRAPPED);
    throw error;
  }

  await recordAudit({
    action: 'platform.super_admin_bootstrapped',
    actorId: null,
    targetUserId: userId,
    details: { via: 'cli' },
  });
  return getUser(userId);
}
