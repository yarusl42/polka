/**
 * Grants (or with --revoke, removes) marketplace admin rights for an existing account.
 *   npm run make-admin -- owner@example.com
 *   npm run make-admin -- owner@example.com --revoke
 */
import { db } from "./db.js";

const email = process.argv.slice(2).find((a) => !a.startsWith("--"));
const revoke = process.argv.includes("--revoke");
if (!email) {
  console.error("Usage: npm run make-admin -- <email> [--revoke]");
  process.exit(1);
}
const res = db.prepare("UPDATE users SET isAdmin = ? WHERE email = ?").run(revoke ? 0 : 1, email.trim().toLowerCase());
if (!res.changes) {
  console.error(`No account with the email ${email}. Sign up first, then run this again.`);
  process.exit(1);
}
console.log(revoke ? `${email} is no longer an admin.` : `${email} is now a marketplace admin. Open /admin after signing in.`);
