import fs from 'node:fs';
const read=fs.readFileSync;
fs.readFileSync=function(file,...args){
  if(/^\/proc\/\d+\/stat$/.test(String(file)))throw Error('Fixed synthetic identity observation failure');
  return read.call(this,file,...args);
};
