import mongoose, { Schema, type ClientSession, type Types } from 'mongoose';

/** Per-business sequences, e.g. booking reference numbers. */
interface CounterRecord {
  tenantId: Types.ObjectId;
  key: string;
  seq: number;
}

const counterSchema = new Schema<CounterRecord>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: 'Business', required: true },
    key: { type: String, required: true },
    seq: { type: Number, required: true, default: 0 },
  },
  { collection: 'counters' },
);

counterSchema.index({ tenantId: 1, key: 1 }, { unique: true });

export const Counter = mongoose.model<CounterRecord>('Counter', counterSchema);

/**
 * The next number in a business's sequence. Inside a transaction, an aborted transaction gives its number back,
 * so references have no gaps.
 */
export async function nextSequence(tenantId: Types.ObjectId, key: string, session: ClientSession): Promise<number> {
  const counter = await Counter.findOneAndUpdate(
    { tenantId, key },
    { $inc: { seq: 1 } },
    { upsert: true, returnDocument: 'after', session, setDefaultsOnInsert: true },
  ).lean();
  if (!counter) throw new Error(`Counter ${key} could not be incremented`);
  return counter.seq;
}
