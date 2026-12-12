/* global Phaser */
import { CHAR_W, CHAR_H, FRAMES, FRAME_COUNT, PROPS, drawCharacterSheet, lookFor } from './sprites.js';
import { SCALE, WORLD, seatOf, SPOTS, queueSpot, pathBetween, DOOR } from './layout.js';

const S = SCALE;
const U = (v) => v * S; // units -> screen px
const SPEED = 42;       // units per second

const IDLE_LINES = {
  scout: ['Any new jobs? 👀', 'This brief is so vague…', 'Found a red flag 🚩', 'Coffee first ☕'],
  sales: ['Short proposals win.', 'Client problem first!', 'Price it right 💰', 'Ahlan! 👋'],
  pm: ['Tasks, tasks, tasks 📋', 'Who took my marker?', 'Deadline check ⏰', 'Small & testable!'],
  backend: ['Index that column.', 'Tests are green ✅', 'SELECT coffee;', '404: sleep not found'],
  frontend: ['1px off… 😤', 'Looks crisp ✨', 'Dark mode?', 'Flexbox again'],
  automation: ['Automate it! 🤖', 'n8n flow ready', 'Webhooks everywhere', 'Bots never sleep'],
  design: ['Who is the user?', 'More whitespace', 'Nice palette 🎨', 'Sketching…'],
  qa: ['Found a bug 🐞', 'Edge case!', 'Works on my machine?', 'Ship it… after tests'],
};
const CHAT_LINES = ['Did you see that job?', 'Haha 😄', 'Lunch later?', 'Nice work today!', 'Tea or coffee?', 'Big client coming 👀', 'Mafeesh moshkela 👍'];

export class OfficeScene extends Phaser.Scene {
  constructor() { super('office'); this.staff = new Map(); this.onSelect = () => {}; }

  // ---------- textures ----------
  makeTexture(key, w, h, draw) {
    if (this.textures.exists(key)) return;
    const t = this.textures.createCanvas(key, w, h);
    const ctx = t.getContext();
    ctx.imageSmoothingEnabled = false;
    draw(ctx);
    t.refresh();
    return t;
  }

  makeCharacter(code) {
    const key = `char-${code}`;
    if (this.textures.exists(key)) return key;
    const t = this.textures.createCanvas(key, CHAR_W * FRAME_COUNT, CHAR_H);
    drawCharacterSheet(t.getContext(), lookFor(code));
    t.refresh();
    for (let f = 0; f < FRAME_COUNT; f++) t.add(f, 0, f * CHAR_W, 0, CHAR_W, CHAR_H);
    const anim = (name, frames, rate, repeat = -1) => this.anims.create({ key: `${code}-${name}`, frames: frames.map((frame) => ({ key, frame })), frameRate: rate, repeat });
    anim('idle', [0, 0, 0, 0, 0, 0, 0, 1], 4);
    anim('walkDown', FRAMES.walkDown, 8);
    anim('walkUp', FRAMES.walkUp, 8);
    anim('walkSide', FRAMES.walkSide, 8);
    anim('type', FRAMES.type, 7);
    anim('sit', FRAMES.sit, 1);
    anim('wave', FRAMES.wave, 3);
    anim('back', [7], 1);
    anim('side', [11], 1);
    return key;
  }

  create() {
    for (const [k, p] of Object.entries(PROPS)) {
      if (p.frames) for (let f = 0; f < p.frames; f++) this.makeTexture(`${k}-${f}`, p.w, p.h, (ctx) => p.draw(ctx, f));
      else this.makeTexture(k, p.w, p.h, (ctx) => p.draw(ctx));
    }
    this.drawRoom();
    this.addFurniture();
    this.addCat();
    this.time.addEvent({ delay: 30_000, loop: true, callback: () => this.applyDaylight() });
    this.applyDaylight();
    this.readyCb?.(this);
  }

  // ---------- room ----------
  drawRoom() {
    const g = this.add.graphics().setDepth(-1000);
    // floor planks
    g.fillStyle(0xb98a5e).fillRect(0, U(WORLD.wallH), U(WORLD.w), U(WORLD.h));
    for (let y = WORLD.wallH; y < WORLD.h; y += 8) {
      g.fillStyle(0xa77a50).fillRect(0, U(y + 7), U(WORLD.w), U(1));
      const off = ((y / 8) % 2) * 22;
      for (let x = off; x < WORLD.w; x += 44) g.fillStyle(0x9a6f48).fillRect(U(x), U(y), U(1), U(7));
    }
    // lounge carpet tint (right side)
    g.fillStyle(0x8fa3a8, 0.18).fillRect(U(212), U(WORLD.wallH), U(WORLD.w - 212), U(WORLD.h));
    // wall
    g.fillStyle(0xe6dcc6).fillRect(0, 0, U(WORLD.w), U(WORLD.wallH));
    g.fillStyle(0xd8ccb2).fillRect(0, U(30), U(WORLD.w), U(12));
    g.fillStyle(0x7a5a40).fillRect(0, U(WORLD.wallH - 4), U(WORLD.w), U(4));
    g.fillStyle(0x5e3b27).fillRect(0, U(WORLD.wallH - 1), U(WORLD.w), U(1));
    // windows (sky drawn separately so it can change with time of day)
    this.sky = this.add.graphics().setDepth(-999);
    this.windows = [10, 50, 90].map((x) => ({ x, y: 6 }));
    for (const w of this.windows) this.add.image(U(w.x), U(w.y), 'window').setOrigin(0).setScale(S).setDepth(-998);
    // sign
    const sign = this.add.graphics().setDepth(-997);
    sign.fillStyle(0x2a2d38).fillRoundedRect(U(132), U(8), U(44), U(14), U(2));
    this.add.text(U(154), U(15), 'AI AGENCY', { fontFamily: 'monospace', fontSize: '15px', fontStyle: 'bold', color: '#f2a93b' })
      .setOrigin(0.5).setDepth(-996).setResolution(2);
    // clock
    this.clock = this.add.graphics().setDepth(-996);
    this.drawClock();
    this.time.addEvent({ delay: 10_000, loop: true, callback: () => this.drawClock() });
    // owner's door
    this.add.image(U(DOOR.x), U(DOOR.y), 'door').setOrigin(0).setScale(S).setDepth(-995);
    this.add.text(U(DOOR.x + 11), U(DOOR.y + 10.5), 'YOU', { fontFamily: 'monospace', fontSize: '11px', fontStyle: 'bold', color: '#2a2d38' })
      .setOrigin(0.5).setDepth(-994).setResolution(2);
    // light pools for night time
    this.night = this.add.rectangle(0, 0, U(WORLD.w), U(WORLD.h), 0x0b1030, 0).setOrigin(0).setDepth(5000);
  }

  drawClock() {
    const g = this.clock; g.clear();
    const cx = U(196), cy = U(16), r = U(7);
    g.fillStyle(0x2a2d38).fillCircle(cx, cy, r + U(1)); g.fillStyle(0xfdfbf5).fillCircle(cx, cy, r);
    const now = new Date();
    const hand = (ang, len, w, c) => { g.lineStyle(w, c).beginPath().moveTo(cx, cy).lineTo(cx + Math.sin(ang) * len, cy - Math.cos(ang) * len).strokePath(); };
    hand(((now.getHours() % 12) + now.getMinutes() / 60) / 12 * Math.PI * 2, r * 0.55, 3, 0x2a2d38);
    hand(now.getMinutes() / 60 * Math.PI * 2, r * 0.8, 2, 0x2a2d38);
  }

  applyDaylight() {
    const h = new Date().getHours() + new Date().getMinutes() / 60;
    const sky = h < 5 || h >= 20 ? [0x0b1338, 0x1a2350] : h < 7 ? [0xf5a65b, 0x8fb8e8] : h < 17 ? [0x7cc4ff, 0xbfe6ff] : h < 19 ? [0xf08a4b, 0x6d6bb3] : [0x2b2f6b, 0x4b3a7a];
    this.sky.clear();
    for (const w of this.windows) {
      this.sky.fillStyle(sky[0]).fillRect(U(w.x + 2), U(w.y + 2), U(30), U(10));
      this.sky.fillStyle(sky[1]).fillRect(U(w.x + 2), U(w.y + 12), U(30), U(10));
      if (h < 5 || h >= 20) { this.sky.fillStyle(0xffffff).fillRect(U(w.x + 6), U(w.y + 5), S, S).fillRect(U(w.x + 24), U(w.y + 8), S, S); }
      else { this.sky.fillStyle(0xffffff, 0.9).fillRect(U(w.x + 5), U(w.y + 6), U(8), U(2)).fillRect(U(w.x + 20), U(w.y + 15), U(6), U(2)); }
    }
    const darkness = h < 5 || h >= 21 ? 0.32 : h < 7 || h >= 19 ? 0.18 : 0;
    this.night.setFillStyle(0x0b1030, darkness);
    this.lamps?.forEach((l) => l.setAlpha(darkness ? 0.55 : 0));
  }

  addFurniture() {
    const prop = (key, x, y, opts = {}) => {
      const img = this.add.image(U(x), U(y), key).setOrigin(opts.ox ?? 0.5, opts.oy ?? 1).setScale(S);
      img.setDepth(opts.depth ?? U(y));
      return img;
    };
    this.lamps = [];
    // desks + chairs
    this.desks = new Map();
    for (const code of ['scout', 'sales', 'pm', 'backend', 'frontend', 'automation', 'design', 'qa']) {
      const seat = seatOf(code);
      prop('chair', seat.x, seat.y - 6, { depth: U(seat.y) - 2 });
      const desk = prop('desk', seat.x, seat.y + 8, { depth: U(seat.y + 8) });
      const glow = this.add.rectangle(U(seat.x), U(seat.y - 4), U(14), U(4), 0x5cc8ff, 0).setDepth(U(seat.y + 8) + 1);
      const led = this.add.image(U(seat.x + 5), U(seat.y - 3), 'monitorLed').setScale(S).setDepth(U(seat.y + 8) + 2).setAlpha(0.3);
      this.desks.set(code, { desk, glow, led });
    }
    prop('whiteboard', 200, 38, { depth: U(40) });
    prop('shelf', 331, 50);
    prop('coffee', 290, 54);
    prop('cooler', 317, 56);
    prop('printer', 240, 120);
    prop('plant', 222, 50); prop('plant', 6, 222); prop('plant', 346, 222); prop('plant', 214, 140); prop('plant', 186, 222);
    prop('rug', 276, 208, { depth: -500 });
    prop('couch', 276, 200, { depth: U(200) - 1 });
    prop('coffeeTable', 276, 216);
    prop('meetingTable', 55, 196);
    prop('lamp', 302, 180);
    this.lamps.push(this.add.circle(U(302), U(158), U(22), 0xffe9a8, 0).setDepth(4999).setBlendMode(Phaser.BlendModes.ADD));
    this.lamps.push(this.add.circle(U(55), U(185), U(26), 0xffe9a8, 0).setDepth(4999).setBlendMode(Phaser.BlendModes.ADD));
    // steam from the coffee machine
    this.time.addEvent({ delay: 900, loop: true, callback: () => {
      const s = this.add.image(U(290 + Phaser.Math.Between(-1, 1)), U(28), 'steam').setScale(S).setAlpha(0.7).setDepth(U(60));
      this.tweens.add({ targets: s, y: s.y - U(12), alpha: 0, duration: 1800, onComplete: () => s.destroy() });
    } });
  }

  // ---------- the office cat ----------
  addCat() {
    this.anims.create({ key: 'cat-walk', frames: [{ key: 'cat-0' }, { key: 'cat-1' }], frameRate: 6, repeat: -1 });
    const cat = this.add.sprite(U(270), U(214), 'cat-0').setOrigin(0.5, 1).setScale(S);
    this.cat = cat;
    const wander = () => {
      if (Math.random() < 0.35) {
        cat.anims.stop(); cat.setTexture('catSleep');
        const z = this.add.text(cat.x + U(4), cat.y - U(10), 'z', { fontFamily: 'monospace', fontSize: '12px', color: '#fff' }).setDepth(cat.depth + 1);
        this.tweens.add({ targets: z, y: z.y - U(8), alpha: 0, duration: 2200, repeat: 3, onComplete: () => z.destroy() });
        this.time.delayedCall(9000, wander);
        return;
      }
      const tx = Phaser.Math.Between(20, 340), ty = Phaser.Utils.Array.GetRandom([158, 205, 110]);
      cat.play('cat-walk'); cat.setFlipX(U(tx) < cat.x);
      const d = Phaser.Math.Distance.Between(cat.x, cat.y, U(tx), U(ty));
      this.tweens.add({ targets: cat, x: U(tx), y: U(ty), duration: (d / S / 25) * 1000,
        onUpdate: () => cat.setDepth(cat.y), onComplete: () => { cat.anims.stop(); cat.setTexture('cat-0'); this.time.delayedCall(Phaser.Math.Between(2000, 6000), wander); } });
    };
    this.time.delayedCall(1500, wander);
    cat.setInteractive({ useHandCursor: true }).on('pointerdown', () => this.floatText(cat.x, cat.y - U(12), 'meow 🐱'));
  }

  floatText(x, y, text) {
    const t = this.add.text(x, y, text, { fontFamily: 'system-ui, sans-serif', fontSize: '14px', color: '#fff', stroke: '#1b1420', strokeThickness: 4 })
      .setOrigin(0.5).setDepth(6000).setResolution(2);
    this.tweens.add({ targets: t, y: y - U(10), alpha: 0, duration: 1600, onComplete: () => t.destroy() });
  }

  update() {
    for (const s of this.staff.values()) s.overlay.setPosition(s.box.x, s.box.y);
  }

  // ---------- staff ----------
  /** Sync with the server's agent list. Creates new staff, updates status of existing ones. */
  setAgents(agents) {
    agents.forEach((a, i) => {
      if (!this.staff.has(a.code)) this.spawn(a, i);
      this.updateAgent(a);
    });
  }

  spawn(agent, index) {
    const tex = this.makeCharacter(agent.code);
    const seat = seatOf(agent.code, index);
    const sprite = this.add.sprite(0, 0, tex, 0).setOrigin(0.5, 1).setScale(S);
    const shadow = this.add.ellipse(0, 0, U(10), U(3), 0x000000, 0.22);
    const ring = this.add.ellipse(0, 0, U(16), U(6)).setStrokeStyle(3, 0xd63031, 1).setVisible(false);
    const name = this.add.text(0, U(2), agent.name, { fontFamily: 'system-ui, sans-serif', fontSize: '13px', fontStyle: 'bold', color: '#fff', stroke: '#1b1420', strokeThickness: 4 })
      .setOrigin(0.5, 0).setResolution(2);
    const dot = this.add.circle(0, 0, 4, 0x95a5a6).setStrokeStyle(2, 0x1b1420);
    const bang = this.add.image(0, -U(CHAR_H + 4), 'bubbleBang').setOrigin(0.5, 1).setScale(S).setVisible(false);
    const box = this.add.container(U(seat.x), U(seat.y), [shadow, ring, sprite]);
    // Labels, "!" and speech bubbles live on an overlay so furniture never hides them.
    const overlay = this.add.container(U(seat.x), U(seat.y), [name, dot, bang]).setDepth(4500);
    box.setSize(U(CHAR_W), U(CHAR_H)).setInteractive(new Phaser.Geom.Rectangle(-U(CHAR_W) / 2, -U(CHAR_H), U(CHAR_W), U(CHAR_H) + U(6)), Phaser.Geom.Rectangle.Contains);
    box.on('pointerdown', () => this.onSelect(agent.code));
    box.on('pointerover', () => sprite.setTint(0xfff3c4));
    box.on('pointerout', () => sprite.clearTint());
    const s = { agent, code: agent.code, index, box, overlay, sprite, name, dot, bang, ring, pos: { x: seat.x, y: seat.y },
      behavior: null, token: 0, bubble: null, sitting: false };
    this.layoutName(s);
    this.staff.set(agent.code, s);
    this.tweens.add({ targets: bang, y: bang.y - U(3), duration: 380, yoyo: true, repeat: -1, ease: 'Sine.inOut' });
    this.tweens.add({ targets: ring, scaleX: 1.25, scaleY: 1.25, alpha: 0.35, duration: 700, yoyo: true, repeat: -1 });
    // stagger first appearance: walk in from the door
    s.pos = { x: DOOR.x + 11, y: 60 };
    box.setPosition(U(s.pos.x), U(s.pos.y)).setDepth(U(s.pos.y));
    return s;
  }

  layoutName(s) {
    s.dot.setPosition(-s.name.width / 2 - 7, U(2) + s.name.height / 2);
  }

  updateAgent(agent) {
    const s = this.staff.get(agent.code);
    if (!s) return;
    const prev = s.agent;
    s.agent = agent;
    const color = { working: 0x2ecc71, idle: 0xf1c40f, waiting: 0xd63031, offline: 0x7f8c8d }[agent.status] ?? 0x95a5a6;
    s.dot.setFillStyle(color);
    const desk = this.desks.get(agent.code);
    const changed = !s.behavior || prev.status !== agent.status || prev.currentActivity !== agent.currentActivity;
    if (!changed) return;
    if (agent.status === 'working') this.startWorking(s, desk);
    else if (agent.status === 'waiting') this.startWaiting(s);
    else if (!s.behavior || prev.status !== agent.status || s.behavior === 'spawn') this.startIdle(s, 800 + s.index * 500);
  }

  // movement ------------------------------------------------------------------
  walkTo(s, target, token) {
    return new Promise((resolve) => {
      if (s.sitting) { s.sitting = false; s.box.y -= U(0); }
      const pts = pathBetween(s.pos, target);
      const step = () => {
        if (token !== s.token) return resolve(false);
        const p = pts.shift();
        if (!p) return resolve(true);
        const dx = p.x - s.pos.x, dy = p.y - s.pos.y;
        const dir = Math.abs(dx) > Math.abs(dy) ? 'side' : dy < 0 ? 'up' : 'down';
        s.sprite.setFlipX(dir === 'side' && dx < 0);
        s.sprite.play(`${s.code}-${dir === 'side' ? 'walkSide' : dir === 'up' ? 'walkUp' : 'walkDown'}`, true);
        const dist = Math.hypot(dx, dy);
        this.tweens.add({ targets: s.box, x: U(p.x), y: U(p.y), duration: Math.max(60, (dist / SPEED) * 1000),
          onUpdate: () => s.box.setDepth(s.box.y),
          onComplete: () => { s.pos = { x: p.x, y: p.y }; step(); } });
      };
      step();
    });
  }

  face(s, dir) {
    s.sprite.setFlipX(dir === 'left');
    if (dir === 'up') s.sprite.play(`${s.code}-back`);
    else if (dir === 'left' || dir === 'right') s.sprite.play(`${s.code}-side`);
    else s.sprite.play(`${s.code}-idle`);
  }

  wait(ms, s, token) { return new Promise((r) => this.time.delayedCall(ms, () => r(token === s.token))); }

  newBehavior(s, name) {
    s.token++;
    s.behavior = name;
    this.tweens.killTweensOf(s.box);
    s.bang.setVisible(false); s.ring.setVisible(false);
    const desk = this.desks.get(s.code);
    if (desk) { desk.glow.setFillStyle(0x5cc8ff, 0); desk.led.setAlpha(0.3); }
    return s.token;
  }

  async sitAt(s, seat, token, anim = 'sit') {
    if (!(await this.walkTo(s, { x: seat.x, y: seat.y - 18 }, token))) return false;
    if (!(await this.walkTo(s, seat, token))) return false;
    s.sitting = true;
    s.sprite.setFlipX(false).play(`${s.code}-${anim}`);
    return true;
  }

  async startWorking(s) {
    const token = this.newBehavior(s, 'working');
    const activity = s.agent.currentActivity || 'Working…';
    this.say(s.code, activity, 3500);
    if (s.code === 'pm' && /plan/i.test(activity)) {
      const spot = SPOTS.whiteboard[0];
      if (!(await this.walkTo(s, spot, token))) return;
      this.face(s, 'up');
      while (token === s.token) {
        if (!(await this.wait(1200, s, token))) return;
        s.sprite.play(`${s.code}-wave`); // drawing on the board
        if (!(await this.wait(900, s, token))) return;
        this.face(s, 'up');
      }
      return;
    }
    const seat = seatOf(s.code, s.index);
    if (!(await this.sitAt(s, seat, token, 'type'))) return;
    const desk = this.desks.get(s.code);
    if (desk) {
      desk.led.setAlpha(1);
      this.tweens.add({ targets: desk.glow, fillAlpha: { from: 0.15, to: 0.35 }, duration: 600, yoyo: true, repeat: -1 });
    }
    while (token === s.token) {
      if (!(await this.wait(Phaser.Math.Between(700, 1400), s, token))) return;
      const sym = Phaser.Utils.Array.GetRandom(['</>', '{ }', '01', '✎', '⌨', '✓']);
      this.floatText(U(seat.x + Phaser.Math.Between(-6, 6)), U(seat.y - 22), sym);
    }
  }

  async startWaiting(s) {
    const token = this.newBehavior(s, 'waiting');
    const waitingStaff = [...this.staff.values()].filter((x) => x.behavior === 'waiting');
    const slot = waitingStaff.indexOf(s);
    s.bang.setVisible(true); s.ring.setVisible(true);
    this.say(s.code, s.agent.currentActivity?.replace(/^Waiting for you: /, 'Need your OK: ') || 'Need your OK!', 5000);
    if (!(await this.walkTo(s, queueSpot(Math.max(0, slot)), token))) return;
    this.face(s, 'up');
    while (token === s.token) {
      if (!(await this.wait(Phaser.Math.Between(2500, 4500), s, token))) return;
      s.sprite.play(`${s.code}-wave`);
      if (!(await this.wait(1400, s, token))) return;
      this.face(s, Math.random() < 0.5 ? 'up' : 'down');
    }
  }

  async startIdle(s, delay = 0) {
    const token = this.newBehavior(s, 'idle');
    if (delay && !(await this.wait(delay, s, token))) return;
    const seat = seatOf(s.code, s.index);
    while (token === s.token) {
      const roll = Math.random();
      if (roll < 0.3) {
        // relax at own desk
        if (!(await this.sitAt(s, seat, token, 'sit'))) return;
        if (!(await this.wait(Phaser.Math.Between(5000, 10000), s, token))) return;
      } else if (roll < 0.45 && this.tryChat(s, token)) {
        if (!(await this.wait(9000, s, token))) return;
      } else {
        const kind = Phaser.Utils.Array.GetRandom(['coffee', 'coffee', 'cooler', 'couch', 'window', 'plant', 'shelf', 'printer']);
        const options = SPOTS[kind].filter((spot) => ![...this.staff.values()].some((o) => o !== s && o.target === spot));
        const spot = options.length ? Phaser.Utils.Array.GetRandom(options) : null;
        if (!spot) continue;
        s.target = spot;
        const ok = spot.sit ? await this.sitAt(s, spot, token, 'sit') : await this.walkTo(s, spot, token);
        if (!ok) { s.target = null; return; }
        if (!spot.sit) this.face(s, spot.face);
        if (Math.random() < 0.6) {
          const lines = IDLE_LINES[s.code] ?? ['…'];
          this.say(s.code, kind === 'coffee' ? '☕ refill' : Phaser.Utils.Array.GetRandom(lines), 2600);
        }
        if (!(await this.wait(Phaser.Math.Between(3500, 8000), s, token))) { s.target = null; return; }
        s.target = null;
      }
    }
  }

  tryChat(s, token) {
    const partner = [...this.staff.values()].find((o) => o !== s && o.behavior === 'idle' && !o.chatting && !o.target);
    const free = SPOTS.meeting;
    if (!partner) return false;
    s.chatting = partner.chatting = true;
    const ptoken = this.newBehavior(partner, 'idle');
    (async () => {
      const okA = this.walkTo(s, free[0], token);
      const okB = this.walkTo(partner, free[1], ptoken);
      await Promise.all([okA, okB]);
      if (token !== s.token || ptoken !== partner.token) { s.chatting = partner.chatting = false; return; }
      this.face(s, 'right'); this.face(partner, 'left');
      for (let i = 0; i < 3; i++) {
        const who = i % 2 ? partner : s;
        this.say(who.code, Phaser.Utils.Array.GetRandom(CHAT_LINES), 2200);
        if (!(await this.wait(2600, s, token))) break;
      }
      s.chatting = partner.chatting = false;
      if (ptoken === partner.token) this.startIdle(partner, 500);
    })();
    return true;
  }

  // ---------- speech bubbles ----------
  say(code, text, ms = 3000) {
    const s = this.staff.get(code);
    if (!s || !text) return;
    if (s.bubble) { s.bubble.destroy(); s.bubble = null; }
    const label = text.length > 46 ? `${text.slice(0, 44)}…` : text;
    const t = this.add.text(0, 0, label, { fontFamily: 'system-ui, sans-serif', fontSize: '13px', color: '#1b1420', wordWrap: { width: 190 } })
      .setOrigin(0.5).setResolution(2);
    const w = t.width + 16, h = t.height + 10;
    const g = this.add.graphics();
    g.fillStyle(0xffffff, 0.96).fillRoundedRect(-w / 2, -h / 2, w, h, 6).lineStyle(2, 0x1b1420, 1).strokeRoundedRect(-w / 2, -h / 2, w, h, 6);
    g.fillStyle(0xffffff, 1).fillTriangle(-5, h / 2 - 1, 5, h / 2 - 1, 0, h / 2 + 7);
    g.lineStyle(2, 0x1b1420).beginPath().moveTo(-5, h / 2).lineTo(0, h / 2 + 7).lineTo(5, h / 2).strokePath();
    const bubble = this.add.container(0, -U(CHAR_H) - h / 2 - 10, [g, t]);
    s.overlay.add(bubble);
    s.bubble = bubble;
    bubble.setScale(0.6).setAlpha(0);
    this.tweens.add({ targets: bubble, scale: 1, alpha: 1, duration: 160, ease: 'Back.out' });
    this.time.delayedCall(ms, () => {
      if (s.bubble !== bubble) return;
      this.tweens.add({ targets: bubble, alpha: 0, duration: 250, onComplete: () => { bubble.destroy(); if (s.bubble === bubble) s.bubble = null; } });
    });
  }

  celebrate() {
    for (const s of this.staff.values()) {
      this.tweens.add({ targets: s.sprite, y: s.sprite.y - U(4), duration: 160, yoyo: true, repeat: 2 });
    }
    for (let i = 0; i < 40; i++) {
      const c = Phaser.Utils.Array.GetRandom([0xf2a93b, 0xe2574c, 0x2fa39a, 0x9b59b6, 0x3d6fd8]);
      const p = this.add.rectangle(U(Phaser.Math.Between(10, 340)), -10, U(2), U(2), c).setDepth(7000);
      this.tweens.add({ targets: p, y: U(WORLD.h) + 10, angle: 360, duration: Phaser.Math.Between(1500, 3000), delay: Phaser.Math.Between(0, 600), onComplete: () => p.destroy() });
    }
  }
}

export function createOffice(parent, onReady) {
  const scene = new OfficeScene();
  const game = new Phaser.Game({
    type: Phaser.AUTO,
    parent,
    width: U(WORLD.w),
    height: U(WORLD.h),
    backgroundColor: '#1b1420',
    pixelArt: true,
    scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
    scene: [scene],
  });
  window.__game = game;
  scene.readyCb = (sc) => onReady(sc, game);
  return { scene, game };
}
