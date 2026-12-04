import assert from "node:assert/strict";
import {mkdtemp,readFile,rm,writeFile} from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {FileNeweggRoutineLiveBootstrapRepository} from "../operations/NeweggRoutineLiveLineageBootstrap.js";
import {FileNeweggRoutineRunRepository,createNeweggRoutineBinding} from "../operations/ProductionNeweggRoutineFactory.js";
import {NeweggRecoveryDeclineService} from "../operations/NeweggRecoveryDecline.js";
import {ForgeTrustedOperatorService} from "../operations/ForgeTrustedOperatorService.js";
import {FileForgeOperatorAuditRepository} from "../operations/FileForgeOperatorAuditRepository.js";

const root=await mkdtemp(path.join(os.tmpdir(),"newegg-recovery-decline-"));
try{
 const operationId="mer_newegglive_de9cca98fbc7b22ca16f29da",routineRunId="mer_neweggroutinecmd_9898ab890108dc24a69b39eb",mandateId="mandate-fixture",artifactDigest="a".repeat(64),lineage={artifactDigest,sourceObservedAt:"2026-12-03T01:00:00.000Z",catalogStateId:"catalog-fixture",authorizedProductTypes:["ram","ssd"],currentPredecessor:{snapshotId:"current-1"},historyPredecessor:{sequence:7760},rightsDigest:"b".repeat(64)},bindingDigest=createNeweggRoutineBinding({lineage,mode:"PRODUCTION"});
 const bootstrapPath=path.join(root,"live-bootstrap.json"),runsPath=path.join(root,"runs.json"),auditPath=path.join(root,"audit.json"),operation={schemaVersion:"1.0",operationId,mandateId,localDay:"2026-12-03",status:"LINEAGE_PROMOTED",source:"RAKUTEN_MAIN:44583:4746097",artifactDigest,artifact:{path:"retained.gz",digest:artifactDigest},lineage,currentChildAuthorizationId:"current-child",historyChildAuthorizationId:"history-child",updatedAt:"2026-12-03T02:00:00.000Z"};
 const run={schemaVersion:"1.0",runId:routineRunId,status:"QUALIFICATION_REVIEW_REQUIRED",failedStage:"QUALIFICATION",bindingDigest,completedStages:["PREFLIGHT","VALIDATION","CATALOG","BINDING"]};
 await writeFile(bootstrapPath,JSON.stringify({schemaVersion:"1.0",operations:{[operationId]:operation}},null,2));await writeFile(runsPath,JSON.stringify({schemaVersion:"1.0",runs:[run]},null,2));
 const bootstrapRepository=new FileNeweggRoutineLiveBootstrapRepository({statePath:bootstrapPath}),runRepository=new FileNeweggRoutineRunRepository({statePath:runsPath}),authorityState={acquisition:{status:"COMPLETED",artifactDigest},children:[{childAuthorizationId:"current-child",status:"AUTHORIZED"},{childAuthorizationId:"history-child",status:"AUTHORIZED"}]},authorityService={inspectOperation:async()=>structuredClone(authorityState)},service=new NeweggRecoveryDeclineService({bootstrapRepository,authorityService,runRepository,now:()=>"2026-12-03T03:00:00.000Z"});
 assert.equal((await service.assess({operationId,routineRunId,mandateId})).status,"DECLINE_READY");
 const before={operation:await bootstrapRepository.get(operationId),runs:await runRepository.getState(),authority:structuredClone(authorityState)},declined=await service.decline({operationId,routineRunId,mandateId,operatorId:"operator:fixture"});
 assert.equal(declined.status,"DECLINED");assert.equal((await bootstrapRepository.listRecoverable({mandateId})).length,0);
 const after=await bootstrapRepository.get(operationId);assert.deepEqual({...after,recoveryDisposition:undefined,updatedAt:before.operation.updatedAt},{...before.operation,recoveryDisposition:undefined});assert.deepEqual(await runRepository.getState(),before.runs);assert.deepEqual(authorityState,before.authority);assert.equal(after.recoveryDisposition.allowanceRestored,false);assert.equal(after.recoveryDisposition.evidencePreserved,true);
 assert.equal((await service.decline({operationId,routineRunId,mandateId,operatorId:"operator:fixture"})).status,"REPLAY");
 const trusted=new ForgeTrustedOperatorService({catalogRepository:{},destinationRepository:{},affiliateOwner:{},linkVerifier:{},auditRepository:new FileForgeOperatorAuditRepository({statePath:auditPath}),neweggRecoveryDeclineService:service}),request={action:"DECLINE_NEWEGG_RECOVERY",requestId:"declinerequest0001",confirmation:"CONFIRM DECLINE_NEWEGG_RECOVERY",payload:{operationId,routineRunId,mandateId}};
 assert.equal((await trusted.declineNeweggRecovery({authenticated:true,operatorId:"operator:fixture"},request)).result.status,"REPLAY");assert.equal((await trusted.declineNeweggRecovery({authenticated:true,operatorId:"operator:fixture"},request)).status,"ALREADY_COMPLETED");
 await assert.rejects(()=>trusted.declineNeweggRecovery({authenticated:false},request),/UNAUTHORIZED/);
 const malformed={...operation,recoveryDisposition:{status:"UNKNOWN"}};await writeFile(bootstrapPath,JSON.stringify({schemaVersion:"1.0",operations:{[operationId]:malformed}},null,2));assert.equal((await bootstrapRepository.listRecoverable({mandateId})).length,0);
 const changed={...operation,lineage:{...lineage,catalogStateId:"changed"}};await writeFile(bootstrapPath,JSON.stringify({schemaVersion:"1.0",operations:{[operationId]:changed}},null,2));await assert.rejects(()=>service.assess({operationId,routineRunId,mandateId}),/BINDING_INVALID/);
 console.log("Governed Newegg recovery decline preserves evidence and fails closed.");
}finally{await rm(root,{recursive:true,force:true});}
