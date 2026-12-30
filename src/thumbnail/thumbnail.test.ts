import { afterEach, describe, expect, it, vi } from "vitest";
import type ImgRowPlugin from "main";
import { runtimeDefaults } from "../core/config";
import { md5 } from "./md5";
import {
    getThumbnailSpec, isThumbnailCached, pruneOrphanedThumbnailCache,
    removeThumbnailsForFile, seedThumbnailCacheIndex,
} from "./thumbnail";

const file = "assets/photo.webp";

afterEach(() => vi.unstubAllGlobals());

describe("thumbnail resolution", () => {
    it("keeps the existing S/M/L cache names and separates layouts", () => {
        vi.stubGlobal("window", { devicePixelRatio: 1 });
        for (const size of [90, 150, 220]) {
            const grid = getThumbnailSpec(file, "grid", size);
            const masonry = getThumbnailSpec(file, "masonry", size);
            expect(grid.path).toBe(runtimeDefaults.thumbnailPath + md5(file + "@220"));
            expect(masonry.path).toBe(runtimeDefaults.thumbnailPath + md5(file + "@220@masonry"));
            expect(masonry.targetSide).toBe(220);
        }
    });

    it.each([[1, 440], [1.25, 550], [2, 880], [3, 880]])("sizes custom thumbnails at %sx", (dpr, width) => {
        vi.stubGlobal("window", { devicePixelRatio: dpr });
        const large = getThumbnailSpec(file, "masonry", 440);
        expect(large.targetSide).toBe(width);
        expect(large.path).not.toBe(getThumbnailSpec(file, "masonry", 220).path);
        expect(large.path).not.toBe(getThumbnailSpec(file, "masonry", 500).path);
        expect(large.path).not.toBe(getThumbnailSpec(file, "grid", 440).path);
    });

    it("keeps custom sizes when pruning and removes all variants with the source", async () => {
        vi.stubGlobal("window", { devicePixelRatio: 1 });
        const variants = [
            getThumbnailSpec(file, "grid", 440).path,
            getThumbnailSpec(file, "masonry", 220).path,
            getThumbnailSpec(file, "masonry", 440).path,
            getThumbnailSpec(file, "masonry", 500).path,
        ];
        const orphan = getThumbnailSpec("gone.jpg", "grid", 440).path;
        const files = new Set([...variants, orphan]);
        const adapter = {
            exists: async (path: string) => files.has(path) || path === runtimeDefaults.thumbnailPath.slice(0, -1),
            list: async () => ({ files: [...files] }),
            remove: async (path: string) => files.delete(path),
        };
        const vault = { adapter, getFiles: () => [{ path: file, extension: "webp" }] };
        const plugin = { app: { vault } } as unknown as ImgRowPlugin;
        await seedThumbnailCacheIndex(plugin);
        expect(await pruneOrphanedThumbnailCache(plugin)).toBe(1);
        expect(isThumbnailCached(orphan)).toBe(false);
        expect([...files]).toEqual(variants);
        expect(variants.every(isThumbnailCached)).toBe(true);
        await removeThumbnailsForFile(plugin, file);
        expect(files.size).toBe(0);
        expect(variants.some(isThumbnailCached)).toBe(false);
    });
});
