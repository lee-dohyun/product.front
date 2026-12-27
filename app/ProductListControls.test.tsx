import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NO_FILTER } from "@/lib/product-list";
import ProductListControls from "./ProductListControls";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));

const filter = { ...NO_FILTER, category: "9003", q: "토마토" };

beforeEach(() => push.mockClear());
afterEach(cleanup);

const setPrice = (min: string, max: string) => {
  fireEvent.change(screen.getByLabelText("최소 가격(원)"), { target: { value: min } });
  fireEvent.change(screen.getByLabelText("최대 가격(원)"), { target: { value: max } });
  fireEvent.click(screen.getByRole("button", { name: "적용" }));
};

describe("ProductListControls (gateway#413)", () => {
  it("정렬·품절 제외를 바꾸면 카테고리와 검색어를 유지한 주소로 이동한다", () => {
    render(<ProductListControls filter={filter} />);
    fireEvent.change(screen.getByLabelText("정렬"), { target: { value: "price_asc" } });
    expect(push).toHaveBeenLastCalledWith("/?category=9003&q=%ED%86%A0%EB%A7%88%ED%86%A0&sort=price_asc");
    fireEvent.click(screen.getByLabelText("품절 제외"));
    expect(push).toHaveBeenLastCalledWith("/?category=9003&q=%ED%86%A0%EB%A7%88%ED%86%A0&inStock=true");
  });

  it("가격은 적용을 눌러야 반영되고, 비우면 조건이 빠진다", () => {
    render(<ProductListControls filter={{ ...NO_FILTER, minPrice: 500 }} />);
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
    render(<ProductListControls filter={NO_FILTER} />);
    setPrice(min, max);
    expect(screen.getByRole("alert")).toHaveTextContent(message);
    expect(push).not.toHaveBeenCalled();
  });
});
