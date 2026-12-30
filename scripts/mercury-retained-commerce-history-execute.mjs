import crypto from "node:crypto";
import {createReadStream} from "node:fs";
import {readFile,writeFile} from "node:fs/promises";
import path from "node:path";
import {createProductionRetainedCommerceHistoryPreparationService,FileHistoricalObservationRepository,RETAINED_COMMERCE_HISTORY_EXECUTE_CONFIRMATION,RetainedCommerceHistoryExecutionService,retainedCommerceDigest} from "../packages/mercury/historical-admission/index.js";
import {defaultSourceRightsRegistry} from "../packages/mercury/rights/SourceRightsRegistry.js";

const args=new Map(process.argv.slice(2).map(value=>{const i=value.indexOf("=");return i<0?[value,true]:[value.slice(0,i),value.slice(i+1)];}));
// The original three-event approval below stays pinned. Reviewed FULLs use
// the same production resolver, execution owner and History file as the routine.
async function reviewedFulls(){
  const operator=process.env.FORGE_OPERATOR_ID?.trim();
  if(!operator || operator!==args.get("--executed-by"))throw new Error("RETAINED_FULL_OPERATOR_REQUIRED");
  if(typeof args.get("--operational-root")!=="string" || !args.get("--operational-root").trim())
    throw new Error("RETAINED_FULL_ROOT_REQUIRED");
  const root=path.resolve(args.get("--operational-root"));
  const service=createProductionRetainedCommerceHistoryPreparationService({root,runtimeRoot:process.cwd()});
  const common=["--executed-by","--operational-root"];
  const review=args.has("--review-fulls");
  const allowed=new Set([...common,...(review?["--review-fulls"]:["--plan-id","--preparation-id","--confirm"])]);
  if(args.size!==allowed.size || args.size!==process.argv.length-2 ||
     [...args].some(([key,value])=>!allowed.has(key)||typeof value!=="string"||!value.trim()))
    throw new Error("RETAINED_FULL_ARGUMENTS_INVALID");
  if(review){
    const artifacts=JSON.parse((await readFile(args.get("--review-fulls"),"utf8")).replace(/^\uFEFF/,""));
    const {plan,preparation,confirmation}=await service.prepareReviewedFulls({artifacts,operatorId:operator});
    return {status:"PREPARED",operator,planId:plan.planId,preparationId:preparation.preparationId,confirmation,
      predecessor:plan.sourceHistory,rights:plan.rightsProfileDigest,impact:plan.projectedImpact,
      artifacts:plan.fullReview.sources.map(({observedAt,artifactDigest,candidateDigests,blocked})=>
        ({observedAt,artifactDigest,count:candidateDigests.length,excluded:blocked.atlasProductId})),
      reviewDirectory:service.outputRoot,historyMutation:false};
  }
  const planId=args.get("--plan-id"),preparationId=args.get("--preparation-id");
  if(!/^mer_rethistplan_[a-f0-9]{24}$/.test(planId)||!/^mer_rethistprep_[a-f0-9]{24}$/.test(preparationId))
    throw new Error("RETAINED_FULL_PAIR_REQUIRED");
  const {planValue:plan,preparationValue:preparation,candidates}=await service.resolve({planId,preparationId});
  if(!plan.fullReview)throw new Error("RETAINED_FULL_REVIEW_REQUIRED");
  const rights=service.rightsRegistry.require("RAKUTEN_NEWEGG_PRODUCT_CATALOG");
  const historyStateReader=async()=>{
    const raw=await readFile(service.historyPath),state=JSON.parse(raw);
    return {hash:crypto.createHash("sha256").update(raw).digest("hex"),sequence:state.sequence,count:Object.keys(state.records).length};
  };
  const owner=new RetainedCommerceHistoryExecutionService({preparationService:service,historyStateReader,
    historicalRepository:new FileHistoricalObservationRepository({statePath:service.historyPath})});
  const receiptFile=path.join(service.outputRoot,planId+".receipt.json");
  try{
    const existing=JSON.parse(await readFile(receiptFile,"utf8"));
    if(existing.planBinding!==plan.bindingDigest || existing.preparationBinding!==preparation.bindingDigest ||
       existing.executedBy!==operator || existing.status!=="EXECUTED" ||
       existing.historyHash!==(await historyStateReader()).hash)throw new Error("RETAINED_FULL_RECEIPT_CONFLICT");
  }catch(error){if(error.code!=="ENOENT")throw error;}
  const receipt=await owner.execute({plan,preparation,candidates,confirmation:args.get("--confirm"),
    executedBy:operator,currentRightsProfileDigest:retainedCommerceDigest(rights)});
  // A lost response can be recovered from the committed History and the same
  // pair. Never replace original evidence with a zero-admission replay.
  const evidence={...receipt,status:"EXECUTED",admitted:receipt.observationIds.length};
  const text=JSON.stringify(evidence,null,2)+"\n";
  try{
    await writeFile(receiptFile,text,{flag:"wx"});
  } catch(error){
    if(error.code!=="EEXIST")throw error;
    if(await readFile(receiptFile,"utf8")!==text)throw new Error("RETAINED_FULL_RECEIPT_CONFLICT");
  }
  return {...receipt,receiptFile};
}

if(args.has("--review-fulls") || args.has("--operational-root")){
  console.log(JSON.stringify(await reviewedFulls(),null,2));
} else {
const allowed=new Set(["--plan-id","--plan-binding","--preparation-id","--preparation-binding","--confirm","--executed-by"]);for(const key of args.keys())if(!allowed.has(key))throw new Error(`UNKNOWN_ARGUMENT:${key}`);
const exact={planId:"mer_rethistplan_fef29f43af588df20dfbd538",planBinding:"fef29f43af588df20dfbd538d6ab7c64a9eba610e46b76f42c2125b29a945db8",preparationId:"mer_rethistprep_1c685ecdfb4843bc5d699b32",preparationBinding:"1c685ecdfb4843bc5d699b3231aefc1b6014512afb42b676bd0365c561321aff"};
for(const [key,flag]of [["planId","--plan-id"],["planBinding","--plan-binding"],["preparationId","--preparation-id"],["preparationBinding","--preparation-binding"]])if(args.get(flag)!==exact[key])throw new Error(`AUTHORIZED_${key.toUpperCase()}_MISMATCH`);
const root=process.cwd(),artifactRoot=path.resolve(".forge-review/mercury/retained-commerce-history"),historyPath=path.resolve(".forge-review/mercury/historical-observations.json"),readJson=async file=>JSON.parse(await readFile(file,"utf8"));
const plan=await readJson(path.join(artifactRoot,`${exact.planId}.json`)),preparation=await readJson(path.join(artifactRoot,`${exact.preparationId}.json`));if(plan.bindingDigest!==exact.planBinding||preparation.bindingDigest!==exact.preparationBinding||plan.candidates.length!==326)throw new Error("AUTHORIZED_RETAINED_COMMERCE_ARTIFACT_MISMATCH");
const expectedEvents=new Map([
 ["7c42babf0fbe76ae51ec4d649d6a9180445125ed6e2ece304dfdc646e8bcbbe3",{eventType:"FULL",observedAt:"2026-10-01T12:25:49.000Z",file:path.resolve(".forge-review/rakuten-sftp/staging/44583_4746097_mp.txt.gz")}],
 ["c7ce6b5c4f3425ee1e157b2538ab0cbc2a4443e28e70f38bce33126c766fbd84",{eventType:"DELTA",observedAt:"2026-10-02T10:51:03.000Z",file:path.resolve(".forge-review/rakuten-sftp/staging/44583_4746097_mp_delta.txt.gz")}],
 ["8a3c057923fdeff4e46992f30810d2769b4fad4314daf04b575215161a10db39",{eventType:"FULL",observedAt:"2026-10-02T10:54:14.000Z",file:path.resolve(".forge-review/rakuten-sftp/staging/acquisitions/5b49f58e-cc9d-454f-9d81-1f4e12645a2e/44583_4746097_mp.txt.gz")}]
]);
const hashFile=async file=>{const hash=crypto.createHash("sha256");for await(const chunk of createReadStream(file))hash.update(chunk);return hash.digest("hex");};for(const [digest,event]of expectedEvents)if(await hashFile(event.file)!==digest)throw new Error("RETAINED_COMMERCE_PROVIDER_ARTIFACT_DIGEST_CHANGED");
const eventKeys=new Set(plan.candidates.map(candidate=>{const expected=expectedEvents.get(candidate.artifactDigest);if(!expected||candidate.eventType!==expected.eventType||candidate.validatedObservedAt!==expected.observedAt)throw new Error("RETAINED_COMMERCE_PROVIDER_EVENT_CHANGED");return`${candidate.artifactDigest}|${candidate.validatedObservedAt}`;}));if(eventKeys.size!==3||plan.candidates.filter(x=>x.eventType==="FULL").length!==320||plan.candidates.filter(x=>x.eventType==="DELTA").length!==6)throw new Error("RETAINED_COMMERCE_PROVIDER_EVENT_COUNTS_CHANGED");
const rights=defaultSourceRightsRegistry.require("RAKUTEN_NEWEGG_PRODUCT_CATALOG"),rightsDigest=retainedCommerceDigest(rights),rightsEvidence=rights.provenance?.evidenceSummary??[];for(const capability of [rights.retention.historical,rights.derivation.historicalAnalytics])if(capability!=="ALLOWED")throw new Error("RETAINED_COMMERCE_HISTORY_RIGHTS_NOT_ALLOWED");if(!rightsEvidence.includes("SUCCESSIVE_PRICE_OBSERVATION_HISTORY_LOW_AND_TREND_RETENTION_ALLOWED")||!rightsEvidence.includes("AGGREGATED_AND_DERIVED_ANALYTICS_RETENTION_AND_PUBLIC_DISPLAY_ALLOWED")||rightsDigest!==plan.rightsProfileDigest)throw new Error("RETAINED_COMMERCE_RIGHTS_STALE");
const stateReader=async()=>{const bytes=await readFile(historyPath),state=JSON.parse(bytes);return{hash:crypto.createHash("sha256").update(bytes).digest("hex"),sequence:state.sequence,count:Object.keys(state.records).length};},repository=new FileHistoricalObservationRepository({statePath:historyPath}),service=new RetainedCommerceHistoryExecutionService({historicalRepository:repository,historyStateReader:stateReader});
const result=await service.execute({plan,preparation,confirmation:args.get("--confirm"),executedBy:args.get("--executed-by"),currentRightsProfileDigest:rightsDigest,candidates:plan.candidates});
console.log(JSON.stringify({operation:"NEWEGG_RETAINED_OBSERVATION_HISTORY_ADMISSION_EXECUTE_P1",...result,planId:plan.planId,preparationId:preparation.preparationId,providerEvents:eventKeys.size,fullDerived:320,deltaDerived:6,deleteRecordsAdmitted:0,currentMutation:false,providerCalls:0,paidTasks:0,actualSpendUsd:0,requiredConfirmation:RETAINED_COMMERCE_HISTORY_EXECUTE_CONFIRMATION},null,2));
}
