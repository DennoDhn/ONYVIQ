import { describe, expect, it } from 'vitest';
import { UNDER_AGE_MESSAGE, ageOn, isUnderAge, validateRegistration, type RegistrationInput } from '../../src/domain/registration';

const NOW = new Date(2026, 11, 19); // 19.12.2026, local calendar
const valid: RegistrationInput = {
  firstName: 'Mara',
  lastName: 'Beispiel',
  nick: 'Mara.demo',
  birthDate: '1994-05-12',
  email: 'mara.beispiel@example.org',
  password: 'demo-passwort-ohne-wert',
  adultConfirmed: true,
  termsAccepted: true,
};

describe('ageOn', () => {
  it('counts full years on the local calendar', () => {
    expect(ageOn('2008-12-19', NOW)).toBe(18); // 18th birthday today
    expect(ageOn('2008-12-20', NOW)).toBe(17); // one day short
    expect(ageOn('1994-05-12', NOW)).toBe(32);
  });
  it('rejects invalid, rolled-over and future dates', () => {
    expect(ageOn('', NOW)).toBeNull();
    expect(ageOn('12.05.1994', NOW)).toBeNull();
    expect(ageOn('2001-02-30', NOW)).toBeNull();
    expect(ageOn('2030-01-01', NOW)).toBeNull();
  });
  it('handles 29 February birthdays', () => {
    expect(ageOn('2008-02-29', new Date(2026, 1, 28))).toBe(17);
    expect(ageOn('2008-02-29', new Date(2026, 2, 1))).toBe(18);
  });
});

describe('validateRegistration (18+ only, self-declaration)', () => {
  it('accepts a complete adult registration', () => {
    expect(validateRegistration(valid, [], NOW)).toEqual({});
  });
  it('refuses a declared age under 18 with the fixed message', () => {
    const e = validateRegistration({ ...valid, birthDate: '2008-12-20' }, [], NOW);
    expect(e.birthDate).toBe(UNDER_AGE_MESSAGE);
    expect(isUnderAge({ birthDate: '2008-12-20' }, NOW)).toBe(true);
    expect(isUnderAge({ birthDate: '2008-12-19' }, NOW)).toBe(false);
  });
  it('requires the explicit adult confirmation and the terms', () => {
    const e = validateRegistration({ ...valid, adultConfirmed: false, termsAccepted: false }, [], NOW);
    expect(e.adultConfirmed).toBeTruthy();
    expect(e.termsAccepted).toBeTruthy();
  });
  it('checks every required field', () => {
    const e = validateRegistration({ ...valid, firstName: ' ', lastName: '', email: 'kein-at', password: 'kurz' }, [], NOW);
    expect(Object.keys(e).sort()).toEqual(['email', 'firstName', 'lastName', 'password']);
  });
  it('keeps nicknames unique (case-insensitive)', () => {
    expect(validateRegistration({ ...valid, nick: 'amaro' }, ['Amaro'], NOW).nick).toBeTruthy();
  });
  it('flags implausible ages', () => {
    expect(validateRegistration({ ...valid, birthDate: '1890-01-01' }, [], NOW).birthDate).toBeTruthy();
  });
  it('never claims a verified age', () => {
    expect(UNDER_AGE_MESSAGE.toLowerCase()).not.toContain('verifiziert');
  });
});
