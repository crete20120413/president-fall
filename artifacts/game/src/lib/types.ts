export interface FallerState {
  x: number;
  y: number;
  vx: number;
  vy: number;
  frozenUntil: number;
  invincibleUntil: number;
  slowedUntil: number;
}

export interface Platform {
  id: string;
  x: number;
  y: number;
  width: number;
  expiresAt: number;
  isIron: boolean;
}

export interface PlayerClientInfo {
  socketId: string;
  role: "faller" | "blocker" | null;
  characterKey: string | null;
  ready: boolean;
  skillCooldown: number;
  ironFistPending: boolean;
}

export interface GameState {
  code: string;
  phase: "waiting" | "select" | "playing" | "round-end" | "match-end";
  faller: FallerState;
  platforms: Platform[];
  roundTimer: number;
  scores: { faller: number; blocker: number };
  currentRound: number;
  roundWinner: "faller" | "blocker" | null;
  matchWinner: "faller" | "blocker" | null;
  players: PlayerClientInfo[];
  mySocketId: string;
}

export const CHARACTERS = {
  roh:  { name: "노무현", side: "faller"  as const, skillName: "봉하마을", skillDesc: "순간 150px 낙하",          cooldown: 15, color: "#ef4444" },
  lee:  { name: "이재명", side: "faller"  as const, skillName: "진격",     skillDesc: "3초간 무적 (플랫폼 통과)",  cooldown: 20, color: "#f97316" },
  moon: { name: "문재인", side: "faller"  as const, skillName: "평화",     skillDesc: "5초간 낙하 속도 감소",      cooldown: 12, color: "#eab308" },
  yoon: { name: "윤석열", side: "faller"  as const, skillName: "계엄령",   skillDesc: "모든 플랫폼 파괴",          cooldown: 25, color: "#a855f7" },
  kim:  { name: "김대중", side: "blocker" as const, skillName: "햇볕정책", skillDesc: "넓은 플랫폼(250px) 설치",   cooldown: 10, color: "#3b82f6" },
  han:  { name: "한동훈", side: "blocker" as const, skillName: "수사개시", skillDesc: "3개 플랫폼 동시 설치",      cooldown: 15, color: "#22c55e" },
  chun: { name: "전두환", side: "blocker" as const, skillName: "쿠데타",   skillDesc: "2.5초간 낙하 강제 정지",    cooldown: 20, color: "#06b6d4" },
  park: { name: "박정희", side: "blocker" as const, skillName: "철권통치", skillDesc: "다음 플랫폼 지속 20초",     cooldown: 12, color: "#64748b" },
} as const;

export type CharacterKey = keyof typeof CHARACTERS;

export const FALLER_CHARS = (Object.keys(CHARACTERS) as CharacterKey[]).filter(k => CHARACTERS[k].side === "faller");
export const BLOCKER_CHARS = (Object.keys(CHARACTERS) as CharacterKey[]).filter(k => CHARACTERS[k].side === "blocker");

export const GAME_WIDTH = 500;
export const GAME_HEIGHT = 700;
export const FALLER_W = 40;
export const FALLER_H = 50;
export const VICTORY_Y = GAME_HEIGHT - FALLER_H - 25;
