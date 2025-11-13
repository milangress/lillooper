
# planning

Your Task: Build a macOS desktop application named lil_looper. The application is a creative tool for workshops that generates evolving video art through a chroma key feedback loop. You will use the provided GLSL shader and adapt the WebGL boilerplate to the Svelte 5 component model.

This project is a desktop application built with Svelte 5 and Tauri 2. Its primary function is to capture a webcam feed, apply a user-selectable chroma key (greenscreen) effect, and feed the resulting video back into itself frame-by-frame. This creates an evolving visual where the keyed-out (transparent) areas of the live video reveal the accumulated history of all previous frames. The effect is analogous to an audio looper, where new layers are continuously added to build a complete composition. The application is intended to be run by the workshop facilitator on a computer connected to a projector.


## Recording & Loop System Clarification

**Loop Duration**: Each loop is exactly 1 minute long and automatically transitions to the next loop.

**Recording Strategy**:
- **Individual Loop Recordings**: Each 1-minute loop is recorded as a separate video blob stored in memory
- **Continuous Final Recording**: A single continuous recording captures all loops from start to finish, which becomes the final export

**Loop Progression**:
1. **Loop 1 (0-1 min)**: Camera feed with chroma key applied. Transparent areas show empty/black background. This is recorded.
2. **Loop 2 (1-2 min)**: New recording auto-starts. Camera feed with chroma key. Transparent areas now reveal Loop 1 playing as background. The composited result is recorded.
3. **Loop 3 (2-3 min)**: Camera feed with chroma key. Transparent areas reveal Loop 2 playing as background. Recorded.
4. **And so on...** Each loop builds upon the previous, creating increasingly layered compositions.

**Playback Behavior**: Previous loop videos play in sync with the recording (all loops are same 1-minute duration, so no looping/freezing needed).

**Final Export**: One continuous video file containing all loops concatenated together (e.g., 3 loops = 3-minute video).

## Core Technologies & Svelte 5 Syntax

    Application Framework: Tauri 2

    UI Framework: Svelte 5 (Ensure you use Rune-based syntax)

        State Management: Use the $state rune for all reactive variables (e.g., let similarity = $state(0.5);).[1][2][3]

        Lifecycle: Replace onMount with the $effect rune. All code that needs to run after the component mounts (like initializing the WebGL context) will go inside an $effect.[2][4]

        DOM Element References: Use the standard bind:this directive to get references to the <canvas> and <video> elements.

    Rendering/Effects: WebGL

    Video Recording: MediaRecorder API

    File System Access: Tauri API (@tauri-apps/api/fs and @tauri-apps/api/dialog)


## User Flow

Launch Application: The user opens the app.

Select Camera: A simple UI prompts the user to choose from a dropdown of available cameras.

Start Session: After selection, the camera feed appears in fullscreen mode (optimized for projection at 1920x1080). The first loop begins immediately.

Set Chroma Key: The user clicks on a color in the live video. This color becomes transparent, revealing the background (previous loop or empty). The key color can be changed at any time by clicking again. Sliders adjust similarity, smoothness, and spill parameters.

Build the Composition: Each 1-minute loop automatically transitions to the next. Participants interact with the camera. Each new loop shows the previous loop through the transparent (chroma-keyed) areas, creating increasingly complex layered compositions.

Record & Export: The facilitator clicks "Stop Recording" at the end of the session. The app saves the continuous recording of all loops as a single video file via the Tauri save dialog.

## shader example:

The following GLSL fragment shader is the foundation for the real-time chroma key effect. The JavaScript boilerplate provides the logic you must adapt into the Svelte 5 component lifecycle.
```html
<script id="fragment-shader" type="glsl">
  precision mediump float;

  uniform sampler2D tex;
  uniform float texWidth;
  uniform float texHeight;

  uniform vec3 keyColor;
  uniform float similarity;
  uniform float smoothness;
  uniform float spill;

  // From https://github.com/libretro/glsl-shaders/blob/master/nnedi3/shaders/rgb-to-yuv.glsl
  vec2 RGBtoUV(vec3 rgb) {
    return vec2(
      rgb.r * -0.169 + rgb.g * -0.331 + rgb.b *  0.5    + 0.5,
      rgb.r *  0.5   + rgb.g * -0.419 + rgb.b * -0.081  + 0.5
    );
  }

  vec4 ProcessChromaKey(vec2 texCoord) {
    vec4 rgba = texture2D(tex, texCoord);
    float chromaDist = distance(RGBtoUV(texture2D(tex, texCoord).rgb), RGBtoUV(keyColor));

    float baseMask = chromaDist - similarity;
    float fullMask = pow(clamp(baseMask / smoothness, 0., 1.), 1.5);
    rgba.a = fullMask;

    float spillVal = pow(clamp(baseMask / spill, 0., 1.), 1.5);
    float desat = clamp(rgba.r * 0.2126 + rgba.g * 0.7152 + rgba.b * 0.0722, 0., 1.);
    rgba.rgb = mix(vec3(desat, desat, desat), rgba.rgb, spillVal);

    return rgba;
  }

  void main(void) {
    vec2 texCoord = vec2(gl_FragCoord.x/texWidth, 1.0 - (gl_FragCoord.y/texHeight));
    gl_FragColor = ProcessChromaKey(texCoord);
  }
</script>
<script type="text/javascript">
  const webcamVideoEl = document.getElementById("webcamVideo");
  const displayCanvasEl = document.getElementById("display");
  const gl = displayCanvasEl.getContext("webgl", { premultipliedAlpha: false });

  const vs = gl.createShader(gl.VERTEX_SHADER);
  gl.shaderSource(vs, 'attribute vec2 c; void main(void) { gl_Position=vec4(c, 0.0, 1.0); }');
  gl.compileShader(vs);

  const fs = gl.createShader(gl.FRAGMENT_SHADER);
  gl.shaderSource(fs, document.getElementById("fragment-shader").innerText);
  gl.compileShader(fs);
  if (!gl.getShaderParameter(fs, gl.COMPILE_STATUS)) {
    console.error(gl.getShaderInfoLog(fs));
  }

  const prog = gl.createProgram();
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  gl.useProgram(prog);

  const vb = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, vb);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([ -1,1,  -1,-1,  1,-1,  1,1 ]), gl.STATIC_DRAW);

  const coordLoc = gl.getAttribLocation(prog, 'c');
  gl.vertexAttribPointer(coordLoc, 2, gl.FLOAT, false, 0, 0);
  gl.enableVertexAttribArray(coordLoc);

  gl.activeTexture(gl.TEXTURE0);
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);

  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);

  const texLoc = gl.getUniformLocation(prog, "tex");
  const texWidthLoc = gl.getUniformLocation(prog, "texWidth");
  const texHeightLoc = gl.getUniformLocation(prog, "texHeight");
  const keyColorLoc = gl.getUniformLocation(prog, "keyColor");
  const similarityLoc = gl.getUniformLocation(prog, "similarity");
  const smoothnessLoc = gl.getUniformLocation(prog, "smoothness");
  const spillLoc = gl.getUniformLocation(prog, "spill");

  function startWebcam() {
    navigator.mediaDevices.getUserMedia({ video: {
        facingMode: "user",
        width: { ideal: 1280 },
        height: { ideal: 720 } } }).then(stream => {
      webcamVideoEl.srcObject = stream;
      webcamVideoEl.play();
      function processFrame(now, metadata) {
        displayCanvasEl.width = metadata.width;
        displayCanvasEl.height = metadata.height;
        gl.viewport(0, 0, metadata.width, metadata.height);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, webcamVideoEl);
        gl.uniform1i(texLoc, 0);
        gl.uniform1f(texWidthLoc, metadata.width);
        gl.uniform1f(texHeightLoc, metadata.height);
        const m = document.getElementById("keyColor").value.match(/^#([0-9a-f]{6})$/i)[1];
        gl.uniform3f(keyColorLoc, parseInt(m.substr(0,2),16)/255, parseInt(m.substr(2,2),16)/255, parseInt(m.substr(4,2),16)/255);
        gl.uniform1f(similarityLoc, parseFloat(document.getElementById("similarity").value));
        gl.uniform1f(smoothnessLoc, parseFloat(document.getElementById("smoothness").value));
        gl.uniform1f(spillLoc, parseFloat(document.getElementById("spill").value));
        gl.drawArrays(gl.TRIANGLE_FAN, 0, 4);
        webcamVideoEl.requestVideoFrameCallback(processFrame);
      }
      webcamVideoEl.requestVideoFrameCallback(processFrame);
    }).catch(error => {
      console.error(error);
    });
  }
</script>
```