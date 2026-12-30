import { getEventListeners } from "node:events";
import { afterEach, expect, it, vi } from "vitest";
import type { MarkdownPostProcessorContext, MarkdownRenderChild } from "obsidian";
import type ImgRowPlugin from "main";
import { SettingOptions } from "../core/domain";
import { persistOptionsToSource } from "../markdown/persistence";
import { createContainer } from "./container";
import { createSettingPanelDom } from "./elements";

vi.mock("obsidian", () => ({
    MarkdownRenderChild: class {
        unload: () => void;
        register(cleanup: () => void) { this.unload = cleanup; }
    },
}));
vi.mock("../markdown/persistence", () => ({ persistOptionsToSource: vi.fn() }));
vi.mock("./layout", () => ({ applySettingsToContainer: vi.fn() }));
vi.mock("./elements", () => ({
    createImageContainerElement: () => createDiv(),
    createSettingButtonElement: () => createDiv(),
    createSettingPanelDom: vi.fn(),
}));

afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.clearAllMocks();
});

function fixture() {
    vi.useFakeTimers();
    vi.stubGlobal("window", globalThis);
    const body = new Set<HTMLElement>();
    const doc = Object.assign(new EventTarget(), { body: { appendChild: (node: HTMLElement) => body.add(node) } });
    vi.stubGlobal("activeDocument", doc);
    vi.stubGlobal("createDiv", () => Object.assign(new EventTarget(), {
        isConnected: true, ownerDocument: doc, win: { innerWidth: 800 },
        appendChild(this: { firstChild?: HTMLElement }, child: HTMLElement) { this.firstChild = child; },
        contains: () => false, querySelector: () => null,
        classList: { add: vi.fn() }, setCssProps: vi.fn(),
        getBoundingClientRect: () => ({ bottom: 16, right: 600 }),
        remove(this: HTMLElement) { body.delete(this); },
    }));
    const borderCheckbox = new EventTarget();
    const pluginSettingsBtn = new EventTarget();
    vi.mocked(createSettingPanelDom).mockImplementation(() => ({
        panel: createDiv(), sizeRadios: [], layoutRadios: [], radiusCheckbox: null, shadowCheckbox: null,
        hiddenCheckbox: null, limitCheckbox: null, paddingLeftCheckbox: null,
        borderCheckbox: borderCheckbox as HTMLInputElement, pluginSettingsBtn: pluginSettingsBtn as HTMLDivElement,
    }));
    const plugin = {
        register: vi.fn(), manifest: {}, app: { setting: { open: vi.fn(), openTabById: vi.fn() } },
    } as unknown as ImgRowPlugin;
    const el = createDiv();
    const openPanels = new Map<HTMLElement, () => void>();
    const render = () => {
        const addChild = vi.fn();
        const ctx = { addChild } as unknown as MarkdownPostProcessorContext;
        const container = createContainer(new SettingOptions(), plugin, ctx, el, openPanels);
        const child: MarkdownRenderChild = addChild.mock.calls[0][0];
        const button = container.firstChild?.firstChild as HTMLElement;
        const toggle = () => button.dispatchEvent(new Event("click"));
        return { container, toggle, child };
    };
    const outsideClick = () => doc.dispatchEvent(Object.assign(new Event("click"), { targetNode: el }));
    return { render, outsideClick, body, openPanels, doc, plugin, borderCheckbox, pluginSettingsBtn };
}

it("reopens a reused group after a click while detached and releases each open session", () => {
    const { render, body, outsideClick, openPanels, doc, plugin } = fixture();
    const { container, toggle } = render();
    expect(createSettingPanelDom).not.toHaveBeenCalled();
    for (let i = 0; i < 20; i++) {
        Object.assign(container, { isConnected: false });
        outsideClick();
        Object.assign(container, { isConnected: true });
        toggle();
        expect(body.size).toBe(1);
        expect(getEventListeners(doc, "click")).toHaveLength(1);
        if (i % 2) outsideClick();
        else toggle();
        expect(body.size).toBe(0);
        expect(openPanels.size).toBe(0);
        expect(getEventListeners(doc, "click")).toHaveLength(0);
    }
    expect(createSettingPanelDom).toHaveBeenCalledTimes(1);
    expect(plugin.register).not.toHaveBeenCalled();
});

it("cancels delayed closes on rerender and unload without disturbing the replacement", () => {
    const { render, body, openPanels, doc } = fixture();
    const old = render();
    old.toggle();
    old.container.dispatchEvent(new Event("mouseleave"));
    expect(vi.getTimerCount()).toBe(1);
    const current = render();
    expect(vi.getTimerCount()).toBe(0);
    current.toggle();
    old.child.unload();
    expect(openPanels.size).toBe(1);
    expect(body.size).toBe(1);
    current.container.dispatchEvent(new Event("mouseleave"));
    current.child.unload();
    expect(vi.getTimerCount()).toBe(0);
    expect(getEventListeners(doc, "click")).toHaveLength(0);
    expect(body.size).toBe(0);
});

it("saves once and cancels pending timers when opening plugin settings", () => {
    const { render, body, borderCheckbox, pluginSettingsBtn } = fixture();
    const { container, toggle } = render();
    toggle();
    borderCheckbox.dispatchEvent(new Event("change"));
    container.dispatchEvent(new Event("mouseleave"));
    pluginSettingsBtn.dispatchEvent(new Event("click"));
    expect(body.size).toBe(0);
    toggle();
    vi.runAllTimers();
    expect(body.size).toBe(1);
    toggle();
    expect(persistOptionsToSource).toHaveBeenCalledTimes(1);
});
