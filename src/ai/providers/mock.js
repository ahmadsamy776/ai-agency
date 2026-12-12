// Offline provider: no network, $0. Lets you run and demo the whole office without an API key
// (AI_PROVIDER=mock). Outputs are canned but shaped exactly like the real agents' JSON.

const canned = {
  scout_parse: (input) => {
    const arabic = /[؀-ۿ]/.test(input);
    const post = input.includes('JOB POST:') ? input.split('JOB POST:')[1] : input;
    const title = post.split('\n').map((s) => s.trim()).find(Boolean)?.slice(0, 80) ?? 'Untitled job';
    const money = input.match(/\$\s?(\d[\d,]*)/);
    const amount = money ? Number(money[1].replace(/,/g, '')) : null;
    return {
      title, summary: arabic ? 'ملخص تجريبي للوظيفة (mock mode).' : 'Demo summary of the job (mock mode).',
      client_name: null, client_country: null,
      budget_type: amount ? 'fixed' : 'unknown', budget_min: amount, budget_max: amount, currency: 'USD',
      language: arabic ? 'ar' : 'en',
      skills: ['Node.js', 'MySQL'].filter((s) => input.toLowerCase().includes(s.toLowerCase().slice(0, 4))),
      deliverables: [], deadline: null, red_flags: [], platform_guess: null,
    };
  },
  sales_score: () => ({ fit_score: 72, recommendation: 'bid', reasons: ['Matches Node.js / MySQL skills (mock)'],
    risks: ['Scope needs one clarifying question (mock)'], suggested_price_usd: 300, estimated_days: 5 }),
  sales_proposal: (input) => {
    const arabic = /"language":\s*"ar"|Language:\s*ar/.test(input);
    return {
      proposal: arabic
        ? 'مرحبًا، هذه مسودة تجريبية (mock mode) لعرض السعر. ستظهر هنا مسودة حقيقية بلغة المشروع عند تفعيل مفتاح الـ API.'
        : 'Hi, this is a demo draft (mock mode). A real, tailored proposal will appear here once an API key is set.',
      price_usd: 300, estimated_days: 5,
      ai_disclosure_text: arabic ? 'أستخدم أدوات ذكاء اصطناعي للمساعدة، وأراجع كل العمل بنفسي.' : 'I use AI tools to assist; I review and own all work.',
      questions_for_client: ['What does "done" look like for you? (mock)'],
    };
  },
  pm_plan: () => ({
    milestones: [
      { title: 'Setup', tasks: [
        { title: 'Clarify requirements with client', description: 'Confirm scope and access.', role: 'owner', estimate_hours: 0.5 },
        { title: 'Project skeleton + DB schema', description: 'Express + MySQL base.', role: 'backend', estimate_hours: 3 } ] },
      { title: 'Build', tasks: [
        { title: 'Core API endpoints', description: 'CRUD + auth.', role: 'backend', estimate_hours: 6 },
        { title: 'Automation workflow', description: 'n8n flow for notifications.', role: 'automation', estimate_hours: 3 } ] },
      { title: 'Ship', tasks: [
        { title: 'QA pass', description: 'Test happy path and edge cases.', role: 'qa', estimate_hours: 2 },
        { title: 'Final review + delivery', description: 'Owner reviews and delivers.', role: 'owner', estimate_hours: 1 } ] },
    ],
    assumptions: ['Demo plan (mock mode)'], questions_for_client: [],
  }),
  profile_extract: () => ({ full_name: null, headline: 'Full-stack Node.js developer (mock)', summary: 'Demo profile (mock mode).',
    skills: ['Node.js', 'MySQL', 'n8n'], services: ['Node.js APIs'], languages: ['ar', 'en'], links: [],
    years_experience: null, notable_projects: [] }),
};

// Slow enough that you can watch the staff walk to their desks and type.
export function createMockProvider({ delayMs = Number(process.env.MOCK_DELAY_MS ?? 2500) } = {}) {
  return {
    name: 'mock',
    async complete({ model, messages, purpose }) {
      const input = messages.map((m) => (typeof m.content === 'string' ? m.content : JSON.stringify(m.content))).join('\n');
      await new Promise((r) => setTimeout(r, delayMs));
      const make = canned[purpose];
      const text = make ? JSON.stringify(make(input)) : 'Mock reply.';
      return { text, model, stopReason: 'end_turn',
        usage: { inputTokens: Math.ceil(input.length / 4), outputTokens: Math.ceil(text.length / 4), cacheReadTokens: 0, cacheWriteTokens: 0 } };
    },
  };
}
