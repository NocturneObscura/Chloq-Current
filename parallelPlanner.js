
/**
 * Groups tasks for sequential batch execution.
 * 
 * @param {Array} routedTasks List of tasks already routed to hubs
 * @returns {object} Execution plan with groups
 */
export function planExecution(routedTasks) {
  const groups = [];
  const executedDeps = new Set();
  
  // Clone the array to keep track of tasks left to schedule
  const queue = [...routedTasks];
  
  let attempts = 0;
  const maxAttempts = queue.length + 1; // One wave per dependency layer is the max
  
  while (queue.length > 0 && attempts < maxAttempts) {
    attempts++;
    
    // Find all tasks that are READY right now (all dependencies already executed)
    const readyIndices = [];
    for (let i = 0; i < queue.length; i++) {
      const deps = queue[i].depends_on;
      const ready = deps === null ||
                    deps === undefined ||
                    (Array.isArray(deps) && deps.length === 0) ||
                    (Array.isArray(deps) && deps.every(id => executedDeps.has(id)));
      if (ready) readyIndices.push(i);
    }

    if (readyIndices.length === 0) {
      throw new Error("Circular dependency or unresolved task dependency detected in execution plan.");
    }

    // Pull all ready tasks into a new group
    const groupTasks = readyIndices.reverse().map(i => queue.splice(i, 1)[0]).reverse();
    groups.push(groupTasks);
    groupTasks.forEach(t => executedDeps.add(t.id));
  }

  if (queue.length > 0) {
    throw new Error("Failed to plan all tasks due to unresolved dependencies.");
  }
  
  // Format the output structure
  const formattedGroups = groups.map((g, idx) => {
    const hubs = new Set(g.map(t => t.hub));
    const hub = hubs.size === 1 ? g[0].hub : "mixed";
    return {
      group_number: idx,
      hub,
      tasks: g,
      can_run_in_batch: g.length > 1,
      sequential_steps: 1,
      after_groups: idx > 0 ? [idx - 1] : []
    };
  });
  
  return {
    execution_groups: formattedGroups,
    total_groups: formattedGroups.length
  };
}
