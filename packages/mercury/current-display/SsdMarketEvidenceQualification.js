const freeze=value=>{if(value&&typeof value==="object"&&!Object.isFrozen(value)){Object.freeze(value);for(const child of Object.values(value))freeze(child);}return value;};
const normalized=value=>typeof value==="string"?value.trim().toUpperCase():value;
const SSD_FIELDS=Object.freeze(["manufacturerPartNumber","capacityGb","interface","transport","formFactor","m2LengthMm","hasHeatsink","standaloneDrive"]);
const reasonField=Object.freeze({manufacturerPartNumber:"MPN",capacityGb:"CAPACITY_GB",interface:"INTERFACE",transport:"TRANSPORT",formFactor:"FORM_FACTOR",m2LengthMm:"M2_LENGTH_MM",hasHeatsink:"HAS_HEATSINK",standaloneDrive:"STANDALONE_DRIVE"});

export function ssdIdentityFromProduct(product){
  if(product?.identity?.productType!=="ssd"||product?.extension?.extensionType!=="ssd")throw new TypeError("SSD_MARKET_PRODUCT_INVALID");
  const data=product.extension.data;
  return freeze({manufacturerPartNumber:product.identity.manufacturerPartNumber,capacityGb:data.capacity?.capacityGb??null,interface:data.classification?.interface??null,transport:data.classification?.transport??null,formFactor:data.classification?.formFactor??null,m2LengthMm:data.classification?.m2LengthMm??null,hasHeatsink:data.variant?.hasHeatsink??null,standaloneDrive:data.variant?.standaloneDrive??null});
}
export function assessSsdMarketEvidenceIdentity({product,destination,retailerEvidence}={}){
  if(product?.identity?.productType!=="ssd")return freeze({eligible:true,category:"RAM",reasons:[],identity:null});
  const expected=ssdIdentityFromProduct(product),actual=destination?.binding?.productIdentity??retailerEvidence?.productIdentity??null,reasons=[];
  if(destination?.atlasProductId!==product.identity.atlasProductId)reasons.push("SSD_DESTINATION_PRODUCT_MISMATCH");
  if(normalized(destination?.binding?.manufacturerPartNumber)!==normalized(expected.manufacturerPartNumber))reasons.push("SSD_MPN_MISMATCH");
  if(!actual)reasons.push("SSD_EXACT_PRODUCT_IDENTITY_EVIDENCE_REQUIRED");
  else for(const field of SSD_FIELDS){
    const wanted=expected[field],observed=actual[field];
    if(observed===undefined||observed===null&&wanted!==null)reasons.push(`SSD_${reasonField[field]}_EVIDENCE_REQUIRED`);
    else if(normalized(observed)!==normalized(wanted))reasons.push(`SSD_${reasonField[field]}_MISMATCH`);
  }
  if(actual?.standaloneDrive!==true)reasons.push("SSD_STANDALONE_DRIVE_REQUIRED");
  if(retailerEvidence?.bundle===true)reasons.push("SSD_BUNDLE_EXCLUDED");
  if(retailerEvidence?.condition!=="NEW")reasons.push("SSD_UNSUPPORTED_RETAIL_CONDITION");
  if(["ENCLOSURE","ADAPTER","ACCESSORY"].includes(retailerEvidence?.productKind))reasons.push("SSD_NON_DRIVE_PRODUCT_EXCLUDED");
  const unique=[...new Set(reasons)];
  return freeze({eligible:unique.length===0,category:"SSD",reasons:unique,identity:expected,retailerIdentity:actual?structuredClone(actual):null});
}
