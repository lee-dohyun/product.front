"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { findCategoryBreadcrumb, getVisibleCategoryPills, type Category } from "@/lib/categories";
import {
  SORT_OPTIONS,
  listPageHref,
  type ProductListFilter,
  type ProductPage,
  type ProductSort,
  type ProductSummary,
} from "@/lib/product-list";
import ProductListClient from "./ProductListClient";
import { ActiveConditions, FilterFields, FilterSheet } from "./ProductListControls";

/**
 * 상품 목록 화면의 배치(product.front#128). 하위 카테고리는 이동(탭), 왼쪽은 필터, 상품 바로 위는 개수와 정렬이다.
 *
 * 조건은 화면 주소에만 둔다 - 바꾸면 새 주소로 이동하고 `page.tsx` 가 첫 쪽을 서버에서 다시 받는다. 목록만 조건별
 * `key` 로 새로 만들고 이 틀은 남겨서, 조건을 바꿔도 누르던 자리의 초점이 유지된다.
 */
export default function ProductListView({ filter, initialPage, initialPages, popular, popularInCategory, categories }: Readonly<{
  filter: ProductListFilter;
  initialPage: ProductPage | null;
  initialPages: number;
  popular: ProductSummary[];
  popularInCategory: boolean;
  categories: Category[];
}>) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const filterKey = listPageHref(filter);

  // 이동이 끝나기 전에 또 바꿔도 앞의 변경을 잃지 않게, 마지막으로 요청한 조건 위에 덧댄다.
  const wanted = useRef(filter);
  useEffect(() => {
    wanted.current = filter;
  }, [filter]);
  const apply = (change: Partial<ProductListFilter>) => {
    wanted.current = { ...wanted.current, ...change };
    const href = listPageHref(wanted.current);
    startTransition(() => router.push(href));
  };

  // 목록이 다시 읽은 전체 개수. 다른 조건에서 온 값은 쓰지 않는다.
  const [latest, setLatest] = useState<{ key: string; total: number } | null>(null);
  const total = latest?.key === filterKey ? latest.total : initialPage?.total ?? null;

  const path = findCategoryBreadcrumb(categories, filter.category);
  const current = path.at(-1) ?? null;
  const ancestors = path.slice(0, -1);
  let title = "상품 목록";
  if (filter.q) title = `"${filter.q}" 검색 결과`;
  else if (current) title = current.name;

  const tabs = getVisibleCategoryPills(categories, filter.category);
  const allId = tabs[0]?.parentId ?? null;
  const tabItems = [
    { id: allId === null ? null : String(allId), name: "전체" },
    ...tabs.map((c) => ({ id: String(c.id), name: c.name })),
  ];

  return (
    <main className="product-list-main">
      {current && (
        <nav
          aria-label="카테고리 경로"
          className={`text-sm text-muted flex-wrap items-center gap-x-1.5 ${ancestors.length > 0 ? "flex" : "hidden lg:flex"}`}
        >
          <Link href="/" className="inline-flex items-center min-h-6 min-w-6 hover:underline">전체 상품</Link>
          {ancestors.map((cat) => (
            <span key={cat.id} className="inline-flex items-center gap-1.5">
              <span aria-hidden="true">/</span>
              <Link
                href={listPageHref({ ...filter, category: String(cat.id) })}
                className="inline-flex items-center min-h-6 min-w-6 hover:underline"
              >
                {cat.name}
              </Link>
            </span>
          ))}
        </nav>
      )}
      <h1 className="page-title m-0! break-words">{title}</h1>

      {tabs.length > 0 && (
        <nav aria-label="하위 카테고리" className="category-tabs">
          {tabItems.map((tab) => (
            <Link
              key={tab.id ?? "all"}
              href={listPageHref({ ...filter, category: tab.id })}
              aria-current={filter.category === tab.id ? "page" : undefined}
            >
              {tab.name}
            </Link>
          ))}
        </nav>
      )}

      <div className="mt-2 lg:mt-4 lg:grid lg:grid-cols-[208px_minmax(0,1fr)] lg:gap-6">
        <aside aria-label="필터" className="hidden lg:block">
          <FilterFields filter={filter} onChange={apply} />
        </aside>
        <div className="min-w-0" aria-busy={pending}>
          {/* 휴대폰: 개수·정렬 줄만 위에 붙고 조건은 그 아래 줄. PC: 개수 · 조건 · 정렬이 한 줄. */}
          <div className="contents lg:flex lg:items-center lg:gap-4 lg:mb-3 lg:min-h-9">
            <div className="list-toolbar">
              <div className="flex items-center gap-3 lg:order-1 lg:shrink-0">
                <div className="lg:hidden">
                  <FilterSheet filter={filter} total={total} onChange={apply} />
                </div>
                <p className="text-sm m-0!" aria-live="polite">
                  {!pending && total !== null && `총 ${total.toLocaleString("ko-KR")}개`}
                </p>
              </div>
              <div className="lg:order-3 lg:ml-auto lg:shrink-0">
                <label htmlFor="product-sort" className="sr-only">정렬</label>
                <select
                  id="product-sort"
                  className="input max-lg:min-h-12!"
                  value={filter.sort}
                  onChange={(e) => apply({ sort: e.target.value as ProductSort })}
                >
                  {SORT_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>{option.label}</option>
                  ))}
                </select>
              </div>
            </div>
            <ActiveConditions filter={filter} onChange={apply} className="max-lg:mb-3 lg:order-2" />
          </div>
          <ProductListClient
            key={filterKey}
            filter={filter}
            initialPage={initialPage}
            initialPages={initialPages}
            popular={popular}
            popularTitle={popularInCategory && current ? `${current.name} 인기 상품` : undefined}
            pending={pending}
            onTotal={(value) => setLatest({ key: filterKey, total: value })}
          />
        </div>
      </div>
    </main>
  );
}
