import assert from "node:assert/strict";
import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRamCatalogProjection, createRamPublicProductIdentity } from "../packages/atlas/RamCatalogProjection.js";
import { createPublicRetailerDestinationProjection, loadRetailerDestinationSource } from "../packages/mercury/destinations/RetailerDestinationSource.js";
import { createPublicCurrentRetailProjection } from "../packages/mercury/current-display/PublicCurrentRetailProjection.js";
import { formatProductName } from "../public/js/modules/ramTerminal.js";
import { calculatePriceDisplayDomain, createRamProductSitemapRoutes, renderRamProductPage, selectChronologyTickIndexes, selectRelatedRamProducts } from "./ram-product-publishing.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const publicationWorkspaceRoot = path.resolve(process.env.HARDWARE_RADAR_PUBLICATION_WORKSPACE_ROOT || root);
const APPROVED_MARKETPLACE_DISCLOSURE = "Observed seller and price are timestamped. Product and all-offers links may not preselect that seller or price. Cheapest uses item price plus known shipping and mandatory fees; taxes may apply.";
const UNSUPPORTED_ENDORSEMENT_TERMINOLOGY = />[^<]*(?:\bPick\b|we tested|our testing|recommended|recommendation)[^<]*</i;
const assertNoUnsupportedEndorsementClaims = (html) => assert.doesNotMatch(html, UNSUPPORTED_ENDORSEMENT_TERMINOLOGY);
const assertMarketplaceDisclosureFacts = (html) => {
    assert.match(html, /seller[^<.]*price[^<.]*timestamp|seller[^<.]*price[^<.]*time/i);
    assert.match(html, /product[^<.]*all-offers[^<.]*not preselect[^<.]*seller[^<.]*price/i);
    assert.match(html, /Cheapest[^<.]*item price[^<.]*shipping[^<.]*mandatory fees/i);
    assert.match(html, /taxes may apply/i);
};
const read = (relativePath) => readFile(path.join(relativePath.startsWith("public/") ? publicationWorkspaceRoot : root, relativePath), "utf8");
const manifest = JSON.parse(await read("packages/atlas/atlas-manifest.json"));
const allProducts = await Promise.all(manifest.products.map(async (entry) => JSON.parse(await read(path.join("packages/atlas", entry.path)))));
const products = allProducts.filter(product => product.identity.productType === "ram");
const brands = await Promise.all(manifest.brands.map(async (entry) => JSON.parse(await read(path.join("packages/atlas", entry.path)))));
const publicProducts = products.filter(product => product.governance.lifecycleStatus === "ACTIVE" && product.governance.publicationStatus === "READY");
const retailers = await Promise.all(manifest.retailers.map(async (entry) => JSON.parse(await read(path.join("packages/atlas", entry.path)))));
const releaseManifestPath = process.env.HARDWARE_RADAR_STATIC_RELEASE_MANIFEST
  ? path.resolve(process.env.HARDWARE_RADAR_STATIC_RELEASE_MANIFEST)
  : path.join(root, "config/publication-release.json");
const releaseManifest = JSON.parse(await readFile(releaseManifestPath, "utf8"));
const releaseArtifact = JSON.parse(
  await readFile(path.resolve(path.dirname(releaseManifestPath), releaseManifest.artifact.relativePath), "utf8"),
);
const productionReleaseActive = (process.env.HARDWARE_RADAR_PUBLIC_RELEASE_ENVIRONMENT || "PREVIEW").toUpperCase() === releaseManifest.targetEnvironment;
const destinationSource = await loadRetailerDestinationSource({ sourcePath: path.join(root, "packages/mercury/destinations/production-destinations.json"), products: allProducts, retailers });
const destinations = productionReleaseActive ? JSON.parse(releaseArtifact.fileTexts.destinations) : createPublicRetailerDestinationProjection({ source: destinationSource, retailers });
const chronology = productionReleaseActive
  ? JSON.parse(releaseArtifact.fileTexts.chronology)
  : { products: [] };
const chronologicalSeriesByProduct = new Map(chronology.products.map(item => [item.atlasProductId, item]));
const currentRetail = JSON.parse(await read("public/data/ram-current-retail.json"));
const currentRetailByProduct = new Map(currentRetail.products.map(item => [item.atlasProductId, item]));
const terminal = JSON.parse(await read("public/data/ram-terminal.json"));
const terminalByProduct = new Map(terminal.lenses.ALL_RAM.productRows.map(item => [item.atlasProductId, item]));
const catalog = createRamCatalogProjection(products, { brands });
const publicCatalog = JSON.parse(await read("public/data/ram-catalog.json"));
const releasedProductIds = new Set(publicCatalog.products.map((product) => product.atlasProductId));
const releasedProducts = products.filter((product) => releasedProductIds.has(product.identity.atlasProductId));
const replay = createRamCatalogProjection([...products].reverse(), { brands: [...brands].reverse() });

assert.equal(catalog.productCount, publicProducts.length);
assert.equal(catalog.products.length, publicProducts.length);
assert.equal(new Set(catalog.products.map((product) => product.atlasProductId)).size, publicProducts.length);
assert.equal(new Set(catalog.products.map((product) => product.publicSlug)).size, publicProducts.length);
assert.equal(new Set(catalog.products.map((product) => product.publicPath)).size, publicProducts.length);
assert.equal(products.filter(product => product.governance.lifecycleStatus === "DRAFT").every(product => !catalog.products.some(item => item.atlasProductId === product.identity.atlasProductId)), true, "DRAFT products must not reach product-page generation.");
assert.deepEqual(replay, catalog, "Public identity must be deterministic across input order.");
assert.ok(catalog.products.every((product) => product.publicPath === `/ram/${product.publicSlug}/`));
assert.ok(catalog.products.every((product) => product.capacityGb === product.moduleCount * product.capacityPerModuleGb));
const teamgroupProduct = catalog.products.find((product) => product.brand === "TEAMGROUP");
assert.ok(teamgroupProduct, "A canonical TEAMGROUP product-page fixture is required.");
assert.match(renderRamProductPage(teamgroupProduct), /<h1>TEAMGROUP /, "Product pages must use the canonical TEAMGROUP public label.");
assert.equal(catalog.products.some((product) => product.brand === "TeamGroup"), false);

for (const product of products) {
    const identity = createRamPublicProductIdentity(product);
    assert.equal(identity.atlasProductId, product.identity.atlasProductId, "Atlas ID remains the authoritative identity.");
    assert.equal(identity.publicSlug, product.identity.slug, "Public routing reuses the canonical Atlas slug.");
}

const duplicateBrandProducts = catalog.products.filter((product) => formatProductName(product.brand, product.displayName) !== product.displayName);
assert.ok(duplicateBrandProducts.length > 0);
const observedDuplicate = duplicateBrandProducts.find((product) => product.atlasProductId === "ram_crucial_ct16g4dfra32a");
assert.ok(observedDuplicate);
const observedDuplicateHtml = renderRamProductPage(observedDuplicate);
assert.match(observedDuplicateHtml, /<h1>Crucial DDR4 16GB \(1×16GB\) 3200 MT\/s — CT16G4DFRA32A<\/h1>/);
assert.match(observedDuplicateHtml, /aria-current="page">Crucial DDR4 16GB \(1×16GB\) 3200 MT\/s — CT16G4DFRA32A<\/span>/);
assert.match(observedDuplicateHtml, /<meta name="description" content="Crucial DDR4 16GB \(1×16GB\) 3200 MT\/s — CT16G4DFRA32A specifications:/);
assert.doesNotMatch(observedDuplicateHtml, /<h1>Crucial Crucial|aria-current="page">Crucial Crucial|content="Crucial Crucial/);
assert.match(observedDuplicateHtml, /"@type":"Product","name":"Crucial Crucial DDR4 16GB \(1×16GB\) 3200 MT\/s"/, "Structured canonical identity must remain unchanged.");
assert.equal(observedDuplicate.publicPath, "/ram/crucial-crucial-ct16g4dfra32a/");
assert.equal(observedDuplicate.atlasProductId, "ram_crucial_ct16g4dfra32a");

const corsairFixture = { ...catalog.products.find((product) => product.brand === "Corsair"), displayName: "Corsair Corsair Vengeance DDR5" };
const corsairFixtureHtml = renderRamProductPage(corsairFixture);
assert.match(corsairFixtureHtml, new RegExp(`<h1>Corsair Vengeance DDR5 — ${corsairFixture.manufacturerPartNumber}<\\/h1>`));
assert.doesNotMatch(corsairFixtureHtml, /<h1>Corsair Corsair/);
const legitimateRepeatFixture = { ...corsairFixture, displayName: "Corsair Vengeance Vengeance DDR5" };
assert.match(renderRamProductPage(legitimateRepeatFixture), new RegExp(`<h1>Corsair Vengeance Vengeance DDR5 — ${legitimateRepeatFixture.manufacturerPartNumber}<\\/h1>`));

const collision = structuredClone(products[1]);
collision.identity.slug = products[0].identity.slug;
assert.throws(() => createRamCatalogProjection([products[0], collision]), /RAM_CATALOG_DUPLICATE_PUBLIC_SLUG/);
const unsafe = structuredClone(products[0]);
unsafe.identity.slug = "unsafe/../route";
assert.throws(() => createRamPublicProductIdentity(unsafe), /RAM_PUBLIC_IDENTITY_ATLAS_PRODUCT_INVALID/);

const titles = new Set();
const canonicals = new Set();
const headings = new Set();
const descriptions = new Set();
for (const product of publicCatalog.products) {
    const output = path.join(publicationWorkspaceRoot, "public", product.publicPath.slice(1), "index.html");
    await stat(output);
    const html = await readFile(output, "utf8");
    const related = selectRelatedRamProducts(product, publicCatalog.products);
    assert.equal(html, renderRamProductPage(product, destinations.filter(destination => destination.atlasProductId === product.atlasProductId), currentRetailByProduct.get(product.atlasProductId) ?? null, currentRetail.disclosure, terminalByProduct.get(product.atlasProductId), chronologicalSeriesByProduct.get(product.atlasProductId) ?? null, related), `${product.publicPath} must match its canonical generator.`);
    assert.equal((html.match(/<h1>/g) ?? []).length, 1);
    assert.match(html, new RegExp(`data-atlas-product-id="${product.atlasProductId}"`));
    assert.ok(html.includes(product.manufacturerPartNumber));
    assert.match(html, /href="\/ram\/">Back to the RAM catalog<\/a>/);
    assert.match(html, /href="\/ram\/terminal\/">View RAM Market Terminal<\/a>/);
    assert.match(html, /<h2 id="observed-history-heading">Prices observed by Hardware Radar<\/h2>/);
    assert.doesNotMatch(html, /"@type":"(?:Review|AggregateRating)"/);
    if (currentRetailByProduct.get(product.atlasProductId)?.offers?.length) assert.match(html, /"@type":"Offer"/);
    else assert.doesNotMatch(html, /"@type":"Offer"/);
    assertNoUnsupportedEndorsementClaims(html);
    const title = html.match(/<title>([^<]+)<\/title>/)?.[1];
    const canonical = html.match(/<link rel="canonical" href="([^"]+)">/)?.[1];
    const heading = html.match(/<h1>([^<]+)<\/h1>/)?.[1];
    const description = html.match(/<meta name="description" content="([^"]+)">/)?.[1];
    assert.ok(title && !titles.has(title), `Unique title required for ${product.publicPath}.`);
    assert.ok(canonical && !canonicals.has(canonical), `Unique canonical required for ${product.publicPath}.`);
    assert.ok(heading && !headings.has(heading), `Unique H1 required for ${product.publicPath}.`);
    assert.ok(description && !descriptions.has(description), `Unique description required for ${product.publicPath}.`);
    titles.add(title);
    canonicals.add(canonical);
    headings.add(heading);
    descriptions.add(description);
    assert.match(html, /"@type":"Product"/);
    assert.doesNotMatch(html, /"@type":"(?:Review|AggregateRating)"/);
    assert.doesNotMatch(html, /<meta name="robots" content="[^"]*noindex/i);
    assert.ok(related.length > 0 && related.length <= 4);
    assert.ok(related.every(candidate => candidate.memoryType === product.memoryType && candidate.formFactor === product.formFactor));
    for (const candidate of related) assert.match(html, new RegExp(`href="${candidate.publicPath.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}"`));
}

const discoveryBlock = html => html.match(/<!-- RAM_PRODUCT_DISCOVERY_START -->([\s\S]*?)<!-- RAM_PRODUCT_DISCOVERY_END -->/)?.[1] ?? "";
const discoveryLinks = html => [...discoveryBlock(html).matchAll(/href="(\/ram\/[a-z0-9-]+\/)"/g)].map(match => match[1]);
const discoverySurfaces = new Map([
    ["public/ram/index.html", publicCatalog.products],
    ["public/ddr4.html", publicCatalog.products.filter(product => product.memoryType === "DDR4" && product.formFactor === "DIMM")],
    ["public/ddr5.html", publicCatalog.products.filter(product => product.memoryType === "DDR5" && product.formFactor === "DIMM")],
    ["public/sodimm.html", publicCatalog.products.filter(product => product.formFactor === "SO_DIMM")]
]);
for (const [surface, expectedProducts] of discoverySurfaces) {
    const links = discoveryLinks(await read(surface));
    assert.equal(links.length, expectedProducts.length, `${surface} must expose every relevant product in server-rendered HTML.`);
    assert.deepEqual(new Set(links), new Set(expectedProducts.map(product => product.publicPath)));
}
const homepageHtml = await read("public/index.html");
const catalogPage = await read("public/ram/index.html");
assert.equal(discoveryLinks(homepageHtml).length, 0, "Homepage must not duplicate the complete product catalog.");
assert.doesNotMatch(homepageHtml, /ram-catalog-card--discovery/, "Homepage must not render catalog product cards.");
assert.doesNotMatch(homepageHtml, /home-product-directory|RAM_PRODUCT_DISCOVERY_(?:START|END)/, "Homepage must preserve its original presentation without an injected catalog callout.");
assert.match(homepageHtml, /<section id="overallSection" aria-live="polite" data-homepage-price-state="(?:qualified|unavailable)">[\s\S]*?<\/section>/, "Homepage must contain the governed certified offer or honest unavailable state.");
assert.match(homepageHtml, /<section class="category-grid price-category-grid">[\s\S]*?<section id="ddr5Section"><\/section>[\s\S]*?<section id="ddr4Section"><\/section>[\s\S]*?<section id="sodimmSection"><\/section>[\s\S]*?<\/section>/, "Homepage must retain all three comparison-card mounts in their original order.");
assert.match(homepageHtml, /<p class="current-retail-disclosure">Prices shown exclude applicable shipping, taxes, and fees\.<\/p>/, "Homepage must retain its price disclosure.");
assert.match(homepageHtml, /<section id="trustSection"><\/section>/, "Homepage must retain the trust section mount.");
assert.match(homepageHtml, /<footer id="footerContainer"><\/footer>/, "Homepage must retain the four-column footer mount.");
assert.match(homepageHtml, /<script type="module" src="js\/main\.js"><\/script>/, "Homepage must retain the comparison runtime.");
assert.match(homepageHtml, /<title>Compare RAM Prices \| Hardware Radar<\/title>/);
assert.match(homepageHtml, /<link rel="canonical" href="https:\/\/cheapestram\.com\/">/);
assert.match(homepageHtml, /<h1>Compare RAM Prices<\/h1>/);
assert.match(catalogPage, /<title>Browse RAM by Specification \| Hardware Radar<\/title>/);
assert.match(catalogPage, /<link rel="canonical" href="https:\/\/cheapestram\.com\/ram\/">/);
assert.match(catalogPage, /<h1>Browse RAM by specification<\/h1>/);
assert.notEqual(homepageHtml.match(/<title>([^<]+)/)?.[1], catalogPage.match(/<title>([^<]+)/)?.[1]);
assert.notEqual(homepageHtml.match(/<h1>([^<]+)/)?.[1], catalogPage.match(/<h1>([^<]+)/)?.[1]);
assert.match(await read("public/js/modules/ramCatalog.js"), /results\.innerHTML = ordered\.length/, "JavaScript must replace, rather than duplicate, the server-rendered catalog fallback.");

const optionalMissing = catalog.products.find((product) => !product.casLatency && !product.primaryTimings && !product.ratedVoltage);
assert.ok(optionalMissing);
const optionalHtml = renderRamProductPage(optionalMissing);
assert.doesNotMatch(optionalHtml, /CAS latency|Primary timings|Rated voltage/);

const malicious = { ...catalog.products[0], displayName: `<script>alert("x")</script>`, modelName: `<img src=x onerror=alert(1)>` };
const escaped = renderRamProductPage(malicious);
assert.doesNotMatch(escaped, /<script>alert|<img src=x/);
assert.match(escaped, /&lt;script&gt;alert/);
assert.match(escaped, /\\u003cscript\\u003ealert/);

const catalogScript = await read("public/js/modules/ramCatalog.js");
assert.match(catalogScript, /href="\$\{escapeHtml\(item\.publicPath\)\}"/);
assert.match(catalogScript, /View specifications/);
const generatedCatalog = JSON.parse(await read("public/data/ram-catalog.json"));
assert.deepEqual(generatedCatalog, publicCatalog);

const sitemap = await read("public/sitemap.xml");
const productRoutes = createRamProductSitemapRoutes(releasedProducts, { currentRetailByProduct, chronologicalSeriesByProduct });
assert.deepEqual(productRoutes, createRamProductSitemapRoutes(releasedProducts, { currentRetailByProduct, chronologicalSeriesByProduct }), "Sitemap output must be deterministic for unchanged evidence.");
assert.equal(productRoutes.length, publicCatalog.productCount);
for (const route of productRoutes) assert.equal((sitemap.match(new RegExp(`<loc>https://cheapestram\\.com${route.path}</loc>`, "g")) ?? []).length, 1);
assert.doesNotMatch(sitemap, /<loc>[^<]+\.html<\/loc>/, "Sitemap must contain final HTTP-200 route identities, not redirecting .html aliases.");
const lastmodProductId = releasedProducts[0].identity.atlasProductId;
const lastmodFixtureEpoch = Date.parse(releasedProducts[0].identity.createdAt);
const lastmodFixtureAt = (days, hours = 0) => new Date(lastmodFixtureEpoch + (days * 24 + hours) * 60 * 60 * 1000).toISOString();
const lastmodFixtureDate = (days) => lastmodFixtureAt(days).slice(0, 10);
const lastmodProduct = (updatedAt = lastmodFixtureAt(10)) => ({ ...releasedProducts[0], identity: { ...releasedProducts[0].identity, updatedAt } });
const lastmod = ({ atlas = lastmodFixtureAt(10), current = [], history = [] } = {}) => createRamProductSitemapRoutes(
    [lastmodProduct(atlas)],
    {
        currentRetailByProduct: new Map([[lastmodProductId, { offers: current.map(observedAt => ({ observedAt })) }]]),
        chronologicalSeriesByProduct: new Map([[lastmodProductId, { timestampGroups: history.map(observedAt => ({ observedAt })) }]])
    }
)[0].lastmod;
assert.equal(lastmod({ atlas: lastmodFixtureAt(17), current: [lastmodFixtureAt(1, 12)] }), lastmodFixtureDate(17), "An older offer must not backdate newer Atlas modification evidence.");
assert.equal(lastmod({ current: [lastmodFixtureAt(18, 12)] }), lastmodFixtureDate(18), "A newer published Current offer must advance lastmod.");
assert.equal(lastmod({ current: [lastmodFixtureAt(12, 12)], history: [lastmodFixtureAt(19, 12)] }), lastmodFixtureDate(19), "A newer published History observation must advance lastmod.");
assert.equal(lastmod({ atlas: lastmodFixtureAt(18, 1), current: [lastmodFixtureAt(18, 23)], history: [lastmodFixtureAt(18, 12)] }), lastmodFixtureDate(18), "Same-day evidence must produce one stable calendar date.");
assert.equal(lastmod({ atlas: lastmodFixtureAt(10), current: ["invalid"], history: ["also-invalid"] }), lastmodFixtureDate(10), "Invalid timestamps must not replace authoritative Atlas modification evidence.");
assert.equal(lastmod({ current: [lastmodFixtureAt(18, 12)] }), lastmod({ current: [lastmodFixtureAt(18, 12)] }), "Repeated lastmod generation must be deterministic.");
const ramChildRoutes = [...sitemap.matchAll(/<loc>https:\/\/cheapestram\.com(\/ram\/[^<]+\/)<\/loc>/g)].map((match) => match[1]);
assert.equal(ramChildRoutes.filter((route) => !["/ram/compare/", "/ram/terminal/"].includes(route)).length, publicCatalog.productCount);

const styles = await read("public/css/styles.css");
assert.match(styles, /\.ram-product-heading h1[^}]*overflow-wrap:anywhere/);
assert.match(styles, /@media\(max-width:650px\)[^}]*\.ram-product-main/s);
assert.match(styles, /\.ram-product-specs\{grid-template-columns:1fr\}/);
assert.match(styles, /\.ram-product-current-retail/);
assert.match(styles, /@media\(max-width:650px\)[^}]*\.ram-product-current-retail/s);
assert.match(styles, /\.ram-product-history__metrics/);
assert.match(styles, /\.ram-price-series__chart/);
assert.match(styles, /\.ram-price-series__point:focus/);
assert.match(styles, /@media\(prefers-reduced-motion:reduce\)/);
assert.match(styles, /@media\(max-width:500px\)\{\.ram-product-history,\.ram-product-methodology\{[^}]+\}\.ram-product-history__metrics\{grid-template-columns:1fr\}\}/);
assert.ok(Array.isArray(currentRetail.products), "Generated current-retail state must expose an explicit product collection.");
const pricedPage = catalog.products.find(product => destinations.some(destination => destination.atlasProductId === product.atlasProductId));
assert.ok(pricedPage);
const pricedDestination = destinations.find(destination => destination.atlasProductId === pricedPage.atlasProductId);
const fixtureRetail = {
    offers: [{ atlasProductId: pricedPage.atlasProductId, retailerName: pricedDestination.retailerDisplayName, destinationId: pricedDestination.destinationId, itemPriceUsd: 100, currency: "USD", freshness: "PUBLIC_CURRENT", observedAt: "2026-09-18T11:00:00.000Z", destinationUrl: pricedDestination.destinationUrl }],
    lowerCurrentItemPrice: { retailerName: pricedDestination.retailerDisplayName, itemPriceUsd: 100 }
};
const pricedHtml = renderRamProductPage(pricedPage, [pricedDestination], fixtureRetail, currentRetail.disclosure);
assert.match(pricedHtml, /<h2 id="current-retail-heading">Current prices<\/h2>/);
assert.match(pricedHtml, /Lowest current item price:/);
assert.match(pricedHtml, /Item price: \$100\.00 USD/);
assert.match(pricedHtml, /Price checked Sep 18, 2026/);
assert.match(pricedHtml, new RegExp(`href="${pricedDestination.destinationUrl.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}"[^>]+target="_blank"[^>]+rel="noopener noreferrer"`));
assert.match(pricedHtml, new RegExp(`View at ${pricedDestination.retailerDisplayName}`));
assert.match(pricedHtml, /Current prices are item prices\./);
assert.match(pricedHtml, /shipping and mandatory fees are included in comparisons/i);
assert.match(pricedHtml, /unknown costs are never treated as zero/i);
assert.match(pricedHtml, /"@type":"Offer"/);
assert.match(pricedHtml, /"price":"100\.00","priceCurrency":"USD","availability":"https:\/\/schema\.org\/InStock"/);
assert.match(pricedHtml, new RegExp(`"url":"${pricedDestination.destinationUrl.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}"`));
const staleOfferHtml = renderRamProductPage(pricedPage, [pricedDestination], { offers: [{ ...fixtureRetail.offers[0], freshness: "STALE" }] });
assert.doesNotMatch(staleOfferHtml, /"@type":"Offer"/, "Stale public evidence must fail closed for Product offer markup.");

const amazonDestination = destinations.find(destination => destination.retailerId === "RETAILER-0001");
assert.ok(amazonDestination, "A governed Amazon destination is required for marketplace publication coverage.");
const amazonAtlasProduct = products.find(product => product.identity.atlasProductId === amazonDestination.atlasProductId);
const amazonPublicProduct = publicCatalog.products.find(product => product.atlasProductId === amazonDestination.atlasProductId);
assert.ok(amazonAtlasProduct && amazonPublicProduct);
const amazonObservedAt = "2026-10-26T16:36:00.000Z";
const amazonAsOf = "2026-10-26T17:00:00.000Z";
const amazonOffer = {
    atlasProductId: amazonDestination.atlasProductId,
    retailerId: amazonDestination.retailerId,
    destinationId: amazonDestination.destinationId,
    priceUsd: 213.44,
    currency: "USD",
    observedAt: amazonObservedAt,
    itemPriceEligible: true,
    comparisonEligible: true,
    deliveredCostEligible: true,
    deliveredCostReasons: [],
    availability: "AVAILABLE",
    condition: "NEW",
    shippingUsd: 0,
    feesUsd: 0,
    sellerName: "Amazon"
};
const marketplaceProjection = createPublicCurrentRetailProjection({
    products: [amazonAtlasProduct],
    retailers,
    destinations: [amazonDestination],
    currentSnapshot: { offers: [amazonOffer] },
    asOf: amazonAsOf
});
assert.equal(marketplaceProjection.counts.publicCurrentEligibleOffers, 1);
assert.equal(marketplaceProjection.disclosure, APPROVED_MARKETPLACE_DISCLOSURE);
const marketplaceHtml = renderRamProductPage(amazonPublicProduct, [amazonDestination], marketplaceProjection.products[0], marketplaceProjection.disclosure);
assertMarketplaceDisclosureFacts(marketplaceHtml);
assert.match(marketplaceHtml, /Item price: \$213\.44 USD/);
assert.match(marketplaceHtml, /Price checked Oct 26, 2026/);
assert.match(marketplaceHtml, /"@type":"Offer"/);
assert.match(marketplaceHtml, /"seller":\{"@type":"Organization","name":"Amazon"\}/);
assert.match(marketplaceHtml, new RegExp(`href="${amazonDestination.destinationUrl.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}"[^>]+target="_blank"[^>]+rel="noopener noreferrer"`));
assertNoUnsupportedEndorsementClaims(marketplaceHtml);
assert.throws(() => assertNoUnsupportedEndorsementClaims("<p>Our Pick is recommended because we tested it.</p>"), assert.AssertionError);

for (const ineligibleOffer of [
    { ...amazonOffer, observedAt: "2026-10-24T00:00:00.000Z" },
    { ...amazonOffer, availability: "OUT_OF_STOCK", itemPriceEligible: false, comparisonEligible: false, deliveredCostEligible: false, deliveredCostReasons: ["OFFER_UNAVAILABLE"] },
    { ...amazonOffer, itemPriceEligible: false, comparisonEligible: false, deliveredCostEligible: false, deliveredCostReasons: ["MANDATORY_FEES_UNKNOWN"], feesUsd: null },
    { ...amazonOffer, itemPriceEligible: false, comparisonEligible: false, deliveredCostEligible: false, deliveredCostReasons: ["OFFER_INELIGIBLE"] }
]) {
    const ineligibleProjection = createPublicCurrentRetailProjection({
        products: [amazonAtlasProduct],
        retailers,
        destinations: [amazonDestination],
        currentSnapshot: { offers: [ineligibleOffer] },
        asOf: amazonAsOf
    });
    const ineligibleHtml = renderRamProductPage(amazonPublicProduct, [amazonDestination], ineligibleProjection.products[0] ?? null, ineligibleProjection.disclosure);
    assert.equal(ineligibleProjection.counts.publicCurrentEligibleOffers, 0);
    assert.doesNotMatch(ineligibleHtml, /<h2 id="current-retail-heading">Current prices<\/h2>/);
    assert.doesNotMatch(ineligibleHtml, /"@type":"(?:Offer|AggregateOffer)"/);
}

const baseSummary = terminalByProduct.get(pricedPage.atlasProductId);
const summary = (history) => ({ ...baseSummary, atlasProductId: pricedPage.atlasProductId, publicPath: pricedPage.publicPath, history });
const noHistoryHtml = renderRamProductPage(pricedPage, [], fixtureRetail, currentRetail.disclosure, summary({ status: "NO_HISTORY", admittedObservationCount: 0, comparableObservationCount: 0, distinctComparableTimestampCount: 0, movement: "INSUFFICIENT_HISTORY" }));
assert.match(noHistoryHtml, /Not enough price history yet/);
assert.match(noHistoryHtml, /not recorded enough comparable prices/i);
assert.match(noHistoryHtml, /<h2 id="current-retail-heading">Current prices<\/h2>/, "Current must remain useful without History.");
assert.doesNotMatch(noHistoryHtml, /<svg|<canvas|price-history-chart/);

const nonComparableHtml = renderRamProductPage(pricedPage, [], null, currentRetail.disclosure, summary({ status: "NO_COMPARABLE_HISTORY", admittedObservationCount: 3, comparableObservationCount: 0, distinctComparableTimestampCount: 0, movement: "INSUFFICIENT_HISTORY" }));
assert.match(nonComparableHtml, /not comparable enough to show a public history yet/i);
assert.doesNotMatch(nonComparableHtml, /<h2 id="current-retail-heading">Current prices<\/h2>/);

const oneHistory = { status: "INSUFFICIENT_HISTORY", admittedObservationCount: 2, comparableObservationCount: 2, distinctComparableTimestampCount: 1, latestComparableObservation: { observedAt: "2026-09-29T17:35:00-05:00", itemPriceUsd: 128 }, historySpanDays: 0, movement: "INSUFFICIENT_HISTORY" };
const oneHtml = renderRamProductPage(pricedPage, [], null, currentRetail.disclosure, summary(oneHistory));
assert.match(oneHtml, /Latest lowest comparable price/);
assert.match(oneHtml, /Sep 29, 2026/);
assert.match(oneHtml, /2 distinct time|1 distinct time/);
assert.match(oneHtml, /Not enough price history to show a trend yet\./);
assert.doesNotMatch(oneHtml, /Previous lowest comparable price|Observed price range|Observed history span/);

const twoHistory = { status: "COMPARABLE_HISTORY", admittedObservationCount: 2, comparableObservationCount: 2, distinctComparableTimestampCount: 2, latestComparableObservation: { observedAt: "2026-09-29T17:35:00-05:00", itemPriceUsd: 90 }, previousComparableObservation: { observedAt: "2026-09-20T17:35:00-05:00", itemPriceUsd: 100 }, historySpanDays: 9, observedMinimumItemPrice: 90, observedMaximumItemPrice: 100, movement: "DOWN", changeFromPreviousAmount: -10, atObservedLow: true };
const twoHtml = renderRamProductPage(pricedPage, [], null, currentRetail.disclosure, summary(twoHistory));
assert.match(twoHtml, /Previous lowest comparable price/);
assert.match(twoHtml, /Price change/);
assert.match(twoHtml, /↓<\/span> \$10\.00/);
assert.match(twoHtml, /lowest standalone-comparable item price at each distinct observation time/i);
assert.match(twoHtml, /Latest lowest standalone-comparable price down/);
assert.match(twoHtml, /\$90\.00–\$100\.00/);
assert.match(twoHtml, /Latest at observed low/);
assert.match(twoHtml, /9 days/);

const threeHtml = renderRamProductPage(pricedPage, [], null, currentRetail.disclosure, summary({ ...twoHistory, admittedObservationCount: 4, comparableObservationCount: 4, distinctComparableTimestampCount: 3, movement: "UP", changeFromPreviousAmount: 10, atObservedLow: false }));
assert.match(threeHtml, /3 distinct times/);
assert.match(threeHtml, /↑<\/span> \$10\.00/);
assert.doesNotMatch(threeHtml, /<svg|<canvas|sparkline/);

const series = timestampGroups => ({ schemaVersion: "1.0", methodologyVersion: "MERCURY-PUBLIC-CHRONOLOGICAL-PRICE-SERIES-P1-1.0", atlasProductId: pricedPage.atlasProductId, publicPath: pricedPage.publicPath, comparisonSemantics: "ITEM_PRICE", timestampGroups });
const domain = calculatePriceDisplayDomain([569.99, 587.09]);
assert.equal(domain.observedMinimum, 569.99);
assert.equal(domain.observedMaximum, 587.09);
assert.ok(domain.displayMinimum < domain.observedMinimum && domain.displayMaximum > domain.observedMaximum, "Observed bounds need deterministic presentation breathing room.");
const zeroDomain = calculatePriceDisplayDomain([249.99, 249.99, 249.99]);
assert.equal(zeroDomain.observedMinimum, zeroDomain.observedMaximum);
assert.ok(zeroDomain.displayRange > 0 && zeroDomain.displayMinimum < 249.99 && zeroDomain.displayMaximum > 249.99, "A flat series needs a nonzero presentation domain without changing observed prices.");
const smallDomain = calculatePriceDisplayDomain([100, 100.01]);
assert.equal(smallDomain.displayMinimum, 99.5);
assert.equal(smallDomain.displayMaximum, 100.51);
const largeDomain = calculatePriceDisplayDomain([100, 500]);
assert.equal(largeDomain.displayMinimum, 40);
assert.equal(largeDomain.displayMaximum, 560);
assert.deepEqual(selectChronologyTickIndexes(1), [0]);
assert.deepEqual(selectChronologyTickIndexes(2), [0, 1]);
assert.deepEqual(selectChronologyTickIndexes(3), [0, 1, 2]);
assert.deepEqual(selectChronologyTickIndexes(4), [0, 1, 2, 3]);
assert.deepEqual(selectChronologyTickIndexes(20), [0, 5, 10, 14, 19]);
assert.equal(new Set(selectChronologyTickIndexes(20)).size, 5);
const oneSeriesHtml = renderRamProductPage(pricedPage, [], null, currentRetail.disclosure, summary(oneHistory), series([{ observedAt: "2026-09-29T22:35:00.000Z", observations: [{ itemPriceUsd: 128, currency: "USD", retailerId: "RETAILER-0004", retailerName: "Newegg", observationCount: 1 }] }]));
assert.match(oneSeriesHtml, /<h2 id="price-series-heading">Observed price history<\/h2>/);
assert.match(oneSeriesHtml, /<table>/);
assert.doesNotMatch(oneSeriesHtml, /ram-price-series__chart/);
const multiSeriesHtml = renderRamProductPage(pricedPage, [], null, currentRetail.disclosure, summary(twoHistory), series([
    { observedAt: "2026-09-20T22:35:00.000Z", observations: [{ itemPriceUsd: 100, currency: "USD", retailerId: "RETAILER-0001", retailerName: "Amazon", observationCount: 1 }, { itemPriceUsd: 95, currency: "USD", retailerId: "RETAILER-0004", retailerName: "Newegg", observationCount: 1 }] },
    { observedAt: "2026-09-29T22:35:00.000Z", observations: [{ itemPriceUsd: 90, currency: "USD", retailerId: null, retailerName: null, observationCount: 2 }] }
]));
assert.match(multiSeriesHtml, /<svg class="ram-price-series__chart"/);
assert.match(multiSeriesHtml, /aria-describedby="price-series-summary-/);
assert.equal((multiSeriesHtml.match(/class="ram-price-series__point/g) ?? []).length, 3);
assert.match(multiSeriesHtml, /Amazon, \$100\.00 USD/);
assert.match(multiSeriesHtml, /Newegg, \$95\.00 USD/);
assert.match(multiSeriesHtml, /Retailer not canonically attributed/);
assert.match(multiSeriesHtml, />2<\/td>/);
assert.doesNotMatch(multiSeriesHtml, /<polyline|<path|prediction|forecast|recommendation/i);
assert.match(multiSeriesHtml, /tabindex="0" role="img"/);
assert.match(multiSeriesHtml, /Hardware Radar does not observe prices continuously/);
assert.match(multiSeriesHtml, /<circle[^>]+aria-label="Amazon[^"]+" cx="68"/);
assert.match(multiSeriesHtml, /<rect[^>]+aria-label="Newegg[^"]+" x="63"/, "Same-time Amazon circle and Newegg square must share center X=68 without chronological jitter.");
assert.doesNotMatch(multiSeriesHtml, /y="30"|y="222"/, "Display-domain and plot padding must keep point centers off plot boundaries.");
const equalSeriesHtml = renderRamProductPage(pricedPage, [], null, currentRetail.disclosure, summary(twoHistory), series([
    { observedAt: "2026-09-20T22:35:00.000Z", observations: [{ itemPriceUsd: 249.99, currency: "USD", retailerId: "RETAILER-0001", retailerName: "Amazon", observationCount: 1 }] },
    { observedAt: "2026-09-29T22:35:00.000Z", observations: [{ itemPriceUsd: 249.99, currency: "USD", retailerId: "RETAILER-0004", retailerName: "Newegg", observationCount: 1 }] }
]));
assert.equal((equalSeriesHtml.match(/\$249\.99 USD/g) ?? []).length >= 2, true);
assert.doesNotMatch(equalSeriesHtml, /NaN|Infinity|<polyline|<path/);
const fourGroups = Array.from({ length: 4 }, (_, index) => ({ observedAt: `2026-09-${String(20 + index).padStart(2, "0")}T12:00:00.000Z`, observations: [{ itemPriceUsd: 100 + index, currency: "USD", retailerId: "RETAILER-0001", retailerName: "Amazon", observationCount: 1 }] }));
const fourSeriesHtml = renderRamProductPage(pricedPage, [], null, currentRetail.disclosure, summary(twoHistory), series(fourGroups));
assert.equal((fourSeriesHtml.match(/class="ram-price-series__x-label"/g) ?? []).length, 4);
assert.match(fourSeriesHtml, /Sep 20, 2026/);
assert.match(fourSeriesHtml, /Sep 23, 2026/);
const denseGroups = Array.from({ length: 20 }, (_, index) => ({ observedAt: `2026-09-${String(index + 1).padStart(2, "0")}T12:00:00.000Z`, observations: [{ itemPriceUsd: 100 + index, currency: "USD", retailerId: "RETAILER-0001", retailerName: "Amazon", observationCount: 1 }] }));
const denseSeriesHtml = renderRamProductPage(pricedPage, [], null, currentRetail.disclosure, summary(twoHistory), series(denseGroups));
assert.equal((denseSeriesHtml.match(/class="ram-price-series__x-label"/g) ?? []).length, 5, "Dense series must use a bounded representative tick set.");
assert.match(denseSeriesHtml, /Sep 1, 2026/);
assert.match(denseSeriesHtml, /Sep 20, 2026/);
assert.equal(renderRamProductPage(pricedPage, [], null, currentRetail.disclosure, summary(twoHistory), series(fourGroups)), fourSeriesHtml, "Chart coordinates and ticks must rebuild deterministically.");
assert.throws(() => renderRamProductPage(pricedPage, [], null, "", baseSummary, { ...series([]), atlasProductId: "wrong" }), /RAM_PRODUCT_CHRONOLOGICAL_SERIES_BINDING_INVALID/);

const flatHtml = renderRamProductPage(pricedPage, [], null, currentRetail.disclosure, summary({ ...twoHistory, movement: "FLAT", changeFromPreviousAmount: 0, latestComparableObservation: { ...twoHistory.latestComparableObservation, itemPriceUsd: 100 }, observedMinimumItemPrice: 100 }));
assert.match(flatHtml, /—<\/span> Unchanged/);
assert.match(flatHtml, /Current prices and price history are checked separately\./);
assert.match(flatHtml, /unknown costs are never treated as zero/i);
assert.doesNotMatch(flatHtml, /all-time low|best ever|good price|bad price|prediction|recommendation/i);
assert.throws(() => renderRamProductPage(pricedPage, [], null, "", { ...baseSummary, atlasProductId: "wrong" }), /RAM_PRODUCT_TERMINAL_SUMMARY_BINDING_INVALID/);

const [homepage, ddr5, ddr4, sodimm, guides] = await Promise.all([read("public/index.html"), read("public/ddr5.html"), read("public/ddr4.html"), read("public/sodimm.html"), read("public/guides/index.html")]);
assert.match(homepage, /<h1>Compare RAM Prices<\/h1>/);
assert.match(ddr5, /<h1>Compare DDR5 RAM Prices<\/h1>/);
assert.match(ddr4, /<h1>Compare DDR4 RAM Prices<\/h1>/);
assert.match(sodimm, /<h1>Compare Laptop RAM Prices<\/h1>/);
assert.match(guides, /<h1>Hardware Buying Guides<\/h1>/);
assert.equal([...sitemap.matchAll(/<loc>https:\/\/cheapestram\.com\/guides\/[^<]*<\/loc>/g)].length, 6);

console.log(`GROWTH-003 canonical/public RAM identity contract passed (${catalog.productCount} canonical; ${publicCatalog.productCount} released routes).`);
