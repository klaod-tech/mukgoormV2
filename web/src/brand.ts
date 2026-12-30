/** 앱 이름과 소개 문구. 주제가 정해지면 여기만 고친다 (index.html의 title은 따로). */
export const BRAND = {
  name: 'mukgoorm',
  sub: 'AI 비서',
  headline: ['말로 부탁하고,', '한곳에서 편하게.'],
  lead: '대화로 필요한 기능을 꺼내 쓰는 AI 비서를 만들고 있어요.',
  /**
   * 로그인 화면의 대표 이미지. 파일은 web/public/images/에 둔다 (움직이는 WebP·GIF도 된다).
   * still은 기기에서 '동작 줄이기'를 켠 사람에게 보일 멈춘 그림. null이면 칸을 비워 둔다.
   * 예: { src: '/images/hero.webp', still: '/images/hero-still.webp' }. 직접 만들었거나 사용이 허락된 그림만 넣는다.
   */
  heroImage: null as { src: string; still: string } | null,
} as const
