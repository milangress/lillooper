<script lang="ts">
	import { Button } from "$lib/components/ui/button";
	import {
		Card,
		CardContent,
		CardHeader,
		CardTitle,
	} from "$lib/components/ui/card";
	import { compositor } from "$lib/compositor-state.svelte";

	let selectedLayer = $derived(compositor.getSelectedLayer());
</script>

<div class="fixed right-4 top-4 z-20 w-80">
	{#if selectedLayer}
		<Card class="border-zinc-800 bg-black/90 text-white backdrop-blur">
			<CardHeader class="pb-2">
				<div class="flex items-center justify-between">
					<CardTitle class="text-lg">{selectedLayer.name}</CardTitle>
					<Button
						variant="destructive"
						size="sm"
						class="h-6 px-2 text-xs"
						onclick={() =>
							compositor.removeLayer(selectedLayer!.id)}>
						Delete
					</Button>
				</div>
			</CardHeader>
			<CardContent class="space-y-4 text-sm">
				<!-- Z-Index Controls -->
				<div
					class="flex items-center justify-between gap-2 rounded border border-zinc-800 p-2">
					<span class="text-muted-foreground">Order</span>
					<div class="flex gap-1">
						<Button
							variant="outline"
							size="sm"
							class="h-6 w-6 p-0"
							onclick={() =>
								compositor.moveLayerDown(selectedLayer!.id)}>
							↓
						</Button>
						<span class="min-w-[20px] text-center"
							>{selectedLayer.zIndex}</span>
						<Button
							variant="outline"
							size="sm"
							class="h-6 w-6 p-0"
							onclick={() =>
								compositor.moveLayerUp(selectedLayer!.id)}>
							↑
						</Button>
					</div>
				</div>

				<!-- Chroma Key Settings -->
				<div class="space-y-3 rounded border border-zinc-800 p-3">
					<div class="flex items-center justify-between">
						<span class="font-medium">Chroma Key</span>
						<input
							type="checkbox"
							checked={selectedLayer.chroma.enabled}
							onchange={(e) =>
								compositor.updateLayerChroma(
									selectedLayer!.id,
									{ enabled: e.currentTarget.checked }
								)} />
					</div>

					{#if selectedLayer.chroma.enabled}
						<div class="space-y-2">
							<div class="flex items-center justify-between">
								<label for="color" class="text-muted-foreground"
									>Color</label>
								<input
									id="color"
									type="color"
									value={selectedLayer.chroma.color}
									oninput={(e) =>
										compositor.updateLayerChroma(
											selectedLayer!.id,
											{ color: e.currentTarget.value }
										)}
									class="h-6 w-12 rounded cursor-pointer bg-transparent" />
							</div>

							<div class="space-y-1">
								<div
									class="flex justify-between text-xs text-muted-foreground">
									<label for="sim">Similarity</label>
									<span
										>{selectedLayer.chroma.similarity.toFixed(
											2
										)}</span>
								</div>
								<input
									id="sim"
									type="range"
									min="0"
									max="1"
									step="0.01"
									value={selectedLayer.chroma.similarity}
									oninput={(e) =>
										compositor.updateLayerChroma(
											selectedLayer!.id,
											{
												similarity: parseFloat(
													e.currentTarget.value
												),
											}
										)}
									class="w-full" />
							</div>

							<div class="space-y-1">
								<div
									class="flex justify-between text-xs text-muted-foreground">
									<label for="smooth">Smoothness</label>
									<span
										>{selectedLayer.chroma.smoothness.toFixed(
											2
										)}</span>
								</div>
								<input
									id="smooth"
									type="range"
									min="0"
									max="1"
									step="0.01"
									value={selectedLayer.chroma.smoothness}
									oninput={(e) =>
										compositor.updateLayerChroma(
											selectedLayer!.id,
											{
												smoothness: parseFloat(
													e.currentTarget.value
												),
											}
										)}
									class="w-full" />
							</div>

							<div class="space-y-1">
								<div
									class="flex justify-between text-xs text-muted-foreground">
									<label for="spill">Spill</label>
									<span
										>{selectedLayer.chroma.spill.toFixed(
											2
										)}</span>
								</div>
								<input
									id="spill"
									type="range"
									min="0"
									max="1"
									step="0.01"
									value={selectedLayer.chroma.spill}
									oninput={(e) =>
										compositor.updateLayerChroma(
											selectedLayer!.id,
											{
												spill: parseFloat(
													e.currentTarget.value
												),
											}
										)}
									class="w-full" />
							</div>
						</div>
					{/if}
				</div>
			</CardContent>
		</Card>
	{:else}
		<Card class="border-zinc-800 bg-black/90 text-white backdrop-blur">
			<CardContent class="p-4 text-center text-sm text-muted-foreground">
				Select a layer to edit settings
				<br />
				<span class="text-xs opacity-70"
					>Click and drag on video to create layer</span>
			</CardContent>
		</Card>
	{/if}
</div>

<style>
	input[type="range"] {
		accent-color: white;
		height: 4px;
		background: rgba(255, 255, 255, 0.2);
		border-radius: 2px;
	}
</style>
