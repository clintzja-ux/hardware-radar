import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createRamCatalogProjection, RAM_CATALOG_ORDER } from "../packages/atlas/RamCatalogProjection.js";
import { generateSitemap } from "./editorial-publishing.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const publicationWorkspaceRoot = path.resolve(process.env.HARDWARE_RADAR_PUBLICATION_WORKSPACE_ROOT || root);
const read = (relativePath) => readFile(path.join(relativePath.startsWith("public/") ? publicationWorkspaceRoot : root, relativePath), "utf8");
const manifest = JSON.parse(await read("packages/atlas/atlas-manifest.json"));
const products = await Promise.all(manifest.products.map(async (entry) => JSON.parse(await read(path.join("packages/atlas", entry.path)))));
const brands = await Promise.all(manifest.brands.map(async (entry) => JSON.parse(await read(path.join("packages/atlas", entry.path)))));
const ramProducts = products.filter(product => product.identity.productType === "ram");
const publicProducts = ramProducts.filter(product => product.governance.lifecycleStatus === "ACTIVE" && product.governance.publicationStatus === "READY");
const catalog = createRamCatalogProjection(ramProducts, { brands });
const replay = createRamCatalogProjection([...ramProducts].reverse(), { brands: [...brands].reverse() });

assert.equal(catalog.schemaVersion, "1.0");
assert.equal(catalog.catalogType, "ATLAS_RAM_PRODUCT_CATALOG");
assert.equal(catalog.defaultOrder, RAM_CATALOG_ORDER);
assert.equal(catalog.productCount, publicProducts.length);
assert.equal(catalog.products.length, publicProducts.length);
assert.equal(new Set(catalog.products.map((item) => item.atlasProductId)).size, publicProducts.length);
assert.equal(products.filter(product => product.governance.lifecycleStatus === "DRAFT").every(product => !catalog.products.some(item => item.atlasProductId === product.identity.atlasProductId)), true);
const unknownLifecycle = structuredClone(products[0]);
unknownLifecycle.governance.lifecycleStatus = "UNKNOWN";
unknownLifecycle.governance.publicationStatus = "UNKNOWN";
assert.equal(createRamCatalogProjection([unknownLifecycle]).productCount, 0);
const unresolvedBrand = structuredClone(publicProducts[0]);
unresolvedBrand.identity.brand = "Unresolved Fixture Brand";
unresolvedBrand.identity.displayName = "Unresolved Fixture Brand RAM";
assert.equal(createRamCatalogProjection([unresolvedBrand], { brands }).products[0].brand, "Unresolved Fixture Brand", "Unresolved public brands must preserve established projection behavior.");
assert.deepEqual(replay, catalog, "Catalog projection must not depend on manifest input order.");
assert.equal(Object.isFrozen(catalog), true);
assert.ok(catalog.products.every((item) => item.capacityGb === item.moduleCount * item.capacityPerModuleGb));

const invalidProduct = structuredClone(products[0]);
invalidProduct.identity.modelName = "";
assert.throws(
    () => createRamCatalogProjection([invalidProduct]),
    /RAM_CATALOG_ATLAS_PRODUCT_INVALID/,
    "Invalid Atlas records must fail closed rather than enter the public catalog."
);

const compareCatalogText = (left, right) => {
    const a = String(left).toLowerCase();
    const b = String(right).toLowerCase();
    return a < b ? -1 : a > b ? 1 : 0;
};
const expectedBrandFilters = [...new Set(catalog.products.map((item) => item.brand))].sort(compareCatalogText);
assert.deepEqual(catalog.filters.brands, expectedBrandFilters);
assert.deepEqual(replay.filters.brands, expectedBrandFilters, "Case-equivalent brand labels must remain deterministic across manifest replay.");
assert.ok(catalog.filters.brands.includes("TEAMGROUP"), "The canonical TEAMGROUP display label must be public.");
assert.equal(catalog.filters.brands.includes("TeamGroup"), false, "Case-equivalent TEAMGROUP labels must not split the public brand filter.");
const teamgroupProductIds = publicProducts.filter((product) => product.identity.brand.toLowerCase() === "teamgroup").map((product) => product.identity.atlasProductId).sort();
assert.deepEqual(catalog.products.filter((product) => product.brand === "TEAMGROUP").map((product) => product.atlasProductId).sort(), teamgroupProductIds);
assert.ok(catalog.filters.brands.includes("ADATA"), "ADATA must remain a distinct commercial product label.");
assert.ok(catalog.filters.brands.includes("XPG"), "XPG must remain a distinct commercial product label.");
assert.deepEqual(catalog.filters.memoryTypes, [...new Set(catalog.products.map((item) => item.memoryType))].sort());
assert.deepEqual(catalog.filters.capacitiesGb, [...new Set(catalog.products.map((item) => item.capacityGb))].sort((left, right) => left - right));

const forbidden = new Set(["price", "currentprice", "retailer", "retailerid", "sourceurl", "affiliateurl", "availability", "shipping", "condition", "cheapest", "pick", "rank", "rankingauthority"]);
const visit = (value) => {
    if (Array.isArray(value)) return value.forEach(visit);
    if (!value || typeof value !== "object") return;
    for (const [key, child] of Object.entries(value)) {
        assert.equal(forbidden.has(key.toLowerCase()), false, `Catalog must not project market field ${key}.`);
        visit(child);
    }
};
visit(catalog);

const releasedCatalog = JSON.parse(await read("public/data/ram-catalog.json"));
assert.equal(releasedCatalog.schemaVersion, catalog.schemaVersion);
assert.equal(releasedCatalog.catalogType, catalog.catalogType);
assert.equal(releasedCatalog.products.length, releasedCatalog.productCount);
assert.equal(new Set(releasedCatalog.products.map((item) => item.atlasProductId)).size, releasedCatalog.productCount);
assert.ok(releasedCatalog.productCount <= catalog.productCount, "A release-bound catalog may remain a historical subset of canonical Atlas until a successor release is authorized.");
const canonicalById = new Map(catalog.products.map((item) => [item.atlasProductId, item]));
for (const item of releasedCatalog.products) {
    const serializedCanonical = JSON.parse(JSON.stringify(canonicalById.get(item.atlasProductId)));
    assert.equal(item.brand.toLowerCase(), serializedCanonical.brand.toLowerCase(), `Released catalog brand identity drifted for ${item.atlasProductId}.`);
    assert.equal(item.displayName.toLowerCase(), serializedCanonical.displayName.toLowerCase(), `Released catalog display identity drifted for ${item.atlasProductId}.`);
    assert.deepEqual({ ...item, brand: serializedCanonical.brand, displayName: serializedCanonical.displayName }, serializedCanonical, `Released catalog identity drifted for ${item.atlasProductId}.`);
}
const releasedTimetec = releasedCatalog.products.find((item) => item.atlasProductId === "ram_timetec_76tt26nus2r8_16gk2");
assert.equal(Object.hasOwn(releasedTimetec, "productFamily"), false, "Undefined optional productFamily values must remain omitted from public JSON.");

const browserModule = await import(pathToFileURL(path.join(root, "public/js/modules/ramCatalog.js")));
const filter = (values) => browserModule.filterRamCatalogProducts(catalog.products, values);
const cardProduct = catalog.products[0];
const governedOffer = { itemPriceUsd: 129.99, retailerName: "Newegg", retailerId: "RETAILER-0004", destinationId: "mer_dest_fixture", destinationUrl: "https://click.linksynergy.com/deeplink?id=fixture&mid=44583&murl=https%3A%2F%2Fwww.newegg.com%2Fp%2FN82E16800000000", freshness: "PUBLIC_CURRENT", comparisonEligible: true, sellerName: "Marketplace Seller", observedAt: "2026-10-26T16:36:00.000Z", priceCorrespondingAction: false };
const renderCard = current => browserModule.renderRamCatalogCard(cardProduct, new Map([[cardProduct.atlasProductId, current]]));
const affiliateCard = renderCard({ lowerCurrentItemPrice: governedOffer, eligibleOfferCount: 2, offers: [governedOffer, { ...governedOffer, retailerName: "Amazon", destinationUrl: "https://www.amazon.com/dp/B000000000", itemPriceUsd: 139.99 }] });
assert.match(affiliateCard, /\$129\.99 USD[\s\S]*?<small>Newegg · Seller: Marketplace Seller · Observed Oct 26, 2026, 4:36 PM UTC<\/small>/, "The action must use the exact offer whose price is displayed and disclose its seller and observation time.");
assert.match(affiliateCard, /View at Newegg/);
assert.match(affiliateCard, /href="https:\/\/click\.linksynergy\.com\/deeplink\?id=fixture&amp;mid=44583&amp;murl=/, "The effective governed affiliate destination must be preserved exactly, not reconstructed.");
assert.match(affiliateCard, /target="_blank" rel="noopener noreferrer"/);
assert.match(affiliateCard, /aria-label="View [^"]+ at Newegg"/);
assert.match(affiliateCard, /Seller: Marketplace Seller/);
assert.match(affiliateCard, /Observed Oct 26, 2026, 4:36 PM UTC/);
assert.match(affiliateCard, /observed seller and price may not be preselected/);
const ordinaryCard = renderCard({ lowerCurrentItemPrice: null, eligibleOfferCount: 1, offers: [{ ...governedOffer, retailerName: "Amazon", destinationUrl: "https://www.amazon.com/dp/B000000000" }] });
assert.match(ordinaryCard, /View at Amazon/);
assert.match(ordinaryCard, /href="https:\/\/www\.amazon\.com\/dp\/B000000000"/);
for (const [label, product] of [
    ["DDR4", catalog.products.find(item => item.memoryType === "DDR4" && item.formFactor === "DIMM")],
    ["DDR5", catalog.products.find(item => item.memoryType === "DDR5" && item.formFactor === "DIMM")],
    ["SO-DIMM", catalog.products.find(item => item.formFactor === "SO_DIMM")]
]) {
    assert.ok(product, `${label} catalog fixture is required.`);
    const rendered = browserModule.renderRamCatalogCard(product, new Map([[product.atlasProductId, { lowerCurrentItemPrice: governedOffer, eligibleOfferCount: 1, offers: [governedOffer] }]]));
    assert.match(rendered, /View at Newegg/, `${label} cards must use the shared retailer action.`);
}
for (const offer of [
    { ...governedOffer, destinationUrl: null },
    { ...governedOffer, destinationUrl: "http://www.newegg.com/p/N82E16800000000" },
    { ...governedOffer, freshness: "STALE" },
    { ...governedOffer, comparisonEligible: false }
]) {
    const rendered = renderCard({ lowerCurrentItemPrice: offer, eligibleOfferCount: 1, offers: [offer] });
    assert.doesNotMatch(rendered, /ram-catalog-card__retailer/, "An ineligible or destination-less offer must not create a retailer action.");
    assert.match(rendered, /View specifications/);
    assert.match(rendered, />Compare</);
}
assert.doesNotMatch(renderCard(null), /ram-catalog-card__retailer/, "Cards without Current evidence must not expose a retailer action.");
assert.equal(filter({ query: "CMK32GX5M2B6000Z30" }).length, 1);
for (const mpn of ["KF560C30BBEA-8", "KF560C36BBEA-8", "CMK16GX5M2B5200Z40", "F5-6000J3636F16GX1-RS5K"]) {
    assert.equal(filter({ query: mpn }).length, 1, `${mpn} must resolve through exact-MPN catalog search.`);
}
assert.equal(filter({ query: "6000z30" }).length, 2);
assert.ok(filter({ query: "Corsair" }).length >= 3);
assert.ok(filter({ query: "Crucial Pro" }).length >= 2);
assert.equal(filter({ query: "  cRuCiAl   pRo  " }).length, filter({ query: "crucial pro" }).length);
assert.ok(filter({ memoryType: "DDR4" }).length > 0);
assert.ok(filter({ memoryType: "DDR5" }).length > 0);
assert.ok(filter({ formFactor: "DIMM" }).length > 0);
assert.ok(filter({ formFactor: "SO_DIMM" }).length > 0);
assert.ok(filter({ capacityGb: "32" }).length > 0);
assert.ok(filter({ moduleCount: "1" }).length > 0);
assert.ok(filter({ dataRateMtps: "5600" }).length > 0);
assert.ok(filter({ brand: "Kingston" }).length > 0);
assert.equal(filter({ memoryType: "DDR5", formFactor: "SO_DIMM", capacityGb: "32", moduleCount: "1", dataRateMtps: "5600", brand: "Corsair" }).length, 1);
assert.equal(filter({ query: "does-not-exist" }).length, 0);
assert.equal(filter(browserModule.EMPTY_RAM_CATALOG_FILTERS).length, catalog.productCount);

const [html, script, styles, sitemap, homepage, ddr5, ddr4, sodimm, header, footer] = await Promise.all([
    read("public/ram/index.html"), read("public/js/modules/ramCatalog.js"), read("public/css/styles.css"), read("public/sitemap.xml"),
    read("public/index.html"), read("public/ddr5.html"), read("public/ddr4.html"), read("public/sodimm.html"),
    read("public/js/modules/renderHeader.js"), read("public/js/modules/renderFooter.js")
]);
assert.equal((html.match(/<h1>/g) ?? []).length, 1);
assert.match(html, /<h1>Browse RAM by specification<\/h1>/);
assert.match(html, /<label for="ramCatalogQuery">Search products<\/label>/);
for (const name of ["brand", "memoryType", "capacityGb", "formFactor", "moduleCount", "dataRateMtps"]) assert.match(html, new RegExp(`<select name="${name}">`));
assert.match(html, /role="status" aria-live="polite"/);
assert.match(html, /<ul id="ramCatalogResults"[^>]*aria-label="RAM catalog results"/);
assert.match(html, /<link rel="canonical" href="https:\/\/cheapestram\.com\/ram\/">/);
assert.match(html, /<meta property="og:url" content="https:\/\/cheapestram\.com\/ram\/">/);
assert.match(html, /<meta name="twitter:card" content="summary">/);
assert.match(html, /"@type":"CollectionPage"/);
assert.doesNotMatch(html, /"@type":"(?:Product|Offer|AggregateOffer|Review|AggregateRating)"/);
assert.match(script, /No RAM products match these filters\./);
assert.match(script, /form\.reset\(\)/);
assert.match(script, /We couldn't load the RAM catalog/);
assert.doesNotMatch(script, /governed Atlas projection/);
assert.match(script, /ram-current-retail\.json/);
assert.match(script, /Current tracked price/);
assert.match(html, /Prices shown exclude applicable shipping, taxes, and fees\./);
assert.match(styles, /@media\(max-width:600px\)[^}]*\.catalog-breadcrumbs/s);
assert.match(styles, /\.ram-catalog-filter-grid,.ram-catalog-grid\{grid-template-columns:1fr\}/);
assert.match(styles, /\.ram-catalog-card__retailer\{min-height:44px/);
assert.match(styles, /@media\(max-width:600px\)[^\n]*\.ram-catalog-card__retailer\{width:100%\}/);
assert.ok(html.includes('<meta name="description" content="Browse and compare RAM by brand, DDR generation, capacity, form factor and speed. Check compatibility and explore tracked prices and price history.">'));
const staticRoutes = JSON.parse(await read("content/site-routes.json"));
const staticSitemap = generateSitemap({ staticRoutes, articles: [] });
for (const route of ["/ram/", "/ddr4"]) {
    const loc = `<loc>https://cheapestram.com${route}</loc>`;
    assert.equal(sitemap.split(loc).length - 1, 1, `Expected one public URL for ${route}`);
    assert.ok(staticSitemap.includes(`${loc}\n    <lastmod>2026-12-29</lastmod>`), `Expected the reviewed catalog expansion date for ${route}`);
}
assert.equal((header.match(/<a href=/g) ?? []).length, 6, "Primary navigation must expose the established RAM links plus SSD catalog discovery.");
assert.match(header, /ram\/">RAM Catalog/);
assert.match(header, /ssd\/">SSD Catalog/);
assert.match(header, /ram\/compare\/">Compare/);
assert.match(header, /ram\/terminal\/">Market Terminal/);
assert.match(footer, /href="\$\{basePath\}ram\/">RAM Catalog<\/a>/);
assert.match(footer, /href="\$\{basePath\}ram\/compare\/">Compare RAM<\/a>/);
assert.match(homepage, /<h1>Compare RAM Prices<\/h1>/);
assert.match(ddr5, /<h1>Compare DDR5 RAM Prices<\/h1>/);
assert.match(ddr4, /<h1>Compare DDR4 RAM Prices<\/h1>/);
assert.match(sodimm, /<h1>Compare Laptop RAM Prices<\/h1>/);

console.log(`GROWTH-002 static Atlas RAM catalog contract passed (${catalog.productCount} products).`);
