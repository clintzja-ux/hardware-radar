 export function renderHeader(containerId, { basePath = "" } = {}) {
    const container = document.getElementById(containerId);

    if (!container) return;
    if (container.firstElementChild?.classList.contains("site-header")) return;

    container.innerHTML = `
        <div class="site-header">
            <div class="header-inner">

                <a class="header-brand" href="${basePath}index.html">
                   <img
                    class="header-logo-image"
                    src="${basePath}images/branding/hardware-radar-icon.svg"
                     alt=""
                    aria-hidden="true"
                   >

                    <span class="header-brand-text">
                        Hardware Radar
                    </span>
                </a>

                <nav class="header-nav" aria-label="Primary navigation">
                    <a href="${basePath}ram/">RAM Catalog</a>
                    <a href="${basePath}ssd/">SSD Catalog</a>
                    <a href="${basePath}ram/compare/">Compare</a>
                    <a href="${basePath}ram/terminal/">Market Terminal</a>
                    <a href="${basePath}guides/">Guides</a>
                    <a href="${basePath}about">About</a>
                </nav>

            </div>
        </div>
    `;
}
