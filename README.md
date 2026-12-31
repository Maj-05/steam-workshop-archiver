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

### 离线预览源文件

```bash
node cli.mjs plan-source "../我的项目 源码"
```

只接收一个本地目录。命令仅查看目录项和文件类型，不读源文件内容或凭据，不写文件、不联网。输出相对路径、跳过原因和计数，过滤掉的目录只计一项。遇到路径冲突或不安全名称时停止并返回非零退出码。根目录的 `README.md` 和 `info.ini` 使用工具生成版。

预览不检查输出目录。离线时还不知道工坊预览图名称，`assets/` 下的候选文件在实际归档时可能被生成图替代或触发冲突。名称提示不能证明文件中没有秘密，请在本地审查计划复制的文件。清单本身也可能包含敏感名称。

### 连同源码一起归档

```bash
node cli.mjs archive 3606098654 \
  --slug duckov-squad-mode --state source \
  --source ../MapLevel-clean
```

`--source` 目录里的文件会被复制到归档目录。跳过内部符号链接、版本控制目录、`obj/`、`node_modules/` 和部分常见凭据文件。路径和大小写完全相同的文件以工具生成的版本为准。`assets/` 可存放其他文件。归档前会检查同级名称的大小写和 Unicode NFC 冲突、文件与目录冲突及常见 Windows 保留名。遇到冲突时，请先重命名相关项。

输出请选择不存在的路径或空目录。源目录和输出目录不能相同、互相包含或经过符号链接。`--slug` 仅允许英文字母、数字、下划线、短横线和非末尾的点。工具先在同级临时目录构建，预览下载、格式检查或复制失败时清理临时目录。运行时请勿并发修改相关目录。

### 直接推送到 GitHub

```bash
export GITHUB_TOKEN=ghp_xxx        # Windows PowerShell: $env:GITHUB_TOKEN="ghp_xxx"
node cli.mjs archive 3595527414 --slug duckov-kill-feedback --state archive --push --public
```

只有 `--push` 才会上传，默认创建私有仓库。示例中的 `--public` 允许创建或更新公开仓库。仅上传本次生成和复制的文件，远端同名文件可能被更新。过滤规则无法识别所有敏感内容，请先检查源目录。推送前会将本次文件读入内存，推送失败仍保留本地归档。

## 测试

```bash
node --test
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
