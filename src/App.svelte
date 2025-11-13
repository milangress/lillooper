<script lang="ts">
	import CameraSelector from '$lib/components/CameraSelector.svelte';
	import VideoLooper from '$lib/components/VideoLooper.svelte';

	let selectedDeviceId = $state<string | null>(null);

	function handleCameraSelected(deviceId: string) {
		selectedDeviceId = deviceId;
	}
</script>

{#if selectedDeviceId === null}
	<CameraSelector onCameraSelected={handleCameraSelected} />
{:else}
	<VideoLooper deviceId={selectedDeviceId} />
{/if}
