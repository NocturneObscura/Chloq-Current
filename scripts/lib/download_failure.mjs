const networkCodes=new Set(['UND_ERR_SOCKET','UND_ERR_CONNECT_TIMEOUT','UND_ERR_HEADERS_TIMEOUT',
  'UND_ERR_BODY_TIMEOUT','ECONNRESET','ENOTFOUND','EAI_AGAIN','ETIMEDOUT','ERR_STREAM_PREMATURE_CLOSE']);
export function pinnedDownloadFailure(error,{abortReason=null}={}){
  if(abortReason){
    const category=abortReason.message==='Download deadline'?'deadline'
      :abortReason.message==='Download host safety rejected'?'host_safety'
      :abortReason.message==='Interrupted'?'interrupted':'aborted';
    return {failureCategory:category,transportCode:null};
  }
  if(error?.code==='PINNED_RESPONSE_REJECTED')return {failureCategory:'response_metadata',transportCode:null};
  if(error?.code==='PINNED_INTEGRITY_REJECTED')return {failureCategory:'integrity',transportCode:null};
  const code=error?.code??error?.cause?.code;
  return {failureCategory:networkCodes.has(code)?'network':'transfer_or_storage',transportCode:networkCodes.has(code)?code:null};
}
