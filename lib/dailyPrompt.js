// One writing prompt per day, written by Claude and saved in the database.
// If Claude can't be reached (no credentials, network down, etc.) a prompt
// from the built-in list below is shown instead, so the dashboard always has one.
import Anthropic from "@anthropic-ai/sdk";
import pool from "../db/index.js";

const MODEL = "claude-opus-5-5";
const RETRY_AFTER_FAILURE_MS = 10 * 60 * 1000; // wait 10 minutes before trying Claude again

const SYSTEM_PROMPT = `You write the daily writing prompt for a personal blog. The writer posts about travel, recipes, art, literature, education and family.

Write one prompt that:
- is one or two sentences, under 45 words
- invites a personal story, memory or opinion rather than research
- is specific enough to spark an idea (a concrete moment, object or question), not generic like "write about your day"
- is warm and encouraging, and suitable for any reader

Reply with only the prompt text: no title, quotation marks, emoji or explanation.`;

const FALLBACK_PROMPTS = [
    "Describe a meal that tasted like a specific place. Where were you, and who were you with?",
    "What's a book you read at the exact right moment in your life? What did it give you?",
    "Write about a family tradition you'd like to keep, and one you'd quietly retire.",
    "Think of a trip that didn't go to plan. What happened instead, and what do you remember most?",
    "What's something you learned outside of a classroom that changed how you see the world?",
    "Describe a piece of art, music or architecture that stopped you in your tracks.",
    "Write about a recipe you've changed so much it's now your own. What did you change, and why?",
    "Who taught you something you still use every week? Tell the story of how you learned it.",
    "Describe a small, ordinary place in your neighborhood as if you were seeing it for the first time.",
    "What's a skill you'd love to learn this year? Write about what first made you curious.",
    "Write about an object in your home that carries a story. How did it come to you?",
    "Pick a season and describe the smells, sounds and foods that mean home to you during it.",
    "What advice would you give someone visiting the place you grew up?",
    "Write about a conversation that changed your mind about something."
];

let client = null;
let inFlight = null;       // shared promise, so simultaneous visitors trigger only one request
let lastFailureAt = 0;

// Today's date on this computer as YYYY-MM-DD (not UTC, so "today" matches the clock you see)
function todayKey(date = new Date()) {
    const pad = (n) => String(n).padStart(2, "0");
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function fallbackPrompt(dateKey) {
    const dayNumber = Math.floor(Date.parse(`${dateKey}T00:00:00Z`) / 86_400_000);
    return { text: FALLBACK_PROMPTS[dayNumber % FALLBACK_PROMPTS.length], source: "library", date: dateKey };
}

function coolingDown() {
    return Date.now() - lastFailureAt < RETRY_AFTER_FAILURE_MS;
}

async function readSavedPrompt(dateKey) {
    const { rows } = await pool.query("SELECT prompt FROM daily_prompts WHERE prompt_date = $1", [dateKey]);
    return rows[0] ? { text: rows[0].prompt, source: "claude", date: dateKey } : null;
}

async function askClaude(dateKey) {
    // Credentials come from ANTHROPIC_API_KEY (e.g. in .env) or an `ant auth login` profile
    client ??= new Anthropic({ timeout: 60_000, maxRetries: 1 });

    // Show Claude recent prompts so it doesn't repeat itself
    const recent = await pool.query(
        "SELECT prompt FROM daily_prompts WHERE prompt_date < $1 ORDER BY prompt_date DESC LIMIT 14",
        [dateKey]
    );
    const today = new Date(`${dateKey}T12:00:00`).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" });
    const recentList = recent.rows.length
        ? `\n\nRecent prompts to avoid repeating:\n${recent.rows.map((r) => `- ${r.prompt}`).join("\n")}`
        : "";

    const response = await client.beta.messages.create({
        model: MODEL,
        max_tokens: 16000,
        output_config: { effort: "low" }, // a short creative prompt doesn't need deep reasoning
        // If Claude Opus 5.5 declines a request, the API retries it on a fallback model
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
        system: SYSTEM_PROMPT,
        messages: [{ role: "user", content: `Today is ${today}. Write today's prompt.${recentList}` }]
    });

    if (response.stop_reason !== "end_turn") {
        throw new Error(`Claude stopped early (${response.stop_reason})`);
    }

    const text = response.content
        .filter((block) => block.type === "text")
        .map((block) => block.text)
        .join(" ")
        .replace(/\s+/g, " ")
        .replace(/^["“'\s]+|["”'\s]+$/g, "")
        .trim();

    if (!text || text.length > 400) {
        throw new Error("Claude's reply wasn't a usable prompt");
    }

    // If two requests raced, keep whichever was saved first
    await pool.query(
        "INSERT INTO daily_prompts (prompt_date, prompt) VALUES ($1, $2) ON CONFLICT (prompt_date) DO NOTHING",
        [dateKey, text]
    );
    return readSavedPrompt(dateKey);
}

function describeError(err) {
    if (err instanceof Anthropic.AuthenticationError) {
        return "Claude API credentials were rejected. Check ANTHROPIC_API_KEY in .env.";
    }
    if (err instanceof Anthropic.RateLimitError) return "Claude API rate limit reached.";
    if (err instanceof Anthropic.APIConnectionError) return "Couldn't reach the Claude API.";
    if (err instanceof Anthropic.APIError && err.status) return `Claude API error: ${err.message}`; // message starts with the status code
    if (/authentication method/i.test(err.message)) {
        return "No Claude API credentials found. Run `ant auth login`, or add ANTHROPIC_API_KEY to .env.";
    }
    return `${err.message}.`;
}

// Returns today's prompt right away if it's known (saved, or the library one while
// Claude is unavailable). Returns null if it still needs to be written.
export async function peekDailyPrompt() {
    const dateKey = todayKey();
    const saved = await readSavedPrompt(dateKey);
    if (saved) return saved;
    return coolingDown() ? fallbackPrompt(dateKey) : null;
}

// Always resolves with a prompt: Claude's if possible, otherwise the library's.
export async function getDailyPrompt() {
    const dateKey = todayKey();
    const known = await peekDailyPrompt();
    if (known) return known;

    inFlight ??= askClaude(dateKey)
        .catch((err) => {
            lastFailureAt = Date.now();
            console.error(`Daily prompt: ${describeError(err)} Using a prompt from the built-in list for now.`);
            return fallbackPrompt(dateKey);
        })
        .finally(() => {
            inFlight = null;
        });
    return inFlight;
}
