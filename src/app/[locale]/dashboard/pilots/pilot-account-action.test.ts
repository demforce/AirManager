import { describe, expect, it } from 'vitest';
import { matchesAccountAction } from './pilot-account-action';

describe('pilot account confirmation', () => {
  const intent = { personId: 'person', userId: 'account', nextActive: false };
  const active = { id: 'account', isActive: true };
  it('uses the person, account and current direction of the change', () => {
    expect(matchesAccountAction(intent, { id: 'person', user: active })).toBe(true);
    expect(matchesAccountAction(intent, { id: 'other', user: active })).toBe(false);
    expect(matchesAccountAction(intent, { id: 'person', user: null })).toBe(false);
    expect(matchesAccountAction(intent, { id: 'person', user: { ...active, id: 'replacement' } })).toBe(false);
    expect(matchesAccountAction(intent, { id: 'person', user: { ...active, isActive: false } })).toBe(false);
    expect(matchesAccountAction({ ...intent, nextActive: true }, { id: 'person', user: { ...active, isActive: false } })).toBe(true);
  });
});
