# 安全说明

## 不提交任何凭证

本仓库只包含插件源码、测试和公开的规则/牌张材料，**不包含任何 API 密钥、令牌、Cookie、私钥或账号信息**。

插件无需配置 API 密钥。数据下载脚本和插件会使用以下服务。

- `api.scryfall.com` / `data.scryfall.io`（单卡与裁定）
- `images.mtgch.com` / `cards.scryfall.io` / `c1.scryfall.com` / `api.scryfall.com`（卡图代理允许的来源）
- `magic.wizards.com` / `media.wizards.com`（英文完整规则）
- 本机 DSH Host 路由（面板数据）

联网查牌时，牌名或单卡编号可能发送给 Scryfall。插件的 `offline: true` 只控制插件运行时的请求，数据下载脚本和 DSH 主对话的模型连接由各自的设置决定。

插件在内存中保存最近一次发布的裁决，包含原问题。同一插件实例中的对话共享这份记录。共享设备或演示时请勿在问题里写入牌手姓名、联系方式等个人信息。

`.gitignore` 已排除 `.env`、`*.pem`、`*.key`、`*.p12` 等常见凭证文件。

## 报告问题

如果发现疑似泄露或安全问题，请不要提交公开 issue，直接通过 GitHub 的私密安全报告（Security → Report a vulnerability）联系维护者。
