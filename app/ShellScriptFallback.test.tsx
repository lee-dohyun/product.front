import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { cleanup, render, waitFor } from "@testing-library/react";
import ShellScriptFallback, { SHELL_SCRIPTS } from "./ShellScriptFallback";

const shellScripts = () => [...document.querySelectorAll("script")].map((s) => s.src);

beforeEach(() => {
  document.documentElement.style.setProperty("--color-text", "#111");
});

afterEach(() => {
  cleanup();
  document.querySelectorAll("script").forEach((el) => el.remove());
});

describe("ShellScriptFallback (product.front#123)", () => {
  // customElements 는 등록을 되돌릴 수 없어, 등록 전 상황을 먼저 확인한다.
  it("헤더·푸터가 정의되지 않았으면 스크립트를 한 번씩 넣는다", async () => {
    render(<ShellScriptFallback />);
    render(<ShellScriptFallback />);
    await waitFor(() => expect(shellScripts()).toEqual(SHELL_SCRIPTS.map((s) => s.src)));
  });

  it("스타일이 적용되기 전에는 기다린다", async () => {
    document.documentElement.style.removeProperty("--color-text");
    render(<ShellScriptFallback />);
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(shellScripts()).toEqual([]);
    document.documentElement.style.setProperty("--color-text", "#111");
    await waitFor(() => expect(shellScripts()).toHaveLength(2));
  });

  it("이미 정의돼 있으면 아무것도 넣지 않는다", async () => {
    for (const { tag } of SHELL_SCRIPTS) customElements.define(tag, class extends HTMLElement {});
    render(<ShellScriptFallback />);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(shellScripts()).toEqual([]);
  });
});
