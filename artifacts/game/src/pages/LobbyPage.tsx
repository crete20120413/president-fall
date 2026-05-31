import { useState } from "react";
import { getSocket } from "@/lib/socket";
import type { GameState } from "@/lib/types";

interface Props {
  gameState: GameState | null;
  errorMsg: string;
  onClearError: () => void;
  opponentLeft: boolean;
  onClearOpponentLeft: () => void;
}

export default function LobbyPage({ gameState, errorMsg, onClearError, opponentLeft, onClearOpponentLeft }: Props) {
  const [joinCode, setJoinCode] = useState("");

  const handleCreate = () => {
    onClearError();
    getSocket().emit("create_room");
  };

  const handleJoin = (e: React.FormEvent) => {
    e.preventDefault();
    if (!joinCode.trim()) return;
    onClearError();
    getSocket().emit("join_room", joinCode.trim().toUpperCase());
  };

  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col items-center justify-center px-4">
      {/* Title */}
      <div className="mb-12 text-center">
        <h1 className="text-6xl font-black tracking-tight mb-3 bg-gradient-to-r from-red-400 via-purple-400 to-blue-400 bg-clip-text text-transparent">
          낙하 대전
        </h1>
        <p className="text-muted-foreground text-lg">2인 온라인 멀티플레이어 전략 게임</p>
      </div>

      {/* Notifications */}
      {opponentLeft && (
        <div className="mb-6 w-full max-w-sm bg-yellow-900/40 border border-yellow-700/60 rounded-xl px-5 py-3 text-yellow-300 text-sm flex items-center justify-between">
          <span>상대방이 연결을 끊었습니다.</span>
          <button onClick={onClearOpponentLeft} className="ml-3 opacity-60 hover:opacity-100">✕</button>
        </div>
      )}
      {errorMsg && (
        <div className="mb-6 w-full max-w-sm bg-red-900/40 border border-red-700/60 rounded-xl px-5 py-3 text-red-300 text-sm flex items-center justify-between">
          <span>{errorMsg}</span>
          <button onClick={onClearError} className="ml-3 opacity-60 hover:opacity-100">✕</button>
        </div>
      )}

      {/* Waiting for opponent - show room code */}
      {gameState?.phase === "waiting" && gameState.code && (
        <div className="mb-8 w-full max-w-sm bg-card border border-border rounded-2xl p-6 text-center">
          <p className="text-muted-foreground text-sm mb-2">방 코드를 친구에게 공유하세요</p>
          <div className="text-4xl font-black tracking-widest text-primary mb-4">{gameState.code}</div>
          <div className="flex items-center justify-center gap-2">
            <div className="w-3 h-3 rounded-full bg-yellow-400 animate-pulse" />
            <span className="text-muted-foreground text-sm">상대방 대기 중...</span>
          </div>
        </div>
      )}

      {/* Main card */}
      {(!gameState || !gameState.code) && (
        <div className="w-full max-w-sm space-y-4">
          {/* Create room */}
          <button
            onClick={handleCreate}
            className="w-full py-4 rounded-2xl bg-primary text-primary-foreground font-bold text-lg hover:opacity-90 transition-opacity shadow-lg"
          >
            방 만들기
          </button>

          <div className="flex items-center gap-3 text-muted-foreground text-sm">
            <div className="flex-1 h-px bg-border" />
            <span>또는</span>
            <div className="flex-1 h-px bg-border" />
          </div>

          {/* Join room */}
          <form onSubmit={handleJoin} className="space-y-3">
            <input
              type="text"
              value={joinCode}
              onChange={e => setJoinCode(e.target.value.toUpperCase())}
              placeholder="방 코드 입력 (예: AB12C)"
              maxLength={5}
              className="w-full px-4 py-3 rounded-xl bg-card border border-border text-foreground placeholder:text-muted-foreground text-center text-xl font-mono tracking-widest focus:outline-none focus:border-primary transition-colors"
            />
            <button
              type="submit"
              disabled={!joinCode.trim()}
              className="w-full py-4 rounded-2xl bg-secondary text-secondary-foreground font-bold text-lg hover:opacity-90 transition-opacity disabled:opacity-40"
            >
              방 참가하기
            </button>
          </form>
        </div>
      )}

      {/* Game rules */}
      <div className="mt-16 w-full max-w-2xl grid grid-cols-2 gap-4 text-sm">
        <div className="bg-card/50 border border-red-900/40 rounded-xl p-4">
          <div className="text-red-400 font-bold mb-2">⬇ 낙하팀</div>
          <p className="text-muted-foreground leading-relaxed">플랫폼 가장자리 밖으로 떨어지면 승리! 방어팀을 E키로 밀어내며 탈출하세요. 방어팀 공격을 피해 플랫폼 끝까지 달려가세요!</p>
          <div className="mt-3 space-y-1 text-xs text-muted-foreground/70">
            <div>노무현 — 봉하마을: 이동 방향으로 즉시 돌진</div>
            <div>이재명 — 진격: 2초간 넉백 무효</div>
            <div>문재인 — 평화: 2.5초간 이동속도 2배</div>
            <div>윤석열 — 계엄령: 1.5초간 낙하 속도 3배</div>
          </div>
        </div>
        <div className="bg-card/50 border border-blue-900/40 rounded-xl p-4">
          <div className="text-blue-400 font-bold mb-2">🥊 방어팀</div>
          <p className="text-muted-foreground leading-relaxed">60초 버티면 승리. 플랫폼 위에서 WASD+점프로 이동하며 낙하자를 때려 위로 올리세요. 플랫폼 끝으로 밀리면 추락!</p>
          <div className="mt-3 space-y-1 text-xs text-muted-foreground/70">
            <div>김대중 — 햇볕정책: 충격파 범위 넉업</div>
            <div>한동훈 — 수사개시: 순간이동 후 강타</div>
            <div>전두환 — 쿠데타: 2.5초간 중력 역전</div>
            <div>박정희 — 철권통치: 다음 공격 3배 위력</div>
          </div>
        </div>
      </div>
    </div>
  );
}
