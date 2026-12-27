"use client";

import { useEffect, useRef, useState } from "react";
import { Button, Field, Input } from "@posselect/ui";
import {
  PRICE_PRESETS,
  clearConditions,
  fetchProductPage,
  hasConditions,
  listPageHref,
  parsePrice,
  type ProductListFilter,
} from "@/lib/product-list";

type Change = (change: Partial<ProductListFilter>) => void;

const COUNT_DELAY_MS = 250;

function priceProblem(min: string, max: string): string | null {
  const minPrice = parsePrice(min);
  const maxPrice = parsePrice(max);
  if ((min.trim() && minPrice === null) || (max.trim() && maxPrice === null)) return "가격은 숫자로 입력해 주세요.";
  if (minPrice !== null && maxPrice !== null && minPrice > maxPrice) return "최소 가격이 최대 가격보다 큽니다.";
  return null;
}

/**
 * 가격·품절 조건 입력. PC 왼쪽 영역은 가격을 「적용」으로 확정하고, 휴대폰 창(`live`)은 칠 때마다 알린다
 * (product.front#128).
 */
export function FilterFields({ filter, onChange, live = false, onProblem }: Readonly<{
  filter: ProductListFilter;
  onChange: Change;
  live?: boolean;
  /** `live` 일 때 잘못된 가격이 있는지 알린다. */
  onProblem?: (problem: boolean) => void;
}>) {
  const [min, setMin] = useState(String(filter.minPrice ?? ""));
  const [max, setMax] = useState(String(filter.maxPrice ?? ""));
  const [priceError, setPriceError] = useState<string | null>(null);
  const [applied, setApplied] = useState(filter);

  // 칩이나 초기화로 밖에서 가격이 바뀌면 입력칸을 맞춘다. 치고 있는 값과 뜻이 같으면 건드리지 않는다.
  if (applied !== filter) {
    setApplied(filter);
    if (applied.minPrice !== filter.minPrice || applied.maxPrice !== filter.maxPrice) {
      if (parsePrice(min) !== filter.minPrice) setMin(String(filter.minPrice ?? ""));
      if (parsePrice(max) !== filter.maxPrice) setMax(String(filter.maxPrice ?? ""));
      setPriceError(null);
    }
  }

  const commitPrice = (nextMin: string, nextMax: string) => {
    const problem = priceProblem(nextMin, nextMax);
    setPriceError(problem);
    onProblem?.(problem !== null);
    if (problem === null) onChange({ minPrice: parsePrice(nextMin), maxPrice: parsePrice(nextMax) });
  };

  const type = (nextMin: string, nextMax: string) => {
    setMin(nextMin);
    setMax(nextMax);
    if (live) commitPrice(nextMin, nextMax);
  };

  const errorId = live ? "sheet-price-error" : "product-price-error";
  const errorProps = priceError ? { "aria-invalid": true, "aria-describedby": errorId } : {};

  return (
    <div className="flex flex-col gap-5">
      <fieldset className="m-0 p-0 border-0 min-w-0">
        <legend className="p-0 mb-2 text-sm font-semibold">가격</legend>
        <div className="flex flex-col">
          {PRICE_PRESETS.map((preset) => {
            const active = filter.minPrice === preset.minPrice && filter.maxPrice === preset.maxPrice;
            return (
              <button
                key={preset.label}
                type="button"
                aria-pressed={active}
                onClick={() => {
                  setMin(String(preset.minPrice ?? ""));
                  setMax(String(preset.maxPrice ?? ""));
                  setPriceError(null);
                  onProblem?.(false);
                  onChange({ minPrice: preset.minPrice, maxPrice: preset.maxPrice });
                }}
                className={`filter-option ${active ? "is-active" : ""}`}
              >
                {preset.label}
              </button>
            );
          })}
        </div>
        <form
          noValidate
          className="mt-2 flex flex-col gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            commitPrice(min, max);
          }}
        >
          <div className="grid grid-cols-2 gap-2">
            <Field label="최소 가격(원)">
              <Input name="minPrice" inputMode="numeric" value={min} onChange={(e) => type(e.target.value, max)} {...errorProps} />
            </Field>
            <Field label="최대 가격(원)">
              <Input name="maxPrice" inputMode="numeric" value={max} onChange={(e) => type(min, e.target.value)} {...errorProps} />
            </Field>
          </div>
          {priceError && (
            <p id={errorId} role="alert" className="text-sm m-0!" style={{ color: "var(--color-danger)" }}>
              {priceError}
            </p>
          )}
          {!live && <Button type="submit" variant="secondary">적용</Button>}
        </form>
      </fieldset>
      <label className="filter-option">
        <input type="checkbox" checked={filter.inStock} onChange={(e) => onChange({ inStock: e.target.checked })} />
        품절 제외
      </label>
    </div>
  );
}

/** 걸린 조건. 하나씩 지우거나 한 번에 푼다. 카테고리는 필터가 아니라 위치라서 여기에 넣지 않는다. */
export function ActiveConditions({ filter, onChange, className = "" }: Readonly<{
  filter: ProductListFilter;
  onChange: Change;
  className?: string;
}>) {
  const won = (value: number) => `${value.toLocaleString("ko-KR")}원`;
  const chips: { label: string; change: Partial<ProductListFilter> }[] = [];
  // 카테고리를 안 골랐으면 제목이 이미 검색어를 보여 준다.
  if (filter.q && filter.category) chips.push({ label: `검색어: ${filter.q}`, change: { q: null } });
  if (filter.minPrice !== null) chips.push({ label: `최소가격: ${won(filter.minPrice)}`, change: { minPrice: null } });
  if (filter.maxPrice !== null) chips.push({ label: `최대가격: ${won(filter.maxPrice)}`, change: { maxPrice: null } });
  if (filter.inStock) chips.push({ label: "품절 제외", change: { inStock: false } });
  if (chips.length === 0) return null;
  return (
    <div role="group" aria-label="적용된 필터" className={`flex flex-wrap items-center gap-2 ${className}`}>
      {chips.map((chip) => (
        <button
          key={chip.label}
          type="button"
          onClick={() => onChange(chip.change)}
          className="tag tag-outline cursor-pointer min-h-8 gap-1"
          aria-label={`${chip.label} 해제`}
        >
          <span>{chip.label}</span>
          <span aria-hidden="true">×</span>
        </button>
      ))}
      {hasConditions(filter) && (
        <Button variant="ghost" onClick={() => onChange(clearConditions(filter))}>필터 초기화</Button>
      )}
    </div>
  );
}

/**
 * 휴대폰·태블릿의 필터 버튼과 아래에서 올라오는 창(product.front#128). 고르는 동안에는 뒤의 목록을 바꾸지 않고
 * 결과 수만 미리 보여 준 뒤 한 번에 적용한다. 초점 가두기·Esc·닫은 뒤 초점 복귀는 `<dialog>` 가 한다.
 */
export function FilterSheet({ filter, total, onChange }: Readonly<{
  filter: ProductListFilter;
  total: number | null;
  onChange: Change;
}>) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [draft, setDraft] = useState<ProductListFilter | null>(null);
  const [problem, setProblem] = useState(false);
  // 초기화는 숫자가 아닌 글자까지 지워야 해서 입력칸을 새로 만든다.
  const [resets, setResets] = useState(0);
  const applied = (filter.minPrice !== null || filter.maxPrice !== null ? 1 : 0) + (filter.inStock ? 1 : 0);
  const close = () => dialog.current?.close();

  return (
    <>
      <button
        type="button"
        className="btn btn-secondary min-h-12 shrink-0"
        aria-haspopup="dialog"
        onClick={() => {
          setDraft(filter);
          setProblem(false);
          dialog.current?.showModal();
        }}
      >
        필터{applied > 0 && <span className="tag tag-accent"><span className="sr-only">적용된 조건 </span>{applied}</span>}
      </button>
      <dialog
        ref={dialog}
        className="filter-sheet"
        aria-labelledby="filter-sheet-title"
        onClose={() => setDraft(null)}
        onClick={(e) => {
          if (e.target === e.currentTarget) close();
        }}
      >
        {draft && (
          <div className="filter-sheet-body">
            <div className="flex items-center justify-between pl-4">
              <h2 id="filter-sheet-title" className="heading-sm m-0!">필터</h2>
              <button type="button" className="btn btn-ghost size-12 text-2xl!" aria-label="필터 닫기" onClick={close}>×</button>
            </div>
            <div className="overflow-y-auto px-4 pb-4">
              <FilterFields
                key={resets}
                live
                filter={draft}
                onProblem={setProblem}
                onChange={(change) => setDraft((current) => (current ? { ...current, ...change } : current))}
              />
            </div>
            <div className="flex gap-2 p-4" style={{ borderTop: "1px solid var(--color-divider)" }}>
              <Button variant="secondary" className="min-h-12" onClick={() => {
                setProblem(false);
                setDraft(clearConditions(draft));
                setResets(resets + 1);
              }}>
                초기화
              </Button>
              <button
                type="button"
                className="btn btn-primary min-h-12 grow"
                disabled={problem}
                onClick={() => {
                  close();
                  if (listPageHref(draft) !== listPageHref(filter)) onChange(draft);
                }}
              >
                <ResultCount draft={draft} filter={filter} total={total} />상품 보기
              </button>
            </div>
          </div>
        )}
      </dialog>
    </>
  );
}

/** 고른 조건의 결과 수. 모르는 동안에는 옛 숫자를 보여 주지 않는다. */
function ResultCount({ draft, filter, total }: Readonly<{
  draft: ProductListFilter;
  filter: ProductListFilter;
  total: number | null;
}>) {
  const [counted, setCounted] = useState<{ href: string; total: number } | null>(null);
  const href = listPageHref(draft);
  const unchanged = href === listPageHref(filter);

  useEffect(() => {
    if (unchanged) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      fetchProductPage(draft, 0, fetch, 1)
        .then((page) => {
          if (!cancelled) setCounted({ href, total: page.total });
        })
        .catch(() => {
          // 숫자 없이 「상품 보기」로 둔다.
        });
    }, COUNT_DELAY_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [draft, href, unchanged]);

  const fetched = counted?.href === href ? counted.total : null;
  const known = unchanged ? total : fetched;
  return known === null ? null : <>{known.toLocaleString("ko-KR")}개 </>;
}
