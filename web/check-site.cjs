const { chromium } = require("playwright"),
  assert = require("node:assert/strict");
(async () => {
  const b = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
  });
  try {
    const p = await b.newPage({ viewport: { width: 1440, height: 930 } });
    p.setDefaultTimeout(8000);
    p.on("pageerror", (e) => console.error(e.message));
    const base = process.env.SITE_URL || "http://127.0.0.1:3197/";
    await p.goto(base);
    await p.waitForSelector("#channels a");
    await p.screenshot({ path: "/tmp/lt7site.png" });
    await p.locator("#channels a").first().click();
    await p.waitForSelector(".issueRow");
    assert.equal(await p.locator(".issueRow").count(), 10);
    await p.locator(".issueRow button").first().click();
    await p.waitForSelector(".evidence[open]");
    await p.keyboard.press("Escape");
    await p.goto(base + "demo.html#analytics");
    await p.waitForSelector(".analytics table");
    await p.locator(".analytics select").nth(1).selectOption("first");
    await p.waitForSelector(".analytics table");
    await p.setViewportSize({ width: 375, height: 812 });
    await p.goto(base);
    await p.waitForSelector("#channels a");
    assert(await p.evaluate(() => document.body.scrollWidth <= innerWidth));
    console.log("Landing, channel, detail, attribution and mobile passed");
  } finally {
    await b.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
