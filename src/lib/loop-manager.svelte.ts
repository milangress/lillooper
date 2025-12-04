/**
 * Loop Manager - Handles background loop video lifecycle
 *
 * Manages the video element that plays the previous loop recording
 * as a background for the current loop.
 */

export class LoopManager {
	// The video element playing the current loop background
	private videoEl: HTMLVideoElement | null = null;
	private currentObjectUrl: string | null = null;

	// Reactive state for whether we have an active loop video
	hasLoopVideo = $state(false);

	constructor() {
		// Create a persistent video element for loop playback
		this.videoEl = document.createElement("video");
		this.videoEl.muted = true;
		this.videoEl.loop = true;
		this.videoEl.playsInline = true;
	}

	/**
	 * Load a recorded blob as the new loop background
	 * Returns a promise that resolves when the video is ready to play
	 */
	async loadLoop(blob: Blob): Promise<void> {
		if (!this.videoEl) return;

		// Revoke old URL to free memory
		if (this.currentObjectUrl) {
			URL.revokeObjectURL(this.currentObjectUrl);
		}

		// Create new object URL from the recorded blob
		this.currentObjectUrl = URL.createObjectURL(blob);
		this.videoEl.src = this.currentObjectUrl;

		// Wait for video to be ready
		await new Promise<void>((resolve, reject) => {
			if (!this.videoEl) return reject(new Error("No video element"));

			const onCanPlay = () => {
				this.videoEl?.removeEventListener("canplaythrough", onCanPlay);
				this.videoEl?.removeEventListener("error", onError);
				resolve();
			};

			const onError = () => {
				this.videoEl?.removeEventListener("canplaythrough", onCanPlay);
				this.videoEl?.removeEventListener("error", onError);
				reject(new Error("Failed to load loop video"));
			};

			this.videoEl.addEventListener("canplaythrough", onCanPlay);
			this.videoEl.addEventListener("error", onError);
			this.videoEl.load();
		});

		this.hasLoopVideo = true;
	}

	/**
	 * Start playing the loop video from the beginning
	 */
	play(): void {
		if (!this.videoEl || !this.hasLoopVideo) return;
		this.videoEl.currentTime = 0;
		this.videoEl.play().catch(console.error);
	}

	/**
	 * Pause the loop video
	 */
	pause(): void {
		if (!this.videoEl) return;
		this.videoEl.pause();
	}

	/**
	 * Get the video element for use as a WebGL texture source
	 */
	getVideoElement(): HTMLVideoElement | null {
		return this.hasLoopVideo ? this.videoEl : null;
	}

	/**
	 * Check if the video is ready for texture upload
	 */
	isReady(): boolean {
		return (
			this.hasLoopVideo &&
			this.videoEl !== null &&
			this.videoEl.readyState >= 2
		);
	}

	/**
	 * Clear the loop video and free resources
	 */
	clear(): void {
		if (this.videoEl) {
			this.videoEl.pause();
			this.videoEl.src = "";
		}

		if (this.currentObjectUrl) {
			URL.revokeObjectURL(this.currentObjectUrl);
			this.currentObjectUrl = null;
		}

		this.hasLoopVideo = false;
	}

	/**
	 * Cleanup when destroying the manager
	 */
	destroy(): void {
		this.clear();
		this.videoEl = null;
	}
}

// Singleton instance
export const loopManager = new LoopManager();
