import type { MetadataRoute } from "next";
import { fetchAllProductIdsOnServer, fetchCategoriesOnServer } from "@/lib/product-server";
import { PRODUCT_SITE_URL, productUrl } from "@/lib/product-seo";

/**
 * /sitemap.xml - 상품 목록, canonical 카테고리 URL, 판매 중인 상품 상세(gateway#332, product.front#116).
 *
 * 빌드 타임에 만들지 않는다 - 조회 주소가 클러스터 내부라 GitHub 호스티드 러너 빌드에서 풀리지 않는다
 * (store.front#53). 카테고리 조회 실패는 빈 목록으로 우아하게 처리하고, 상품 조회 실패만 throw 해서
 * 빈 sitemap 이 200 으로 노출되는 것을 막는다.
 *
 * @author antigravity
 * @since 2026-12-25
 * @see {@link https://github.com/lee-dohyun/product.front/issues/116}
 */
export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [productResult, categoryResult] = await Promise.all([
    fetchAllProductIdsOnServer(),
    fetchCategoriesOnServer(),
  ]);
  if (productResult.status !== "ok") throw new Error("sitemap: product-api 조회 실패");

  const categoryEntries: MetadataRoute.Sitemap =
    categoryResult.status === "ok"
      ? categoryResult.data.map((cat) => ({
          url: `${PRODUCT_SITE_URL}/?category=${encodeURIComponent(String(cat.id))}`,
          changeFrequency: "daily" as const,
          priority: 0.9,
        }))
      : [];

  return [
    { url: `${PRODUCT_SITE_URL}/`, changeFrequency: "daily", priority: 1 },
    ...categoryEntries,
    ...productResult.data.map((id) => ({ url: productUrl(id), changeFrequency: "daily" as const, priority: 0.8 })),
  ];
}
