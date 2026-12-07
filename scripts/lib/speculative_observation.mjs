// Public disposable fixtures only. These are logged verification attempts,
// not authoritative emitted-token counters or a speed/quality claim.
export function speculativeObservation(log){
  const unknown={observed:false,verificationEvents:null,acceptedAttemptTokens:null,draftedAttemptTokens:null,
    scope:'Logged speculative verification attempts, not unique emitted tokens'};
  if(typeof log!=='string'||Buffer.byteLength(log)>131072)return unknown;
  const matches=[...log.matchAll(/slot\s+\w+: id\s+\d+ \| task \d+ \| accepted\s+(\d+)\/\s*(\d+) draft tokens(?: \(restore checkpoint\))?\s*$/gm)];
  if(!matches.length)return unknown;
  let accepted=0,drafted=0;
  for(const match of matches){
    const a=Number(match[1]),d=Number(match[2]);
    if(!Number.isSafeInteger(a)||!Number.isSafeInteger(d)||a<0||d<1||a>d)return unknown;
    accepted+=a;drafted+=d;
    if(!Number.isSafeInteger(accepted)||!Number.isSafeInteger(drafted))return unknown;
  }
  return {...unknown,observed:true,verificationEvents:matches.length,acceptedAttemptTokens:accepted,draftedAttemptTokens:drafted};
}
