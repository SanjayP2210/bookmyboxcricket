import {
  createCustomerSchema,
  listCustomersQuerySchema,
  updateCustomerSchema,
  updateCustomerStatusSchema,
  type CustomerDto,
} from '@bookmyboxcricket/shared';
import type { RequestHandler } from 'express';
import { getAuth } from '../../middleware/authenticate.js';
import { getTenant } from '../../middleware/tenant.js';
import { sendSuccess } from '../../utils/api-response.js';
import { getRequestContext } from '../../utils/request-context.js';
import { objectIdParamsSchema } from '../../utils/validation.js';
import * as customersService from './customers.service.js';

export const listCustomers: RequestHandler = async (req, res) => {
  const query = listCustomersQuerySchema.parse(req.query);
  const { items, meta } = await customersService.listCustomers(getTenant(req), query);
  sendSuccess<CustomerDto[]>(res, items, { meta });
};

export const getCustomer: RequestHandler = async (req, res) => {
  const { id } = objectIdParamsSchema.parse(req.params);
  sendSuccess<CustomerDto>(res, await customersService.getCustomer(getTenant(req), id));
};

export const createCustomer: RequestHandler = async (req, res) => {
  const input = createCustomerSchema.parse(req.body);
  const customer = await customersService.createCustomer(getTenant(req), getAuth(req).user.id, input, getRequestContext(req));
  sendSuccess<CustomerDto>(res, customer, { statusCode: 201 });
};

export const updateCustomer: RequestHandler = async (req, res) => {
  const { id } = objectIdParamsSchema.parse(req.params);
  const input = updateCustomerSchema.parse(req.body);
  sendSuccess<CustomerDto>(
    res,
    await customersService.updateCustomer(getTenant(req), getAuth(req).user.id, id, input, getRequestContext(req)),
  );
};

export const updateCustomerStatus: RequestHandler = async (req, res) => {
  const { id } = objectIdParamsSchema.parse(req.params);
  const input = updateCustomerStatusSchema.parse(req.body);
  sendSuccess<CustomerDto>(
    res,
    await customersService.setCustomerStatus(getTenant(req), getAuth(req).user.id, id, input, getRequestContext(req)),
  );
};
