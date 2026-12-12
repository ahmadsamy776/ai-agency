// Bridges the in-process event bus to the dashboard over Socket.io.
import { Server } from 'socket.io';
import { bus, EVENTS } from './events.js';

export function attachRealtime(httpServer) {
  const io = new Server(httpServer, { cors: { origin: false } });
  for (const ev of Object.values(EVENTS)) bus.on(ev, (payload) => io.emit(ev, payload));
  return io;
}
