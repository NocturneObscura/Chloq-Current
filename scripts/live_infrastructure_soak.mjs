import {runLiveSoak} from './lib/live_soak.mjs';
const summary=await runLiveSoak(Number(process.argv[2]??30));
process.exitCode=summary.failures?1:0;
