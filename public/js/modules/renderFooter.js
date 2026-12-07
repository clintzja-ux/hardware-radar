export function renderFooter(containerId, { basePath = "" } = {}) {
    const container = document.getElementById(containerId);

    if (!container) return;

    container.innerHTML = `
        <div class="site-footer">

            <div class="footer-grid">

                <div>
                    <h3>Hardware Radar</h3>

                    <p>
                        Independent hardware price tracking.
                        Compare qualifying RAM and SSD prices from
                        the retailers and products we monitor.
                    </p>
                </div>

                <div>
                    <h4>Browse</h4>

                    <a href="${basePath}ddr5">DDR5</a>
                    <a href="${basePath}ddr4">DDR4</a>
                    <a href="${basePath}sodimm">Laptop RAM</a>
                    <a href="${basePath}ram/">RAM Catalog</a>
                    <a href="${basePath}ssd/">SSD Catalog</a>
                    <a href="${basePath}ram/compare/">Compare RAM</a>
                    <a href="${basePath}ram/terminal/">RAM Market Terminal</a>
                    <a href="${basePath}guides/">Guides</a>
                </div>

                <div>
                    <h4>Company</h4>

                    <a href="${basePath}about">About</a>
                    <a href="${basePath}how-we-choose">How We Choose</a>
                    <a href="${basePath}contact">Contact</a>
                </div>

                <div>
                    <h4>Legal</h4>

                    <a href="${basePath}affiliate-disclosure">
                        Affiliate Disclosure
                    </a>

                    <a href="${basePath}privacy-policy">
                        Privacy Policy
                    </a>

                    <a href="${basePath}terms">
                        Terms of Use
                    </a>
                </div>

            </div>

            <div class="footer-bottom">

                <p>© 2026 Hardware Radar</p>

                <p>A Mirabelle Labs Product</p>

            </div>

        </div>
    `;
}
