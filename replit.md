# 낙하 대전

2인 온라인 멀티플레이어 3D 전략 게임 — 낙하팀(지면에 도달)과 방어팀(때려서 위로 올리기)이 실시간 3D 오픈 월드 아레나에서 대결합니다.

## Run & Operate

- `pnpm --filter @workspace/api-server run dev` — API + Socket.io 게임 서버 실행 (port 8080)
- `pnpm --filter @workspace/game run dev` — 프론트엔드 게임 실행 (port 24631)
- `pnpm run typecheck` — 전체 타입 체크

## Stack

- pnpm workspaces, Node.js 24, TypeScript 5.9
- API: Express 5 + Socket.io (WebSocket)
- Frontend: React + Vite + React Three Fiber (3D) + @react-three/drei
- Styling: Tailwind CSS v4

## Where things live

- `artifacts/api-server/src/game/gameServer.ts` — Socket.io 게임 로직 (3D 물리, 전투, 스킬)
- `artifacts/game/src/lib/types.ts` — 공유 타입 및 TERRAIN_BOXES 상수
- `artifacts/game/src/pages/GamePage.tsx` — R3F 3D 게임 렌더링 및 입력 처리
- `artifacts/game/src/pages/SelectPage.tsx` — 캐릭터 선택 UI
- `artifacts/game/src/pages/LobbyPage.tsx` — 방 생성/입장

## Architecture decisions

- Socket.io path는 `/ws` (artifact.toml에 paths 추가 필요)
- 서버 권위(authoritative) 게임 루프 — 30fps로 서버에서 물리 계산 후 브로드캐스트
- TERRAIN_BOXES는 types.ts(프론트)와 gameServer.ts(서버) 양쪽에 동일하게 정의 (공유 lib 없이 복제)
- 방어팀은 플랫폼 설치가 아닌 직접 이동 + 공격으로 낙하자를 위로 올림
- 매치는 3판 2선승제, 매치 종료 후 캐릭터/진영을 재선택하여 재대결 가능
- `blocker_jump`와 `basic_attack`은 별도 one-shot 이벤트 (continuous input이 아님)
- 시각적 위치는 프론트에서 lerp 처리 (30fps 서버 → 60fps 렌더링 부드럽게)

## 3D World

- 아레나: 40×40 유닛 XZ, Y축이 위아래
- 낙하자 시작: Y=15, 승리: Y≤0.4 (지면 도달)
- 지형 3단계 (지그재그 갭 경로): L3(Y=10, 갭 우측), L2(Y=6, 갭 뒤쪽), L1(Y=2.5, 갭 좌측)
- 방어팀 시작: Y=0 (지면), 점프로 각 레벨 이동 가능

## Product

- 방 생성/참가 (5자리 코드)
- 낙하팀 4캐릭터: 노무현(봉하마을), 이재명(진격), 문재인(평화), 윤석열(계엄령)
- 방어팀 4캐릭터: 김대중(햇볕정책), 한동훈(수사개시), 전두환(쿠데타), 박정희(철권통치)
- 조작: 낙하팀 WASD 이동, 방어팀 WASD+스페이스점프+E공격+Q스킬
- 3판 2선승제, 재대결 기능

## Gotchas

- API 서버 artifact.toml에 `/ws` 경로가 paths 배열에 있어야 WebSocket 프록시 작동
- Socket.io 서버는 `createServer(app)` HTTP 서버에 attach (app.listen 아님)
- 게임 루프는 round-end/match-end 시 반드시 clearInterval 호출
- @react-three/fiber Canvas 내에서만 useThree/useFrame 사용 가능
- Html component from drei로 한국어 캐릭터 이름 렌더링
