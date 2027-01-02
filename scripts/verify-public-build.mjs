import { readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { generateSitemap, parseEditorialSource, renderArticle, renderGuidesIndex, validateArticleMetadata } from "./editorial-publishing.mjs";
import { createRamCatalogProjection } from "../packages/atlas/RamCatalogProjection.js";
import { createSsdCatalogProjection } from "../packages/atlas/SsdCatalogProjection.js";
import { createRamProductSitemapRoutes, renderRamProductPage, selectRelatedRamProducts } from "./ram-product-publishing.mjs";
import { createPublicRetailerDestinationProjection, loadRetailerDestinationSource } from "../packages/mercury/destinations/RetailerDestinationSource.js";
import { validatePublicCurrentRetailProjection } from "../packages/mercury/current-display/PublicCurrentRetailProjection.js";
import { createEmptyPublicCurrentRetailProjection } from "../packages/mercury/current-display/PublicCurrentRetailProjection.js";
import { loadStaticPublicationRelease } from "./static-publication-release-runtime.mjs";
import { renderSsdCatalogPage, renderSsdProductPage, renderSsdTerminal, ssdRoutes } from "./ssd-product-publishing.mjs";
import { winnerToDisplayProduct } from "../public/js/modules/marketData.js";
import { serializeCertifiedHomepage } from "../public/js/modules/renderOverall.js";

const runtimeRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const workspaceRoot = path.resolve(process.env.HARDWARE_RADAR_PUBLICATION_WORKSPACE_ROOT || runtimeRoot);
const publicOutputRoot = path.resolve(process.env.HARDWARE_RADAR_PUBLIC_OUTPUT_ROOT || path.join(workspaceRoot, "public"));
if (publicOutputRoot !== path.join(workspaceRoot, "public")) throw new Error("PUBLIC_OUTPUT_ROOT_CONFLICT");
const scopeArgument = process.argv.slice(2).find(value => value.startsWith("--scope="))?.slice("--scope=".length);
const verificationScope = String(scopeArgument ?? process.env.HARDWARE_RADAR_PUBLIC_BUILD_SCOPE ?? "FULL").toUpperCase();
if (!["FULL", "PRICE_PUBLICATION"].includes(verificationScope)) throw new Error(`PUBLIC_VERIFICATION_SCOPE_INVALID:${verificationScope}`);
const pricePublication = verificationScope === "PRICE_PUBLICATION";
const canonicalText = (contents) => contents.toString("utf8").replaceAll("\r\n", "\n");
async function snapshot(directory, { exclude = [] } = {}, prefix = "") {
    const result = new Map();
    for (const entry of (await readdir(directory)).sort()) {
        if (prefix === "" && exclude.includes(entry)) continue;
        const fullPath = path.join(directory, entry);
        const relativePath = path.posix.join(prefix, entry);
        const info = await stat(fullPath);
        if (info.isDirectory()) for (const [key, value] of await snapshot(fullPath, { exclude }, relativePath)) result.set(key, value);
        else result.set(relativePath, await readFile(fullPath));
    }
    return result;
}
async function verifyProjection(label, source, destination, options) {
    const [expected, actual] = await Promise.all([snapshot(source, options), snapshot(destination)]);
    const errors = [];
    for (const [file, contents] of expected) {
        if (!actual.has(file)) errors.push(`${label}: missing public artifact ${file}`);
        else if (canonicalText(contents) !== canonicalText(actual.get(file))) errors.push(`${label}: stale public artifact ${file}`);
    }
    for (const file of actual.keys()) if (!expected.has(file)) errors.push(`${label}: unexpected public artifact ${file}`);
    return errors;
}
const errors = pricePublication ? [] : [
    ...(await verifyProjection("Atlas", path.join(runtimeRoot, "packages", "atlas"), path.join(publicOutputRoot, "data", "atlas"), { exclude: ["tests", "README.md"] })),
    ...(await verifyProjection("Forge", path.join(runtimeRoot, "apps", "forge"), path.join(publicOutputRoot, "forge"), { exclude: ["README.md"] }))
];
try {
    const staticRoutes = JSON.parse(await readFile(path.join(runtimeRoot, "content", "site-routes.json"), "utf8"));
    const sourceRoot = path.join(runtimeRoot, "content", "guides");
    const names = (await readdir(sourceRoot)).filter((name) => name.endsWith(".md") && name !== "README.md").sort();
    const rawArticles = await Promise.all(names.map(async (name) => ({ name, ...parseEditorialSource(await readFile(path.join(sourceRoot, name), "utf8"), name) })));
    const knownRoutes = [...staticRoutes.map((route) => route.path), ...rawArticles.map((article) => article.metadata.canonicalPath)];
    const articles = rawArticles.map((article) => ({ ...article, metadata: validateArticleMetadata(article.metadata, { knownRoutes }) }));
    const atlasManifest = JSON.parse(await readFile(path.join(runtimeRoot, "packages", "atlas", "atlas-manifest.json"), "utf8"));
    const atlasProducts = await Promise.all(atlasManifest.products.map(async (entry) => JSON.parse(await readFile(path.join(runtimeRoot, "packages", "atlas", entry.path), "utf8"))));
    const atlasBrands = await Promise.all(atlasManifest.brands.map(async (entry) => JSON.parse(await readFile(path.join(runtimeRoot, "packages", "atlas", entry.path), "utf8"))));
    const publicAtlasProductIds = new Set(createRamCatalogProjection(atlasProducts.filter(product => product?.identity?.productType === "ram"), { brands: atlasBrands }).products.map((product) => product.atlasProductId));
    const publicAtlasProducts = atlasProducts.filter((product) => publicAtlasProductIds.has(product.identity?.atlasProductId));
    const ssdCatalog = createSsdCatalogProjection(atlasProducts.filter(product => product?.identity?.productType === "ssd"), { brands: atlasBrands });
    const publicCurrent = JSON.parse(await readFile(path.join(publicOutputRoot, "data", "ram-current-retail.json"), "utf8"));
    const releaseManifestPath = path.resolve(process.env.HARDWARE_RADAR_STATIC_RELEASE_MANIFEST || path.join(runtimeRoot, "config", "publication-release.json"));
    const releaseManifest = JSON.parse(await readFile(releaseManifestPath, "utf8"));
    const releaseArtifact = JSON.parse(await readFile(path.resolve(path.dirname(releaseManifestPath), releaseManifest.artifact.relativePath), "utf8"));
    const publicChronology = JSON.parse(releaseArtifact.fileTexts.chronology);
    const ssdCurrent = JSON.parse(await readFile(path.join(publicOutputRoot, "data", "ssd-current-retail.json"), "utf8"));
    const expectedSitemap = generateSitemap({ staticRoutes, articles, additionalRoutes: [...createRamProductSitemapRoutes(publicAtlasProducts, { currentRetailByProduct: new Map(publicCurrent.products.map(item => [item.atlasProductId, item])), chronologicalSeriesByProduct: new Map(publicChronology.products.map(item => [item.atlasProductId, item])) }), ...ssdRoutes(ssdCatalog, ssdCurrent.asOf)] });
    const actualSitemap = await readFile(path.join(publicOutputRoot, "sitemap.xml"), "utf8");
    if (expectedSitemap !== actualSitemap) errors.push("Editorial: sitemap.xml is stale or not deterministically generated.");
    if (/fixture-memory-notation|scripts\/fixtures\/editorial/.test(actualSitemap)) errors.push("Editorial: fixture content leaked into the production sitemap.");
    if (!pricePublication) for (const article of articles) {
        const output = path.join(publicOutputRoot, article.metadata.canonicalPath.slice(1), "index.html");
        const actual = await readFile(output, "utf8");
        const expected = renderArticle(article);
        if (actual !== expected) errors.push(`Editorial: stale generated article ${article.metadata.canonicalPath}`);
        if ((actual.match(/<h1>/g) ?? []).length !== 1) errors.push(`Editorial: ${article.metadata.canonicalPath} must contain one H1.`);
        if (!actual.includes('"@type":"Article"') || !actual.includes('"@type":"BreadcrumbList"')) errors.push(`Editorial: ${article.metadata.canonicalPath} is missing structured data.`);
        if (!actual.includes('aria-label="Breadcrumb"')) errors.push(`Editorial: ${article.metadata.canonicalPath} is missing visible breadcrumbs.`);
        if (/<script[^>]*>\s*alert\(|javascript:/i.test(actual)) errors.push(`Editorial: unsafe output in ${article.metadata.canonicalPath}.`);
    }
    if (!pricePublication) {
        const guidesMetadata = JSON.parse(await readFile(path.join(workspaceRoot, "content", "guides-index.json"), "utf8"));
        const guidesOutput = await readFile(path.join(publicOutputRoot, "guides", "index.html"), "utf8");
        if (guidesOutput !== renderGuidesIndex(guidesMetadata, articles)) errors.push("Editorial: stale generated Guides index.");
    }
    const editorialRoutes = [...actualSitemap.matchAll(/<loc>https:\/\/cheapestram\.com(\/guides\/[^<]*)<\/loc>/g)].map((match) => match[1]);
    const expectedEditorialRoutes = ["/guides/", "/guides/ram/", "/guides/ram/16gb-vs-32gb/", "/guides/ram/check-ram-compatibility/", "/guides/ram/ddr4-vs-ddr5/", "/guides/ram/ram-speed-cas-latency/"];
    if (editorialRoutes.length !== expectedEditorialRoutes.length || expectedEditorialRoutes.some((route) => !editorialRoutes.includes(route))) errors.push("Editorial: production sitemap must contain exactly the Guides index, RAM hub, and four approved RAM spokes.");
} catch (error) { errors.push(`Editorial: verification failed (${error.message}).`); }
try {
    const manifest = JSON.parse(await readFile(path.join(runtimeRoot, "packages", "atlas", "atlas-manifest.json"), "utf8"));
    const products = await Promise.all(manifest.products.map(async (entry) => JSON.parse(await readFile(path.join(runtimeRoot, "packages", "atlas", entry.path), "utf8"))));
    const brands = await Promise.all(manifest.brands.map(async (entry) => JSON.parse(await readFile(path.join(runtimeRoot, "packages", "atlas", entry.path), "utf8"))));
    const retailers = await Promise.all(manifest.retailers.map(async (entry) => JSON.parse(await readFile(path.join(runtimeRoot, "packages", "atlas", entry.path), "utf8"))));
    const destinationSource = await loadRetailerDestinationSource({ sourcePath: path.join(runtimeRoot, "packages", "mercury", "destinations", "production-destinations.json"), products, retailers });
    let destinations = createPublicRetailerDestinationProjection({ source: destinationSource, retailers });
    const currentRetail = JSON.parse(await readFile(path.join(publicOutputRoot, "data", "ram-current-retail.json"), "utf8"));
    const currentRetailReport = validatePublicCurrentRetailProjection(currentRetail);
    if (!currentRetailReport.valid) errors.push(`Current retail: ${currentRetailReport.errors.join(",")}.`);
    const staticRelease = await loadStaticPublicationRelease({
        manifestPath: path.resolve(process.env.HARDWARE_RADAR_STATIC_RELEASE_MANIFEST || path.join(runtimeRoot, "config", "publication-release.json")),
        targetEnvironment: (process.env.HARDWARE_RADAR_PUBLIC_RELEASE_ENVIRONMENT || "PREVIEW").toUpperCase(),
        evaluatedAt: currentRetail.asOf
    });
    const portfolioFiles = staticRelease.exposed ? staticRelease.portfolio?.fileTexts : null;
    if (portfolioFiles) destinations = JSON.parse(portfolioFiles.destinations);
    const expectedReleasedRetail = portfolioFiles ? JSON.parse(portfolioFiles.current) : staticRelease.exposed ? staticRelease.projection : createEmptyPublicCurrentRetailProjection({ asOf: currentRetail.asOf, state: "NO_CURRENT_RETAIL_STATE" });
    if (JSON.stringify(currentRetail) !== JSON.stringify(expectedReleasedRetail)) errors.push("Current retail: public artifact does not match the certified static release-control result.");
    const canonicalHomepage = await readFile(path.join(runtimeRoot, "public", "index.html"), "utf8");
    const homepageWinner = winnerToDisplayProduct(currentRetail, "overall", "overall", "Cheapest RAM Today");
    const expectedHomepage = serializeCertifiedHomepage(canonicalHomepage, homepageWinner);
    const actualHomepage = await readFile(path.join(publicOutputRoot, "index.html"), "utf8");
    if (actualHomepage !== expectedHomepage) errors.push("Homepage: content outside the governed certified-price region changed or the certified winner is stale.");
    const productIds = new Set(products.map(item => item.identity.atlasProductId));
    const retailerIds = new Set(retailers.map(item => item.id));
    const destinationIds = new Set(destinations.map(item => item.destinationId));
    for (const item of currentRetail.products ?? []) for (const offer of item.offers ?? []) {
        if (!productIds.has(offer.atlasProductId)) errors.push(`Current retail: unknown Atlas product ${offer.atlasProductId}.`);
        if (!retailerIds.has(offer.retailerId)) errors.push(`Current retail: unknown Atlas retailer ${offer.retailerId}.`);
        if (!destinationIds.has(offer.destinationId)) errors.push(`Current retail: unknown retailer destination ${offer.destinationId}.`);
    }
    const currentRetailByProduct = new Map((currentRetail.products ?? []).map(item => [item.atlasProductId, item]));
    const catalog = portfolioFiles ? JSON.parse(portfolioFiles.catalog) : createRamCatalogProjection(products.filter(product => product?.identity?.productType === "ram"), { brands });
    const expected = `${JSON.stringify(catalog, null, 2)}\n`;
    const actual = await readFile(path.join(publicOutputRoot, "data", "ram-catalog.json"), "utf8");
    if (actual !== expected) errors.push("Atlas catalog: ram-catalog.json is stale or not deterministically generated.");
    await stat(path.join(publicOutputRoot, "ram", "index.html"));
    const ssdCatalog = createSsdCatalogProjection(products, { brands });
    const actualSsdCatalog = await readFile(path.join(publicOutputRoot, "data", "ssd-catalog.json"), "utf8");
    if (actualSsdCatalog !== `${JSON.stringify(ssdCatalog, null, 2)}\n`) errors.push("Atlas catalog: ssd-catalog.json is stale or not deterministically generated.");
    if (ssdCatalog.productCount) {
        const ssdCurrent = JSON.parse(await readFile(path.join(publicOutputRoot, "data", "ssd-current-retail.json"), "utf8"));
        const ssdCurrentByProduct = new Map(ssdCurrent.products.map(item => [item.atlasProductId, item]));
        const ssdHistoryByProduct = new Map((portfolioFiles?.ssdChronology ? JSON.parse(portfolioFiles.ssdChronology).products : []).map(item => [item.atlasProductId, item]));
        const storagePage = await readFile(path.join(publicOutputRoot, "ssd/terminal/index.html"), "utf8");
        if (storagePage !== renderSsdTerminal({ catalog: ssdCatalog, currentByProduct: ssdCurrentByProduct, historyByProduct: ssdHistoryByProduct, asOf: ssdCurrent.asOf, durableOnly: staticRelease.currentMode === "EXPIRED_DURABLE_ONLY" })) errors.push("SSD terminal: stale public intelligence.");
        const ssdIndex = await readFile(path.join(publicOutputRoot, "ssd", "index.html"), "utf8");
        if (ssdIndex !== renderSsdCatalogPage({ catalog: ssdCatalog, currentByProduct: ssdCurrentByProduct })) errors.push("SSD catalog: public index is stale or not deterministically generated.");
        for (const product of ssdCatalog.products) {
            const page = await readFile(path.join(publicOutputRoot, product.publicPath.slice(1), "index.html"), "utf8");
            if (page !== renderSsdProductPage({ product, current: ssdCurrentByProduct.get(product.atlasProductId), history: ssdHistoryByProduct.get(product.atlasProductId), destinations: destinations.filter(item => item.atlasProductId === product.atlasProductId) })) errors.push(`SSD catalog: stale product page ${product.publicPath}`);
        }
    }
    const terminal = portfolioFiles ? JSON.parse(portfolioFiles.terminal) : null;
    const chronology = portfolioFiles ? JSON.parse(portfolioFiles.chronology) : null;
    const terminalByProduct = new Map((terminal?.lenses?.ALL_RAM?.productRows ?? []).map(item => [item.atlasProductId, item]));
    const chronologyByProduct = new Map((chronology?.products ?? []).map(item => [item.atlasProductId, item]));
    if (portfolioFiles) {
        const actualTerminal = await readFile(path.join(publicOutputRoot, "data", "ram-terminal.json"), "utf8");
        if (actualTerminal !== portfolioFiles.terminal) errors.push("RAM Terminal: public artifact does not match the certified portfolio.");
        try { await stat(path.join(publicOutputRoot, "ram", "market-snapshots")); errors.push("RAM portfolio: excluded snapshot route is present."); } catch (error) { if (error.code !== "ENOENT") throw error; }
    }
    for (const product of catalog.products) {
        const output = path.join(publicOutputRoot, product.publicPath.slice(1), "index.html");
        const page = await readFile(output, "utf8");
        if (page !== renderRamProductPage(product, destinations.filter(item => item.atlasProductId === product.atlasProductId), currentRetailByProduct.get(product.atlasProductId) ?? null, currentRetail.disclosure, terminalByProduct.get(product.atlasProductId) ?? null, chronologyByProduct.get(product.atlasProductId) ?? null, selectRelatedRamProducts(product, catalog.products))) errors.push(`Atlas catalog: stale product page ${product.publicPath}`);
    }
} catch (error) { errors.push(`Atlas catalog: projection missing or invalid (${error.message}).`); }
for (const internal of ["sentinel", "mercury"]) {
    try { await stat(path.join(publicOutputRoot, "data", internal)); errors.push(`${internal}: internal package must not be present in public/data.`); }
    catch (error) { if (error.code !== "ENOENT") throw error; }
}
try {
    const published = JSON.parse(await readFile(path.join(publicOutputRoot, "data", "market-snapshot.json"), "utf8"));
    if (published.schemaVersion !== "1.0") errors.push("Publication: market snapshot schemaVersion must be 1.0.");
    for (const scope of ["overall", "ddr5", "ddr4", "sodimm"]) if (!published.scopes?.[scope]) errors.push(`Publication: missing ${scope} scope.`);
} catch (error) { errors.push(`Publication: market-snapshot.json missing or invalid (${error.message}).`); }
if (errors.length) { console.error(errors.join("\n")); process.exitCode = 1; }
else console.log(pricePublication
    ? "Price-publication artifacts match the certified release and scoped publication boundary."
    : "Public deployment artifacts match canonical platform sources and publication boundary.");
