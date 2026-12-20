import assert from "node:assert/strict";
import { createHistoricalObservation, createHistoricalObservationId, createRamTerminalPublicIntelligence } from "../index.js";

const products = [
    ["ram_g_skill_f5_6000j3238f16gx2_rs5w", "G.SKILL F5-6000J3238F16GX2-RS5W"],
    ["ram_kingston_kf560c36bbe2k2_32", "Kingston KF560C36BBE2K2-32"],
    ["ram_g_skill_f4_3600c18d_32gvk", "G.SKILL F4-3600C18D-32GVK"],
    ["ram_teamgroup_ttced432g3200hc16fdc01", "TEAMGROUP TTCED432G3200HC16FDC01"],
    ["ram_single_timestamp", "Single timestamp"]
].map(([atlasProductId, displayName]) => ({ atlasProductId, publicPath: `/ram/${atlasProductId}/`, brand: "Fixture", displayName, memoryType: "DDR5", formFactor: "DIMM", capacityGb: 32, moduleCount: 2, capacityPerModuleGb: 16, dataRateMtps: 6000 }));

const observation = ({ id, product, time, price, comparable = true }) => createHistoricalObservation({
    factLevel: true,
    observationId: createHistoricalObservationId(id),
    atlasProductId: product,
    retailerId: "RETAILER-0004",
    marketplace: "newegg.com",
    observationTime: time,
    admittedAt: time,
    market: { sellerName: "Newegg", sourceUrl: "https://example.com", basePrice: price, totalPrice: null, shipping: null, tax: null, currency: "USD", condition: "NEW", availability: "in_stock" },
    provenance: { retainedEvidenceId: id, provider: "DATAFORSEO", source: "DATAFORSEO_AMAZON", rawPayloadReference: `fixture:${id}`, acquisition: { type: "REUSABLE_IDENTITY_REPEAT", atlasProductId: product, sourceId: "DATAFORSEO_AMAZON", operation: "AMAZON_SELLERS", reusableIdentityRecordId: "identity", reusableIdentityDigest: "digest", sourceRightsProfileDigest: "rights", preparedObservationId: "prepared", repeatAuthorizationId: "auth", paidActionIntentId: "intent", acquisitionCycleId: "cycle", observationCycle: "obs-cycle", providerTaskId: "task", canonicalResultId: "result", canonicalResultDigest: "result-digest", lineageBindingDigest: "lineage" } },
    observedMerchant: { resolutionState: "RESOLVED" },
    comparability: { classification: comparable ? "STANDALONE_COMPARABLE" : "UNKNOWN_COMPARABILITY", standaloneEligible: comparable, reasons: comparable ? [] : ["UNKNOWN"] },
    admittedBy: "fixture",
    idempotencyKey: id
});

const rows = [
    observation({ id: "rs5w-prev-high", product: products[0].atlasProductId, time: "2026-12-17T14:34:32Z", price: 946.90 }),
    observation({ id: "rs5w-prev-low", product: products[0].atlasProductId, time: "2026-12-17T14:34:32Z", price: 649.99 }),
    observation({ id: "rs5w-latest-low-z", product: products[0].atlasProductId, time: "2026-12-18T14:45:04Z", price: 649.99 }),
    observation({ id: "rs5w-latest-low-a", product: products[0].atlasProductId, time: "2026-12-18T14:45:04Z", price: 649.99 }),
    observation({ id: "rs5w-latest-high", product: products[0].atlasProductId, time: "2026-12-18T14:45:04Z", price: 946.90 }),
    observation({ id: "rs5w-ineligible", product: products[0].atlasProductId, time: "2026-12-18T14:45:04Z", price: 1, comparable: false }),
    observation({ id: "kingston-prev-high", product: products[1].atlasProductId, time: "2026-12-16T14:34:24Z", price: 912.90 }),
    observation({ id: "kingston-prev-low", product: products[1].atlasProductId, time: "2026-12-16T14:34:24Z", price: 759.99 }),
    observation({ id: "kingston-latest", product: products[1].atlasProductId, time: "2026-12-17T14:34:32Z", price: 759.99 }),
    observation({ id: "ripjaws-prev-high", product: products[2].atlasProductId, time: "2026-12-17T14:34:32Z", price: 284.82 }),
    observation({ id: "ripjaws-prev-low", product: products[2].atlasProductId, time: "2026-12-17T14:34:32Z", price: 249.99 }),
    observation({ id: "ripjaws-latest-high", product: products[2].atlasProductId, time: "2026-12-18T14:45:04Z", price: 284.82 }),
    observation({ id: "ripjaws-latest-low", product: products[2].atlasProductId, time: "2026-12-18T14:45:04Z", price: 249.99 }),
    observation({ id: "teamgroup-prev", product: products[3].atlasProductId, time: "2026-12-17T14:34:32Z", price: 259.99 }),
    observation({ id: "teamgroup-latest", product: products[3].atlasProductId, time: "2026-12-18T14:45:04Z", price: 219.99 }),
    observation({ id: "single", product: products[4].atlasProductId, time: "2026-12-18T14:45:04Z", price: 100 })
];

const project = async history => createRamTerminalPublicIntelligence({ catalog: { products }, currentRetail: { state: "NO_QUALIFYING_CURRENT_PRICE", products: [] }, historicalRepository: { getAll: async () => history }, asOf: "2026-12-18T22:35:12.962Z" });
const projection = await project(rows);
const byId = new Map(projection.lenses.ALL_RAM.productRows.map(row => [row.atlasProductId, row.history]));
for (const [id, price] of [[products[0].atlasProductId, 649.99], [products[1].atlasProductId, 759.99], [products[2].atlasProductId, 249.99]]) {
    assert.equal(byId.get(id).previousComparableObservation.itemPriceUsd, price);
    assert.equal(byId.get(id).latestComparableObservation.itemPriceUsd, price);
    assert.equal(byId.get(id).movement, "FLAT");
    assert.equal(byId.get(id).changeFromPreviousPercent, 0);
}
const teamgroup = byId.get(products[3].atlasProductId);
assert.equal(teamgroup.previousComparableObservation.itemPriceUsd, 259.99);
assert.equal(teamgroup.latestComparableObservation.itemPriceUsd, 219.99);
assert.equal(teamgroup.movement, "DOWN");
assert.equal(teamgroup.changeFromPreviousPercent, -15.39);
assert.equal(teamgroup.atObservedLow, true);
assert.equal(teamgroup.newObservedLow, true);
assert.equal(byId.get(products[4].atlasProductId).movement, "INSUFFICIENT_HISTORY");
assert.deepEqual(projection.lenses.ALL_RAM.signalSummary, { productsDownFromPrevious: 1, productsUpFromPrevious: 0, productsFlatFromPrevious: 3, productsAtObservedLow: 4, productsWithInsufficientComparableHistory: 1 });
assert.deepEqual(await project([...rows].reverse()), projection, "Selection must be stable across repository order and equal-price observation-ID ties.");

console.log("Historical movement semantics regression passed (multi-offer, tie, eligibility, movement, low, and affected-product cases).");
