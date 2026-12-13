/* 한일 길잡이 — 팬들이 직접 쓴 글·영상을 모아 보여 준다.
 *
 * Lilac 은 정보 공유 커뮤니티다. 예매·가입·결제를 대신하지 않고, 여기서는 "어디에 방법이 적혀 있는지"만 알려 준다.
 *  · SOURCES: 검색으로 찾아 주소가 열리는 것을 확인한 글·영상(확인일 CHECKED). 제목·작성자·날짜는 원문 그대로(제목의 그림 문자만 뺐다).
 *    내용의 정확성은 Lilac 이 보증하지 않는다. 판매자가 쓴 홍보성 글, 대리 구매·우회 가입을 권하는 글은 넣지 않았다.
 *  · searchLinks(): 어떤 아티스트·팬클럽 이름이 와도 네이버 블로그·카페·유튜브·X·note 검색 주소를 만들어 준다.
 *    새 아티스트가 로스터에 들어와도 따로 손댈 것이 없다. */

export type Dir = 'kr2jp' | 'jp2kr';
export type SourceKind = 'youtube' | 'blog' | 'note' | 'site' | 'official';
export type TopicId = 'fc' | 'account' | 'ticket' | 'entry' | 'verify';

export interface HowtoSource {
  dir: Dir; topic: TopicId; kind: SourceKind; lang: 'ko' | 'ja' | 'en';
  title: string; by: string; url: string; date?: string;
  /* 특정 아티스트 이야기일 때: Lilac 아티스트 id */
  artists?: string[];
}

export const CHECKED = '2026-12-13';

const yt = (id: string) => `https://www.youtube.com/watch?v=${id}`;

export const SOURCES: HowtoSource[] = [
  /* ── 한국 → 일본: 일본 공식 팬클럽 가입 ── */
  { dir: 'kr2jp', topic: 'fc', kind: 'official', lang: 'ko', title: 'Ringo Jam 도움말: 가입 방법을 알려주세요 (한국어 화면)', by: 'Mrs. GREEN APPLE OFFICIAL SITE', url: 'https://mrsgreenapple.com/faq/detail/12?lang=ko', artists: ['mrs-green-apple'] },
  { dir: 'kr2jp', topic: 'fc', kind: 'note', lang: 'ja', title: 'Mrs. GREEN APPLEファンクラブ『Ringo Jam』徹底解説！！！', by: 'のーりん (note)', url: 'https://note.com/noorinn21/n/nff4b896c1650', date: '2024-07-29', artists: ['mrs-green-apple'] },
  { dir: 'kr2jp', topic: 'fc', kind: 'blog', lang: 'ja', title: 'ミセスグリーンアップル ファンクラブの入会方法｜料金・特典を解説', by: 'idea-noto', url: 'https://idea-noto.com/mrs-green-apple-fanclub', date: '2026-01-24', artists: ['mrs-green-apple'] },
  { dir: 'kr2jp', topic: 'fc', kind: 'official', lang: 'ko', title: '【Stand By You】 해외 회원의 입회 접수 개시 알림', by: 'OFFICIAL HIGE DANDISM 팬클럽', url: 'https://fc.higedan.com/news/detail/100894?lang=ko', date: '2024-04-30', artists: ['official髭男dism'] },
  { dir: 'kr2jp', topic: 'fc', kind: 'note', lang: 'en', title: 'Joining a Japanese Fan Club, Finally Explained: The Membership Walls, the Mail Problem, and the Overseas Options', by: 'forcelia (note)', url: 'https://note.com/forcelia/n/n1ed96a3d3edc', date: '2026-12-04' },
  { dir: 'kr2jp', topic: 'fc', kind: 'youtube', lang: 'ko', title: 'NiziU(니쥬) 일본팬클럽 가입특전 언박싱 | WithU 팬클럽 가입방법도 알려드려요', by: '【카이몬스터】 일구박의 일본 이야기', url: yt('m3GaKsbT7cs'), date: '2021-01-25' },

  /* ── 한국 → 일본: 예매처 계정·전화번호 인증 ── */
  { dir: 'kr2jp', topic: 'account', kind: 'blog', lang: 'ko', title: '일본 가수 직관 가보기! 티켓피아(チケットぴあ) 가입하는 방법', by: '네이버 블로그 sunwan2922', url: 'https://m.blog.naver.com/sunwan2922/224415361997', date: '2026-09-17' },
  { dir: 'kr2jp', topic: 'account', kind: 'blog', lang: 'ko', title: '티켓피아 가입방법(일본 콘서트, 연극 등)', by: '네이버 블로그 m2ndong', url: 'https://m.blog.naver.com/m2ndong/223358949787', date: '2024-02-20' },
  { dir: 'kr2jp', topic: 'account', kind: 'blog', lang: 'ko', title: '(1)티켓피아 가입하기', by: '네이버 블로그 jchocolat', url: 'https://m.blog.naver.com/jchocolat/223089489836', date: '2023-04-30' },
  { dir: 'kr2jp', topic: 'account', kind: 'blog', lang: 'ko', title: '[11월 도쿄 준비] 일본전화번호 라쿠텐유심 구매 - 티켓피아,로손티켓 인증 정리(전자티켓,종이티켓)', by: '네이버 블로그 dmsgml1414', url: 'https://m.blog.naver.com/dmsgml1414/223635860668', date: '2024-10-27' },
  { dir: 'kr2jp', topic: 'account', kind: 'site', lang: 'ko', title: '일본 전화번호 유심 - 일본 전화번호 만들고 가입해야 할 어플', by: '일본 여행과 소망', url: 'https://www.jtwish.com/2026/02/japan-smartphone-app.html', date: '2026-02-22' },
  { dir: 'kr2jp', topic: 'account', kind: 'youtube', lang: 'ko', title: '앙스타 드림라이브 VIP 당선됐습니다!!! 로손 티켓 알아보기 일본 콘서트 응모 • 로치케 • 유심', by: '탄タン 오타쿠 라이프', url: yt('J8FbAHUpgjQ'), date: '2024-11-01' },

  /* ── 한국 → 일본: 예매 방식·해외 판매 ── */
  { dir: 'kr2jp', topic: 'ticket', kind: 'site', lang: 'ko', title: '일본 콘서트 예매 사이트 비교', by: '우사기 팔레트', url: 'https://usagipalette.com/guide/japan-concert-tickets', date: '2026-11-04' },
  { dir: 'kr2jp', topic: 'ticket', kind: 'site', lang: 'ko', title: '티켓피아와 로손티켓 해외 예매', by: '우사기 팔레트', url: 'https://usagipalette.com/guide/pia-lawson', date: '2026-11-04' },
  { dir: 'kr2jp', topic: 'ticket', kind: 'site', lang: 'ko', title: '외국인의 일본 공연 티켓 구매 가이드: 예매 자격부터 수령까지', by: 'TIXVOY', url: 'https://tixvoy.com/ko/news/japan-concert-tickets-foreigners-guide', date: '2026-03-06' },
  { dir: 'kr2jp', topic: 'ticket', kind: 'site', lang: 'ko', title: '초보자를 위한 일본에서 콘서트 또는 라이브 음악 공연 티켓을 구입하는 방법에 대한 완전한 가이드', by: 'FUN! JAPAN', url: 'https://www.fun-japan.jp/ko/articles/13377', date: '2025-06-22' },
  { dir: 'kr2jp', topic: 'ticket', kind: 'blog', lang: 'ko', title: '일본 밴드 공연 예매부터 (라이브클럽) 관람까지 HOW TO (25.02 수정)', by: 'postype telefaster', url: 'https://www.postype.com/@telefaster/post/16578745', date: '2024-04-08' },
  { dir: 'kr2jp', topic: 'ticket', kind: 'blog', lang: 'ko', title: '일본 여행 공연 티켓 예매 방법: 조성진·임윤찬 일본 공연 예매처별 가이드', by: '티스토리 sabuzaksue', url: 'https://sabuzaksue.tistory.com/13', date: '2026-05-08' },
  { dir: 'kr2jp', topic: 'ticket', kind: 'youtube', lang: 'ko', title: '일본 콘서트에 가려면 당연히 일본인에게 물어봐야겠지', by: '쑨디', url: yt('0yO3AyMYUXE'), date: '2024-12-15' },
  { dir: 'kr2jp', topic: 'ticket', kind: 'youtube', lang: 'ko', title: '나토리가 누군지 아르켜줄게? | 한국인이 일본 콘서트 가는 법 | なとり Zepp tour in Sapporo', by: 'yujin jinny cho', url: yt('RmDB9vgrosI'), date: '2025-09-16' },
  { dir: 'kr2jp', topic: 'ticket', kind: 'youtube', lang: 'ko', title: '프로세카 콘서트(세카라이/감사제) 티켓 예매 방법', by: '하츠네샤론', url: yt('2YitDHwwqpA'), date: '2026-01-31' },
  { dir: 'kr2jp', topic: 'ticket', kind: 'youtube', lang: 'en', title: 'How to buy concert tickets in Japan', by: 'GG Charlie', url: yt('O5XTknaPWgQ'), date: '2025-01-23' },

  /* ── 한국 → 일본: 표 받기·입장 ── */
  { dir: 'kr2jp', topic: 'entry', kind: 'site', lang: 'ko', title: '일본 편의점 티켓 수령: 발행처·지정 매장·발권 기간 확인 가이드', by: 'TIXVOY', url: 'https://tixvoy.com/ko/news/japan-konbini-ticket-pickup-guide', date: '2026-03-30' },
  { dir: 'kr2jp', topic: 'entry', kind: 'youtube', lang: 'ko', title: '일본에 오는 플리에게 1탄 | 로손에서 플레이브 일본 콘서트 티켓 발권하는법', by: '캄파 Campa', url: 'https://www.youtube.com/shorts/To2XnBkHEWc', date: '2025-10-26' },
  { dir: 'kr2jp', topic: 'entry', kind: 'youtube', lang: 'ko', title: '일본콘서트 패밀리마트 티켓 발권방법', by: 'Partyit', url: yt('FPIHqumsfVM'), date: '2023-09-21' },
  { dir: 'kr2jp', topic: 'entry', kind: 'site', lang: 'en', title: 'AnyPASS: What You Need To Know About the Digital Ticket App', by: 'Japan Concert Tickets', url: 'https://www.japanconcerttickets.com/anypass-app', date: '2024-02-02' },

  /* ── 日本 → 韓国: Weverse メンバーシップ・FC入会 ── */
  { dir: 'jp2kr', topic: 'fc', kind: 'blog', lang: 'ja', title: 'Weverse Membershipの違い【2026年】JAPAN・GLOBALの選び方と更新方法', by: '韓国語勉強サイト (ohsumishoten)', url: 'https://ohsumishoten.com/k-pop/weverse-membership-japan-global', date: '2026-10-16' },
  { dir: 'jp2kr', topic: 'fc', kind: 'blog', lang: 'ja', title: 'ソウルコン目的でweverseのグローバルFCに入会する時の登録氏名', by: 'ソウルコンに行きたい！！', url: 'https://gayon-korea.com/weverse-fc-lang', date: '2023-12-31' },
  { dir: 'jp2kr', topic: 'fc', kind: 'blog', lang: 'ja', title: 'K-POPファンクラブ年会費一覧【2026年】13組の料金・入会金・特典を比較', by: 'K-POP TUNE', url: 'https://kpoptune.jp/culture/supportingmyfave/5350', date: '2026-10-17' },
  { dir: 'jp2kr', topic: 'fc', kind: 'note', lang: 'ja', title: '【2026年最新版】BTSファンクラブはどこで加入？GlobalとJAPANの違い・料金・特典まとめ', by: 'ななみ (note)', url: 'https://note.com/nanami_korea/n/n823de30199e1', date: '2026-01-01', artists: ['bts', '정국'] },
  { dir: 'jp2kr', topic: 'fc', kind: 'note', lang: 'ja', title: '[ 韓国推し活 ] G-DRAGON FANコミュニティ bstageってなに、加入したほうがいいの？', by: 'yuba (note)', url: 'https://note.com/seoulbocchi_yuba/n/nc936e3e3f2d7', date: '2025-02-10', artists: ['bigbang'] },
  { dir: 'jp2kr', topic: 'fc', kind: 'youtube', lang: 'ja', title: '【保存版】絶対わかるBTSファンクラブJapan/Global の入り方解説！', by: '40代おしゃべりパジャマ姉さん', url: yt('2ZlTBj2IgzY'), date: '2023-03-15', artists: ['bts', '정국'] },
  { dir: 'jp2kr', topic: 'fc', kind: 'youtube', lang: 'ja', title: 'BTSファンクラブ　Wevere Japan ARMY Membership入会方法！ローマ字で名前を登録する方法', by: 'ArmyRi', url: yt('Bs3Og6x4ZHo'), date: '2023-06-27', artists: ['bts', '정국'] },
  { dir: 'jp2kr', topic: 'fc', kind: 'youtube', lang: 'ja', title: 'Yes24グローバルでファンクラブの入会をする方法ーN.Flying 3期 編ー', by: 'mickey', url: yt('Nq4MRlYRxXs'), date: '2022-05-17' },
  { dir: 'jp2kr', topic: 'fc', kind: 'official', lang: 'ko', title: '新規入会のご案内 | TWICE OFFICIAL FANCLUB ONCE JAPAN (한국어 화면)', by: 'ONCE JAPAN', url: 'https://oncejapan.com/feature/introduction_fc?lang=ko' },

  /* ── 日本 → 韓国: チケットサイト登録 ── */
  { dir: 'jp2kr', topic: 'account', kind: 'blog', lang: 'ja', title: '初めてでもわかる！韓国のコンサートチケットの買い方', by: 'ソウルコンに行きたい！！', url: 'https://gayon-korea.com/about-ticketing', date: '2023-09-05' },
  { dir: 'jp2kr', topic: 'account', kind: 'blog', lang: 'ja', title: '【初心者向け】韓国チケッティング解説「NOL World（ノルワールド）編」', by: 'ソウルコンに行きたい！！', url: 'https://gayon-korea.com/interpark-ticketing', date: '2023-11-09' },
  { dir: 'jp2kr', topic: 'account', kind: 'blog', lang: 'ja', title: '【初心者向け】韓国チケッティング解説「メロンチケット編」', by: 'ソウルコンに行きたい！！', url: 'https://gayon-korea.com/melonticket-ticketing', date: '2023-12-09' },
  { dir: 'jp2kr', topic: 'account', kind: 'blog', lang: 'ja', title: 'NOL Worldの使い方｜韓国K-POPチケットを日本から予約する方法', by: 'NUGAMAG', url: 'https://nugamag.com/guides/nol-world-app', date: '2026-02-25' },
  { dir: 'jp2kr', topic: 'account', kind: 'blog', lang: 'ja', title: 'YES24チケットの買い方｜日本からの会員登録・本人認証・受け取りまで解説', by: 'K-POP TUNE', url: 'https://kpoptune.jp/culture/supportingmyfave/16965', date: '2026-12-01' },
  { dir: 'jp2kr', topic: 'account', kind: 'youtube', lang: 'ja', title: 'YES24TICKET STAY5期入会方法、チケット購入方法、チケッティング　実際にSTAY5期に入りながら説明！', by: 'ただのスキズオタクTen', url: yt('YLhC5U8GiKg'), date: '2025-01-08' },

  /* ── 日本 → 韓国: 本人認証・FC先行認証 ── */
  { dir: 'jp2kr', topic: 'verify', kind: 'blog', lang: 'ja', title: '【2026年版】NOL World「本人認証」完全解説', by: 'ソウルコンに行きたい！！', url: 'https://gayon-korea.com/intpk-kyc', date: '2024-07-16' },
  { dir: 'jp2kr', topic: 'verify', kind: 'blog', lang: 'ja', title: 'Weverseファンクラブ先行の認証方法｜Membership認証・Melon Ticketでのやり方を解説', by: 'ちょこっとおもちゃ研究所', url: 'https://chocochico.net/entertainment-weverse-membership/-/32422', date: '2026-11-19' },
  { dir: 'jp2kr', topic: 'verify', kind: 'youtube', lang: 'ja', title: 'BTS高陽公演チケッティングの手順を解説！事前認証・NOLタイマー・練習ページまで解説【初心者向け】', by: 'ふうヌナ', url: yt('hcXErWqASHM'), date: '2026-01-20', artists: ['bts', '정국'] },
  { dir: 'jp2kr', topic: 'verify', kind: 'youtube', lang: 'ja', title: '【番外編】新システムになったNOLチケッティング！韓国先行とは！？', by: 'miko', url: yt('E9TFIVey-Ho'), date: '2026-10-02' },
  { dir: 'jp2kr', topic: 'verify', kind: 'youtube', lang: 'en', title: 'How to Verify Your Weverse Membership in NOL World (formerly Global Interpark) #howto #weverse', by: 'alyoooh', url: yt('afrCbqQ2D7I'), date: '2025-05-09' },

  /* ── 日本 → 韓国: チケッティングの流れ・当日 ── */
  { dir: 'jp2kr', topic: 'ticket', kind: 'blog', lang: 'ja', title: '韓国チケッティングのやり方【2026年】日本からの予約・FC認証・入場まで', by: '韓国語勉強サイト (ohsumishoten)', url: 'https://ohsumishoten.com/korean/korea-concert-ticketing', date: '2026-10-15' },
  { dir: 'jp2kr', topic: 'ticket', kind: 'blog', lang: 'ja', title: '韓国コンサートのチケットの取り方｜インターパーク外国人枠とK-POP音楽番組の観覧応募', by: 'ソウルイン（SEOULIN）', url: 'https://jandkfoods.com/kpop-concert-ticket-korea', date: '2026-08-07' },
  { dir: 'jp2kr', topic: 'ticket', kind: 'youtube', lang: 'ja', title: '【これを見れば大丈夫】ソウルコンに行く方法を詳しく1から説明しますわよ！', by: 'シホるん/shihorun', url: yt('HZEBk5WFVpo'), date: '2023-07-24' },
  { dir: 'jp2kr', topic: 'ticket', kind: 'youtube', lang: 'ja', title: '初心者向けチケッティング何を準備したら良い？/グローバル枠のチケッティングどうなっちゃってるの!? 最近の経験談話します!', by: 'Mixiny Channel', url: yt('uhij8LtRXqk'), date: '2024-06-30' },
  { dir: 'jp2kr', topic: 'ticket', kind: 'youtube', lang: 'ja', title: '打倒メロンチケット！戦った結果分かった情報をお伝えします。', by: '姉妹推し事チャンネル', url: yt('r8KxPWGt-bo'), date: '2026-03-04' },
  { dir: 'jp2kr', topic: 'ticket', kind: 'youtube', lang: 'ja', title: '【知らないと損！】韓国コンサートのチケッティング完全攻略！決済期限・自動キャンセル・キャンセル料を徹底解説！', by: "みおのオタ韓TV[MIO'S OTAKAN TV]", url: yt('6v56FpYLwWA'), date: '2026-12-12' },
  { dir: 'jp2kr', topic: 'ticket', kind: 'youtube', lang: 'ja', title: '【本国コンに初めて行く方必見！】スキズソウルコン！yes24に記載の注意点ついて説明します', by: 'かだおだチャンネル', url: yt('LJGUtj6mdCM'), date: '2023-09-19' },
];

export interface Topic {
  id: TopicId; dir: Dir;
  title: { ko: string; ja: string };
  /* 왜 막히는지 — 공식 안내에 있는 일반적인 사실만 */
  pain: { ko: string; ja: string };
  /* Lilac 안의 관련 화면 */
  inside: { href: string; ko: string; ja: string }[];
  /* "더 찾아보기" 검색어 */
  queries: { ko: string[]; ja: string[] };
}

export const TOPICS: Topic[] = [
  {
    id: 'fc', dir: 'kr2jp',
    title: { ko: '일본 공식 팬클럽 가입', ja: '日本の公式ファンクラブ入会' },
    pain: { ko: '해외 가입을 받는 곳과 일본 거주자만 받는 곳이 팬클럽마다 다릅니다. 이름의 가나 입력, 전화번호·주소 칸, 쓸 수 있는 카드에서 자주 막힙니다.', ja: '海外在住でも入会できるか、氏名のカナ・電話番号・住所・カードの条件はファンクラブごとに異なります。' },
    inside: [{ href: '#/fanclub', ko: '아티스트별 가입 조건·회비', ja: 'アーティスト別の入会条件・会費' }, { href: '#/guide/fc', ko: '플랫폼별 가입 화면 안내', ja: 'プラットフォーム別の入会手順' }, { href: '#/community/fanclub', ko: '팬클럽 가입 게시판', ja: 'ファンクラブ入会の掲示板' }],
    queries: { ko: ['일본 팬클럽 해외 가입 방법', '일본 팬클럽 가입 후기 한국'], ja: ['ファンクラブ 海外在住 入会 方法'] },
  },
  {
    id: 'account', dir: 'kr2jp',
    title: { ko: '예매처 계정과 전화번호 인증', ja: 'チケットサイトの会員登録と電話番号認証' },
    pain: { ko: '이플러스·티켓피아·로손티켓의 일본 국내용 사이트는 가입이나 예매 때 일본 휴대폰 번호 인증을 요구하는 경우가 많습니다. 해외용 판매 페이지가 따로 열리는 공연도 있습니다.', ja: 'e+・チケットぴあ・ローソンチケットの国内向けサイトは、日本の携帯番号での認証が必要な場合があります。' },
    inside: [{ href: '#/guide/jp', ko: '일본 공연 예매 안내', ja: '日本公演の予約ガイド' }, { href: '#/community/ticket', ko: '원정·티켓 게시판', ja: '遠征・チケットの掲示板' }],
    queries: { ko: ['티켓피아 가입 방법', '이플러스 가입 전화 인증', '로손티켓 가입 방법'], ja: ['チケットぴあ 会員登録 海外'] },
  },
  {
    id: 'ticket', dir: 'kr2jp',
    title: { ko: '예매 방식과 해외 판매', ja: '販売方式と海外向け販売' },
    pain: { ko: '팬클럽 선행 → 예매처 선행 추첨 → 일반 발매 순서가 흔하고, 추첨과 선착순은 준비할 것이 다릅니다. 같은 공연도 판매처마다 조건이 다릅니다.', ja: 'FC先行 → プレイガイド先行抽選 → 一般発売の順が一般的で、抽選と先着では準備が異なります。' },
    inside: [{ href: '#/concerts', ko: '공연·티켓 일정', ja: '公演・チケット日程' }, { href: '#/guide/jp', ko: '판매 방식 안내', ja: '販売方式の案内' }],
    queries: { ko: ['일본 콘서트 예매 방법 한국에서', '일본 콘서트 선행 추첨 후기'], ja: ['日本 コンサート チケット 海外から'] },
  },
  {
    id: 'entry', dir: 'kr2jp',
    title: { ko: '표 받기와 입장', ja: 'チケットの受け取りと入場' },
    pain: { ko: '편의점 발권은 지정 매장과 기간이 있고, 전자 티켓은 지정 앱과 번호 인증이 필요할 수 있습니다. 이름 대조를 하는 공연도 있습니다.', ja: 'コンビニ発券は店舗・期間の指定があり、電子チケットは指定アプリや番号認証が必要な場合があります。' },
    inside: [{ href: '#/guide/jp', ko: '전자 티켓 안내', ja: '電子チケットの案内' }, { href: '#/community/ticket', ko: '원정 후기 보기', ja: '遠征レポを見る' }],
    queries: { ko: ['일본 콘서트 편의점 발권 방법', '일본 콘서트 전자티켓 입장 후기'], ja: ['電子チケット 海外 スマホ 入場'] },
  },
  {
    id: 'fc', dir: 'jp2kr',
    title: { ko: 'Weverse 멤버십·한국 팬클럽 가입', ja: 'Weverseメンバーシップ・韓国FC入会' },
    pain: { ko: 'GLOBAL·JAPAN 멤버십은 쓰이는 곳이 다르고, 이름을 어떤 문자로 등록했는지가 선예매 인증에 영향을 줄 수 있습니다.', ja: 'GLOBALとJAPANは使える場面が違い、氏名をローマ字・漢字のどちらで登録したかが先行認証に影響することがあります。募集期間が決まっているFCもあります。' },
    inside: [{ href: '#/fanclub', ko: '아티스트별 가입 조건·회비', ja: 'アーティスト別の入会条件・会費' }, { href: '#/guide/fc', ko: '플랫폼별 가입 화면 안내', ja: 'プラットフォーム別の入会手順' }, { href: '#/community/fanclub', ko: '팬클럽 가입 게시판', ja: 'ファンクラブ入会の掲示板' }],
    queries: { ko: ['위버스 멤버십 글로벌 재팬 차이'], ja: ['Weverse メンバーシップ 入会方法', 'Weverse GLOBAL JAPAN 違い', '韓国 ファンクラブ 入会 日本から'] },
  },
  {
    id: 'account', dir: 'jp2kr',
    title: { ko: '한국 예매처 글로벌 계정', ja: '韓国チケットサイトの会員登録' },
    pain: { ko: 'NOL World·Melon Ticket Global·YES24 Global은 한국 국내용 사이트와 계정·판매 수량·오픈 시각이 다를 수 있습니다.', ja: 'NOL World・Melon Ticket Global・YES24 Globalは、韓国国内向けサイトと会員・販売枠・発売時刻が異なることがあります。公演ごとに指定サイトを確認します。' },
    inside: [{ href: '#/guide/kr', ko: '한국 공연 예매 안내', ja: '韓国公演の予約ガイド' }, { href: '#/community/ticket', ko: '원정·티켓 게시판', ja: '遠征・チケットの掲示板' }],
    queries: { ko: ['NOL World 가입 방법'], ja: ['NOL World 登録方法', 'メロンチケット グローバル 登録', 'YES24 グローバル 登録方法'] },
  },
  {
    id: 'verify', dir: 'jp2kr',
    title: { ko: '본인 인증·팬클럽 선예매 인증', ja: '本人認証・FC先行認証' },
    pain: { ko: '여권으로 하는 본인 인증은 확인에 시간이 걸릴 수 있고, 팬클럽 선예매는 멤버십 정보와 예매처 계정의 이름이 일치해야 합니다.', ja: 'パスポートでの本人認証は確認に時間がかかることがあり、FC先行はメンバーシップと予約サイトの登録情報の一致が求められます。' },
    inside: [{ href: '#/guide/kr', ko: '한국 공연 예매 안내', ja: '韓国公演の予約ガイド' }],
    queries: { ko: ['NOL World 본인인증 외국인'], ja: ['NOL World 本人認証 やり方', 'Weverse ファンクラブ先行 認証'] },
  },
  {
    id: 'ticket', dir: 'jp2kr',
    title: { ko: '티켓팅 흐름과 당일 입장', ja: 'チケッティングの流れと当日入場' },
    pain: { ko: '결제 기한·자동 취소·현장 수령 때의 신분증 확인 등 일본 예매와 다른 규칙이 있습니다.', ja: '決済期限・自動キャンセル・現地受け取り時の本人確認など、日本の予約とは違うルールがあります。' },
    inside: [{ href: '#/concerts', ko: '공연·티켓 일정', ja: '公演・チケット日程' }, { href: '#/community/ticket', ko: '원정 후기 보기', ja: '遠征レポを見る' }],
    queries: { ko: ['한국 콘서트 외국인 예매 방법'], ja: ['韓国 コンサート チケット 取り方', 'ソウルコン 行き方 初めて'] },
  },
];

/* ---------- 검색 주소 만들기 ---------- */
export interface SearchLink { id: string; label: { ko: string; ja: string }; url: string }
const e = encodeURIComponent;

/* q 의 언어에 맞는 검색 창구. 한국어 검색어는 네이버·유튜브, 일본어 검색어는 유튜브·note·Yahoo!リアルタイム */
export function searchLinks(q: string, lang: 'ko' | 'ja'): SearchLink[] {
  const query = q.replace(/\s+/g, ' ').trim().slice(0, 80);
  if (!query) return [];
  const common: SearchLink[] = [
    { id: 'youtube', label: { ko: '유튜브', ja: 'YouTube' }, url: `https://www.youtube.com/results?search_query=${e(query)}` },
    { id: 'x', label: { ko: 'X(트위터)', ja: 'X' }, url: `https://x.com/search?q=${e(query)}&f=live` },
  ];
  return lang === 'ko'
    ? [
      { id: 'nblog', label: { ko: '네이버 블로그', ja: 'NAVERブログ' }, url: `https://search.naver.com/search.naver?ssc=tab.blog.all&query=${e(query)}` },
      { id: 'ncafe', label: { ko: '네이버 카페', ja: 'NAVERカフェ' }, url: `https://search.naver.com/search.naver?ssc=tab.cafe.all&query=${e(query)}` },
      ...common,
      { id: 'google', label: { ko: '구글', ja: 'Google' }, url: `https://www.google.com/search?q=${e(query)}` },
    ]
    : [
      ...common,
      { id: 'note', label: { ko: 'note', ja: 'note' }, url: `https://note.com/search?q=${e(query)}&context=note` },
      { id: 'yrt', label: { ko: '야후 실시간', ja: 'Yahoo!リアルタイム' }, url: `https://search.yahoo.co.jp/realtime/search?p=${e(query)}` },
      { id: 'google', label: { ko: '구글(일본어)', ja: 'Google' }, url: `https://www.google.co.jp/search?q=${e(query)}&hl=ja` },
    ];
}

/* 아티스트·팬클럽 이름으로 검색어를 만든다. 이름이 무엇이든 같은 규칙. */
export function artistQueries(a: { nameKo?: string | null; nameJa?: string | null; name: string; origin?: string | null }, fanclub?: string | null): { lang: 'ko' | 'ja'; q: string }[] {
  const ko = (a.nameKo || a.name || '').trim();
  const ja = (a.nameJa || a.name || '').trim();
  const fc = (fanclub || '').replace(/[「」『』"]/g, '').trim();
  const out: { lang: 'ko' | 'ja'; q: string }[] = [];
  const push = (lang: 'ko' | 'ja', q: string) => { if (q.trim() && !out.some((x) => x.q === q)) out.push({ lang, q }); };
  /* 한국어로 찾기 */
  push('ko', `${ko} 팬클럽 가입 방법`);
  if (fc && fc.length <= 40) push('ko', `${fc} 가입 후기`);
  push('ko', `${ko} 콘서트 예매 후기`);
  /* 일본어로 찾기 */
  push('ja', `${ja} ファンクラブ 入会方法`);
  if (fc && fc.length <= 40) push('ja', `${fc} 入会 海外`);
  push('ja', `${ja} チケット 取り方`);
  return out;
}

export const sourcesFor = (dir: Dir, topic: TopicId) => SOURCES.filter((s) => s.dir === dir && s.topic === topic);
export const sourcesForArtist = (id: string) => SOURCES.filter((s) => s.artists?.includes(id));
