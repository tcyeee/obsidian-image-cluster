/** 保留原有的引用写法，包括紧挨的 >> 和有缩进的 > >。 */
export function quotePrefix(line: string): string {
    return line.match(/^[ \t]*>(?:[ \t]*>)*[ \t]*/)?.[0] ?? "";
}

export function quoteDepth(line: string): number {
    return quotePrefix(line).split(">").length - 1;
}

export function unquote(line: string): string {
    return line.slice(quotePrefix(line).length);
}
