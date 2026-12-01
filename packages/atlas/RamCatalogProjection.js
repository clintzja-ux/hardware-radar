import { validateProduct } from "./ProductValidator.js";
import { resolveBrandByDisplayName } from "./BrandRepository.js";

export const RAM_CATALOG_SCHEMA_VERSION = "1.0";
export const RAM_CATALOG_ORDER = "BRAND_MODEL_MPN_ID_ASC";
export const RAM_PUBLIC_PRODUCT_ROUTE_PREFIX = "/ram/";

const freeze = (value) => {
    if (value && typeof value === "object" && !Object.isFrozen(value)) {
        Object.freeze(value);
        for (const child of Object.values(value)) freeze(child);
    }
    return value;
};

const compareText = (left, right) => {
    const a = String(left).toLowerCase();
    const b = String(right).toLowerCase();
    return a < b ? -1 : a > b ? 1 : 0;
};

const uniqueSorted = (values, compare = compareText) => [...new Set(values)].sort(compare);

function resolvePublicBrandLabel(value, brands) {
    if (brands === undefined) return value;
    const match = resolveBrandByDisplayName(brands, value);
    if (!match) return value;
    const canonical = match.displayName;
    return String(canonical).trim().toLowerCase() === String(value).trim().toLowerCase() ? canonical : value;
}

function resolvePublicDisplayName(value, sourceBrand, publicBrand) {
    const displayName = String(value);
    const prefix = String(sourceBrand).trim();
    if (!prefix || !displayName.toLowerCase().startsWith(`${prefix.toLowerCase()} `)) return value;
    return `${publicBrand}${displayName.slice(prefix.length)}`;
}

function projectProduct(product, brands) {
    const report = validateProduct(product);
    if (!report.valid) {
        throw new Error(`RAM_CATALOG_ATLAS_PRODUCT_INVALID:${product?.identity?.atlasProductId ?? "UNKNOWN"}`);
    }
    if (product.identity.productType !== "ram" || product.extension.extensionType !== "ram") {
        throw new Error(`RAM_CATALOG_PRODUCT_TYPE_UNSUPPORTED:${product.identity.atlasProductId}`);
    }

    const identity = product.identity;
    const data = product.extension.data;
    const publicIdentity = createRamPublicProductIdentity(product);
    const publicBrand = resolvePublicBrandLabel(identity.brand, brands);
    const item = {
        atlasProductId: identity.atlasProductId,
        publicSlug: publicIdentity.publicSlug,
        publicPath: publicIdentity.publicPath,
        brand: publicBrand,
        productFamily: identity.productFamily,
        modelName: identity.modelName,
        displayName: resolvePublicDisplayName(identity.displayName, identity.brand, publicBrand),
        manufacturerPartNumber: identity.manufacturerPartNumber,
        memoryType: data.classification.memoryType,
        capacityGb: data.capacity.capacityGb,
        moduleCount: data.capacity.moduleCount,
        capacityPerModuleGb: data.capacity.capacityPerModuleGb,
        formFactor: data.classification.formFactor,
        dataRateMtps: data.performance.dataRateMtps,
        eccType: data.classification.eccType,
        buffering: data.classification.buffering,
        xmpSupport: data.performance.xmpSupport,
        expoSupport: data.performance.expoSupport
    };
    for (const [key, value] of [
        ["casLatency", data.performance.casLatency],
        ["primaryTimings", data.performance.primaryTimings],
        ["ratedVoltage", data.electrical.ratedVoltage]
    ]) if (value !== null && value !== undefined) item[key] = value;
    return item;
}

export function createRamPublicProductIdentity(product) {
    const report = validateProduct(product);
    if (!report.valid) throw new Error(`RAM_PUBLIC_IDENTITY_ATLAS_PRODUCT_INVALID:${product?.identity?.atlasProductId ?? "UNKNOWN"}`);
    const { atlasProductId, productType, slug, updatedAt } = product.identity;
    if (productType !== "ram") throw new Error(`RAM_PUBLIC_IDENTITY_PRODUCT_TYPE_UNSUPPORTED:${atlasProductId}`);
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) throw new Error(`RAM_PUBLIC_IDENTITY_SLUG_UNSAFE:${atlasProductId}`);
    const lastModified = String(updatedAt).slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(lastModified)) throw new Error(`RAM_PUBLIC_IDENTITY_LASTMOD_INVALID:${atlasProductId}`);
    return freeze({
        atlasProductId,
        publicSlug: slug,
        publicPath: `${RAM_PUBLIC_PRODUCT_ROUTE_PREFIX}${slug}/`,
        lastModified
    });
}

export function createRamCatalogProjection(products, { brands } = {}) {
    if (!Array.isArray(products)) throw new TypeError("RAM_CATALOG_PRODUCTS_REQUIRED");
    const projected = products
        .filter(product => product?.governance?.lifecycleStatus === "ACTIVE" && product?.governance?.publicationStatus === "READY")
        .map(product => projectProduct(product, brands)).sort((left, right) =>
        compareText(left.brand, right.brand) ||
        compareText(left.modelName, right.modelName) ||
        compareText(left.manufacturerPartNumber, right.manufacturerPartNumber) ||
        compareText(left.atlasProductId, right.atlasProductId)
    );
    if (new Set(projected.map((item) => item.atlasProductId)).size !== projected.length) {
        throw new Error("RAM_CATALOG_DUPLICATE_PRODUCT_ID");
    }
    if (new Set(projected.map((item) => item.publicSlug)).size !== projected.length) {
        throw new Error("RAM_CATALOG_DUPLICATE_PUBLIC_SLUG");
    }
    if (new Set(projected.map((item) => item.publicPath)).size !== projected.length) {
        throw new Error("RAM_CATALOG_DUPLICATE_PUBLIC_ROUTE");
    }
    return freeze({
        schemaVersion: RAM_CATALOG_SCHEMA_VERSION,
        catalogType: "ATLAS_RAM_PRODUCT_CATALOG",
        productCount: projected.length,
        defaultOrder: RAM_CATALOG_ORDER,
        products: projected,
        filters: {
            brands: uniqueSorted(projected.map((item) => item.brand)),
            memoryTypes: uniqueSorted(projected.map((item) => item.memoryType)),
            capacitiesGb: uniqueSorted(projected.map((item) => item.capacityGb), (a, b) => a - b),
            formFactors: uniqueSorted(projected.map((item) => item.formFactor)),
            moduleCounts: uniqueSorted(projected.map((item) => item.moduleCount), (a, b) => a - b),
            dataRatesMtps: uniqueSorted(projected.map((item) => item.dataRateMtps), (a, b) => a - b)
        }
    });
}

export default createRamCatalogProjection;
