import { MIN_AGE } from './types';
import { validateNick } from './text';

/**
 * Registration rules (18+ only, self-declaration).
 *
 * ONYVIQ does not verify ages technically. The birth date and the confirmation are a
 * self-declaration, never a verified age: the app must never present them as verified.
 * In the demo, the form is a simulation: values are checked in memory and then discarded;
 * only the nickname and the time of the confirmation are kept locally.
 */

export interface RegistrationInput {
  firstName: string;
  lastName: string;
  nick: string;
  /** ISO date `YYYY-MM-DD` from a date input. */
  birthDate: string;
  email: string;
  password: string;
  adultConfirmed: boolean;
  termsAccepted: boolean;
}

export type RegistrationField = keyof RegistrationInput;
export type RegistrationErrors = Partial<Record<RegistrationField, string>>;

export const validateEmail = (email: string): string | undefined => (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) && email.trim().length <= 254 ? undefined : 'Bitte gib eine gültige E-Mail-Adresse an.');

/** Full years between a birth date and `now` (local calendar). Null for invalid or future dates. */
export function ageOn(birthDate: string, now: Date = new Date()): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(birthDate);
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  const date = new Date(y, mo - 1, d);
  // Reject rolled-over dates such as 2001-02-30.
  if (date.getFullYear() !== y || date.getMonth() !== mo - 1 || date.getDate() !== d) return null;
  if (date.getTime() > now.getTime()) return null;
  let age = now.getFullYear() - y;
  if (now.getMonth() < mo - 1 || (now.getMonth() === mo - 1 && now.getDate() < d)) age--;
  return age;
}

export const UNDER_AGE_MESSAGE = `ONYVIQ ist ausschließlich für Erwachsene ab ${MIN_AGE} Jahren. Eine Registrierung ist leider nicht möglich.`;

export function validateRegistration(input: RegistrationInput, takenNicks: readonly string[] = [], now: Date = new Date()): RegistrationErrors {
  const e: RegistrationErrors = {};
  if (!input.firstName.trim()) e.firstName = 'Bitte gib deinen Vornamen an.';
  if (!input.lastName.trim()) e.lastName = 'Bitte gib deinen Nachnamen an.';
  const nick = input.nick.trim();
  const nickError = validateNick(nick);
  if (nickError) e.nick = nickError;
  else if (takenNicks.some((n) => n.toLowerCase() === nick.toLowerCase())) e.nick = 'Dieser Nickname ist in der Demo schon vergeben.';
  const age = ageOn(input.birthDate, now);
  if (age === null) e.birthDate = 'Bitte gib ein gültiges Geburtsdatum an.';
  else if (age < MIN_AGE) e.birthDate = UNDER_AGE_MESSAGE;
  else if (age > 120) e.birthDate = 'Bitte prüfe das Geburtsdatum.';
  const email = validateEmail(input.email);
  if (email) e.email = email;
  if (input.password.length < 10) e.password = 'Mindestens 10 Zeichen.';
  if (!input.adultConfirmed) e.adultConfirmed = `Bitte bestätige, dass du mindestens ${MIN_AGE} Jahre alt bist.`;
  if (!input.termsAccepted) e.termsAccepted = 'Bitte stimme den Nutzungsbedingungen zu.';
  return e;
}

/** True when the only reason to refuse is the declared age. Used to show a clear refusal. */
export function isUnderAge(input: Pick<RegistrationInput, 'birthDate'>, now: Date = new Date()): boolean {
  const age = ageOn(input.birthDate, now);
  return age !== null && age < MIN_AGE;
}

/**
 * Real accounts collect less than the demo form shows: no legal name. The birth date is checked
 * once and never stored; only the result and its time are kept.
 */
export type AccountInput = Omit<RegistrationInput, 'firstName' | 'lastName'>;
export const PASSWORD_MIN = 10;
export const PASSWORD_MAX = 200;

export function validateAccount(input: AccountInput, now: Date = new Date()): Partial<Record<keyof AccountInput, string>> {
  const { firstName: _f, lastName: _l, ...e } = validateRegistration({ ...input, firstName: '-', lastName: '-' }, [], now);
  if (!e.password && input.password.length > PASSWORD_MAX) e.password = `Höchstens ${PASSWORD_MAX} Zeichen.`;
  if (!e.password && isWeakPassword(input.password, [input.email, input.nick])) e.password = 'Dieses Passwort ist zu leicht zu erraten.';
  return e;
}

/** Cheap local check; no request to third parties. */
export function isWeakPassword(password: string, context: string[] = []): boolean {
  const p = password.toLowerCase();
  if (new Set(p).size < 5) return true;
  if (/^(0123456789|1234567890|qwertzuiop|qwertyuiop|abcdefghij|passwort|password|onyviq)[\W\d_]*$/.test(p)) return true;
  return context.some((c) => {
    const part = c.toLowerCase().split('@')[0] ?? '';
    return part.length >= 4 && p.replace(/[\W\d_]+$/, '') === part;
  });
}
