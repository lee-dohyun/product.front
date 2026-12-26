import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import CartPage from "./page";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function mockCartFetch(cartData: unknown) {
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = typeof input === "string" ? input : input.toString();
    if (url === "/api/cart" && (!init?.method || init.method === "GET")) {
      return new Response(JSON.stringify(cartData), { status: 200 });
    }
    if (url === "/api/auth/addresses") {
      return new Response(null, { status: 401 });
    }
    if (url === "/api/auth/me/grade") {
      return new Response(null, { status: 401 });
    }
    return new Response(JSON.stringify({}), { status: 200 });
  });
}

describe("CartPage (product.front#116)", () => {
  it("수량 입력칸을 백스페이스로 비우거나 0 을 입력해도 삭제/PUT(0) 요청을 보내지 않는다", async () => {
    const spy = mockCartFetch({
      items: [
        { variantId: 10, productId: 1, name: "테스트 키보드", price: 15000, quantity: 2, thumbnailUrl: null },
      ],
      totalPrice: 30000,
    });

    render(<CartPage />);
    const qtyInputs = await screen.findAllByLabelText("테스트 키보드 수량");
    const input = qtyInputs[0];

    fireEvent.change(input, { target: { value: "" } });
    fireEvent.change(input, { target: { value: "0" } });
    fireEvent.blur(input);

    const putCalls = spy.mock.calls.filter(([, init]) => init?.method === "PUT");
    const deleteCalls = spy.mock.calls.filter(([, init]) => init?.method === "DELETE");
    expect(putCalls).toHaveLength(0);
    expect(deleteCalls).toHaveLength(0);
    expect(input).toHaveValue("2");
  });

  it("mergedItemCount > 0 이면 병합 안내 배너를 표시한다", async () => {
    mockCartFetch({
      items: [
        { variantId: 10, productId: 1, name: "POS 단말기", price: 100000, quantity: 1, thumbnailUrl: null },
      ],
      totalPrice: 100000,
      mergedItemCount: 3,
    });

    render(<CartPage />);
    expect(await screen.findByRole("status")).toHaveTextContent("로그인 전에 담은 상품 3개가 장바구니에 합쳐졌습니다.");
  });

  it("품절/구매 불가 상품이 선택되면 주문 버튼을 막는다", async () => {
    mockCartFetch({
      items: [
        {
          variantId: 11,
          productId: 2,
          name: "품절 상품",
          price: 10000,
          quantity: 1,
          thumbnailUrl: null,
          stockQuantity: 0,
          available: false,
        },
      ],
      totalPrice: 10000,
    });

    render(<CartPage />);
    await waitFor(() => {
      expect(screen.getAllByText("품절").length).toBeGreaterThan(0);
    });
    expect(screen.getByRole("button", { name: /선택 상품 주문하기/ })).toBeDisabled();
  });

  it("고른 상품에 데모가 있을 때만 주문 정보에 실제 판매가 아니라고 알린다(gateway#447)", async () => {
    const item = { productId: 1, price: 1000, quantity: 1, thumbnailUrl: null };
    mockCartFetch({
      items: [
        { ...item, variantId: 10, name: "데모 상품", isDemo: true },
        { ...item, variantId: 11, name: "실제 상품", isDemo: false },
      ],
      totalPrice: 2000,
    });

    render(<CartPage />);
    expect(await screen.findByRole("note")).toHaveTextContent("실제로 판매하지 않으며");

    fireEvent.click(screen.getAllByRole("checkbox", { name: /데모 상품/ })[0]);
    await waitFor(() => expect(screen.queryByRole("note")).toBeNull());
  });
});
