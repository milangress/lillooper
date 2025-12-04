<script lang="ts">
	import { Button } from "$lib/components/ui/button";
	import { compositor } from "$lib/compositor-state.svelte";
	import { loopManager } from "$lib/loop-manager.svelte";
	import { recordingManager } from "$lib/recording-manager.svelte";
	import {
		hexToRGB,
		initWebGL,
		type WebGLContext,
	} from "$lib/webgl/webgl-context";
	import { invoke } from "@tauri-apps/api/core";
	import { open, save } from "@tauri-apps/plugin-dialog";
	import { writeFile } from "@tauri-apps/plugin-fs";
	import { onDestroy } from "svelte";
	import LayerEditor from "./LayerEditor.svelte";
	import LayerProperties from "./LayerProperties.svelte";

	interface Props {
		deviceId: string;
	}

	let { deviceId }: Props = $props();

	// DOM references
	let displayCanvasEl = $state<HTMLCanvasElement>();
	let recordingCanvasEl = $state<HTMLCanvasElement>();
	let webcamVideoEl = $state<HTMLVideoElement>();

	// WebGL contexts - separate for display and recording
	let displayContext: WebGLContext | null = null;
	let recordingContext: WebGLContext | null = null;
	let stream: MediaStream | null = null;

	// Recording (manual export)
	let mediaRecorder: MediaRecorder | null = null;
	let recordedChunks: Blob[] = [];
	let isRecording = $state(false);
	let animationFrameId: number | null = null;

	// Loop recording - composed video
	let loopComposedRecorder: MediaRecorder | null = null;
	let loopComposedChunks: Blob[] = [];

	// Loop recording - raw webcam video
	let loopRawRecorder: MediaRecorder | null = null;
	let loopRawChunks: Blob[] = [];

	// Loop timing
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

				if (!webcamVideoEl || !displayCanvasEl || !recordingCanvasEl) {
					console.error("Video or canvas elements not ready");
					return;
				}

				webcamVideoEl.srcObject = stream;
				await webcamVideoEl.play();

				// Initialize WebGL for display canvas
				displayContext = initWebGL(displayCanvasEl);
				if (!displayContext) {
					console.error("Failed to initialize display WebGL");
					return;
				}

				// Initialize WebGL for recording canvas
				recordingContext = initWebGL(recordingCanvasEl);
				if (!recordingContext) {
					console.error("Failed to initialize recording WebGL");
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

	// Render "live" mode (full composition) to a WebGL context
	function renderLiveMode(ctx: WebGLContext, videoEl: HTMLVideoElement) {
		const { gl, uniforms } = ctx;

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
			gl.useProgram(ctx.loopProgram);

			gl.activeTexture(gl.TEXTURE1);
			gl.bindTexture(gl.TEXTURE_2D, ctx.loopTexture);
			gl.texImage2D(
				gl.TEXTURE_2D,
				0,
				gl.RGBA,
				gl.RGBA,
				gl.UNSIGNED_BYTE,
				loopVideoEl
			);
			gl.uniform1i(ctx.loopUniforms.texLoc, 1);

			gl.uniform4f(ctx.loopUniforms.uDestRectLoc, 0, 0, 1, 1);
			gl.uniform4f(ctx.loopUniforms.uSrcRectLoc, 0, 0, 1, 1);

			gl.drawArrays(gl.TRIANGLE_FAN, 0, 4);

			gl.useProgram(ctx.program);
		}

		// ===== RENDER LIVE CAMERA LAYERS =====
		gl.activeTexture(gl.TEXTURE0);
		gl.bindTexture(gl.TEXTURE_2D, ctx.texture);
		gl.texImage2D(
			gl.TEXTURE_2D,
			0,
			gl.RGBA,
			gl.RGBA,
			gl.UNSIGNED_BYTE,
			videoEl
		);
		gl.uniform1i(uniforms.texLoc, 0);

		const sortedLayers = [...compositor.layers].sort(
			(a, b) => a.zIndex - b.zIndex
		);
		for (const layer of sortedLayers) {
			if (!layer.visible) continue;

			gl.uniform4f(uniforms.uDestRectLoc, 0, 0, 1, 1);
			gl.uniform4f(
				uniforms.uSrcRectLoc,
				layer.rect.x,
				layer.rect.y,
				layer.rect.width,
				layer.rect.height
			);

			if (layer.chroma.enabled) {
				const [r, g, b] = hexToRGB(layer.chroma.color);
				gl.uniform3f(uniforms.keyColorLoc, r, g, b);
				gl.uniform1f(uniforms.similarityLoc, layer.chroma.similarity);
				gl.uniform1f(uniforms.smoothnessLoc, layer.chroma.smoothness);
				gl.uniform1f(uniforms.spillLoc, layer.chroma.spill);
				gl.uniform1i(uniforms.keyEnabledLoc, 1);
			} else {
				gl.uniform1i(uniforms.keyEnabledLoc, 0);
			}

			gl.drawArrays(gl.TRIANGLE_FAN, 0, 4);
		}
	}

	// Render "edit" mode (selected layer preview) to a WebGL context
	function renderEditMode(
		ctx: WebGLContext,
		videoEl: HTMLVideoElement,
		width: number,
		height: number
	) {
		const { gl, uniforms } = ctx;

		// Clear to transparent (so raw video shows through)
		gl.clearColor(0, 0, 0, 0);
		gl.clear(gl.COLOR_BUFFER_BIT);

		const selectedLayer = compositor.getSelectedLayer();
		if (selectedLayer && selectedLayer.visible) {
			gl.activeTexture(gl.TEXTURE0);
			gl.texImage2D(
				gl.TEXTURE_2D,
				0,
				gl.RGBA,
				gl.RGBA,
				gl.UNSIGNED_BYTE,
				videoEl
			);
			gl.uniform1i(uniforms.texLoc, 0);

			gl.enable(gl.BLEND);
			gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

			// Clear layer rect area to black for preview
			const sx = selectedLayer.rect.x * width;
			const sy =
				(1.0 - selectedLayer.rect.y - selectedLayer.rect.height) *
				height;
			const sw = selectedLayer.rect.width * width;
			const sh = selectedLayer.rect.height * height;

			gl.enable(gl.SCISSOR_TEST);
			gl.scissor(sx, sy, sw, sh);
			gl.clearColor(0, 0, 0, 1);
			gl.clear(gl.COLOR_BUFFER_BIT);
			gl.disable(gl.SCISSOR_TEST);

			gl.uniform4f(
				uniforms.uDestRectLoc,
				selectedLayer.rect.x,
				selectedLayer.rect.y,
				selectedLayer.rect.width,
				selectedLayer.rect.height
			);
			gl.uniform4f(
				uniforms.uSrcRectLoc,
				selectedLayer.rect.x,
				selectedLayer.rect.y,
				selectedLayer.rect.width,
				selectedLayer.rect.height
			);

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
				gl.uniform1f(uniforms.spillLoc, selectedLayer.chroma.spill);
				gl.uniform1i(uniforms.keyEnabledLoc, 1);
			} else {
				gl.uniform1i(uniforms.keyEnabledLoc, 0);
			}

			gl.drawArrays(gl.TRIANGLE_FAN, 0, 4);
		}
	}

	function startRenderLoop() {
		const render = () => {
			if (
				!displayContext ||
				!recordingContext ||
				!webcamVideoEl ||
				!displayCanvasEl ||
				!recordingCanvasEl
			) {
				animationFrameId = requestAnimationFrame(render);
				return;
			}

			if (webcamVideoEl.readyState === 0) {
				animationFrameId = requestAnimationFrame(render);
				return;
			}

			const width = webcamVideoEl.videoWidth;
			const height = webcamVideoEl.videoHeight;

			if (width === 0 || height === 0) {
				animationFrameId = requestAnimationFrame(render);
				return;
			}

			// Update canvas sizes if needed
			if (
				displayCanvasEl.width !== width ||
				displayCanvasEl.height !== height
			) {
				displayCanvasEl.width = width;
				displayCanvasEl.height = height;
				displayContext.gl.viewport(0, 0, width, height);

				recordingCanvasEl.width = width;
				recordingCanvasEl.height = height;
				recordingContext.gl.viewport(0, 0, width, height);

				compositor.canvasSize = { width, height };
			}

			// ===== DISPLAY CANVAS: Render based on mode =====
			if (compositor.mode === "live") {
				renderLiveMode(displayContext, webcamVideoEl);
			} else {
				renderEditMode(displayContext, webcamVideoEl, width, height);
			}

			// ===== RECORDING CANVAS: Always render live mode =====
			// This ensures loop recording always captures the full composition
			renderLiveMode(recordingContext, webcamVideoEl);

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

	let activeCodec = CODEC_PREFERENCES[0];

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
		if (!recordingCanvasEl) {
			console.error("Recording canvas not ready");
			return;
		}
		const canvasStream = recordingCanvasEl.captureStream(30);
		recordedChunks = [];

		const codec = getSupportedCodec();
		activeCodec = codec ?? CODEC_PREFERENCES[0];

		const options: MediaRecorderOptions = { videoBitsPerSecond: 8000000 };
		if (codec) options.mimeType = codec.mimeType;

		mediaRecorder = new MediaRecorder(canvasStream, options);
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

		await new Promise((resolve) => setTimeout(resolve, 500));

		const blob = new Blob(recordedChunks, { type: activeCodec.blobType });

		try {
			const filePath = await save({
				filters: [
					{ name: "Video", extensions: [activeCodec.extension] },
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

	// ===== LOOP RECORDING =====

	function startLoopRecording() {
		if (!recordingCanvasEl || !stream) {
			console.error("Recording canvas or stream not ready for loop");
			return;
		}

		const codec = getSupportedCodec();
		const options: MediaRecorderOptions = { videoBitsPerSecond: 8000000 };
		if (codec) options.mimeType = codec.mimeType;

		// Start composed video recording (from canvas)
		const canvasStream = recordingCanvasEl.captureStream(30);
		loopComposedChunks = [];
		loopComposedRecorder = new MediaRecorder(canvasStream, options);
		loopComposedRecorder.ondataavailable = (e) => {
			if (e.data.size > 0) loopComposedChunks.push(e.data);
		};
		loopComposedRecorder.start(1000);

		// Start raw webcam recording (from original stream)
		loopRawChunks = [];
		loopRawRecorder = new MediaRecorder(stream, options);
		loopRawRecorder.ondataavailable = (e) => {
			if (e.data.size > 0) loopRawChunks.push(e.data);
		};
		loopRawRecorder.start(1000);

		loopStartTime = Date.now();

		loopProgressInterval = setInterval(() => {
			if (loopStartTime) {
				const elapsed = Date.now() - loopStartTime;
				compositor.loopProgress = Math.min(
					elapsed / compositor.loopDuration,
					1
				);
			}
		}, 100);

		loopTimeout = setTimeout(() => {
			onLoopComplete();
		}, compositor.loopDuration);
	}

	async function onLoopComplete() {
		if (!loopComposedRecorder || !loopRawRecorder) return;

		// Stop both recorders
		loopComposedRecorder.stop();
		loopRawRecorder.stop();

		if (loopProgressInterval) {
			clearInterval(loopProgressInterval);
			loopProgressInterval = null;
		}

		// Wait for final data from both recorders
		await new Promise((resolve) => setTimeout(resolve, 300));

		const codec = getSupportedCodec();
		const blobType = codec?.blobType ?? "video/webm";
		const extension = codec?.extension ?? "webm";

		const composedBlob = new Blob(loopComposedChunks, { type: blobType });
		const rawBlob = new Blob(loopRawChunks, { type: blobType });

		const loopNumber = compositor.loopCount + 1;

		try {
			// Auto-save both videos to disk
			await recordingManager.saveLoop(
				composedBlob,
				rawBlob,
				loopNumber,
				extension
			);

			// Load the composed video as the new loop background
			await loopManager.loadLoop(composedBlob);
			loopManager.play();

			compositor.loopCount++;
			compositor.loopProgress = 0;

			// Start next recording if still in loop mode
			if (compositor.isLooping) {
				startLoopRecording();
			}
		} catch (err) {
			console.error("Failed to complete loop:", err);
			stopLoopMode();
		}
	}

	async function startLoopMode() {
		try {
			// Start a new recording session
			await recordingManager.startSession();

			compositor.isLooping = true;
			compositor.loopProgress = 0;
			startLoopRecording();
		} catch (err) {
			console.error("Failed to start loop mode:", err);
		}
	}

	function stopLoopMode() {
		compositor.isLooping = false;

		// Stop composed recorder
		if (loopComposedRecorder && loopComposedRecorder.state !== "inactive") {
			loopComposedRecorder.stop();
		}
		loopComposedRecorder = null;

		// Stop raw recorder
		if (loopRawRecorder && loopRawRecorder.state !== "inactive") {
			loopRawRecorder.stop();
		}
		loopRawRecorder = null;

		// Clear timers
		if (loopProgressInterval) {
			clearInterval(loopProgressInterval);
			loopProgressInterval = null;
		}
		if (loopTimeout) {
			clearTimeout(loopTimeout);
			loopTimeout = null;
		}

		// End the recording session
		recordingManager.endSession();

		compositor.loopProgress = 0;
	}

	function clearLoops() {
		loopManager.clear();
		compositor.loopCount = 0;
	}

	// ===== MERGE & EXPORT =====

	let isMerging = $state(false);

	async function mergeLoops() {
		// Check if ffmpeg is available first
		const hasFfmpeg = await invoke<boolean>("check_ffmpeg");
		if (!hasFfmpeg) {
			alert("❌ ffmpeg not found.\n\nInstall it with: brew install ffmpeg");
			return;
		}

		// Step 1: Pick a folder containing loop files
		const sessionDir = await open({
			directory: true,
			title: "Select folder with loop files",
			defaultPath: "~/Movies/lillooper",
		});

		if (!sessionDir) return;

		// Step 2: Pick output location
		const outputPath = await save({
			filters: [{ name: "Video", extensions: ["mp4", "webm"] }],
			defaultPath: `merged_${Date.now()}.mp4`,
		});

		if (!outputPath) return;

		// Step 3: Merge
		isMerging = true;

		try {
			const result = await invoke<string>("merge_loops", {
				sessionDir,
				outputPath,
			});
			alert(`✅ ${result}`);
		} catch (err) {
			console.error("Merge failed:", err);
			alert(`❌ Merge failed:\n\n${err}`);
		} finally {
			isMerging = false;
		}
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

	<!-- Display Canvas (Shows based on mode) -->
	<canvas
		bind:this={displayCanvasEl}
		class="absolute inset-0 h-full w-full object-contain pointer-events-none"
	></canvas>

	<!-- Recording Canvas (Hidden, always renders live mode for recording) -->
	<canvas
		bind:this={recordingCanvasEl}
		class="absolute inset-0 h-full w-full object-contain pointer-events-none opacity-0"
	></canvas>

	<!-- Editor Overlay (Visible only in Edit Mode) -->
	{#if compositor.mode === "edit"}
		<LayerEditor videoElement={webcamVideoEl} />
	{/if}

	<!-- Properties Panel (Visible only in Edit Mode) -->
	{#if compositor.mode === "edit"}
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
			<div
				class="absolute top-3 left-1/2 -translate-x-1/2 bg-black/80 px-4 py-1 rounded-full backdrop-blur flex items-center gap-3">
				<span class="text-white text-sm font-mono">
					Loop {compositor.loopCount + 1} • {formatTime(
						(1 - compositor.loopProgress) * compositor.loopDuration
					)}
				</span>
				{#if recordingManager.isSaving}
					<span class="text-green-400 text-xs animate-pulse"
						>💾 Saving...</span>
				{/if}
			</div>
		</div>
	{/if}

	<!-- Session Info (visible when session is active) -->
	{#if recordingManager.sessionPath}
		<div class="absolute top-14 left-4 z-40">
			<div class="bg-black/70 px-3 py-2 rounded-lg backdrop-blur text-xs">
				<div class="text-gray-400">Auto-saving to:</div>
				<div class="text-green-400 font-mono truncate max-w-xs">
					{recordingManager.sessionPath}
				</div>
				{#if recordingManager.lastSavedLoop > 0}
					<div class="text-gray-500 mt-1">
						✓ {recordingManager.lastSavedLoop} loop{recordingManager.lastSavedLoop >
						1
							? "s"
							: ""} saved
					</div>
				{/if}
			</div>
		</div>
	{/if}

	<!-- Mode Toggle & Controls -->
	<div
		class="absolute bottom-8 left-1/2 -translate-x-1/2 z-50 flex gap-4 items-center">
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

		<!-- Merge Loops (always available) -->
		<Button
			onclick={mergeLoops}
			size="sm"
			class="bg-green-600 hover:bg-green-700"
			disabled={isMerging}>
			{isMerging ? "Merging..." : "📦 Merge Loops"}
		</Button>
	</div>
</div>
