"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button, Field, Input } from "@posselect/ui";
import type { Category } from "@/lib/categories";
import {
  NO_FILTER,
  PRICE_PRESETS,
  SORT_OPTIONS,
  listPageHref,
  parsePrice,
  type ProductListFilter,
  type ProductSort,
} from "@/lib/product-list";

type ActiveChip = {
  key: string;
  label: string;
  onRemove: () => void;
};

/**
 * 상품 목록의 정렬·가격·프리셋·품절 제외 및 활성 필터 칩 컨트롤(gateway#413, product.front#116).
 *
 * 조건은 화면 주소에만 둔다 — 바꾸면 새 주소로 이동하고 `page.tsx` 가 그 조건의 첫 쪽을 서버에서 다시 받는다.
 * 그래서 새로고침·공유·뒤로 가기가 같은 목록을 보여준다.
 *
 * @author antigravity
 * @since 2026-12-25
 * @see {@link https://github.com/lee-dohyun/product.front/issues/116}
 */
export default function ProductListControls({
  filter,
  categories = [],
  onPendingChange,
}: Readonly<{
  filter: ProductListFilter;
  categories?: Category[];
  onPendingChange?: (pending: boolean) => void;
}>) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [priceError, setPriceError] = useState<string | null>(null);

  useEffect(() => {
    onPendingChange?.(pending);
  }, [pending, onPendingChange]);

  const apply = (change: Partial<ProductListFilter>) => {
    startTransition(() => router.push(listPageHref({ ...filter, ...change })));
  };

  const resetAll = () => {
    setPriceError(null);
    startTransition(() => router.push(listPageHref(NO_FILTER)));
  };

  const applyPrice = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const min = String(form.get("minPrice") ?? "").trim();
    const max = String(form.get("maxPrice") ?? "").trim();
    const minPrice = parsePrice(min);
    const maxPrice = parsePrice(max);
    if ((min && minPrice === null) || (max && maxPrice === null)) {
      setPriceError("가격은 숫자로 입력해 주세요.");
      return;
    }
    if (minPrice !== null && maxPrice !== null && minPrice > maxPrice) {
      setPriceError("최소 가격이 최대 가격보다 큽니다.");
      return;
    }
    setPriceError(null);
    apply({ minPrice, maxPrice });
  };

  const priceErrorProps = priceError
    ? { "aria-invalid": true, "aria-describedby": "product-price-error" }
    : {};

  const activeCategoryName = filter.category
    ? categories.find((c) => String(c.id) === filter.category)?.name ?? `카테고리 #${filter.category}`
    : null;

  const activeChips: ActiveChip[] = [];
  if (filter.q) {
    activeChips.push({
      key: "q",
      label: `검색어: ${filter.q}`,
      onRemove: () => apply({ q: null }),
    });
  }
  if (filter.category && activeCategoryName) {
    activeChips.push({
      key: "category",
      label: `카테고리: ${activeCategoryName}`,
      onRemove: () => apply({ category: null }),
    });
  }
  if (filter.minPrice !== null) {
    activeChips.push({
      key: "minPrice",
      label: `최소가격: ${filter.minPrice.toLocaleString("ko-KR")}원`,
      onRemove: () => apply({ minPrice: null }),
    });
  }
  if (filter.maxPrice !== null) {
    activeChips.push({
      key: "maxPrice",
      label: `최대가격: ${filter.maxPrice.toLocaleString("ko-KR")}원`,
      onRemove: () => apply({ maxPrice: null }),
    });
  }
  if (filter.inStock) {
    activeChips.push({
      key: "inStock",
      label: "품절 제외",
      onRemove: () => apply({ inStock: false }),
    });
  }

  return (
    <div className="mb-6" aria-busy={pending}>
      <div className="flex flex-wrap items-end gap-4">
        <div className="field">
          <label htmlFor="product-sort">정렬</label>
          <select
            id="product-sort"
            className="input"
            value={filter.sort}
            onChange={(e) => apply({ sort: e.target.value as ProductSort })}
            disabled={pending}
          >
            {SORT_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </div>
        <form onSubmit={applyPrice} className="flex flex-wrap items-end gap-2" noValidate>
          <Field label="최소 가격(원)">
            <Input
              key={`min-${filter.minPrice ?? ""}`}
              name="minPrice"
              inputMode="numeric"
              defaultValue={filter.minPrice ?? ""}
              {...priceErrorProps}
              style={{ width: "7rem" }}
            />
          </Field>
          <Field label="최대 가격(원)">
            <Input
              key={`max-${filter.maxPrice ?? ""}`}
              name="maxPrice"
              inputMode="numeric"
              defaultValue={filter.maxPrice ?? ""}
              {...priceErrorProps}
              style={{ width: "7rem" }}
            />
          </Field>
          <Button type="submit" variant="secondary" disabled={pending}>
            적용
          </Button>
        </form>
        <label className="flex items-center gap-2 text-sm" style={{ minHeight: 36, cursor: "pointer" }}>
          <input
            type="checkbox"
            checked={filter.inStock}
            onChange={(e) => apply({ inStock: e.target.checked })}
            disabled={pending}
          />
          품절 제외
        </label>
      </div>

      {/* 빠른 가격 범위 프리셋 */}
      <div className="flex flex-wrap items-center gap-2 mt-3" aria-label="가격대 빠른 선택">
        {PRICE_PRESETS.map((preset) => {
          const active = filter.minPrice === preset.minPrice && filter.maxPrice === preset.maxPrice;
          return (
            <button
              key={preset.label}
              type="button"
              disabled={pending}
              onClick={() => {
                setPriceError(null);
                apply({ minPrice: preset.minPrice, maxPrice: preset.maxPrice });
              }}
              className={`tag cursor-pointer ${active ? "tag-accent" : "tag-neutral"}`}
              aria-pressed={active}
            >
              {preset.label}
            </button>
          );
        })}
      </div>

      {priceError && (
        <p id="product-price-error" role="alert" className="text-sm mt-2 mb-0" style={{ color: "var(--color-danger)" }}>
          {priceError}
        </p>
      )}

      {/* 활성 필터 칩 */}
      {activeChips.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 mt-3" aria-label="적용된 필터">
          {activeChips.map((chip) => (
            <button
              key={chip.key}
              type="button"
              disabled={pending}
              onClick={chip.onRemove}
              className="tag tag-outline cursor-pointer inline-flex items-center gap-1"
              aria-label={`${chip.label} 해제`}
            >
              <span>{chip.label}</span>
              <span aria-hidden="true">×</span>
            </button>
          ))}
          <Button variant="ghost" disabled={pending} onClick={resetAll}>
            필터 초기화
          </Button>
        </div>
      )}
    </div>
  );
}
