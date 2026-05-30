import { useEffect, useRef, useState } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Sky, Html } from "@react-three/drei";
import * as THREE from "three";
import { getSocket } from "@/lib/socket";
import type { GameState, CharacterKey, Role, Vec3 } from "@/lib/types";
import { CHARACTERS, PLATFORM_BOX } from "@/lib/types";

interface Props { gameState: GameState; }

// ─── Input handler ────────────────────────────────────────────────────────────
function useInputSender(myRole: Role | null, phase: string) {
  const socket = getSocket();
  const keysRef = useRef({ w: false, a: false, s: false, d: false });

  useEffect(() => {
    if (!myRole || phase !== "playing") return;
    const moveEvent = myRole === "faller" ? "faller_input" : "blocker_input";

    const sendMove = () => {
      const k = keysRef.current;
      socket.emit(moveEvent, { forward: k.w, back: k.s, left: k.a, right: k.d });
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
        else socket.emit("faller_attack");
      }
      if ((e.key === "q" || e.key === "Q") && myRole === "blocker") {
        socket.emit("use_skill");
      }
      if ((e.key === "q" || e.key === "Q") && myRole === "faller") {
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
      keysRef.current = { w: false, a: false, s: false, d: false };
      socket.emit(moveEvent, { forward: false, back: false, left: false, right: false });
    };
  }, [myRole, phase, socket]);
}

// ─── Camera rig ───────────────────────────────────────────────────────────────
function CameraRig({ stateRef }: { stateRef: React.RefObject<GameState | null> }) {
  const { camera } = useThree();
  const camPos = useRef(new THREE.Vector3(0, 18, 20));
  const lookAt = useRef(new THREE.Vector3(0, 3, 0));

  useFrame(() => {
    const s = stateRef.current;
    if (!s) return;
    const fp = s.faller.pos;
    const bp = s.blocker.pos;
    const midX = (fp.x + bp.x) / 2;
    const midZ = (fp.z + bp.z) / 2;
    const highY = Math.max(fp.y, bp.y, 2);

    // Camera follows midpoint between players, slightly elevated & behind
    camPos.current.lerp(new THREE.Vector3(
      midX * 0.5,
      highY + 10,
      midZ * 0.4 + 16,
    ), 0.055);
    lookAt.current.lerp(new THREE.Vector3(midX * 0.5, (fp.y + bp.y) / 2, midZ * 0.4), 0.055);

    camera.position.copy(camPos.current);
    camera.lookAt(lookAt.current);
  });
  return null;
}

// ─── Character mesh ───────────────────────────────────────────────────────────
interface CharProps {
  pos: Vec3;
  charKey: CharacterKey | null;
  role: Role;
  effects: {
    invincible?: boolean; speedBoosted?: boolean; gravReversed?: boolean; fastFall?: boolean;
    attacking?: boolean; powerBuff?: boolean; respawning?: boolean;
  };
}

function CharMesh({ pos, charKey, role, effects }: CharProps) {
  const groupRef = useRef<THREE.Group>(null);
  const visualPos = useRef(new THREE.Vector3(pos.x, pos.y, pos.z));

  useFrame(() => {
    if (!groupRef.current) return;
    visualPos.current.lerp(new THREE.Vector3(pos.x, pos.y, pos.z), 0.38);
    groupRef.current.position.copy(visualPos.current);
  });

  if (effects.respawning) {
    // Show ghostly respawn indicator at last position
    return (
      <group ref={groupRef}>
        <Html position={[0, 2, 0]} center style={{ pointerEvents: "none" }}>
          <div style={{
            color: "#93c5fd", fontSize: "13px", fontWeight: "bold",
            textShadow: "0 0 8px #3b82f6",
            fontFamily: "'Apple SD Gothic Neo', 'Noto Sans KR', sans-serif",
            background: "rgba(59,130,246,0.2)", padding: "3px 8px", borderRadius: 6,
          }}>💀 재생성 중...</div>
        </Html>
      </group>
    );
  }

  const char = charKey ? CHARACTERS[charKey] : null;
  const baseColor = char?.color ?? (role === "faller" ? "#ef4444" : "#3b82f6");

  const bodyColor = effects.invincible ? "#fbbf24"
    : effects.gravReversed ? "#c084fc"
    : effects.fastFall ? "#f97316"
    : effects.speedBoosted ? "#22d3ee"
    : effects.attacking ? "#ff6b6b"
    : baseColor;

  const emissiveColor = effects.invincible ? "#f59e0b"
    : effects.fastFall ? "#ea580c"
    : effects.attacking ? "#ff0000"
    : effects.powerBuff ? "#f97316"
    : "#000000";

  const emissiveIntensity = effects.invincible ? 0.7
    : effects.fastFall ? 0.6
    : effects.attacking ? 1.0
    : effects.powerBuff ? 0.4
    : 0;

  return (
    <group ref={groupRef}>
      {/* Shadow blob */}
      <mesh position={[0, 0.52, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[0.55, 16]} />
        <meshBasicMaterial color="#000000" transparent opacity={0.18} />
      </mesh>

      {/* Body */}
      <mesh position={[0, 1.0, 0]} castShadow>
        <boxGeometry args={[0.95, 1.9, 0.85]} />
        <meshStandardMaterial color={bodyColor} emissive={emissiveColor} emissiveIntensity={emissiveIntensity} roughness={0.6} metalness={0.1} />
      </mesh>

      {/* Head */}
      <mesh position={[0, 2.3, 0]} castShadow>
        <sphereGeometry args={[0.4, 12, 10]} />
        <meshStandardMaterial color={bodyColor} emissive={emissiveColor} emissiveIntensity={emissiveIntensity * 0.5} roughness={0.5} />
      </mesh>

      {/* Role indicator cone */}
      <mesh position={[0, 3.0, 0]} rotation={[0, Math.PI / 4, role === "faller" ? Math.PI : 0]}>
        <coneGeometry args={[0.17, 0.38, 4]} />
        <meshBasicMaterial color={role === "faller" ? "#ef4444" : "#3b82f6"} />
      </mesh>

      {/* Name label */}
      <Html position={[0, 3.4, 0]} center style={{ pointerEvents: "none" }}>
        <div style={{
          color: "white", fontSize: "12px", fontWeight: "bold",
          fontFamily: "'Apple SD Gothic Neo', 'Noto Sans KR', sans-serif",
          textShadow: "0 1px 4px #000, 0 0 8px #000",
          whiteSpace: "nowrap", background: "rgba(0,0,0,0.5)",
          padding: "2px 6px", borderRadius: "6px",
        }}>
          {char?.name ?? role}
        </div>
      </Html>

      {/* Status FX */}
      {effects.invincible && (
        <mesh position={[0, 1.2, 0]}>
          <sphereGeometry args={[1.1, 14, 10]} />
          <meshBasicMaterial color="#fde68a" transparent opacity={0.16} side={THREE.BackSide} />
        </mesh>
      )}
      {effects.gravReversed && (
        <Html position={[0, -0.4, 0]} center style={{ pointerEvents: "none" }}>
          <div style={{ fontSize: "18px", filter: "drop-shadow(0 0 4px #c084fc)" }}>⬆️</div>
        </Html>
      )}
      {effects.fastFall && (
        <Html position={[0, -0.4, 0]} center style={{ pointerEvents: "none" }}>
          <div style={{ fontSize: "16px", filter: "drop-shadow(0 0 4px #ea580c)" }}>⚡</div>
        </Html>
      )}
      {effects.speedBoosted && (
        <Html position={[0, -0.4, 0]} center style={{ pointerEvents: "none" }}>
          <div style={{ fontSize: "16px", filter: "drop-shadow(0 0 4px #22d3ee)" }}>💨</div>
        </Html>
      )}
      {effects.powerBuff && (
        <Html position={[0.8, 1.5, 0]} center style={{ pointerEvents: "none" }}>
          <div style={{ fontSize: "13px", fontWeight: "bold", color: "#f97316", textShadow: "0 0 4px #000" }}>3×</div>
        </Html>
      )}

      <pointLight intensity={0.55} distance={4}
        color={effects.invincible ? "#fbbf24" : effects.attacking ? "#ff4444" : role === "faller" ? "#ff6666" : "#4488ff"} />
    </group>
  );
}

// ─── Attack ring effect ───────────────────────────────────────────────────────
function AttackRing({ pos, active, color }: { pos: Vec3; active: boolean; color: string }) {
  const ref = useRef<THREE.Mesh>(null);
  const scaleRef = useRef(0);
  useFrame((_, delta) => {
    if (!ref.current) return;
    if (active) scaleRef.current = Math.min(scaleRef.current + delta * 7, 1);
    else scaleRef.current = Math.max(scaleRef.current - delta * 5, 0);
    const s = scaleRef.current;
    ref.current.scale.set(s * 4, 1, s * 4);
    (ref.current.material as THREE.MeshBasicMaterial).opacity = (1 - s) * 0.55;
  });
  return (
    <mesh ref={ref} position={[pos.x, pos.y + 0.15, pos.z]} rotation={[-Math.PI / 2, 0, 0]}>
      <ringGeometry args={[0.3, 0.7, 24]} />
      <meshBasicMaterial color={color} transparent side={THREE.DoubleSide} />
    </mesh>
  );
}

// ─── Platform edge danger lines ───────────────────────────────────────────────
function EdgeLines() {
  const hw = PLATFORM_BOX.hw;
  const hd = PLATFORM_BOX.hd;
  const top = PLATFORM_BOX.cy + PLATFORM_BOX.hh + 0.01;
  // Four edge strips
  const edges = [
    { pos: [0, top, -hd] as [number,number,number], rot: [0,0,0] as [number,number,number], w: hw*2, d: 0.5 },
    { pos: [0, top,  hd] as [number,number,number], rot: [0,0,0] as [number,number,number], w: hw*2, d: 0.5 },
    { pos: [-hw, top, 0] as [number,number,number], rot: [0,Math.PI/2,0] as [number,number,number], w: hd*2, d: 0.5 },
    { pos: [ hw, top, 0] as [number,number,number], rot: [0,Math.PI/2,0] as [number,number,number], w: hd*2, d: 0.5 },
  ];
  return (
    <>
      {edges.map((e, i) => (
        <mesh key={i} position={e.pos} rotation={[-Math.PI/2, e.rot[1], 0]}>
          <planeGeometry args={[e.w, e.d]} />
          <meshBasicMaterial color="#ff3300" transparent opacity={0.35} side={THREE.DoubleSide} />
        </mesh>
      ))}
    </>
  );
}

// ─── Arena: single floating platform ─────────────────────────────────────────
function Arena() {
  const p = PLATFORM_BOX;
  const top = p.cy + p.hh;

  return (
    <>
      <Sky sunPosition={[60, 20, 60]} turbidity={4} rayleigh={0.4} />
      <fog attach="fog" args={["#c8e8f8", 35, 90]} />

      {/* Deep void floor (visual only) */}
      <mesh position={[0, -30, 0]} receiveShadow>
        <boxGeometry args={[200, 1, 200]} />
        <meshStandardMaterial color="#0a0a1a" roughness={1} />
      </mesh>

      {/* Platform body */}
      <mesh position={[p.cx, p.cy, p.cz]} receiveShadow castShadow>
        <boxGeometry args={[p.hw * 2, p.hh * 2, p.hd * 2]} />
        <meshStandardMaterial color="#2a4a2a" roughness={0.85} />
      </mesh>

      {/* Platform top surface (grassy) */}
      <mesh position={[p.cx, top + 0.005, p.cz]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[p.hw * 2, p.hd * 2]} />
        <meshStandardMaterial color="#3a6a3a" roughness={0.9} />
      </mesh>

      {/* Center marker */}
      <mesh position={[0, top + 0.01, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[1.2, 32]} />
        <meshBasicMaterial color="#ffffff" transparent opacity={0.08} />
      </mesh>

      {/* Platform underside glow */}
      <mesh position={[p.cx, p.cy - p.hh - 0.1, p.cz]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[p.hw * 2 + 2, p.hd * 2 + 2]} />
        <meshBasicMaterial color="#22cc44" transparent opacity={0.06} side={THREE.DoubleSide} />
      </mesh>

      <EdgeLines />

      {/* Corner posts */}
      {([-p.hw, p.hw] as number[]).flatMap(x =>
        ([-p.hd, p.hd] as number[]).map(z => (
          <mesh key={`${x}${z}`} position={[x, top + 2.5, z]} castShadow>
            <cylinderGeometry args={[0.12, 0.12, 5, 6]} />
            <meshStandardMaterial color="#888" metalness={0.6} roughness={0.4} />
          </mesh>
        ))
      )}

      {/* Floating platform support pillars */}
      {([-6, 0, 6] as number[]).flatMap(x =>
        ([-6, 6] as number[]).map(z => (
          <mesh key={`pillar_${x}_${z}`} position={[x, p.cy - 4, z]} castShadow>
            <cylinderGeometry args={[0.3, 0.5, 8, 8]} />
            <meshStandardMaterial color="#1a2a1a" roughness={0.9} />
          </mesh>
        ))
      )}
    </>
  );
}

// ─── Main 3D scene ────────────────────────────────────────────────────────────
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
      <ambientLight intensity={1.0} />
      <directionalLight position={[10, 25, 10]} intensity={1.5} castShadow shadow-mapSize={[1024, 1024]} />
      <directionalLight position={[-8, 15, -8]} intensity={0.45} color="#aaddff" />

      <Arena />

      <CharMesh
        pos={state.faller.pos}
        charKey={fallerPlayer?.characterKey ?? null}
        role="faller"
        effects={{
          invincible: state.faller.invincible,
          speedBoosted: state.faller.speedBoosted,
          gravReversed: state.faller.gravReversed,
          fastFall: state.faller.fastFall,
          attacking: state.faller.attacking,
        }}
      />

      <CharMesh
        pos={state.blocker.pos}
        charKey={blockerPlayer?.characterKey ?? null}
        role="blocker"
        effects={{
          attacking: state.blocker.attacking,
          powerBuff: state.blocker.powerBuff,
          respawning: state.blocker.respawning,
        }}
      />

      <AttackRing pos={state.blocker.pos} active={state.blocker.attacking} color="#ff8800" />
      <AttackRing pos={state.faller.pos} active={state.faller.attacking} color="#ff2244" />

      <CameraRig stateRef={stateRef} />
    </>
  );
}

// ─── HUD Overlay ──────────────────────────────────────────────────────────────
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
        background: "rgba(0,0,0,0.65)", borderRadius: 12, padding: "8px 20px",
        backdropFilter: "blur(6px)", border: "1px solid rgba(255,255,255,0.12)",
      }}>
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

        <div style={{ textAlign: "center", minWidth: 72 }}>
          <div style={{ color: "#9ca3af", fontSize: 10 }}>Round {gameState.currentRound}/3</div>
          <div style={{ color: timerColor, fontSize: 22, fontWeight: 900, fontFamily: "monospace" }}>
            {timerSecs}s
          </div>
          <div style={{ width: 60, height: 3, background: "#374151", borderRadius: 2, marginTop: 2 }}>
            <div style={{ height: "100%", width: `${timerPct}%`, background: timerColor, borderRadius: 2, transition: "width 1s linear" }} />
          </div>
        </div>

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

      {/* Respawn notice */}
      {gameState.blocker.respawning && (
        <div style={{
          position: "absolute", top: 90, left: "50%", transform: "translateX(-50%)",
          background: "rgba(59,130,246,0.8)", color: "white",
          padding: "4px 14px", borderRadius: 8, fontSize: 12, fontWeight: "bold",
          backdropFilter: "blur(4px)",
        }}>
          💀 방어팀 재생성 중...
        </div>
      )}

      {/* Bottom action bar */}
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

        {/* Attack button (both roles) */}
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
              minWidth: 145, position: "relative",
            }}
          >
            {powerBuff && (
              <span style={{ position: "absolute", top: -6, right: -6, fontSize: 11, background: "#f97316", borderRadius: 6, padding: "1px 5px", color: "white" }}>3×</span>
            )}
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
            ? "WASD 이동 · E 공격 · Q/스페이스 스킬"
            : "WASD 이동 · 스페이스 점프 · E 공격 · Q 스킬"}
        </div>
      </div>

      {/* Status effects */}
      <div style={{ position: "absolute", top: 90, left: 16, display: "flex", flexDirection: "column", gap: 4 }}>
        {gameState.faller.invincible && (
          <div style={{ background: "rgba(251,191,36,0.85)", color: "#1c1917", fontSize: 11, fontWeight: "bold", padding: "3px 8px", borderRadius: 6 }}>⭐ 무적 중</div>
        )}
        {gameState.faller.speedBoosted && (
          <div style={{ background: "rgba(34,211,238,0.85)", color: "#083344", fontSize: 11, fontWeight: "bold", padding: "3px 8px", borderRadius: 6 }}>💨 이동속도 2배!</div>
        )}
        {gameState.faller.gravReversed && (
          <div style={{ background: "rgba(192,132,252,0.9)", color: "#1a0533", fontSize: 11, fontWeight: "bold", padding: "3px 8px", borderRadius: 6 }}>⬆ 중력 역전!</div>
        )}
        {gameState.faller.fastFall && (
          <div style={{ background: "rgba(234,88,12,0.9)", color: "#fff7ed", fontSize: 11, fontWeight: "bold", padding: "3px 8px", borderRadius: 6 }}>⚡ 계엄령 낙하!</div>
        )}
      </div>
    </div>
  );
}

// ─── Round / Match end overlay ────────────────────────────────────────────────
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
              border: "none", borderRadius: 12, padding: "12px 32px",
              fontSize: 16, fontWeight: "bold", cursor: myReady ? "default" : "pointer",
            }}>
            {myReady ? "⏳ 상대방 대기 중..." : "🔄 캐릭터 재선택"}
          </button>
        </>
      ) : (
        <>
          <div style={{ fontSize: 48, marginBottom: 8 }}>{gameState.roundWinner === "faller" ? "⬇" : "🥊"}</div>
          <div style={{ color: "white", fontSize: 24, fontWeight: 900, marginBottom: 4 }}>
            {gameState.roundWinner === "faller" ? "낙하 성공!" : "방어 성공!"}
          </div>
          <div style={{ color: "#9ca3af", fontSize: 13, marginBottom: 20 }}>
            {gameState.roundWinner === myRole ? "✅ 이번 라운드 승리!" : "❌ 이번 라운드 패배"}
          </div>
          <div style={{ fontSize: 18, fontWeight: 900, marginBottom: 24 }}>
            <span style={{ color: "#ef4444" }}>{gameState.scores.faller}</span>
            <span style={{ color: "#6b7280", margin: "0 8px" }}>–</span>
            <span style={{ color: "#3b82f6" }}>{gameState.scores.blocker}</span>
          </div>
          <button onClick={onRematch} disabled={myReady}
            style={{
              background: myReady ? "#374151" : "#2563eb", color: "white",
              border: "none", borderRadius: 12, padding: "12px 28px",
              fontSize: 15, fontWeight: "bold", cursor: myReady ? "default" : "pointer",
            }}>
            {myReady ? "⏳ 상대방 대기 중..." : "▶ 다음 라운드"}
          </button>
        </>
      )}
    </div>
  );
}

// ─── Root GamePage ────────────────────────────────────────────────────────────
export default function GamePage({ gameState }: Props) {
  const stateRef = useRef<GameState | null>(gameState);
  const socket = getSocket();

  useEffect(() => { stateRef.current = gameState; }, [gameState]);

  const me = gameState.players.find(p => p.socketId === gameState.mySocketId);
  const myRole = me?.role ?? null;

  useInputSender(myRole, gameState.phase);

  const handleSkill = () => { if (gameState.phase === "playing") socket.emit("use_skill"); };
  const handleAttack = () => {
    if (gameState.phase !== "playing") return;
    if (myRole === "blocker") socket.emit("basic_attack");
    else socket.emit("faller_attack");
  };
  const handleRematch = () => socket.emit("request_rematch");

  const showOverlay = gameState.phase === "round-end" || gameState.phase === "match-end";

  return (
    <div style={{ width: "100%", height: "100vh", position: "relative", background: "#0a0a14" }}>
      <Canvas
        shadows
        camera={{ fov: 55, near: 0.1, far: 200 }}
        style={{ width: "100%", height: "100%" }}
      >
        <GameScene stateRef={stateRef} myRole={myRole} />
      </Canvas>

      <GameHUD gameState={gameState} myRole={myRole} onSkill={handleSkill} onAttack={handleAttack} />
      {showOverlay && <GameOverlay gameState={gameState} myRole={myRole} onRematch={handleRematch} />}
    </div>
  );
}
