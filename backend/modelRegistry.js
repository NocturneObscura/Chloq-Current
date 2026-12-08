import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { hardwareAdmission } from './admission.js';
import {resolveModelAssets} from './modelAssets.js';
import {observeOwnedRuntime} from './runtimeObservation.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(__dirname, '..');
const registryPath = path.join(__dirname, 'models.json');

export function getModelRegistry() {
  return JSON.parse(fs.readFileSync(registryPath, 'utf8'));
}

// Match the verifier's file type policy without claiming content integrity.
function registeredFileStats(file) {
  try {
    const stat=fs.lstatSync(file);
    return stat.isFile()&&stat.nlink===1?stat:null;
  } catch(error) {
    if(error.code==='ENOENT'||error.code==='ENOTDIR')return null;
    throw error; // An I/O failure is not evidence that the model is missing.
  }
}

export function getModelStatus() {
  const registry = getModelRegistry();
  const assets=resolveModelAssets({registry,projectRoot});
  const tiers = Object.fromEntries(Object.entries(assets.tiers).map(([tier, model]) => {
    const absolutePath = model.path;
    const partialPath = `${absolutePath}.part`;
    const companionPaths = model.companionPaths;
    const primary=registeredFileStats(absolutePath);
    const complete=Boolean(primary)&&companionPaths.every(item=>registeredFileStats(item)!==null);
    const partial=complete?null:registeredFileStats(partialPath);
    const sizeBytes=complete?primary.size:partial?.size??0;
    return [tier, {
      ...model,
      path: absolutePath,
      state: complete ? 'ready' : partial ? 'downloading' : 'missing',
      sizeBytes,
      companionPaths
    }];
  }));
  return { runtime: assets.runtime,modelDir:assets.modelDir,tiers };
}

export function getResidentTier(status = getModelStatus()) {
  return observeOwnedRuntime({root:projectRoot,status})?.tier??null;
}

export function eligibleForMicroTier(task) {
  const complexity = task.complexity ?? task.original_complexity;
  return Number.isFinite(complexity) && complexity >= 0 && complexity < 30
    && ['simple_qa', 'formatting'].includes(task.reasoning_type)
    && !task.needs_web && !(task.depends_on?.length) && !task.partialInput
    && typeof task.description === 'string' && task.description.length <= 1000;
}

export function preferredTierForTask(task) {
  const complexity = task.complexity ?? task.original_complexity;
  // Unknown/malformed difficulty is not zero or a high-tier classification.
  // This default does not assert capability; readiness and admission still apply.
  if(!Number.isFinite(complexity)||complexity<0||complexity>100)return '3B';
  const type = task.reasoning_type || 'general';
  // Restrict the unbenchmarked micro tier to short, independent text work.
  if (eligibleForMicroTier(task)) return '1B';
  if (['formatting', 'summarization', 'extraction', 'research_lookup'].includes(type) || complexity < 40) {
    return '3B';
  }
  if (complexity < 52 && !['simple_code', 'complex_coding', 'coding', 'analysis'].includes(type)) {
    return '4B';
  }
  if (['simple_code', 'coding', 'analysis'].includes(type) || complexity < 70) {
    return '7B';
  }
  if (complexity < 92 || !['complex_reasoning', 'complex_math', 'deep_comparison', 'complex_coding', 'prediction'].includes(type)) {
    return '8B';
  }
  return '9B';
}

export function modelMemoryAdmission(tier, model, metrics = {}) {
  const availableMb = Number(metrics.ram_available_mb ?? metrics.ram_free_mb ?? metrics.availableMb ?? 0);
  const swapFreeMb = Number(metrics.swap_free_mb ?? metrics.swapFreeMb ?? 0);
  const residentMb = model?.estimatedResidentMb;
  const validEstimate = Number.isFinite(residentMb) && residentMb > 0;
  const requiredMb = validEstimate ? residentMb + 1200 : null;
  // Logical free zram is RAM-backed; it is not additional physical capacity.
  return { admitted: validEstimate && Number.isFinite(requiredMb) && Number.isFinite(availableMb)
    && availableMb >= requiredMb, requiredMb, availableMb, swapFreeMb, safeSwapMb: 0 };
}

export function selectAvailableModel(task, metrics = {}, options = {}) {
  const status = getModelStatus();
  const residentTier = getResidentTier(status);
  if (!hardwareAdmission(metrics).admitted) return { preferredTier: preferredTierForTask(task), selectedTier: null, model: null };
  const preferredTier = preferredTierForTask(task);
  if (preferredTier === '9B' && options.allow9B !== true)
    return { preferredTier, selectedTier: null, model: null };
  // Availability/RAM is not evidence that another tier preserves task ability.
  // Retain only the existing unpinned micro exception, visibly unqualified.
  const fallbackOrder = preferredTier === '1B' && task.selected_model == null
    ? ['1B', '3B'] : [preferredTier];
  const selected = (tier,model) => ({ preferredTier, selectedTier: tier, model,
    ...(tier !== preferredTier ? {policyException:'legacy_unpinned_micro_to_3b_unqualified'} : {}) });
  for (const tier of fallbackOrder) {
    const model = status.tiers[tier];
    if (!model || model.state !== 'ready' || (task.selected_model != null && task.selected_model !== model.id)) continue;
    if (tier === residentTier && Number(metrics.ram_available_mb ?? metrics.ram_free_mb) >= (model.estimatedTaskMb || 600) + 900) return selected(tier,model);
    // Preserve at least 900 MB for the OS and server. The runtime performs a
    // second check immediately before loading because this plan may go stale.
    if (!modelMemoryAdmission(tier, model, metrics).admitted) continue;
    return selected(tier,model);
  }

  return { preferredTier, selectedTier: null, model: null };
}
