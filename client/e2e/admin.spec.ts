import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { adminBase, mockApi, useTheme } from "./mock-api";

const base = adminBase();
const pages = ["", "/clients", "/customers", "/transactions", "/presets"];

const toast = (page: Page, text: string) => page.getByRole("region", { name: /Notifications/ }).getByText(text);

async function open(page: Page, path = "") {
  await page.goto(base + path);
  await expect(page.locator("main")).toBeVisible();
}

test.describe("signed out", () => {
  test("sends you to the sign-in page", async ({ page }) => {
    await mockApi(page, { signedIn: false });
    await page.goto(base);
    await expect(page).toHaveURL(new RegExp(`${base}/login$`));
    await expect(page.locator("#email")).toBeVisible();
  });
});

test.describe("overview", () => {
  test.beforeEach(async ({ page }) => {
    await mockApi(page);
    await open(page);
  });

  test("shows the key numbers from the panel and payments", async ({ page }) => {
    const numbers = page.getByRole("region", { name: "Key numbers" });
    await expect(numbers).toContainText("Online now3of 7 turned on");
    await expect(numbers).toContainText("Active clients48 clients in total");
    await expect(numbers).toContainText("LKR 750");
    await expect(numbers).toContainText("+50% on last month");
    await expect(numbers).toContainText("Waiting for paymentLKR 5001 unpaid");
  });

  test("lists the clients that need attention, most urgent first", async ({ page }) => {
    const list = page.getByRole("region", { name: "Needs attention" }).getByRole("listitem");
    await expect(list).toHaveCount(4);
    await expect(list.nth(0)).toContainText("nimal");
    await expect(list.nth(0)).toContainText("Out of data");
    await expect(list.nth(1)).toContainText("hasitha");
    await expect(page.getByRole("region", { name: "Needs attention" })).toContainText("chamara");
    await expect(page.getByRole("link", { name: /Overview/ }).first()).toContainText("4");
  });

  test("the revenue chart reads out the month under the pointer", async ({ page }) => {
    const chart = page.getByRole("region", { name: "Revenue" });
    await expect(chart.getByText("LKR 750", { exact: true }).first()).toBeVisible();
    const bars = chart.getByRole("button");
    await expect(bars).toHaveCount(12);
    await bars.nth(10).hover();
    await expect(chart.getByText("LKR 500", { exact: true }).first()).toBeVisible();
  });

  test("shows the server's health", async ({ page }) => {
    const server = page.getByRole("region", { name: "Server" });
    await expect(server).toContainText("Running");
    await expect(server).toContainText("23% of 4 cores");
    await expect(server).toContainText("41d 6h");
  });

  test("an attention row opens that client", async ({ page }) => {
    await page.getByRole("region", { name: "Needs attention" }).getByRole("link", { name: /hasitha/ }).click();
    await expect(page).toHaveURL(/clients\?c=hasitha/);
    await expect(page.getByRole("complementary", { name: "Client details" })).toContainText("hasitha");
  });
});

test.describe("clients", () => {
  test.beforeEach(async ({ page }) => {
    await mockApi(page);
    await open(page, "/clients");
    await expect(page.getByRole("tab", { name: /All/ })).toContainText("8");
  });

  test("lists each client once, even when it is on two inbounds", async ({ page }) => {
    await expect(page.locator("table tbody tr")).toHaveCount(8);
    await expect(page.locator("table tbody tr", { hasText: "chamara" })).toHaveCount(1);
  });

  test("tabs filter the list and show counts", async ({ page }) => {
    const counts: [RegExp, number][] = [[/Needs attention/, 4], [/Online/, 3], [/Not started/, 1], [/Ended/, 2], [/Turned off/, 1]];
    for (const [name, n] of counts) {
      const tab = page.getByRole("tab", { name });
      await expect(tab).toContainText(String(n));
      await tab.click();
      await expect(tab).toHaveAttribute("aria-selected", "true");
      await expect(page.locator("table tbody tr")).toHaveCount(n);
    }
  });

  test("search matches names, customers and comments, and / focuses it", async ({ page }) => {
    await page.locator("body").press("/");
    const search = page.getByRole("textbox", { name: "Search clients" });
    await expect(search).toBeFocused();
    await search.fill("perera");
    await expect(page.locator("table tbody tr")).toHaveCount(1);
    await expect(page.locator("table tbody tr")).toContainText("nimal");
    await search.fill("office");
    await expect(page.locator("table tbody tr")).toContainText("amaya");
    await search.fill("nobody-here");
    await expect(page.getByText("No client matches")).toBeVisible();
  });

  test("the inbound filter and sorting work", async ({ page }) => {
    await page.getByRole("combobox", { name: "Inbound" }).click();
    await page.getByRole("option", { name: "WebSocket" }).click();
    await expect(page.locator("table tbody tr")).toHaveCount(2);
    await page.getByRole("combobox", { name: "Inbound" }).click();
    await page.getByRole("option", { name: "All inbounds" }).click();
    await page.getByRole("combobox", { name: "Sort by" }).click();
    await page.getByRole("option", { name: "Name" }).click();
    await expect(page.locator("table tbody tr").first()).toContainText("amaya");
  });

  test("clicking a client shows its details beside the list", async ({ page }) => {
    await page.locator("table tbody tr", { hasText: "dilini" }).click();
    const detail = page.getByRole("complementary", { name: "Client details" });
    await expect(detail).toContainText("dilini");
    await expect(detail).toContainText("Dilini K");
    await expect(detail).toContainText("of 300 GB");
    await detail.getByRole("button", { name: "Close details" }).click();
    await expect(detail).toHaveCount(0);
  });

  test("renew needs a linked customer", async ({ page }) => {
    await page.locator("table tbody tr", { hasText: "amaya" }).click();
    const detail = page.getByRole("complementary", { name: "Client details" });
    await expect(detail.getByRole("button", { name: "Renew", exact: true })).toBeDisabled();
    await expect(detail).toContainText("Link to a customer");
    await page.locator("table tbody tr", { hasText: "chamara" }).click();
    await detail.getByRole("button", { name: "Renew", exact: true }).click();
    await expect(page.getByRole("dialog")).toContainText(/Renew/);
  });

  test("turning clients off asks first, then updates each one on the panel", async ({ page }) => {
    const calls = await mockApi(page);
    await page.getByRole("checkbox", { name: "Select dilini" }).click();
    await page.getByRole("checkbox", { name: "Select ravindu" }).click();
    const bar = page.getByRole("region", { name: "Selected clients" });
    await expect(bar).toContainText("2 selected");
    await bar.getByRole("button", { name: "Turn off" }).click();
    const confirm = page.getByRole("alertdialog");
    await expect(confirm).toContainText("Turn off 2 clients?");
    await confirm.getByRole("button", { name: "Turn off" }).click();
    await expect(toast(page, "2 clients turned off")).toBeVisible();
    const updates = calls.filter((c) => c.path === "/admin/client/update");
    expect(updates.map((u) => u.body)).toEqual([
      { email: "dilini", enable: false },
      { email: "ravindu", enable: false },
    ]);
    await expect(bar).toHaveCount(0);
  });

  test("cancelling the confirmation changes nothing", async ({ page }) => {
    const calls = await mockApi(page);
    await page.getByRole("button", { name: "Actions for nimal" }).click();
    await page.getByRole("menuitem", { name: "Turn off" }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Cancel" }).click();
    expect(calls.filter((c) => c.path === "/admin/client/update")).toHaveLength(0);
  });

  test("sync asks the server to match customers with the panel", async ({ page }) => {
    const calls = await mockApi(page);
    await page.getByRole("button", { name: "Sync" }).click();
    await expect(toast(page, "8 clients matched.")).toBeVisible();
    expect(calls.some((c) => c.method === "POST" && c.path === "/admin/client/sync")).toBe(true);
  });

  test("a client link from elsewhere opens its details", async ({ page }) => {
    await open(page, "/clients?c=amaya");
    await expect(page.getByRole("complementary", { name: "Client details" })).toContainText("amaya");
  });
});

test.describe("shell", () => {
  test.beforeEach(async ({ page }) => {
    await mockApi(page);
  });

  test("Ctrl K finds a client and opens it", async ({ page }) => {
    await open(page);
    await page.keyboard.press("Control+k");
    const dialog = page.getByRole("dialog");
    await dialog.getByRole("combobox").fill("hasitha");
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/clients\?c=hasitha/);
    await expect(page.getByRole("complementary", { name: "Client details" })).toContainText("hasitha");
  });

  test("the sidebar moves between pages", async ({ page }) => {
    await open(page);
    const nav = page.getByRole("navigation", { name: "Admin" }).first();
    for (const [name, path] of [["Clients", "/clients"], ["Customers", "/customers"], ["Payments", "/transactions"], ["Plans", "/presets"], ["Overview", ""]] as const) {
      await nav.getByRole("link", { name: new RegExp(`^${name}`) }).click();
      await expect(page).toHaveURL(new RegExp(`${base}${path}$`));
      await expect(nav.getByRole("link", { name: new RegExp(`^${name}`) })).toHaveAttribute("aria-current", "page");
    }
  });

  test("the theme switch changes and remembers the theme", async ({ page }) => {
    await useTheme(page, "light");
    await open(page);
    await expect(page.locator("html")).not.toHaveClass(/dark/);
    await page.getByRole("radio", { name: "Dark" }).click();
    await expect(page.locator("html")).toHaveClass(/dark/);
    await page.reload();
    await expect(page.locator("html")).toHaveClass(/dark/);
  });

  test("no page uses the middle dot", async ({ page }) => {
    for (const path of pages) {
      await open(page, path);
      await page.waitForLoadState("networkidle");
      expect(await page.locator("body").innerText(), `page ${path || "/"}`).not.toContain("·");
    }
  });
});

for (const theme of ["light", "dark"] as const) {
  test.describe(`accessibility, ${theme}`, () => {
    for (const path of pages) {
      test(`${path || "overview"} has no serious problems`, async ({ page }) => {
        await mockApi(page);
        await useTheme(page, theme);
        await open(page, path);
        await page.waitForLoadState("networkidle");
        const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).exclude("nextjs-portal").analyze();
        const serious = result.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
        expect(serious.map((v) => `${v.id}: ${v.nodes.slice(0, 3).map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
      });
    }
  });
}

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

  test.beforeEach(async ({ page }) => {
    await mockApi(page);
  });

  test("no page scrolls sideways", async ({ page }) => {
    for (const path of pages) {
      await open(page, path);
      await page.waitForLoadState("networkidle");
      const width = await page.evaluate(() => document.documentElement.scrollWidth);
      expect(width, `page ${path || "/"}`).toBeLessThanOrEqual(390);
    }
  });

  test("the bottom bar and More sheet reach every page", async ({ page }) => {
    await open(page);
    const bar = page.getByRole("navigation", { name: "Admin" }).last();
    await bar.getByRole("link", { name: "Clients" }).tap();
    await expect(page).toHaveURL(/\/clients$/);
    await bar.getByRole("button", { name: "More" }).tap();
    await page.getByRole("navigation", { name: "More" }).getByRole("link", { name: /Plans/ }).tap();
    await expect(page).toHaveURL(/\/presets$/);
  });

  test("tapping a client opens its details full screen", async ({ page }) => {
    await open(page, "/clients");
    await page.getByRole("button", { name: /^Online chamara/ }).tap();
    const sheet = page.getByRole("dialog");
    await expect(sheet).toContainText("Chamara Silva");
    await expect(sheet.getByRole("button", { name: "Renew", exact: true })).toBeEnabled();
    await sheet.getByRole("button", { name: "Close details" }).tap();
    await expect(sheet).toHaveCount(0);
  });
});
