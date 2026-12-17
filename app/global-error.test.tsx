import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import GlobalError from "./global-error";

describe("app/global-error.tsx", () => {
  beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("안내 문구, 재시도 버튼, 상품 목록 링크를 렌더링한다", () => {
    render(<GlobalError error={new Error("fatal")} reset={vi.fn()} />);

    expect(screen.getByText("일시적인 오류가 발생했습니다")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "다시 시도" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "상품 목록으로" })).toHaveAttribute("href", "/");
  });

  it("다시 시도 버튼을 누르면 reset()을 호출한다", () => {
    const reset = vi.fn();
    render(<GlobalError error={new Error("fatal")} reset={reset} />);

    fireEvent.click(screen.getByRole("button", { name: "다시 시도" }));

    expect(reset).toHaveBeenCalledTimes(1);
  });

  it("digest가 있으면 오류 코드를 노출하고 없으면 숨긴다", () => {
    const error = Object.assign(new Error("fatal"), { digest: "glob-400" });
    const { rerender } = render(<GlobalError error={error} reset={vi.fn()} />);

    expect(screen.getByText("오류 코드: glob-400")).toBeInTheDocument();

    rerender(<GlobalError error={new Error("fatal")} reset={vi.fn()} />);
    expect(screen.queryByText(/오류 코드/)).not.toBeInTheDocument();
  });
});
