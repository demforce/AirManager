import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { credentialTokenHash, stageEnrollment, stagedAccount } from './staged-enrollment';

describe('scoped account and token origin', () => {
  it('distinguishes a durable staging marker from a previous mailbox verification', () => {
    expect(stageEnrollment).toMatchObject({ purpose: 'VERIFY_EMAIL', operatorId: null });
    expect(stagedAccount({ emailVerification: { verifiedAt: new Date() }, credentialMail: [] })).toBe(false);
    expect(stagedAccount({ credentialMail: [{ id: 'fixture' }] })).toBe(true);
  });
  it('retains the legacy digest and binds staged credentials to their immutable origin and purpose', () => {
    const raw = 'synthetic-value';
    const legacy = createHash('sha256').update(raw).digest('hex');
    expect(credentialTokenHash(raw, 'VERIFY_EMAIL')).toBe(legacy);
    const origin = 'https://first.example.invalid';
    const verify = credentialTokenHash(raw, 'VERIFY_EMAIL', origin);
    expect(verify).toBe(credentialTokenHash(raw, 'VERIFY_EMAIL', origin));
    expect(verify).not.toBe(legacy);
    expect(verify).not.toBe(credentialTokenHash(raw, 'LOGIN_LINK', origin));
    expect(verify).not.toBe(credentialTokenHash(raw, 'VERIFY_EMAIL', 'https://second.example.invalid'));
  });
});
