import crypto from 'node:crypto';
import { createAdminPasswordHash } from '../server/api/_lib/adminPassword.js';

let input = '';
process.stdin.setEncoding('utf8');
for await (const chunk of process.stdin) input += chunk;
const password = input.replace(/[\r\n]+$/, '');

try {
  const passwordHash = createAdminPasswordHash(password);
  const sessionSecret = crypto.randomBytes(48).toString('base64url');
  process.stdout.write(`ADMIN_PASSWORD_HASH=${passwordHash}\nADMIN_SESSION_SECRET=${sessionSecret}\n`);
} catch (error) {
  process.stderr.write('Password admin minimal 8 karakter dan maksimal 200 karakter.\n');
  process.exitCode = 1;
}
