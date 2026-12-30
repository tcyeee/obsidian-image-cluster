import { Text } from "@codemirror/state";
import type { EditorView } from "@codemirror/view";
import { describe, expect, it } from "vitest";
import { SettingOptions } from "../core/domain";
import { buildGroupBlockForLine, removeImageFromLine } from "./image-syntax";
import {
    buildInnerSourceFromOptions, buildShrunkGroupBlockLines, findImgsBlockBySnapshot, scanBlocks,
} from "./block-text";
import { locateCalloutGroup, locateEditorImage, rememberSource } from "./editor-source";

const a = "![[a.png]]";
const b = "![b](b.png)";
const block = ["```imgs", a, b, "```"];
const quoted = (lines: string[], prefix = "> ") => lines.map(line => prefix + line);

describe("quoted image groups", () => {
    it.each(["> ", ">>", "> > ", "  > > "])("preserves %j on every new line without breaking the next line", prefix => {
        expect(buildGroupBlockForLine(prefix + "before " + a + " " + b + " after", "> [!note]"))
            .toBe(quoted(["before", ...block, "after"], prefix).join("\n"));
    });

    it("follows a list only within the same quote depth", () => {
        expect(buildGroupBlockForLine("> " + a, "> - text")).toContain("> padding-left=28;;");
        expect(buildGroupBlockForLine("> " + a, "- text")).not.toContain("padding-left");
    });

    it("removes an emptied source line and preserves the quote on a shared line", () => {
        expect(removeImageFromLine("> > " + a, 0).empty).toBe(true);
        expect(removeImageFromLine(">> caption " + a + " " + b, 0)).toEqual({ text: ">> caption " + b, empty: false });
    });

    it("quotes inserted and updated settings exactly once", () => {
        const options = new SettingOptions();
        const images = quoted([a, b], "> > ").join("\n");
        const expected = "> > " + options.buildStyleLineConfig() + ";;\n" + images;
        expect(buildInnerSourceFromOptions(options, images, "> > ")).toBe(expected);
        expect(buildInnerSourceFromOptions(options, "> > size=220;;\n" + images, "> > ")).toBe(expected);
    });

    it("keeps the config when reordering and the quote when unwrapping", () => {
        const lines = quoted(["```imgs", "size=90;;", a, b, "```"], "> > ");
        expect(buildShrunkGroupBlockLines(lines, 0, 4, [b, a])).toEqual([lines[0], lines[1], lines[3], lines[2], lines[4]]);
        expect(buildShrunkGroupBlockLines(lines, 0, 4, [b])).toEqual(["> > " + b]);
        expect(buildShrunkGroupBlockLines(lines, 0, 4, [])).toEqual([]);
    });

    it("skips examples and never closes a fence outside its own quote", () => {
        const lines = [...quoted(["````md", ...block, "````"]), "> > ```imgs", "> > " + a, "> end", ...block];
        expect(scanBlocks(lines)).toEqual({ groups: [{ fenceStart: 9, fenceEnd: 12 }], prose: [8] });
    });

    it("recovers a unique quoted group but refuses an ambiguous drag snapshot", () => {
        expect(findImgsBlockBySnapshot(quoted(block), [a, b])).toEqual({ fenceStart: 0, fenceEnd: 3 });
        expect(findImgsBlockBySnapshot([...block, ...quoted(block)], [a, b])).toBeNull();
    });
});

// CM6 把整段引用替换成一个 widget，任意子节点的 posAtDOM 都在 callout 起点。
function calloutView(lines: string[]): EditorView {
    const doc = Text.of(lines);
    const from = doc.line(2).from;
    return {
        state: { doc },
        posAtDOM: () => from,
        lineBlockAt: () => ({ from, to: doc.line(lines.length - 1).to }),
    } as unknown as EditorView;
}

describe("live preview callout", () => {
    it("targets the second of two identical groups and rejects stale content", () => {
        const lines = ["before", "> [!tip]", ...quoted(block), "> > [!note]", ...quoted(block, "> > "), "after"];
        const elements = [0, 1].map(() => ({ closest: () => null } as unknown as HTMLElement));
        const root = { querySelectorAll: () => elements } as unknown as HTMLElement;
        const el = elements[1];
        rememberSource(el, a + "\n" + b + "\n");
        expect(locateCalloutGroup(calloutView(lines), root, el, lines)).toEqual({ fenceStart: 7, fenceEnd: 10 });
        lines[8] = "> > ![[changed.png]]";
        expect(locateCalloutGroup(calloutView(lines), root, el, lines)).toBeNull();
    });

    it("maps duplicate standalone embeds by occurrence, skipping code and group contents", () => {
        const lines = [a, "> [!note]", "> " + a, ...quoted(block), "> > " + b + " " + a, a];
        const embeds = [0, 1].map(() => ({ closest: () => null, getAttribute: () => "a.png" }));
        const root = { querySelectorAll: () => embeds };
        const img = {
            closest: (selector: string) => selector === ".cm-callout" ? root : selector === ".markdown-embed" ? null : embeds[1],
        } as unknown as HTMLElement;
        const result = locateEditorImage(calloutView(lines), img);
        expect(result?.line.number).toBe(8);
        expect(result?.matchIndex).toBe(1);
        expect(result?.markdown).toBe(a);
    });
});
