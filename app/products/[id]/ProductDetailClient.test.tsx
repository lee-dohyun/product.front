import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ProductDetail } from "@/lib/product-server";
import ProductDetailClient from "./ProductDetailClient";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const sampleProduct: ProductDetail = {
  id: 7,
  category: { id: 10, name: "POS" },
  name: "감열지 영수증 프린터",
  description: "고속 출력 프린터",
  price: 100000,
  listPrice: 120000,
  ratingAvg: 4.5,
  reviewCount: 12,
  stockQuantity: 10,
  brand: "PosTech",
  images: [
    { id: 2, imageUrl: "https://example.com/second.jpg", sortOrder: 2 },
    { id: 1, imageUrl: "https://example.com/first.jpg", sortOrder: 0 },
  ],
  options: [
    { id: 1, name: "인터페이스", values: [{ id: 11, value: "USB" }, { id: 12, value: "LAN" }] },
  ],
  variants: [
    {
      id: 101, sku: "USB", price: 100000, active: true, stockQuantity: 5,
      optionValues: [{ optionId: 1, optionName: "인터페이스", valueId: 11, value: "USB" }],
    },
    {
      id: 102, sku: "LAN", price: 110000, active: true, stockQuantity: 0,
      optionValues: [{ optionId: 1, optionName: "인터페이스", valueId: 12, value: "LAN" }],
    },
  ],
};

describe("ProductDetailClient (product.front#116)", () => {
  it("policy API 는 한 번만 호출하고 sortOrder 순 갤러리·할인율·연관 상품을 표시한다", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url === "/api/products/7/policy") {
        return new Response(JSON.stringify({ shippingFeeType: "FREE", shippingLeadDays: 2, saleSuspended: false }), { status: 200 });
      }
      if (url === "/api/products/7") {
        return new Response(JSON.stringify(sampleProduct), { status: 200 });
      }
      if (url.startsWith("/api/products?categoryId=10")) {
        return new Response(JSON.stringify([
          { id: 7, categoryId: 10, name: "현재 상품", price: 100000, stockQuantity: 5, thumbnailUrl: null },
          { id: 8, categoryId: 10, name: "연관 바코드 스캐너", price: 45000, stockQuantity: 3, thumbnailUrl: null },
        ]), { status: 200 });
      }
      if (url === "/api/wishlists/product-ids") {
        return new Response(null, { status: 401 });
      }
      if (url.includes("/reviews")) {
        return new Response(JSON.stringify({ items: [], total: 0, averageRating: 0 }), { status: 200 });
      }
      return new Response(JSON.stringify([]), { status: 200 });
    });

    render(<ProductDetailClient productId="7" initialProduct={sampleProduct} hasSession={false} />);

    // sortOrder=0 이미지가 메인으로 선택됨
    const mainImg = screen.getByAltText("감열지 영수증 프린터");
    expect(mainImg).toHaveAttribute("src", "https://example.com/first.jpg");
    // 할인율과 상단 배송 요약 (하단 정책 표에도 무료배송이 표시되므로 findAllByText 사용)
    expect(screen.getByText("17%")).toBeInTheDocument();
    expect((await screen.findAllByText(/무료배송/)).length).toBeGreaterThanOrEqual(1);
    expect((await screen.findAllByText("결제 후 2영업일 이내 출고")).length).toBeGreaterThanOrEqual(1);
    // 연관 상품에 현재 상품 제외
    expect(await screen.findByText("연관 바코드 스캐너")).toBeInTheDocument();
    expect(screen.queryByText("현재 상품")).not.toBeInTheDocument();
    // /policy 중복 fetch 없음
    const policyCalls = fetchSpy.mock.calls.filter(([u]) => String(u) === "/api/products/7/policy");
    expect(policyCalls).toHaveLength(1);
    // 옵션 라벨에 가격 차액 + 품절
    expect(screen.getByRole("option", { name: "LAN (+10,000원) (품절)" })).toBeInTheDocument();
  });

  it("로그인하지 않아도 찜할 수 있다 (gateway#479)", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url === "/api/products/7") return new Response(JSON.stringify(sampleProduct));
      if (url.includes("/reviews")) return new Response(JSON.stringify({ items: [], total: 0, averageRating: 0 }));
      return new Response("[]");
    });
    render(<ProductDetailClient productId="7" initialProduct={sampleProduct} hasSession={false} />);
    fireEvent.click(screen.getByRole("button", { name: "♡ 찜하기" }));
    expect(await screen.findByRole("button", { name: "♥ 찜 취소" })).toBeInTheDocument();
    expect(fetchSpy).toHaveBeenCalledWith("/api/wishlists?productId=7", { method: "POST", credentials: "include" });
  });

  it("장바구니 담기 후 옵션을 바꾸면 담았습니다 상태가 초기화되고 posselect:cart-change 이벤트가 발신된다", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url === "/api/cart/items" && init?.method === "POST") {
        return new Response(JSON.stringify({}), { status: 200 });
      }
      if (url === "/api/products/7") {
        return new Response(JSON.stringify(sampleProduct), { status: 200 });
      }
      if (url === "/api/products/7/policy") {
        return new Response(JSON.stringify({ saleSuspended: false }), { status: 200 });
      }
      if (url.includes("/reviews")) {
        return new Response(JSON.stringify({ items: [], total: 0, averageRating: 0 }), { status: 200 });
      }
      return new Response(JSON.stringify([]), { status: 200 });
    });

    const eventHandler = vi.fn();
    window.addEventListener("posselect:cart-change", eventHandler);
    render(<ProductDetailClient productId="7" initialProduct={sampleProduct} hasSession={true} />);

    fireEvent.click(screen.getByRole("button", { name: "수량 증가" }));
    fireEvent.click(screen.getByRole("button", { name: "장바구니 담기" }));
    await waitFor(() => expect(screen.getByText("장바구니에 담았습니다.")).toBeInTheDocument());
    expect(eventHandler).toHaveBeenCalledTimes(1);
    // 고른 수량이 그대로 담긴다 (product.front#110)
    expect(fetchSpy).toHaveBeenCalledWith(
      "/api/cart/items",
      expect.objectContaining({ body: JSON.stringify({ variantId: 101, quantity: 2 }) }),
    );

    fireEvent.change(screen.getByLabelText("인터페이스"), { target: { value: "12" } });
    expect(screen.queryByText("장바구니에 담았습니다.")).not.toBeInTheDocument();
    window.removeEventListener("posselect:cart-change", eventHandler);
  });
});
