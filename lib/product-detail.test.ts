import { describe, expect, it } from "vitest";
import {
  buildLoginRedirectUrl,
  buildShippingSummary,
  computeDiscountPercent,
  filterRelatedProducts,
  formatOptionValueLabel,
  sortProductImages,
} from "./product-detail";
import type { Option, Variant } from "./variant-matching";
import type { PublicPolicy } from "./product-notice";

const basePolicy: PublicPolicy = {
  kcCertType: null,
  kcCertNumber: null,
  shippingFeeType: null,
  shippingFee: null,
  freeShippingThreshold: null,
  shippingLeadDays: null,
  jejuExtraFee: null,
  islandExtraFee: null,
  returnShippingFee: null,
  exchangeShippingFee: null,
  returnAddress: null,
  saleStartAt: null,
  saleEndAt: null,
  maxPurchaseQuantity: null,
};

describe("sortProductImages", () => {
  it("sortOrder 오름차순(동률이면 id 오름차순)으로 정렬하고 원본을 변형하지 않는다", () => {
    const images = [
      { id: 3, imageUrl: "c.jpg", sortOrder: 2 },
      { id: 2, imageUrl: "b.jpg", sortOrder: 0 },
      { id: 1, imageUrl: "a.jpg", sortOrder: 0 },
    ];
    expect(sortProductImages(images).map((i) => i.imageUrl)).toEqual(["a.jpg", "b.jpg", "c.jpg"]);
    expect(images[0].imageUrl).toBe("c.jpg");
  });
});

describe("computeDiscountPercent", () => {
  it("정가가 판매가보다 높을 때만 정수 할인율을 반환한다", () => {
    expect(computeDiscountPercent(10000, 7500)).toBe(25);
    expect(computeDiscountPercent(10000, 10000)).toBeNull();
    expect(computeDiscountPercent(8000, 10000)).toBeNull();
    expect(computeDiscountPercent(null, 10000)).toBeNull();
    expect(computeDiscountPercent(undefined, 10000)).toBeNull();
  });
});

describe("formatOptionValueLabel", () => {
  const options: Option[] = [
    { id: 1, name: "색상", values: [{ id: 10, value: "블랙" }, { id: 11, value: "화이트" }] },
    { id: 2, name: "용량", values: [{ id: 20, value: "64GB" }, { id: 21, value: "128GB" }] },
  ];
  const variants: Variant[] = [
    {
      id: 1, sku: null, price: 10000, active: true, stockQuantity: 5,
      optionValues: [
        { optionId: 1, optionName: "색상", valueId: 10, value: "블랙" },
        { optionId: 2, optionName: "용량", valueId: 20, value: "64GB" },
      ],
    },
    {
      id: 2, sku: null, price: 13000, active: true, stockQuantity: 0,
      optionValues: [
        { optionId: 1, optionName: "색상", valueId: 10, value: "블랙" },
        { optionId: 2, optionName: "용량", valueId: 21, value: "128GB" },
      ],
    },
  ];

  it("가격 차액과 품절 상태를 라벨에 붙인다", () => {
    expect(formatOptionValueLabel(options[1], options[1].values[0], options, variants, { 1: 10, 2: 20 }, 10000)).toBe("64GB");
    expect(formatOptionValueLabel(options[1], options[1].values[1], options, variants, { 1: 10, 2: 20 }, 10000)).toBe("128GB (+3,000원) (품절)");
  });
});

describe("buildShippingSummary", () => {
  it("무료/조건부/유료 배송비와 출고 소요일 요약을 만든다", () => {
    expect(buildShippingSummary(null)).toEqual({ fee: null, leadTime: null });
    expect(buildShippingSummary({ ...basePolicy, shippingFeeType: "FREE", shippingLeadDays: 2 })).toEqual({
      fee: "무료배송",
      leadTime: "결제 후 2영업일 이내 출고",
    });
    expect(buildShippingSummary({
      ...basePolicy, shippingFeeType: "CONDITIONAL", shippingFee: 3000, freeShippingThreshold: 50000,
    })).toEqual({
      fee: "배송비 3,000원 (50,000원 이상 무료)",
      leadTime: null,
    });
  });
});

describe("buildLoginRedirectUrl / filterRelatedProducts", () => {
  it("redirect_uri 를 인코딩해 로그인 URL 을 만든다", () => {
    expect(buildLoginRedirectUrl("https://product.posselect.com/products/7?a=1&b=2")).toBe(
      "https://customer.posselect.com/login?redirect_uri=https%3A%2F%2Fproduct.posselect.com%2Fproducts%2F7%3Fa%3D1%26b%3D2",
    );
  });

  it("현재 상품을 제외하고 최대 개수만큼 반환한다", () => {
    expect(filterRelatedProducts([{ id: 1 }, { id: 2 }, { id: 3 }, { id: 4 }], 2, 2).map((p) => p.id)).toEqual([1, 3]);
  });
});
