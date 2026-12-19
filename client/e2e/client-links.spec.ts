import { expect, test, type Page } from "@playwright/test";
import { adminBase, mockApi, PING_HOST } from "./mock-api";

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

  test("a typed username is sent as typed, capitals included", async ({ page }) => {
    const calls = await mockApi(page);
    await page.goto("/usage");
    await page.getByRole("textbox", { name: "Username" }).fill("Nimal-Phone");
    await page.getByRole("button", { name: "Check" }).click();
    await expect.poll(() => calls.some((c) => c.path === "/external/getUsage/Nimal-Phone")).toBe(true);
  });

  const server = (page: Page) => page.getByRole("definition").filter({ hasText: /ms|checks/ });

  test("a quick, steady connection says there are no problems", async ({ page }) => {
    await mockApi(page);
    await page.goto("/usage?u=subdilini");
    await expect(page.getByText(/^No problems right now\. Ping \d+ ms\.$/)).toBeVisible({ timeout: 10_000 });
  });

  test("the check goes straight to the server's own address, not through the site", async ({ page }) => {
    const calls = await mockApi(page);
    await page.goto("/usage?u=subdilini");
    await expect(page.getByText(/^No problems right now\. Ping \d+ ms\.$/)).toBeVisible({ timeout: 10_000 });
    const pings = calls.filter((c) => c.path === "/ping");
    expect(pings.length).toBe(21);
    expect(pings.every((c) => c.host === PING_HOST)).toBe(true);
  });

  test("when that address can't be reached, the check goes through the site instead", async ({ page }) => {
    const calls = await mockApi(page, { pingHostDown: true });
    await page.goto("/usage?u=subdilini");
    await expect(page.getByText(/^No problems right now\. Ping \d+ ms\.$/)).toBeVisible({ timeout: 10_000 });
    const site = new URL(page.url()).host;
    const pings = calls.filter((c) => c.path === "/ping");
    expect(pings.filter((c) => c.host === PING_HOST)).toHaveLength(1);
    expect(pings.filter((c) => c.host === site)).toHaveLength(21);
  });

  test("a high ping says it is slow, against the usual ping", async ({ page }) => {
    await mockApi(page, { ping: () => 200 });
    await page.goto("/usage?u=subdilini");
    await expect(page.getByText("Slow right now")).toBeVisible({ timeout: 15_000 });
    await expect(server(page)).toContainText("usually 40 to 60");
  });

  test("requests that never come back say it is losing data", async ({ page }) => {
    await mockApi(page, { ping: (n) => (n % 3 === 0 ? "drop" : 0) });
    await page.goto("/usage?u=subdilini");
    await expect(page.getByText("Losing data")).toBeVisible({ timeout: 15_000 });
    await expect(server(page)).toContainText("of 20 checks didn't come back");
    await expect(page.getByRole("button", { name: "Test again" })).toBeVisible();
  });

  test("a ping that jumps around says it is unstable", async ({ page }) => {
    await mockApi(page, { ping: (n) => (n % 2 ? 0 : 120) });
    await page.goto("/usage?u=subdilini");
    await expect(page.getByText("Unstable")).toBeVisible({ timeout: 15_000 });
    await expect(server(page)).toContainText("Ping jumps between");
  });

  test("after a test, Test again waits out a short cooldown", async ({ page }) => {
    await mockApi(page);
    await page.goto("/usage?u=subdilini");
    const again = page.getByRole("button", { name: /^Test again in \d+s$/ });
    await expect(again).toBeVisible({ timeout: 10_000 });
    await expect(again).toBeDisabled();
  });

  test("when the server says too many tests, the page says so instead of a ping", async ({ page }) => {
    await mockApi(page, { ping: (n) => (n >= 3 ? "limit" : 0) });
    await page.goto("/usage?u=subdilini");
    await expect(page.getByText(/^Too many tests from your connection/)).toBeVisible({ timeout: 10_000 });
    await expect(page.getByText(/Ping \d+ ms/)).toHaveCount(0);
    await expect(page.getByRole("button", { name: /^Test again in (4[0-2]|3\d)s$/ })).toBeDisabled();
  });

  test("a link that no longer works says so", async ({ page }) => {
    await mockApi(page);
    await page.goto("/usage?u=gone-code");
    await expect(page.getByRole("alertdialog")).toContainText("This link doesn't work anymore");
    await expect(page.getByRole("textbox", { name: "Username" })).toHaveValue("");
  });
});
