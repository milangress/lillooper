<script lang="ts">
	import type { Rect } from "$lib/compositor-state.svelte";
	import { compositor } from "$lib/compositor-state.svelte";
	import { onDestroy, onMount } from "svelte";

	interface Props {
		videoElement?: HTMLVideoElement;
	}

	let { videoElement }: Props = $props();

	let container: HTMLDivElement;
	let isDrawing = $state(false);
	let isDragging = $state(false);
	let startPos = { x: 0, y: 0 };
	let currentRect = $state<Rect | null>(null);

	// Dragging existing layer
	let dragOffset = { x: 0, y: 0 };
	let draggedLayerId = $state<string | null>(null);

	// Video Layout
	let videoLayout = $state({ left: 0, top: 0, width: 0, height: 0 });
	let resizeObserver: ResizeObserver;

	function updateLayout() {
		if (!container) return;
		const { width: containerW, height: containerH } =
			container.getBoundingClientRect();
		const videoAspect =
			compositor.canvasSize.width / compositor.canvasSize.height ||
			16 / 9;
		const containerAspect = containerW / containerH;

		if (containerAspect > videoAspect) {
			// Pillarbars (black bars on sides)
			const h = containerH;
			const w = h * videoAspect;
			videoLayout = {
				left: (containerW - w) / 2,
				top: 0,
				width: w,
				height: h,
			};
		} else {
			// Letterbars (black bars top/bottom)
			const w = containerW;
			const h = w / videoAspect;
			videoLayout = {
				left: 0,
				top: (containerH - h) / 2,
				width: w,
				height: h,
			};
		}
	}

	onMount(() => {
		updateLayout();
		resizeObserver = new ResizeObserver(updateLayout);
		resizeObserver.observe(container);
		window.addEventListener("resize", updateLayout);
	});

	onDestroy(() => {
		if (resizeObserver) resizeObserver.disconnect();
		window.removeEventListener("resize", updateLayout);
	});

	function getNormalizedPos(e: MouseEvent) {
		// Convert screen coords to 0-1 within the VIDEO area
		const rect = container.getBoundingClientRect();
		const relativeX = e.clientX - rect.left - videoLayout.left;
		const relativeY = e.clientY - rect.top - videoLayout.top;

		return {
			x: Math.max(0, Math.min(1, relativeX / videoLayout.width)),
			y: Math.max(0, Math.min(1, relativeY / videoLayout.height)),
		};
	}

	function pickColor(pos: { x: number; y: number }) {
		if (!videoElement) return;

		const canvas = document.createElement("canvas");
		canvas.width = videoElement.videoWidth;
		canvas.height = videoElement.videoHeight;
		const ctx = canvas.getContext("2d");
		if (!ctx) return;

		ctx.drawImage(videoElement, 0, 0);

		const x = Math.floor(pos.x * canvas.width);
		const y = Math.floor(pos.y * canvas.height);

		const pixel = ctx.getImageData(x, y, 1, 1).data;
		const hex = `#${((1 << 24) + (pixel[0] << 16) + (pixel[1] << 8) + pixel[2]).toString(16).slice(1)}`;

		const selectedId = compositor.selectedLayerId;
		if (selectedId) {
			compositor.updateLayerChroma(selectedId, {
				color: hex,
				enabled: true,
			});
		}
	}

	function handleMouseDown(e: MouseEvent) {
		const pos = getNormalizedPos(e);

		// Handle Color Picking (Shift + Click)
		if (e.shiftKey) {
			if (compositor.selectedLayerId) {
				pickColor(pos);
			}
			return;
		}

		const sortedLayers = [...compositor.layers].sort(
			(a, b) => b.zIndex - a.zIndex
		);

		// Find top-most layer under cursor
		const clickedLayer = sortedLayers.find(
			(l) =>
				pos.x >= l.rect.x &&
				pos.x <= l.rect.x + l.rect.width &&
				pos.y >= l.rect.y &&
				pos.y <= l.rect.y + l.rect.height
		);

		if (clickedLayer) {
			compositor.selectedLayerId = clickedLayer.id;
			isDragging = true;
			draggedLayerId = clickedLayer.id;
			dragOffset = {
				x: pos.x - clickedLayer.rect.x,
				y: pos.y - clickedLayer.rect.y,
			};
		} else {
			// Start drawing new layer
			compositor.selectedLayerId = null;
			isDrawing = true;
			startPos = pos;
			currentRect = {
				x: pos.x,
				y: pos.y,
				width: 0,
				height: 0,
			};
		}
	}

	function handleMouseMove(e: MouseEvent) {
		const pos = getNormalizedPos(e);

		if (isDrawing && currentRect) {
			let width = pos.x - startPos.x;
			let height = pos.y - startPos.y;

			// Constrain to 16:9 Aspect Ratio
			const size = Math.max(Math.abs(width), Math.abs(height));
			const signX = width >= 0 ? 1 : -1;
			const signY = height >= 0 ? 1 : -1;

			width = size * signX;
			height = size * signY;

			currentRect = {
				x: width > 0 ? startPos.x : startPos.x + width,
				y: height > 0 ? startPos.y : startPos.y + height,
				width: Math.abs(width),
				height: Math.abs(height),
			};
		} else if (isDragging && draggedLayerId) {
			const layer = compositor.layers.find(
				(l) => l.id === draggedLayerId
			);
			if (layer) {
				let newX = pos.x - dragOffset.x;
				let newY = pos.y - dragOffset.y;

				newX = Math.max(0, Math.min(1 - layer.rect.width, newX));
				newY = Math.max(0, Math.min(1 - layer.rect.height, newY));

				compositor.updateLayer(draggedLayerId, {
					rect: { ...layer.rect, x: newX, y: newY },
				});
			}
		}
	}

	function handleMouseUp() {
		if (isDrawing && currentRect) {
			if (currentRect.width > 0.05 && currentRect.height > 0.05) {
				compositor.addLayer(currentRect);
			}
			currentRect = null;
			isDrawing = false;
		}

		isDragging = false;
		draggedLayerId = null;
	}
</script>

<!-- Container covers full screen, but drawing logic is relative to video area -->
<div
	bind:this={container}
	class="absolute inset-0 z-10 cursor-crosshair overflow-hidden"
	role="presentation"
	onmousedown={handleMouseDown}
	onmousemove={handleMouseMove}
	onmouseup={handleMouseUp}
	onmouseleave={handleMouseUp}>
	<!-- Render Layers mapped to Video Layout -->
	<div
		class="absolute border border-white/20"
		style="
			left: {videoLayout.left}px;
			top: {videoLayout.top}px;
			width: {videoLayout.width}px;
			height: {videoLayout.height}px;
		">
		{#each compositor.layers as layer (layer.id)}
			<!-- svelte-ignore a11y_no_static_element_interactions -->
			<div
				class="absolute border-2 transition-colors duration-75"
				class:border-yellow-400={compositor.selectedLayerId ===
					layer.id}
				class:border-white={compositor.selectedLayerId !== layer.id}
				class:opacity-50={compositor.selectedLayerId !== layer.id}
				style="
					left: {layer.rect.x * 100}%;
					top: {layer.rect.y * 100}%;
					width: {layer.rect.width * 100}%;
					height: {layer.rect.height * 100}%;
					z-index: {layer.zIndex};
				">
				{#if compositor.selectedLayerId === layer.id}
					<div
						class="absolute -top-6 left-0 bg-yellow-400 px-1 text-xs font-bold text-black">
						{layer.name} ({layer.zIndex})
					</div>
				{/if}
			</div>
		{/each}

		<!-- Drawing Preview -->
		{#if currentRect}
			<div
				class="absolute border-2 border-dashed border-yellow-400 bg-yellow-400/20"
				style="
					left: {currentRect.x * 100}%;
					top: {currentRect.y * 100}%;
					width: {currentRect.width * 100}%;
					height: {currentRect.height * 100}%;
				">
			</div>
		{/if}
	</div>

	<!-- Hint Text -->
	<div
		class="absolute top-4 left-1/2 -translate-x-1/2 text-xs text-white/50 pointer-events-none">
		Shift + Click to pick chroma color from video
	</div>
</div>
