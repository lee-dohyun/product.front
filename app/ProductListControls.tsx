"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button, Field, Input } from "@posselect/ui";
import { SORT_OPTIONS, listPageHref, parsePrice, type ProductListFilter, type ProductSort } from "@/lib/product-list";

/**
 * 상품 목록의 정렬·가격·품절 제외 조건(gateway#413).
 *
 * 조건은 화면 주소에만 둔다 - 바꾸면 새 주소로 이동하고 page.tsx 가 그 조건의 첫 쪽을 서버에서 다시 받는다.
 * 그래서 새로고침·공유·뒤로 가기가 같은 목록을 보여준다. 정렬·품절 제외는 바로, 가격은 「적용」을 눌러야 바뀐다.
 */
export default function ProductListControls({ filter }: Readonly<{ filter: ProductListFilter }>) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [priceError, setPriceError] = useState<string | null>(null);

  const apply = (change: Partial<ProductListFilter>) => {
    startTransition(() => router.push(listPageHref({ ...filter, ...change })));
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
        <form onSubmit={applyPrice} className="flex items-end gap-2" noValidate>
          <Field label="최소 가격(원)">
            <Input name="minPrice" inputMode="numeric" defaultValue={filter.minPrice ?? ""} {...priceErrorProps} style={{ width: "7rem" }} />
          </Field>
          <Field label="최대 가격(원)">
            <Input name="maxPrice" inputMode="numeric" defaultValue={filter.maxPrice ?? ""} {...priceErrorProps} style={{ width: "7rem" }} />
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
      {priceError && (
        <p id="product-price-error" role="alert" className="text-sm mt-2 mb-0" style={{ color: "var(--color-danger)" }}>
          {priceError}
        </p>
      )}
    </div>
  );
}
