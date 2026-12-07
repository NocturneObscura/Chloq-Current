async function test() {
  console.log("Testing GET /api/metrics...");
  try {
    const resMetrics = await fetch('http://localhost:3000/api/metrics');
    if (!resMetrics.ok) {
      console.error(`Metrics failed with status ${resMetrics.status}`);
    } else {
      const data = await resMetrics.json();
      console.log("Metrics Response:", JSON.stringify(data, null, 2));
    }
  } catch (err) {
    console.error("Error testing metrics:", err.message);
  }

  console.log("\nTesting POST /api/orchestrate with empty prompt (validation guard check)...");
  try {
    const resOrchBad = await fetch('http://localhost:3000/api/orchestrate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt: "" })
    });
    console.log(`Status (expected 400): ${resOrchBad.status}`);
    const data = await resOrchBad.json();
    console.log("Response:", JSON.stringify(data, null, 2));
  } catch (err) {
    console.error("Error testing empty prompt:", err.message);
  }

  console.log("\nTesting POST /api/orchestrate with valid prompt...");
  try {
    const resOrchGood = await fetch('http://localhost:3000/api/orchestrate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        prompt: "Summarize this paragraph and extract topics",
        mockMode: true
      })
    });
    if (!resOrchGood.ok) {
      console.error(`Orchestrate failed with status ${resOrchGood.status}`);
    } else {
      const data = await resOrchGood.json();
      console.log("Orchestrate Response Keys:", Object.keys(data));
      console.log("Vector:", JSON.stringify(data.vector));
      console.log("Ratio:", JSON.stringify(data.ratio));
      console.log("Tasks count:", data.decomposition.tasks.length);
    }
  } catch (err) {
    console.error("Error testing orchestrate:", err.message);
  }
}

test();
