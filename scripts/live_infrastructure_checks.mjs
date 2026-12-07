// Fixed public synthetic requests only; explicit tools prevent model fallback.
import {runLiveChecks} from './lib/live_round.mjs';
const result=await runLiveChecks();
process.exitCode=result.failures?1:result.blocked?2:0;
