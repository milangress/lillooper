export interface Rect {
	x: number;
	y: number;
	width: number;
	height: number;
}

export interface ChromaSettings {
	enabled: boolean;
	color: string; // Hex
	similarity: number;
	smoothness: number;
	spill: number;
}

export interface Layer {
	id: string;
	name: string;
	zIndex: number;
	rect: Rect; // Normalized coordinates (0-1)
	chroma: ChromaSettings;
	visible: boolean;
}

export class CompositorState {
	layers = $state<Layer[]>([]);
	selectedLayerId = $state<string | null>(null);
	canvasSize = $state({ width: 1920, height: 1080 });
	backgroundColor = $state("#000000"); // Default black background
	mode = $state<"edit" | "live">("edit");

	// Loop state
	isLooping = $state(false);
	loopProgress = $state(0); // 0-1 progress through current loop
	loopCount = $state(0); // Number of completed loops
	readonly loopDuration = 210000; // 3:30 in milliseconds

	constructor() {
		// Start with one full-screen layer? No, start empty per user request.
	}

	addLayer(rect: Rect) {
		const id = crypto.randomUUID();
		const maxZ =
			this.layers.length > 0
				? Math.max(...this.layers.map((l) => l.zIndex))
				: 0;

		this.layers.push({
			id,
			name: `Layer ${this.layers.length + 1}`,
			zIndex: maxZ + 1,
			rect,
			visible: true,
			chroma: {
				enabled: true,
				color: "#00ff00",
				similarity: 0.04,
				smoothness: 0.01,
				spill: 0.01,
			},
		});

		this.selectedLayerId = id;
	}

	removeLayer(id: string) {
		this.layers = this.layers.filter((l) => l.id !== id);
		if (this.selectedLayerId === id) {
			this.selectedLayerId = null;
		}
	}

	updateLayer(id: string, updates: Partial<Layer>) {
		const index = this.layers.findIndex((l) => l.id === id);
		if (index !== -1) {
			this.layers[index] = { ...this.layers[index], ...updates };
		}
	}

	updateLayerChroma(id: string, updates: Partial<ChromaSettings>) {
		const index = this.layers.findIndex((l) => l.id === id);
		if (index !== -1) {
			this.layers[index].chroma = {
				...this.layers[index].chroma,
				...updates,
			};
		}
	}

	getSelectedLayer() {
		return this.layers.find((l) => l.id === this.selectedLayerId);
	}

	moveLayerUp(id: string) {
		// Simple z-index swap would be better, but for now just increment
		const layer = this.layers.find((l) => l.id === id);
		if (!layer) return;

		// Find layer immediately above
		const sorted = [...this.layers].sort((a, b) => a.zIndex - b.zIndex);
		const idx = sorted.findIndex((l) => l.id === id);
		if (idx < sorted.length - 1) {
			const above = sorted[idx + 1];
			const tempZ = layer.zIndex;
			layer.zIndex = above.zIndex;
			above.zIndex = tempZ;
		}
	}

	moveLayerDown(id: string) {
		const layer = this.layers.find((l) => l.id === id);
		if (!layer) return;

		const sorted = [...this.layers].sort((a, b) => a.zIndex - b.zIndex);
		const idx = sorted.findIndex((l) => l.id === id);
		if (idx > 0) {
			const below = sorted[idx - 1];
			const tempZ = layer.zIndex;
			layer.zIndex = below.zIndex;
			below.zIndex = tempZ;
		}
	}
}

export const compositor = new CompositorState();
