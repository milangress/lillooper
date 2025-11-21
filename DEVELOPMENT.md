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

## Building

```bash
# Build for production
bun run tauri build
```

The built application will be in `src-tauri/target/release/bundle/`

## Testing the Chroma Key

1. Start the app in dev mode
2. Select your camera
3. Start recording
4. Click "Pick from video" button
5. Click on a bright, solid color area in your video (green works best)
6. Adjust the **Similarity** slider to control how much of that color becomes transparent
7. Adjust **Smoothness** for edge feathering
8. Adjust **Spill** to reduce color bleeding

## Tips

- **Best Results**: Use a bright, evenly-lit colored backdrop (green or blue screen)
- **Lighting**: Ensure consistent lighting on the backdrop
- **Color Selection**: Pick the brightest, most saturated part of your backdrop
- **Similarity**: Start low (0.3-0.4) and increase if needed
- **Testing**: Try waving your hand in front of the camera to see the transparency effect

## Troubleshooting

### Camera not showing up
- Grant camera permissions in System Preferences → Privacy & Security → Camera
- Restart the app after granting permissions

### WebGL not working
- Check if your browser/system supports WebGL
- Try updating your graphics drivers

### Recording fails to save
- Ensure you have write permissions to the selected save location
- Check that you have enough disk space

### TypeScript warnings about plugins
- These are cosmetic and don't affect functionality
- The types are generated during build and work correctly at runtime

## Code Structure

### Frontend (Svelte)
- `src/App.svelte` - Main app component, handles camera selection flow
- `src/lib/components/CameraSelector.svelte` - Camera selection UI
- `src/lib/components/VideoLooper.svelte` - Core looper functionality
- `src/lib/webgl/` - WebGL shader system

### Backend (Rust/Tauri)
- `src-tauri/src/lib.rs` - Main Tauri setup
- `src-tauri/tauri.conf.json` - App configuration

## Performance Notes

- Recording at 1080p requires decent CPU/GPU
- Each loop creates a video blob in memory (~20-30MB per minute)
- The continuous recording writes to a growing array of chunks
- For long sessions (10+ loops), monitor memory usage

## Known Limitations

- Fixed 60-second loop duration
- Cannot edit previous loops
- No audio recording
- WebM format only (not all players support it)
- Single chroma key color at a time




