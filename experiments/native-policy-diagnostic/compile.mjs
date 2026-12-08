import {evaluateQuantityPolicy} from '../../backend/typedQuantityExperiment.js';
const integer=s=>typeof s==='string'&&/^(?:0|-?[1-9]\d{0,8})$/.test(s);
export function applyProposal(proposal,data) {
  if(!Array.isArray(proposal)||proposal.length!==6||!proposal.every(x=>typeof x==='string'))return null;
  const [status,lo,lv,hi,hv,tag]=proposal;
  if(status==='conflict'&&proposal.slice(1).every(v=>v==='-'))return {status:'conflict',ids:[]};
  if(status!=='ok')return null;
  const bound=(op,val,strict,inclusive)=>op==='-'&&val==='-'?null:
    (op===strict||op===inclusive)&&integer(val)?{value:Number(val),inclusive:op===inclusive}:undefined;
  const lower=bound(lo,lv,'>','>='),upper=bound(hi,hv,'<','<=');
  if(lower===undefined||upper===undefined||(!lower&&!upper))return null;
  const result=evaluateQuantityPolicy(data,{kind:'quantity-policy-v1',unit:data.unit,
    rules:[{lower,upper,excludeTags:tag==='-'?[]:[tag]}]});
  return result.status==='answered'?{status:'ok',ids:result.ids}:null;
}
