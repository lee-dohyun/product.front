import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import ProductReviewsSection from "./ProductReviewsSection";
import type { EligibleReviewOrderItem, ProductReviewPage } from "@/lib/product-reviews";

vi.mock("@posselect/ui", () => ({
  Button: ({ children, ...props }: React.ComponentProps<"button">) => (
    <button {...props}>{children}</button>
  ),
  Tag: ({ children }: { children: React.ReactNode }) => <span>{children}</span>,
}));

function jsonResponse(status: number, body?: unknown): Response {
  return {
    status,
    ok: status >= 200 && status < 300,
    json: async () => body,
    text: async () => (typeof body === "string" ? body : JSON.stringify(body ?? "")),
  } as unknown as Response;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

const SAMPLE_PAGE: ProductReviewPage = {
  productId: 9128,
  ratingAvg: 4.5,
  reviewCount: 2,
  totalElements: 2,
  page: 0,
  size: 20,
  items: [
    {
      id: 11,
      productId: 9128,
      orderId: 501,
      orderItemId: 601,
      authorDisplayName: "김구매",
      rating: 5,
      content: "배송이 빠르고 품질이 좋습니다.",
      status: "VISIBLE",
      reportCount: 0,
      createdAt: "2026-12-15T10:00:00Z",
      updatedAt: "2026-12-15T10:00:00Z",
    },
    {
      id: 12,
      productId: 9128,
      orderId: 502,
      orderItemId: 602,
      authorDisplayName: null,
      rating: 4,
      content: "무난하게 쓰기 좋아요.",
      status: "VISIBLE",
      reportCount: 0,
      createdAt: "2026-12-16T10:00:00Z",
      updatedAt: "2026-12-16T10:00:00Z",
    },
  ],
};

describe("ProductReviewsSection", () => {
  it("리뷰 요약과 목록을 렌더링하고 비로그인 시 작성 폼과 신고 버튼을 숨긴다", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes("/reviews/eligible")) return jsonResponse(401);
        return jsonResponse(200, SAMPLE_PAGE);
      }) as unknown as typeof fetch,
    );

    render(<ProductReviewsSection productId={9128} hasSession={false} />);

    expect(await screen.findByText("배송이 빠르고 품질이 좋습니다.")).toBeInTheDocument();
    expect(screen.getByText("★ 4.5")).toBeInTheDocument();
    expect(screen.getByText("총 2개")).toBeInTheDocument();
    expect(screen.getByText("김구매")).toBeInTheDocument();
    expect(screen.getByText("구매자")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "리뷰 작성" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "신고" })).not.toBeInTheDocument();
  });

  it.each([
    [false, 0],
    [true, 1],
  ])("hasSession=%s 이면 작성 자격 API 를 %i번 호출한다", async (hasSession, calls) => {
    const fetchSpy = vi.fn(async (input: RequestInfo | URL) =>
      String(input).includes("/reviews/eligible") ? jsonResponse(200, []) : jsonResponse(200, SAMPLE_PAGE),
    );
    vi.stubGlobal("fetch", fetchSpy as unknown as typeof fetch);

    render(<ProductReviewsSection productId={9128} hasSession={hasSession} />);

    expect(await screen.findByText("배송이 빠르고 품질이 좋습니다.")).toBeInTheDocument();
    expect(fetchSpy.mock.calls.filter(([url]) => String(url).includes("/reviews/eligible"))).toHaveLength(calls);
  });

  it("리뷰가 없으면 빈 상태 문구를 표시한다", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes("/reviews/eligible")) return jsonResponse(401);
        return jsonResponse(200, {
          productId: 9128,
          ratingAvg: null,
          reviewCount: 0,
          totalElements: 0,
          page: 0,
          size: 20,
          items: [],
        } satisfies ProductReviewPage);
      }) as unknown as typeof fetch,
    );

    render(<ProductReviewsSection productId={9128} hasSession={false} />);

    expect(await screen.findByText("아직 작성된 리뷰가 없습니다.")).toBeInTheDocument();
    expect(screen.getByText("★ 0.0")).toBeInTheDocument();
  });

  it("작성 가능한 주문이 있으면 리뷰를 등록하고 목록과 요약을 새로 고친다", async () => {
    const eligible: EligibleReviewOrderItem[] = [
      {
        orderId: 701,
        orderItemId: 801,
        productId: 9128,
        variantId: 1,
        deliveredAt: "2026-12-15T10:00:00Z",
        createdAt: "2026-12-14T10:00:00Z",
      },
    ];
    let created = false;

    const fetchSpy = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes("/reviews/eligible")) {
        return jsonResponse(200, created ? [] : eligible);
      }
      if (url.endsWith("/reviews") && init?.method === "POST") {
        created = true;
        return jsonResponse(201, {
          id: 99,
          productId: 9128,
          orderId: 701,
          orderItemId: 801,
          authorDisplayName: "테스터",
          rating: 4,
          content: "정말 만족스럽습니다.",
          status: "VISIBLE",
          reportCount: 0,
          createdAt: "2026-12-17T00:00:00Z",
          updatedAt: "2026-12-17T00:00:00Z",
        });
      }
      return jsonResponse(200, {
        productId: 9128,
        ratingAvg: created ? 4.0 : null,
        reviewCount: created ? 1 : 0,
        totalElements: created ? 1 : 0,
        page: 0,
        size: 20,
        items: created
          ? [
              {
                id: 99,
                productId: 9128,
                orderId: 701,
                orderItemId: 801,
                authorDisplayName: "테스터",
                rating: 4,
                content: "정말 만족스럽습니다.",
                status: "VISIBLE",
                reportCount: 0,
                createdAt: "2026-12-17T00:00:00Z",
                updatedAt: "2026-12-17T00:00:00Z",
              },
            ]
          : [],
      } satisfies ProductReviewPage);
    });
    vi.stubGlobal("fetch", fetchSpy as unknown as typeof fetch);

    render(<ProductReviewsSection productId={9128} hasSession={true} />);

    expect(await screen.findByRole("heading", { name: "리뷰 작성" })).toBeInTheDocument();

    // 별점을 고르기 전에는 내용이 있어도 등록할 수 없고, 이유가 별점 옆에 보인다 (product.front#111)
    fireEvent.change(screen.getByLabelText("리뷰 내용"), {
      target: { value: "정말 만족스럽습니다." },
    });
    expect(screen.getByText("별점을 골라야 등록할 수 있습니다.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "리뷰 등록" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "4점" }));
    expect(screen.queryByText("별점을 골라야 등록할 수 있습니다.")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "리뷰 등록" }));

    expect(await screen.findByText("★ 4.0")).toBeInTheDocument();
    expect(screen.getByText("테스터")).toBeInTheDocument();
    expect(screen.getByText("정말 만족스럽습니다.")).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.queryByRole("heading", { name: "리뷰 작성" })).not.toBeInTheDocument(),
    );
    expect(fetchSpy).toHaveBeenCalledWith(
      "/api/products/9128/reviews",
      expect.objectContaining({
        method: "POST",
        credentials: "include",
        body: JSON.stringify({
          orderItemId: 801,
          rating: 4,
          content: "정말 만족스럽습니다.",
        }),
      }),
    );
  });

  it("로그인 사용자가 리뷰를 신고하면 신고 API를 호출하고 결과를 표시한다", async () => {
    const fetchSpy = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes("/reviews/eligible")) return jsonResponse(200, []);
      if (url.includes("/api/reviews/11/report") && init?.method === "POST") {
        return jsonResponse(200, { reviewId: 11, reportCount: 1, alreadyReported: false });
      }
      return jsonResponse(200, SAMPLE_PAGE);
    });
    vi.stubGlobal("fetch", fetchSpy as unknown as typeof fetch);

    render(<ProductReviewsSection productId={9128} hasSession={true} />);

    expect(await screen.findByText("배송이 빠르고 품질이 좋습니다.")).toBeInTheDocument();
    const reportButtons = screen.getAllByRole("button", { name: "신고" });
    fireEvent.click(reportButtons[0]);

    fireEvent.change(screen.getByLabelText("신고 사유"), {
      target: { value: "욕설이 포함되어 있습니다." },
    });
    fireEvent.click(screen.getByRole("button", { name: "신고 접수" }));

    expect(await screen.findByText("신고가 접수되었습니다.")).toBeInTheDocument();
    expect(fetchSpy).toHaveBeenCalledWith(
      "/api/reviews/11/report",
      expect.objectContaining({
        method: "POST",
        credentials: "include",
        body: JSON.stringify({ reason: "욕설이 포함되어 있습니다." }),
      }),
    );
  });
});
