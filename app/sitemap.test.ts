import { beforeEach, describe, expect, it, vi } from "vitest";
import sitemap from "./sitemap";
import { fetchAllProductIdsOnServer, fetchCategoriesOnServer } from "@/lib/product-server";

vi.mock("@/lib/product-server", () => ({
  fetchAllProductIdsOnServer: vi.fn(),
  fetchCategoriesOnServer: vi.fn(),
}));

beforeEach(() => {
  vi.resetAllMocks();
});

describe("sitemap (product.front#116)", () => {
  it("루트, canonical 카테고리 URL, 상품 상세 URL 을 포함한다", async () => {
    vi.mocked(fetchAllProductIdsOnServer).mockResolvedValue({ status: "ok", data: [1, 2] });
    vi.mocked(fetchCategoriesOnServer).mockResolvedValue({
      status: "ok",
      data: [{ id: 10, name: "POS", parentId: null, sortOrder: 1 }],
    });

    const entries = await sitemap();
    expect(entries.map((e) => e.url)).toEqual([
      "https://product.posselect.com/",
      "https://product.posselect.com/?category=10",
      "https://product.posselect.com/products/1",
      "https://product.posselect.com/products/2",
    ]);
  });

  it("카테고리 조회가 실패해도 루트와 상품 URL 은 정상 반환한다", async () => {
    vi.mocked(fetchAllProductIdsOnServer).mockResolvedValue({ status: "ok", data: [5] });
    vi.mocked(fetchCategoriesOnServer).mockResolvedValue({ status: "error" });

    const entries = await sitemap();
    expect(entries.map((e) => e.url)).toEqual([
      "https://product.posselect.com/",
      "https://product.posselect.com/products/5",
    ]);
  });
});
