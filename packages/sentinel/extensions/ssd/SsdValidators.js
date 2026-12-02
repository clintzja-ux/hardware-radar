const pass = evidence => ({ result: "PASS", evidence });
const fail = evidence => ({ result: "FAIL", evidence });
const data = subject => subject?.extension?.extensionType === "ssd" ? subject.extension.data : null;

export function validateSsdIdentity(subject) {
  const identity=subject?.identity, ssd=data(subject), values={manufacturer:identity?.manufacturer,mpn:identity?.manufacturerPartNumber,capacityGb:ssd?.capacity?.capacityGb,formFactor:ssd?.classification?.formFactor,interface:ssd?.classification?.interface,transport:ssd?.classification?.transport,hasHeatsink:ssd?.variant?.hasHeatsink};
  const valid=Object.entries(values).every(([,value])=>value!==null&&value!==undefined&&value!=="");
  return (valid?pass:fail)({...values,exactVariantIdentity:valid});
}
export function validateSsdInterface(subject) {
  const value=data(subject), c=value?.classification, valid=!!c&&((c.interface==="SATA"&&c.transport==="AHCI"&&c.formFactor==="TWO_POINT_FIVE_INCH"&&c.m2LengthMm===null)||(c.interface==="PCIE"&&c.transport==="NVME"&&c.formFactor==="M2"&&[2230,2242,2260,2280,22110].includes(c.m2LengthMm)));
  return (valid?pass:fail)({interface:c?.interface??null,transport:c?.transport??null,formFactor:c?.formFactor??null,m2LengthMm:c?.m2LengthMm??null});
}
export function validateSsdComparableVariant(subject) {
  const variant=data(subject)?.variant, valid=variant?.condition==="NEW"&&variant?.standaloneDrive===true&&typeof variant?.hasHeatsink==="boolean";
  return (valid?pass:fail)({condition:variant?.condition??null,standaloneDrive:variant?.standaloneDrive??null,hasHeatsink:variant?.hasHeatsink??null});
}
export function validateSsdCapacity(subject) {
  const capacityGb=data(subject)?.capacity?.capacityGb, valid=Number.isInteger(capacityGb)&&capacityGb>0;
  return (valid?pass:fail)({capacityGb:capacityGb??null});
}
