# 빈사마의 수학퍼즐

다양한 수학·논리 퍼즐 게임들을 모아둔 웹 아케이드입니다.

## 사이트 구조

- `index.html`, `portal.css`, `games-registry.js` — **빈사마의 수학퍼즐** 메인 포털 페이지
- `games/equation-traffic-light/` — **수식 신호등** (9자리 수식 실시간 1:1 대전 & AI 봇 연습)
- `tests/math-engine.test.mjs` — 수식 파서 및 2-Pass 채점 단위 테스트

### 새 퍼즐 게임 추가 방법

1. `games/<새게임폴더>/index.html` 형태로 새 게임 페이지를 만듭니다.
2. `games-registry.js`의 `PUZZLE_GAMES` 배열에 새 게임 카드 정보를 추가하면 메인 페이지에 자동으로 나타납니다.

---

## 수식 신호등 주요 기능

- **정답 수식 강제 검증**: `0~9`, `+ - × ÷ ^ =`를 사용한 9자리 유효 등식만 정답으로 등록 가능 (`eval` 미사용, 정확한 분수 연산 및 `^` 거듭제곱 우선순위 지원)
- **자유 추리 입력**: 추리 시에는 등식이 성립하지 않아도 9칸만 채우면 자유롭게 제출 가능
- **2-Pass 신호등 채점 & 키패드 힌트**: 중복 숫자까지 정확히 초록/노랑/빨강으로 판정
- **실시간 온라인 대전**:
  - **기본 모드 (PeerJS WebRTC P2P)**: 별도 서버·DB 없이 GitHub Pages만으로 방 코드(`4자리`) 및 초대 링크(`?room=XXXX`) 대전 가능
  - **선택 업그레이드 (Firebase Realtime Database)**: `games/equation-traffic-light/js/config.js`의 `FIREBASE_CONFIG`를 채우면 자동으로 Firebase 모드로 전환
- **AI 봇 연습 모드**: 혼자서도 즉시 규칙과 UI를 테스트 가능

## 로컬 실행 및 테스트

```bash
# 로컬 웹 서버 실행
npx serve .
# 또는
python -m http.server 8080

# 단위 테스트 실행
node --test tests/math-engine.test.mjs
```
