import { chromium } from "playwright";

(async () => {
  const browser = await chromium.launch({ headless: true });

  const errors = [];
  const failedRequests = [];
  const apiResponses = [];

  const page = await browser.newPage();

  page.on("pageerror", error => errors.push(error.message));

  page.on("console", message => {
    if (message.type() === "error") {
      errors.push(message.text());
    }
  });

  page.on("requestfailed", request => {
    failedRequests.push({
      url: request.url(),
      error: request.failure()?.errorText
    });
  });

  page.on("response", response => {
    if (response.url().includes("execute-api")) {
      apiResponses.push({
        status: response.status(),
        url: response.url()
      });
    }
  });

  const sizes = [
    { name: "Desktop", width: 1440, height: 1000 },
    { name: "Tablet", width: 768, height: 1024 },
    { name: "Mobile", width: 390, height: 844 }
  ];

  for (const size of sizes) {
    await page.setViewportSize({
      width: size.width,
      height: size.height
    });

    await page.goto("http://localhost:5173/", {
      waitUntil: "domcontentloaded"
    });

    await page.waitForTimeout(2500);

    const report = await page.evaluate(() => {
      const rect = element => {
        const r = element.getBoundingClientRect();
        return {
          width: Math.round(r.width),
          height: Math.round(r.height),
          top: Math.round(r.top)
        };
      };

      const headings = [...document.querySelectorAll("h1,h2,h3")]
        .filter(el => el.innerText.trim())
        .map(el => ({
          tag: el.tagName,
          text: el.innerText.trim().replace(/\s+/g, " ").slice(0, 100)
        }));

      const sections = [...document.querySelectorAll("section")]
        .map(el => ({
          className: el.className.toString(),
          ...rect(el),
          background: getComputedStyle(el).backgroundColor
        }));

      const brokenImages = [...document.images]
        .filter(img => !img.complete || img.naturalWidth === 0)
        .map(img => img.src);

      const overflowingElements = [...document.querySelectorAll("body *")]
        .filter(el => {
          const r = el.getBoundingClientRect();
          return r.width > 0 &&
            (r.right > window.innerWidth + 2 || r.left < -2);
        })
        .slice(0, 12)
        .map(el => ({
          tag: el.tagName,
          className: el.className.toString().slice(0, 80),
          right: Math.round(el.getBoundingClientRect().right)
        }));

      return {
        title: document.title,
        viewport: `${window.innerWidth}x${window.innerHeight}`,
        pageWidth: document.documentElement.scrollWidth,
        horizontalOverflow:
          document.documentElement.scrollWidth > window.innerWidth,
        bodyHeight: document.body.scrollHeight,
        h1: document.querySelector("h1")?.innerText || "MISSING",
        headings,
        sections,
        buttons: [...document.querySelectorAll("button")]
          .map(b => b.innerText.trim()).filter(Boolean),
        links: [...document.querySelectorAll("a")]
          .map(a => ({
            text: a.innerText.trim(),
            href: a.getAttribute("href")
          })).slice(0, 15),
        inputs: [...document.querySelectorAll("input")]
          .map(i => ({
            placeholder: i.placeholder,
            type: i.type
          })),
        brokenImages,
        overflowingElements
      };
    });

    console.log(`\n========== ${size.name.toUpperCase()} ==========`);
    console.log(JSON.stringify(report, null, 2));
  }

  console.log("\n========== API RESPONSES ==========");
  console.log(JSON.stringify(apiResponses, null, 2));

  console.log("\n========== BROWSER ERRORS ==========");
  console.log(JSON.stringify(errors, null, 2));

  console.log("\n========== FAILED REQUESTS ==========");
  console.log(JSON.stringify(failedRequests, null, 2));

  await browser.close();
})();
