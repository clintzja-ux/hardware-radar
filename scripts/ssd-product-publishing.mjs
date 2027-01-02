import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { formatProductName } from "../public/js/modules/ramTerminal.js";

import { chainLinkedIndex, medianRelative, summarizeProductHistory } from "../packages/mercury/historical-admission/RamTerminalPublicIntelligence.js";
import { isSsdOfferFresh, ssdOfferValidThrough } from "../packages/mercury/current-display/PublicSsdCurrentRetailProjection.js";
import { historicalIndexChart } from "./ram-terminal-publishing.mjs";

const ORIGIN = "https://cheapestram.com";
const esc = value => String(value).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
const value = input => input === null || input === undefined || input === "UNKNOWN" ? "Unknown" : String(input);
const money = amount => `$${Number(amount).toFixed(2)}`;
const capacity = amount => amount >= 1000 && amount % 1000 === 0 ? `${amount / 1000} TB` : `${amount} GB`;
const labels = Object.freeze({ PCIE: "PCIe", NVME: "NVMe", AHCI: "AHCI", SATA: "SATA", M2: "M.2", TWO_POINT_FIVE_INCH: "2.5-inch", TLC: "TLC NAND", QLC: "QLC NAND", MLC: "MLC NAND", SLC: "SLC NAND", NONE: "No dedicated DRAM cache", PRESENT: "Dedicated DRAM cache", HOST_MEMORY_BUFFER: "Host Memory Buffer" });
const displayValue = input => labels[input] ?? value(input).toLowerCase().replaceAll("_", " ").replace(/(^|\s)\S/g, character => character.toUpperCase());
const offersFor = (currentByProduct, id) => currentByProduct.get(id)?.offers ?? [];
const lowestOffer = offers => offers.filter(offer => Number.isFinite(offer.itemPriceUsd)).sort((a, b) => a.itemPriceUsd - b.itemPriceUsd)[0] ?? null;

function unitPrice(offer, capacityGb) {
  const { itemPriceUsd, currency, freshness, comparisonEligible } = offer;
  if (freshness !== "PUBLIC_CURRENT" || currency !== "USD" || comparisonEligible !== true) return "";
  if (!Number.isFinite(itemPriceUsd) || itemPriceUsd <= 0 || !Number.isSafeInteger(capacityGb) || capacityGb <= 0) return "";
  return itemPriceUsd * 1000 / capacityGb;
}

function pricePerTb(offer, capacityGb) {
  const rate = unitPrice(offer, capacityGb);
  return rate === "" ? "" : `<small>${money(rate)}/TB</small>`;
}

const productTitle = product => formatProductName(product.brand, product.displayName).replace(/\b(500|1000|2000)\s*GB\b/gi, match => capacity(Number.parseInt(match, 10)));
const observedAt = offer => new Date(offer.observedAt).toLocaleString("en-US", { timeZone: "UTC", dateStyle: "medium", timeStyle: "short" }) + " UTC";

function shell({ title, description, canonical, body, structuredData }) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title><meta name="description" content="${esc(description)}"><link rel="canonical" href="${ORIGIN}${canonical}"><link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link href="https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600;700&display=swap" rel="stylesheet"><link rel="stylesheet" href="/css/styles.css"><link rel="icon" type="image/svg+xml" href="/images/branding/favicon.svg"><link rel="alternate icon" href="/images/branding/favicon.ico"><link rel="apple-touch-icon" href="/images/branding/apple-touch-icon.png">${structuredData ? `<script type="application/ld+json">${JSON.stringify(structuredData).replaceAll("<", "\\u003c")}</script>` : ""}</head><body><header id="headerContainer"></header>${body}<footer id="footerContainer"></footer><script type="module">import {renderHeader} from "/js/modules/renderHeader.js";import {renderFooter} from "/js/modules/renderFooter.js";import {renderTrust} from "/js/modules/renderTrust.js";renderHeader("headerContainer",{basePath:"/"});renderFooter("footerContainer",{basePath:"/"});renderTrust();</script></body></html>\n`;
}

function driveFormat(product) {
  const interfaceLabel = product.interface === "PCIE" && product.pcieGeneration ? `PCIe ${product.pcieGeneration}.0` : displayValue(product.interface);
  const formFactor = product.formFactor === "M2" && product.m2LengthMm ? `M.2 ${product.m2LengthMm}` : displayValue(product.formFactor);
  return { interfaceLabel, formFactor };
}

function card(product, currentByProduct) {
  const offers = offersFor(currentByProduct, product.atlasProductId), lowest = lowestOffer(offers);
  const { interfaceLabel, formFactor } = driveFormat(product);
  const price = lowest ? `<div class="ram-catalog-card__price"><span>Current price</span><strong>${money(lowest.itemPriceUsd)} USD</strong>${pricePerTb(lowest, product.capacityGb)}<small>${esc(lowest.retailerName)}</small></div>` : `<div class="ram-catalog-card__price"><span>Current price</span><strong>Not currently available</strong><small>No qualified Current offer</small></div>`;
  const retailer = lowest ? `<a class="button ram-catalog-card__retailer" href="${esc(lowest.destinationUrl)}" target="_blank" rel="noopener noreferrer">View at ${esc(lowest.retailerName)}</a>` : "";
  return `<li class="ram-catalog-card ram-catalog-card--discovery" data-name="${esc(`${product.displayName} ${product.manufacturerPartNumber}`.toLowerCase())}" data-brand="${esc(product.brand)}" data-capacity="${product.capacityGb}" data-interface="${esc(product.interface)}" data-transport="${esc(product.transport)}" data-form-factor="${esc(product.formFactor)}" data-pcie-generation="${value(product.pcieGeneration)}" data-price="${lowest?.itemPriceUsd ?? ""}"><p class="ram-catalog-card__brand">${esc(product.brand)}</p><h2><a class="category-product-link" href="${product.publicPath}">${esc(productTitle(product))}</a></h2><p class="ram-catalog-card__mpn"><span>MPN:</span> ${esc(product.manufacturerPartNumber)}</p>${price}<dl><div><dt>Capacity</dt><dd>${capacity(product.capacityGb)}</dd></div><div><dt>Storage interface</dt><dd>${interfaceLabel}</dd></div><div><dt>Protocol</dt><dd>${displayValue(product.transport)}</dd></div><div><dt>Form factor</dt><dd>${formFactor}</dd></div></dl><div class="ram-catalog-card__actions">${retailer}<div class="ram-catalog-card__secondary-actions"><a class="ram-catalog-card__link" href="${product.publicPath}">View SSD details</a></div></div></li>`;
}

function priceDiscovery(catalog, currentByProduct) {
  const ranked = catalog.products.map(product => ({ product, offer: lowestOffer(offersFor(currentByProduct, product.atlasProductId)) })).filter(item => item.offer).sort((a, b) => a.offer.itemPriceUsd - b.offer.itemPriceUsd || productTitle(a.product).localeCompare(productTitle(b.product)) || a.product.manufacturerPartNumber.localeCompare(b.product.manufacturerPartNumber));
  if (!ranked.length) return `<section class="overall-answer market-unavailable" role="status"><p class="eyebrow">SSD market status</p><h2>Qualified SSD prices are temporarily unavailable</h2><p class="best-for">Unpriced products remain available in the searchable catalog below.</p></section>`;
  const [{ product, offer }, ...remaining] = ranked;
  const hero = `<section class="overall-answer"><p class="eyebrow">🏆 Cheapest SSD today</p><h2>${esc(productTitle(product))}</h2><p class="specs">${capacity(product.capacityGb)} • ${product.interface === "PCIE" ? `PCIe ${product.pcieGeneration}.0` : displayValue(product.interface)} • ${product.formFactor === "M2" ? `M.2 ${product.m2LengthMm}` : displayValue(product.formFactor)}</p><div class="price-row"><span class="price">${money(offer.itemPriceUsd)}</span>${pricePerTb(offer, product.capacityGb)}<span class="retailer">${esc(offer.retailerName)}</span></div><a class="price-button" href="${esc(offer.destinationUrl)}" target="_blank" rel="noopener noreferrer">View retailer listing →</a><p class="verified-time">Price checked ${esc(observedAt(offer))}</p></section>`;
  const runners = remaining.slice(0, 3).map(({ product: item, offer: itemOffer }) => `<article class="card category-card"><p class="category-title">${esc(item.brand)}</p><h3><a class="category-product-link" href="${item.publicPath}">${esc(productTitle(item))}</a></h3><p class="category-specs">${capacity(item.capacityGb)} • ${item.interface === "PCIE" ? `PCIe ${item.pcieGeneration}.0` : displayValue(item.interface)} • ${item.formFactor === "M2" ? `M.2 ${item.m2LengthMm}` : displayValue(item.formFactor)}</p><div class="category-footer"><div class="category-price-row"><strong>${money(itemOffer.itemPriceUsd)}</strong><span>${esc(itemOffer.retailerName)}</span></div>${pricePerTb(itemOffer, item.capacityGb)}<p class="mini-verified">Price checked ${esc(observedAt(itemOffer))}</p><a class="more-link" href="${item.publicPath}">View SSD →</a></div></article>`).join("");
  return `${hero}<section aria-labelledby="next-cheapest-heading"><header class="ram-catalog-heading"><p class="eyebrow">More qualified prices</p><h2 id="next-cheapest-heading">Next cheapest SSDs</h2></header><div class="category-grid">${runners}</div></section>`;
}

export function renderSsdCatalogPage({ catalog, currentByProduct = new Map() }) {
  const cards = catalog.products.map(product => card(product, currentByProduct)).join("");
  const categories = `<section aria-labelledby="ssd-categories-heading"><header class="ram-catalog-heading"><p class="eyebrow">Browse by connection</p><h2 id="ssd-categories-heading">SATA and NVMe SSDs</h2></header><div class="category-grid"><article class="card"><p class="category-title">SATA SSDs</p><p class="best-for">Browse conventional 2.5-inch SATA storage.</p><a class="more-link" href="#ssd-catalog">Browse SATA →</a></article><article class="card"><p class="category-title">NVMe SSDs</p><p class="best-for">Browse compact PCIe M.2 storage.</p><a class="more-link" href="#ssd-catalog">Browse NVMe →</a></article></div></section>`;
  const body = `<nav class="catalog-breadcrumbs" aria-label="Breadcrumb"><ol><li><a href="/">Home</a></li><li><span aria-current="page">SSD catalog</span></li></ol></nav><main class="ram-catalog-main"><header class="hero"><h1>Compare SSD Prices</h1><p class="tagline">Find the cheapest SSDs from the retailers we track.</p><p class="subtitle">Compare current SSD prices across SATA and NVMe storage.</p></header>${priceDiscovery(catalog, currentByProduct)}<p class="current-retail-disclosure">Prices shown exclude applicable shipping, taxes, and fees.</p><p class="current-retail-disclosure"><a href="/ssd/terminal/">Storage Market Terminal: compare cost per TB and price changes →</a></p>${categories}<section aria-labelledby="all-ssd-heading"><header class="ram-catalog-heading"><p class="eyebrow">Full catalog</p><h2 id="all-ssd-heading">Search all SSD products</h2></header><form class="ram-catalog-controls" aria-label="SSD catalog filters"><div class="ram-catalog-search"><label>Search <input type="search" name="q" placeholder="Product or exact MPN"></label></div><div class="ram-catalog-filter-grid"><label>Brand <select name="brand"><option value="">All brands</option>${catalog.filters.brands.map(item => `<option>${esc(item)}</option>`).join("")}</select></label><label>Capacity <select name="capacity"><option value="">All capacities</option>${catalog.filters.capacitiesGb.map(item => `<option value="${item}">${capacity(item)}</option>`).join("")}</select></label><label>Protocol <select name="transport"><option value="">SATA and NVMe</option>${catalog.filters.transports.map(item => `<option value="${esc(item)}">${displayValue(item)}</option>`).join("")}</select></label><label>Form factor <select name="formFactor"><option value="">All form factors</option>${catalog.filters.formFactors.map(item => `<option value="${esc(item)}">${displayValue(item)}</option>`).join("")}</select></label><label>PCIe generation <select name="pcie"><option value="">All generations</option>${catalog.filters.pcieGenerations.map(item => `<option value="${item}">PCIe ${item}.0</option>`).join("")}</select></label><label>Order <select name="order"><option value="price">Qualified current price</option><option value="catalog">Brand and model</option></select></label></div></form><p id="ssd-result-count" class="ram-catalog-status" aria-live="polite">${catalog.productCount} products</p><ul id="ssd-catalog" class="ram-catalog-grid">${cards}</ul></section><section id="trustSection"></section></main><script>(()=>{const f=document.querySelector('form'),list=document.querySelector('#ssd-catalog'),count=document.querySelector('#ssd-result-count'),items=[...list.children];const alpha=(a,b)=>a.dataset.name.localeCompare(b.dataset.name);const apply=()=>{const d=new FormData(f),q=String(d.get('q')||'').trim().toLowerCase();for(const item of items)item.hidden=!!(q&&!item.dataset.name.includes(q)||d.get('brand')&&item.dataset.brand!==d.get('brand')||d.get('capacity')&&item.dataset.capacity!==d.get('capacity')||d.get('transport')&&item.dataset.transport!==d.get('transport')||d.get('formFactor')&&item.dataset.formFactor!==d.get('formFactor')||d.get('pcie')&&item.dataset.pcieGeneration!==d.get('pcie'));if(d.get('order')==='price')items.sort((a,b)=>{const ap=a.dataset.price===''?Infinity:Number(a.dataset.price),bp=b.dataset.price===''?Infinity:Number(b.dataset.price);return ap-bp||alpha(a,b)});else items.sort(alpha);list.append(...items);count.textContent=items.filter(item=>!item.hidden).length+' products';};f.addEventListener('input',apply);apply();})();</script>`;
  return shell({ title: "Compare SSD prices and specifications | Hardware Radar", description: "Compare verified SSD models, exact part numbers, specifications, and qualified current retailer prices.", canonical: "/ssd/", body });
}

function specificationGroup(title, rows) {
  const content = rows.filter(([, item]) => item !== null && item !== undefined && item !== "UNKNOWN");
  if (!content.length) return "";
  return `<section class="ram-product-spec-group"><h2>${esc(title)}</h2><dl>${content.map(([term, item]) => `<div><dt>${esc(term)}</dt><dd>${esc(item)}</dd></div>`).join("")}</dl></section>`;
}

function currentSection(product, offers) {
  if (!offers.length) return `<section class="ram-product-current-retail" aria-labelledby="current-retail-heading"><p class="eyebrow">Retailer prices</p><h2 id="current-retail-heading">Current prices</h2><div class="ram-product-history__empty"><strong>No qualified current price</strong><p>Hardware Radar has not qualified a fresh Current offer for this exact SSD.</p></div></section>`;
  const ranked = [...offers].sort((a, b) => a.itemPriceUsd - b.itemPriceUsd || a.retailerName.localeCompare(b.retailerName)), primary = ranked[0];
  return `<section class="ram-product-current-retail" aria-labelledby="current-retail-heading"><p class="eyebrow">Lowest qualified offer</p><h2 id="current-retail-heading">Current price</h2><div class="price-row"><span class="price">${money(primary.itemPriceUsd)}</span>${pricePerTb(primary, product.capacityGb)}<span class="retailer">${esc(primary.retailerName)}</span></div><a class="price-button" href="${esc(primary.destinationUrl)}" target="_blank" rel="noopener noreferrer">View retailer listing →</a><p class="verified-time">Price checked ${esc(observedAt(primary))}</p>${ranked.length > 1 ? `<ul>${ranked.slice(1).map(offer => `<li><div><strong>${esc(offer.retailerName)}</strong><span>${money(offer.itemPriceUsd)} USD</span>${pricePerTb(offer, product.capacityGb)}</div><a href="${esc(offer.destinationUrl)}" target="_blank" rel="noopener noreferrer">View offer</a></li>`).join("")}</ul>` : ""}</section>`;
}

function historySection(history) {
  const groups = history?.timestampGroups ?? [], count = groups.reduce((sum, group) => sum + group.observations.reduce((total, row) => total + (row.observationCount ?? 1), 0), 0);
  if (!count) return `<section class="ram-product-history" aria-labelledby="observed-history-heading"><p class="eyebrow">Price history</p><h2 id="observed-history-heading">Prices observed by Hardware Radar</h2><div class="ram-product-history__empty"><strong>Not enough price history yet</strong><p>We have not recorded enough comparable prices for this exact SSD.</p></div><p class="ram-product-history__separation">Current prices and price history are checked separately.</p></section>`;
  const latest = groups.at(-1), latestPrice = latest.observations[0]?.itemPriceUsd;
  const points = groups.flatMap(group => group.observations.map(row => ({ observedAt: group.observedAt, price: row.itemPriceUsd }))).sort((a, b) => Date.parse(a.observedAt) - Date.parse(b.observedAt));
  let chart = "";
  if (points.length >= 2) {
    const minimum = Math.min(...points.map(point => point.price)), maximum = Math.max(...points.map(point => point.price)), span = Math.max(1, maximum - minimum);
    const coordinates = points.map((point, index) => `${20 + index * (560 / (points.length - 1))},${180 - (point.price - minimum) / span * 140}`).join(" ");
    chart = `<figure><svg viewBox="0 0 600 210" role="img" aria-label="Comparable SSD price history from ${money(points[0].price)} to ${money(points.at(-1).price)}"><polyline fill="none" stroke="currentColor" stroke-width="4" points="${coordinates}"></polyline></svg><figcaption>Comparable item-price observations; gaps are not interpolated.</figcaption></figure>`;
  }
  return `<section class="ram-product-history" aria-labelledby="observed-history-heading"><p class="eyebrow">Price history</p><h2 id="observed-history-heading">Prices observed by Hardware Radar</h2><p>This history contains comparable prices recorded at the times shown, not continuous monitoring.</p><dl class="ram-product-history__metrics"><div><dt>Latest observed price</dt><dd>${money(latestPrice)}<small>${esc(new Date(latest.observedAt).toLocaleDateString("en-US", { timeZone: "UTC", dateStyle: "medium" }))}</small></dd></div><div><dt>Comparable observations</dt><dd>${count}<small>${groups.length} distinct time${groups.length === 1 ? "" : "s"}</small></dd></div></dl>${chart}<p class="ram-product-history__separation">Current prices and price history are checked separately.</p></section>`;
}

function destinationSection(destinations) {
  if (!destinations.length) return "";
  return `<section class="ram-product-destinations" aria-labelledby="retailer-links-heading"><h2 id="retailer-links-heading">Retailer links</h2><p>These links are for navigation and do not indicate current price or availability.</p><ul>${destinations.map(destination => `<li><span>${esc(destination.retailerDisplayName)}</span><a href="${esc(destination.destinationUrl)}" target="_blank" rel="noopener noreferrer">View at ${esc(destination.retailerDisplayName)}</a></li>`).join("")}</ul></section>`;
}

export function renderSsdProductPage({ product, current = null, history = null, destinations = [] }) {
  const offers = current?.offers ?? [], interfaceLabel = product.interface === "PCIE" && product.pcieGeneration ? `PCIe ${product.pcieGeneration}.0 ×${product.pcieLanes ?? 4}` : displayValue(product.interface);
  const identity = specificationGroup("Identity", [["Brand", product.brand], ["Model", product.modelName], ["Manufacturer part number", product.manufacturerPartNumber]]);
  const storage = specificationGroup("Storage", [["Capacity", capacity(product.capacityGb)], ["Interface", interfaceLabel], ["Protocol", displayValue(product.transport)], ["Form factor", product.formFactor === "M2" && product.m2LengthMm ? `M.2 ${product.m2LengthMm}` : displayValue(product.formFactor)], ["Heatsink", product.hasHeatsink ? "Yes" : "No"]]);
  const performance = specificationGroup("Performance", [["Sequential read", product.performance.sequentialReadMBps ? `${product.performance.sequentialReadMBps} MB/s` : null], ["Sequential write", product.performance.sequentialWriteMBps ? `${product.performance.sequentialWriteMBps} MB/s` : null], ["Endurance", product.performance.enduranceTbw ? `${product.performance.enduranceTbw} TBW` : null]]);
  const technology = specificationGroup("Technology and support", [["NAND", product.technology.nandType ? displayValue(product.technology.nandType) : null], ["DRAM cache", product.technology.dramCache ? displayValue(product.technology.dramCache) : null], ["Warranty", product.warranty.years ? `${product.warranty.years} years` : null]]);
  const structuredOffers = offers.filter(offer => /^https:\/\//.test(offer.destinationUrl ?? "") && Number.isFinite(offer.itemPriceUsd)).map(offer => ({ "@type": "Offer", price: Number(offer.itemPriceUsd).toFixed(2), priceCurrency: "USD", url: offer.destinationUrl, availability: "https://schema.org/InStock" }));
  const title = productTitle(product), structuredData = { "@context": "https://schema.org", "@type": "Product", name: title, mpn: product.manufacturerPartNumber, brand: { "@type": "Brand", name: product.brand }, category: "Solid State Drives", ...(structuredOffers.length ? { offers: structuredOffers } : {}) };
  const body = `<nav class="catalog-breadcrumbs" aria-label="Breadcrumb"><ol><li><a href="/">Home</a></li><li><a href="/ssd/">SSD catalog</a></li><li><span aria-current="page">${esc(title)}</span></li></ol></nav><main class="ram-product-main" data-atlas-product-id="${esc(product.atlasProductId)}"><header class="ram-product-heading"><p class="eyebrow">SSD product intelligence</p><h1>${esc(title)}</h1><p><strong>MPN ${esc(product.manufacturerPartNumber)}</strong><br>Verified identity and qualified retailer evidence for this exact SSD.</p></header>${currentSection(product, offers)}<div class="ram-product-specs">${identity}${storage}${performance}${technology}</div>${historySection(history)}<p><a href="/ssd/terminal/">Compare SSD prices per TB and observed lows →</a></p>${destinationSection(destinations)}<aside class="ram-product-next" aria-label="Related browsing"><a href="/ssd/">Back to the SSD catalog</a><a href="/">Compare RAM prices</a><p>Current prices and historical observations remain independently qualified evidence.</p></aside></main>`;
  return shell({ title: `${title} prices and specs`, description: `Verified specifications and qualified retailer prices for ${title}, MPN ${product.manufacturerPartNumber}.`, canonical: product.publicPath, body, structuredData });
}

export async function generateSsdPublicArtifacts({ catalog, currentByProduct = new Map(), historyByProduct = new Map(), destinations = [], outputDir, asOf, durableOnly }) {
  if (catalog.productCount === 0) return Object.freeze({ routes: [], productPageCount: 0, catalogPath: null });
  await mkdir(path.join(outputDir, "ssd", "terminal"), { recursive: true });
  await writeFile(path.join(outputDir, "ssd/terminal/index.html"), renderSsdTerminal({ catalog, currentByProduct, historyByProduct, asOf, durableOnly }));
  await writeFile(path.join(outputDir, "ssd", "index.html"), renderSsdCatalogPage({ catalog, currentByProduct }));
  for (const product of catalog.products) {
    const directory = path.join(outputDir, "ssd", product.publicSlug); await mkdir(directory, { recursive: true });
    await writeFile(path.join(directory, "index.html"), renderSsdProductPage({ product, current: currentByProduct.get(product.atlasProductId), history: historyByProduct.get(product.atlasProductId), destinations: destinations.filter(destination => destination.atlasProductId === product.atlasProductId) }));
  }
  return Object.freeze({ routes: ssdRoutes(catalog, asOf), productPageCount: catalog.productCount, catalogPath: "/ssd/" });
}

export function ssdRoutes(catalog, asOf) {
  const products = catalog.products.map(item => ({ path: item.publicPath, lastmod: item.lastModified }));
  if (!products.length) return [];
  const lastmod = products.map(item => item.lastmod).sort().at(-1);
  return [{ path: "/ssd/", lastmod }, { path: "/ssd/terminal/", lastmod: asOf?.slice(0, 10) ?? lastmod }, ...products];
}

const storageCohort = { cohortId: "SSD_1TB_GEN4", label: "1 TB PCIe 4.0 NVMe · M.2 2280 · without heatsink" };
const inCohort = p => p.capacityGb === 1000 && p.interface === "PCIE" && p.pcieGeneration === 4 &&
  p.transport === "NVME" && p.formFactor === "M2" && p.m2LengthMm === 2280 && p.hasHeatsink === false;

// Public chronology already groups identical listings and excludes non-comparable evidence.
// A retailer switch must never contribute a price relative or an exact-model change.
function storageHistory(groups) {
  const byRetailer = new Map();
  let count = 0;
  for (const { observedAt, observations } of groups) {
    for (const row of observations) {
      if (!row.retailerId || !row.retailerName || row.currency !== "USD" || !Number.isFinite(row.itemPriceUsd) || row.itemPriceUsd <= 0) continue;
      count += row.observationCount ?? 1;
      if (!byRetailer.has(row.retailerId)) byRetailer.set(row.retailerId, new Map());
      const times = byRetailer.get(row.retailerId);
      if (!times.has(observedAt) || times.get(observedAt).basePrice > row.itemPriceUsd) {
        times.set(observedAt, { observationTime: observedAt, basePrice: row.itemPriceUsd, retailerId: row.retailerId, retailerName: row.retailerName });
      }
    }
  }
  const daily = new Map(), series = [];
  for (const times of byRetailer.values()) {
    const rows = [...times.values()].sort((a, b) => a.observationTime.localeCompare(b.observationTime));
    for (const row of rows) {
      const date = row.observationTime.slice(0, 10);
      if (!daily.has(date)) daily.set(date, new Map());
      const prices = daily.get(date);
      prices.set(row.retailerId, Math.min(prices.get(row.retailerId) ?? Infinity, row.basePrice));
    }
    const summary = summarizeProductHistory(rows, rows, rows.length, (a, b) => a.retailerId === b.retailerId);
    const latest = rows.at(-1);
    const low = summary.observedMinimumItemPrice ?? latest.basePrice;
    const firstLow = rows.find(row => row.basePrice === low);
    series.push({ ...summary, latest, low, firstLow, previous: rows.at(-2) });
  }
  return { daily, series, count };
}

function matchedRelative(before, after) {
  const relatives = [];
  for (const [id, price] of before) if (after.has(id)) relatives.push(after.get(id) / price);
  return relatives.length ? medianRelative(relatives) : null;
}

export function storageSummary({ catalog, currentByProduct, historyByProduct, asOf, durableOnly }) {
  const values = [], changes = [], lows = [], members = [], dates = new Set(), retailers = new Set();
  const prices = new Map(), cohortDates = new Map();
  let observations = 0, modelsWithHistory = 0;
  for (const product of catalog.products) {
    const id = product.atlasProductId;
    const offers = durableOnly ? [] : offersFor(currentByProduct, id).filter(o =>
      unitPrice(o, product.capacityGb) !== "" && o.destinationUrl && o.retailerId &&
      isSsdOfferFresh(o.observedAt, asOf));
    const offer = lowestOffer(offers);
    if (offer) values.push({ product, offer, rate: unitPrice(offer, product.capacityGb) });
    const { series, daily, count } = storageHistory(historyByProduct.get(id)?.timestampGroups ?? []);
    observations += count;
    if (daily.size) modelsWithHistory++;
    for (const date of daily.keys()) dates.add(date);
    if (inCohort(product)) {
      members.push({ product, priced: !!offer, days: daily.size });
      if (daily.size) prices.set(id, daily);
      for (const date of daily.keys()) cohortDates.set(date, (cohortDates.get(date) ?? 0) + 1);
    }
    for (const row of series) {
      const { latest, low, firstLow } = row;
      retailers.add(latest.retailerName);
      if (row.movement === "UP" || row.movement === "DOWN") changes.push({ product, ...row });
      const matching = offers.find(o => o.retailerId === latest.retailerId && o.itemPriceUsd === low &&
        o.observedAt === latest.observationTime && latest.basePrice === low);
      const status = matching && row.newObservedLow && firstLow === latest ? "New observed low" :
        matching && row.newObservedLow ? "Return to observed low" : null;
      lows.push({ product, firstLow, latest, low, status, offer: status ? matching : null });
    }
  }
  values.sort((a, b) => a.rate - b.rate || a.offer.itemPriceUsd - b.offer.itemPriceUsd || a.product.atlasProductId.localeCompare(b.product.atlasProductId));
  changes.sort((a, b) => b.latest.observationTime.localeCompare(a.latest.observationTime) || Math.abs(b.changeFromPreviousPercent) - Math.abs(a.changeFromPreviousPercent));
  const index = chainLinkedIndex(storageCohort, prices, matchedRelative);
  return { values, changes, lows, members, observations, modelsWithHistory, retailers: [...retailers].sort(),
    dates: [...dates].sort(), cohortDates, index };
}

const day = iso => iso.slice(0, 10);
const dateRange = dates => dates.length ? `${dates[0]} to ${dates.at(-1)}` : "No observations";
const productLink = p => `<a href="${esc(p.publicPath)}">${esc(productTitle(p))}</a>`;
const metric = (label, total) => `<div class="terminal-market-card"><strong>${total}</strong><span>${label}</span></div>`;

function indexReading(index) {
  const latest = index.points.at(-1);
  const base = index.points.find(point => point.segment === latest.segment);
  const link = index.links.at(-1);
  const change = 100 * (latest.value / base.value - 1);
  const comparison = change === 0 ? "At" : `${Math.abs(change).toFixed(2)}% ${change < 0 ? "below" : "above"}`;
  const previousValue = index.points.at(-2)?.value;
  const changeLabel = latest.value === previousValue ? "Unchanged since" :
    latest.value > previousValue ? "Up since" : "Down since";
  const previous = latest.chainBreak
    ? `Rebased on ${latest.date}. Only ${link.matchedProductCount} matches with ${link.from}; no comparison across the break.`
    : `${changeLabel} ${link.from} · ${link.matchedProductCount} matched models`;
  return `<div class="storage-reading"><strong>${latest.value.toFixed(2)}</strong>
    <div><b>${comparison} the ${base.date} ${base.chainBreak ? "reset " : ""}base of ${base.value}</b>
    <small>${previous}</small></div></div>`;
}

function storageIndex({ index, members, cohortDates }) {
  const latest = index.points.at(-1);
  const qualifyingDates = [...cohortDates.values()].filter(count => count >= index.minimumMatchedProducts).length;
  const values = index.points.map(point => point.value);
  const missing = cohortDates.size - qualifyingDates;
  const roster = members.map(({ product, priced, days }) =>
    `<li>${productLink(product)} · ${days} observed dates · ${priced ? "priced at publication" : "unpriced at publication"}</li>`).join("");
  const rows = index.links.map(x => `<li>${x.from} → ${x.to} · ${x.matchedProductCount} matched · ${x.status === "PUBLISHED" ? x.medianPriceRelative.toFixed(4) + "×" : "suppressed; restart at 100"}</li>`).join("");
  return `<section class="terminal-indexes" id="storage-index">
    <p class="eyebrow">Matched prices · base 100</p><h2>Storage Price Index</h2>
    <p>${esc(index.label)}</p>
    ${latest ? `<p class="storage-scale">As of ${latest.date}</p>${indexReading(index)}
    <p class="storage-scale">Index range: ${Math.min(...values).toFixed(2)}–${Math.max(...values).toFixed(2)} · ${dateRange(index.points.map(point => point.date))}</p>
    ${historicalIndexChart([index], {
      title: "Storage Price Index",
      description: "One point per supported observation date. See the dated comparisons below for gaps and breaks.",
      discrete: true
    })}` :
    `<p>Not enough matched history to publish an index. At least ${index.minimumMatchedProducts} models must match across two qualifying dates.</p>`}
    <p>${qualifyingDates} qualifying dates · ${index.publishedLinkCount} published comparisons · ${index.suppressedLinkCount} suppressed comparisons · ${missing} dates below the coverage threshold.</p>
    ${rows ? `<details><summary>Inspect dated comparisons and match counts</summary><ol tabindex="0" aria-label="Dated index comparisons">${rows}</ol></details>` : ""}
    <details><summary>${members.length} models in this group · ${index.eligibleProductCount} with history · ${members.filter(m => m.priced).length} priced at publication</summary>
      <ul>${roster || "<li>No exact catalog matches.</li>"}</ul></details>
  </section>`;
}

// Offers start inert. The projection owner supplies the inclusive deadline for each listing.
// Only the two commercial lists expire; the historical rows never depend on the browser clock.
function currentRows(rows, render, tag, empty) {
  const entries = rows.map(row => `<template data-through="${ssdOfferValidThrough(row.offer.observedAt)}"
    data-observed="${Date.parse(row.offer.observedAt)}">${render(row)}</template>`).join("");
  return `<${tag} class="storage-rows" role="list">${entries}</${tag}><p class="storage-empty">${empty}</p>`;
}

const offerExpiry = `<script type="module">
  const displayed = new Map();
  const now = Date.now();
  for (const slot of document.querySelectorAll(".storage-terminal template[data-through]")) {
    const through = Number(slot.dataset.through);
    if (!(Number(slot.dataset.observed) <= now && now <= through)) {
      slot.remove();
      continue;
    }
    const row = slot.content.firstElementChild;
    slot.replaceWith(row);
    displayed.set(row, through);
    // The snapshot is fixed. Withdraw once at the first expired millisecond.
    setTimeout(() => row.remove(), through - now + 1);
  }
  function discardExpired() {
    for (const [row, through] of displayed) if (Date.now() > through) row.remove();
  }
  window.addEventListener("pageshow", discardExpired);
  document.addEventListener("visibilitychange", discardExpired);
</script>`;

function valueRow({ product, offer, rate }) {
  const { interfaceLabel, formFactor } = driveFormat(product);
  const cooling = product.hasHeatsink === true ? "With heatsink" : product.hasHeatsink === false ? "No heatsink" : "Heatsink unknown";
  return `<li><div>${productLink(product)}<small>${product.capacityGb.toLocaleString("en-US")} GB · ${esc(interfaceLabel)} · ${esc(displayValue(product.transport))} · ${esc(formFactor)} · ${cooling}</small></div>
    <div class="storage-unit"><strong>${money(rate)}/TB</strong> <span>${money(offer.itemPriceUsd)} item price</span></div>
    <div><a href="${esc(offer.destinationUrl)}" rel="noopener noreferrer" target="_blank">View at ${esc(offer.retailerName)} ↗</a><small>${esc(observedAt(offer))}</small></div></li>`;
}

function movementRow({ product, previous, latest, changeFromPreviousAmount: amount, changeFromPreviousPercent: percent }) {
  const sign = amount > 0 ? "+" : "−";
  return `<li><div>${productLink(product)}<small>${esc(latest.retailerName)}</small></div>
    <div><strong class="terminal-signal terminal-signal--${amount > 0 ? "up" : "down"}">${sign}${money(Math.abs(amount))} ${sign}${Math.abs(percent).toFixed(2)}%</strong></div>
    <div>${money(previous.basePrice)} → ${money(latest.basePrice)}<small>${previous.observationTime.slice(0, 16).replace("T", " ")} → ${latest.observationTime.slice(0, 16).replace("T", " ")} UTC</small></div></li>`;
}

function lowRow({ product, firstLow, latest, low, status, offer }) {
  return `<li><div>${productLink(product)}<small>${esc(latest.retailerName)}</small></div>
    <div><strong>${money(low)}</strong><small>First seen ${day(firstLow.observationTime)}</small></div>
    <div>${status ? `<a href="${esc(offer.destinationUrl)}" rel="noopener noreferrer" target="_blank">${status} at ${esc(offer.retailerName)} ↗</a>` : "Past price only"}<small>Latest observation ${day(latest.observationTime)}</small></div></li>`;
}

export function renderSsdTerminal(input) {
  const summary = storageSummary(input);
  const { values, changes, lows, observations, modelsWithHistory, retailers, dates, index } = summary;
  const opportunities = lows.filter(x => x.status);
  const references = lows.map(row => lowRow({ ...row, status: null })).join("");
  const body = `<nav class="catalog-breadcrumbs" aria-label="Breadcrumb"><ol><li><a href="/">Home</a></li><li><a href="/ssd/">SSD catalog</a></li><li aria-current="page">Market Terminal</li></ol></nav>
  <main class="ram-terminal-main storage-terminal">
    <header class="ram-terminal-heading"><p class="eyebrow">Market intelligence</p><div><h1>Storage Market Terminal</h1>
      <p>Compare SSD prices, see how much storage each dollar buys and check the price history of an exact drive.</p></div>
      <a href="/ssd/">Browse SSDs by price →</a></header>
    <section class="terminal-summary"><h2>SSD market coverage</h2>
      <div class="terminal-market-grid">${metric("Tracked SSDs", input.catalog.productCount)}${metric("Priced at publication", values.length)}${metric("Eligible price observations", observations.toLocaleString("en-US"))}${metric("Observed dates (UTC)", dates.length)}</div>
      <p>${modelsWithHistory} models with history · ${dateRange(dates)} · ${retailers.map(esc).join(", ") || "No identified retailer"}</p>
      <nav aria-label="Storage sections"><a href="#storage-index">Price index</a><a href="#value">Capacity value</a><a href="#moves">Price movements</a><a href="#lows">Observed lows</a><a href="#method">Methodology</a></nav>
    </section>
    ${storageIndex(summary)}
    <section class="terminal-summary" id="value"><p class="eyebrow">Lowest cost per TB first</p><h2>Capacity value</h2>
      <p>Each model appears once at its lowest qualified item price. Cost per TB uses the exact capacity: USD × 1,000 ÷ GB. Check the interface, fit and cooling before buying. Cost per TB does not measure performance or quality.</p>
      <p>Prices shown exclude applicable shipping, taxes, and fees.</p>
      <noscript>Enable JavaScript to check which offers are still fresh.</noscript>
      ${currentRows(values, valueRow, "ol", "No fresh, comparable SSD offers are available.")}
    </section>
    <section class="terminal-summary" id="moves"><h2>Exact-model price movements</h2>
      <p>Changes between the last two distinct observations of each model at the same retailer. Unchanged prices are omitted. Intervals vary. Past prices are not offers.</p>
      ${changes.length ? `<ul class="storage-rows">${changes.map(movementRow).join("")}</ul>` : "<p>No price changes to show. A comparison needs two distinct times for the same model and retailer.</p>"}
    </section>
    <section class="terminal-summary" id="lows"><h2>Observed historical lows</h2>
      <p>A new low beats all earlier observations. A return matches an earlier minimum after a higher price. Both require a matching current offer.</p>
      ${currentRows(opportunities, lowRow, "ul", "No new or returning lows confirmed by current offers.")}
      ${references ? `<details><summary>Historical minima · ${lows.length} model and retailer pairs</summary><ul class="storage-rows">${references}</ul></details>` : ""}
    </section>
    <section class="terminal-summary" id="method"><h2>Methodology and coverage</h2>
      <p>Coverage reflects the drives we track, not the global SSD market. Counts cover only eligible standalone USD item observations with a known retailer. Multiple listings can describe one model at one time.</p>
      <p>We take the lowest comparable item price at each distinct time for each model and retailer, then the daily minimum for the index. Each model has one vote: the median of its matched retailer price ratios. We multiply the previous index by the median across matched models.</p>
      <p>The first qualifying date starts at 100. Dates need at least ${index.minimumMatchedProducts} models. Fewer than ${index.minimumMatchedProducts} matches between qualifying dates breaks the series and resets the base to 100. Points represent observation dates only. Missing days have no estimated price.</p>
      <p>Prices can change after publication${input.asOf ? " (" + esc(observedAt({ observedAt: input.asOf })) + ")" : ""}. Offers expire after 36 hours from observation. Counts reflect the publication snapshot. Confirm the final price at the retailer.</p>
      <p><a href="/ssd/">SSD catalog</a> · <a href="/ram/terminal/">RAM Market Terminal</a></p>
    </section>
  </main>${offerExpiry}`;
  return shell({ title: "SSD Price Index, Cost per TB and Price History | Hardware Radar", description: "Compare SSD item prices and cost per TB, track 1 TB PCIe 4.0 NVMe price trends and check exact-model changes and observed lows.", canonical: "/ssd/terminal/", body });
}
