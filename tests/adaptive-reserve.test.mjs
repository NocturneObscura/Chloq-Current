import test from 'node:test';
import assert from 'node:assert/strict';
import { BackgroundMemoryWindow } from '../backend/adaptiveReserve.js';
test('adaptive reserve preserves OS floor and excludes own allocations', () => {
  const window = new BackgroundMemoryWindow();
  assert.equal(window.reserve().reserveMb, 1500);
  for (const [timestamp,availableMb] of [[1,4000],[2,3900],[3,3800],[4,3850]]) window.observe({timestamp,availableMb,totalMb:8000,chloqBusy:false});
  assert.equal(window.reserve({nowMs:4}).reserveMb, 1000);
  window.observe({timestamp:5,availableMb:1500,totalMb:8000,chloqBusy:true});
  window.observe({timestamp:6,availableMb:1400,totalMb:8000,chloqBusy:false});
  assert.equal(window.reserve({nowMs:6}).backgroundBurstMb, 100);
  assert.equal(window.reserve({totalMb:8000,explicitPercent:20,nowMs:6}).reserveMb,1600);
  assert.equal(window.reserve({totalMb:8000,explicitPercent:NaN}).valid,false);
});
test('expired measurements return to conservative fallback', () => {
  const window = new BackgroundMemoryWindow({windowMs:10});
  for(let timestamp=1;timestamp<=4;timestamp++)window.observe({timestamp,availableMb:4000-timestamp,totalMb:8000,chloqBusy:false});
  window.observe({timestamp:100,availableMb:3900,totalMb:8000,chloqBusy:false});
  assert.equal(window.reserve({nowMs:100}).measurementStatus,'conservative_fallback');
  const stale = new BackgroundMemoryWindow({windowMs:10});
  for(let timestamp=1;timestamp<=4;timestamp++)stale.observe({timestamp,availableMb:4000-timestamp,totalMb:8000,chloqBusy:false});
  assert.equal(stale.reserve({nowMs:4}).measurementStatus,'observed_background');
  assert.equal(stale.reserve({nowMs:100}).measurementStatus,'conservative_fallback');
});
