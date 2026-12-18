const { chromium } = require("playwright"),
  assert = require("node:assert/strict");
(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
  });
  try {
    const page = await browser.newPage({
      viewport: { width: 1440, height: 1050 },
    });
    page.setDefaultTimeout(6000);
    const base = "http://127.0.0.1:3100/?demo=1";
    await page.goto(base);
    await page.waitForSelector(".units");
    const capture = async (name) => {
      if (process.env.CAPTURE)
        await page.screenshot({ path: "../docs/" + name + ".png" });
    };
    await capture("preview");
    await page.locator(".units button").last().click();
    assert.match(await page.locator(".ranks b").first().innerText(), /%/);
    await page.locator(".ranks button").first().click();
    await page.waitForSelector(".issueRow");
    assert.equal(
      (await page.locator(".results select").inputValue()) !== "",
      true,
    );
    await page.goto(base + "#issues", { waitUntil: "domcontentloaded" });
    await page.reload();
    await page.waitForSelector(".issueRow");
    assert.equal(await page.locator(".issueRow").count(), 20);
    await page.locator(".pager button").last().click();
    assert.equal(await page.locator(".issueRow").count(), 9);
    const id = (
      await page.locator(".issueRow button").first().innerText()
    ).trim();
    await page.locator(".lookup input").fill(id);
    await page.waitForSelector(".issueRow");
    assert.equal(await page.locator(".issueRow").count(), 1);
    await page.locator(".lookup input").clear();
    await page.locator(".issueRow button").first().click();
    await page.waitForSelector("dialog.evidence[open] h3");
    await capture("discrepancies");
    await page.keyboard.press("Escape");
    await page.setViewportSize({ width: 375, height: 812 });
    console.log(
      await page.evaluate(() => [document.body.scrollWidth, innerWidth]),
    );
    assert(await page.evaluate(() => document.body.scrollWidth <= innerWidth));
    console.log("Demo interface passed");
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
