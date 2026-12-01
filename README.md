# Game Lab · 机关玩法合集

**[在线开玩](https://gaomengyang.com/game-lab/)**

Game Lab 是非商业、非官方的游戏机关玩法研究项目，仅用于探索技术、锻炼审美与致敬原作。项目以原创程序、重制场景和固定关卡呈现七种机制，每种玩法包含九道固定关卡、三档随机关卡、分级提示与浏览器本地进度。

![Game Lab 游戏大厅实机截图](docs/screenshots/home.png)

## 收录玩法

| 游戏 | 玩法与操作 | 机制参考 |
| --- | --- | --- |
| 匣里流光 | 移动或旋转承接器，主动激发并一次击破所有灯笼 | 《崩坏：星穹铁道》公输师傅的匣里流光 |
| 庸人的容器 | 推开军械箱，从囚笼开口逐一救援，腾出通路 | 《崩坏：星穹铁道》愚者之箱 |
| 枘凿六合·Remake | 连续拖拽 3D 场景，选择基座并点击橙色放置图标，对应两侧薄板 | 《崩坏：星穹铁道》庙趣满堂 |
| 筑梦拼图 | 拖放异形拼图、点击旋转、收回碎片，复原梦境画面 | 《崩坏：星穹铁道》匹诺康尼筑梦拼图 |
| 黄金替罪羊 | 用 WASD 行走、攀爬与落层，利用双方踏板时序点亮祭坛 | 《崩坏：星穹铁道》翁法罗斯 |
| 溢彩画 | 在长方形画框中选色涂色，避开阻挡格并在限步内染成目标色 | 《鸣潮》溢彩画 |
| 熄灯 | 触发自身与四邻的状态翻转，使矩阵全部熄灭 | 经典 Lights Out 番外玩法，含 3×3、4×4、5×5 固定关卡 |

各款游戏采用独立的材质、色彩、场景与通关反馈。项目对机制进行了适合浏览器短局的抽象，并非原作关卡、角色或剧情的复制。

## 实机画面

以下截图由自动化浏览器验收在实际游玩页面上生成。

<!-- screenshot-gallery:start -->

### 匣里流光

![匣里流光实机截图](docs/screenshots/mirror.png)

### 溢彩画

![溢彩画实机截图](docs/screenshots/flood.png)

### 庸人的容器

![庸人的容器实机截图](docs/screenshots/crate.png)

### 枘凿六合·Remake

![枘凿六合·Remake实机截图](docs/screenshots/voxel.png)

### 筑梦拼图

![筑梦拼图实机截图](docs/screenshots/mosaic.png)

### 黄金替罪羊

![黄金替罪羊实机截图](docs/screenshots/echo.png)

### 熄灯

![熄灯实机截图](docs/screenshots/relay.png)

<!-- screenshot-gallery:end -->

移动端首页与拼图实机画面：[首页](docs/screenshots/mobile-home.png) · [筑梦拼图](docs/screenshots/mobile-mosaic.png)。

## 本地运行

在项目根目录运行：

```sh
python3 -m http.server 8174 --bind 127.0.0.1 --directory public
```

打开 <http://127.0.0.1:8174/>。应用没有运行时依赖、构建步骤或后端，可直接部署 `public/` 到静态站点，支持子目录部署。

- 鼠标与触屏可直接操作机关；筑梦拼图支持连续拖拽。
- 移动类玩法支持方向键、WASD、滑动、点击相邻格与屏幕方向按钮；希莉儿营救可按 F 键。
- 枘凿六合先选择基座再点击橙色放置图标，落块成为新基座；直接拖拽三维场景旋转视角。
- 溢彩画先选择右侧颜料，再点击画框中的格子。
- 提示分为玩法策略、标出位置、执行一步。最佳记录包含执行提示的动作。
- 设置中可减少动态效果，或为溢彩画显示颜色辅助图案。

首次在线加载成功后，静态资源会保存到浏览器。页脚出现「可离线游玩」后，可断网重新进入。安装入口由浏览器提供，需使用 localhost 或 HTTPS。进度保存在当前浏览器与站点地址下。

## 验证与部署

```sh
npm test                       # Node.js 22 或更新版
gjs -m tests/engines.test.js    # 或使用 GNOME JavaScript
gjs -m tests/app-smoke.test.js
```

浏览器验收使用 Playwright，会启动临时本地服务，自动通关七款游戏，检查键盘、鼠标、触屏、320/390/768 像素布局、存档和离线重开，并在通过后更新本文实机截图：

```sh
python -m pip install playwright
python -m playwright install chromium
python scripts/acceptance.py
```

也可通过 `GAME_LAB_BROWSER_EXECUTABLE` 指定本机 Chrome/Chromium 可执行文件。GitHub Actions 会运行引擎测试与 Chromium 端到端检查，检查通过的 `main` 版本会自动发布到 GitHub Pages，部署路径为 `/game-lab/`。

- [玩法调研与规则取舍](docs/research.md)
- [开发与状态接口](docs/development.md)

## 版权与来源

Game Lab 是独立制作的非官方项目，与任何原作发行方或开发方无合作、授权或背书关系。原作名称、商标、角色、美术、音乐、故事、原关卡及其他受保护内容，其权利均归各自原权利人所有。参考作品包括米哈游／HoYoverse 的《崩坏：星穹铁道》，库洛游戏／Kuro Games 的《鸣潮》，以及经典益智游戏 Lights Out。名称仅用于标明玩法参考。

本项目使用原创程序、关卡、界面与重制场景。入口的机关场景和筑梦拼图的匹诺康尼梦境画面为本项目原创图像，未收入原作画面、角色、模型或音频。外部攻略、视频与公开玩法说明仅用于机制研究和溯源，详细出处见[玩法调研](docs/research.md)。

[六款玩法的原作差异与交互审查](docs/interaction-audit.md)
