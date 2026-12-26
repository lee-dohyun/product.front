import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { generateMetadata } from "./page";

const metadata = (params: Record<string, string | undefined>) => generateMetadata({ searchParams: Promise.resolve(params) });

const categories = [
  { id: 9001, name: "패션의류", parentId: null, sortOrder: 1 },
  { id: 9101, name: "상의", parentId: 9001, sortOrder: 1 },
];
beforeEach(() => vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(categories)))));
afterEach(() => vi.unstubAllGlobals());

describe("상품 목록 문서 제목 (product.front#109)", () => {
  it("카테고리 이름을 넣고, 하위 카테고리는 상위 이름까지 넣는다", async () => {
    expect((await metadata({ category: "9001" })).title).toBe("패션의류 | PosSelect");
    expect((await metadata({ category: "9101", inStock: "true" })).title).toBe("상의 - 패션의류 | PosSelect");
  });

  it("없는 카테고리나 조회 실패는 기본 제목으로 돌아간다", async () => {
    expect((await metadata({ category: "1" })).title).toBe("상품 목록 | PosSelect");
    vi.stubGlobal("fetch", vi.fn(async () => new Response(null, { status: 500 })));
    expect((await metadata({ category: "9001" })).title).toBe("상품 목록 | PosSelect");
  });
});

describe("상품 목록 색인 정책", () => {
  it("검색·정렬·필터 결과는 noindex, follow", async () => {
    for (const params of [{ q: "키보드" }, { sort: "price_asc" }, { minPrice: "1000" }, { inStock: "true", category: "1" }]) {
      expect((await metadata(params)).robots).toEqual({ index: false, follow: true });
    }
  });

  it("전체·카테고리 목록은 색인하고 canonical 을 준다", async () => {
    expect(await metadata({ pages: "3" })).toMatchObject({ alternates: { canonical: "https://product.posselect.com/" } });
    expect(await metadata({ category: "9003", sort: "latest" })).toMatchObject({
      alternates: { canonical: "https://product.posselect.com/?category=9003" },
    });
  });
});
