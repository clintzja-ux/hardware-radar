import { validateProduct } from "./ProductValidator.js";
import { resolveBrandByDisplayName } from "./BrandRepository.js";

export const SSD_CATALOG_SCHEMA_VERSION = "1.0";
export const SSD_PUBLIC_PRODUCT_ROUTE_PREFIX = "/ssd/";

const freeze = value => { if (value && typeof value === "object" && !Object.isFrozen(value)) { Object.freeze(value); for (const child of Object.values(value)) freeze(child); } return value; };
const compare = (a, b) => String(a).localeCompare(String(b), "en", { sensitivity: "base" });
const unique = values => [...new Set(values.filter(value => value !== null && value !== undefined))].sort(compare);

export function createSsdPublicProductIdentity(product) {
  const report = validateProduct(product);
  if (!report.valid) throw new Error(`SSD_PUBLIC_IDENTITY_ATLAS_PRODUCT_INVALID:${product?.identity?.atlasProductId ?? "UNKNOWN"}`);
  const { atlasProductId, productType, slug, updatedAt } = product.identity;
  if (productType !== "ssd" || product.extension?.extensionType !== "ssd") throw new Error(`SSD_PUBLIC_IDENTITY_PRODUCT_TYPE_UNSUPPORTED:${atlasProductId}`);
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) throw new Error(`SSD_PUBLIC_IDENTITY_SLUG_UNSAFE:${atlasProductId}`);
  const lastModified = String(updatedAt).slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(lastModified)) throw new Error(`SSD_PUBLIC_IDENTITY_LASTMOD_INVALID:${atlasProductId}`);
  return freeze({ atlasProductId, publicSlug: slug, publicPath: `${SSD_PUBLIC_PRODUCT_ROUTE_PREFIX}${slug}/`, lastModified });
}

function project(product, brands) {
  const identity = product.identity, data = product.extension.data, route = createSsdPublicProductIdentity(product);
  const brand = brands === undefined ? identity.brand : (resolveBrandByDisplayName(brands, identity.brand)?.displayName ?? identity.brand);
  return {
    ...route, brand, manufacturer: identity.manufacturer, productFamily: identity.productFamily ?? null,
    modelName: identity.modelName, displayName: identity.displayName, manufacturerPartNumber: identity.manufacturerPartNumber,
    capacityGb: data.capacity.capacityGb, interface: data.classification.interface, transport: data.classification.transport,
    formFactor: data.classification.formFactor, m2LengthMm: data.classification.m2LengthMm,
    pcieGeneration: data.classification.pcie?.generation ?? null, pcieLanes: data.classification.pcie?.lanes ?? null,
    hasHeatsink: data.variant.hasHeatsink,
    performance: data.performance, technology: data.technology, warranty: data.warranty, physical: data.physical
  };
}

export function createSsdCatalogProjection(products, { brands } = {}) {
  if (!Array.isArray(products)) throw new TypeError("SSD_CATALOG_PRODUCTS_REQUIRED");
  const projected = products
    .filter(product => product?.identity?.productType === "ssd" && product?.governance?.lifecycleStatus === "ACTIVE" && product?.governance?.publicationStatus === "READY")
    .map(product => project(product, brands))
    .sort((a, b) => compare(a.brand, b.brand) || compare(a.modelName, b.modelName) || compare(a.manufacturerPartNumber, b.manufacturerPartNumber));
  for (const key of ["atlasProductId", "publicSlug", "publicPath"]) if (new Set(projected.map(item => item[key])).size !== projected.length) throw new Error(`SSD_CATALOG_DUPLICATE_${key.toUpperCase()}`);
  return freeze({
    schemaVersion: SSD_CATALOG_SCHEMA_VERSION, catalogType: "ATLAS_SSD_PRODUCT_CATALOG", productCount: projected.length,
    defaultOrder: "BRAND_MODEL_MPN_ID_ASC", products: projected,
    filters: { brands: unique(projected.map(x => x.brand)), capacitiesGb: [...new Set(projected.map(x => x.capacityGb))].sort((a,b)=>a-b), interfaces: unique(projected.map(x => x.interface)), transports: unique(projected.map(x => x.transport)), formFactors: unique(projected.map(x => x.formFactor)), pcieGenerations: [...new Set(projected.map(x => x.pcieGeneration).filter(Number.isFinite))].sort((a,b)=>a-b) }
  });
}

export default createSsdCatalogProjection;
