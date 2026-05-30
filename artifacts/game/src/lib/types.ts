export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface TerrainBox {
  id: string;
  cx: number; cy: number; cz: number;
  hw: number; hh: number; hd: number;
}

// Three-level terrain — gaps alternate direction so faller must zigzag
// L3 gap: right side (X > 7)  → faller starts center, must move right
// L2 gap: back side  (Z > 7)  → must move back (positive Z)
// L1 gap: left side  (X < -7) → must move left
export const TERRAIN_BOXES: TerrainBox[] = [
  { id: "L3", cx: -5.5, cy: 10, cz: 0,  hw: 13.5, hh: 0.5, hd: 19 },
  { id: "L2", cx: 0,   cy: 6,  cz: -5.5, hw: 19,  hh: 0.5, hd: 13.5 },
  { id: "L1", cx: 5.5, cy: 2.5, cz: 0,  hw: 13.5, hh: 0.5, hd: 19 },
];

export const TERRAIN_COLORS: Record<string, string> = {
  L3: "#3a5c3a",
  L2: "#2e4a2e",
  L1: "#254025",
};

export const CHARACTERS = {
  roh:  { name: "노무현", side: "faller"  as const, skillName: "봉하마을",  skillDesc: "즉시 6칸 아래로 순간 낙하",     cooldown: 15, color: "#ef4444" },
  lee:  { name: "이재명", side: "faller"  as const, skillName: "진격",      skillDesc: "3초간 넉백 무효 (무적)",        cooldown: 20, color: "#f97316" },
  moon: { name: "문재인", side: "faller"  as const, skillName: "평화",      skillDesc: "5초간 낙하 속도 대폭 감소",    cooldown: 12, color: "#eab308" },
  yoon: { name: "윤석열", side: "faller"  as const, skillName: "계엄령",    skillDesc: "지면 근처로 즉시 순간이동",    cooldown: 25, color: "#a855f7" },
  kim:  { name: "김대중", side: "blocker" as const, skillName: "햇볕정책",  skillDesc: "7칸 이내 충격파 — 강제 넉업",  cooldown: 10, color: "#3b82f6" },
  han:  { name: "한동훈", side: "blocker" as const, skillName: "수사개시",  skillDesc: "낙하자에게 순간이동 후 강타",   cooldown: 15, color: "#22c55e" },
  chun: { name: "전두환", side: "blocker" as const, skillName: "쿠데타",    skillDesc: "2초간 낙하자 중력 역전 (위로)", cooldown: 20, color: "#06b6d4" },
  park: { name: "박정희", side: "blocker" as const, skillName: "철권통치",  skillDesc: "다음 공격 3배 넉업력",          cooldown: 12, color: "#64748b" },
} as const;

export type CharacterKey = keyof typeof CHARACTERS;
export type Role = "faller" | "blocker";
export type Phase = "waiting" | "select" | "playing" | "round-end" | "match-end";

export const FALLER_CHARS = (Object.keys(CHARACTERS) as CharacterKey[]).filter(k => CHARACTERS[k].side === "faller");
export const BLOCKER_CHARS = (Object.keys(CHARACTERS) as CharacterKey[]).filter(k => CHARACTERS[k].side === "blocker");

export interface FallerNetState {
  pos: Vec3;
  vel: Vec3;
  invincible: boolean;
  slowed: boolean;
  gravReversed: boolean;
}

export interface BlockerNetState {
  pos: Vec3;
  vel: Vec3;
  attacking: boolean;
  powerBuff: boolean;
}

export interface PlayerClientInfo {
  socketId: string;
  role: Role | null;
  characterKey: CharacterKey | null;
  ready: boolean;
  skillCooldown: number;
  powerBuffActive: boolean;
}

export interface GameState {
  code: string;
  phase: Phase;
  faller: FallerNetState;
  blocker: BlockerNetState;
  roundTimer: number;
  scores: { faller: number; blocker: number };
  currentRound: number;
  roundWinner: Role | null;
  matchWinner: Role | null;
  players: PlayerClientInfo[];
  mySocketId: string;
}
