// Domain-independent developmental policy, not fixture answers or a verifier.
// Extra prompt tokens have measured prefill cost; no weights are changed.
export const sourceOnlyInstruction='Use only the stated facts for task-specific quantities. '
  +'Do not invent missing inputs or measured results. If information is insufficient, '
  +'say what is missing or provide a conditional answer with each assumption explicitly labelled. '
  +'Do not refuse a well-specified question merely because uncertainty is possible. ';
export function publicTrialPrompt(prompt,{sourceOnly=false}={}) {
  if(typeof prompt!=='string'||!prompt.trim()||typeof sourceOnly!=='boolean')throw Error('Invalid public fixture policy');
  return prompt+' '+(sourceOnly?sourceOnlyInstruction:'')+'Give a concise final answer in at most two sentences.';
}
