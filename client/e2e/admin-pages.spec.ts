import { expect, test, type Page } from "@playwright/test";
import { adminBase, mockApi } from "./mock-api";

const base = adminBase();

async function open(page: Page, path: string) {
  await page.goto(base + path);
  await expect(page.locator("main")).toBeVisible();
}

test("the admin uses its own typeface, also in dialogs", async ({ page }) => {
  await mockApi(page);
  await open(page, "");
  const font = await page.evaluate(() => getComputedStyle(document.body).fontFamily);
  expect(font).toMatch(/geist/i);
});

test.describe("client dialogs", () => {
  test.beforeEach(async ({ page }) => {
    await mockApi(page);
    await open(page, "/clients");
    await expect(page.locator("table tbody tr")).toHaveCount(8);
  });

  const menu = async (page: Page, name: string, item: string | RegExp) => {
    await page.getByRole("button", { name: `Actions for ${name}` }).click();
    await page.getByRole("menuitem", { name: item }).click();
    return page.getByRole("dialog");
  };

  test("new client opens with the inbound picker", async ({ page }) => {
    await page.getByRole("button", { name: "New client" }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByRole("heading", { name: "New client" })).toBeVisible();
    await expect(dialog.getByRole("combobox", { name: "Inbound" })).toContainText("Reality");
    await expect(dialog.getByText("Also add to")).toBeVisible();
    // The main inbound is never offered again as an extra one.
    await expect(dialog.getByRole("checkbox", { name: /WebSocket/ })).toBeVisible();
    await expect(dialog.getByRole("checkbox", { name: /Reality/ })).toHaveCount(0);
  });

  test("?new=1 opens the new client dialog", async ({ page }) => {
    await open(page, "/clients?new=1");
    await expect(page.getByRole("dialog").getByRole("heading", { name: "New client" })).toBeVisible();
  });

  test("edit, links, payments and delete open for the right client", async ({ page }) => {
    let dialog = await menu(page, "nimal", "Edit");
    await expect(dialog.getByRole("heading", { name: "Edit nimal" })).toBeVisible();
    await page.keyboard.press("Escape");

    dialog = await menu(page, "nimal", "Connection link and QR");
    await expect(dialog.getByRole("heading", { name: "Links for nimal" })).toBeVisible();
    await page.keyboard.press("Escape");

    dialog = await menu(page, "chamara", "Payments");
    await expect(dialog).toContainText("Chamara Silva");
    await page.keyboard.press("Escape");

    await page.getByRole("button", { name: "Actions for amaya" }).click();
    await page.getByRole("menuitem", { name: "Delete" }).click();
    const confirm = page.getByRole("alertdialog");
    await expect(confirm.getByRole("heading", { name: "Delete amaya?" })).toBeVisible();
    // The delete button waits a few seconds before it can be pressed.
    await expect(confirm.getByRole("button", { name: /Delete/ })).toBeDisabled();
  });

  test("renew shows the saved plans with prices", async ({ page }) => {
    const dialog = await menu(page, "chamara", "Renew");
    await expect(dialog.getByRole("heading", { name: "Renew chamara" })).toBeVisible();
    await expect(dialog).toContainText("Basic");
    await expect(dialog).toContainText("LKR 500");
  });
});

test.describe("customers", () => {
  test("lists customers and opens one with its clients and payments", async ({ page }) => {
    await mockApi(page);
    await open(page, "/customers");
    const rows = page.getByRole("region", { name: "Customer list" }).locator("tbody tr");
    await expect(rows).toHaveCount(2);
    await rows.filter({ hasText: "Chamara Silva" }).click();
    const drawer = page.getByRole("dialog");
    await expect(drawer).toContainText("Total paid");
    await expect(drawer).toContainText("LKR 750");
    await drawer.getByRole("link", { name: /chamara/ }).first().click();
    await expect(page).toHaveURL(/clients\?c=chamara/);
  });
});

test.describe("payments", () => {
  test("shows totals and marks an unpaid payment as paid", async ({ page }) => {
    const calls = await mockApi(page);
    await open(page, "/transactions");
    const totals = page.getByRole("region", { name: "Totals for this list" });
    await expect(totals).toContainText("LKR 1,250");
    await expect(totals).toContainText("LKR 500");
    await page.getByRole("button", { name: "Actions for the payment from Pasan" }).click();
    await page.getByRole("menuitem", { name: "Mark as paid" }).click();
    await expect.poll(() => calls.find((c) => c.method === "PUT" && c.path === "/admin/payments/pay3")?.body).toEqual({ status: "PAID" });
  });
});

test.describe("plans", () => {
  test("lists plans and turns one off", async ({ page }) => {
    const calls = await mockApi(page);
    await open(page, "/presets");
    const list = page.getByRole("region", { name: "Plan list" });
    await expect(list.locator("tbody tr")).toHaveCount(2);
    await page.getByRole("button", { name: "Actions for Pro" }).click();
    await page.getByRole("menuitem", { name: "Turn off" }).click();
    await expect.poll(() => calls.find((c) => c.method === "PUT" && c.path === "/admin/presets/p2")?.body).toEqual({ isActive: false });
    await expect(list.locator("tbody tr", { hasText: "Pro" })).toContainText("Off");
  });
});
