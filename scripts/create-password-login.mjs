// Create (or reset) an account that signs in with email and password, for
// people who can't use Google or GitHub sign-in, such as Meta's app reviewers.
// They sign in at /login?review=1; nobody can sign up that way themselves.
//
//   node scripts/create-password-login.mjs --email reviewer@example.com --name "Meta Review"
//   node scripts/create-password-login.mjs --email reviewer@example.com --name "Meta Review" --confirm
//   …add --prod to act on production (.env.prod)
//
// Prints a new random password once. Running it again for the same email
// replaces the password. The account starts with no organization: invite its
// email from the organization it should see.
import fs from 'node:fs';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import postgres from 'postgres';

const args = process.argv.slice(2);
const arg = name =>
  args.includes(name) ? args[args.indexOf(name) + 1] : undefined;
const isProd = args.includes('--prod');
const confirm = args.includes('--confirm');
const email = arg('--email')?.trim().toLowerCase();
const name = arg('--name')?.trim() || 'App Review';
if (!email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
  throw new Error('Pass --email with a valid address.');
}

const root = new URL('..', import.meta.url).pathname;
const envFile = root + (isProd ? '.env.prod' : '.env');
const env = fs.readFileSync(envFile, 'utf8');
const DATABASE_URL = env
  .match(/^DATABASE_URL=(.*)$/m)?.[1]
  ?.trim()
  .replace(/^"|"$/g, '');
if (!DATABASE_URL) throw new Error(`Missing DATABASE_URL in ${envFile}`);

// The same hashing better-auth checks the password with at sign-in.
const require = createRequire(root + 'apps/api/package.json');
const { hashPassword } = await import(
  pathToFileURL(require.resolve('better-auth/crypto')).href
);

const sql = postgres(DATABASE_URL, { ssl: 'require', max: 1, prepare: false });
console.log(
  `${isProd ? 'PRODUCTION' : 'development'} — ${confirm ? 'writing' : 'dry run (pass --confirm to write)'}`
);

try {
  const [existing] = await sql`select id from "user" where email = ${email}`;
  console.log(
    existing
      ? `${email} exists (${existing.id}): its password will be replaced.`
      : `${email} is new: a user and a password login will be created.`
  );
  if (!confirm) process.exit(0);

  // Letters and digits only, so it can be pasted anywhere without escaping.
  const password = crypto.randomBytes(18).toString('base64url').slice(0, 20);
  const hash = await hashPassword(password);

  await sql.begin(async tx => {
    const [user] = existing
      ? [existing]
      : await tx`
          insert into "user" (id, name, email, email_verified)
          values (${crypto.randomUUID()}, ${name}, ${email}, true)
          returning id`;
    const [credential] = await tx`
      select id from account
      where user_id = ${user.id} and provider_id = 'credential'`;
    if (credential) {
      await tx`update account set password = ${hash}, updated_at = now()
               where id = ${credential.id}`;
    } else {
      await tx`
        insert into account (id, account_id, provider_id, user_id, password)
        values (${crypto.randomUUID()}, ${user.id}, 'credential', ${user.id}, ${hash})`;
    }
  });

  console.log(`\nEmail:    ${email}\nPassword: ${password}`);
  console.log(
    `Sign in at ${isProd ? 'https://app.ganju.ai' : 'the dev dashboard'}/login?review=1`
  );
} finally {
  await sql.end();
}
