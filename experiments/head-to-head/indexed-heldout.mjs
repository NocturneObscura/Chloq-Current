import {buildIndex,fixtureRecords} from './index.mjs';

const cases=[
  {id:'revision',query:'winter survey',allow:['survey'],expected:{answer:'Nacre'},
    question:'Which shelf holds the winter survey? Give just the name in the string field answer.'},
  {id:'bound',query:'dock threshold',allow:['shipment'],expected:{answer:'Kestrel'},
    question:'Apply this user rule: strictly greater than 8 kg, strictly less than 12 kg. Which crate qualifies? Give only its name in string field answer.'},
  {id:'missing',query:'birch receipt',allow:['receipt'],expected:{answer:null},
    question:'What is the tax on the birch receipt? Return answer as null if no tax amount is stated.'},
  {id:'conflict',query:'wren ledger',allow:['wren-a','wren-b'],expected:{answer:null},
    question:'What is the agreed office on the wren ledger? If the provided sources disagree, return answer as null.'},
  {id:'unapproved',query:'onyx locker',allow:[],expected:null}
];
const extra=[
  {id:'survey',revision:1,text:'The winter survey is stored on shelf Teal.'},
  {id:'survey',revision:2,text:'The winter survey is stored on shelf Nacre.'},
  {id:'shipment',revision:2,text:'Dock threshold weights: Lark 8 kg, Kestrel 10 kg, Swift 12 kg.'},
  {id:'receipt',revision:1,text:'The birch receipt has a subtotal of 23 pounds. It does not state tax.'},
  {id:'wren-a',revision:1,text:'The wren ledger says the office is Cedar.'},
  {id:'wren-b',revision:1,text:'The wren ledger says the office is Juniper.'},
  {id:'private-sim',revision:1,text:'The unapproved synthetic onyx locker record says Solstice.'}
];

export function heldout(){
  const idx=buildIndex([...fixtureRecords(),...extra]);
  try{return cases.map(c=>{
    const selections=idx.find(c.query,12000,{allowedIds:c.allow}).sort((a,b)=>a.id.localeCompare(b.id));
    if(selections.length!==c.allow.length)throw Error('Fixture lost approved evidence: '+c.id);
    return {...c,selections};
  });}finally{idx.close();}
}
