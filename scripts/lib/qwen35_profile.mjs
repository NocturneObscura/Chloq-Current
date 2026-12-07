import {trialProfile} from './trial_profile.mjs';
import {deriveExecutionBudget} from '../../backend/executionBudget.js';
export const qwen35Artifact=Object.freeze({
  path:'/run/media/nocturneobscura/Excalibur/chloq-model-experiments/qwen3.5-2b-q4-k-m/model.gguf',
  bytes:1396198496,
  sha256:'57a1085840f497d764a7fc5d346922dbde961efb54cc792ea81d694fd846a1d8',
  revision:'7d26695454df6de5fbcce2e58681e62dae06ce43'
});
export const qwen35SsdPath='/home/nocturneobscura/Chloq/models/experimental/qwen3.5-2b-q4-k-m.gguf';
// Single experimental non-thinking text configuration, never production routing.
export const qwen35Sampler=Object.freeze(['--jinja','--chat-template-kwargs','{"enable_thinking":false}',
  '--reasoning','off','--temp','1','--top-p','1','--top-k','20','--min-p','0',
  '--presence-penalty','2','--repeat-penalty','1']);
export const qwen35ThinkingSampler=Object.freeze(['--jinja','--chat-template-kwargs','{"enable_thinking":true}',
  '--reasoning','on','--reasoning-budget','128','--temp','1','--top-p','0.95',
  '--top-k','20','--min-p','0','--presence-penalty','1.5','--repeat-penalty','1']);
export const qwen35ExtendedThinkingSampler=Object.freeze(qwen35ThinkingSampler.map(value=>value==='128'?'256':value));
export function qwen35ThinkingBudget(remainingMs,{extended=false}={}){
  // Single non-thinking fixture rates, derated25%; transfer to thinking is
  // unvalidated. This bounds an experiment, not a capability/time guarantee.
  return {...deriveExecutionBudget({promptTokens:128,maxTokens:extended?512:384,
    promptTokensPerSecond:24.46*.75,generationTokensPerSecond:9.21*.75,
    loadMs:30000,marginMs:20000,remainingMs}),
    measurementStatus:'single_non_thinking_fixture_estimate'};
}
const pilotCases=Object.freeze([2,7,15,16,24,28,35,39,42,48]);
export function qwen35PilotBudget(remainingMs){
  return {...deriveExecutionBudget({promptTokens:128,maxTokens:512,
    promptTokensPerSecond:24.65*.75,generationTokensPerSecond:8.75*.75,
    loadMs:30000,marginMs:20000,remainingMs}),
    measurementStatus:'four_seen_extended_repeats_minimum_rates'};
}
export function qwen35Profile(args){
  const ssd=Array.isArray(args)&&args.length===7&&args[5]==='--storage=ssd';
  const extendedThinking=ssd&&args[4]==='--thinking=extended';
  const thinking=Array.isArray(args)&&(args.length===6||ssd)&&(args[4]==='--thinking=bounded'||extendedThinking);
  const officialPilot=extendedThinking&&args.at(-1)==='--runtime=official-b11200-qwen35-pilot'
    &&pilotCases.some(n=>args[3]===`--case=${n}`);
  const officialDiagnostic=officialPilot||(Array.isArray(args)&&(args.length===5||thinking)
    &&args.at(-1)==='--runtime=official-b11200'&&args[3]==='--case=1');
  if(!Array.isArray(args)||!(args.length===4||officialDiagnostic)||!['--check','--run'].includes(args[0])
    ||args[1]!=='QWEN35'||args[2]!=='--cap=1536'||!/^--case=(?:[1-9]|[1-4][0-9]|50)$/.test(args[3]))
    throw Error('Use --check or --run QWEN35 --cap=1536 --case=1..50');
  return {...trialProfile([args[0],'QWEN17','--cap=1536',args[3],'--output=256']),
    tier:'QWEN35',officialDiagnostic,officialPilot,thinking,extendedThinking,storage:ssd?'SSD':'USB',contextTokens:1024};
}
