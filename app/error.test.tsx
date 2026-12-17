import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import ErrorBoundary from "./error";

const { refresh } = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));

describe("app/error.tsx", () => {
  beforeEach(() => {
    refresh.mockClear();
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("안내 문구와 재시도 버튼, 상품 목록 링크를 보여준다", () => {
    render(<ErrorBoundary error={new Error("boom")} reset={vi.fn()} />);

    expect(screen.getByText("일시적인 오류가 발생했습니다")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "다시 시도" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "상품 목록으로" })).toHaveAttribute("href", "/");
  });

  it("재시도는 router.refresh()와 reset()을 함께 호출한다", () => {
    const reset = vi.fn();
    render(<ErrorBoundary error={new Error("boom")} reset={reset} />);

    fireEvent.click(screen.getByRole("button", { name: "다시 시도" }));

    expect(refresh).toHaveBeenCalledTimes(1);
    expect(reset).toHaveBeenCalledTimes(1);
  });

  it("digest가 있으면 오류 코드를 노출하고 콘솔에 기록한다", () => {
    const error = Object.assign(new Error("boom"), { digest: "dig-400" });
    render(<ErrorBoundary error={error} reset={vi.fn()} />);

    expect(screen.getByText("오류 코드: dig-400")).toBeInTheDocument();
    expect(console.error).toHaveBeenCalledWith(
      expect.stringContaining("[Product/ErrorBoundary]"),
      "dig-400",
      expect.anything(),
      "boom",
      expect.anything(),
    );
  });

  it("digest가 없으면 오류 코드 줄을 그리지 않는다", () => {
    render(<ErrorBoundary error={new Error("boom")} reset={vi.fn()} />);

    expect(screen.queryByText(/오류 코드/)).not.toBeInTheDocument();
  });
});
