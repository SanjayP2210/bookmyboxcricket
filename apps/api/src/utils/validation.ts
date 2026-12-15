import { z } from 'zod';

export const objectIdSchema = z.string().regex(/^[a-f\d]{24}$/i, 'Invalid id');

export const objectIdParamsSchema = z.object({
  id: objectIdSchema,
});
