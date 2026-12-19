import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { adminBase, mockApi, useTheme } from "./mock-api";

const base = adminBase();

async function open(page: Page, path: string) {
  await page.goto(base + path);
  await expect(page.locator("main")).toBeVisible();
}

const put = (calls: Awaited<ReturnType<typeof mockApi>>, path: string) => calls.filter((c) => c.method === "PUT" && c.path === path).map((c) => c.body);

test.describe("setup guides list", () => {
  test("shows every device and app, hidden ones marked", async ({ page }) => {
    await mockApi(page);
    await open(page, "/guides");
    await expect(page.getByRole("heading", { name: "Setup guides", level: 1 })).toBeVisible();
    const android = page.getByRole("region", { name: "Android" });
    await expect(android.getByRole("listitem")).toHaveCount(2);
    await expect(android.getByRole("listitem").filter({ hasText: "v2rayNG" })).toContainText("Our pick");
    await expect(android.getByRole("listitem").filter({ hasText: "Draft App" })).toContainText("Hidden");
    await expect(page.getByRole("region", { name: "Problems on every guide" })).toContainText("No website opens");
    await expect(page.getByRole("navigation", { name: "Admin" }).first().getByRole("link", { name: "Setup guides" })).toHaveAttribute("aria-current", "page");
  });

  test("moves a device up", async ({ page }) => {
    const calls = await mockApi(page);
    await open(page, "/guides");
    await page.getByRole("button", { name: "Move Windows up" }).click();
    await expect.poll(() => put(calls, "/admin/guides/order")).toEqual([{ devices: ["dev-windows", "dev-android"] }]);
    await expect(page.locator("main section h2").first()).toHaveText("Windows");
  });

  test("hides an app, sending the whole guide back", async ({ page }) => {
    const calls = await mockApi(page);
    await open(page, "/guides");
    await page.getByRole("button", { name: "Actions for v2rayNG on Android" }).click();
    await page.getByRole("menuitem", { name: "Hide from site" }).click();
    await expect.poll(() => put(calls, "/admin/guides/apps/app-v2rayng").length).toBe(1);
    const body = put(calls, "/admin/guides/apps/app-v2rayng")[0] as Record<string, unknown>;
    expect(body.published).toBe(false);
    expect(body.name).toBe("v2rayNG");
    expect(body).toHaveProperty("connectSteps");
    await expect(page.getByRole("region", { name: "Android" }).getByRole("listitem").filter({ hasText: "v2rayNG" })).toContainText("Hidden");
  });

  test("adds a device, making the address from the name", async ({ page }) => {
    const calls = await mockApi(page);
    await open(page, "/guides");
    await page.getByRole("button", { name: "New device" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Name").fill("Smart TV");
    await expect(dialog.getByLabel("Address")).toHaveValue("smart-tv");
    await dialog.getByRole("button", { name: "Add device" }).click();
    await expect(page.getByRole("region", { name: "Smart TV" })).toBeVisible();
    expect(calls.find((c) => c.method === "POST" && c.path === "/admin/guides/devices")?.body).toEqual({ name: "Smart TV", slug: "smart-tv", short: "", published: true });
  });

  test("deleting an app waits, then deletes", async ({ page }) => {
    const calls = await mockApi(page);
    await open(page, "/guides");
    await page.getByRole("button", { name: "Actions for NetMod Client on Windows" }).click();
    await page.getByRole("menuitem", { name: "Delete" }).click();
    const confirm = page.getByRole("alertdialog");
    await expect(confirm.getByRole("button", { name: /Delete/ })).toBeDisabled();
    await expect(confirm.getByRole("button", { name: "Delete", exact: true })).toBeEnabled({ timeout: 5000 });
    await confirm.getByRole("button", { name: "Delete", exact: true }).click();
    await expect(page.getByRole("region", { name: "Windows" })).toContainText("No apps yet");
    expect(calls.some((c) => c.method === "DELETE" && c.path === "/admin/guides/apps/app-netmod")).toBe(true);
  });

  test("edits the problems shared by every guide", async ({ page }) => {
    const calls = await mockApi(page);
    await open(page, "/guides");
    await page.getByRole("region", { name: "Problems on every guide" }).getByRole("button", { name: "Edit" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByRole("button", { name: "Add a problem" }).click();
    await dialog.getByLabel("What goes wrong").nth(1).fill("Slow at night");
    await dialog.getByLabel("How to fix it").nth(1).fill("Try another app.");
    await dialog.getByRole("button", { name: "Save problems" }).click();
    await expect.poll(() => put(calls, "/admin/guides/problems")).toEqual([
      { problems: [{ problem: "No website opens", solution: "Check your plan on the usage page." }, { problem: "Slow at night", solution: "Try another app." }] },
    ]);
  });
});

test.describe("guide editor", () => {
  test("edits a guide: renames it, adds a step and saves", async ({ page }) => {
    const calls = await mockApi(page);
    await open(page, "/guides/app-v2rayng");
    await expect(page.getByRole("heading", { name: "Edit v2rayNG" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Save" })).toBeDisabled();
    await page.getByLabel("Name").fill("v2rayNG Pro");
    // An existing guide keeps its address when renamed.
    await expect(page.getByLabel("Address")).toHaveValue("v2rayng");
    const connect = page.getByRole("region", { name: "Part 2: add the link and connect" });
    await connect.getByRole("button", { name: "Add a step" }).click();
    await connect.getByLabel("Title").nth(2).fill("Connect");
    await connect.getByLabel("What to do").nth(2).fill("Tap the round button.");
    await expect(page.getByText("Unsaved changes")).toBeVisible();
    await page.getByRole("button", { name: "Save" }).click();
    await expect(page.getByText("All changes saved")).toBeVisible();
    const body = put(calls, "/admin/guides/apps/app-v2rayng")[0] as { name: string; slug: string; connectSteps: { title: string }[] };
    expect(body.name).toBe("v2rayNG Pro");
    expect(body.slug).toBe("v2rayng");
    expect(body.connectSteps.map((s) => s.title)).toEqual(["Copy your link", "Import it", "Connect"]);
  });

  test("reorders steps", async ({ page }) => {
    const calls = await mockApi(page);
    await open(page, "/guides/app-v2rayng");
    await page.getByRole("button", { name: "Move Step 3 up" }).click();
    await page.getByRole("button", { name: "Save" }).click();
    await expect(page.getByText("All changes saved")).toBeVisible();
    const body = put(calls, "/admin/guides/apps/app-v2rayng")[0] as { connectSteps: { title: string }[] };
    expect(body.connectSteps.map((s) => s.title)).toEqual(["Import it", "Copy your link"]);
  });

  test("a new app is checked before it is sent, then opens for editing", async ({ page }) => {
    const calls = await mockApi(page);
    await open(page, "/guides/new?device=dev-windows");
    await expect(page.getByRole("combobox", { name: "Device" })).toContainText("Windows");
    await page.getByRole("button", { name: "Add app" }).click();
    await expect(page.getByText("Give the app a name.").first()).toBeVisible();
    expect(calls.some((c) => c.method === "POST" && c.path === "/admin/guides/apps")).toBe(false);

    await page.getByLabel("Name").fill("Hiddify");
    await expect(page.getByLabel("Address")).toHaveValue("hiddify");
    await page.getByLabel("Summary").fill("Free and open source.");
    await page.getByRole("button", { name: "Add a download" }).click();
    await page.getByLabel("Button text").fill("Download");
    await page.getByLabel("Link", { exact: true }).fill("https://example.com/hiddify");
    await page.getByRole("button", { name: "Add app" }).click();
    await expect(page).toHaveURL(new RegExp(`${base}/guides/app-new$`));
    const body = calls.find((c) => c.method === "POST" && c.path === "/admin/guides/apps")?.body as Record<string, unknown>;
    expect(body).toMatchObject({ deviceId: "dev-windows", name: "Hiddify", slug: "hiddify", summary: "Free and open source.", downloads: [{ label: "Download", url: "https://example.com/hiddify" }] });
  });

  test("an address already used on the device is refused", async ({ page }) => {
    await mockApi(page);
    await open(page, "/guides/new?device=dev-android");
    await page.getByLabel("Name").fill("v2rayNG");
    await expect(page.getByText("Another Android guide uses this address.")).toBeVisible();
  });

  test("uploads a logo", async ({ page }) => {
    const calls = await mockApi(page);
    await open(page, "/guides/app-netmod");
    const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
    await page.getByLabel("Logo", { exact: true }).setInputFiles({ name: "logo.png", mimeType: "image/png", buffer: png });
    await expect.poll(() => calls.some((c) => c.method === "POST" && c.path === "/admin/guides/images")).toBe(true);
    await page.getByRole("button", { name: "Save" }).click();
    await expect(page.getByText("All changes saved")).toBeVisible();
    expect((put(calls, "/admin/guides/apps/app-netmod")[0] as { logo: string }).logo).toBe("/api/guides/images/abc123.png");
  });
});

for (const theme of ["light", "dark"] as const) {
  for (const path of ["/guides", "/guides/app-v2rayng"]) {
    test(`${path} is accessible in ${theme}`, async ({ page }) => {
      await mockApi(page);
      await useTheme(page, theme);
      await open(page, path);
      await page.waitForLoadState("networkidle");
      const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).exclude("nextjs-portal").analyze();
      const serious = result.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
      expect(serious.map((v) => `${v.id}: ${v.nodes.slice(0, 3).map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
    });
  }
}

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  test("the guide pages fit the screen", async ({ page }) => {
    await mockApi(page);
    for (const path of ["/guides", "/guides/app-v2rayng", "/guides/new"]) {
      await open(page, path);
      await page.waitForLoadState("networkidle");
      expect(await page.evaluate(() => document.documentElement.scrollWidth), path).toBeLessThanOrEqual(390);
    }
  });
});
