import {FORGE_EFFECTS,VALIDATION_SEVERITIES} from "../../types/ValidationResult.js";
import {validateSsdCapacity,validateSsdComparableVariant,validateSsdIdentity,validateSsdInterface} from "./SsdValidators.js";
const rule=(ruleId,failureCode,validate,description)=>Object.freeze({ruleId,id:ruleId,title:description,domain:"ATLAS",category:"INTEGRITY",objectTypes:Object.freeze(["ATLAS_RECORD"]),sourceRequirements:Object.freeze([]),severity:VALIDATION_SEVERITIES.HIGH,status:"ACTIVE",automationLevel:"AUTOMATED",inputs:Object.freeze(["identity","extension.data"]),condition:description,passCriteria:description,failureCode,passMessage:`${description} passed.`,failureMessage:`${description} failed.`,forgeEffect:FORGE_EFFECTS.BLOCKED,remediation:"Correct the manufacturer-verified SSD record without inferring unsupported values.",evidenceFields:Object.freeze([]),testCases:Object.freeze([]),introducedInVersion:"1.0.0",owner:"Sentinel",validate});
const rules=Object.freeze([
 rule("ATL-SSD-001","SSD_IDENTITY_INCOMPLETE",validateSsdIdentity,"Exact SSD identity and variant fields are complete"),
 rule("ATL-SSD-002","SSD_INTERFACE_COMBINATION_INVALID",validateSsdInterface,"SSD interface, transport, and form factor are consistent"),
 rule("ATL-SSD-003","SSD_VARIANT_NOT_COMPARABLE",validateSsdComparableVariant,"SSD is a new standalone drive with an explicit heatsink variant"),
 rule("ATL-SSD-004","SSD_CAPACITY_INVALID",validateSsdCapacity,"SSD capacity is a positive normalized GB value")
]);
export const SsdRuleSet=Object.freeze({id:"atlas-ssd",version:"1.0.0",extension:"ssd",rules,metadata:Object.freeze({extension:"ssd",domain:"ATLAS",owner:"Sentinel",status:"ACTIVE",description:"Deterministic Sentinel validation rules for the Atlas SSD extension."})});
export default SsdRuleSet;
