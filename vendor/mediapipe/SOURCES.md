# 本地手部识别资源

- [@mediapipe/tasks-vision 0.10.32](https://www.npmjs.com/package/@mediapipe/tasks-vision/v/0.10.32) 的 vision_bundle.mjs 与 wasm 目录来自同一份 npm 包，保留 SIMD 和非 SIMD 运行库。参见 [LICENSE](LICENSE)。
- [Google Hand Landmarker float16 v1](https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task) 使用官方预训练模型，文件 SHA-256 为 `fbc2a30080c3c557093b5ddfc334698132eb341044ccee322ccf8bcf3607cde1`。
- [Google Web 接口说明](https://developers.google.com/edge/mediapipe/solutions/vision/hand_landmarker?tab=Web) 介绍了视频模式和关键点输出。网页仅在用户开启摄像头并授权后加载这些本地文件。
