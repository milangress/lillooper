<script lang="ts">
	import { Button } from "$lib/components/ui/button";
	import { compositor } from "$lib/compositor-state.svelte";
	import { loopManager } from "$lib/loop-manager.svelte";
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

	// Loop recording
	let loopMediaRecorder: MediaRecorder | null = null;
	let loopRecordedChunks: Blob[] = [];
	let loopStartTime: number | null = null;
	let loopProgressInterval: ReturnType<typeof setInterval> | null = null;
	let loopTimeout: ReturnType<typeof setTimeout> | null = null;

	// Format milliseconds to MM:SS
	function formatTime(ms: number): string {
		const totalSeconds = Math.ceil(ms / 1000);
		const minutes = Math.floor(totalSeconds / 60);
		const seconds = totalSeconds % 60;
		return `${minutes}:${seconds.toString().padStart(2, "0")}`;
	}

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
			// When looping, always render live mode (for recording), regardless of UI mode
			const renderMode = compositor.isLooping ? "live" : compositor.mode;
			if (renderMode === "live") {
				// LIVE MODE: Render all layers stretched to full screen

				// Clear background
				const [bgR, bgG, bgB] = hexToRGB(compositor.backgroundColor);
				gl.clearColor(bgR, bgG, bgB, 1);
				gl.clear(gl.COLOR_BUFFER_BIT);

				// Enable blending
				gl.enable(gl.BLEND);
				gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

				// ===== RENDER LOOP VIDEO BACKGROUND (if exists) =====
				const loopVideoEl = loopManager.getVideoElement();
				if (loopVideoEl && loopManager.isReady()) {
					// Switch to loop program
					gl.useProgram(webglContext.loopProgram);

					// Upload loop video texture
					gl.activeTexture(gl.TEXTURE1);
					gl.bindTexture(gl.TEXTURE_2D, webglContext.loopTexture);
					gl.texImage2D(
						gl.TEXTURE_2D,
						0,
						gl.RGBA,
						gl.RGBA,
						gl.UNSIGNED_BYTE,
						loopVideoEl
					);
					gl.uniform1i(webglContext.loopUniforms.texLoc, 1);

					// Draw full screen
					gl.uniform4f(webglContext.loopUniforms.uDestRectLoc, 0, 0, 1, 1);
					gl.uniform4f(webglContext.loopUniforms.uSrcRectLoc, 0, 0, 1, 1);

					gl.drawArrays(gl.TRIANGLE_FAN, 0, 4);

					// Switch back to main program
					gl.useProgram(webglContext.program);
				}

				// ===== RENDER LIVE CAMERA LAYERS =====
				// Upload webcam texture
				gl.activeTexture(gl.TEXTURE0);
				gl.bindTexture(gl.TEXTURE_2D, webglContext.texture);
				gl.texImage2D(
					gl.TEXTURE_2D,
					0,
					gl.RGBA,
					gl.RGBA,
					gl.UNSIGNED_BYTE,
					webcamVideoEl
				);
				gl.uniform1i(uniforms.texLoc, 0);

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

	// ===== LOOP RECORDING FUNCTIONS =====

	function startLoopRecording() {
		if (!canvasEl) {
			console.error("Canvas element not ready for loop recording");
			return;
		}

		const canvasStream = canvasEl.captureStream(30);
		loopRecordedChunks = [];

		const codec = getSupportedCodec();
		const options: MediaRecorderOptions = {
			videoBitsPerSecond: 8000000,
		};
		if (codec) {
			options.mimeType = codec.mimeType;
		}

		loopMediaRecorder = new MediaRecorder(canvasStream, options);

		loopMediaRecorder.ondataavailable = (e) => {
			if (e.data.size > 0) loopRecordedChunks.push(e.data);
		};

		loopMediaRecorder.start(1000); // Request data every second for smoother handling
		loopStartTime = Date.now();

		// Update progress every 100ms
		loopProgressInterval = setInterval(() => {
			if (loopStartTime) {
				const elapsed = Date.now() - loopStartTime;
				compositor.loopProgress = Math.min(elapsed / compositor.loopDuration, 1);
			}
		}, 100);

		// Set timeout for loop completion
		loopTimeout = setTimeout(() => {
			onLoopComplete();
		}, compositor.loopDuration);
	}

	async function onLoopComplete() {
		if (!loopMediaRecorder) return;

		// Stop current recording
		loopMediaRecorder.stop();

		// Clear progress interval
		if (loopProgressInterval) {
			clearInterval(loopProgressInterval);
			loopProgressInterval = null;
		}

		// Wait for final data
		await new Promise((resolve) => setTimeout(resolve, 300));

		// Create blob from recorded chunks
		const codec = getSupportedCodec();
		const blobType = codec?.blobType ?? "video/webm";
		const blob = new Blob(loopRecordedChunks, { type: blobType });

		try {
			// Load the recorded video as the new loop background
			await loopManager.loadLoop(blob);
			loopManager.play();

			// Increment loop count
			compositor.loopCount++;
			compositor.loopProgress = 0;

			// Start next recording immediately (if still in loop mode)
			if (compositor.isLooping) {
				startLoopRecording();
			}
		} catch (err) {
			console.error("Failed to load loop video:", err);
			stopLoopMode();
		}
	}

	function startLoopMode() {
		// Switch to live mode for looping
		compositor.mode = "live";
		compositor.isLooping = true;
		compositor.loopProgress = 0;

		// Start first loop recording
		startLoopRecording();
	}

	function stopLoopMode() {
		compositor.isLooping = false;

		// Stop current loop recording
		if (loopMediaRecorder && loopMediaRecorder.state !== "inactive") {
			loopMediaRecorder.stop();
		}
		loopMediaRecorder = null;

		// Clear timers
		if (loopProgressInterval) {
			clearInterval(loopProgressInterval);
			loopProgressInterval = null;
		}
		if (loopTimeout) {
			clearTimeout(loopTimeout);
			loopTimeout = null;
		}

		compositor.loopProgress = 0;
	}

	function clearLoops() {
		loopManager.clear();
		compositor.loopCount = 0;
	}

	function cleanup() {
		if (animationFrameId) cancelAnimationFrame(animationFrameId);
		if (stream) stream.getTracks().forEach((t) => t.stop());
		stopLoopMode();
		loopManager.destroy();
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

	<!-- Properties Panel (Visible in Edit Mode, or during looping for adjustments) -->
	{#if compositor.mode === "edit" || compositor.isLooping}
		<LayerProperties />
	{/if}

	<!-- Loop Progress Bar (visible when looping) -->
	{#if compositor.isLooping}
		<div class="absolute top-0 left-0 right-0 z-50">
			<div class="h-2 bg-black/50">
				<div
					class="h-full bg-gradient-to-r from-purple-500 to-pink-500 transition-all duration-100"
					style="width: {compositor.loopProgress * 100}%">
				</div>
			</div>
			<div class="absolute top-3 left-1/2 -translate-x-1/2 bg-black/80 px-4 py-1 rounded-full backdrop-blur">
				<span class="text-white text-sm font-mono">
					Loop {compositor.loopCount + 1} • {formatTime((1 - compositor.loopProgress) * compositor.loopDuration)}
				</span>
			</div>
		</div>
	{/if}

	<!-- Mode Toggle & Controls -->
	<div class="absolute bottom-8 left-1/2 -translate-x-1/2 z-50 flex gap-4 items-center">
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

		<!-- Loop Controls -->
		<div class="flex rounded-lg bg-black/80 p-1 backdrop-blur gap-1">
			{#if !compositor.isLooping}
				<Button
					onclick={startLoopMode}
					size="sm"
					class="bg-purple-600 hover:bg-purple-700">
					Start Loop
				</Button>
			{:else}
				<Button
					onclick={stopLoopMode}
					size="sm"
					class="animate-pulse bg-purple-600 hover:bg-purple-700">
					Stop Loop
				</Button>
			{/if}
			{#if loopManager.hasLoopVideo}
				<Button
					onclick={clearLoops}
					size="sm"
					variant="destructive"
					disabled={compositor.isLooping}>
					Clear
				</Button>
			{/if}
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
