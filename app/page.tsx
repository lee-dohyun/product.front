import { cache } from "react";
import type { Metadata } from "next";
import {
  fetchCategoriesOnServer,
  fetchPopularInCategoryOnServer,
  fetchPopularProductsOnServer,
  fetchProductPagesOnServer,
} from "@/lib/product-server";
import { PRODUCT_SITE_URL } from "@/lib/product-seo";
import { isNarrowed, listPageHref, parseListFilter, parsePages, type ProductListFilter } from "@/lib/product-list";
import { findCategoryBreadcrumb } from "@/lib/categories";
import ProductListClient from "./ProductListClient";

/**
 * 상품 목록 - 펼친 쪽까지의 상품 및 카테고리 트리 서버 렌더(product.front#74, product.front#116).
 *
 * 빌드 타임에 프리렌더하지 않는다(서버 조회 주소가 클러스터 내부, store.front#53). HTML 은 매 요청 렌더하고
 * product-api 호출은 revalidate 주기당 1회다.
 *
 * @author antigravity
 * @since 2026-12-25
 * @see {@link https://github.com/lee-dohyun/product.front/issues/116}
 */
export const dynamic = "force-dynamic";

/** 0건 화면의 인기 상품 수. 2열·4열 어느 쪽에서도 줄이 꽉 찬다. */
const POPULAR_LIMIT = 8;

/** 제목과 본문이 한 요청 안에서 같은 카테고리 조회를 나눠 쓴다. */
const loadCategories = cache(() => fetchCategoriesOnServer());

/** 카테고리 화면의 문서 제목. 하위 카테고리는 상위 이름을 붙여 어디인지 알게 한다(product.front#109). */
async function listTitle(category: string | null): Promise<string> {
  if (category) {
    const result = await loadCategories();
    const path = result.status === "ok" ? findCategoryBreadcrumb(result.data, category) : [];
    if (path.length > 0) return `${path.map((c) => c.name).reverse().join(" - ")} | PosSelect`;
  }
  return "상품 목록 | PosSelect";
}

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
  const title = await listTitle(category);
  if (isNarrowed(filter)) {
    return { title, robots };
  }
  const canonical = category ? `${PRODUCT_SITE_URL}/?category=${encodeURIComponent(category)}` : `${PRODUCT_SITE_URL}/`;
  return { title, alternates: { canonical } };
}

export default async function ProductListPage({ searchParams }: PageProps) {
  const params = await searchParams;
  const filter = filterOf(params);
  const pages = parsePages(single(params.pages));
  const [result, categoriesResult] = await Promise.all([fetchProductPagesOnServer(filter, pages), loadCategories()]);
  const isEmpty = result.status === "ok" && result.data.items.length === 0;
  // 보던 카테고리에 살 수 있는 상품이 있으면 그것을, 없으면 전체 인기 상품을 보여 준다(product.front#127).
  const inCategory = isEmpty && filter.category ? await fetchPopularInCategoryOnServer(filter.category, POPULAR_LIMIT) : [];
  const popular = isEmpty && inCategory.length === 0 ? await fetchPopularProductsOnServer(POPULAR_LIMIT) : inCategory;
  return (
    <ProductListClient
      key={listPageHref(filter)}
      filter={filter}
      initialPage={result.status === "ok" ? result.data : null}
      initialPages={pages}
      popular={popular}
      popularInCategory={inCategory.length > 0}
      categories={categoriesResult.status === "ok" ? categoriesResult.data : []}
    />
  );
}
