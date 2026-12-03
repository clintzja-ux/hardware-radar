import assert from "node:assert/strict";
import { cp, mkdtemp, readFile, rename, rm, writeFile, mkdir } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { FileAtlasCatalogAdministrationRepository } from "../FileAtlasCatalogAdministrationRepository.js";
import { validateManifest } from "../ManifestValidator.js";

const sourceRoot = fileURLToPath(new URL("../", import.meta.url));
const json = (value) => `${JSON.stringify(value, null, 2)}\n`;

async function fixture({ withoutSsd = false } = {}) {
    const root = await mkdtemp(path.join(os.tmpdir(), "atlas-create-persistence-"));
    await cp(sourceRoot, root, { recursive: true });
    const manifestPath = path.join(root, "atlas-manifest.json");
    const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
    const ssdEntries = manifest.products.filter((entry) => entry.productType === "ssd");
    const ssdProducts = await Promise.all(ssdEntries.map(async (entry) => JSON.parse(await readFile(path.join(root, entry.path), "utf8"))));
    if (withoutSsd) {
        manifest.products = manifest.products.filter((entry) => entry.productType !== "ssd");
        manifest.counts.products = manifest.products.length;
        await writeFile(manifestPath, json(manifest));
        await rm(path.join(root, "products", "ssd"), { recursive: true, force: true });
    }
    return { root, manifestPath, ssdProducts, cleanup: () => rm(root, { recursive: true, force: true }) };
}

async function readManifest(manifestPath) {
    return JSON.parse(await readFile(manifestPath, "utf8"));
}

function uniqueRam(source, suffix) {
    const product = structuredClone(source);
    product.identity.atlasProductId = `ram_fixture_manifest_count_${suffix}`;
    product.identity.manufacturerPartNumber = `FIXTURE-MANIFEST-COUNT-${suffix}`;
    product.identity.modelName = `Manifest count fixture ${suffix}`;
    product.identity.displayName = `Manifest count RAM fixture ${suffix}`;
    product.identity.slug = `manifest-count-ram-fixture-${suffix}`;
    product.identity.recordRevision = 1;
    product.identity.createdAt = "2026-12-03T00:00:00.000Z";
    product.identity.updatedAt = "2026-12-03T00:00:00.000Z";
    product.identity.createdBy = "system:test";
    product.identity.updatedBy = "system:test";
    return product;
}

{
    const state = await fixture();
    try {
        const repository = new FileAtlasCatalogAdministrationRepository({ atlasRoot: state.root });
        const source = (await repository.getAll()).find((product) => product.identity.productType === "ram");
        const before = await readManifest(state.manifestPath);
        const created = await repository.createProduct(uniqueRam(source, "single"));
        const after = await readManifest(state.manifestPath);
        assert.equal(created.status, "CREATED");
        assert.equal(after.products.length, before.products.length + 1);
        assert.equal(after.counts.products, after.products.length);
        assert.equal(validateManifest(after).valid, true);
    } finally { await state.cleanup(); }
}

{
    const state = await fixture({ withoutSsd: true });
    try {
        const repository = new FileAtlasCatalogAdministrationRepository({ atlasRoot: state.root });
        const before = await readManifest(state.manifestPath);
        const first = await repository.createProduct(state.ssdProducts[0]);
        const afterFirst = await readManifest(state.manifestPath);
        assert.equal(first.status, "CREATED");
        assert.equal(afterFirst.counts.products, before.products.length + 1);
        assert.equal(afterFirst.counts.products, afterFirst.products.length);
        const replay = await repository.createProduct(state.ssdProducts[0]);
        assert.equal(replay.status, "ALREADY_CREATED");
        assert.equal((await readManifest(state.manifestPath)).counts.products, afterFirst.counts.products);
        await repository.createProduct(state.ssdProducts[1]);
        const afterSecond = await readManifest(state.manifestPath);
        assert.equal(afterSecond.counts.products, before.products.length + 2);
        assert.equal(afterSecond.counts.products, afterSecond.products.length);
        assert.equal(validateManifest(afterSecond).valid, true);
    } finally { await state.cleanup(); }
}

{
    const state = await fixture({ withoutSsd: true });
    try {
        const repository = new FileAtlasCatalogAdministrationRepository({ atlasRoot: state.root });
        for (const product of state.ssdProducts) assert.equal((await repository.createProduct(product)).status, "CREATED");
        const manifest = await readManifest(state.manifestPath);
        assert.equal(state.ssdProducts.length, 18);
        assert.equal(manifest.products.length, 217);
        assert.equal(manifest.counts.products, 217);
        assert.equal(validateManifest(manifest).valid, true);
    } finally { await state.cleanup(); }
}

{
    const state = await fixture({ withoutSsd: true });
    try {
        const repository = new FileAtlasCatalogAdministrationRepository({ atlasRoot: state.root });
        await repository.createProduct(state.ssdProducts[0]);
        const before = await readManifest(state.manifestPath);
        const conflict = structuredClone(state.ssdProducts[0]);
        conflict.identity.displayName = `${conflict.identity.displayName} conflict`;
        await assert.rejects(() => repository.createProduct(conflict), /ATLAS_PRODUCT_REPLAY_CONFLICT/);
        assert.deepEqual(await readManifest(state.manifestPath), before);
        const rejected = structuredClone(state.ssdProducts[1]);
        rejected.identity.manufacturerPartNumber = "";
        await assert.rejects(() => repository.createProduct(rejected));
        assert.deepEqual(await readManifest(state.manifestPath), before);
    } finally { await state.cleanup(); }
}

{
    const state = await fixture({ withoutSsd: true });
    try {
        let manifestRenameAttempted = false;
        const files = {
            mkdir,
            readFile,
            writeFile,
            rm,
            rename: async (from, to) => {
                if (path.resolve(to) === path.resolve(state.manifestPath)) {
                    manifestRenameAttempted = true;
                    throw new Error("SIMULATED_MANIFEST_PERSISTENCE_FAILURE");
                }
                return rename(from, to);
            }
        };
        const before = await readManifest(state.manifestPath);
        const repository = new FileAtlasCatalogAdministrationRepository({ atlasRoot: state.root, files });
        await assert.rejects(() => repository.createProduct(state.ssdProducts[0]), /SIMULATED_MANIFEST_PERSISTENCE_FAILURE/);
        assert.equal(manifestRenameAttempted, true);
        assert.deepEqual(await readManifest(state.manifestPath), before);
    } finally { await state.cleanup(); }
}

{
    const manifest = JSON.parse(await readFile(path.join(sourceRoot, "atlas-manifest.json"), "utf8"));
    manifest.counts.products -= 1;
    assert.equal(validateManifest(manifest).errors.some((error) => error.code === "COUNT_MISMATCH"), true);
}

console.log("File Atlas catalog creation persistence tests passed.");
