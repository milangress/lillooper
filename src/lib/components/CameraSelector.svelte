<script lang="ts">
	import { Button } from "$lib/components/ui/button";
	import {
		Card,
		CardContent,
		CardDescription,
		CardHeader,
		CardTitle,
	} from "$lib/components/ui/card";

	interface Props {
		onCameraSelected: (deviceId: string) => void;
	}

	let { onCameraSelected }: Props = $props();

	let devices = $state<MediaDeviceInfo[]>([]);
	let selectedDeviceId = $state<string>("");
	let loading = $state(true);
	let error = $state<string | null>(null);

	// Enumerate camera devices
	$effect(() => {
		async function getCameras() {
			try {
				// Request permission first
				const stream = await navigator.mediaDevices.getUserMedia({
					video: true,
				});
				stream.getTracks().forEach((track) => track.stop());

				// Now enumerate devices
				const allDevices =
					await navigator.mediaDevices.enumerateDevices();
				const videoDevices = allDevices.filter(
					(device) => device.kind === "videoinput"
				);

				if (videoDevices.length === 0) {
					error = "No cameras found";
				} else {
					devices = videoDevices;
					selectedDeviceId = videoDevices[0].deviceId;
				}
			} catch (err) {
				console.error("Error accessing cameras:", err);
				error = "Failed to access cameras. Please grant permission.";
			} finally {
				loading = false;
			}
		}

		getCameras();
	});

	function handleStart() {
		if (selectedDeviceId) {
			onCameraSelected(selectedDeviceId);
		}
	}
</script>

<div class="flex min-h-screen items-center justify-center bg-black p-8">
	<Card class="w-full max-w-md">
		<CardHeader>
			<CardTitle>lil_looper</CardTitle>
			<CardDescription>Select a camera to begin</CardDescription>
		</CardHeader>
		<CardContent class="space-y-4">
			{#if loading}
				<p class="text-sm text-muted-foreground">Loading cameras...</p>
			{:else if error}
				<p class="text-sm text-destructive">{error}</p>
			{:else}
				<div class="space-y-2">
					<label for="camera-select" class="text-sm font-medium"
						>Camera</label>
					<select
						id="camera-select"
						bind:value={selectedDeviceId}
						class="w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2">
						{#each devices as device}
							<option value={device.deviceId}>
								{device.label ||
									`Camera ${devices.indexOf(device) + 1}`}
							</option>
						{/each}
					</select>
				</div>

				<Button onclick={handleStart} class="w-full">
					Start Session
				</Button>
			{/if}
		</CardContent>
	</Card>
</div>
