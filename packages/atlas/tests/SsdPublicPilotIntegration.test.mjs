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
const current=createPublicSsdCurrentRetailProjection({products,retailers:[{id:"RETAILER-0004",name:"Newegg",status:"active"}],destinations,currentSnapshot:snapshot,asOf});
assert.equal(current.products.length,1); assert.equal(current.products[0].offers[0].itemPriceUsd,79.99);
assert.match(renderSsdCatalogPage({catalog,currentByProduct:new Map(current.products.map(x=>[x.atlasProductId,x]))}),/No qualified current price/);
assert.doesNotMatch(renderSsdProductPage({product:catalog.products[1]}),/"offers"/);
assert.match(renderSsdProductPage({product:catalog.products[0],history:{timestampGroups:[{observedAt:asOf,observations:[{itemPriceUsd:79.99,currency:"USD",observationCount:2}]}]}}),/2 comparable historical observations/);
assert.match(renderSsdProductPage({product:catalog.products[0],history:{timestampGroups:[{observedAt:"2026-12-01T18:00:00Z",observations:[{itemPriceUsd:89.99,currency:"USD",observationCount:1}]},{observedAt:asOf,observations:[{itemPriceUsd:79.99,currency:"USD",observationCount:1}]}]}}),/<svg[\s\S]*gaps are not interpolated/);
const output=await mkdtemp(path.join(os.tmpdir(),"ssd-pilot-"));
try { const result=await generateSsdPublicArtifacts({catalog,currentByProduct:new Map(current.products.map(x=>[x.atlasProductId,x])),destinations,outputDir:output}); assert.equal(result.productPageCount,18); const index=await readFile(path.join(output,"ssd/index.html"),"utf8"); assert.match(index,/CT1000P310SSD8/); for(const product of catalog.products) assert.match(await readFile(path.join(output,"ssd",product.publicSlug,"index.html"),"utf8"),new RegExp(product.manufacturerPartNumber.replace(/[.*+?^${}()|[\]\\]/g,"\\$&"))); } finally { await rm(output,{recursive:true,force:true}); }
assert.equal(DEFAULT_LIVE_PRICE_GENERATED_PATHS.includes("public/ssd/"),true); assert.equal(DEFAULT_LIVE_PRICE_GENERATED_PATHS.includes("public/data/ssd-catalog.json"),true);
const allowedInventory=createPricePublicationGeneratedPathInventory({changedPaths:["public/ssd/index.html","public/ssd/fixture/index.html","public/data/ssd-catalog.json","public/sitemap.xml"],authorizedPaths:DEFAULT_LIVE_PRICE_GENERATED_PATHS}); assert.equal(allowedInventory.valid,true);
const rejectedInventory=createPricePublicationGeneratedPathInventory({changedPaths:["public/index.html"],authorizedPaths:DEFAULT_LIVE_PRICE_GENERATED_PATHS}); assert.equal(rejectedInventory.valid,false);
const adapter={adapterId:"mer_adapter_shared_fixture",mode:"AUTOMATED_PRIMARY",rights:{profileId:"FIXTURE",acquisitionAllowed:true,ephemeralRetentionAllowed:true,publicDisplayAllowed:true,comparisonAllowed:true,historicalRetentionAllowed:true},supports:()=>true,refresh:async()=>({type:"OUTCOME",status:"SOURCE_UNAVAILABLE"})};
const ssdOnly=createCurrentRetailRefreshPortfolio({products,destinations,retailers:[{id:"RETAILER-0004",name:"Newegg"}],adapters:[adapter],asOf,authorizedProductTypes:["ssd"]}); assert.equal(ssdOnly.items.length,18);
const ramOnly=createCurrentRetailRefreshPortfolio({products,destinations,retailers:[{id:"RETAILER-0004",name:"Newegg"}],adapters:[adapter],asOf}); assert.equal(ramOnly.items.length,0,"SSD execution must fail closed until the existing authority explicitly includes SSD");
console.log("SSD public pilot integration tests passed (18 verified products and destinations).\n");
