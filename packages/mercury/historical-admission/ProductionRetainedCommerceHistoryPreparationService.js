import {FileNeweggRoutineRecurringAuthorityRepository} from "../operations/NeweggRoutineRecurringAuthority.js";
import {FileSingleWriterRunLock,SINGLE_WRITER_LOCK_STATUSES} from "../runtime/FileSingleWriterRunLock.js";
import {productionNeweggRoutinePaths} from "../operations/ProductionNeweggRoutineOperatorCommand.js";
import {FileNeweggRoutineRunRepository} from "../operations/ProductionNeweggRoutineFactory.js";
import crypto from "node:crypto";
import {createReadStream} from "node:fs";
import {mkdir,readFile,stat,writeFile} from "node:fs/promises";
import path from "node:path";
import {ProductRepository,RetailerRepository,normalizeAuthorizedProductTypes} from "../../atlas/index.js";
import {assessRakutenNeweggCondition,assessRakutenNeweggDestination,assessRakutenNeweggPrice,extractRakutenMerchantUrl,parseRakutenProductCatalogGzip} from "../current-display/index.js";
import {loadRetailerDestinationSource} from "../destinations/RetailerDestinationSource.js";
import {defaultSourceRightsRegistry} from "../rights/SourceRightsRegistry.js";
import {createRetainedCommerceCandidate,createRetainedCommerceHistoryPlan,prepareRetainedCommerceHistory,retainedCommerceDigest} from "./RetainedCommerceHistoryPreparation.js";
import {retainedCommerceHistoryExecutionConfirmation} from "./RetainedCommerceHistoryExecutionService.js";

const freeze=value=>Object.freeze(structuredClone(value));
const hashBytes=bytes=>crypto.createHash("sha256").update(bytes).digest("hex");
const hashFile=async file=>{const hash=crypto.createHash("sha256");for await(const chunk of createReadStream(file))hash.update(chunk);return hash.digest("hex");};
const readExisting=async file=>{try{return await readFile(file,"utf8");}catch(error){if(error?.code==="ENOENT")return null;throw error;}};
const activeProduct=product=>product?.governance?.lifecycleStatus==="ACTIVE"&&product?.governance?.publicationStatus==="READY";

export class ProductionRetainedCommerceHistoryPreparationService{
  constructor(input={}){
    for(const name of ["productRepository","retailerRepository","destinationSourceLoader","destinationSourcePath","historyPath","outputRoot","rightsRegistry"])if(!input[name])throw new TypeError("RETAINED_COMMERCE_HISTORY_PREPARATION_COMPOSITION_INVALID");
    Object.assign(this,input);this.root=path.resolve(input.root??process.cwd());this.historyPath=path.resolve(input.historyPath);this.outputRoot=path.resolve(input.outputRoot);
  }
  async persist(plan,preparation){
    await mkdir(this.outputRoot,{recursive:true});
    const planFile=path.join(this.outputRoot,`${plan.planId}.json`),preparationFile=path.join(this.outputRoot,`${preparation.preparationId}.json`),planText=`${JSON.stringify(plan,null,2)}\n`,preparationText=`${JSON.stringify(preparation,null,2)}\n`;
    const [priorPlan,priorPreparation]=await Promise.all([readExisting(planFile),readExisting(preparationFile)]);
    if((priorPlan===null)!==(priorPreparation===null))throw new Error("RETAINED_COMMERCE_HISTORY_PREPARATION_PARTIAL_CONFLICT");
    if(priorPlan!==null){
      if(priorPlan!==planText||priorPreparation!==preparationText)throw new Error("RETAINED_COMMERCE_HISTORY_PREPARATION_REPLAY_CONFLICT");
      const storedPlan=JSON.parse(priorPlan),storedPreparation=JSON.parse(priorPreparation),validatedPreparation=prepareRetainedCommerceHistory({plan:storedPlan});
      if(JSON.stringify(validatedPreparation)!==JSON.stringify(storedPreparation))throw new Error("RETAINED_COMMERCE_HISTORY_PREPARATION_REPLAY_CONFLICT");
      return{status:"REPLAY",planPath:path.relative(this.root,planFile),preparationPath:path.relative(this.root,preparationFile)};
    }
    await writeFile(planFile,planText,{flag:"wx"});
    try{await writeFile(preparationFile,preparationText,{flag:"wx"});}catch(error){throw Object.assign(new Error("RETAINED_COMMERCE_HISTORY_PREPARATION_PARTIAL_CONFLICT"),{cause:error});}
    return{status:"PREPARED",planPath:path.relative(this.root,planFile),preparationPath:path.relative(this.root,preparationFile)};
  }
  async resolve({planId,preparationId}={}){const [planText,preparationText]=await Promise.all([readExisting(path.join(this.outputRoot,`${planId}.json`)),readExisting(path.join(this.outputRoot,`${preparationId}.json`))]);if(!planText||!preparationText)throw new Error("RETAINED_COMMERCE_HISTORY_PREPARATION_NOT_FOUND");const plan=JSON.parse(planText),preparation=JSON.parse(preparationText),expected=prepareRetainedCommerceHistory({plan});if(plan.planId!==planId||preparation.preparationId!==preparationId||JSON.stringify(expected)!==JSON.stringify(preparation))throw new Error("RETAINED_COMMERCE_HISTORY_PREPARATION_REPLAY_CONFLICT");return freeze({planValue:plan,preparationValue:preparation,sourceRights:{profileDigest:plan.rightsProfileDigest},candidates:plan.candidates??[]});}
  // The expensive FULL scans have no write authority. Reserve the ordinary
  // operation gates only for the final checks and the single History rename.
  async withHistoryAdmission(plan,commit) {
    const routine=productionNeweggRoutinePaths(this.root);
    const publication=path.join(this.root,".forge-review/publication/unattended-live-price.json");
    const gates=[routine.runStatePath+".execution.lock",routine.bootstrapStatePath+".lock",
      routine.recurringAuthorityPath+".lock",publication+".execution.lock"];
    const exclusive=async index=>{
      if(index===gates.length){
        const active=await new FileNeweggRoutineRunRepository({statePath:routine.runStatePath}).loadActive();
        const bootstrap=JSON.parse(await readFile(routine.bootstrapStatePath,"utf8")).operations;
        const unresolved=Object.entries(bootstrap).filter(([,x])=>
          !["ROUTINE_COMPLETED","ACQUISITION_FAILED"].includes(x.status));
        const authority=unresolved.length ? await new FileNeweggRoutineRecurringAuthorityRepository({
          statePath:routine.recurringAuthorityPath
        }).read() : null;
        // Revocation prevents recovery, but does not prove a worker finished.
        const pending=unresolved.some(([id,x])=>{
          const mandate=authority.mandates[x.mandateId], acquisition=authority.acquisitions[id];
          if(!mandate || !acquisition || id!==x.operationId || acquisition.acquisitionId!==id ||
             acquisition.mandateId!==x.mandateId || acquisition.localDay!==x.localDay ||
             acquisition.source!==x.source) return true;
          if(x.recoveryDisposition)
            return x.recoveryDisposition.status!=="DECLINED" || x.recoveryDisposition.operationId!==id ||
              x.status!=="LINEAGE_PROMOTED" || acquisition.status!=="COMPLETED";
          if(mandate.status!=="REVOKED") return true;
          if(x.status==="ACQUISITION_REVIEW_REQUIRED")
            return acquisition.status!=="REVIEW_REQUIRED" || x.dispositionState!=="COMPLETED" ||
              x.dispositionClassification!==x.status || x.automaticRetryPermitted!==false;
          return x.status!=="LINEAGE_PROMOTED" || acquisition.status!=="COMPLETED" ||
            !x.artifactDigest || x.artifactDigest!==acquisition.artifactDigest ||
            x.artifact?.digest!==x.artifactDigest || x.sourceObservedAt!==acquisition.sourceObservedAt;
        });
        const lease=await stat(routine.sftpLeasePath).catch(error=>{if(error.code!=="ENOENT")throw error; return null;});
        const operations=JSON.parse(await readFile(publication,"utf8")).operations;
        if(active || lease || pending || !operations ||
           Object.values(operations).some(op=>!["LIVE_ACCEPTED","FAILED","NO_MEANINGFUL_CHANGE"].includes(op.status)))
          throw new Error("RETAINED_FULL_OPERATION_CONFLICT");
        const rights=this.rightsRegistry.require("RAKUTEN_NEWEGG_PRODUCT_CATALOG");
        if(retainedCommerceDigest(rights)!==plan.rightsProfileDigest)throw new Error("RETAINED_COMMERCE_RIGHTS_STALE");
        return commit();
      }
      // Never reclaim another operation's apparently stale gate for backfill.
      try{
        await stat(gates[index]);
        throw new Error("RETAINED_FULL_OPERATION_CONFLICT");
      }catch(error){if(error.code!=="ENOENT")throw error;}
      const lock=new FileSingleWriterRunLock({lockPath:gates[index]});
      const outcome=await lock.runExclusive(()=>exclusive(index+1));
      if(outcome.status!==SINGLE_WRITER_LOCK_STATUSES.COMPLETED)throw new Error("RETAINED_FULL_OPERATION_CONFLICT");
      return outcome.result;
    };
    return exclusive(0);
  }

  async prepare(input={}) {
    const qualified=await this.#qualify(input);
    const saved=await this.persist(qualified.planValue,qualified.preparationValue);
    return freeze({...qualified,status:saved.status,
      plan:{...qualified.plan,path:saved.planPath},
      preparation:{...qualified.preparation,path:saved.preparationPath}});
  }

  // Reuse the ordinary FULL qualification, including the parser and exact destination owner.
  // Only the combined pair is persisted. No per-source authority or confirmations.
  async prepareReviewedFulls({artifacts,operatorId,persist=true}={}) {
    if(typeof operatorId!=="string" || !/^operator:[^\s:]+$/.test(operatorId) ||
       !Array.isArray(artifacts) || !artifacts.length) throw new Error("RETAINED_FULL_REVIEW_REQUIRED");
    // HR-FEED-013 remaining FULLs only. The research sample predates this
    // window; November 10 still has no authoritative acquisition receipt.
    const requested=structuredClone(artifacts);
    const blockedProduct="ram_timetec_76tt26nus2r8_16gk2",blockedListing="9SIA56XA8D1141";
    const bootstrap=JSON.parse(await readFile(path.join(this.outputRoot,"live-bootstrap.json"),"utf8"));
    const acquired=Object.values(bootstrap.operations)
      .filter(x=>["ROUTINE_COMPLETED","LINEAGE_PROMOTED"].includes(x.status))
      .map(x=>x.artifact).filter(Boolean);
    const scope=["ram","ssd"],sources=[],members=[],seen=new Set();
    const snapshot=await this.#snapshot();
    let profile,previous="";
    for(const {artifactDigest,observedAt,candidateDigests} of requested){
      if(!/^[a-f0-9]{64}$/.test(artifactDigest) || !Array.isArray(candidateDigests) || !candidateDigests.length ||
         typeof observedAt!=="string" || new Date(observedAt).toISOString()!==observedAt || observedAt<=previous ||
         observedAt<"2026-11-01T00:00:00.000Z" || observedAt.startsWith("2026-11-10") || observedAt>="2026-12-29" ||
         sources.some(x=>x.artifactDigest===artifactDigest)) throw new Error("RETAINED_FULL_SOURCE_SCOPE_INVALID");
      previous=observedAt;
      const artifact=acquired.find(x=>x.digest===artifactDigest && x.observedAt===observedAt);
      if(!artifact || artifact.productRows!==artifact.trailerCount || !Number.isSafeInteger(artifact.productRows) ||
         path.basename(artifact.path)!=="44583_4746097_mp.txt.gz" || artifact.bytes!==(await stat(artifact.path)).size)
        throw new Error("RETAINED_FULL_ACQUISITION_INVALID");
      const row=await this.#qualify({artifactPath:artifact.path,expectedDigest:artifactDigest,
        expectedObservedAt:observedAt,authorizedProductTypes:scope},snapshot);

      profile??=row.sourceRights.profileDigest;
      if(row.sourceRights.profileDigest!==profile ||
         row.source.physicalRecords!==artifact.productRows) throw new Error("RETAINED_FULL_BINDING_CHANGED");

      // The only reviewed contradiction is the excluded Timetec listing. Even one
      // additional blocked identity without a local exception requires new review.
      const blocked=row.exceptions[0];
      if(row.counts.IDENTITY_BLOCKED!==1 || row.exceptions.length!==1 || blocked.reason!=="MPN_CONTRADICTION" ||
         blocked.atlasProductId!==blockedProduct || blocked.providerListingId!==blockedListing ||
         !blocked.excludedFromHistory) throw new Error("RETAINED_FULL_IDENTITY_REVIEW_REQUIRED");
      const qualified=row.candidates.map(x=>x.candidateDigest).sort();
      if(retainedCommerceDigest(qualified)!==retainedCommerceDigest([...candidateDigests].sort()))
        throw new Error("RETAINED_FULL_REGISTER_MISMATCH");
      for(const candidate of row.candidates){
        if(seen.has(candidate.historicalObservationId) || candidate.atlasProductId===blocked.atlasProductId ||
           candidate.sourceListingId===blocked.providerListingId) throw new Error("RETAINED_FULL_MEMBER_CONFLICT");
        seen.add(candidate.historicalObservationId);
        members.push(candidate);
      }
      sources.push({artifactDigest,observedAt,candidateDigests:qualified,blocked});
    }
    // Recheck even the first file after the last scan. Do not retain or copy feeds.
    for(const {artifactDigest,observedAt} of sources){
      const file=acquired.find(x=>x.digest===artifactDigest && x.observedAt===observedAt).path;
      if(await hashFile(file)!==artifactDigest) throw new Error("NEWEGG_ROUTINE_ARTIFACT_DIGEST_MISMATCH");
    }
    const predecessor={hash:snapshot.historyHash,sequence:snapshot.history.sequence,count:Object.keys(snapshot.history.records).length};
    const size=members.length;
    const plan=createRetainedCommerceHistoryPlan({
      historyHash:predecessor.hash,historySequence:predecessor.sequence,historyCount:predecessor.count,
      rightsProfileDigest:profile,authorizedProductTypes:scope,candidates:members,
      fullReview:{operatorId,sources,payloadDigest:retainedCommerceDigest(members)},
      projectedImpact:{newRecords:size,projectedCount:predecessor.count+size,projectedSequence:predecessor.sequence+size,
        products:new Set(members.map(x=>x.atlasProductId)).size}
    });
    const preparation=prepareRetainedCommerceHistory({plan});
    if(hashBytes(await readFile(this.historyPath))!==predecessor.hash)throw new Error("RETAINED_COMMERCE_HISTORY_STALE");
    if(persist)await this.persist(plan,preparation);
    return {plan,preparation,confirmation:retainedCommerceHistoryExecutionConfirmation(plan,preparation)};
  }

  async #snapshot(){
    const [products,retailers,bytes]=await Promise.all([
      this.productRepository.getAll(),this.retailerRepository.getAll(),readFile(this.historyPath)
    ]);
    const source=await this.destinationSourceLoader({sourcePath:this.destinationSourcePath,products,retailers});
    return {historyHash:hashBytes(bytes),history:JSON.parse(bytes),
      destinations:source.effective.filter(x=>x.retailerId==="RETAILER-0004"&&x.status==="ACTIVE"),
      productsById:new Map(products.map(x=>[x.identity.atlasProductId,x]))};
  }

  async #qualify({artifactPath,expectedDigest,expectedObservedAt,catalogStateId=null,authorizedProductTypes=["ram"]}={},snapshot){
    const productScope=normalizeAuthorizedProductTypes(authorizedProductTypes),authorized=new Set(productScope);
    const artifact=path.resolve(String(artifactPath??"")),digest=String(expectedDigest??"").toLowerCase(),observedAt=new Date(String(expectedObservedAt??"")).toISOString();
    if(!/^[a-f0-9]{64}$/.test(digest)||await hashFile(artifact)!==digest)throw new Error("NEWEGG_ROUTINE_ARTIFACT_DIGEST_MISMATCH");
    const rights=this.rightsRegistry.require("RAKUTEN_NEWEGG_PRODUCT_CATALOG"),rightsDigest=retainedCommerceDigest(rights);
    if(rights.retention.historical!=="ALLOWED"||rights.derivation.historicalAnalytics!=="ALLOWED")throw new Error("RETAINED_COMMERCE_HISTORY_RIGHTS_NOT_ALLOWED");
    const {historyHash,history,destinations,productsById}=snapshot??await this.#snapshot();
    const counts={},candidates=[],exceptions=[];
    let header=null,trailer=null,physical=0;const add=key=>counts[key]=(counts[key]??0)+1;
    for await(const record of parseRakutenProductCatalogGzip(createReadStream(artifact),{feedProfile:"MAIN_FULL",feedFamilyKey:"RAKUTEN_MAIN:44583:4746097"})){
      if(record.recordType==="HDR"){header=record;continue;}if(record.recordType==="TRL"){trailer=record;continue;}physical++;
      const binding=assessRakutenNeweggDestination(record,destinations);if(binding.status==="DESTINATION_NOT_MATCHED")continue;if(binding.status!=="MATCHED"){
        add("IDENTITY_BLOCKED");
        if(binding.status==="MPN_CONTRADICTION"&&binding.conflictingDestination)exceptions.push({scope:"PRODUCT_LOCAL",type:"IDENTITY_REVIEW_REQUIRED",reason:"MPN_CONTRADICTION",atlasProductId:binding.conflictingDestination.atlasProductId,destinationId:binding.conflictingDestination.destinationId,retailerId:binding.conflictingDestination.retailerId,providerListingId:record.sku??null,providerProductId:record.productId??null,providerManufacturerPartNumber:record.manufacturerPartNumber??null,atlasManufacturerPartNumber:binding.conflictingDestination.binding?.manufacturerPartNumber??productsById.get(binding.conflictingDestination.atlasProductId)?.identity?.manufacturerPartNumber??null,sourceArtifactDigest:digest,sourceObservedAt:observedAt,excludedFromCurrent:true,excludedFromHistory:true,publicationEligible:false});
        continue;
      }
      const product=productsById.get(binding.destination.atlasProductId);if(!product||!activeProduct(product)||!authorized.has(product.identity.productType)||product.identity.manufacturerPartNumber.toUpperCase()!==String(record.manufacturerPartNumber??"").toUpperCase()||!record.sku||!record.productId){add("IDENTITY_BLOCKED");continue;}
      const price=assessRakutenNeweggPrice(record,{evaluatedAt:observedAt}),condition=assessRakutenNeweggCondition(record,{feedProfile:"MAIN_FULL"});if(price.status!=="PRICE_RESOLVED"||record.currency!=="USD"){add("PRICE_BLOCKED");continue;}if(condition.condition!=="NEW"){add(condition.evidenceState==="UNKNOWN"?"CONDITION_BLOCKED":"COMPARABILITY_BLOCKED");continue;}if(record.availability!=="in-stock"){add("COMPARABILITY_BLOCKED");continue;}
      const shipping=record.shipping==null||record.shipping===""?null:Number(record.shipping),candidate=createRetainedCommerceCandidate({providerId:"RAKUTEN_ADVERTISING",sourceId:"RAKUTEN_NEWEGG_PRODUCT_CATALOG",feedFamily:"RAKUTEN_MAIN:44583:4746097",artifactDigest:digest,eventType:"FULL",validatedObservedAt:observedAt,sourceProductId:record.productId,sourceListingId:record.sku,atlasProductId:product.identity.atlasProductId,retailerId:"RETAILER-0004",selectedPriceSemantic:price.selectedPriceField,conditionProvenance:condition.evidenceState,sourceRightsProfileId:rights.sourceId,sourceRightsProfileDigest:rightsDigest,basePrice:price.itemPriceUsd,currency:"USD",marketplace:"newegg.com",sourceUrl:extractRakutenMerchantUrl(record.productUrl??record.buyUrl),sellerName:null,condition:"NEW",availability:"in_stock",shipping:Number.isFinite(shipping)&&shipping>=0?shipping:null,tax:null,comparability:{policyVersion:"HISTORICAL-OFFER-COMPARABILITY-1.0",classification:"STANDALONE_COMPARABLE",standaloneEligible:true,reasons:[]},rawPayloadReference:`retained-commerce:${digest}:${record.productId}:${record.sku}`});
      if(history.records[candidate.historicalObservationId]){add("ALREADY_IN_HISTORY");continue;}candidates.push(candidate);add("HISTORY_QUALIFIED");
    }
    if(header?.feedTimestamp!==observedAt||trailer?.actualProductCount!==physical)throw new Error("NEWEGG_ROUTINE_EVENT_VALIDATION_MISMATCH");
    const unique=[...new Map(candidates.map(value=>[value.candidateDigest,value])).values()],historyCount=Object.keys(history.records).length,projectedImpact={newRecords:unique.length,projectedCount:historyCount+unique.length,projectedSequence:history.sequence+unique.length,products:new Set(unique.map(value=>value.atlasProductId)).size},plan=createRetainedCommerceHistoryPlan({historyHash,historySequence:history.sequence,historyCount,rightsProfileDigest:rightsDigest,candidates:unique,projectedImpact,authorizedProductTypes:productScope}),preparation=prepareRetainedCommerceHistory({plan});
    return freeze({operation:"NEWEGG_ROUTINE_RETAINED_COMMERCE_HISTORY_PREPARE",status:"QUALIFIED",source:{artifactPath:path.relative(this.root,artifact),artifactDigest:digest,observedAt,feedFamily:"RAKUTEN_MAIN:44583:4746097",eventType:"FULL",physicalRecords:physical,catalogStateId},sourceRights:{sourceId:rights.sourceId,profileDigest:rightsDigest},historyPredecessor:plan.sourceHistory,counts:{...counts,eligible:unique.length,excluded:physical-unique.length,reviewRequired:counts.IDENTITY_BLOCKED??0},exceptions,candidates:unique,projectedImpact,plan:{planId:plan.planId,bindingDigest:plan.bindingDigest,authority:plan.authority},preparation:{preparationId:preparation.preparationId,bindingDigest:preparation.bindingDigest,authority:preparation.authority},confirmation:retainedCommerceHistoryExecutionConfirmation(plan,preparation),historyMutation:"NONE",releaseAuthority:false,providerCalls:0,paidTasks:0,actualSpendUsd:0,planValue:plan,preparationValue:preparation});
  }
}

export function toRetainedCommerceHistoryPreparationCliOutput(result){return{status:"PREPARED",physicalRecords:result.source.physicalRecords,counts:result.counts?Object.fromEntries(Object.entries(result.counts).filter(([key])=>!["eligible","excluded","reviewRequired"].includes(key))):{},planId:result.plan.planId,preparationId:result.preparation.preparationId,confirmation:result.confirmation,candidates:result.candidates.length,products:new Set(result.candidates.map(value=>value.atlasProductId)).size,rightsDigest:result.sourceRights.profileDigest};}

export function createProductionRetainedCommerceHistoryPreparationService({root=process.cwd(),runtimeRoot=root}={}){root=path.resolve(root);runtimeRoot=path.resolve(runtimeRoot);const readJson=async file=>JSON.parse(await readFile(file,"utf8"));return new ProductionRetainedCommerceHistoryPreparationService({root,productRepository:new ProductRepository({readJson}),retailerRepository:new RetailerRepository({readJson}),destinationSourceLoader:loadRetailerDestinationSource,destinationSourcePath:path.join(runtimeRoot,"packages/mercury/destinations/production-destinations.json"),historyPath:path.join(root,".forge-review/mercury/historical-observations.json"),outputRoot:path.join(root,".forge-review/mercury/newegg-routine"),rightsRegistry:defaultSourceRightsRegistry});}
