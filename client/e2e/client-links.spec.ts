import { expect, test, type Page } from "@playwright/test";
import { adminBase, mockApi } from "./mock-api";

// Customers are linked to panel clients by the panel's record id, payments
// belong to a client, and the usage page takes private links.
const base = adminBase();

async function clients(page: Page) {
  await page.goto(`${base}/clients`);
  await expect(page.locator("table tbody tr")).toHaveCount(8);
}

async function menu(page: Page, name: string, item: string | RegExp) {
  await page.getByRole("button", { name: `Actions for ${name}` }).click();
  await page.getByRole("menuitem", { name: item }).click();
  return page.getByRole("dialog");
}

test("linking sends the panel's record id, not the credential", async ({ page }) => {
  const calls = await mockApi(page);
  await clients(page);
  const dialog = await menu(page, "amaya", /Link to a customer/);
  await dialog.getByRole("combobox").click();
  await page.getByRole("option", { name: /Dilini K/ }).click();
  await dialog.getByRole("button", { name: "Link customer" }).click();
  await expect
    .poll(() => calls.find((c) => c.method === "POST" && c.path === "/admin/client/link")?.body)
    .toEqual({ clientId: 15, clientEmail: "amaya", customerId: "cust-dilini" });
});

test("payments opened from a client show and record that client's payments", async ({ page }) => {
  const calls = await mockApi(page);
  await clients(page);
  const dialog = await menu(page, "chamara", "Payments");
  await expect.poll(() => calls.find((c) => c.path === "/admin/payments/cust-chamara")?.query).toEqual({ client: "chamara" });
  await expect(dialog).toContainText("LKR 250");

  await dialog.getByRole("button", { name: "Record a payment" }).click();
  const form = page.getByRole("dialog").last();
  await form.getByLabel(/Amount/).fill("500");
  await form.getByRole("button", { name: /Save|Record/ }).last().click();
  await expect
    .poll(() => calls.find((c) => c.method === "POST" && c.path === "/admin/payments")?.body)
    .toMatchObject({ amountPaid: 500, customerId: "cust-chamara", clientEmail: "chamara" });
});

test("the usage link given to a customer is private", async ({ page }) => {
  await mockApi(page);
  await clients(page);
  const dialog = await menu(page, "nimal", "Connection link and QR");
  await expect(dialog).toContainText("/usage?u=subnimal");
  await expect(dialog).not.toContainText("/usage?u=nimal");
});

test.describe("the link copy report", () => {
  const report = {
    matchedByCredential: 5,
    matchedByName: 1,
    conflicts: [{ client: "amaya", customers: [{ id: "cust-a", name: "Amaya P" }, { id: "cust-b", name: "Amaya S" }] }],
    missingClients: [{ client: "old-phone", customer: { id: "cust-c", name: "Ruwan" } }],
    paymentsLinked: 12,
    paymentsLeftOnCustomer: 2,
    ranAt: "2026-12-19T08:00:00Z",
  };

  test("asks for a decision on each conflict, and Link opens that client", async ({ page }) => {
    await mockApi(page, { linkReport: report });
    await clients(page);
    const notice = page.getByRole("status").filter({ hasText: "Customer links were moved" });
    await expect(notice).toContainText("1 client needs a customer picked");
    await expect(notice).toContainText("1 old link points to clients no longer on the panel");
    await notice.getByRole("button", { name: "Review" }).click();
    const review = page.getByRole("dialog");
    await expect(review).toContainText("Amaya P or Amaya S");
    await expect(review).toContainText("old-phone");
    await review.getByRole("button", { name: "Link" }).click();
    await expect(page.getByRole("dialog")).toContainText("Who amaya belongs to");
  });

  test("stays hidden once dismissed", async ({ page }) => {
    await mockApi(page, { linkReport: report });
    await clients(page);
    await page.getByRole("button", { name: "Dismiss" }).click();
    await page.reload();
    await expect(page.locator("table tbody tr")).toHaveCount(8);
    await expect(page.getByText("Customer links were moved")).toHaveCount(0);
  });

  test("is not shown when nothing needs a decision", async ({ page }) => {
    await mockApi(page, { linkReport: { ...report, conflicts: [], missingClients: [] } });
    await clients(page);
    await expect(page.getByText("Customer links were moved")).toHaveCount(0);
  });
});

test.describe("usage page", () => {
  test("a private link shows the name, never the code, and is remembered", async ({ page }) => {
    const calls = await mockApi(page);
    await page.goto("/usage?u=subdilini");
    await expect(page.getByRole("textbox", { name: "Username" })).toHaveValue("dilini");
    expect(calls.some((c) => c.path === "/external/getUsage/subdilini")).toBe(true);
    await expect(page).toHaveURL(/\/usage$/);
    expect(await page.evaluate(() => localStorage.getItem("nextune_usage_link"))).toBe("subdilini");

    // Back later: the same link is used again, and Refresh uses it too.
    await page.goto("/usage");
    await expect(page.getByRole("textbox", { name: "Username" })).toHaveValue("dilini");
    await page.getByRole("button", { name: "Refresh" }).click();
    await expect.poll(() => calls.filter((c) => c.path === "/external/getUsage/subdilini").length).toBe(3);
    expect(calls.some((c) => c.path === "/external/getUsage/dilini")).toBe(false);
  });

  test("old links with the name still work", async ({ page }) => {
    await mockApi(page);
    await page.goto("/usage?u=chamara");
    await expect(page.getByRole("textbox", { name: "Username" })).toHaveValue("chamara");
    expect(await page.evaluate(() => localStorage.getItem("nextune_usage_link"))).toBeNull();
  });

  test("a link that no longer works says so", async ({ page }) => {
    await mockApi(page);
    await page.goto("/usage?u=gone-code");
    await expect(page.getByRole("alertdialog")).toContainText("This link doesn't work anymore");
    await expect(page.getByRole("textbox", { name: "Username" })).toHaveValue("");
  });
});
