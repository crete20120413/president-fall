import { useEffect, useRef, useCallback, useState } from "react";
import { getSocket } from "@/lib/socket";
import type { GameState, CharacterKey } from "@/lib/types";
import { CHARACTERS, GAME_WIDTH, GAME_HEIGHT, FALLER_W, FALLER_H, VICTORY_Y } from "@/lib/types";

interface Props {
  gameState: GameState;
}

const CHAR_COLORS: Record<string, string> = {
  roh: "#ef4444", lee: "#f97316", moon: "#eab308", yoon: "#a855f7",
  kim: "#3b82f6", han: "#22c55e", chun: "#06b6d4", park: "#64748b",
};

function drawRoundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function drawGame(ctx: CanvasRenderingContext2D, state: GameState, myRole: "faller" | "blocker" | null) {
  const now = Date.now();

  // Background gradient
  const bgGrad = ctx.createLinearGradient(0, 0, 0, GAME_HEIGHT);
  bgGrad.addColorStop(0, "#060918");
  bgGrad.addColorStop(1, "#0d1b2a");
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, GAME_WIDTH, GAME_HEIGHT);

  // Grid dots
  ctx.fillStyle = "rgba(99,102,241,0.06)";
  for (let x = 25; x < GAME_WIDTH; x += 50) {
    for (let y = 25; y < GAME_HEIGHT; y += 50) {
      ctx.beginPath();
      ctx.arc(x, y, 1.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Victory zone
  const vGrad = ctx.createLinearGradient(0, VICTORY_Y - 10, 0, GAME_HEIGHT);
  vGrad.addColorStop(0, "rgba(239,68,68,0)");
  vGrad.addColorStop(1, "rgba(239,68,68,0.25)");
  ctx.fillStyle = vGrad;
  ctx.fillRect(0, VICTORY_Y, GAME_WIDTH, GAME_HEIGHT - VICTORY_Y);

  // Victory line
  ctx.strokeStyle = "rgba(239,68,68,0.6)";
  ctx.lineWidth = 2;
  ctx.setLineDash([8, 6]);
  ctx.beginPath();
  ctx.moveTo(0, VICTORY_Y);
  ctx.lineTo(GAME_WIDTH, VICTORY_Y);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.font = "bold 11px sans-serif";
  ctx.fillStyle = "rgba(239,68,68,0.7)";
  ctx.textAlign = "right";
  ctx.fillText("▼ 낙하 성공", GAME_WIDTH - 8, VICTORY_Y - 5);

  // Platforms
  for (const plat of state.platforms) {
    const timeLeft = (plat.expiresAt - now) / 1000;
    const totalDur = plat.isIron ? 20 : 8;
    const alpha = Math.min(1, timeLeft / 1.5);

    if (plat.isIron) {
      ctx.shadowBlur = 10;
      ctx.shadowColor = "rgba(234,179,8,0.8)";
      ctx.fillStyle = `rgba(234,179,8,${alpha})`;
    } else {
      ctx.shadowBlur = 0;
      const fade = Math.min(1, timeLeft / totalDur * 3);
      ctx.fillStyle = `rgba(100,116,139,${alpha * 0.9})`;
    }
    const px = plat.x - plat.width / 2;
    drawRoundRect(ctx, px, plat.y, plat.width, 14, 4);
    ctx.fill();
    ctx.shadowBlur = 0;

    // Platform shine
    ctx.fillStyle = `rgba(255,255,255,${alpha * 0.12})`;
    drawRoundRect(ctx, px + 4, plat.y + 2, plat.width - 8, 4, 2);
    ctx.fill();

    // Timer bar
    if (timeLeft < 3) {
      const pct = timeLeft / 3;
      ctx.fillStyle = `rgba(239,68,68,${alpha * 0.6})`;
      ctx.fillRect(px, plat.y - 3, plat.width * pct, 2);
    }
  }

  // Faller character
  const f = state.faller;
  const fallerChar = state.players.find(p => p.role === "faller")?.characterKey ?? "roh";
  const fallerColor = CHAR_COLORS[fallerChar] ?? "#ef4444";
  const frozen = f.frozenUntil > now;
  const invincible = f.invincibleUntil > now;
  const slowed = f.slowedUntil > now;

  // Glow effects
  if (invincible) {
    ctx.shadowBlur = 20 + Math.sin(now / 150) * 8;
    ctx.shadowColor = "rgba(234,179,8,0.9)";
  } else if (frozen) {
    ctx.shadowBlur = 15;
    ctx.shadowColor = "rgba(6,182,212,0.8)";
  } else if (slowed) {
    ctx.shadowBlur = 12;
    ctx.shadowColor = "rgba(34,197,94,0.7)";
  } else {
    ctx.shadowBlur = 6;
    ctx.shadowColor = `${fallerColor}88`;
  }

  // Faller body
  if (frozen) {
    const fg = ctx.createLinearGradient(f.x, f.y, f.x, f.y + FALLER_H);
    fg.addColorStop(0, "#67e8f9");
    fg.addColorStop(1, "#0891b2");
    ctx.fillStyle = fg;
  } else if (invincible) {
    const fg = ctx.createLinearGradient(f.x, f.y, f.x + FALLER_W, f.y + FALLER_H);
    fg.addColorStop(0, "#fde68a");
    fg.addColorStop(0.5, "#fbbf24");
    fg.addColorStop(1, "#f59e0b");
    ctx.fillStyle = fg;
  } else {
    const fg = ctx.createLinearGradient(f.x, f.y, f.x, f.y + FALLER_H);
    fg.addColorStop(0, fallerColor + "cc");
    fg.addColorStop(1, fallerColor + "88");
    ctx.fillStyle = fg;
  }

  drawRoundRect(ctx, f.x, f.y, FALLER_W, FALLER_H, 6);
  ctx.fill();
  ctx.shadowBlur = 0;

  // Faller border
  ctx.strokeStyle = frozen ? "#67e8f9" : invincible ? "#fde68a" : fallerColor;
  ctx.lineWidth = 2;
  drawRoundRect(ctx, f.x, f.y, FALLER_W, FALLER_H, 6);
  ctx.stroke();

  // Faller face / name
  ctx.font = "bold 11px 'Apple SD Gothic Neo', sans-serif";
  ctx.textAlign = "center";
  ctx.fillStyle = frozen ? "#0c4a6e" : invincible ? "#78350f" : "rgba(255,255,255,0.95)";
  const charName = CHARACTERS[fallerChar as CharacterKey]?.name ?? "";
  ctx.fillText(charName, f.x + FALLER_W / 2, f.y + FALLER_H / 2 + 4);

  // Status icons
  let iconY = f.y - 12;
  ctx.font = "11px sans-serif";
  ctx.textAlign = "center";
  if (frozen) {
    ctx.fillText("❄️", f.x + FALLER_W / 2, iconY);
    iconY -= 14;
  }
  if (invincible) {
    ctx.fillText("⭐", f.x + FALLER_W / 2, iconY);
    iconY -= 14;
  }
  if (slowed) {
    ctx.fillText("🍃", f.x + FALLER_W / 2, iconY);
  }

  // Movement trail
  if (Math.abs(f.vy) > 4 && !frozen) {
    for (let i = 1; i <= 3; i++) {
      const alpha = (0.25 - i * 0.07);
      ctx.fillStyle = `rgba(${hexToRgb(fallerColor)},${alpha})`;
      drawRoundRect(ctx, f.x + 4, f.y - i * 6, FALLER_W - 8, 8, 3);
      ctx.fill();
    }
  }

  // Platform placement hint for blocker
  if (myRole === "blocker") {
    ctx.strokeStyle = "rgba(99,102,241,0.25)";
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 4]);
    ctx.strokeRect(0, f.y + FALLER_H + 10, GAME_WIDTH, GAME_HEIGHT - f.y - FALLER_H - 10);
    ctx.setLineDash([]);
  }
}

function hexToRgb(hex: string): string {
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return `${r},${g},${b}`;
}

export default function GamePage({ gameState }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stateRef = useRef<GameState>(gameState);
  const inputRef = useRef({ left: false, right: false });
  const rafRef = useRef<number>(0);
  const [skillUsed, setSkillUsed] = useState(false);

  const me = gameState.players.find(p => p.socketId === gameState.mySocketId);
  const myRole = me?.role ?? null;
  const myCharKey = me?.characterKey as CharacterKey | null;
  const myChar = myCharKey ? CHARACTERS[myCharKey] : null;
  const myCooldown = me?.skillCooldown ?? 0;
  const ironPending = me?.ironFistPending ?? false;

  const socket = getSocket();

  useEffect(() => { stateRef.current = gameState; }, [gameState]);

  // Keyboard input
  useEffect(() => {
    if (myRole !== "faller") return;

    const sendInput = () => socket.emit("faller_input", { ...inputRef.current });

    const onKeyDown = (e: KeyboardEvent) => {
      let changed = false;
      if ((e.key === "ArrowLeft" || e.key === "a" || e.key === "A") && !inputRef.current.left) {
        inputRef.current.left = true; changed = true;
      }
      if ((e.key === "ArrowRight" || e.key === "d" || e.key === "D") && !inputRef.current.right) {
        inputRef.current.right = true; changed = true;
      }
      if (changed) sendInput();
      if (e.key === " " || e.key === "e" || e.key === "E") {
        e.preventDefault();
        socket.emit("use_skill");
        setSkillUsed(true);
        setTimeout(() => setSkillUsed(false), 400);
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      let changed = false;
      if (e.key === "ArrowLeft" || e.key === "a" || e.key === "A") { inputRef.current.left = false; changed = true; }
      if (e.key === "ArrowRight" || e.key === "d" || e.key === "D") { inputRef.current.right = false; changed = true; }
      if (changed) sendInput();
    };

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);

    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      inputRef.current = { left: false, right: false };
      socket.emit("faller_input", { left: false, right: false });
    };
  }, [myRole, socket]);

  // Canvas render loop
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const draw = () => {
      const state = stateRef.current;
      if (state.phase === "playing") {
        drawGame(ctx, state, myRole);
      }
      rafRef.current = requestAnimationFrame(draw);
    };

    rafRef.current = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(rafRef.current);
  }, [myRole]);

  // Canvas click for blocker
  const handleCanvasClick = useCallback((e: React.MouseEvent<HTMLCanvasElement>) => {
    if (myRole !== "blocker" || gameState.phase !== "playing") return;
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    const scaleX = GAME_WIDTH / rect.width;
    const scaleY = GAME_HEIGHT / rect.height;
    const x = (e.clientX - rect.left) * scaleX;
    const y = (e.clientY - rect.top) * scaleY;
    socket.emit("place_platform", { x, y });
  }, [myRole, gameState.phase, socket]);

  const handleSkillClick = () => {
    socket.emit("use_skill");
    setSkillUsed(true);
    setTimeout(() => setSkillUsed(false), 400);
  };

  const handleRematch = () => socket.emit("request_rematch");

  const phase = gameState.phase;
  const timerSecs = Math.ceil(gameState.roundTimer);
  const timerPct = (gameState.roundTimer / 45) * 100;
  const timerColor = timerSecs > 20 ? "#22c55e" : timerSecs > 10 ? "#eab308" : "#ef4444";

  const fallerPlayer = gameState.players.find(p => p.role === "faller");
  const blockerPlayer = gameState.players.find(p => p.role === "blocker");

  const myReadyForRematch = me?.ready ?? false;
  const opponent = gameState.players.find(p => p.socketId !== gameState.mySocketId);
  const opReadyForRematch = opponent?.ready ?? false;

  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col items-center justify-center p-4">
      {/* Header - scores & round info */}
      <div className="w-full max-w-xl flex items-center gap-4 mb-3">
        <div className="flex-1 text-center">
          <div className={`text-xs font-bold mb-1 ${myRole === "faller" ? "text-red-400" : "text-red-300/60"}`}>
            ⬇ 낙하팀
            {fallerPlayer?.characterKey && (
              <span className="ml-1 font-normal text-muted-foreground">
                ({CHARACTERS[fallerPlayer.characterKey as CharacterKey]?.name})
              </span>
            )}
          </div>
          <div className="text-3xl font-black text-red-400">{gameState.scores.faller}</div>
        </div>

        <div className="text-center">
          <div className="text-xs text-muted-foreground mb-1">Round {gameState.currentRound} / 3</div>
          <div className="text-lg font-mono font-black" style={{ color: timerColor }}>{timerSecs}s</div>
        </div>

        <div className="flex-1 text-center">
          <div className={`text-xs font-bold mb-1 ${myRole === "blocker" ? "text-blue-400" : "text-blue-300/60"}`}>
            🛡 방어팀
            {blockerPlayer?.characterKey && (
              <span className="ml-1 font-normal text-muted-foreground">
                ({CHARACTERS[blockerPlayer.characterKey as CharacterKey]?.name})
              </span>
            )}
          </div>
          <div className="text-3xl font-black text-blue-400">{gameState.scores.blocker}</div>
        </div>
      </div>

      {/* Timer bar */}
      <div className="w-full max-w-xl h-1.5 bg-border rounded-full mb-3 overflow-hidden">
        <div
          className="h-full rounded-full transition-all duration-300"
          style={{ width: `${timerPct}%`, backgroundColor: timerColor }}
        />
      </div>

      {/* Game canvas */}
      <div
        className="game-canvas-wrapper relative"
        style={{ maxWidth: "min(500px, 100vw - 2rem)", width: "100%" }}
      >
        <canvas
          ref={canvasRef}
          width={GAME_WIDTH}
          height={GAME_HEIGHT}
          onClick={handleCanvasClick}
          style={{
            width: "100%",
            aspectRatio: `${GAME_WIDTH}/${GAME_HEIGHT}`,
            cursor: myRole === "blocker" ? "crosshair" : "default",
            border: "1px solid rgba(99,102,241,0.2)",
          }}
        />

        {/* Round / Match end overlay */}
        {(phase === "round-end" || phase === "match-end") && (
          <div className="absolute inset-0 flex flex-col items-center justify-center rounded-lg"
            style={{ background: "rgba(6,9,24,0.88)", backdropFilter: "blur(4px)" }}>
            {phase === "match-end" ? (
              <>
                <div className="text-5xl mb-3">{gameState.matchWinner === "faller" ? "⬇" : "🛡"}</div>
                <div className="text-2xl font-black mb-1">
                  {gameState.matchWinner === "faller" ? "낙하팀 승리!" : "방어팀 승리!"}
                </div>
                <div className="text-sm text-muted-foreground mb-2">
                  {gameState.matchWinner === myRole ? "🎉 당신이 이겼습니다!" : "😓 다음엔 이길 수 있어요!"}
                </div>
                <div className="text-lg font-bold mb-6">
                  <span className="text-red-400">{gameState.scores.faller}</span>
                  <span className="text-muted-foreground mx-2">–</span>
                  <span className="text-blue-400">{gameState.scores.blocker}</span>
                </div>
                <div className="text-sm text-muted-foreground mb-4">
                  {myReadyForRematch && !opReadyForRematch ? "상대방 대기 중..." : ""}
                  {!myReadyForRematch ? "" : ""}
                </div>
                <button
                  onClick={handleRematch}
                  disabled={myReadyForRematch}
                  className="px-8 py-3 rounded-xl bg-primary text-primary-foreground font-black text-lg hover:opacity-90 transition-opacity disabled:opacity-50"
                >
                  {myReadyForRematch ? "상대방 대기 중..." : "다시 선택 (새 게임)"}
                </button>
              </>
            ) : (
              <>
                <div className="text-4xl mb-3">{gameState.roundWinner === "faller" ? "⬇" : "🛡"}</div>
                <div className="text-xl font-black mb-1">
                  {gameState.roundWinner === "faller" ? "낙하팀 라운드 승!" : "방어팀 라운드 승!"}
                </div>
                <div className="text-sm text-muted-foreground mb-2">
                  {gameState.roundWinner === "faller"
                    ? "바닥에 도달했습니다!"
                    : "45초를 버텼습니다!"}
                </div>
                <div className="text-lg font-bold mb-5">
                  <span className="text-red-400">{gameState.scores.faller}</span>
                  <span className="text-muted-foreground mx-2">–</span>
                  <span className="text-blue-400">{gameState.scores.blocker}</span>
                </div>
                <button
                  onClick={handleRematch}
                  disabled={myReadyForRematch}
                  className="px-8 py-3 rounded-xl bg-primary text-primary-foreground font-black text-lg hover:opacity-90 transition-opacity disabled:opacity-50"
                >
                  {myReadyForRematch ? "상대방 대기 중..." : `다음 라운드 (${gameState.currentRound}라운드)`}
                </button>
              </>
            )}
          </div>
        )}
      </div>

      {/* Controls bar */}
      <div className="w-full max-w-xl mt-3 flex items-center gap-4">
        {/* Skill button */}
        <div className="flex-1">
          {myChar && (
            <div className="flex items-center gap-3">
              <button
                onClick={handleSkillClick}
                disabled={myCooldown > 0 || phase !== "playing"}
                className={`skill-btn relative px-5 py-2.5 rounded-xl font-bold text-sm transition-all ${
                  skillUsed ? "scale-95" : ""
                } ${
                  myCooldown > 0
                    ? "bg-secondary/50 text-muted-foreground cursor-not-allowed"
                    : "bg-primary text-primary-foreground hover:opacity-90 shadow-lg"
                }`}
                style={{ minWidth: 120 }}
              >
                {myCooldown > 0 && (
                  <div
                    className="cooldown-overlay"
                    style={{ height: `${(myCooldown / myChar.cooldown) * 100}%` }}
                  />
                )}
                <span className="relative z-10">
                  {myCooldown > 0
                    ? `${myChar.skillName} (${Math.ceil(myCooldown)}s)`
                    : `✨ ${myChar.skillName}`}
                </span>
              </button>
              <div className="text-xs text-muted-foreground hidden sm:block">
                {myRole === "faller"
                  ? "방향키로 이동 • E/스페이스 스킬"
                  : "캔버스 클릭으로 플랫폼 설치 • E/스페이스 스킬"}
                {ironPending && (
                  <span className="ml-2 text-yellow-400 font-bold">⭐ 철권통치 준비됨!</span>
                )}
              </div>
            </div>
          )}
        </div>

        {/* My role badge */}
        <div className={`px-3 py-1.5 rounded-lg text-xs font-bold ${
          myRole === "faller"
            ? "bg-red-900/40 text-red-400 border border-red-800/50"
            : "bg-blue-900/40 text-blue-400 border border-blue-800/50"
        }`}>
          {myRole === "faller" ? "⬇ 낙하팀" : "🛡 방어팀"}
          {myChar && ` · ${myChar.name}`}
        </div>
      </div>

      {/* Controls hint */}
      <div className="mt-2 text-xs text-muted-foreground/60 text-center">
        {myRole === "faller" && "← → 또는 A D 키로 이동"}
        {myRole === "blocker" && "캔버스를 클릭하여 플랫폼 설치 (최대 12개)"}
      </div>
    </div>
  );
}
