import path from "node:path";
import {execFile} from "node:child_process";
import {promisify} from "node:util";
import {CertifiedRoutinePublicationCandidateOwner} from "../../packages/sentinel/publication/ProductionUnattendedPublicationBindings.js";
import {FileRecurringPublicationAuthorityRepository} from "../../packages/sentinel/publication/UnattendedLivePricePublication.js";
import {projectPublicationMandateEligibility} from "../../packages/sentinel/publication/PublicationReliabilityP2.js";
import {createProductionPublicationRunner,resolveProductionPublicationCommand} from "./production-publication-command.mjs";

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

export function createNeweggRoutinePublicationExecution({runtimeRoot,operationalRoot,env=process.env,runFile=promisify(execFile),now=()=>new Date().toISOString(),authorityRepository=null,candidateOwner=null}={}){
 const root=path.resolve(operationalRoot),runtime=path.resolve(runtimeRoot),stateRoot=path.join(root,".forge-review/mercury/newegg-routine"),command=resolveProductionPublicationCommand({runtimeRoot:runtime,operationalRoot:root,publicationCheckoutRoot:env.HARDWARE_RADAR_PUBLICATION_CHECKOUT_ROOT,env}),repository=authorityRepository??new FileRecurringPublicationAuthorityRepository({statePath:command.mandateStatePath}),owner=candidateOwner??new CertifiedRoutinePublicationCandidateOwner({routineHealthPath:path.join(stateRoot,"routine-health.json"),artifactRoot:path.join(root,".forge-review/publication/ram-intelligence"),releaseManifestPath:path.join(command.publicationCheckoutRoot,"config/publication-release.json")}),run=createProductionPublicationRunner({execFile:runFile,nodeExecutable:command.nodeExecutable,runtimeRoot:command.runtimeRoot,operationalRoot:command.operationalRoot,publicationCheckoutRoot:command.publicationCheckoutRoot,env});
 return Object.freeze({execute:async({routineResult,publicationMandateId,publicationMandateStateFingerprint}={})=>{
  if(routineResult?.outcome==="SUCCESS_NO_CHANGE")return{status:"SUCCESS_NO_CHANGE",publicationInvoked:false};
  if(routineResult?.outcome!=="SUCCESS_RELEASE_READY")throw Object.assign(new Error("PUBLICATION_ROUTINE_NOT_RELEASE_READY"),{operatorOutcome:"ACQUISITION_FAILED"});
  const candidate=await owner.discover(),runId=routineResult.runId;if(!candidate||candidate.trigger?.runId!==runId)throw Object.assign(new Error("PUBLICATION_CANDIDATE_ROUTINE_BINDING_INVALID"),{operatorOutcome:"RELEASE_READY_NOT_PUBLISHED"});
  if(!publicationMandateId&&authorityRepository)publicationMandateId=selectEligiblePublicationMandate({authority:await repository.inspect(),candidate,at:now()}).mandateId;
  if(!publicationMandateStateFingerprint&&authorityRepository)publicationMandateStateFingerprint=command.mandateStateFingerprint;
  if(!publicationMandateId||publicationMandateStateFingerprint!==command.mandateStateFingerprint)throw Object.assign(new Error("PUBLICATION_AUTHORITY_BINDING_INVALID"),{operatorOutcome:"RELEASE_READY_NOT_PUBLISHED"});
  try{const result=await run({mandateId:publicationMandateId,candidateId:candidate.candidateId,root:command.publicationCheckoutRoot,mandateStateFingerprint:publicationMandateStateFingerprint});return{...result,mandateId:publicationMandateId,publicationInvoked:true};}
  catch(error){error.operatorOutcome="PUBLICATION_FAILED";throw error;}
 }});
}
