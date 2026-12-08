import { expect, test, type Page } from "@playwright/test";
import { createPrismaClient } from "@fena/db";

const addCable = (page: Page) =>
  page.locator('[data-slot="card"]').filter({ hasText: "USB-C Cable" }).getByRole("button", { name: /^Add/ });

/** Signs in as a demo customer, adds `quantity` USB-C cables and places the order. */
async function placeCableOrder(page: Page, email: string, quantity: number) {
  await page.goto("/");
  await page.getByRole("button", { name: email }).click();
  await page.getByRole("button", { name: "Continue" }).click();
  const cable = addCable(page);
  for (let i = 0; i < quantity; i++) await cable.click();
  await page.getByRole("button", { name: "Place order" }).click();
  await expect(page).toHaveURL(/\/orders\/[0-9a-f-]{36}$/);
}

/** The account menu in the header holds the customer's details, counters and "Switch customer". */
const openAccountMenu = (page: Page) => page.getByRole("button", { name: /^Account:/ }).click();

const paymentStatus = (page: Page) => page.getByText(/^(Awaiting payment|Paid)$/).first();
const email = (page: Page) => page.locator("details summary").filter({ hasText: /^Your order/ });

test("happy path: order → pay → confirmation email (ADR-0009)", async ({ page }) => {
  await placeCableOrder(page, "alice@example.com", 2); // even quantity: nothing fails
  await expect(paymentStatus(page)).toHaveText("Awaiting payment");

  await page.getByRole("button", { name: "Pay now" }).click();

  await expect(paymentStatus(page)).toHaveText("Paid");
  await expect(page.getByText("Paid and confirmed")).toBeVisible();
  await expect(email(page)).toContainText("Your order is confirmed");
  await expect(email(page)).toContainText(/Sent$/);
});

test("failures: the request content decides how the simulated providers respond", async ({ page }) => {
  await test.step("declined payment: nothing changes, and the customer can pay again", async () => {
    await placeCableOrder(page, "alice@example.com", 1); // odd quantity: the 1st email attempt will fail
    await page.getByRole("button", { name: "Simulate a declined payment" }).click();

    await expect(page.getByText("The payment was declined.")).toBeVisible();
    await expect(paymentStatus(page)).toHaveText("Awaiting payment");

    await page.getByRole("button", { name: "Pay now" }).click();
    await expect(paymentStatus(page)).toHaveText("Paid");
  });

  await test.step("temporary email failure: retried and delivered; the order is unaffected (R-14, R-15)", async () => {
    await expect(email(page)).toContainText("Sent on try 2");
    await expect(paymentStatus(page)).toHaveText("Paid");
  });

  await test.step("permanent email failure: dead-lettered and shown as not delivered; the order stays confirmed", async () => {
    await openAccountMenu(page);
    await page.getByRole("menuitem", { name: "Switch customer" }).click();
    await placeCableOrder(page, "bounce@example.com", 2);
    await page.getByRole("button", { name: "Pay now" }).click();

    await expect(email(page)).toContainText("Not delivered");
    await expect(paymentStatus(page)).toHaveText("Paid");
  });
});

test("loyalty: the 5th paid order earns a 10% coupon (ADR-0010)", async ({ page }) => {
  await placeCableOrder(page, "dana@example.com", 2); // Dana is seeded with 4 completed orders
  await page.getByRole("button", { name: "Pay now" }).click();
  await expect(page.getByText("Paid and confirmed")).toBeVisible();
  await openAccountMenu(page);
  await expect(page.getByText("5 completed")).toBeVisible(); // the counter is polled, so it updates while the menu is open
  await page.keyboard.press("Escape");

  await page.getByRole("link", { name: "Fena shop" }).click();
  await addCable(page).click();
  const couponNotice = page.getByRole("status").filter({ hasText: "LOYALTY5" });
  await expect(couponNotice).toBeVisible();
  await expect(couponNotice).toContainText("10% off");
  await couponNotice.getByRole("button", { name: "Use it" }).click();

  await expect(page.getByText("Discount (LOYALTY5)")).toBeVisible();
});

test("expiry: an unpaid order closes at its deadline and the page then shows it expired by itself (R-11)", async ({ page }) => {
  await placeCableOrder(page, "brendan@example.com", 2);
  const orderId = page.url().split("/").pop()!;
  await expect(page.getByText(/^Your items are reserved for the next 9 min/)).toBeVisible();

  // Nobody waits 10 minutes in a test: move this order's deadline to 5 s from now, then reopen it.
  const db = createPrismaClient(process.env.E2E_DATABASE_URL);
  try {
    await db.order.update({ where: { id: orderId }, data: { expiresAt: new Date(Date.now() + 5_000) } });
  } finally {
    await db.$disconnect();
  }
  await page.reload();
  await expect(page.getByText(/^Your items are reserved for the next \d s/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Pay now" })).toBeVisible();

  // The browser closes the window at the deadline; the worker's sweep expires the order; polling shows it.
  await expect(page.getByRole("button", { name: "Pay now" })).toBeHidden({ timeout: 10_000 });
  await expect(page.getByText("No payment arrived within 10 minutes")).toBeVisible();
  await expect(page.getByText(/^Expired$/).first()).toBeVisible();
});

test("refund: a paid order goes to refund in progress, then refunded, with a refund email (R-16)", async ({ page }) => {
  await placeCableOrder(page, "charlotte@example.com", 2); // even quantity: the refund provider doesn't fail
  await page.getByRole("button", { name: "Pay now" }).click();
  await expect(page.getByText("Paid and confirmed")).toBeVisible();

  await page.getByRole("button", { name: "Problem with this order?" }).click();
  await page.getByRole("button", { name: "Request a refund" }).click();
  await page.getByRole("button", { name: "Yes, refund" }).click();

  // The API answers at once; the worker completes the refund, and the page updates by polling.
  await expect(page.getByText("Refunded and cancelled")).toBeVisible();
  await expect(page.locator("details summary").filter({ hasText: /^Your refund is complete/ })).toContainText(/Sent$/);
});

test("cancel: the customer cancels an unpaid order, which frees its coupon at once (G-24)", async ({ page }) => {
  const applyCoupon = async (code: string) => {
    await page.getByRole("button", { name: "Have a coupon code?" }).click();
    await page.getByRole("textbox", { name: "Coupon code" }).fill(code);
    await page.getByRole("button", { name: "Apply" }).click();
  };

  await test.step("an unpaid order with WELCOME10 holds the coupon", async () => {
    await page.goto("/");
    await page.getByRole("button", { name: "alice@example.com" }).click();
    await page.getByRole("button", { name: "Continue" }).click();
    await addCable(page).click();
    await applyCoupon("WELCOME10");
    await expect(page.getByText("Discount (WELCOME10)")).toBeVisible();
    await page.getByRole("button", { name: "Place order" }).click();
    await expect(page).toHaveURL(/\/orders\/[0-9a-f-]{36}$/);
    const orderUrl = page.url();

    await page.getByRole("link", { name: "Fena shop" }).click();
    await addCable(page).click();
    await applyCoupon("WELCOME10");
    await expect(page.getByText("Coupon WELCOME10 is already used by another order")).toBeVisible();
    await page.goto(orderUrl);
  });

  await test.step("cancelling it: the order can't be paid any more", async () => {
    await page.getByRole("button", { name: "Cancel order" }).click();
    await expect(page.getByText(/^Cancel this order\? Nothing has been charged/)).toBeVisible();
    await page.getByRole("button", { name: "Yes, cancel" }).click();

    await expect(page.getByText(/^You cancelled this order/)).toBeVisible();
    await expect(page.getByText(/^Cancelled$/).first()).toBeVisible();
    await expect(page.getByRole("button", { name: "Pay now" })).toBeHidden();
    await expect(page.getByRole("button", { name: "Cancel order" })).toBeHidden();
  });

  await test.step("the coupon works again without waiting for the 10 minutes (the worker released it)", async () => {
    await page.getByRole("link", { name: "Fena shop" }).click();
    await expect(page.getByText("USB-C Cable").first()).toBeVisible();
    await expect(async () => {
      await page.reload();
      await applyCoupon("WELCOME10");
      await expect(page.getByText("Discount (WELCOME10)")).toBeVisible({ timeout: 1_000 });
    }).toPass({ timeout: 10_000 });
  });
});
