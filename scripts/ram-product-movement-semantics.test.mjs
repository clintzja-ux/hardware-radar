import assert from "node:assert/strict";
import { renderRamProductPage } from "./ram-product-publishing.mjs";

const product = {
    atlasProductId: "ram_fixture_movement",
    publicSlug: "fixture-movement",
    publicPath: "/ram/fixture-movement/",
    brand: "Fixture",
    productFamily: "Movement",
    modelName: "Movement TEST-32",
    displayName: "Fixture Movement DDR5 32GB (2×16GB) 6000 MT/s",
    manufacturerPartNumber: "TEST-32",
    memoryType: "DDR5",
    capacityGb: 32,
    moduleCount: 2,
    capacityPerModuleGb: 16,
    formFactor: "DIMM",
    dataRateMtps: 6000,
    eccType: "NONE",
    buffering: "UNBUFFERED",
    xmpSupport: "UNKNOWN",
    expoSupport: "UNKNOWN"
};
const terminalSummary = {
    atlasProductId: product.atlasProductId,
    publicPath: product.publicPath,
    history: {
        status: "COMPARABLE_HISTORY",
        admittedObservationCount: 4,
        comparableObservationCount: 4,
        distinctComparableTimestampCount: 2,
        latestComparableObservation: { observedAt: "2026-12-18T14:45:04Z", itemPriceUsd: 90 },
        previousComparableObservation: { observedAt: "2026-12-17T14:34:32Z", itemPriceUsd: 100 },
        observedMinimumItemPrice: 90,
        observedMaximumItemPrice: 120,
        historySpanDays: 1,
        movement: "DOWN",
        changeFromPreviousAmount: -10,
        changeFromPreviousPercent: -10,
        atObservedLow: true,
        newObservedLow: true
    }
};
const html = renderRamProductPage(product, [], null, "", terminalSummary);
assert.match(html, /Movement uses the lowest standalone-comparable item price at each distinct observation time/);
assert.match(html, /Latest lowest comparable price/);
assert.match(html, /Previous lowest comparable price/);
assert.match(html, /Latest lowest standalone-comparable price down \$10\.00 from previous lowest standalone-comparable price/);
assert.match(html, /Latest at observed low/);
assert.doesNotMatch(html, /Latest comparable observation down/);

console.log("RAM product historical movement presentation contract passed.");
