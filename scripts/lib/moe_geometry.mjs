// Storage geometry only. Never an admission estimate or a router prediction.
export function moeStorageGeometry(record){
  const architecture=record?.metadata?.['general.architecture'];
  if(architecture!=='granitemoe')throw Error('Closed Granite MoE geometry only');
  const experts=record.metadata['granitemoe.expert_count'],selected=record.metadata['granitemoe.expert_used_count'];
  if(!Number.isSafeInteger(experts)||!Number.isSafeInteger(selected)||experts<1||selected<1||selected>experts)
    throw Error('Invalid expert geometry');
  const tensors=[...record.tensors].sort((a,b)=>a.offset-b.offset);
  let expertRegionBytes=0,expertTensorCount=0;
  for(let i=0;i<tensors.length;i++){
    const tensor=tensors[i];
    const end=tensors[i+1]?.offset??record.fileBytes-record.payloadStart;
    if(!Number.isSafeInteger(end)||!Number.isSafeInteger(tensor.offset)||end<=tensor.offset)throw Error('Invalid tensor storage region');
    if(/^blk\.\d+\.ffn_(?:gate|up|down)_exps\.weight$/.test(tensor.name)){
      if(tensor.dimensions.length!==3||tensor.dimensions[2]!==experts)throw Error('Expert tensor axis mismatch');
      expertRegionBytes+=end-tensor.offset;expertTensorCount++;
    }
  }
  if(!expertTensorCount)throw Error('No routed expert tensors');
  const totalPayloadRegionBytes=record.fileBytes-record.payloadStart;
  return {expertsPerLayer:experts,selectedExpertsPerTokenPerLayer:selected,expertTensorCount,
    totalPayloadRegionBytes,expertRegionBytes,sharedRegionBytes:totalPayloadRegionBytes-expertRegionBytes,
    selectedExpertRegionBytes:expertRegionBytes*selected/experts,
    scope:'Approximate storage regions including alignment;not peak RAM,expert residency,cache hits or quality'};
}
