import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { orchestrate } from './backend/executionOrchestrator.js';

// Pre-defined hardware states for the 4 test cases
const testScenarios = [
  {
    name: "Test 1: Simple Task, Strong Device",
    prompt: "Summarize this paragraph",
    metrics: {
      cpu_usage_percent: 20,       // CPU usage: 20% (C1 = 80)
      ram_free_mb: 6144,           // 6GB free
      ram_total_mb: 8192,          // 8GB total (C2 = 75%)
      cpu_temp_celsius: 45,        // Cool: 45°C
      battery_percent: 100,        // Full battery
      is_plugged_in: true          // Plugged in
    }
  },
  {
    name: "Test 2: Complex Task, Weak Device",
    prompt: "Analyze quantum entanglement and predict applications to cryptography",
    metrics: {
      cpu_usage_percent: 70,       // CPU usage: 70% (C1 = 30)
      ram_free_mb: 3276,           // ~3.2GB free
      ram_total_mb: 8192,          // 8GB total (C2 = 40%)
      cpu_temp_celsius: 80,        // Hot: 80°C
      battery_percent: 30,         // Low battery
      is_plugged_in: false         // On battery
    }
  },
  {
    name: "Test 3: Multi-Step Task",
    prompt: "Extract data from text, analyze patterns, format into report",
    metrics: {
      cpu_usage_percent: 40,       // Normal load
      ram_free_mb: 4915,           // ~4.9GB free
      ram_total_mb: 8192,          // 8GB total
      cpu_temp_celsius: 50,        // Normal temp
      battery_percent: 90,
      is_plugged_in: true
    }
  },
  {
    name: "Test 4: Mid-Range Device, Mid Complexity",
    prompt: "List best practices for X, explain why they matter",
    metrics: {
      cpu_usage_percent: 45,       // CPU usage: 45% (C1 = 55)
      ram_free_mb: 4915,           // 4.8GB free
      ram_total_mb: 8192,          // 8GB total (C2 = 60%)
      cpu_temp_celsius: 60,
      battery_percent: 75,
      is_plugged_in: true
    }
  },
  {
    name: "Test 5: Divergence Case (Mid Complexity, Hot Device)",
    prompt: "Evaluate performance metrics and compile thermal report 16",
    metrics: {
      cpu_usage_percent: 30,       // CPU usage: 30% (C1 = 70 in Algo A)
      ram_free_mb: 4096,           // 4GB free
      ram_total_mb: 8192,          // 8GB total (C2 = 50% free)
      cpu_temp_celsius: 90,        // Very Hot: 90°C (Factors into Algo B)
      battery_percent: 80,
      is_plugged_in: true
    }
  }
];

async function runTests() {
  console.log("==================================================");
  console.log("CHLOQ V1 - ROUTING ALGORITHM TEST HARNESS RUNNER");
  console.log("==================================================\n");

  const results = [];

  for (const scenario of testScenarios) {
    console.log(`Running ${scenario.name}...`);
    console.log(`Prompt: "${scenario.prompt}"`);
    console.log(`Metrics: CPU ${scenario.metrics.cpu_usage_percent}%, RAM Free ${scenario.metrics.ram_free_mb}MB / ${scenario.metrics.ram_total_mb}MB, Temp ${scenario.metrics.cpu_temp_celsius}°C, Battery ${scenario.metrics.battery_percent}% (Plugged: ${scenario.metrics.is_plugged_in})\n`);

    // Run Unified Algorithm
    const plan = await orchestrate(scenario.prompt, {
      metrics: scenario.metrics,
      mockMode: true // Use mock mode to run without local Ollama
    });

    // Print summary
    console.log("  [UNIFIED CHLOQ ROUTER]");
    console.log(`  - Local Ratio: ${plan.ratio.local} (After Headroom: ${plan.ratio.after_headroom})`);
    console.log(`  - Cloud Ratio: ${plan.ratio.cloud}`);
    console.log(`  - Vector C1 (Compute Stress): ${plan.vector.c1}, C2 (RAM Pressure): ${plan.vector.c2}, C3 (Complexity): ${plan.vector.c3}`);
    console.log("  - Routed Tasks:");
    plan.decomposition.tasks.forEach(t => {
      console.log(`    * Task ${t.id}: ${t.description.substring(0, 40)}... -> ${t.hub.toUpperCase()} (Adj Complexity: ${t.adjusted_complexity})`);
    });
    console.log(`  - Execution Groups: ${plan.execution_plan.groups.length} group(s), total sequential steps: ${plan.execution_plan.total_sequential_steps}\n`);
    console.log("--------------------------------------------------\n");

    results.push({
      scenario: scenario.name,
      prompt: scenario.prompt,
      metrics: scenario.metrics,
      plan: plan
    });
  }

  // Save detailed results to JSON file
  try {
    const __filename = fileURLToPath(import.meta.url);
    const __dirname = path.dirname(__filename);
    const resultsPath = path.join(__dirname, 'test_results.json');
    fs.writeFileSync(resultsPath, JSON.stringify(results, null, 2), 'utf8');
    console.log(`Detailed test execution plans saved to: ${resultsPath}`);
  } catch (err) {
    console.warn(`\n[CHLOQ WARNING] Could not write test_results.json to disk: ${err.message}. Console output completed successfully.`);
  }
}

runTests().catch(err => {
  console.error("Test Harness failed to run:", err);
});
