# lil_looper

A creative desktop application for workshops that generates evolving video art through a chroma key feedback loop.

## Overview

lil_looper captures webcam video, applies a user-selectable chroma key (greenscreen) effect, and layers each recording session on top of the previous one. Each 1-minute "loop" reveals the previous loop through the transparent (chroma-keyed) areas, creating increasingly complex layered compositions.

## Features

- **Real-time Chroma Key Processing**: WebGL-powered chroma key effect with adjustable parameters
- **Loop-Based Recording**: Automatic 1-minute loops that build upon each other
- **Click-to-Pick Color**: Select any color from the video feed as the chroma key
- **Adjustable Parameters**: Real-time control over similarity, smoothness, and spill
- **Continuous Export**: Records all loops into a single video file
- **Fullscreen Mode**: Optimized for workshop projection

## How It Works

1. **Loop 1 (0-1 min)**: Camera feed with chroma key. Transparent areas show black background.
2. **Loop 2 (1-2 min)**: Camera feed with chroma key. Transparent areas reveal Loop 1 playing as background.
3. **Loop 3 (2-3 min)**: Camera feed with chroma key. Transparent areas reveal Loop 2 playing as background.
4. **And so on...** Each loop builds upon the previous, creating layered video art.

At the end of the session, a single video file containing all loops is saved.

## Usage

### Installation

```bash
bun install
```

### Development

```bash
bun run tauri dev
```

### Build

```bash
bun run tauri build
```

## Controls

- **Start Recording**: Begin the first loop
- **Stop & Save**: End the session and save the complete video
- **Color Picker**: Click to manually select a color or click "Pick from video" then click on the video feed
- **Similarity**: Adjusts how closely colors must match the key color to be made transparent
- **Smoothness**: Controls the edge softness of the transparency
- **Spill**: Reduces color spill from the keyed color onto subjects

## Technical Details

- **Framework**: Tauri 2
- **UI**: Svelte 5 with Runes
- **Rendering**: WebGL for chroma key processing
- **Recording**: MediaRecorder API with WebM/VP9
- **Resolution**: Defaults to 1920x1080 (Full HD)
- **Loop Duration**: 60 seconds per loop

## Project Structure

```
src/
├── lib/
│   ├── components/
│   │   ├── CameraSelector.svelte  # Camera selection screen
│   │   ├── VideoLooper.svelte     # Main looper component
│   │   └── ui/                    # Shared UI components
│   └── webgl/
│       ├── shaders.ts             # GLSL shaders
│       └── webgl-context.ts       # WebGL initialization
└── App.svelte                     # Root component

src-tauri/
└── src/
    └── lib.rs                     # Tauri backend
```

## License

MIT

## Author

Milan Gress (dev@milangress.com)

