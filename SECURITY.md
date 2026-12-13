# 安全说明

## 不提交任何凭证

本仓库只包含插件源码、测试和公开的规则/牌张材料，**不包含任何 API 密钥、令牌、Cookie、私钥或账号信息**。

代码中没有任何 `process.env` 读取，也没有把凭证写进配置文件的路径。插件运行时的网络访问仅限：

- `api.scryfall.com` / `data.scryfall.io`（单卡与裁定）
- `magic.wizards.com` / `media.wizards.com`（英文完整规则）
- 本机 DSH Host 路由（面板数据）

`.gitignore` 已排除 `.env`、`*.pem`、`*.key`、`*.p12` 等常见凭证文件。

## 报告问题

如果发现疑似泄露或安全问题，请不要提交公开 issue，直接通过 GitHub 的私密安全报告（Security → Report a vulnerability）联系维护者。
