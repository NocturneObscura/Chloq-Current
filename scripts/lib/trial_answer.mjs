// Only the fixed public arithmetic fixture; never an arbitrary user-output parser.
export function fixedTrialAnswer(stdout) {
  if(typeof stdout!=='string'||Buffer.byteLength(stdout)>131072)return null;
  if(stdout.trim()==='391')return '391';
  const marker='> Calculate 17 times 23. Output only the integer.';
  if(stdout.split(marker).length!==2)return null;
  const tail=stdout.split(marker)[1];
  const match=tail.match(/^\s*391\s*\[ Prompt: \d+(?:\.\d+)? t\/s \| Generation: \d+(?:\.\d+)? t\/s \]\s*Exiting\.\.\.\s*$/);
  return match?'391':null;
}

export function trialOutputCap(runtimePerf,maxTokens) {
  const count=runtimePerf?.slotDecode?.count;
  if(!Number.isSafeInteger(count)||count<1||!Number.isSafeInteger(maxTokens)||maxTokens<1)return null;
  return count>=maxTokens;
}

// Only callers selecting repository-owned public fixtures may use this parser.
// It strips known CLI scaffolding,not reasoning,contradictions or extra content.
export function publicFixtureOutput(stdout,prompt) {
  if(typeof stdout!=='string'||typeof prompt!=='string'||!prompt||Buffer.byteLength(stdout)>131072)return null;
  const marker=`> ${prompt}`;
  const parts=stdout.split(marker);
  if(parts.length!==2)return null;
  const match=parts[1].match(/^\s*([\s\S]*?)\s*\[ Prompt: \d+(?:\.\d+)? t\/s \| Generation: \d+(?:\.\d+)? t\/s \]\s*Exiting\.\.\.\s*$/);
  return match&&match[1].trim()?match[1].trim():null;
}

export function publicThinkingFinal(content) {
  if(typeof content!=='string'||Buffer.byteLength(content)>131072)return null;
  const start='[Start thinking]',end='[End thinking]';
  const text=content.trim();
  if(!text.startsWith(start)||text.split(start).length!==2||text.split(end).length!==2)return null;
  const final=text.slice(text.indexOf(end)+end.length).trim();
  // A repeated model-side delimiter after the CLI boundary makes channel
  // attribution ambiguous. Do not silently remove it or count a trace as final.
  if(/<\/?think\b/i.test(final))return null;
  return final||null;
}

// Only repository-owned compact planner fixtures. Long displayed prompts may
// be truncated by the CLI, but incomplete bodies and missing trailers fail.
export function publicPlannerFixtureOutput(stdout) {
  if(typeof stdout!=='string'||Buffer.byteLength(stdout)>131072)return null;
  const prefix='> Plan the request; do not answer it.';
  if(stdout.split(prefix).length!==2)return null;
  const match=stdout.split(prefix)[1].match(/\n(\{[\s\S]*\})\s*\[ Prompt: \d+(?:\.\d+)? t\/s \| Generation: \d+(?:\.\d+)? t\/s \]\s*Exiting\.\.\.\s*$/);
  if(!match)return null;
  try { const value=JSON.parse(match[1]);return Array.isArray(value.tasks)?match[1]:null; }
  catch{return null;}
}
