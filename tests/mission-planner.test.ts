import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/ssrf", async () => {
  const actual = await vi.importActual<typeof import("@/lib/ssrf")>("@/lib/ssrf");
  return {
    ...actual,
    assertSafeUrl: vi.fn(async (input: string | URL) => (typeof input === "string" ? new URL(input) : input)),
  };
});

import { executeMission, planMission } from "@/lib/mission-planner";
import type { SafeFetchResult } from "@/lib/safe-fetch";

function page(url: string, body: string): SafeFetchResult {
  return {
    url,
    finalUrl: url,
    status: 200,
    headers: { "content-type": "text/html" },
    body,
    bytes: body.length,
    redirected: false,
    latencyMs: 10,
    setCookies: [],
  };
}

const pages: Record<string, string> = {
  "https://shop.test/": `<html><head><title>Shop</title></head><body><nav><a href="/products">Products</a><a href="/cart">Cart</a></nav><h1>Shop</h1><p>${"Welcome to the store. ".repeat(16)}</p></body></html>`,
  "https://shop.test/products": `<html><head><title>Products</title></head><body><h1>Products</h1><a href="/products/widget">Widget</a><p>${"Catalog. ".repeat(20)}</p></body></html>`,
  "https://shop.test/products/widget": `<html><head><title>Widget</title></head><body><h1>Widget</h1><p>Price $19</p><button>Add to cart</button><p>${"Product details. ".repeat(16)}</p></body></html>`,
  "https://shop.test/cart": `<html><head><title>Cart</title></head><body><h1>Cart</h1><p>${"Your cart is ready. ".repeat(16)}</p><a href="/checkout">Checkout</a></body></html>`,
};

describe("mission planner", () => {
  it("builds a deterministic Hebrew add-to-cart plan", () => {
    const plan = planMission("תמצא מוצר ותוסיף אותו לעגלת הקניות", "https://shop.test/");
    expect(plan.language).toBe("he");
    expect(plan.intent).toBe("ecommerce");
    expect(plan.planner).toBe("deterministic");
    expect(plan.steps).toHaveLength(5);
    expect(plan.steps[0]?.goal).toMatch(/catalog|store/i);
    expect(plan.steps[3]?.goal).toMatch(/Add to Cart/i);
  });

  it("builds an English lead plan and executes a read-only journey", async () => {
    const lead = planMission("Find a contact form and leave a lead", "https://shop.test/");
    expect(lead.intent).toBe("lead");
    expect(lead.language).toBe("en");

    const result = await executeMission({
      prompt: "Find a product and add it to the shopping cart",
      url: "https://shop.test/",
      fetchPage: async (url) => {
        const body = pages[url];
        if (!body) throw new Error(`missing ${url}`);
        return page(url, body);
      },
    });

    expect(result.plan.intent).toBe("ecommerce");
    expect(result.steps.length).toBeGreaterThanOrEqual(4);
    expect(result.steps.some((step) => /product|catalog|cart/i.test(`${step.goal} ${step.found} ${step.pageVisited}`))).toBe(true);
    expect(["Mission Accomplished", "Partial — Needs IT Fix", "Blocked"]).toContain(result.verdict);
  });

  it("executes a Hebrew add-to-cart mission against live fixture pages", async () => {
    const result = await executeMission({
      prompt: "תמצא מוצר ותוסיף אותו לעגלת הקניות",
      url: "https://shop.test/",
      fetchPage: async (url) => {
        const body = pages[url];
        if (!body) throw new Error(`missing ${url}`);
        return page(url, body);
      },
    });

    expect(result.plan.language).toBe("he");
    expect(result.plan.intent).toBe("ecommerce");
    expect(result.plan.steps).toHaveLength(5);
    expect(result.steps.some((step) => /\/products\/widget/.test(step.pageVisited || ""))).toBe(true);
    expect(result.steps.find((step) => /product page/i.test(step.goal))?.status).toBe("succeeded");
    expect(result.steps.some((step) => /add to cart|widget|price|cart/i.test(`${step.found} ${step.pageVisited}`))).toBe(true);
    expect(["Mission Accomplished", "Partial — Needs IT Fix", "Blocked"]).toContain(result.verdict);
  });
});
