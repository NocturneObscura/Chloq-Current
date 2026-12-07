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
 * relative to the model that will actually execute it.
 * 
 * - Local tasks with high complexity get a penalty (+15) to signal the
 *   local model will struggle.
 * - Cloud tasks get a reduction (-20) to signal the cloud model handles
 *   them easily.
 * 
 * @param {number} baseComplexity Original complexity (0-100)
 * @param {string} hub Target execution hub ("local" | "cloud") — already decided
 * @param {string} localModelSize Identifier of the local model
 * @param {string} cloudModelName Identifier of the cloud model
 * @returns {object} { adjusted_complexity, adjustment_reason }
 */
export function annotateComplexity(baseComplexity, hub, localModelSize = configLocalModelSize, cloudModelName = configCloudModelName) {
  let adjustedComplexity = baseComplexity;
  let adjustmentReason = "";

  if (hub === "local") {
    // Local models struggle with high complexity — annotate the penalty
    if (baseComplexity > 60) {
      adjustedComplexity = Math.min(100, baseComplexity + 15);
      adjustmentReason = `Local model (${localModelSize}) penalty: +15 for ${baseComplexity}-complexity task`;
    } else {
      adjustmentReason = `Local model (${localModelSize}) handles this — no penalty`;
    }
  } else if (hub === "cloud") {
    // Cloud models are stronger — annotate the reduced effective complexity
    adjustedComplexity = Math.max(0, baseComplexity - 20);
    adjustmentReason = `Cloud model (${cloudModelName}) reduces effective complexity by 20`;
  } else {
    throw new Error(`Unknown hub type: ${hub}`);
  }

  return {
    adjusted_complexity: adjustedComplexity,
    adjustment_reason: adjustmentReason
  };
}
