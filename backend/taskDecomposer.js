import {PLANNER_REASONING_TYPES} from './planningResponse.js';
import {assertProjectMemoryCurrent,isProjectMemoryError} from './projectMemoryContext.js';
import {validateConversationHistory} from './conversationContext.js';
import {hasPrivateMarker,isPrivateExecution} from './privacyBoundary.js';
import { getConfig } from './config.js';
import {invokeModel} from './modelInvocation.js';

const config = getConfig();

const timeoutMs = config.ollama?.timeoutMs || 30000;
// Model declarations must match the contract in its system prompt. Unknown
// capability is an intact-task fallback, not a measured difficulty category.
const plannerReasoningTypes=new Set(PLANNER_REASONING_TYPES);

// ============================================================================
// LOCAL AI CAPABILITY PROFILE
// What a local 2B-9B model is HONESTLY good and bad at.
// This is the core knowledge that drives intelligent routing.
// ============================================================================
const LOCAL_AI_STRENGTHS = [
  'summarization', 'formatting', 'extraction', 'simple_qa',
  'classification', 'translation', 'rewriting', 'basic_explanation',
  'list_generation', 'text_cleanup'
];

const LOCAL_AI_WEAKNESSES = [
  'current_events',    // Cannot know anything after training cutoff
  'prediction',        // Cannot forecast future events or prices
  'research',          // Cannot access databases, papers, or web
  'live_data',         // Cannot fetch real-time data (stocks, weather)
  'complex_math',      // Struggles with multi-step proofs and derivations
  'complex_coding',    // Can do simple scripts, not full systems
  'creative_long',     // Short creative is ok, long-form novels struggle
  'citation',          // Cannot provide real citations or references
  'comparison_deep'    // Shallow comparisons ok, deep analysis needs cloud
];

// ============================================================================
// SIGNAL DETECTION — Analyzes prompt for routing-relevant signals
// ============================================================================
function analyzePromptSignals(prompt) {
  const lower = prompt.toLowerCase();
  const words = lower.split(/\s+/);
  const wordCount = words.length;

  return {
    // Cloud-forcing signals (local AI CANNOT do these well)
    needsCurrentInfo: /\b(current|latest|recent|2024|2025|2026|today|right now|this year|this month|this week|up to date|real.?time)\b/.test(lower),
    needsPrediction: /\b(predict|forecast|future|will .{0,20} (be(?! able)|go|become|happen)|projection|outlook|upcoming|trajectory|what will)\b/.test(lower),
    needsResearch: /\b(research|study|investigate|comprehensive|in.depth|deep dive|thorough|scholarly|academic|literature)\b/.test(lower),
    needsLiveData: /\b(stock price|market|weather|news|score|live|real.?time data|current (price|value|rate|status))\b/.test(lower),
    needsCitation: /\b(cite|citation|reference|source|according to|peer.reviewed|journal|paper)\b/.test(lower),
    needsComplexMath: /\b(derive|proof|theorem|integral|differential|equation|matrix|eigenvalue|calculate .{0,30} (using|with|formula))\b/.test(lower),
    needsComplexCode: /\b(build (a|an|the) (app|system|platform|api|server|database)|implement .{0,20} (system|architecture|framework)|full.stack|microservice)\b/.test(lower),

    // Local-friendly signals (local AI handles these WELL)
    isSummarization: /\b(summarize|summary|brief|short version|tl;?dr|recap|overview|gist|condense)\b/.test(lower),
    isExtraction: /\b(extract|find|identify|locate|pick out|pull out|list the|name the|what are the)\b/.test(lower),
    isFormatting: /\b(format|organize|table|bullet|structure|rewrite|rephrase|restructure|clean up|markdown)\b/.test(lower),
    isSimpleQA: wordCount < 15 && /\?$/.test(prompt.trim()) && !/\b(predict|future|current|latest|why does|how does .{10,})\b/.test(lower),
    isSimpleExplanation: /\b(what is|define|explain simply|eli5|in simple terms|what does .{1,20} mean)\b/.test(lower) && wordCount < 25,
    isTranslation: /\b(translate|in (spanish|french|german|hindi|japanese|chinese|arabic|korean))\b/.test(lower),
    isListGeneration: /\b(list|enumerate|give me .{0,10} (examples|ideas|tips|steps|ways))\b/.test(lower),
    isSimpleCode: /\b(write a (function|script|snippet)|simple (code|script|program)|how to .{0,20} in (python|javascript|java|c\+\+))\b/.test(lower) && wordCount < 30,

    // Complexity multipliers
    isMultiPart: /\b(and then|and also|additionally|furthermore|also|plus|as well as)\b/.test(lower) || (lower.match(/\band\b/g) || []).length >= 2,
    hasMultipleSentences: prompt.split(/[.!?]+/).filter(s => s.trim().length > 5).length >= 2,
    isLongPrompt: wordCount > 50,
    wordCount,
  };
}

// ============================================================================
// TASK TYPE CLASSIFIER — Determines what kind of task a text segment is
// ============================================================================
function classifySegment(text, globalSignals) {
  const lower = text.toLowerCase();

  // Check cloud-forcing conditions first (honest about local limits)
  if (/\b(predict|forecast|future|will .{0,15}(be(?! able)|go|become)|trajectory|outlook|projection)\b/.test(lower)) {
    return { type: 'prediction', hub_hint: 'cloud', base_complexity: 88 };
  }
  if (/\b(current|latest|recent|real.?time|this year|2024|2025|2026|today|live|up to date)\b/.test(lower) && /\b(price|stock|market|data|situation|status|news|event|plan)\b/.test(lower)) {
    return { type: 'live_data', hub_hint: 'cloud', base_complexity: 85 };
  }
  // FIX: Split research into two tiers:
  //   research_lookup — simple fact retrieval → 3B + web (local)
  //   research        — deep analysis/investigation → cloud
  const isResearchKeyword = /\b(research|investigate|comprehensive|in.depth|thorough|analyze .{0,20}(impact|effect|implication|trend))\b/.test(lower);
  if (isResearchKeyword) {
    const wordCount = lower.split(/\s+/).length;
    const hasDepthIndicators = /\b(comprehensive|in.depth|thorough|deep dive|scholarly|academic|detailed analysis|systematic|extensive)\b/.test(lower);
    if (!hasDepthIndicators && wordCount < 25) {
      // Simple lookup — 3B + web can handle this locally
      return { type: 'research_lookup', hub_hint: 'local', base_complexity: 35, needs_web: true };
    }
    // Deep research — needs cloud reasoning
    return { type: 'research', hub_hint: 'cloud', base_complexity: 82 };
  }
  if (/\b(how .{0,10}(plan|strategy|roadmap|vision|moving forward)|forward.looking|strategic)\b/.test(lower)) {
    return { type: 'research', hub_hint: 'cloud', base_complexity: 80 };
  }
  if (/\b(compare|contrast|versus|vs\.?|pros and cons|trade.?off|advantage|disadvantage)\b/.test(lower) && lower.split(/\s+/).length > 15) {
    return { type: 'deep_comparison', hub_hint: 'cloud', base_complexity: 75 };
  }
  if (/\b(why does|why do|why is|how does|how do|explain .{0,10}(mechanism|process|theory|concept))\b/.test(lower) && lower.split(/\s+/).length > 20) {
    return { type: 'complex_reasoning', hub_hint: 'cloud', base_complexity: 72 };
  }
  if (/\b(write|create|generate|draft|compose) .{0,15}(essay|article|report|analysis|paper|story|blog)\b/.test(lower)) {
    return { type: 'creative_long', hub_hint: 'cloud', base_complexity: 70 };
  }
  if (/\b(build|implement|develop|create) .{0,15}(app|system|platform|api|server|website)\b/.test(lower)) {
    return { type: 'complex_coding', hub_hint: 'cloud', base_complexity: 78 };
  }
  if (/\b(derive|prove|theorem|integral|differential|eigenvalue)\b/.test(lower)) {
    return { type: 'complex_math', hub_hint: 'cloud', base_complexity: 85 };
  }

  // Local-friendly tasks (honest about what local CAN do)
  if (/\b(summarize|summary|recap|overview|condense|gist|tl;?dr)\b/.test(lower)) {
    return { type: 'summarization', hub_hint: 'local', base_complexity: 20 };
  }
  if (/\b(extract|find|identify|locate|pick out|pull out)\b/.test(lower)) {
    return { type: 'extraction', hub_hint: 'local', base_complexity: 22 };
  }
  if (/\b(format|organize|table|bullet|structure|rewrite|rephrase|restructure|clean up)\b/.test(lower)) {
    return { type: 'formatting', hub_hint: 'local', base_complexity: 18 };
  }
  if (/\b(translate|in (spanish|french|german|hindi|japanese|chinese))\b/.test(lower)) {
    return { type: 'translation', hub_hint: 'local', base_complexity: 25 };
  }
  // simple_code MUST come before list_generation — "sort a list" has "list" which falsely triggers list_generation
  if (/\b(write a (function|script|snippet|program|class|module)|simple (code|script)|code (for|to|that)|implement a?)\b/.test(lower) && lower.split(/\s+/).length < 30) {
    return { type: 'simple_code', hub_hint: 'local', base_complexity: 35 };
  }
  if (/\b(list|enumerate|give me|name|what are)\b/.test(lower) && lower.split(/\s+/).length < 20) {
    return { type: 'list_generation', hub_hint: 'local', base_complexity: 28 };
  }
  if (/\b(what is|define|what does .{1,20} mean|explain simply|eli5)\b/.test(lower) && lower.split(/\s+/).length < 25) {
    return { type: 'simple_qa', hub_hint: 'local', base_complexity: 15 };
  }

  // Default: mid-range — use global signals to decide
  let base = 50;
  if (globalSignals.needsCurrentInfo || globalSignals.needsLiveData) base = 82;
  else if (globalSignals.needsPrediction) base = 88;
  else if (globalSignals.needsResearch) base = 78;
  else if (globalSignals.isLongPrompt) base = 60;
  else if (globalSignals.wordCount < 15) base = 30;

  return {
    type: base >= 70 ? 'reasoning' : 'general',
    hub_hint: base >= 70 ? 'cloud' : 'either',
    base_complexity: base
  };
}

// ============================================================================
// PROMPT SPLITTER — Breaks multi-part prompts into task segments
// ============================================================================
function splitIntoSegments(prompt) {
  const trimmed = prompt.trim();

  // Strategy 1: Split on sentence boundaries if multiple sentences exist
  const sentences = trimmed.split(/(?<=[.!?])\s+/).filter(s => s.trim().length > 5);

  if (sentences.length >= 3) {
    // Multiple sentences — group related ones or keep separate
    return mergeRelatedSentences(sentences);
  }

  // Strategy 2: Split on "then", "and then", or ", and" connecting different actions
  const thenParts = splitOnThenOrAnd(trimmed);
  if (thenParts.length > 1) {
    return thenParts;
  }

  // Strategy 3: Split on comma-separated instructions
  const commaParts = splitOnCommaInstructions(trimmed);
  if (commaParts.length > 1) {
    return commaParts;
  }

  // Single task
  return [trimmed];
}

function splitOnThenOrAnd(text) {
  // Split on: ", then ", ", and then ", " and ", ", and "
  // These connectors typically join different task types in multi-part prompts
  const splitRegex = /,?\s+(?:and\s+then|then)\s+|,\s+and\s+|\s+and\s+/gi;
  
  const parts = [];
  let lastIndex = 0;
  let match;
  const regex = new RegExp(splitRegex.source, 'gi');
  
  while ((match = regex.exec(text)) !== null) {
    const left = text.substring(lastIndex, match.index).trim();
    if (left.split(/\s+/).length >= 4) {
      parts.push(left);
      lastIndex = match.index + match[0].length;
    }
  }
  
  const remainder = text.substring(lastIndex).trim();
  if (remainder.split(/\s+/).length >= 4) {
    parts.push(remainder);
  }
  
  if (parts.length < 2) return [text];
  
  // Verify at least 2 parts are different task types
  const types = parts.map(p => classifySegment(p, {}).type);
  const uniqueTypes = new Set(types);
  if (uniqueTypes.size >= 2 || parts.length >= 3) {
    return parts.slice(0, 5);
  }
  
  return [text];
}

function splitOnCommaInstructions(text) {
  // Only split on commas if they separate distinct instructions
  const parts = text.split(/,\s+/).filter(p => p.trim().length > 10);
  if (parts.length < 2 || parts.length > 5) return [text];

  // Check that at least 2 parts have verb-like starts (indicating separate instructions)
  const verbStarts = parts.filter(p => /^(then |also |next |finally |first |after that |)?(summarize|analyze|predict|extract|format|compare|explain|write|create|list|find|build|generate|evaluate|compile|tell|show|give|describe)/i.test(p.trim()));
  if (verbStarts.length >= 2) {
    return parts.map(p => p.trim());
  }

  return [text];
}

function mergeRelatedSentences(sentences) {
  // Group consecutive sentences of the same task type
  const segments = [];
  let current = sentences[0];
  let currentType = classifySegment(sentences[0], {}).type;

  for (let i = 1; i < sentences.length; i++) {
    const nextType = classifySegment(sentences[i], {}).type;
    if (nextType === currentType) {
      current += ' ' + sentences[i];
    } else {
      segments.push(current);
      current = sentences[i];
      currentType = nextType;
    }
  }
  segments.push(current);

  // Cap at 5 segments max
  return segments.slice(0, 5);
}

// ============================================================================
// SMART MOCK DECOMPOSER — The core heuristic engine
// ============================================================================
function getMockDecomposition(prompt) {
  const signals = analyzePromptSignals(prompt);
  const segments = splitIntoSegments(prompt);

  const tasks = [];
  let taskId = 1;

  for (let i = 0; i < segments.length; i++) {
    const segment = segments[i];
    const classification = classifySegment(segment, signals);

    // Determine if this task needs web search augmentation
    // Tasks needing current info, live data, or research benefit from web search
    const webTypes = ['live_data', 'prediction', 'research', 'research_lookup', 'current_events'];
    const lower = segment.toLowerCase();
    const needs_web = classification.needs_web || webTypes.includes(classification.type) ||
      /\b(current|latest|recent|2024|2025|2026|today|stock|market|price|news|plans?|strategy|roadmap|forecast|predict|trend)\b/.test(lower);

    // Apply complexity adjustments based on global signals
    let complexity = classification.base_complexity;
    if (signals.needsCurrentInfo && classification.hub_hint !== 'local') complexity = Math.max(complexity, 80);
    if (signals.needsPrediction && classification.hub_hint !== 'local') complexity = Math.max(complexity, 85);
    if (signals.needsLiveData && classification.hub_hint !== 'local') complexity = Math.max(complexity, 83);
    if (signals.isLongPrompt) complexity = Math.min(100, complexity + 5);

    // KEY: Only reduce complexity for RETRIEVAL tasks that web search can fully handle.
    // Complex analysis/reasoning that just mentions a year should NOT be reduced.
    const retrievalTypes = ['live_data', 'current_events'];
    const isRetrievalTask = retrievalTypes.includes(classification.type) ||
      (classification.type === 'prediction' && classification.base_complexity < 80);
    
    if (needs_web && isRetrievalTask && complexity >= 70 && complexity <= 90) {
      // Pure info retrieval — 3B + web can handle this locally
      complexity = Math.max(40, complexity - 35);
    }

    complexity = Math.min(100, Math.max(0, complexity));

    // ── Build description ────────────────────────────────────────────────
    // For multi-part prompts, each subtask description MUST carry forward
    // the full original prompt context so the AI model can use specific
    // values (e.g. "3.982 Ω") across subtasks instead of treating each
    // in isolation. This is the fix for the 7.5/10 cube-root problem.
    let description = segment.charAt(0).toUpperCase() + segment.slice(1);
    if (!description.endsWith('.')) description += '.';
    description = description.replace(/^(And |Then |Also |Plus |Additionally )/, '');

    // If there are multiple segments, prepend the original prompt as context
    // so downstream models know the full picture
    if (segments.length > 1) {
      description = `[Full user query: "${prompt.substring(0, 300)}"]

Your specific subtask: ${description}

IMPORTANT: Use any specific values, numbers, or results from other parts of the query in your calculations. Do not treat this subtask in isolation.`;
    }

    // Determine dependencies
    let depends_on = null;
    if (i > 0) {
      if (classification.type === 'formatting' || classification.type === 'summarization' ||
          /\b(compile|combine|synthesize|based on|using .{0,15}(above|previous|result|finding))\b/.test(segment.toLowerCase())) {
        depends_on = tasks.map(t => t.id);
      } else if (/\b(then|after|based on|using that|from that|with that|apply)\b/.test(segment.toLowerCase())) {
        depends_on = [taskId - 1];
      }
    }

    tasks.push({
      id: taskId++,
      description,
      complexity,
      reasoning_type: classification.type,
      needs_web: needs_web,  // Always explicit boolean, never undefined
      depends_on
    });
  }

  // If multiple tasks exist and none is a compiler, add a compilation task
  if (tasks.length > 1) {
    const hasCompiler = tasks.some(t => t.reasoning_type === 'formatting' || t.reasoning_type === 'summarization');
    if (!hasCompiler) {
      tasks.push({
        id: taskId,
        description: `Compile and synthesize all subtask outputs into ONE coherent response that answers the original query: "${prompt.substring(0, 200)}". Connect all values, calculations, and results across subtasks. Do NOT generate new content.`,
        complexity: 25,
        reasoning_type: 'formatting',
        needs_web: false,
        depends_on: tasks.map(t => t.id)
      });
    }
  }

  // Calculate confidence based on how many signals matched
  const signalCount = Object.values(signals).filter(v => v === true).length;
  const confidence = signalCount >= 3 ? 0.94 : signalCount >= 1 ? 0.90 : 0.85;

  return {
    tasks,
    decomposition_confidence: confidence
  };
}

// ============================================================================
// OLLAMA DECOMPOSER — Uses the 2B model (gemma2:2b) with few-shot prompting
// ============================================================================
const SYSTEM_PROMPT = `You are a task decomposition engine. Break a user prompt into 1-5 subtasks as a JSON object.

RULES:
- complexity 0-100: LOW (10-40) for summarization, formatting, extraction, translation, simple Q&A. HIGH (70-100) for predictions, live data, complex math, research, long-form creative.
- reasoning_type: one of summarization, formatting, extraction, simple_qa, translation, simple_code, list_generation, research_lookup, prediction, live_data, complex_math, complex_coding, creative_long, deep_comparison, complex_reasoning, reasoning, general
- needs_web: true if the task needs current/live information
- depends_on: array of task IDs this task needs, or null
- Output ONLY valid JSON. No explanation.

EXAMPLE 1:
User: "Summarize the French Revolution in 3 bullet points"
Output: {"tasks":[{"id":1,"description":"Summarize the French Revolution in 3 bullet points.","complexity":20,"reasoning_type":"summarization","needs_web":false,"depends_on":null}],"decomposition_confidence":0.95}

EXAMPLE 2:
User: "What is Tesla's current stock price and predict where it will be in 6 months"
Output: {"tasks":[{"id":1,"description":"Find Tesla's current stock price using live market data.","complexity":35,"reasoning_type":"live_data","needs_web":true,"depends_on":null},{"id":2,"description":"Predict where Tesla stock will be in 6 months based on current data and trends.","complexity":90,"reasoning_type":"prediction","needs_web":true,"depends_on":[1]},{"id":3,"description":"Compile subtask outputs into one coherent response about Tesla stock.","complexity":20,"reasoning_type":"formatting","needs_web":false,"depends_on":[1,2]}],"decomposition_confidence":0.92}`;

export async function decomposeTask(userPrompt, metrics, mockMode = false, {signal,conversationHistory} = {}) {
  signal?.throwIfAborted();
  const history=validateConversationHistory(conversationHistory);
  if(isPrivateExecution()||hasPrivateMarker(userPrompt)||history.some(turn=>hasPrivateMarker(turn.content)))
    throw Object.assign(new Error('PRIVATE_PLANNING_FORBIDDEN'),{code:'PRIVATE_PLANNING_FORBIDDEN',status:403});
  if(history.length&&mockMode)
    throw Object.assign(new Error('CONVERSATION_SIMULATION_UNSUPPORTED'),{code:'CONVERSATION_SIMULATION_UNSUPPORTED',status:400});
  if (mockMode) {
    const simulated = getMockDecomposition(userPrompt);
    return { ...simulated, decomposition_source: 'heuristic_simulation', confidence_is_calibrated: false };
  }

  const promptText = `[SYSTEM STATE]
Current device RAM free: ${metrics.ram_free_mb}MB / ${metrics.ram_total_mb}MB total
Current CPU load: ${metrics.cpu_usage_percent}%
Current device temp: ${metrics.cpu_temp_celsius}°C

[USER PROMPT]
${userPrompt}`;

  try {
    let responseText = await invokeModel({provider:'local',purpose:'planner',
      tier: '3B',
      messages: [{ role: 'system', content: SYSTEM_PROMPT }, ...history, { role: 'user', content: promptText }],
      temperature: 0.1, maxTokens: 512, timeoutMs, json: true, signal
    });
    signal?.throwIfAborted();
    if (responseText.includes("```")) {
      responseText = responseText.replace(/```json/g, "").replace(/```/g, "").trim();
    }
    const result = JSON.parse(responseText);
    validateDecompositionSchema(result);
    result.decomposition_source = 'local_model';
    result.confidence_is_calibrated = false;
    return result;
  } catch (err) {
    assertProjectMemoryCurrent();
    if(isProjectMemoryError(err))throw err;
    signal?.throwIfAborted();
    console.warn('[CHLOQ] DECOMPOSER_FAILED_INTACT_FALLBACK');
    return {
      tasks:[{id:1,description:userPrompt,complexity:null,reasoning_type:'unknown',needs_web:null,depends_on:[]}],
      decomposition_confidence: null,
      decomposition_source: 'intact_fallback',
      confidence_is_calibrated: false,
      fallback_reason: err.message
    };
  }
}

function validateDecompositionSchema(data) {
  if (!data || !Array.isArray(data.tasks)) {
    throw new Error("Invalid response format: 'tasks' array is missing.");
  }

  if (data.tasks.length < 1 || data.tasks.length > 5) {
    throw new Error(`Invalid task count: must be between 1 and 5 (got ${data.tasks.length}).`);
  }

  // Do not coerce model output: dropping an invalid dependency changes execution order.
  if (data.tasks.some(task => !task || typeof task !== 'object' || Array.isArray(task))) {
    throw new Error('Each task must be an object.');
  }
  const taskIds = data.tasks.map(t => t.id);

  taskIds.forEach((id, idx) => {
    if (id !== idx + 1) {
      throw new Error(`Task IDs must be sequential starting at 1. Found ID: ${id} at index ${idx}.`);
    }
  });

  data.tasks.forEach(task => {
    if (!Number.isFinite(task.complexity) || task.complexity < 0 || task.complexity > 100) {
      throw new Error(`Task ${task.id} complexity (${task.complexity}) is out of range 0-100.`);
    }

    if (typeof task.description !== 'string' || !task.description.trim()) {
      throw new Error(`Task ${task.id} is missing a description`);
    }

    if (!plannerReasoningTypes.has(task.reasoning_type) || typeof task.needs_web !== 'boolean') {
      throw new Error(`Task ${task.id} must declare a reasoning type and boolean needs_web.`);
    }

    if (task.depends_on !== null) {
      if (!Array.isArray(task.depends_on)) {
        throw new Error(`Task ${task.id} depends_on must be an array or null.`);
      }
      task.depends_on.forEach(depId => {
        if (!Number.isInteger(depId) || !taskIds.includes(depId)) {
          throw new Error(`Task ${task.id} depends on non-existent task ID: ${depId}`);
        }
        if (depId >= task.id) {
          throw new Error(`Task ${task.id} depends on a future or self task ID: ${depId} (illogical ordering).`);
        }
      });
    }
  });
}
