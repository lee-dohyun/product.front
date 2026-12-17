import type { Metadata } from "next";
import Link from "next/link";
import { BlueprintCorners, EmptyState } from "@posselect/ui";

export const metadata: Metadata = {
  title: "페이지를 찾을 수 없습니다 | PosSelect",
};

/**
 * 루트 404 화면(Server Component).
 *
 * 없는 상품 상세(`/products/[id]`)는 전용 `app/products/[id]/not-found.tsx`가 처리하고,
 * 그 외 존재하지 않는 경로는 이 화면이 처리한다.
 *
 * @see https://github.com/lee-dohyun/gateway/issues/400
 */
export default function NotFound() {
  return (
    <main
      style={{
        minHeight: "60vh",
        background: "var(--color-bg)",
        color: "var(--color-text)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: "48px 24px 96px",
      }}
    >
      <div style={{ width: "100%", maxWidth: 480 }}>
        <EmptyState
          icon={<CompassIcon />}
          title="페이지를 찾을 수 없습니다"
          description="요청하신 페이지의 주소가 바뀌었거나 삭제되었습니다."
          action={
            <Link href="/" className="btn btn-primary blueprint">
              <BlueprintCorners />
              상품 목록으로
            </Link>
          }
        />

        <div style={{ textAlign: "center", marginTop: 24 }}>
          <a href="https://www.posselect.com" className="text-muted" style={{ fontSize: 13 }}>
            홈으로
          </a>
        </div>
      </div>
    </main>
  );
}

/** EmptyState 아이콘 자리에 들어가는 40px 나침반 라인 아이콘. */
function CompassIcon() {
  return (
    <svg
      width={40}
      height={40}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinecap="square"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="9.5" />
      <path d="m15.5 8.5-2 5-5 2 2-5 5-2Z" />
    </svg>
  );
}
