import test from 'node:test';
import assert from 'node:assert/strict';
import {parseMemoryPressure,parsePagingCounters,parseSwapDevices,parseZramMemory} from '../backend/memoryTelemetry.js';
test('paging telemetry rejects unavailable counters rather than reporting healthy zero',()=>{
  assert.equal(parseMemoryPressure(null),null);
  const text='some avg10=0.00 avg60=0.02 avg300=0.01 total=20\nfull avg10=0.00 avg60=0.01 avg300=0.00 total=10\n';
  assert.equal(parseMemoryPressure(text).some.totalMicroseconds,20);
  assert.equal(parseMemoryPressure(text.replace('0.02','101')),null);
  assert.equal(parseMemoryPressure(text.replace('total=20','total=999999999999999999999')),null);
  assert.equal(parsePagingCounters('pswpin 12\npswpout 0\n').pswpin,12);
  assert.equal(parsePagingCounters('').pgmajfault,null);
});
test('zram allocation accounts for overhead and cannot be credited again as RAM',()=>{
  const result=parseZramMemory('4096 1024 2048 0 4096 0 0 0 0');
  assert.equal(result.physicalRatio,2);assert.equal(result.allocatedBytes,2048);
  assert.equal(parseZramMemory('0 0 0').physicalRatio,null);
  for(const text of [null,'','1 2','1 -2 3','4096 2048 1024','1 1 999999999999999999999'])
    assert.equal(parseZramMemory(text),null);
});
test('swap telemetry redacts paths and never calls disk swap physical RAM',()=>{
  const rows=parseSwapDevices('Filename Type Size Used Priority\n/dev/zram0 partition 4096 1000 100\n/dev/dm-0 partition 4096 0 10\n/private/example file 4096 1 -2\n');
  assert.deepEqual(rows.map(r=>r.kind),['zram','device_mapper','other']);
  assert.ok(!JSON.stringify(rows).includes('private'));
  assert.equal(parseSwapDevices('bad'),null);
  assert.equal(parseSwapDevices('Filename Type Size Used Priority\n/dev/zram0 partition 1 2 100\n'),null);
  assert.deepEqual(parseSwapDevices('Filename Type Size Used Priority\n'),[]);
});
