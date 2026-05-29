import { Server as SocketServer } from "socket.io";
import type { Server as HttpServer } from "http";
import { logger } from "../lib/logger";

const GAME_WIDTH = 500;
const GAME_HEIGHT = 700;
const FALLER_WIDTH = 40;
const FALLER_HEIGHT = 50;
const ROUND_DURATION = 45;
const PLATFORM_WIDTH = 120;
const PLATFORM_NORMAL_MS = 8000;
const PLATFORM_IRON_MS = 20000;
const MAX_PLATFORMS = 12;
const GRAVITY = 0.38;
const GRAVITY_SLOWED = 0.12;
const MAX_VY = 9;
const MAX_VY_SLOWED = 2.5;
const HORIZONTAL_SPEED = 4;
const VICTORY_Y = GAME_HEIGHT - FALLER_HEIGHT - 25;
const FRAME_MS = Math.round(1000 / 30);

export const CHARACTERS = {
  roh:  { name: "노무현", side: "faller",   skillName: "봉하마을",  skillDesc: "순간 150px 낙하",         cooldown: 15000 },
  lee:  { name: "이재명", side: "faller",   skillName: "진격",      skillDesc: "3초간 무적 (플랫폼 통과)", cooldown: 20000 },
  moon: { name: "문재인", side: "faller",   skillName: "평화",      skillDesc: "5초간 낙하 속도 감소",     cooldown: 12000 },
  yoon: { name: "윤석열", side: "faller",   skillName: "계엄령",    skillDesc: "모든 플랫폼 파괴",         cooldown: 25000 },
  kim:  { name: "김대중", side: "blocker",  skillName: "햇볕정책",  skillDesc: "넓은 플랫폼(250px) 설치",  cooldown: 10000 },
  han:  { name: "한동훈", side: "blocker",  skillName: "수사개시",  skillDesc: "3개 플랫폼 동시 설치",     cooldown: 15000 },
  chun: { name: "전두환", side: "blocker",  skillName: "쿠데타",    skillDesc: "2.5초간 낙하 강제 정지",   cooldown: 20000 },
  park: { name: "박정희", side: "blocker",  skillName: "철권통치",  skillDesc: "다음 플랫폼 지속 20초",    cooldown: 12000 },
} as const;

export type CharacterKey = keyof typeof CHARACTERS;
export type Role = "faller" | "blocker";
export type Phase = "waiting" | "select" | "playing" | "round-end" | "match-end";

interface PlayerInfo {
  socketId: string;
  role: Role | null;
  characterKey: CharacterKey | null;
  ready: boolean;
  skillCooldownUntil: number;
  ironFistPending: boolean;
}

interface FallerState {
  x: number;
  y: number;
  vx: number;
  vy: number;
  frozenUntil: number;
  invincibleUntil: number;
  slowedUntil: number;
}

interface Platform {
  id: string;
  x: number;
  y: number;
  width: number;
  expiresAt: number;
  isIron: boolean;
}

interface Room {
  code: string;
  players: PlayerInfo[];
  phase: Phase;
  faller: FallerState;
  platforms: Platform[];
  roundStartTime: number;
  scores: { faller: number; blocker: number };
  currentRound: number;
  roundWinner: Role | null;
  matchWinner: Role | null;
  fallerInput: { left: boolean; right: boolean };
  gameLoop: ReturnType<typeof setInterval> | null;
}

function generateCode(): string {
  return Math.random().toString(36).substring(2, 7).toUpperCase();
}

function resetFaller(): FallerState {
  return { x: GAME_WIDTH / 2 - FALLER_WIDTH / 2, y: 30, vx: 0, vy: 0, frozenUntil: 0, invincibleUntil: 0, slowedUntil: 0 };
}

function makeClientState(room: Room, socketId: string) {
  const now = Date.now();
  return {
    code: room.code,
    phase: room.phase,
    faller: room.faller,
    platforms: room.platforms.filter(p => p.expiresAt > now),
    roundTimer: room.phase === "playing"
      ? Math.max(0, ROUND_DURATION - (now - room.roundStartTime) / 1000)
      : ROUND_DURATION,
    scores: room.scores,
    currentRound: room.currentRound,
    roundWinner: room.roundWinner,
    matchWinner: room.matchWinner,
    players: room.players.map(p => ({
      socketId: p.socketId,
      role: p.role,
      characterKey: p.characterKey,
      ready: p.ready,
      skillCooldown: Math.max(0, (p.skillCooldownUntil - now) / 1000),
      ironFistPending: p.ironFistPending,
    })),
    mySocketId: socketId,
  };
}

export function attachGameServer(httpServer: HttpServer): void {
  const io = new SocketServer(httpServer, {
    path: "/ws",
    cors: { origin: "*" },
  });

  const rooms = new Map<string, Room>();

  function roomOf(sid: string): Room | undefined {
    for (const r of rooms.values()) if (r.players.some(p => p.socketId === sid)) return r;
    return undefined;
  }

  function broadcast(room: Room): void {
    for (const p of room.players) io.to(p.socketId).emit("room_state", makeClientState(room, p.socketId));
  }

  function endRound(room: Room, winner: Role): void {
    room.roundWinner = winner;
    room.scores[winner]++;
    if (room.gameLoop) { clearInterval(room.gameLoop); room.gameLoop = null; }
    if (room.scores.faller >= 2 || room.scores.blocker >= 2) {
      room.phase = "match-end";
      room.matchWinner = winner;
    } else {
      room.phase = "round-end";
      room.currentRound++;
    }
    broadcast(room);
  }

  function startRound(room: Room): void {
    room.phase = "playing";
    room.faller = resetFaller();
    room.platforms = [];
    room.roundWinner = null;
    room.fallerInput = { left: false, right: false };
    room.roundStartTime = Date.now();
    for (const p of room.players) { p.skillCooldownUntil = 0; p.ironFistPending = false; p.ready = false; }
    if (room.gameLoop) clearInterval(room.gameLoop);
    room.gameLoop = setInterval(() => tick(room), FRAME_MS);
    broadcast(room);
  }

  function tick(room: Room): void {
    const now = Date.now();
    room.platforms = room.platforms.filter(p => p.expiresAt > now);

    if ((now - room.roundStartTime) / 1000 >= ROUND_DURATION) { endRound(room, "blocker"); return; }

    const f = room.faller;
    const frozen = f.frozenUntil > now;
    const invincible = f.invincibleUntil > now;
    const slowed = f.slowedUntil > now;

    if (!frozen) {
      const grav = slowed ? GRAVITY_SLOWED : GRAVITY;
      const maxVy = slowed ? MAX_VY_SLOWED : MAX_VY;
      f.vy = Math.min(f.vy + grav, maxVy);
      f.vx = room.fallerInput.left ? -HORIZONTAL_SPEED : room.fallerInput.right ? HORIZONTAL_SPEED : 0;

      if (!invincible) {
        const prevBottom = f.y + FALLER_HEIGHT;
        const nextBottom = f.y + f.vy + FALLER_HEIGHT;
        for (const plat of room.platforms) {
          const pLeft = plat.x - plat.width / 2;
          const pRight = plat.x + plat.width / 2;
          if (f.x + FALLER_WIDTH <= pLeft || f.x >= pRight) continue;
          if (f.vy > 0 && prevBottom <= plat.y + 4 && nextBottom >= plat.y) {
            f.y = plat.y - FALLER_HEIGHT;
            f.vy = 0;
            break;
          }
        }
      }

      f.x += f.vx;
      f.y += f.vy;
      f.x = Math.max(0, Math.min(GAME_WIDTH - FALLER_WIDTH, f.x));

      if (f.y + FALLER_HEIGHT >= VICTORY_Y) { endRound(room, "faller"); return; }
    }

    for (const p of room.players) io.to(p.socketId).emit("game_tick", makeClientState(room, p.socketId));
  }

  io.on("connection", socket => {
    logger.info({ sid: socket.id }, "Socket connected");

    socket.on("create_room", () => {
      let code = generateCode();
      while (rooms.has(code)) code = generateCode();
      const room: Room = {
        code, phase: "waiting",
        players: [{ socketId: socket.id, role: null, characterKey: null, ready: false, skillCooldownUntil: 0, ironFistPending: false }],
        faller: resetFaller(), platforms: [], roundStartTime: 0,
        scores: { faller: 0, blocker: 0 }, currentRound: 1,
        roundWinner: null, matchWinner: null, fallerInput: { left: false, right: false }, gameLoop: null,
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
      room.players.push({ socketId: socket.id, role: null, characterKey: null, ready: false, skillCooldownUntil: 0, ironFistPending: false });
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
      me.role = role;
      me.characterKey = characterKey;
      me.ready = false;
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
        me.ready = false;
        return;
      }
      broadcast(room);
    });

    socket.on("faller_input", (input: { left: boolean; right: boolean }) => {
      const room = roomOf(socket.id);
      if (!room || room.phase !== "playing") return;
      const me = room.players.find(p => p.socketId === socket.id);
      if (me?.role === "faller") room.fallerInput = input;
    });

    socket.on("place_platform", ({ x, y }: { x: number; y: number }) => {
      const room = roomOf(socket.id);
      if (!room || room.phase !== "playing") return;
      const me = room.players.find(p => p.socketId === socket.id);
      if (me?.role !== "blocker") return;
      if (room.platforms.length >= MAX_PLATFORMS) return;
      const isIron = me.ironFistPending;
      if (isIron) me.ironFistPending = false;
      room.platforms.push({
        id: `${Date.now()}-${Math.random()}`,
        x: Math.max(60, Math.min(GAME_WIDTH - 60, x)),
        y: Math.max(50, Math.min(GAME_HEIGHT - 50, y)),
        width: PLATFORM_WIDTH,
        expiresAt: Date.now() + (isIron ? PLATFORM_IRON_MS : PLATFORM_NORMAL_MS),
        isIron,
      });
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
      if (me.role === "faller") {
        switch (me.characterKey) {
          case "roh":  f.y = Math.min(f.y + 150, VICTORY_Y - 10); f.vy = Math.max(f.vy, 3); break;
          case "lee":  f.invincibleUntil = now + 3000; break;
          case "moon": f.slowedUntil = now + 5000; f.vy = Math.min(f.vy, MAX_VY_SLOWED); break;
          case "yoon": room.platforms = []; break;
        }
      } else {
        switch (me.characterKey) {
          case "kim":
            if (room.platforms.length < MAX_PLATFORMS) {
              room.platforms.push({ id: `sk-${now}`, x: Math.max(125, Math.min(GAME_WIDTH - 125, f.x + 20)), y: Math.min(f.y + 90, GAME_HEIGHT - 60), width: 250, expiresAt: now + PLATFORM_NORMAL_MS, isIron: false });
            }
            break;
          case "han":
            for (const [i, xPos] of ([100, 250, 400] as const).entries()) {
              if (room.platforms.length >= MAX_PLATFORMS) break;
              room.platforms.push({ id: `sk-${now}-${i}`, x: xPos, y: Math.min(f.y + 70 + i * 80, GAME_HEIGHT - 60), width: PLATFORM_WIDTH, expiresAt: now + PLATFORM_NORMAL_MS, isIron: false });
            }
            break;
          case "chun": f.frozenUntil = now + 2500; f.vy = 0; f.vx = 0; break;
          case "park": me.ironFistPending = true; break;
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
        room.currentRound = 1;
        room.matchWinner = null;
        for (const p of room.players) { p.role = null; p.characterKey = null; p.ready = false; }
        room.phase = "select";
        broadcast(room);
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
      room.scores = { faller: 0, blocker: 0 };
      room.currentRound = 1;
      for (const p of room.players) { p.role = null; p.characterKey = null; p.ready = false; }
      for (const p of room.players) {
        io.to(p.socketId).emit("opponent_disconnected");
        io.to(p.socketId).emit("room_state", makeClientState(room, p.socketId));
      }
    });
  });

  logger.info("Game server attached");
}
