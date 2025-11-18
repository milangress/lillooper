<script lang="ts">
	import { Button } from "$lib/components/ui/button";
	import {
		hexToRGB,
		initWebGL,
		type WebGLContext,
	} from "$lib/webgl/webgl-context";
	import { save } from "@tauri-apps/plugin-dialog";
	import { writeFile } from "@tauri-apps/plugin-fs";
	import { onDestroy } from "svelte";

	interface Props {
		deviceId: string;
	}

	let { deviceId }: Props = $props();

	// DOM references
	let canvasEl: HTMLCanvasElement;
	let webcamVideoEl: HTMLVideoElement;
	let backgroundVideoEl: HTMLVideoElement;

	// WebGL context
	let webglContext: WebGLContext | null = null;

	// Camera stream
	let stream: MediaStream | null = null;

	// Chroma key parameters
	let keyColor = $state("#00ff00");
	let similarity = $state(0.4);
	let smoothness = $state(0.1);
	let spill = $state(0.1);

	// Loop system
	let currentLoop = $state(1);
	let loopStartTime = $state(0);
	let timeRemaining = $state(60);
	let loopRecordings = $state<Blob[]>([]);

	// Recording
	let loopRecorder: MediaRecorder | null = null;
	let finalRecorder: MediaRecorder | null = null;
	let loopChunks: Blob[] = [];
	let finalChunks: Blob[] = [];
	let isRecording = $state(false);

	// Animation frame
	let animationFrameId: number | null = null;

	// Click-to-pick color
	let pickingColor = $state(false);

	const LOOP_DURATION = 60000; // 60 seconds in milliseconds

	// Initialize camera and WebGL
	$effect(() => {
		async function init() {
			try {
				console.log("Initializing camera...");
				// Get camera stream
				stream = await navigator.mediaDevices.getUserMedia({
					video: {
						deviceId: { exact: deviceId },
						width: { ideal: 1920 },
						height: { ideal: 1080 },
					},
				});

				console.log("Camera stream obtained:", stream);
				webcamVideoEl.srcObject = stream;

				// Wait for video metadata to load
				await new Promise((resolve) => {
					webcamVideoEl.onloadedmetadata = () => {
						console.log(
							"Video metadata loaded:",
							webcamVideoEl.videoWidth,
							"x",
							webcamVideoEl.videoHeight
						);
						resolve(null);
					};
				});

				await webcamVideoEl.play();
				console.log("Video playing");

				// Wait a frame to ensure video is ready
				await new Promise((resolve) =>
					requestAnimationFrame(() => resolve(null))
				);

				// Start render loop (no WebGL initialization here, it happens in render loop)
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

	// Timer update
	$effect(() => {
		if (!isRecording) return;

		const interval = setInterval(() => {
			const elapsed = Date.now() - loopStartTime;
			const remaining = Math.max(
				0,
				Math.ceil((LOOP_DURATION - elapsed) / 1000)
			);
			timeRemaining = remaining;

			// Auto-advance to next loop
			if (elapsed >= LOOP_DURATION) {
				advanceToNextLoop();
			}
		}, 100);

		return () => clearInterval(interval);
	});

	function startRenderLoop() {
		console.log("Starting render loop");

		const render = () => {
			// Check if webcam video is ready
			if (!webcamVideoEl || webcamVideoEl.readyState < 2) {
				animationFrameId = requestAnimationFrame(render);
				return;
			}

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
				console.log("Canvas sized to:", width, "x", height);
			}

			// Use 2D context for compositing background and WebGL output
			const ctx = canvasEl.getContext("2d", {
				willReadFrequently: false,
			});
			if (!ctx) {
				animationFrameId = requestAnimationFrame(render);
				return;
			}

			// Step 1: Draw background (black or previous loop video)
			ctx.fillStyle = "black";
			ctx.fillRect(0, 0, width, height);

			if (
				currentLoop > 1 &&
				backgroundVideoEl &&
				backgroundVideoEl.readyState >= 2
			) {
				ctx.drawImage(backgroundVideoEl, 0, 0, width, height);
			}

			// Step 2: Create offscreen canvas for WebGL chroma key if needed
			if (!offscreenCanvas) {
				offscreenCanvas = document.createElement("canvas");
				offscreenCanvas.width = width;
				offscreenCanvas.height = height;
				offscreenGl = initWebGL(offscreenCanvas);
				if (!offscreenGl) {
					console.error(
						"Failed to initialize WebGL for offscreen canvas"
					);
					animationFrameId = requestAnimationFrame(render);
					return;
				}
				console.log("Offscreen WebGL initialized");
			}

			if (
				offscreenCanvas.width !== width ||
				offscreenCanvas.height !== height
			) {
				offscreenCanvas.width = width;
				offscreenCanvas.height = height;
				if (offscreenGl) {
					offscreenGl.gl.viewport(0, 0, width, height);
				}
			}

			if (!offscreenGl) {
				animationFrameId = requestAnimationFrame(render);
				return;
			}

			// Render chroma-keyed webcam to offscreen canvas
			const ogl = offscreenGl.gl;
			const ouniforms = offscreenGl.uniforms;

			ogl.enable(ogl.BLEND);
			ogl.blendFunc(ogl.SRC_ALPHA, ogl.ONE_MINUS_SRC_ALPHA);
			ogl.clearColor(0, 0, 0, 0);
			ogl.clear(ogl.COLOR_BUFFER_BIT);

			try {
				ogl.texImage2D(
					ogl.TEXTURE_2D,
					0,
					ogl.RGBA,
					ogl.RGBA,
					ogl.UNSIGNED_BYTE,
					webcamVideoEl
				);
			} catch (err) {
				console.error("Error uploading texture:", err);
			}

			ogl.uniform1i(ouniforms.texLoc, 0);
			ogl.uniform1f(ouniforms.texWidthLoc, width);
			ogl.uniform1f(ouniforms.texHeightLoc, height);

			const [r, g, b] = hexToRGB(keyColor);
			ogl.uniform3f(ouniforms.keyColorLoc, r, g, b);
			ogl.uniform1f(ouniforms.similarityLoc, similarity);
			ogl.uniform1f(ouniforms.smoothnessLoc, smoothness);
			ogl.uniform1f(ouniforms.spillLoc, spill);

			ogl.drawArrays(ogl.TRIANGLE_FAN, 0, 4);

			// Step 3: Composite chroma-keyed result on top
			ctx.drawImage(offscreenCanvas, 0, 0);

			animationFrameId = requestAnimationFrame(render);
		};

		render();
	}

	let offscreenCanvas: HTMLCanvasElement | null = null;
	let offscreenGl: WebGLContext | null = null;

	function handleCanvasClick(event: MouseEvent) {
		if (!pickingColor || !canvasEl || !webcamVideoEl) return;

		const rect = canvasEl.getBoundingClientRect();
		const x = event.clientX - rect.left;
		const y = event.clientY - rect.top;

		// Create temporary canvas to sample from webcam
		const tempCanvas = document.createElement("canvas");
		tempCanvas.width = webcamVideoEl.videoWidth;
		tempCanvas.height = webcamVideoEl.videoHeight;
		const tempCtx = tempCanvas.getContext("2d", {
			willReadFrequently: true,
		});
		if (!tempCtx) return;

		// Draw current webcam frame
		tempCtx.drawImage(webcamVideoEl, 0, 0);

		// Calculate pixel position
		const scaleX = tempCanvas.width / rect.width;
		const scaleY = tempCanvas.height / rect.height;
		const pixelX = Math.floor(x * scaleX);
		const pixelY = Math.floor(y * scaleY);

		// Sample pixel color
		const pixel = tempCtx.getImageData(pixelX, pixelY, 1, 1).data;
		const hex = `#${((1 << 24) + (pixel[0] << 16) + (pixel[1] << 8) + pixel[2]).toString(16).slice(1)}`;

		keyColor = hex;
		pickingColor = false;
	}

	function startRecording() {
		if (!canvasEl) return;

		const canvasStream = canvasEl.captureStream(30);

		// Start loop recorder
		loopChunks = [];
		loopRecorder = new MediaRecorder(canvasStream, {
			mimeType: "video/webm;codecs=vp9",
			videoBitsPerSecond: 5000000,
		});

		loopRecorder.ondataavailable = (event) => {
			if (event.data.size > 0) {
				loopChunks.push(event.data);
			}
		};

		loopRecorder.onstop = () => {
			const loopBlob = new Blob(loopChunks, { type: "video/webm" });
			loopRecordings.push(loopBlob);
			loopChunks = [];
		};

		loopRecorder.start();

		// Start continuous final recorder (only on first loop)
		if (currentLoop === 1) {
			finalChunks = [];
			finalRecorder = new MediaRecorder(canvasStream, {
				mimeType: "video/webm;codecs=vp9",
				videoBitsPerSecond: 5000000,
			});

			finalRecorder.ondataavailable = (event) => {
				if (event.data.size > 0) {
					finalChunks.push(event.data);
				}
			};

			finalRecorder.start();
		}

		isRecording = true;
		loopStartTime = Date.now();
	}

	async function advanceToNextLoop() {
		if (!loopRecorder) return;

		// Stop current loop recording
		loopRecorder.stop();

		// Wait a bit for the blob to be ready
		await new Promise((resolve) => setTimeout(resolve, 100));

		// Set up background video with the previous loop
		if (loopRecordings.length > 0) {
			const previousLoop = loopRecordings[loopRecordings.length - 1];
			const url = URL.createObjectURL(previousLoop);
			backgroundVideoEl.src = url;
			backgroundVideoEl.loop = false;
			await backgroundVideoEl.play();
		}

		// Start next loop
		currentLoop++;
		loopStartTime = Date.now();

		// Restart loop recorder
		const canvasStream = canvasEl.captureStream(30);
		loopChunks = [];
		loopRecorder = new MediaRecorder(canvasStream, {
			mimeType: "video/webm;codecs=vp9",
			videoBitsPerSecond: 5000000,
		});

		loopRecorder.ondataavailable = (event) => {
			if (event.data.size > 0) {
				loopChunks.push(event.data);
			}
		};

		loopRecorder.onstop = () => {
			const loopBlob = new Blob(loopChunks, { type: "video/webm" });
			loopRecordings.push(loopBlob);
			loopChunks = [];
		};

		loopRecorder.start();
	}

	async function stopRecording() {
		isRecording = false;

		// Stop recorders
		if (loopRecorder && loopRecorder.state !== "inactive") {
			loopRecorder.stop();
		}
		if (finalRecorder && finalRecorder.state !== "inactive") {
			finalRecorder.stop();
		}

		// Wait for final blob
		await new Promise((resolve) => setTimeout(resolve, 500));

		// Save final recording
		const finalBlob = new Blob(finalChunks, { type: "video/webm" });
		await saveVideoFile(finalBlob);
	}

	async function saveVideoFile(blob: Blob) {
		try {
			const filePath = await save({
				filters: [
					{
						name: "Video",
						extensions: ["webm"],
					},
				],
				defaultPath: `lil_looper_${Date.now()}.webm`,
			});

			if (filePath) {
				const arrayBuffer = await blob.arrayBuffer();
				const uint8Array = new Uint8Array(arrayBuffer);
				await writeFile(filePath, uint8Array);
				console.log("Video saved successfully:", filePath);
			}
		} catch (err) {
			console.error("Error saving video:", err);
		}
	}

	function cleanup() {
		if (animationFrameId !== null) {
			cancelAnimationFrame(animationFrameId);
		}
		if (stream) {
			stream.getTracks().forEach((track) => track.stop());
		}
		if (loopRecorder) {
			loopRecorder.stop();
		}
		if (finalRecorder) {
			finalRecorder.stop();
		}
	}

	onDestroy(() => {
		cleanup();
	});
</script>

<div class="relative h-screen w-screen overflow-hidden bg-black">
	<!-- Hidden webcam video element -->
	<video bind:this={webcamVideoEl} class="hidden" muted playsinline autoplay
	></video>

	<!-- Hidden background video element -->
	<video
		bind:this={backgroundVideoEl}
		class="hidden"
		muted
		playsinline
		autoplay></video>

	<!-- Debug: Show raw webcam (remove this later) -->
	{#if stream}
		<video
			class="absolute top-4 right-4 w-64 h-48 border-2 border-red-500 z-50"
			srcObject={stream}
			muted
			playsinline
			autoplay></video>
	{/if}

	<!-- Main canvas -->
	<canvas
		bind:this={canvasEl}
		onclick={handleCanvasClick}
		class="absolute inset-0 h-full w-full object-contain"
		class:cursor-crosshair={pickingColor}></canvas>

	<!-- UI Controls -->
	<div class="absolute bottom-8 left-1/2 -translate-x-1/2 space-y-4">
		<!-- Timer and Loop Info -->
		{#if isRecording}
			<div
				class="rounded-lg bg-black/70 px-6 py-3 text-center backdrop-blur-sm">
				<div class="text-xl font-bold text-white">
					Loop {currentLoop}
				</div>
				<div class="text-3xl font-mono text-white">
					{timeRemaining}s
				</div>
			</div>
		{/if}

		<!-- Control Panel -->
		<div
			class="rounded-lg bg-black/70 p-6 backdrop-blur-sm space-y-4 min-w-96">
			<!-- Recording Controls -->
			<div class="flex gap-2">
				{#if !isRecording}
					<Button onclick={startRecording} class="flex-1">
						Start Recording
					</Button>
				{:else}
					<Button
						onclick={stopRecording}
						variant="destructive"
						class="flex-1">
						Stop & Save
					</Button>
				{/if}
			</div>

			<!-- Color Picker -->
			<div class="space-y-2">
				<label
					for="chroma-color-picker"
					class="text-sm font-medium text-white"
					>Chroma Key Color</label>
				<div class="flex gap-2">
					<input
						id="chroma-color-picker"
						type="color"
						bind:value={keyColor}
						class="h-10 w-16 cursor-pointer rounded border-0" />
					<Button
						onclick={() => (pickingColor = !pickingColor)}
						variant={pickingColor ? "default" : "outline"}
						class="flex-1">
						{pickingColor
							? "Click on video to pick"
							: "Pick from video"}
					</Button>
				</div>
			</div>

			<!-- Parameter Sliders -->
			<div class="space-y-3">
				<div class="space-y-1">
					<label for="similarity-slider" class="text-sm text-white"
						>Similarity: {similarity.toFixed(2)}</label>
					<input
						id="similarity-slider"
						type="range"
						bind:value={similarity}
						min="0"
						max="1"
						step="0.01"
						class="w-full" />
				</div>

				<div class="space-y-1">
					<label for="smoothness-slider" class="text-sm text-white"
						>Smoothness: {smoothness.toFixed(2)}</label>
					<input
						id="smoothness-slider"
						type="range"
						bind:value={smoothness}
						min="0"
						max="1"
						step="0.01"
						class="w-full" />
				</div>

				<div class="space-y-1">
					<label for="spill-slider" class="text-sm text-white"
						>Spill: {spill.toFixed(2)}</label>
					<input
						id="spill-slider"
						type="range"
						bind:value={spill}
						min="0"
						max="1"
						step="0.01"
						class="w-full" />
				</div>
			</div>
		</div>
	</div>
</div>

<style>
	input[type="range"] {
		-webkit-appearance: none;
		appearance: none;
		height: 6px;
		border-radius: 3px;
		background: rgba(255, 255, 255, 0.3);
		outline: none;
	}

	input[type="range"]::-webkit-slider-thumb {
		-webkit-appearance: none;
		appearance: none;
		width: 18px;
		height: 18px;
		border-radius: 50%;
		background: white;
		cursor: pointer;
	}

	input[type="range"]::-moz-range-thumb {
		width: 18px;
		height: 18px;
		border-radius: 50%;
		background: white;
		cursor: pointer;
		border: none;
	}
</style>
