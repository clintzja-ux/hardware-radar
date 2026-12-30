import {createHistoricalObservation} from "./HistoricalObservation.js";
import {prepareRetainedCommerceHistory,assertRetainedCommercePreparationCurrent,retainedCommerceDigest} from "./RetainedCommerceHistoryPreparation.js";

export const RETAINED_COMMERCE_HISTORY_EXECUTE_CONFIRMATION="EXECUTE-NEWEGG-RETAINED-HISTORY-326";
export const retainedCommerceHistoryExecutionConfirmation=(plan,preparation)=>`EXECUTE-RETAINED-COMMERCE-HISTORY:${plan?.planId}:${preparation?.preparationId}`;
const required=(value,code)=>{if(typeof value!=="string"||!value.trim())throw new TypeError(code);return value.trim();};
const acquisition=candidate=>({type:"RETAINED_COMMERCE_FEED",providerId:candidate.providerId,sourceId:candidate.sourceId,feedFamily:candidate.feedFamily,artifactDigest:candidate.artifactDigest,eventType:candidate.eventType,validatedObservedAt:candidate.validatedObservedAt,sourceProductId:candidate.sourceProductId,sourceListingId:candidate.sourceListingId,atlasProductId:candidate.atlasProductId,retailerId:candidate.retailerId,selectedPriceSemantic:candidate.selectedPriceSemantic,conditionProvenance:candidate.conditionProvenance,sourceRightsProfileId:candidate.sourceRightsProfileId,sourceRightsProfileDigest:candidate.sourceRightsProfileDigest});
function toObservation(candidate,{admittedAt,admittedBy}){const idempotencyKey=`RETAINED_COMMERCE_HISTORY:${candidate.candidateDigest}`;return createHistoricalObservation({factLevel:true,observationId:candidate.historicalObservationId,atlasProductId:candidate.atlasProductId,retailerId:candidate.retailerId,marketplace:candidate.marketplace,observationTime:candidate.validatedObservedAt,admittedAt,market:{sellerName:candidate.sellerName,sourceUrl:candidate.sourceUrl,basePrice:candidate.basePrice,totalPrice:null,shipping:candidate.shipping,tax:candidate.tax,currency:candidate.currency,condition:candidate.condition,availability:candidate.availability},observedMerchant:{sellerName:candidate.sellerName,suppliedDomain:candidate.marketplace,resolutionState:"REGISTERED",canonicalRetailerId:candidate.retailerId,canonicalMerchantName:"Newegg",canonicalDomain:candidate.marketplace,decisionId:null},comparability:candidate.comparability,provenance:{retainedEvidenceId:candidate.retainedEvidenceId,provider:candidate.providerId,source:candidate.sourceId,rawPayloadReference:candidate.rawPayloadReference,acquisition:acquisition(candidate),rights:{sourceId:candidate.sourceRightsProfileId,profileHash:candidate.sourceRightsProfileDigest},identityReview:{productDecisionId:null,productRemediationId:null,merchantDecisionId:null,merchantRemediationId:null}},admittedBy,idempotencyKey});}

export class RetainedCommerceHistoryExecutionService{
  constructor({preparationService,historicalRepository,historyStateReader,now=()=>new Date().toISOString()}={}){if(!historicalRepository?.acceptBatch||!historicalRepository?.getAll||typeof historyStateReader!=="function")throw new TypeError("RETAINED_COMMERCE_HISTORY_EXECUTION_DEPENDENCY_REQUIRED");Object.assign(this,{preparationService,historicalRepository,historyStateReader,now});}
  async execute({plan,preparation,confirmation,executedBy,currentRightsProfileDigest,candidates}={}) {
    if(plan?.fullReview){
      // Hold immutable inputs across asynchronous feed scans.
      ({plan,preparation,candidates}=structuredClone({plan,preparation,candidates}));
    }
    const operator=required(executedBy,"RETAINED_COMMERCE_HISTORY_EXECUTED_BY_REQUIRED");
    const review=plan?.fullReview;
    const scoped=retainedCommerceHistoryExecutionConfirmation(plan,preparation);
    const legacy=confirmation===RETAINED_COMMERCE_HISTORY_EXECUTE_CONFIRMATION;
    if (confirmation!==scoped && (!legacy || review))
      throw new Error("RETAINED_COMMERCE_HISTORY_EXECUTION_CONFIRMATION_INVALID");

    const expectedPreparation=prepareRetainedCommerceHistory({plan});
    if(plan.planId!=="mer_rethistplan_"+plan.bindingDigest.slice(0,24) ||
       retainedCommerceDigest(preparation)!==retainedCommerceDigest(expectedPreparation) ||
       !plan.candidates.length || plan.projectedImpact.newRecords!==plan.candidates.length ||
       currentRightsProfileDigest?.toLowerCase()!==plan.rightsProfileDigest)
      throw new Error("RETAINED_COMMERCE_HISTORY_AUTHORIZED_COHORT_MISMATCH");

    const multiple=new Set(plan.candidates.map(x=>x.artifactDigest)).size>1;
    if(!review && multiple && !(legacy && plan.planId==="mer_rethistplan_fef29f43af588df20dfbd538" &&
        plan.bindingDigest==="fef29f43af588df20dfbd538d6ab7c64a9eba610e46b76f42c2125b29a945db8" && plan.candidates.length===326))
      throw new Error("RETAINED_FULL_REVIEW_REQUIRED");
    if(!Array.isArray(candidates) || retainedCommerceDigest(candidates.map(x=>x.candidateDigest).sort())!==
       retainedCommerceDigest(plan.candidates.map(x=>x.candidateDigest).sort()))
      throw new Error("RETAINED_COMMERCE_HISTORY_CANDIDATE_CHANGED");

    const state=await this.historyStateReader();
    const existing=await this.historicalRepository.getAll();
    const records=new Map(existing.map(x=>[x.observationId,x]));
    const present=plan.candidates.filter(x=>records.has(x.historicalObservationId));
    if(present.length && present.length!==plan.candidates.length)
      throw new Error("RETAINED_COMMERCE_HISTORY_PARTIAL_EXECUTION_CONFLICT");

    if(review){
      if(!review.sources?.length || operator!==review.operatorId || operator!==executedBy || !this.preparationService ||
         retainedCommerceDigest(plan.candidates)!==retainedCommerceDigest(preparation.candidates) ||
         retainedCommerceDigest(candidates)!==retainedCommerceDigest(plan.candidates))
        throw new Error("RETAINED_FULL_AUTHORIZATION_MISMATCH");
      if(present.length){
        // Recovery of evidence only: verify every committed fact and replay mapping.
        const at=records.get(present[0].historicalObservationId).admittedAt;
        await this.historicalRepository.verifyAdmittedBatch(plan.sourceHistory, present);
        for(const x of present){
          const stored=records.get(x.historicalObservationId);
          const expected=toObservation(x,{admittedAt:at,admittedBy:operator});
          if(retainedCommerceDigest(expected)!==retainedCommerceDigest(stored))
            throw new Error("RETAINED_FULL_REPLAY_CONFLICT");
        }
        return receipt(plan,preparation,operator,state,at,"ALREADY_EXECUTED");
      }
      // Re-run the very same qualification against the reviewed listing set. Nothing
      // has been admitted if parsing stops, rights change or a later FULL fails.
      const verified=await this.preparationService.prepareReviewedFulls({
        artifacts:review.sources,operatorId:operator,persist:false
      });
      if(retainedCommerceDigest(verified.plan)!==retainedCommerceDigest(plan) ||
         retainedCommerceDigest(verified.preparation)!==retainedCommerceDigest(preparation))
        throw new Error("RETAINED_FULL_REVIEW_CHANGED");
    } else if(present.length){
      return Object.freeze({status:"ALREADY_EXECUTED",admitted:0,finalCount:existing.length,
        finalSequence:state.sequence,observationIds:Object.freeze(plan.candidates.map(x=>x.historicalObservationId))});
    }

    assertRetainedCommercePreparationCurrent({plan,preparation,currentHistoryHash:state.hash,
      currentHistorySequence:state.sequence,currentRightsProfileDigest,candidates});
    const admittedAt=this.now(),entries=plan.candidates.map(candidate=>{
      const record=toObservation(candidate,{admittedAt,admittedBy:operator});
      return {record,idempotencyKey:record.metadata.idempotencyKey};
    });
    const commit=async()=>{
      const fresh=await this.historyStateReader();
      if(fresh.hash!==state.hash || fresh.sequence!==state.sequence || fresh.count!==state.count)
        throw new Error("RETAINED_COMMERCE_HISTORY_STALE");
      const result=await this.historicalRepository.acceptBatch(entries,review ? {expectedHash:state.hash} : undefined);
      const next=await this.historyStateReader();
      if(result.status!=="EXECUTED" || result.admitted!==entries.length ||
         next.sequence!==state.sequence+entries.length || next.count!==state.count+entries.length)
        throw new Error("RETAINED_COMMERCE_HISTORY_EXECUTION_POSTCONDITION_FAILED");
      if(review)return receipt(plan,preparation,operator,next,admittedAt,result.status);
      return Object.freeze({status:"EXECUTED",admitted:result.admitted,finalCount:next.count,
        finalSequence:next.sequence,observationIds:result.observationIds});
    };
    return review ? this.preparationService.withHistoryAdmission(plan,commit) : commit();
  }
}

function receipt(plan,preparation,executedBy,state,admittedAt,status){
  const artifacts=plan.fullReview.sources.map(({artifactDigest,observedAt,blocked})=>{
    const observationIds=plan.candidates.filter(x=>x.artifactDigest===artifactDigest).map(x=>x.historicalObservationId);
    return {artifactDigest,observedAt,records:observationIds.length,observationIds,excluded:blocked.atlasProductId};
  });
  return Object.freeze({status,executedBy,admittedAt,planId:plan.planId,preparationId:preparation.preparationId,
    planBinding:plan.bindingDigest,preparationBinding:preparation.bindingDigest,sourceHistory:plan.sourceHistory,
    rightsProfileDigest:plan.rightsProfileDigest,admitted:status==="EXECUTED"?plan.candidates.length:0,
    finalCount:state.count,finalSequence:state.sequence,historyHash:state.hash,artifacts,
    observationIds:plan.candidates.map(x=>x.historicalObservationId)});
}
