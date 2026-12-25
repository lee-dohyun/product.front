/**
 * 장바구니 합계·선택·수량 파싱 및 변경 알림 헬퍼(gateway#322, product.front#116).
 *
 * 배송비는 product.api 가 계산해 장바구니 응답에 실어 준 값을 그대로 쓴다 — 여기서 정책을 다시
 * 계산하지 않는다(주문이 청구하는 금액과 같은 식에서 나와야 한다). 등급 할인은 상품 합계에만
 * 적용되고 배송비는 깎지 않는다(order.api 와 같은 순서).
 *
 * @author antigravity
 * @since 2026-12-25
 * @see {@link https://github.com/lee-dohyun/product.front/issues/116}
 */

export type CartItemLike = {
  variantId: number;
  price: number;
  quantity: number;
  /** product.api 가 추가로 내려줄 수 있는 판매 가능 여부(없으면 가능으로 간주). */
  available?: boolean;
  /** product.api 가 추가로 내려줄 수 있는 현재 재고 수량(없으면 미확인으로 간주). */
  stockQuantity?: number | null;
};

export type CartSummary = {
  itemTotal: number;
  discount: number;
  shippingFee: number;
  payable: number;
  /** 할인이나 배송비가 있어 "상품 합계 / … / 결제 예정 금액"으로 나눠 보여야 하는가. */
  breakdown: boolean;
};

/**
 * 장바구니 금액 요약 계산.
 *
 * @param cart 상품 합계와 서버가 계산한 배송비(구버전 응답은 undefined/null → 0원)
 * @param expectedDiscount 회원 등급 할인 예정액(상품 합계 기준)
 */
export function cartSummary(
  cart: { totalPrice: number; shippingFee?: number | null },
  expectedDiscount: number,
): CartSummary {
  const shippingFee = cart.shippingFee ?? 0;
  return {
    itemTotal: cart.totalPrice,
    discount: expectedDiscount,
    shippingFee,
    payable: cart.totalPrice - expectedDiscount + shippingFee,
    breakdown: expectedDiscount > 0 || shippingFee > 0,
  };
}

/**
 * 장바구니 품목이 현재 구매 불가능한 상태(품절 또는 판매 불가)인지 판정한다.
 *
 * @author antigravity
 * @since 2026-12-25
 * @see {@link https://github.com/lee-dohyun/product.front/issues/116}
 */
export function isCartItemUnavailable(item: Pick<CartItemLike, "available" | "stockQuantity">): boolean {
  if (item.available === false) return true;
  if (typeof item.stockQuantity === "number" && item.stockQuantity <= 0) return true;
  return false;
}

/**
 * 선택한 품목들의 상품 금액 합계를 계산한다.
 *
 * @author antigravity
 * @since 2026-12-25
 * @see {@link https://github.com/lee-dohyun/product.front/issues/116}
 */
export function cartSubtotalForItems(items: ReadonlyArray<Pick<CartItemLike, "price" | "quantity">>): number {
  return items.reduce((sum, item) => sum + item.price * item.quantity, 0);
}

/**
 * 수량 입력 초안 문자열을 1 이상의 정수로 검증한다.
 *
 * 백스페이스로 빈 칸을 만들거나 0 을 입력하는 도중에 바로 삭제 요청이 나가는 버그를 막기 위해
 * 입력 완료 시점(blur/Enter)에만 이 함수로 커밋 여부를 결정한다.
 *
 * @author antigravity
 * @since 2026-12-25
 * @see {@link https://github.com/lee-dohyun/product.front/issues/116}
 */
export function parseQuantityDraft(raw: string): number | null {
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  const parsed = Number(trimmed);
  if (!Number.isSafeInteger(parsed) || parsed < 1) return null;
  return parsed;
}

/**
 * 헤더 장바구니 배지(posselect-shell) 등이 즉시 갱신되도록 변경 이벤트를 발신한다.
 *
 * @author antigravity
 * @since 2026-12-25
 * @see {@link https://github.com/lee-dohyun/product.front/issues/116}
 */
export function emitCartChange(): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent("posselect:cart-change"));
}
