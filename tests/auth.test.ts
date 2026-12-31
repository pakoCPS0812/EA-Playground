import { describe, expect, it } from 'vitest';
import {
  SESSION_COOKIE_NAME,
  hashPassword,
  isValidUsername,
  parseSessionToken,
  timingSafeEqualStr,
  verifyPassword,
} from '../api/_lib/auth.ts';

describe('auth crypto and cookie helpers', () => {
  it('hashes and verifies passwords with per-user random salt', async () => {
    const hash1 = await hashPassword('secret123');
    const hash2 = await hashPassword('secret123');
    expect(hash1).not.toBe(hash2);
    expect(await verifyPassword('secret123', hash1)).toBe(true);
    expect(await verifyPassword('wrong-pass', hash1)).toBe(false);
    expect(await verifyPassword('secret123', 'invalid-format')).toBe(false);
  });

  it('compares tokens safely', () => {
    expect(timingSafeEqualStr('abc123', 'abc123')).toBe(true);
    expect(timingSafeEqualStr('abc123', 'abc124')).toBe(false);
    expect(timingSafeEqualStr('abc', 'abcd')).toBe(false);
  });

  it('validates usernames / emails', () => {
    expect(isValidUsername('user')).toBe(true);
    expect(isValidUsername('user@example.com')).toBe(true);
    expect(isValidUsername('ab')).toBe(false);
    expect(isValidUsername('bad user!')).toBe(false);
  });

  it('parses session token from Cookie header', () => {
    const req = new Request('http://localhost/api/auth/me', {
      headers: {
        cookie: `foo=bar; ${SESSION_COOKIE_NAME}=tok_abc123; other=baz`,
      },
    });
    expect(parseSessionToken(req)).toBe('tok_abc123');
    expect(parseSessionToken(new Request('http://localhost/api/auth/me'))).toBeNull();
  });
});
