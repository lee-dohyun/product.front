/**
 * 품절 상품 재입고 알림 API 클라이언트 (gateway#462).
 */
export async function fetchRestockSubscribedVariantIds(
  productId: number | string,
): Promise<number[]> {
  try {
    const res = await fetch(`/api/restock-alerts/products/${productId}`, {
      credentials: "include",
    });
    if (!res.ok) return [];
    const data = (await res.json()) as { subscribedVariantIds?: unknown };
    if (!Array.isArray(data.subscribedVariantIds)) return [];
    return data.subscribedVariantIds.filter((id): id is number => typeof id === "number");
  } catch {
    return [];
  }
}

export async function subscribeRestockAlert(
  variantId: number,
): Promise<{ ok: boolean; status: number; error?: string }> {
  const res = await fetch("/api/restock-alerts", {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ variantId }),
  });
  if (res.ok) return { ok: true, status: res.status };
  let message = "재입고 알림 신청에 실패했습니다.";
  try {
    const body = (await res.json()) as { message?: string; error?: string };
    if (body.message) message = body.message;
  } catch {
    // ignore
  }
  return { ok: false, status: res.status, error: message };
}

export async function unsubscribeRestockAlert(
  variantId: number,
): Promise<{ ok: boolean; status: number; error?: string }> {
  const res = await fetch(`/api/restock-alerts/variants/${variantId}`, {
    method: "DELETE",
    credentials: "include",
  });
  if (res.ok) return { ok: true, status: res.status };
  return { ok: false, status: res.status, error: "재입고 알림 해지에 실패했습니다." };
}
