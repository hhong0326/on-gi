// 교회 초대 링크로 들어온 코드를 가입(이름 입력)이 끝날 때까지 기기에 들고 있는다 (0020)

const KEY = 'ongi-church-invite';
const CODE_PATTERN = /^[0-9a-zA-Z]{4,32}$/;

export function savePendingInvite(code: string) {
  if (!CODE_PATTERN.test(code)) return;
  try {
    localStorage.setItem(KEY, code);
  } catch {
    // storage unavailable — 초대 없이 그냥 시작한다
  }
}

export function readPendingInvite(): string | null {
  try {
    const code = localStorage.getItem(KEY);
    return code && CODE_PATTERN.test(code) ? code : null;
  } catch {
    return null;
  }
}

export function clearPendingInvite() {
  try {
    localStorage.removeItem(KEY);
  } catch {
    // ignore
  }
}
