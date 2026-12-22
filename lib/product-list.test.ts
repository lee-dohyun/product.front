import { describe, expect, it } from "vitest";
import {
  NO_FILTER,
  PAGE_SIZE,
  appendPage,
  fetchProductPage,
  isNarrowed,
  listPageHref,
  parseListFilter,
  productListUrl,
  type ProductListFilter,
  type ProductSummary,
} from "./product-list";

const product = (id: number): ProductSummary => ({
  id,
  categoryId: 1,
  name: `상품 ${id}`,
  price: 1000,
  stockQuantity: 1,
  thumbnailUrl: null,
});

const respond = (items: ProductSummary[], total?: string, status = 200) =>
  (async () =>
    new Response(JSON.stringify(items), {
      status,
      headers: total === undefined ? {} : { "X-Total-Count": total },
    })) as unknown as typeof fetch;

describe("productListUrl", () => {
  it("page·size 를 항상 싣고 카테고리·검색어는 있을 때만", () => {
    expect(productListUrl(NO_FILTER, 0)).toBe(`/api/products?page=0&size=${PAGE_SIZE}`);
    expect(productListUrl({ ...NO_FILTER, category: "9003", q: "방울 토마토" }, 2)).toBe(
      `/api/products?categoryId=9003&q=%EB%B0%A9%EC%9A%B8+%ED%86%A0%EB%A7%88%ED%86%A0&page=2&size=${PAGE_SIZE}`,
    );
  });
});

describe("fetchProductPage", () => {
  it("전체 개수는 X-Total-Count 에서 읽는다", async () => {
    const page = await fetchProductPage(NO_FILTER, 0, respond([product(1)], "129"));
    expect(page).toEqual({ items: [product(1)], total: 129 });
  });
  it("헤더가 없거나 숫자가 아니면 받은 것이 전부다", async () => {
    const items = [product(1), product(2)];
    expect((await fetchProductPage(NO_FILTER, 0, respond(items))).total).toBe(2);
    expect((await fetchProductPage(NO_FILTER, 0, respond(items, "abc"))).total).toBe(2);
  });
  it("실패 응답은 던진다", async () => {
    await expect(fetchProductPage(NO_FILTER, 0, respond([], undefined, 500))).rejects.toThrow();
  });
});

describe("appendPage", () => {
  it("이미 있는 상품은 다시 붙이지 않는다", () => {
    expect(appendPage([product(3), product(2)], [product(2), product(1)]).map((p) => p.id)).toEqual([3, 2, 1]);
  });
});

describe("목록 조건과 화면 주소 (gateway#413)", () => {
  const parse = (query: string) => {
    const params = new URLSearchParams(query);
    return parseListFilter((name) => params.get(name));
  };

  it("주소로 만들었다가 다시 읽으면 같은 조건이다(새로고침·공유)", () => {
    const filter: ProductListFilter = {
      category: "9003", q: "방울 토마토", sort: "price_asc", minPrice: 0, maxPrice: 50000, inStock: true,
    };
    expect(parse(listPageHref(filter).slice(2))).toEqual(filter);
    expect(listPageHref(NO_FILTER)).toBe("/");
    expect(parse("")).toEqual(NO_FILTER);
  });

  it("product-api 요청에 조건을 싣는다", () => {
    expect(productListUrl({ ...NO_FILTER, sort: "rating_desc", minPrice: 1000, inStock: true }, 1)).toBe(
      `/api/products?sort=rating_desc&minPrice=1000&inStock=true&page=1&size=${PAGE_SIZE}`,
    );
  });

  it.each([
    "sort=cheapest", "minPrice=-1", "maxPrice=abc", "minPrice=1.5", "minPrice=2000&maxPrice=1000", "inStock=yes",
  ])("잘못된 값(%s)은 조건 없음으로 본다", (query) => {
    expect(parse(query)).toEqual(NO_FILTER);
  });

  it("카테고리·검색어만으로는 필터가 걸린 것이 아니다", () => {
    expect(isNarrowed({ ...NO_FILTER, category: "1", q: "a" })).toBe(false);
    expect(isNarrowed({ ...NO_FILTER, minPrice: 0 })).toBe(true);
    expect(isNarrowed({ ...NO_FILTER, sort: "price_desc" })).toBe(true);
  });
});
