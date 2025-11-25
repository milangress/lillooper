# lil_looper (Video Compositor)

A real-time video compositing tool for workshops and creative performance.

## Overview

**lil_looper** allows you to take a single camera feed (e.g., an overhead camera), define multiple "crop" regions, and composite them into a single full-screen video output with independent chroma key settings per layer.

This creates a "multi-exposure" or "video collage" effect from a single live source.

## Features

*   **Live Layer Editor**: Draw crop regions directly on the camera feed.
*   **Multi-Layer Compositing**: Each crop is stretched to fill the screen and layered on top of others.
*   **Independent Chroma Key**: Configure greenscreen settings (Color, Similarity, Smoothness, Spill) for each layer individually.
*   **Real-Time Preview**:
    *   **Editor Mode**: See the raw feed with an overlay of the keyed result in-place.
    *   **Live Mode**: See the final full-screen composition.
*   **Color Picking**: `Shift + Click` on the video to instantly set the chroma key color for the selected layer.
*   **Recording**: Capture the live composition to a high-quality WebM video file.

## Usage

### 1. Setup
*   Mount your camera (e.g., overhead looking down at a table).
*   Launch the app and select your camera.

### 2. Create Layers (Editor Mode)
*   **Draw**: Click and drag on the video to create a new layer (crop).
*   **Select**: Click an existing box to select it.
*   **Move**: Drag a selected box to move the crop region.

### 3. Configure Chroma Key
*   Select a layer.
*   **Pick Color**: Hold **Shift** and click on the background color within the layer's box.
*   **Tune**: Use the sidebar sliders to adjust:
    *   **Similarity**: How much color range to remove.
    *   **Smoothness**: Softness of the transparency edges.
    *   **Spill**: Desaturation of color fringe.
*   **Preview**: In Editor Mode, the selected layer shows a "black background" preview so you can clearly see the transparency effect.

### 4. Perform (Live Mode)
*   Click **"Live Preview"** to switch to the full-screen composition.
*   All your cropped layers are now stretched to fill the screen and stacked.
*   Interact with the physical objects under the camera to create the visual performance.

### 5. Record
*   Click **Record** to start capturing.
*   Click **Stop** to save the video file to your computer.

## Development

```bash
# Install dependencies
bun install

# Run in development mode
bun run tauri dev

# Build for production
bun run tauri build
```

## Tech Stack

*   **Framework**: Tauri 2 + Svelte 5
*   **Rendering**: WebGL (Custom Shader)
*   **Styling**: Tailwind CSS + Shadcn-Svelte

## License

MIT
