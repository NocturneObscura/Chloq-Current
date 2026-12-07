import {processIdentity,sameProcess} from '../../backend/processIdentity.js';

// Directly spawned ChildProcess only, never discovery or a bare arbitrary PID.
// Signalling is not termination confirmation. Preserve resources on false.
export async function stopOwnedChild(child,identity,{readIdentity=processIdentity,graceMs=5000,killMs=1000}={}){
  if(!child)return true;
  const exited=()=>child.exitCode!==null||child.signalCode!==null;
  if(exited())return true;
  if(!identity||child.pid!==identity.pid)return false;
  const signal=kind=>{
    if(exited())return true;
    try {if(!sameProcess(identity,readIdentity(child.pid)))return false;return child.kill(kind);}
    catch{return false;}
  };
  const wait=ms=>exited()?Promise.resolve(true):new Promise(resolve=>{
    let timer;const done=()=>{clearTimeout(timer);child.removeListener('exit',done);resolve(exited());};
    child.once('exit',done);timer=setTimeout(done,ms);if(exited())done();
  });
  signal('SIGTERM');if(await wait(graceMs))return true;
  signal('SIGKILL');return wait(killMs);
}
