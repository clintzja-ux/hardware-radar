import {FileNeweggRoutineRecurringAuthorityRepository,NeweggRoutineRecurringAuthorityService} from "../operations/NeweggRoutineRecurringAuthority.js";
import fsp from "node:fs/promises";
import {syncBuiltinESMExports} from "node:module";
import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import crypto from "node:crypto";
import {mkdtemp,mkdir,readFile,rename,rm,writeFile} from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {gzipSync} from "node:zlib";
import {ProductRepository,RetailerRepository} from "../../atlas/index.js";
import {loadRetailerDestinationSource} from "../destinations/RetailerDestinationSource.js";
import {createProductionRetainedCommerceHistoryPreparationService,
  FileHistoricalObservationRepository, RetainedCommerceHistoryExecutionService,
  RETAINED_COMMERCE_HISTORY_EXECUTE_CONFIRMATION, retainedCommerceDigest,
  retainedCommerceHistoryExecutionConfirmation} from "../historical-admission/index.js";
import {fixtureFeedText,fixtureRow} from "./fixtures/rakuten-newegg/sanitized-feed-fixtures.js";

const root=await mkdtemp(path.join(os.tmpdir(),"retained-full-review-"));
try {
  const service=createProductionRetainedCommerceHistoryPreparationService({root,runtimeRoot:process.cwd()});
  const routine=service.outputRoot,publication=path.join(root,".forge-review/publication/unattended-live-price.json");
  const put=async (file,value)=>{
    await mkdir(path.dirname(file),{recursive:true});
    await writeFile(file,JSON.stringify(value,null,2)+"\n");
  };
  const products=await service.productRepository.getAll(),retailers=await service.retailerRepository.getAll();
  const source=await loadRetailerDestinationSource({sourcePath:service.destinationSourcePath,products,retailers});
  const destinations=source.effective.filter(x=>x.retailerId==="RETAILER-0004" && x.status==="ACTIVE");
  const contradiction=destinations.find(x=>x.atlasProductId==="ram_timetec_76tt26nus2r8_16gk2");
  const listing=destinations.find(x=>x.atlasProductId.startsWith("ssd_") && x.binding?.manufacturerPartNumber);
  const ram=destinations.find(x=>x.atlasProductId.startsWith("ram_") && x.binding?.manufacturerPartNumber && x!==contradiction);
  const file=service.historyPath,read=async f=>JSON.parse(await readFile(f,"utf8"));
  const state=async()=>{
    const bytes=await readFile(file),db=JSON.parse(bytes);
    return {hash:crypto.createHash("sha256").update(bytes).digest("hex"),sequence:db.sequence,count:Object.keys(db.records).length};
  };
  const protectedFiles=["retail-display/current-display-snapshots.json","mercury/newegg-routine/recurring-authority.json",
    "publication/unattended-live-price.json"].map(x=>path.join(root,".forge-review",x));
  for(const target of protectedFiles)await put(target,{operations:{}});
  protectedFiles.push(service.destinationSourcePath,path.resolve("packages/atlas/atlas-manifest.json"));
  const snapshot=()=>Promise.all(protectedFiles.map(x=>readFile(x)));
  const baseline=await snapshot();
  await put(file,{version:"1.0",sequence:0,records:{},idempotency:{}});
  await put(path.join(routine,"runs.json"),{schemaVersion:"1.0",runs:[]});
  const row=(d,mpn=d.binding.manufacturerPartNumber)=>{
    const product=products.find(x=>x.identity.atlasProductId===d.atlasProductId);
    return fixtureRow({productId:product.identity.atlasProductId,sku:d===contradiction?"9SIA56XA8D1141":d.retailerListingId,productUrl:d.destinationUrl,
      manufacturerPartNumber:mpn,manufacturerName:product.identity.manufacturer,brand:product.identity.brand},{delta:false});
  };
  const bootstrap=path.join(routine,"live-bootstrap.json"),operations={};
  async function full(day,conflict=false){
    const observedAt="2026-11-"+day+"T10:00:00.000Z";
    const rows=[row(ram),row(listing),row(contradiction,"CONTRADICTED-MPN")];
    if(conflict)rows.push(row(ram,"OTHER-MPN"));
    const bytes=gzipSync(fixtureFeedText({timestamp:day+"/11/2026 10:00:00",rows}));
    const digest=crypto.createHash("sha256").update(bytes).digest("hex");
    const artifactPath=path.join(root,digest,"44583_4746097_mp.txt.gz");
    await mkdir(path.dirname(artifactPath));await writeFile(artifactPath,bytes);
    operations[digest]={status:"ROUTINE_COMPLETED",artifact:{path:artifactPath,digest,observedAt,productRows:rows.length,trailerCount:rows.length,bytes:bytes.length}};
    await put(bootstrap,{operations});
    const single=await service.prepare({artifactPath,expectedDigest:digest,expectedObservedAt:observedAt,authorizedProductTypes:["ram","ssd"]});
    assert.equal(single.candidates.length,2);
    return {artifactDigest:digest,observedAt,candidateDigests:single.candidates.map(x=>x.candidateDigest)};
  }
  const one=await full("01"),two=await full("02"),operatorId="operator:fixture",artifacts=[one,two];
  const prepare=items=>service.prepareReviewedFulls({artifacts:items,operatorId});
  const {plan,preparation,confirmation}=await prepare(artifacts);
  const repository=new FileHistoricalObservationRepository({statePath:file});
  const owner=new RetainedCommerceHistoryExecutionService({historicalRepository:repository,
    historyStateReader:state,preparationService:service});
  const input={plan,preparation,candidates:plan.candidates,confirmation,executedBy:operatorId,currentRightsProfileDigest:plan.rightsProfileDigest};
  const execute=(overrides={})=>owner.execute({...input,...overrides});
  const before=await state();
  assert.equal(plan.candidates.length,4);
  assert(plan.candidates.every(x=>x.atlasProductId!==contradiction.atlasProductId));
  assert.equal(confirmation,retainedCommerceHistoryExecutionConfirmation(plan,preparation));
  await assert.rejects(prepare([one,one]),/SCOPE/);
  await assert.rejects(prepare([two,one]),/SCOPE/);
  await assert.rejects(prepare([{...one,artifactDigest:"f".repeat(64)}]),/ACQUISITION/);
  await assert.rejects(prepare([{...one,candidateDigests:one.candidateDigests.slice(1)}]),/REGISTER/);
  await assert.rejects(service.prepareReviewedFulls({artifacts,operatorId:""}),/REVIEW_REQUIRED/);
  const subset=await prepare([one]);
  await assert.rejects(execute({confirmation:subset.confirmation}),/CONFIRMATION_INVALID/);
  const other=await service.prepareReviewedFulls({artifacts,operatorId:"operator:other"});
  assert.notEqual(other.confirmation,confirmation);
  assert.equal((await state()).count,0);
  await assert.rejects(prepare([{...one,observedAt:"2026-09-29T10:00:00.000Z"}]),/SCOPE/);
  await assert.rejects(prepare([await full("10")]),/SCOPE/);
  await assert.rejects(prepare([one,await full("03",true)]),/IDENTITY_REVIEW/);
  await assert.rejects(prepare([one,{...two,candidateDigests:[...two.candidateDigests,"e".repeat(64)]}]),/REGISTER/);
  await assert.rejects(execute({confirmation:RETAINED_COMMERCE_HISTORY_EXECUTE_CONFIRMATION}),/CONFIRMATION/);
  await assert.rejects(execute({executedBy:"operator:other"}),/AUTHORIZATION/);
  await assert.rejects(execute({currentRightsProfileDigest:"0".repeat(64)}),/COHORT/);
  await assert.rejects(execute({candidates:plan.candidates.slice(1)}),/CANDIDATE/);
  await assert.rejects(execute({candidates:[...plan.candidates,plan.candidates[0]]}),/CANDIDATE/);
  const foreign=structuredClone(plan.candidates);
  foreign[0].basePrice+=1;
  await assert.rejects(execute({candidates:foreign}),/AUTHORIZATION/);
  const altered=structuredClone(plan);
  altered.candidates[0].shipping=999;
  await assert.rejects(execute({plan:altered,candidates:altered.candidates}),/COHORT/);
  const second=operations[two.artifactDigest].artifact.path,original=await readFile(second);
  const corrupt=Buffer.from(original);corrupt[9]^=1;
  await writeFile(second,corrupt);
  await assert.rejects(execute(),/DIGEST_MISMATCH/);
  await writeFile(second,original);
  const lease=path.join(root,".forge-review/rakuten-sftp/acquisition.lock");
  await mkdir(lease,{recursive:true});
  await assert.rejects(execute(),/OPERATION_CONFLICT/);
  await rm(lease,{recursive:true});
  const gate=path.join(routine,"runs.json.execution.lock");
  await mkdir(gate,{recursive:true});
  await put(path.join(gate,"owner.json"),{ownerId:"ordinary",acquiredAt:new Date().toISOString(),heartbeatAt:new Date().toISOString()});
  await assert.rejects(execute(),/OPERATION_CONFLICT/);
  await rm(gate,{recursive:true});
  assert.deepEqual(await state(),before);
  // Fail before admission when the second scan is interrupted. Then simulate
  // process death before rename and a lost response after the durable rename.
  const originalCommit=repository._commit.bind(repository);
  repository._commit=async()=>{throw new Error("fixture interrupted before rename");};
  await assert.rejects(execute(),/interrupted before rename/);
  assert.deepEqual(await state(),before);
  repository._commit=async(...args)=>{await originalCommit(...args);throw new Error("fixture lost response");};
  await assert.rejects(execute(),/lost response/);
  repository._commit=originalCommit;
  assert.equal((await state()).sequence,4);
  const recovered=await execute();
  assert.equal(recovered.status,"ALREADY_EXECUTED");
  assert.equal(recovered.admitted,0);
  assert.equal(recovered.artifacts.length,2);
  const committed=await read(file);
  const partial=structuredClone(committed);
  delete partial.records[recovered.observationIds[0]];
  await put(file,partial);
  await assert.rejects(execute(),/PARTIAL_EXECUTION_CONFLICT/);
  const broken=structuredClone(committed);
  broken.idempotency[Object.keys(broken.idempotency)[0]]="other";
  await put(file,broken);
  await assert.rejects(execute(),/REPLAY_CONFLICT/);
  await put(file,{...committed,sequence:5});
  await assert.rejects(execute(),/REPLAY_CONFLICT/);
  const empty={version:"1.0",sequence:0,records:{},idempotency:{}};
  await put(file,{...empty,sequence:1});
  await assert.rejects(execute(),/STALE|CHANGED/);
  await put(file,empty);
  const rights=service.rightsRegistry;
  service.rightsRegistry={require:()=>({...rights.require("RAKUTEN_NEWEGG_PRODUCT_CATALOG"),retention:{historical:"BLOCKED"}})};
  await assert.rejects(execute(),/RIGHTS_NOT_ALLOWED/);
  service.rightsRegistry=rights;
  await put(publication,{operations:{pending:{status:"DEPLOYMENT_PENDING"}}});
  await assert.rejects(execute(),/OPERATION_CONFLICT/);
  await put(publication,{operations:{}});
  // A concurrent predecessor change after validation cannot be overwritten.
  repository._commit=async(...args)=>{
    await put(file,{...empty,sequence:7});
    await originalCommit(...args);
  };
  await assert.rejects(execute(),/STALE/);
  assert.equal((await state()).sequence,7);
  repository._commit=originalCommit;
  await put(file,empty);
  // Exercise the shipped CLI and both saved bindings with a disposable operational root.
  const script=path.resolve("scripts/mercury-retained-commerce-history-execute.mjs");
  const invoke=(...args)=>JSON.parse(execFileSync(process.execPath,[script,
    "--operational-root="+root,"--executed-by="+operatorId,...args],
    {env:{...process.env,FORGE_OPERATOR_ID:operatorId},encoding:"utf8",stdio:["ignore","pipe","pipe"]}));
  const reviewPath=path.join(root,"review.json");
  await put(reviewPath,artifacts);
  const reviewed=invoke("--review-fulls="+reviewPath);
  assert.equal(reviewed.confirmation,confirmation);
  const flags=["--plan-id="+plan.planId,"--preparation-id="+preparation.preparationId];
  assert.throws(()=>invoke(...flags,"--confirm=implicit"),/CONFIRMATION_INVALID/);
  const receipt=invoke(...flags,"--confirm="+reviewed.confirmation);
  assert.equal(receipt.admitted,4);
  assert.deepEqual(receipt.artifacts.map(x=>x.records),[2,2]);
  assert.equal(receipt.finalSequence,4);
  assert.equal(receipt.finalCount,4);
  const durable=await readFile(receipt.receiptFile,"utf8");
  assert.deepEqual(JSON.parse(durable).artifacts,receipt.artifacts);
  const cliReplay=invoke(...flags,"--confirm="+reviewed.confirmation);
  assert.equal(cliReplay.admitted,0);
  assert.equal(cliReplay.status,"ALREADY_EXECUTED");
  assert.equal(await readFile(receipt.receiptFile,"utf8"),durable);
  assert.equal(receipt.executedBy,operatorId);
  assert.deepEqual(new Set(receipt.artifacts.flatMap(a=>a.observationIds)),new Set(receipt.observationIds));
  assert.deepEqual(new Set(Object.values((await read(file)).records).map(x=>x.observationTime)),new Set(artifacts.map(x=>x.observedAt)));
  assert.equal((await execute()).status,"ALREADY_EXECUTED");
  const replayState=await state();
  assert.throws(()=>invoke(...flags,"--confirm="+reviewed.confirmation,"--executed-by=operator:other"),/OPERATOR_REQUIRED|ARGUMENTS/);
  await assert.rejects(prepare(artifacts),/REGISTER_MISMATCH/);
  assert.deepEqual(await state(),replayState);
  assert.deepEqual(await snapshot(),baseline);
  // Verify the operational gate independently of source qualification.
  {
    const isolated=path.join(root,"archive");
    const review=createProductionRetainedCommerceHistoryPreparationService({root:isolated,runtimeRoot:process.cwd()});
    const base=review.outputRoot;
    await put(path.join(base,"runs.json"),{schemaVersion:"1.0",runs:[]});
    await put(path.join(isolated,".forge-review/publication/unattended-live-price.json"),{operations:{}});
    const repository=new FileNeweggRoutineRecurringAuthorityRepository({statePath:path.join(base,"recurring-authority.json")});
    const authority=new NeweggRoutineRecurringAuthorityService({repository,now:()=>"2026-10-13T13:00:00.000Z"});
    const {mandate:{mandateId}}=await authority.create({operatorId,validFrom:"2026-10-13T00:00:00.000Z",
      expiresAt:"2026-11-12T00:00:00.000Z",windowStart:"08:00",windowEnd:"18:00",
      currentEnabled:true,historyEnabled:true,createdAt:"2026-10-13T00:00:00.000Z"});
    const operationId="mer_newegglive_"+"d".repeat(24),artifactDigest="b".repeat(64);
    const sourceObservedAt="2026-10-13T12:00:00.000Z";
    await authority.authorizeAcquisition({mandateId,operationId});
    await authority.completeAcquisition({mandateId,operationId,artifactDigest,sourceObservedAt});
    const {source,localDay}= (await repository.read()).acquisitions[operationId];
    const pending=overrides=>put(path.join(base,"live-bootstrap.json"),{operations:{[operationId]:{
      status:"LINEAGE_PROMOTED",mandateId,operationId,source,localDay,artifactDigest,
      artifact:{digest:artifactDigest},sourceObservedAt,...overrides
    }}});
    const reserve=()=>review.withHistoryAdmission(plan,()=>true);
    await pending({});
    await assert.rejects(reserve(),/OPERATION_CONFLICT/);
    await authority.transition({mandateId,action:"REVOKE",operatorId,expectedRevision:1});
    assert.equal(await reserve(),true);
    for(const fields of [{mandateId:"unknown"},{status:"INTENT_PREPARED"},{status:"ACQUISITION_REVIEW_REQUIRED"},
        {artifactDigest:"0".repeat(64)},{recoveryDisposition:{status:"UNKNOWN"}}]){
      await pending(fields);
      await assert.rejects(reserve(),/OPERATION_CONFLICT/);
    }
    await pending({});
    const authorityGate=path.join(base,"recurring-authority.json.lock");
    await mkdir(authorityGate);
    await assert.rejects(reserve(),/OPERATION_CONFLICT/);
    await rm(authorityGate,{recursive:true});
    await put(path.join(isolated,".forge-review/publication/unattended-live-price.json"),{operations:{active:{status:"PUSHED"}}});
    await assert.rejects(reserve(),/OPERATION_CONFLICT/);
    await put(path.join(isolated,".forge-review/publication/unattended-live-price.json"),{operations:{}});
    await put(path.join(base,"runs.json"),{schemaVersion:"1.0",runs:[{status:"RUNNING"}]});
    await assert.rejects(reserve(),/OPERATION_CONFLICT/);
  }
  // Exercise an independent writer after the repository's last preimage check.
  {
    const records=Object.values((await read(file)).records);
    const entries=records.map(record=>({record,idempotencyKey:record.metadata.idempotencyKey}));
    const scratch=path.join(root,"isolated-history.json");
    const writer=new FileHistoricalObservationRepository({statePath:scratch});
    const other=new FileHistoricalObservationRepository({statePath:scratch});
    const empty={version:"1.0",sequence:0,records:{},idempotency:{}};
    await put(scratch,empty);
    const startBytes=await readFile(scratch);
    const batch=()=>writer.acceptBatch(entries.slice(0,3),{expectedHash:crypto.createHash("sha256").update(startBytes).digest("hex")});
    const replace=fsp.rename;
    let interrupted=true,visits=0;
    try {
      fsp.rename=async(from,to)=>{
        if(to===scratch){
          visits++;
          if(interrupted)throw new Error("fixture replacement denied");
          // The ordinary admission must see the lock even in a fresh Node process.
          const conflict=execFileSync(process.execPath,["--input-type=module","-e",`
            import {readFileSync} from "node:fs";
            import {FileHistoricalObservationRepository} from "./packages/mercury/historical-admission/index.js";
            const {record,idempotencyKey}=JSON.parse(readFileSync(0,"utf8"));
            const competing=new FileHistoricalObservationRepository({statePath:process.argv[1]});
            try { console.log((await competing.accept(record,idempotencyKey)).status); }
            catch(error){ console.log(error.message); }
          `,scratch],{input:JSON.stringify(entries[3]),encoding:"utf8"});
          assert.equal(conflict.trim(),"HISTORICAL_OBSERVATION_WRITER_BUSY");
          await assert.rejects(other.acceptBatch(entries.slice(3)),/WRITER_BUSY/);
        }
        return replace(from,to);
      };
      syncBuiltinESMExports();
      await assert.rejects(batch(),/replacement denied/);
      assert.deepEqual(await readFile(scratch),startBytes);
      interrupted=false;
      assert.equal((await batch()).admitted,3);
      assert.equal(visits,2);
    } finally {
      fsp.rename=replace;
      syncBuiltinESMExports();
    }
    assert.equal((await other.accept(entries[3].record,entries[3].idempotencyKey)).status,"ADMITTED");
    const final=await read(scratch);
    assert.equal(final.sequence,4);
    for(const {record,idempotencyKey} of entries){
      assert.deepEqual(final.records[record.observationId],record);
      assert.equal(final.idempotency[idempotencyKey],record.observationId);
    }
    assert.equal((await batch()).admitted,0);
  }
  console.log("Reviewed retained FULL execution passed");
} finally {await rm(root,{recursive:true,force:true});}
