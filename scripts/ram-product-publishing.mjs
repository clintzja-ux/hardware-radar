import { mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { createRamPublicProductIdentity } from "../packages/atlas/RamCatalogProjection.js";
import { formatProductName } from "../public/js/modules/ramTerminal.js";
import { calculateRamProductLastmod } from "./lib/ram-publication-dependency-contract.mjs";

const SITE_ORIGIN = "https://cheapestram.com";
const DISCOVERY_START = "<!-- RAM_PRODUCT_DISCOVERY_START -->";
const DISCOVERY_END = "<!-- RAM_PRODUCT_DISCOVERY_END -->";
const escapeHtml = (value) => String(value).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&#39;");
const safeJson = (value) => JSON.stringify(value).replaceAll("<", "\\u003c").replaceAll(">", "\\u003e").replaceAll("&", "\\u0026");
const displayFormFactor = (value) => value === "SO_DIMM" ? "SO-DIMM" : value;
const displayEnum = (value) => String(value).replaceAll("_", " ").toLowerCase();
const formatMoney = (value) => `$${Number(value).toFixed(2)}`;
const formatHistoryDate = (value) => new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit", timeZone: "UTC", timeZoneName: "short" }).format(new Date(value));
const formatHistoryAxisDate = (value, includeYear = false) => Object.freeze({
    date: new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", ...(includeYear ? { year: "numeric" } : {}), timeZone: "UTC" }).format(new Date(value)),
    time: new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit", timeZone: "UTC", timeZoneName: "short" }).format(new Date(value))
});
const formatHistorySpan = (value) => value < 1 ? "Less than 1 day" : `${Math.floor(value)} day${Math.floor(value) === 1 ? "" : "s"}`;

function displayTitle(product) {
    return formatProductName(product.brand, `${product.brand} ${product.productFamily || product.modelName} ${product.manufacturerPartNumber} ${product.capacityGb}GB ${product.memoryType}-${product.dataRateMtps}`);
}

function differentiatedDisplayName(product) {
    const name = formatProductName(product.brand, product.displayName);
    return name.toLowerCase().includes(String(product.manufacturerPartNumber).toLowerCase())
        ? name
        : `${name} — ${product.manufacturerPartNumber}`;
}

function qualifyingStructuredOffers(currentRetail, product) {
    if (!currentRetail?.offers?.length) return [];
    return currentRetail.offers.filter(offer =>
        offer?.atlasProductId === product.atlasProductId &&
        offer?.freshness === "PUBLIC_CURRENT" &&
        offer?.currency === "USD" &&
        Number.isFinite(offer?.itemPriceUsd) && offer.itemPriceUsd >= 0 &&
        typeof offer?.retailerName === "string" && offer.retailerName.trim() &&
        typeof offer?.destinationId === "string" && offer.destinationId.trim() &&
        /^https:\/\//.test(offer?.destinationUrl ?? "")
    ).map(offer => Object.freeze({
        "@type": "Offer",
        price: Number(offer.itemPriceUsd).toFixed(2),
        priceCurrency: "USD",
        availability: "https://schema.org/InStock",
        url: offer.destinationUrl,
        ...(typeof offer.sellerName === "string" && offer.sellerName.trim()
            ? { seller: { "@type": "Organization", name: offer.sellerName.trim() } }
            : {})
    }));
}

function relatedScore(product, candidate) {
    return Number(product.memoryType === candidate.memoryType) * 16 +
        Number(product.formFactor === candidate.formFactor) * 16 +
        Number(product.capacityGb === candidate.capacityGb) * 8 +
        Number(product.moduleCount === candidate.moduleCount) * 4 +
        Number(product.brand === candidate.brand) * 2 -
        Math.abs(product.dataRateMtps - candidate.dataRateMtps) / 1000;
}

export function selectRelatedRamProducts(product, catalogProducts, limit = 4) {
    if (!Number.isInteger(limit) || limit < 1 || limit > 8) throw new Error("RAM_PRODUCT_RELATED_LIMIT_INVALID");
    return [...catalogProducts]
        .filter(candidate => candidate.atlasProductId !== product.atlasProductId && candidate.memoryType === product.memoryType && candidate.formFactor === product.formFactor)
        .sort((a, b) => relatedScore(product, b) - relatedScore(product, a) || a.atlasProductId.localeCompare(b.atlasProductId))
        .slice(0, limit);
}

function productGuideLinks(product) {
    const generation = product.memoryType === "DDR4" || product.memoryType === "DDR5"
        ? `<a href="/guides/ram/ddr4-vs-ddr5/">DDR4 versus DDR5 guide</a>` : "";
    return `${generation}<a href="/guides/ram/check-ram-compatibility/">RAM compatibility guide</a><a href="/guides/ram/ram-speed-cas-latency/">RAM speed and latency guide</a>`;
}

function decisionSupportSection(product) {
    const timing = product.casLatency ? ` with CL${product.casLatency} latency` : "";
    return `<section class="ram-product-decision-support" aria-labelledby="product-fit-heading"><p class="eyebrow">Compare the verified specifications</p><h2 id="product-fit-heading">Where this model fits</h2><p>This ${escapeHtml(product.memoryType)} ${escapeHtml(displayFormFactor(product.formFactor))} configuration provides ${product.capacityGb}GB as ${product.moduleCount} × ${product.capacityPerModuleGb}GB at ${product.dataRateMtps} MT/s${escapeHtml(timing)}. Use the exact part number ${escapeHtml(product.manufacturerPartNumber)} when checking system compatibility and retailer listings.</p><nav aria-label="RAM buying guides">${productGuideLinks(product)}</nav></section>`;
}

function relatedProductsSection(relatedProducts) {
    if (!relatedProducts.length) return "";
    return `<section class="ram-product-related" aria-labelledby="related-products-heading"><h2 id="related-products-heading">Related RAM to compare</h2><ul>${relatedProducts.map(product => `<li><a href="${escapeHtml(product.publicPath)}">${escapeHtml(differentiatedDisplayName(product))}</a><span>${escapeHtml(product.memoryType)} · ${product.capacityGb}GB · ${product.dataRateMtps} MT/s · ${escapeHtml(displayFormFactor(product.formFactor))}</span></li>`).join("")}</ul></section>`;
}

export function renderRamDiscoveryItems(products) {
    return products.map(product => `<li class="ram-catalog-card ram-catalog-card--discovery"><h2><a href="${escapeHtml(product.publicPath)}">${escapeHtml(differentiatedDisplayName(product))}</a></h2><p>${escapeHtml(product.memoryType)} · ${product.capacityGb}GB · ${product.dataRateMtps} MT/s · ${escapeHtml(displayFormFactor(product.formFactor))}</p></li>`).join("");
}

function replaceDiscoveryBlock(html, contents) {
    const start = html.indexOf(DISCOVERY_START), end = html.indexOf(DISCOVERY_END);
    if (start < 0 || end < start) throw new Error("RAM_PRODUCT_DISCOVERY_MARKERS_MISSING");
    return `${html.slice(0, start + DISCOVERY_START.length)}\n${contents}\n${html.slice(end)}`;
}

export async function generateRamDiscoveryLinks({ catalog, outputDir }) {
    const surfaces = [
        ["ram/index.html", catalog.products],
        ["ddr4.html", catalog.products.filter(product => product.memoryType === "DDR4" && product.formFactor === "DIMM")],
        ["ddr5.html", catalog.products.filter(product => product.memoryType === "DDR5" && product.formFactor === "DIMM")],
        ["sodimm.html", catalog.products.filter(product => product.formFactor === "SO_DIMM")]
    ];
    for (const [relativePath, products] of surfaces) {
        const target = path.join(outputDir, relativePath);
        const html = await readFile(target, "utf8");
        await writeFile(target, replaceDiscoveryBlock(html, renderRamDiscoveryItems(products)), "utf8");
    }
    return Object.freeze({ surfaceCount: surfaces.length, linkedProductCount: catalog.products.length });
}

function specificationGroup(title, rows) {
    if (!rows.length) return "";
    return `<section class="ram-product-spec-group"><h2>${escapeHtml(title)}</h2><dl>${rows.map(([term, value]) => `<div><dt>${escapeHtml(term)}</dt><dd>${escapeHtml(value)}</dd></div>`).join("")}</dl></section>`;
}

export function categoryLinkForRamProduct(product) {
    if (product.formFactor === "SO_DIMM") return Object.freeze({ path: "/sodimm", label: "Browse laptop RAM prices" });
    if (product.memoryType === "DDR5") return Object.freeze({ path: "/ddr5", label: "Browse DDR5 RAM prices" });
    if (product.memoryType === "DDR4") return Object.freeze({ path: "/ddr4", label: "Browse DDR4 RAM prices" });
    throw new Error(`RAM_PRODUCT_CATEGORY_ROUTE_UNSUPPORTED:${product.atlasProductId}`);
}

function retailerDestinations(destinations) {
    if (!destinations.length) return "";
    const links = destinations.map(destination => {
        let url;
        try { url = new URL(destination.destinationUrl); } catch { throw new Error("RAM_PRODUCT_DESTINATION_INVALID"); }
        if (url.protocol !== "https:" || url.href !== destination.destinationUrl) throw new Error("RAM_PRODUCT_DESTINATION_INVALID");
        return `<li><span>${escapeHtml(destination.retailerDisplayName)}</span><a href="${escapeHtml(destination.destinationUrl)}" target="_blank" rel="noopener noreferrer">View at ${escapeHtml(destination.retailerDisplayName)}</a></li>`;
    }).join("");
    return `<section class="ram-product-destinations" aria-labelledby="retailer-links-heading"><h2 id="retailer-links-heading">Retailer links</h2><p>These links are provided for navigation and do not indicate current price or availability.</p><ul>${links}</ul></section>`;
}

function currentRetailSection(currentRetail, disclosure) {
    if (!currentRetail?.offers?.length) return "";
    const offers = currentRetail.offers.map(offer => `<li><div><strong>${escapeHtml(offer.retailerName)}</strong><span>Item price: $${Number(offer.itemPriceUsd).toFixed(2)} USD</span><small>Price checked ${escapeHtml(new Date(offer.observedAt).toLocaleString("en-US", { timeZone: "UTC", dateStyle: "medium", timeStyle: "short" }))} UTC</small></div><a href="${escapeHtml(offer.destinationUrl)}" target="_blank" rel="noopener noreferrer">View at ${escapeHtml(offer.retailerName)}</a></li>`).join("");
    const lower = currentRetail.lowerCurrentItemPrice ? `<p class="ram-product-current-retail__lower">Lowest current item price: <strong>${escapeHtml(currentRetail.lowerCurrentItemPrice.retailerName)} — $${Number(currentRetail.lowerCurrentItemPrice.itemPriceUsd).toFixed(2)} USD</strong></p>` : "";
    return `<section class="ram-product-current-retail" aria-labelledby="current-retail-heading"><p class="eyebrow">Retailer prices</p><h2 id="current-retail-heading">Current prices</h2>${lower}<p>${escapeHtml(disclosure)}</p><ul>${offers}</ul></section>`;
}

function historyMetric(label, value, detail = "") {
    return `<div><dt>${escapeHtml(label)}</dt><dd>${value}${detail ? `<small>${escapeHtml(detail)}</small>` : ""}</dd></div>`;
}

function historyMovement(history) {
    const amount = formatMoney(Math.abs(Number(history.changeFromPreviousAmount)));
    if (history.movement === "DOWN") return `<span class="ram-product-history__movement ram-product-history__movement--down"><span aria-hidden="true">↓</span> ${amount}</span><span class="sr-only">Latest lowest standalone-comparable price down ${amount} from previous lowest standalone-comparable price</span>`;
    if (history.movement === "UP") return `<span class="ram-product-history__movement ram-product-history__movement--up"><span aria-hidden="true">↑</span> ${amount}</span><span class="sr-only">Latest lowest standalone-comparable price up ${amount} from previous lowest standalone-comparable price</span>`;
    return `<span class="ram-product-history__movement ram-product-history__movement--flat"><span aria-hidden="true">—</span> Unchanged</span><span class="sr-only">Latest lowest standalone-comparable price unchanged from previous lowest standalone-comparable price</span>`;
}

function historySection(summary) {
    const history = summary?.history;
    if (!history || history.comparableObservationCount === 0) {
        const detail = history?.admittedObservationCount > 0
            ? "We have recorded prices for this product, but they are not comparable enough to show a public history yet."
            : "We have not recorded enough comparable prices for this product yet.";
        return `<section class="ram-product-history" aria-labelledby="observed-history-heading"><p class="eyebrow">Price history</p><h2 id="observed-history-heading">Prices observed by Hardware Radar</h2><div class="ram-product-history__empty"><strong>Not enough price history yet</strong><p>${escapeHtml(detail)}</p></div><p class="ram-product-history__separation">Current prices and price history are checked separately.</p></section>`;
    }
    const latest = history.latestComparableObservation;
    const timestamps = history.distinctComparableTimestampCount;
    let metrics = historyMetric("Latest lowest comparable price", formatMoney(latest.itemPriceUsd), formatHistoryDate(latest.observedAt));
    if (timestamps >= 2) {
        const previous = history.previousComparableObservation;
        metrics += historyMetric("Previous lowest comparable price", formatMoney(previous.itemPriceUsd), formatHistoryDate(previous.observedAt));
        metrics += historyMetric("Price change", historyMovement(history));
        metrics += historyMetric("Observed price range", `${formatMoney(history.observedMinimumItemPrice)}–${formatMoney(history.observedMaximumItemPrice)}`);
    }
    metrics += historyMetric("Comparable observations", String(history.comparableObservationCount), `${timestamps} distinct time${timestamps === 1 ? "" : "s"}`);
    if (timestamps >= 2) metrics += historyMetric("Observed history span", formatHistorySpan(history.historySpanDays));
    const low = timestamps >= 2 && history.atObservedLow === true ? `<p class="ram-product-history__low"><span aria-hidden="true">★</span> Latest at observed low</p>` : "";
    const insufficient = timestamps === 1 ? `<p class="ram-product-history__insufficient">Not enough price history to show a trend yet.</p>` : "";
    return `<section class="ram-product-history" aria-labelledby="observed-history-heading"><p class="eyebrow">Price history</p><h2 id="observed-history-heading">Prices observed by Hardware Radar</h2><p>Movement uses the lowest standalone-comparable item price at each distinct observation time. This history is not a complete record of every price online.</p><dl class="ram-product-history__metrics">${metrics}</dl>${low}${insufficient}<p class="ram-product-history__separation">Current prices and price history are checked separately.</p></section>`;
}

function pointShape({ x, y, index, label }) {
    const common = `class="ram-price-series__point ram-price-series__point--${index % 3}" tabindex="0" role="img" aria-label="${escapeHtml(label)}"`;
    if (index % 3 === 1) return `<rect ${common} x="${x - 5}" y="${y - 5}" width="10" height="10"><title>${escapeHtml(label)}</title></rect>`;
    if (index % 3 === 2) return `<polygon ${common} points="${x},${y - 7} ${x + 7},${y} ${x},${y + 7} ${x - 7},${y}"><title>${escapeHtml(label)}</title></polygon>`;
    return `<circle ${common} cx="${x}" cy="${y}" r="6"><title>${escapeHtml(label)}</title></circle>`;
}

export function calculatePriceDisplayDomain(values) {
    if (!Array.isArray(values) || values.length === 0 || values.some(value => !Number.isFinite(value) || value < 0)) throw new Error("RAM_PRICE_SERIES_DISPLAY_DOMAIN_INVALID");
    const observedMinimum = Math.min(...values), observedMaximum = Math.max(...values), observedRange = observedMaximum - observedMinimum;
    const referencePrice = Math.max(1, Math.abs(observedMinimum), Math.abs(observedMaximum));
    const padding = observedRange === 0
        ? Math.max(1, referencePrice * .025)
        : Math.min(Math.max(observedRange * .15, .5), Math.max(observedRange * .25, .5));
    const displayMinimum = Math.max(0, observedMinimum - padding);
    const displayMaximum = observedMaximum + padding;
    return Object.freeze({ observedMinimum, observedMaximum, displayMinimum, displayMaximum, displayRange: displayMaximum - displayMinimum });
}

export function selectChronologyTickIndexes(groupCount) {
    if (!Number.isInteger(groupCount) || groupCount < 1) throw new Error("RAM_PRICE_SERIES_TICK_COUNT_INVALID");
    if (groupCount <= 4) return Object.freeze(Array.from({ length: groupCount }, (_, index) => index));
    return Object.freeze([...new Set(Array.from({ length: 5 }, (_, index) => Math.round(index * (groupCount - 1) / 4)))]);
}

function chronologicalSeriesSection(series) {
    if (!series?.timestampGroups?.length) return "";
    const groups = series.timestampGroups;
    const tableRows = groups.flatMap(group => group.observations.map((observation, index) => {
        const count = observation.observationCount > 1 ? String(observation.observationCount) : "—";
        const retailer = observation.retailerName ?? "Retailer not canonically attributed";
        const observed = index === 0 ? `<th scope="rowgroup" rowspan="${group.observations.length}">${escapeHtml(formatHistoryDate(group.observedAt))}</th>` : "";
        return `<tr>${observed}<td>${escapeHtml(formatMoney(observation.itemPriceUsd))} USD</td><td>${escapeHtml(retailer)}</td><td>${escapeHtml(count)}</td></tr>`;
    })).join("");
    const table = `<div class="ram-price-series__table-wrap" tabindex="0"><table><caption>${groups.reduce((sum, group) => sum + group.observations.reduce((count, observation) => count + observation.observationCount, 0), 0)} comparable prices across ${groups.length} price-check time${groups.length === 1 ? "" : "s"}</caption><thead><tr><th scope="col">Price checked</th><th scope="col">Item price</th><th scope="col">Retailer</th><th scope="col">Matching observations</th></tr></thead><tbody>${tableRows}</tbody></table></div>`;
    if (groups.length < 2) return `<section class="ram-price-series" aria-labelledby="price-series-heading"><p class="eyebrow">Discrete historical evidence</p><h2 id="price-series-heading">Observed price history</h2><p>Hardware Radar observed these comparable item prices at the times shown. We do not observe prices continuously.</p>${table}</section>`;
    const width = 760, height = 280, left = 68, right = 28, top = 30, bottom = 58;
    const values = groups.flatMap(group => group.observations.map(observation => observation.itemPriceUsd));
    const domain = calculatePriceDisplayDomain(values);
    const x = index => groups.length === 1 ? width / 2 : left + index * ((width - left - right) / (groups.length - 1));
    const y = value => top + ((domain.displayMaximum - value) / domain.displayRange) * (height - top - bottom);
    const retailerKeys = [...new Set(groups.flatMap(group => group.observations.map(observation => observation.retailerId ?? "UNATTRIBUTED")))].sort((a, b) => Number(a === "UNATTRIBUTED") - Number(b === "UNATTRIBUTED") || a.localeCompare(b));
    const pointIndex = key => retailerKeys.indexOf(key);
    const points = groups.flatMap((group, groupIndex) => group.observations.map((observation) => {
        const retailer = observation.retailerName ?? "Retailer not canonically attributed";
        const label = `${retailer}, ${formatMoney(observation.itemPriceUsd)} USD, observed ${formatHistoryDate(group.observedAt)}${observation.observationCount > 1 ? `, ${observation.observationCount} equivalent observations` : ""}`;
        return pointShape({ x: Math.round(x(groupIndex) * 10) / 10, y: Math.round(y(observation.itemPriceUsd) * 10) / 10, index: pointIndex(observation.retailerId ?? "UNATTRIBUTED"), label });
    })).join("");
    const tickIndexes = selectChronologyTickIndexes(groups.length);
    const ticks = tickIndexes.map((groupIndex, tickIndex) => {
        const tickX = Math.round(x(groupIndex) * 10) / 10;
        const endpoint = tickIndex === 0 || tickIndex === tickIndexes.length - 1;
        const anchor = tickIndex === 0 ? "start" : tickIndex === tickIndexes.length - 1 ? "end" : "middle";
        const label = formatHistoryAxisDate(groups[groupIndex].observedAt, endpoint);
        return `<line x1="${tickX}" y1="${height - bottom}" x2="${tickX}" y2="${height - bottom + 5}"/><text class="ram-price-series__x-label" x="${tickX}" y="${height - 28}" text-anchor="${anchor}"><tspan x="${tickX}">${escapeHtml(label.date)}</tspan><tspan x="${tickX}" dy="14">${escapeHtml(label.time)}</tspan></text>`;
    }).join("");
    const axes = `<line x1="${left}" y1="${height - bottom}" x2="${width - right}" y2="${height - bottom}"/><line x1="${left}" y1="${top}" x2="${left}" y2="${height - bottom}"/><text class="ram-price-series__y-label" x="${left - 8}" y="${top + 5}" text-anchor="end">${escapeHtml(formatMoney(domain.displayMaximum))}</text><text class="ram-price-series__y-label" x="${left - 8}" y="${height - bottom + 4}" text-anchor="end">${escapeHtml(formatMoney(domain.displayMinimum))}</text>${ticks}`;
    const legend = retailerKeys.map((key, index) => `<li><span class="ram-price-series__legend-symbol ram-price-series__point--${index % 3}" aria-hidden="true"></span>${escapeHtml(groups.flatMap(group => group.observations).find(observation => (observation.retailerId ?? "UNATTRIBUTED") === key)?.retailerName ?? "Retailer not canonically attributed")}</li>`).join("");
    const summaryId = `price-series-summary-${series.atlasProductId.replaceAll("_", "-")}`;
    const chart = `<div class="ram-price-series__chart-wrap"><p id="${summaryId}" class="sr-only">Discrete point timeline showing ${values.length} public observation rows across ${groups.length} distinct observation times. Points are not connected because Hardware Radar does not observe prices continuously.</p><svg class="ram-price-series__chart" viewBox="0 0 ${width} ${height}" role="group" aria-describedby="${summaryId}" preserveAspectRatio="xMidYMid meet"><g class="ram-price-series__axes" aria-hidden="true">${axes}</g><g>${points}</g></svg></div><ul class="ram-price-series__legend" aria-label="Retailer point symbols">${legend}</ul>`;
    return `<section class="ram-price-series" aria-labelledby="price-series-heading"><p class="eyebrow">Discrete historical evidence</p><h2 id="price-series-heading">Observed price history</h2><p>Hardware Radar observed these comparable item prices at the times shown. We do not observe prices continuously.</p>${chart}${table}</section>`;
}

function methodologySection() {
    return `<section class="ram-product-methodology" aria-labelledby="product-methodology-heading"><p class="eyebrow">How to read this page</p><h2 id="product-methodology-heading">About these prices</h2><p>Current prices are item prices. When known, shipping and mandatory fees are included in comparisons; unknown costs are never treated as zero. Price history includes only comparable standalone products. Each point is a price check, not continuous monitoring. Historical changes compare the lowest standalone-comparable item price at each of the two latest distinct observation times and do not compare a current price with an older historical price.</p></section>`;
}

function renderRamProductPageBase(product, destinations = [], currentRetail = null, disclosure = "", terminalSummary = null, chronologicalSeries = null, relatedProducts = []) {
    if (!product || typeof product !== "object" || !/^\/ram\/[a-z0-9]+(?:-[a-z0-9]+)*\/$/.test(product.publicPath ?? "")) {
        throw new Error("RAM_PRODUCT_PUBLIC_IDENTITY_INVALID");
    }
    destinations = destinations.filter(destination => destination.atlasProductId === product.atlasProductId);
    const publicDisplayName = formatProductName(product.brand, product.displayName);
    const title = displayTitle(product);
    const canonicalUrl = `${SITE_ORIGIN}${product.publicPath}`;
    const categoryLink = categoryLinkForRamProduct(product);
    const identity = [["Brand", product.brand], ["Family", product.productFamily], ["Model", product.modelName], ["Manufacturer part number", product.manufacturerPartNumber]].filter(([, value]) => value);
    const memory = [["Memory generation", product.memoryType], ["Total capacity", `${product.capacityGb}GB`], ["Module configuration", `${product.moduleCount} × ${product.capacityPerModuleGb}GB`], ["Form factor", displayFormFactor(product.formFactor)]];
    const performance = [["Rated speed", `${product.dataRateMtps} MT/s`], ...(product.casLatency ? [["CAS latency", `CL${product.casLatency}`]] : []), ...(product.primaryTimings ? [["Primary timings", product.primaryTimings]] : []), ...(product.ratedVoltage ? [["Rated voltage", `${product.ratedVoltage}V`]] : [])];
    const features = [["ECC", displayEnum(product.eccType)], ["Buffering", displayEnum(product.buffering)], ...(product.xmpSupport !== "UNKNOWN" ? [["Intel XMP", displayEnum(product.xmpSupport)]] : []), ...(product.expoSupport !== "UNKNOWN" ? [["AMD EXPO", displayEnum(product.expoSupport)]] : [])];
    const productLd = { "@context": "https://schema.org", "@type": "Product", name: product.displayName, brand: { "@type": "Brand", name: product.brand }, mpn: product.manufacturerPartNumber, category: "Computer memory", url: canonicalUrl };
    const structuredOffers = qualifyingStructuredOffers(currentRetail, product);
    if (structuredOffers.length) productLd.offers = structuredOffers.length === 1 ? structuredOffers[0] : structuredOffers;
    const breadcrumbLd = { "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: [{ "@type": "ListItem", position: 1, name: "Home", item: `${SITE_ORIGIN}/` }, { "@type": "ListItem", position: 2, name: "RAM catalog", item: `${SITE_ORIGIN}/ram/` }, { "@type": "ListItem", position: 3, name: product.displayName, item: canonicalUrl }] };
    const differentiatedName = differentiatedDisplayName(product);
    const description = `${differentiatedName} specifications: ${product.memoryType}, ${product.capacityGb}GB, ${product.moduleCount} × ${product.capacityPerModuleGb}GB, ${product.dataRateMtps} MT/s, ${displayFormFactor(product.formFactor)}.`;
    if (terminalSummary && (terminalSummary.atlasProductId !== product.atlasProductId || terminalSummary.publicPath !== product.publicPath)) throw new Error("RAM_PRODUCT_TERMINAL_SUMMARY_BINDING_INVALID");
    if (chronologicalSeries && (chronologicalSeries.atlasProductId !== product.atlasProductId || chronologicalSeries.publicPath !== product.publicPath)) throw new Error("RAM_PRODUCT_CHRONOLOGICAL_SERIES_BINDING_INVALID");
    product = Object.freeze({ ...product, displayName: publicDisplayName });
    return `<!DOCTYPE html>\n<html lang="en">\n<head>\n<meta charset="UTF-8">\n<meta name="viewport" content="width=device-width, initial-scale=1.0">\n<title>${escapeHtml(title)} RAM Specifications | Hardware Radar</title>\n<meta name="description" content="${escapeHtml(description)}">\n<link rel="canonical" href="${canonicalUrl}">\n<meta property="og:type" content="website">\n<meta property="og:title" content="${escapeHtml(title)} RAM Specifications">\n<meta property="og:description" content="${escapeHtml(description)}">\n<meta property="og:url" content="${canonicalUrl}">\n<meta property="og:site_name" content="Hardware Radar">\n<meta name="twitter:card" content="summary">\n<meta name="twitter:title" content="${escapeHtml(title)} RAM Specifications">\n<meta name="twitter:description" content="${escapeHtml(description)}">\n<link rel="icon" type="image/svg+xml" href="/images/branding/favicon.svg">\n<link rel="stylesheet" href="/css/styles.css">\n<script type="application/ld+json">${safeJson(productLd)}</script>\n<script type="application/ld+json">${safeJson(breadcrumbLd)}</script>\n</head>\n<body>\n<header id="headerContainer"></header>\n<nav class="catalog-breadcrumbs" aria-label="Breadcrumb"><ol><li><a href="/">Home</a></li><li><a href="/ram/">RAM catalog</a></li><li><span aria-current="page">${escapeHtml(differentiatedName)}</span></li></ol></nav>\n<main class="ram-product-main" data-atlas-product-id="${escapeHtml(product.atlasProductId)}"><header class="ram-product-heading"><p class="eyebrow">RAM product details</p><h1>${escapeHtml(differentiatedName)}</h1><p>Specifications, current item prices, and price history for this exact model.</p></header><div class="ram-product-specs">${specificationGroup("Identity", identity)}${specificationGroup("Memory", memory)}${specificationGroup("Performance specifications", performance)}${specificationGroup("Platform and features", features)}</div>${decisionSupportSection(product)}${currentRetailSection(currentRetail, disclosure)}${historySection(terminalSummary)}${chronologicalSeriesSection(chronologicalSeries)}${retailerDestinations(destinations)}${relatedProductsSection(relatedProducts)}${methodologySection()}<aside class="ram-product-next" aria-label="Related browsing"><a href="/ram/terminal/">View RAM Market Terminal</a><a href="/ram/">Back to the RAM catalog</a><a href="/ram/compare/?products=${escapeHtml(product.publicSlug)}">Compare this RAM</a><a href="${categoryLink.path}">${categoryLink.label}</a><a href="/guides/ram/">Read RAM buying guides</a><p>Category price pages cover more products and do not show an offer for this exact item.</p></aside></main>\n<footer id="footerContainer"></footer>\n<script type="module">import {renderHeader} from "/js/modules/renderHeader.js";import {renderFooter} from "/js/modules/renderFooter.js";renderHeader("headerContainer",{basePath:"/"});renderFooter("footerContainer",{basePath:"/"});</script>\n</body>\n</html>\n`;
}

export function renderRamProductPage(product, destinations = [], currentRetail = null, disclosure = "", terminalSummary = null, chronologicalSeries = null, relatedProducts = []) {
    const page = renderRamProductPageBase(product, destinations, currentRetail, disclosure, terminalSummary, chronologicalSeries, relatedProducts);
    const analytics = `<script async src="https://www.googletagmanager.com/gtag/js?id=G-QF6XJ8GCMY"></script>\n<script>window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments)}gtag("js",new Date());gtag("config","G-QF6XJ8GCMY");</script>\n`;
    return page.replace('<script type="application/ld+json">', `${analytics}<script type="application/ld+json">`);
}

export function createRamProductSitemapRoutes(products, { currentRetailByProduct = new Map(), chronologicalSeriesByProduct = new Map() } = {}) {
    return products.map((product) => {
        const identity = createRamPublicProductIdentity(product);
        const lastmod = calculateRamProductLastmod({
            atlasModifiedAt: identity.lastModified,
            currentObservedAt: (currentRetailByProduct.get(identity.atlasProductId)?.offers ?? []).map(offer => offer.observedAt),
            historyObservedAt: (chronologicalSeriesByProduct.get(identity.atlasProductId)?.timestampGroups ?? []).map(group => group.observedAt)
        });
        return { path: identity.publicPath, lastmod, changefreq: "weekly", priority: "0.70" };
    });
}

export async function generateRamProductPages({ catalog, products, destinations = [], currentRetailByProduct = new Map(), terminalByProduct = new Map(), chronologicalSeriesByProduct = new Map(), disclosure = "", outputDir }) {
    if (!catalog || catalog.productCount !== catalog.products?.length) throw new Error("RAM_PRODUCT_CATALOG_INVALID");
    const publicProductIds = new Set(catalog.products.map((product) => product.atlasProductId));
    const publicProducts = products.filter((product) => publicProductIds.has(product.identity?.atlasProductId));
    const routes = createRamProductSitemapRoutes(publicProducts, { currentRetailByProduct, chronologicalSeriesByProduct });
    const paths = new Set(routes.map((route) => route.path));
    if (routes.length !== catalog.productCount || catalog.products.some((product) => !paths.has(product.publicPath))) throw new Error("RAM_PRODUCT_ROUTE_BINDING_INVALID");
    const ramRoot = path.join(outputDir, "ram");
    await mkdir(ramRoot, { recursive: true });
    for (const entry of await readdir(ramRoot, { withFileTypes: true })) if (entry.isDirectory() && entry.name !== "compare") await rm(path.join(ramRoot, entry.name), { recursive: true, force: true });
    for (const product of catalog.products) {
        const destination = path.join(outputDir, product.publicPath.slice(1), "index.html");
        await mkdir(path.dirname(destination), { recursive: true });
        const relatedProducts = selectRelatedRamProducts(product, catalog.products);
        await writeFile(destination, renderRamProductPage(product, destinations.filter(item => item.atlasProductId === product.atlasProductId), currentRetailByProduct.get(product.atlasProductId) ?? null, disclosure, terminalByProduct.get(product.atlasProductId) ?? null, chronologicalSeriesByProduct.get(product.atlasProductId) ?? null, relatedProducts), "utf8");
    }
    return Object.freeze({ productCount: catalog.products.length, routes: Object.freeze(routes) });
}
