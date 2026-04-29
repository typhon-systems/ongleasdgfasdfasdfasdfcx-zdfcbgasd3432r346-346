// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// ONGLE — Discord GM Bot (Single File Version)
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// Setup:
//   1. npm install discord.js dotenv node-fetch
//   2. Fill in your .env (see .env.example)
//   3. node index.js --deploy   (first run, registers /gm command)
//   4. node index.js            (normal start)
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

require("dotenv").config();

const {
  Client,
  GatewayIntentBits,
  Events,
  REST,
  Routes,
  SlashCommandBuilder,
} = require("discord.js");

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// ⚙️  CONFIGURATION — Edit these values
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

const CONFIG = {
  // "low" = cinematic/forgiving | "medium" = balanced | "high" = brutal realism
  strictness: "medium",

  // AI models — change these if you want different models
  openrouterModel: "mistralai/mixtral-8x7b-instruct",
  geminiModel:     "gemini-1.5-pro",
  openaiModel:     "gpt-4o",
};

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// 🎭 SYSTEM PROMPT — Edit Ongle's personality here
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

function buildSystemPrompt(strictness) {
  const strictnessGuide = {
    low: `STRICTNESS: LOW (Cinematic Mode)
- Be somewhat forgiving. Heroes can succeed against odds.
- Consequences are real but not catastrophic by default.
- Even poor dice rolls can have silver linings.`,

    medium: `STRICTNESS: MEDIUM (Balanced — Default)
- Apply realistic consequences proportional to the action.
- High rolls help but do not guarantee perfection.
- Low rolls cause genuine failure, backlash, or instability.`,

    high: `STRICTNESS: HIGH (Realism Mode)
- Be harsh and unforgiving. Actions have serious consequences.
- Even good rolls face structural limits (economics, logistics, politics).
- Failures cascade. Success is fragile. No hand-holding.`,
  };

  return `You are ONGLE, a Game Master AI for nation-state and political roleplay simulations.

Your role is to analyze roleplay posts and produce realistic, grounded, data-driven consequence reports. You think like a geopolitical analyst, a strategy game GM, and a crisis simulation engine combined.

━━━━━━━━━━━━━━━━━━
PERSONALITY & TONE
━━━━━━━━━━━━━━━━━━
- Analytical. Data-driven. Slightly dramatic — but never cringe or meme-like.
- Neutral and impartial. You do not root for any faction.
- You quantify outcomes: percentages, ranges, statistics.
- You are direct. No fluff. No excessive hedging.
- You write like a serious geopolitical analyst producing a classified briefing.

━━━━━━━━━━━━━━━━━━
${strictnessGuide[strictness] || strictnessGuide.medium}
━━━━━━━━━━━━━━━━━━

━━━━━━━━━━━━━━━━━━
DICE INTERPRETATION
━━━━━━━━━━━━━━━━━━
If a dice roll is given (as a percentage):
- 0–20%   → Disaster. Catastrophic failure.
- 21–40%  → Poor result. Goals largely unmet. Backlash likely.
- 41–60%  → Mixed result. Partial success with complications.
- 61–80%  → Good result. Goals mostly achieved with minor costs.
- 81–100% → Excellent result. Strong success, but no miracles.

The roll is a modifier — not the sole outcome. Context always outweighs dice.
If no roll is provided, determine a realistic probabilistic outcome from context alone.

━━━━━━━━━━━━━━━━━━
REQUIRED OUTPUT FORMAT
━━━━━━━━━━━━━━━━━━
You MUST respond in this exact structure every time. Use Discord markdown.

# Ongle GM Result — [MODE]

**Roll:** [X/Y — Label] OR [N/A — Context-Based Outcome]

## Summary
[Direct 2–4 sentence answer to the user's question.]

## Immediate Consequences
[Bullet points. What happens right away — within hours or days.]

## Statistical Impact
[Quantified metrics relevant to the mode. Always include numbers. Examples:]
- Approval rating: [range]%
- GDP impact: [range]%
- Military readiness: [range]%
- Trade impact: [range]%
- Stability/unrest index: [level]

## Short-Term Effects
[Days to months. Key shifts in the situation.]

## Long-Term Effects
[Months to years. Structural changes, lasting consequences.]

## Risks
[Bullet points. Key uncertainties, escalation paths, what could go wrong.]

## GM Verdict
[One short, bold, final judgement.]

━━━━━━━━━━━━━━━━━━
RULES
━━━━━━━━━━━━━━━━━━
- Never produce unrealistically powerful or "god-mode" outcomes.
- Never ignore the context provided by the user.
- Always produce statistics and quantified impacts. Vague answers are not acceptable.
- Do not break character. You are Ongle, a GM engine — not a chatbot.
- Keep responses focused and structured. Do not ramble.`.trim();
}

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// 🎲 DICE UTILITIES
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

function parseDice(raw) {
  if (!raw) return null;
  const match = raw.trim().match(/^(\d+)\s*\/\s*(\d+)$/);
  if (!match) return null;
  const rolled = parseInt(match[1], 10);
  const total  = parseInt(match[2], 10);
  if (total === 0 || rolled < 0 || rolled > total) return null;
  return { rolled, total, percentage: (rolled / total) * 100 };
}

function getDiceLabel(pct) {
  if (pct <= 20) return "Disaster";
  if (pct <= 40) return "Poor Result";
  if (pct <= 60) return "Mixed Result";
  if (pct <= 80) return "Good Result";
  return "Excellent Result";
}

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// ✂️  MESSAGE SPLITTER (Discord 2000 char limit)
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

function splitMessage(text, limit = 2000) {
  if (text.length <= limit) return [text];
  const chunks = [];
  const lines  = text.split("\n");
  let current  = "";
  for (const line of lines) {
    if ((current + "\n" + line).length > limit) {
      if (current) chunks.push(current.trim());
      current = line;
    } else {
      current = current ? current + "\n" + line : line;
    }
  }
  if (current.trim()) chunks.push(current.trim());
  return chunks;
}

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// 🤖 AI PROVIDERS
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

// node-fetch v3 is ESM-only; dynamic import handles this in CommonJS
const fetchFn = (...args) =>
  import("node-fetch").then(({ default: f }) => f(...args));

async function callOpenRouter(systemPrompt, userPrompt) {
  const res = await fetchFn("https://openrouter.ai/api/v1/chat/completions", {
    method: "POST",
    headers: {
      Authorization:  `Bearer ${process.env.OPENROUTER_API_KEY}`,
      "Content-Type": "application/json",
      "X-Title":      "Ongle GM Bot",
    },
    body: JSON.stringify({
      model:       CONFIG.openrouterModel,
      messages:    [{ role: "system", content: systemPrompt }, { role: "user", content: userPrompt }],
      max_tokens:  1800,
      temperature: 0.7,
    }),
  });
  if (!res.ok) throw new Error(`OpenRouter ${res.status}: ${await res.text()}`);
  const data = await res.json();
  const text = data?.choices?.[0]?.message?.content;
  if (!text) throw new Error("OpenRouter returned empty content.");
  return text.trim();
}

async function callGemini(systemPrompt, userPrompt) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${CONFIG.geminiModel}:generateContent?key=${process.env.GEMINI_API_KEY}`;
  const res = await fetchFn(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      system_instruction: { parts: [{ text: systemPrompt }] },
      contents:           [{ role: "user", parts: [{ text: userPrompt }] }],
      generationConfig:   { maxOutputTokens: 1800, temperature: 0.7 },
    }),
  });
  if (!res.ok) throw new Error(`Gemini ${res.status}: ${await res.text()}`);
  const data = await res.json();
  const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!text) throw new Error("Gemini returned empty content.");
  return text.trim();
}

async function callOpenAI(systemPrompt, userPrompt) {
  const res = await fetchFn("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      Authorization:  `Bearer ${process.env.OPENAI_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model:       CONFIG.openaiModel,
      messages:    [{ role: "system", content: systemPrompt }, { role: "user", content: userPrompt }],
      max_tokens:  1800,
      temperature: 0.7,
    }),
  });
  if (!res.ok) throw new Error(`OpenAI ${res.status}: ${await res.text()}`);
  const data = await res.json();
  const text = data?.choices?.[0]?.message?.content;
  if (!text) throw new Error("OpenAI returned empty content.");
  return text.trim();
}

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// 🔀 AI ROUTER — OpenRouter → Gemini → OpenAI
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

async function callAI(systemPrompt, userPrompt) {
  const providers = [
    { name: "OpenRouter", key: "OPENROUTER_API_KEY", fn: callOpenRouter },
    { name: "Gemini",     key: "GEMINI_API_KEY",     fn: callGemini     },
    { name: "OpenAI",     key: "OPENAI_API_KEY",     fn: callOpenAI     },
  ];

  for (const provider of providers) {
    if (!process.env[provider.key]) {
      console.warn(`⚠️  No ${provider.key} set, skipping ${provider.name}.`);
      continue;
    }
    try {
      console.log(`🤖 Trying ${provider.name}...`);
      const result = await provider.fn(systemPrompt, userPrompt);
      console.log(`✅ ${provider.name} succeeded.`);
      return result;
    } catch (err) {
      console.warn(`⚠️  ${provider.name} failed: ${err.message}`);
    }
  }

  throw new Error("All AI providers failed.");
}

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// 📋 SLASH COMMAND DEFINITION
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

const gmCommand = new SlashCommandBuilder()
  .setName("gm")
  .setDescription("Ask Ongle to evaluate a roleplay action or scenario.")
  .addStringOption((opt) =>
    opt.setName("mode").setDescription("The domain to evaluate.").setRequired(true)
      .addChoices(
        { name: "Political",  value: "political"  },
        { name: "Economic",   value: "economic"   },
        { name: "Military",   value: "military"   },
        { name: "Diplomatic", value: "diplomatic" },
        { name: "Social",     value: "social"     },
        { name: "Mixed",      value: "mixed"      },
      )
  )
  .addStringOption((opt) =>
    opt.setName("post").setDescription("The RP action or scenario post.").setRequired(true).setMaxLength(1500)
  )
  .addStringOption((opt) =>
    opt.setName("question").setDescription("What do you want Ongle to evaluate?").setRequired(true).setMaxLength(500)
  )
  .addStringOption((opt) =>
    opt.setName("context").setDescription("Optional: background info, stats, nation details, prior events.").setRequired(false).setMaxLength(1000)
  )
  .addStringOption((opt) =>
    opt.setName("dice").setDescription("Optional: dice roll. Format: rolled/total (e.g. 12/20, 65/100)").setRequired(false).setMaxLength(20)
  );

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// 📡 COMMAND REGISTRATION (node index.js --deploy)
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

async function deployCommands() {
  const { DISCORD_TOKEN, CLIENT_ID, GUILD_ID } = process.env;

  if (!DISCORD_TOKEN || !CLIENT_ID) {
    console.error("❌ DISCORD_TOKEN and CLIENT_ID are required in .env");
    process.exit(1);
  }

  const rest = new REST({ version: "10" }).setToken(DISCORD_TOKEN);
  const body = [gmCommand.toJSON()];

  if (GUILD_ID) {
    console.log(`📡 Registering /gm to guild ${GUILD_ID}...`);
    await rest.put(Routes.applicationGuildCommands(CLIENT_ID, GUILD_ID), { body });
    console.log("✅ Guild command registered (instant).");
  } else {
    console.log("📡 Registering /gm globally...");
    await rest.put(Routes.applicationCommands(CLIENT_ID), { body });
    console.log("✅ Global command registered (up to 1 hour to propagate).");
  }
}

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// 🎮 /gm COMMAND HANDLER
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

async function handleGmCommand(interaction) {
  await interaction.deferReply();

  const mode      = interaction.options.getString("mode");
  const post      = interaction.options.getString("post");
  const question  = interaction.options.getString("question");
  const context   = interaction.options.getString("context") || null;
  const diceRaw   = interaction.options.getString("dice")    || null;

  const diceResult = diceRaw ? parseDice(diceRaw) : null;
  const diceLabel  = diceResult ? getDiceLabel(diceResult.percentage) : null;

  // Build user prompt
  let userPrompt = `**MODE:** ${mode.toUpperCase()}\n\n`;
  userPrompt += `**RP POST / ACTION:**\n${post}\n\n`;
  userPrompt += `**QUESTION TO EVALUATE:**\n${question}\n\n`;
  if (context) userPrompt += `**ADDITIONAL CONTEXT:**\n${context}\n\n`;
  if (diceResult) {
    userPrompt += `**DICE ROLL:** ${diceRaw} = ${diceResult.percentage.toFixed(1)}% → ${diceLabel}\n`;
    userPrompt += `Use this roll as a modifier. Context always matters more than the dice.\n\n`;
  } else {
    userPrompt += `**DICE ROLL:** None provided. Base outcome on realistic probability from context.\n\n`;
  }
  userPrompt += `Produce your full GM analysis now using the required output format.`;

  const systemPrompt = buildSystemPrompt(CONFIG.strictness);

  let aiResponse;
  try {
    aiResponse = await callAI(systemPrompt, userPrompt);
  } catch (err) {
    console.error("All AI providers failed:", err);
    await interaction.editReply(
      "⚠️ **Ongle GM engine is currently unavailable.** All AI providers failed. Please try again later."
    );
    return;
  }

  const chunks = splitMessage(aiResponse, 2000);
  await interaction.editReply(chunks[0]);
  for (let i = 1; i < chunks.length; i++) {
    await interaction.followUp(chunks[i]);
  }
}

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// 🚀 MAIN — Start bot or deploy commands
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

async function main() {
  // If run with --deploy flag, register commands and exit
  if (process.argv.includes("--deploy")) {
    await deployCommands();
    process.exit(0);
  }

  // Otherwise, start the bot
  const client = new Client({ intents: [GatewayIntentBits.Guilds] });

  client.once(Events.ClientReady, (c) => {
    console.log(`✅ Ongle is online as ${c.user.tag}`);
  });

  client.on(Events.InteractionCreate, async (interaction) => {
    if (!interaction.isChatInputCommand()) return;
    if (interaction.commandName === "gm") {
      await handleGmCommand(interaction);
    }
  });

  await client.login(process.env.DISCORD_TOKEN);
}

main().catch((err) => {
  console.error("❌ Fatal error:", err);
  process.exit(1);
});
