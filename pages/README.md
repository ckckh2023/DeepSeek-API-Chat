# 对话分享 Pages Functions

在仓库根目录构建网页版，初始化本地 D1，再启动 Pages 和本地 R2 模拟。

```sh
pnpm install --frozen-lockfile
pnpm build
pnpm --dir pages install --frozen-lockfile
pnpm --dir pages exec wrangler d1 migrations apply SHARE_INDEX --local
pnpm --dir pages dev
```

## 接口

- `POST /shares` 创建分享，接收最多 1 MiB 的 `application/json`。  
同一 IP 每 60 秒可创建一次。

- `GET /shares/{code}` 凭码读取会话。
- `GET /share/{code}` 打开只读分享页，点「导入对话」才会进入导入弹窗。

D1 的 `shares` 表保存分享码和 R2 对象键，完整对话存在 R2。发布在两边都写入成功后返回分享码。

新快照保留所选对话范围内的思考、搜索来源、引用、消息时间和附件信息。附件原件仍留在发送端。旧快照按原来的纯文本格式读取。

## 返回码

| 状态码 | 响应或错误标识 | 含义 |
| :---: | :---: | :---: |
| `200` | 会话 JSON | 读取成功 |
| `201` | `{"code":"<分享码>"}` | 创建成功 |
| `400` | `invalid_json` / `invalid_snapshot` | JSON 无效或会话数据不符合格式 |
| `404` | `share_not_found` | 路径无效、分享码格式错误或分享不存在 |
| `405` | `method_not_allowed` | 请求方法错误，`Allow` 指明支持的方法 |
| `413` | `payload_too_large` | 请求体超过 1 MiB |
| `415` | `unsupported_media_type` | 创建分享时未使用 `application/json` |
| `429` | `share_cooldown` | 仍在发布冷却期，`Retry-After` 指还需等待的时间 |
| `503` | `share_creation_unavailable` / `storage_unavailable` | 暂时无法创建分享或访问存储 |

## 本地测试

保留启动终端，另开一个终端创建分享。

```sh
curl --noproxy 127.0.0.1 -sS http://127.0.0.1:8788/shares \
  -H 'Content-Type: application/json' \
  -d '{"version":1,"session":{"title":"示例","messages":[{"role":"user","content":"你好"},{"role":"assistant","content":"你好！"}]}}'
```

用返回的 `code` 取回会话。

```sh
code='填入上一步返回的 code'
curl --noproxy 127.0.0.1 -sS "http://127.0.0.1:8788/shares/$code"
```

也可以打开 `http://127.0.0.1:8788`，从侧栏对话的「更多」菜单分享当前分支，或用消息旁的「分享到此处」分享从开头到该条消息。接收方可以打开链接，或在客户端的「设置 → 数据管理 → 导入历史和分享对话」粘贴链接。原生端的导入入口也接受 DeepSeek 分享链接。

桌面、移动端和独立部署的静态网页使用 [share.btir.online](https://share.btir.online)。本地 Pages 与本项目的 Pages 预览使用同源接口，本地模拟环境生成的分享码只能在该环境中导入。

打开正式域名的分享页，点「导入对话」可唤起新版 Android、iOS、Windows 或 Linux 应用并预填链接。浏览器无法唤起时也可点「在网页导入」。本地和 Pages 预览链接走网页导入。

类型检查用 `pnpm --dir pages type`。

## 服务,域名以及数据库迁移

| 要换什么 | 文件路径 | 要改的字段 |
| --- | --- | --- |
| R2 桶 | [pages/wrangler.jsonc](./wrangler.jsonc) | `r2_buckets[].bucket_name` |
| D1 数据库 | [pages/wrangler.jsonc](./wrangler.jsonc) | `d1_databases[].database_name`、`database_id` |
| Pages 项目 | [pages/wrangler.jsonc](./wrangler.jsonc) | `name` |
| Pages 的 `pages.dev` 地址 | [src/services/chat/share/url.ts](../src/services/chat/share/url.ts) | `PAGES_HOST` |
| 对外域名 | [src/services/chat/share/url.ts](../src/services/chat/share/url.ts) | `SHARE_ORIGIN` |
| 对外域名 | [src-tauri/capabilities/default.json](../src-tauri/capabilities/default.json) | `http:default` 下 `/shares` 和 `/shares/*` 的域名 |
| Pages 或对外域名 | [src/services/chat/share/shareFlow.test.ts](../src/services/chat/share/shareFlow.test.ts) | 测试中的对应地址 |
