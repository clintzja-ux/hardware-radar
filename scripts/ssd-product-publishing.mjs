import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

const ORIGIN = "https://cheapestram.com";
const esc = value => String(value).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
const value = (input, suffix = "") => input === null || input === undefined ? "Unknown" : `${input}${suffix}`;
const money = amount => `$${Number(amount).toFixed(2)}`;

function shell({ title, description, canonical, body, structuredData }) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title><meta name="description" content="${esc(description)}"><link rel="canonical" href="${ORIGIN}${canonical}"><link rel="stylesheet" href="/css/styles.css">${structuredData ? `<script type="application/ld+json">${JSON.stringify(structuredData).replaceAll("<", "\\u003c")}</script>` : ""}</head><body><header><nav aria-label="Primary"><a href="/">Cheapest RAM</a><a href="/ram/">RAM</a><a href="/ssd/" aria-current="page">SSDs</a></nav></header><main>${body}</main><footer><p>Hardware Radar compares qualified retailer evidence. Prices and availability can change.</p></footer></body></html>\n`;
}

const offersFor = (currentByProduct, id) => currentByProduct.get(id)?.offers ?? [];
const display = product => `${product.displayName}${product.displayName.toLowerCase().includes(product.manufacturerPartNumber.toLowerCase()) ? "" : ` — ${product.manufacturerPartNumber}`}`;

export function renderSsdCatalogPage({ catalog, currentByProduct = new Map() }) {
  const cards = catalog.products.map(product => {
    const offers = offersFor(currentByProduct, product.atlasProductId);
    const lowest = offers.filter(x => Number.isFinite(x.itemPriceUsd)).sort((a,b)=>a.itemPriceUsd-b.itemPriceUsd)[0];
    return `<li class="ram-catalog-card ram-catalog-card--discovery" data-name="${esc(`${display(product)} ${product.manufacturerPartNumber}`.toLowerCase())}" data-brand="${esc(product.brand)}" data-capacity="${product.capacityGb}" data-interface="${esc(product.interface)}" data-transport="${esc(product.transport)}" data-form-factor="${esc(product.formFactor)}" data-pcie-generation="${value(product.pcieGeneration)}" data-price="${lowest?.itemPriceUsd ?? ""}"><h2><a href="${product.publicPath}">${esc(display(product))}</a></h2><p>${esc(product.capacityGb)}GB · ${esc(product.transport)} · ${esc(product.formFactor)}${product.m2LengthMm ? ` · M.2 ${product.m2LengthMm}` : ""}</p><p>${lowest ? `From ${money(lowest.itemPriceUsd)}` : "No qualified current price"}</p></li>`;
  }).join("");
  const body = `<nav class="catalog-breadcrumbs" aria-label="Breadcrumb"><ol><li><a href="/">Home</a></li><li><span aria-current="page">SSDs</span></li></ol></nav><div class="ram-catalog-main"><header class="ram-catalog-heading"><p class="eyebrow">SSD catalog</p><h1>Compare SSDs</h1><p>Search exact models and compare verified capacity, interface, form factor, and qualified current retailer prices.</p></header><form class="ram-catalog-controls" aria-label="SSD catalog filters"><div class="ram-catalog-search"><label>Search <input type="search" name="q" placeholder="Product or exact MPN"></label></div><div class="ram-catalog-filter-grid"><label>Brand <select name="brand"><option value="">All brands</option>${catalog.filters.brands.map(x=>`<option>${esc(x)}</option>`).join("")}</select></label><label>Capacity <select name="capacity"><option value="">All capacities</option>${catalog.filters.capacitiesGb.map(x=>`<option value="${x}">${x}GB</option>`).join("")}</select></label><label>Transport <select name="transport"><option value="">SATA and NVMe</option>${catalog.filters.transports.map(x=>`<option>${esc(x)}</option>`).join("")}</select></label><label>Form factor <select name="formFactor"><option value="">All form factors</option>${catalog.filters.formFactors.map(x=>`<option>${esc(x)}</option>`).join("")}</select></label><label>PCIe generation <select name="pcie"><option value="">All generations</option>${catalog.filters.pcieGenerations.map(x=>`<option value="${x}">PCIe ${x}</option>`).join("")}</select></label><label>Order <select name="order"><option value="catalog">Brand and model</option><option value="price">Qualified current price</option></select></label></div></form><p id="ssd-result-count" class="ram-catalog-status" aria-live="polite">${catalog.productCount} products</p><ul id="ssd-catalog" class="ram-catalog-grid">${cards}</ul></div><script>(()=>{const f=document.querySelector('form'),list=document.querySelector('#ssd-catalog'),count=document.querySelector('#ssd-result-count'),items=[...list.children];const apply=()=>{const d=new FormData(f),q=String(d.get('q')||'').trim().toLowerCase();for(const item of items)item.hidden=!!(q&&!item.dataset.name.includes(q)||d.get('brand')&&item.dataset.brand!==d.get('brand')||d.get('capacity')&&item.dataset.capacity!==d.get('capacity')||d.get('transport')&&item.dataset.transport!==d.get('transport')||d.get('formFactor')&&item.dataset.formFactor!==d.get('formFactor')||d.get('pcie')&&item.dataset.pcieGeneration!==d.get('pcie'));if(d.get('order')==='price')items.sort((a,b)=>(Number(a.dataset.price)||Infinity)-(Number(b.dataset.price)||Infinity)||a.dataset.name.localeCompare(b.dataset.name));else items.sort((a,b)=>a.dataset.name.localeCompare(b.dataset.name));list.append(...items);count.textContent=items.filter(x=>!x.hidden).length+' products';};f.addEventListener('input',apply);apply();})();</script>`;
  return shell({ title: "Compare SSD prices and specifications | Hardware Radar", description: "Compare verified SSD models, exact part numbers, specifications, and qualified current retailer prices.", canonical: "/ssd/", body });
}

export function renderSsdProductPage({ product, current = null, history = null, destinations = [] }) {
  const offers = current?.offers ?? [];
  const offerList = offers.length ? `<ul>${offers.map(x=>`<li><a href="${esc(x.destinationUrl)}" rel="noopener noreferrer">${esc(x.retailerName)} — ${money(x.itemPriceUsd)}</a></li>`).join("")}</ul>` : "<p>No qualified current price is available.</p>";
  const historyCount = history?.timestampGroups?.reduce((sum,group)=>sum+group.observations.reduce((count,row)=>count+(row.observationCount??1),0),0) ?? history?.observations?.length ?? 0;
  const points = (history?.timestampGroups ?? []).flatMap(group => group.observations.map(row => ({ observedAt: group.observedAt, price: row.itemPriceUsd }))).sort((a,b)=>Date.parse(a.observedAt)-Date.parse(b.observedAt));
  let historyChart = "";
  if (points.length >= 2) {
    const min=Math.min(...points.map(x=>x.price)),max=Math.max(...points.map(x=>x.price)),span=Math.max(1,max-min);
    const coordinates=points.map((point,index)=>`${20+index*(560/(points.length-1))},${180-(point.price-min)/span*140}`).join(" ");
    historyChart=`<figure><svg viewBox="0 0 600 210" role="img" aria-label="Comparable SSD price history from ${money(points[0].price)} to ${money(points.at(-1).price)}"><polyline fill="none" stroke="currentColor" stroke-width="4" points="${coordinates}"></polyline></svg><figcaption>Comparable item-price observations; gaps are not interpolated.</figcaption></figure>`;
  }
  const historyBody = historyCount ? `<p>${historyCount} comparable historical observations.</p>${historyChart}` : "<p>Not enough comparable price history yet.</p>";
  const specs = [["Manufacturer",product.manufacturer],["Brand",product.brand],["Exact MPN",product.manufacturerPartNumber],["Capacity",value(product.capacityGb,"GB")],["Interface",product.interface],["Transport",product.transport],["Form factor",product.formFactor],["M.2 length",product.m2LengthMm ? `${product.m2LengthMm}` : null],["PCIe generation",product.pcieGeneration],["PCIe lanes",product.pcieLanes],["Heatsink",product.hasHeatsink ? "Yes" : "No"],["Sequential read",value(product.performance.sequentialReadMBps," MB/s")],["Sequential write",value(product.performance.sequentialWriteMBps," MB/s")],["NAND",product.technology.nandType],["DRAM cache",product.technology.dramCache],["Endurance",value(product.performance.enduranceTbw," TBW")],["Warranty",value(product.warranty.years," years")]].map(([k,v])=>`<div><dt>${esc(k)}</dt><dd>${esc(value(v))}</dd></div>`).join("");
  const structuredOffers = offers.filter(x=>/^https:\/\//.test(x.destinationUrl??"")&&Number.isFinite(x.itemPriceUsd)).map(x=>({"@type":"Offer",price:Number(x.itemPriceUsd).toFixed(2),priceCurrency:"USD",url:x.destinationUrl,availability:"https://schema.org/InStock"}));
  const structuredData = {"@context":"https://schema.org","@type":"Product",name:product.displayName,mpn:product.manufacturerPartNumber,brand:{"@type":"Brand",name:product.brand},category:"Solid State Drives",...(structuredOffers.length?{offers:structuredOffers}: {})};
  const body = `<nav aria-label="Breadcrumb"><a href="/">Home</a> / <a href="/ssd/">SSDs</a> / ${esc(product.modelName)}</nav><h1>${esc(display(product))}</h1><p>Use exact part number ${esc(product.manufacturerPartNumber)} when checking compatibility and retailer listings.</p><section><h2>Verified specifications</h2><dl>${specs}</dl></section><section><h2>Current prices</h2>${offerList}</section><section><h2>Price history</h2>${historyBody}</section>${destinations.length?`<section><h2>Retailer destinations</h2><ul>${destinations.map(x=>`<li><a href="${esc(x.destinationUrl)}">${esc(x.retailerDisplayName)}</a></li>`).join("")}</ul></section>`:""}`;
  return shell({ title: `${display(product)} prices and specs`, description: `Verified specifications and qualified retailer prices for ${display(product)}.`, canonical: product.publicPath, body, structuredData });
}

export async function generateSsdPublicArtifacts({ catalog, currentByProduct = new Map(), historyByProduct = new Map(), destinations = [], outputDir }) {
  if (catalog.productCount === 0) return Object.freeze({ routes: [], productPageCount: 0, catalogPath: null });
  await mkdir(path.join(outputDir, "ssd"), { recursive: true });
  await writeFile(path.join(outputDir, "ssd", "index.html"), renderSsdCatalogPage({ catalog, currentByProduct }));
  const productRoutes = [];
  for (const product of catalog.products) {
    const directory = path.join(outputDir, "ssd", product.publicSlug); await mkdir(directory, { recursive: true });
    await writeFile(path.join(directory, "index.html"), renderSsdProductPage({ product, current: currentByProduct.get(product.atlasProductId), history: historyByProduct.get(product.atlasProductId), destinations: destinations.filter(x=>x.atlasProductId===product.atlasProductId) }));
    productRoutes.push({ path: product.publicPath, lastmod: product.lastModified });
  }
  const catalogLastmod = productRoutes.map(route => route.lastmod).sort().at(-1) ?? "2026-12-02";
  return Object.freeze({ routes: [{ path: "/ssd/", lastmod: catalogLastmod }, ...productRoutes], productPageCount: productRoutes.length, catalogPath: "/ssd/" });
}
