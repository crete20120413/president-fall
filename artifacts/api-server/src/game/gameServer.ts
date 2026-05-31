import { Server as SocketServer } from "socket.io";
import type { Server as HttpServer } from "http";
import { logger } from "../lib/logger";

// --- Physics constants ---
const GRAVITY = -0.008;
const MAX_FALL = -0.42;
const MOVE_SPEED = 0.17;
const BLOCKER_MOVE_SPEED = 0.19;        // blocker is slightly faster
const JUMP_FORCE = 0.32;
const KNOCKUP_BASE = 0.48;             // stronger knockup
const ATTACK_RANGE = 4.0;
const BASIC_ATTACK_CD = 1100;
const FALLER_ATTACK_CD = 1400;         // faller attack slower
const ROUND_DURATION = 60;
const ARENA_HALF = 22;
const FRAME_MS = Math.round(1000 / 30);
const FALL_WIN_Y = -2.5;

// --- Single platform (slightly larger = harder for faller) ---
const PLATFORM = { cx: 0, cy: 0, cz: 0, hw: 13, hh: 0.5, hd: 13 };
// top surface at Y = PLATFORM.cy + PLATFORM.hh = 0.5

export const CHARACTERS = {
  roh:  { name: "노무현", side: "faller",  skillName: "봉하마을",  skillDesc: "이동 방향으로 즉시 돌진",       cooldown: 14000 },
  lee:  { name: "이재명", side: "faller",  skillName: "진격",      skillDesc: "2초간 넉백 무효 (무적)",        cooldown: 20000 },
  moon: { name: "문재인", side: "faller",  skillName: "평화",      skillDesc: "2.5초간 이동속도 2배 증가",     cooldown: 12000 },
  yoon: { name: "윤석열", side: "faller",  skillName: "계엄령",    skillDesc: "1.5초간 낙하 속도 3배 가속",    cooldown: 20000 },
  kim:  { name: "김대중", side: "blocker", skillName: "햇볕정책",  skillDesc: "7칸 이내 충격파 — 강제 넉업",  cooldown: 8000 },
  han:  { name: "한동훈", side: "blocker", skillName: "수사개시",  skillDesc: "낙하자에게 순간이동 후 강타",  cooldown: 12000 },
  chun: { name: "전두환", side: "blocker", skillName: "쿠데타",    skillDesc: "2.5초간 낙하자 중력 역전",      cooldown: 16000 },
  park: { name: "박정희", side: "blocker", skillName: "철권통치",  skillDesc: "다음 공격 3배 넉업력",          cooldown: 10000 },
} as const;

export type CharacterKey = keyof typeof CHARACTERS;
export type Role = "faller" | "blocker";
export type Phase = "waiting" | "select" | "playing" | "round-end" | "match-end";

interface Vec3 { x: number; y: number; z: number; }

interface FallerState {
  pos: Vec3; vel: Vec3; onGround: boolean;
  invincibleUntil: number; speedBoostedUntil: number; gravReversedUntil: number;
  fastFallUntil: number;
  attackingUntil: number; attackCooldownUntil: number;
}

interface BlockerState {
  pos: Vec3; vel: Vec3; onGround: boolean;
  attackingUntil: number; attackCooldownUntil: number; powerBuffActive: boolean;
  respawnAt: number; // 0 = alive, >0 = respawning timestamp
}

interface PlayerInfo {
  socketId: string; role: Role | null; characterKey: CharacterKey | null;
  ready: boolean; skillCooldownUntil: number;
}

interface FallerInput { forward: boolean; back: boolean; left: boolean; right: boolean; }
interface BlockerInput { forward: boolean; back: boolean; left: boolean; right: boolean; }

interface Room {
  code: string;
  players: PlayerInfo[];
  phase: Phase;
  faller: FallerState;
  blocker: BlockerState;
  roundStartTime: number;
  scores: { faller: number; blocker: number };
  currentRound: number;
  roundWinner: Role | null;
  matchWinner: Role | null;
  fallerInput: FallerInput;
  blockerInput: BlockerInput;
  gameLoop: ReturnType<typeof setInterval> | null;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function dist3(a: Vec3, b: Vec3): number {
  const dx = a.x - b.x, dy = a.y - b.y, dz = a.z - b.z;
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
}

function applyPlatformCollision(pos: Vec3, vel: Vec3, prevY: number): boolean {
  if (vel.y > 0) return false;
  const p = PLATFORM;
  const top = p.cy + p.hh;
  if (prevY >= top - 0.05 && pos.y <= top) {
    if (Math.abs(pos.x - p.cx) <= p.hw && Math.abs(pos.z - p.cz) <= p.hd) {
      pos.y = top;
      vel.y = 0;
      return true;
    }
  }
  return false;
}

function resetFaller(): FallerState {
  return {
    pos: { x: 0, y: 1.5, z: 0 },   // starts ON the platform surface
    vel: { x: 0, y: 0, z: 0 },
    onGround: true,
    invincibleUntil: 0, speedBoostedUntil: 0, gravReversedUntil: 0,
    fastFallUntil: 0,
    attackingUntil: 0, attackCooldownUntil: 0,
  };
}

function resetBlocker(): BlockerState {
  return {
    pos: { x: 0, y: 1.5, z: 4 },
    vel: { x: 0, y: 0, z: 0 },
    onGround: true,
    attackingUntil: 0, attackCooldownUntil: 0, powerBuffActive: false,
    respawnAt: 0,
  };
}

function generateCode(): string {
  return Math.random().toString(36).substring(2, 7).toUpperCase();
}

export function attachGameServer(httpServer: HttpServer): void {
  const io = new SocketServer(httpServer, { path: "/ws", cors: { origin: "*" } });
  const rooms = new Map<string, Room>();

  function roomOf(sid: string): Room | undefined {
    for (const r of rooms.values()) if (r.players.some(p => p.socketId === sid)) return r;
    return undefined;
  }

  function makeClientState(room: Room, socketId: string) {
    const now = Date.now();
    return {
      code: room.code, phase: room.phase,
      faller: {
        pos: room.faller.pos, vel: room.faller.vel,
        invincible: room.faller.invincibleUntil > now,
        speedBoosted: room.faller.speedBoostedUntil > now,
        gravReversed: room.faller.gravReversedUntil > now,
        fastFall: room.faller.fastFallUntil > now,
        attacking: room.faller.attackingUntil > now,
      },
      blocker: {
        pos: room.blocker.pos, vel: room.blocker.vel,
        attacking: room.blocker.attackingUntil > now,
        powerBuff: room.blocker.powerBuffActive,
        respawning: room.blocker.respawnAt > 0,
      },
      roundTimer: room.phase === "playing"
        ? Math.max(0, ROUND_DURATION - (now - room.roundStartTime) / 1000) : ROUND_DURATION,
      scores: room.scores, currentRound: room.currentRound,
      roundWinner: room.roundWinner, matchWinner: room.matchWinner,
      players: room.players.map(p => ({
        socketId: p.socketId, role: p.role, characterKey: p.characterKey,
        ready: p.ready, skillCooldown: Math.max(0, (p.skillCooldownUntil - now) / 1000),
        powerBuffActive: p.role === "blocker" ? room.blocker.powerBuffActive : false,
      })),
      mySocketId: socketId,
    };
  }

  function broadcast(room: Room) {
    for (const p of room.players) io.to(p.socketId).emit("room_state", makeClientState(room, p.socketId));
  }

  function endRound(room: Room, winner: Role) {
    room.roundWinner = winner;
    room.scores[winner]++;
    if (room.gameLoop) { clearInterval(room.gameLoop); room.gameLoop = null; }
    if (room.scores.faller >= 2 || room.scores.blocker >= 2) {
      room.phase = "match-end"; room.matchWinner = winner;
    } else {
      room.phase = "round-end"; room.currentRound++;
    }
    broadcast(room);
  }

  function startRound(room: Room) {
    room.phase = "playing";
    room.faller = resetFaller();
    room.blocker = resetBlocker();
    room.roundWinner = null;
    room.fallerInput = { forward: false, back: false, left: false, right: false };
    room.blockerInput = { forward: false, back: false, left: false, right: false };
    room.roundStartTime = Date.now();
    for (const p of room.players) { p.skillCooldownUntil = 0; p.ready = false; }
    if (room.gameLoop) clearInterval(room.gameLoop);
    room.gameLoop = setInterval(() => tick(room), FRAME_MS);
    broadcast(room);
  }

  function tick(room: Room) {
    const now = Date.now();
    if ((now - room.roundStartTime) / 1000 >= ROUND_DURATION) { endRound(room, "blocker"); return; }

    const fi = room.fallerInput;
    const bi = room.blockerInput;
    const f = room.faller;
    const b = room.blocker;

    const speedBoosted = f.speedBoostedUntil > now;
    const gravReversed = f.gravReversedUntil > now;
    const fastFall = f.fastFallUntil > now;
    const speed = speedBoosted ? MOVE_SPEED * 2.0 : MOVE_SPEED;

    // --- Faller: horizontal ---
    f.vel.x = (fi.left ? -1 : fi.right ? 1 : 0) * speed;
    f.vel.z = (fi.forward ? -1 : fi.back ? 1 : 0) * speed;

    // --- Faller: vertical gravity ---
    if (gravReversed) {
      f.vel.y = Math.min(f.vel.y - GRAVITY * 2.0, -MAX_FALL);
    } else if (fastFall) {
      f.vel.y = Math.max(f.vel.y + GRAVITY * 3.0, MAX_FALL * 3.0);
    } else {
      f.vel.y = Math.max(f.vel.y + GRAVITY, MAX_FALL);
    }

    const prevFY = f.pos.y;
    f.pos.x = clamp(f.pos.x + f.vel.x, -ARENA_HALF, ARENA_HALF);
    f.pos.z = clamp(f.pos.z + f.vel.z, -ARENA_HALF, ARENA_HALF);
    f.pos.y += f.vel.y;

    // Victory: faller fell OFF the platform edge and dropped below
    if (f.pos.y < FALL_WIN_Y) { endRound(room, "faller"); return; }

    f.onGround = applyPlatformCollision(f.pos, f.vel, prevFY);

    // --- Blocker: respawn check ---
    if (b.respawnAt > 0) {
      if (now >= b.respawnAt) {
        b.pos = { x: 0, y: 1.5, z: 0 };
        b.vel = { x: 0, y: 0, z: 0 };
        b.onGround = true;
        b.respawnAt = 0;
      }
    } else {
      // --- Blocker: horizontal (faster) ---
      b.vel.x = (bi.left ? -1 : bi.right ? 1 : 0) * BLOCKER_MOVE_SPEED;
      b.vel.z = (bi.forward ? -1 : bi.back ? 1 : 0) * BLOCKER_MOVE_SPEED;

      // Blocker gravity
      b.vel.y = Math.max(b.vel.y + GRAVITY, MAX_FALL);

      const prevBY = b.pos.y;
      b.pos.x = clamp(b.pos.x + b.vel.x, -ARENA_HALF, ARENA_HALF);
      b.pos.z = clamp(b.pos.z + b.vel.z, -ARENA_HALF, ARENA_HALF);
      b.pos.y += b.vel.y;

      b.onGround = applyPlatformCollision(b.pos, b.vel, prevBY);

      // Blocker fell off platform → respawn after 2s
      if (b.pos.y < -3) {
        b.respawnAt = now + 2000;
        b.vel = { x: 0, y: 0, z: 0 };
      }
    }

    for (const p of room.players) io.to(p.socketId).emit("game_tick", makeClientState(room, p.socketId));
  }

  // ---- Socket events ----
  io.on("connection", socket => {
    logger.info({ sid: socket.id }, "Socket connected");

    socket.on("create_room", () => {
      let code = generateCode();
      while (rooms.has(code)) code = generateCode();
      const room: Room = {
        code, phase: "waiting",
        players: [{ socketId: socket.id, role: null, characterKey: null, ready: false, skillCooldownUntil: 0 }],
        faller: resetFaller(), blocker: resetBlocker(),
        roundStartTime: 0, scores: { faller: 0, blocker: 0 },
        currentRound: 1, roundWinner: null, matchWinner: null,
        fallerInput: { forward: false, back: false, left: false, right: false },
        blockerInput: { forward: false, back: false, left: false, right: false },
        gameLoop: null,
      };
      rooms.set(code, room);
      socket.join(code);
      socket.emit("room_state", makeClientState(room, socket.id));
    });

    socket.on("join_room", (code: string) => {
      const room = rooms.get((code ?? "").toUpperCase());
      if (!room) { socket.emit("error_msg", "방을 찾을 수 없습니다."); return; }
      if (room.players.length >= 2) { socket.emit("error_msg", "방이 가득 찼습니다."); return; }
      if (room.phase !== "waiting") { socket.emit("error_msg", "이미 게임이 시작된 방입니다."); return; }
      room.players.push({ socketId: socket.id, role: null, characterKey: null, ready: false, skillCooldownUntil: 0 });
      socket.join(room.code);
      room.phase = "select";
      broadcast(room);
    });

    socket.on("select_character", ({ role, characterKey }: { role: Role; characterKey: CharacterKey }) => {
      const room = roomOf(socket.id);
      if (!room || room.phase !== "select") return;
      const char = CHARACTERS[characterKey];
      if (!char || char.side !== role) return;
      const other = room.players.find(p => p.socketId !== socket.id);
      if (other?.role === role) { socket.emit("error_msg", "상대방이 이미 해당 역할을 선택했습니다."); return; }
      const me = room.players.find(p => p.socketId === socket.id)!;
      me.role = role; me.characterKey = characterKey; me.ready = false;
      broadcast(room);
    });

    socket.on("set_ready", () => {
      const room = roomOf(socket.id);
      if (!room || room.phase !== "select") return;
      const me = room.players.find(p => p.socketId === socket.id)!;
      if (!me.role || !me.characterKey) { socket.emit("error_msg", "캐릭터를 먼저 선택하세요."); return; }
      me.ready = true;
      if (room.players.length === 2 && room.players.every(p => p.ready)) {
        const roles = room.players.map(p => p.role);
        if (roles.includes("faller") && roles.includes("blocker")) { startRound(room); return; }
        socket.emit("error_msg", "낙하팀과 방어팀이 각각 1명씩 있어야 합니다.");
        me.ready = false; return;
      }
      broadcast(room);
    });

    socket.on("faller_input", (input: FallerInput) => {
      const room = roomOf(socket.id);
      if (!room || room.phase !== "playing") return;
      const me = room.players.find(p => p.socketId === socket.id);
      if (me?.role === "faller") room.fallerInput = input;
    });

    socket.on("blocker_input", (input: BlockerInput) => {
      const room = roomOf(socket.id);
      if (!room || room.phase !== "playing") return;
      const me = room.players.find(p => p.socketId === socket.id);
      if (me?.role === "blocker") room.blockerInput = input;
    });

    socket.on("blocker_jump", () => {
      const room = roomOf(socket.id);
      if (!room || room.phase !== "playing") return;
      const me = room.players.find(p => p.socketId === socket.id);
      if (me?.role === "blocker" && room.blocker.onGround && room.blocker.respawnAt === 0) {
        room.blocker.vel.y = JUMP_FORCE;
        room.blocker.onGround = false;
      }
    });

    // Blocker basic attack: knockup faller
    socket.on("basic_attack", () => {
      const room = roomOf(socket.id);
      if (!room || room.phase !== "playing") return;
      const me = room.players.find(p => p.socketId === socket.id);
      if (me?.role !== "blocker") return;
      const now = Date.now();
      const b = room.blocker;
      if (b.attackCooldownUntil > now || b.respawnAt > 0) return;

      const d = dist3(b.pos, room.faller.pos);
      b.attackingUntil = now + 350;
      b.attackCooldownUntil = now + (d <= ATTACK_RANGE ? BASIC_ATTACK_CD : BASIC_ATTACK_CD * 0.6);

      if (d <= ATTACK_RANGE && room.faller.invincibleUntil <= now) {
        const knockup = b.powerBuffActive ? KNOCKUP_BASE * 3.2 : KNOCKUP_BASE;
        b.powerBuffActive = false;
        room.faller.vel.y = knockup;
        const dx = room.faller.pos.x - b.pos.x;
        const dz = room.faller.pos.z - b.pos.z;
        const hlen = Math.sqrt(dx * dx + dz * dz) || 1;
        room.faller.vel.x += (dx / hlen) * 0.10;
        room.faller.vel.z += (dz / hlen) * 0.10;
      }
      broadcast(room);
    });

    // Faller basic attack: horizontal knockback on blocker (push toward platform edge)
    socket.on("faller_attack", () => {
      const room = roomOf(socket.id);
      if (!room || room.phase !== "playing") return;
      const me = room.players.find(p => p.socketId === socket.id);
      if (me?.role !== "faller") return;
      const now = Date.now();
      const f = room.faller;
      const b = room.blocker;
      if (f.attackCooldownUntil > now) return;

      const d = dist3(f.pos, b.pos);
      f.attackingUntil = now + 350;
      f.attackCooldownUntil = now + FALLER_ATTACK_CD;

      if (d <= ATTACK_RANGE && b.respawnAt === 0) {
        // Push blocker horizontally (weaker than blocker's knockup)
        const dx = b.pos.x - f.pos.x;
        const dz = b.pos.z - f.pos.z;
        const hl = Math.sqrt(dx * dx + dz * dz) || 1;
        b.vel.x += (dx / hl) * 0.22;
        b.vel.z += (dz / hl) * 0.22;
        b.vel.y += 0.05;
      }
      broadcast(room);
    });

    socket.on("use_skill", () => {
      const room = roomOf(socket.id);
      if (!room || room.phase !== "playing") return;
      const me = room.players.find(p => p.socketId === socket.id);
      if (!me?.role || !me.characterKey) return;
      const now = Date.now();
      if (me.skillCooldownUntil > now) return;
      const charDef = CHARACTERS[me.characterKey];
      me.skillCooldownUntil = now + charDef.cooldown;

      const f = room.faller;
      const b = room.blocker;

      if (me.role === "faller") {
        switch (me.characterKey) {
          case "roh": { // Burst dash in movement direction toward edge
            const fi2 = room.fallerInput;
            const dashX = fi2.right ? 1 : fi2.left ? -1 : 0;
            const dashZ = fi2.back ? 1 : fi2.forward ? -1 : 0;
            const dl = Math.sqrt(dashX * dashX + dashZ * dashZ) || 1;
            f.vel.x = (dashX / dl) * 0.85;
            f.vel.z = (dashZ / dl) * 0.85;
            break;
          }
          case "lee": // 2s invincible
            f.invincibleUntil = now + 2000;
            break;
          case "moon": // 2.5s speed boost
            f.speedBoostedUntil = now + 2500;
            break;
          case "yoon": // 1.5s fast fall (3× speed)
            f.fastFallUntil = now + 1500;
            f.vel.y = MAX_FALL * 3.0;
            break;
        }
      } else {
        if (b.respawnAt > 0) return;
        switch (me.characterKey) {
          case "kim": { // Shockwave knockup within 7 units
            const d = dist3(b.pos, f.pos);
            if (d <= 7 && f.invincibleUntil <= now) {
              f.vel.y = KNOCKUP_BASE * 1.8;
              const dx = f.pos.x - b.pos.x, dz = f.pos.z - b.pos.z;
              const hl = Math.sqrt(dx * dx + dz * dz) || 1;
              f.vel.x += (dx / hl) * 0.18;
              f.vel.z += (dz / hl) * 0.18;
            }
            b.attackingUntil = now + 600;
            break;
          }
          case "han": { // Dash to faller + strong knockup
            const offset = 1.8;
            const dx = f.pos.x - b.pos.x, dz = f.pos.z - b.pos.z;
            const hl = Math.sqrt(dx * dx + dz * dz) || 1;
            b.pos.x = f.pos.x - (dx / hl) * offset;
            b.pos.z = f.pos.z - (dz / hl) * offset;
            b.pos.y = f.pos.y;
            if (f.invincibleUntil <= now) {
              f.vel.y = KNOCKUP_BASE * 1.5;
              f.vel.x += (dx / hl) * 0.14;
              f.vel.z += (dz / hl) * 0.14;
            }
            b.attackingUntil = now + 500;
            break;
          }
          case "chun": // Gravity reversal 2.5s
            f.gravReversedUntil = now + 2500;
            f.vel.y = 0;
            break;
          case "park": // Power buff next attack
            b.powerBuffActive = true;
            break;
        }
      }
      broadcast(room);
    });

    socket.on("request_rematch", () => {
      const room = roomOf(socket.id);
      if (!room || (room.phase !== "round-end" && room.phase !== "match-end")) return;
      const me = room.players.find(p => p.socketId === socket.id)!;
      me.ready = true;
      if (!room.players.every(p => p.ready)) { broadcast(room); return; }
      if (room.phase === "match-end") {
        room.scores = { faller: 0, blocker: 0 };
        room.currentRound = 1; room.matchWinner = null;
        for (const p of room.players) { p.role = null; p.characterKey = null; p.ready = false; }
        room.phase = "select"; broadcast(room);
      } else {
        startRound(room);
      }
    });

    socket.on("disconnect", () => {
      const room = roomOf(socket.id);
      if (!room) return;
      if (room.gameLoop) { clearInterval(room.gameLoop); room.gameLoop = null; }
      room.players = room.players.filter(p => p.socketId !== socket.id);
      if (room.players.length === 0) { rooms.delete(room.code); return; }
      room.phase = "waiting";
      room.scores = { faller: 0, blocker: 0 }; room.currentRound = 1;
      for (const p of room.players) { p.role = null; p.characterKey = null; p.ready = false; }
      for (const p of room.players) {
        io.to(p.socketId).emit("opponent_disconnected");
        io.to(p.socketId).emit("room_state", makeClientState(room, p.socketId));
      }
    });
  });

  logger.info("Game server attached");
}
