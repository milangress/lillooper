# Development Guide

## Prerequisites

- Bun (package manager)
- Rust (for Tauri)
- System dependencies for Tauri (varies by OS)

On macOS:
```bash
xcode-select --install
```

## Setup

```bash
# Install dependencies
bun install

# Install Rust dependencies (first time only)
cd src-tauri && cargo fetch && cd ..
```

## Development

```bash
# Run in development mode with hot reload
bun run tauri dev
```

The app will open in a fullscreen window. Press `Cmd+Q` (macOS) to quit.

## Testing the Chroma Key

1. Start the app in dev mode
2. Select your camera
3. **Draw a Layer**: Click and drag on the video to define a region.
4. **Select Layer**: Click the box you just drew.
5. **Pick Color**: Hold `Shift` and click on the background color inside the box.
6. **Tune**: Adjust **Similarity** and **Smoothness** in the sidebar.
   - You should see the background turn black within the box (Edit Mode Preview).
7. **Live Mode**: Click "Live Preview" to see the final composition.

## Code Structure

### Frontend (Svelte)
- `src/App.svelte`: Root component, handles camera selection.
- `src/lib/components/VideoCompositor.svelte`: Main engine. Handles WebGL loop, recording, and mode switching.
- `src/lib/components/LayerEditor.svelte`: Overlay for drawing and manipulating crop rectangles.
- `src/lib/components/LayerProperties.svelte`: Sidebar for adjusting layer settings.
- `src/lib/compositor-state.svelte.ts`: Global state store (Layers, Mode, Selection).
- `src/lib/webgl/`: Shaders and Context initialization.

### Backend (Rust/Tauri)
- `src-tauri/src/lib.rs`: Main Tauri setup with file system and dialog plugins.

## Performance Notes

- The application renders multiple WebGL passes per frame (one per layer).
- Recording is done via `MediaRecorder` capturing the canvas stream at 30fps / 8Mbps.
- Ensure your GPU drivers are up to date.
