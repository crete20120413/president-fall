import { getSocket } from "@/lib/socket";
import type { GameState, CharacterKey } from "@/lib/types";
import { CHARACTERS, FALLER_CHARS, BLOCKER_CHARS } from "@/lib/types";

interface Props {
  gameState: GameState;
  errorMsg: string;
  onClearError: () => void;
}

export default function SelectPage({ gameState, errorMsg, onClearError }: Props) {
  const socket = getSocket();
  const me = gameState.players.find(p => p.socketId === gameState.mySocketId);
  const opponent = gameState.players.find(p => p.socketId !== gameState.mySocketId);

  const myRole = me?.role ?? null;
  const myChar = me?.characterKey ?? null;
  const myReady = me?.ready ?? false;

  const opRole = opponent?.role ?? null;
  const opChar = opponent?.characterKey ?? null;
  const opReady = opponent?.ready ?? false;

  const handleSelectChar = (role: "faller" | "blocker", key: CharacterKey) => {
    socket.emit("select_character", { role, characterKey: key });
  };

  const handleReady = () => {
    socket.emit("set_ready");
  };

  const canReady = !!myRole && !!myChar;
  const waitingForOpponent = gameState.players.length < 2;

  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col items-center py-10 px-4">
      <div className="mb-8 text-center">
        <h2 className="text-3xl font-black mb-1">캐릭터 선택</h2>
        <p className="text-muted-foreground text-sm">방 코드: <span className="font-mono font-bold text-primary">{gameState.code}</span></p>
        {waitingForOpponent && (
          <p className="mt-2 text-yellow-400 text-sm animate-pulse">상대방 대기 중...</p>
        )}
      </div>

      {errorMsg && (
        <div className="mb-4 w-full max-w-3xl bg-red-900/40 border border-red-700/60 rounded-xl px-5 py-3 text-red-300 text-sm flex items-center justify-between">
          <span>{errorMsg}</span>
          <button onClick={onClearError} className="ml-3 opacity-60 hover:opacity-100">✕</button>
        </div>
      )}

      <div className="w-full max-w-3xl grid grid-cols-2 gap-6">
        {/* Faller side */}
        <div className="bg-card/60 border border-red-900/50 rounded-2xl p-5">
          <div className="flex items-center gap-2 mb-4">
            <span className="text-2xl">⬇</span>
            <h3 className="text-xl font-black text-red-400">낙하팀</h3>
            {opRole === "faller" && opChar && (
              <span className="ml-auto text-xs bg-red-900/40 text-red-300 px-2 py-1 rounded-full">
                상대: {CHARACTERS[opChar as CharacterKey].name}
                {opReady ? " ✓" : ""}
              </span>
            )}
          </div>
          <div className="space-y-2">
            {FALLER_CHARS.map(key => {
              const c = CHARACTERS[key];
              const isMine = myRole === "faller" && myChar === key;
              const isOpponent = opRole === "faller" && opChar === key;
              const isDisabled = (opRole === "faller") || myReady;

              return (
                <button
                  key={key}
                  onClick={() => !isDisabled && handleSelectChar("faller", key)}
                  disabled={isDisabled}
                  className={`w-full text-left rounded-xl px-4 py-3 border transition-all ${
                    isMine
                      ? "border-red-500 bg-red-900/30 shadow-lg shadow-red-900/20"
                      : isOpponent
                        ? "border-red-800/50 bg-red-950/20 opacity-50"
                        : "border-border hover:border-red-700/60 hover:bg-red-950/10"
                  } ${isDisabled && !isMine ? "cursor-not-allowed opacity-50" : "cursor-pointer"}`}
                >
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-lg flex items-center justify-center text-white font-black text-sm" style={{ backgroundColor: c.color }}>
                      {c.name[0]}
                    </div>
                    <div>
                      <div className="font-bold text-sm">{c.name}</div>
                      <div className="text-xs text-muted-foreground">
                        <span className="text-yellow-400">{c.skillName}</span>: {c.skillDesc}
                      </div>
                    </div>
                    {isMine && <span className="ml-auto text-red-400">✓</span>}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Blocker side */}
        <div className="bg-card/60 border border-blue-900/50 rounded-2xl p-5">
          <div className="flex items-center gap-2 mb-4">
            <span className="text-2xl">🛡</span>
            <h3 className="text-xl font-black text-blue-400">방어팀</h3>
            {opRole === "blocker" && opChar && (
              <span className="ml-auto text-xs bg-blue-900/40 text-blue-300 px-2 py-1 rounded-full">
                상대: {CHARACTERS[opChar as CharacterKey].name}
                {opReady ? " ✓" : ""}
              </span>
            )}
          </div>
          <div className="space-y-2">
            {BLOCKER_CHARS.map(key => {
              const c = CHARACTERS[key];
              const isMine = myRole === "blocker" && myChar === key;
              const isOpponent = opRole === "blocker" && opChar === key;
              const isDisabled = (opRole === "blocker") || myReady;

              return (
                <button
                  key={key}
                  onClick={() => !isDisabled && handleSelectChar("blocker", key)}
                  disabled={isDisabled}
                  className={`w-full text-left rounded-xl px-4 py-3 border transition-all ${
                    isMine
                      ? "border-blue-500 bg-blue-900/30 shadow-lg shadow-blue-900/20"
                      : isOpponent
                        ? "border-blue-800/50 bg-blue-950/20 opacity-50"
                        : "border-border hover:border-blue-700/60 hover:bg-blue-950/10"
                  } ${isDisabled && !isMine ? "cursor-not-allowed opacity-50" : "cursor-pointer"}`}
                >
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-lg flex items-center justify-center text-white font-black text-sm" style={{ backgroundColor: c.color }}>
                      {c.name[0]}
                    </div>
                    <div>
                      <div className="font-bold text-sm">{c.name}</div>
                      <div className="text-xs text-muted-foreground">
                        <span className="text-yellow-400">{c.skillName}</span>: {c.skillDesc}
                      </div>
                    </div>
                    {isMine && <span className="ml-auto text-blue-400">✓</span>}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Ready section */}
      <div className="mt-8 w-full max-w-3xl">
        {/* Player status */}
        <div className="flex justify-center gap-8 mb-5 text-sm">
          <div className="flex items-center gap-2">
            <div className={`w-3 h-3 rounded-full ${myReady ? "bg-green-400" : canReady ? "bg-yellow-400" : "bg-gray-600"}`} />
            <span className="text-muted-foreground">나: </span>
            <span className="font-semibold">
              {myChar ? CHARACTERS[myChar as CharacterKey].name : "미선택"}
              {myRole ? ` (${myRole === "faller" ? "낙하" : "방어"})` : ""}
              {myReady ? " — 준비완료 ✓" : ""}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <div className={`w-3 h-3 rounded-full ${opReady ? "bg-green-400" : opChar ? "bg-yellow-400" : "bg-gray-600"}`} />
            <span className="text-muted-foreground">상대: </span>
            <span className="font-semibold">
              {opChar ? CHARACTERS[opChar as CharacterKey].name : waitingForOpponent ? "대기 중..." : "미선택"}
              {opRole ? ` (${opRole === "faller" ? "낙하" : "방어"})` : ""}
              {opReady ? " — 준비완료 ✓" : ""}
            </span>
          </div>
        </div>

        <button
          onClick={handleReady}
          disabled={!canReady || myReady || waitingForOpponent}
          className="w-full py-4 rounded-2xl bg-primary text-primary-foreground font-black text-xl hover:opacity-90 transition-opacity disabled:opacity-40 disabled:cursor-not-allowed"
        >
          {myReady
            ? "준비완료! 상대방 대기 중..."
            : waitingForOpponent
              ? "상대방 대기 중..."
              : canReady
                ? "준비 완료"
                : "캐릭터를 선택하세요"}
        </button>

        <p className="text-center text-xs text-muted-foreground mt-3">
          양쪽 모두 서로 다른 역할과 캐릭터를 선택하고 준비 완료해야 게임이 시작됩니다
        </p>
      </div>
    </div>
  );
}
