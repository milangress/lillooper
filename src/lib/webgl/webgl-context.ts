import {
	fragmentShaderSource,
	loopFragmentShaderSource,
	vertexShaderSource,
} from "./shaders";

export interface WebGLContext {
	gl: WebGLRenderingContext;
	program: WebGLProgram;
	uniforms: {
		texLoc: WebGLUniformLocation;
		uSrcRectLoc: WebGLUniformLocation;
		uDestRectLoc: WebGLUniformLocation;
		keyColorLoc: WebGLUniformLocation;
		similarityLoc: WebGLUniformLocation;
		smoothnessLoc: WebGLUniformLocation;
		spillLoc: WebGLUniformLocation;
		keyEnabledLoc: WebGLUniformLocation;
	};
	texture: WebGLTexture;
	// Loop video support
	loopProgram: WebGLProgram;
	loopUniforms: {
		texLoc: WebGLUniformLocation;
		uSrcRectLoc: WebGLUniformLocation;
		uDestRectLoc: WebGLUniformLocation;
	};
	loopTexture: WebGLTexture;
}

export function initWebGL(canvas: HTMLCanvasElement): WebGLContext | null {
	const gl = canvas.getContext("webgl", {
		premultipliedAlpha: false,
		preserveDrawingBuffer: true,
		alpha: true,
	});

	if (!gl) {
		console.error("WebGL not supported");
		return null;
	}

	console.log("WebGL context created successfully");

	let vs: WebGLShader | null = null;
	let fs: WebGLShader | null = null;
	let prog: WebGLProgram | null = null;
	let vb: WebGLBuffer | null = null;
	let tex: WebGLTexture | null = null;
	let loopVs: WebGLShader | null = null;
	let loopFs: WebGLShader | null = null;
	let loopProg: WebGLProgram | null = null;
	let loopTex: WebGLTexture | null = null;

	const cleanup = () => {
		if (vs) gl.deleteShader(vs);
		if (fs) gl.deleteShader(fs);
		if (prog) gl.deleteProgram(prog);
		if (vb) gl.deleteBuffer(vb);
		if (tex) gl.deleteTexture(tex);
		if (loopVs) gl.deleteShader(loopVs);
		if (loopFs) gl.deleteShader(loopFs);
		if (loopProg) gl.deleteProgram(loopProg);
		if (loopTex) gl.deleteTexture(loopTex);
	};

	// Create and compile vertex shader
	vs = gl.createShader(gl.VERTEX_SHADER);
	if (!vs) {
		console.error("Failed to create vertex shader");
		return null;
	}
	gl.shaderSource(vs, vertexShaderSource);
	gl.compileShader(vs);

	if (!gl.getShaderParameter(vs, gl.COMPILE_STATUS)) {
		console.error(
			"Vertex shader compilation error:",
			gl.getShaderInfoLog(vs)
		);
		cleanup();
		return null;
	}

	// Create and compile fragment shader
	fs = gl.createShader(gl.FRAGMENT_SHADER);
	if (!fs) {
		console.error("Failed to create fragment shader");
		cleanup();
		return null;
	}
	gl.shaderSource(fs, fragmentShaderSource);
	gl.compileShader(fs);

	if (!gl.getShaderParameter(fs, gl.COMPILE_STATUS)) {
		console.error(
			"Fragment shader compilation error:",
			gl.getShaderInfoLog(fs)
		);
		cleanup();
		return null;
	}

	// Create and link program
	prog = gl.createProgram();
	if (!prog) {
		console.error("Failed to create program");
		cleanup();
		return null;
	}
	gl.attachShader(prog, vs);
	gl.attachShader(prog, fs);
	gl.linkProgram(prog);

	if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
		console.error("Program linking error:", gl.getProgramInfoLog(prog));
		cleanup();
		return null;
	}

	gl.useProgram(prog);

	// Set up vertex buffer (0..1 unit quad)
	vb = gl.createBuffer();
	if (!vb) {
		console.error("Failed to create vertex buffer");
		cleanup();
		return null;
	}
	gl.bindBuffer(gl.ARRAY_BUFFER, vb);
	// Triangle Fan: 0,0 -> 1,0 -> 1,1 -> 0,1
	gl.bufferData(
		gl.ARRAY_BUFFER,
		new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]),
		gl.STATIC_DRAW
	);

	const coordLoc = gl.getAttribLocation(prog, "aPos");
	if (coordLoc === -1) {
		console.error("Failed to get attribute location for aPos");
		cleanup();
		return null;
	}
	gl.vertexAttribPointer(coordLoc, 2, gl.FLOAT, false, 0, 0);
	gl.enableVertexAttribArray(coordLoc);

	// Set up texture
	gl.activeTexture(gl.TEXTURE0);
	tex = gl.createTexture();
	if (!tex) {
		console.error("Failed to create texture");
		cleanup();
		return null;
	}
	gl.bindTexture(gl.TEXTURE_2D, tex);
	gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
	gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
	gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
	gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

	// Get uniform locations
	const texLoc = gl.getUniformLocation(prog, "tex");
	const uSrcRectLoc = gl.getUniformLocation(prog, "uSrcRect");
	const uDestRectLoc = gl.getUniformLocation(prog, "uDestRect");
	const keyColorLoc = gl.getUniformLocation(prog, "keyColor");
	const similarityLoc = gl.getUniformLocation(prog, "similarity");
	const smoothnessLoc = gl.getUniformLocation(prog, "smoothness");
	const spillLoc = gl.getUniformLocation(prog, "spill");
	const keyEnabledLoc = gl.getUniformLocation(prog, "keyEnabled");

	if (
		!texLoc ||
		!uSrcRectLoc ||
		!uDestRectLoc ||
		!keyColorLoc ||
		!similarityLoc ||
		!smoothnessLoc ||
		!spillLoc ||
		!keyEnabledLoc
	) {
		console.error("Failed to get uniform locations");
		cleanup();
		return null;
	}

	// ===== Loop Video Program Setup =====
	// Reuse the same vertex shader
	loopVs = gl.createShader(gl.VERTEX_SHADER);
	if (!loopVs) {
		console.error("Failed to create loop vertex shader");
		cleanup();
		return null;
	}
	gl.shaderSource(loopVs, vertexShaderSource);
	gl.compileShader(loopVs);

	if (!gl.getShaderParameter(loopVs, gl.COMPILE_STATUS)) {
		console.error(
			"Loop vertex shader compilation error:",
			gl.getShaderInfoLog(loopVs)
		);
		cleanup();
		return null;
	}

	// Create loop fragment shader (simple passthrough)
	loopFs = gl.createShader(gl.FRAGMENT_SHADER);
	if (!loopFs) {
		console.error("Failed to create loop fragment shader");
		cleanup();
		return null;
	}
	gl.shaderSource(loopFs, loopFragmentShaderSource);
	gl.compileShader(loopFs);

	if (!gl.getShaderParameter(loopFs, gl.COMPILE_STATUS)) {
		console.error(
			"Loop fragment shader compilation error:",
			gl.getShaderInfoLog(loopFs)
		);
		cleanup();
		return null;
	}

	// Create and link loop program
	loopProg = gl.createProgram();
	if (!loopProg) {
		console.error("Failed to create loop program");
		cleanup();
		return null;
	}
	gl.attachShader(loopProg, loopVs);
	gl.attachShader(loopProg, loopFs);
	gl.linkProgram(loopProg);

	if (!gl.getProgramParameter(loopProg, gl.LINK_STATUS)) {
		console.error(
			"Loop program linking error:",
			gl.getProgramInfoLog(loopProg)
		);
		cleanup();
		return null;
	}

	// Set up vertex attribute for loop program
	const loopCoordLoc = gl.getAttribLocation(loopProg, "aPos");
	if (loopCoordLoc === -1) {
		console.error("Failed to get loop attribute location for aPos");
		cleanup();
		return null;
	}
	gl.vertexAttribPointer(loopCoordLoc, 2, gl.FLOAT, false, 0, 0);
	gl.enableVertexAttribArray(loopCoordLoc);

	// Get loop uniform locations
	const loopTexLoc = gl.getUniformLocation(loopProg, "tex");
	const loopSrcRectLoc = gl.getUniformLocation(loopProg, "uSrcRect");
	const loopDestRectLoc = gl.getUniformLocation(loopProg, "uDestRect");

	if (!loopTexLoc || !loopSrcRectLoc || !loopDestRectLoc) {
		console.error("Failed to get loop uniform locations");
		cleanup();
		return null;
	}

	// Create loop texture
	loopTex = gl.createTexture();
	if (!loopTex) {
		console.error("Failed to create loop texture");
		cleanup();
		return null;
	}
	gl.activeTexture(gl.TEXTURE1);
	gl.bindTexture(gl.TEXTURE_2D, loopTex);
	gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
	gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
	gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
	gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

	// Switch back to main program
	gl.useProgram(prog);

	return {
		gl,
		program: prog,
		uniforms: {
			texLoc,
			uSrcRectLoc,
			uDestRectLoc,
			keyColorLoc,
			similarityLoc,
			smoothnessLoc,
			spillLoc,
			keyEnabledLoc,
		},
		texture: tex,
		loopProgram: loopProg,
		loopUniforms: {
			texLoc: loopTexLoc,
			uSrcRectLoc: loopSrcRectLoc,
			uDestRectLoc: loopDestRectLoc,
		},
		loopTexture: loopTex,
	};
}

export function hexToRGB(hex: string): [number, number, number] {
	const match = hex.match(/^#([0-9a-f]{6})$/i);
	if (!match) return [0, 1, 0]; // Default to green

	const m = match[1];
	return [
		parseInt(m.substr(0, 2), 16) / 255,
		parseInt(m.substr(2, 2), 16) / 255,
		parseInt(m.substr(4, 2), 16) / 255,
	];
}
