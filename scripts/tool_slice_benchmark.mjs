import { performance } from 'node:perf_hooks';
import { executeToolGraph } from '../backend/graphExecutor.js';

// Fixed directional suite. No LLM, cloud, network or private/user data.
const cases = [
  ['integer-square','exact_power_sum',{x:'2',y:'3',exponent:2},'13'],
  ['decimal-square','exact_power_sum',{x:'0.1',y:'0.2',exponent:2},'0.05'],
  ['zero','exact_power_sum',{x:'0',y:'0',exponent:2},'0'],
  ['cube','exact_power_sum',{x:'2',y:'3',exponent:3},'35'],
  ['decimal-add','exact_power_sum',{x:'1.25',y:'2.5',exponent:1},'3.75'],
  ['large-integer','exact_power_sum',{x:'100',y:'200',exponent:2},'50000'],
  ['length','unit_conversion',{value:250,from:'cm',to:'m'},2.5],
  ['distance','unit_conversion',{value:2,from:'km',to:'m'},2000],
  ['mass','unit_conversion',{value:2500,from:'g',to:'kg'},2.5],
  ['time','unit_conversion',{value:2,from:'min',to:'s'},120],
  ['zero-distance','unit_conversion',{value:0,from:'m',to:'cm'},0],
  ['negative-length','unit_conversion',{value:-2,from:'m',to:'cm'},-200],
  ['energy','kinetic_energy',{mass:{value:2,unit:'kg'},velocity:{value:3,unit:'m/s'}},9],
  ['zero-energy','kinetic_energy',{mass:{value:0,unit:'kg'},velocity:{value:3,unit:'m/s'}},0],
  ['negative-velocity','kinetic_energy',{mass:{value:2,unit:'kg'},velocity:{value:-3,unit:'m/s'}},9],
  ['unit-mismatch','unit_conversion',{value:2,from:'kg',to:'s'},null],
  ['unsupported-unit','unit_conversion',{value:2,from:'C',to:'K'},null],
  ['missing-operand','exact_power_sum',{x:'2',exponent:2},null],
  ['invalid-exponent','exact_power_sum',{x:'2',y:'3',exponent:0},null],
  ['physics-unit-mismatch','kinetic_energy',{mass:{value:2,unit:'g'},velocity:{value:3,unit:'m/s'}},null]
];
const rows=[];
for(const [id,toolId,values,expected] of cases){
  const start=performance.now();
  const graph={version:1,tasks:[{id,purpose:id,toolId,dependencies:[],outputs:['value','unit'],evidenceRequirements:[],permittedExecutors:['tool'],
    inputs:Object.entries(values).map(([name,value])=>({name,value,origin:'user'}))}]};
  const result=executeToolGraph(graph,{enabled:true,physicsEnabled:true,availableRamMb:2048,privateMode:true});
  const actual=result.results[id];
  const passed=expected===null ? actual.executionStatus==='failed' && actual.verdict==='insufficient_evidence' : actual.outputs?.value===expected;
  rows.push({id,passed,executionStatus:actual.executionStatus,verdict:actual.verdict,durationMs:Number((performance.now()-start).toFixed(3))});
}
console.log(JSON.stringify({scope:'Fixed tools-only directional suite; not model or frontier evaluation',baselineComparison:'pending',
  localLlmCalls:0,cloudCalls:0,modelTokens:0,cases:rows,passed:rows.filter(row=>row.passed).length,total:rows.length},null,2));
if(rows.some(row=>!row.passed))process.exitCode=1;
