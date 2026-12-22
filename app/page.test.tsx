import { describe, expect, it } from "vitest";
import { generateMetadata } from "./page";

const metadata = (params: Record<string, string | undefined>) => generateMetadata({ searchParams: Promise.resolve(params) });

describe("상품 목록 색인 정책", () => {
  it("검색·정렬·필터 결과는 noindex, follow", async () => {
    for (const params of [{ q: "키보드" }, { sort: "price_asc" }, { minPrice: "1000" }, { inStock: "true", category: "1" }]) {
      expect((await metadata(params)).robots).toEqual({ index: false, follow: true });
    }
  });

  it("전체·카테고리 목록은 색인하고 canonical 을 준다", async () => {
    expect(await metadata({})).toEqual({ alternates: { canonical: "https://product.posselect.com/" } });
    expect(await metadata({ category: "9003", sort: "latest" })).toEqual({
      alternates: { canonical: "https://product.posselect.com/?category=9003" },
    });
  });
});
