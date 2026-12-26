"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { BlueprintCorners, Button, EmptyState, Field, Input, SkeletonBlock, Table, Tag } from "@posselect/ui";
import { readPurchaseError } from "@/lib/api-error";
import {
  cartSubtotalForItems,
  cartSummary,
  emitCartChange,
  isCartItemUnavailable,
  parseQuantityDraft,
} from "@/lib/cart-summary";
import { fetchMemberGrade, gradeDiscountAmount, type MemberGrade } from "@/lib/grade-discount";
import DemoNotice from "@/app/DemoNotice";
import { createOrderAttempt, fetchWithRetry } from "@/lib/order-submit";

type CartItem = {
  variantId: number;
  productId: number;
  name: string;
  price: number;
  quantity: number;
  thumbnailUrl: string | null;
  /** 이하 3개는 product.api 가 추가로 내려줄 수 있는 선택 필드(product.front#116). */
  optionSummary?: string | null;
  stockQuantity?: number | null;
  available?: boolean;
  /** 실제로 팔지 않는 데모 상품(gateway#447). */
  isDemo?: boolean;
};

type Cart = {
  items: CartItem[];
  /** 상품 금액 합계. 배송비는 들어 있지 않다. */
  totalPrice: number;
  /** 주문할 때 청구될 배송비(gateway#322). 이 필드가 없는 응답은 0원으로 본다. */
  shippingFee?: number;
  /** 로그인 시 비로그인 장바구니에서 합쳐진 품목(SKU) 수(product.api#143). */
  mergedItemCount?: number;
};

type OrderResult = {
  id: number;
  totalPrice: number;
  discountAmount: number;
  shippingFee: number;
  gradeCode: string | null;
  guestToken: string | null;
};

type SavedAddress = {
  id: number;
  label: string | null;
  recipientName: string;
  phoneNumber: string;
  zipCode: string;
  address1: string;
  address2: string | null;
  isDefault: boolean;
};

/**
 * 장바구니 수량 스텝퍼 + 입력 초안 컴포넌트(product.front#116).
 *
 * 기존에는 `<Input onChange>` 가 매 키 입력마다 `updateQuantity(Number(e.target.value))` 를
 * 호출해서 백스페이스로 숫자를 지우는 순간 `0` 이 전송되어 품목이 즉시 삭제되는 치명적 버그가
 * 있었다. 입력값은 로컬 문자열 초안으로 유지하고 blur/Enter 시 1 이상 정수일 때만 서버에 커밋한다.
 *
 * @author antigravity
 * @since 2026-12-25
 * @see {@link https://github.com/lee-dohyun/product.front/issues/116}
 */
function CartQuantityControl({
  item,
  busy,
  onCommit,
}: Readonly<{
  item: CartItem;
  busy: boolean;
  onCommit: (variantId: number, quantity: number) => Promise<void>;
}>) {
  const [draft, setDraft] = useState(String(item.quantity));

  const commitDraft = () => {
    const parsed = parseQuantityDraft(draft);
    if (parsed === null) {
      setDraft(String(item.quantity));
      return;
    }
    if (parsed !== item.quantity) {
      void onCommit(item.variantId, parsed);
    }
  };

  const maxReached = typeof item.stockQuantity === "number" && item.quantity >= item.stockQuantity;

  return (
    <div className="inline-flex items-center gap-1">
      <Button
        variant="secondary"
        className="w-8 h-8 p-0"
        aria-label={`${item.name} 수량 감소`}
        disabled={busy || item.quantity <= 1}
        onClick={() => void onCommit(item.variantId, item.quantity - 1)}
      >
        −
      </Button>
      <Input
        type="text"
        inputMode="numeric"
        aria-label={`${item.name} 수량`}
        value={draft}
        disabled={busy}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commitDraft}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            commitDraft();
          }
        }}
        className="w-14 text-center"
      />
      <Button
        variant="secondary"
        className="w-8 h-8 p-0"
        aria-label={`${item.name} 수량 증가`}
        disabled={busy || maxReached}
        onClick={() => void onCommit(item.variantId, item.quantity + 1)}
      >
        +
      </Button>
    </div>
  );
}

/**
 * 품목 상태 배지(품절·구매 불가)를 렌더링한다.
 */
function CartItemStatusBadge({ item }: Readonly<{ item: CartItem }>) {
  if (!isCartItemUnavailable(item)) return null;
  if (typeof item.stockQuantity === "number" && item.stockQuantity <= 0) {
    return <Tag variant="danger">품절</Tag>;
  }
  return <Tag variant="danger">구매 불가</Tag>;
}

/**
 * 장바구니 초기 로딩 스켈레톤.
 */
function CartLoadingSkeleton() {
  return (
    <main className="max-w-3xl mx-auto p-4 md:p-8" aria-busy="true" aria-label="장바구니 불러오는 중">
      <SkeletonBlock className="mb-6" style={{ height: 40, width: 160 }} />
      <div className="flex flex-col gap-3">
        {[0, 1, 2].map((i) => (
          <div key={i} className="blueprint p-4 flex items-center gap-4">
            <SkeletonBlock style={{ width: 64, height: 64, flexShrink: 0 }} />
            <div className="flex-1 flex flex-col gap-2">
              <SkeletonBlock style={{ height: 18, width: "60%" }} />
              <SkeletonBlock style={{ height: 14, width: "35%" }} />
            </div>
          </div>
        ))}
      </div>
    </main>
  );
}

/**
 * 장바구니 및 주문서 페이지(product.front#116).
 *
 * - 백스페이스 수량 0 삭제 버그 제거(스텝퍼 + blur/Enter 커밋)
 * - 품목별 체크박스/전체 선택/선택 삭제/선택 부분 주문(주문된 항목만 개별 삭제)
 * - 상품 링크·옵션 요약·소계·품절/구매 불가 배지 및 결제 차단
 * - 병합 안내 배너(mergedItemCount > 0), 로딩 스켈레톤, 모바일 카드 레이아웃
 * - 모든 장바구니 변경 후 `posselect:cart-change` 이벤트 발신
 *
 * @author antigravity
 * @since 2026-12-25
 * @see {@link https://github.com/lee-dohyun/product.front/issues/116}
 */
export default function CartPage() {
  const [cart, setCart] = useState<Cart | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const selectionInitializedRef = useRef(false);
  const [mergedNoticeCount, setMergedNoticeCount] = useState(0);
  const [busyVariantIds, setBusyVariantIds] = useState<Set<number>>(new Set());
  const [removingSelected, setRemovingSelected] = useState(false);

  const [ordererName, setOrdererName] = useState("");
  const [ordererPhone, setOrdererPhone] = useState("");
  // 비회원 주문의 연락 이메일(gateway#323) — 결제 완료 메일과 주문 조회 링크를 받을 곳.
  const [guestEmail, setGuestEmail] = useState("");
  // 로그인 여부. 주소록 조회가 성공하면 회원이다(비로그인은 401). 확인 전에는 null.
  const [isMember, setIsMember] = useState<boolean | null>(null);
  const [shippingAddress, setShippingAddress] = useState("");
  const [structuredAddress, setStructuredAddress] = useState<{
    zipCode: string;
    address1: string;
    address2: string;
  } | null>(null);
  const [savedAddresses, setSavedAddresses] = useState<SavedAddress[]>([]);
  const [selectedAddressId, setSelectedAddressId] = useState<number | "manual">("manual");
  const [placing, setPlacing] = useState(false);
  const [orderResult, setOrderResult] = useState<OrderResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loginEnded, setLoginEnded] = useState(false);
  // 같은 주문 내용의 재시도(자동·「주문하기」 다시 누름)를 같은 주문에 묶는 멱등 키(gateway#306).
  const orderAttempt = useRef(createOrderAttempt());
  // 로그인한 회원의 등급. 비로그인·조회 실패면 null 이고 할인 안내를 아예 보이지 않는다.
  const [memberGrade, setMemberGrade] = useState<MemberGrade | null>(null);

  const applySavedAddress = (address: SavedAddress) => {
    setSelectedAddressId(address.id);
    setOrdererName(address.recipientName);
    setOrdererPhone(address.phoneNumber);
    setShippingAddress(`(${address.zipCode}) ${address.address1} ${address.address2 ?? ""}`.trim());
    setStructuredAddress({
      zipCode: address.zipCode,
      address1: address.address1,
      address2: address.address2 ?? "",
    });
  };

  const applyLoadedCart = (next: Cart) => {
    setCart(next);
    if ((next.mergedItemCount ?? 0) > 0) {
      setMergedNoticeCount(next.mergedItemCount ?? 0);
    }
    setSelectedIds((prev) => {
      const existingIds = new Set(next.items.map((item) => item.variantId));
      if (!selectionInitializedRef.current) {
        selectionInitializedRef.current = true;
        return new Set(next.items.filter((item) => !isCartItemUnavailable(item)).map((item) => item.variantId));
      }
      const nextSet = new Set<number>();
      prev.forEach((id) => {
        if (existingIds.has(id)) nextSet.add(id);
      });
      return nextSet;
    });
  };

  const loadCart = () => {
    fetch("/api/cart")
      .then((res) => (res.ok ? res.json() : { items: [], totalPrice: 0 }))
      .then((data: Cart) => applyLoadedCart(data))
      .catch(() => applyLoadedCart({ items: [], totalPrice: 0 }));
  };

  useEffect(() => {
    loadCart();
    // 로그인 상태면(도메인 공유 쿠키) 저장된 배송지 목록을 불러온다. 비로그인이면 401 -> 조용히 무시,
    // 기존처럼 직접 입력하는 폼만 보인다.
    fetch("/api/auth/addresses", { credentials: "include" })
      .then((res) => {
        setIsMember(res.ok);
        return res.ok ? res.json() : [];
      })
      .then((addresses: SavedAddress[]) => {
        setSavedAddresses(addresses);
        const defaultAddress = addresses.find((a) => a.isDefault);
        if (defaultAddress) {
          applySavedAddress(defaultAddress);
        }
      })
      .catch(() => setSavedAddresses([]));
    fetchMemberGrade().then(setMemberGrade);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleAddressSelect = (value: string) => {
    if (value === "manual") {
      setSelectedAddressId("manual");
      setStructuredAddress(null);
      return;
    }
    const address = savedAddresses.find((a) => a.id === Number(value));
    if (address) {
      applySavedAddress(address);
    }
  };

  const markBusy = (variantId: number, busy: boolean) => {
    setBusyVariantIds((prev) => {
      const next = new Set(prev);
      if (busy) next.add(variantId);
      else next.delete(variantId);
      return next;
    });
  };

  const updateQuantity = async (variantId: number, quantity: number) => {
    if (quantity < 1) return;
    setError(null);
    markBusy(variantId, true);
    try {
      const res = await fetch(`/api/cart/items/${variantId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ quantity }),
      });
      // 최대 구매 수량 초과·판매 기간 밖(409, product.api#97)이면 수량은 바뀌지 않는다 — 사유를 알린다.
      if (!res.ok) {
        setError(await readPurchaseError(res, "수량을 바꾸지 못했습니다."));
      } else {
        emitCartChange();
      }
      loadCart();
    } finally {
      markBusy(variantId, false);
    }
  };

  const removeItem = async (variantId: number) => {
    setError(null);
    markBusy(variantId, true);
    try {
      await fetch(`/api/cart/items/${variantId}`, { method: "DELETE" });
      emitCartChange();
      loadCart();
    } finally {
      markBusy(variantId, false);
    }
  };

  const removeSelected = async () => {
    if (selectedIds.size === 0 || removingSelected) return;
    setError(null);
    setRemovingSelected(true);
    try {
      await Promise.allSettled(
        Array.from(selectedIds).map((variantId) =>
          fetch(`/api/cart/items/${variantId}`, { method: "DELETE" }),
        ),
      );
      setSelectedIds(new Set());
      emitCartChange();
      loadCart();
    } finally {
      setRemovingSelected(false);
    }
  };

  const toggleItem = (variantId: number) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(variantId)) next.delete(variantId);
      else next.add(variantId);
      return next;
    });
  };

  const selectedItems = useMemo(
    () => (cart ? cart.items.filter((item) => selectedIds.has(item.variantId)) : []),
    [cart, selectedIds],
  );
  const allSelected = !!cart && cart.items.length > 0 && selectedItems.length === cart.items.length;
  const hasUnavailableSelected = selectedItems.some(isCartItemUnavailable);
  const selectedAllCartItems = !!cart && selectedItems.length === cart.items.length && cart.items.length > 0;

  const toggleSelectAll = () => {
    if (!cart) return;
    if (allSelected) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(cart.items.map((item) => item.variantId)));
    }
  };

  const placeOrder = async () => {
    if (!cart || selectedItems.length === 0 || hasUnavailableSelected) return;
    setPlacing(true);
    setError(null);
    setLoginEnded(false);
    try {
      // 화면을 열어 둔 사이 로그인이 끝났으면 비회원 주문으로 보내지 않는다(gateway#445). 토큰만 만료된 경우는
      // 공통 헤더 스크립트가 이 요청 전에 갱신하므로 200 이다.
      if (isMember) {
        const me = await fetch("/api/auth/me", { credentials: "include" });
        if (me.status === 401) {
          setLoginEnded(true);
          setError("로그인이 해제되었습니다. 다시 로그인한 뒤 주문해주세요.");
          return;
        }
      }
      const orderedVariantIds = selectedItems.map((item) => item.variantId);
      const body = JSON.stringify({
        ordererName,
        ordererPhone,
        shippingAddress,
        ...(structuredAddress && {
          recipientName: ordererName,
          recipientPhone: ordererPhone,
          zipCode: structuredAddress.zipCode,
          address1: structuredAddress.address1,
          address2: structuredAddress.address2,
        }),
        ...(isMember === false && { guestEmail: guestEmail.trim() }),
        items: selectedItems.map((item) => ({
          productId: item.productId,
          variantId: item.variantId,
          productName: item.name,
          price: item.price,
          quantity: item.quantity,
        })),
      });
      // 응답을 못 받으면(게이트웨이 타임아웃 등) 같은 키로 한 번 더 보낸다 — order.api 가 이미 만든
      // 주문이 있으면 새로 만들지 않고 그 주문을 돌려준다.
      const idempotencyKey = orderAttempt.current.keyFor(body);
      const res = await fetchWithRetry(() =>
        fetch("/api/orders", {
          method: "POST",
          headers: { "Content-Type": "application/json", "Idempotency-Key": idempotencyKey },
          body,
        }),
      );
      if (!res.ok) {
        // 409 는 구매 규칙 거부(판매하지 않는 상품, 1회 최대 수량 초과 등) — order.api 사유를 그대로 보여 준다.
        setError(await readPurchaseError(res, "주문에 실패했습니다. 입력값을 확인해주세요."));
        return;
      }
      const order = await res.json();

      // 비로그인(게스트) 주문은 계정으로 소유자를 확인할 수 없어서, 생성 응답으로 받은 토큰을
      // 되돌려 보내야 결제가 허용된다. 로그인 주문은 게이트웨이가 넣어주는 신원 헤더로 확인되므로
      // 이 값이 없다(order.api가 발급하지 않음).
      const guestHeaders: Record<string, string> = order.guestToken
        ? { "X-Order-Guest-Token": order.guestToken }
        : {};
      let paidOrder = order;
      if (order.status !== "PAID") {
        const payRes = await fetchWithRetry(() =>
          fetch(`/api/orders/${order.id}/pay`, { method: "POST", headers: guestHeaders }),
        );
        if (payRes.ok) {
          paidOrder = await payRes.json();
        } else {
          const confirmed = await fetch(`/api/orders/${order.id}`, { headers: guestHeaders })
            .then((r) => (r.ok ? r.json() : null))
            .catch(() => null);
          if (confirmed?.status !== "PAID") {
            setError("결제에 실패했습니다. 다시 시도해주세요.");
            return;
          }
          paidOrder = confirmed;
        }
      }
      orderAttempt.current.clear();

      // 주문에 포함된 품목만 장바구니에서 제거해 미선택 품목을 보존한다(product.front#116).
      await Promise.allSettled(
        orderedVariantIds.map((variantId) =>
          fetch(`/api/cart/items/${variantId}`, { method: "DELETE" }),
        ),
      );
      emitCartChange();
      setOrderResult({
        id: paidOrder.id,
        totalPrice: paidOrder.totalPrice,
        discountAmount: paidOrder.discountAmount ?? 0,
        shippingFee: paidOrder.shippingFee ?? 0,
        gradeCode: paidOrder.gradeCode ?? null,
        // 비회원만 받는다 — 완료 화면에서 다시 열 수 있는 조회 링크를 보여 준다(gateway#323).
        guestToken: order.guestToken ?? null,
      });
      loadCart();
    } catch {
      // 요청이 서버에 닿지 못했다(네트워크 끊김 등).
      setError("주문 요청을 보내지 못했습니다. 잠시 후 다시 시도해주세요.");
    } finally {
      setPlacing(false);
    }
  };

  if (!cart) {
    return <CartLoadingSkeleton />;
  }

  const selectedItemTotal = selectedAllCartItems ? cart.totalPrice : cartSubtotalForItems(selectedItems);
  const expectedDiscount = memberGrade
    ? gradeDiscountAmount(selectedItemTotal, memberGrade.discountRate)
    : 0;
  const summary = cartSummary(
    {
      totalPrice: selectedItemTotal,
      shippingFee: selectedAllCartItems ? cart.shippingFee : 0,
    },
    expectedDiscount,
  );

  if (orderResult) {
    return (
      <main className="max-w-3xl mx-auto p-4 md:p-8">
        <h1 className="mb-4">결제가 완료되었습니다</h1>
        <p className="text-muted">
          주문번호 #{orderResult.id} · 결제 금액{" "}
          {orderResult.totalPrice.toLocaleString("ko-KR")}원
          {orderResult.discountAmount > 0 &&
            ` (회원 등급 할인 ${orderResult.discountAmount.toLocaleString("ko-KR")}원 적용)`}
          {orderResult.shippingFee > 0 &&
            ` (배송비 ${orderResult.shippingFee.toLocaleString("ko-KR")}원 포함)`}
        </p>
        {orderResult.guestToken && (
          <p className="mt-4">
            비회원 주문은 아래 링크로 다시 볼 수 있습니다(같은 링크를 주문 확인 메일로도 보냈습니다).{" "}
            <Link href={`/guest-order?id=${orderResult.id}&token=${orderResult.guestToken}`} className="underline">
              주문 조회하기
            </Link>
          </p>
        )}
        <div className="flex flex-wrap gap-3 mt-6">
          {isMember === true && (
            <a
              href={`https://customer.posselect.com/mypage/orders/${orderResult.id}`}
              className="btn btn-primary"
            >
              주문 상세 보기
            </a>
          )}
          <Link href="/" className="btn btn-secondary">
            상품 목록으로
          </Link>
        </div>
      </main>
    );
  }

  return (
    <main className="max-w-3xl mx-auto p-4 md:p-8">
      <h1 className="mb-6">장바구니</h1>

      {mergedNoticeCount > 0 && (
        <div
          role="status"
          className="blueprint p-3 mb-4 text-sm flex items-center justify-between gap-3"
          style={{ background: "var(--color-accent-100)", color: "var(--color-accent-900)" }}
        >
          <span>로그인 전에 담은 상품 {mergedNoticeCount}개가 장바구니에 합쳐졌습니다.</span>
          <Button variant="ghost" onClick={() => setMergedNoticeCount(0)} aria-label="병합 안내 닫기">
            닫기
          </Button>
        </div>
      )}

      {cart.items.length === 0 ? (
        <EmptyState
          icon={
            <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
              <circle cx="9" cy="21" r="1" />
              <circle cx="20" cy="21" r="1" />
              <path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6" />
            </svg>
          }
          title="장바구니가 비어 있습니다"
          description="원하는 상품을 담아 주문을 시작해 보세요."
          action={
            <Link href="/" className="btn btn-primary">
              상품 보러 가기
            </Link>
          }
        />
      ) : (
        <>
          <div className="flex items-center justify-between gap-3 mb-3">
            <label className="flex items-center gap-2 text-sm cursor-pointer">
              <input
                type="checkbox"
                checked={allSelected}
                onChange={toggleSelectAll}
              />
              전체 선택 ({selectedItems.length}/{cart.items.length})
            </label>
            <Button
              variant="secondary"
              disabled={selectedIds.size === 0 || removingSelected}
              onClick={() => void removeSelected()}
            >
              {removingSelected ? "삭제 중..." : "선택 삭제"}
            </Button>
          </div>

          {/* 데스크톱 테이블 레이아웃 */}
          <div className="hidden md:block">
            <Table>
              <thead>
                <tr>
                  <th style={{ width: 40 }}><span className="sr-only">선택</span></th>
                  <th>상품</th>
                  <th>수량</th>
                  <th className="text-right">금액</th>
                  <th style={{ width: 64 }}><span className="sr-only">삭제</span></th>
                </tr>
              </thead>
              <tbody>
                {cart.items.map((item) => {
                  const busy = busyVariantIds.has(item.variantId);
                  const subtotal = item.price * item.quantity;
                  return (
                    <tr key={item.variantId}>
                      <td>
                        <input
                          type="checkbox"
                          aria-label={`${item.name} 선택`}
                          checked={selectedIds.has(item.variantId)}
                          onChange={() => toggleItem(item.variantId)}
                        />
                      </td>
                      <td>
                        <div className="flex items-center gap-3">
                          <Link
                            href={`/products/${item.productId}`}
                            className="w-16 h-16 duotone blueprint overflow-hidden flex-shrink-0 block"
                          >
                            <BlueprintCorners />
                            {item.thumbnailUrl && (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img
                                src={item.thumbnailUrl}
                                alt={item.name}
                                className="w-full h-full object-cover"
                              />
                            )}
                          </Link>
                          <div className="min-w-0">
                            <Link href={`/products/${item.productId}`} className="font-medium hover:underline block">
                              {item.name}
                            </Link>
                            {item.optionSummary && (
                              <div className="text-xs text-muted mt-0.5">{item.optionSummary}</div>
                            )}
                            <div className="mt-1">
                              <CartItemStatusBadge item={item} />
                            </div>
                          </div>
                        </div>
                      </td>
                      <td>
                        <CartQuantityControl key={`${item.variantId}-${item.quantity}`} item={item} busy={busy} onCommit={updateQuantity} />
                      </td>
                      <td className="text-right whitespace-nowrap">
                        <div className="font-medium">{subtotal.toLocaleString("ko-KR")}원</div>
                        {item.quantity > 1 && (
                          <div className="text-xs text-muted">
                            단가 {item.price.toLocaleString("ko-KR")}원
                          </div>
                        )}
                      </td>
                      <td>
                        <Button
                          variant="ghost"
                          className="whitespace-nowrap"
                          aria-label={`${item.name} 삭제`}
                          disabled={busy}
                          onClick={() => void removeItem(item.variantId)}
                        >
                          삭제
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </Table>
          </div>

          {/* 모바일 카드 레이아웃 (<= 768px) */}
          <div className="flex flex-col gap-3 md:hidden">
            {cart.items.map((item) => {
              const busy = busyVariantIds.has(item.variantId);
              const subtotal = item.price * item.quantity;
              return (
                <div key={item.variantId} className="blueprint p-3 flex flex-col gap-3">
                  <div className="flex items-start gap-3">
                    <input
                      type="checkbox"
                      aria-label={`${item.name} 선택`}
                      checked={selectedIds.has(item.variantId)}
                      onChange={() => toggleItem(item.variantId)}
                      className="mt-1"
                    />
                    <Link
                      href={`/products/${item.productId}`}
                      className="w-16 h-16 duotone blueprint overflow-hidden flex-shrink-0 block"
                    >
                      <BlueprintCorners />
                      {item.thumbnailUrl && (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={item.thumbnailUrl}
                          alt={item.name}
                          className="w-full h-full object-cover"
                        />
                      )}
                    </Link>
                    <div className="flex-1 min-w-0">
                      <Link href={`/products/${item.productId}`} className="font-medium hover:underline block">
                        {item.name}
                      </Link>
                      {item.optionSummary && (
                        <div className="text-xs text-muted mt-0.5">{item.optionSummary}</div>
                      )}
                      <div className="mt-1">
                        <CartItemStatusBadge item={item} />
                      </div>
                    </div>
                    <Button
                      variant="ghost"
                      className="whitespace-nowrap"
                      aria-label={`${item.name} 삭제`}
                      disabled={busy}
                      onClick={() => void removeItem(item.variantId)}
                    >
                      삭제
                    </Button>
                  </div>
                  <div className="flex items-center justify-between gap-2 pt-2" style={{ borderTop: "1px solid var(--color-divider)" }}>
                    <CartQuantityControl key={`${item.variantId}-${item.quantity}`} item={item} busy={busy} onCommit={updateQuantity} />
                    <div className="text-right">
                      <div className="font-medium">{subtotal.toLocaleString("ko-KR")}원</div>
                      {item.quantity > 1 && (
                        <div className="text-xs text-muted">단가 {item.price.toLocaleString("ko-KR")}원</div>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="mt-6 text-right">
            {summary.breakdown ? (
              <>
                <p className="text-muted">
                  {selectedAllCartItems ? "상품 합계" : "선택 상품 합계"}: {summary.itemTotal.toLocaleString("ko-KR")}원
                </p>
                {summary.discount > 0 && memberGrade && (
                  <p className="text-muted">
                    {memberGrade.name} 등급 할인 ({memberGrade.discountRate}%): -
                    {summary.discount.toLocaleString("ko-KR")}원
                  </p>
                )}
                {summary.shippingFee > 0 && (
                  <p className="text-muted">배송비: +{summary.shippingFee.toLocaleString("ko-KR")}원</p>
                )}
                <h2 className="heading-md">결제 예정 금액: {summary.payable.toLocaleString("ko-KR")}원</h2>
              </>
            ) : (
              <h2 className="heading-md">
                {selectedAllCartItems ? "합계" : "선택 상품 합계"}: {summary.itemTotal.toLocaleString("ko-KR")}원
              </h2>
            )}
            {!selectedAllCartItems && selectedItems.length > 0 && (
              <p className="text-xs text-muted mt-1">
                선택 주문 시 배송비는 주문 생성 시점에 다시 계산됩니다.
              </p>
            )}
          </div>

          <div className="mt-8 pt-6" style={{ borderTop: "1px solid var(--color-divider)" }}>
            <h2 className="heading-sm mb-3">주문 정보</h2>
            {selectedItems.some((item) => item.isDemo) && (
              <DemoNotice>
                데모 상품이 들어 있습니다. 실제로 판매하지 않으며, 주문해도 실제 결제나 배송은 이루어지지 않습니다.
              </DemoNotice>
            )}
            {savedAddresses.length > 0 && (
              <div className="field">
                <label htmlFor="saved-address">배송지</label>
                <select
                  id="saved-address"
                  className="input"
                  value={selectedAddressId}
                  onChange={(e) => handleAddressSelect(e.target.value)}
                >
                  {savedAddresses.map((address) => (
                    <option key={address.id} value={address.id}>
                      {address.label || "배송지"} · {address.recipientName} ({address.zipCode})
                    </option>
                  ))}
                  <option value="manual">직접 입력</option>
                </select>
              </div>
            )}
            <div className="flex flex-col gap-3 mb-4">
              <Field label="받는 분 이름">
                <Input
                  placeholder="받는 분 이름"
                  value={ordererName}
                  onChange={(e) => {
                    setSelectedAddressId("manual");
                    setStructuredAddress(null);
                    setOrdererName(e.target.value);
                  }}
                />
              </Field>
              <Field label="연락처">
                <Input
                  placeholder="연락처"
                  value={ordererPhone}
                  onChange={(e) => {
                    setSelectedAddressId("manual");
                    setStructuredAddress(null);
                    setOrdererPhone(e.target.value);
                  }}
                />
              </Field>
              {isMember === false && (
                <Field label="주문 확인 이메일">
                  <Input
                    type="email"
                    placeholder="주문 확인과 조회 링크를 받을 이메일"
                    value={guestEmail}
                    onChange={(e) => setGuestEmail(e.target.value)}
                  />
                </Field>
              )}
              <Field label="배송 주소">
                <Input
                  placeholder="배송 주소"
                  value={shippingAddress}
                  onChange={(e) => {
                    setSelectedAddressId("manual");
                    setStructuredAddress(null);
                    setShippingAddress(e.target.value);
                  }}
                />
              </Field>
            </div>
            {hasUnavailableSelected && (
              <p role="alert" className="text-sm mb-2" style={{ color: "var(--color-danger)" }}>
                선택한 상품 중 품절되거나 구매할 수 없는 상품이 있습니다. 선택을 해제하거나 삭제한 뒤 주문해 주세요.
              </p>
            )}
            {error && (
              <p role="alert" className="text-sm mb-2" style={{ color: "var(--color-danger)" }}>
                {error}
                {loginEnded && (
                  <>
                    {" "}
                    <a
                      className="underline"
                      href={`https://customer.posselect.com/login?redirect_uri=${encodeURIComponent(window.location.href)}`}
                    >
                      로그인하기
                    </a>
                  </>
                )}
              </p>
            )}
            <Button
              variant="primary"
              block
              onClick={() => void placeOrder()}
              disabled={
                placing ||
                selectedItems.length === 0 ||
                hasUnavailableSelected ||
                !ordererName ||
                !ordererPhone ||
                !shippingAddress ||
                (isMember === false && !guestEmail.trim())
              }
            >
              {placing ? "주문 처리 중..." : `선택 상품 주문하기 (${selectedItems.length}건)`}
            </Button>
          </div>
        </>
      )}
    </main>
  );
}
