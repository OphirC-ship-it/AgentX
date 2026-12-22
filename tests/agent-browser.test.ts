import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/ssrf", async () => {
  const actual = await vi.importActual<typeof import("@/lib/ssrf")>("@/lib/ssrf");
  return {
    ...actual,
    assertSafeUrl: vi.fn(async (input: string | URL) => (typeof input === "string" ? new URL(input) : input)),
  };
});

import {
  CookieJar,
  emulateBrowsingJourney,
  extractPageModel,
  inspectFetchedPage,
  selectHighValueLinks,
} from "@/lib/agent-browser";
import type { SafeFetchResult } from "@/lib/safe-fetch";

const homepageHtml = `
<html><head><title>Acme Store</title></head>
<body>
  <nav>
    <a href="/products">Products</a>
    <a href="/pricing">Pricing</a>
    <a href="/contact">Contact</a>
    <a href="/logout">Logout</a>
    <a href="https://other.example/x">External</a>
    <a href="#top">Top</a>
    <a href="mailto:hi@acme.test">Email</a>
  </nav>
  <h1>Welcome</h1>
  <p>${"Readable catalog copy. ".repeat(20)}</p>
    <a href="/products">Shop products</a>
    <a href="/index.html">Home</a>
    <a href="/products/widget_1000/index.html">Blue Widget</a>
  <button>Add to cart</button>
</body></html>`;

function page(url: string, body: string, status = 200, setCookies: string[] = []): SafeFetchResult {
  return {
    url,
    finalUrl: url,
    status,
    headers: { "content-type": "text/html" },
    body,
    bytes: body.length,
    redirected: false,
    latencyMs: 12,
    setCookies,
  };
}

describe("agent browsing emulator", () => {
  it("selects diverse high-value internal links and skips junk", () => {
    const model = extractPageModel(homepageHtml, "https://acme.test/");
    const selected = selectHighValueLinks(model.links, "https://acme.test/");
    expect(selected.map((item) => item.href)).toEqual([
      "https://acme.test/products/widget_1000/index.html",
      "https://acme.test/products",
      "https://acme.test/pricing",
    ]);
    expect(selected.some((item) => item.href.includes("index.html") && item.href.endsWith("/index.html") && !item.href.includes("widget"))).toBe(false);
  });

  it("detects forms, JS shells, and WAF walls", () => {
    const formPage = inspectFetchedPage(
      2,
      "Contact",
      "https://acme.test/contact",
      page(
        "https://acme.test/contact",
        `<html><head><title>Contact</title></head><body><h1>Contact</h1><form action="/lead" method="post"><label>Email <input name="email" /></label><button type="submit">Send</button></form><p>${"Contact our team. ".repeat(20)}</p></body></html>`,
      ),
    );
    expect(formPage.forms[0]?.fields).toContain("email");
    expect(formPage.progression).toBe("ok");

    const shell = inspectFetchedPage(
      3,
      "App",
      "https://acme.test/app",
      page("https://acme.test/app", `<html><head><title>App</title></head><body><div id="root"></div><script></script><script></script><script></script></body></html>`),
    );
    expect(shell.jsShell).toBe(true);
    expect(shell.progression).toBe("friction");

    const waf = inspectFetchedPage(
      4,
      "Blocked",
      "https://acme.test/cart",
      page("https://acme.test/cart", `<html><head><title>Just a moment...</title></head><body>Checking your browser</body></html>`, 403),
    );
    expect(waf.progression).toBe("blocked");

    const cdn = inspectFetchedPage(
      2,
      "Catalog",
      "https://acme.test/products",
      {
        ...page(
          "https://acme.test/products",
          `<html><head><title>Products</title></head><body><h1>Products</h1><p>${"Catalog item. ".repeat(20)}</p><button>Add to cart</button></body></html>`,
        ),
        headers: { "content-type": "text/html", server: "AkamaiGHost" },
      },
    );
    expect(cdn.challenge).toBe(false);
    expect(cdn.progression).toBe("ok");

    const homepage = inspectFetchedPage(
      1,
      "Homepage",
      "https://acme.test/",
      page(
        "https://acme.test/",
        `<html><head><title>Acme</title></head><body><h1>Acme</h1><p>${"Readable homepage copy. ".repeat(20)}</p><a href="/about">About</a></body></html>`,
      ),
    );
    expect(homepage.progression).toBe("ok");
  });

  it("preserves cookies across the 3-link journey", async () => {
    const seenCookies: Array<string | undefined> = [];
    const jarPages: Record<string, SafeFetchResult> = {
      "https://acme.test/": page("https://acme.test/", homepageHtml, 200, ["session=abc; Path=/"]),
      "https://acme.test/products/widget_1000/index.html": page(
        "https://acme.test/products/widget_1000/index.html",
        `<html><head><title>Blue Widget</title></head><body><h1>Blue Widget</h1><p>Price $19</p><p>${"Product details. ".repeat(20)}</p><button>Add to cart</button></body></html>`,
      ),
      "https://acme.test/products": page(
        "https://acme.test/products",
        `<html><head><title>Products</title></head><body><h1>Products</h1><p>${"Catalog item. ".repeat(20)}</p><a href="/products/widget">Widget</a><button>Add to cart</button></body></html>`,
      ),
      "https://acme.test/pricing": page(
        "https://acme.test/pricing",
        `<html><head><title>Pricing</title></head><body><h1>Pricing</h1><p>${"Plan details. ".repeat(20)}</p><button>Contact sales</button></body></html>`,
      ),
      "https://acme.test/contact": page(
        "https://acme.test/contact",
        `<html><head><title>Contact</title></head><body><form><label>Email <input name="email" /></label><button type="submit">Send</button></form><p>${"Write to us. ".repeat(20)}</p></body></html>`,
      ),
    };

    const journey = await emulateBrowsingJourney({
      startUrl: "https://acme.test/",
      fetchPage: async (url, cookie) => {
        seenCookies.push(cookie);
        const found = jarPages[url];
        if (!found) throw new Error(`missing fixture ${url}`);
        return found;
      },
    });

    expect(journey.steps).toHaveLength(4);
    expect(journey.steps[0]?.path).toBe("/");
    expect(journey.navigableCount).toBe(4);
    expect(seenCookies[0]).toBeUndefined();
    expect(seenCookies.slice(1).every((value) => value === "session=abc")).toBe(true);

    const jar = new CookieJar();
    jar.absorb(["session=abc; Path=/", "theme=dark; Path=/"]);
    expect(jar.header()).toContain("session=abc");
    expect(jar.header()).toContain("theme=dark");
  });
});
