import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { BrandRepository } from "../BrandRepository.js";
import { validateBrandRepository } from "../BrandValidator.js";
import { D002_RAM_LAUNCH_CANDIDATES } from "./fixtures/D002RamLaunchCatalogFixtures.mjs";

async function readJson(resource) {
    return JSON.parse(await readFile(fileURLToPath(resource), "utf8"));
}

const manifestUrl = new URL("../atlas-manifest.json", import.meta.url);
const manifest = await readJson(manifestUrl);
const repository = new BrandRepository({ manifestUrl, readJson });
const brands = await repository.getAll();
const corsairBytes = await readFile(fileURLToPath(new URL("../brands/corsair.json", import.meta.url)));
const expectedBrandDigests = {
    "corsair.json": "5d1fb0aaf886ea8f57049ce6d883ce4d225dede803d932ebd4b1b5c0750ce0e8",
    "crucial.json": "eb353ccff98851985dfdee273024c0072fbd9c1e3868a943cc9571e277eb787b",
    "gskill.json": "0a9ae7da023db3422ec0214178cf43da01befc49264c47b71a69c0ed139167ac",
    "kingston.json": "2b1476bd83247b619c3f0ba05a8e96a3dd3dc1c7aa63844ae8095ba5b2ab4230",
    "teamgroup.json": "f76ea008618aec3b052f9aad8533811798e86c2c559d5660999b8df30dcf70ff"
};

assert.ok(manifest.counts.brands >= 13, "The original 13-brand launch registry must remain present after later governed admissions.");
assert.ok(manifest.counts.products >= 22, "The D-002B product batch must remain present after later governed admissions.");
assert.equal(brands.length, manifest.counts.brands);
assert.equal(validateBrandRepository(brands).valid, true);
assert.equal(new Set(brands.map(({ brandId }) => brandId)).size, brands.length);
assert.equal(new Set(brands.map(({ displayName }) => displayName.toLowerCase())).size, brands.length);
assert.equal(new Set(brands.map(({ legalName }) => legalName.toLowerCase())).size, brands.length);
assert.equal((await repository.getById("BRAND-GSKILL")).displayName, "G.SKILL");
assert.equal((await repository.getByDisplayName("G.SKILL")).brandId, "BRAND-GSKILL");
assert.equal(
    createHash("sha256").update(corsairBytes).digest("hex"),
    "5d1fb0aaf886ea8f57049ce6d883ce4d225dede803d932ebd4b1b5c0750ce0e8",
    "Existing Corsair brand record must remain byte-for-byte unchanged."
);
for (const [filename, expectedDigest] of Object.entries(expectedBrandDigests)) {
    const bytes = await readFile(fileURLToPath(new URL(`../brands/${filename}`, import.meta.url)));
    assert.equal(
        createHash("sha256").update(bytes).digest("hex"),
        expectedDigest,
        `${filename} must match the accepted launch record plus any separately governed category registration.`
    );
}

for (const { record } of D002_RAM_LAUNCH_CANDIDATES) {
    assert.ok(
        await repository.getByDisplayName(record.identity.brand),
        `Missing canonical brand for ${record.identity.brand}.`
    );
}

const serialized = JSON.stringify(brands);
for (const prohibited of ["retailerId", "price", "availability", "affiliate", "publicationAuthority", "currentPrice", "cheapest", "pick"]) {
    assert.equal(serialized.includes(`\"${prohibited}\"`), false, `Brand registry must not create ${prohibited}.`);
}

console.log("D-002A canonical launch brand registration tests passed.");
