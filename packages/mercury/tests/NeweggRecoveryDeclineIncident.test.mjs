import assert from "node:assert/strict";
import crypto from "node:crypto";
import {cp,mkdtemp,readFile,rm} from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {FileNeweggRoutineLiveBootstrapRepository} from "../operations/NeweggRoutineLiveLineageBootstrap.js";
import {FileNeweggRoutineRunRepository} from "../operations/ProductionNeweggRoutineFactory.js";
import {FileNeweggRoutineRecurringAuthorityRepository,NeweggRoutineRecurringAuthorityService} from "../operations/NeweggRoutineRecurringAuthority.js";
import {NeweggRecoveryDeclineService} from "../operations/NeweggRecoveryDecline.js";

const source=process.env.NEWEGG_INCIDENT_ROOT;
if(!source){console.log("Exact incident rehearsal skipped: NEWEGG_INCIDENT_ROOT not supplied.");process.exit(0);}
const files=["live-bootstrap.json","runs.json","recurring-authority.json"],hash=async file=>crypto.createHash("sha256").update(await readFile(file)).digest("hex"),before=Object.fromEntries(await Promise.all(files.map(async name=>[name,await hash(path.join(source,name))]))),root=await mkdtemp(path.join(os.tmpdir(),"newegg-decline-incident-"));
try{
 for(const name of files)await cp(path.join(source,name),path.join(root,name));
 const bootstrapRepository=new FileNeweggRoutineLiveBootstrapRepository({statePath:path.join(root,"live-bootstrap.json")}),runRepository=new FileNeweggRoutineRunRepository({statePath:path.join(root,"runs.json")}),authorityService=new NeweggRoutineRecurringAuthorityService({repository:new FileNeweggRoutineRecurringAuthorityRepository({statePath:path.join(root,"recurring-authority.json")})}),service=new NeweggRecoveryDeclineService({bootstrapRepository,authorityService,runRepository,now:()=>"2026-12-03T23:30:00.000Z"}),input={operationId:"mer_newegglive_de9cca98fbc7b22ca16f29da",routineRunId:"mer_neweggroutinecmd_9898ab890108dc24a69b39eb",mandateId:"mer_neweggroutineauth_5a48d54cb62bbcd8e4ef518b",operatorId:"operator:disposable-rehearsal"};
 assert.equal((await service.assess(input)).status,"DECLINE_READY");assert.equal((await service.decline(input)).status,"DECLINED");assert.equal((await bootstrapRepository.listRecoverable({mandateId:input.mandateId})).some(value=>value.operationId===input.operationId),false);
 assert.equal((await service.decline(input)).status,"REPLAY");assert.deepEqual(await runRepository.getState(),JSON.parse(await readFile(path.join(source,"runs.json"),"utf8")));assert.deepEqual(await authorityService.repository.read(),JSON.parse(await readFile(path.join(source,"recurring-authority.json"),"utf8")));
 const after=Object.fromEntries(await Promise.all(files.map(async name=>[name,await hash(path.join(source,name))])));assert.deepEqual(after,before);
 console.log(JSON.stringify({status:"EXACT_INCIDENT_DECLINE_REHEARSAL_PASSED",operationId:input.operationId,routineRunId:input.routineRunId,providerCalls:0,productionHashesUnchanged:true}));
}finally{await rm(root,{recursive:true,force:true});}
