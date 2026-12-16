/** Shared by playwright.config.ts and the specs. */
export const API_PORT = Number(process.env.E2E_API_PORT ?? 3101);
export const WEB_PORT = Number(process.env.E2E_WEB_PORT ?? 5174);
/** Listed in ADMIN_EMAILS for the test server, so this account becomes a marketplace admin on sign-up. */
export const ADMIN_EMAIL = "admin@e2e.test";
export const PASSWORD = "secret123";
