import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {
  createRecurringPublicationMandate,
  FileRecurringPublicationAuthorityRepository,
  projectUnattendedPublicationHealth,
  selectObservationInnerAuthorization,
  validateObservationDeployment,
  UnattendedLivePricePublicationCoordinator,
} from "../publication/UnattendedLivePricePublication.js";
import { createLivePricePublicationAuthorization, FileLivePricePublicationAuthorizationRepository } from "../publication/GovernedLivePricePublication.js";
import { PublicArtifactIntegrityVerifier } from "../publication/ProductionUnattendedPublicationBindings.js";

const root = await mkdtemp(path.join(os.tmpdir(), "hr-unattended-publication-"));
const at = "2026-10-17T16:30:00.000Z";
const candidate = {
  candidateId: "candidate-1", artifactId: "artifact-1", certificationId: "cert-1",
  bindingDigest: "a".repeat(64), artifactDigest:"b".repeat(64), certificationDigest:"c".repeat(64), releaseId: "release-1",
  freshUntil: "2026-10-18T03:15:08.000Z", sentinelStatus: "CERTIFIED", sourceRightsEligible: true,
  predecessorReleaseId: "release-0",
};

const createRepository = async (name,maximumAcceptedReleasesPerLocalDay=1,dates={}) => {
  const repository = new FileRecurringPublicationAuthorityRepository({ statePath: path.join(root, `${name}.json`) });
  const mandate = createRecurringPublicationMandate({
    operatorId: `operator:${name}`, validFrom: dates.validFrom??"2026-10-17T00:00:00Z",
    expiresAt: dates.expiresAt??"2026-11-16T00:00:00Z", maximumAcceptedReleasesPerLocalDay, createdAt: dates.createdAt??at,
  });
  await repository.record(mandate);
  return { repository, mandate };
};

const createCoordinator = ({ repository, candidateValue = candidate, authorizationAt=at, overrides = {} }) => {
  let pushes = 0, preparations = 0;
  const releaseArtifactDigest = "9".repeat(64);
  const authorizationRepository = {
    findByCandidate: async () => {
      const mandate = (await repository.inspect()).mandates[0];
      return [{
        authorizationId: "pubauto_fixture", status: "AUTHORIZED",
        candidateId: candidateValue.candidateId, artifactId: candidateValue.artifactId,
        artifactDigest: releaseArtifactDigest, certificationId: candidateValue.certificationId,
        certificationDigest: candidateValue.certificationDigest, bindingDigest: candidateValue.bindingDigest,
        predecessorReleaseId: candidateValue.predecessorReleaseId, freshUntil: candidateValue.freshUntil,
        authorizedAt: authorizationAt, authorizedBy: mandate.operatorId, targetEnvironment: "PRODUCTION",
      }];
    },
    getConsumption: async () => ({ authorizationId: "pubauto_fixture", checkpointDigest: "d".repeat(64) }),
    getOperation: async () => ({ authorizationId: "pubauto_fixture", status: "BUILD_INTENT_RECORDED" }),
  };
  const coordinator = new UnattendedLivePricePublicationCoordinator({
    repository,
    candidateOwner: { discover: async () => candidateValue },
    preparationOwner: { prepare: async ({ child }) => { preparations += 1; return { authorizationId: child.childAuthorizationId, allowlistValid: true, releaseId: candidateValue.releaseId }; } },
    gitOwner: {
      inspectBase: async () => ({ clean: true, localCommit: "base", remoteCommit: "base" }),
      checkpoint: async () => ({ commit: "release", parentCommit: "base", unrelatedPaths: [] }),
      fastForwardMain: async () => { pushes += 1; return { commit: "release" }; },
      inspectPublishedCheckpoint: async () => ({ localCommit: "release", remoteCommit: "release", parentCommit: "base", candidateId: candidateValue.candidateId, releaseId: candidateValue.releaseId, publicArtifacts: [{ url: "https://example.test/", sha256: "e".repeat(64) }] }),
    },
    deploymentOwner: { observe: async () => ({ status: "SUCCESS", commit: "release", deploymentId:"deployment-fixture", environment: "production", completedAt: "2026-10-18T03:00:00Z" }) },
    liveVerifier: { verify: async () => ({ status: "MATCH" }) },
    authorizationRepository,
    now: () => at,
    ...overrides,
  });
  return { coordinator, counts: () => ({ pushes, preparations }) };
};

try {
  const primary = await createRepository("fixture");
  const primaryRun = createCoordinator({ repository: primary.repository });
  const success = await primaryRun.coordinator.run({ mandateId: primary.mandate.mandateId });
  assert.equal(success.status, "LIVE_ACCEPTED");
  assert.deepEqual(primaryRun.counts(), { pushes: 1, preparations: 1 });
  assert.equal((await primaryRun.coordinator.run({ mandateId: primary.mandate.mandateId })).replay, true);
  assert.deepEqual(primaryRun.counts(), { pushes: 1, preparations: 1 });
  assert.equal(projectUnattendedPublicationHealth({ mandate: primary.mandate, operation: success, asOf: at }).liveAcceptance, true);

  const intraday=await createRepository("intraday",2),firstCandidate={...candidate,candidateId:"intraday-1",releaseId:"release-intraday-1"},secondCandidate={...candidate,candidateId:"intraday-2",artifactId:"artifact-intraday-2",certificationId:"cert-intraday-2",releaseId:"release-intraday-2",predecessorReleaseId:"release-intraday-1"},firstIntraday=createCoordinator({repository:intraday.repository,candidateValue:firstCandidate}),secondIntraday=createCoordinator({repository:intraday.repository,candidateValue:secondCandidate});assert.equal((await firstIntraday.coordinator.run({mandateId:intraday.mandate.mandateId})).status,"LIVE_ACCEPTED");assert.equal((await secondIntraday.coordinator.run({mandateId:intraday.mandate.mandateId})).status,"LIVE_ACCEPTED");assert.equal((await intraday.repository.inspect()).operations.filter(value=>value.status==="LIVE_ACCEPTED").length,2);assert.deepEqual(firstIntraday.counts(),{pushes:1,preparations:1});assert.deepEqual(secondIntraday.counts(),{pushes:1,preparations:1});

  const noChangeFixture=await createRepository("no-change"),noChangeCandidate={...candidate,candidateId:"no-change"};let noChangeCheckpoints=0,noChangePushes=0;
  const noChangeRun=createCoordinator({repository:noChangeFixture.repository,candidateValue:noChangeCandidate,overrides:{preparationOwner:{prepare:async({child})=>({authorizationId:child.childAuthorizationId,allowlistValid:true,status:"NO_MEANINGFUL_CHANGE",releaseId:noChangeCandidate.releaseId,predecessorReleaseId:noChangeCandidate.predecessorReleaseId,artifactInventory:{schemaVersion:"1.0",paths:[],pathCount:0},comparison:{status:"NO_MEANINGFUL_CHANGE",comparisonComplete:true,paths:[],pathCount:0},dependencyObservation:{status:"OBSERVED",comparisonDigest:"fixture",observationOnly:true,affectsEligibility:false}})},gitOwner:{inspectBase:async()=>({clean:true,localCommit:"base",remoteCommit:"base"}),checkpoint:async()=>{noChangeCheckpoints++;throw new Error("checkpoint must not run");},fastForwardMain:async()=>{noChangePushes++;throw new Error("push must not run");}}}});
  const noChangeResult=await noChangeRun.coordinator.run({mandateId:noChangeFixture.mandate.mandateId});assert.equal(noChangeResult.status,"NO_MEANINGFUL_CHANGE");assert.equal(noChangeCheckpoints,0);assert.equal(noChangePushes,0);assert.equal(noChangeResult.events.at(-1).evidence.allowanceConsumed,false);assert.equal(noChangeResult.events.at(-1).evidence.dependencyObservation.comparisonDigest,"fixture");assert.equal((await noChangeRun.coordinator.run({mandateId:noChangeFixture.mandate.mandateId})).replay,true);assert.equal((await noChangeFixture.repository.getOperation(noChangeCandidate.candidateId)).events.filter(event=>event.type==="NO_MEANINGFUL_CHANGE").length,1);assert.equal(projectUnattendedPublicationHealth({mandate:noChangeFixture.mandate,operation:noChangeResult,asOf:at}).nextAction,"WAIT_FOR_NEW_ELIGIBLE_CANDIDATE");

  const concurrent = await createRepository("concurrent");
  const concurrentRun = createCoordinator({ repository: concurrent.repository, candidateValue: { ...candidate, candidateId: "concurrent" } });
  const concurrentResults = await Promise.allSettled([
    concurrentRun.coordinator.run({ mandateId: concurrent.mandate.mandateId }),
    concurrentRun.coordinator.run({ mandateId: concurrent.mandate.mandateId }),
  ]);
  assert.equal(concurrentResults.filter(result => result.status === "fulfilled").length, 1);
  assert.match(concurrentResults.find(result => result.status === "rejected").reason.message, /OPERATION_BUSY/);
  assert.equal(concurrentRun.counts().preparations, 1);
  assert.equal(concurrentRun.counts().pushes, 1);

  assert.equal((await createCoordinator({ repository: primary.repository, candidateValue: null }).coordinator.run({ mandateId: primary.mandate.mandateId })).status, "NO_ELIGIBLE_CANDIDATE");
  await assert.rejects(() => createCoordinator({ repository: primary.repository, candidateValue: { ...candidate, candidateId: "expired", freshUntil: at } }).coordinator.run({ mandateId: primary.mandate.mandateId }), /EXPIRED/);
  await assert.rejects(() => createCoordinator({ repository: primary.repository, candidateValue: { ...candidate, candidateId: "conflict", sentinelStatus: "CONFLICT" } }).coordinator.run({ mandateId: primary.mandate.mandateId }), /CERTIFICATION/);

  const transitions = await createRepository("transitions");
  await transitions.repository.transition({ mandateId: transitions.mandate.mandateId, status: "PAUSED", operatorId: "operator:transitions", at });
  await assert.rejects(() => transitions.repository.authorizeChild({ mandateId: transitions.mandate.mandateId, candidate, predecessorCommit: "base", at }), /PAUSED/);
  await transitions.repository.transition({ mandateId: transitions.mandate.mandateId, status: "ENABLED", operatorId: "operator:transitions", at });
  await transitions.repository.transition({ mandateId: transitions.mandate.mandateId, status: "REVOKED", operatorId: "operator:transitions", at });
  await assert.rejects(() => transitions.repository.authorizeChild({ mandateId: transitions.mandate.mandateId, candidate, predecessorCommit: "base", at }), /REVOKED/);

  const pending = await createRepository("pending");
  let deploymentObservations = 0, clock = Date.parse(at);
  const pendingRun = createCoordinator({ repository: pending.repository, candidateValue: { ...candidate, candidateId: "pending" }, overrides: {
    deploymentOwner: { observe: async () => (++deploymentObservations < 3 ? { status: "PENDING" } : { status: "SUCCESS", commit: "release", deploymentId:"deployment-pending", environment: "production", completedAt: "2026-10-18T03:00:00Z" }) },
    now: () => new Date(clock).toISOString(), wait: async milliseconds => { clock += milliseconds; }, observationIntervalMs: 15_000, observationMaxElapsedMs: 60_000,
  } });
  assert.equal((await pendingRun.coordinator.run({ mandateId: pending.mandate.mandateId })).status, "LIVE_ACCEPTED");
  assert.equal(deploymentObservations, 3);
  assert.equal(pendingRun.counts().preparations, 1);
  assert.equal(pendingRun.counts().pushes, 1);
  const pendingState=await pending.repository.getOperation("pending");assert.equal(pendingState.events.filter(event=>event.type==="DEPLOYMENT_OBSERVATION_PENDING").length,2);assert.equal(pendingState.events.filter(event=>event.type==="LIVE_ACCEPTED").length,1);

  const converging=await createRepository("converging"),convergingCandidate={...candidate,candidateId:"converging"};let convergenceClock=Date.parse(at),liveChecks=0,deploymentChecks=0;
  const convergingRun=createCoordinator({repository:converging.repository,candidateValue:convergingCandidate,overrides:{deploymentOwner:{observe:async()=>{deploymentChecks++;return{status:"SUCCESS",commit:"release",deploymentId:"deployment-converging",environment:"production",completedAt:"2026-10-18T03:00:00Z"};}},liveVerifier:{verify:async()=>++liveChecks<3?{status:"MISMATCH",mismatch:{publicArtifactPath:"public/ssd/index.html",httpStatus:200,expectedDigest:"e".repeat(64),observedDigest:"f".repeat(64)}}:{status:"MATCH"}},now:()=>new Date(convergenceClock).toISOString(),wait:async milliseconds=>{convergenceClock+=milliseconds;},observationIntervalMs:15_000,observationMaxElapsedMs:60_000}});
  const converged=await convergingRun.coordinator.run({mandateId:converging.mandate.mandateId});assert.equal(converged.status,"LIVE_ACCEPTED");assert.equal(liveChecks,3);assert.equal(deploymentChecks,1);assert.deepEqual(convergingRun.counts(),{pushes:1,preparations:1});const convergingEvents=converged.events;assert.equal(convergingEvents.filter(event=>event.type==="DEPLOYMENT_OBSERVED").length,1);assert.equal(convergingEvents.filter(event=>event.type==="LIVE_ARTIFACT_CONVERGENCE_PENDING").length,2);assert.equal(convergingEvents.at(-1).evidence.deploymentId,"deployment-converging");

  const december15AuthorizedAt="2026-12-15T22:51:04.008Z",december15=await createRepository("december-15",1,{validFrom:"2026-12-01T00:00:00Z",expiresAt:"2026-12-31T00:00:00Z",createdAt:"2026-12-01T00:00:00Z"}),december15Candidate={...candidate,candidateId:"december-15",freshUntil:"2026-12-17T02:41:07.000Z"},december15Artifact=Buffer.from("December 15 authoritative public artifact"),december15Digest=createHash("sha256").update(december15Artifact).digest("hex"),staleDecember15Artifact=Buffer.from("December 15 stale edge artifact");let december15Clock=Date.parse(december15AuthorizedAt),december15Checks=0;
  const december15Verifier=new PublicArtifactIntegrityVerifier({fetchImpl:async()=>({ok:true,status:200,arrayBuffer:async()=>++december15Checks===1?staleDecember15Artifact:december15Artifact})}),december15Run=createCoordinator({repository:december15.repository,candidateValue:december15Candidate,authorizationAt:december15AuthorizedAt,overrides:{gitOwner:{inspectBase:async()=>({clean:true,localCommit:"base",remoteCommit:"base"}),checkpoint:async()=>({commit:"release",parentCommit:"base",unrelatedPaths:[]}),fastForwardMain:async()=>({commit:"release"}),inspectPublishedCheckpoint:async()=>({localCommit:"release",remoteCommit:"release",parentCommit:"base",candidateId:december15Candidate.candidateId,releaseId:december15Candidate.releaseId,publicArtifacts:[{relativePath:"public/ssd/index.html",url:"https://example.test/ssd/",sha256:december15Digest}]})},deploymentOwner:{observe:async()=>({status:"SUCCESS",commit:"release",deploymentId:"41afbf81-c3e9-4cd3-a897-7a60719ebf3e",environment:"production",completedAt:"2026-12-15T22:51:05.581663Z"})},liveVerifier:december15Verifier,now:()=>new Date(december15Clock).toISOString(),wait:async milliseconds=>{december15Clock+=milliseconds;},observationIntervalMs:15_000,observationMaxElapsedMs:10*60_000}});
  const december15Result=await december15Run.coordinator.run({mandateId:december15.mandate.mandateId});assert.equal(december15Result.status,"LIVE_ACCEPTED");assert.equal(december15Checks,2);assert.equal(december15Result.events.at(-1).evidence.deploymentId,"41afbf81-c3e9-4cd3-a897-7a60719ebf3e");

  const timedOut = await createRepository("timed-out"), timedCandidate={...candidate,candidateId:"timed-out"};let timeoutClock=Date.parse(at),timeoutObservations=0;
  const timeoutRun=createCoordinator({repository:timedOut.repository,candidateValue:timedCandidate,overrides:{deploymentOwner:{observe:async()=>{timeoutObservations++;return{status:"PENDING"};}},now:()=>new Date(timeoutClock).toISOString(),wait:async milliseconds=>{timeoutClock+=milliseconds;},observationIntervalMs:15_000,observationMaxElapsedMs:30_000}});
  const timeoutResult=await timeoutRun.coordinator.run({mandateId:timedOut.mandate.mandateId});assert.equal(timeoutResult.status,"DEPLOYMENT_PENDING");assert.equal(timeoutResult.observationStatus,"OBSERVATION_TIMED_OUT");assert.equal(timeoutObservations,3);assert.equal(timeoutRun.counts().preparations,1);assert.equal(timeoutRun.counts().pushes,1);
  const timeoutHealth=projectUnattendedPublicationHealth({mandate:timedOut.mandate,operation:timeoutResult,asOf:new Date(timeoutClock).toISOString()});assert.equal(timeoutHealth.observationStatus,"OBSERVATION_TIMED_OUT");assert.equal(timeoutHealth.observationAttemptCount,3);assert.equal(timeoutHealth.nextAction,"OBSERVE_DEPLOYMENT");

  const daily = await createRepository("daily");
  await createCoordinator({ repository: daily.repository }).coordinator.run({ mandateId: daily.mandate.mandateId });
  await assert.rejects(() => createCoordinator({ repository: daily.repository, candidateValue: { ...candidate, candidateId: "candidate-2" } }).coordinator.run({ mandateId: daily.mandate.mandateId }), /DAILY_LIMIT/);

  const staleBase = await createRepository("stale-base");
  await assert.rejects(() => createCoordinator({ repository: staleBase.repository, overrides: { gitOwner: { inspectBase: async () => ({ clean: true, localCommit: "old", remoteCommit: "new" }) } } }).coordinator.run({ mandateId: staleBase.mandate.mandateId }), /PREDECESSOR_CONFLICT/);

  const interrupted = await createRepository("interrupted"), interruptedCandidate={...candidate,candidateId:"interrupted"}, interruptedPaths=[`config/artifacts/${"interrupted"}.json`,"config/publication-release.json"].sort(), interruptedChild=await interrupted.repository.authorizeChild({mandateId:interrupted.mandate.mandateId,candidate:interruptedCandidate,predecessorCommit:"base",at});
  await interrupted.repository.recordEvent({candidateId:interruptedCandidate.candidateId,type:"PREPARE_STARTED",status:"PREPARING",evidence:{originalCleanCheckout:{clean:true,localCommit:"base",remoteCommit:"base",verifiedAt:at},promotionPaths:interruptedPaths},at});
  const interruptedRun=createCoordinator({repository:interrupted.repository,candidateValue:interruptedCandidate,overrides:{gitOwner:{inspectBase:async()=>({clean:false,changedPaths:[interruptedPaths[0]],localCommit:"base",remoteCommit:"base"}),checkpoint:async()=>({commit:"release",parentCommit:"base",unrelatedPaths:[]}),fastForwardMain:async()=>({commit:"release"}),inspectPublishedCheckpoint:async()=>({localCommit:"release",remoteCommit:"release",parentCommit:"base",candidateId:interruptedCandidate.candidateId,releaseId:interruptedCandidate.releaseId,publicArtifacts:[{url:"https://example.test/",sha256:"e".repeat(64)}]})}}});
  const recovered=await interruptedRun.coordinator.run({mandateId:interrupted.mandate.mandateId});assert.equal(recovered.status,"LIVE_ACCEPTED");assert.equal(interruptedRun.counts().preparations,1);assert.equal((await interrupted.repository.getOperation(interruptedCandidate.candidateId)).attempts,1);assert.equal(interruptedChild.childAuthorizationId,(await interrupted.repository.getOperation(interruptedCandidate.candidateId)).childAuthorizationId);

  const unrelated = await createRepository("unrelated");
  const unrelatedRun = createCoordinator({ repository: unrelated.repository, overrides: { gitOwner: {
    inspectBase: async () => ({ clean: true, localCommit: "base", remoteCommit: "base" }),
    checkpoint: async () => ({ commit: "release", parentCommit: "base", unrelatedPaths: ["packages/mercury/index.js"] }),
  } } });
  await assert.rejects(() => unrelatedRun.coordinator.run({ mandateId: unrelated.mandate.mandateId }), /RELEASE_ONLY_CHECKPOINT_INVALID/);

  const deploymentFailure = await createRepository("deployment-failure");
  const failedRun = createCoordinator({ repository: deploymentFailure.repository, overrides: { deploymentOwner: { observe: async () => ({ status: "FAILED" }) } } });
  await assert.rejects(() => failedRun.coordinator.run({ mandateId: deploymentFailure.mandate.mandateId }), /DEPLOYMENT_OBSERVATION_INVALID/);
  await assert.rejects(() => failedRun.coordinator.run({ mandateId: deploymentFailure.mandate.mandateId }), /AUTOMATIC_RETRY_PROHIBITED/);

  const liveMismatch = await createRepository("live-mismatch");let mismatchClock=Date.parse(at),mismatchDeploymentChecks=0;
  const mismatchRun=createCoordinator({ repository: liveMismatch.repository, overrides: {deploymentOwner:{observe:async()=>{mismatchDeploymentChecks++;return{status:"SUCCESS",commit:"release",deploymentId:"deployment-mismatch",environment:"production",completedAt:"2026-10-18T03:00:00Z"};}},liveVerifier: { verify: async () => ({ status: "MISMATCH",mismatch:{publicArtifactPath:"public/ram/index.html",httpStatus:200,expectedDigest:"e".repeat(64),observedDigest:"f".repeat(64)} }) },now:()=>new Date(mismatchClock).toISOString(),wait:async milliseconds=>{mismatchClock+=milliseconds;},observationIntervalMs:15_000,observationMaxElapsedMs:30_000} });
  await assert.rejects(() => mismatchRun.coordinator.run({ mandateId: liveMismatch.mandate.mandateId }), /LIVE_ACCEPTANCE_INVALID/);const mismatchState=await liveMismatch.repository.getOperation(candidate.candidateId);assert.equal(mismatchState.status,"FAILED");assert.equal(mismatchDeploymentChecks,1);const mismatchFailure=mismatchState.events.at(-1);assert.equal(mismatchFailure.evidence.deploymentId,"deployment-mismatch");assert.equal(mismatchFailure.evidence.publicArtifactPath,"public/ram/index.html");assert.equal(mismatchFailure.evidence.httpStatus,200);assert.equal(mismatchFailure.evidence.expectedDigest,"e".repeat(64));assert.equal(mismatchFailure.evidence.observedDigest,"f".repeat(64));

  const observation=await createRepository("observation"),observedCandidate={...candidate,candidateId:"mer_ramreleasecand_1234567890abcdef12345678",artifactId:"mer_ramreleaseart_1234567890abcdef12345678",certificationId:"sent_ramreleasecert_1234567890abcdef12345678",releaseId:"pubrel_1234567890abcdef12345678",predecessorReleaseId:"pubrel_abcdefabcdefabcdefabcdef"},child=await observation.repository.authorizeChild({mandateId:observation.mandate.mandateId,candidate:observedCandidate,predecessorCommit:"base",at});
  await observation.repository.recordEvent({candidateId:observedCandidate.candidateId,type:"PREPARE_STARTED",status:"PREPARING",evidence:{},at});
  await observation.repository.recordEvent({candidateId:observedCandidate.candidateId,type:"CHECKPOINT_CREATED",status:"CHECKPOINTED",evidence:{commit:"release",releaseId:observedCandidate.releaseId},at});
  await observation.repository.recordEvent({candidateId:observedCandidate.candidateId,type:"MAIN_UPDATED",status:"DEPLOYMENT_PENDING",evidence:{commit:"release"},at});
  const releaseArtifactDigest="9".repeat(64),innerRepository=new FileLivePricePublicationAuthorizationRepository({statePath:path.join(root,"observation-inner.json")}),inner=createLivePricePublicationAuthorization({candidateId:observedCandidate.candidateId,artifactId:observedCandidate.artifactId,artifactDigest:releaseArtifactDigest,bindingDigest:observedCandidate.bindingDigest,certificationId:observedCandidate.certificationId,certificationDigest:observedCandidate.certificationDigest,targetEnvironment:"PRODUCTION",predecessorReleaseId:observedCandidate.predecessorReleaseId??"pubrel_abcdefabcdefabcdefabcdef",freshUntil:observedCandidate.freshUntil,authorizedPaths:["public/"],authorizedBy:"operator:observation",authorizedAt:at});
  await innerRepository.record(inner);await innerRepository.begin({authorizationId:inner.authorizationId,checkoutRoot:root,startedAt:at});await innerRepository.consume({authorizationId:inner.authorizationId,checkpointDigest:"d".repeat(64),consumedAt:at});
  let observations=0,deploymentObservationCalls=0,checkpointInput=null;const observationRun=createCoordinator({repository:observation.repository,candidateValue:observedCandidate,overrides:{authorizationRepository:innerRepository,gitOwner:{inspectPublishedCheckpoint:async input=>{checkpointInput=input;return{localCommit:"release",remoteCommit:"release",parentCommit:"base",candidateId:observedCandidate.candidateId,releaseId:observedCandidate.releaseId,publicArtifacts:[{url:"https://example.test/",sha256:"e".repeat(64)}]};}},deploymentOwner:{observe:async()=>{deploymentObservationCalls++;return{status:"SUCCESS",commit:"release",environment:"production",deploymentId:"deployment",completedAt:"2026-10-18T03:00:00Z"};}},liveVerifier:{verify:async()=>{observations++;if(observations===1)throw new Error("SIMULATED_PROCESS_INTERRUPTION");return{status:"MATCH"};}},now:()=>"2026-10-23T00:00:00Z"}});
  await assert.rejects(()=>observationRun.coordinator._observe({candidateId:observedCandidate.candidateId,mandateId:observation.mandate.mandateId}),/SIMULATED_PROCESS_INTERRUPTION/);const interruptedObservation=await observation.repository.getOperation(observedCandidate.candidateId);assert.equal(interruptedObservation.status,"DEPLOYMENT_PENDING");assert.equal(interruptedObservation.events.filter(event=>event.type==="DEPLOYMENT_OBSERVED").length,1);assert.equal(interruptedObservation.events.at(-1).evidence.deploymentId,"deployment");
  const observed=await observationRun.coordinator.observe({candidateId:observedCandidate.candidateId,mandateId:observation.mandate.mandateId});assert.equal(observed.status,"LIVE_ACCEPTED");assert.equal(observed.events.at(-1).evidence.observationOnly,true);assert.equal(observationRun.counts().preparations,0);assert.equal(observationRun.counts().pushes,0);assert.equal(observations,2);assert.equal(deploymentObservationCalls,1);
  const legacy=await createRepository("legacy-observation"),legacyCandidate={...candidate,candidateId:"legacy-observation",artifactId:"legacy-artifact",certificationId:"legacy-cert"},legacyChild=await legacy.repository.authorizeChild({mandateId:legacy.mandate.mandateId,candidate:legacyCandidate,predecessorCommit:"base",at});await legacy.repository.recordEvent({candidateId:legacyCandidate.candidateId,type:"PREPARE_STARTED",status:"PREPARING",evidence:{},at});await legacy.repository.recordEvent({candidateId:legacyCandidate.candidateId,type:"CHECKPOINT_CREATED",status:"CHECKPOINTED",evidence:{commit:"release"},at});await legacy.repository.recordEvent({candidateId:legacyCandidate.candidateId,type:"MAIN_UPDATED",status:"DEPLOYMENT_PENDING",evidence:{commit:"release"},at});const legacyRun=createCoordinator({repository:legacy.repository,candidateValue:legacyCandidate});await assert.rejects(()=>legacyRun.coordinator.observe({candidateId:legacyCandidate.candidateId,mandateId:legacy.mandate.mandateId}),/PUBLICATION_OBSERVATION_RELEASE_IDENTITY_MISSING/);assert.equal((await legacy.repository.getOperation(legacyCandidate.candidateId)).childAuthorizationId,legacyChild.childAuthorizationId);
  assert.notEqual(observedCandidate.artifactDigest,releaseArtifactDigest);assert.equal(checkpointInput.releaseArtifactDigest,releaseArtifactDigest);assert.equal(checkpointInput.artifactDigest,undefined);assert.equal((await observation.repository.getOperation(observedCandidate.candidateId)).childAuthorizationId,child.childAuthorizationId);
  assert.equal((await observationRun.coordinator.observe({candidateId:observedCandidate.candidateId,mandateId:observation.mandate.mandateId})).replay,true);assert.equal(observations,2);

  const exactInnerInput={authorizations:[inner],child,mandate:observation.mandate};assert.equal(selectObservationInnerAuthorization(exactInnerInput).authorizationId,inner.authorizationId);
  assert.throws(()=>selectObservationInnerAuthorization({...exactInnerInput,authorizations:[]}),/INNER_AUTHORITY_INVALID/);
  assert.throws(()=>selectObservationInnerAuthorization({...exactInnerInput,authorizations:[inner,{...inner,authorizationId:"pubauto_ffffffffffffffffffffffff",artifactDigest:"8".repeat(64)}]}),/INNER_AUTHORITY_INVALID/);
  for(const field of ["candidateId","artifactId","certificationId","certificationDigest","bindingDigest","predecessorReleaseId","freshUntil","authorizedAt","authorizedBy","targetEnvironment"])assert.throws(()=>selectObservationInnerAuthorization({...exactInnerInput,authorizations:[{...inner,[field]:`wrong-${field}`}] }),/INNER_AUTHORITY_INVALID/,field);
  const timelyDeployment={status:"SUCCESS",commit:"release",deploymentId:"deployment",environment:"production",completedAt:"2026-10-18T03:00:00Z"};assert.equal(validateObservationDeployment({deployment:timelyDeployment,commit:"release",freshUntil:observedCandidate.freshUntil}).status,"SUCCESS");
  for(const deployment of [{...timelyDeployment,commit:"wrong"},{...timelyDeployment,deploymentId:""},{...timelyDeployment,environment:"preview"},{...timelyDeployment,completedAt:null},{...timelyDeployment,status:"FAILED"}])assert.throws(()=>validateObservationDeployment({deployment,commit:"release",freshUntil:observedCandidate.freshUntil}),/OBSERVATION_INVALID/);
  assert.throws(()=>validateObservationDeployment({deployment:{...timelyDeployment,completedAt:observedCandidate.freshUntil},commit:"release",freshUntil:observedCandidate.freshUntil}),/AFTER_FRESHNESS/);

  const late=await createRepository("late-observation"),lateCandidate={...observedCandidate,candidateId:"mer_ramreleasecand_abcdefabcdefabcdefabcdef"},lateChild=await late.repository.authorizeChild({mandateId:late.mandate.mandateId,candidate:lateCandidate,predecessorCommit:"base",at});void lateChild;
  await late.repository.recordEvent({candidateId:lateCandidate.candidateId,type:"PREPARE_STARTED",status:"PREPARING",evidence:{},at});await late.repository.recordEvent({candidateId:lateCandidate.candidateId,type:"CHECKPOINT_CREATED",status:"CHECKPOINTED",evidence:{commit:"release",releaseId:lateCandidate.releaseId},at});await late.repository.recordEvent({candidateId:lateCandidate.candidateId,type:"MAIN_UPDATED",status:"DEPLOYMENT_PENDING",evidence:{commit:"release"},at});
  const lateInnerRepository=new FileLivePricePublicationAuthorizationRepository({statePath:path.join(root,"late-inner.json")}),lateInner=createLivePricePublicationAuthorization({candidateId:lateCandidate.candidateId,artifactId:lateCandidate.artifactId,artifactDigest:"8".repeat(64),bindingDigest:lateCandidate.bindingDigest,certificationId:lateCandidate.certificationId,certificationDigest:lateCandidate.certificationDigest,targetEnvironment:"PRODUCTION",predecessorReleaseId:lateCandidate.predecessorReleaseId,freshUntil:lateCandidate.freshUntil,authorizedPaths:["public/"],authorizedBy:"operator:late-observation",authorizedAt:at});await lateInnerRepository.record(lateInner);await lateInnerRepository.begin({authorizationId:lateInner.authorizationId,checkoutRoot:root,startedAt:at});await lateInnerRepository.consume({authorizationId:lateInner.authorizationId,checkpointDigest:"f".repeat(64),consumedAt:at});
  const lateRun=createCoordinator({repository:late.repository,candidateValue:lateCandidate,overrides:{authorizationRepository:lateInnerRepository,gitOwner:{inspectPublishedCheckpoint:async()=>({localCommit:"release",remoteCommit:"release",parentCommit:"base",candidateId:lateCandidate.candidateId,releaseId:lateCandidate.releaseId,publicArtifacts:[{}]})},deploymentOwner:{observe:async()=>({status:"SUCCESS",commit:"release",deploymentId:"deployment-late",environment:"production",completedAt:lateCandidate.freshUntil})},liveVerifier:{verify:async()=>({status:"MATCH"})},now:()=>"2026-10-23T00:00:00Z"}});await assert.rejects(()=>lateRun.coordinator.observe({candidateId:lateCandidate.candidateId,mandateId:late.mandate.mandateId}),/AFTER_FRESHNESS/);const lateState=await late.repository.getOperation(lateCandidate.candidateId);assert.equal(lateState.status,"DEPLOYMENT_PENDING");assert.equal(lateState.events.length,3);assert.equal(lateState.attempts,1);assert.equal(lateState.childAuthorizationId,lateChild.childAuthorizationId);assert.equal((await lateInnerRepository.getConsumption(lateInner.authorizationId)).checkpointDigest,"f".repeat(64));

  assert.equal(primary.mandate.automaticRetries, 0);
  assert.equal(primary.mandate.automaticRollback, false);
  assert.equal(primary.mandate.sourceCodeChanges, false);
  console.log("Unattended live-price publication tests passed: success, replay, authority, Git, deployment, observation-only reconciliation, and live-acceptance controls.");
} finally {
  await rm(root, { recursive: true, force: true });
}
