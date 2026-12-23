/* 글이 아직 적은 커뮤니티의 시작점: 질문·후기를 쓰는 길과 Lilac이 정리한 자료.
 * 정리 자료는 이용자 글이 아니다. 글처럼 보이지 않게 구분해 적고, 가짜 글이나 숫자는 만들지 않는다. */
import { state } from '../state';
import { getLocale } from '../i18n';
import { esc, icon } from '../ui';
import { TOPICS } from '../howto-data';
const L = (ko: string, ja: string) => (getLocale() === 'ja' ? ja : ko);
export function starterHtml() {
  const dir = state.edition === 'jp' ? 'jp2kr' : 'kr2jp';
  const ask: [string, string, string][] = [
    ['#/community/fanclub/write?tpl=ask', L('가입하다 막힌 곳 물어보기', '入会でつまずいた点を質問する'), L('상황과 이미 본 공식 안내를 적는 틀이 열립니다.', '状況と確認済みの公式案内を書くテンプレートが開きます。')],
    ['#/community/fanclub/write?tpl=join', L('가입 후기 남기기', '入会レポを書く'), L('코스, 실제 결제 금액, 막힌 부분을 적습니다.', 'コース・実際の決済金額・つまずいた点を書きます。')],
    ['#/community/ticket/write?tpl=ask', L('선행·원정 질문하기', '先行・遠征の質問をする'), L('공연과 판매처를 함께 적어 주세요.', '公演名と販売先を一緒に書いてください。')],
  ];
  return `<div class="cm-start"><p>${L('아직 올라온 글이 많지 않습니다. 궁금한 것부터 남겨 보세요.', 'まだ投稿は多くありません。気になることから書いてみてください。')}</p>
    <ul>${ask.map(([href, b, s]) => `<li><a href="${href}"><b>${esc(b)}</b><span>${esc(s)}</span>${icon('i-chev-r', 'ic xs')}</a></li>`).join('')}</ul>
    <h3>${L('Lilac이 정리한 자료', 'Lilacのまとめ資料')}</h3><p class="cm-start-topics">${TOPICS.filter((t) => t.dir === dir).map((t) => `<a href="#/howto/${dir}">${esc(getLocale() === 'ja' ? t.title.ja : t.title.ko)}</a>`).join('')}</p></div>`;
}
