/**
 * 상품 Q&A 게시판 API 클라이언트 및 헬퍼 (gateway#461).
 *
 * OpenAI 키 없이 항상 동작하는 DB 기반 고객↔판매자/관리자 문의 게시판이다.
 * AI 카탈로그 추천(`/api/products/qa`)과는 완전히 별개다.
 */
import { serverTime } from "@/lib/order-display";

export const QUESTION_PAGE_SIZE = 10;
export const QUESTION_TITLE_MAX_LENGTH = 200;
export const QUESTION_CONTENT_MAX_LENGTH = 2000;

export type ProductQuestion = {
  id: string;
  productId: number;
  authorDisplayName: string;
  title: string;
  content: string | null;
  secret: boolean;
  masked: boolean;
  mine: boolean;
  status: "OPEN" | "ANSWERED" | string;
  answerContent: string | null;
  answeredByRole: "ADMIN" | "SELLER" | string | null;
  answeredAt: string | null;
  createdAt: string;
};

export function questionAnswerRoleLabel(role: string | null | undefined): string {
  if (role === "SELLER") return "판매자 답변";
  return "관리자 답변";
}

export function formatQuestionDate(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = serverTime(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("ko-KR");
}

export async function fetchProductQuestions(
  productId: number | string,
  page = 0,
  size = QUESTION_PAGE_SIZE,
): Promise<{ items: ProductQuestion[]; totalCount: number }> {
  const res = await fetch(`/api/products/${productId}/questions?page=${page}&size=${size}`, {
    credentials: "include",
  });
  if (!res.ok) {
    throw new Error("상품 문의를 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.");
  }
  const items = (await res.json()) as ProductQuestion[];
  const headerTotal = Number.parseInt(res.headers.get("X-Total-Count") ?? "", 10);
  return {
    items: Array.isArray(items) ? items : [],
    totalCount: Number.isNaN(headerTotal) ? items.length : headerTotal,
  };
}

export async function createProductQuestion(
  productId: number | string,
  payload: { title: string; content: string; secret: boolean },
): Promise<{ status: number; item?: ProductQuestion; error?: string }> {
  const res = await fetch(`/api/products/${productId}/questions`, {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (res.ok) {
    return { status: res.status, item: (await res.json()) as ProductQuestion };
  }
  let message = "상품 문의를 등록하지 못했습니다. 잠시 후 다시 시도해 주세요.";
  try {
    const body = (await res.json()) as { message?: string; error?: string };
    if (body.message) message = body.message;
    else if (body.error && res.status < 500) message = body.error;
  } catch {
    // ignore
  }
  return { status: res.status, error: message };
}

export async function deleteProductQuestion(
  questionId: string,
): Promise<{ ok: boolean; status: number; error?: string }> {
  const res = await fetch(`/api/questions/${encodeURIComponent(questionId)}`, {
    method: "DELETE",
    credentials: "include",
  });
  if (res.ok) return { ok: true, status: res.status };
  let message = "상품 문의를 삭제하지 못했습니다.";
  if (res.status === 409) message = "답변이 완료된 문의는 삭제할 수 없습니다.";
  try {
    const body = (await res.json()) as { message?: string };
    if (body.message) message = body.message;
  } catch {
    // ignore
  }
  return { ok: false, status: res.status, error: message };
}
