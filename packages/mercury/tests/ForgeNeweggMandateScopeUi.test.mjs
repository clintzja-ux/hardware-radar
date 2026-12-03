import assert from "node:assert/strict";
import {mkdtemp,rm} from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {NeweggMandatePanel} from "../../../apps/forge/components/NeweggMandatePanel.js";
import {FileForgeOperatorAuditRepository,FileNeweggRoutineRecurringAuthorityRepository,ForgeTrustedOperatorService,NeweggRoutineRecurringAuthorityService} from "../operations/index.js";

const values=ssdScope=>({source:{value:"RAKUTEN_MAIN:44583:4746097"},validFrom:{value:"2026-12-03T16:00"},expiresAt:{value:"2027-01-02T16:00"},windowStart:{value:"16:00"},windowEnd:{value:"23:45"},ssdScope:{checked:ssdScope},currentEnabled:{checked:true},historyEnabled:{checked:true}});
function review(ssdScope){
 const panel=Object.create(NeweggMandatePanel.prototype),form={elements:values(ssdScope)},captured={};
 panel.formDialog={close(){captured.closed=true;}};
 panel.openConfirmation=(title,summary)=>Object.assign(captured,{title,summary});
 panel.reviewCreate({preventDefault(){captured.prevented=true;},currentTarget:form});
 return{panel,captured};
}

const ram=review(false);assert.deepEqual(ram.panel.pending.payload.authorizedProductTypes,["ram"]);assert.match(ram.captured.summary,/Products RAM/);assert.equal(ram.captured.closed,true);
const shared=review(true);assert.deepEqual(shared.panel.pending.payload.authorizedProductTypes,["ram","ssd"]);assert.match(shared.captured.summary,/Products RAM \+ SSD/);assert.equal(shared.panel.pending.action,"CREATE_NEWEGG_MANDATE");
const changed=review(false);assert.deepEqual(changed.panel.pending.payload.authorizedProductTypes,["ram"]);

const root=await mkdtemp(path.join(os.tmpdir(),"forge-newegg-scope-")),now="2026-12-03T21:00:00.000Z";
try{
 const repository=new FileNeweggRoutineRecurringAuthorityRepository({statePath:path.join(root,"authority.json")}),authority=new NeweggRoutineRecurringAuthorityService({repository,now:()=>now}),audit=new FileForgeOperatorAuditRepository({statePath:path.join(root,"audit.json")}),inspector={execute:async input=>input.mode==="READINESS"?{status:"READY",authority:{status:"READY"},blockers:[]}:{configuration:{hostIdentityPinned:true},storage:{hold:false},scheduler:{installed:true,enabled:false},providerCalls:0}},service=new ForgeTrustedOperatorService({catalogRepository:{},destinationRepository:{},affiliateOwner:{},linkVerifier:{},auditRepository:audit,recurringAuthorityService:authority,neweggRoutineInspector:inspector,now:()=>now}),context={authenticated:true,operatorId:"operator:fixture"};
 const request={action:"CREATE_NEWEGG_MANDATE",requestId:"sharedscopecreate001",confirmation:"CONFIRM CREATE_NEWEGG_MANDATE",payload:shared.panel.pending.payload};
 const created=await service.createRecurringMandate(context,request),mandate=created.result.mandate;assert.deepEqual(mandate.authorizedProductTypes,["ram","ssd"]);assert.deepEqual((await service.recurringMandates(context)).mandates[0].authorizedProductTypes,["ram","ssd"]);
 await assert.rejects(()=>service.createRecurringMandate(context,{...request,requestId:"invalidscopecreate01",payload:{...request.payload,authorizedProductTypes:["ram","gpu"]}}),/AUTHORIZED_PRODUCT_TYPES_INVALID/);
 const renewed=await service.renewRecurringMandate(context,{action:"RENEW_NEWEGG_MANDATE",requestId:"sharedscoperenew01",confirmation:"CONFIRM RENEW_NEWEGG_MANDATE",payload:{mandateId:mandate.mandateId,expectedRevision:1,validFrom:"2027-01-02T21:00:00.000Z",expiresAt:"2027-02-01T21:00:00.000Z",authorizedProductTypes:["ram"]}});assert.deepEqual(renewed.result.mandate.authorizedProductTypes,["ram","ssd"]);
}finally{await rm(root,{recursive:true,force:true});}

console.log("Forge Newegg mandate scope UI and governed persistence tests passed: 12 cases.");
