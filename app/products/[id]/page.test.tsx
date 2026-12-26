import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { fetchProductDetailOnServer, type ProductDetail } from "@/lib/product-server";
import ProductDetailPage from "./page";

vi.mock("next/headers", () => ({ cookies: async () => ({ has: () => false }) }));
vi.mock("next/navigation", () => ({ notFound: vi.fn(), useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/lib/product-server", () => ({
  fetchProductDetailOnServer: vi.fn(),
  fetchSaleSuspendedOnServer: vi.fn(async () => false),
}));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const product = (isDemo?: boolean): ProductDetail => ({
  id: 7, category: { id: 10, name: "POS" }, name: "프린터", description: null, price: 1000, stockQuantity: 1,
  images: [], options: [], variants: [], ...(isDemo === undefined ? {} : { isDemo }),
});

async function renderPage(p: ProductDetail) {
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input) =>
    String(input) === `/api/products/${p.id}`
      ? new Response(JSON.stringify(p), { status: 200 })
      : new Response(null, { status: 404 }));
  vi.mocked(fetchProductDetailOnServer).mockResolvedValue({ status: "ok", data: p });
  return render(await ProductDetailPage({ params: Promise.resolve({ id: "7" }) }));
}

describe("상품 상세의 데모 표시(gateway#447)", () => {
  it("데모 상품은 구조화 데이터를 내지 않고 실제 판매가 아니라고 알린다", async () => {
    const { container } = await renderPage(product(true));
    expect(container.querySelector('script[type="application/ld+json"]')).toBeNull();
    expect(screen.getByRole("note").textContent).toContain("실제로 판매하지 않으며");
  });

  it.each([[false], [undefined]])("데모가 아니면(isDemo=%s) 지금과 같다", async (isDemo) => {
    const { container } = await renderPage(product(isDemo));
    const ld = container.querySelector('script[type="application/ld+json"]');
    expect(JSON.parse(ld!.innerHTML)).toMatchObject({ "@type": "Product", name: "프린터" });
    expect(screen.queryByRole("note")).toBeNull();
  });
});
