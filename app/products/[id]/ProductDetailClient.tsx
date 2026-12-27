"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button, EmptyState, Gallery, ProductCard, Tag } from "@posselect/ui";
import { readPurchaseError } from "@/lib/api-error";
import { emitCartChange } from "@/lib/cart-summary";
import {
  buildLoginRedirectUrl,
  buildShippingSummary,
  computeDiscountPercent,
  filterRelatedProducts,
  formatOptionValueLabel,
  sortProductImages,
} from "@/lib/product-detail";
import type { ProductSummary } from "@/lib/product-list";
import type { PublicPolicy } from "@/lib/product-notice";
import type { ProductDetail } from "@/lib/product-server";
import { findMatchingVariant } from "@/lib/variant-matching";
import { isProductWishlisted } from "@/lib/wishlist";
import DemoNotice from "@/app/DemoNotice";
import {
  fetchRestockSubscribedVariantIds,
  subscribeRestockAlert,
  unsubscribeRestockAlert,
} from "@/lib/restock-alerts";
import ProductNotice from "./ProductNotice";
import ProductQa from "./ProductQa";
import ProductQuestionsSection from "./ProductQuestionsSection";
import ProductReviewsSection from "./ProductReviewsSection";

/** 첫 variant 의 옵션값을 기본 선택으로 삼는다. */
function initialSelection(product: ProductDetail | null): Record<number, number> {
  const first = product?.variants[0];
  if (!first) return {};
  const initial: Record<number, number> = {};
  first.optionValues.forEach((ov) => {
    initial[ov.optionId] = ov.valueId;
  });
  return initial;
}

/** 재고·판매 상태 태그. 판매 중단(product.api#100)이 품절보다 앞선다 — 재고와 무관하게 살 수 없다. */
function AvailabilityTag({ saleSuspended, hasVariant, soldOut, stock }: Readonly<{
  saleSuspended: boolean; hasVariant: boolean; soldOut: boolean; stock: number;
}>) {
  if (saleSuspended) return <Tag variant="danger">판매 중단</Tag>;
  if (!hasVariant) return <Tag variant="danger">이 옵션 조합은 판매하지 않습니다</Tag>;
  if (soldOut) return <Tag variant="danger">품절</Tag>;
  return <Tag variant={stock <= 5 ? "warning" : "success"}>재고 {stock}개</Tag>;
}

function cartButtonLabel(s: { saleSuspended: boolean; soldOut: boolean; added: boolean; adding: boolean }): string {
  if (s.saleSuspended) return "판매 중단";
  if (s.soldOut) return "품절";
  if (s.added) return "담았습니다";
  if (s.adding) return "담는 중...";
  return "장바구니 담기";
}

function ProductEmptyFallback() {
  return (
    <main className="max-w-3xl mx-auto p-8">
      <EmptyState
        icon={
          <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
            <circle cx="11" cy="11" r="8" />
            <path d="m21 21-4.3-4.3" />
          </svg>
        }
        title="상품을 찾을 수 없습니다"
        description="삭제되었거나 주소가 잘못된 상품입니다. 상품 목록에서 다른 상품을 찾아보세요."
        action={
          <div className="flex flex-wrap justify-center gap-3">
            <Link href="/" className="btn btn-primary">
              상품 목록으로
            </Link>
            <a href="https://www.posselect.com" className="btn btn-secondary">
              홈으로 가기
            </a>
          </div>
        }
      />
    </main>
  );
}

function RelatedProductsSection({ products }: Readonly<{ products: ProductSummary[] }>) {
  if (products.length === 0) return null;
  return (
    <section className="mt-12" aria-labelledby="related-products-heading">
      <h2 id="related-products-heading" className="heading-md mb-4">
        이 카테고리의 다른 상품
      </h2>
      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">
        {products.map((item) => {
          const hasDiscount = item.listPrice != null && item.listPrice > item.price;
          return (
            <ProductCard
              key={item.id}
              id={item.id}
              href={`/products/${item.id}`}
              name={item.name}
              price={item.price}
              thumbnailUrl={item.thumbnailUrl}
              originalPrice={hasDiscount ? item.listPrice ?? undefined : undefined}
              discountRate={computeDiscountPercent(item.listPrice, item.price) ?? undefined}
              shippingBadge={item.shippingBadge ?? undefined}
              isFreeShipping={item.freeShipping}
              rating={item.ratingAvg ?? undefined}
              reviewCount={item.reviewCount ?? undefined}
              isSoldOut={item.stockQuantity === 0}
            />
          );
        })}
      </div>
    </section>
  );
}

/**
 * 상품 상세의 상호작용 부분(옵션 선택·장바구니·바로 구매·찜·공유·판매 중단·연관 상품·리뷰·Q&A).
 *
 * `initialProduct` 는 서버 렌더가 받아 온 값이다(product.front#74). 마운트 후 같은 출처
 * `/api/products/{id}` 로 다시 읽어 재고·가격을 최신화하고, 판매 정책(`/policy`)은 여기서
 * 한 번만 조회해 `ProductNotice` 로 내려 중복 호출을 제거한다(product.front#116).
 *
 * @author antigravity
 * @since 2026-12-25
 * @see {@link https://github.com/lee-dohyun/product.front/issues/116}
 */
export default function ProductDetailClient({ productId, initialProduct, hasSession }: Readonly<{
  productId: string;
  initialProduct: ProductDetail | null;
  hasSession: boolean;
}>) {
  const router = useRouter();
  const [product, setProduct] = useState<ProductDetail | null>(initialProduct);
  const [selectedValues, setSelectedValues] = useState<Record<number, number>>(() => initialSelection(initialProduct));
  const [quantity, setQuantity] = useState(1);
  const [notFound, setNotFound] = useState(false);
  const [adding, setAdding] = useState(false);
  const [buyingNow, setBuyingNow] = useState(false);
  const [added, setAdded] = useState(false);
  const [cartError, setCartError] = useState<string | null>(null);
  const [policy, setPolicy] = useState<PublicPolicy | null>(null);
  const [relatedProducts, setRelatedProducts] = useState<ProductSummary[]>([]);

  const [isWishlisted, setIsWishlisted] = useState(false);
  const [togglingWishlist, setTogglingWishlist] = useState(false);
  const [shareMessage, setShareMessage] = useState<string | null>(null);
  const [restockVariantIds, setRestockVariantIds] = useState<Set<number>>(new Set());
  const [restockBusy, setRestockBusy] = useState(false);
  const [restockMessage, setRestockMessage] = useState<string | null>(null);

  const saleSuspended = policy?.saleSuspended === true;

  useEffect(() => {
    fetch(`/api/products/${productId}/policy`)
      .then((res) => (res.ok ? res.json() : null))
      .then((p: PublicPolicy | null) => setPolicy(p))
      .catch(() => setPolicy(null));
  }, [productId]);

  useEffect(() => {
    fetch(`/api/products/${productId}`)
      .then((res) => {
        if (res.status === 404) {
          setNotFound(true);
          return null;
        }
        return res.json();
      })
      .then((data: ProductDetail | null) => {
        if (!data) return;
        setProduct(data);
        setSelectedValues((current) => (Object.keys(current).length > 0 ? current : initialSelection(data)));
        const sorted = sortProductImages(data.images);
        window.posselect?.recentlyViewed?.add({
          id: data.id,
          name: data.name,
          price: data.price,
          imageUrl: sorted[0]?.imageUrl ?? null,
          href: `${window.location.origin}/products/${data.id}`,
        });
      })
      .catch(() => {
        if (!initialProduct) setNotFound(true);
      });

    fetch("/api/wishlists/product-ids", { credentials: "include" })
      .then((res) => (res.ok ? res.json() : null))
      .then((payload: unknown) => setIsWishlisted(isProductWishlisted(payload, productId)))
      .catch(() => setIsWishlisted(false));

    if (hasSession) {
      fetchRestockSubscribedVariantIds(productId)
        .then((ids) => setRestockVariantIds(new Set(ids)))
        .catch(() => setRestockVariantIds(new Set()));
    }
  }, [productId, initialProduct, hasSession]);

  const categoryId = product?.category.id ?? null;
  const currentId = product?.id ?? null;

  useEffect(() => {
    if (categoryId == null || currentId == null) return;
    let cancelled = false;
    fetch(`/api/products?categoryId=${encodeURIComponent(String(categoryId))}&size=8`)
      .then((res) => (res.ok ? res.json() : []))
      .then((items: ProductSummary[]) => {
        if (cancelled || !Array.isArray(items)) return;
        setRelatedProducts(filterRelatedProducts(items, currentId, 8));
      })
      .catch(() => {
        if (!cancelled) setRelatedProducts([]);
      });
    return () => {
      cancelled = true;
    };
  }, [categoryId, currentId]);

  const selectedVariant = useMemo(() => {
    if (!product) return undefined;
    return findMatchingVariant(product.variants, product.options, selectedValues);
  }, [product, selectedValues]);

  // 옵션 또는 수량을 바꾸면 이전 "담았습니다" 상태를 초기화해 혼동을 줄인다.
  const handleOptionChange = (optionId: number, valueId: number) => {
    setSelectedValues((prev) => ({ ...prev, [optionId]: valueId }));
    setAdded(false);
    setCartError(null);
  };

  const handleQuantityChange = (next: number) => {
    const maxStock = selectedVariant?.stockQuantity;
    const upper = typeof maxStock === "number" && maxStock > 0 ? maxStock : Number.MAX_SAFE_INTEGER;
    setQuantity(Math.min(Math.max(1, next), upper));
    setAdded(false);
    setCartError(null);
  };

  const submitCartAdd = async (): Promise<boolean> => {
    if (!selectedVariant) return false;
    setCartError(null);
    const res = await fetch("/api/cart/items", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ variantId: selectedVariant.id, quantity }),
    });
    if (!res.ok) {
      setCartError(await readPurchaseError(res, "장바구니에 담지 못했습니다. 잠시 후 다시 시도해 주세요."));
      return false;
    }
    emitCartChange();
    return true;
  };

  const addToCart = async () => {
    if (!selectedVariant || adding || buyingNow) return;
    setAdding(true);
    setAdded(false);
    try {
      const ok = await submitCartAdd();
      if (ok) setAdded(true);
    } finally {
      setAdding(false);
    }
  };

  const buyNow = async () => {
    if (!selectedVariant || adding || buyingNow) return;
    setBuyingNow(true);
    try {
      const ok = await submitCartAdd();
      if (ok) router.push("/cart");
    } finally {
      setBuyingNow(false);
    }
  };

  const redirectToLogin = () => {
    window.location.assign(buildLoginRedirectUrl(window.location.href));
  };

  const toggleWishlist = async () => {
    if (!product || togglingWishlist) return;
    if (!hasSession) {
      redirectToLogin();
      return;
    }
    setTogglingWishlist(true);
    try {
      if (isWishlisted) {
        const res = await fetch(`/api/wishlists/${product.id}`, { method: "DELETE", credentials: "include" });
        if (res.status === 401) {
          redirectToLogin();
          return;
        }
        if (!res.ok) throw new Error("Failed to remove from wishlist");
        setIsWishlisted(false);
      } else {
        const res = await fetch(`/api/wishlists?productId=${product.id}`, { method: "POST", credentials: "include" });
        if (res.status === 401) {
          redirectToLogin();
          return;
        }
        if (!res.ok && res.status !== 409) throw new Error("Failed to add to wishlist");
        setIsWishlisted(true);
      }
    } catch (e) {
      console.error(e);
      setCartError("찜하기 처리에 실패했습니다. 잠시 후 다시 시도해 주세요.");
    } finally {
      setTogglingWishlist(false);
    }
  };

  const handleShare = async () => {
    if (!product) return;
    const url = window.location.href;
    try {
      if (navigator.share) {
        await navigator.share({ title: product.name, url });
        setShareMessage("공유되었습니다.");
        return;
      }
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(url);
        setShareMessage("링크를 복사했습니다.");
        return;
      }
      setShareMessage("주소창에서 링크를 복사해 주세요.");
    } catch {
      // 사용자가 공유 창을 닫은 경우 등은 조용히 무시한다.
    }
  };

  const handleToggleRestockAlert = async () => {
    if (!selectedVariant || restockBusy) return;
    if (!hasSession) {
      redirectToLogin();
      return;
    }
    const alreadySubscribed = restockVariantIds.has(selectedVariant.id);
    setRestockBusy(true);
    setRestockMessage(null);
    try {
      const res = alreadySubscribed
        ? await unsubscribeRestockAlert(selectedVariant.id)
        : await subscribeRestockAlert(selectedVariant.id);
      if (res.status === 401) {
        redirectToLogin();
        return;
      }
      if (!res.ok) {
        setRestockMessage(res.error ?? "처리에 실패했습니다.");
        return;
      }
      setRestockVariantIds((prev) => {
        const next = new Set(prev);
        if (alreadySubscribed) next.delete(selectedVariant.id);
        else next.add(selectedVariant.id);
        return next;
      });
      setRestockMessage(
        alreadySubscribed ? "재입고 알림을 해지했습니다." : "재입고 알림이 신청되었습니다.",
      );
    } finally {
      setRestockBusy(false);
    }
  };

  if (notFound) return <ProductEmptyFallback />;
  if (!product) return null;

  const sortedImages = sortProductImages(product.images);
  const galleryImages = sortedImages.map((img) => ({ src: img.imageUrl, alt: product.name }));
  const displayPrice = selectedVariant?.price ?? product.price;
  const displayStock = selectedVariant?.stockQuantity ?? 0;
  const soldOut = !selectedVariant || displayStock === 0 || !selectedVariant.active;
  const actionDisabled = adding || buyingNow || soldOut || saleSuspended;
  const discountPercent = computeDiscountPercent(product.listPrice, displayPrice);
  const shippingSummary = buildShippingSummary(policy);
  const totalPreview = displayPrice * quantity;
  let wishlistButtonLabel = isWishlisted ? "♥ 찜 취소" : "♡ 찜하기";
  if (togglingWishlist) wishlistButtonLabel = "처리중...";
  const hasRating = product.ratingAvg != null || (product.reviewCount ?? 0) > 0;

  return (
    <>
      <main className="max-w-5xl mx-auto p-4 md:p-8">
        <nav aria-label="카테고리 경로" className="text-sm text-muted mb-4 flex flex-wrap items-center gap-1.5">
          <Link href="/" className="hover:underline">전체</Link>
          <span aria-hidden="true">/</span>
          <Link href={`/?category=${product.category.id}`} className="hover:underline">
            {product.category.name}
          </Link>
        </nav>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-8 mb-10">
          <div>
            {galleryImages.length > 0 ? (
              <Gallery images={galleryImages} className="gallery-original-color" />
            ) : (
              <div
                className="blueprint flex items-center justify-center text-muted text-sm"
                style={{ height: 280, background: "var(--color-neutral-100)" }}
              >
                이미지 없음
              </div>
            )}
          </div>

          <div className="flex flex-col">
            {product.brand && (
              <div className="text-sm text-muted mb-1">{product.brand}</div>
            )}
            <h1 className="mb-3">{product.name}</h1>
            {product.isDemo && <DemoNotice>데모 상품입니다. 실제로 판매하지 않으며, 주문해도 실제 결제나 배송은 이루어지지 않습니다.</DemoNotice>}

            {hasRating && (
              <a
                href="#product-reviews-heading"
                className="inline-flex items-center gap-1.5 text-sm mb-3 self-start hover:underline"
              >
                {product.ratingAvg != null && (
                  <span style={{ color: "var(--color-warning)" }}>
                    ★ {Number(product.ratingAvg).toFixed(1)}
                  </span>
                )}
                {product.reviewCount != null && (
                  <span className="text-muted">리뷰 {product.reviewCount.toLocaleString("ko-KR")}개 보기</span>
                )}
              </a>
            )}

            <div className="mb-4">
              {discountPercent != null && product.listPrice != null && (
                <div className="flex items-center gap-2 mb-1">
                  <span className="tag tag-highlight font-bold">{discountPercent}%</span>
                  <span className="text-sm text-muted line-through">
                    {product.listPrice.toLocaleString("ko-KR")}원
                  </span>
                </div>
              )}
              <h2 className="heading-md m-0">{`${displayPrice.toLocaleString("ko-KR")}원`}</h2>
            </div>

            {(shippingSummary.fee || shippingSummary.leadTime) && (
              <div
                className="blueprint p-3 mb-4 text-sm flex flex-col gap-1"
                style={{ background: "var(--color-surface)" }}
              >
                {shippingSummary.fee && <div><strong>배송</strong> · {shippingSummary.fee}</div>}
                {shippingSummary.leadTime && <div className="text-muted">{shippingSummary.leadTime}</div>}
              </div>
            )}

            {product.options.length > 0 && (
              <div className="flex flex-col gap-3 mb-4">
                {product.options.map((option) => (
                  <div key={option.id} className="field">
                    <label htmlFor={`option-${option.id}`}>{option.name}</label>
                    <select
                      id={`option-${option.id}`}
                      className="input"
                      value={selectedValues[option.id] ?? ""}
                      onChange={(e) => handleOptionChange(option.id, Number(e.target.value))}
                    >
                      {option.values.map((v) => (
                        <option key={v.id} value={v.id}>
                          {formatOptionValueLabel(
                            option,
                            v,
                            product.options,
                            product.variants,
                            selectedValues,
                            product.price,
                          )}
                        </option>
                      ))}
                    </select>
                  </div>
                ))}
              </div>
            )}

            <div className="mb-4 flex flex-wrap items-center gap-2">
              <AvailabilityTag
                saleSuspended={saleSuspended}
                hasVariant={!!selectedVariant}
                soldOut={soldOut}
                stock={displayStock}
              />
              {product.shippingBadge && <Tag variant="accent">{product.shippingBadge}</Tag>}
              {product.freeShipping && <Tag variant="neutral">무료배송</Tag>}
            </div>

            <div
              className="flex items-center justify-between gap-4 py-3 mb-4"
              style={{ borderTop: "1px solid var(--color-divider)", borderBottom: "1px solid var(--color-divider)" }}
            >
              <div className="flex items-center gap-2">
                <span className="text-sm text-muted">수량</span>
                <div className="inline-flex items-center gap-1">
                  <Button
                    variant="secondary"
                    className="w-8 h-8 p-0"
                    aria-label="수량 감소"
                    disabled={actionDisabled || quantity <= 1}
                    onClick={() => handleQuantityChange(quantity - 1)}
                  >
                    −
                  </Button>
                  <input
                    type="text"
                    inputMode="numeric"
                    aria-label="구매 수량"
                    className="input w-14 text-center"
                    value={quantity}
                    disabled={actionDisabled}
                    onChange={(e) => {
                      const digits = e.target.value.replaceAll(/\D/g, "");
                      if (digits) handleQuantityChange(Number(digits));
                    }}
                  />
                  <Button
                    variant="secondary"
                    className="w-8 h-8 p-0"
                    aria-label="수량 증가"
                    disabled={actionDisabled || (displayStock > 0 && quantity >= displayStock)}
                    onClick={() => handleQuantityChange(quantity + 1)}
                  >
                    +
                  </Button>
                </div>
              </div>
              <div className="text-right">
                <div className="text-xs text-muted">총 상품 금액</div>
                <div className="font-bold text-lg">{totalPreview.toLocaleString("ko-KR")}원</div>
              </div>
            </div>

            {cartError && (
              <p role="alert" className="text-sm mb-2" style={{ color: "var(--color-danger)" }}>
                {cartError}
              </p>
            )}

            {added && (
              <p role="status" className="text-sm mb-2 flex items-center gap-2">
                <span>장바구니에 담았습니다.</span>
                <Link href="/cart" className="underline font-medium">
                  장바구니 보기
                </Link>
              </p>
            )}

            <div className="flex flex-wrap gap-2 mb-3">
              <Button variant="secondary" onClick={() => void addToCart()} disabled={actionDisabled} style={{ flex: 1 }}>
                {cartButtonLabel({ saleSuspended, soldOut: !selectedVariant || displayStock === 0, added, adding })}
              </Button>
              <Button variant="primary" onClick={() => void buyNow()} disabled={actionDisabled} style={{ flex: 1 }}>
                {buyingNow ? "이동 중..." : "바로 구매"}
              </Button>
            </div>

            {selectedVariant && selectedVariant.active && selectedVariant.stockQuantity === 0 && !saleSuspended && (
              <div className="mb-3">
                <Button
                  type="button"
                  variant="secondary"
                  disabled={restockBusy}
                  onClick={() => void handleToggleRestockAlert()}
                  style={{ width: "100%" }}
                >
                  {restockVariantIds.has(selectedVariant.id)
                    ? "재입고 알림 신청됨 (해지)"
                    : "재입고 알림 신청"}
                </Button>
                {restockMessage && (
                  <p role="status" className="text-xs text-muted mt-1 mb-0">
                    {restockMessage}
                  </p>
                )}
              </div>
            )}

            <div className="flex gap-2">
              <Button
                variant="secondary"
                onClick={() => void toggleWishlist()}
                disabled={togglingWishlist}
                style={{ flex: 1, color: isWishlisted ? "var(--color-danger)" : undefined }}
              >
                {wishlistButtonLabel}
              </Button>
              <Button
                variant="secondary"
                onClick={() => void handleShare()}
                aria-label="상품 링크 공유"
              >
                공유하기
              </Button>
            </div>
            {shareMessage && (
              <p role="status" className="text-xs text-muted mt-2 mb-0">{shareMessage}</p>
            )}
          </div>
        </div>

        {product.description && (
          <section className="mb-8 pt-6" style={{ borderTop: "1px solid var(--color-divider)" }}>
            <h2 className="heading-md mb-3">상품 설명</h2>
            <p className="whitespace-pre-wrap">{product.description}</p>
          </section>
        )}

        <ProductNotice
          productId={product.id}
          categoryId={product.category.id}
          policy={policy}
          policyManaged
        />

        <RelatedProductsSection products={relatedProducts} />

        <ProductReviewsSection productId={product.id} hasSession={hasSession} />

        <ProductQuestionsSection productId={product.id} hasSession={hasSession} />

        <ProductQa productName={product.name} />
      </main>

      {/* 모바일 하단 고정 구매 바 (<= 768px) */}
      <div
        className="mobile-purchase-bar md:hidden fixed bottom-0 left-0 right-0 z-40 px-4 py-3 flex items-center gap-3"
        style={{
          background: "var(--color-bg)",
          borderTop: "1px solid var(--color-divider)",
          boxShadow: "var(--shadow-md)",
        }}
      >
        <div className="min-w-0">
          <div className="text-xs text-muted">{quantity}개 합계</div>
          <div className="font-bold whitespace-nowrap">{totalPreview.toLocaleString("ko-KR")}원</div>
        </div>
        <Button
          variant="secondary"
          disabled={actionDisabled}
          onClick={() => void addToCart()}
          style={{ flex: 1 }}
        >
          장바구니
        </Button>
        <Button
          variant="primary"
          disabled={actionDisabled}
          onClick={() => void buyNow()}
          style={{ flex: 1 }}
        >
          바로 구매
        </Button>
      </div>
    </>
  );
}
