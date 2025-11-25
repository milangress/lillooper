# Project: lil_looper (Video Compositor)

**Goal**: Build a creative desktop tool for live video compositing from a single source.

## Core Concept
Transform a single video feed into a multi-layered visual composition by cropping regions ("layers") and stacking them with independent chroma key effects.

## Architecture

### 1. Data Model (`CompositorState`)
*   **Layers**: Array of objects containing:
    *   `rect`: The crop region (normalized 0-1).
    *   `zIndex`: Layer stacking order.
    *   `chroma`: Settings (Enabled, Color, Similarity, Smoothness, Spill).
*   **Mode**: `Edit` (Setup) vs `Live` (Performance).

### 2. Rendering Pipeline (WebGL)
*   **Vertex Shader**: Maps a unit quad to full-screen coordinates (`-1..1`) while mapping texture coordinates to the `uSrcRect` (Crop).
*   **Fragment Shader**: Applies chroma keying (RGB -> YUV distance) based on layer settings.
*   **Render Loop**:
    *   Clears screen.
    *   Iterates through layers (back to front).
    *   Draws each layer full-screen.

### 3. User Interface
*   **Editor Overlay**:
    *   SVG/Div overlay for drawing and manipulating crop rectangles.
    *   Handles interactions (Draw, Drag, Select).
    *   Implements Color Picking (`Shift+Click`).
*   **Properties Panel**:
    *   Sidebar controls for the active layer's chroma settings.
*   **Mode Toggle**: Switches visibility between the Raw Input (Editor) and WebGL Output (Live).

## User Flow
1.  **Select Camera**: Initial setup.
2.  **Edit Layout**: User draws boxes on the raw feed to define "views" (e.g., Left Hand, Right Hand).
3.  **Keying**: User keys out the background for each view independently.
4.  **Live**: User switches to Live Mode. The views are stacked.
5.  **Record**: Performance is captured to disk.

## Technical Notes
*   **Aspect Ratio**: Crops are constrained to 16:9 to ensure they scale to full screen without distortion.
*   **Preview**: Editor mode renders a "Preview" of the selected layer in-place with a black background to visualize transparency.
