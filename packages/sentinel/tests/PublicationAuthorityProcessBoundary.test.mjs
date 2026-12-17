import assert from "node:assert/strict";
import {execFile} from "node:child_process";
import {mkdir,mkdtemp,rm,writeFile} from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {promisify} from "node:util";
import {FileRecurringPublicationAuthorityRepository} from "../publication/UnattendedLivePricePublication.js";
import {publicationAuthorityRepositoryFingerprint} from "../../../scripts/lib/production-publication-command.mjs";
import {StableNeweggRoutineCommand} from "../../mercury/operations/StableNeweggRoutineCommand.js";

const run=promisify(execFile),runtimeRoot=path.resolve("."),fixture=await mkdtemp(path.join(os.tmpdir(),"publication-process-boundary-")),evidenceRoot=path.join(fixture,"evidence"),workspaceRoot=path.join(fixture,"workspace"),statePath=path.join(evidenceRoot,".forge-review/publication/unattended-live-price.json"),healthPath=path.join(evidenceRoot,".forge-review/mercury/newegg-routine/routine-health.json"),script=path.join(runtimeRoot,"scripts/unattended-live-price-publication.mjs");
try{
 await mkdir(path.dirname(healthPath),{recursive:true});await mkdir(path.join(workspaceRoot,"public"),{recursive:true});await writeFile(path.join(evidenceRoot,".env"),"NODE_USE_SYSTEM_CA=1\n");await writeFile(healthPath,JSON.stringify({projection:{lastSuccessfulRun:null,releaseReadiness:null}}));
 await assert.rejects(()=>new StableNeweggRoutineCommand({runtimeRoot,operationalRoot:evidenceRoot}).execute({mode:"INSPECT"}),error=>error.code==="FORGE_NEWEGG_ROUTINE_STATE_INVALID"&&error.detail?.providerCallsThisExecution===0&&error.detail?.canonicalMutation===false);
 const repository=new FileRecurringPublicationAuthorityRepository({statePath});await repository.inspect();const fingerprint=publicationAuthorityRepositoryFingerprint(statePath),base=[script,"--mode=INSPECT","--mandate-id=missing","--mandate-state="+statePath,"--mandate-state-fingerprint="+fingerprint,"--root="+evidenceRoot,"--checkout-root="+workspaceRoot];
 await assert.rejects(()=>run(process.execPath,base,{cwd:runtimeRoot,windowsHide:true}),error=>String(error.stderr).includes("PUBLICATION_MANDATE_NOT_FOUND"));
 await assert.rejects(()=>run(process.execPath,base.map(value=>value.startsWith("--mandate-state-fingerprint=")?"--mandate-state-fingerprint="+"0".repeat(64):value),{cwd:runtimeRoot,windowsHide:true}),error=>String(error.stderr).includes("PUBLICATION_AUTHORITY_REPOSITORY_BINDING_INVALID"));
 assert.equal(await repository.getMandate("missing"),null);assert.equal(await repository.getOperation("missing"),null);console.log("Publication process boundary passed: three roots, filesystem authority lookup, missing mandate, and repository binding fail closed.");
}finally{await rm(fixture,{recursive:true,force:true});}
