// Test the decomposer with the complex NVIDIA prompt
import { decomposeTask } from './backend/taskDecomposer.js';

const prompt = "Research the latest NVIDIA AI chip announcements in 2025, then write a detailed technical analysis comparing NVIDIA's CUDA architecture vs AMD's ROCm ecosystem, explaining the mathematical foundations of parallel GPU compute, and predict which company will dominate the AI hardware market by 2030 with a strategic roadmap.";

const metrics = { cpu_usage_percent: 20, ram_free_mb: 1200, ram_total_mb: 8192, cpu_temp_celsius: 55 };
const result = await decomposeTask(prompt, metrics, true);

console.log('Tasks:', result.tasks.length);
result.tasks.forEach(t => {
  const web = t.needs_web ? ' [WEB]' : '';
  console.log(`  Task ${t.id}: complexity=${t.complexity} type=${t.reasoning_type}${web}`);
  console.log(`    "${t.description.substring(0, 80)}"`);
});
