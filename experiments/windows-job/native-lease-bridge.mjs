import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {createHash,randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {isAbsolute} from 'node:path';
import {attachWindowsLease} from './windows-lease.mjs';
import {CapacityLedger} from '../../backend/capacityLedger.js';

const executable=process.argv[2];
assert.ok(process.platform==='win32'&&executable&&isAbsolute(executable));
const imageSha256=createHash('sha256').update(readFileSync(executable)).digest('hex');
for(const mode of ['normal','stop-before-grant','denied-reservation','bad-image']){
  const ledger=new CapacityLedger(),lease=randomUUID();
  const helper=spawn(executable,['--explicit-lease-fixture',lease],{
    stdio:['pipe','pipe','pipe'],windowsHide:true
  });
  let stderr='';
  helper.stderr.on('data',x=>{stderr=(stderr+String(x)).slice(-400);});
  const exited=new Promise(resolve=>helper.once('close',resolve));
  const control=attachWindowsLease(helper,{lease,imageSha256:mode==='bad-image'?'0'.repeat(64):imageSha256,
    retain:()=>ledger.reserve(lease,500,mode==='denied-reservation'?1200:2000)});
  try {
    const owner=await control.prepared;
    if(mode==='bad-image'){
      assert.equal(owner,null);assert.equal(control.grant(),false);
      assert.equal((await control.drained).release,false);
    }else{
      assert.ok(owner?.pid>0);
      if(mode==='normal'){
        assert.equal(control.grant(),true);
        assert.equal(ledger.reservedRamMb,500);
        assert.equal(await control.publication,true);
        assert.equal(control.current(),owner);
      }else if(mode==='denied-reservation'){
        assert.equal(control.grant(),false);assert.equal(ledger.reservedRamMb,0);
      }
      const drained=control.stop();
      assert.equal(control.current(),null);
      if(mode==='normal')assert.equal(ledger.reservedRamMb,500,'Stop alone cannot release capacity');
      else assert.equal(await control.publication,false);
      const outcome=await drained;
      assert.equal(outcome.release,true);
      if(mode==='normal')assert.equal(ledger.release(lease),true);
      assert.equal(ledger.reservedRamMb,0);
    }
    const code=await exited;
    assert.equal(code,0,stderr);
    console.log(JSON.stringify({leaseBridge:mode,softwareOnly:true,reservedRamMb:ledger.reservedRamMb}));
  }finally{if(!helper.stdin.destroyed)helper.stdin.end();}
}
