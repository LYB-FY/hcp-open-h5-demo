# hcp-open-h5-demo — 第三方接入元医 HCP 采集开放网关 H5 示例

本项目演示第三方医疗/合作方 H5 应用如何通过 **Node BFF (S2S HMAC-SHA256 代签)** + **浏览器直连 (Bearer `chatToken`)** 的双通道模式，完整接入元医（语贝）HCP 专项采集开放网关 `/open/hcp/v1/*` 全部 21 个接口，并在移动端 UI 与状态流转上与 `hygeia-dpcm-mini` 保持一致。

## 架构设计

```text
[ 浏览器 H5 页面 ]
   ├── /api/tp/open/hcp/v1/**    ──▶ [ Node BFF (server/bffMiddleware.mjs) ] ──(S2S HMAC-SHA256)──▶ 上游网关 /open/hcp/v1/**
   ├── /open-gw/open/hcp/v1/**   ──▶ [ Node BFF 流式代理 (不改鉴权头) ]     ──(Bearer chatToken)──▶ 上游网关 /open/hcp/v1/**
   └── /api/sim/cos-proxy        ──▶ 代理预签名 PUT 上传 16kHz WAV 录音到 COS
```

- **密钥隔离**：`AppSecret` 仅存于 Node BFF 运行时（`.env.local` 或运行时内存配置），不会打包进前端 JS，也不会暴露明文给浏览器。
- **双鉴权演示**：
  - `S2S-HMAC`（`#1 ~ #8`、`#19`、`#21` 等）：在 BFF 中严格按 `METHOD + "\n" + CanonicalUri + "\n" + Timestamp + "\n" + Nonce + "\n" + SHA256_HEX(rawBody)` 生成 Base64Url 无填充签名并附加 `X-Hcp-*` 请求头。
  - `ChatToken-Bearer`（`#9 ~ #18`、`#20` 等）：拿到 `createChat` 下发的 `chatToken` 后由 H5 直接携带 `Authorization: Bearer <chatToken>` 发起对话、SSE 流式补全、TTS 语音合成、ASR 会话申请、COS 录音校验、改写、结束及提交。
- **实时对接控制台**：桌面端右侧（移动端右上角「控制台」）可实时查看每次 Open API 调用的鉴权模式、`CanonicalUri`、签名前缀、业务状态码与耗时，并支持建档同步 (`sync-profile`)、协议 HTML 预置和凭证热更新。

## 快速启动

1. 复制环境配置：
   ```bash
   cp .env.example .env.local
   # 在 .env.local 中填写测试/正式网关、AppId、AppSecret 及医生信息
   ```
2. 安装依赖并启动开发服务器：
   ```bash
   pnpm install
   pnpm dev
   ```
   默认监听 `http://127.0.0.1:5179`。
3. 生产构建与启动：
   ```bash
   pnpm build
   pnpm start
   ```

