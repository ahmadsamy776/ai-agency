// In-process event bus. Phase 4 bridges these events to the dashboard over Socket.io.
import { EventEmitter } from 'node:events';

export const bus = new EventEmitter();
bus.setMaxListeners(50);

export const EVENTS = {
  ACTIVITY: 'activity',            // new activity_log row
  AGENT_STATUS: 'agent:status',    // an agent changed status
  APPROVAL_CREATED: 'approval:created',
  APPROVAL_DECIDED: 'approval:decided',
  BUDGET_ALERT: 'budget:alert',
};
