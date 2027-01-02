const active = product => product?.identity?.productType === "ssd" && product?.governance?.lifecycleStatus === "ACTIVE" && product?.governance?.publicationStatus === "READY";
const validTime = value => typeof value === "string" && Number.isFinite(Date.parse(value));
const freeze = value => { if (value && typeof value === "object" && !Object.isFrozen(value)) { Object.freeze(value); for (const child of Object.values(value)) freeze(child); } return value; };

export const ssdOfferValidThrough = observedAt => Date.parse(observedAt) + 36 * 3600000;

export function isSsdOfferFresh(observedAt, asOf) {
  const now = Date.parse(asOf);
  return Date.parse(observedAt) <= now && now <= ssdOfferValidThrough(observedAt);
}

export function createPublicSsdCurrentRetailProjection({ products, retailers, destinations, currentSnapshot, asOf } = {}) {
  if (!Array.isArray(products) || !Array.isArray(retailers) || !Array.isArray(destinations) || !Array.isArray(currentSnapshot?.offers) || !validTime(asOf)) throw new TypeError("PUBLIC_SSD_CURRENT_RETAIL_INPUT_INVALID");
  const productById = new Map(products.filter(active).map(x => [x.identity.atlasProductId, x]));
  const retailerById = new Map(retailers.filter(x => x.status === "active").map(x => [x.id, x]));
  const destinationById = new Map(destinations.map(x => [x.destinationId, x]));
  const grouped = new Map();
  for (const offer of currentSnapshot.offers) {
    const product = productById.get(offer.atlasProductId), retailer = retailerById.get(offer.retailerId), destination = destinationById.get(offer.destinationId);
    if (!product || !retailer || !destination || destination.atlasProductId !== offer.atlasProductId || destination.retailerId !== offer.retailerId || offer.itemPriceEligible !== true || offer.currency !== "USD" || !Number.isFinite(offer.priceUsd) || offer.priceUsd <= 0 || !validTime(offer.observedAt)) continue;
    if (!isSsdOfferFresh(offer.observedAt, asOf)) continue;
    const item = { atlasProductId: offer.atlasProductId, retailerId: retailer.id, retailerName: retailer.name, destinationId: destination.destinationId, destinationUrl: destination.destinationUrl, itemPriceUsd: offer.priceUsd, currency: "USD", observedAt: offer.observedAt, freshness: "PUBLIC_CURRENT", comparisonEligible: offer.comparisonEligible === true, sellerName: offer.sellerName ?? null };
    if (!grouped.has(offer.atlasProductId)) grouped.set(offer.atlasProductId, []);
    grouped.get(offer.atlasProductId).push(item);
  }
  const entries = [...grouped.entries()].sort(([a],[b])=>a.localeCompare(b)).map(([atlasProductId, offers]) => ({ atlasProductId, status: "CURRENT_PRICE_AVAILABLE", eligibleOfferCount: offers.length, offers: offers.sort((a,b)=>a.itemPriceUsd-b.itemPriceUsd) }));
  return freeze({ schemaVersion: "1.0", policyVersion: "PUBLIC-SSD-CURRENT-RETAIL-001-1.0", asOf, state: entries.length ? "AVAILABLE" : "NO_QUALIFYING_CURRENT_PRICE", disclosure: "Only fresh, qualified Current offers are shown. Historical observations are not Current prices.", products: entries });
}

export default createPublicSsdCurrentRetailProjection;
