// Tiny in-process job queue. Each agent works on one thing at a time, like a real employee.
// The queue lives in memory: on restart, unfinished work can be re-triggered from the API.
import { setAgentStatus, getAgent } from '../services/agents.js';
import { logActivity } from '../services/activity.js';

const queues = new Map();   // agentCode -> [{ name, run, resolve, reject }]
const busy = new Set();
const handlers = new Map(); // "agent.task" -> async fn(payload)

export function registerTask(agentCode, taskName, fn) {
  handlers.set(`${agentCode}.${taskName}`, fn);
}

/** Queue work for an agent. Returns a promise for the result (callers may ignore it). */
export function enqueue(agentCode, taskName, payload = {}) {
  const fn = handlers.get(`${agentCode}.${taskName}`);
  if (!fn) return Promise.reject(new Error(`No task ${agentCode}.${taskName}`));
  return new Promise((resolve, reject) => {
    if (!queues.has(agentCode)) queues.set(agentCode, []);
    queues.get(agentCode).push({ taskName, payload, fn, resolve, reject });
    drain(agentCode);
  });
}

async function drain(agentCode) {
  if (busy.has(agentCode)) return;
  const q = queues.get(agentCode);
  const item = q?.shift();
  if (!item) return;
  busy.add(agentCode);
  const agent = await getAgent(agentCode).catch(() => null);
  try {
    await setAgentStatus(agentCode, 'working', { activity: item.payload.activity ?? item.taskName, jobId: item.payload.jobId ?? null });
    const result = await item.fn(item.payload);
    item.resolve(result);
  } catch (err) {
    await logActivity({ agentId: agent?.id, jobId: item.payload.jobId ?? null, type: 'error',
      message: `${agent?.name ?? agentCode} hit a problem: ${err.message}` }).catch(() => {});
    item.reject(err);
  } finally {
    // If the task asked for approval, the agent stays "waiting"; otherwise back to idle.
    const now = await getAgent(agentCode).catch(() => null);
    if (now && now.status === 'working') await setAgentStatus(agentCode, 'idle').catch(() => {});
    busy.delete(agentCode);
    drain(agentCode);
  }
}

export function queueSizes() {
  return Object.fromEntries([...queues.entries()].map(([k, v]) => [k, v.length + (busy.has(k) ? 1 : 0)]));
}

/** For tests: wait until every queue is empty. */
export async function idle() {
  while ([...queues.values()].some((q) => q.length) || busy.size) await new Promise((r) => setTimeout(r, 10));
}
