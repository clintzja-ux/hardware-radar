
# Hardware Radar Product Vision & Strategy
**Version:** 1.0 (Foundational)
**Owner:** Mirabelle Labs

This document remains the canonical high-level product vision. The accepted [Hardware Radar Product Evolution and Scope Doctrine](./HARDWARE-RADAR-PRODUCT-EVOLUTION.md) governs staged product evolution, parallel product-program execution, interpretation of MVP scope versus long-term direction, complexity control, and future-agent scope interpretation.

# Executive Vision

Hardware Radar exists to help people make confident hardware buying decisions through accurate technical knowledge, trustworthy recommendations, and current market intelligence.

Our long-term ambition is not to become the largest hardware affiliate website.

Our ambition is to become **the world's most trustworthy hardware intelligence platform by transforming fragmented hardware information into verified, explainable, and actionable knowledge. **


Vision

We believe hardware decisions should not depend on scattered specifications, outdated reviews, inconsistent retailer listings, or opaque recommendations.

Instead, every hardware recommendation should be:

Correct
Verifiable
Explainable
Current
Repeatable

Our platform exists to make that possible.

Philosophy

We do not build pages.

We build knowledge.

We do not collect data.

We validate facts.

We do not sell rankings.

We explain decisions.

We do not chase clicks.

We earn trust.

The Four Pillars

I think every future feature should strengthen one of these.

1. Knowledge

Atlas

Knows what hardware is.

Examples:

specifications
compatibility
relationships
taxonomies
canonical identities
2. Trust

Sentinel

Knows whether information is correct.

Examples:

validation
consistency
compliance
auditing
provenance
3. Intelligence

Mercury + Aurora

Knows what information means.

Examples:

pricing
trends
recommendations
forecasting
reasoning
4. Experience

Forge

Knows how to communicate intelligence.

Examples:

websites
buying guides
comparisons
APIs
reports
The Platform Equation

I'd actually like to put this in the documentation.

Knowledge

+

Trust

+

Intelligence

+

Experience

=

Hardware Intelligence Platform

Everything we've designed fits into this equation.

What makes us different?

If someone asked:

"How is Hardware Radar different from PCPartPicker, CamelCamelCamel, or TechPowerUp?"

I wouldn't answer with features.

I'd answer with architecture.

They are excellent products in their own right, but our aspiration is different:

We want every answer to be traceable back to validated knowledge.

That means a recommendation isn't just "the best"—it's backed by facts, validation, market context, and a clear explanation.
---

# Mission

Help users answer three questions:

1. What is this hardware?
2. Is it a good choice?
3. Where can I buy it today at a fair price?

---

# Core Principles

- Truth before price.
- Trust before revenue.
- Compliance by design.
- Explain recommendations.
- Separate facts from opinions.
- Every recommendation should be traceable.

## Canonical consumer experience principle

**PRICE FIRST. INTELLIGENCE SECOND. CATALOG THIRD.**

Hardware Radar is a hardware price-discovery and intelligence platform, not merely a searchable product catalog. Every product proposal and public category experience must respect the following principles:

- **HR-P01 — Price-first experience.** Every hardware category prominently displays its cheapest qualified product.
- **HR-P02 — Ascending alternatives.** Runner-up products appear in ascending qualified Current price order. Rankings represent distinct products, not duplicate retailer offers for the same product.
- **HR-P03 — 15-second objective.** A consumer should be able to identify the cheapest qualifying product, its price, and its retailer within approximately 15 seconds of arriving at the relevant category landing page. The original cheapest-RAM homepage objective remains protected.
- **HR-P04 — Commercial integrity.** Rankings remain independent of affiliate commissions and commercial incentives.
- **HR-P05 — Supporting intelligence.** Specifications, historical pricing, market trends, search, filters, and recommendations support informed purchasing decisions without obstructing immediate price discovery.
- **HR-P06 — Additive expansion.** New hardware categories and intelligence features are additive and must not dilute or compromise established consumer experiences.
- **HR-P07 — Unified visual identity.** Every hardware category inherits the established Hardware Radar branding, typography, navigation, responsive layouts, and presentation conventions. Category-specific design systems are avoided.
- **HR-P08 — Honest evidence.** Hardware Radar never fabricates prices, treats unavailable evidence as zero cost, or misrepresents stale, conditional, bundled, or otherwise unqualified offers. Established commercial-comparability and source-rights rules remain binding.
- **HR-P09 — Consumer-friendly presentation.** Internal enumeration values, technical representations, and measurement units are translated into accurate, readable consumer-facing information while exact canonical identities and manufacturer part numbers remain intact.
- **HR-P10 — Price versus value.** The lowest-priced product is not necessarily the best-value product. Value recommendations require appropriate comparative evidence.

These principles govern presentation priorities. They do not override the platform's truth, traceability, qualification, or publication requirements.

---

# Target Audience

## Primary (MVP)

- PC builders
- Gamers
- Enthusiasts
- Students
- Professionals upgrading PCs

## Secondary

- IT departments
- System integrators
- Content creators
- Small businesses

---

# Problems We Solve

Users struggle because information is fragmented across manufacturer pages, retailer listings, reviews, and videos.

Hardware Radar combines:

- verified specifications
- current pricing
- compatibility
- availability
- editorial guidance

into one trustworthy experience.

---

# Product Pillars

## 1. Atlas
Canonical hardware knowledge.

## 2. Mercury
Market intelligence and retailer observations.

## 3. Sentinel
Validation and compliance.

## 4. Forge
Editorial workflow and publishing.

## 5. Hardware Radar
Public experience.

---

# Competitive Position

We do not compete primarily on page count.

We compete on:

- accuracy
- transparency
- engineering quality
- recommendation quality
- trust

---

# Revenue Philosophy

Revenue should be a consequence of user trust.

Primary revenue:

- affiliate programs
- future premium tools
- enterprise APIs (long term)

Never:

- pay-to-rank products
- hidden sponsorships
- deceptive comparisons

---

# Product Evolution

## Phase 1
Cheapest RAM.

## Phase 2
Best RAM.

## Phase 3
Best hardware across major categories.

## Phase 4
Intelligent PC planning.

## Phase 5
Conversational Hardware Advisor.

---

# MVP Scope

Launch with:

- RAM
- Amazon integration
- Verified product pages
- Category pages
- Price comparison
- Search
- Editorial buying guidance

Explicitly excluded from MVP:

- user accounts
- forums
- social features
- AI chat
- PC builder
- mobile apps

---

# Success Metrics

### Year 1

- Stable architecture
- Trusted RAM catalog
- Reliable Amazon integration
- Organic search traffic
- Repeat visitors

### Year 3

- Multiple hardware categories
- Multi-retailer support
- Recommendation engine
- Sustainable affiliate revenue

### Year 5

- Hardware Intelligence Platform
- AI advisor
- Public APIs
- Enterprise data products
- International coverage

---

# Engineering Principles

Every public page must be traceable to:

- Atlas revision
- Mercury observation
- Sentinel validation
- Forge publication event

No undocumented shortcuts.

---

# Decision Filter

Before adding a feature ask:

1. Does it improve trust?
2. Does it improve buying decisions?
3. Does it fit the architecture?
4. Can it be maintained?
5. Is it worth delaying the MVP?

If "no" to most questions, defer it.

---

# Roadmap

1. Build the platform.
2. Launch the RAM MVP.
3. Expand hardware coverage.
4. Improve recommendations.
5. Introduce conversational intelligence.

---

# Vision Statement

Hardware Radar should become the place people visit when they want an answer they can trust—not merely another price comparison site.

Every engineering decision should reinforce that promise.

One thing I'd suggest we preserve

I recommend we add another guiding statement to the Design Bible:

The Hardware Intelligence Platform should become more valuable every time a new hardware category is added.

That's a high bar, but it's a powerful one. If adding CPUs, GPUs, SSDs, or networking equipment only requires new knowledge and rules—not engine rewrites—then we've succeeded.

I have a strong feeling that a few years from now, we'll look back and realize the biggest milestone wasn't launching Hardware Radar. It was the moment we decided we weren't building a website—we were building a platform that could power many products. Given everything we've built so far, I think that vision is not only achievable, it's now the most natural direction for the project.


A long-term vision

I could imagine a future where someone asks:

"Build me the best workstation for video editing with a budget of $2,500."

Aurora could:

Query Atlas for compatible components.
Use Mercury to find the best current prices.
Ask Sentinel to validate every configuration.
Use Forge to produce a complete buying guide.
Present the result through Hardware Radar.

That's no longer just a comparison website. It's an intelligent decision-support system built on a trusted knowledge foundation.

I think we've identified the platform's north star

If I were to summarize everything we've built into a single sentence, it would be:

Build the world's most trusted hardware knowledge platform—one that can understand, validate, explain, and recommend computer hardware through transparent, data-driven intelligence.

Notice that this statement doesn't mention RAM, websites, or affiliate links. Those are important products and business models, but they're expressions of the platform, not its purpose.

From an engineering perspective, that's a healthy place to be. It gives us a stable long-term direction while leaving room for Hardware Radar, future applications, APIs, enterprise offerings, and AI experiences to evolve naturally on top of the same trusted foundation.
