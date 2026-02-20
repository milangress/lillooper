/**
 * Recording Manager - Handles auto-saving of loop recordings
 *
 * Saves both raw webcam and composed videos to the app's video directory
 * after each loop completes, ensuring no data is lost on crash.
 */

import { join, videoDir } from "@tauri-apps/api/path";
import { exists, mkdir, writeFile } from "@tauri-apps/plugin-fs";

export interface RecordingSession {
	id: string;
	startTime: Date;
	directory: string;
	loopCount: number;
}

class RecordingManager {
	private currentSession: RecordingSession | null = null;
	private sessionDir: string | null = null;

	// Reactive state
	isSaving = $state(false);
	lastSavedLoop = $state(0);
	sessionPath = $state<string | null>(null);

	/**
	 * Start a new recording session
	 * Creates a timestamped folder in the Videos directory
	 */
	async startSession(): Promise<void> {
		const timestamp = new Date()
			.toISOString()
			.replace(/[:.]/g, "-")
			.slice(0, 19);
		const sessionId = `lillooper_${timestamp}`;

		try {
			// Use Videos directory for easy access
			const videosPath = await videoDir();
			const lillooperDir = await join(videosPath, "lillooper");
			this.sessionDir = await join(lillooperDir, sessionId);

			// Create directories if they don't exist
			const lillooperExists = await exists(lillooperDir);
			if (!lillooperExists) {
				await mkdir(lillooperDir, { recursive: true });
			}

			await mkdir(this.sessionDir, { recursive: true });

			this.currentSession = {
				id: sessionId,
				startTime: new Date(),
				directory: this.sessionDir,
				loopCount: 0,
			};

			this.sessionPath = this.sessionDir;
			console.log(`Recording session started: ${this.sessionDir}`);
		} catch (err) {
			console.error("Failed to create session directory:", err);
			throw err;
		}
	}

	/**
	 * Save a completed loop's videos
	 * @param composedBlob - The composed video blob
	 * @param rawBlob - The raw webcam video blob
	 * @param loopNumber - The loop number (1-indexed)
	 * @param extension - File extension (mp4 or webm)
	 */
	async saveLoop(
		composedBlob: Blob,
		rawBlob: Blob,
		loopNumber: number,
		extension: string
	): Promise<void> {
		if (!this.sessionDir) {
			throw new Error("No active session");
		}

		this.isSaving = true;

		try {
			const paddedNum = String(loopNumber).padStart(3, "0");

			// Save composed video
			const composedPath = await join(
				this.sessionDir,
				`loop_${paddedNum}_composed.${extension}`
			);
			const composedBuffer = await composedBlob.arrayBuffer();
			await writeFile(composedPath, new Uint8Array(composedBuffer));

			// Save raw webcam video
			const rawPath = await join(
				this.sessionDir,
				`loop_${paddedNum}_raw.${extension}`
			);
			const rawBuffer = await rawBlob.arrayBuffer();
			await writeFile(rawPath, new Uint8Array(rawBuffer));

			if (this.currentSession) {
				this.currentSession.loopCount++;
			}

			this.lastSavedLoop = loopNumber;
			console.log(`Saved loop ${loopNumber} to ${this.sessionDir}`);
		} catch (err) {
			console.error(`Failed to save loop ${loopNumber}:`, err);
			throw err;
		} finally {
			this.isSaving = false;
		}
	}

	/**
	 * End the current recording session
	 */
	endSession(): void {
		if (this.currentSession) {
			console.log(
				`Session ended: ${this.currentSession.loopCount} loops saved to ${this.sessionDir}`
			);
		}
		this.currentSession = null;
		this.sessionDir = null;
		this.sessionPath = null;
		this.lastSavedLoop = 0;
	}

	/**
	 * Get the current session directory
	 */
	getSessionDirectory(): string | null {
		return this.sessionDir;
	}

	/**
	 * Check if a session is active
	 */
	hasActiveSession(): boolean {
		return this.currentSession !== null;
	}
}

// Singleton instance
export const recordingManager = new RecordingManager();
