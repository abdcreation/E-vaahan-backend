import { randomBytes } from 'crypto';

/** Short readable code such as SR-7F3K2Q. */
export const makeCode = (prefix: string) => `${prefix}-${randomBytes(4).toString('hex').toUpperCase().slice(0, 6)}`;
export const longDate = (d = new Date()) => d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
