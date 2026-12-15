// Agent 4, optional part: when the rules can't tell whether a posting is a
// UK student role, ask Claude Haiku once, with a strict JSON schema. Only if
// ANTHROPIC_API_KEY is set, at most config.llm.dailyCap calls a day and only
// while this month's spend is under config.llm.monthlySpendCapUsd. With no
// key (or over a cap) the posting simply goes to the admin queue.
//
// The model only classifies. It never supplies dates, pay or any other fact:
// those come from the advert's own text, or stay empty.
//
// The SDK (@anthropic-ai/sdk) is installed by the workflow only when the key
// is set; nothing else in the repository depends on it.

import { PROGRAMME_FUNCTIONS } from '../../programmes.js';

const TYPES = ['Summer internship', 'Year in industry', 'Spring week', 'Insight day', 'Graduate scheme', 'Other'];

export const CLASSIFY_SCHEMA = {
  type: 'object',
  properties: {
    isStudentRole: { type: 'boolean', description: 'True only for roles meant for current undergraduate (or school-leaver) students: internships, placements, year in industry, spring weeks, insight days.' },
    type: { type: 'string', enum: TYPES },
    function: { type: 'string', enum: PROGRAMME_FUNCTIONS },
    ukLocation: { type: 'string', enum: ['yes', 'no', 'not stated'] },
    reason: { type: 'string', description: 'One short sentence, in your own words.' },
  },
  required: ['isStudentRole', 'type', 'function', 'ukLocation', 'reason'],
  additionalProperties: false,
};

const SYSTEM = `You sort job adverts for a website that lists internships and placements at UK biotech and life-science employers for university students.
Decide from the advert only. A student role is one meant for people still at university (or about to start): summer internships, industrial placements, year in industry, sandwich placements, spring weeks, insight days. Roles for graduates, PhD holders or experienced staff are not student roles, even if they say "junior" or "entry level".
Answer "not stated" for the UK location when the advert doesn't say where the role is.`;

export function createClassifier({ config, apiKey = process.env.ANTHROPIC_API_KEY, spentThisMonthUsd = 0, client = null, log = () => {} } = {}) {
  const usage = { calls: 0, inputTokens: 0, outputTokens: 0, usd: 0, skipped: 0, errors: 0 };
  const enabled = config.llm.enabled && Boolean(apiKey || client);
  let sdk = client;

  async function getClient() {
    if (sdk) return sdk;
    try {
      const { default: Anthropic } = await import('@anthropic-ai/sdk');
      sdk = new Anthropic({ apiKey });
    } catch {
      log('  LLM: @anthropic-ai/sdk is not installed, so uncertain postings go to the queue.');
      sdk = false;
    }
    return sdk;
  }

  const overCap = () => usage.calls >= config.llm.dailyCap || spentThisMonthUsd + usage.usd >= config.llm.monthlySpendCapUsd;

  async function classify(posting) {
    if (!enabled) return null;
    if (overCap()) { usage.skipped += 1; return null; }
    const anthropic = await getClient();
    if (!anthropic) return null;
    const advert = [`Employer: ${posting.employer}`, `Title: ${posting.title}`, `Locations: ${(posting.locations || []).join('; ') || 'not stated'}`, '', String(posting.text || '').slice(0, config.llm.maxInputChars)].join('\n');
    try {
      const response = await anthropic.messages.create({
        model: config.llm.model,
        max_tokens: 2000,
        system: SYSTEM,
        output_config: { effort: 'low', format: { type: 'json_schema', schema: CLASSIFY_SCHEMA } },
        messages: [{ role: 'user', content: advert }],
      });
      usage.calls += 1;
      usage.inputTokens += response.usage?.input_tokens || 0;
      usage.outputTokens += response.usage?.output_tokens || 0;
      usage.usd = (usage.inputTokens * config.llm.inputUsdPerMillion + usage.outputTokens * config.llm.outputUsdPerMillion) / 1e6;
      if (response.stop_reason !== 'end_turn') return null; // refusal or max_tokens: leave it to a person
      const text = response.content.find(block => block.type === 'text')?.text;
      const answer = JSON.parse(text);
      if (typeof answer.isStudentRole !== 'boolean' || !TYPES.includes(answer.type)) return null;
      return { isStudentRole: answer.isStudentRole, type: answer.type, function: answer.function, isUk: answer.ukLocation === 'yes' ? true : answer.ukLocation === 'no' ? false : null, reason: String(answer.reason || '').slice(0, 200) };
    } catch (error) {
      usage.errors += 1;
      log(`  LLM: ${error.status || ''} ${error.message}`);
      return null;
    }
  }

  return { enabled, classify, usage };
}
