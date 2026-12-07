import { performance } from 'node:perf_hooks';
import { planStructuredTool } from '../backend/structuredToolPlanner.js';
import { intactTaskGraph, validateTaskGraph } from '../backend/taskGraph.js';

// Fixed synthetic requests. This compares structural planning, not answer quality.
const prompts = [
  'Convert 250 cm to m','Convert 2 km to m','Convert 2500 g to kg',
  'Convert 2 min to s','Convert 0 m to cm','Convert -2 m to cm',
  'Convert 1 kg to g','Convert 60 s to min','Convert 3 m to km','Convert 50 cm to m',
  'kinetic energy: mass=2 kg, velocity=3 m/s',
  'kinetic energy: mass=0 kg, velocity=3 m/s',
  'kinetic energy: mass=2 kg, velocity=-3 m/s',
  'kinetic energy: mass=1 kg, velocity=10 m/s',
  'x=2 and y=3; x^2+y^2=z','x=0.1 and y=0.2; x^2+y^2=z',
  'x=0 and y=0; x^3+y^3=z','x=2, y=3; x^3+y^3=z',
  'Convert 250 cm to m and fetch current stock prices',
  'Explain why seasons change without inventing sources'
];
const rows=prompts.map((prompt,index)=>{
  const start=performance.now();
  const structured=planStructuredTool(prompt,{physicsEnabled:true});
  const structuredMs=performance.now()-start;
  const fallbackStart=performance.now();
  const intact=intactTaskGraph(prompt,{privateMode:true});
  const intactMs=performance.now()-fallbackStart;
  const selected=structured || intact;
  return {id:index+1,structuredRecognized:!!structured,
    passed:!!structured===(index<18) && validateTaskGraph(selected).valid &&
      selected.tasks[0].purpose===prompt && intact.tasks[0].inputs[0].value===prompt,
    structuredMs:Number(structuredMs.toFixed(3)),intactMs:Number(intactMs.toFixed(3))};
});
console.log(JSON.stringify({scope:'Structural preservation and parser coverage only; no task-family quality claim',
  smallPlanner:'not run; no calibrated admissible planner selected',existingRouterBaseline:'pending',
  llmCalls:0,cloudCalls:0,modelTokens:0,passed:rows.filter(row=>row.passed).length,total:rows.length,rows},null,2));
if(rows.some(row=>!row.passed))process.exitCode=1;
