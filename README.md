# 수식 신호등 (Equation Traffic Light)

9자리 올바른 수식을 숨기고, **초록·노랑·빨강** 신호등 단서를 통해 상대방의 수식을 먼저 맞히는 실시간 온라인 1:1 대전 웹 게임입니다.

## 주요 기능

- **정답 수식 강제 검증**: `0~9`, `+ - × ÷ ^ =`를 사용한 9자리 유효 등식만 정답으로 등록 가능 (`eval` 미사용, 정확한 분수 연산 및 `^` 거듭제곱 우선순위 지원)
- **자유 추리 입력**: 추리 시에는 등식이 성립하지 않아도 9칸만 채우면 자유롭게 제출 가능 (1라운드 기호 탐색 전략 지원)
- **2-Pass 신호등 채점 & 키패드 힌트**: 중복 숫자까지 정확히 초록/노랑/빨강으로 판정하며, 가상 키패드에도 최고 등급 힌트 색상 반영
- **실시간 온라인 대전**:
  - **기본 모드 (PeerJS WebRTC P2P)**: 별도 서버·DB·회원가입 없이 GitHub Pages만으로 즉시 방 코드(`4자리`) 및 초대 링크(`?room=XXXX`) 대전 가능
  - **상호 로컬 채점 보안**: 게임이 끝나기 전까지 상대방 브라우저로 내 정답 수식을 전송하지 않음
  - **선택 업그레이드 (Firebase Realtime Database)**: `js/config.js`의 `FIREBASE_CONFIG`를 채우면 자동으로 Firebase 실시간 서버 모드로 전환되어 모바일/방화벽 환경에서도 안정적으로 작동
- **AI 봇 연습 모드**: 혼자서도 즉시 규칙과 UI를 테스트할 수 있는 로컬 AI 봇 대전 포함

## GitHub Pages로 배포하는 방법

1. GitHub에서 새 저장소(예: `equation-traffic-light`)를 **Public**으로 생성합니다.
2. 이 프로젝트 폴더에서 원격 저장소를 연결하고 푸시합니다:
   ```bash
   git remote add origin https://github.com/<본인아이디>/equation-traffic-light.git
   git branch -M main
   git push -u origin main
   ```
3. GitHub 저장소 페이지에서 **Settings → Pages**로 이동합니다.
4. **Build and deployment → Source**를 `Deploy from a branch`로 두고, Branch를 `main` / `(root)`로 선택한 뒤 **Save**를 누릅니다.
5. 1~2분 뒤 생성되는 `https://<본인아이디>.github.io/equation-traffic-light/` 주소로 접속해 친구에게 방 코드 또는 **초대 링크**를 공유하세요!

## (선택) Firebase Realtime Database 연동 방법

모바일 데이터나 사내망 등 P2P(WebRTC) 연결이 막히는 환경에서도 100% 안정적으로 대전하려면 Firebase 무료 플랜을 연결할 수 있습니다.

1. [Firebase Console](https://console.firebase.google.com/)에서 프로젝트 생성 → **Realtime Database** 만들기 (테스트 모드 시작)
2. 프로젝트 설정 → 웹 앱(`</>`) 추가 후 발급되는 `firebaseConfig` 값을 `js/config.js`의 `FIREBASE_CONFIG`에 붙여넣고 커밋·푸시하면 자동 적용됩니다.

## 로컬 실행 및 테스트

정적 ES Module 구조이므로 로컬에서 실행할 때는 간단한 HTTP 서버로 띄워야 합니다:

```bash
# 로컬 웹 서버 실행 (예: Python 또는 Node)
npx serve .
# 또는
python -m http.server 8080
```

단위 테스트 실행:

```bash
node --test tests/math-engine.test.mjs
```
