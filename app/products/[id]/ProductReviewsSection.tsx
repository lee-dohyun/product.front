"use client";

import { useCallback, useEffect, useState } from "react";
import { Button, Tag } from "@posselect/ui";
import { buildLoginRedirectUrl } from "@/lib/product-detail";
import {
  createProductReview,
  fetchEligibleReviewItems,
  fetchProductReviews,
  formatRatingAvg,
  formatReviewAuthor,
  formatReviewDate,
  ProductReviewError,
  renderStars,
  REPORT_REASON_MAX_LENGTH,
  reportProductReview,
  REVIEW_CONTENT_MAX_LENGTH,
  REVIEW_PAGE_SIZE,
  toggleReviewHelpful,
  updateProductReview,
  type EligibleReviewOrderItem,
  type ProductReview,
  type ProductReviewPage,
} from "@/lib/product-reviews";

const STAR_VALUES = [1, 2, 3, 4, 5] as const;

type ReportFeedback = {
  kind: "success" | "error";
  message: string;
};

/**
 * 상품 리뷰 섹션 컴포넌트 (gateway#333)
 *
 * 상품 상세 페이지 하단에 평균 별점·총 리뷰 수, 공개 리뷰 목록(페이지네이션·신고),
 * 그리고 배송 완료된 본인 주문 상품이 있을 때 노출되는 리뷰 작성 폼을 제공한다.
 * 비로그인(`hasSession=false`)이면 `/reviews/eligible` 을 호출하지 않고 공개 리뷰만 보여준다(product.front#92).
 * 화면을 연 뒤 세션이 만료된 경우의 401 은 오류 없이 무시한다.
 *
 * @author leedohyun
 * @since 2026-12-17
 * @see {@link https://github.com/lee-dohyun/gateway/issues/333}
 */
export default function ProductReviewsSection({
  productId,
  hasSession,
}: Readonly<{ productId: number | string; hasSession: boolean }>) {
  const [reviewPage, setReviewPage] = useState<ProductReviewPage | null>(null);
  const [page, setPage] = useState(0);
  const [refreshTick, setRefreshTick] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [authenticated, setAuthenticated] = useState(false);
  const [eligibleItems, setEligibleItems] = useState<EligibleReviewOrderItem[]>([]);

  useEffect(() => {
    let cancelled = false;
    fetchProductReviews(productId, page, REVIEW_PAGE_SIZE)
      .then((data) => {
        if (cancelled) return;
        setReviewPage(data);
        setLoadError(null);
      })
      .catch((e: unknown) => {
        if (cancelled) return;
        setLoadError(
          e instanceof ProductReviewError ? e.message : "리뷰를 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.",
        );
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [productId, page, refreshTick]);

  useEffect(() => {
    if (!hasSession) return;
    let cancelled = false;
    fetchEligibleReviewItems(productId)
      .then((result) => {
        if (cancelled) return;
        setAuthenticated(result.authenticated);
        setEligibleItems(result.items);
      })
      .catch(() => {
        if (cancelled) return;
        setAuthenticated(false);
        setEligibleItems([]);
      });
    return () => {
      cancelled = true;
    };
  }, [productId, hasSession, refreshTick]);

  const handleReviewCreated = useCallback(() => {
    setLoading(true);
    setLoadError(null);
    setPage(0);
    setRefreshTick((t) => t + 1);
  }, []);

  const handleRetry = () => {
    setLoading(true);
    setLoadError(null);
    setRefreshTick((t) => t + 1);
  };

  const handlePageChange = (nextPage: number) => {
    setLoading(true);
    setLoadError(null);
    setPage(nextPage);
  };

  const totalCount = reviewPage?.totalElements ?? reviewPage?.reviewCount ?? 0;
  const pageSize = reviewPage?.size || REVIEW_PAGE_SIZE;
  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
  const items = reviewPage?.items ?? [];

  return (
    <section
      className="mt-8 pt-6"
      style={{ borderTop: "1px solid var(--color-divider)" }}
      aria-labelledby="product-reviews-heading"
    >
      <div className="flex items-baseline justify-between flex-wrap gap-2 mb-4">
        <h2 id="product-reviews-heading" className="heading-md m-0">
          상품 리뷰
        </h2>
        {reviewPage && (
          <div className="flex items-center gap-2 text-sm" role="group" aria-label="리뷰 요약">
            <span style={{ color: "var(--color-warning)", fontWeight: 700 }}>
              ★ {formatRatingAvg(reviewPage.ratingAvg)}
            </span>
            <span className="text-muted">총 {totalCount.toLocaleString("ko-KR")}개</span>
          </div>
        )}
      </div>

      {eligibleItems.length > 0 && (
        <ReviewWriteForm
          productId={productId}
          eligibleItems={eligibleItems}
          onCreated={handleReviewCreated}
        />
      )}

      {loading && (
        <p className="text-sm text-muted" role="status" aria-live="polite">
          리뷰를 불러오는 중입니다...
        </p>
      )}

      {!loading && loadError && (
        <div role="alert" className="mb-4">
          <Tag variant="danger">{loadError}</Tag>
          <div className="mt-2">
            <Button type="button" variant="secondary" onClick={handleRetry}>
              다시 시도
            </Button>
          </div>
        </div>
      )}

      {!loading && !loadError && items.length === 0 && (
        <p className="text-sm text-muted">아직 작성된 리뷰가 없습니다.</p>
      )}

      {!loading && !loadError && items.length > 0 && (
        <>
          <ul style={{ listStyle: "none", padding: 0, margin: 0 }}>
            {items.map((review) => (
              <ReviewListItem
                key={review.id}
                review={review}
                hasSession={hasSession}
                canReport={authenticated}
                onUpdated={handleReviewCreated}
              />
            ))}
          </ul>

          {totalPages > 1 && (
            <nav
              aria-label="리뷰 페이지 이동"
              className="flex items-center justify-center gap-3 mt-4"
            >
              <Button
                type="button"
                variant="secondary"
                disabled={page <= 0}
                onClick={() => handlePageChange(Math.max(0, page - 1))}
              >
                이전
              </Button>
              <span className="text-sm text-muted">
                {page + 1} / {totalPages}
              </span>
              <Button
                type="button"
                variant="secondary"
                disabled={page + 1 >= totalPages}
                onClick={() => handlePageChange(page + 1)}
              >
                다음
              </Button>
            </nav>
          )}
        </>
      )}
    </section>
  );
}

/**
 * 배송 완료된 본인 주문 상품에 대한 리뷰 작성 폼.
 *
 * @author leedohyun
 * @since 2026-12-17
 * @see {@link https://github.com/lee-dohyun/gateway/issues/333}
 */
function ReviewWriteForm({
  productId,
  eligibleItems,
  onCreated,
}: Readonly<{
  productId: number | string;
  eligibleItems: EligibleReviewOrderItem[];
  onCreated: () => void;
}>) {
  const [selectedOrderItemId, setSelectedOrderItemId] = useState<number>(eligibleItems[0].orderItemId);
  const [rating, setRating] = useState<number | null>(null);
  const [content, setContent] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const effectiveOrderItemId = eligibleItems.some((item) => item.orderItemId === selectedOrderItemId)
    ? selectedOrderItemId
    : eligibleItems[0].orderItemId;

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const trimmed = content.trim();
    if (!trimmed || rating === null || submitting) return;

    setSubmitting(true);
    setError(null);
    setSuccess(null);
    try {
      await createProductReview(productId, {
        orderItemId: effectiveOrderItemId,
        rating,
        content: trimmed,
      });
      setContent("");
      setRating(null);
      setSuccess("리뷰가 등록되었습니다.");
      onCreated();
    } catch (err) {
      setError(
        err instanceof ProductReviewError
          ? err.message
          : "리뷰를 등록하지 못했습니다. 잠시 후 다시 시도해 주세요.",
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form
      onSubmit={(e) => void handleSubmit(e)}
      className="mb-6"
      style={{
        background: "var(--color-surface)",
        border: "1px solid var(--color-divider)",
        borderRadius: "var(--radius-sm)",
        padding: "var(--space-4)",
      }}
    >
      <h3 className="mt-0 mb-3" style={{ fontSize: 20 }}>리뷰 작성</h3>

      {eligibleItems.length > 1 && (
        <div className="mb-3">
          <label htmlFor="review-order-item" className="block text-sm mb-1">
            작성할 주문 상품
          </label>
          <select
            id="review-order-item"
            className="input"
            value={effectiveOrderItemId}
            onChange={(e) => setSelectedOrderItemId(Number(e.target.value))}
            disabled={submitting}
          >
            {eligibleItems.map((item) => {
              const dateLabel = formatReviewDate(item.deliveredAt ?? item.createdAt);
              return (
                <option key={item.orderItemId} value={item.orderItemId}>
                  주문 #{item.orderId}
                  {dateLabel ? ` (${dateLabel})` : ""}
                </option>
              );
            })}
          </select>
        </div>
      )}

      <div className="mb-3">
        <div className="text-sm mb-1">별점</div>
        <div className="flex items-center gap-1" role="group" aria-label="별점 선택" aria-describedby="review-rating-hint">
          {STAR_VALUES.map((star) => (
            <button
              key={star}
              type="button"
              aria-label={`${star}점`}
              aria-pressed={rating === star}
              disabled={submitting}
              onClick={() => setRating(star)}
              style={{
                background: "transparent",
                border: "none",
                cursor: submitting ? "default" : "pointer",
                fontSize: "1.25rem",
                color: star <= (rating ?? 0) ? "var(--color-warning)" : "var(--color-neutral-700)",
                padding: "var(--space-1)",
                lineHeight: 1,
              }}
            >
              {star <= (rating ?? 0) ? "★" : "☆"}
            </button>
          ))}
          <span id="review-rating-hint" className="text-sm text-muted ml-1">
            {rating === null ? "별점을 골라야 등록할 수 있습니다." : `${rating}점`}
          </span>
        </div>
      </div>

      <div className="mb-3">
        <label htmlFor="review-content" className="block text-sm mb-1">
          리뷰 내용
        </label>
        <textarea
          id="review-content"
          className="input"
          rows={4}
          maxLength={REVIEW_CONTENT_MAX_LENGTH}
          value={content}
          onChange={(e) => setContent(e.target.value)}
          placeholder="상품 사용 후기를 남겨 주세요. (최대 2,000자)"
          disabled={submitting}
          style={{ width: "100%", resize: "vertical" }}
        />
        <div className="text-xs text-muted mt-1 text-right">
          {content.length} / {REVIEW_CONTENT_MAX_LENGTH.toLocaleString("ko-KR")}
        </div>
      </div>

      {error && (
        <p role="alert" className="text-sm mb-2" style={{ color: "var(--color-danger)" }}>
          {error}
        </p>
      )}
      {success && (
        <p role="status" className="text-sm mb-2" style={{ color: "var(--color-success)" }}>
          {success}
        </p>
      )}

      <Button type="submit" variant="primary" disabled={submitting || rating === null || content.trim().length === 0}>
        {submitting ? "등록 중..." : "리뷰 등록"}
      </Button>
    </form>
  );
}

/**
 * 개별 리뷰 항목과 인라인 신고 폼.
 *
 * @author leedohyun
 * @since 2026-12-17
 * @see {@link https://github.com/lee-dohyun/gateway/issues/333}
 */
function ReviewListItem({
  review,
  hasSession,
  canReport,
  onUpdated,
}: Readonly<{
  review: ProductReview;
  hasSession: boolean;
  canReport: boolean;
  onUpdated: () => void;
}>) {
  const [reportOpen, setReportOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [reporting, setReporting] = useState(false);
  const [feedback, setFeedback] = useState<ReportFeedback | null>(null);

  const [helpfulCount, setHelpfulCount] = useState(review.helpfulCount ?? 0);
  const [helpfulByMe, setHelpfulByMe] = useState(review.helpfulByMe === true);
  const [voting, setVoting] = useState(false);

  const [editing, setEditing] = useState(false);
  const [editRating, setEditRating] = useState(review.rating);
  const [editContent, setEditContent] = useState(review.content);
  const [savingEdit, setSavingEdit] = useState(false);

  const handleToggleHelpful = async () => {
    if (voting) return;
    if (!hasSession) {
      window.location.assign(buildLoginRedirectUrl(window.location.href));
      return;
    }
    setVoting(true);
    setFeedback(null);
    try {
      const res = await toggleReviewHelpful(review.id, helpfulByMe);
      setHelpfulCount(res.helpfulCount);
      setHelpfulByMe(res.helpfulByMe);
    } catch (err) {
      if (err instanceof ProductReviewError && err.status === 401) {
        window.location.assign(buildLoginRedirectUrl(window.location.href));
        return;
      }
      setFeedback({
        kind: "error",
        message: err instanceof ProductReviewError ? err.message : "도움이 돼요 처리에 실패했습니다.",
      });
    } finally {
      setVoting(false);
    }
  };

  const handleEditSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const trimmed = editContent.trim();
    if (trimmed.length < 10) {
      setFeedback({ kind: "error", message: "리뷰 내용은 10자 이상 입력해 주세요." });
      return;
    }
    setSavingEdit(true);
    setFeedback(null);
    try {
      await updateProductReview(review.id, { rating: editRating, content: trimmed });
      setEditing(false);
      setFeedback({ kind: "success", message: "리뷰를 수정했습니다." });
      onUpdated();
    } catch (err) {
      setFeedback({
        kind: "error",
        message: err instanceof ProductReviewError ? err.message : "리뷰 수정에 실패했습니다.",
      });
    } finally {
      setSavingEdit(false);
    }
  };

  const handleReportSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const trimmed = reason.trim();
    if (!trimmed || reporting) return;

    setReporting(true);
    setFeedback(null);
    try {
      const res = await reportProductReview(review.id, trimmed);
      setFeedback({
        kind: "success",
        message: res.alreadyReported ? "이미 신고한 리뷰입니다." : "신고가 접수되었습니다.",
      });
      setReportOpen(false);
      setReason("");
    } catch (err) {
      setFeedback({
        kind: "error",
        message:
          err instanceof ProductReviewError
            ? err.message
            : "신고를 접수하지 못했습니다. 잠시 후 다시 시도해 주세요.",
      });
    } finally {
      setReporting(false);
    }
  };

  const createdDate = formatReviewDate(review.createdAt);

  return (
    <li
      style={{
        padding: "var(--space-3) 0",
        borderBottom: "1px solid var(--color-divider)",
      }}
    >
      <div className="flex items-center justify-between gap-2 mb-1 flex-wrap">
        <div className="flex items-center gap-2 text-sm" style={{ flex: "1 1 0", minWidth: 0 }}>
          <span
            role="img"
            aria-label={`별점 ${review.rating}점`}
            style={{ color: "var(--color-warning)", letterSpacing: "0.05em", flexShrink: 0 }}
          >
            {renderStars(review.rating)}
          </span>
          {/* 긴 이름이 날짜·신고 버튼을 밀어내지 않게 이름만 줄바꿈한다 (product.api#161) */}
          <strong style={{ minWidth: 0, overflowWrap: "anywhere" }}>
            {formatReviewAuthor(review.authorDisplayName)}
          </strong>
          {createdDate && (
            <span className="text-muted" style={{ flexShrink: 0, whiteSpace: "nowrap" }}>
              {createdDate}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          {review.mine && !editing && (
            <button
              type="button"
              onClick={() => {
                setEditing(true);
                setEditRating(review.rating);
                setEditContent(review.content);
                setFeedback(null);
              }}
              style={{
                background: "transparent",
                border: "none",
                color: "var(--color-accent)",
                cursor: "pointer",
                fontSize: "0.8rem",
                padding: "var(--space-1)",
              }}
            >
              수정
            </button>
          )}
          {canReport && !reportOpen && !review.mine && (
            <button
              type="button"
              onClick={() => {
                setReportOpen(true);
                setFeedback(null);
              }}
              style={{
                background: "transparent",
                border: "none",
                color: "var(--color-neutral-700)",
                cursor: "pointer",
                fontSize: "0.8rem",
                padding: "var(--space-1)",
              }}
            >
              신고
            </button>
          )}
        </div>
      </div>

      {editing ? (
        <form
          onSubmit={(e) => void handleEditSubmit(e)}
          className="mt-2 mb-2 p-3"
          style={{ background: "var(--color-surface)", border: "1px solid var(--color-divider)" }}
        >
          <div className="flex items-center gap-1 mb-2" role="group" aria-label="수정 별점 선택">
            {STAR_VALUES.map((star) => (
              <button
                key={star}
                type="button"
                aria-label={`수정 ${star}점`}
                aria-pressed={editRating === star}
                onClick={() => setEditRating(star)}
                style={{
                  background: "transparent",
                  border: "none",
                  cursor: "pointer",
                  fontSize: "1.1rem",
                  color: star <= editRating ? "var(--color-warning)" : "var(--color-neutral-700)",
                }}
              >
                {star <= editRating ? "★" : "☆"}
              </button>
            ))}
          </div>
          <textarea
            aria-label="수정 리뷰 내용"
            className="input"
            rows={3}
            maxLength={REVIEW_CONTENT_MAX_LENGTH}
            value={editContent}
            onChange={(e) => setEditContent(e.target.value)}
            disabled={savingEdit}
            style={{ width: "100%", resize: "vertical" }}
          />
          <div className="flex justify-end gap-2 mt-2">
            <Button type="button" variant="secondary" disabled={savingEdit} onClick={() => setEditing(false)}>
              취소
            </Button>
            <Button type="submit" variant="primary" disabled={savingEdit}>
              {savingEdit ? "저장 중..." : "저장"}
            </Button>
          </div>
        </form>
      ) : (
        <p className="whitespace-pre-wrap m-0 mb-2">{review.content}</p>
      )}

      {!review.mine && (
        <div className="mb-2">
          <button
            type="button"
            className="btn btn-secondary"
            aria-pressed={helpfulByMe}
            disabled={voting}
            onClick={() => void handleToggleHelpful()}
            style={{
              padding: "2px 10px",
              fontSize: "0.8rem",
              borderColor: helpfulByMe ? "var(--color-accent)" : undefined,
              color: helpfulByMe ? "var(--color-accent)" : undefined,
            }}
          >
            도움이 돼요 ({helpfulCount})
          </button>
        </div>
      )}

      {review.replyContent && (
        <div
          className="mt-2 mb-2 p-3 text-sm"
          style={{
            background: "var(--color-surface)",
            borderLeft: "2px solid var(--color-accent)",
          }}
        >
          <div className="flex items-center gap-2 mb-1">
            <strong>{review.replyAuthorType === "SELLER" ? "판매자 답글" : "관리자 답글"}</strong>
            {review.repliedAt && (
              <span className="text-xs text-muted">{formatReviewDate(review.repliedAt)}</span>
            )}
          </div>
          <p className="whitespace-pre-wrap m-0">{review.replyContent}</p>
        </div>
      )}

      {reportOpen && (
        <form
          onSubmit={(e) => void handleReportSubmit(e)}
          className="mt-2 p-3"
          style={{
            background: "var(--color-surface)",
            border: "1px solid var(--color-divider)",
            borderRadius: "var(--radius-sm)",
          }}
        >
          <label htmlFor={`report-reason-${review.id}`} className="block text-sm mb-1">
            신고 사유
          </label>
          <div className="flex gap-2 flex-wrap">
            <input
              id={`report-reason-${review.id}`}
              className="input"
              style={{ flex: 1, minWidth: "200px" }}
              maxLength={REPORT_REASON_MAX_LENGTH}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="신고 사유를 입력해 주세요."
              disabled={reporting}
            />
            <Button type="submit" variant="secondary" disabled={reporting || reason.trim().length === 0}>
              {reporting ? "접수 중..." : "신고 접수"}
            </Button>
            <Button
              type="button"
              variant="secondary"
              disabled={reporting}
              onClick={() => {
                setReportOpen(false);
                setReason("");
              }}
            >
              취소
            </Button>
          </div>
        </form>
      )}

      {feedback && (
        <p
          role={feedback.kind === "error" ? "alert" : "status"}
          className="text-sm mt-2 mb-0"
          style={{
            color: feedback.kind === "error" ? "var(--color-danger)" : "var(--color-success)",
          }}
        >
          {feedback.message}
        </p>
      )}
    </li>
  );
}
