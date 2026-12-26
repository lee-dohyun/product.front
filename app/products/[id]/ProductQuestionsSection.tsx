"use client";

import { useEffect, useState } from "react";
import { Button, Checkbox, Field, Input, Tag, Textarea } from "@posselect/ui";
import { buildLoginRedirectUrl } from "@/lib/product-detail";
import {
  createProductQuestion,
  deleteProductQuestion,
  fetchProductQuestions,
  formatQuestionDate,
  QUESTION_CONTENT_MAX_LENGTH,
  QUESTION_PAGE_SIZE,
  QUESTION_TITLE_MAX_LENGTH,
  questionAnswerRoleLabel,
  type ProductQuestion,
} from "@/lib/product-questions";

/**
 * 상품별 고객↔판매자/관리자 Q&A 게시판 섹션 (gateway#461).
 *
 * AI 카탈로그 추천(`ProductQa`)과 명확히 구분해 `#qna` 앵커로 배치한다.
 */
export default function ProductQuestionsSection({
  productId,
  hasSession,
}: Readonly<{ productId: number | string; hasSession: boolean }>) {
  const [items, setItems] = useState<ProductQuestion[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [page, setPage] = useState(0);
  const [refreshTick, setRefreshTick] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [formOpen, setFormOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [secret, setSecret] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetchProductQuestions(productId, page, QUESTION_PAGE_SIZE)
      .then((res) => {
        if (cancelled) return;
        setItems(res.items);
        setTotalCount(res.totalCount);
        setError(null);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : "상품 문의를 불러오지 못했습니다.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [productId, page, refreshTick]);

  const redirectToLogin = () => {
    window.location.assign(buildLoginRedirectUrl(window.location.href));
  };

  const handleOpenForm = () => {
    if (!hasSession) {
      redirectToLogin();
      return;
    }
    setFormOpen((v) => !v);
    setFormError(null);
    setFeedback(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedTitle = title.trim();
    const trimmedContent = content.trim();
    if (!trimmedTitle || !trimmedContent) {
      setFormError("제목과 내용을 모두 입력해 주세요.");
      return;
    }
    setSubmitting(true);
    setFormError(null);
    setFeedback(null);
    try {
      const res = await createProductQuestion(productId, {
        title: trimmedTitle,
        content: trimmedContent,
        secret,
      });
      if (res.status === 401) {
        redirectToLogin();
        return;
      }
      if (res.error) {
        setFormError(res.error);
        return;
      }
      setTitle("");
      setContent("");
      setSecret(false);
      setFormOpen(false);
      setFeedback("상품 문의가 등록되었습니다.");
      setPage(0);
      setLoading(true);
      setRefreshTick((t) => t + 1);
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (q: ProductQuestion) => {
    setDeletingId(q.id);
    setFeedback(null);
    setError(null);
    try {
      const res = await deleteProductQuestion(q.id);
      if (res.status === 401) {
        redirectToLogin();
        return;
      }
      if (!res.ok) {
        setError(res.error ?? "상품 문의를 삭제하지 못했습니다.");
        return;
      }
      setFeedback("상품 문의를 삭제했습니다.");
      setLoading(true);
      setRefreshTick((t) => t + 1);
    } finally {
      setDeletingId(null);
    }
  };

  const totalPages = Math.max(1, Math.ceil(totalCount / QUESTION_PAGE_SIZE));

  return (
    <section
      id="qna"
      className="mt-8 pt-6"
      style={{ borderTop: "1px solid var(--color-divider)" }}
      aria-labelledby="product-qna-heading"
    >
      <div className="flex items-center justify-between flex-wrap gap-2 mb-4">
        <div>
          <h2 id="product-qna-heading" className="heading-md m-0">
            상품 Q&amp;A (판매자·관리자 문의)
          </h2>
          <p className="text-xs text-muted m-0 mt-1">
            총 {totalCount.toLocaleString("ko-KR")}건
          </p>
        </div>
        <Button type="button" variant="secondary" onClick={handleOpenForm}>
          {formOpen ? "작성 닫기" : "상품 문의하기"}
        </Button>
      </div>

      {formOpen && (
        <form
          onSubmit={(e) => void handleSubmit(e)}
          className="mb-6 p-4 blueprint"
          style={{ background: "var(--color-surface)", border: "1px solid var(--color-divider)" }}
        >
          <div className="mb-3">
            <Field label="문의 제목" required>
              <Input
                value={title}
                maxLength={QUESTION_TITLE_MAX_LENGTH}
                placeholder="문의 제목을 입력해 주세요 (최대 200자)"
                onChange={(e) => setTitle(e.target.value)}
                disabled={submitting}
              />
            </Field>
          </div>
          <div className="mb-3">
            <Field label="문의 내용" required>
              <Textarea
                rows={4}
                value={content}
                maxLength={QUESTION_CONTENT_MAX_LENGTH}
                placeholder="상품에 대해 궁금한 점을 남겨 주세요 (최대 2,000자)"
                onChange={(e) => setContent(e.target.value)}
                disabled={submitting}
              />
            </Field>
          </div>
          <div className="mb-3">
            <Checkbox
              label="비밀글로 문의하기"
              checked={secret}
              onChange={(e) => setSecret(e.target.checked)}
              disabled={submitting}
            />
          </div>
          {formError && (
            <p role="alert" className="text-sm mb-2" style={{ color: "var(--color-danger)" }}>
              {formError}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setFormOpen(false)} disabled={submitting}>
              취소
            </Button>
            <Button type="submit" variant="primary" disabled={submitting}>
              {submitting ? "등록 중..." : "문의 등록"}
            </Button>
          </div>
        </form>
      )}

      {feedback && (
        <p role="status" className="text-sm mb-3" style={{ color: "var(--color-success)" }}>
          {feedback}
        </p>
      )}

      {loading && (
        <p className="text-sm text-muted" role="status">
          상품 문의를 불러오는 중입니다...
        </p>
      )}

      {!loading && error && (
        <p role="alert" className="text-sm" style={{ color: "var(--color-danger)" }}>
          {error}
        </p>
      )}

      {!loading && !error && items.length === 0 && (
        <p className="text-sm text-muted">아직 등록된 상품 문의가 없습니다.</p>
      )}

      {!loading && !error && items.length > 0 && (
        <>
          <ul style={{ listStyle: "none", padding: 0, margin: 0 }}>
            {items.map((q) => (
              <li
                key={q.id}
                style={{ padding: "var(--space-3) 0", borderBottom: "1px solid var(--color-divider)" }}
              >
                <div className="flex items-center gap-2 flex-wrap mb-1 text-sm">
                  <Tag variant={q.status === "ANSWERED" ? "success" : "warning"}>
                    {q.status === "ANSWERED" ? "답변 완료" : "답변 대기"}
                  </Tag>
                  {q.secret && <Tag variant="neutral">비밀글</Tag>}
                  <strong>{q.masked ? "🔒 비밀글입니다." : q.title}</strong>
                  <span className="text-muted ml-auto text-xs whitespace-nowrap">
                    {q.authorDisplayName} · {formatQuestionDate(q.createdAt)}
                  </span>
                </div>

                {!q.masked && q.content && (
                  <p className="whitespace-pre-wrap text-sm m-0 mt-1">{q.content}</p>
                )}

                {!q.masked && q.status === "ANSWERED" && q.answerContent && (
                  <div
                    className="mt-2 p-3 text-sm"
                    style={{
                      background: "var(--color-surface)",
                      borderLeft: "2px solid var(--color-accent)",
                    }}
                  >
                    <div className="flex items-center gap-2 mb-1">
                      <strong>{questionAnswerRoleLabel(q.answeredByRole)}</strong>
                      {q.answeredAt && (
                        <span className="text-xs text-muted">{formatQuestionDate(q.answeredAt)}</span>
                      )}
                    </div>
                    <p className="whitespace-pre-wrap m-0">{q.answerContent}</p>
                  </div>
                )}

                {q.mine && q.status === "OPEN" && (
                  <div className="flex justify-end mt-2">
                    <button
                      type="button"
                      className="text-xs"
                      style={{
                        background: "transparent",
                        border: "none",
                        color: "var(--color-danger)",
                        cursor: "pointer",
                      }}
                      disabled={deletingId === q.id}
                      onClick={() => void handleDelete(q)}
                    >
                      {deletingId === q.id ? "삭제 중..." : "삭제"}
                    </button>
                  </div>
                )}
              </li>
            ))}
          </ul>

          {totalPages > 1 && (
            <nav aria-label="상품 문의 페이지 이동" className="flex items-center justify-center gap-3 mt-4">
              <Button
                type="button"
                variant="secondary"
                disabled={page <= 0}
                onClick={() => {
                  setLoading(true);
                  setPage((p) => Math.max(0, p - 1));
                }}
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
                onClick={() => {
                  setLoading(true);
                  setPage((p) => p + 1);
                }}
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
