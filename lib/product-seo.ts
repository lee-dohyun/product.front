/**
 * 상품 상세·목록의 메타데이터(product.front#74).
 *
 * canonical·og:url 의 호스트는 이 앱이 실제로 서비스되는 product.posselect.com 이다.
 * 쇼핑몰 대표 호스트는 www.posselect.com(gateway#369)이지만 그 호스트에는 `/products/<id>` 가 없다
 * (2026-11-07 실측 404) - 상품 canonical 을 www 로 두면 존재하지 않는 주소를 가리키게 된다.
 * 상품 페이지가 www 아래로 옮겨지면 이 값만 바꾼다.
 */
import type { Metadata } from "next";
import type { ProductDetail } from "@/lib/product-server";

export const PRODUCT_SITE_URL = "https://product.posselect.com";
export const SITE_NAME = "PosSelect";
/** 상품 이미지가 없을 때 공유 미리보기에 쓰는 대표 이미지(app/layout.tsx 와 같은 값). */
export const DEFAULT_OG_IMAGE = "https://image.posselect.com/cdn/logos/posselect-og-share.png";

const DESCRIPTION_MAX = 150;

export function productUrl(id: number): string {
  return `${PRODUCT_SITE_URL}/products/${id}`;
}

export function formatWon(price: number): string {
  return `${Math.round(price).toLocaleString("ko-KR")}원`;
}

/** 검색 결과·공유 미리보기 설명. 상품 설명이 없으면 상품명·가격으로 만든다(지어낸 문구를 넣지 않는다). */
export function productDescription(product: Pick<ProductDetail, "name" | "price" | "description" | "category">): string {
  const lead = `${product.name} ${formatWon(product.price)}`;
  const body = product.description?.replace(/\s+/g, " ").trim();
  const text = body ? `${lead} - ${body}` : `${lead} | ${product.category.name}`;
  return text.length > DESCRIPTION_MAX ? `${text.slice(0, DESCRIPTION_MAX - 1)}…` : text;
}

export function primaryImage(product: Pick<ProductDetail, "images">): string | null {
  if (product.images.length === 0) return null;
  return [...product.images].sort((a, b) => a.sortOrder - b.sortOrder)[0].imageUrl;
}

export function buildProductMetadata(product: ProductDetail): Metadata {
  const title = `${product.name} | ${SITE_NAME}`;
  const description = productDescription(product);
  const url = productUrl(product.id);
  const image = primaryImage(product) ?? DEFAULT_OG_IMAGE;
  return {
    title,
    description,
    alternates: { canonical: url },
    // 데모 상품은 실제로 팔지 않으므로 검색 결과에 나오지 않게 한다(gateway#447).
    ...(product.isDemo ? { robots: { index: false, follow: true } } : {}),
    openGraph: {
      title,
      description,
      url,
      siteName: SITE_NAME,
      locale: "ko_KR",
      type: "website",
      images: [{ url: image, alt: product.name }],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: [image],
    },
  };
}

/**
 * 상품 상세 Product JSON-LD(gateway#332).
 *
 * 넣지 않은 것: aggregateRating·review - product-api 의 ratingAvg·reviewCount 는 데모 시드 값이라
 * 실제 구매 후기에서 나온 수치가 아니다(검색엔진 정책상 실제 후기만 표시해야 한다). gtin·mpn 은 데이터가 없다.
 * availability 는 서버 캐시 값(최대 revalidate 주기만큼 늦음)이다.
 */
export function buildProductJsonLd(product: ProductDetail, saleSuspended: boolean | null): Record<string, unknown> {
  const images = [...product.images].sort((a, b) => a.sortOrder - b.sortOrder).map((i) => i.imageUrl);
  const purchasable = product.variants.some((v) => v.active && v.stockQuantity > 0);
  const inStock = saleSuspended !== true && (product.variants.length > 0 ? purchasable : product.stockQuantity > 0);
  const url = productUrl(product.id);
  return {
    "@context": "https://schema.org",
    "@type": "Product",
    "@id": url,
    name: product.name,
    url,
    ...(images.length > 0 ? { image: images } : {}),
    ...(product.description ? { description: product.description } : {}),
    sku: String(product.id),
    category: product.category.name,
    ...(product.brand ? { brand: { "@type": "Brand", name: product.brand } } : {}),
    offers: {
      "@type": "Offer",
      url,
      priceCurrency: "KRW",
      price: Math.round(product.price),
      availability: inStock ? "https://schema.org/InStock" : "https://schema.org/OutOfStock",
      itemCondition: "https://schema.org/NewCondition",
    },
  };
}

/** `<script type="application/ld+json">` 안에 넣을 문자열. `</script>` 로 태그를 닫는 주입을 막는다. */
export function serializeJsonLd(data: unknown): string {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}
