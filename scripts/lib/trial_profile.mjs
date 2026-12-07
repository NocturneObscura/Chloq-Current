// Closed public-fixture experiment profiles. No arbitrary paths or prompts.
import {deriveExecutionBudget} from '../../backend/executionBudget.js';
export const smolProbeArtifact=Object.freeze({
  path:'/home/nocturneobscura/Chloq/models/3b/smollm3-3b-q4_k_m.gguf',
  bytes:1915305312,sha256:'8334b850b7bd46238c16b0c550df2138f0889bf433809008cc17a8b05761863e'
});
export const smolProbeBudget=remainingMs=>deriveExecutionBudget({promptTokens:128,maxTokens:16,
  promptTokensPerSecond:null,generationTokensPerSecond:null,remainingMs});
// One capped fixture only; category/long-context transfer is not calibrated.
export const smolOutputControlBudget=remainingMs=>deriveExecutionBudget({promptTokens:128,maxTokens:64,
  promptTokensPerSecond:16.47*0.75,generationTokensPerSecond:7.18*0.75,
  loadMs:20000,marginMs:10000,remainingMs});
export const smolPilotBudget=remainingMs=>deriveExecutionBudget({promptTokens:256,maxTokens:128,
  promptTokensPerSecond:16.41*0.75,generationTokensPerSecond:7.10*0.75,
  loadMs:30000,marginMs:20000,remainingMs});
export function trialProfile(args) {
  const usage='Use --check or --run, optional1B/3B/9B/QWEN17 tier and --cap=768, --cap=1024 or --cap=1536';
  if(!Array.isArray(args)||args.length<1||args.length>7||!['--check','--run'].includes(args[0]))throw Error(usage);
  if(args.length===5&&args[1]==='3B'&&args[2]==='--cap=3072'&&args[4]==='--runtime=official-b11200-smollm3-pilot'
    &&[2,7,15,16,24,28,35,39,42,48].map(n=>`--case=${n}`).includes(args[3]))
    return {...trialProfile([args[0],'3B','--cap=3072','--runtime=official-b11200-smollm3-output-control']),
      smolPilot:true,caseIndex:Number(args[3].slice(7))-1,maxTokensOverride:128};
  if(args.length===4&&args[1]==='3B'&&args[2]==='--cap=3072'&&args[3]==='--runtime=official-b11200-smollm3-integer-control')
    return {...trialProfile([args[0],'3B','--cap=3072','--runtime=official-b11200-smollm3-output-control']),
      integerGrammarControl:true,outputGrammar:'root ::= "-"? [0-9]+'};
  if(args.length===4&&args[1]==='3B'&&args[2]==='--cap=3072'&&args[3]==='--runtime=official-b11200-smollm3-output-control')
    return {...trialProfile([args[0],'3B','--cap=3072','--runtime=official-b11200-smollm3-probe']),
      smolOutputControl:true,maxTokensOverride:64};
  if(args.length===4&&args[1]==='3B'&&args[2]==='--cap=3072'&&args[3]==='--runtime=official-b11200-smollm3-probe')
    return {...trialProfile([args[0],'3B','--cap=1536']),smolProbe:true,officialDiagnostic:true,
      capMiB:3072,highMiB:3008,requiredMiB:4228,contextTokens:512};
  let tier='9B',capMiB=512,caseIndex=null,plannerCaseIndex=null,variantIndex=null,sufficiencyIndex=null,thinking=false,thinkingControl=false,extendedThinking=false,speculation=false,sourceOnlyPolicy=false,threads=2,outputTokens=128,repackDisabled=false;
  const rest=args.slice(1);
  const officialPilot=rest.at(-1)==='--runtime=official-b11200-pilot';
  const officialDiagnostic=officialPilot||rest.at(-1)==='--runtime=official-b11200';
  if(officialDiagnostic)rest.pop();
  // One public arithmetic probe only. This is not production runtime promotion.
  const pilotCases=[2,7,15,16,24,28,35,39,42,48];
  if(officialDiagnostic&&!(rest.length===3&&rest[0]==='QWEN17'&&rest[1]==='--cap=1024'
    &&(officialPilot?pilotCases.map(n=>`--case=${n}`).includes(rest[2]):rest[2]==='--case=1')))throw Error(usage);
  let enumerationIndex=null,sufficiencyReplica=false;
  let exemplarArm=null;
  if(/^--exemplar=(none|generic|matched|irrelevant)$/.test(rest.at(-1)??''))exemplarArm=rest.pop().split('=')[1];
  let plannerSchemaEnabled=false;
  let plannerGrammarEnabled=false;
  if(['--schema=on','--schema=grammar'].includes(rest.at(-1))){
    plannerGrammarEnabled=rest.at(-1)==='--schema=grammar';plannerSchemaEnabled=true;rest.pop();}
  if(rest.at(-1)==='--repack=off'){repackDisabled=true;rest.pop();}
  // Isolated public non-thinking CPU comparison;never changes production defaults.
  if(rest.at(-1)==='--threads=4'){threads=4;rest.pop();}
  if(rest.at(-1)==='--output=256'){outputTokens=256;rest.pop();}
  if(['1B','3B','9B','QWEN17','GRANITEMOE'].includes(rest[0]))tier=rest.shift();
  if(rest.length&&['--cap=768','--cap=1024','--cap=1536'].includes(rest[0]))capMiB=Number(rest.shift().slice(6));
  if(rest.length && /^--planner-case=[1-6]$/.test(rest[0])) {
    if(tier!=='QWEN17'||![1024,1536].includes(capMiB)||rest.length!==1||threads!==2||outputTokens!==128)throw Error(usage);
    plannerCaseIndex=Number(rest.shift().split('=')[1])-1;
    outputTokens=256;
  }
  if(rest.length&&/^--variant=(?:[1-9]|1[0-2])$/.test(rest[0])) {
    if(tier!=='QWEN17'||capMiB!==1024||plannerCaseIndex!==null||repackDisabled||threads!==2||outputTokens!==128)throw Error(usage);
    variantIndex=Number(rest.shift().split('=')[1])-1;
  }
  if(rest.length&&/^--sufficiency=(?:[1-9]|[1-3][0-9]|4[01])$/.test(rest[0])) {
    if(tier!=='QWEN17'||capMiB!==1024||plannerCaseIndex!==null||variantIndex!==null||rest.length!==1
      ||repackDisabled||threads!==2||outputTokens!==128||plannerSchemaEnabled||exemplarArm!==null)throw Error(usage);
    sufficiencyIndex=Number(rest.shift().split('=')[1])-1;outputTokens=64;
  }
  if(rest.length&&/^--sufficiency-(?:replica|enumerate)=(?:[1-9]|[1-3][0-9]|40)$/.test(rest[0])) {
    if(tier!=='QWEN17'||capMiB!==1024||plannerCaseIndex!==null||variantIndex!==null||sufficiencyIndex!==null
      ||rest.length!==1||repackDisabled||threads!==2||outputTokens!==128||plannerSchemaEnabled||exemplarArm!==null)throw Error(usage);
    const flag=rest.shift();sufficiencyReplica=flag.startsWith('--sufficiency-replica=');
    if(sufficiencyReplica)sufficiencyIndex=Number(flag.split('=')[1])-1;
    else enumerationIndex=Number(flag.split('=')[1])-1;
  }
  if(rest.length&&variantIndex===null){
    if(!['QWEN17','3B','GRANITEMOE'].includes(tier)||!/^--case=(?:[1-9]|[1-4][0-9]|50)$/.test(rest[0]))throw Error(usage);
    caseIndex=Number(rest.shift().slice(7))-1;
  }
  if(rest.length&&['--thinking=on','--thinking=control','--thinking=extended'].includes(rest[0])){
    if(tier!=='QWEN17'||(caseIndex===null&&variantIndex===null))throw Error(usage);
    if(variantIndex!==null&&rest[0]==='--thinking=extended')throw Error(usage);
    thinking=rest[0]!=='--thinking=control';thinkingControl=rest[0]==='--thinking=control';
    extendedThinking=rest[0]==='--thinking=extended';rest.shift();
  }
  if(rest[0]==='--policy=source-only'){
    if(tier!=='QWEN17'||caseIndex===null||!extendedThinking||rest.length!==1)throw Error(usage);
    sourceOnlyPolicy=true;rest.shift();
  }
  if(rest.length){
    if(tier!=='QWEN17'||caseIndex===null||rest.length!==1||rest[0]!=='--spec=ngram-simple')throw Error(usage);
    speculation=true;
  }
  if(threads===4&&(tier!=='QWEN17'||caseIndex===null||capMiB<1024||thinking||thinkingControl||sourceOnlyPolicy||speculation))throw Error(usage);
  if(outputTokens===256&&(tier!=='QWEN17'||(caseIndex===null&&plannerCaseIndex===null)||capMiB<1024||thinking||thinkingControl||sourceOnlyPolicy||speculation))throw Error(usage);
  if(tier==='GRANITEMOE'&&(capMiB!==1024||caseIndex===null))throw Error(usage);
  if(repackDisabled&&tier!=='GRANITEMOE'&&!(tier==='QWEN17'&&plannerCaseIndex!==null))throw Error(usage);
  if(plannerSchemaEnabled&&(tier!=='QWEN17'||plannerCaseIndex===null||!repackDisabled||capMiB!==1536))throw Error(usage);
  if(exemplarArm!==null&&(tier!=='QWEN17'||(caseIndex!==1&&variantIndex===null)||plannerCaseIndex!==null||capMiB!==1024
    ||thinking||thinkingControl||speculation||sourceOnlyPolicy||repackDisabled||threads!==2||outputTokens!==128||plannerSchemaEnabled))throw Error(usage);
  return {mode:args[0],officialDiagnostic,officialPilot,tier,capMiB,highMiB:capMiB-64,marginMiB:256,plannerCaseIndex,
    // Incomplete3B1536 trial consumed uncharged host cache and hit the physical
    // margin. Until a safe peak exists,retain registry's conservative4000 floor.
    requiredMiB:tier==='3B'?Math.max(4000,900+256+capMiB):900+256+capMiB,
    caseIndex,variantIndex,sufficiencyIndex,enumerationIndex,sufficiencyReplica,thinking,thinkingControl,extendedThinking,speculation,sourceOnlyPolicy,threads,outputTokens,repackDisabled,plannerSchemaEnabled,plannerGrammarEnabled,exemplarArm};
}
