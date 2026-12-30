import ImgRowPlugin from "main";
import { MarkdownPostProcessorContext, MarkdownRenderChild } from "obsidian";
import { SettingOptions, SettingPanelDom } from "../core/domain";
import { setCssProps } from "../core/dom";
import { config } from "../core/config";
import { persistOptionsToSource } from "../markdown/persistence";
import { createImageContainerElement, createSettingButtonElement, createSettingPanelDom } from "./elements";
import { applySettingsToContainer, containerLimitCheckboxMap } from "./layout";

// 尺寸 / 圆角变化的过渡动画时长，需与 styles.css 中 .plugin-image-settings-animate 的
// transition 时长保持一致。只在用户通过 setting 面板主动触发这几项变化时短暂启用，
// 避免影响首次挂载、瀑布流加载期间的自动重排（那些场景沿用原有的无动画行为）。
const SETTINGS_TRANSITION_MS = 220;

function applyWithTransition(container: HTMLDivElement, run: () => void): void {
    container.classList.add("plugin-image-settings-animate");
    // 强制同步重排：让浏览器先提交"刚加上 animate 类、属性还是旧值"这一帧的样式，
    // 下面 run() 里对尺寸/圆角的修改才会被识别成真正的变化去触发 transition。
    // 否则类名切换和属性修改会被合并进同一次样式计算，部分方向的切换会直接跳到
    // 终值、不播放过渡（圆角开启能看到动画、关闭却没有动画就是这个原因）。
    void container.offsetHeight;
    run();
    window.setTimeout(() => {
        container.classList.remove("plugin-image-settings-animate");
    }, SETTINGS_TRANSITION_MS);
}

// app.setting 是 Obsidian 运行时对象，未出现在官方类型声明（obsidian.d.ts）里——
// 打开设置页并跳转到指定 Tab（如本插件的设置页）就是通过它实现的。
interface AppSettingActions {
    setting: {
        open(): void;
        openTabById(id: string): void;
    };
}

/** 创建图片组和设置按钮，首次点击时才创建面板。 */
export function createContainer(
    option: SettingOptions,
    plugin: ImgRowPlugin,
    ctx: MarkdownPostProcessorContext,
    el: HTMLElement,
    openPanels: Map<HTMLElement, () => void>,
): HTMLDivElement {
    // 同一个 el 重渲染时，旧面板在 body 上，el.empty() 清不到。
    openPanels.get(el)?.();

    const container = createImageContainerElement(option);
    const settingWrapper = createDiv({ cls: "plugin-image-setting-outer" });
    container.appendChild(settingWrapper);
    const settingBtn = createSettingButtonElement();
    settingWrapper.appendChild(settingBtn);

    let settings: ReturnType<typeof setupSettingPanel> | undefined;
    let listeners: AbortController | undefined;
    let closeTimer: number | null = null;

    const cancelScheduledClose = () => {
        if (closeTimer !== null) {
            window.clearTimeout(closeTimer);
            closeTimer = null;
        }
    };

    // 编辑器可能暂时摘下并复用同一个图片组。只撤销本次打开的资源，保留按钮的重开能力。
    const detachPanel = () => {
        if (!listeners) return;
        cancelScheduledClose();
        listeners.abort();
        listeners = undefined;
        settings?.panel.remove();
        openPanels.delete(el);
    };

    const closePanel = () => {
        detachPanel();
        settings?.persistIfNeeded();
    };

    const openPanel = () => {
        settings ??= setupSettingPanel(option, plugin, ctx, el, container, closePanel);
        const { panel } = settings;
        // 挂到按钮所在窗口的 body，避开 CodeMirror 祖先元素的定位和裁剪。
        const doc = settingBtn.ownerDocument;
        const rect = settingBtn.getBoundingClientRect();
        setCssProps(panel, {
            "--plugin-panel-top": `${rect.bottom + 4}px`,
            "--plugin-panel-right": `${settingBtn.win.innerWidth - rect.right}px`,
        });
        doc.body.appendChild(panel);
        openPanels.set(el, detachPanel);

        listeners = new AbortController();
        const { signal } = listeners;
        // 捕获阶段也能收到其他图片组按钮上阻止了冒泡的点击。
        doc.addEventListener("click", (e) => {
            const target = e.targetNode;
            if (target && !settingWrapper.contains(target) && !panel.contains(target)) closePanel();
        }, { capture: true, signal });

        // Live Preview 会把按钮移到容器外的原生操作栏，三个区域之间移动都不应关闭面板。
        const regions = [container, settingWrapper, panel];
        const scheduleClose = (e: MouseEvent) => {
            if (regions.some(region => region.contains(e.relatedTarget as Node | null))) return;
            cancelScheduledClose();
            closeTimer = window.setTimeout(closePanel, config.PANEL_CLOSE_DELAY);
        };
        for (const region of regions) {
            region.addEventListener("mouseenter", cancelScheduledClose, { signal });
            region.addEventListener("mouseleave", scheduleClose, { signal });
        }
    };

    // 避免 CodeMirror 在 click 之前重新定位光标、替换当前代码块。
    settingBtn.addEventListener("mousedown", e => e.stopPropagation());
    settingBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        if (listeners) closePanel();
        else openPanel();
    });

    const child = new MarkdownRenderChild(container);
    child.register(detachPanel);
    ctx.addChild(child);
    return container;
}

/** 初始化设置控件并绑定变更事件。关闭后复用同一份 DOM，只有打开时才挂到 body。 */
function setupSettingPanel(
    option: SettingOptions,
    plugin: ImgRowPlugin,
    ctx: MarkdownPostProcessorContext,
    el: HTMLElement,
    container: HTMLDivElement,
    closePanel: () => void,
) {
    const sizeGroupName = `imgs-size-${Math.random().toString(36).slice(2, 8)}`;
    const layoutGroupName = `imgs-layout-${Math.random().toString(36).slice(2, 8)}`;
    const { panel, radiusCheckbox, borderCheckbox, shadowCheckbox, hiddenCheckbox, limitCheckbox, paddingLeftCheckbox, sizeRadios, layoutRadios, pluginSettingsBtn }: SettingPanelDom = createSettingPanelDom(sizeGroupName, layoutGroupName);
    if (limitCheckbox) containerLimitCheckboxMap.set(container, limitCheckbox);
    panel.classList.add("plugin-image-setting-panel--open");
    panel.appendChild(createDiv({ cls: "plugin-image-panel-safe-zone" }));

    // 根据当前的配置初始化面板勾选状态
    if (radiusCheckbox) radiusCheckbox.checked = option.radius > 0;
    if (borderCheckbox) borderCheckbox.checked = option.border;
    if (shadowCheckbox) shadowCheckbox.checked = option.shadow;
    if (hiddenCheckbox) hiddenCheckbox.checked = option.hidden;
    if (limitCheckbox) limitCheckbox.checked = option.limit;
    if (paddingLeftCheckbox) {
        paddingLeftCheckbox.checked = option.paddingLeft > 0;
    }
    // 根据当前 size 推断 S / M / L
    const currentSize = option.size;
    const pickSizeLabel = currentSize <= config.SMALL_SIZE ? "small" : currentSize <= config.MEDIUM_SIZE ? "medium" : "large";
    sizeRadios.forEach((radio) => {
        if (radio.dataset.size === pickSizeLabel) {
            radio.checked = true;
        }
    });
    const sizeGroupEl = panel.querySelector<HTMLDivElement>(".plugin-image-setting-size-group");
    if (sizeGroupEl) sizeGroupEl.dataset.size = pickSizeLabel;

    // 根据当前 layout 初始化布局模式单选状态
    const layoutGroupEl = panel.querySelector<HTMLDivElement>(".plugin-image-setting-layout-group");
    if (layoutGroupEl) layoutGroupEl.dataset.layout = option.layout;
    layoutRadios.forEach((radio) => {
        if (radio.dataset.layout === option.layout) radio.checked = true;
    });

    // 标记当前面板中的设置是否有尚未写回文件的更改
    let hasPendingChanges = false;

    // 在需要时将更改写回到对应 Markdown 文件（例如关闭面板时）
    const persistIfNeeded = () => {
        if (!hasPendingChanges) return;
        hasPendingChanges = false;
        void persistOptionsToSource(option, plugin, ctx, el);
    };

    // 绑定事件：勾选框/单选按钮改变时，实时更新配置并作用到当前容器（但先不立刻写文件）
    radiusCheckbox?.addEventListener("change", () => {
        option.radius = radiusCheckbox.checked ? config.ROUNDED_CORNER_RADIUS : 0;
        applyWithTransition(container, () => applySettingsToContainer(container, option));
        hasPendingChanges = true;
    });
    borderCheckbox?.addEventListener("change", () => {
        option.border = !!borderCheckbox.checked;
        applySettingsToContainer(container, option);
        hasPendingChanges = true;
    });
    shadowCheckbox?.addEventListener("change", () => {
        option.shadow = !!shadowCheckbox.checked;
        applySettingsToContainer(container, option);
        hasPendingChanges = true;
    });
    hiddenCheckbox?.addEventListener("change", () => {
        option.hidden = !!hiddenCheckbox.checked;
        applySettingsToContainer(container, option);
        hasPendingChanges = true;
    });
    limitCheckbox?.addEventListener("change", () => {
        option.limit = !!limitCheckbox.checked;
        // 应用到当前容器，同时为「+N」蒙版提供一个简单的持久化回调：
        // 当用户点击蒙版关闭 limit 时，会调用该回调，把最新配置写回到代码块配置行。
        applySettingsToContainer(container, option, () => {
            void persistOptionsToSource(option, plugin, ctx, el);
        });
        // 对于通过设置面板主动修改 limit 的场景，仍然沿用「关闭面板时统一写回」的逻辑。
        hasPendingChanges = true;
    });
    paddingLeftCheckbox?.addEventListener("change", () => {
        // 复选框作为开关：勾选 → 默认列表缩进像素；取消 → 0
        option.paddingLeft = paddingLeftCheckbox.checked ? config.LIST_INDENT_PX : 0;
        applySettingsToContainer(container, option);
        hasPendingChanges = true;
    });
    sizeRadios.forEach((radio) => {
        radio.addEventListener("change", () => {
            if (!radio.checked) return;
            // 给 S / M / L 映射一个具体像素值
            const sizeLabel = radio.dataset.size;
            const sizeGroup = panel.querySelector<HTMLDivElement>(".plugin-image-setting-size-group");
            if (sizeGroup && sizeLabel) {
                sizeGroup.dataset.size = sizeLabel;
            }
            switch (sizeLabel) {
                case "small":
                    option.size = config.SMALL_SIZE;
                    option.gap = config.SMALL_GAP;
                    break;
                case "medium":
                    option.size = config.MEDIUM_SIZE;
                    option.gap = config.MEDIUM_GAP;
                    break;
                case "large":
                    option.size = config.LARGE_SIZE;
                    option.gap = config.LARGE_GAP;
                    break;
            }
            applyWithTransition(container, () => applySettingsToContainer(container, option));
            hasPendingChanges = true;
        });
    });
    layoutRadios.forEach((radio) => {
        radio.addEventListener("change", () => {
            if (!radio.checked) return;
            const layoutValue = radio.dataset.layout;
            if (layoutValue !== "grid" && layoutValue !== "masonry") return;
            if (layoutGroupEl) layoutGroupEl.dataset.layout = layoutValue;
            option.layout = layoutValue;
            applySettingsToContainer(container, option);
            hasPendingChanges = true;
        });
    });

    // 面板底部「跳转到插件设置」：写回任何待持久化的更改后，打开设置窗口并定位到本插件的 Tab
    pluginSettingsBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        closePanel();
        const app = plugin.app as unknown as typeof plugin.app & AppSettingActions;
        app.setting.open();
        app.setting.openTabById(plugin.manifest.id);
    });

    return { panel, persistIfNeeded };
}
