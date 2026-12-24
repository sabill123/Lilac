/* 팬클럽 공지에서 온 공연은 공지 제목이 공연 이름 자리에 들어온다:
     「2027年3月17日(水)「CANDY TUNE 南なつ 生誕祭 2027」開催決定！年会費コース会員限定先行受付開始！」 → CANDY TUNE 南なつ 生誕祭 2027
     「CANDY TUNE チケット情報まとめ」 → CANDY TUNE,  팬클럽 이름뿐인 화면 제목 → 팀 이름
   공연 이름 자체를 지어내지 않는다. 공지에서 붙은 말만 뗀다. */
const NOTICE = /[\s　]*(?:の)?(?:開催|出演|追加公演|公演)?(?:決定(?!戦|版|会|打)|のお知らせ|について|チケット(?:トレード|先行|販売|発売|一般発売)?(?:情報|受付|のご案内|に関する).*|(?:FC|ファンクラブ|会員限定|年会費コース会員限定)[^「」]*先行[^「」]*)[!！。]?.*$/;
export function eventTitle(title, { artist = '', club = '' } = {}) {
  const full = String(title || '').trim();
  const flat = (s) => String(s || '').normalize('NFKC').toLowerCase().replace(/[\s「」『』・.]/g, '');
  if (!full) return artist || full;
  if (club && flat(full) === flat(club)) return artist || full;
  let s = full.replace(/^\d{4}年\d{1,2}月\d{1,2}日\s*(?:[(（][^)）]*[)）])?\s*/, '').replace(/^【[^】]*(?:先行|受付|会員|チケット|発売)[^】]*】\s*/, '');
  s = s.replace(NOTICE, '').trim();
  const q = s.match(/^[「『]([^「」『』]+)[」』]$/);
  if (q) s = q[1].trim();
  return s.length >= 2 ? s : full;
}
