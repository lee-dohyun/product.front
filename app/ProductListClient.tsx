"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { Button, EmptyState, ProductCard, SkeletonCard } from "@posselect/ui";
import {
  findCategoryBreadcrumb,
  getVisibleCategoryPills,
  type Category,
} from "@/lib/categories";
import { buildLoginRedirectUrl, computeDiscountPercent } from "@/lib/product-detail";
import {
  PAGE_SIZE,
  appendPage,
  clearConditions,
  expandedListHref,
  fetchProductPage,
  hasConditions,
  isNarrowed,
  listPageHref,
  loadPages,
  parsePages,
  type ProductListFilter,
  type ProductPage,
  type ProductSummary,
} from "@/lib/product-list";
import ProductListControls from "./ProductListControls";

const SKELETON_COUNT = 8;

/** 뒤로 가기·새로 고침으로 열린 문서인가. 이때는 서버가 최대 1분 전 값을 줄 수 있어 다시 읽는다. */
function isReturnVisit(): boolean {
  const [entry] = performance.getEntriesByType?.("navigation") ?? [];
  const type = (entry as PerformanceNavigationTiming | undefined)?.type;
  return type === "back_forward" || type === "reload";
}

const fetchPages = (filter: ProductListFilter, pages: number): Promise<ProductPage> =>
  loadPages(pages, (page, size) => fetchProductPage(filter, page, fetch, size));

/**
 * 상품 목록의 상호작용 부분(product.front#74, product.front#116).
 *
 * 펼친 쪽까지는 서버 렌더가 받아 `initialPage` 로 넘긴다. 「더보기」로 펼친 쪽수는 주소의 `pages` 에 남겨,
 * 상세에서 뒤로 오거나 새로 고쳐도 서버가 같은 길이의 목록을 주고 브라우저가 보던 위치를 되살린다
 * (product.front#108). 카테고리 브레드크럼·하위 카테고리 필·결과 수·
 * 활성 필터 칩·가격 프리셋·`<ProductCard>`·낙관적 찜 토글·`<EmptyState>`·`<SkeletonCard>` 를 제공한다.
 *
 * @author antigravity
 * @since 2026-12-25
 * @see {@link https://github.com/lee-dohyun/product.front/issues/116}
 */
export default function ProductListClient({
  filter,
  initialPage,
  initialPages = 1,
  popular = [],
  popularInCategory = false,
  categories = [],
}: Readonly<{
  filter: ProductListFilter;
  initialPage: ProductPage | null;
  /** `initialPage` 에 담긴 쪽수(주소의 `pages`). */
  initialPages?: number;
  /** 결과가 0건일 때만 온다. */
  popular?: ProductSummary[];
  /** `popular` 이 보던 카테고리의 상품인가(product.front#127). */
  popularInCategory?: boolean;
  categories?: Category[];
}>) {
  const [products, setProducts] = useState<ProductSummary[]>(initialPage?.items ?? []);
  const [total, setTotal] = useState(initialPage?.total ?? 0);
  const [nextPage, setNextPage] = useState(initialPage ? initialPages : 0);
  const [loadingInitial, setLoadingInitial] = useState(!initialPage);
  const [controlsPending, setControlsPending] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadMoreFailed, setLoadMoreFailed] = useState(false);

  const [wishlistedIds, setWishlistedIds] = useState<Set<number>>(new Set());
  const [isAuthenticated, setIsAuthenticated] = useState<boolean | null>(null);
  const [wishlistError, setWishlistError] = useState<string | null>(null);

  // 조건이 바뀐 뒤 도착한 이전 조건의 응답을 버린다.
  const filterKey = listPageHref(filter);
  const latestFilterKey = useRef(filterKey);

  // 지금 화면에 펼쳐진 쪽수. 다시 읽는 사이 「더보기」를 누르면 짧은 옛 응답으로 덮지 않는다.
  const shownPages = useRef(initialPage ? initialPages : 0);

  useEffect(() => {
    latestFilterKey.current = filterKey;
    // 앱 안에서 뒤로 온 경우 Next 는 「더보기」 이전의 첫 화면을 되살린다. 주소의 쪽수가 기준이다.
    const wanted = Math.max(initialPages, parsePages(new URLSearchParams(window.location.search).get("pages")));
    if (initialPage && wanted === initialPages) return;
    let cancelled = false;
    fetchPages(filter, wanted)
      .then((page) => {
        if (cancelled) return;
        shownPages.current = wanted;
        setProducts(page.items);
        setTotal(page.total);
        setNextPage(wanted);
      })
      .catch(() => {
        // 서버가 준 목록이 있으면 그대로 둔다.
        if (cancelled || initialPage) return;
        setProducts([]);
        setTotal(0);
        setNextPage(1);
      })
      .finally(() => {
        if (cancelled) return;
        setLoadingInitial(false);
        setLoadingMore(false);
        setLoadMoreFailed(false);
      });
    return () => {
      cancelled = true;
    };
  }, [filter, filterKey, initialPage, initialPages]);

  const refreshWishlist = useCallback(async () => {
    try {
      const res = await fetch("/api/wishlists/product-ids", { credentials: "include" });
      if (res.status === 401 || res.status === 403) {
        setIsAuthenticated(false);
        setWishlistedIds(new Set());
        return;
      }
      if (!res.ok) return;
      const payload: unknown = await res.json();
      setIsAuthenticated(true);
      if (Array.isArray(payload)) {
        setWishlistedIds(new Set(payload.map(Number).filter(Number.isFinite)));
      }
    } catch {
      // 비로그인 또는 네트워크 오류 시 찜 표시를 그대로 둔다.
    }
  }, []);

  /** 펼쳐 둔 만큼 다시 읽어 재고·가격을 맞춘다. 실패하면 보던 목록을 그대로 둔다. */
  const refreshProducts = useCallback(async () => {
    const pages = shownPages.current;
    if (pages === 0) return;
    try {
      const page = await fetchPages(filter, pages);
      if (latestFilterKey.current !== filterKey || shownPages.current !== pages) return;
      setProducts(page.items);
      setTotal(page.total);
    } catch {
      // 다음 방문 때 다시 읽는다.
    }
  }, [filter, filterKey]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- 응답을 받은 뒤에만 상태를 바꾼다
    void refreshWishlist();
  }, [refreshWishlist]);

  useEffect(() => {
    if (isReturnVisit()) void refreshProducts();
    // bfcache 로 돌아오면 화면이 통째로 되살아나 effect 가 다시 돌지 않는다.
    const onPageShow = (event: PageTransitionEvent) => {
      if (!event.persisted) return;
      void refreshWishlist();
      void refreshProducts();
    };
    window.addEventListener("pageshow", onPageShow);
    return () => window.removeEventListener("pageshow", onPageShow);
  }, [refreshProducts, refreshWishlist]);

  const toggleWishlist = async (productId: number) => {
    setWishlistError(null);
    if (isAuthenticated === false) {
      window.location.assign(buildLoginRedirectUrl(window.location.href));
      return;
    }
    const wasWishlisted = wishlistedIds.has(productId);
    setWishlistedIds((prev) => {
      const next = new Set(prev);
      if (wasWishlisted) next.delete(productId);
      else next.add(productId);
      return next;
    });
    try {
      const res = wasWishlisted
        ? await fetch(`/api/wishlists/${productId}`, { method: "DELETE", credentials: "include" })
        : await fetch(`/api/wishlists?productId=${productId}`, { method: "POST", credentials: "include" });
      if (res.status === 401) {
        window.location.assign(buildLoginRedirectUrl(window.location.href));
        return;
      }
      if (!res.ok && !(res.status === 409 && !wasWishlisted)) {
        throw new Error("wishlist toggle failed");
      }
    } catch {
      // 실패하면 낙관적 토글을 되돌린다.
      setWishlistedIds((prev) => {
        const next = new Set(prev);
        if (wasWishlisted) next.add(productId);
        else next.delete(productId);
        return next;
      });
      setWishlistError("찜 상태를 변경하지 못했습니다. 잠시 후 다시 시도해 주세요.");
    }
  };

  const loadMore = async () => {
    const requestedFor = filterKey;
    setLoadingMore(true);
    setLoadMoreFailed(false);
    try {
      const page = await fetchProductPage(filter, nextPage);
      if (latestFilterKey.current !== requestedFor) return;
      setProducts((current) => appendPage(current, page.items));
      setTotal(page.total);
      setNextPage(nextPage + 1);
      shownPages.current = nextPage + 1;
      window.history.replaceState(null, "", expandedListHref(filter, nextPage + 1));
    } catch {
      if (latestFilterKey.current === requestedFor) setLoadMoreFailed(true);
    } finally {
      if (latestFilterKey.current === requestedFor) setLoadingMore(false);
    }
  };

  const breadcrumb = useMemo(
    () => findCategoryBreadcrumb(categories, filter.category),
    [categories, filter.category],
  );
  const categoryPills = useMemo(
    () => getVisibleCategoryPills(categories, filter.category),
    [categories, filter.category],
  );
  const activeCategory = breadcrumb.length > 0 ? breadcrumb[breadcrumb.length - 1] : null;
  let headingTitle = "상품 목록";
  if (filter.q) headingTitle = `"${filter.q}" 검색 결과`;
  else if (activeCategory) headingTitle = activeCategory.name;
  const hasMore = nextPage * PAGE_SIZE < total;
  const hasAnyFilter = !!(filter.category || filter.q || isNarrowed(filter));
  const canClear = hasConditions(filter);
  let emptyTitle = hasAnyFilter ? "조건에 맞는 상품이 없습니다" : "등록된 상품이 없습니다";
  if (filter.q) emptyTitle = `"${filter.q}"에 맞는 상품이 없습니다`;
  const showSkeleton = loadingInitial || controlsPending;

  return (
    <main className="max-w-5xl mx-auto p-4 md:p-8">
      {breadcrumb.length > 0 && (
        <nav aria-label="카테고리 경로" className="text-sm text-muted mb-2 flex flex-wrap items-center gap-x-1.5">
          <Link href="/" className="inline-flex items-center min-h-6 min-w-6 hover:underline">전체</Link>
          {breadcrumb.map((cat) => (
            <span key={cat.id} className="inline-flex items-center gap-1.5">
              <span aria-hidden="true">/</span>
              <Link href={listPageHref({ ...filter, category: String(cat.id) })} className="inline-flex items-center min-h-6 min-w-6 hover:underline">
                {cat.name}
              </Link>
            </span>
          ))}
        </nav>
      )}

      <div className="flex flex-wrap items-baseline justify-between gap-2 mb-4">
        <h1 className="m-0">{headingTitle}</h1>
        {!showSkeleton && (
          <p className="text-sm text-muted m-0">총 {total.toLocaleString("ko-KR")}개</p>
        )}
      </div>

      {categoryPills.length > 0 && (
        <nav aria-label="하위 카테고리" className="flex gap-2 mb-3 sm:mb-5 overflow-x-auto sm:flex-wrap">
          {categoryPills.map((cat) => {
            const active = filter.category === String(cat.id);
            return (
              <Link
                key={cat.id}
                href={listPageHref({ ...filter, category: String(cat.id) })}
                className={`tag no-underline shrink-0 min-h-8 ${active ? "tag-accent" : "tag-neutral"}`}
                aria-current={active ? "page" : undefined}
              >
                {cat.name}
              </Link>
            );
          })}
        </nav>
      )}

      <ProductListControls
        filter={filter}
        categories={categories}
        onPendingChange={setControlsPending}
      />

      {wishlistError && (
        <p role="alert" className="text-sm mb-4" style={{ color: "var(--color-danger)" }}>
          {wishlistError}
        </p>
      )}

      {showSkeleton ? (
        <div
          className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4"
          aria-busy="true"
          aria-label="상품 목록 불러오는 중"
        >
          {Array.from({ length: SKELETON_COUNT }, (_, i) => (
            <SkeletonCard key={i} />
          ))}
        </div>
      ) : products.length === 0 ? (
        <EmptyState
          icon={
            <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
              <circle cx="11" cy="11" r="8" />
              <path d="m21 21-4.3-4.3" />
            </svg>
          }
          title={emptyTitle}
          description={hasAnyFilter ? "다른 검색어나 카테고리로 찾거나, 조건을 풀어 보세요." : "곧 새로운 상품이 등록될 예정입니다."}
          action={
            hasAnyFilter ? (
              <Link href={canClear ? listPageHref(clearConditions(filter)) : "/"} className="btn btn-primary">
                {canClear ? "필터 초기화" : "전체 상품 보기"}
              </Link>
            ) : undefined
          }
        />
      ) : (
        <ProductGrid products={products} wishlistedIds={wishlistedIds} onToggleWishlist={toggleWishlist} />
      )}

      {!showSkeleton && products.length === 0 && popular.length > 0 && (
        <section className="mt-10" aria-labelledby="popular-products-heading">
          <h2 id="popular-products-heading" className="heading-md mb-4">
            {popularInCategory && activeCategory ? `${activeCategory.name} 인기 상품` : "인기 상품"}
          </h2>
          <ProductGrid products={popular} wishlistedIds={wishlistedIds} onToggleWishlist={toggleWishlist} />
        </section>
      )}

      {!showSkeleton && hasMore && (
        <div className="mt-8 flex flex-col items-center gap-2">
          {loadMoreFailed && <p className="text-muted">상품을 더 불러오지 못했습니다. 다시 시도해 주세요.</p>}
          <Button variant="secondary" onClick={() => void loadMore()} disabled={loadingMore}>
            {loadingMore ? "불러오는 중…" : `더보기 (${products.length} / ${total})`}
          </Button>
        </div>
      )}
    </main>
  );
}

function ProductGrid({ products, wishlistedIds, onToggleWishlist }: Readonly<{
  products: ProductSummary[];
  wishlistedIds: ReadonlySet<number>;
  onToggleWishlist: (productId: number) => Promise<void>;
}>) {
  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">
      {products.map((product) => {
        const hasDiscount = product.listPrice != null && product.listPrice > product.price;
        return (
          <div key={product.id} className="flex flex-col h-full">
            {product.brand && (
              <div
                className="text-xs text-muted px-2.5 py-1 truncate"
                style={{
                  borderTop: "1px solid var(--color-divider)",
                  borderLeft: "1px solid var(--color-divider)",
                  borderRight: "1px solid var(--color-divider)",
                  background: "var(--color-surface)",
                }}
              >
                {product.brand}
              </div>
            )}
            <ProductCard
              id={product.id}
              href={`/products/${product.id}`}
              name={product.name}
              price={product.price}
              thumbnailUrl={product.thumbnailUrl}
              originalPrice={hasDiscount ? product.listPrice ?? undefined : undefined}
              discountRate={computeDiscountPercent(product.listPrice, product.price) ?? undefined}
              shippingBadge={product.shippingBadge ?? undefined}
              isFreeShipping={product.freeShipping}
              rating={product.ratingAvg ?? undefined}
              reviewCount={product.reviewCount ?? undefined}
              isSoldOut={product.stockQuantity === 0}
              isWishlisted={wishlistedIds.has(product.id)}
              onWishlistClick={() => void onToggleWishlist(product.id)}
            />
          </div>
        );
      })}
    </div>
  );
}
