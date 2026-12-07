import {AsyncResource} from 'node:async_hooks';

export class LocalScheduler {
  constructor({idleMs=120000,onIdle=async()=>{},maxPending=16}={}) {
    this.queue=[];this.active=null;this.pending=0;
    this.idleMs=idleMs;this.onIdle=onIdle;this.timer=null;this.maxPending=maxPending;
  }

  run(work,cleanup=false,{signal}={}) {
    if(signal?.aborted)return Promise.reject(signal.reason||new Error('Local work cancelled'));
    if(!cleanup&&this.pending>=this.maxPending)return Promise.reject(new Error('Local inference queue is full; retry later'));
    clearTimeout(this.timer);this.timer=null;this.pending++;
    return new Promise((resolve,reject)=>{
      // Queue handoff must never inherit the preceding caller's privacy/memory scope.
      const resource=new AsyncResource('CHLOQ_LOCAL_WORK');
      const entry={work,cleanup,signal,resolve,reject,resource,started:false,cancel:null};
      entry.cancel=()=>{
        reject(signal.reason||new Error('Local work cancelled'));
        if(entry.started)return; // Active cleanup still owns its slot.
        const index=this.queue.indexOf(entry);
        if(index<0)return;
        this.queue.splice(index,1);this.pending--;signal.removeEventListener('abort',entry.cancel);
        entry.work=null;resource.runInAsyncScope(()=>this.scheduleIdle(cleanup));resource.emitDestroy();
      };
      this.queue.push(entry);signal?.addEventListener('abort',entry.cancel,{once:true});
      if(signal?.aborted)entry.cancel();
      queueMicrotask(()=>this.drain());
    });
  }

  drain() {
    if(this.active||!this.queue.length)return;
    const entry=this.queue.shift();entry.started=true;this.active=entry;
    entry.resource.runInAsyncScope(async()=>{
      try {
        if(entry.signal?.aborted)throw entry.signal.reason||new Error('Local work cancelled');
        entry.resolve(await entry.work());
      }catch(error){entry.reject(error);}
      finally{
        entry.signal?.removeEventListener('abort',entry.cancel);
        entry.work=null;this.active=null;this.pending--;
        this.scheduleIdle(entry.cleanup);entry.resource.emitDestroy();this.drain();
      }
    });
  }

  scheduleIdle(cleanup) {
    if(cleanup||this.pending!==0)return;
    clearTimeout(this.timer);
    this.timer=setTimeout(()=>{
      if(this.pending===0)this.run(this.onIdle,true).catch(()=>{});
    },this.idleMs);
    this.timer.unref?.();
  }
}
