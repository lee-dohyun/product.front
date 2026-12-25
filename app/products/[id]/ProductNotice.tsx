"use client";

import { useEffect, useState } from "react";
import { Table } from "@posselect/ui";
import {
  buildNoticeRows,
  buildPolicyRows,
  buildSellerRows,
  SHOW_SELLER_INFO,
  type NoticeRow,
  type ProductAttribute,
  type PublicPolicy,
  type PublicSellerInfo,
  type RequiredAttribute,
} from "@/lib/product-notice";

/**
 * 상품정보제공고시 + 배송·교환·반품 안내(product.front#40) + 판매자 정보(product.front#36).
 * 모두 구매 전에 보여야 하는 법정 정보다.
 *
 * `policyManaged` 가 true 면 부모(`ProductDetailClient`)가 한 번만 조회한 `policy` 를 그대로
 * 사용해 중복 `/api/products/{id}/policy` 호출을 없앤다(product.front#116).
 * `SHOW_SELLER_INFO` 는 product.front#38 결정에 따라 그대로 유지한다.
 *
 * @author antigravity
 * @since 2026-12-25
 * @see {@link https://github.com/lee-dohyun/product.front/issues/116}
 */
export default function ProductNotice({
  productId,
  categoryId,
  policy,
  policyManaged = false,
}: Readonly<{
  productId: number;
  categoryId: number;
  policy?: PublicPolicy | null;
  policyManaged?: boolean;
}>) {
  const [noticeRows, setNoticeRows] = useState<NoticeRow[]>([]);
  const [fetchedPolicyRows, setFetchedPolicyRows] = useState<NoticeRow[]>([]);
  const [sellerRows, setSellerRows] = useState<NoticeRow[] | null>(null);
  const [sellerError, setSellerError] = useState(false);

  useEffect(() => {
    Promise.all([
      fetch(`/api/categories/${categoryId}/requirement`).then((r) => (r.ok ? r.json() : null)),
      fetch(`/api/products/${productId}/attributes`).then((r) => (r.ok ? r.json() : [])),
    ])
      .then(([requirement, attributes]: [{ requiredAttributes: RequiredAttribute[] } | null, ProductAttribute[]]) => {
        setNoticeRows(buildNoticeRows(requirement?.requiredAttributes ?? [], attributes));
      })
      .catch(() => setNoticeRows([]));

    if (!policyManaged) {
      fetch(`/api/products/${productId}/policy`)
        .then((r) => (r.ok ? r.json() : null))
        .then((p: PublicPolicy | null) => setFetchedPolicyRows(buildPolicyRows(p)))
        .catch(() => setFetchedPolicyRows([]));
    }

    if (!SHOW_SELLER_INFO) return;
    fetch(`/api/products/${productId}/seller`)
      .then(async (r) => {
        if (!r.ok) throw new Error(String(r.status));
        setSellerRows(buildSellerRows((await r.json()) as PublicSellerInfo));
      })
      .catch(() => setSellerError(true));
  }, [productId, categoryId, policyManaged]);

  const policyRows = policyManaged ? buildPolicyRows(policy ?? null) : fetchedPolicyRows;

  return (
    <section className="mt-8 flex flex-col gap-6">
      {noticeRows.length > 0 && <InfoTable title="상품정보제공고시" rows={noticeRows} />}
      {policyRows.length > 0 && <InfoTable title="배송·교환·반품 안내" rows={policyRows} />}
      {sellerRows && <InfoTable title="판매자 정보" rows={sellerRows} />}
      {sellerError && <p className="text-sm text-muted">판매자 정보를 불러오지 못했습니다.</p>}
    </section>
  );
}

function InfoTable({ title, rows }: Readonly<{ title: string; rows: NoticeRow[] }>) {
  return (
    <div>
      <h2 className="heading-md mb-2">{title}</h2>
      <Table>
        <tbody>
          {rows.map((row) => (
            <tr key={row.label}>
              <th scope="row" style={{ width: "40%", textAlign: "left" }}>{row.label}</th>
              <td>{row.value}</td>
            </tr>
          ))}
        </tbody>
      </Table>
    </div>
  );
}
