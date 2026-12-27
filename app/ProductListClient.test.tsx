import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { NO_FILTER, parseListFilter, type ProductSummary } from "@/lib/product-list";
import ProductListPage from "./page";
import ProductListClient from "./ProductListClient";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));

const TOTAL = 129;
let stock = 5;
let wishlist: number[] = [];
const requested: string[] = [];
const CATEGORIES = [
  { id: 9006, name: "홈인테리어", parentId: null, sortOrder: 1 },
  { id: 9118, name: "가구", parentId: 9006, sortOrder: 1 },
  { id: 9119, name: "조명", parentId: 9006, sortOrder: 2 },
  { id: 9200, name: "빈 카테고리", parentId: null, sortOrder: 2 },
];

/** product-api 의 page·size 계약만 흉내 낸다. */
function api(input: string): Response {
  const url = new URL(input, "https://product.posselect.com");
  requested.push(url.pathname + url.search);
  if (url.pathname === "/api/wishlists/product-ids") return new Response(JSON.stringify(wishlist));
  if (url.pathname === "/api/categories") return new Response(JSON.stringify(CATEGORIES));
  if (url.pathname === "/api/products/main/best") {
    return new Response(JSON.stringify([{ id: 1, categoryId: 1, name: "많이 팔린 상품", price: 1000, stockQuantity: 1, thumbnailUrl: null }]));
  }
  const none = url.searchParams.get("q") === "없는말" || url.searchParams.get("maxPrice") === "1"
    || url.searchParams.get("categoryId") === "9200";
  const total = none ? 0 : TOTAL;
  const page = Number(url.searchParams.get("page"));
  const size = Number(url.searchParams.get("size"));
  const items: ProductSummary[] = Array.from({ length: Math.max(0, Math.min(size, total - page * size)) }, (_, i) => ({
    id: page * size + i + 1, categoryId: 1, name: `상품 ${page * size + i + 1}`, price: 1000, stockQuantity: stock, thumbnailUrl: null,
  }));
  return new Response(JSON.stringify(items), { headers: { "X-Total-Count": String(total) } });
}

// 카드가 수십 장이라 역할로 찾으면 느린 CI 에서 제한 시간을 넘긴다. 가벼운 선택자로 찾는다.
const cards = () => [...document.querySelectorAll("h3")];
const moreButton = () => screen.getByText(/^더보기/);
const open = async (search: string) => {
  window.history.replaceState(null, "", `/${search}`);
  const searchParams = Promise.resolve(Object.fromEntries(new URLSearchParams(search)));
  render(await ProductListPage({ searchParams }));
};
const comeBack = () => act(async () => {
  window.dispatchEvent(Object.assign(new Event("pageshow"), { persisted: true }));
});

beforeEach(() => {
  stock = 5;
  wishlist = [];
  requested.length = 0;
  vi.stubGlobal("fetch", vi.fn(async (input: string) => api(input)));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.history.replaceState(null, "", "/");
});

describe("뒤로 와도 펼쳐 둔 목록이 남는다 (product.front#108)", () => {
  it.each(["", "?q=%EC%84%B8%ED%8A%B8&sort=price_asc&inStock=true"])(
    "더보기 두 번이 주소에 남고, 그 주소를 다시 열면 72개가 처음부터 나온다 (%s)",
    async (search) => {
      await open(search);
      expect(cards()).toHaveLength(24);
      fireEvent.click(moreButton());
      await waitFor(() => expect(cards()).toHaveLength(48));
      fireEvent.click(moreButton());
      await waitFor(() => expect(cards()).toHaveLength(72));

      const left = window.location.search;
      expect(new URLSearchParams(left).get("pages")).toBe("3");
      const same = (s: string) => parseListFilter((name) => new URLSearchParams(s).get(name));
      expect(same(left)).toEqual(same(search));

      cleanup();
      await open(left);
      // 서버가 준 첫 화면에 이미 다 있어야 브라우저가 보던 위치를 되살릴 수 있다.
      expect(cards().map((c) => c.textContent)).toEqual(Array.from({ length: 72 }, (_, i) => `상품 ${i + 1}`));
      expect(moreButton()).toHaveTextContent("더보기 (72 / 129)");
      fireEvent.click(moreButton());
      await waitFor(() => expect(cards()).toHaveLength(96));
      expect(cards()[95]).toHaveTextContent("상품 96");
    },
    20_000,
  );

  it("브라우저가 화면을 통째로 되살려도 재고와 찜은 다시 읽는다", async () => {
    await open("?pages=3");
    expect(screen.queryByText("품절")).not.toBeInTheDocument();
    stock = 0;
    wishlist = [2];
    await comeBack();
    await waitFor(() => expect(screen.getAllByText("품절")).toHaveLength(72));
    expect(screen.getAllByLabelText("찜 해제")).toHaveLength(1);
  });

  it("다시 읽다 실패하면 보던 목록을 그대로 둔다", async () => {
    await open("?pages=2");
    vi.stubGlobal("fetch", vi.fn(async () => new Response(null, { status: 503 })));
    await comeBack();
    expect(cards()).toHaveLength(48);
  });

  it("앱 안에서 뒤로 와 첫 24개만 되살아나면 주소의 쪽수만큼 채운다", async () => {
    window.history.replaceState(null, "", "/?pages=2");
    const items = (await api("/api/products?page=0&size=24").json()) as ProductSummary[];
    render(<ProductListClient filter={NO_FILTER} initialPage={{ items, total: TOTAL }} />);
    await waitFor(() => expect(cards()).toHaveLength(48));
  });

  it("주소를 고쳐도 상한보다 많이 부르지 않는다", async () => {
    await open("?pages=999999");
    expect(requested.filter((u) => u.startsWith("/api/products?"))).toHaveLength(5);
    expect(cards()).toHaveLength(TOTAL);
  });
});

describe("비로그인 찜 (gateway#479)", () => {
  /** 찜 쓰기 요청에만 정해진 응답을 준다. */
  const answerWrites = (respond: () => Response) =>
    vi.stubGlobal("fetch", vi.fn(async (input: string, init?: RequestInit) => (init?.method ? respond() : api(input))));

  it("로그인하지 않아도 하트가 채워진다", async () => {
    answerWrites(() => new Response(null));
    await open("");
    fireEvent.click(screen.getAllByLabelText("찜하기")[0]);
    await waitFor(() => expect(screen.getAllByLabelText("찜 해제")).toHaveLength(1));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("비회원 상한에 닿으면 하트를 되돌리고 서버의 안내를 보여 준다", async () => {
    answerWrites(() => new Response("비회원은 100개까지 찜할 수 있습니다.", { status: 422 }));
    await open("");
    fireEvent.click(screen.getAllByLabelText("찜하기")[0]);
    expect(await screen.findByRole("alert")).toHaveTextContent("비회원은 100개까지 찜할 수 있습니다.");
    expect(screen.queryByLabelText("찜 해제")).not.toBeInTheDocument();
  });
});

describe("결과가 0건일 때 (product.front#109)", () => {
  it("검색어를 다시 보여 주고 인기 상품으로 이어 준다", async () => {
    await open("?q=%EC%97%86%EB%8A%94%EB%A7%90");
    expect(screen.getByText('"없는말"에 맞는 상품이 없습니다')).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: "인기 상품" })).toBeInTheDocument();
    expect(screen.getByText("많이 팔린 상품")).toBeInTheDocument();
  });

  it("상품이 있으면 인기 상품을 부르지 않는다", async () => {
    await open("");
    expect(requested.some((u) => u.includes("/main/best"))).toBe(false);
  });
});

describe("조건을 바꿔도 보던 카테고리와 조건을 잃지 않는다 (product.front#127)", () => {
  const hrefOf = (nav: string, name: string) =>
    within(screen.getByRole("navigation", { name: nav })).getByRole("link", { name }).getAttribute("href");

  it("하위 카테고리와 상위 경로로 옮겨도 정렬·가격·품절이 남고 쪽수는 처음으로 돌아간다", async () => {
    await open("?category=9006&sort=price_asc&minPrice=100000&inStock=true&pages=2");
    expect(hrefOf("하위 카테고리", "가구")).toBe("/?category=9118&sort=price_asc&minPrice=100000&inStock=true");
    cleanup();
    await open("?category=9118&minPrice=100000");
    expect(hrefOf("하위 카테고리", "조명")).toBe("/?category=9119&minPrice=100000");
    expect(hrefOf("카테고리 경로", "홈인테리어")).toBe("/?category=9006&minPrice=100000");
    expect(hrefOf("하위 카테고리", "전체")).toBe("/?category=9006&minPrice=100000");
  });

  it("하위 카테고리 탭에서 지금 있는 곳을 알려 준다 (product.front#128)", async () => {
    const current = () => within(screen.getByRole("navigation", { name: "하위 카테고리" }))
      .getAllByRole("link").filter((a) => a.getAttribute("aria-current") === "page").map((a) => a.textContent);
    await open("?category=9006");
    expect(current()).toEqual(["전체"]);
    cleanup();
    await open("?category=9118");
    expect(current()).toEqual(["가구"]);
  });

  it("0건이면 카테고리에 남는 초기화와 같은 카테고리 상품을 보여 준다", async () => {
    await open("?category=9006&sort=price_asc&maxPrice=1");
    expect(screen.getByRole("link", { name: "필터 초기화" })).toHaveAttribute("href", "/?category=9006&sort=price_asc");
    expect(screen.getByRole("heading", { level: 2, name: "홈인테리어 인기 상품" })).toBeInTheDocument();
    expect(cards()).toHaveLength(8);
    expect(requested.some((u) => u.includes("/main/best"))).toBe(false);
  });

  it("카테고리 자체가 비었으면 전체 상품과 전체 인기 상품으로 이어 준다", async () => {
    await open("?category=9200");
    expect(screen.getByRole("link", { name: "전체 상품 보기" })).toHaveAttribute("href", "/");
    expect(screen.getByRole("heading", { level: 2, name: "인기 상품" })).toBeInTheDocument();
    expect(screen.getByText("많이 팔린 상품")).toBeInTheDocument();
  });
});
