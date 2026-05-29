# 낙하 대전

2인 온라인 멀티플레이어 전략 게임 — 낙하팀(떨어지는 쪽)과 방어팀(막는 쪽)이 실시간으로 대결합니다.

## Run & Operate

- `pnpm --filter @workspace/api-server run dev` — API + Socket.io 게임 서버 실행 (port 8080)
- `pnpm --filter @workspace/game run dev` — 프론트엔드 게임 실행 (port 24631)
- `pnpm run typecheck` — 전체 타입 체크

## Stack

- pnpm workspaces, Node.js 24, TypeScript 5.9
- API: Express 5 + Socket.io (WebSocket)
- Frontend: React + Vite + Canvas API
- Styling: Tailwind CSS v4

## Where things live

- `artifacts/api-server/src/game/gameServer.ts` — Socket.io 게임 로직 (방 관리, 물리 시뮬레이션, 스킬 처리)
- `artifacts/game/src/lib/types.ts` — 캐릭터 정의 및 공유 타입
- `artifacts/game/src/pages/GamePage.tsx` — Canvas 게임 렌더링 및 입력 처리
- `artifacts/game/src/pages/SelectPage.tsx` — 캐릭터 선택 UI
- `artifacts/game/src/pages/LobbyPage.tsx` — 방 생성/입장

## Architecture decisions

- Socket.io path는 `/ws` (artifact.toml에 paths 추가 필요)
- 서버 권위(authoritative) 게임 루프 — 30fps로 서버에서 물리 계산 후 브로드캐스트
- 플랫폼 충돌은 낙하 중(vy > 0)이고 위에서 아래로 통과할 때만 감지 (원웨이 플랫폼)
- 매치는 3판 2선승제, 매치 종료 후 캐릭터/진영을 재선택하여 재대결 가능

## Product

- 방 생성/참가 (5자리 코드)
- 낙하팀 4캐릭터: 노무현(봉하마을), 이재명(진격), 문재인(평화), 윤석열(계엄령)
- 방어팀 4캐릭터: 김대중(햇볕정책), 한동훈(수사개시), 전두환(쿠데타), 박정희(철권통치)
- Canvas 기반 실시간 게임 (낙하팀: 방향키 조작, 방어팀: 클릭으로 플랫폼 설치)
- 3판 2선승제, 재대결 기능

## Gotchas

- API 서버 artifact.toml에 `/ws` 경로가 paths 배열에 있어야 WebSocket 프록시 작동
- Socket.io 서버는 `createServer(app)` HTTP 서버에 attach (app.listen 아님)
- 게임 루프는 round-end/match-end 시 반드시 clearInterval 호출
