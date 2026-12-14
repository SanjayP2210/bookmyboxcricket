import {
  createUserSchema,
  listUsersQuerySchema,
  updateUserSchema,
  updateUserStatusSchema,
  type CreateUserResult,
  type PasswordLink,
  type UserDto,
} from '@bookmyboxcricket/shared';
import type { RequestHandler } from 'express';
import { getAuth } from '../../middleware/authenticate.js';
import { sendSuccess } from '../../utils/api-response.js';
import { getRequestContext } from '../../utils/request-context.js';
import { objectIdParamsSchema } from '../../utils/validation.js';
import * as usersService from './users.service.js';

export const listUsers: RequestHandler = async (req, res) => {
  const query = listUsersQuerySchema.parse(req.query);
  const { items, meta } = await usersService.listUsers(query);
  sendSuccess<UserDto[]>(res, items, { meta });
};

export const getUser: RequestHandler = async (req, res) => {
  const { id } = objectIdParamsSchema.parse(req.params);
  sendSuccess<UserDto>(res, await usersService.getUser(id));
};

export const createUser: RequestHandler = async (req, res) => {
  const input = createUserSchema.parse(req.body);
  const result = await usersService.createUser(getAuth(req).user, input, getRequestContext(req));
  sendSuccess<CreateUserResult>(res, result, { statusCode: 201 });
};

export const updateUser: RequestHandler = async (req, res) => {
  const { id } = objectIdParamsSchema.parse(req.params);
  const input = updateUserSchema.parse(req.body);
  sendSuccess<UserDto>(res, await usersService.updateUser(getAuth(req).user, id, input, getRequestContext(req)));
};

export const updateUserStatus: RequestHandler = async (req, res) => {
  const { id } = objectIdParamsSchema.parse(req.params);
  const input = updateUserStatusSchema.parse(req.body);
  sendSuccess<UserDto>(res, await usersService.setUserStatus(getAuth(req).user, id, input, getRequestContext(req)));
};

export const issuePasswordLink: RequestHandler = async (req, res) => {
  const { id } = objectIdParamsSchema.parse(req.params);
  const link = await usersService.issuePasswordLink(getAuth(req).user, id, getRequestContext(req));
  sendSuccess<PasswordLink>(res, link, { statusCode: 201 });
};
