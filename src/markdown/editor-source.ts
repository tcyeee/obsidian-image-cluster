import type { EditorView } from "@codemirror/view";
import { BlockRange, scanBlocks } from "./block-text";
import { getImageMatches, getImagePathMatches } from "./image-syntax";
import { unquote } from "./quotes";

/** 嵌入笔记只有宿主编辑器，不能用其位置修改被嵌入的原文。 */
export function isReadOnlyEmbed(el: HTMLElement): boolean {
    return !!el.closest(".markdown-embed") || (!!el.closest(".callout") && !el.closest(".cm-content .cm-callout"));
}

// 图片排序/移除会先改 DOM，定位时必须用渲染前的源码校验，不能重新读 wrapper 顺序。
const renderedSources = new WeakMap<HTMLElement, string>();

export function rememberSource(el: HTMLElement, source: string): void {
    renderedSources.set(el, source);
}

/** CM6 将整个 callout（包括所有嵌套引用）渲染成一个 widget，posAtDOM 只返回标题位置。 */
function calloutRange(view: EditorView, root: HTMLElement) {
    const block = view.lineBlockAt(view.posAtDOM(root));
    const doc = view.state.doc;
    return { start: doc.lineAt(block.from).number - 1, end: doc.lineAt(block.to).number - 1 };
}

export function locateCalloutGroup(view: EditorView, root: HTMLElement, el: HTMLElement, lines: string[]): BlockRange | null {
    const { start, end } = calloutRange(view, root);
    const { groups } = scanBlocks(lines, start, end);
    const elements = Array.from(root.querySelectorAll<HTMLElement>(".block-language-imgs"))
        .filter(node => !node.closest(".markdown-embed"));
    const range = groups[elements.indexOf(el)];
    if (!range || groups.length !== elements.length) return null;

    const source = renderedSources.get(el);
    if (source === undefined) return null;
    const inner = lines.slice(range.fenceStart + 1, range.fenceEnd).map(unquote);
    const normalize = (rows: string[]) => rows.map(row => row.trim()).join("\n").trim();
    return normalize(inner) === normalize(source.split("\n")) ? range : null;
}

/** 悬停成组与拖入共用。相同路径多次出现时按同一 callout 内的出现顺序区分。 */
export function locateEditorImage(view: EditorView, img: HTMLElement) {
    const root = img.closest<HTMLElement>(".cm-callout");
    if (!root) {
        const pos = view.posAtDOM(img);
        const line = view.state.doc.lineAt(pos);
        const matches = getImageMatches(line.text);
        if (!matches.length) return null;
        const offset = pos - line.from;
        const index = matches.findIndex(m => offset >= m.start && offset < m.end);
        const matchIndex = index < 0 ? matches.length - 1 : index;
        return { line, matchIndex, markdown: matches[matchIndex].text };
    }

    const embed = img.closest<HTMLElement>(".image-embed, .video-embed");
    const src = embed?.getAttribute("src");
    if (!embed || !src || img.closest(".markdown-embed")) return null;
    const embeds = Array.from(root.querySelectorAll<HTMLElement>(".image-embed, .video-embed"))
        .filter(node => !node.closest(".markdown-embed") && node.getAttribute("src") === src);

    const { start, end } = calloutRange(view, root);
    const doc = view.state.doc;
    const lines = doc.sliceString(doc.line(start + 1).from, doc.line(end + 1).to).split("\n");
    const candidates = [];
    for (const index of scanBlocks(lines).prose) {
        const line = doc.line(start + index + 1);
        for (const [matchIndex, match] of getImageMatches(line.text).entries()) {
            const path = getImagePathMatches(match.text)[0]?.rawPath;
            if (path && (path === src || tryDecode(path) === tryDecode(src))) {
                candidates.push({ line, matchIndex, markdown: match.text });
            }
        }
    }
    if (candidates.length !== embeds.length) return null;
    return candidates[embeds.indexOf(embed)] ?? null;
}

function tryDecode(path: string): string {
    try { return decodeURIComponent(path); } catch { return path; }
}
