const testModules = [
    "./BrandValidator.test.mjs",
    "./BrandRepository.test.mjs",
    "./CanonicalBrandRecord.test.mjs",
    "./CategoryValidator.test.mjs",
    "./CategoryRepository.test.mjs",
    "./RetailerValidator.test.mjs",
    "./RetailerRepository.test.mjs",
    "./ProductValidator.test.mjs",
    "./SsdProductDomain.test.mjs",
    "./SsdPublicPilotIntegration.test.mjs",
    "./ProductRepository.test.mjs",
    "./FileAtlasCatalogCreationPersistence.test.mjs",
    "./CanonicalRamProduct.test.mjs",
    "./ManifestValidator.test.mjs",
    "./RepositoryContract.test.mjs",
    "./AtlasFacade.test.mjs",
    "./AtlasIntegrityValidator.test.mjs",
    "./CanonicalTargetAudit.test.mjs",
    "./D002RamLaunchCatalogAdmission.test.mjs",
    "./D002ALaunchBrandRegistration.test.mjs",
    "./B002RamLaunchCohortActivationReadiness.test.mjs",
    "./Growth005B2CuratedValueDdr5Admission.test.mjs",
    "./AtlasRamExpansion002Admission.test.mjs",
    "./AtlasActivation001BatchReview.test.mjs"
    ,"./AtlasDraftActivation.test.mjs"
    ,"./AtlasActivation002PreExpansionReview.test.mjs"
    ,"./AtlasRamCoverageExpansionBatchAAdmission.test.mjs"
    ,"./AtlasRamCoverageExpansionBatchBAdmission.test.mjs"
    ,"./AtlasRamCoverageExpansionBatchBLifecycleReview.test.mjs"
    ,"./AtlasRamCoverageExpansionBatchALifecycleReview.test.mjs"
    ,"./AtlasRamManufacturerFirstCohortAdmission.test.mjs"
    ,"./AtlasRamManufacturerFirstCohortLifecycleReview.test.mjs"
    ,"./AtlasSpecificationEnrichmentBatch001.test.mjs"
    ,"./AtlasSpecificationEnrichmentBatch002.test.mjs"
    ,"./AtlasSpecificationEnrichmentBatch003.test.mjs"
    ,"./AtlasSpecificationEnrichmentBatch004.test.mjs"
    ,"./AtlasFeedDrivenExpansionBatch005.test.mjs"
    ,"./AtlasBatch006DraftAdmission.test.mjs"
];

console.log("Running Atlas test suite...\n");

for (const testModule of testModules) {
    await import(testModule);
}

console.log(`\nAtlas test suite passed: ${testModules.length} files.`);
