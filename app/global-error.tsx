"use client";

import { useEffect } from "react";

/**
 * 루트 레이아웃 자체가 실패했을 때 동작하는 최후 방어선.
 *
 * `global-error.tsx`는 루트 레이아웃을 대체하므로 `globals.css`나 `@posselect/ui` 토큰이
 * 로드된다는 보장이 없다. CSS 변수 대신 PosSelect 브랜드 색상을 리터럴로 직접 지정한다.
 *
 * @see https://github.com/lee-dohyun/gateway/issues/400
 */
export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error(
      "[Product/GlobalErrorBoundary] 루트 레이아웃 렌더 실패 - 속성: { digest: ",
      error.digest,
      ", message: ",
      error.message,
      " }",
    );
  }, [error]);

  return (
    <html lang="ko">
      <body
        style={{
          margin: 0,
          minHeight: "100vh",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          padding: "24px",
          background: "#f2f2f3",
          color: "#1d1f20",
          fontFamily:
            '"Barlow", "Pretendard", -apple-system, "Malgun Gothic", system-ui, sans-serif',
        }}
      >
        <div style={{ maxWidth: 420, textAlign: "center" }}>
          <h1 style={{ fontSize: 20, fontWeight: 600, margin: 0 }}>
            일시적인 오류가 발생했습니다
          </h1>
          <p style={{ fontSize: 14, lineHeight: 1.6, margin: "12px 0 24px", opacity: 0.7 }}>
            페이지를 표시할 수 없습니다. 잠시 후 다시 시도해 주세요.
          </p>

          <button
            type="button"
            onClick={() => reset()}
            style={{
              border: "1px solid #234e95",
              background: "#234e95",
              color: "#f2f2f3",
              font: "inherit",
              fontSize: 14,
              padding: "9px 18px",
              borderRadius: 2,
              cursor: "pointer",
            }}
          >
            다시 시도
          </button>

          <p style={{ fontSize: 13, marginTop: 20 }}>
            {/* 루트 레이아웃이 깨진 상태에서는 클라이언트 라우터도 불안정할 수 있으므로 전체 새로고침 링크를 쓴다. */}
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
            <a href="/" style={{ color: "#234e95" }}>
              상품 목록으로
            </a>
          </p>
          {error.digest && (
            <p style={{ fontSize: 12, marginTop: 8, opacity: 0.55 }}>
              오류 코드: {error.digest}
            </p>
          )}
        </div>
      </body>
    </html>
  );
}
