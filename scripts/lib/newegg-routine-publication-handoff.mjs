import path from "node:path";
import {createHash} from "node:crypto";
import {CertifiedRoutinePublicationCandidateOwner,ProductionUnattendedPublicationCommand,RecurringPublicationMandateOperatorService} from "../../packages/sentinel/publication/ProductionUnattendedPublicationBindings.js";
import {createProductionUnattendedPublicationCoordinator} from "../../packages/sentinel/publication/ProductionUnattendedPublicationFactory.js";
import {FileRecurringPublicationAuthorityRepository} from "../../packages/sentinel/publication/UnattendedLivePricePublication.js";
import {projectPublicationMandateEligibility} from "../../packages/sentinel/publication/PublicationReliabilityP2.js";
import {resolveProductionPublicationCommand} from "./production-publication-command.mjs";

const freeze=value=>Object.freeze(structuredClone(value));

export function selectEligiblePublicationMandate({authority,candidate,at=new Date().toISOString()}={}){
 if(!candidate||candidate.sentinelStatus!=="CERTIFIED"||candidate.sourceRightsEligible!==true)throw Object.assign(new Error("PUBLICATION_CANDIDATE_INVALID"),{operatorOutcome:"RELEASE_READY_NOT_PUBLISHED"});
 if(Date.parse(at)>=Date.parse(candidate.freshUntil??""))throw Object.assign(new Error("PUBLICATION_CANDIDATE_EXPIRED"),{operatorOutcome:"RELEASE_READY_NOT_PUBLISHED"});
 const eligible=(authority?.mandates??[]).filter(value=>value?.environment==="PRODUCTION"&&projectPublicationMandateEligibility({state:authority,mandate:value,asOf:at}).eligible);
 if(eligible.length!==1)throw Object.assign(new Error(eligible.length?"PUBLICATION_MANDATE_AMBIGUOUS":"PUBLICATION_MANDATE_NOT_ELIGIBLE"),{operatorOutcome:"RELEASE_READY_NOT_PUBLISHED"});
 return freeze(eligible[0]);
}

export function classifyIntegratedPublicationOutcome({routineResult,publication}={}){
 if(routineResult?.outcome==="SUCCESS_NO_CHANGE"||publication?.status==="NO_MEANINGFUL_CHANGE"||publication?.status==="SUCCESS_NO_CHANGE")return"SUCCESS_NO_CHANGE";
 if(["LIVE_ACCEPTED","ALREADY_DEPLOYED_CANDIDATE"].includes(publication?.status))return"LIVE_ACCEPTED";
 if(routineResult?.outcome==="SUCCESS_RELEASE_READY"&&!publication)return"RELEASE_READY_NOT_PUBLISHED";
 return"ACQUISITION_FAILED";
}

const rootFingerprint=(kind,value)=>createHash("sha256").update(JSON.stringify({kind,value:path.resolve(value)})).digest("hex");

export function createNeweggRoutinePublicationExecution({runtimeRoot,operationalRoot,env=process.env,now=()=>new Date().toISOString(),authorityRepository=null,candidateOwner=null,coordinatorFactory=createProductionUnattendedPublicationCoordinator}={}){
 const root=path.resolve(operationalRoot),runtime=path.resolve(runtimeRoot),stateRoot=path.join(root,".forge-review/mercury/newegg-routine"),configuration=resolveProductionPublicationCommand({runtimeRoot:runtime,operationalRoot:root,publicationCheckoutRoot:env.HARDWARE_RADAR_PUBLICATION_CHECKOUT_ROOT,env}),repository=authorityRepository??new FileRecurringPublicationAuthorityRepository({statePath:configuration.mandateStatePath}),owner=candidateOwner??new CertifiedRoutinePublicationCandidateOwner({routineHealthPath:path.join(stateRoot,"routine-health.json"),artifactRoot:path.join(root,".forge-review/publication/ram-intelligence"),releaseManifestPath:path.join(configuration.publicationCheckoutRoot,"config/publication-release.json")}),mandateService=new RecurringPublicationMandateOperatorService({repository}),candidateBindingContext={runtimeFingerprint:rootFingerprint("runtime",runtime),operationalRootFingerprint:rootFingerprint("operational-root",root),publicationCheckoutRootFingerprint:rootFingerprint("publication-checkout-root",configuration.publicationCheckoutRoot)};
 return Object.freeze({execute:async({routineResult,publicationMandateId,publicationMandateStateFingerprint}={})=>{
  if(routineResult?.outcome==="SUCCESS_NO_CHANGE")return{status:"SUCCESS_NO_CHANGE",publicationInvoked:false};
  if(routineResult?.outcome!=="SUCCESS_RELEASE_READY")throw Object.assign(new Error("PUBLICATION_ROUTINE_NOT_RELEASE_READY"),{operatorOutcome:"ACQUISITION_FAILED"});
  const candidate=await owner.discover(),runId=routineResult.runId;if(!candidate||candidate.trigger?.runId!==runId)throw Object.assign(new Error("PUBLICATION_CANDIDATE_ROUTINE_BINDING_INVALID"),{operatorOutcome:"RELEASE_READY_NOT_PUBLISHED"});
  if(!publicationMandateId&&authorityRepository)publicationMandateId=selectEligiblePublicationMandate({authority:await repository.inspect(),candidate,at:now()}).mandateId;
  if(!publicationMandateStateFingerprint&&authorityRepository)publicationMandateStateFingerprint=configuration.mandateStateFingerprint;
  if(!publicationMandateId||publicationMandateStateFingerprint!==configuration.mandateStateFingerprint)throw Object.assign(new Error("PUBLICATION_AUTHORITY_BINDING_INVALID"),{operatorOutcome:"RELEASE_READY_NOT_PUBLISHED"});
  const accepted=await repository.getLatestAcceptedPublication(),boundCandidate=accepted?freeze({...candidate,predecessorReleaseId:accepted.releaseId}):candidate,boundOwner={artifactRoot:owner.artifactRoot,discover:async()=>boundCandidate,discoverRecovery:input=>owner.discoverRecovery(input)},factory=options=>coordinatorFactory({runtimeRoot:runtime,evidenceRoot:root,workspaceRoot:configuration.publicationCheckoutRoot,publicOutputRoot:path.join(configuration.publicationCheckoutRoot,"public"),repository,candidateOwner:boundOwner,...options}),publicationCommand=new ProductionUnattendedPublicationCommand({repository,mandateService,candidateOwner:boundOwner,coordinatorFactory:factory,candidateBindingContext,now});
  try{const result=await publicationCommand.run({mandateId:publicationMandateId,candidateId:candidate.candidateId});return{...result,mandateId:publicationMandateId,publicationInvoked:true};}
  catch(error){error.operatorOutcome="PUBLICATION_FAILED";error.diagnostic={...(error.diagnostic??{}),owner:"ProductionUnattendedPublicationCommand",mandateId:publicationMandateId,mandateStateFingerprint:configuration.mandateStateFingerprint};throw error;}
 }});
}
