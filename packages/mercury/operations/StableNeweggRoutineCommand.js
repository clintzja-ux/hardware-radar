import {execFile} from "node:child_process";
import {promisify} from "node:util";
import {access} from "node:fs/promises";
import path from "node:path";
import {pathToFileURL} from "node:url";

const freeze=value=>Object.freeze(structuredClone(value));
const parseOutput=value=>{const text=String(value??"");for(let start=text.lastIndexOf("{");start>=0;start=text.lastIndexOf("{",start-1))try{return JSON.parse(text.slice(start));}catch{}throw Object.assign(new Error("STABLE_NEWEGG_ROUTINE_OUTPUT_INVALID"),{code:"STABLE_NEWEGG_ROUTINE_OUTPUT_INVALID"});};
const relativePath=(value,root)=>{if(typeof value!=="string"||!value)return null;const resolved=path.resolve(value),relative=path.relative(root,resolved);return relative&&!relative.startsWith("..")&&!path.isAbsolute(relative)?relative.replaceAll("\\","/"):resolved===root?".":null;};

export function createBoundedNeweggRoutineDiagnostic(error,{runtimeRoot,operationalRoot}={}){
 const runtime=path.resolve(runtimeRoot),operational=path.resolve(operationalRoot),runtimeUrl=pathToFileURL(runtime).href.replace(/\/$/,""),operationalUrl=pathToFileURL(operational).href.replace(/\/$/,""),stack=String(error?.stack??"").split(/\r?\n/).slice(1).filter(line=>[runtime,operational,runtimeUrl,operationalUrl].some(root=>line.includes(root))).slice(0,8).map(line=>line.replaceAll(runtimeUrl,"<runtime-root>").replaceAll(operationalUrl,"<operational-root>").replaceAll(runtime,"<runtime-root>").replaceAll(operational,"<operational-root>")),diagnostic={name:typeof error?.name==="string"?error.name:null,code:typeof error?.code==="string"?error.code:null,errno:Number.isInteger(error?.errno)?error.errno:null,syscall:typeof error?.syscall==="string"?error.syscall:null,path:relativePath(error?.path,operational),dest:relativePath(error?.dest,operational),stack};return freeze(Object.fromEntries(Object.entries(diagnostic).filter(([,value])=>value!==null&&(!Array.isArray(value)||value.length))));
}

export class StableNeweggRoutineCommand{
 constructor({runtimeRoot,operationalRoot,runner=promisify(execFile),nodePath=process.execPath,env=process.env}={}){if(!runtimeRoot||!operationalRoot||!runner)throw new TypeError("STABLE_NEWEGG_ROUTINE_CONFIGURATION_REQUIRED");Object.assign(this,{runtimeRoot:path.resolve(runtimeRoot),operationalRoot:path.resolve(operationalRoot),runner,nodePath,env});}
 async execute({mode,mandateId=null,publicationMandateId=null,publicationMandateStateFingerprint=null}={}){
  if(!["INSPECT","READINESS","RUN_LIVE"].includes(mode))throw new Error("STABLE_NEWEGG_ROUTINE_MODE_UNSUPPORTED");
  if(["READINESS","RUN_LIVE"].includes(mode)&&!mandateId)throw new Error("NEWEGG_ROUTINE_RECURRING_MANDATE_ID_REQUIRED");
  const script=path.join(this.runtimeRoot,"scripts","newegg-routine.mjs"),environment=path.join(this.operationalRoot,".env");await Promise.all([access(script),access(environment)]);
  const args=["--use-system-ca",`--env-file=${environment}`,script,`--mode=${mode}`,`--runtime-root=${this.runtimeRoot}`,`--operational-root=${this.operationalRoot}`];if(mandateId)args.push(`--mandate-id=${mandateId}`);
  if(publicationMandateId)args.push(`--publication-mandate-id=${publicationMandateId}`);if(publicationMandateStateFingerprint)args.push(`--publication-mandate-state-fingerprint=${publicationMandateStateFingerprint}`);
  try{const result=await this.runner(this.nodePath,args,{cwd:this.operationalRoot,env:this.env,windowsHide:true,maxBuffer:32*1024*1024});return freeze(parseOutput(result.stdout));}
  catch(error){let detail=null;try{detail=parseOutput(error?.stderr);}catch{}const failure=detail?.failure??error?.code??"STABLE_NEWEGG_ROUTINE_EXECUTION_FAILED",diagnostic=detail?.diagnostic??null;throw Object.assign(new Error(failure),{code:failure,detail,diagnostic});}
 }
}
