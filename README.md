# Steam Workshop Archiver

把 Steam 创意工坊项目归档成 GitHub 仓库结构的命令行工具。**零运行时依赖**，只用 Node 18+ 内置能力。

源于一个真实需求：把 Steam 工坊上的 Duckov 模组搬到 GitHub 时，标题、描述、预览图、publishedFileId 都要手工复制一遍。这个工具把整套流程自动化。

## 功能

- 输入工坊 URL 或纯数字 ID，抓取标题、描述、作者、AppID、预览图
- 自动把缩略图链接转成 1920×1080 大图并下载
- 生成 GitHub 友好的 `README.md`（含归档状态标记）和 `info.ini`
- 可选把本地源码 / DLL 一并复制进归档目录
- 可选直接推送到 GitHub 创建新仓库（自动处理 UTF-8 和重复上传）

## 安装

```bash
git clone <本仓库地址> steam-workshop-archiver
cd steam-workshop-archiver
# 无需 npm install
```

## 用法

### 只看元数据，不写文件

```bash
node cli.mjs info 3595527414
node cli.mjs info "https://steamcommunity.com/sharedfiles/filedetails/?id=3606098654"
node cli.mjs info 3595527414 --json
```

### 归档到本地

```bash
node cli.mjs archive 3595527414 \
  --slug duckov-kill-feedback \
  --state archive \
  --note "源码待补" \
  --out ./out/kill-feedback
```

`--state` 取值：

| 值 | 含义 |
|---|---|
| `source` | 已归档完整源码 |
| `partial` | 已归档重写版 / 相近实现源码 |
| `binary` | 仅编译产物与配置（无 C# 源码） |
| `archive` | 仅工坊记录，无源码 / 无产物 |
| `unknown` | 待确认 |

### 连同源码一起归档

```bash
node cli.mjs archive 3606098654 \
  --slug duckov-squad-mode --state source \
  --source ../MapLevel-clean
```

`--source` 目录里的文件会被复制到归档目录（自动跳过 `obj/` 编译中间产物）。

### 直接推送到 GitHub

```bash
export GITHUB_TOKEN=ghp_xxx        # Windows PowerShell: $env:GITHUB_TOKEN="ghp_xxx"
node cli.mjs archive 3595527414 --slug duckov-kill-feedback --state archive --push --public
```

会在你账号下创建公开仓库（带 MIT LICENSE），并上传全部文件。仓库描述用 ASCII，避免中文在 GitHub 列表页变成 `?????`。

## 测试

```bash
node --test tests/
```

## 目录结构

```
steam-workshop-archiver/
├── cli.mjs              CLI 入口
├── lib/
│   ├── fetch.mjs        工坊页面抓取与解析
│   ├── render.mjs       README / info.ini 生成
│   └── github.mjs       GitHub 仓库创建与文件上传
├── tests/
│   └── fetch.test.mjs   单元测试
└── README.md
```

## 许可

MIT
