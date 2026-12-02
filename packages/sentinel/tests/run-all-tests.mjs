const testModules = [
  "./StaticPublicationReleaseControl.test.mjs",
  "./UnifiedProductionRuntimeBoundary.test.mjs",
    "./IntegratedPublicationCandidateBinding.test.mjs",
    "./PublicationReliabilityP2Foundation.test.mjs",
    "./RamPublicationDependencyShadow.test.mjs",
    "./PostDeploymentReconsiderationObservationRecovery.test.mjs",
    "./DecisionAggregator.test.mjs",
    "./RuleRegistry.test.mjs",
    "./ValidationRunner.test.mjs",
    "./CoreValidator.test.mjs",
    "./ExtensionValidator.test.mjs",
    "./RamValidators.test.mjs",
    "./RamRuleSet.test.mjs",
    "./SsdRuleSet.test.mjs"
];

console.log("Running Sentinel test suite...\n");

for (const testModule of testModules) {
    await import(testModule);
}

console.log(`\nSentinel test suite passed: ${testModules.length} files.`);
