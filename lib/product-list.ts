/** 홈 상품 목록을 한 쪽씩 받는다(product.front#52). 서버 계약은 product.api#107. */

export type ProductSummary = {
  id: number;
  categoryId: number;
  name: string;
  price: number;
  stockQuantity: number;
  thumbnailUrl: string | null;
  /** 이하 6개는 product.api ProductSummaryResponse 에 이미 있는 선택 필드(product.front#116). */
  listPrice?: number | null;
  ratingAvg?: number | null;
  reviewCount?: number | null;
  shippingBadge?: string | null;
  freeShipping?: boolean;
  brand?: string | null;
};

/** 빠른 가격 범위 프리셋(product.front#116). */
export const PRICE_PRESETS = [
  { label: "1만원 이하", minPrice: null, maxPrice: 10000 },
  { label: "1~3만원", minPrice: 10000, maxPrice: 30000 },
  { label: "3~5만원", minPrice: 30000, maxPrice: 50000 },
  { label: "5~10만원", minPrice: 50000, maxPrice: 100000 },
  { label: "10만원 이상", minPrice: 100000, maxPrice: null },
] as const;

export type ProductPage = { items: ProductSummary[]; total: number };

/** 그리드가 2·3·4·6열이라 어느 폭에서도 마지막 줄이 꽉 차는 수. */
export const PAGE_SIZE = 24;

/** 주소의 `pages` 로 한 번에 다시 펼치는 쪽수 상한 - 주소를 고쳐 product-api 를 몰아치지 못하게 막는다. */
export const MAX_RESTORED_PAGES = 20;

/** 여러 쪽을 다시 받을 때 한 요청에 담는 쪽수. product-api 의 size 상한이 100 이다. */
const PAGES_PER_REQUEST = 4;

/** product-api 가 받는 정렬값(gateway#413). 첫 항목이 기본값이다. */
export const SORT_OPTIONS = [
  { value: "latest", label: "최신순" },
  { value: "price_asc", label: "낮은 가격순" },
  { value: "price_desc", label: "높은 가격순" },
  { value: "rating_desc", label: "평점 높은순" },
] as const;

export type ProductSort = (typeof SORT_OPTIONS)[number]["value"];

/** 목록 조건. 화면 주소의 쿼리와 1:1 이라 새로고침·공유해도 같은 목록이 나온다. */
export type ProductListFilter = {
  category: string | null;
  q: string | null;
  sort: ProductSort;
  minPrice: number | null;
  maxPrice: number | null;
  inStock: boolean;
};

export const NO_FILTER: ProductListFilter = {
  category: null,
  q: null,
  sort: "latest",
  minPrice: null,
  maxPrice: null,
  inStock: false,
};

/** 가격 입력을 원 단위 정수로 읽는다. 쉼표는 허용하고, 숫자가 아니거나 비었으면 null. */
export function parsePrice(value: string | null): number | null {
  const digits = (value ?? "").replaceAll(",", "").trim();
  return /^\d{1,12}$/.test(digits) ? Number(digits) : null;
}

/**
 * 화면 주소의 쿼리를 목록 조건으로 읽는다. 주소는 손으로 고칠 수 있으므로 잘못된 값은 조건 없음으로 본다 -
 * 그대로 보내면 product-api 가 400 을 주고 화면에는 상품이 하나도 안 보인다.
 */
export function parseListFilter(get: (name: string) => string | null): ProductListFilter {
  const sort = SORT_OPTIONS.find((o) => o.value === get("sort"))?.value ?? NO_FILTER.sort;
  const minPrice = parsePrice(get("minPrice"));
  const maxPrice = parsePrice(get("maxPrice"));
  const reversed = minPrice !== null && maxPrice !== null && minPrice > maxPrice;
  return {
    category: get("category") || null,
    q: get("q") || null,
    sort,
    minPrice: reversed ? null : minPrice,
    maxPrice: reversed ? null : maxPrice,
    inStock: get("inStock") === "true",
  };
}

/** 정렬·가격·품절 조건이 하나라도 걸려 있는가(카테고리·검색어는 제외). */
export function isNarrowed(filter: ProductListFilter): boolean {
  return filter.sort !== NO_FILTER.sort || filter.minPrice !== null || filter.maxPrice !== null || filter.inStock;
}

/** 「필터 초기화」로 풀리는 조건(가격·품절)이 하나라도 걸려 있는가(product.front#127). */
export function hasConditions(filter: ProductListFilter): boolean {
  return filter.minPrice !== null || filter.maxPrice !== null || filter.inStock;
}

/** 가격·품절 조건만 푼다. 보던 카테고리·검색어·정렬은 남긴다(product.front#127). */
export function clearConditions(filter: ProductListFilter): ProductListFilter {
  return { ...NO_FILTER, category: filter.category, q: filter.q, sort: filter.sort };
}

function setNarrowing(params: URLSearchParams, filter: ProductListFilter): void {
  if (filter.sort !== NO_FILTER.sort) params.set("sort", filter.sort);
  if (filter.minPrice !== null) params.set("minPrice", String(filter.minPrice));
  if (filter.maxPrice !== null) params.set("maxPrice", String(filter.maxPrice));
  if (filter.inStock) params.set("inStock", "true");
}

/** 이 조건의 목록 화면 주소. 기본값인 조건은 싣지 않는다. */
export function listPageHref(filter: ProductListFilter): string {
  const params = new URLSearchParams();
  if (filter.category) params.set("category", filter.category);
  if (filter.q) params.set("q", filter.q);
  setNarrowing(params, filter);
  const query = params.toString();
  return query ? `/?${query}` : "/";
}

/** 주소의 `pages`(「더보기」로 펼친 쪽수, product.front#108). 없거나 잘못된 값은 1. */
export function parsePages(value: string | null): number {
  if (!/^\d{1,6}$/.test(value ?? "")) return 1;
  return Math.min(Math.max(Number(value), 1), MAX_RESTORED_PAGES);
}

/** 펼친 쪽수까지 담은 목록 주소. 뒤로 가기·새로 고침이 이 주소로 같은 길이의 목록을 다시 받는다. */
export function expandedListHref(filter: ProductListFilter, pages: number): string {
  const href = listPageHref(filter);
  const restored = Math.min(pages, MAX_RESTORED_PAGES);
  if (restored <= 1) return href;
  return `${href}${href.includes("?") ? "&" : "?"}pages=${restored}`;
}

export function productListUrl(filter: ProductListFilter, page: number, size: number = PAGE_SIZE): string {
  const params = new URLSearchParams();
  if (filter.category) params.set("categoryId", filter.category);
  if (filter.q) params.set("q", filter.q);
  setNarrowing(params, filter);
  params.set("page", String(page));
  params.set("size", String(size));
  return `/api/products?${params.toString()}`;
}

/**
 * X-Total-Count 가 없으면(page/size 를 모르는 구버전 API 는 전부를 한 번에 준다) 받은 것이 전부라고 본다 -
 * 그러면 "더보기"가 안 뜨고 같은 목록을 다시 붙이지도 않는다.
 */
export async function fetchProductPage(
  filter: ProductListFilter,
  page: number,
  fetcher: typeof fetch = fetch,
  size: number = PAGE_SIZE,
): Promise<ProductPage> {
  const res = await fetcher(productListUrl(filter, page, size));
  if (!res.ok) throw new Error(`product list ${res.status}`);
  const items = (await res.json()) as ProductSummary[];
  const header = res.headers.get("X-Total-Count");
  const total = header !== null && /^\d+$/.test(header) ? Number(header) : items.length;
  return { items, total };
}

/** 같은 상품이 두 번 들어가지 않게 이어 붙인다 - 쪽 사이에 새 상품이 등록되면 한 칸씩 밀려 겹친다. */
export function appendPage(current: ProductSummary[], next: ProductSummary[]): ProductSummary[] {
  const seen = new Set(current.map((p) => p.id));
  return [...current, ...next.filter((p) => !seen.has(p.id))];
}

/**
 * 첫 쪽부터 `pages` 쪽까지를 한 목록으로 받는다(product.front#108). `load` 는 한 요청을 보내는 함수라
 * 서버(내부 주소)와 브라우저(같은 출처)가 같은 계산을 쓴다. 하나라도 실패하면 전체가 실패한다 -
 * 중간이 빠진 목록을 이어 보여 주지 않는다.
 */
export async function loadPages(
  pages: number,
  load: (page: number, size: number) => Promise<ProductPage>,
): Promise<ProductPage> {
  if (pages <= 1) return load(0, PAGE_SIZE);
  const size = PAGE_SIZE * PAGES_PER_REQUEST;
  const requests = Math.ceil(pages / PAGES_PER_REQUEST);
  const loaded = await Promise.all(Array.from({ length: requests }, (_, i) => load(i, size)));
  const items = loaded.reduce<ProductSummary[]>((all, page) => appendPage(all, page.items), []);
  return { items: items.slice(0, pages * PAGE_SIZE), total: loaded[0].total };
}
