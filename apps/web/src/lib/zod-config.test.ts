import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import './zod-config';

describe('zod configuration', () => {
  it('runs without code generation, so a strict Content-Security-Policy sees no eval', () => {
    expect(z.config().jitless).toBe(true);
    const generated = vi.fn();
    const RealFunction = globalThis.Function;
    // Any `new Function(...)` during a parse would be the eval a strict policy reports.
    globalThis.Function = new Proxy(RealFunction, { construct: (target, args) => (generated(), Reflect.construct(target, args)) });
    try {
      const schema = z.strictObject({ name: z.string(), tags: z.array(z.object({ id: z.number() })) });
      expect(schema.parse({ name: 'a', tags: [{ id: 1 }] })).toEqual({ name: 'a', tags: [{ id: 1 }] });
      expect(schema.safeParse({ name: 1 }).success).toBe(false);
    } finally {
      globalThis.Function = RealFunction;
    }
    expect(generated).not.toHaveBeenCalled();
  });
});
