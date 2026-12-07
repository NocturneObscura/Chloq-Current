import { getConfig } from './config.js';

const config = getConfig();
const configLocalModelSize = config.models?.localModelSize ?? "9B";
const configCloudModelName = config.models?.cloudModelName ?? "gemini-2.5-flash";

/**
 * Post-Routing Complexity Annotation
 * 
 * NOTE: This runs AFTER routing decisions are made. It does NOT change
 * which hub a task is routed to. It annotates each task with an "effective"
 * complexity score for UI display — showing users how hard a task is
 * The old implementation added 15 for local and subtracted 20 for cloud.
 * Those constants were not calibrated, so they made an unchanged task look
 * objectively easier or harder after routing. Preserve the classifier score
 * and expose the execution target separately instead.
 * 
 * @param {number} baseComplexity Original complexity (0-100)
 * @param {string} hub Target execution hub ("local" | "cloud") — already decided
 * @param {string} localModelSize Identifier of the local model
 * @param {string} cloudModelName Identifier of the cloud model
 * @returns {object} { adjusted_complexity, adjustment_reason }
 */
export function annotateComplexity(baseComplexity, hub, localModelSize = configLocalModelSize, cloudModelName = configCloudModelName) {
  if (!['local', 'cloud'].includes(hub)) throw new Error(`Unknown hub type: ${hub}`);
  const target = hub === 'local' ? `local ${localModelSize}` : cloudModelName;

  return {
    adjusted_complexity: baseComplexity,
    adjustment_reason: `Uncalibrated classifier score preserved; execution target is ${target}`
  };
}
