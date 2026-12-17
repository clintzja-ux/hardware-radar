import assert from "node:assert/strict";
import { access, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const publicRoot = path.join(root, "public");
const readPublic = (relativePath) => readFile(path.join(publicRoot, relativePath), "utf8");

const categoryPages = ["ddr5.html", "ddr4.html", "sodimm.html"];
const categoryModules = [
    "js/modules/pages/ddr5.js",
    "js/modules/pages/ddr4.js",
    "js/modules/pages/sodimm.js"
];

const pageIdentity = new Map([
    ["index.html", ["Compare RAM Prices | Hardware Radar", "Compare RAM Prices", "https://cheapestram.com/"]],
    ["ddr5.html", ["Compare DDR5 RAM Prices | Hardware Radar", "Compare DDR5 RAM Prices", "https://cheapestram.com/ddr5"]],
    ["ddr4.html", ["Compare DDR4 RAM Prices | Hardware Radar", "Compare DDR4 RAM Prices", "https://cheapestram.com/ddr4"]],
    ["sodimm.html", ["Compare Laptop RAM Prices | Hardware Radar", "Compare Laptop RAM Prices", "https://cheapestram.com/sodimm"]],
    ["about.html", ["About Hardware Radar", "About Hardware Radar", "https://cheapestram.com/about"]],
    ["how-we-choose.html", ["How We Compare RAM Prices | Hardware Radar", "How We Choose", "https://cheapestram.com/how-we-choose"]],
    ["contact.html", ["Contact | Hardware Radar", "Contact", "https://cheapestram.com/contact"]],
    ["affiliate-disclosure.html", ["Affiliate Disclosure | Hardware Radar", "Affiliate Disclosure", "https://cheapestram.com/affiliate-disclosure"]],
    ["privacy-policy.html", ["Privacy Policy | Hardware Radar", "Privacy Policy", "https://cheapestram.com/privacy-policy"]],
    ["terms.html", ["Terms of Use | Hardware Radar", "Terms of Use", "https://cheapestram.com/terms"]]
]);

for (const [file, [title, heading, url]] of pageIdentity) {
    const source = await readPublic(file);
    assert.match(source, new RegExp(`<title>${title.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}</title>`));
    assert.match(source, new RegExp(`<h1>${heading.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}</h1>`));
    assert.match(source, new RegExp(`<link rel="canonical" href="${url.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}">`));
    assert.match(source, new RegExp(`property="og:url"[\\s\\S]{0,80}content="${url.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}"`));
    assert.equal((source.match(/<main(?:\s|>)/g) ?? []).length, 1, `${file} must contain one main landmark.`);
    assert.equal((source.match(/<\/main>/g) ?? []).length, 1, `${file} must close its main landmark.`);
    assert.equal((source.match(/<section(?:\s|>)/g) ?? []).length, (source.match(/<\/section>/g) ?? []).length, `${file} section markup must be balanced.`);
    if (/<h3>/.test(source)) assert.match(source, /<h2>/, `${file} must not skip directly from h1 to h3.`);
    assert.doesNotMatch(source, /Controller\s*$/);
}

for (const obsoletePath of [
    "data/ram.json",
    "data/ram/ddr5.json",
    "data/ram/ddr4.json",
    "data/ram/sodimm.json",
    "js/modules/data.js",
    "js/modules/renderDecisionPaths.js"
]) {
    await assert.rejects(access(path.join(publicRoot, obsoletePath)), { code: "ENOENT" });
}

const loader = await readPublic("js/modules/loadCategory.js");
assert.match(loader, /loadCurrentRetailSnapshot\(\)/);
assert.doesNotMatch(loader, /fetch\(path\)/);
assert.match(loader, /Unsupported governed market scope/);
assert.match(loader, /winnerToDisplayProduct/);

for (const file of categoryModules) {
    assert.doesNotMatch(await readPublic(file), /data\/ram\//);
}

for (const file of [...categoryPages, ...categoryModules]) {
    const source = await readPublic(file);
    assert.doesNotMatch(source, /Gaming Pick|RGB Pick|Workstation Pick|Upgrade Pick|Business Pick|href=["']#["']/i);
}

for (const file of categoryPages) {
    const source = await readPublic(file);
    assert.equal((source.match(/<main(?:\s|>)/g) ?? []).length, 1, `${file} must contain one main landmark.`);
    assert.match(source, /aria-live="polite"/);
}

for (const file of categoryModules) {
    const source = await readPublic(file);
    assert.match(source, /catch \(error\)/);
    assert.match(source, /renderRecommendationError/);
    assert.match(source, /renderExpandableComparison\(\[\]/);
}

const productionCopy = await Promise.all([
    "index.html",
    ...categoryPages,
    "how-we-choose.html",
    "js/modules/renderTrust.js",
    "js/modules/renderOverall.js",
    "js/modules/renderCategory.js",
    "js/modules/renderFooter.js"
].map(readPublic));
for (const source of productionCopy) {
    assert.doesNotMatch(source, /updated throughout the day|prices verified throughout the day|today['’]s best verified|next-lowest verified/i);
    assert.doesNotMatch(source, /cheapest (?:on )?(?:the )?(?:entire )?internet|cheapest everywhere|market-wide cheapest|final delivered price/i);
}

const homepage = await readPublic("index.html");
assert.match(homepage, /<h1>Compare RAM Prices<\/h1>/);
assert.match(homepage, /Find the cheapest RAM from the retailers we track\./);
assert.match(homepage, /Compare current RAM prices across DDR5, DDR4 and laptop memory\./);
assert.equal((homepage.match(/id="(?:ddr5|ddr4|sodimm)Section"/g) ?? []).length, 3);
assert.doesNotMatch(homepage, /eccSection|Server\s*\/\s*ECC/i);

const homepageRuntime = await readPublic("js/main.js");
assert.match(homepageRuntime, /Cheapest RAM Today/);
assert.match(homepageRuntime, /Cheapest DDR5 Today/);
assert.match(homepageRuntime, /Cheapest DDR4 Today/);
assert.match(homepageRuntime, /Cheapest Laptop RAM Today/);
assert.doesNotMatch(homepageRuntime, /eccSection|Server\s*\/\s*ECC/i);

const containers = new Map();
globalThis.document = {
    getElementById(id) {
        if (!containers.has(id)) containers.set(id, { innerHTML: "", setAttribute() {} });
        return containers.get(id);
    }
};
const { renderRecommendation } = await import(pathToFileURL(path.join(publicRoot, "js/modules/renderRecommendation.js")));
renderRecommendation({
    title: "Cheapest DDR5 Today",
    displayName: "Example RAM 32GB",
    brand: "Example",
    model: "RAM",
    bestFor: "Fixture",
    capacity: "32GB",
    memoryType: "DDR5",
    speed: "6000 MT/s",
    price: "99.00",
    retailer: "Retailer",
    priceBasis: "Listed price",
    shippingMessage: "Shipping not verified",
    formFactor: "DIMM",
    offerUrl: "https://retailer.example/item"
}, "recommendation");
assert.match(containers.get("recommendation").innerHTML, /target="_blank"/);
assert.match(containers.get("recommendation").innerHTML, /rel="noopener noreferrer"/);
assert.match(containers.get("recommendation").innerHTML, /Prices shown exclude applicable shipping, taxes, and fees\./);
assert.match(containers.get("recommendation").innerHTML, /Cheapest DDR5 Today/);
assert.doesNotMatch(containers.get("recommendation").innerHTML, /Comparison note|Item-price comparison/);

const { renderOverallUnavailable, serializeCertifiedHomepage } = await import(pathToFileURL(path.join(publicRoot, "js/modules/renderOverall.js")));
const { winnerToDisplayProduct } = await import(pathToFileURL(path.join(publicRoot, "js/modules/marketData.js")));
const publicOffer = { atlasProductId: "ram_one", brand: "Example", family: "Winner", displayName: "Example Winner", publicPath: "ram/example-winner/", totalCapacityGb: 32, moduleCount: 2, capacityPerModuleGb: 16, ddrGeneration: "DDR5", formFactor: "DIMM", speedMtps: 6000, itemPriceUsd: 99, currency: "USD", retailerId: "RETAILER-0001", retailerName: "Retailer A", destinationUrl: "https://retailer.example/a", observedAt: "2026-08-31T12:00:00Z", comparisonSemantics: "ITEM_PRICE" };
const projected = winnerToDisplayProduct({ winners: { ddr5: publicOffer }, products: [{ offers: [publicOffer] }] }, "ddr5", "ddr5", "Cheapest DDR5 Today");
renderOverallUnavailable("overallSection");
assert.match(containers.get("overallSection").innerHTML, /Compare RAM by type, capacity and speed/);
assert.match(containers.get("overallSection").innerHTML, /Current prices are temporarily unavailable/);
assert.match(containers.get("overallSection").innerHTML, /Browse the catalog and product specifications/);
assert.doesNotMatch(containers.get("overallSection").innerHTML, /publication requirements|governed candidates|E2S/i);
const { renderOverall } = await import(pathToFileURL(path.join(publicRoot, "js/modules/renderOverall.js")));
renderOverall([{ ...projected, section: "overall" }]);
assert.match(containers.get("overallSection").innerHTML, /CHEAPEST RAM TODAY/);
assert.match(containers.get("overallSection").innerHTML, /Price checked/);
assert.doesNotMatch(containers.get("overallSection").innerHTML, /Comparison note|Item-price comparison|prices checked|trusted retailer/i);
assert.match(containers.get("overallSection").innerHTML, /DDR5 • 32GB • 6000 MT\/s/);
assert.match(containers.get("overallSection").innerHTML, /data-currency="USD"/);
assert.match(containers.get("overallSection").innerHTML, /data-atlas-product-id="ram_one"/);
const homepageTemplate = await readPublic("index.html");
const certifiedHomepage = serializeCertifiedHomepage(homepageTemplate, { ...projected, section: "overall" });
assert.match(certifiedHomepage, /data-homepage-price-state="qualified"/);
assert.match(certifiedHomepage, /href="https:\/\/retailer\.example\/a"/);
assert.equal(serializeCertifiedHomepage(homepageTemplate, { ...projected, section: "overall" }), certifiedHomepage, "certified homepage generation must be byte deterministic");
assert.match(serializeCertifiedHomepage(homepageTemplate, null), /data-homepage-price-state="unavailable"/);
assert.throws(() => serializeCertifiedHomepage(homepageTemplate, { ...projected, offerUrl: "javascript:alert(1)" }), /HOMEPAGE_RETAILER_URL_INVALID/);

const { renderCategoryUnavailable } = await import(pathToFileURL(path.join(publicRoot, "js/modules/renderCategory.js")));
renderCategoryUnavailable("ddr5Section", "DDR5", "ddr5");
assert.match(containers.get("ddr5Section").innerHTML, /Browse DDR5/);
assert.match(containers.get("ddr5Section").innerHTML, /Compare products, specifications and available retailer links/);
assert.match(containers.get("ddr5Section").innerHTML, /href="\/ddr5"/);
renderCategoryUnavailable("ddr4Section", "DDR4", "ddr4");
assert.match(containers.get("ddr4Section").innerHTML, /href="\/ddr4"/);
renderCategoryUnavailable("sodimmSection", "Laptop RAM", "sodimm");
assert.match(containers.get("sodimmSection").innerHTML, /href="\/sodimm"/);
const { renderCategory } = await import(pathToFileURL(path.join(publicRoot, "js/modules/renderCategory.js")));
renderCategory([{ ...projected, publicPath: publicOffer.publicPath, section: "ddr5", title: "Cheapest DDR5 Today" }], "ddr5", "ddr5Section", "Browse DDR5 RAM");
assert.match(containers.get("ddr5Section").innerHTML, /Lowest current item price/);
assert.match(containers.get("ddr5Section").innerHTML, /href="ram\/example-winner\/"/);
assert.match(containers.get("ddr5Section").innerHTML, /Price checked/);
assert.doesNotMatch(containers.get("ddr5Section").innerHTML, /Comparison note|Item-price comparison/);

assert.equal(projected.price, "99.00");
assert.equal(projected.shippingMessage, "Shipping, taxes and fees excluded");
assert.equal(projected.comparisonSemantics, "ITEM_PRICE");
assert.equal(winnerToDisplayProduct({ winners: { ddr5: null }, products: [] }, "ddr5", "ddr5", "DDR5"), null);
const comparisonSource = await readPublic("js/modules/renderExpandableComparison.js");
assert.match(comparisonSource, /shippingMessage/);
assert.match(comparisonSource, /target="_blank" rel="noopener noreferrer"/);
assert.match(comparisonSource, /type="button" class="comparison-toggle" aria-expanded="false" aria-controls=/);
assert.match(comparisonSource, /class="comparison-content" id="\$\{contentId\}" hidden/);
assert.match(comparisonSource, /setAttribute\("aria-expanded", String\(!isOpen\)\)/);
assert.match(comparisonSource, /aria-label="View \$\{product\.brand\} \$\{product\.model\} at \$\{product\.retailer\}"/);

const styles = await readPublic("css/styles.css");
assert.match(styles, /\.comparison-toggle:focus-visible/);
assert.match(styles, /@media\(max-width:600px\)[\s\S]*?\.comparison-item\{[\s\S]*?flex-direction:column/);
assert.match(styles, /\.comparison-item a\{[\s\S]*?min-height:44px/);
assert.match(styles, /\.category-grid\{[\s\S]*?grid-template-columns:repeat\(3,1fr\)/);
assert.match(styles, /\.current-retail-disclosure\{max-width:1150px;margin:16px auto 32px;padding:0 20px/);
assert.match(styles, /@media\(max-width:600px\)[\s\S]*?\.price-row\{flex-wrap:wrap/);
assert.match(styles, /\.verified-time\{[\s\S]*?color:#047857/);
assert.match(styles, /font-size-adjust:\.545/);
assert.match(styles, /\.price-category-grid\{[\s\S]*?min-height:240px/);

const polishedHomepage = await readPublic("index.html");
assert.equal((polishedHomepage.match(/Prices shown exclude applicable shipping, taxes, and fees\./g) ?? []).length, 1);
assert.match(polishedHomepage, /<header id="headerContainer"><div class="site-header">/);
assert.equal((polishedHomepage.match(/governed-homepage-price:start/g) ?? []).length, 1);
assert.equal((polishedHomepage.match(/governed-homepage-price:end/g) ?? []).length, 1);
assert.doesNotMatch(polishedHomepage, /Inter:wght@300/);
assert.match(polishedHomepage, /Inter:wght@400;500;600;700/);
assert.ok(homepageRuntime.indexOf('renderHeader("headerContainer")') < homepageRuntime.indexOf("loadCurrentRetailSnapshot()"), "shared header must render before market-data loading");
assert.equal((homepageRuntime.match(/homepagePriceState !== "qualified"/g) ?? []).length, 2, "certified homepage price content must survive both normal initialization and secondary-data failure");

const methodology = await readPublic("how-we-choose.html");
assert.match(methodology, /lowest qualifying listed price within its monitored coverage/);
assert.match(methodology, /may not include shipping, tax, or other mandatory charges/);
assert.match(methodology, /Affiliate relationships do not determine/i);

for (const file of ["about.html", "how-we-choose.html", "affiliate-disclosure.html", "terms.html"]) {
    assert.doesNotMatch(await readPublic(file), /recommendation|verified pricing|today['’]s best/i);
}

const contact = await readPublic("contact.html");
assert.match(contact, /Have a question, spotted an incorrect price, found a broken retailer link, or want to suggest a product/);
assert.match(contact, /mailto:support@cheapestram\.com/);
assert.equal((contact.match(/href="mailto:support@cheapestram\.com"/g) ?? []).length, 1);
assert.doesNotMatch(contact, /launch QA|outbound retailer outreach/);

const privacy = await readPublic("privacy-policy.html");
assert.match(privacy, /Google Analytics/);
assert.match(privacy, /Microsoft Clarity/);

const marketSnapshot = JSON.parse(await readPublic("data/market-snapshot.json"));
for (const scope of ["overall", "ddr5", "ddr4", "sodimm"]) {
    assert.equal(marketSnapshot.scopes[scope].status, "INSUFFICIENT_DATA");
    assert.equal(marketSnapshot.scopes[scope].cheapest, null);
    assert.deepEqual(marketSnapshot.scopes[scope].alternatives, []);
}
const currentRetail = JSON.parse(await readPublic("data/ram-current-retail.json"));
assert.equal(currentRetail.comparisonSemantics, "TOTAL_ACQUISITION_COST");
assert.match(currentRetail.disclosure, /seller[^.]*price[^.]*timestamp/i);
assert.match(currentRetail.disclosure, /product[^.]*all-offers[^.]*not preselect[^.]*seller[^.]*price/i);
assert.match(currentRetail.disclosure, /Cheapest[^.]*item price[^.]*shipping[^.]*mandatory fees/i);
assert.match(currentRetail.disclosure, /taxes may apply/i);
assert.doesNotMatch(JSON.stringify(currentRetail), /\.forge-review|operatorNotes|workbook/i);

console.log("Public launch-shell truth and safety contract passed.");
