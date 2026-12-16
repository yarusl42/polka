/**
 * Every code the server can send (errors, notification types, order events, pickup operations, ledger entries)
 * must have a translation in every UI language, and the dictionaries must agree with each other.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = path.resolve(__dirname, "../..");
const SERVER = path.join(ROOT, "server/src");
const CLIENT = path.join(ROOT, "src");
const LANGS = ["ru", "en", "he"] as const;

function walk(dir: string, out: string[] = []) {
  for (const f of fs.readdirSync(dir)) {
    const p = path.join(dir, f);
    if (fs.statSync(p).isDirectory()) walk(p, out);
    else if (/\.(ts|tsx)$/.test(f)) out.push(p);
  }
  return out;
}
const read = (p: string) => fs.readFileSync(p, "utf8");
const serverSrc = walk(SERVER).map(read).join("\n");
const dict = Object.fromEntries(
  LANGS.map((l) => [l, JSON.parse(read(path.join(CLIENT, `i18n/${l}.ts`)).replace(/^export default /, "").replace(/ as Record<string, string>;\s*$/, "")) as Record<string, string>]),
) as Record<(typeof LANGS)[number], Record<string, string>>;
const messagesTs = read(path.join(CLIENT, "lib/messages.ts"));

/** Top-level placeholder names of an ICU message: "{a} {n, plural, one {# x} other {# y}}" → a, n */
function placeholders(s: string) {
  const out = new Set<string>();
  let depth = 0;
  for (let i = 0; i < s.length; i++) {
    if (s[i] === "'" && (s[i + 1] === "{" || s[i + 1] === "}")) { i += 2; continue; }
    if (s[i] === "{") { if (depth === 0) out.add(s.slice(i + 1).match(/^\s*(\w+)/)![1]); depth++; }
    else if (s[i] === "}") depth--;
    if (depth < 0) throw new Error(`unbalanced braces: ${s}`);
  }
  if (depth !== 0) throw new Error(`unbalanced braces: ${s}`);
  return out;
}

/** Error codes thrown by the server, with the parameter names passed along. */
function serverErrors() {
  const codes = new Map<string, Set<string>>();
  const add = (code: string, params = "") => {
    const set = codes.get(code) ?? new Set<string>();
    for (const m of params.matchAll(/(\w+)\s*:/g)) set.add(m[1]);
    for (const m of params.matchAll(/[{,]\s*(\w+)\s*(?=[,}])/g)) set.add(m[1]); // shorthand { n }
    codes.set(code, set);
  };
  // First argument may be a literal or a conditional between literals
  for (const m of serverSrc.matchAll(/(?:new ApiError|notFound|forbidden|conflict|invalid)\(\s*((?:[^,()"]|"[a-z_]+")*?"[a-z_]+"(?:[^,()"]|"[a-z_]+")*)(?:\s*,\s*(?:\d+\s*,\s*)?(\{[^}]*\}))?/g)) {
    for (const c of m[1].matchAll(/"([a-z_]+)"/g)) add(c[1], m[2]);
  }
  for (const m of serverSrc.matchAll(/error:\s*\{\s*code:\s*"([a-z_]+)"/g)) add(m[1]);
  // zod messages: .min(1, "code"), { message: "code" }, refine(..., "code")
  for (const m of serverSrc.matchAll(/(?:message:\s*|,\s*)"([a-z]+(?:_[a-z0-9]+)+)"\s*\)/g)) add(m[1]);
  for (const m of serverSrc.matchAll(/message:\s*"([a-z]+(?:_[a-z0-9]+)+)"/g)) add(m[1]);
  // defaults inside helpers
  add("not_found"); add("forbidden"); add("invalid_input"); add("server_error");
  return codes;
}

/** Notification types the server can create. */
function notificationTypes() {
  const types = new Set<string>(["welcome"]);
  for (const m of serverSrc.matchAll(/notify\([^;]*?,\s*"([a-z_]+)"/g)) types.add(m[1]);
  for (const m of serverSrc.matchAll(/notify\([^;]*?,\s*[^,;]*\?\s*"([a-z_]+)"\s*:\s*"([a-z_]+)"/g)) { types.add(m[1]); types.add(m[2]); }
  // Conversation messages: postMessage(..., { notify: "type" }) and its default
  for (const m of serverSrc.matchAll(/notify(?::|\s*\?\?)\s*(?:[^,;}]*?\?\s*)?"([a-z_]+)"(?:\s*:\s*"([a-z_]+)")?/g)) { types.add(m[1]); if (m[2]) types.add(m[2]); }
  if (serverSrc.includes("`return_${status}`")) for (const s of ["accepted", "rejected", "refunded"]) { types.add(`return_${s}`); types.add(`return_${s}_seller`); }
  return types;
}

describe("dictionaries", () => {
  it("have the same keys in every language and no empty values", () => {
    const ru = Object.keys(dict.ru).sort();
    expect(ru.length).toBeGreaterThan(1000);
    for (const l of LANGS) {
      expect(Object.keys(dict[l]).sort(), `${l} keys`).toEqual(ru);
      for (const [k, v] of Object.entries(dict[l])) expect(v.trim(), `${l}:${k}`).not.toBe("");
    }
  });

  it("use the same placeholders in every language", () => {
    for (const k of Object.keys(dict.ru)) {
      const ref = [...placeholders(dict.ru[k])].sort();
      for (const l of LANGS) expect([...placeholders(dict[l][k])].sort(), `${l}:${k} = ${dict[l][k]}`).toEqual(ref);
    }
  });

  it("are really translated: English has no Cyrillic and Hebrew is mostly Hebrew", () => {
    const allowCyrillic = new Set<string>();
    for (const [k, v] of Object.entries(dict.en)) if (!allowCyrillic.has(k)) expect(v, `en:${k}`).not.toMatch(/[А-Яа-яЁё]/);
    for (const [k, v] of Object.entries(dict.he)) expect(v, `he:${k}`).not.toMatch(/[А-Яа-яЁё]/);
    const hebrew = Object.values(dict.he).filter((v) => /[א-ת]/.test(v)).length;
    expect(hebrew / Object.keys(dict.he).length).toBeGreaterThan(0.95);
  });

  it("contain every key the web app uses", () => {
    const missing = new Set<string>();
    for (const f of walk(CLIENT)) {
      if (f.includes(`${path.sep}i18n${path.sep}`)) continue;
      for (const m of read(f).matchAll(/\bt\(\s*"([\w.]+)"/g)) if (!(m[1] in dict.ru)) missing.add(`${path.relative(CLIENT, f)}: ${m[1]}`);
    }
    expect([...missing]).toEqual([]);
  });

  it("the web app has no hard-coded Russian left outside the dictionaries", () => {
    const offenders: string[] = [];
    for (const f of walk(CLIENT)) {
      if (f.includes(`${path.sep}i18n${path.sep}`)) continue;
      read(f).split("\n").forEach((line, i) => {
        const code = line.replace(/\/\/.*$/, "").replace(/\/\*.*?\*\//g, "");
        // Regex literals used to guess illustrations from Russian titles are data, not UI text
        if (/[А-Яа-яЁё]/.test(code) && !/\[\/[^\]]*[А-Яа-яЁё]/.test(code) && !/\/\[A-Za-zА-Яа-я/.test(code)) offenders.push(`${path.relative(CLIENT, f)}:${i + 1}`);
      });
    }
    expect(offenders).toEqual([]);
  });
});

describe("server codes are translated", () => {
  it("every error code has a message in every language, using only parameters the server sends", () => {
    const codes = serverErrors();
    expect(codes.size).toBeGreaterThan(80);
    // Client-side codes
    for (const c of ["network", "csrf", "too_many_requests", "unauthorized"]) codes.set(c, codes.get(c) ?? new Set());
    const problems: string[] = [];
    for (const [code, params] of codes) {
      for (const l of LANGS) {
        const msg = dict[l][`errors.${code}`];
        if (!msg) { problems.push(`${l}: errors.${code} missing`); continue; }
        for (const p of placeholders(msg)) if (!params.has(p)) problems.push(`${l}: errors.${code} uses {${p}} but the server sends ${[...params].join(",") || "nothing"}`);
      }
    }
    expect(problems).toEqual([]);
  });

  it("every notification type has a title and body", () => {
    const types = notificationTypes();
    expect(types.size).toBeGreaterThanOrEqual(25);
    const missing = [...types].filter((t) => !messagesTs.includes(`case "${t}":`));
    expect(missing).toEqual([]);
  });

  it("every order event, pickup operation and ledger entry has a text", () => {
    const kinds = ["placed", "confirm", "pack", "ship", "receive", "collect", "cancel", "return_requested", "return_accepted", "return_rejected", "refunded"];
    const ops = ["received", "collected", "cancelled", "return_accepted", "return_rejected", "refunded"];
    const txs = ["sale", "commission", "refund", "commission_refund", "payout", "dispute_refund"];
    // Make sure the lists above match what the server writes
    for (const k of ["placed", "return_requested"]) expect(serverSrc).toContain(`kind: "${k}"`);
    for (const o of ["received", "collected", "cancelled"]) expect(serverSrc).toContain(`type: "${o}"`);
    for (const t of txs) expect(serverSrc).toContain(`type: "${t}"`);
    const section = (fn: string) => messagesTs.slice(messagesTs.indexOf(`function ${fn}`), messagesTs.indexOf("\n}\n", messagesTs.indexOf(`function ${fn}`)));
    for (const k of kinds) expect(section("eventText"), `event ${k}`).toContain(`case "${k}":`);
    for (const o of ops) expect(section("operationText"), `operation ${o}`).toContain(`case "${o}":`);
    for (const t of txs) expect(section("transactionText"), `transaction ${t}`).toContain(`case "${t}":`);
  });

  it("every cancel and return reason has a label", () => {
    const orderLogic = read(path.join(CLIENT, "lib/orderLogic.ts"));
    const domain = read(path.join(SERVER, "domain.ts"));
    for (const name of ["RETURN_REASONS", "CANCEL_REASONS"]) {
      const list = domain.match(new RegExp(`${name} = \\[([^\\]]*)\\]`))![1].match(/"(\w+)"/g)!.map((s) => s.slice(1, -1));
      for (const r of list) expect(orderLogic, `${name} ${r}`).toMatch(new RegExp(`\\b${r}:`));
    }
  });

  it("every dispute and report reason has a label", () => {
    const labels = read(path.join(CLIENT, "lib/conversations.ts"));
    for (const [file, name] of [["routes/messages.ts", "DISPUTE_REASONS"], ["routes/misc.ts", "REPORT_REASONS"]]) {
      const list = read(path.join(SERVER, file)).match(new RegExp(`${name} = \\[([^\\]]*)\\]`))![1].match(/"(\w+)"/g)!.map((s) => s.slice(1, -1));
      expect(list.length).toBeGreaterThan(3);
      for (const r of list) expect(labels, `${name} ${r}`).toMatch(new RegExp(`\\b${r}:`));
    }
  });

  it("password reset emails exist in every language", () => {
    const auth = read(path.join(SERVER, "auth.ts"));
    for (const l of LANGS) expect(auth).toMatch(new RegExp(`\\b${l}: \``));
  });
});
