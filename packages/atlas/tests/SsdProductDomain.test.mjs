import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {validateProduct,validateRepository} from "../ProductValidator.js";
import {ProductRepository} from "../ProductRepository.js";
import {BrandRepository} from "../BrandRepository.js";
import {createRamCatalogProjection} from "../RamCatalogProjection.js";
import {createSsdCatalogProjection} from "../SsdCatalogProjection.js";
import {ssdFixture,ssdFixtures} from "./fixtures/SsdProductFixtures.mjs";
for(const fixture of Object.values(ssdFixtures))assert.equal(validateProduct(fixture).valid,true,JSON.stringify(validateProduct(fixture).errors));
const family=[ssdFixture(),ssdFixture({identity:{atlasProductId:"ssd_fixture_model_2tb",manufacturerPartNumber:"MODEL-2TB",displayName:"Fixture Model 2TB",slug:"fixture-model-2tb"},extension:{data:{capacity:{capacityGb:2000}}}})];
assert.equal(validateRepository(family).valid,true);
const invalidCombination=ssdFixture({extension:{data:{classification:{interface:"SATA",transport:"NVME"}}}});assert.equal(validateProduct(invalidCombination).errors.some(x=>x.code==="SSD_INTERFACE_TRANSPORT_CONTRADICTORY"),true);
const ambiguous=ssdFixture({identity:{manufacturerPartNumber:""}});assert.equal(validateProduct(ambiguous).valid,false);
const unsupportedEvidence=ssdFixture();delete unsupportedEvidence.provenance.fieldSources["extension.data.capacity.capacityGb"];assert.equal(validateProduct(unsupportedEvidence).errors.some(x=>x.code==="SSD_MANUFACTURER_PROVENANCE_REQUIRED"),true);
const unsupported=ssdFixture({identity:{productType:"gpu"},extension:{extensionType:"gpu"}});assert.equal(validateProduct(unsupported).errors.some(x=>x.code==="UNSUPPORTED_EXTENSION_TYPE"),true);
const manifest=JSON.parse(await readFile(new URL("../atlas-manifest.json",import.meta.url),"utf8"));const readJson=async resource=>JSON.parse(await readFile(resource,"utf8")),repository=new ProductRepository({manifestUrl:new URL("../atlas-manifest.json",import.meta.url),readJson}),products=await repository.getAll(),ramProducts=await repository.getAll({productType:"ram"}),ssdProducts=await repository.getAll({productType:"ssd"});
// PR #41 admitted these pilot identities. Later catalog expansions must preserve them.
const pilotSsdIds=["ssd_crucial_ct1000p310ssd8","ssd_crucial_ct1000t705ssd3","ssd_crucial_ct2000bx500ssd1","ssd_crucial_ct2000mx500ssd1","ssd_crucial_ct2000p310ssd8","ssd_kingston_snv3s_2000g","ssd_kingston_snv3s_500g","ssd_lexar_lnq780x001t_rnnng","ssd_patriot_p400lp2kgm28h","ssd_samsung_mz_77e2t0b_am","ssd_samsung_mz_v9p1t0b_am","ssd_samsung_mz_vap1t0cw","ssd_sandisk_sdsp81100tan_000e0","ssd_sandisk_sdssdh3_500g_g26","ssd_wd_black_wdbdnh0010bbk_wrsn","ssd_wd_black_wds200t4x0e_00cja0","ssd_wd_blue_wds100t4b0e_00cnz0","ssd_wd_blue_wds500g2b0a"];
assert.equal(products.length,manifest.counts.products);
assert.equal(products.length,ramProducts.length+ssdProducts.length);
const report=validateRepository(products);
assert.equal(report.valid,true,JSON.stringify(report.errors));
const ids=items=>items.map(item=>item.identity.atlasProductId).sort();
assert.deepEqual(ids(products),manifest.products.map(entry=>entry.atlasProductId).sort());
for(const [type,records,project] of [["ram",ramProducts,createRamCatalogProjection],["ssd",ssdProducts,createSsdCatalogProjection]]){
    const expected=manifest.products.filter(entry=>entry.productType===type).map(entry=>entry.atlasProductId).sort();
    assert.deepEqual(ids(records),expected);
    assert.ok(records.every(x=>x.identity.productType===type&&x.extension.extensionType===type));
    const projection=project(records);
    assert.equal(projection.productCount,expected.length);
    assert.deepEqual(projection.products.map(item=>item.atlasProductId).sort(),expected);
}
const present=new Set(ids(ssdProducts));
for(const id of pilotSsdIds)assert.ok(present.has(id),id);
assert.equal(ssdProducts.every(x=>x.identity.recordRevision>=2&&x.governance.lifecycleStatus==="ACTIVE"&&x.governance.publicationStatus==="READY"),true);
assert.equal(ssdProducts.some(x=>["SU512GBSS3A55S25NE","SLEG-710-1000GCS"].includes(x.identity.manufacturerPartNumber)),false);
assert.throws(()=>createRamCatalogProjection([ssdProducts[0]]),/RAM_CATALOG_PRODUCT_TYPE_UNSUPPORTED/);
assert.deepEqual(createSsdCatalogProjection(products).products.map(item=>item.atlasProductId).sort(),ids(ssdProducts));
const brands=await new BrandRepository({manifestUrl:new URL("../atlas-manifest.json",import.meta.url),readJson}).getAll();for(const name of ["Lexar","Transcend","Patriot"]){const brand=brands.find(value=>value.displayName===name);assert.equal(brand.supportedCategories.includes("CAT-SSD"),true,`${name} must declare evidence-backed SSD support`);}
console.log("SSD product-domain tests passed.");
