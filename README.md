# Polka — marketplace (frontend + backend)

A marketplace of independent stores with order pickup at partner pickup points. One account can shop, run a store and work at a pickup point. The UI is available in Russian, English and Hebrew (right-to-left). Prices are in shekels (₪).

There is no demo or placeholder data: the database starts empty. Stores and pickup points appear only after real people sign up, upload their documents and are approved by a marketplace admin.

## Quick start

Requires Node.js 20 or newer.

```bash
npm run setup     # installs frontend and server dependencies
npm run dev       # API on http://localhost:3001 + web app on http://localhost:5173
```

Open http://localhost:5173, create an account, then:

1. **Make yourself an admin**: either list your email in `ADMIN_EMAILS` before you sign up (e.g. `ADMIN_EMAILS=you@example.com npm run dev`), or run `npm --prefix server run make-admin -- you@example.com` for an existing account. The admin panel is at `/admin` (also in the account menu).
2. **Open a store**: account menu → "Open a store". Five steps: store profile, business details with documents (PDF/JPG/PNG), shipping, payouts, review and terms. The application then waits for an admin, who approves it or sends it back with a note.
3. **Open a pickup point**: account menu → "Open a pickup point". Address, opening hours and storage, business details with documents, review. Also approved by an admin. After approval the owner gets an invite code for operators.
4. **Add staff**: store owners find an invite code under Seller → Team; staff join at `/seller/join`. Pickup point operators join at `/pickup/join`.
5. **Buy**: any account can add products to the cart, choose a pickup point and pay (see "Payments" below). Shoppers can message stores, open disputes on orders and write to support from Account → Messages.

Password reset emails are printed to the server console when SMTP is not configured.

## Tests

```bash
npm test             # web app unit tests + backend suite (about 10 seconds)
npm run test:e2e     # browser tests: starts its own API server and web app
npm run typecheck    # web app, tests and server
```

**Backend** (`server/test`, Vitest + Supertest, 106 tests): run against the real Express app with a fresh in-memory SQLite database per file. They cover accounts and sessions; store and pickup point onboarding with document upload, review, approval, rejection and suspension; staff invites and permissions; catalog, search (typos, Hebrew/Russian normalization, relevance) and SEO pages, sitemap and robots; cart, checkout and payments; fulfilment, pickup and handover; returns, reviews, finance and payouts; messaging, support and disputes with refunds; moderation (reports, hiding products, removing reviews, blocking users) and commission settings; and translations: every error code, notification type, order event and ledger entry the server can send has text in Russian, English and Hebrew, with matching placeholders.

**Web app unit tests** (`tests/unit`, Vitest + jsdom, 27 tests): language detection (`?lang=`, saved choice, browser language), placeholders and plural rules in all three languages, money formatting and currency conversion, and that every notification and ledger entry renders real text in every language.

**Browser tests** (`tests/e2e`, Playwright, 10 tests, about 45 seconds). Each run gets a fresh temporary database. They drive the real screens:

- a store applies with a document, the admin sends it back with a note, the store fixes it, the admin approves; the store lists a product; a shopper finds it with a misspelled search and pays; the store ships and the pickup point receives it;
- a pickup point applies and is approved, an operator joins with the invite code, receives a parcel and hands it over with the shopper's code;
- a shopper asks a store a question and gets a reply, opens a dispute, and the admin refunds part of the order (seen in the shopper's notifications and the store's finance); support messages both ways;
- a shopper reports a product, the admin hides it (the seller sees why), sets a custom commission and blocks an account, which is signed out and can't sign in;
- store staff join with a code, can't see finance, and are removed by the owner;
- Hebrew is right-to-left, the language switcher and `?lang=` links work, prices follow the currency switcher, and search engines get real titles, descriptions, hreflang links, product data, a sitemap and robots rules;
- the shopper path on a phone-sized screen.

The browser tests use Playwright's Chromium: run `npx playwright install chromium` once. To use an installed Chrome instead, set `CHROME_PATH=/path/to/chrome`. Ports 3101 and 5174 are used by default (`E2E_API_PORT`, `E2E_WEB_PORT`).

## Production

```bash
npm run build     # type-checks, builds the web app into dist/ and the server into server/dist/
NODE_ENV=production APP_URL=https://your-domain npm start
```

In production the server serves the built web app and the API from one port (default 3001). Put it behind HTTPS; cookies are marked `Secure` automatically when `APP_URL` starts with `https://`.

### Environment variables (server)

| Variable | Default | Purpose |
|---|---|---|
| `PORT` | `3001` | HTTP port |
| `APP_URL` | `http://localhost:5173` | Public URL, used in password-reset links and for secure cookies |
| `DATABASE_FILE` | `server/data/polka.db` | SQLite database file (created automatically) |
| `UPLOAD_DIR` | `server/uploads` | Where product photos are stored (public) |
| `PRIVATE_DIR` | `server/uploads-private` | Business documents. Never served publicly: only the owner and admins can open them |
| `ADMIN_EMAILS` | — | Comma-separated emails that become marketplace admins when they sign up or sign in |
| `CLIENT_DIR` | `dist` | Built web app served in production |
| `COOKIE_SECURE` | from `APP_URL` | Force `Secure` cookies on or off |
| `TRUST_PROXY` | `false` | Set `true` behind a reverse proxy so rate limits see real client IPs |
| `SESSION_DAYS` | `30` | Session lifetime |
| `DEFAULT_COMMISSION` | `0.1` | Starting marketplace commission (10%). Admins change it in Admin → Settings, and can set a custom rate per store |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` | — | Outgoing mail for password resets. Without them the link is logged to the console |
| `RATE_LIMIT_FACTOR` | `1` | Multiplies all rate limits (useful for automated tests) |
| `RATES_URL` | open.er-api.com, base ILS | Exchange-rate source for the currency switcher |
| `RATES_TTL_HOURS` | `12` | How long rates are cached |
| `RATES_FALLBACK` | built in | JSON such as `{"USD":0.27,"EUR":0.25,"RUB":24}` used when the source is unreachable |
| `RATES_OFFLINE` | `false` | `true` never calls the rate source |

The web dev server proxies `/api` and `/uploads` to `API_URL` (default `http://localhost:3001`).

## What is real

- **Accounts**: registration, login, logout, password change, "sign out other devices", password reset by email link (valid 1 hour). Passwords are hashed with bcrypt. Sessions are httpOnly cookies backed by the database. Accounts lock for 15 minutes after 8 failed logins. Requests that change data require a same-origin header (CSRF protection); auth endpoints are rate-limited.
- **Store onboarding**: validated profile, business type and tax ID, business documents, warehouse address and handling time, payout account (only the last 4 digits are stored), terms acceptance. Applications go to admin review; only approved stores can sell.
- **Pickup point onboarding**: address and contacts, weekly opening hours, storage period, capacity, returns on/off, business details and documents, terms. Approved by an admin. Owners can pause the point, rotate the invite code and manage operators.
- **Marketplace admin** (`/admin`): overview of what needs attention and 30-day sales and commission; review queues for stores and pickup points with their documents (approve, send back with a note, suspend, reactivate); custom commission per store; moderation of reported products and reviews (hide/restore products, remove reviews, dismiss reports); dispute decisions with full or partial refunds; the support inbox; blocking and unblocking accounts; marketplace settings (default commission, low-stock threshold). Every action notifies the people affected.
- **Messaging**: shoppers can message a store about a product or an order, write to support, and open a dispute on an order. Stores answer from Seller → Messages, the admin from Admin → Disputes / Support. Unread counts appear in menus and new messages send notifications.
- **Disputes**: a shopper picks the store and the reason; the admin either rejects it or refunds up to what is still refundable on that order. A refund is a real payment refund and ledger entry for the store, and the commission on it is returned to the store.
- **Store staff**: owners share an invite code (and can rotate it); staff manage products, orders, returns and messages; finance, payouts, legal details and store settings stay with the owner. Owners remove staff; staff can leave.
- **Search**: full-text search (SQLite FTS5) over titles, brands, descriptions and category names in all three languages, ranked by relevance, tolerant of case, accents, Hebrew final letters and Russian ё. When nothing matches exactly, a typo-tolerant fallback shows close matches and says so.
- **Search engines**: the server sends every public page with its own title, description, canonical URL, hreflang links for each language (`?lang=ru|en|he`), Open Graph tags, JSON-LD (Product, Breadcrumbs, Organization) and readable page content for crawlers that don't run scripts. `/sitemap.xml` lists the home page, catalog, categories and every live product in all languages; `/robots.txt` keeps crawlers out of accounts, workspaces and the API, and private pages are marked `noindex`.
- **Orders**: stock reservation, one order split into parcels per seller, seller confirm → pack → ship, pickup point receives parcels and assigns shelf cells, customer gets a 6-digit code, operator hands over by code, cancellations with reasons, reviews only after pickup.
- **Returns**: requested within 14 days, inspected at the pickup point, accepted or rejected with a reason, then refunded. Commission is refunded to the seller too.
- **Finance**: per-store ledger (sales, commission, refunds, payouts), monthly chart, payout requests.
- **Notifications** for every party, stored in the database.
- **Uploads**: product photos (JPG, PNG, GIF, WebP up to 5 MB, verified by file signature); business documents (PDF, JPG, PNG up to 10 MB) kept outside the public folder.

### Payments

No payment provider is connected. Card numbers are validated (Luhn check, expiry), only brand, last 4 digits, expiry and holder name are stored, and no money is charged. The checkout says so. To go live, replace the payment step in `server/src/routes/shop.ts` (`POST /orders/checkout`) with a provider such as Stripe or a local Israeli gateway.

## Languages

Dictionaries live in `src/i18n/ru.ts`, `en.ts` and `he.ts` (about 1,740 strings each). `t("key", params)` supports `{name}` placeholders and ICU plurals (`{count, plural, one {...} few {...} many {...} other {...}}`). The server sends error codes, notification types and parameters; the client translates them, so stored data does not depend on the language. Password reset emails are sent in the user's language. Hebrew switches the document to `dir="rtl"`; layout uses logical Tailwind classes (`ms-`, `pe-`, `start-`, `text-start`).

To add a language: add it to `LOCALES` in `src/i18n/index.ts`, create a dictionary with the same keys, and add it to `LOCALES` in `server/src/auth.ts` (password-reset email text lives there too).

## Currencies

Shoppers can show prices in shekels, US dollars, euros or rubles (header and footer switcher; the choice is saved on the account). Prices are set and charged in shekels: other currencies are converted for display with rates from `GET /api/rates`, and checkout states the amount charged in ₪. Seller and pickup point workspaces always show shekels, since sales, commission and payouts are settled in them.

## Project layout

```
server/
  src/index.ts        Express app: security headers, rate limits, CSRF check, routes, static files
  src/db.ts           SQLite schema (better-sqlite3, WAL) and data helpers
  src/auth.ts         Accounts, sessions, password reset
  src/routes/shop.ts  Catalog, cart, favorites, checkout, orders, returns, reviews
  src/routes/seller.ts  Store onboarding and settings, products, fulfilment, dashboard, finance, payouts
  src/routes/pickup.ts  Pickup point onboarding, team, receiving, handover, returns, history
  src/routes/messages.ts  Conversations with stores, support and disputes
  src/routes/admin.ts   Admin panel: reviews, moderation, disputes, users, commission, settings
  src/routes/misc.ts    Notifications, image and document uploads, reports
  src/search.ts         Full-text and typo-tolerant search
  src/seo.ts            Server-rendered titles and meta tags, sitemap, robots
  src/make-admin.ts     `npm --prefix server run make-admin -- email` grants admin rights
  src/rates.ts          Exchange rates for the currency switcher
  test/                 Backend test suite
src/
  i18n/               Language dictionaries and t()
  lib/api/            Typed fetch clients for every endpoint
  pages/              Customer, seller, pickup point, admin, auth and onboarding screens
  components/         UI kit (Radix + Tailwind) and shared components
tests/
  unit/               Web app unit tests (Vitest)
  e2e/                Browser tests (Playwright); support.ts has the shared helpers
playwright.config.ts  Starts a fresh API server and the web app for the browser tests
```
