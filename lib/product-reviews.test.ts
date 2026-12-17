import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createProductReview,
  fetchEligibleReviewItems,
  formatRatingAvg,
  formatReviewAuthor,
  formatReviewDate,
  ProductReviewError,
  renderStars,
  reportProductReview,
  reviewCreateErrorMessage,
  reviewReportErrorMessage,
} from "./product-reviews";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("product-reviews helpers", () => {
  it("작성자 표시명이 없으면 '구매자'를 반환한다", () => {
    expect(formatReviewAuthor(null)).toBe("구매자");
    expect(formatReviewAuthor("   ")).toBe("구매자");
    expect(formatReviewAuthor("홍길동")).toBe("홍길동");
  });

  it("평균 별점과 별 문자열을 형식에 맞게 반환한다", () => {
    expect(formatRatingAvg(null)).toBe("0.0");
    expect(formatRatingAvg(4.25)).toBe("4.3");
    expect(renderStars(4)).toBe("★★★★☆");
    expect(renderStars(0)).toBe("☆☆☆☆☆");
  });

  it("날짜가 없거나 잘못된 문자열이면 빈 문자열을 반환한다", () => {
    expect(formatReviewDate(null)).toBe("");
    expect(formatReviewDate("not-a-date")).toBe("");
    expect(formatReviewDate("2026-12-17T00:00:00Z")).not.toBe("");
  });

  it("리뷰 등록/신고 오류 상태별 안내 문구를 반환한다", () => {
    expect(reviewCreateErrorMessage(409, "")).toBe("이미 이 주문 상품에 대한 리뷰를 작성했습니다.");
    expect(reviewCreateErrorMessage(403, "")).toBe("배송 완료된 본인 주문 상품만 리뷰를 작성할 수 있습니다.");
    expect(reviewCreateErrorMessage(400, JSON.stringify({ message: "내용은 필수입니다." }))).toBe("내용은 필수입니다.");
    expect(reviewCreateErrorMessage(500, "internal")).toBe("리뷰를 등록하지 못했습니다. 잠시 후 다시 시도해 주세요.");
    expect(reviewReportErrorMessage(401, "")).toBe("로그인이 필요합니다.");
    expect(reviewReportErrorMessage(400, "")).toBe("신고 사유를 입력해 주세요.");
  });
});

describe("product-reviews API client", () => {
  it("비로그인(401)이면 eligible 조회에서 예외를 던지지 않고 authenticated=false를 반환한다", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        status: 401,
        ok: false,
      })) as unknown as typeof fetch,
    );

    const res = await fetchEligibleReviewItems(10);
    expect(res).toEqual({ authenticated: false, items: [] });
  });

  it("리뷰 등록 시 409면 ProductReviewError(409)를 던진다", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        status: 409,
        ok: false,
        text: async () => "",
      })) as unknown as typeof fetch,
    );

    await expect(
      createProductReview(10, { orderItemId: 100, rating: 5, content: "좋아요" }),
    ).rejects.toMatchObject({
      name: "ProductReviewError",
      status: 409,
      message: "이미 이 주문 상품에 대한 리뷰를 작성했습니다.",
    } satisfies Partial<ProductReviewError>);
  });

  it("리뷰 신고 시 응답을 반환한다", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        status: 200,
        ok: true,
        json: async () => ({ reviewId: 5, reportCount: 1, alreadyReported: false }),
      })) as unknown as typeof fetch,
    );

    const res = await reportProductReview(5, "광고성 글");
    expect(res).toEqual({ reviewId: 5, reportCount: 1, alreadyReported: false });
  });
});
