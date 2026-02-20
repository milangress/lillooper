<div align="center">
  <img src="src-tauri/icons/128x128@2x.png" alt="lil_looper icon" width="64"/>
</div>

# lil_looper (Video Compositor)

A real-time video compositing and looping tool for workshops, creative performance, and stop-motion experimentation.

## Overview

**lil_looper** allows you to take a single camera feed (e.g., an overhead camera), define multiple "crop" regions, and composite them into a single full-screen video output with independent chroma key settings per layer.

The app is designed for "multi-exposure" or "video collage" effects from a single live source, and features a powerful **Loop Mode** that automatically records and stacks loops into a continuous background.

<p align="center">
  <img src="docs/img/photo_screen.jpg" alt="Screen" />
  <br>
  <em>Workshop: Holding space for defying gravity, Sandberg Institut 2025</em>
</p>

<p align="center">
  <img src="docs/img/photo_gloves.jpg" alt="Gloves" />
  <br>
  <em>Workshop: Holding space for defying gravity, Sandberg Institut 2025</em>
</p>

<p align="center">
  <img src="docs/img/screenshot_1.png" alt="Screenshot 1" width="32%" />
  <img src="docs/img/screenshot_2.png" alt="Screenshot 2" width="32%" />
  <img src="docs/img/screenshot_3.png" alt="Screenshot 3" width="32%" />
</p>

## Features

* **Live Layer Editor**: Draw crop regions directly on the camera feed.
* **Multi-Layer Compositing**: Each crop is stretched to fill the screen and layered on top of others.
* **Independent Chroma Key**: Configure greenscreen settings (Color, Similarity, Smoothness, Spill) for each layer individually.
* **Loop Mode**:
  * **Auto-Rec**: Records 3:30 loops automatically.
  * **Stacking**: Previous loops are used as the background for the current performance.
  * **Auto-Save**: Both raw and composed loops are saved to `~/Videos/lillooper/[timestamp]/` for every session.
* **Real-Time Preview**:
  * **Editor Mode**: See the raw feed with an overlay of the keyed result in-place.
  * **Live Mode**: See the final full-screen composition.
* **Color Picking**: `Shift + Click` on the video to instantly set the chroma key color for the selected layer.
* **Recording**: Capture the live composition to a high-quality MP4 or WebM video file.
* **Merge Loops**: Built-in tool to concatenate all saved loops from a session into one continuous video file.

## Usage

### 1. Setup

* Mount your camera (e.g., overhead looking down at a table).
* Launch the app and select your camera.

### 2. Create Layers (Editor Mode)

* **Draw**: Click and drag on the video to create a new layer (crop).
* **Select**: Click an existing box to select it.
* **Move**: Drag a selected box to move the crop region.

### 3. Configure Chroma Key

* Select a layer.
* **Pick Color**: Hold **Shift** and click on the background color within the layer's box.
* **Tune**: Use the sidebar sliders to adjust:
  * **Similarity**: How much color range to remove.
  * **Smoothness**: Softness of the transparency edges.
  * **Spill**: Desaturation of color fringe.
* **Preview**: In Editor Mode, the selected layer shows a "black background" preview so you can clearly see the transparency effect.

### 4. Loop Mode (Performance)

* Click **"Start Loop"** to begin a session.
* The app will record 3:30 loops. When a loop completes, it automatically becomes the new background.
* Switch to **Live Preview** to see the full composition.
* All loops are saved automatically to `~/Videos/lillooper/[timestamp]/`.

### 5. Exporting

* **Manual Record**: Click **Record** at any time to capture the current live output.
* **Merge Session**: Use **"📦 Merge Loops"** to select a session folder and create a single continuous video of all your loops.
  * *Note: Requires `ffmpeg` installed on your system.*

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

* **Framework**: Tauri 2 + Svelte 5 (Runes)
* **Rendering**: WebGL (Custom Shader)
* **Styling**: Tailwind CSS 4 + Shadcn-Svelte
* **Video Handling**: MediaRecorder API + `ffmpeg` (for merging)

## License

MIT
