import { test } from "@e2e-dev/web";
import { expect } from "e2e";

// Checks that the page works, not its copy: the visual monitor covers the look.
test("visitor breaks the sample checkout and sees the evidence", async ({ app, screen }) => {
  // open waits for the load event, so the page's script answers the click.
  await app.open("/");
  await screen.getByRole("button", "Break the checkout").click();
  await expect(screen.getByRole("button", "Fix the checkout")).toBeVisible();
  await expect(screen.getByRole("button", "Copy sample debug prompt")).toBeVisible();
  await app.screenshot("landing");
});
