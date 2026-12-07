Our Engineering Principles

I think we should codify these as non-negotiable.

## Canonical reliability principle

**SIMPLICITY IS A RELIABILITY REQUIREMENT.**

Future engineering and architecture proposals must respect the following principles:

1. **HR-S01 — Prepare once.** Do not regenerate already-authorized preparations.
2. **HR-S02 — Consume authoritative state.** Resolve and consume authoritative persisted records instead of unnecessarily reconstructing equivalent records.
3. **HR-S03 — Prefer subtractive engineering.** Remove redundant operations and consolidate overlapping responsibilities before introducing corrective mechanisms.
4. **HR-S04 — Prove ordinary execution.** Test actual production owners and integrated execution paths under realistic timing and data conditions. Do not rely exclusively on synthetic services, fixed-clock tests, or isolated component success.
5. **HR-S05 — Recovery is exceptional.** Recovery must not become a routine operational dependency. Avoid special recovery mechanisms for individual historical failures where an existing safe disposition is sufficient.
6. **HR-S06 — Proportionate controls.** Every operational control must mitigate a concrete risk not already adequately controlled elsewhere. Prefer consolidation over duplicated protection.
7. **HR-S07 — Shared infrastructure.** Reuse existing Atlas, Mercury, Sentinel, Forge, and public-presentation capabilities across hardware categories. Avoid parallel acquisition pipelines, duplicated presentation systems, and unnecessary category-specific orchestration.
8. **HR-S08 — Unified execution.** Maintain one canonical application lineage, certified production runtime, and integrated ordinary publication path.
9. **HR-S09 — Operational outcomes.** Measure reliability through successful ordinary production execution and verified deployment, not merely passing test counts or the number of implemented safeguards.
10. **HR-S10 — Accurate acceptance.** Clearly distinguish evidence-processing success, certified release readiness, publication-artifact verification, Git checkpoint and push, external deployment, and governed `LIVE_ACCEPTED`. Never report an unexecuted stage as passed.
11. **HR-S11 — Minimal operator intervention.** The intended operating model is one manual Forge routine initiation followed by automatic acquisition, processing, certification, and publication. Manual intervention is exceptional. Scheduled execution remains a separate operational decision.
12. **HR-S12 — Architectural restraint.** Do not introduce new services, coordinators, repositories, authority layers, journals, recovery mechanisms, or abstractions without demonstrated necessity. Prefer the smallest cohesive implementation.

### Essential protections

Simplicity does not authorize weakening canonical product identity, exact MPN and destination matching, source rights, commercial-offer qualification, Current and History integrity, atomic persistence, essential operator authorization, release certification, deployment verification, or historical audit evidence. The objective is to eliminate redundant protection, not essential protection.

### Proposal and remediation guidance

When an existing implementation demonstrably conflicts with one of these principles, record the conflict and propose the smallest appropriate correction. Documenting a conflict does not itself authorize refactoring or remediation.

The numbered principles above are the canonical operational-simplicity guidance. The earlier foundational principles and roadmap below remain compatible context, not a separate governance framework.

1. Truth before convenience

Never sacrifice correctness for speed.

2. Platform before application

If something benefits the platform, prefer it over a shortcut that only benefits one application.

3. Knowledge before presentation

Facts are created once and reused everywhere.

4. Explainability before automation

Every recommendation should have a chain of reasoning.

5. Extensibility before optimization

Build systems that can grow.

Optimize after they prove valuable.

6. Trust is the product

Everything else supports trust.

A Long-Term Roadmap

What excites me is that we can already see the journey beyond the initial launch.

Phase 1 — Foundation ✅
Atlas
Mercury
Sentinel
Forge
Phase 2 — Knowledge
RAM
CPU
GPU
SSD
Motherboards
Phase 3 — Intelligence
Compatibility reasoning
Price forecasting
Personalized recommendations
Build optimization
Phase 4 — Ecosystem
Public APIs
Browser extension
Mobile app
Enterprise tools
Developer SDK
Phase 5 — Global Platform
Multi-language support
Regional pricing
International retailers
Enterprise licensing
AI-powered hardware advisor

Notice that Hardware Radar is present throughout, but the platform is what enables each new capability.
