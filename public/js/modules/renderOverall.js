const escapeHtml = value => String(value ?? "").replace(/[&<>"']/g, character => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character]);
const retailerUrl = value => {
    const parsed = new URL(String(value ?? ""));
    if (parsed.protocol !== "https:") throw new Error("HOMEPAGE_RETAILER_URL_INVALID");
    return parsed.href;
};

export function overallMarkup(product) {
    const displayName = product.displayName || `${product.brand} ${product.model}`;
    const currency = String(product.currency ?? "USD").toUpperCase();
    return `<article class="overall-answer" data-atlas-product-id="${escapeHtml(product.id)}">
            <div class="overall-topline"><p class="eyebrow">🏆 CHEAPEST RAM TODAY</p></div>
            <h2>${escapeHtml(displayName)}</h2>
            <p class="specs">${escapeHtml(product.memoryType)} • ${escapeHtml(product.capacity)} • ${product.formFactor === "SO_DIMM" ? "SO-DIMM • " : ""}${escapeHtml(product.speed)}</p>
            <div class="price-row"><span class="price" data-currency="${escapeHtml(currency)}" aria-label="${escapeHtml(`${product.price} ${currency}`)}">$${escapeHtml(product.price)}</span><span class="retailer">${escapeHtml(product.retailer)}</span></div>
            <a class="price-button" href="${escapeHtml(retailerUrl(product.offerUrl))}" target="_blank" rel="noopener noreferrer">View retailer listing →</a>
            <p class="verified-time">Price checked ${escapeHtml(product.lastVerifiedTime || product.verified)}</p>
        </article>`;
}

export function overallUnavailableMarkup() {
    return `<article class="overall-answer market-unavailable" role="status">
            <p class="eyebrow">SHOP RAM</p>
            <h2>Compare RAM by type, capacity and speed</h2>
            <p class="best-for">Current prices are temporarily unavailable.</p>
            <p class="specs">Browse the catalog and product specifications while we refresh retailer prices.</p>
            <a class="price-button" href="/ram/">Browse RAM products →</a>
        </article>`;
}

const homepagePriceStart = "    <!-- governed-homepage-price:start -->";
const homepagePriceEnd = "    <!-- governed-homepage-price:end -->";
export function serializeCertifiedHomepage(template, product) {
    const start = template.indexOf(homepagePriceStart), end = template.indexOf(homepagePriceEnd);
    if (start < 0 || end < start || template.indexOf(homepagePriceStart, start + 1) >= 0 || template.indexOf(homepagePriceEnd, end + 1) >= 0) throw new Error("HOMEPAGE_GOVERNED_PRICE_REGION_INVALID");
    const state = product ? "qualified" : "unavailable";
    const markup = product ? overallMarkup(product) : overallUnavailableMarkup();
    const generated = `${homepagePriceStart}\n    <section id="overallSection" aria-live="polite" data-homepage-price-state="${state}">${markup}</section>\n${homepagePriceEnd}`;
    return `${template.slice(0, start)}${generated}${template.slice(end + homepagePriceEnd.length)}`;
}

export function renderOverall(items) {
    const product = items.find(item => item.section === "overall");
    const container = document.getElementById("overallSection");

    if (!product || !container) return;
    container.setAttribute("aria-live", "polite");

    container.innerHTML = overallMarkup(product);
}
export function renderOverallUnavailable(containerId = "overallSection") {
    const container = document.getElementById(containerId);
    if (!container) return;
    container.setAttribute("aria-live", "polite");
    container.innerHTML = overallUnavailableMarkup();
}
