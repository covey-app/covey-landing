import { test, expect } from "@playwright/test";

/**
 * Site structure, navigation, and the redesign's acceptance criteria
 * (docs/redesign-2026-10.md): distinct pages, the primary mark used only to
 * identify the brand, no app-icon tile in the hero, at most two prominent
 * CTAs on the home page, and motion that respects reduced motion.
 *
 * The App Store listing is live, so the primary CTA is "Download for iOS"
 * (PRIMARY_CTA in src/config.ts) and the hero carries Apple's badge.
 */
import { SITE } from "../src/config";
const APP_STORE_URL = SITE.appStoreUrl!;

test.describe("navigation", () => {
  test("desktop: four destinations, the current one marked, one App Store CTA", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    for (const [path, label] of [
      ["/events", "Events"],
      ["/about", "About"],
      ["/team", "Team"],
      ["/links", "Links"],
    ] as const) {
      await page.goto(path);
      const nav = page.locator('nav[aria-label="Primary"]');
      await expect(nav.getByRole("link")).toHaveText(["Events", "About", "Team", "Links"]);
      await expect(nav.locator('a[aria-current="page"]')).toHaveText(label);
    }
    await expect(page.locator("[data-menu-btn]")).toBeHidden();
    const cta = page.locator("header a[data-cta='header']");
    await expect(cta).toHaveText(/Download for iOS/);
    await expect(cta).toHaveAttribute("href", APP_STORE_URL);
  });

  test("the waitlist page's header points at the App Store, not back at itself", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/waitlist");
    await expect(page.locator("header a[data-cta='header']")).toHaveAttribute("href", APP_STORE_URL);
  });

  test("phones: full-screen menu with every destination, the CTA, and sign in", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");
    await expect(page.locator('nav[aria-label="Primary"]')).toBeHidden();
    await page.locator("[data-menu-btn]").click();
    const menu = page.locator("[data-menu-panel]");
    await expect(menu).toBeVisible();
    await expect(menu.locator(".menu-list a")).toHaveText(["Home", "Events", "About", "Team", "Links"]);
    await expect(menu.getByRole("link", { name: "Download for iOS" })).toHaveAttribute("href", APP_STORE_URL);
    await expect(menu.getByRole("link", { name: /Sign in/ })).toHaveAttribute("href", "https://go.coveyapp.co/login");
  });

  test("soft navigation between pages keeps working (view transitions)", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/");
    await page.locator('nav[aria-label="Primary"]').getByRole("link", { name: "Events" }).click();
    await expect(page).toHaveURL(/\/events\/?$/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("what's on.");
    await page.locator('nav[aria-label="Primary"]').getByRole("link", { name: "About" }).click();
    await expect(page).toHaveURL(/\/about\/?$/);
    await expect(page.locator('nav[aria-label="Primary"] a[aria-current="page"]')).toHaveText("About");
  });
});

test.describe("home page (acceptance criteria)", () => {
  test("at most two prominent CTAs — header and hero, both the App Store — and no form", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/");
    const visible = await page.locator("a[data-cta]").evaluateAll((els) =>
      els.filter((e) => (e as HTMLElement).offsetParent !== null).map((e) => [e.getAttribute("data-cta"), e.getAttribute("href")]),
    );
    expect(visible).toEqual([
      ["header", APP_STORE_URL],
      ["hero", APP_STORE_URL],
    ]);
    await expect(page.locator("main form[action='/api/waitlist']")).toHaveCount(0);
  });

  test("the hero is a cast, not an app-icon tile; the primary mark stays in the header and footer", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator("main img[src*='app-icon']")).toHaveCount(0);
    await expect(page.locator("main .tile")).toHaveCount(0);
    await expect(page.locator("[data-hero] [data-bubble]")).toHaveCount(9);
    await expect(page.locator("[data-hero] [data-quinn]")).toHaveCount(1);
    expect(await page.locator("header img[src*='app-icon'], footer img[src*='app-icon']").count()).toBe(2);
  });

  test("the hero's second action shows how it works, not another waitlist button", async ({ page }) => {
    await page.goto("/");
    const how = page.locator("[data-hero] a[href='#how']");
    await expect(how).toBeVisible();
    await expect(page.locator("main section#how")).toHaveCount(1);
  });

  test("group size claims match the product", async ({ page }) => {
    for (const route of ["/", "/about"]) {
      await page.goto(route);
      const text = await page.locator("main").innerText();
      expect(text, route).not.toMatch(/2[–-]10|two (and|to) ten|ten to fifteen/i);
    }
  });

  test("Quinn turns into the 3D model once the page settles, and the poster steps aside", async ({ page, browserName }) => {
    // Headless WebGL is software-rendered and only dependable in Chromium.
    test.skip(browserName !== "chromium", "WebGL 2 in headless Chromium only");
    test.setTimeout(60_000);
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto("/");
    const stand = page.locator(".hero-quinn");
    await expect(stand).toHaveAttribute("data-quinn3d", "ready", { timeout: 45_000 });
    await expect(stand.locator("canvas.quinn-3d")).toHaveCount(1);
    await expect(stand.locator("[data-quinn]")).toHaveCSS("opacity", "0");
    expect(errors).toEqual([]);
  });

  test("without WebGL, the illustrated Quinn stays put", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.addInitScript(() => {
      const getContext = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...rest: unknown[]) {
        return /webgl/.test(type) ? null : getContext.call(this, type as "2d", ...(rest as []));
      } as typeof getContext;
    });
    for (const [route, host] of [["/", ".hero-quinn"], ["/about", ".quinn-turn"]]) {
      await page.goto(route);
      const stand = page.locator(host);
      await stand.scrollIntoViewIfNeeded();
      await page.waitForLoadState("networkidle");
      await expect(stand, route).not.toHaveAttribute("data-quinn3d");
      await expect(stand.locator("canvas"), route).toHaveCount(0);
      await expect(stand.locator("[data-quinn]"), route).toHaveCSS("opacity", "1");
    }
    expect(errors).toEqual([]);
  });

  test("the hero entrance plays once per session", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator("[data-hero]")).toHaveClass(/is-intro/);
    await page.reload();
    await expect(page.locator("[data-hero]")).not.toHaveClass(/is-intro/);
    // The CTA is usable immediately either way.
    await expect(page.locator("a[data-cta='hero']")).toBeVisible();
  });
});

test("/about: the 3D Quinn loads as \"meet quinn\" approaches and stands in for the poster", async ({ page, browserName }) => {
  test.skip(browserName !== "chromium", "WebGL 2 in headless Chromium only");
  test.setTimeout(60_000);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/about");
  const stand = page.locator(".quinn-turn");
  await page.waitForLoadState("networkidle");
  await expect(stand.locator("canvas")).toHaveCount(0); // not until the section is near
  await stand.scrollIntoViewIfNeeded();
  await expect(stand).toHaveAttribute("data-quinn3d", "ready", { timeout: 45_000 });
  await expect(stand.locator("[data-quinn]")).toHaveCSS("opacity", "0");
  expect(errors).toEqual([]);
});

test("reduced motion: final frames, no entrance, pinned beats fully visible", async ({ browser }) => {
  const ctx = await browser.newContext({ reducedMotion: "reduce" });
  const page = await ctx.newPage();
  await page.goto("/");
  await expect(page.locator("[data-hero]")).not.toHaveClass(/is-intro/);
  const opacities = await page
    .locator("[data-hero] .bird-art, [data-hero] .line > span, .problem .beat, .problem .answer, [data-reveal]")
    .evaluateAll((els) => els.map((e) => getComputedStyle(e).opacity));
  expect(opacities.length).toBeGreaterThan(10);
  expect(opacities.every((o) => o === "1")).toBeTruthy();
  await ctx.close();
});

test("redirects: /signup → /waitlist, /activities and /newsletter → /events", async ({ request }) => {
  const signup = await request.get("/signup", { maxRedirects: 0 });
  expect(signup.status()).toBe(307);
  expect(signup.headers()["location"]).toBe("/waitlist");
  for (const from of ["/activities", "/newsletter", "/newsletter/2026-10-12"]) {
    const res = await request.get(from, { maxRedirects: 0 });
    expect(res.status(), from).toBe(308);
    expect(res.headers()["location"], from).toBe("/events");
  }
  const fallback = await (await request.get("/signup/index.html")).text();
  expect(fallback).toContain("url=/waitlist");
});

test.describe("public claims match the 1.0 build (App Store audit F-14)", () => {
  const ROUTES = ["/", "/about", "/support", "/safety", "/deletion", "/contact", "/status"];

  test("no invite gate, no 'verified' adults, no availability feature", async ({ page }) => {
    for (const route of ROUTES) {
      await page.goto(route);
      const text = (await page.locator("main").innerText()).toLowerCase();
      expect(text, route).not.toContain("by invite");
      // "invite-only" is allowed: it is a real Covey and plan join mode.
      expect(text, route).not.toMatch(/ios (launch|app is rolling out)/);
      expect(text, route).not.toContain("adults, verified");
      expect(text, route).not.toContain("everyone free");
    }
  });

  test("the App Store listing is named and claimed live", async ({ page }) => {
    await page.goto("/support");
    const text = await page.locator("main").innerText();
    expect(text).toContain("Covey: Do It Together");
    expect(text).toContain("is on the App Store");
    expect(text).not.toContain("coming soon to the App Store");
  });

  test("/links shows Apple's badge linking to the live listing", async ({ page }) => {
    await page.goto("/links");
    const badge = page.locator("a.store-badge");
    await expect(badge).toHaveAttribute("href", "https://apps.apple.com/us/app/covey-do-it-together/id6841183057");
    await expect(page.locator("main")).not.toContainText("Coming soon to");
  });

  test("/deletion names the in-app path and the photo window", async ({ page }) => {
    await page.goto("/deletion");
    const text = await page.locator("main").innerText();
    expect(text).toContain("Profile → Settings → Account → Delete account");
    expect(text).toContain("24 hours");
  });
});

test.describe("legal documents (App Store audit F-01)", () => {
  for (const route of ["/privacy", "/terms"]) {
    test(`${route} has no drafting notes and carries version 2026-10-15`, async ({ page }) => {
      await page.goto(route);
      const text = await page.locator("article.legal-doc").innerText();
      expect(text).not.toMatch(/TO BE (CONFIRMED|VERIFIED|COMPLETED)|OUTSTANDING|\[|\]/);
      expect(text).toContain("Version: 2026-10-15");
      expect(text).not.toContain("Netlify");
    });
  }
});
