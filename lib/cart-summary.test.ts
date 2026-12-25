import { describe, expect, it, vi } from "vitest";
import {
  cartSubtotalForItems,
  cartSummary,
  emitCartChange,
  isCartItemUnavailable,
  parseQuantityDraft,
} from "./cart-summary";

describe("cartSummary", () => {
  it("할인도 배송비도 없으면 합계 한 줄만 — 기존 화면 그대로", () => {
    expect(cartSummary({ totalPrice: 20000 }, 0)).toEqual({
      itemTotal: 20000, discount: 0, shippingFee: 0, payable: 20000, breakdown: false,
    });
  });

  it("배송비가 있으면 결제 예정 금액에 더하고 내역을 펼친다", () => {
    expect(cartSummary({ totalPrice: 20000, shippingFee: 3000 }, 0)).toEqual({
      itemTotal: 20000, discount: 0, shippingFee: 3000, payable: 23000, breakdown: true,
    });
  });

  it("등급 할인은 상품 합계에서만 빼고 배송비는 그대로 더한다", () => {
    expect(cartSummary({ totalPrice: 20000, shippingFee: 3000 }, 1000)).toEqual({
      itemTotal: 20000, discount: 1000, shippingFee: 3000, payable: 22000, breakdown: true,
    });
  });

  it("배송비 필드가 없는 응답(배포 순서상 옛 product.api)은 0원으로 본다", () => {
    expect(cartSummary({ totalPrice: 20000, shippingFee: undefined }, 500).payable).toBe(19500);
  });
});

describe("cart helpers (product.front#116)", () => {
  it("isCartItemUnavailable: available=false 또는 stockQuantity<=0 이면 구매 불가", () => {
    expect(isCartItemUnavailable({ available: false })).toBe(true);
    expect(isCartItemUnavailable({ stockQuantity: 0 })).toBe(true);
    expect(isCartItemUnavailable({ stockQuantity: -1 })).toBe(true);
    expect(isCartItemUnavailable({ available: true, stockQuantity: 3 })).toBe(false);
    expect(isCartItemUnavailable({})).toBe(false);
  });

  it("cartSubtotalForItems: 단가 * 수량 합계", () => {
    expect(cartSubtotalForItems([
      { price: 10000, quantity: 2 },
      { price: 3500, quantity: 3 },
    ])).toBe(30500);
    expect(cartSubtotalForItems([])).toBe(0);
  });

  it("parseQuantityDraft: 빈 칸·0·문자·음수는 거부하고 1 이상 정수만 허용", () => {
    expect(parseQuantityDraft("")).toBeNull();
    expect(parseQuantityDraft("0")).toBeNull();
    expect(parseQuantityDraft("-2")).toBeNull();
    expect(parseQuantityDraft("1.5")).toBeNull();
    expect(parseQuantityDraft("abc")).toBeNull();
    expect(parseQuantityDraft(" 3 ")).toBe(3);
  });

  it("emitCartChange: posselect:cart-change 커스텀 이벤트를 발신한다", () => {
    const handler = vi.fn();
    window.addEventListener("posselect:cart-change", handler);
    emitCartChange();
    window.removeEventListener("posselect:cart-change", handler);
    expect(handler).toHaveBeenCalledTimes(1);
  });
});
