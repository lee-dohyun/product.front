/**
 * 상품 리뷰 API 클라이언트 및 표시 헬퍼 (gateway#333)
 *
 * 상품 상세 페이지에서 리뷰 목록 조회, 작성 가능 주문 조회, 리뷰 등록, 리뷰 신고를
 * 동일 출처 `/api/**` 경로로 호출한다. 게이트웨이가 `product-api` 로 프록시하며,
 * 로그인 여부는 쿠키 기반 `X-User-Id` 헤더 주입으로 결정된다.
 *
 * @author leedohyun
 * @since 2026-12-17
 * @see {@link https://github.com/lee-dohyun/gateway/issues/333}
 */
import { serverTime } from "@/lib/order-display";

export const REVIEW_PAGE_SIZE = 20;
export const REVIEW_CONTENT_MAX_LENGTH = 2000;
export const REPORT_REASON_MAX_LENGTH = 500;

/** 백엔드 공개 리뷰 단건 응답. */
export type ProductReview = {
  id: number;
  productId: number;
  orderId: number;
  orderItemId: number;
  authorDisplayName: string | null;
  rating: number;
  content: string;
  status: string;
  reportCount: number;
  createdAt: string;
  updatedAt: string;
  helpfulCount?: number;
  helpfulByMe?: boolean;
  mine?: boolean;
  replyContent?: string | null;
  replyAuthorType?: "ADMIN" | "SELLER" | string | null;
  repliedAt?: string | null;
  replyUpdatedAt?: string | null;
};

/** 리뷰 도움이 돼요 응답. */
export type HelpfulVoteResponse = {
  reviewId: number;
  helpfulCount: number;
  helpfulByMe: boolean;
};

/** 백엔드 상품 리뷰 페이지 응답 (`GET /api/products/{productId}/reviews`). */
export type ProductReviewPage = {
  productId: number;
  ratingAvg: number | null;
  reviewCount: number;
  totalElements: number;
  page: number;
  size: number;
  items: ProductReview[];
};

/** 리뷰 작성 가능한 배송 완료 주문 상품 (`GET /api/products/{productId}/reviews/eligible`). */
export type EligibleReviewOrderItem = {
  orderId: number;
  orderItemId: number;
  productId: number;
  variantId: number | null;
  deliveredAt: string | null;
  createdAt: string;
};

/** 리뷰 신고 응답 (`POST /api/reviews/{reviewId}/report`). */
export type ReportReviewResponse = {
  reviewId: number;
  reportCount: number;
  alreadyReported: boolean;
};

/**
 * 리뷰 API 오류. HTTP 상태 코드를 보관해 화면이 401/403/409/400을 구분해 안내할 수 있게 한다.
 *
 * @author leedohyun
 * @since 2026-12-17
 * @see {@link https://github.com/lee-dohyun/gateway/issues/333}
 */
export class ProductReviewError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = "ProductReviewError";
    this.status = status;
  }
}

/** 작성자 표시명이 비어 있으면 기본 문구("구매자")로 대체한다. */
export function formatReviewAuthor(authorDisplayName: string | null | undefined): string {
  const trimmed = authorDisplayName?.trim();
  return trimmed && trimmed.length > 0 ? trimmed : "구매자";
}

/** 서버 시각 문자열을 한국 날짜 형식(YYYY. M. D.)으로 변환한다. */
export function formatReviewDate(iso: string | null | undefined): string {
  if (!iso) return "";
  const date = serverTime(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString("ko-KR");
}

/** 평균 별점을 소수 첫째 자리 문자열로 변환한다. 리뷰가 없으면 "0.0". */
export function formatRatingAvg(ratingAvg: number | null | undefined): string {
  if (ratingAvg === null || ratingAvg === undefined || Number.isNaN(ratingAvg)) {
    return "0.0";
  }
  return ratingAvg.toFixed(1);
}

/** 1~5 별점을 시각적 별 문자열(★/☆)로 변환한다. */
export function renderStars(rating: number): string {
  const clamped = Math.max(0, Math.min(5, Math.round(rating)));
  return "★".repeat(clamped) + "☆".repeat(5 - clamped);
}

function parseServerMessage(body: string): string | null {
  const text = body.trim();
  if (!text || text.startsWith("<")) return null;
  if (text.startsWith("{")) {
    try {
      const parsed = JSON.parse(text) as { message?: unknown };
      if (typeof parsed.message === "string" && parsed.message.trim().length > 0 && parsed.message.length <= 200) {
        return parsed.message.trim();
      }
    } catch {
      return null;
    }
    return null;
  }
  return text.length <= 200 ? text : null;
}

/** 리뷰 등록 실패 응답을 사용자 안내 문구로 변환한다. */
export function reviewCreateErrorMessage(status: number, body: string): string {
  if (status === 409) {
    return parseServerMessage(body) ?? "이미 이 주문 상품에 대한 리뷰를 작성했습니다.";
  }
  if (status === 403) {
    return parseServerMessage(body) ?? "배송 완료된 본인 주문 상품만 리뷰를 작성할 수 있습니다.";
  }
  if (status === 401) {
    return "로그인이 필요합니다.";
  }
  if (status === 400) {
    return parseServerMessage(body) ?? "별점(1~5점)과 리뷰 내용(1~2,000자)을 확인해 주세요.";
  }
  return "리뷰를 등록하지 못했습니다. 잠시 후 다시 시도해 주세요.";
}

/** 리뷰 신고 실패 응답을 사용자 안내 문구로 변환한다. */
export function reviewReportErrorMessage(status: number, body: string): string {
  if (status === 401) {
    return "로그인이 필요합니다.";
  }
  if (status === 400) {
    return parseServerMessage(body) ?? "신고 사유를 입력해 주세요.";
  }
  return "신고를 접수하지 못했습니다. 잠시 후 다시 시도해 주세요.";
}

/**
 * 공개 상품 리뷰 목록을 페이지 단위로 조회한다.
 *
 * @author leedohyun
 * @since 2026-12-17
 * @see {@link https://github.com/lee-dohyun/gateway/issues/333}
 */
export async function fetchProductReviews(
  productId: number | string,
  page = 0,
  size = REVIEW_PAGE_SIZE,
): Promise<ProductReviewPage> {
  const res = await fetch(`/api/products/${productId}/reviews?page=${page}&size=${size}`, {
    credentials: "include",
  });
  if (!res.ok) {
    throw new ProductReviewError(res.status, "리뷰를 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.");
  }
  return (await res.json()) as ProductReviewPage;
}

/**
 * 로그인 사용자가 이 상품에 대해 리뷰를 작성할 수 있는 주문 상품 목록을 조회한다.
 * 비로그인(401)은 정상 흐름이므로 예외를 던지지 않고 `authenticated: false` 로 돌려준다.
 *
 * @author leedohyun
 * @since 2026-12-17
 * @see {@link https://github.com/lee-dohyun/gateway/issues/333}
 */
export async function fetchEligibleReviewItems(
  productId: number | string,
): Promise<{ authenticated: boolean; items: EligibleReviewOrderItem[] }> {
  const res = await fetch(`/api/products/${productId}/reviews/eligible`, {
    credentials: "include",
  });
  if (res.status === 401) {
    return { authenticated: false, items: [] };
  }
  if (!res.ok) {
    return { authenticated: false, items: [] };
  }
  const items = (await res.json()) as EligibleReviewOrderItem[];
  return { authenticated: true, items };
}

/**
 * 상품 리뷰를 등록한다.
 *
 * @author leedohyun
 * @since 2026-12-17
 * @see {@link https://github.com/lee-dohyun/gateway/issues/333}
 */
export async function createProductReview(
  productId: number | string,
  payload: { orderItemId: number; rating: number; content: string },
): Promise<ProductReview> {
  const res = await fetch(`/api/products/${productId}/reviews`, {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new ProductReviewError(res.status, reviewCreateErrorMessage(res.status, body));
  }
  return (await res.json()) as ProductReview;
}

/**
 * 부적절한 리뷰를 신고한다.
 *
 * @author leedohyun
 * @since 2026-12-17
 * @see {@link https://github.com/lee-dohyun/gateway/issues/333}
 */
export async function reportProductReview(
  reviewId: number,
  reason: string,
): Promise<ReportReviewResponse> {
  const res = await fetch(`/api/reviews/${reviewId}/report`, {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ reason }),
  });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new ProductReviewError(res.status, reviewReportErrorMessage(res.status, body));
  }
  return (await res.json()) as ReportReviewResponse;
}

/** 본인 리뷰를 수정한다 (`PUT /api/reviews/{reviewId}`, gateway#465). */
export async function updateProductReview(
  reviewId: number,
  payload: { rating: number; content: string },
): Promise<ProductReview> {
  const res = await fetch(`/api/reviews/${reviewId}`, {
    method: "PUT",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new ProductReviewError(
      res.status,
      parseServerMessage(body) ?? "리뷰 수정에 실패했습니다. 잠시 후 다시 시도해 주세요.",
    );
  }
  return (await res.json()) as ProductReview;
}

/** 리뷰 도움이 돼요 투표/취소 (`POST`/`DELETE /api/reviews/{reviewId}/helpful`, gateway#465). */
export async function toggleReviewHelpful(
  reviewId: number,
  currentlyVoted: boolean,
): Promise<HelpfulVoteResponse> {
  const res = await fetch(`/api/reviews/${reviewId}/helpful`, {
    method: currentlyVoted ? "DELETE" : "POST",
    credentials: "include",
  });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new ProductReviewError(
      res.status,
      res.status === 401
        ? "로그인이 필요합니다."
        : (parseServerMessage(body) ?? "도움이 돼요 처리에 실패했습니다."),
    );
  }
  return (await res.json()) as HelpfulVoteResponse;
}
