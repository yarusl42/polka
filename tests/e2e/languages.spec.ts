import { expect, test } from "@playwright/test";
import en from "../../src/i18n/en";
import he from "../../src/i18n/he";
import ru from "../../src/i18n/ru";
import { API, admin, newActor, productViaApi, storeViaApi } from "./support";

/** Languages (incl. right-to-left Hebrew), the currency switcher, and the pages search engines get. */
test.describe("languages, currency and search engines", () => {
  let product: { id: string; title: string };

  test.beforeAll(async ({ browser }) => {
    const boss = await admin(browser);
    const seller = await newActor(browser, "Lea Seller");
    await storeViaApi(seller, { approveWith: boss });
    product = await productViaApi(seller, { title: `Linen throw ${Date.now().toString(36)}`, price: 370 });
    await seller.context.close();
    await boss.context.close();
  });

  test("Hebrew is right-to-left and the language can be switched", async ({ browser }) => {
    const guest = await newActor(browser, "Guest", { locale: "he", signUp: false });
    const P = guest.page;
    await P.goto("/");
    await expect(P.locator("html")).toHaveAttribute("dir", "rtl");
    await expect(P.locator("html")).toHaveAttribute("lang", "he");
    const switcher = P.getByRole("banner").getByRole("button", { name: he["app.languageSwitcher.interfaceLanguage"] });
    await switcher.click();
    await P.getByRole("menuitem", { name: /Русский/ }).click();
    await expect(P.locator("html")).toHaveAttribute("dir", "ltr");
    await expect(P.locator("html")).toHaveAttribute("lang", "ru");
    await expect(P.getByRole("banner").getByRole("button", { name: ru["app.languageSwitcher.interfaceLanguage"] })).toBeVisible();
  });

  test("a ?lang= link opens the page in that language", async ({ browser }) => {
    const guest = await newActor(browser, "Guest", { locale: "ru", signUp: false });
    await guest.page.goto(`/product/${product.id}?lang=he`);
    await expect(guest.page.locator("html")).toHaveAttribute("dir", "rtl");
    await expect(guest.page.getByRole("heading", { name: product.title })).toBeVisible();
  });

  test("prices follow the chosen currency", async ({ browser }) => {
    const guest = await newActor(browser, "Guest", { signUp: false });
    const P = guest.page;
    await P.goto(`/product/${product.id}`);
    await expect(P.getByText("₪370").first()).toBeVisible();
    await P.getByRole("button", { name: en["app.currency.label"] }).first().click();
    await P.getByRole("menuitem", { name: new RegExp(en["app.currency.USD"]) }).click();
    await expect(P.getByText(/\$\d+/).first()).toBeVisible();
    await expect(P.getByText("₪370")).toHaveCount(0);
  });

  test("search engines get real titles, descriptions, language links and a sitemap", async ({ request }) => {
    const html = await (await request.get(`${API}/product/${product.id}?lang=en`)).text();
    expect(html).toContain(`<title>Buy ${product.title}`);
    expect(html).toMatch(/<meta name="description" content="[^"]{20,}/);
    expect(html).toContain('hreflang="he"');
    expect(html).toContain('"@type":"Product"');
    expect(html).toContain(product.title); // also in the page body, for crawlers that don't run scripts

    const sitemap = await (await request.get(`${API}/sitemap.xml`)).text();
    expect(sitemap).toContain(`/product/${product.id}`);
    const robots = await (await request.get(`${API}/robots.txt`)).text();
    expect(robots).toMatch(/Disallow: \/admin/);
    expect(robots).toContain("Sitemap:");

    const hidden = await (await request.get(`${API}/account/orders`)).text();
    expect(hidden).toContain('name="robots" content="noindex');
  });
});
