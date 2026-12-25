/**
 * 상품 상세 화면(PDP) 순수 계산 헬퍼(product.front#116).
 *
 * 이미지 정렬, 할인율 파생, 옵션 라벨의 가격 차액/품절 표시, 상단 배송 요약, 로그인 리다이렉트 URL,
 * 연관 상품 필터링을 컴포넌트에서 분리해 단위 테스트가 가능하도록 한다.
 *
 * @author antigravity
 * @since 2026-12-25
 * @see {@link https://github.com/lee-dohyun/product.front/issues/116}
 */
import type { PublicPolicy } from "@/lib/product-notice";
import { findMatchingVariant, type Option, type OptionValue, type Variant } from "@/lib/variant-matching";

export type SortableImage = { id: number; imageUrl: string; sortOrder: number };

/**
 * 상품 이미지를 `sortOrder` 오름차순으로 정렬한 새 배열을 반환한다.
 *
 * @author antigravity
 * @since 2026-12-25
 * @see {@link https://github.com/lee-dohyun/product.front/issues/116}
 */
export function sortProductImages<T extends SortableImage>(images: ReadonlyArray<T>): T[] {
  return [...images].sort((a, b) => a.sortOrder - b.sortOrder || a.id - b.id);
}

/**
 * 정가와 판매가로 정수 할인율(%)을 파생한다. 정가가 없거나 판매가 이상으로 할인되지 않으면 null.
 *
 * 할인율은 저장하지 않고 정가/판매가로 매번 계산해 두 값이 갈라지지 않게 한다(product.api#28).
 *
 * @author antigravity
 * @since 2026-12-25
 * @see {@link https://github.com/lee-dohyun/product.front/issues/116}
 */
export function computeDiscountPercent(listPrice: number | null | undefined, price: number): number | null {
  if (listPrice == null || listPrice <= 0 || listPrice <= price) return null;
  const pct = Math.round(((listPrice - price) / listPrice) * 100);
  return pct > 0 ? pct : null;
}

/**
 * 옵션 `<select>` 의 각 항목 라벨에 가격 차액과 품절 여부를 덧붙인다.
 *
 * 다른 옵션이 모두 선택된 상태에서 조합되는 variant 가 있으면 그 가격·재고를 기준으로,
 * 없으면 해당 옵션값을 포함하는 variant 들의 전체 품절 여부만 보수적으로 판정한다.
 *
 * @author antigravity
 * @since 2026-12-25
 * @see {@link https://github.com/lee-dohyun/product.front/issues/116}
 */
export function formatOptionValueLabel(
  option: Option,
  value: OptionValue,
  options: ReadonlyArray<Option>,
  variants: ReadonlyArray<Variant>,
  selectedValues: Record<number, number>,
  basePrice: number,
): string {
  const candidate = { ...selectedValues, [option.id]: value.id };
  const exact = findMatchingVariant([...variants], [...options], candidate);
  let suffix = "";
  if (exact) {
    const diff = exact.price - basePrice;
    if (diff > 0) suffix += ` (+${diff.toLocaleString("ko-KR")}원)`;
    else if (diff < 0) suffix += ` (${diff.toLocaleString("ko-KR")}원)`;
    if (!exact.active || exact.stockQuantity <= 0) suffix += " (품절)";
    return `${value.value}${suffix}`;
  }
  const matchingAny = variants.filter((v) =>
    v.optionValues.some((ov) => ov.optionId === option.id && ov.valueId === value.id),
  );
  if (matchingAny.length > 0 && matchingAny.every((v) => !v.active || v.stockQuantity <= 0)) {
    suffix = " (품절)";
  }
  return `${value.value}${suffix}`;
}

/**
 * 상세 상단(above-the-fold)에 노출할 간결한 배송비·출고 소요일 요약 문구 배열.
 *
 * 정책이 없거나 배송 정보가 비어 있으면 빈 배열을 반환해 지어낸 문구가 보이지 않게 한다.
 *
 * @author antigravity
 * @since 2026-12-25
 * @see {@link https://github.com/lee-dohyun/product.front/issues/116}
 */
export function buildShippingSummary(policy: PublicPolicy | null): { fee: string | null; leadTime: string | null } {
  if (!policy) return { fee: null, leadTime: null };
  let fee: string | null = null;
  if (policy.shippingFeeType === "FREE") {
    fee = "무료배송";
  } else if (policy.shippingFeeType === "CONDITIONAL" && policy.shippingFee != null) {
    const threshold =
      policy.freeShippingThreshold != null
        ? ` (${Number(policy.freeShippingThreshold).toLocaleString("ko-KR")}원 이상 무료)`
        : "";
    fee = `배송비 ${Number(policy.shippingFee).toLocaleString("ko-KR")}원${threshold}`;
  } else if (policy.shippingFeeType === "PAID" && policy.shippingFee != null) {
    fee = `배송비 ${Number(policy.shippingFee).toLocaleString("ko-KR")}원`;
  }
  const leadTime =
    policy.shippingLeadDays != null ? `결제 후 ${policy.shippingLeadDays}영업일 이내 출고` : null;
  return { fee, leadTime };
}

/**
 * 로그인 후 현재 페이지로 되돌아오기 위한 customer.posselect.com 로그인 URL 생성.
 *
 * @author antigravity
 * @since 2026-12-25
 * @see {@link https://github.com/lee-dohyun/product.front/issues/116}
 */
export function buildLoginRedirectUrl(currentHref: string): string {
  return `https://customer.posselect.com/login?redirect_uri=${encodeURIComponent(currentHref)}`;
}

/**
 * 같은 카테고리 상품 목록에서 현재 상품을 제외하고 최대 `limit` 개를 반환한다.
 *
 * @author antigravity
 * @since 2026-12-25
 * @see {@link https://github.com/lee-dohyun/product.front/issues/116}
 */
export function filterRelatedProducts<T extends { id: number }>(
  items: ReadonlyArray<T>,
  currentProductId: number,
  limit = 8,
): T[] {
  return items.filter((item) => item.id !== currentProductId).slice(0, limit);
}
