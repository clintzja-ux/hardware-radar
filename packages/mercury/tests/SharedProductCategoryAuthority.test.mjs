import assert from "node:assert/strict";
import {mkdtemp,rm} from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {createNeweggRoutineRecurringMandate,FileNeweggRoutineRecurringAuthorityRepository,NeweggRoutineRecurringAuthorityService} from "../operations/NeweggRoutineRecurringAuthority.js";
import {createRecurringPublicationMandate,FileRecurringPublicationAuthorityRepository} from "../../sentinel/publication/UnattendedLivePricePublication.js";

const root=await mkdtemp(path.join(os.tmpdir(),"shared-product-authority-")),at="2026-12-02T21:00:00Z";
try{
 const base={operatorId:"operator:fixture",validFrom:"2026-12-02T00:00:00Z",expiresAt:"2026-12-20T00:00:00Z",windowStart:"08:00",windowEnd:"23:45",currentEnabled:true,historyEnabled:true,createdAt:at};
 assert.deepEqual(createNeweggRoutineRecurringMandate(base).authorizedProductTypes,["ram"]);
 const shared=createNeweggRoutineRecurringMandate({...base,operatorId:"operator:shared",authorizedProductTypes:["ram","ssd"]});assert.deepEqual(shared.authorizedProductTypes,["ram","ssd"]);
 for(const scope of [[],["ssd"],["ram","gpu"],["ram","ram"],"ram"])assert.throws(()=>createNeweggRoutineRecurringMandate({...base,operatorId:`operator:${JSON.stringify(scope)}`,authorizedProductTypes:scope}),/AUTHORIZED_PRODUCT_TYPES_INVALID/);
 const repository=new FileNeweggRoutineRecurringAuthorityRepository({statePath:path.join(root,"acquisition.json")}),service=new NeweggRoutineRecurringAuthorityService({repository,now:()=>at});await repository.create(shared);assert.deepEqual(await service.resolveAuthorizedProductTypes({mandateId:shared.mandateId}),["ram","ssd"]);
 const plan={planId:"plan",bindingDigest:"a".repeat(64),authorizedProductTypes:["ram"]},preparation={preparationId:"preparation",bindingDigest:"b".repeat(64),authorizedProductTypes:["ram"]},lineage={artifactDigest:"c".repeat(64),sourceObservedAt:at,rightsDigest:"d".repeat(64),authorizedProductTypes:["ram","ssd"]};
 await assert.rejects(()=>service.authorizeChild({mandateId:shared.mandateId,stage:"CURRENT",plan,preparation,lineage,predecessor:{snapshotId:"before"},at}),/PRODUCT_SCOPE_INVALID/);
 const sharedPlan={...plan,authorizedProductTypes:["ram","ssd"]},sharedPreparation={...preparation,authorizedProductTypes:["ram","ssd"]};assert.equal((await service.authorizeChild({mandateId:shared.mandateId,stage:"CURRENT",plan:sharedPlan,preparation:sharedPreparation,lineage,predecessor:{snapshotId:"before"},at})).status,"AUTHORIZED");
 const publicationRepository=new FileRecurringPublicationAuthorityRepository({statePath:path.join(root,"publication.json")}),legacyPublication=createRecurringPublicationMandate({operatorId:"operator:legacy",validFrom:base.validFrom,expiresAt:base.expiresAt,createdAt:at}),sharedPublication=createRecurringPublicationMandate({operatorId:"operator:publication",validFrom:base.validFrom,expiresAt:base.expiresAt,authorizedProductTypes:["ram","ssd"],createdAt:at});assert.deepEqual(legacyPublication.authorizedProductTypes,["ram"]);assert.deepEqual(sharedPublication.authorizedProductTypes,["ram","ssd"]);await publicationRepository.record(legacyPublication);
 const candidate={candidateId:"candidate",artifactId:"artifact",artifactDigest:"e".repeat(64),certificationId:"certification",certificationDigest:"f".repeat(64),bindingDigest:"1".repeat(64),predecessorReleaseId:"release",freshUntil:"2026-12-03T03:00:00Z",authorizedProductTypes:["ram","ssd"]};await assert.rejects(()=>publicationRepository.authorizeChild({mandateId:legacyPublication.mandateId,candidate,predecessorCommit:"base",at}),/PUBLICATION_PRODUCT_SCOPE_MISMATCH/);
 await publicationRepository.record(sharedPublication);assert.deepEqual((await publicationRepository.authorizeChild({mandateId:sharedPublication.mandateId,candidate,predecessorCommit:"base",at})).authorizedProductTypes,["ram","ssd"]);
 console.log("Shared acquisition and publication product-category authority tests passed.");
}finally{await rm(root,{recursive:true,force:true});}
