import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {validateProduct,validateRepository} from "../ProductValidator.js";
import {ProductRepository} from "../ProductRepository.js";
import {BrandRepository} from "../BrandRepository.js";
import {createRamCatalogProjection} from "../RamCatalogProjection.js";
import {ssdFixture,ssdFixtures} from "./fixtures/SsdProductFixtures.mjs";
for(const fixture of Object.values(ssdFixtures))assert.equal(validateProduct(fixture).valid,true,JSON.stringify(validateProduct(fixture).errors));
const family=[ssdFixture(),ssdFixture({identity:{atlasProductId:"ssd_fixture_model_2tb",manufacturerPartNumber:"MODEL-2TB",displayName:"Fixture Model 2TB",slug:"fixture-model-2tb"},extension:{data:{capacity:{capacityGb:2000}}}})];
assert.equal(validateRepository(family).valid,true);
const invalidCombination=ssdFixture({extension:{data:{classification:{interface:"SATA",transport:"NVME"}}}});assert.equal(validateProduct(invalidCombination).errors.some(x=>x.code==="SSD_INTERFACE_TRANSPORT_CONTRADICTORY"),true);
const ambiguous=ssdFixture({identity:{manufacturerPartNumber:""}});assert.equal(validateProduct(ambiguous).valid,false);
const unsupportedEvidence=ssdFixture();delete unsupportedEvidence.provenance.fieldSources["extension.data.capacity.capacityGb"];assert.equal(validateProduct(unsupportedEvidence).errors.some(x=>x.code==="SSD_MANUFACTURER_PROVENANCE_REQUIRED"),true);
const unsupported=ssdFixture({identity:{productType:"gpu"},extension:{extensionType:"gpu"}});assert.equal(validateProduct(unsupported).errors.some(x=>x.code==="UNSUPPORTED_EXTENSION_TYPE"),true);
const manifest=JSON.parse(await readFile(new URL("../atlas-manifest.json",import.meta.url),"utf8"));const readJson=async resource=>JSON.parse(await readFile(resource,"utf8"));const products=await new ProductRepository({manifestUrl:new URL("../atlas-manifest.json",import.meta.url),readJson}).getAll();assert.equal(products.length,199);assert.equal(products.every(x=>validateProduct(x).valid),true);const projection=createRamCatalogProjection([...products,ssdFixture()]);assert.equal(projection.products.length,199);assert.equal(projection.products.some(x=>x.identity?.productType==="ssd"||x.productType==="ssd"),false);assert.equal(manifest.products.some(x=>x.productType==="ssd"),false);
const brands=await new BrandRepository({manifestUrl:new URL("../atlas-manifest.json",import.meta.url),readJson}).getAll();for(const name of ["Lexar","Transcend","Patriot"]){const brand=brands.find(value=>value.displayName===name);assert.equal(brand.supportedCategories.includes("CAT-SSD"),true,`${name} must declare evidence-backed SSD support`);}
console.log("SSD product-domain tests passed.");
