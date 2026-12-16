import ru from "./ru";
import en from "./en";
import he from "./he";

export const LOCALES = [
  { code: "ru", label: "Русский", short: "RU", intl: "ru-RU", dir: "ltr" },
  { code: "en", label: "English", short: "EN", intl: "en-IL", dir: "ltr" },
  { code: "he", label: "עברית", short: "HE", intl: "he-IL", dir: "rtl" },
] as const;
export type Locale = (typeof LOCALES)[number]["code"];

const DICTS: Record<Locale, Record<string, string>> = { ru, en, he };
const STORAGE_KEY = "polka.locale";

function detect(): Locale {
  // Language links (hreflang alternates, shared links) carry ?lang=; it also becomes the saved choice
  const fromUrl = typeof location !== "undefined" ? new URLSearchParams(location.search).get("lang") : null;
  if (fromUrl && fromUrl in DICTS) {
    try {
      localStorage.setItem(STORAGE_KEY, fromUrl);
    } catch {
      /* storage unavailable */
    }
    return fromUrl as Locale;
  }
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved && saved in DICTS) return saved as Locale;
  } catch {
    /* storage unavailable */
  }
  const nav = (typeof navigator !== "undefined" ? navigator.language : "ru").slice(0, 2).toLowerCase();
  if (nav === "he" || nav === "iw") return "he";
  if (nav === "en") return "en";
  return "ru";
}

let current: Locale = detect();
const meta = () => LOCALES.find((l) => l.code === current)!;

export const getLocale = () => current;
/** BCP-47 tag for Intl formatting (numbers, dates, currency). */
export const intlLocale = () => meta().intl;
export const isRtl = () => meta().dir === "rtl";

export function applyDocumentLocale() {
  document.documentElement.lang = current;
  document.documentElement.dir = meta().dir;
}

/**
 * Switch language. Strings are resolved when modules and components render, so the page reloads
 * to apply the new language everywhere at once (including module-level label maps).
 */
export function setLocale(locale: Locale, opts: { reload?: boolean } = {}) {
  try {
    localStorage.setItem(STORAGE_KEY, locale);
  } catch {
    /* ignore */
  }
  if (locale === current) return;
  current = locale;
  if (opts.reload !== false) window.location.reload();
}

/** Chooses a plural category for the current language. */
const pluralRules = new Map<string, Intl.PluralRules>();
function pluralCategory(n: number) {
  const tag = intlLocale();
  let r = pluralRules.get(tag);
  if (!r) pluralRules.set(tag, (r = new Intl.PluralRules(tag)));
  return r.select(n);
}

/** Minimal ICU subset: {name}, and {name, plural, one {...} few {...} many {...} other {...}} with # for the number. */
function format(template: string, params: Record<string, unknown> = {}): string {
  let out = "";
  let i = 0;
  while (i < template.length) {
    const ch = template[i];
    if (ch !== "{") {
      out += ch;
      i++;
      continue;
    }
    // find matching brace
    let depth = 0;
    let j = i;
    for (; j < template.length; j++) {
      if (template[j] === "{") depth++;
      else if (template[j] === "}" && --depth === 0) break;
    }
    const body = template.slice(i + 1, j);
    i = j + 1;
    const m = body.match(/^\s*(\w+)\s*,\s*plural\s*,(.*)$/s);
    if (!m) {
      const v = params[body.trim()];
      out += v === undefined || v === null ? "" : String(v);
      continue;
    }
    const n = Number(params[m[1]] ?? 0);
    const forms: Record<string, string> = {};
    const re = /(=\d+|zero|one|two|few|many|other)\s*\{/g;
    let fm: RegExpExecArray | null;
    const rest = m[2];
    while ((fm = re.exec(rest))) {
      let d = 1;
      let k = re.lastIndex;
      for (; k < rest.length && d > 0; k++) {
        if (rest[k] === "{") d++;
        else if (rest[k] === "}") d--;
      }
      forms[fm[1]] = rest.slice(re.lastIndex, k - 1);
      re.lastIndex = k;
    }
    const chosen = forms[`=${n}`] ?? forms[pluralCategory(n)] ?? forms.other ?? "";
    out += format(chosen.replace(/#/g, new Intl.NumberFormat(intlLocale()).format(n)), params);
  }
  return out;
}

/** Translate a key. Falls back to Russian, then to the key itself. */
export function t(key: string, params?: Record<string, unknown>): string {
  const s = DICTS[current][key] ?? DICTS.ru[key];
  if (s === undefined) {
    if (import.meta.env.DEV) console.warn(`[i18n] missing key ${key}`);
    return key;
  }
  return format(s, params);
}

/** Whether a key exists (used for server-provided codes). */
export const has = (key: string) => key in DICTS[current] || key in DICTS.ru;
