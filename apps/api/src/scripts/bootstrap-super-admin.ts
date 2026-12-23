/**
 * One-time setup: creates the first Platform Super Admin.
 *
 *   npm run bootstrap:super-admin
 *
 * Connects to MONGODB_URI. Reads BOOTSTRAP_ADMIN_NAME, BOOTSTRAP_ADMIN_EMAIL and BOOTSTRAP_ADMIN_PASSWORD from the
 * environment, and prompts for any that are missing (the password without echo). Refuses if a Super Admin exists.
 */
import { createInterface } from 'node:readline/promises';
import { Writable } from 'node:stream';
import { ZodError } from 'zod';
import mongoose from 'mongoose';
import { assertConnectedDatabase } from '../config/connection-target.js';
import { connectDatabase, disconnectDatabase } from '../config/database.js';
import { env } from '../config/env.js';
import { BootstrapRefusedError, bootstrapSuperAdmin, resolveBootstrapTarget } from '../modules/users/bootstrap.service.js';

const interactive = Boolean(process.stdin.isTTY && process.stdout.isTTY);

async function prompt(question: string, hidden = false): Promise<string> {
  let muted = false;
  // Echo is suppressed by swallowing what readline writes back while the user types a hidden answer.
  const output = new Writable({
    write(chunk: Buffer | string, _encoding, callback) {
      if (!muted) process.stdout.write(chunk);
      callback();
    },
  });
  const rl = createInterface({ input: process.stdin, output, terminal: true });
  try {
    const answer = rl.question(question);
    muted = hidden;
    const value = await answer;
    if (hidden) process.stdout.write('\n');
    return value;
  } finally {
    rl.close();
  }
}

async function valueFor(name: string, question: string, hidden = false): Promise<string> {
  const fromEnv = process.env[name];
  if (fromEnv) return fromEnv;
  if (!interactive) {
    throw new BootstrapRefusedError(
      `${name} is not set and this terminal cannot prompt. Set it, or run the command in an interactive terminal.`,
    );
  }
  return prompt(question, hidden);
}

async function readPassword(): Promise<string> {
  if (process.env.BOOTSTRAP_ADMIN_PASSWORD) {
    console.warn('[bootstrap] Using BOOTSTRAP_ADMIN_PASSWORD. Remove it from your environment afterwards.');
    return process.env.BOOTSTRAP_ADMIN_PASSWORD;
  }
  const password = await valueFor('BOOTSTRAP_ADMIN_PASSWORD', 'Password (min 12 characters): ', true);
  const confirmation = await prompt('Confirm password: ', true);
  if (password !== confirmation) throw new BootstrapRefusedError('The passwords do not match.');
  return password;
}

async function main(): Promise<void> {
  // The database that will really be used (never defaulted) and the host: no credentials are ever printed.
  const target = resolveBootstrapTarget(env.MONGODB_URI);
  const uri = env.MONGODB_URI ?? '';

  console.info(`[bootstrap] Target database: ${target.display}`);
  if (interactive) {
    const answer = await prompt('Create the first Platform Super Admin in this database? (y/N) ');
    if (answer.trim().toLowerCase() !== 'y') throw new BootstrapRefusedError('Cancelled.');
  }

  const fullName = await valueFor('BOOTSTRAP_ADMIN_NAME', 'Full name: ');
  const email = await valueFor('BOOTSTRAP_ADMIN_EMAIL', 'Email: ');
  const password = await readPassword();

  // Connect to exactly the database that was printed, and check which one the driver opened.
  await connectDatabase(uri, { dbName: target.database });
  assertConnectedDatabase(mongoose.connection.name, target.database);
  const user = await bootstrapSuperAdmin({ fullName, email, password });
  console.info(`[bootstrap] Platform Super Admin created: ${user.fullName} <${user.email}>. Sign in at /login.`);
}

main()
  .then(() => {
    process.exitCode = 0;
  })
  .catch((error: unknown) => {
    if (error instanceof BootstrapRefusedError) {
      console.error(`[bootstrap] ${error.message}`);
    } else if (error instanceof ZodError) {
      console.error(`[bootstrap] Invalid input:\n${error.issues.map((issue) => `  - ${issue.path.join('.')}: ${issue.message}`).join('\n')}`);
    } else {
      console.error('[bootstrap] Failed', error);
    }
    process.exitCode = 1;
  })
  .finally(() => {
    disconnectDatabase().catch(() => undefined);
  });
