import {DatabaseSync} from 'node:sqlite';
import {pathToFileURL} from 'node:url';

const filler=' river field stone paper wind cloud wood sand grass rain'.repeat(100);
export function fixtureRecords(){
  return Array.from({length:1024},(_,i)=>({
    id:'row-'+i,revision:i===1010?2:1,
    text:i===1010?'The glassriver beacon is in cabinet Vela. '+filler:filler
  })).concat({id:'row-1010',revision:1,text:'The amberriver beacon is in cabinet Oriel. '+filler});
}

export function buildIndex(records) {
  if(!Array.isArray(records)||!records.length||records.length>2048)throw Error('Invalid record count');
  const latest=new Map();
  const seen=new Set();
  for(const r of records){
    if(typeof r?.id!=='string'||!/^[a-z0-9-]{1,40}$/.test(r.id)||!Number.isSafeInteger(r.revision)||r.revision<1
      ||typeof r.text!=='string'||!r.text.trim()||Buffer.byteLength(r.text)>6000)throw Error('Invalid index record');
    const key=r.id+':'+r.revision;
    if(seen.has(key))throw Error('Duplicate record revision');
    seen.add(key);
    if(!latest.has(r.id)||latest.get(r.id).revision<r.revision)latest.set(r.id,r);
  }
  const db=new DatabaseSync(':memory:');
  try {
    db.exec('CREATE VIRTUAL TABLE notes USING fts5(id UNINDEXED, revision UNINDEXED, text)');
    db.exec('BEGIN');
    const insert=db.prepare('INSERT INTO notes (id,revision,text) VALUES (?,?,?)');
    for(const r of latest.values())insert.run(r.id,r.revision,r.text);
    db.exec('COMMIT');
    const query=db.prepare('SELECT id,revision,text FROM notes WHERE notes MATCH ? ORDER BY rank,id LIMIT 4');
    return {
      count:()=>db.prepare('SELECT count(*) AS count FROM notes').get().count,
      find(phrase,maxBytes,{allowedIds}={}){
        if(typeof phrase!=='string'||!/^[\p{L}\p{N}]+(?: [\p{L}\p{N}]+){0,11}$/u.test(phrase)||phrase.length>120||
          !Number.isSafeInteger(maxBytes)||maxBytes<1||maxBytes>12000)throw Error('Invalid lookup budget or phrase');
        let candidates;
        const needle='"'+phrase+'"';
        if(allowedIds===undefined)candidates=query.all(needle);
        else {
          if(!Array.isArray(allowedIds)||allowedIds.length>32||
            [...allowedIds].some(id=>typeof id!=='string'||!/^[a-z0-9-]{1,40}$/.test(id)))
            throw Error('Invalid approved IDs');
          if(!allowedIds.length)return [];
          const params=allowedIds.map(()=>'?').join(',');
          candidates=db.prepare('SELECT id,revision,text FROM notes WHERE notes MATCH ? AND id IN ('+params+
            ') ORDER BY rank,id LIMIT 4').all(needle,...allowedIds);
        }
        const matches=[];
        for(const row of candidates){
          if(Buffer.byteLength(JSON.stringify([...matches,row]))>maxBytes)break;
          matches.push(row);
        }
        return matches;
      },
      close:()=>db.close()
    };
  }catch(error){db.close();throw error;}
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
  const index=buildIndex(fixtureRecords());
  try{
    const current=index.find('glassriver beacon',12000);
    if(current.length!==1||current[0].revision!==2||index.find('amberriver beacon',12000).length)
      throw Error('Synthetic revision check failed');
    console.log(JSON.stringify({documents:index.count(),found:current.map(({id,revision})=>({id,revision})),
      selectedUtf8Bytes:Buffer.byteLength(JSON.stringify(current)),oldRevisionVisible:false}));
  }finally{index.close();}
}
