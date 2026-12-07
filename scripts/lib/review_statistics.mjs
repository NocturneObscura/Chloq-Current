// Reviewer labels only; never derive correctness from completion or keywords.
const valid = values => Array.isArray(values) && values.length > 0
  && values.every(x => ['adequate','partial','failed'].includes(x));
export function reviewerAgreement(first, second) {
  if(!valid(first)||!valid(second)||first.length!==second.length)throw Error('Explicit equal-length reviewer labels required');
  const labels=['adequate','partial','failed'],n=first.length;
  const observed=first.filter((x,i)=>x===second[i]).length/n;
  const expected=labels.reduce((s,l)=>s+first.filter(x=>x===l).length*second.filter(x=>x===l).length/(n*n),0);
  const kappa=expected===1?null:(observed-expected)/(1-expected);
  return {n,observed,expected,kappa,gate:n>=20&&kappa!==null&&kappa>=0.8,
    minimumReviewPairs:20,
    caveat:'Agreement does not establish correctness or independent blinding'};
}
export function pairedAdequacy(first,second) {
  if(!valid(first)||!valid(second)||first.length!==second.length||first.length>50)throw Error('1-50 paired explicit labels required');
  let firstOnly=0,secondOnly=0;
  first.forEach((x,i)=>{if(x==='adequate'&&second[i]!=='adequate')firstOnly++;
    if(x!=='adequate'&&second[i]==='adequate')secondOnly++;});
  const n=firstOnly+secondOnly,k=Math.min(firstOnly,secondOnly);
  let term=2**(-n),sum=term;
  for(let i=1;i<=k;i++){term*= (n-i+1)/i;sum+=term;}
  return {pairs:first.length,firstOnly,secondOnly,discordant:n,
    exactTwoSidedP:n===0?1:Math.min(1,2*sum),
    caveat:'Requires genuinely paired tasks; unblinded scores and correlated tasks limit interpretation'};
}
