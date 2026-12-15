import {
  normalizeMobileNumber,
  type CreateCustomerInput,
  type CustomerDto,
  type ListCustomersQuery,
  type PaginationMeta,
  type UpdateCustomerInput,
  type UpdateCustomerStatusInput,
} from '@bookmyboxcricket/shared';
import { Types, type ClientSession, type HydratedDocument, type PopulateOptions, type QueryFilter } from 'mongoose';
import { AppError } from '../../utils/app-error.js';
import type { RequestContext } from '../../utils/request-context.js';
import { runInTransaction } from '../../utils/transaction.js';
import { recordAudit } from '../audit-logs/audit-logs.service.js';
import type { TenantContext } from '../auth/auth.types.js';
import { toUserRef, USER_REF_FIELDS, type PopulatedUserRef } from '../users/users.mapper.js';
import { Customer, type CustomerRecord } from './customers.model.js';

/**
 * Customers of the caller's business. Every query filters on the session's tenantId, including loads by id: another
 * business's customer is "not found", never visible. Customers are archived, never deleted.
 */

const CUSTOMER_POPULATE: PopulateOptions[] = [
  { path: 'createdBy', select: USER_REF_FIELDS },
  { path: 'updatedBy', select: USER_REF_FIELDS },
  { path: 'archivedBy', select: USER_REF_FIELDS },
];

type CustomerLean = Omit<CustomerRecord, 'createdBy' | 'updatedBy' | 'archivedBy'> & {
  _id: Types.ObjectId;
  createdBy: PopulatedUserRef;
  updatedBy: PopulatedUserRef;
  archivedBy: PopulatedUserRef;
};

function toCustomerDto(customer: CustomerLean): CustomerDto {
  return {
    id: customer._id.toString(),
    name: customer.name,
    mobile: customer.mobile ?? null,
    email: customer.email ?? null,
    notes: customer.notes ?? null,
    status: customer.status,
    createdAt: customer.createdAt.toISOString(),
    updatedAt: customer.updatedAt.toISOString(),
    createdBy: toUserRef(customer.createdBy),
    updatedBy: toUserRef(customer.updatedBy),
    archivedAt: customer.archivedAt ? customer.archivedAt.toISOString() : null,
    archivedBy: toUserRef(customer.archivedBy),
  };
}

/** The lower-cased name customers are searched and sorted by. */
export const nameKeyOf = (name: string): string => name.toLowerCase();

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// ── Mobile numbers ─────────────────────────────────────────────

function mobileTakenError(heldByArchived: boolean): AppError {
  const message = heldByArchived
    ? 'An archived customer has this mobile number. Reactivate that customer instead of adding a new one.'
    : 'Another customer already has this mobile number.';
  return new AppError(409, 'CONFLICT', message, [{ path: 'mobile', message }]);
}

/** Refuses a number another customer of the business holds, whether that customer is active or archived. */
async function assertMobileAvailable(tenantId: Types.ObjectId, mobile: string | null, exceptId?: Types.ObjectId) {
  if (mobile === null) return;
  const holder = await Customer.findOne({ tenantId, mobile, ...(exceptId ? { _id: { $ne: exceptId } } : {}) })
    .select('status')
    .lean();
  if (holder) throw mobileTakenError(holder.status === 'archived');
}

function isDuplicateKeyError(error: unknown): boolean {
  return error instanceof Error && 'code' in error && error.code === 11000;
}

/**
 * Runs a write; if the unique index reports the mobile number taken (a request that raced past the check above),
 * answers with the same clear error rather than a generic conflict.
 */
async function withMobileConflictCheck<T>(tenantId: Types.ObjectId, mobile: string | null, write: () => Promise<T>) {
  try {
    return await write();
  } catch (error) {
    if (isDuplicateKeyError(error) && mobile !== null) {
      const holder = await Customer.findOne({ tenantId, mobile }).select('status').lean();
      throw mobileTakenError(holder?.status === 'archived');
    }
    throw error;
  }
}

// ── Search ─────────────────────────────────────────────────────

/**
 * Matches the name (case-insensitively, anywhere in it) or the mobile number. A number may be typed in any format,
 * whole or in part: "+91 98765 43210", "09876543210" and "98765" all find 9876543210.
 */
function searchClauses(search: string): QueryFilter<CustomerRecord>[] {
  const clauses: QueryFilter<CustomerRecord>[] = [{ nameKey: new RegExp(escapeRegExp(search.toLowerCase())) }];
  const normalized = normalizeMobileNumber(search);
  if (normalized) clauses.push({ mobile: normalized });

  const compact = search.replace(/[\s\-().]/g, '');
  if (/^\+?\d{3,}$/.test(compact)) {
    const digits = compact.replace(/^(?:\+91|0091)/, '').replace(/^\+/, '');
    if (digits.length >= 3) clauses.push({ mobile: new RegExp(escapeRegExp(digits)) });
  }
  return clauses;
}

/** IDs of the business's customers (any status) matching a name or mobile search, for searching their bookings. */
export async function findCustomerIdsMatching(
  tenantId: Types.ObjectId,
  search: string,
  limit = 500,
): Promise<Types.ObjectId[]> {
  const customers = await Customer.find({ tenantId, $or: searchClauses(search) }).select('_id').limit(limit).lean();
  return customers.map((customer) => customer._id);
}

// ── Reads ──────────────────────────────────────────────────────

async function loadCustomerOrThrow(tenantId: Types.ObjectId, id: string) {
  const customer = await Customer.findOne({ _id: id, tenantId });
  if (!customer) throw AppError.notFound('Customer not found');
  return customer;
}

export async function getCustomer(tenant: TenantContext, id: string): Promise<CustomerDto> {
  const customer = await Customer.findOne({ _id: id, tenantId: tenant.tenantId })
    .populate(CUSTOMER_POPULATE)
    .lean<CustomerLean>();
  if (!customer) throw AppError.notFound('Customer not found');
  return toCustomerDto(customer);
}

export async function listCustomers(
  tenant: TenantContext,
  query: ListCustomersQuery,
): Promise<{ items: CustomerDto[]; meta: PaginationMeta }> {
  const filter: QueryFilter<CustomerRecord> = { tenantId: tenant.tenantId };
  if (query.status !== 'all') filter.status = query.status;
  if (query.search) filter.$or = searchClauses(query.search);

  const direction = query.sortOrder === 'asc' ? 1 : -1;
  const sortField = query.sortBy === 'name' ? 'nameKey' : 'createdAt';
  const [totalItems, customers] = await Promise.all([
    Customer.countDocuments(filter),
    Customer.find(filter)
      .sort({ [sortField]: direction, _id: direction })
      .skip((query.page - 1) * query.pageSize)
      .limit(query.pageSize)
      .populate(CUSTOMER_POPULATE)
      .lean<CustomerLean[]>(),
  ]);

  return {
    items: customers.map(toCustomerDto),
    meta: {
      page: query.page,
      pageSize: query.pageSize,
      totalItems,
      totalPages: Math.max(1, Math.ceil(totalItems / query.pageSize)),
    },
  };
}

// ── Writes ─────────────────────────────────────────────────────

type CustomerAuditAction = 'customer.created' | 'customer.updated' | 'customer.archived' | 'customer.reactivated';

/** Records which fields changed, never their values: customer details are personal data. */
function auditCustomer(
  tenant: TenantContext,
  actorId: string,
  action: CustomerAuditAction,
  customerId: Types.ObjectId,
  details: Record<string, unknown>,
  context: RequestContext,
  session?: ClientSession,
) {
  return recordAudit({
    action,
    actorId,
    tenantId: tenant.tenantId,
    businessScoped: true,
    target: { type: 'customer', id: customerId },
    details,
    context,
    ...(session ? { session } : {}),
  });
}

export async function createCustomer(
  tenant: TenantContext,
  actorId: string,
  input: CreateCustomerInput,
  context: RequestContext,
): Promise<CustomerDto> {
  await assertMobileAvailable(tenant.tenantId, input.mobile);
  const customer = await withMobileConflictCheck(tenant.tenantId, input.mobile, () =>
    runInTransaction((session) => createCustomerInSession(tenant, actorId, input, context, session)),
  );
  return getCustomer(tenant, customer.id);
}

/**
 * Adds a customer and its audit entry inside the caller's transaction. The unique index refuses a mobile number
 * another customer of the business holds (archived or not) with a duplicate-key error, which aborts the transaction.
 */
export async function createCustomerInSession(
  tenant: TenantContext,
  actorId: string,
  input: CreateCustomerInput,
  context: RequestContext,
  session: ClientSession,
): Promise<HydratedDocument<CustomerRecord>> {
  const actor = new Types.ObjectId(actorId);
  const [customer] = await Customer.create(
    [
      {
        tenantId: tenant.tenantId,
        name: input.name,
        nameKey: nameKeyOf(input.name),
        mobile: input.mobile,
        email: input.email,
        notes: input.notes,
        status: 'active',
        createdBy: actor,
        updatedBy: actor,
      },
    ],
    { session },
  );
  if (!customer) throw new Error('The customer was not created');
  await auditCustomer(tenant, actorId, 'customer.created', customer._id, {}, context, session);
  return customer;
}

export async function updateCustomer(
  tenant: TenantContext,
  actorId: string,
  id: string,
  input: UpdateCustomerInput,
  context: RequestContext,
): Promise<CustomerDto> {
  const customer = await loadCustomerOrThrow(tenant.tenantId, id);
  const changedFields: string[] = [];

  if (input.name !== undefined && input.name !== customer.name) {
    customer.name = input.name;
    customer.nameKey = nameKeyOf(input.name);
    changedFields.push('name');
  }
  if (input.mobile !== undefined && input.mobile !== customer.mobile) {
    await assertMobileAvailable(tenant.tenantId, input.mobile, customer._id);
    customer.mobile = input.mobile;
    changedFields.push('mobile');
  }
  if (input.email !== undefined && input.email !== customer.email) {
    customer.email = input.email;
    changedFields.push('email');
  }
  if (input.notes !== undefined && input.notes !== customer.notes) {
    customer.notes = input.notes;
    changedFields.push('notes');
  }
  if (changedFields.length === 0) return getCustomer(tenant, id);

  customer.updatedBy = new Types.ObjectId(actorId);
  await withMobileConflictCheck(tenant.tenantId, customer.mobile, () => customer.save());
  await auditCustomer(tenant, actorId, 'customer.updated', customer._id, { fields: changedFields }, context);
  return getCustomer(tenant, id);
}

/** Archiving hides a customer from the default list and keeps their record, number and history. */
export async function setCustomerStatus(
  tenant: TenantContext,
  actorId: string,
  id: string,
  input: UpdateCustomerStatusInput,
  context: RequestContext,
): Promise<CustomerDto> {
  const customer = await loadCustomerOrThrow(tenant.tenantId, id);
  if (customer.status === input.status) return getCustomer(tenant, id);

  const actor = new Types.ObjectId(actorId);
  customer.status = input.status;
  customer.updatedBy = actor;
  customer.archivedAt = input.status === 'archived' ? new Date() : null;
  customer.archivedBy = input.status === 'archived' ? actor : null;
  await customer.save();

  const action = input.status === 'archived' ? 'customer.archived' : 'customer.reactivated';
  await auditCustomer(tenant, actorId, action, customer._id, {}, context);
  return getCustomer(tenant, id);
}
