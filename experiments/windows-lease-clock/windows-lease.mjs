import {elapsedBudget} from './elapsedBudget.js';

const FIELDS={
  prepared:['event','lease','pid','creationTicks','imageSha256','originalHandle','jobMember','suspended','grantNonce'],
  published:['event','lease','pid','creationTicks','fixtureReady'],
  drained:['event','lease','pid','creationTicks','originalHandleSignaled','activeProcesses','reason']
};
const MAX=1024;
const DECODER=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true});

// Experimental adapter for a private, already-spawned, pinned inert Windows
// helper. No PID discovery, model authorization, platform enablement or kill.
// A failed or missing cleanup receipt cannot release the host's reservation.
export function attachWindowsLease(helper,{lease,imageSha256,retain,timeoutMs=16000,
  requireNativeClock=false,windowsInterruptTicks}={}){
  if(typeof lease!=='string'||!(/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/).test(lease)||
     typeof imageSha256!=='string'||!(/^[a-f0-9]{64}$/).test(imageSha256)||
     typeof retain!=='function'||typeof requireNativeClock!=='boolean'||!Number.isSafeInteger(timeoutMs)||timeoutMs<1||timeoutMs>25000)
    throw new TypeError('Invalid Windows lease inputs');
  const input=helper?.stdin,output=helper?.stdout;
  let givePrepared,givePublication,giveDrained;
  const prepared=new Promise(resolve=>{givePrepared=resolve;});
  const publication=new Promise(resolve=>{givePublication=resolve;});
  const drained=new Promise(resolve=>{giveDrained=resolve;});
  let phase='awaiting', original, nonce, stopping=false, eof=false, closed=false, cleanExit=false, terminal=false;
  let used=0,total=0,matchingDrainFrame=false,terminalEvidence;
  const bytes=Buffer.alloc(MAX);
  // Opt-in only: callers must bind this to trusted native interrupt time.
  // Missing input stays unavailable rather than falling back to performance.now.
  const budget=elapsedBudget(timeoutMs,{platform:'win32',
    windowsInterruptTicks:requireNativeClock?(windowsInterruptTicks??null):undefined});
  const timer=setTimeout(()=>finish(false,'deadline'),timeoutMs);
  function evidence(){
    return terminalEvidence??Object.freeze({
      original:original??null,matchingDrainFrame,cleanEof:eof&&used===0,
      normalHelperExit:cleanExit,normalHelperClose:closed
    });
  }
  function finish(release,reason){
    if(terminal)return;
    terminalEvidence=evidence();
    terminal=true;phase='terminal';nonce=null;clearTimeout(timer);
    if(!release&&!input?.destroyed)input?.end();
    givePrepared(null);givePublication(false);
    giveDrained(Object.freeze({release,reason}));
  }
  function within(){
    if(!terminal){
      const state=budget.status();
      if(state.error)finish(false,state.error==='REQUEST_CLOCK_UNAVAILABLE'?'clock-unavailable':'deadline');
    }
    return !terminal;
  }
  function send(text){
    if(!within()||!input||input.destroyed||input.writableEnded){finish(false,'control-unavailable');return false;}
    try{input.write(text,'ascii',error=>{if(error)finish(false,'control-error');});return true;}
    catch{finish(false,'control-error');return false;}
  }
  function frame(){
    const end=used>0&&bytes[used-1]===13?used-1:used;
    const text=DECODER.decode(bytes.subarray(0,end)),row=JSON.parse(text);
    used=0;
    const keys=FIELDS[row?.event];
    if(!Array.isArray(keys)||JSON.stringify(row)!==text||Object.keys(row).length!==keys.length||
      !keys.every(k=>Object.hasOwn(row,k))||row.lease!==lease)throw Error('invalid Windows lease frame');
    if(phase==='awaiting'&&row.event==='prepared'&&row.imageSha256===imageSha256&&row.originalHandle===true&&
        row.jobMember===true&&row.suspended===true&&typeof row.grantNonce==='string'&&/^[a-f0-9]{32}$/.test(row.grantNonce)&&
        Number.isSafeInteger(row.pid)&&row.pid>0&&row.pid<=0xffffffff&&typeof row.creationTicks==='string'&&
        /^[1-9][0-9]{0,19}$/.test(row.creationTicks)&&BigInt(row.creationTicks)<=0xffffffffffffffffn){
      original=Object.freeze({pid:row.pid,creationTicks:row.creationTicks});
      nonce=row.grantNonce;phase='prepared';givePrepared(original);return;
    }
    if(!original||row.pid!==original.pid||row.creationTicks!==original.creationTicks)throw Error('wrong original');
    if(phase==='granted'&&row.event==='published'&&row.fixtureReady===true){
      phase='live';givePublication(!stopping);return;
    }
    if(['prepared','granted','live'].includes(phase)&&row.event==='drained'&&row.originalHandleSignaled===true&&
      row.activeProcesses===0&&['stop','eof','invalid','transport','timeout'].includes(row.reason)){
      phase='reported';nonce=null;matchingDrainFrame=true;givePublication(false);return;
    }
    throw Error('unexpected Windows lease transition');
  }
  function validateEnd(){
    if(within()&&closed&&eof)finish(phase==='reported'&&used===0,phase==='reported'&&used===0?'confirmed':'unconfirmed-drain');
  }
  helper?.on('error',()=>finish(false,'helper-error'));
  input?.on('error',()=>finish(false,'control-error'));
  output?.on('error',()=>finish(false,'transport-error'));
  if(!Number.isSafeInteger(helper?.pid)||helper.pid<=0||helper.exitCode!==null||helper.signalCode!==null||
     !input||!output||output.destroyed||output.readableDidRead||output.readableEnded)finish(false,'unverified-helper');
  else {
    output.on('data',chunk=>{
      if(!within())return;
      try{
        if(!Buffer.isBuffer(chunk)||(total+=chunk.length)>3*(MAX+1))throw Error('oversized stream');
        for(const byte of chunk){
          if(phase==='reported')throw Error('extra data after drain');
          if(byte===10)frame();
          else {if(used===MAX)throw Error('oversized frame');bytes[used++]=byte;}
        }
      }catch{finish(false,'invalid-receipt');}
    });
    output.once('end',()=>{eof=true;validateEnd();});
    output.once('close',()=>{if(!eof)finish(false,'missing-eof');});
    helper.once('exit',(code,signal)=>{
      if(code!==0||signal!==null)return finish(false,'unclean-helper-exit');
      cleanExit=true;
    });
    helper.once('close',(code,signal)=>{
      if(!cleanExit||code!==0||signal!==null)return finish(false,'unclean-helper-close');
      closed=true;validateEnd();
    });
    within();
  }
  // Publication is a wake signal, not an authorization. Signaling cannot be
  // undone, so a consumer must synchronously recheck current() before use.
  // Diagnostic snapshot only. Even matching frames are not a release decision.
  return Object.freeze({prepared,publication,drained,evidence,
    current:()=>within()&&phase==='live'&&!stopping?original:null,
    grant(){
      if(!within()||phase!=='prepared'||stopping)return false;
      // Lock before calling the admission owner, even if it synchronously re-enters.
      phase='claiming';
      let held=false;
      try{held=retain(original)===true;}catch{}
      if(terminal||phase!=='claiming')return false;
      if(!held||stopping){phase='prepared';return false;}
      phase='granted';
      const command='G'+nonce;
      nonce=null;
      return send(command);
    },
    stop(){
      if(!within()||stopping||phase==='reported')return drained;
      stopping=true;givePublication(false);send('S');return drained;
    }
  });
}
