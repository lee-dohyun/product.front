import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import ProductQuestionsSection from "./ProductQuestionsSection";

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", ...headers },
  });

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("ProductQuestionsSection (gateway#461)", () => {
  it("공개·비밀글 마스킹·답변 배지를 표시하고 본인 미답변 문의를 삭제한다", async () => {
    const calls: { url: string; method: string }[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: RequestInit) => {
        const method = init?.method ?? "GET";
        calls.push({ url, method });
        if (url.startsWith("/api/products/10/questions?page=0")) {
          return json(
            [
              {
                id: "q-1",
                productId: 10,
                authorDisplayName: "타인",
                title: "비밀글입니다.",
                content: null,
                secret: true,
                masked: true,
                mine: false,
                status: "ANSWERED",
                answerContent: null,
                answeredByRole: "SELLER",
                answeredAt: null,
                createdAt: "2026-12-25T10:00:00Z",
              },
              {
                id: "q-2",
                productId: 10,
                authorDisplayName: "나",
                title: "사이즈 문의",
                content: "L 사이즈가 크나요?",
                secret: false,
                masked: false,
                mine: true,
                status: "OPEN",
                answerContent: null,
                answeredByRole: null,
                answeredAt: null,
                createdAt: "2026-12-26T01:00:00Z",
              },
              {
                id: "q-3",
                productId: 10,
                authorDisplayName: "구매자",
                title: "배송 문의",
                content: "오늘 출고되나요?",
                secret: false,
                masked: false,
                mine: false,
                status: "ANSWERED",
                answerContent: "오늘 오후 출고 예정입니다.",
                answeredByRole: "ADMIN",
                answeredAt: "2026-12-26T02:00:00Z",
                createdAt: "2026-12-26T01:30:00Z",
              },
            ],
            200,
            { "X-Total-Count": "3" },
          );
        }
        if (url === "/api/questions/q-2" && method === "DELETE") {
          return new Response(null, { status: 204 });
        }
        return new Response(null, { status: 404 });
      }),
    );

    render(<ProductQuestionsSection productId={10} hasSession />);
    expect(await screen.findByText("🔒 비밀글입니다.")).toBeInTheDocument();
    expect(screen.getByText("사이즈 문의")).toBeInTheDocument();
    expect(screen.getByText("관리자 답변")).toBeInTheDocument();
    expect(screen.getByText("오늘 오후 출고 예정입니다.")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "삭제" }));
    await waitFor(() =>
      expect(calls.some((c) => c.url === "/api/questions/q-2" && c.method === "DELETE")).toBe(true),
    );
  });

  it("로그인 상태에서 비밀글 문의를 등록할 수 있다", async () => {
    const calls: { url: string; method: string; body?: string }[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: RequestInit) => {
        const method = init?.method ?? "GET";
        calls.push({ url, method, body: init?.body ? String(init.body) : undefined });
        if (method === "GET") return json([], 200, { "X-Total-Count": "0" });
        if (method === "POST") {
          return json({ id: "q-new", productId: 10, title: "재입고", secret: true, status: "OPEN" }, 201);
        }
        return new Response(null, { status: 404 });
      }),
    );

    render(<ProductQuestionsSection productId={10} hasSession />);
    expect(await screen.findByText("아직 등록된 상품 문의가 없습니다.")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "상품 문의하기" }));
    fireEvent.change(screen.getByLabelText(/문의 제목/), { target: { value: "재입고" } });
    fireEvent.change(screen.getByLabelText(/문의 내용/), { target: { value: "언제 입고되나요?" } });
    fireEvent.click(screen.getByLabelText("비밀글로 문의하기"));
    fireEvent.click(screen.getByRole("button", { name: "문의 등록" }));

    await waitFor(() =>
      expect(calls.some((c) => c.url === "/api/products/10/questions" && c.method === "POST")).toBe(true),
    );
    const post = calls.find((c) => c.method === "POST");
    expect(JSON.parse(post?.body ?? "{}")).toEqual({
      title: "재입고",
      content: "언제 입고되나요?",
      secret: true,
    });
  });
});
