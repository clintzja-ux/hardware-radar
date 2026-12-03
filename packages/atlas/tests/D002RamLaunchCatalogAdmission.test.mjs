import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile, readdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { validateRepository } from "../ProductValidator.js";
import RamRuleSet from "../../sentinel/extensions/ram/RamRuleSet.js";
import {
    D002_BLOCKED_MPNS,
    D002_EXISTING_ANCHOR_MPN,
    D002_RAM_LAUNCH_CANDIDATES
} from "./fixtures/D002RamLaunchCatalogFixtures.mjs";
import {
    B002_ACTIVATION_PRODUCT_IDS,
    createB002ActivationFixture
} from "./fixtures/B002RamLaunchCohortActivationFixtures.mjs";
import { ATLAS_PRE_EXPANSION_PRODUCT_IDS } from "../AtlasPreExpansionLifecycleReview.js";
import { loadHistoricalAtlasSnapshot } from "./fixtures/HistoricalAtlasGitFixtures.mjs";

const manifestUrl = new URL("../atlas-manifest.json", import.meta.url);
const anchorUrl = new URL("../products/ram/ddr5/HR-RAM-DDR5-000001-corsair-vengeance-32gb-6000-cl30.json", import.meta.url);
const manifest = JSON.parse(await readFile(fileURLToPath(manifestUrl), "utf8"));
const ramManifestEntries = manifest.products.filter(({ productType }) => productType === "ram");
const anchorBytes = await readFile(fileURLToPath(anchorUrl));
const anchor = JSON.parse(anchorBytes.toString("utf8"));
const records = D002_RAM_LAUNCH_CANDIDATES.map(({ record }) => record);
const canonicalRecords = await Promise.all(manifest.products.map(async ({ path }) =>
    JSON.parse(await readFile(fileURLToPath(new URL(`../${path}`, import.meta.url)), "utf8"))
));
const admittedSnapshot = loadHistoricalAtlasSnapshot("149d4fa44f2adf586379cd03e785b781ea193d8d");
const admittedRecords = admittedSnapshot.products;
const canonicalProductFiles = (await readdir(
    fileURLToPath(new URL("../products/ram/", import.meta.url)),
    { recursive: true }
)).filter((path) => path.endsWith(".json"));
const requiredBrands = new Set(records.map(({ identity }) => identity.brand));
const registeredBrandIds = new Set(manifest.brands.map(({ brandId }) => brandId));

assert.equal(records.length, 21, "D-002 fixture batch must contain exactly 21 new READY candidates.");
assert.ok(manifest.counts.products >= 22, "The D-002B anchor plus 21 certified products must remain admitted.");
assert.equal(canonicalRecords.length, manifest.counts.products);
assert.equal(canonicalProductFiles.length, ramManifestEntries.length, "Every canonical RAM product file must be registered exactly once.");
assert.equal(canonicalRecords[0].identity.atlasProductId, manifest.products[0].atlasProductId);
for (const fixture of records) {
    const canonical = admittedRecords.find(
        ({ identity }) => identity.atlasProductId === fixture.identity.atlasProductId
    );
    assert.ok(canonical, `Missing admitted product ${fixture.identity.atlasProductId}.`);
    let expected = B002_ACTIVATION_PRODUCT_IDS.includes(fixture.identity.atlasProductId)
        ? createB002ActivationFixture(fixture)
        : fixture;
    if (ATLAS_PRE_EXPANSION_PRODUCT_IDS.includes(fixture.identity.atlasProductId)) {
        expected = structuredClone(fixture);
        expected.identity = { ...expected.identity, recordRevision: 2, updatedAt: "2026-09-08T05:58:28.556Z", updatedBy: "human:Clinton_Ramsook" };
        expected.governance = { ...expected.governance, publicationStatus: "READY", lifecycleStatus: "ACTIVE", humanReviewRequired: false, reviewedBy: "human:Clinton_Ramsook", reviewedAt: "2026-09-08T05:58:28.556Z", changeReason: "ATLAS-ACTIVATION-002 authorized pre-expansion RAM lifecycle review; no retail, acquisition, market, price, or publication authority implied." };
    }
    assert.deepEqual(canonical, expected, `${fixture.identity.manufacturerPartNumber} differs from its certified lifecycle fixture.`);
}
assert.equal(anchor.identity.manufacturerPartNumber, D002_EXISTING_ANCHOR_MPN);
assert.deepEqual(
    [...requiredBrands].filter((brand) => brand !== "Corsair").sort(),
    ["Crucial", "G.SKILL", "Kingston", "TeamGroup"],
    "Production admission must register the four non-Corsair brands through Atlas governance."
);
const originalLaunchBrandIds = [
    "BRAND-CORSAIR",
    "BRAND-CRUCIAL",
    "BRAND-GSKILL",
    "BRAND-KINGSTON",
    "BRAND-KLEVV",
    "BRAND-LEXAR",
    "BRAND-PATRIOT",
    "BRAND-PNY",
    "BRAND-SILICON-POWER",
    "BRAND-TEAMGROUP",
    "BRAND-TRANSCEND",
    "BRAND-TIMETEC",
    "BRAND-XPG"
];
assert.deepEqual(originalLaunchBrandIds.filter((brandId) => registeredBrandIds.has(brandId)), originalLaunchBrandIds);
assert.deepEqual(
    [...requiredBrands].filter((brand) => !registeredBrandIds.has(`BRAND-${brand.replaceAll(/[^A-Za-z0-9]+/g, "").toUpperCase()}`)),
    [],
    "Every D-002 fixture brand prerequisite must resolve canonically."
);
assert.equal(
    createHash("sha256").update(anchorBytes).digest("hex"),
    "566c05fe7481db350bf4be26e21489734d3245408f1c4aca08c2a9bb18628f99",
    "The existing Corsair anchor must remain byte-for-byte unchanged."
);

const report = validateRepository(canonicalRecords);
assert.equal(report.valid, true, JSON.stringify(report.errors, null, 2));

const ids = records.map(({ identity }) => identity.atlasProductId);
const mpns = records.map(({ identity }) => identity.manufacturerPartNumber);
assert.equal(new Set(ids).size, 21, "All proposed Atlas IDs must be unique.");
assert.equal(new Set(mpns.map((mpn) => mpn.toLowerCase())).size, 21, "All proposed exact MPNs must be unique.");
assert.equal(mpns.includes(D002_EXISTING_ANCHOR_MPN), false, "The anchor must not be duplicated.");
for (const blockedMpn of D002_BLOCKED_MPNS) {
    assert.equal(mpns.includes(blockedMpn), false, `${blockedMpn} must remain outside D-002 admission.`);
}
assert.equal(mpns.includes("KF432C16BBK2/16"), true, "Slash punctuation must remain canonical.");
assert.equal(mpns.includes("KF436C16RB12K2/32"), true, "Slash punctuation must remain canonical.");
assert.equal(mpns.includes("KVR32N22D8/32"), true, "Slash punctuation must remain canonical.");
assert.equal(mpns.includes("KVR32S22S8/16"), true, "Slash punctuation must remain canonical.");

for (const product of records) {
    for (const rule of RamRuleSet.rules) {
        assert.equal(
            rule.validate(product).result,
            "PASS",
            `${product.identity.manufacturerPartNumber} failed ${rule.ruleId}`
        );
    }
    const { classification, capacity } = product.extension.data;
    assert.equal(capacity.capacityGb, capacity.moduleCount * capacity.capacityPerModuleGb);
    assert.equal(classification.buffering, "UNBUFFERED");
    assert.notEqual(classification.eccType, "SIDEBAND_ECC");
    assert.equal(product.governance.publicationStatus, "PENDING");
    assert.equal(product.governance.humanReviewRequired, true);
}

const counts = D002_RAM_LAUNCH_CANDIDATES.reduce((result, { slotId }) => {
    if (slotId.startsWith("DDR5-DESKTOP-")) result.ddr5Desktop += 1;
    else if (slotId.startsWith("DDR4-DESKTOP-")) result.ddr4Desktop += 1;
    else if (slotId.startsWith("SODIMM-")) result.sodimm += 1;
    return result;
}, { ddr5Desktop: 0, ddr4Desktop: 0, sodimm: 0 });
assert.deepEqual(counts, { ddr5Desktop: 8, ddr4Desktop: 6, sodimm: 7 });
assert.deepEqual(
    { ddr5Desktop: counts.ddr5Desktop + 1, ddr4Desktop: counts.ddr4Desktop, sodimm: counts.sodimm },
    { ddr5Desktop: 9, ddr4Desktop: 6, sodimm: 7 },
    "The certified batch plus the anchor must represent 22 of 24 launch slots."
);

for (const { slotId, record } of D002_RAM_LAUNCH_CANDIDATES) {
    const { classification } = record.extension.data;
    if (slotId.startsWith("DDR5-DESKTOP-")) {
        assert.deepEqual(
            [classification.memoryType, classification.formFactor, classification.applicationClass],
            ["DDR5", "DIMM", "DESKTOP"]
        );
    } else if (slotId.startsWith("DDR4-DESKTOP-")) {
        assert.deepEqual(
            [classification.memoryType, classification.formFactor, classification.applicationClass],
            ["DDR4", "DIMM", "DESKTOP"]
        );
    } else {
        assert.equal(classification.formFactor, "SO_DIMM");
        assert.equal(classification.applicationClass, "LAPTOP");
        assert.equal(["DDR4", "DDR5"].includes(classification.memoryType), true);
    }
}

const forbiddenKeys = new Set([
    "retailerId", "retailer", "price", "availability", "affiliate", "affiliateUrl",
    "publicationAuthority", "currentPrice", "cheapest", "pick"
]);
function assertNoMarketAuthority(value, path = "$") {
    if (Array.isArray(value)) {
        value.forEach((entry, index) => assertNoMarketAuthority(entry, `${path}[${index}]`));
        return;
    }
    if (!value || typeof value !== "object") return;
    for (const [key, child] of Object.entries(value)) {
        assert.equal(forbiddenKeys.has(key), false, `Forbidden market-authority field at ${path}.${key}`);
        assertNoMarketAuthority(child, `${path}.${key}`);
    }
}
canonicalRecords.forEach((record) => assertNoMarketAuthority(record));

console.log("D-002 RAM launch catalog fixture certification tests passed.");
