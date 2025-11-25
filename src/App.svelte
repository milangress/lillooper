<script lang="ts">
	import CameraSelector from '$lib/components/CameraSelector.svelte';
	import VideoCompositor from '$lib/components/VideoCompositor.svelte';

	let selectedDeviceId = $state<string | null>(null);

	function handleCameraSelected(deviceId: string) {
		selectedDeviceId = deviceId;
	}
</script>

{#if selectedDeviceId === null}
	<CameraSelector onCameraSelected={handleCameraSelected} />
{:else}
	<VideoCompositor deviceId={selectedDeviceId} />
{/if}
