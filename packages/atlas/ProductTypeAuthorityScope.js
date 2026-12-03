export const SUPPORTED_AUTHORIZED_PRODUCT_TYPES = Object.freeze(["ram", "ssd"]);

export function normalizeAuthorizedProductTypes(value, { legacyDefault = true } = {}) {
  if (value === undefined && legacyDefault) return Object.freeze(["ram"]);
  if (!Array.isArray(value) || value.length === 0) throw new TypeError("AUTHORIZED_PRODUCT_TYPES_INVALID");
  if (value.some(type => !SUPPORTED_AUTHORIZED_PRODUCT_TYPES.includes(type)) || new Set(value).size !== value.length) throw new TypeError("AUTHORIZED_PRODUCT_TYPES_INVALID");
  const normalized = SUPPORTED_AUTHORIZED_PRODUCT_TYPES.filter(type => value.includes(type));
  if (normalized[0] !== "ram") throw new TypeError("AUTHORIZED_PRODUCT_TYPES_INVALID");
  return Object.freeze(normalized);
}

export function assertAuthorizedProductTypes(actual, expected, code = "AUTHORIZED_PRODUCT_TYPES_SCOPE_MISMATCH") {
  const left = normalizeAuthorizedProductTypes(actual), right = normalizeAuthorizedProductTypes(expected);
  if (JSON.stringify(left) !== JSON.stringify(right)) throw new Error(code);
  return left;
}
