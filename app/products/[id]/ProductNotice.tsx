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
 * 세 요청은 서로 독립이라 하나가 실패해도 나머지는 보여 준다. 고시 요건이 없는 카테고리는 고시 표를
 * 숨긴다. 판매자 정보를 못 불러오면 조용히 숨기지 않고 실패 문구를 남긴다 — 법정 표시가 빠진 것이
 * 화면에서 드러나야 한다.
 */
export default function ProductNotice({ productId, categoryId }: { productId: number; categoryId: number }) {
  const [noticeRows, setNoticeRows] = useState<NoticeRow[]>([]);
  const [policyRows, setPolicyRows] = useState<NoticeRow[]>([]);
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

    fetch(`/api/products/${productId}/policy`)
      .then((r) => (r.ok ? r.json() : null))
      .then((p: PublicPolicy | null) => setPolicyRows(buildPolicyRows(p)))
      .catch(() => setPolicyRows([]));

    if (!SHOW_SELLER_INFO) return;
    fetch(`/api/products/${productId}/seller`)
      .then(async (r) => {
        if (!r.ok) throw new Error(String(r.status));
        setSellerRows(buildSellerRows((await r.json()) as PublicSellerInfo));
      })
      .catch(() => setSellerError(true));
  }, [productId, categoryId]);

  return (
    <section className="mt-8 flex flex-col gap-6">
      {noticeRows.length > 0 && <InfoTable title="상품정보제공고시" rows={noticeRows} />}
      {policyRows.length > 0 && <InfoTable title="배송·교환·반품 안내" rows={policyRows} />}
      {sellerRows && <InfoTable title="판매자 정보" rows={sellerRows} />}
      {sellerError && <p className="text-sm text-muted">판매자 정보를 불러오지 못했습니다.</p>}
    </section>
  );
}

function InfoTable({ title, rows }: { title: string; rows: NoticeRow[] }) {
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
