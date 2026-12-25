import type { Metadata } from "next";
import { fetchCategoriesOnServer, fetchFirstProductPageOnServer } from "@/lib/product-server";
import { PRODUCT_SITE_URL } from "@/lib/product-seo";
import { isNarrowed, listPageHref, parseListFilter, type ProductListFilter } from "@/lib/product-list";
import ProductListClient from "./ProductListClient";

/**
 * 상품 목록 - 첫 쪽 및 카테고리 트리 서버 렌더(product.front#74, product.front#116).
 *
 * 빌드 타임에 프리렌더하지 않는다(서버 조회 주소가 클러스터 내부, store.front#53). HTML 은 매 요청 렌더하고
 * product-api 호출은 revalidate 주기당 1회다.
 *
 * @author antigravity
 * @since 2026-12-25
 * @see {@link https://github.com/lee-dohyun/product.front/issues/116}
 */
export const dynamic = "force-dynamic";

type SearchParams = Record<string, string | string[] | undefined>;
type PageProps = { searchParams: Promise<SearchParams> };

function single(value: string | string[] | undefined): string | null {
  const v = Array.isArray(value) ? value[0] : value;
  return v ? v : null;
}

function filterOf(params: SearchParams): ProductListFilter {
  return parseListFilter((name) => single(params[name]));
}

export async function generateMetadata({ searchParams }: PageProps): Promise<Metadata> {
  const filter = filterOf(await searchParams);
  const { q, category } = filter;
  // 검색·정렬·필터 결과 쪽은 색인하지 않는다 - 조건 조합마다 얇은 중복 페이지가 생긴다.
  const robots = { index: false, follow: true };
  if (q) {
    return { title: `"${q}" 검색 결과 | PosSelect`, robots };
  }
  if (isNarrowed(filter)) {
    return { robots };
  }
  const canonical = category ? `${PRODUCT_SITE_URL}/?category=${encodeURIComponent(category)}` : `${PRODUCT_SITE_URL}/`;
  return { alternates: { canonical } };
}

export default async function ProductListPage({ searchParams }: PageProps) {
  const filter = filterOf(await searchParams);
  const [result, categoriesResult] = await Promise.all([
    fetchFirstProductPageOnServer(filter),
    fetchCategoriesOnServer(),
  ]);
  return (
    <ProductListClient
      key={listPageHref(filter)}
      filter={filter}
      initialPage={result.status === "ok" ? result.data : null}
      categories={categoriesResult.status === "ok" ? categoriesResult.data : []}
    />
  );
}
