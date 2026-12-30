import { quoteDepth, quotePrefix, unquote } from "./quotes";
import { SettingOptions } from "../core/domain";

/**
 * imgs 代码块内部文本的纯文本变换逻辑（解析/重建配置行、收缩剩余图片行等）。
 * 刻意与 persistence.ts 分开：这里不涉及任何 Obsidian API（TFile/vault/editor），
 * 只做字符串/数组层面的计算，方便脱离 Obsidian 运行时直接做单元测试
 * （"obsidian" 包本身只提供类型声明、没有可运行的 JS，任何在模块顶层引入
 * Notice/TFile 等值的文件都无法被 vitest 直接加载）。
 */

/** 代码块内部第一行的配置行（含 ";;" 的那一行），没有则为 null。 */
export function findConfigLine(innerLines: string[]): string | null {
    return innerLines.find(l => l.includes(";;")) ?? null;
}

/** 按「配置行（如果有） + 图片行」拼装代码块内部内容。 */
export function buildInnerLines(configLine: string | null, imageLines: string[], prefix = ""): string[] {
    const images = imageLines.map(line => prefix + line);
    return configLine ? [configLine, ...images] : images;
}

/**
 * 根据当前配置构造（或更新）代码块内部的文本内容。
 * 会保留原有的图片 Markdown，只替换/添加配置行。
 *
 * @param option - 配置对象
 * @param currentInner - 代码块内部内容
 * @returns 构造后的代码块内部内容
 */
export function buildInnerSourceFromOptions(option: SettingOptions, currentInner: string, prefix = ""): string {
    const styleLine = prefix + option.buildStyleLineConfig();
    const endSign = ";;";

    // 原来没有任何配置，直接在最前面插入一行配置
    if (!currentInner.includes(endSign)) {
        const trimmed = currentInner.replace(/^\s*/, "");
        return `${styleLine}${endSign}\n${trimmed}`;
    }

    // 原来有配置，则删掉原有配置，写入新的配置
    const idx = currentInner.indexOf(endSign);
    if (idx === -1) {
        // 理论上不会走到这里，兜底按「无配置」处理
        const trimmed = currentInner.replace(/^\s*/, "");
        return `${styleLine}${endSign}\n${trimmed}`;
    }

    // 去掉旧配置与分隔符，仅保留之后的图片等内容
    const after = currentInner.slice(idx + endSign.length);
    const imagesPart = after.replace(/^[ \t\r\n]*/, "");
    return `${styleLine}${endSign}\n${imagesPart}`;
}

/**
 * 根据剩余图片行数，计算图片组代码块收缩后的新内容：
 * 剩 0 张则整个代码块一并删除，剩 1 张则拆包为普通图片行，2 张及以上保留 fence 并重建内部内容。
 * persistRemoveImageFromSource / persistExcludeImageToSource / persistDragOutToSource 共用这份收缩规则。
 */
export function buildShrunkGroupBlockLines(
    lines: string[],
    lineStart: number,
    lineEnd: number,
    remainingImageLines: string[],
): string[] {
    if (remainingImageLines.length === 0) return [];
    const prefix = quotePrefix(lines[lineStart]);
    if (remainingImageLines.length === 1) return [prefix + remainingImageLines[0]];

    const innerLines = lines.slice(lineStart + 1, lineEnd);
    const configLine = findConfigLine(innerLines);
    const newInner = buildInnerLines(configLine, remainingImageLines, prefix);
    return [lines[lineStart], ...newInner, lines[lineEnd]];
}

export interface BlockRange {
    fenceStart: number;
    fenceEnd: number;
}

/** 在指定范围内解析围栏。其他语言的代码示例不参与图片定位，未闭合的块不能越过引用边界。 */
export function scanBlocks(lines: string[], start = 0, end = lines.length - 1) {
    const groups: BlockRange[] = [];
    const prose: number[] = [];
    let fence: { start: number; depth: number; marker: string; language: string } | undefined;
    for (let i = start; i <= end; i++) {
        const depth = quoteDepth(lines[i]);
        const text = unquote(lines[i]).trim();
        if (fence && depth < fence.depth) fence = undefined;
        if (fence) {
            if (depth === fence.depth && text.startsWith(fence.marker) && /^(`+|~+)$/.test(text)) {
                if (fence.language === "imgs") groups.push({ fenceStart: fence.start, fenceEnd: i });
                fence = undefined;
            }
            continue;
        }

        const open = /^(`{3,}|~{3,})(.*)$/.exec(text);
        if (open) fence = { start: i, depth, marker: open[1], language: open[2].trim() };
        else prose.push(i);
    }
    return { groups, prose };
}

/** 失去 DOM 定位时，只接受唯一匹配，避免误改另一处相同的图片组。 */
export function findImgsBlockBySnapshot(lines: string[], imageLinesSnapshot: string[]): BlockRange | null {
    const matches = scanBlocks(lines).groups.filter(({ fenceStart, fenceEnd }) => {
        const inner = lines.slice(fenceStart + 1, fenceEnd)
            .map(line => unquote(line).trim()).filter(line => line && !line.includes(";;"));
        return inner.length === imageLinesSnapshot.length && inner.every((line, idx) => line === imageLinesSnapshot[idx]);
    });
    return matches.length === 1 ? matches[0] : null;
}
