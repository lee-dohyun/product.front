import Link from "next/link";
import { EmptyState } from "@posselect/ui";

/**
 * 없는 상품 화면(404) — 서버 렌더에서 `notFound()` 로 호출된다(product.front#74, product.front#116).
 *
 * 단문 안내 대신 `@posselect/ui` `<EmptyState>` 와 상품 목록·홈 이동 동선을 제공한다.
 *
 * @author antigravity
 * @since 2026-12-25
 * @see {@link https://github.com/lee-dohyun/product.front/issues/116}
 */
export default function ProductNotFound() {
  return (
    // 이 화면은 브라우저가 그려서 스타일이 내용보다 늦게 온다. 그 사이에는 숨겨 화면이 밀리지 않게 한다(product.front#123).
    <main className="max-w-3xl mx-auto p-8 hidden-until-styled" style={{ visibility: "hidden" }}>
      <EmptyState
        icon={
          <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
            <circle cx="11" cy="11" r="8" />
            <path d="m21 21-4.3-4.3" />
          </svg>
        }
        title="상품을 찾을 수 없습니다"
        description="삭제되었거나 주소가 잘못된 상품입니다. 상품 목록에서 다른 상품을 찾아보세요."
        action={
          <div className="flex flex-wrap justify-center gap-3">
            <Link href="/" className="btn btn-primary">
              상품 목록으로
            </Link>
            <a href="https://www.posselect.com" className="btn btn-secondary">
              홈으로 가기
            </a>
          </div>
        }
      />
    </main>
  );
}
