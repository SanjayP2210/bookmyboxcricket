import {
  bookingsExportQuerySchema,
  bookingsReportQuerySchema,
  collectionsExportQuerySchema,
  collectionsReportQuerySchema,
  customersExportQuerySchema,
  customersReportQuerySchema,
  customersReportSummaryQuerySchema,
  outstandingDuesExportQuerySchema,
  outstandingDuesQuerySchema,
  outstandingDuesSummaryQuerySchema,
  todayInTimeZone,
  type BookingsReportDto,
  type CollectionsReportDto,
  type CustomerReportRowDto,
  type CustomersReportSummaryDto,
  type OutstandingDueDto,
  type OutstandingDuesSummaryDto,
} from '@bookmyboxcricket/shared';
import type { RequestHandler, Response } from 'express';
import { getTenant } from '../../middleware/tenant.js';
import { sendSuccess } from '../../utils/api-response.js';
import { bookingsCsv, collectionsCsv, customersCsv, outstandingDuesCsv, type CsvFile } from './reports.csv.js';
import * as reports from './reports.service.js';

function sendCsv(res: Response, file: CsvFile): void {
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${file.fileName}"`);
  res.send(file.body);
}

// ── Collections ────────────────────────────────────────────────

export const getCollections: RequestHandler = async (req, res) => {
  const query = collectionsReportQuerySchema.parse(req.query);
  sendSuccess<CollectionsReportDto>(res, await reports.getCollectionsReport(getTenant(req), query));
};

export const exportCollections: RequestHandler = async (req, res) => {
  const { groupBy, ...query } = collectionsExportQuerySchema.parse(req.query);
  sendCsv(res, collectionsCsv(await reports.getCollectionsReport(getTenant(req), query), groupBy));
};

// ── Bookings ───────────────────────────────────────────────────

export const getBookings: RequestHandler = async (req, res) => {
  const query = bookingsReportQuerySchema.parse(req.query);
  sendSuccess<BookingsReportDto>(res, await reports.getBookingsReport(getTenant(req), query));
};

export const exportBookings: RequestHandler = async (req, res) => {
  const { groupBy, ...query } = bookingsExportQuerySchema.parse(req.query);
  sendCsv(res, bookingsCsv(await reports.getBookingsReport(getTenant(req), query), groupBy));
};

// ── Outstanding dues ───────────────────────────────────────────

export const getOutstandingDuesSummary: RequestHandler = async (req, res) => {
  const query = outstandingDuesSummaryQuerySchema.parse(req.query);
  sendSuccess<OutstandingDuesSummaryDto>(res, await reports.getOutstandingDuesSummary(getTenant(req), query));
};

export const listOutstandingDues: RequestHandler = async (req, res) => {
  const query = outstandingDuesQuerySchema.parse(req.query);
  const { items, meta } = await reports.listOutstandingDues(getTenant(req), query);
  sendSuccess<OutstandingDueDto[]>(res, items, { meta });
};

export const exportOutstandingDues: RequestHandler = async (req, res) => {
  const query = outstandingDuesExportQuerySchema.parse(req.query);
  const tenant = getTenant(req);
  const now = new Date();
  const rows = await reports.exportOutstandingDues(tenant, query, now);
  sendCsv(res, outstandingDuesCsv(rows, query.scope, todayInTimeZone(tenant.business.timezone, now)));
};

// ── Customers ──────────────────────────────────────────────────

export const getCustomersSummary: RequestHandler = async (req, res) => {
  const query = customersReportSummaryQuerySchema.parse(req.query);
  sendSuccess<CustomersReportSummaryDto>(res, await reports.getCustomersReportSummary(getTenant(req), query));
};

export const listCustomers: RequestHandler = async (req, res) => {
  const query = customersReportQuerySchema.parse(req.query);
  const { items, meta } = await reports.listCustomersReport(getTenant(req), query);
  sendSuccess<CustomerReportRowDto[]>(res, items, { meta });
};

export const exportCustomers: RequestHandler = async (req, res) => {
  const query = customersExportQuerySchema.parse(req.query);
  sendCsv(res, customersCsv(await reports.exportCustomersReport(getTenant(req), query), query));
};
