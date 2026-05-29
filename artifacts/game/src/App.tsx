import { useEffect, useState } from "react";
import { getSocket } from "@/lib/socket";
import type { GameState } from "@/lib/types";
import LobbyPage from "@/pages/LobbyPage";
import SelectPage from "@/pages/SelectPage";
import GamePage from "@/pages/GamePage";

export default function App() {
  const [gameState, setGameState] = useState<GameState | null>(null);
  const [errorMsg, setErrorMsg] = useState("");
  const [opponentLeft, setOpponentLeft] = useState(false);

  useEffect(() => {
    const socket = getSocket();

    const onState = (s: GameState) => {
      setGameState(s);
      setOpponentLeft(false);
    };
    const onError = (msg: string) => setErrorMsg(msg);
    const onDisconnect = () => {
      setOpponentLeft(true);
      setGameState(prev => prev ? { ...prev, phase: "waiting" } : null);
    };

    socket.on("room_state", onState);
    socket.on("game_tick", onState);
    socket.on("error_msg", onError);
    socket.on("opponent_disconnected", onDisconnect);

    return () => {
      socket.off("room_state", onState);
      socket.off("game_tick", onState);
      socket.off("error_msg", onError);
      socket.off("opponent_disconnected", onDisconnect);
    };
  }, []);

  const clearError = () => setErrorMsg("");
  const clearOpponentLeft = () => setOpponentLeft(false);

  const phase = gameState?.phase ?? "waiting";

  if (phase === "waiting" || !gameState) {
    return (
      <LobbyPage
        gameState={gameState}
        errorMsg={errorMsg}
        onClearError={clearError}
        opponentLeft={opponentLeft}
        onClearOpponentLeft={clearOpponentLeft}
      />
    );
  }

  if (phase === "select") {
    return (
      <SelectPage
        gameState={gameState}
        errorMsg={errorMsg}
        onClearError={clearError}
      />
    );
  }

  return <GamePage gameState={gameState} />;
}
