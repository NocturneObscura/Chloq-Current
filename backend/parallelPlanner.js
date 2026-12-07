
/**
 * Groups tasks for sequential batch execution.
 * 
 * @param {Array} routedTasks List of tasks already routed to hubs
 * @returns {object} Execution plan with groups
 */
export function planExecution(routedTasks) {
  if (!Array.isArray(routedTasks)) throw new Error('Tasks must be an array');
  const ids = new Set(routedTasks.map(task => task?.id));
  if (ids.size !== routedTasks.length || routedTasks.some(task => !task || !Number.isInteger(task.id)
    || !['local', 'cloud'].includes(task.hub))) throw new Error('Invalid or duplicate task identity/hub');
  for (const task of routedTasks) {
    if (task.depends_on != null && (!Array.isArray(task.depends_on)
      || task.depends_on.some(id => !ids.has(id) || id === task.id))) {
      throw new Error('Invalid or unresolved task dependency');
    }
  }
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
      execution_lanes: {
        cloud_parallel: g.filter(t => t.hub === 'cloud').map(t => t.id),
        local_serial: g.filter(t => t.hub === 'local').map(t => t.id)
      },
      max_parallel_cloud: g.filter(t => t.hub === 'cloud').length,
      max_parallel_local_llm: 1,
      resource_policy: 'Cloud tasks may fan out; local LLM tasks serialize through the single-resident llama.cpp runtime.',
      after_groups: idx > 0 ? [idx - 1] : []
    };
  });
  
  return {
    execution_groups: formattedGroups,
    total_groups: formattedGroups.length
  };
}
