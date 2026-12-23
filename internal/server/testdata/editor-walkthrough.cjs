const { chromium } = require("playwright");
const assert = require("node:assert/strict");
(async () => {
  const browser = await chromium.launch({});
  try {
    const page = await browser.newPage({
      viewport: { width: 1600, height: 1100 },
    });
    page.setDefaultTimeout(4000);
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(process.argv[2]);
    await page.waitForFunction(() => window.__vme?.editable);
    const edit = async () => {
      if (!(await page.locator("body.editmode").count()))
        await page.locator("#editbtn").click({ force: true });
      await page.locator(".fthumb").first().waitFor();
    };
    assert.equal(
      await page
        .locator('#hud [data-act="kb"], #hud [data-act="grid"]')
        .count(),
      0,
    );
    assert.equal(await page.locator('#hud [data-act="notes"]').count(), 1);
    await page.keyboard.press("g");
    assert.equal(await page.locator("#overview.open").count(), 0);
    await edit();
    await page.locator('#editRibbon [data-act="grid"]').click();
    await page.locator("#overview.open").waitFor();
    await page.keyboard.press("Escape");
    await page.locator('#editRibbon [data-act="kb"]').click();
    await page.locator(".meeting-brief[open] [data-close]").click();
    console.log("presentation and editor controls passed");
    const title = page.locator("#frame .slide.active .s-title");
    const thumb = page.locator('.fthumb[data-vstd="0004-slide"]');
    await thumb.click();
    await title.dblclick();
    await page.locator("#frame [contenteditable]").waitFor();
    for (let i = 0; i < 12; i++) {
      const [start, finish, y] = await title.evaluate((el) => {
        const n = el.firstChild,
          t = n.textContent,
          a = t.indexOf("positioned"),
          r = new Range();
        r.setStart(n, a);
        r.setEnd(n, a + "positioned to lead".length);
        const b = r.getBoundingClientRect();
        return [b.left + 1, b.right - 1, b.top + b.height / 2];
      });
      await page.keyboard.press("ArrowLeft");
      await page.keyboard.press("Home");
      if (i % 3 === 0) await page.mouse.click(start, y);
      await page.mouse.move(start, y);
      await page.mouse.down({ clickCount: i % 3 === 0 ? 2 : 1 });
      await page.mouse.move(finish, y, { steps: 7 });
      const before = await page.evaluate(() => getSelection().toString());
      await page.mouse.up({ clickCount: i % 3 === 0 ? 2 : 1 });
      const after = await page.evaluate(() => getSelection().toString());
      assert.equal(before.trim(), "positioned to lead");
      assert.equal(after, before);
      await page.keyboard.type("ready");
      assert.equal(
        await title.textContent(),
        "Team is well positioned to lead on agentic AI".replace(
          before,
          "ready",
        ),
      );
      await page.keyboard.press("ControlOrMeta+z");
      assert.equal(
        await title.textContent(),
        "Team is well positioned to lead on agentic AI",
      );
    }
    console.log("12 selection + typing + undo cycles passed");
    await thumb.click();
    const move = async (id, top, index) => {
      let complete = false;
      await page.route(
        "**/move",
        async (route) => {
          await new Promise((r) => setTimeout(r, 500));
          await route.continue();
        },
        { times: 1 },
      );
      const saved = page
        .waitForResponse((r) => r.url().endsWith("/move"))
        .then((r) => {
          complete = true;
          assert.equal(r.status(), 200);
        });
      await thumb.dragTo(page.locator('.fthumb[data-vstd="' + id + '"]'), {
        targetPosition: { x: 30, y: top ? 10 : 75 },
      });
      assert.equal(await thumb.getAttribute("data-i"), String(index));
      assert.equal(complete, false);
      assert.match(await thumb.getAttribute("class"), /cur/);
      await saved;
      await page.reload();
      await edit();
      assert.equal(await thumb.getAttribute("data-i"), String(index));
      assert.match(await thumb.getAttribute("class"), /cur/);
    };
    await move("0005-slide", false, 4);
    await move("0003-slide", true, 2);
    console.log("both drops immediate, persisted, selected on reload");
    // Queue a second drag while the first POST is still held by the browser.
    let release;
    const blocked = new Promise((resolve) => {
      release = resolve;
    });
    await page.route(
      "**/move",
      async (route) => {
        await blocked;
        await route.continue();
      },
      { times: 1 },
    );
    const order = () =>
      page
        .locator(".fthumb")
        .evaluateAll((nodes) => nodes.map((node) => node.dataset.vstd));
    const expected = await order();
    try {
      await thumb.dragTo(page.locator('.fthumb[data-vstd="0005-slide"]'), {
        targetPosition: { x: 30, y: 75 },
      });
      assert.equal(await thumb.getAttribute("data-i"), "4");
      await thumb.dragTo(page.locator('.fthumb[data-vstd="0003-slide"]'), {
        targetPosition: { x: 30, y: 10 },
      });
      assert.deepEqual(await order(), expected);
    } finally {
      release();
    }
    const finalSave = await page.waitForResponse(
      (r) =>
        r.url().endsWith("/move") &&
        r.request().postDataJSON().after === "0002-slide",
    );
    assert.equal(finalSave.status(), 200);
    await page.reload();
    await edit();
    assert.deepEqual(await order(), expected);
    assert.match(await thumb.getAttribute("class"), /cur/);
    console.log("back-to-back moves preserved order and selection");
    await title.click();
    await page.getByLabel("Annotate", { exact: true }).click();
    await page.locator("#stickyPad textarea").fill("Make title punchier");
    assert.match(await page.locator("#stickyPad .ref").textContent(), /Team/);
    await page.getByText("Queue edit", { exact: true }).click();
    await page.locator(".annotation-pin").first().waitFor();
    await page.getByLabel("Annotate", { exact: true }).click();
    await page
      .locator(".annotation-handle")
      .dragTo(page.locator("#frame .slide.active .s-lead"), {
        targetPosition: { x: 100, y: 12 },
      });
    await page.locator("#stickyPad textarea").fill("Make lead clearer");
    assert.match(
      await page.locator("#stickyPad .ref").textContent(),
      /Integration/,
    );
    await page.getByText("Queue edit", { exact: true }).click();
    await page.locator(".annotation-pin").nth(1).waitFor();
    await page.reload();
    await edit();
    await page.locator(".annotation-pin").nth(1).waitFor();
    const pin = page.locator(".annotation-pin").first();
    await pin.dragTo(page.locator("#frame .slide.active .s-lead"), {
      targetPosition: { x: 205, y: 12 },
    });
    await page
      .locator('.annotation-pin[title*="Integration"][title*="punchier"]')
      .waitFor();
    await page.reload();
    await edit();
    await page
      .locator('.annotation-pin[title*="Integration"][title*="punchier"]')
      .waitFor();
    assert.equal(await page.locator(".annotation-pin").count(), 2);
    console.log(
      "selected and dragged notes, including retargeting a saved pin, passed",
    );
    await page.locator("#ribbonTitle").fill("Test rename");
    await page.keyboard.press("Enter");
    await page.waitForFunction(() => document.title === "Test rename");
    await page.reload();
    await edit();
    assert.equal(
      await page.locator("#ribbonTitle").inputValue(),
      "Test rename",
    );
    assert.deepEqual(errors, []);
    console.log("rename passed");
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
