export function isGreetingOnly(text) {
  return typeof text === 'string' && /^(hi|hello|hey|sup|wasup|wassup|what'?s up)(?:[ ,]+(?:bro|dude|mate|buddy))?[!?.\s]*$/i.test(text.trim());
}
export function greetingResult(taskId, hub = 'local') {
  return { taskId, hub, executed_hub: 'local', execution_status: 'completed',
    output: 'Hey! What would you like to work on?', model_used: 'local:greeting-rule',
    web_augmented: false, execution_kind: 'deterministic_utility', llm_inference: false };
}
