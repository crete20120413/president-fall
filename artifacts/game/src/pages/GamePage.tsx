import { useEffect, useRef, useState } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Sky, Html } from "@react-three/drei";
import * as THREE from "three";
import { getSocket } from "@/lib/socket";
import type { GameState, CharacterKey, Role, Vec3, FallerNetState, BlockerNetState } from "@/lib/types";
import { CHARACTERS, TERRAIN_BOXES, TERRAIN_COLORS } from "@/lib/types";

interface Props { gameState: GameState; }

// ─── Input handler (outside Canvas) ────────────────────────────────────────
function useInputSender(myRole: Role | null, phase: string) {
  const socket = getSocket();
  const keysRef = useRef({ w: false, a: false, s: false, d: false });

  useEffect(() => {
    if (!myRole || phase !== "playing") return;
    const eventName = myRole === "faller" ? "faller_input" : "blocker_input";

    const sendMove = () => {
      const k = keysRef.current;
      socket.emit(eventName, { forward: k.w, back: k.s, left: k.a, right: k.d });
    };

    const onDown = (e: KeyboardEvent) => {
      const k = keysRef.current;
      let changed = false;
      if (e.key === "w" || e.key === "W" || e.key === "ArrowUp")    { if (!k.w) { k.w = true; changed = true; } }
      if (e.key === "a" || e.key === "A" || e.key === "ArrowLeft")  { if (!k.a) { k.a = true; changed = true; } }
      if (e.key === "s" || e.key === "S" || e.key === "ArrowDown")  { if (!k.s) { k.s = true; changed = true; } }
      if (e.key === "d" || e.key === "D" || e.key === "ArrowRight") { if (!k.d) { k.d = true; changed = true; } }
      if (changed) sendMove();

      if (e.key === " ") {
        e.preventDefault();
        if (myRole === "blocker") socket.emit("blocker_jump");
        else socket.emit("use_skill");
      }
      if (e.key === "e" || e.key === "E") {
        if (myRole === "blocker") socket.emit("basic_attack");
        else socket.emit("use_skill");
      }
      if ((e.key === "q" || e.key === "Q") && myRole === "blocker") {
        socket.emit("use_skill");
      }
    };

    const onUp = (e: KeyboardEvent) => {
      const k = keysRef.current;
      let changed = false;
      if (e.key === "w" || e.key === "W" || e.key === "ArrowUp")    { k.w = false; changed = true; }
      if (e.key === "a" || e.key === "A" || e.key === "ArrowLeft")  { k.a = false; changed = true; }
      if (e.key === "s" || e.key === "S" || e.key === "ArrowDown")  { k.s = false; changed = true; }
      if (e.key === "d" || e.key === "D" || e.key === "ArrowRight") { k.d = false; changed = true; }
      if (changed) sendMove();
    };

    window.addEventListener("keydown", onDown);
    window.addEventListener("keyup", onUp);
    return () => {
      window.removeEventListener("keydown", onDown);
      window.removeEventListener("keyup", onUp);
      const k = keysRef.current;
      k.w = k.a = k.s = k.d = false;
      socket.emit(eventName, { forward: false, back: false, left: false, right: false });
    };
  }, [myRole, phase, socket]);
}

// ─── Camera rig ─────────────────────────────────────────────────────────────
function CameraRig({ stateRef }: { stateRef: React.RefObject<GameState | null> }) {
  const { camera } = useThree();
  const camPos = useRef(new THREE.Vector3(0, 20, 22));
  const lookAt = useRef(new THREE.Vector3(0, 6, 0));

  useFrame(() => {
    const s = stateRef.current;
    if (!s) return;
    const fp = s.faller.pos;
    const bp = s.blocker.pos;
    const midX = (fp.x + bp.x) / 2;
    const midZ = (fp.z + bp.z) / 2;
    const highY = Math.max(fp.y, bp.y);

    camPos.current.lerp(new THREE.Vector3(midX, highY + 11, midZ + 17), 0.04);
    lookAt.current.lerp(new THREE.Vector3(midX, (fp.y + bp.y) / 2 + 1, midZ), 0.04);

    camera.position.copy(camPos.current);
    camera.lookAt(lookAt.current);
  });
  return null;
}

// ─── Character mesh ──────────────────────────────────────────────────────────
interface CharProps {
  pos: Vec3;
  charKey: CharacterKey | null;
  role: Role;
  effects: { invincible?: boolean; slowed?: boolean; gravReversed?: boolean; attacking?: boolean; powerBuff?: boolean };
}

function CharMesh({ pos, charKey, role, effects }: CharProps) {
  const groupRef = useRef<THREE.Group>(null);
  const visualPos = useRef(new THREE.Vector3(pos.x, pos.y, pos.z));

  useFrame(() => {
    if (!groupRef.current) return;
    visualPos.current.lerp(new THREE.Vector3(pos.x, pos.y, pos.z), 0.35);
    groupRef.current.position.copy(visualPos.current);
  });

  const char = charKey ? CHARACTERS[charKey] : null;
  const baseColor = char?.color ?? (role === "faller" ? "#ef4444" : "#3b82f6");

  const bodyColor = effects.invincible ? "#fbbf24"
    : effects.gravReversed ? "#c084fc"
    : effects.slowed ? "#86efac"
    : effects.attacking ? "#ff6b6b"
    : baseColor;

  const emissiveColor = effects.invincible ? "#f59e0b"
    : effects.attacking ? "#ff0000"
    : effects.powerBuff ? "#f97316"
    : "#000000";

  const emissiveIntensity = effects.invincible ? 0.6
    : effects.attacking ? 1.0
    : effects.powerBuff ? 0.4
    : 0;

  return (
    <group ref={groupRef}>
      {/* Shadow ring on ground (approximate) */}
      <mesh position={[0, 0.02, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[0.6, 16]} />
        <meshBasicMaterial color="#000000" transparent opacity={0.2} />
      </mesh>

      {/* Body */}
      <mesh position={[0, 1.0, 0]} castShadow>
        <boxGeometry args={[1.0, 2.0, 0.9]} />
        <meshStandardMaterial color={bodyColor} emissive={emissiveColor} emissiveIntensity={emissiveIntensity} roughness={0.6} metalness={0.1} />
      </mesh>

      {/* Head */}
      <mesh position={[0, 2.35, 0]} castShadow>
        <sphereGeometry args={[0.42, 12, 10]} />
        <meshStandardMaterial color={bodyColor} emissive={emissiveColor} emissiveIntensity={emissiveIntensity * 0.5} roughness={0.5} />
      </mesh>

      {/* Role crown (faller = downward arrow, blocker = shield) */}
      <mesh position={[0, 3.0, 0]} rotation={[0, Math.PI / 4, role === "faller" ? Math.PI : 0]}>
        <coneGeometry args={[0.18, 0.4, 4]} />
        <meshBasicMaterial color={role === "faller" ? "#ef4444" : "#3b82f6"} />
      </mesh>

      {/* Name label */}
      <Html position={[0, 3.5, 0]} center style={{ pointerEvents: "none" }}>
        <div style={{
          color: "white", fontSize: "13px", fontWeight: "bold",
          fontFamily: "'Apple SD Gothic Neo', 'Noto Sans KR', sans-serif",
          textShadow: "0 1px 4px #000, 0 0 8px #000",
          whiteSpace: "nowrap", background: "rgba(0,0,0,0.45)",
          padding: "2px 6px", borderRadius: "6px",
        }}>
          {char?.name ?? role}
        </div>
      </Html>

      {/* Status FX */}
      {effects.invincible && (
        <mesh position={[0, 1.2, 0]}>
          <sphereGeometry args={[1.1, 14, 10]} />
          <meshBasicMaterial color="#fde68a" transparent opacity={0.18} side={THREE.BackSide} />
        </mesh>
      )}
      {effects.gravReversed && (
        <Html position={[0, -0.5, 0]} center style={{ pointerEvents: "none" }}>
          <div style={{ fontSize: "18px", filter: "drop-shadow(0 0 4px #c084fc)" }}>⬆️</div>
        </Html>
      )}
      {effects.powerBuff && (
        <Html position={[0.8, 1.5, 0]} center style={{ pointerEvents: "none" }}>
          <div style={{ fontSize: "14px", fontWeight: "bold", color: "#f97316", textShadow: "0 0 4px #000" }}>3×</div>
        </Html>
      )}

      {/* Point light */}
      <pointLight intensity={0.6} distance={4}
        color={effects.invincible ? "#fbbf24" : effects.attacking ? "#ff4444" : role === "faller" ? "#ff6666" : "#4488ff"} />
    </group>
  );
}

// ─── Attack shockwave effect ─────────────────────────────────────────────────
function ShockwaveRing({ pos, active }: { pos: Vec3; active: boolean }) {
  const ref = useRef<THREE.Mesh>(null);
  const scaleRef = useRef(0);
  useFrame((_, delta) => {
    if (!ref.current) return;
    if (active) {
      scaleRef.current = Math.min(scaleRef.current + delta * 6, 1);
    } else {
      scaleRef.current = Math.max(scaleRef.current - delta * 4, 0);
    }
    const s = scaleRef.current;
    ref.current.scale.set(s * 4, 1, s * 4);
    (ref.current.material as THREE.MeshBasicMaterial).opacity = (1 - s) * 0.5;
  });
  return (
    <mesh ref={ref} position={[pos.x, pos.y + 0.1, pos.z]} rotation={[-Math.PI / 2, 0, 0]}>
      <ringGeometry args={[0.3, 0.7, 24]} />
      <meshBasicMaterial color="#ff8800" transparent side={THREE.DoubleSide} />
    </mesh>
  );
}

// ─── Arena (ground + terrain) ────────────────────────────────────────────────
const DECOR_TREES = [
  [-16, -16], [16, -16], [-16, 16], [16, 16],
  [-19, 0], [19, 0], [0, -19], [0, 19],
  [-13, 13], [13, -13],
];

function Tree({ x, z }: { x: number; z: number }) {
  return (
    <group position={[x, 0, z]}>
      <mesh position={[0, 1.5, 0]} castShadow>
        <cylinderGeometry args={[0.22, 0.30, 3.2, 6]} />
        <meshStandardMaterial color="#5c3a1a" roughness={0.9} />
      </mesh>
      <mesh position={[0, 4.0, 0]} castShadow>
        <coneGeometry args={[1.6, 3.5, 7]} />
        <meshStandardMaterial color="#1a5c22" roughness={0.8} />
      </mesh>
    </group>
  );
}

function Arena() {
  return (
    <>
      {/* Extended ground (visual only) */}
      <mesh position={[0, -0.52, 0]} receiveShadow>
        <boxGeometry args={[80, 1, 80]} />
        <meshStandardMaterial color="#1a4020" roughness={1} />
      </mesh>
      {/* Arena floor (victory zone indicator) */}
      <mesh position={[0, 0.01, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[38, 38]} />
        <meshStandardMaterial color="#22522a" roughness={0.95} />
      </mesh>
      {/* Red glow on arena floor (victory zone) */}
      <mesh position={[0, 0.02, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[36, 36]} />
        <meshBasicMaterial color="#ff2200" transparent opacity={0.07} />
      </mesh>

      {/* Terrain levels */}
      {TERRAIN_BOXES.map(box => (
        <group key={box.id}>
          <mesh position={[box.cx, box.cy, box.cz]} receiveShadow castShadow>
            <boxGeometry args={[box.hw * 2, box.hh * 2, box.hd * 2]} />
            <meshStandardMaterial color={TERRAIN_COLORS[box.id] ?? "#3a5c3a"} roughness={0.85} />
          </mesh>
          {/* Top surface highlight */}
          <mesh position={[box.cx, box.cy + box.hh + 0.01, box.cz]} rotation={[-Math.PI / 2, 0, 0]}>
            <planeGeometry args={[box.hw * 2 - 0.2, box.hd * 2 - 0.2]} />
            <meshBasicMaterial color="#5adc5a" transparent opacity={0.08} side={THREE.DoubleSide} />
          </mesh>
        </group>
      ))}

      {/* Decorative trees */}
      {DECOR_TREES.map(([x, z], i) => (
        <Tree key={i} x={x} z={z} />
      ))}

      {/* Arena boundary posts */}
      {([-18, 18] as number[]).flatMap(x =>
        ([-18, 18] as number[]).map(z => (
          <mesh key={`${x}${z}`} position={[x, 6, z]} castShadow>
            <cylinderGeometry args={[0.15, 0.15, 12, 6]} />
            <meshStandardMaterial color="#888" metalness={0.6} roughness={0.4} />
          </mesh>
        ))
      )}
    </>
  );
}

// ─── Gap indicators ──────────────────────────────────────────────────────────
function GapIndicators() {
  const GAP_LABELS = [
    { pos: [12, 10.8, 0]  as [number,number,number], label: "갭 →" },
    { pos: [0, 6.8, 12]   as [number,number,number], label: "갭 ↑" },
    { pos: [-12, 3.3, 0]  as [number,number,number], label: "갭 ←" },
  ];
  return (
    <>
      {GAP_LABELS.map(({ pos, label }) => (
        <Html key={label} position={pos} center style={{ pointerEvents: "none" }}>
          <div style={{
            color: "#fbbf24", fontSize: "11px", fontWeight: "bold",
            textShadow: "0 1px 3px #000", background: "rgba(0,0,0,0.5)",
            padding: "2px 5px", borderRadius: "4px", whiteSpace: "nowrap",
          }}>
            {label}
          </div>
        </Html>
      ))}
    </>
  );
}

// ─── Main 3D scene ───────────────────────────────────────────────────────────
function GameScene({ stateRef, myRole }: { stateRef: React.RefObject<GameState | null>; myRole: Role | null }) {
  const [sceneState, setSceneState] = useState<GameState | null>(null);

  useFrame(() => {
    const s = stateRef.current;
    if (s) setSceneState(s);
  });

  const state = sceneState ?? stateRef.current;
  if (!state) return null;

  const fallerPlayer = state.players.find(p => p.role === "faller");
  const blockerPlayer = state.players.find(p => p.role === "blocker");

  return (
    <>
      <Sky sunPosition={[80, 25, 80]} turbidity={6} rayleigh={0.5} />
      <ambientLight intensity={0.9} />
      <directionalLight position={[12, 30, 12]} intensity={1.4} castShadow shadow-mapSize={[1024, 1024]} />
      <directionalLight position={[-8, 20, -8]} intensity={0.4} color="#aaddff" />
      <fog attach="fog" args={["#c8e8f8", 40, 100]} />

      <Arena />
      <GapIndicators />

      <CharMesh
        pos={state.faller.pos}
        charKey={fallerPlayer?.characterKey ?? null}
        role="faller"
        effects={{
          invincible: state.faller.invincible,
          slowed: state.faller.slowed,
          gravReversed: state.faller.gravReversed,
        }}
      />

      <CharMesh
        pos={state.blocker.pos}
        charKey={blockerPlayer?.characterKey ?? null}
        role="blocker"
        effects={{
          attacking: state.blocker.attacking,
          powerBuff: state.blocker.powerBuff,
        }}
      />

      <ShockwaveRing pos={state.blocker.pos} active={state.blocker.attacking} />

      <CameraRig stateRef={stateRef} />
    </>
  );
}

// ─── HUD Overlay ─────────────────────────────────────────────────────────────
function GameHUD({ gameState, myRole, onSkill, onAttack }: {
  gameState: GameState;
  myRole: Role | null;
  onSkill: () => void;
  onAttack: () => void;
}) {
  const me = gameState.players.find(p => p.socketId === gameState.mySocketId);
  const myChar = me?.characterKey ? CHARACTERS[me.characterKey] : null;
  const myCooldown = me?.skillCooldown ?? 0;
  const powerBuff = me?.powerBuffActive ?? false;
  const timerSecs = Math.ceil(gameState.roundTimer);
  const timerColor = timerSecs > 30 ? "#22c55e" : timerSecs > 15 ? "#eab308" : "#ef4444";
  const timerPct = (gameState.roundTimer / 60) * 100;

  const fallerPlayer = gameState.players.find(p => p.role === "faller");
  const blockerPlayer = gameState.players.find(p => p.role === "blocker");

  return (
    <div style={{
      position: "absolute", inset: 0, pointerEvents: "none",
      fontFamily: "'Apple SD Gothic Neo', 'Noto Sans KR', sans-serif",
    }}>
      {/* Top bar */}
      <div style={{
        position: "absolute", top: 12, left: "50%", transform: "translateX(-50%)",
        display: "flex", alignItems: "center", gap: 16,
        background: "rgba(0,0,0,0.6)", borderRadius: 12, padding: "8px 20px",
        backdropFilter: "blur(6px)", border: "1px solid rgba(255,255,255,0.12)",
      }}>
        {/* Faller score */}
        <div style={{ textAlign: "center" }}>
          <div style={{ color: "#f87171", fontSize: 11, fontWeight: "bold" }}>
            ⬇ 낙하팀
            {fallerPlayer?.characterKey && (
              <span style={{ color: "#9ca3af", fontWeight: "normal" }}>
                {" "}({CHARACTERS[fallerPlayer.characterKey]?.name})
              </span>
            )}
          </div>
          <div style={{ color: "#ef4444", fontSize: 28, fontWeight: 900 }}>{gameState.scores.faller}</div>
        </div>

        {/* Timer */}
        <div style={{ textAlign: "center", minWidth: 72 }}>
          <div style={{ color: "#9ca3af", fontSize: 10 }}>Round {gameState.currentRound}/3</div>
          <div style={{ color: timerColor, fontSize: 22, fontWeight: 900, fontFamily: "monospace" }}>
            {timerSecs}s
          </div>
          <div style={{ width: 60, height: 3, background: "#374151", borderRadius: 2, marginTop: 2 }}>
            <div style={{ height: "100%", width: `${timerPct}%`, background: timerColor, borderRadius: 2, transition: "width 1s linear" }} />
          </div>
        </div>

        {/* Blocker score */}
        <div style={{ textAlign: "center" }}>
          <div style={{ color: "#60a5fa", fontSize: 11, fontWeight: "bold" }}>
            🥊 방어팀
            {blockerPlayer?.characterKey && (
              <span style={{ color: "#9ca3af", fontWeight: "normal" }}>
                {" "}({CHARACTERS[blockerPlayer.characterKey]?.name})
              </span>
            )}
          </div>
          <div style={{ color: "#3b82f6", fontSize: 28, fontWeight: 900 }}>{gameState.scores.blocker}</div>
        </div>
      </div>

      {/* Controls + skill bar (bottom) */}
      <div style={{
        position: "absolute", bottom: 16, left: "50%", transform: "translateX(-50%)",
        display: "flex", alignItems: "center", gap: 10, pointerEvents: "auto",
      }}>
        {/* Role badge */}
        <div style={{
          background: myRole === "faller" ? "rgba(127,29,29,0.85)" : "rgba(30,58,138,0.85)",
          border: `1px solid ${myRole === "faller" ? "#ef4444" : "#3b82f6"}`,
          color: myRole === "faller" ? "#fca5a5" : "#93c5fd",
          padding: "6px 12px", borderRadius: 10, fontSize: 12, fontWeight: "bold",
          backdropFilter: "blur(4px)",
        }}>
          {myRole === "faller" ? "⬇ 낙하팀" : "🥊 방어팀"}
          {myChar && ` · ${myChar.name}`}
        </div>

        {/* Attack button (blocker only) */}
        {myRole === "blocker" && (
          <button
            onClick={onAttack}
            style={{
              background: "rgba(220,38,38,0.85)", color: "white",
              border: "1px solid #ef4444", borderRadius: 10,
              padding: "8px 16px", fontSize: 13, fontWeight: "bold",
              cursor: "pointer", backdropFilter: "blur(4px)",
            }}
          >
            👊 공격 [E]
          </button>
        )}

        {/* Skill button */}
        {myChar && (
          <button
            onClick={onSkill}
            disabled={myCooldown > 0}
            style={{
              background: myCooldown > 0 ? "rgba(55,65,81,0.85)" : "rgba(109,40,217,0.85)",
              color: myCooldown > 0 ? "#9ca3af" : "white",
              border: `1px solid ${myCooldown > 0 ? "#4b5563" : "#7c3aed"}`,
              borderRadius: 10, padding: "8px 16px", fontSize: 13, fontWeight: "bold",
              cursor: myCooldown > 0 ? "not-allowed" : "pointer", backdropFilter: "blur(4px)",
              minWidth: 140, position: "relative",
            }}
          >
            {powerBuff && <span style={{ position: "absolute", top: -6, right: -6, fontSize: 11, background: "#f97316", borderRadius: 6, padding: "1px 5px", color: "white" }}>3×</span>}
            {myCooldown > 0
              ? `${myChar.skillName} (${Math.ceil(myCooldown)}s)`
              : `✨ ${myChar.skillName}`}
          </button>
        )}

        {/* Controls hint */}
        <div style={{
          background: "rgba(0,0,0,0.55)", color: "#9ca3af",
          padding: "6px 12px", borderRadius: 10, fontSize: 11, backdropFilter: "blur(4px)",
        }}>
          {myRole === "faller"
            ? "WASD 이동 · E/스페이스 스킬"
            : "WASD 이동 · 스페이스 점프 · E 공격 · Q 스킬"}
        </div>
      </div>

      {/* Status effects on faller side */}
      {myRole !== null && (
        <div style={{ position: "absolute", top: 90, left: 16, display: "flex", flexDirection: "column", gap: 4 }}>
          {gameState.faller.invincible && (
            <div style={{ background: "rgba(251,191,36,0.85)", color: "#1c1917", fontSize: 11, fontWeight: "bold", padding: "3px 8px", borderRadius: 6 }}>⭐ 무적 중</div>
          )}
          {gameState.faller.slowed && (
            <div style={{ background: "rgba(34,197,94,0.85)", color: "#052e16", fontSize: 11, fontWeight: "bold", padding: "3px 8px", borderRadius: 6 }}>🍃 슬로우 낙하</div>
          )}
          {gameState.faller.gravReversed && (
            <div style={{ background: "rgba(192,132,252,0.9)", color: "#1a0533", fontSize: 11, fontWeight: "bold", padding: "3px 8px", borderRadius: 6 }}>⬆ 중력 역전!</div>
          )}
        </div>
      )}
    </div>
  );
}

// ─── Round / Match end overlay ───────────────────────────────────────────────
function GameOverlay({ gameState, myRole, onRematch }: {
  gameState: GameState;
  myRole: Role | null;
  onRematch: () => void;
}) {
  const phase = gameState.phase;
  const me = gameState.players.find(p => p.socketId === gameState.mySocketId);
  const myReady = me?.ready ?? false;

  return (
    <div style={{
      position: "absolute", inset: 0,
      background: "rgba(5,10,20,0.82)", backdropFilter: "blur(8px)",
      display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center",
      fontFamily: "'Apple SD Gothic Neo', 'Noto Sans KR', sans-serif",
    }}>
      {phase === "match-end" ? (
        <>
          <div style={{ fontSize: 56, marginBottom: 8 }}>{gameState.matchWinner === "faller" ? "⬇" : "🥊"}</div>
          <div style={{ color: "white", fontSize: 28, fontWeight: 900, marginBottom: 4 }}>
            {gameState.matchWinner === "faller" ? "낙하팀 승리!" : "방어팀 승리!"}
          </div>
          <div style={{ color: "#9ca3af", fontSize: 14, marginBottom: 6 }}>
            {gameState.matchWinner === myRole ? "🎉 당신이 이겼습니다!" : "😓 다음엔 이길 수 있어요!"}
          </div>
          <div style={{ fontSize: 20, fontWeight: 900, marginBottom: 28 }}>
            <span style={{ color: "#ef4444" }}>{gameState.scores.faller}</span>
            <span style={{ color: "#6b7280", margin: "0 10px" }}>–</span>
            <span style={{ color: "#3b82f6" }}>{gameState.scores.blocker}</span>
          </div>
          <button onClick={onRematch} disabled={myReady}
            style={{
              background: myReady ? "#374151" : "#7c3aed", color: "white",
              border: "none", borderRadius: 14, padding: "14px 36px",
              fontSize: 18, fontWeight: 900, cursor: myReady ? "not-allowed" : "pointer",
            }}>
            {myReady ? "상대방 대기 중..." : "다시 선택 (새 게임)"}
          </button>
        </>
      ) : (
        <>
          <div style={{ fontSize: 44, marginBottom: 8 }}>{gameState.roundWinner === "faller" ? "⬇" : "🥊"}</div>
          <div style={{ color: "white", fontSize: 22, fontWeight: 900, marginBottom: 4 }}>
            {gameState.roundWinner === "faller" ? "낙하팀 라운드 승!" : "방어팀 라운드 승!"}
          </div>
          <div style={{ color: "#9ca3af", fontSize: 13, marginBottom: 6 }}>
            {gameState.roundWinner === "faller" ? "지면에 도달했습니다!" : "60초를 버텼습니다!"}
          </div>
          <div style={{ fontSize: 18, fontWeight: 900, marginBottom: 24 }}>
            <span style={{ color: "#ef4444" }}>{gameState.scores.faller}</span>
            <span style={{ color: "#6b7280", margin: "0 8px" }}>–</span>
            <span style={{ color: "#3b82f6" }}>{gameState.scores.blocker}</span>
          </div>
          <button onClick={onRematch} disabled={myReady}
            style={{
              background: myReady ? "#374151" : "#7c3aed", color: "white",
              border: "none", borderRadius: 14, padding: "14px 36px",
              fontSize: 18, fontWeight: 900, cursor: myReady ? "not-allowed" : "pointer",
            }}>
            {myReady ? "상대방 대기 중..." : `다음 라운드 (${gameState.currentRound}라운드)`}
          </button>
        </>
      )}
    </div>
  );
}

// ─── Main exported component ─────────────────────────────────────────────────
export default function GamePage({ gameState }: Props) {
  const socket = getSocket();
  const me = gameState.players.find(p => p.socketId === gameState.mySocketId);
  const myRole = me?.role ?? null;
  const stateRef = useRef<GameState | null>(gameState);

  useEffect(() => { stateRef.current = gameState; }, [gameState]);

  useInputSender(myRole, gameState.phase);

  const handleSkill = () => socket.emit("use_skill");
  const handleAttack = () => socket.emit("basic_attack");
  const handleRematch = () => socket.emit("request_rematch");

  const phase = gameState.phase;

  return (
    <div style={{ width: "100vw", height: "100vh", position: "relative", background: "#87ceeb", overflow: "hidden" }}>
      <Canvas
        shadows
        camera={{ position: [0, 20, 22], fov: 60, near: 0.1, far: 200 }}
        dpr={[1, 1.5]}
        style={{ width: "100%", height: "100%" }}
      >
        {(phase === "playing" || phase === "round-end" || phase === "match-end") && (
          <GameScene stateRef={stateRef} myRole={myRole} />
        )}
      </Canvas>

      {(phase === "playing" || phase === "round-end" || phase === "match-end") && (
        <GameHUD gameState={gameState} myRole={myRole} onSkill={handleSkill} onAttack={handleAttack} />
      )}

      {(phase === "round-end" || phase === "match-end") && (
        <GameOverlay gameState={gameState} myRole={myRole} onRematch={handleRematch} />
      )}
    </div>
  );
}
