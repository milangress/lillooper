<script lang="ts">
	import { Button } from "$lib/components/ui/button";
	import { compositor } from "$lib/compositor-state.svelte";
	import {
		hexToRGB,
		initWebGL,
		type WebGLContext,
	} from "$lib/webgl/webgl-context";
	import { save } from "@tauri-apps/plugin-dialog";
	import { writeFile } from "@tauri-apps/plugin-fs";
	import { onDestroy } from "svelte";
	import LayerEditor from "./LayerEditor.svelte";
	import LayerProperties from "./LayerProperties.svelte";

	interface Props {
		deviceId: string;
	}

	let { deviceId }: Props = $props();

	// DOM references
	let canvasEl = $state<HTMLCanvasElement>();
	let webcamVideoEl = $state<HTMLVideoElement>();

	// WebGL context
	let webglContext: WebGLContext | null = null;
	let stream: MediaStream | null = null;

	// Recording
	let mediaRecorder: MediaRecorder | null = null;
	let recordedChunks: Blob[] = [];
	let isRecording = $state(false);
	let animationFrameId: number | null = null;

	// Initialize camera and WebGL
	$effect(() => {
		async function init() {
			try {
				// Get camera stream
				stream = await navigator.mediaDevices.getUserMedia({
					video: {
						deviceId: { exact: deviceId },
						width: { ideal: 1920 },
						height: { ideal: 1080 },
					},
				});

				if (!webcamVideoEl || !canvasEl) {
					console.error("Video or canvas element not ready");
					return;
				}

				webcamVideoEl.srcObject = stream;
				await webcamVideoEl.play();

				// Initialize WebGL
				webglContext = initWebGL(canvasEl);
				if (!webglContext) {
					console.error("Failed to initialize WebGL");
					return;
				}

				// Start render loop
				startRenderLoop();
			} catch (err) {
				console.error("Error initializing:", err);
			}
		}

		init();

		return () => {
			cleanup();
		};
	});

	function startRenderLoop() {
		const render = () => {
			if (!webglContext || !webcamVideoEl || !canvasEl) {
				animationFrameId = requestAnimationFrame(render);
				return;
			}

			if (webcamVideoEl.readyState === 0) {
				animationFrameId = requestAnimationFrame(render);
				return;
			}

			const { gl, uniforms } = webglContext;
			const width = webcamVideoEl.videoWidth;
			const height = webcamVideoEl.videoHeight;

			if (width === 0 || height === 0) {
				animationFrameId = requestAnimationFrame(render);
				return;
			}

			// Set canvas size
			if (canvasEl.width !== width || canvasEl.height !== height) {
				canvasEl.width = width;
				canvasEl.height = height;
				gl.viewport(0, 0, width, height);

				// Update state dimensions
				compositor.canvasSize = { width, height };
			}

			// Render Logic based on Mode
			if (compositor.mode === "live") {
				// LIVE MODE: Render all layers stretched to full screen

				// Clear background
				const [bgR, bgG, bgB] = hexToRGB(compositor.backgroundColor);
				gl.clearColor(bgR, bgG, bgB, 1);
				gl.clear(gl.COLOR_BUFFER_BIT);

				// Upload texture
				gl.activeTexture(gl.TEXTURE0);
				gl.texImage2D(
					gl.TEXTURE_2D,
					0,
					gl.RGBA,
					gl.RGBA,
					gl.UNSIGNED_BYTE,
					webcamVideoEl
				);
				gl.uniform1i(uniforms.texLoc, 0);

				// Enable blending
				gl.enable(gl.BLEND);
				gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

				// Sort and Render Layers
				const sortedLayers = [...compositor.layers].sort(
					(a, b) => a.zIndex - b.zIndex
				);
				for (const layer of sortedLayers) {
					if (!layer.visible) continue;

					// DEST: Full Screen (0,0,1,1)
					gl.uniform4f(uniforms.uDestRectLoc, 0, 0, 1, 1);

					// SRC: Layer Crop
					gl.uniform4f(
						uniforms.uSrcRectLoc,
						layer.rect.x,
						layer.rect.y,
						layer.rect.width,
						layer.rect.height
					);

					// Chroma Settings
					if (layer.chroma.enabled) {
						const [r, g, b] = hexToRGB(layer.chroma.color);
						gl.uniform3f(uniforms.keyColorLoc, r, g, b);
						gl.uniform1f(
							uniforms.similarityLoc,
							layer.chroma.similarity
						);
						gl.uniform1f(
							uniforms.smoothnessLoc,
							layer.chroma.smoothness
						);
						gl.uniform1f(uniforms.spillLoc, layer.chroma.spill);
						gl.uniform1i(uniforms.keyEnabledLoc, 1);
					} else {
						gl.uniform1i(uniforms.keyEnabledLoc, 0);
					}

					gl.drawArrays(gl.TRIANGLE_FAN, 0, 4);
				}
			} else {
				// EDIT MODE: Render ONLY selected layer IN PLACE (Preview)

				// Clear to transparent (so raw video shows through)
				gl.clearColor(0, 0, 0, 0);
				gl.clear(gl.COLOR_BUFFER_BIT);

				const selectedLayer = compositor.getSelectedLayer();
				if (selectedLayer && selectedLayer.visible) {
					// Upload texture
					gl.activeTexture(gl.TEXTURE0);
					gl.texImage2D(
						gl.TEXTURE_2D,
						0,
						gl.RGBA,
						gl.RGBA,
						gl.UNSIGNED_BYTE,
						webcamVideoEl
					);
					gl.uniform1i(uniforms.texLoc, 0);

					gl.enable(gl.BLEND);
					gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

					// Draw Preview: DEST = SRC = Layer Rect
					// Use same chroma settings

					// Clear Background for the preview to Black so we can see transparency
					// We use gl.scissor to limit the clear to the layer rect
					// uDestRect is in 0..1 space, we need pixel space for scissor
					const sx = selectedLayer.rect.x * width;
					// Scissor Y is from bottom left
					const sy =
						(1.0 -
							selectedLayer.rect.y -
							selectedLayer.rect.height) *
						height;
					const sw = selectedLayer.rect.width * width;
					const sh = selectedLayer.rect.height * height;

					gl.enable(gl.SCISSOR_TEST);
					gl.scissor(sx, sy, sw, sh);
					gl.clearColor(0, 0, 0, 1); // Black background
					gl.clear(gl.COLOR_BUFFER_BIT);
					gl.disable(gl.SCISSOR_TEST);

					// DEST: Layer Rect (In Place)
					gl.uniform4f(
						uniforms.uDestRectLoc,
						selectedLayer.rect.x,
						selectedLayer.rect.y,
						selectedLayer.rect.width,
						selectedLayer.rect.height
					);

					// SRC: Layer Rect
					gl.uniform4f(
						uniforms.uSrcRectLoc,
						selectedLayer.rect.x,
						selectedLayer.rect.y,
						selectedLayer.rect.width,
						selectedLayer.rect.height
					);

					// Chroma Settings
					if (selectedLayer.chroma.enabled) {
						const [r, g, b] = hexToRGB(selectedLayer.chroma.color);
						gl.uniform3f(uniforms.keyColorLoc, r, g, b);
						gl.uniform1f(
							uniforms.similarityLoc,
							selectedLayer.chroma.similarity
						);
						gl.uniform1f(
							uniforms.smoothnessLoc,
							selectedLayer.chroma.smoothness
						);
						gl.uniform1f(
							uniforms.spillLoc,
							selectedLayer.chroma.spill
						);
						gl.uniform1i(uniforms.keyEnabledLoc, 1);
					} else {
						gl.uniform1i(uniforms.keyEnabledLoc, 0);
					}

					gl.drawArrays(gl.TRIANGLE_FAN, 0, 4);
				}
			}

			animationFrameId = requestAnimationFrame(render);
		};

		render();
	}

	// Preferred codecs in order (MP4/H.264 is best for macOS hardware encoding)
	const CODEC_PREFERENCES = [
		{
			mimeType: "video/mp4;codecs=avc1",
			extension: "mp4",
			blobType: "video/mp4",
		},
		{
			mimeType: "video/webm;codecs=h264",
			extension: "webm",
			blobType: "video/webm",
		},
		{
			mimeType: "video/webm;codecs=vp9",
			extension: "webm",
			blobType: "video/webm",
		},
		{
			mimeType: "video/webm;codecs=vp8",
			extension: "webm",
			blobType: "video/webm",
		},
		{ mimeType: "video/webm", extension: "webm", blobType: "video/webm" },
	];

	let activeCodec = CODEC_PREFERENCES[0]; // Track which codec is in use

	function getSupportedCodec() {
		for (const codec of CODEC_PREFERENCES) {
			if (MediaRecorder.isTypeSupported(codec.mimeType)) {
				console.log(`Using codec: ${codec.mimeType}`);
				return codec;
			}
		}
		console.warn("No preferred codec supported, using default");
		return null;
	}

	function startRecording() {
		if (!canvasEl) {
			console.error("Canvas element not ready for recording");
			return;
		}
		const stream = canvasEl.captureStream(30);
		recordedChunks = [];

		const codec = getSupportedCodec();
		activeCodec = codec ?? CODEC_PREFERENCES[0];

		const options: MediaRecorderOptions = {
			videoBitsPerSecond: 8000000,
		};

		if (codec) {
			options.mimeType = codec.mimeType;
		}

		mediaRecorder = new MediaRecorder(stream, options);

		mediaRecorder.ondataavailable = (e) => {
			if (e.data.size > 0) recordedChunks.push(e.data);
		};

		mediaRecorder.start();
		isRecording = true;
	}

	async function stopRecording() {
		if (!mediaRecorder) return;

		mediaRecorder.stop();
		isRecording = false;

		// Wait for final blob
		await new Promise((resolve) => setTimeout(resolve, 500));

		const blob = new Blob(recordedChunks, { type: activeCodec.blobType });

		try {
			const filePath = await save({
				filters: [
					{
						name: "Video",
						extensions: [activeCodec.extension],
					},
				],
				defaultPath: `composition_${Date.now()}.${activeCodec.extension}`,
			});

			if (filePath) {
				const buffer = await blob.arrayBuffer();
				await writeFile(filePath, new Uint8Array(buffer));
			}
		} catch (err) {
			console.error("Failed to save video:", err);
		}
	}

	function cleanup() {
		if (animationFrameId) cancelAnimationFrame(animationFrameId);
		if (stream) stream.getTracks().forEach((t) => t.stop());
	}

	onDestroy(cleanup);
</script>

<div class="relative h-screen w-screen overflow-hidden bg-black">
	<!-- Raw Webcam (Visible only in Edit Mode) -->
	<video
		bind:this={webcamVideoEl}
		class="absolute inset-0 h-full w-full object-contain"
		class:hidden={compositor.mode === "live"}
		muted
		playsinline
		autoplay></video>

	<!-- WebGL Canvas (Visible only in Live Mode, but always rendering for recorder) -->
	<!-- We use opacity-0 instead of hidden to ensure it keeps rendering for the recorder -->
	<canvas
		bind:this={canvasEl}
		class="absolute inset-0 h-full w-full object-contain transition-opacity duration-300 pointer-events-none"
		class:opacity-100={true}></canvas>

	<!-- Editor Overlay (Visible only in Edit Mode) -->
	{#if compositor.mode === "edit"}
		<LayerEditor videoElement={webcamVideoEl} />
	{/if}

	<!-- Properties Panel (Visible only in Edit Mode) -->
	{#if compositor.mode === "edit"}
		<LayerProperties />
	{/if}

	<!-- Mode Toggle & Controls -->
	<div class="absolute bottom-8 left-1/2 -translate-x-1/2 z-50 flex gap-4">
		<!-- Mode Toggle -->
		<div class="flex rounded-lg bg-black/80 p-1 backdrop-blur">
			<Button
				variant={compositor.mode === "edit" ? "default" : "ghost"}
				size="sm"
				onclick={() => (compositor.mode = "edit")}>
				Editor
			</Button>
			<Button
				variant={compositor.mode === "live" ? "default" : "ghost"}
				size="sm"
				onclick={() => (compositor.mode = "live")}>
				Live Preview
			</Button>
		</div>

		<!-- Recording Controls -->
		{#if !isRecording}
			<Button
				onclick={startRecording}
				size="lg"
				class="bg-red-600 hover:bg-red-700 shadow-lg">
				Record
			</Button>
		{:else}
			<Button
				onclick={stopRecording}
				size="lg"
				class="animate-pulse bg-red-600 hover:bg-red-700 shadow-lg">
				Stop
			</Button>
		{/if}
	</div>
</div>
