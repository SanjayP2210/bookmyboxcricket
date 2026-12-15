import mongoose, { type ClientSession } from 'mongoose';

/**
 * Runs `work` in a MongoDB transaction (snapshot isolation) and returns its result. When two transactions write the
 * same document, MongoDB aborts the later one with a transient write conflict and the driver runs `work` again from
 * the start, against fresh data. So a rule checked by reading inside `work` still holds when its writes commit.
 * Errors thrown by `work` (e.g. AppError) abort the transaction and are rethrown unchanged.
 *
 * Needs a replica set (Atlas, or the tests' in-memory replica set); a standalone MongoDB cannot run transactions.
 */
export async function runInTransaction<T>(work: (session: ClientSession) => Promise<T>): Promise<T> {
  let result: { value: T } | undefined;
  await mongoose.connection.transaction(async (session) => {
    result = { value: await work(session) };
  });
  if (!result) throw new Error('The transaction completed without a result');
  return result.value;
}
