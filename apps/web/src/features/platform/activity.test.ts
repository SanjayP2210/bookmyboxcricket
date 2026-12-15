import type { AuditLogDto } from '@bookmyboxcricket/shared';
import { describe, expect, it } from 'vitest';
import { describeActivity } from './activity';

const priya = { id: '1', fullName: 'Priya Sharma', email: 'p@example.com' };
const zara = { id: '2', fullName: 'Zara Khan', email: 'z@example.com' };
const entry = (overrides: Partial<AuditLogDto>): AuditLogDto => ({
  id: 'x',
  action: 'auth.login',
  actor: priya,
  target: priya,
  business: null,
  createdAt: new Date().toISOString(),
  ...overrides,
});

describe('describeActivity', () => {
  it('describes self actions, actions on others and system actions', () => {
    expect(describeActivity(entry({}))).toBe('Priya Sharma signed in');
    expect(describeActivity(entry({ action: 'user.disabled', target: zara }))).toBe('Priya Sharma disabled user Zara Khan');
    expect(describeActivity(entry({ action: 'auth.password_reset_requested', actor: null, target: zara }))).toBe(
      'Password reset requested for Zara Khan',
    );
    expect(describeActivity(entry({ action: 'platform.super_admin_bootstrapped', actor: null, target: priya }))).toBe(
      'First Super Admin account was created for Priya Sharma',
    );
  });

  it('names the business for business and membership actions', () => {
    const sixers = { id: 'b1', name: 'Sixers Arena' };
    expect(describeActivity(entry({ action: 'business.created', target: null, business: sixers }))).toBe(
      'Priya Sharma created business Sixers Arena',
    );
    expect(describeActivity(entry({ action: 'membership.created', target: zara, business: sixers }))).toBe(
      'Priya Sharma added Zara Khan to Sixers Arena',
    );
    expect(describeActivity(entry({ action: 'membership.updated', target: zara, business: sixers }))).toBe(
      'Priya Sharma changed the access of Zara Khan in Sixers Arena',
    );
  });
});
