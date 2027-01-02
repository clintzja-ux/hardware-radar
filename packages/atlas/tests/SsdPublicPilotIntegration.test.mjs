import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createSsdCatalogProjection } from "../SsdCatalogProjection.js";
import { validateBrandRepository } from "../BrandValidator.js";
import { ssdFixture } from "./fixtures/SsdProductFixtures.mjs";
import { generateSsdPublicArtifacts, renderSsdCatalogPage, renderSsdProductPage } from "../../../scripts/ssd-product-publishing.mjs";
import { createPublicSsdCurrentRetailProjection } from "../../mercury/current-display/PublicSsdCurrentRetailProjection.js";
import { DEFAULT_LIVE_PRICE_GENERATED_PATHS } from "../../sentinel/publication/GovernedLivePricePublication.js";
import { createPricePublicationGeneratedPathInventory } from "../../../scripts/lib/publication-generated-path-inventory.mjs";
import { createCurrentRetailRefreshPortfolio } from "../../mercury/current-display/CurrentRetailRefresh.js";
import { generateSitemap } from "../../../scripts/editorial-publishing.mjs";

const rows = [
  ["Crucial","Micron","P310 2280","CT1000P310SSD8",1000,"PCIE","NVME","M2",2280,4,false,"N82E16820156412"],
  ["Crucial","Micron","P310 2280","CT2000P310SSD8",2000,"PCIE","NVME","M2",2280,4,false,"N82E16820156413"],
  ["Kingston","Kingston Technology","NV3","SNV3S/500G",500,"PCIE","NVME","M2",2280,4,false,"N82E16820242901"],
  ["Kingston","Kingston Technology","NV3","SNV3S/2000G",2000,"PCIE","NVME","M2",2280,4,false,"N82E16820242903"],
  ["WD Blue","Sandisk Technologies","SN5000","WDS100T4B0E-00CNZ0",1000,"PCIE","NVME","M2",2280,4,false,"N82E16820250268"],
  ["Lexar","Longsys","NQ780","LNQ780X001T-RNNNG",1000,"PCIE","NVME","M2",2280,4,false,"N82E16820191973"],
  ["Samsung","Samsung Electronics","990 PRO","MZ-V9P1T0B/AM",1000,"PCIE","NVME","M2",2280,4,false,"N82E16820147860"],
  ["WD_BLACK","Sandisk Technologies","SN7100","WDS200T4X0E-00CJA0",2000,"PCIE","NVME","M2",2280,4,false,"N82E16820250275"],
  ["SanDisk","Sandisk Technologies","Optimus GX PRO 850X","SDSP81100TAN-000E0",1000,"PCIE","NVME","M2",2280,4,false,"N82E16820173706"],
  ["Samsung","Samsung Electronics","9100 PRO with Heatsink","MZ-VAP1T0CW",1000,"PCIE","NVME","M2",2280,5,true,"N82E16820147906"],
  ["Crucial","Micron","T705","CT1000T705SSD3",1000,"PCIE","NVME","M2",2280,5,false,"N82E16820156397"],
  ["WD_BLACK","Sandisk Technologies","SN770M","WDBDNH0010BBK-WRSN",1000,"PCIE","NVME","M2",2230,4,false,"N82E16820250263"],
  ["Crucial","Micron","MX500","CT2000MX500SSD1",2000,"SATA","AHCI","TWO_POINT_FIVE_INCH",null,null,false,"N82E16820156175"],
  ["Crucial","Micron","BX500","CT2000BX500SSD1",2000,"SATA","AHCI","TWO_POINT_FIVE_INCH",null,null,false,"N82E16820156232"],
  ["Samsung","Samsung Electronics","870 EVO","MZ-77E2T0B/AM",2000,"SATA","AHCI","TWO_POINT_FIVE_INCH",null,null,false,"N82E16820147794"],
  ["WD Blue","Sandisk Technologies","WD Blue 3D NAND SATA SSD","WDS500G2B0A",500,"SATA","AHCI","TWO_POINT_FIVE_INCH",null,null,false,"N82E16820250087"],
  ["SanDisk","Sandisk Technologies","Ultra 3D","SDSSDH3-500G-G26",500,"SATA","AHCI","TWO_POINT_FIVE_INCH",null,null,false,"N82E16820173633"],
  ["Patriot","Patriot Memory","P400 Lite","P400LP2KGM28H",2000,"PCIE","NVME","M2",2280,4,false,"0D9-003W-000M1"]
];
const slug = value => value.toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"");
const products = rows.map(([brand,manufacturer,model,mpn,capacityGb,iface,transport,formFactor,m2LengthMm,generation,hasHeatsink], index) => ssdFixture({
  identity:{atlasProductId:`ssd_pilot_${String(index+1).padStart(2,"0")}`,brand,manufacturer,modelName:model,manufacturerPartNumber:mpn,displayName:`${brand} ${model} ${capacityGb}GB`,slug:`${slug(brand)}-${slug(model)}-${capacityGb}gb`},
  governance:{publicationStatus:"READY",lifecycleStatus:"ACTIVE",engineeringValidationStatus:"PASS",humanReviewRequired:false},
  extension:{data:{classification:{interface:iface,transport,formFactor,m2LengthMm,pcie:{generation,lanes:generation?4:null}},capacity:{capacityGb},variant:{hasHeatsink}}}
}));
const destinations = rows.map((row,index)=>({destinationId:`mer_dest_${(index+1).toString(16).padStart(24,"0")}`,atlasProductId:products[index].identity.atlasProductId,retailerId:"RETAILER-0004",retailerDisplayName:"Newegg",marketplace:"newegg.com",destinationUrl:`https://www.newegg.com/p/${row[11]}`,retailerListingId:row[11],status:"ACTIVE",binding:{manufacturerPartNumber:products[index].identity.manufacturerPartNumber}}));
const brands = ["Crucial","Kingston","WD Blue","Lexar","Samsung","WD_BLACK","SanDisk","Patriot"].map((displayName,index)=>({brandId:`BRAND-PILOT-${index}`,schemaVersion:"1.0.0",slug:slug(displayName),displayName,legalName:`${displayName} legal`,country:"United States",website:"https://example.test",manufacturerType:"BRAND_OWNER",status:"ACTIVE",aliases:[],supportedCategories:["CAT-SSD"],provenance:{sourceUrl:"https://example.test/evidence",retrievedAt:"2026-12-02T00:00:00Z",verifiedBy:"fixture",verificationStatus:"VERIFIED"},metadata:{createdAt:"2026-12-02T00:00:00Z",updatedAt:"2026-12-02T00:00:00Z"}}));
assert.equal(validateBrandRepository(brands).valid,true);
const catalog = createSsdCatalogProjection(products,{brands});
assert.equal(catalog.productCount,18); assert.equal(destinations.length,18); assert.equal(catalog.filters.transports.includes("NVME"),true); assert.equal(catalog.filters.transports.includes("AHCI"),true); assert.deepEqual(catalog.filters.pcieGenerations,[4,5]);
const draft=structuredClone(products[0]); draft.identity.atlasProductId="ssd_draft"; draft.identity.slug="ssd-draft"; draft.governance.lifecycleStatus="DRAFT"; draft.governance.publicationStatus="PENDING";
const unknown=structuredClone(products[1]); unknown.identity.atlasProductId="ssd_unknown"; unknown.identity.slug="ssd-unknown"; unknown.governance.lifecycleStatus="UNKNOWN";
assert.equal(createSsdCatalogProjection([...products,draft,unknown]).productCount,18);
const asOf="2026-12-02T18:00:00Z", snapshot={offers:[{atlasProductId:products[0].identity.atlasProductId,retailerId:"RETAILER-0004",destinationId:destinations[0].destinationId,itemPriceEligible:true,comparisonEligible:true,priceUsd:79.99,currency:"USD",observedAt:asOf,sellerName:null}]};
const projectCurrent = currentSnapshot => createPublicSsdCurrentRetailProjection({
  products, retailers: [{ id: "RETAILER-0004", name: "Newegg", status: "active" }], destinations, currentSnapshot, asOf
});
const current = projectCurrent(snapshot);
assert.equal(current.products.length,1); assert.equal(current.products[0].offers[0].itemPriceUsd,79.99);
const catalogPage=renderSsdCatalogPage({catalog,currentByProduct:new Map(current.products.map(x=>[x.atlasProductId,x]))});
for (const resource of [
  'rel="preconnect" href="https://fonts.googleapis.com"',
  'rel="preconnect" href="https://fonts.gstatic.com" crossorigin',
  'family=Inter:wght@300;400;500;600;700',
  'rel="icon" type="image/svg+xml" href="/images/branding/favicon.svg"',
  'rel="alternate icon" href="/images/branding/favicon.ico"',
  'rel="apple-touch-icon" href="/images/branding/apple-touch-icon.png"'
]) assert.match(catalogPage,new RegExp(resource.replace(/[.*+?^${}()|[\]\\]/g,"\\$&")));
assert.match(catalogPage,/<header class="hero"><h1>Compare SSD Prices<\/h1><p class="tagline">Find the cheapest SSDs from the retailers we track\.<\/p><p class="subtitle">Compare current SSD prices across SATA and NVMe storage\.<\/p><\/header>/);
assert.match(catalogPage,/id="headerContainer"/); assert.match(catalogPage,/renderHeader\("headerContainer"/); assert.match(catalogPage,/No qualified Current offer/);
assert.match(catalogPage,/<option value="price">Qualified current price<\/option><option value="catalog">/); assert.match(catalogPage,/dataset\.price===''.*Infinity/);
assert.match(catalogPage,/1 TB/); assert.match(catalogPage,/2 TB/); assert.match(catalogPage,/500 GB/); assert.match(catalogPage,/>NVMe</); assert.match(catalogPage,/>M\.2/); assert.match(catalogPage,/>2\.5-inch</);
assert.doesNotMatch(catalogPage,/WD Blue WD Blue/);
assert.match(catalogPage,/Cheapest SSD today/); assert.match(catalogPage,/Next cheapest SSDs/); assert.match(catalogPage,/SATA and NVMe SSDs/); assert.match(catalogPage,/Search all SSD products/); assert.match(catalogPage,/class="category-product-link"/);
const emptyProductPage=renderSsdProductPage({product:catalog.products[1]});
assert.match(emptyProductPage,/rel="icon" type="image\/svg\+xml" href="\/images\/branding\/favicon\.svg"/);
assert.match(emptyProductPage,/family=Inter:wght@300;400;500;600;700/);
assert.doesNotMatch(emptyProductPage,/"offers"/); assert.match(emptyProductPage,/No qualified current price/); assert.match(emptyProductPage,/id="footerContainer"/);
assert.match(emptyProductPage,/<h1>Crucial MX500 2 TB<\/h1>/); assert.match(emptyProductPage,new RegExp(`MPN ${catalog.products[1].manufacturerPartNumber.replace(/[.*+?^${}()|[\]\\]/g,"\\$&")}`));
const pricedProductPage=renderSsdProductPage({product:catalog.products[0],current:current.products[0]});
assert.ok(pricedProductPage.indexOf("Current price") < pricedProductPage.indexOf("<h2>Storage</h2>")); assert.match(pricedProductPage,/class="price-row"/); assert.match(pricedProductPage,/class="price-button"/); assert.match(pricedProductPage,/\$79\.99/);

// Unit prices use listed GB, including non-round capacities, never the display name.
const unitCases = [
  [500, 109.99, "$219.98/TB"],
  [1000, 157.49, "$157.49/TB"],
  [2000, 219.99, "$110.00/TB"],
  [2048, 497.99, "$243.16/TB"]
];
const qualified = current.products[0].offers[0];
const pricedCatalog = {
  ...catalog,
  productCount: unitCases.length,
  products: unitCases.map(([capacityGb], i) => ({ ...catalog.products[i], capacityGb }))
};
const byProduct = new Map(pricedCatalog.products.map(({ atlasProductId }, i) =>
  [atlasProductId, { offers: [{ ...qualified, atlasProductId, itemPriceUsd: unitCases[i][1] }] }]
));
const valuePage = renderSsdCatalogPage({ catalog: pricedCatalog, currentByProduct: byProduct });
const units = html => html.match(/\$\d+\.\d{2}\/TB/g) ?? [];
const labels = unitCases.map(([, , label]) => label);
assert.deepEqual(units(valuePage), [...labels, ...labels]); // Discovery, then catalog cards, still ordered by absolute price.
for (const [i, product] of pricedCatalog.products.entries()) {
  const detail = renderSsdProductPage({ product, current: byProduct.get(product.atlasProductId) });
  assert.deepEqual(units(detail), [labels[i]]);
  const absolutePrice = "$" + unitCases[i][1].toFixed(2);
  assert.ok(detail.indexOf(absolutePrice) >= 0 && detail.indexOf(absolutePrice) < detail.indexOf(labels[i]));
}
const detailWith = (offers, capacityGb = 500) => renderSsdProductPage({
  product: { ...catalog.products[0], capacityGb }, current: { offers }
});
assert.deepEqual(units(detailWith([{ ...qualified, itemPriceUsd: 109.99 }, qualified])), ["$159.98/TB", "$219.98/TB"]);
for (const capacityGb of [0, -1, NaN, null, "500", 0.5]) assert.doesNotMatch(detailWith([qualified], capacityGb), /\/TB/);
for (const overrides of [{ freshness: "STALE" }, { comparisonEligible: false }, { currency: "EUR" }, { itemPriceUsd: 0 }]) {
  assert.doesNotMatch(detailWith([{ ...qualified, ...overrides }]), /\/TB/);
}
for (const overrides of [{ observedAt: "2026-11-30T00:00:00Z" }, { itemPriceEligible: false }]) {
  const projection = projectCurrent({ offers: [{ ...snapshot.offers[0], ...overrides }] });
  assert.equal(projection.products.length, 0);
  const unavailable = renderSsdCatalogPage({ catalog, currentByProduct: new Map(projection.products.map(x => [x.atlasProductId, x])) });
  assert.match(unavailable, /Qualified SSD prices are temporarily unavailable/);
  assert.doesNotMatch(unavailable, /\/TB/);
}
assert.doesNotMatch(emptyProductPage, /\/TB/);

const historyProductPage=renderSsdProductPage({product:catalog.products[0],history:{timestampGroups:[{observedAt:asOf,observations:[{itemPriceUsd:79.99,currency:"USD",observationCount:2}]}]}});
assert.match(historyProductPage,/Comparable observations<\/dt><dd>2/);
const chartProductPage=renderSsdProductPage({product:catalog.products[0],history:{timestampGroups:[{observedAt:"2026-12-01T18:00:00Z",observations:[{itemPriceUsd:89.99,currency:"USD",observationCount:1}]},{observedAt:asOf,observations:[{itemPriceUsd:79.99,currency:"USD",observationCount:1}]}]}});
assert.match(chartProductPage,/<svg[\s\S]*gaps are not interpolated/);
const output=await mkdtemp(path.join(os.tmpdir(),"ssd-pilot-"));
try { const result=await generateSsdPublicArtifacts({catalog,currentByProduct:new Map(current.products.map(x=>[x.atlasProductId,x])),destinations,outputDir:output}); assert.equal(result.productPageCount,18); assert.equal(result.routes.length,catalog.productCount + 2); const sitemap=generateSitemap({staticRoutes:[],articles:[],additionalRoutes:result.routes}); assert.equal((sitemap.match(/<loc>https:\/\/cheapestram\.com\/ssd\//g)??[]).length,catalog.productCount + 2); assert.doesNotMatch(sitemap,/<changefreq>|<priority>|undefined/); for(const route of result.routes) { assert.match(sitemap,new RegExp(`<loc>https://cheapestram\\.com${route.path.replaceAll("/","\\/")}<\\/loc>\\n    <lastmod>${route.lastmod}<\\/lastmod>`)); } const index=await readFile(path.join(output,"ssd/index.html"),"utf8"); assert.match(index,/CT1000P310SSD8/); assert.match(index,/Hardware Radar/); for(const product of catalog.products) { const page=await readFile(path.join(output,"ssd",product.publicSlug,"index.html"),"utf8"); assert.match(page,new RegExp(product.manufacturerPartNumber.replace(/[.*+?^${}()|[\]\\]/g,"\\$&"))); assert.match(page,/class="ram-product-main"/); } } finally { await rm(output,{recursive:true,force:true}); }
const headerSource=await readFile(new URL("../../../public/js/modules/renderHeader.js",import.meta.url),"utf8"),footerSource=await readFile(new URL("../../../public/js/modules/renderFooter.js",import.meta.url),"utf8"),homeSource=await readFile(new URL("../../../public/index.html",import.meta.url),"utf8");
assert.match(headerSource,/SSD Catalog/); assert.match(footerSource,/SSD Catalog/); assert.match(footerSource,/RAM and SSD prices/); assert.match(homeSource,/Looking for storage\?/); assert.match(homeSource,/Compare SATA and NVMe SSD prices\./); assert.match(homeSource,/Browse SSDs →/); assert.match(homeSource,/class="category-grid"/); assert.match(homeSource,/class="card"/);
assert.equal(DEFAULT_LIVE_PRICE_GENERATED_PATHS.includes("public/ssd/"),true); assert.equal(DEFAULT_LIVE_PRICE_GENERATED_PATHS.includes("public/data/ssd-catalog.json"),true);
const allowedInventory=createPricePublicationGeneratedPathInventory({changedPaths:["public/ssd/index.html","public/ssd/fixture/index.html","public/data/ssd-catalog.json","public/sitemap.xml"],authorizedPaths:DEFAULT_LIVE_PRICE_GENERATED_PATHS}); assert.equal(allowedInventory.valid,true);
const homepageInventory=createPricePublicationGeneratedPathInventory({changedPaths:["public/index.html"],authorizedPaths:DEFAULT_LIVE_PRICE_GENERATED_PATHS}); assert.equal(homepageInventory.valid,true);
const rejectedInventory=createPricePublicationGeneratedPathInventory({changedPaths:["public/about.html"],authorizedPaths:DEFAULT_LIVE_PRICE_GENERATED_PATHS}); assert.equal(rejectedInventory.valid,false);
const adapter={adapterId:"mer_adapter_shared_fixture",mode:"AUTOMATED_PRIMARY",rights:{profileId:"FIXTURE",acquisitionAllowed:true,ephemeralRetentionAllowed:true,publicDisplayAllowed:true,comparisonAllowed:true,historicalRetentionAllowed:true},supports:()=>true,refresh:async()=>({type:"OUTCOME",status:"SOURCE_UNAVAILABLE"})};
const ssdOnly=createCurrentRetailRefreshPortfolio({products,destinations,retailers:[{id:"RETAILER-0004",name:"Newegg"}],adapters:[adapter],asOf,authorizedProductTypes:["ssd"]}); assert.equal(ssdOnly.items.length,18);
const ramOnly=createCurrentRetailRefreshPortfolio({products,destinations,retailers:[{id:"RETAILER-0004",name:"Newegg"}],adapters:[adapter],asOf}); assert.equal(ramOnly.items.length,0,"SSD execution must fail closed until the existing authority explicitly includes SSD");
console.log("SSD public pilot integration tests passed (18 verified products and destinations).\n");
