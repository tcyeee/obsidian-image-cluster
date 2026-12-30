# Image Cluster

Put three travel photos side by side in your Obsidian journal. Click the grid icon on the first photo, then drag in the other two. Click any thumbnail to see the original.

![Live Preview illustration showing the four-square Group images button on one photo, two more photos being dragged in and all three thumbnails side by side](assets/group-en.png)

![Image Cluster recording showing how to drag photos into a group, resize thumbnails and move a photo back into the note](assets/0.gif)

[简体中文](i18n/README.zh.md) · [View in the Obsidian directory](https://community.obsidian.md/plugins/image-cluster)

## Install

In **Obsidian 1.13.4 or later**, open **Settings → Community plugins → Browse**. Search for **Image Cluster**, select **Install**, then **Enable**.

For a manual install, download `main.js`, `manifest.json` and `styles.css` from the [latest release](https://github.com/tcyeee/obsidian-image-cluster/releases/latest). Put all three in `.obsidian/plugins/image-cluster/` inside your vault. Restart Obsidian and enable **Image Cluster** under **Community plugins**.

## Make your first row

1. On desktop, open a note in **Live Preview**. Embed three photos from your vault, one per line. Try `![[arch.jpg]]` with your own filename. Move the cursor to a blank line so you can see the photos.
2. Hover over the first photo and click the **four-square icon** in the top right (**Group images**). The photo becomes a thumbnail. If you put several images on that line, they all join the group. If the icon is missing, right-click the image line in the editor and choose **Group images**.
3. Drag the other photos **one at a time** to the right of the thumbnail. Release when the group lights up. Drag within the group to reorder photos. If the third wraps to another row, click the sliders in the top right of the group and choose **S**.

Dragging into a group works within the **same note**. Save web images to your vault first. If the photo won’t drop, check **Settings → Image Cluster → Drag images in/out of groups**.

You can also group images inside a callout, including nested callouts. Move the cursor outside the callout to see the controls. **Remove from group** keeps the image inside the same callout.

## Change the layout or undo a group

- **Keep the full frame.** In the group’s sliders menu, switch from **Grid** (square thumbnails) to **Masonry** (original proportions). In the full-size preview, use **←** and **→** to browse and **Esc** to close.
- **Undo a recent edit.** Use `Cmd+Z` on macOS or `Ctrl+Z` on Windows and Linux in the editor. To take one image out later, drag it back into the note or right-click it and choose **Remove from group**. This puts it below the group. When only one image remains, it becomes a regular embed.
- **Restore all embeds.** In Source mode, remove the opening ```` ```imgs ```` line, the closing ```` ``` ```` line and any settings line ending in `;;`. Keep the image lines. This also works with the plugin disabled.

Grouping moves the embeds into an `imgs` code block in the note. The original files stay where they are. Thumbnails are cached in `.obsidian/plugins/image-cluster/cache/` by default.

> **Delete image** can remove the original file without a prompt. Your vault’s deletion settings apply. Other notes can lose their images. Editor undo only restores text. Use **Remove from group** to keep the file.

## Fine-tune a group

The sliders menu saves your choices on the first line inside the block. To edit it by hand, join options with `&` and end the line with `;;`, for example `layout=masonry&size=150&gap=8;;`. Keep one embed per line and captions outside the block.

| Option | Effect | Default | Values |
| --- | --- | --- | --- |
| `layout` | Thumbnail layout | `grid` | `grid`, `masonry` |
| `size` | Thumbnail width. Masonry shrinks images to fit narrow panes. | `150` | 50–500 px |
| `gap` | Space between thumbnails | `8` | 0–50 px |
| `radius` | Corner radius | `10` | 0–50 px |
| `shadow` | Add a shadow | `false` | `true`, `false` |
| `border` | Add a border | `false` | `true`, `false` |
| `hidden` | Blur and disable preview | `false` | `true`, `false` |
| `limit` | Limit grid to three rows. Click **+N** to expand. | `false` | `true`, `false` |
| `padding-left` | Indent the group | `0` | 0 px or more |

[MIT License](LICENSE) · © 2025 [tcyeee](mailto:tcyeee@outlook.com)
