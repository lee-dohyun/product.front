/**
 * 찜 상품 ID 목록 응답에서 특정 상품이 찜 되어 있는지 판정한다.
 *
 * product.api 의 GET /api/wishlists/product-ids 는 회원 또는 비회원의 찜 상품 ID 전체를
 * 페이지 없이 숫자 배열(`[3, 7]`)로 돌려준다. 예전에는 GET /api/wishlists(Page, 최대 100건)를
 * 읽어서, 100개 넘게 찜한 사용자는 뒤쪽 상품이 "찜 안 함"으로 보였다(product.api#10).
 * 오류 응답(401 등)이라 본문이 다른 모양이어도 false 를 돌려준다.
 */
export function isProductWishlisted(payload: unknown, productId: number | string): boolean {
  if (!Array.isArray(payload)) return false;
  return payload.some((id) => id != null && String(id) === String(productId));
}

/** 회원의 찜 목록. 비회원은 이 사이트의 `/wishlist` 를 쓴다. */
export const MEMBER_WISHLIST_URL = "https://customer.posselect.com/mypage#wishlist";

export type WishlistToggleResult =
  | { status: "ok" }
  /** 로그인 유지 중인데 토큰이 만료됐다. 비회원에게는 오지 않는다. */
  | { status: "login-required" }
  /** `message` 는 서버가 준 안내 문구(비회원 상한 등). 없으면 화면의 기본 문구를 쓴다. */
  | { status: "failed"; message: string | null };

/**
 * 찜을 추가하거나 해제한다. 로그인하지 않아도 된다(비회원 찜은 product.api 가 쿠키로 구분한다).
 *
 * 이미 찜한 상품을 다시 찜하면 409 가 오는데, 원하던 상태이므로 성공으로 본다. 다른 탭에서 찜했거나
 * 비회원 찜이 방금 계정으로 합쳐진 경우다.
 *
 * @author leedohyun
 * @since 2026-12-27
 * @see {@link https://github.com/lee-dohyun/gateway/issues/479}
 */
export async function setWishlisted(productId: number, wishlisted: boolean): Promise<WishlistToggleResult> {
  try {
    const res = wishlisted
      ? await fetch(`/api/wishlists?productId=${productId}`, { method: "POST", credentials: "include" })
      : await fetch(`/api/wishlists/${productId}`, { method: "DELETE", credentials: "include" });
    if (res.ok || (wishlisted && res.status === 409)) return { status: "ok" };
    if (res.status === 401) return { status: "login-required" };
    return { status: "failed", message: res.status === 422 ? await res.text() : null };
  } catch {
    return { status: "failed", message: null };
  }
}
