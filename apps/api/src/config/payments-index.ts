import type { Collection, Document } from 'mongodb';
import { PAYMENTS_LARGEST_FIRST_INDEX } from '../modules/bookings/payments.model.js';

/** Same name Mongoose would give the index, so a later `npm run db:indexes` finds it already in place. */
export const PAYMENTS_LARGEST_FIRST_INDEX_NAME = 'tenantId_1_amountPaise_-1_receivedAt_-1__id_-1';

export type PaymentsIndexPlan =
  | { action: 'skip'; reason: string }
  | { action: 'create' }
  | { action: 'refuse'; reason: string };

interface IndexInfo {
  name?: string;
  key?: Record<string, number>;
}

function sameKey(actual: Record<string, number> | undefined, wanted: Record<string, number>): boolean {
  const a = Object.entries(actual ?? {});
  const w = Object.entries(wanted);
  return a.length === w.length && a.every(([field, dir], i) => w[i]?.[0] === field && w[i]?.[1] === dir);
}

/** Decides what to do from the existing indexes. Pure: never touches the database. */
export function planPaymentsIndex(existing: readonly IndexInfo[]): PaymentsIndexPlan {
  const sameKeyIndex = existing.find((index) => sameKey(index.key, PAYMENTS_LARGEST_FIRST_INDEX));
  if (sameKeyIndex) return { action: 'skip', reason: `already exists as "${sameKeyIndex.name ?? '?'}"` };
  const sameName = existing.find((index) => index.name === PAYMENTS_LARGEST_FIRST_INDEX_NAME);
  if (sameName) {
    return { action: 'refuse', reason: `an index named "${sameName.name}" exists with a different key; nothing was changed` };
  }
  return { action: 'create' };
}

/** Lists the collection's indexes; a collection that does not exist yet has none. */
export async function listPaymentsIndexes(collection: Collection<Document>): Promise<IndexInfo[]> {
  try {
    return await collection.listIndexes().toArray();
  } catch (error: unknown) {
    if (typeof error === 'object' && error !== null && 'code' in error && error.code === 26) return [];
    throw error;
  }
}

/** Creates only the largest-first index, and only if the plan says so. Never drops or alters another index. */
export async function applyPaymentsIndex(
  collection: Collection<Document>,
): Promise<{ plan: PaymentsIndexPlan; created: boolean }> {
  const plan = planPaymentsIndex(await listPaymentsIndexes(collection));
  if (plan.action !== 'create') return { plan, created: false };
  await collection.createIndex({ ...PAYMENTS_LARGEST_FIRST_INDEX }, { name: PAYMENTS_LARGEST_FIRST_INDEX_NAME });
  return { plan, created: true };
}
