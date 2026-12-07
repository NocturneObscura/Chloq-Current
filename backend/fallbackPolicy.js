import {routeTask} from './routingAlgorithm.js';
import {preferredTierForTask} from './modelRegistry.js';

const knownLightTasks=new Set(['simple_qa','formatting','summarization','extraction',
  'translation','list_generation','research_lookup','simple_code','general']);

// Existing routing/tier heuristics are vetoes, not model-quality certification.
// A provider outage cannot erase a cloud-only or explicitly selected model need.
export function localFallbackEligibility(task,{registry,modelId}={}) {
  const refuse=reason=>({eligible:false,reason});
  if(!task||!Number.isFinite(task.complexity)||task.complexity<0||task.complexity>100
    ||!knownLightTasks.has(task.reasoning_type))return refuse('unknown_task_capability');
  if(task.hub_hint!=null&&!['local','cloud'].includes(task.hub_hint))return refuse('unknown_hub_requirement');
  if(typeof task.needs_web!=='boolean')return refuse('unknown_web_requirement');
  if(typeof modelId!=='string'||!registry?.tiers?.['3B']?.id||registry.tiers['3B'].id!==modelId)
    return refuse('incompatible_light_worker');
  if(task.selected_model!=null&&task.selected_model!==modelId)return refuse('explicit_model_requirement');
  if(routeTask(task,1,Boolean(task.imageData))!=='local')return refuse('cloud_required');
  if(!['1B','3B'].includes(preferredTierForTask(task)))return refuse('heavier_tier_required');
  return {eligible:true,reason:'existing_light_policy_only'};
}
