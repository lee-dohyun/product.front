"use client";

import { useEffect } from "react";

export const SHELL_SCRIPTS = [
  { tag: "posselect-header", src: "https://shell.posselect.com/v1/header.js" },
  { tag: "posselect-footer", src: "https://shell.posselect.com/v1/footer.js" },
] as const;

const POLL_MS = 30;
const MAX_WAIT_MS = 3000;

/**
 * 공통 헤더·푸터 스크립트가 실행되지 않은 화면에서 직접 불러온다(product.front#123).
 *
 * 서버 렌더 중 `notFound()` 나 예외가 나면 Next.js 는 빈 문서를 보내고 브라우저가 레이아웃까지 다시 그린다.
 * 그때는 `beforeInteractive` 스크립트가 HTML 에 없어 실행되지 않는다. 평소에는 화면이 연결되기 전에
 * 이미 실행돼 있으므로 아무것도 하지 않는다. 이런 화면은 스타일시트도 뒤늦게 붙으므로, 스타일이 온 다음에
 * 불러와야 헤더가 두 번 자리 잡지 않는다.
 *
 * @see https://github.com/lee-dohyun/product.front/issues/123
 */
export default function ShellScriptFallback() {
  useEffect(() => {
    const missing = SHELL_SCRIPTS.filter(({ tag }) => !customElements.get(tag));
    if (missing.length === 0) return;
    let cancelled = false;
    stylesApplied().then(() => {
      if (cancelled) return;
      for (const { src } of missing) {
        if (document.querySelector(`script[src="${src}"]`)) continue;
        const script = document.createElement("script");
        script.src = src;
        document.body.appendChild(script);
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);
  return null;
}

/**
 * 디자인 토큰이 실제로 적용될 때까지 기다린다. 이 시점에는 스타일시트 태그가 아직 문서에 없을 수 있어
 * 태그의 load 이벤트로는 알 수 없다. 끝내 오지 않아도 헤더는 떠야 하므로 MAX_WAIT_MS 뒤에는 그냥 진행한다.
 */
async function stylesApplied(): Promise<void> {
  const deadline = Date.now() + MAX_WAIT_MS;
  while (!getComputedStyle(document.documentElement).getPropertyValue("--color-text") && Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, POLL_MS));
  }
}
