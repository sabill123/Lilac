/* 리눅스(glibc)는 스레드마다 메모리 영역(arena)을 따로 잡아, 자바스크립트 힙이 130MB여도
   프로세스 전체(RSS)가 430MB까지 부풀었다(2026-12-22 운영 기록). 512MB 인스턴스에서는 그 차이가
   배경 수집을 멈추게 하고 메모리 초과 재시작에 가까워지게 한다.
   MALLOC_ARENA_MAX 는 프로세스가 시작될 때만 읽히므로, 값이 없으면 같은 명령으로 한 번만 다시 실행한다.
   execve 는 프로세스를 바꿔치기하므로 프로세스가 하나 더 생기지 않는다. 지원하지 않는 Node 에서는 그대로 진행한다. */
export function arenaPlan({ platform = process.platform, env = process.env, canExec = typeof process.execve === 'function' } = {}) {
  if (env.MALLOC_ARENA_MAX) return 'set';
  if (env.LILAC_ARENA_REEXEC === '1') return 'looped';
  if (platform !== 'linux' && env.LILAC_FORCE_REEXEC !== '1') return 'not-linux';
  return canExec ? 'reexec' : 'unsupported';
}
const plan = arenaPlan();
if (plan === 'reexec') {
  try {
    process.execve(process.execPath, [process.execPath, ...process.execArgv, ...process.argv.slice(1)], { ...process.env, MALLOC_ARENA_MAX: '2', LILAC_ARENA_REEXEC: '1' });
  } catch (e) {
    console.warn('[lilac] 메모리 영역 설정 재실행을 건너뜁니다:', e?.message || e);
  }
} else if (plan === 'unsupported') {
  console.warn('[lilac] 이 Node 는 execve 를 지원하지 않습니다. 서비스 환경 변수에 MALLOC_ARENA_MAX=2 를 넣으면 같은 효과가 납니다.');
}
export const arenaState = plan;
