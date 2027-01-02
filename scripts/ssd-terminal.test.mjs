import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { storageSummary, renderSsdTerminal, renderSsdCatalogPage } from "./ssd-product-publishing.mjs";

const time = day => `2027-01-0${day}T12:00:00.000Z`;
const product = (id, patch = {}) => ({
  atlasProductId: id, publicPath: `/ssd/${id}/`, brand: "Test", displayName: `Drive ${id}`, manufacturerPartNumber: id,
  capacityGb: 1000, interface: "PCIE", pcieGeneration: 4, transport: "NVME", formFactor: "M2", m2LengthMm: 2280, hasHeatsink: false, ...patch
});
const observed = (itemPriceUsd, retailerId = "shop") => ({ retailerId, retailerName: retailerId, currency: "USD", itemPriceUsd, observationCount: 1 });
const group = (observedAt, ...observations) => ({ observedAt, observations });
const offer = (price, patch = {}) => ({ ...observed(price), comparisonEligible: true, freshness: "PUBLIC_CURRENT",
  observedAt: time(3), destinationUrl: "https://example.com/item", ...patch });
function fixture(products, history = {}, current = {}) {
  return { catalog: { productCount: products.length, products }, asOf: time(3),
    historyByProduct: new Map(Object.entries(history).map(([id, timestampGroups]) => [id, { timestampGroups }])),
    currentByProduct: new Map(Object.entries(current).map(([id, offers]) => [id, { offers }])) };
}

test("Atlas exact group and the five-model floor; one product vote despite many listings", () => {
  const eligible = Array.from({ length: 5 }, (_, i) => product(String(i)));
  const others = [{ capacityGb: 1024 }, { interface: "SATA" }, { transport: "AHCI" }, { pcieGeneration: 5 },
    { hasHeatsink: true }, { hasHeatsink: null }, { formFactor: "U2" }, { m2LengthMm: 2230 }].map((patch, i) => product("other" + i, patch));
  const history = {};
  for (const p of [...eligible, ...others]) {
    history[p.atlasProductId] = [group(time(1), observed(150), observed(100)), group(time(1).replace("12:", "15:"), observed(170)),
      group(time(3), observed([81, 90, 103, 115, 130][p.atlasProductId] ?? 1))];
  }
  const { members, index } = storageSummary(fixture([...eligible, ...others], history));
  assert.deepEqual(members.map(m => m.product), eligible);
  assert.deepEqual(index.points.map(p => [p.date, p.value]), [["2027-01-01", 100], ["2027-01-03", 103]]);
  assert.equal(index.links[0].matchedProductCount, 5);
  const page = renderSsdTerminal(fixture(eligible, history));
  assert.match(page, /<strong>103\.00<\/strong>/);
  assert.match(page, /3\.00% above the 2027-01-01 base of 100/);
  assert.match(page, /Up since 2027-01-01/);
  assert.doesNotMatch(page, /<polyline|2027-01-02/);
  assert.equal((page.match(/<circle /g) ?? []).length, 2);
  history["0"][2] = group(time(3), observed(60, "other shop"));
  const unsupported = fixture(eligible, history);
  assert.equal(storageSummary(unsupported).index.points.length, 0);
  assert.match(renderSsdTerminal(unsupported), /Not enough matched history/);
  assert.doesNotMatch(renderSsdTerminal(unsupported), /<svg/);
});

test("unsupported transition resets the index; observations never fill missing dates", () => {
  const products = Array.from({ length: 6 }, (_, i) => product(String(i)));
  const history = Object.fromEntries(products.map((p, i) => [p.atlasProductId,
    [1, 2, 3, 4].filter(day => day <= 2 ? i < 5 : i > 0).map(day => group(time(day), observed([0, 100, 110, 60, 30][day]))) ]));
  const { index } = storageSummary(fixture(products, history));
  assert.deepEqual(index.points.map(x => x.value), [100, 110, 100, 50]);
  assert.equal(index.suppressedLinkCount, 1);
  assert.equal(index.links[1].matchedProductCount, 4);
  assert.equal(index.points[2].chainBreak, true);
  const page = renderSsdTerminal(fixture(products, history));
  assert.match(page, /50\.00% below the 2027-01-03 reset base of 100/);
  assert.doesNotMatch(page, /below the 2027-01-01/);
  for (const groups of Object.values(history)) if (groups.at(-1).observedAt === time(4)) groups.pop();
  const reset = renderSsdTerminal(fixture(products, history));
  assert.match(reset, /Rebased on 2027-01-03/);
  assert.doesNotMatch(reset, /(?:Up|Down|Unchanged) since/);
});

test("exact-time minima, retailer isolation, fresh new and returning lows only", () => {
  const history = { a: [group(time(1), observed(85), observed(95)), group(time(2), observed(100)),
    group(time(3), observed(101), observed(85), observed(1, "other"))] };
  const input = fixture([product("a")], history, { a: [offer(85)] });
  const view = storageSummary(input);
  assert.equal(view.changes.length, 1);
  assert.equal(view.changes[0].changeFromPreviousAmount, -15);
  assert.equal(view.changes[0].changeFromPreviousPercent, -15);
  assert.match(view.lows.find(x => x.status).status, /Return/);
  assert.match(renderSsdTerminal(input), /terminal-signal--down[^>]*>−\$15\.00 −15\.00%/);
  assert.equal(storageSummary(fixture([product("a")], { a: [history.a[2]] })).changes.length, 0);
  history.a.shift();
  assert.match(storageSummary(input).lows.find(x => x.status).status, /New/);
  for (const patch of [{ retailerId: "wrong" }, { itemPriceUsd: 86 }, { observedAt: time(2) },
    { observedAt: time(1) }, { freshness: "STALE" }, { comparisonEligible: false }]) {
    input.currentByProduct.set("a", { offers: [offer(85, patch)] });
    assert.ok(storageSummary(input).lows.every(x => !x.offer));
  }
  history.a.push(group(time(4), observed(85)));
  input.currentByProduct.set("a", { offers: [offer(85, { observedAt: time(4) })] });
  input.asOf = time(4);
  assert.ok(storageSummary(input).lows.every(x => !x.status));
  assert.equal(storageSummary(input).changes.length, 0);
});

test("capacity ranking uses exact GB and stable ties; catalog still leads with purchase price", () => {
  const input = fixture([
    product("b"), product("a"), product("e", { capacityGb: 500 }),
    product("c", { capacityGb: 2048 }), product("d", { capacityGb: 2000 })
  ], {},
    { e: [offer(150)], b: [offer(249)], a: [offer(249)], c: [offer(497.99)], d: [offer(219.99)] });
  const result = storageSummary(input);
  assert.deepEqual(result.values.map(x => x.product.atlasProductId), ["d", "c", "a", "b", "e"]);
  assert.match(renderSsdTerminal(input), /<strong>\$243\.16\/TB<\/strong> <span>\$497\.99 item price/);
  assert.doesNotMatch(renderSsdTerminal(input), /undefined|NaN|Invalid Date/);
  assert.match(renderSsdTerminal(input), /\$110\.00\/TB/);
  input.catalog.filters = JSON.parse(readFileSync(new URL("../public/data/ssd-catalog.json", import.meta.url))).filters;
  const catalogHtml = renderSsdCatalogPage(input);
  assert.match(catalogHtml, /Cheapest SSD today<\/p><h2>[^<]*Drive e/);
  assert.match(catalogHtml, /href="\/ssd\/terminal\/"/);
  assert.equal(storageSummary({ ...input, durableOnly: true }).values.length, 0);
  for (const patch of [{ freshness: "STALE" }, { observedAt: time(1) }, { observedAt: time(4) }, { currency: "CAD" },
    { destinationUrl: null }, { comparisonEligible: false }, { itemPriceUsd: null }]) {
    assert.equal(storageSummary(fixture([product("a")], {}, { a: [offer(40, patch)] })).values.length, 0);
  }
});

test("one model with several retailers still has one index vote and cannot bridge a retailer change", () => {
  const drives = Array.from({ length: 5 }, (_, i) => product(String(i)));
  const history = Object.fromEntries(drives.map((p, i) => [p.atlasProductId, [
    group(time(1), observed(100)), group(time(3), observed(100 + 10 * i))
  ]]));
  for (let i = 0; i < 6; i++) {
    history[0][0].observations.push(observed(200, "extra" + i));
    history[0][1].observations.push(observed(180, "extra" + i));
  }
  const result = storageSummary(fixture(drives, history));
  assert.equal(result.index.points[1].value, 120);
  assert.equal(result.index.links[0].matchedProductCount, 5);
  const swap = fixture([drives[0]], { 0: [group(time(1), observed(100)), group(time(2), observed(1, "other"))] });
  assert.equal(storageSummary(swap).changes.length, 0);
  const none = renderSsdTerminal(swap);
  assert.doesNotMatch(none, /target="_blank"|NaN|undefined|Invalid Date/);
  assert.match(none, /Past price only/);
});

test("the public terminal is a self-canonical, accessible document even with empty evidence", () => {
  const empty = renderSsdTerminal(fixture([product("a")]));
  assert.match(empty, /<link rel="canonical" href="https:\/\/cheapestram\.com\/ssd\/terminal\/">/);
  assert.equal(empty.match(/<h1\b/g)?.length, 1);
  assert.doesNotMatch(empty, /noindex|NaN|undefined|Invalid Date|<svg|\/TB</);
  for (const [, id] of empty.matchAll(/href="#([^"]+)"/g)) assert.ok(empty.includes(`id="${id}"`));
  assert.match(empty, /No fresh/);
});

test("Current rows and claims share the projection's inclusive 36-hour boundary; history survives", () => {
  const input = fixture([product("a")], { a: [group(time(2), observed(100)), group(time(3), observed(85))] },
    { a: [offer(85)] });
  const through = Date.parse("2027-01-05T00:00:00.000Z");
  for (const offset of [-1, 0, 1]) {
    const asOf = new Date(through + offset).toISOString();
    const page = renderSsdTerminal({ ...input, asOf });
    const eligible = offset <= 0;
    assert.equal((page.match(new RegExp(`data-through="${through}"`, "g")) ?? []).length, eligible ? 2 : 0);
    assert.equal(page.includes("New observed low at"), eligible);
    assert.equal(page.includes("View at shop"), eligible);
    assert.match(page, /Historical minima · 1/);
    assert.match(page, /Priced at publication/);
    assert.match(page, /−15\.00%/);
  }
});
