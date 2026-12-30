import {FileSingleWriterRunLock,SINGLE_WRITER_LOCK_STATUSES} from "../../runtime/FileSingleWriterRunLock.js";
import {createHash} from "node:crypto";
import {mkdir,readFile,rename,unlink,writeFile} from "node:fs/promises";
import {dirname,resolve} from "node:path";
import {validateHistoricalObservation} from "../HistoricalObservation.js";

const serialize=state=>`${JSON.stringify(state,null,2)}\n`;
const digest=bytes=>createHash("sha256").update(bytes).digest("hex");
const VERSION="1.0";const initial=()=>({version:VERSION,sequence:0,records:{},idempotency:{}});const clone=value=>structuredClone(value);const frozen=value=>{if(value&&typeof value==="object"&&!Object.isFrozen(value)){Object.freeze(value);for(const child of Object.values(value))frozen(child);}return value;};
export class FileHistoricalObservationRepository{
  constructor({statePath}={}){if(!statePath)throw new TypeError("statePath is required.");this.statePath=resolve(statePath);this.queue=Promise.resolve();}
  async _lock(fn){
    // The in-process queue alone cannot protect the interval between checking
    // the preimage and renaming the temporary file against a different writer.
    const task=this.queue.then(async()=>{
      const gate=new FileSingleWriterRunLock({lockPath:this.statePath+".lock"});
      const outcome=await gate.runExclusive(fn);
      if(outcome.status!==SINGLE_WRITER_LOCK_STATUSES.COMPLETED)
        throw new Error("HISTORICAL_OBSERVATION_WRITER_BUSY");
      return frozen(outcome.result);
    });
    this.queue=task.catch(()=>{});
    return task;
  }
  async _read(){try{const state=JSON.parse(await readFile(this.statePath,"utf8"));if(state?.version!==VERSION||!Number.isInteger(state.sequence)||typeof state.records!=="object"||typeof state.idempotency!=="object")throw new Error("HISTORICAL_OBSERVATION_STATE_INVALID");for(const record of Object.values(state.records)){const report=validateHistoricalObservation(record);if(!report.valid)throw new Error("HISTORICAL_OBSERVATION_STATE_INVALID");}return state;}catch(error){if(error?.code==="ENOENT")return initial();throw error;}}
  async _commit(state,expectedHash){await mkdir(dirname(this.statePath),{recursive:true});const temp=`${this.statePath}.tmp-${process.pid}-${Date.now()}`;await writeFile(temp,serialize(state),"utf8");
    try {
      if(expectedHash && digest(await readFile(this.statePath))!==expectedHash)throw new Error("RETAINED_COMMERCE_HISTORY_STALE");
      await rename(temp,this.statePath);
    } catch(error) {
      await unlink(temp).catch(()=>{});
      throw error;
    }}
  async findByIdempotencyKey(key){const state=await this._read();const id=state.idempotency[key];return id?frozen(clone(state.records[id])):null;}
  async accept(record,idempotencyKey){return this._lock(async()=>{const report=validateHistoricalObservation(record);if(!report.valid)throw new Error(`HISTORICAL_OBSERVATION_INVALID:${report.errors.join(" ")}`);if(record.metadata.idempotencyKey!==idempotencyKey)throw new Error("HISTORICAL_IDEMPOTENCY_BINDING_INVALID");const state=await this._read();const existing=state.idempotency[idempotencyKey];if(existing){const existingRecord=state.records[existing];if(existingRecord?.metadata?.recordHash!==record.metadata.recordHash)throw new Error("HISTORICAL_OBSERVATION_REPLAY_CONFLICT");return frozen({status:"DUPLICATE",observationId:existing});}if(state.records[record.observationId])throw new Error("HISTORICAL_OBSERVATION_ID_CONFLICT");state.sequence+=1;state.records[record.observationId]=clone(record);state.idempotency[idempotencyKey]=record.observationId;await this._commit(state);return frozen({status:"ADMITTED",observationId:record.observationId});});}
  async verifyAdmittedBatch(predecessor,candidates){
    const state=await this._read();
    const ids=Object.keys(state.records);
    const prefix={...state,sequence:predecessor.sequence,records:{...state.records},idempotency:{...state.idempotency}};
    // The atomic write appends in plan order. Only recognize a replay of that
    // exact transition, never a subset, another operator's write or a stale tail.
    if(state.sequence!==predecessor.sequence+candidates.length || ids.length!==predecessor.count+candidates.length)
      throw new Error("RETAINED_FULL_REPLAY_CONFLICT");
    for(const [index,candidate] of candidates.entries()){
      const id=candidate.historicalObservationId,key="RETAINED_COMMERCE_HISTORY:"+candidate.candidateDigest;
      if(ids[predecessor.count+index]!==id || state.idempotency[key]!==id)
        throw new Error("RETAINED_FULL_REPLAY_CONFLICT");
      delete prefix.records[id];
      delete prefix.idempotency[key];
    }
    if(digest(serialize(prefix))!==predecessor.hash)throw new Error("RETAINED_FULL_REPLAY_CONFLICT");
  }
  async acceptBatch(entries,{expectedHash}={}){return this._lock(async()=>{if(!Array.isArray(entries)||entries.length===0)throw new TypeError("HISTORICAL_OBSERVATION_BATCH_REQUIRED");const state=await this._read(),seenIds=new Set(),seenKeys=new Set();for(const entry of entries){const {record,idempotencyKey}=entry??{},report=validateHistoricalObservation(record);if(!report.valid)throw new Error(`HISTORICAL_OBSERVATION_INVALID:${report.errors.join(" ")}`);if(record.metadata.idempotencyKey!==idempotencyKey)throw new Error("HISTORICAL_IDEMPOTENCY_BINDING_INVALID");if(seenIds.has(record.observationId)||seenKeys.has(idempotencyKey))throw new Error("HISTORICAL_OBSERVATION_BATCH_DUPLICATE");seenIds.add(record.observationId);seenKeys.add(idempotencyKey);}const existing=entries.filter(({record,idempotencyKey})=>state.idempotency[idempotencyKey]||state.records[record.observationId]);if(existing.length===entries.length){for(const {record,idempotencyKey}of entries)if(state.idempotency[idempotencyKey]!==record.observationId||!state.records[record.observationId])throw new Error("HISTORICAL_OBSERVATION_BATCH_REPLAY_CONFLICT");return frozen({status:"ALREADY_EXECUTED",admitted:0,observationIds:entries.map(x=>x.record.observationId)});}if(existing.length!==0)throw new Error("HISTORICAL_OBSERVATION_BATCH_PARTIAL_CONFLICT");for(const {record,idempotencyKey}of entries){state.sequence+=1;state.records[record.observationId]=clone(record);state.idempotency[idempotencyKey]=record.observationId;}await this._commit(state,expectedHash);return frozen({status:"EXECUTED",admitted:entries.length,observationIds:entries.map(x=>x.record.observationId)});});}
  async getById(id){const record=(await this._read()).records[id];return record?frozen(clone(record)):null;}
  async getAll(){return frozen(Object.values((await this._read()).records).map(x=>frozen(clone(x))));}
}
export default FileHistoricalObservationRepository;
