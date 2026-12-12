// Idempotent seed: platforms + the office staff. Safe to run many times.
import { fileURLToPath } from 'node:url';
import { query, closePool } from './pool.js';

export const PLATFORMS = [
  { code: 'upwork', name: 'Upwork', base_url: 'https://www.upwork.com' },
  { code: 'freelancer', name: 'Freelancer', base_url: 'https://www.freelancer.com' },
  { code: 'mostaql', name: 'Mostaql', base_url: 'https://mostaql.com' },
  { code: 'khamsat', name: 'Khamsat', base_url: 'https://khamsat.com' },
  { code: 'other', name: 'Other / Direct client', base_url: null },
];

// Disclosure defaults to ON until the owner confirms each platform's current AI policy
// (PATCH /api/platforms/:code). Better to over-disclose than break a ToS.
const DISCLOSURE_NOTE =
  'Default ON. Check the platform\'s current Terms on AI-assisted work, then update this flag.';

// v1 staff are enabled; specialists exist (so the office can show them) but stay disabled.
export const AGENTS = [
  { code: 'scout', name: 'Nour', role: 'Job Scout', model_tier: 'light', avatar_key: 'nour', enabled: 1,
    personality: 'Curious and fast. Reads every job post twice, loves spotting hidden requirements, hates vague briefs.' },
  { code: 'sales', name: 'Karim', role: 'Sales & Proposals', model_tier: 'smart', avatar_key: 'karim', enabled: 1,
    personality: 'Warm, confident, never pushy. Writes short proposals that answer the client\'s real problem first.' },
  { code: 'pm', name: 'Mariam', role: 'Project Manager', model_tier: 'smart', avatar_key: 'mariam', enabled: 1,
    personality: 'Calm planner with a whiteboard addiction. Breaks big jobs into small, testable tasks.' },
  { code: 'backend', name: 'Omar', role: 'Backend Engineer (Node.js/MySQL)', model_tier: 'smart', avatar_key: 'omar', enabled: 0,
    personality: 'Quiet, precise, writes tests before coffee. Thinks in APIs and indexes.' },
  { code: 'frontend', name: 'Lina', role: 'Frontend Engineer', model_tier: 'smart', avatar_key: 'lina', enabled: 0,
    personality: 'Pixel-perfect and cheerful. Will argue about spacing for ten minutes.' },
  { code: 'automation', name: 'Youssef', role: 'Automation & Bots (n8n, WhatsApp, Telegram)', model_tier: 'smart', avatar_key: 'youssef', enabled: 0,
    personality: 'Tinkerer. If a task is done twice, he automates it the third time.' },
  { code: 'design', name: 'Salma', role: 'UI/UX Designer', model_tier: 'smart', avatar_key: 'salma', enabled: 0,
    personality: 'Visual thinker, sketches everything, always asks "who is the user?"' },
  { code: 'qa', name: 'Hassan', role: 'QA Engineer', model_tier: 'light', avatar_key: 'hassan', enabled: 0,
    personality: 'Friendly skeptic. Breaks things on purpose so clients never do.' },
];

export async function seed({ log = console.log } = {}) {
  for (const p of PLATFORMS) {
    await query(
      `INSERT INTO platforms (code, name, base_url, ai_disclosure_required, disclosure_note)
       VALUES (?, ?, ?, TRUE, ?)
       ON DUPLICATE KEY UPDATE name = VALUES(name), base_url = VALUES(base_url)`,
      [p.code, p.name, p.base_url, DISCLOSURE_NOTE],
    );
  }
  for (const a of AGENTS) {
    await query(
      `INSERT INTO agents (code, name, role, personality, avatar_key, model_tier, enabled)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE role = VALUES(role), personality = VALUES(personality),
         avatar_key = VALUES(avatar_key), model_tier = VALUES(model_tier)`,
      [a.code, a.name, a.role, a.personality, a.avatar_key, a.model_tier, a.enabled],
    );
  }
  const [{ n }] = await query('SELECT COUNT(*) AS n FROM profile');
  if (n === 0) {
    await query(`INSERT INTO profile (full_name, headline, skills, services, languages)
                 VALUES (?, ?, ?, ?, ?)`, [
      'Your Name',
      'Full-stack developer: Node.js, MySQL, automations & bots',
      JSON.stringify(['Node.js', 'Express', 'MySQL', 'REST APIs', 'n8n', 'whatsapp-web.js']),
      JSON.stringify([
        'n8n / Make automations', 'WhatsApp & Telegram bots', 'Node.js APIs & backends',
        'Ticketing & booking systems', 'Full-stack web apps & dashboards',
        'AI chatbots & LLM integrations', 'API & payment integrations',
        'Landing pages', 'MySQL database design',
      ]),
      JSON.stringify(['ar', 'en']),
    ]);
  }
  log(`Seeded ${PLATFORMS.length} platforms, ${AGENTS.length} agents.`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  seed().then(closePool).catch(async (err) => {
    console.error(err);
    await closePool();
    process.exit(1);
  });
}
