import { emailSchema, newPasswordSchema, type UserDto } from '@bookmyboxcricket/shared';
import { z } from 'zod';
import { resolveConnectionTarget, type ConnectionTarget } from '../../config/connection-target.js';
import { indexLabel, planIndexes } from '../../config/index-plan.js';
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

/**
 * The host and the database a bootstrap run will use, from MONGODB_URI. Refuses (without echoing any part of the string)
 * when there is no address, it cannot be read, or it names no database: bootstrap must never fall back to the driver's
 * default database (`test`) or guess.
 */
export function resolveBootstrapTarget(uri: string | undefined): Extract<ConnectionTarget, { ok: true }> {
  if (!uri) throw new BootstrapRefusedError('MONGODB_URI is not set. Point it at the database to set up.');
  const target = resolveConnectionTarget(uri);
  if (!target.ok) throw new BootstrapRefusedError(`Refused: ${target.reason}. Nothing was changed.`);
  return target;
}

const ALREADY_BOOTSTRAPPED =
  'A Platform Super Admin already exists. Sign in with that account and create other users from the dashboard.';

function isDuplicateKeyError(error: unknown): boolean {
  return error instanceof Error && 'code' in error && error.code === 11000;
}

/**
 * Bootstrap relies on two unique indexes of the `users` collection: the one on `email`, and the partial one on
 * `isBootstrapAdmin` that stops two concurrent runs both succeeding. It **checks** that they are in place, read-only,
 * and refuses if not. It never creates an index: a bootstrap run against a remote database must not build indexes as a
 * side effect (that is `npm run db:indexes`, which names its target, checks for conflicts and needs `--confirm`).
 */
async function assertRequiredIndexes(): Promise<void> {
  // On a local database Mongoose builds indexes in the background right after connecting; wait for that to finish so a brand
  // new local database is not refused for indexes that are a moment away. On a remote one it builds nothing (autoIndex is off).
  await User.init();
  const planned = await planIndexes([User]);
  const problems = planned.filter((entry) => entry.spec.unique && entry.status !== 'present');
  if (problems.length > 0) {
    throw new BootstrapRefusedError(
      `The users collection does not have the unique indexes that keep emails unique and stop two Super Admins being created at once (${problems.map(indexLabel).join(', ')}). Bootstrap never creates indexes, and nothing was changed. Create them first, from a trusted machine: npm run db:indexes -w @bookmyboxcricket/api -- --confirm --expect <host/database>`,
    );
  }
}

/**
 * Creates the first Platform Super Admin. Runs only from the CLI, never over HTTP. Refuses when any Super Admin
 * exists; the partial unique index on `isBootstrapAdmin` also stops two concurrent runs from both succeeding. Needs the
 * `users` indexes to exist already, and never creates any.
 */
export async function bootstrapSuperAdmin(rawInput: BootstrapSuperAdminInput): Promise<UserDto> {
  const input = bootstrapSuperAdminSchema.parse(rawInput);
  await assertRequiredIndexes();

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
