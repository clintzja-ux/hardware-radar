import assert from "node:assert/strict";
import {mkdtemp,readFile,rm,writeFile} from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import {createNeweggRoutineRecurringMandate,FileNeweggRoutineRecurringAuthorityRepository,NeweggRoutineRecurringAuthorityService} from "../operations/index.js";

const root=await mkdtemp(path.join(os.tmpdir(),"newegg-legacy-reattempt-")),statePath=path.join(root,"authority.json"),at="2026-10-15T21:00:00.000Z";
try{
 const repository=new FileNeweggRoutineRecurringAuthorityRepository({statePath}),service=new NeweggRoutineRecurringAuthorityService({repository,now:()=>at}),mandate=createNeweggRoutineRecurringMandate({mandateId:"mer_neweggroutineauth_fixture",operatorId:"operator:fixture",validFrom:"2026-10-01T00:00:00Z",expiresAt:"2026-10-31T00:00:00Z",windowStart:"16:00",windowEnd:"23:45",currentEnabled:true,historyEnabled:true,createdAt:"2026-10-01T00:00:00Z"});await repository.create(mandate);
 const state=JSON.parse(await readFile(statePath,"utf8")),stable=value=>Array.isArray(value)?`[${value.map(stable).join(",")}]`:value&&typeof value==="object"?`{${Object.keys(value).sort().map(key=>`${JSON.stringify(key)}:${stable(value[key])}`).join(",")}}`:JSON.stringify(value),legacyApproval={schemaVersion:"1.0",authorizationType:"RAKUTEN_FULL_MANUAL_REATTEMPT_APPROVAL",approvalId:"mer_neweggreattempt_legacy",mandateId:mandate.mandateId,localDay:"2026-10-14",priorOperationId:"legacy-operation",attemptNumber:2,operatorId:"operator:fixture",approvedAt:"2026-10-14T21:00:00.000Z",status:"CONSUMED",operationId:"legacy-operation-2"};legacyApproval.authorizationDigest=crypto.createHash("sha256").update(stable(legacyApproval)).digest("hex");state.reattemptApprovals[legacyApproval.approvalId]=legacyApproval;await writeFile(statePath,`${JSON.stringify(state,null,2)}\n`);
 const before=await readFile(statePath,"utf8"),view=await service.inspect({mandateId:mandate.mandateId,at});assert.equal(view.reattemptEligible,false);assert.equal(view.reattemptApprovalStatus,null);await assert.rejects(()=>service.authorizeReattempt(),/CONSOLIDATED_INTO_BOUNDED_ACQUISITION_POLICY/);assert.equal(await readFile(statePath,"utf8"),before);assert.deepEqual((await repository.read()).reattemptApprovals[legacyApproval.approvalId],legacyApproval);
 console.log("Legacy reattempt evidence compatibility passed: historical approval retained; new approvals fail closed.");
}finally{await rm(root,{recursive:true,force:true});}
