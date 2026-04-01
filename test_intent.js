require('dotenv').config();
const OpenAIAdapter = require('./models/openai');
const GrokAdapter = require('./models/xai');
const AgentRunner = require('./agents/agentRunner');
const ContextManager = require('./memory/contextManager');
const IntentPipeline = require('./pipelines/intentPipeline');

async function runDiagnostc() {
  console.log("=== ЗАПУСК ДИАГНОСТИКИ API ===");
  const adapters = [];
  if (process.env.OPENAI_API_KEY) adapters.push(new OpenAIAdapter(process.env.OPENAI_API_KEY));
  if (process.env.XAI_API_KEY) adapters.push(new GrokAdapter(process.env.XAI_API_KEY));
  
  if (adapters.length === 0) {
      console.log("НЕТ API КЛЮЧЕЙ В .ENV");
      return;
  }
  
  const runner = new AgentRunner(adapters);
  const contextManager = new ContextManager(adapters);
  const intentPipeline = new IntentPipeline(runner, contextManager);
  
  try {
     const res = await intentPipeline.extractIntent('debug-1', 'Где купить павербанк до 2000грн?');
     console.log("=== РЕЗУЛЬТАТ ===", res);
  } catch(e) {
     console.error("Критический сбой:", e);
  }
}

runDiagnostc();
