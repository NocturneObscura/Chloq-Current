const assert = require('node:assert/strict');
const {isSea,getAsset} = require('node:sea');
assert.equal(isSea(),true);
assert.ok(getAsset('node-notices').byteLength>1000);
console.log('WINDOWS_NODE_SEA_BOOTSTRAP_ONLY');
