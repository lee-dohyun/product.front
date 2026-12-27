import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { NO_FILTER, type ProductListFilter } from "@/lib/product-list";
import ProductListView from "./ProductListView";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));

const filter = { ...NO_FILTER, category: "9003", q: "토마토" };
const BASE = "/?category=9003&q=%ED%86%A0%EB%A7%88%ED%86%A0";
const view = (f: ProductListFilter) => (
  <ProductListView
    filter={f}
    initialPage={{ items: [], total: 16 }}
    initialPages={1}
    popular={[]}
    popularInCategory={false}
    categories={[
      { id: 9003, name: "식품", parentId: null, sortOrder: 1 },
      { id: 9108, name: "신선식품", parentId: 9003, sortOrder: 1 },
    ]}
  />
);

beforeEach(() => {
  push.mockClear();
  vi.stubGlobal("fetch", vi.fn(async () => new Response("[]", { headers: { "X-Total-Count": "3" } })));
  // jsdom 에는 <dialog> 여닫기가 없다.
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
    this.dispatchEvent(new Event("close"));
  };
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const setPrice = (min: string, max: string) => {
  fireEvent.change(screen.getByLabelText("최소 가격(원)"), { target: { value: min } });
  fireEvent.change(screen.getByLabelText("최대 가격(원)"), { target: { value: max } });
  fireEvent.click(screen.getByRole("button", { name: "적용" }));
};

describe("정렬과 왼쪽 필터 (gateway#413)", () => {
  it("정렬·품절 제외를 바꾸면 카테고리와 검색어를 유지하고, 이동 중에 잇달아 바꿔도 앞의 변경이 남는다", () => {
    render(view(filter));
    fireEvent.change(screen.getByLabelText("정렬"), { target: { value: "price_asc" } });
    expect(push).toHaveBeenLastCalledWith(`${BASE}&sort=price_asc`);
    fireEvent.click(screen.getByLabelText("품절 제외"));
    expect(push).toHaveBeenLastCalledWith(`${BASE}&sort=price_asc&inStock=true`);
  });

  it("가격은 적용을 눌러야 반영되고, 비우면 조건이 빠진다", () => {
    render(view({ ...NO_FILTER, minPrice: 500 }));
    expect(screen.getByLabelText("최소 가격(원)")).toHaveValue("500");
    setPrice("1,000", "20000");
    expect(push).toHaveBeenLastCalledWith("/?minPrice=1000&maxPrice=20000");
    setPrice("", "");
    expect(push).toHaveBeenLastCalledWith("/");
  });

  it("필터 초기화는 가격·품절만 풀고 카테고리·검색어·정렬을 남긴다 (product.front#127)", () => {
    render(<ProductListControls filter={{ ...filter, sort: "price_asc", minPrice: 1000, maxPrice: 2000, inStock: true }} />);
    fireEvent.click(screen.getByRole("button", { name: "필터 초기화" }));
    expect(push).toHaveBeenLastCalledWith("/?category=9003&q=%ED%86%A0%EB%A7%88%ED%86%A0&sort=price_asc");
  });

  it("풀 조건이 없으면 필터 초기화가 보이지 않는다 (product.front#127)", () => {
    render(<ProductListControls filter={{ ...filter, sort: "price_asc" }} />);
    expect(screen.queryByRole("button", { name: "필터 초기화" })).not.toBeInTheDocument();
  });

  it.each([
    ["만원", "", "가격은 숫자로 입력해 주세요."],
    ["2000", "1000", "최소 가격이 최대 가격보다 큽니다."],
  ])("잘못된 가격(%s~%s)은 이동하지 않고 이유를 보여준다", (min, max, message) => {
    render(view(NO_FILTER));
    setPrice(min, max);
    expect(screen.getByRole("alert")).toHaveTextContent(message);
    expect(push).not.toHaveBeenCalled();
  });

  it("칩으로 가격을 풀면 입력칸도 비워진다", () => {
    const { rerender } = render(view({ ...filter, minPrice: 1000 }));
    fireEvent.click(screen.getByRole("button", { name: "최소가격: 1,000원 해제" }));
    expect(push).toHaveBeenLastCalledWith(BASE);
    rerender(view(filter));
    expect(screen.getByLabelText("최소 가격(원)")).toHaveValue("");
  });
});

describe("걸린 조건 (product.front#127, product.front#128)", () => {
  it("필터 초기화는 가격·품절만 풀고 카테고리·검색어·정렬을 남긴다", () => {
    render(view({ ...filter, sort: "price_asc", minPrice: 1000, maxPrice: 2000, inStock: true }));
    fireEvent.click(screen.getByRole("button", { name: "필터 초기화" }));
    expect(push).toHaveBeenLastCalledWith(`${BASE}&sort=price_asc`);
  });

  it("카테고리와 정렬은 조건으로 치지 않아 줄 자체가 없다", () => {
    render(view({ ...NO_FILTER, category: "9003", sort: "price_asc" }));
    expect(screen.queryByRole("group", { name: "적용된 필터" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "필터 초기화" })).not.toBeInTheDocument();
  });
});

describe("휴대폰 필터 창 (product.front#128)", () => {
  const openSheet = () => {
    fireEvent.click(screen.getByRole("button", { name: /^필터/ }));
    return within(screen.getByRole("dialog", { name: "필터" }));
  };

  it("고르는 동안에는 이동하지 않고 결과 수를 보여 준 뒤, 누르면 한 번에 적용한다", async () => {
    render(view(filter));
    const sheet = openSheet();
    expect(sheet.getByRole("button", { name: "16개 상품 보기" })).toBeInTheDocument();
    fireEvent.click(sheet.getByRole("button", { name: "1~3만원" }));
    fireEvent.click(sheet.getByLabelText("품절 제외"));
    // 새 숫자를 받기 전에 옛 숫자를 보여 주지 않는다.
    expect(sheet.getByRole("button", { name: "상품 보기" })).toBeInTheDocument();
    await waitFor(() => expect(sheet.getByRole("button", { name: "3개 상품 보기" })).toBeInTheDocument());
    expect(push).not.toHaveBeenCalled();
    fireEvent.click(sheet.getByRole("button", { name: "3개 상품 보기" }));
    expect(push).toHaveBeenCalledExactlyOnceWith(`${BASE}&minPrice=10000&maxPrice=30000&inStock=true`);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("그냥 닫으면 고른 것을 버린다", () => {
    render(view(filter));
    const sheet = openSheet();
    fireEvent.click(sheet.getByLabelText("품절 제외"));
    fireEvent.click(sheet.getByRole("button", { name: "필터 닫기" }));
    expect(push).not.toHaveBeenCalled();
    expect(openSheet().getByLabelText("품절 제외")).not.toBeChecked();
  });

  it("잘못된 가격이면 적용할 수 없고, 초기화하면 글자까지 지워진다", () => {
    render(view(filter));
    const sheet = openSheet();
    fireEvent.change(sheet.getByLabelText("최소 가격(원)"), { target: { value: "만원" } });
    expect(sheet.getByRole("alert")).toHaveTextContent("가격은 숫자로 입력해 주세요.");
    expect(sheet.getByRole("button", { name: /상품 보기$/ })).toBeDisabled();
    fireEvent.click(sheet.getByRole("button", { name: "초기화" }));
    expect(sheet.getByLabelText("최소 가격(원)")).toHaveValue("");
    expect(sheet.getByRole("button", { name: /상품 보기$/ })).toBeEnabled();
  });
});
