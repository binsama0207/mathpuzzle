/**
 * 빈사마의 수학퍼즐 - 게임 목록 레지스트리
 * 새로운 퍼즐 게임을 ./games/<폴더명>/ 아래에 추가한 뒤 이 배열에 항목을 추가하면
 * 메인 페이지에 자동으로 카드가 표시됩니다.
 */
export const PUZZLE_GAMES = [
  {
    id: 'equation-traffic-light',
    title: '수식 신호등',
    description:
      '9칸의 올바른 수식을 숨기고, 초록·노랑·빨강 신호등 단서로 상대방의 수식을 먼저 맞히는 실시간 1:1 대전 게임입니다.',
    href: './games/equation-traffic-light/',
    badge: '실시간 1:1 · AI 연습',
    tags: ['9자리 수식', '방 코드 대전'],
    comingSoon: false,
    previewTiles: [
      { char: '1', color: 'green' },
      { char: '0', color: 'green' },
      { char: '^', color: 'yellow' },
      { char: '2', color: 'green' },
      { char: '-', color: 'red' },
      { char: '3', color: 'green' },
      { char: '=', color: 'green' },
      { char: '9', color: 'yellow' },
      { char: '7', color: 'green' },
    ],
  },
  {
    id: 'coming-soon-1',
    title: '다음 수학 퍼즐 (준비 중)',
    description:
      '곧 새로운 수학·논리 퍼즐 게임이 이곳에 추가될 예정입니다.',
    href: '#',
    badge: 'Coming Soon',
    tags: ['신규 퍼즐'],
    comingSoon: true,
  },
];
