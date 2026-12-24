// Reviewed on the public entry screens. Fees are totals (not additional shipping).
import moreData from './more.json';
export const reviewDate = '2026-12-18';
export type Side = 'ovs' | 'jp';
export type Text = [string, string];
export type Plan = {
  title: Text;
  price: string;
  note: Text;
  pay: Text;
  renew: Text;
  monthly?: boolean;
  conflict?: boolean;
  tax?: 'in' | 'ex' | 'unknown';
};
export type Guide = {
  name: string;
  club: string;
  entry: string;
  source?: string;
  plus?: string;
  extra?: string;
  intro: Text;
  jp: Plan[];
  ovs?: Plan[];
  steps?: Text[];
  photo?: string;
  credit?: string;
  /* 아래는 2026-12-22 공식 페이지 조사분(more.json)에만 있다 */
  origin?: string;
  level?: 'full' | 'excerpt';
  checked?: string;
  sources?: string[];
  overseas?: string;
  ovsNote?: Text;
  unknown?: [string, string][];
  platform?: string;
  /* 가입 안내와 다른 사이트에 있는, 직접 확인한 등록 주소의 앞부분 */
  register?: string;
  /* 결제 전에 꼭 알아야 하는, 공식 페이지끼리 어긋나는 안내. 금액 바로 아래에 보인다 */
  caution?: Text;
  /* 가입과 별개인 티켓 신청 조건(해외 거주자 기준). 공식 문구로 확인한 것만 */
  tickets?: { items: Text[]; checked: string; sources: string[] };
};
/* 입회금만 따로 적힌 줄은 대표 금액이 아니다(「성시경 1,100円」처럼 연회비로 읽힌다). 회비 줄을 대표로 쓴다 */
export const isJoinFee = (p: Plan) => /^(입회금|入会金)/.test(p.title[0]) || /^入会金/.test(p.title[1]);
export const mainIndex = (plans: Plan[]) => Math.max(0, plans.findIndex((p) => !isJoinFee(p)));
export const mainPlan = (plans: Plan[]) => plans[mainIndex(plans)];
/* 목록·홈 카드의 결제 한 줄: 첫 문장에서 앞의 몇 가지만. 전체 문구와 조건은 상세 화면에 있다 */
export function shortPay(p: Plan, ja: boolean) {
  const text = p.pay[+ja];
  if (/^(공식 페이지에서 확인하지 못했습니다|公式ページで確認できませんでした)/.test(text)) return ja ? '未確認' : '미확인';
  const first = text.split(/\.\s|。/)[0].replace(/\s*[(（][^)）]*[)）]/g, '').replace(/[.。]$/, '').trim();
  const parts = first.split(ja ? /\s*[/／・、]\s*/ : /\s+\/\s+|,\s+|·/);
  if (first.length <= 34) return first;
  let out = '';
  for (const x of parts) { if (out && (out + x).length > 30) break; out += (out ? (ja ? '・' : '·') : '') + x; }
  return out.length > 44 ? (ja ? '条件は詳細で確認' : '상세에서 확인') : out + (ja ? 'など' : ' 등');
}
export type Absent = { name: string; kind: 'none' | 'unsure' | 'closed'; reason: [string, string]; sources: string[]; checked: string; origin: string };
/* 자동 조회로는 찾았지만 조사 결과 덧붙일 주의가 있는 팀 */
export type Caveat = { text: [string, string]; sources: string[]; checked: string; club?: string };
const card: Text = ['신용카드', 'クレジットカード'];
const annual: Text = [
  '카드 자동 갱신. 중지하려면 만료 월 20일까지 마이페이지에서 해제하세요.',
  'カードは自動継続。停止は会員期限月の20日までにマイページで。',
];
const before: Text = [
  '자동 갱신. 만료 전날 23:59까지 마이페이지에서 중지하세요.',
  '自動継続。停止は期限前日の23:59までにマイページで。',
];
const check: Text = [
  '다음 결제일과 해지 기한은 회원 화면에서 확인하세요.',
  '次回決済日と退会期限は会員画面でご確認ください。',
];
const jpMonth: Text = ['신용카드 또는 일본 통신사 결제', 'クレジットカード・携帯キャリア決済'];
const jpYear: Text = [
  '신용카드 또는 일본 편의점 (수수료 ¥275 별도)',
  'クレジットカード・コンビニ（別途手数料 ¥275）',
];
function p(title: Text, price: string, note: Text, pay: Text, renew: Text, monthly = false): Plan {
  return { title, price, note, pay, renew, monthly };
}
const month: Text = ['월간', '月会費'],
  year: Text = ['연간', '年会費'];
const rMonthly: Text = [
  '회원 전용 콘텐츠와 해당 월간 선행. 실물 회원증은 연간 전용입니다.',
  '会員コンテンツと対象の先行。会員証の発行は年会費コースのみ。',
];
const vMonthly: Text = [
  '월간 회원이 대상인 선행만 신청할 수 있습니다.',
  '月会員が対象の先行のみ申込可能です。',
];
const vs: Text = ['신용카드 · 체크카드는 동작 보장 안 됨', 'クレジットカード・デビットは動作保証外'];
export const reviewed: Record<string, Guide> = {
  'mrs-green-apple': {
    photo: 'https://mrsgreenapple.com/static/mga/contents/upimg/ec9b2a6f501eac62d7701405d30f8f6e.jpeg',
    credit: 'https://mrsgreenapple.com/feature/profile',
    name: 'Mrs. GREEN APPLE',
    club: 'Ringo Jam',
    entry: 'https://mrsgreenapple.com/feature/entry',
    plus: 'mga',
    intro: [
      '회원 선행과 전용 영상이 목적이라면 해당 공연의 월간 회원 자격부터 확인하세요.',
      '先行と限定動画が目的なら、まず対象公演の月会員の資格を確認。',
    ],
    ovs: [
      p(
        ['연간 · 특전 미배송', '年会費・発送なし'],
        '¥6,050',
        [
          '가입비 ¥0. 가입한 달부터 12개월, 실물 특전은 발송하지 않습니다.',
          '入会金 ¥0。入会月を含む12か月。特典の発送なし。',
        ],
        vs,
        annual,
      ),
      p(
        ['연간 · 특전 배송', '年会費・発送あり'],
        '¥7,150',
        [
          '회비 ¥6,050 + 해외 배송 ¥1,100. 회원증은 가입 후 약 2~3개월 뒤 발송합니다.',
          '会費 ¥6,050＋海外送料 ¥1,100。会員証は入会後約2〜3か月で発送。',
        ],
        vs,
        annual,
      ),
      p(month, '¥550', rMonthly, vs, check, true),
    ],
    jp: [
      p(
        year,
        '¥6,050',
        ['입회비 ¥0. 가입한 달을 포함해 12개월입니다.', '入会金 ¥0。入会月を含む12か月です。'],
        jpYear,
        annual,
      ),
      p(month, '¥550', rMonthly, jpMonth, check, true),
    ],
  },
  vaundy: {
    photo: 'https://vaundy.jp/static/vaundy/contents/upimg/814a79573b162524213208393d2ca2ef.jpeg',
    credit: 'https://vaundy.jp/feature/biography',
    name: 'Vaundy',
    club: 'VAWS',
    entry: 'https://member.vaundy.jp/feature/entry',
    source: 'https://member.vaundy.jp/faq/detail/229',
    plus: 'vaundy',
    intro: [
      '가장 빠른 premium 선행과 일반 VAWS 선행은 접수일이 다릅니다.',
      '最速のpremium先行とVAWS先行は受付期間が異なります。',
    ],
    ovs: [
      p(
        ['premium · 특전 미배송', 'premium・発送なし'],
        'US$80',
        [
          'premium 선행 대상. 가입일 다음 해 같은 날까지, 실물 특전 미배송.',
          'premium先行の対象。翌年同日まで。特典の発送なし。',
        ],
        vs,
        annual,
      ),
      p(
        ['premium · 특전 배송', 'premium・発送あり'],
        'US$95',
        [
          '연회비 US$80 + 해외 배송 US$15. 배송 여부는 선행 등급과 무관합니다.',
          '年会費 US$80＋海外送料 US$15。発送の有無で先行の区分は変わりません。',
        ],
        vs,
        annual,
      ),
      {
        ...p(
          ['VAWS 월간', 'VAWS 月会費'],
          'US$6 / US$5',
          [
            '공식 가입 페이지는 US$6, 공식 FAQ는 US$5로 서로 다르게 적혀 있습니다. 결제 직전 화면의 청구액을 확인하세요.',
            '公式の入会ページはUS$6、公式FAQはUS$5と、記載が異なります。確定前に決済画面の請求額をご確認ください。',
          ],
          vs,
          annual,
          true,
        ),
        conflict: true,
      },
    ],
    jp: [
      p(
        ['premium 연간', 'premium 年会費'],
        '¥8,800',
        [
          'premium 전용 선행 포함. 선행별 대상은 공지를 확인하세요.',
          'premium先行あり。対象は各公演の告知をご確認ください。',
        ],
        jpYear,
        annual,
      ),
      p(['VAWS 월간', 'VAWS 月会費'], '¥550', vMonthly, jpMonth, check, true),
    ],
  },
  'back-number': {
    name: 'back number',
    club: 'one room',
    entry: 'https://backnumber.info/feature/entry',
    plus: 'backnumber',
    intro: [
      '회원번호는 gold key에만 발급됩니다. silver key 선행은 열릴 경우 gold key 다음입니다.',
      '会員番号はgold keyのみ。silver key先行がある場合はgold keyの後です。',
    ],
    ovs: [
      p(
        ['gold key 연간', 'gold key 年額'],
        'US$75',
        [
          '해외 배송 포함. 다음 해 같은 날까지 유효하며 갱신도 같은 금액입니다.',
          '海外送料込み。翌年同日まで有効。継続も同額です。',
        ],
        [
          '신용카드만 가능. 체크·선불·번들카드 불가',
          'クレジットカードのみ。デビット・プリペイド・バンドル不可',
        ],
        before,
      ),
      p(
        ['silver key 웹 월간', 'silver key ウェブ月額'],
        'US$5',
        [
          '웹 기준. 앱에서는 Apple·Google 결제 수수료 포함 US$6입니다.',
          'ウェブ料金。アプリはApple・Google決済で手数料込みUS$6。',
        ],
        ['웹 신용카드만 가능. 체크·선불 불가', 'ウェブはクレジットカードのみ。デビット・プリペイド不可'],
        before,
        true,
      ),
    ],
    jp: [
      p(
        ['gold key 첫해', 'gold key 初年度'],
        '¥6,900',
        ['입회비 ¥1,100 + 연회비 ¥5,800', '入会金 ¥1,100＋年会費 ¥5,800'],
        ['신용카드·편의점', 'クレジットカード・コンビニ'],
        annual,
      ),
      p(
        ['silver key 웹 월간', 'silver key ウェブ月額'],
        '¥550',
        [
          '앱에서는 수수료 포함 월 ¥670. 앱 구독은 스토어에서 해지하세요.',
          'アプリは手数料込み月 ¥670。アプリの解約はストアで。',
        ],
        jpMonth,
        before,
        true,
      ),
    ],
  },
  ini: {
    name: 'INI',
    club: 'INI OFFICIAL FANCLUB',
    entry: 'https://ini-official.com/feature/entry',
    plus: 'produce101s2',
    intro: [
      '12개월 일괄 납부 코스에만 회원번호가 나옵니다. 추첨 우선순위는 선행에 따라 달라집니다.',
      '会員番号はまとめて払いのみ。抽選優先度は先行によって異なります。',
    ],
    ovs: [
      p(
        ['12개월 일괄', '12か月まとめて払い'],
        'US$60',
        ['가입일 다음 해 같은 날까지 유효합니다.', '入会日の翌年同日まで有効。'],
        card,
        before,
      ),
      p(
        month,
        'US$5',
        ['한 달씩 납부합니다. 회원번호는 발급되지 않습니다.', '毎月の支払い。会員番号は発行されません。'],
        card,
        before,
        true,
      ),
    ],
    jp: [
      p(
        ['12개월 일괄', '12か月まとめて払い'],
        '¥6,600',
        [
          '다음 해 같은 달 말일까지. 편의점 외에는 자동 갱신입니다.',
          '翌年同月末まで。コンビニ以外は自動継続。',
        ],
        ['카드·d払い·편의점(수수료 별도)', 'カード・d払い・コンビニ（別途手数料）'],
        annual,
      ),
      p(
        month,
        '¥550',
        ['체크·번들카드 사용은 보장하지 않습니다.', 'デビット・バンドルは動作保証外。'],
        jpMonth,
        check,
        true,
      ),
    ],
  },
  aespa: {
    name: 'aespa',
    club: 'MY-J',
    entry: 'https://campaigns.weverse.io/WS266SX9B4',
    source: 'https://my-j.smtown-fc.jp/faq',
    extra: 'https://my-j.smtown-fc.jp/page/member_agreement',
    intro: [
      '일본 거주자 대상입니다. MY (GLOBAL)과 MY-J (JP)는 특전이 다릅니다.',
      '日本国内在住の方向け。MY (GLOBAL) とMY-J (JP) は特典が異なります。',
    ],
    jp: [
      p(
        ['MY-J 일본 연간', 'MY-J 日本年会費'],
        '¥6,700',
        [
          '가입일부터 365일. 결제 수단별 수수료가 추가될 수 있습니다.',
          '入会日から365日。決済手数料がかかる場合があります。',
        ],
        ['카드·편의점·PayPal·QR 결제 등', 'カード・コンビニ・PayPal・QR決済など'],
        ['만료 60일 전부터 만료 후 30일까지 갱신 가능', '満了60日前から満了後30日以内に継続可能'],
      ),
    ],
    steps: [
      [
        'Weverse 계정을 준비하세요. 가입 후 변경할 수 없는 이메일이므로 계속 쓸 주소를 선택하세요.',
        'Weverseアカウントを用意。変更できないため長く使えるメールを選びます。',
      ],
      [
        '공식 안내의 「入会はこちら」에서 MY-J Membership (JP)를 확인하세요.',
        '「入会はこちら」からMY-J Membership (JP) を確認。',
      ],
      [
        '일본 주소와 본인 명의를 확인한 뒤 Weverse Shop에서 약관·수수료를 확인하세요.',
        '日本の住所と本人名義を確認し、Weverse Shopで規約と手数料を確認。',
      ],
      ['같은 계정에서 멤버십과 만료일을 확인하세요.', '同じアカウントでメンバーシップと有効期限を確認。'],
    ],
  },
  ive: {
    name: 'IVE',
    club: 'DIVE JAPAN',
    entry: 'https://fc.dps.amuse.co.jp/dive/regist',
    source: 'https://fc.dps.amuse.co.jp/dive/qa/faq_answer/F61676',
    extra: 'https://fc.dps.amuse.co.jp/dive/qa/faq_answer/F19898',
    intro: [
      '일본 팬클럽입니다. 첫해에는 연회비 외에 입회비와 사무 수수료가 있습니다.',
      '初年度は年会費のほかに入会金と事務手数料が必要です。',
    ],
    jp: [
      p(
        ['첫해 합계', '初年度合計'],
        '¥6,850',
        [
          '입회비 ¥1,100 + 연회비 ¥5,500 + 사무 수수료 ¥250. 금융기관 수수료 별도.',
          '入会金 ¥1,100＋年会費 ¥5,500＋事務手数料 ¥250。金融機関の手数料は別途。',
        ],
        ['3D Secure 카드·편의점·Pay-easy', '3Dセキュア対応カード・コンビニ・Pay-easy'],
        [
          '갱신 ¥5,750(사무 수수료 포함). 자동 갱신에 체크카드 불가.',
          '継続 ¥5,750（事務手数料込み）。自動継続はデビット不可。',
        ],
      ),
    ],
    steps: [
      ['A!-ID를 만들거나 기존 ID로 로그인하세요.', 'A!-IDを取得、またはお持ちのIDでログイン。'],
      [
        '「JOIN」에서 DIVE JAPAN의 회원 정보를 본인 명의로 확인하세요. 1인 1계정입니다.',
        '「JOIN」で本人名義の会員情報を確認。1人1口までです。',
      ],
      [
        '편의점·Pay-easy는 신청 완료 화면과 이메일의 납부 번호 및 기한을 확인하세요.',
        'コンビニ・Pay-easyは完了画面とメールで支払い番号と期限を確認。',
      ],
      [
        '납부 다음 날까지 오는 회원번호 메일을 확인한 뒤 회원 페이지에 로그인하세요.',
        '入金翌日までに届く会員番号のメールを確認し、会員サイトにログイン。',
      ],
    ],
  },
  ateez: {
    name: 'ATEEZ',
    club: 'ATINY (JP)',
    entry: 'https://ateez-official.jp/signup',
    source: 'https://ateez-official.jp/about/payment',
    intro: [
      '월간은 월말에 가입해도 다음 달 1일에 다시 청구됩니다.',
      '月額は月末の入会でも翌月1日に次の決済が発生します。',
    ],
    jp: [
      p(
        ['연간 · 카드', '年間・カード'],
        '¥6,600',
        ['입회비와 사무 수수료가 없습니다.', '入会金・事務手数料は無料。'],
        ['3D Secure 2.0 신용카드', '3Dセキュア2.0対応カード'],
        check,
      ),
      p(
        ['연간 · 편의점', '年間・コンビニ'],
        '¥7,040',
        [
          '회비 ¥6,600 + 사무 수수료 ¥440. 입금 확인 후 등록됩니다.',
          '会費 ¥6,600＋事務手数料 ¥440。入金確認後に登録。',
        ],
        ['일본 편의점', '日本のコンビニ'],
        check,
      ),
      p(
        month,
        '¥550',
        [
          '중도 탈퇴 즉시 유료 콘텐츠 이용이 끝나고 잔여 기간 환불은 없습니다.',
          '退会時点で有料コンテンツは利用終了。残日数の返金なし。',
        ],
        jpMonth,
        ['매월 1일 자동 결제', '毎月1日に自動決済'],
        true,
      ),
    ],
    steps: [
      [
        '신규는 이메일로 계정을 만들고 기존 회원은 로그인하세요.',
        '新規はメールでアカウント登録。登録済みならログイン。',
      ],
      [
        'ateez-official.jp의 인증 메일을 확인하세요. 미수신 시 재전송 링크가 있습니다.',
        'ateez-official.jpから届く確認メールを開きます。未着時は再送リンクへ。',
      ],
      [
        'ATINY (JP) Member 월간과 연간을 구분하고 결제 수단별 비용을 확인하세요.',
        'ATINY (JP) Memberの月額・年間を選び、決済別の費用を確認。',
      ],
      [
        '공식 회원 화면에서 유료 등록 상태와 다음 결제일을 확인하세요.',
        '会員画面で有料登録の状態と次回決済日を確認。',
      ],
    ],
  },
};
const more = moreData as unknown as { guides: Record<string, Guide>; absent: Record<string, Absent>; caveats: Record<string, Caveat> };
/* 직접 검토한 7팀이 먼저다. 조사분은 같은 팀이 없을 때만 쓴다. */
export const surveyed = more.guides;
export function guide(id: string) {
  return Object.hasOwn(reviewed, id) ? reviewed[id] : Object.hasOwn(more.guides, id) ? more.guides[id] : undefined;
}
export function caveat(id: string) {
  return Object.hasOwn(more.caveats || {}, id) ? more.caveats[id] : undefined;
}
export function absent(id: string) {
  return Object.hasOwn(more.absent, id) ? more.absent[id] : undefined;
}
