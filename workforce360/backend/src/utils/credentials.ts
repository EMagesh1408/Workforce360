import { randomBytes } from 'node:crypto';

/** A random one-time password. It always satisfies the password rule: 10+ characters with letters and numbers. */
export const tempPassword = () => `Wf-${randomBytes(9).toString('base64url')}7a`;
