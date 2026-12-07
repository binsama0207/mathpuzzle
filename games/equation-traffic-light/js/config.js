/**
 * 수식 신호등 (Equation Traffic Light) 설정 파일
 *
 * 기본적으로 별도 서버 설정 없이도 PeerJS(WebRTC P2P)로 즉시 온라인 대전이 가능합니다.
 * 모바일 데이터/방화벽 환경에서도 100% 안정적인 중계 서버를 쓰고 싶다면,
 * Firebase 프로젝트(Realtime Database)를 만든 뒤 아래 FIREBASE_CONFIG를 채워주세요.
 */
export const APP_CONFIG = {
  EQUATION_LENGTH: 9,
  PEER_NAMESPACE: 'susik-traffic-light-v1',
  // Firebase Realtime Database를 사용하려면 아래 값을 채우세요. (비워두면 PeerJS P2P 모드 사용)
  FIREBASE_CONFIG: {
    apiKey: '',
    authDomain: '',
    databaseURL: '',
    projectId: '',
    storageBucket: '',
    messagingSenderId: '',
    appId: '',
  },
};

export function hasFirebaseConfig() {
  const cfg = APP_CONFIG.FIREBASE_CONFIG;
  return Boolean(cfg && cfg.apiKey && cfg.databaseURL && cfg.projectId);
}
