// 经典 Worker 允许 MediaPipe 用 importScripts 加载项目内的 WASM 运行库。
let model;
let delegate = "CPU";

async function loadModel(options, allowGPU) {
    const path = "./vendor/mediapipe/";
    const {FilesetResolver, HandLandmarker} = await import(path + "vision_bundle.mjs");
    const vision = await FilesetResolver.forVisionTasks(path + "wasm");
    if (allowGPU) {
        const canvas = new OffscreenCanvas(1, 1);
        const gl = canvas.getContext("webgl2", {failIfMajorPerformanceCaveat:true});
        if (gl) {
            const info = gl.getExtension("WEBGL_debug_renderer_info");
            const renderer = info && gl.getParameter(info.UNMASKED_RENDERER_WEBGL);
            if (!/swiftshader|llvmpipe|software/i.test(renderer)) {
                delegate = "GPU";
                options.canvas = canvas;
            }
        }
    }
    options.baseOptions.delegate = delegate;
    model = await HandLandmarker.createFromOptions(vision, options);
    postMessage({ready:delegate});
}

self.onmessage = async ({data}) => {
    const {frame, time} = data;
    try {
        if (data.options) {
            await loadModel(data.options, data.allowGPU);
            return;
        }
        const result = model.detectForVideo(frame, time);
        postMessage({hand:result.landmarks[0], width:frame.width, height:frame.height, time});
    } catch (error) {
        postMessage({error:String(error), delegate});
    } finally {
        frame?.close();
    }
};
