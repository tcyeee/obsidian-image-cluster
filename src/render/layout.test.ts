import { afterEach, expect, it, vi } from "vitest";
import { parseStyleOptions } from "../markdown/style-options";
import { applyMasonryLayout } from "./layout";

vi.mock("./image", () => ({ openContextMenuForImage: vi.fn() }));

afterEach(() => vi.unstubAllGlobals());

it("reflows a hidden masonry block through narrow and wide panes without changing its settings", () => {
    let resize: () => void = () => { throw new Error("Missing resize observer"); };
    vi.stubGlobal("window", { requestAnimationFrame: (run: () => void) => run() });
    vi.stubGlobal("ResizeObserver", class {
        constructor(callback: () => void) { resize = callback; }
        observe() {}
    });
    const option = parseStyleOptions("size=440&gap=10&padding-left=28&layout=masonry;;");
    const items = [0, 1].map(() => {
        const img = { naturalWidth: 440, naturalHeight: 207, addEventListener: vi.fn() };
        return {
            classList: { remove: vi.fn() },
            querySelector: (selector: string) => selector === "img.plugin-image" ? img : null,
            setCssProps: vi.fn(),
        };
    });
    const container = { clientWidth: 0, querySelectorAll: () => items, setCssProps: vi.fn() };
    applyMasonryLayout(container as unknown as HTMLDivElement, option);
    expect(container.setCssProps).not.toHaveBeenCalled();

    container.clientWidth = 400 - option.paddingLeft;
    resize();
    expect(items[1].setCssProps).toHaveBeenLastCalledWith({
        "--plugin-masonry-left": "0px", "--plugin-masonry-top": "185px", "--plugin-image-height": "175px",
    });
    expect(container.setCssProps).toHaveBeenLastCalledWith({ "--plugin-masonry-height": "360px" });

    container.clientWidth = 890;
    resize();
    expect(items[1].setCssProps).toHaveBeenLastCalledWith({
        "--plugin-masonry-left": "450px", "--plugin-masonry-top": "0px", "--plugin-image-height": "207px",
    });
    expect(container.setCssProps).toHaveBeenLastCalledWith({ "--plugin-masonry-height": "207px" });
    expect(option.size).toBe(440);
});
