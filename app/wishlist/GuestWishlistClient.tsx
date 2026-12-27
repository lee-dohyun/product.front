"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Button, EmptyState, ProductCard, SkeletonCard } from "@posselect/ui";
import { buildLoginRedirectUrl, computeDiscountPercent } from "@/lib/product-detail";
import { setWishlisted } from "@/lib/wishlist";

type WishlistEntry = {
  productId: number;
  productName: string;
  price: number | null;
  listPrice: number | null;
  thumbnailUrl: string | null;
  available: boolean;
};

const GRID = "grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4";

/**
 * 비회원 찜 목록 화면.
 *
 * 하트를 눌러 해제해도 카드는 남긴다. 잘못 눌렀을 때 같은 하트로 바로 되돌릴 수 있고, 다시 열면 사라진다.
 * 비회원 찜은 최대 100개라 한 번에 다 받는다.
 *
 * @author leedohyun
 * @since 2026-12-27
 * @see {@link https://github.com/lee-dohyun/gateway/issues/479}
 */
export default function GuestWishlistClient() {
  const [items, setItems] = useState<WishlistEntry[] | null>(null);
  const [removed, setRemoved] = useState<ReadonlySet<number>>(new Set());
  const [loadFailed, setLoadFailed] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/wishlists?page=0&size=100", { credentials: "include" });
      if (!res.ok) throw new Error(`wishlist fetch failed: ${res.status}`);
      const page = (await res.json()) as { content: WishlistEntry[] };
      setItems(page.content);
      setRemoved(new Set());
      setLoadFailed(false);
    } catch {
      setLoadFailed(true);
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- 응답을 받은 뒤에만 상태를 바꾼다
    void load();
    // 상품을 보고 뒤로 오면 화면이 통째로 되살아나 effect 가 다시 돌지 않는다.
    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted) void load();
    };
    window.addEventListener("pageshow", onPageShow);
    return () => window.removeEventListener("pageshow", onPageShow);
  }, [load]);

  const login = () => window.location.assign(buildLoginRedirectUrl(window.location.href));

  const toggle = async (productId: number) => {
    setError(null);
    const wasRemoved = removed.has(productId);
    const show = (isRemoved: boolean) =>
      setRemoved((prev) => {
        const next = new Set(prev);
        if (isRemoved) next.add(productId);
        else next.delete(productId);
        return next;
      });
    show(!wasRemoved);
    const result = await setWishlisted(productId, wasRemoved);
    if (result.status === "ok") return;
    show(wasRemoved);
    if (result.status === "login-required") login();
    else setError(result.message ?? "찜 상태를 변경하지 못했습니다. 잠시 후 다시 시도해 주세요.");
  };

  return (
    <main className="max-w-5xl mx-auto p-4 md:p-8" style={{ minHeight: "100vh" }}>
      <h1 className="mt-0 mb-4">찜 목록</h1>

      <div className="mb-6 flex flex-wrap items-center gap-3">
        <p className="text-muted m-0">
          이 브라우저에 30일 동안 보관됩니다. 로그인하면 계정에 저장되어 다른 기기에서도 볼 수 있습니다.
        </p>
        <Button variant="secondary" onClick={login}>
          로그인
        </Button>
      </div>

      {error && (
        <p role="alert" className="text-sm mb-4" style={{ color: "var(--color-danger)" }}>
          {error}
        </p>
      )}

      {loadFailed ? (
        <div role="alert" className="flex flex-col items-start gap-3">
          <p>찜 목록을 불러오지 못했습니다.</p>
          <Button variant="secondary" onClick={() => void load()}>
            다시 시도
          </Button>
        </div>
      ) : items === null ? (
        <div className={GRID} aria-busy="true" aria-label="찜 목록 불러오는 중">
          {Array.from({ length: 4 }, (_, i) => (
            <SkeletonCard key={i} />
          ))}
        </div>
      ) : items.length === 0 ? (
        <EmptyState
          icon={
            <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
              <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" />
            </svg>
          }
          title="찜한 상품이 없습니다."
          description="마음에 드는 상품의 하트를 눌러 보세요."
          action={
            <Link href="/" className="btn btn-primary">
              상품 둘러보기
            </Link>
          }
        />
      ) : (
        <div className={GRID}>
          {items.map((item) => {
            const price = item.price ?? 0;
            const discountRate = computeDiscountPercent(item.listPrice, price) ?? undefined;
            return (
              <ProductCard
                key={item.productId}
                href={`/products/${item.productId}`}
                name={item.productName}
                price={price}
                thumbnailUrl={item.thumbnailUrl}
                originalPrice={discountRate ? item.listPrice ?? undefined : undefined}
                discountRate={discountRate}
                isSoldOut={!item.available}
                isWishlisted={!removed.has(item.productId)}
                onWishlistClick={() => void toggle(item.productId)}
              />
            );
          })}
        </div>
      )}
    </main>
  );
}
