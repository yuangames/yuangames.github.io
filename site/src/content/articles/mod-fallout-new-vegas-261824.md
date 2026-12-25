---
title: "【转载】辐射：新维加斯 预配置图形接口转换与HDR性能优化"
deck: "提供最新版 DXVK 及其 HDR 变体，并针对《辐射：新维加斯》预先配置兼容参数。DXVK 主要改善受 CPU 绘制调用限制的场景；HDR 版可输出 10/16 位 HDR 并提高颜色计算精度、减少色带，但需另配色调映射工具。"
desk: 'mods'
kicker: '模组'
byline: ['yuangames-mods']
date: '2026-12-08'
hero: '../../assets/mods/mod-fallout-new-vegas-261824/cover.webp'
heroAlt: "辐射：新维加斯模组《【转载】辐射：新维加斯 预配置图形接口转换与HDR性能优化》封面图"
heroCredit: "封面来源：3DM MOD站"
heroFocus: 'center'
format: 'brief'
featured: false
game: "game-fallout-new-vegas"
steamAppid: 22380
modAuthor: "doitsujin - misyltoad - Sporif - Ph42oN - Lilium - Wall_SoGB"
sourceName: "3DM MOD站"
sourceUrl: "https://mod.3dmgame.com/mod/261824"
modVersion: "3.2"
sourceUpdatedAt: "2026-11-27"
downloadLinks: [{"type":"page","label":"DXVK.7z","url":"https://dmod.3dmgame.com/static/upload/resource2/202611/33137245_bddda1b3cfd6c0da5458f9d7ad1f644d.7z","size":"2.17MB","version":"3.2"},{"type":"netdisk","label":"网盘","url":"https://pan.xunlei.com/s/VP7Rh0KQNFEyrdPCD4JZuF-cA1","code":"vrpq","size":"2.17MB","version":"3.2"}]
descriptionParagraphs: ["模组介绍","本模组提供为《辐射：新维加斯》预配置的最新版 DXVK，以及对应的 HDR 变体。DXVK 主要在受绘制调用和 CPU 限制的场景中提高性能，例如增大绘制距离时；对于分辨率等受 GPU 限制的场景，通常帮助不大。根据硬件与驱动环境不同，DXVK 也可能没有明显效果，甚至降低性能。","DXVK 依赖着色器缓存。某个着色器首次使用时需要进行编译，因此刚开始游玩时可能出现较多短暂卡顿；编译完成后，同一着色器不会再次引发此类编译卡顿。","功能特点","将游戏的 D3D9 图形调用转换为 Vulkan，主要改善绘制距离等受 CPU 绘制调用限制场景中的性能。","HDR 变体允许游戏以 10 位或 16 位 HDR 输出画面。","HDR 变体提高游戏内部颜色计算精度；配合 10 位或更高位深的显示设备时，可大幅减少并消除游戏画面的色带现象。","DXVK 2.0 及以上版本采用改进的缓存系统；Nvidia 用户使用 520.56.06 或更高版本驱动时可获得更平滑的体验。","AMD 用户使用 24.2.1 或更高版本驱动，并搭配高于 2.4 的 DXVK 版本时，也可受益于改进后的缓存系统。","安装说明","解压或打开模组压缩包。","将 d3d9.dll 和 dxvk.conf 拖入游戏根目录。","兼容性与硬件要求","DXVK 的 GPU 兼容性会因制造商而异。","Nvidia GPU 笔记本必须使用 DXGI interop。台式机并非强制使用，但强烈建议启用，以获得更理想的运行效果。","AMD GPU 必须使用 DXGI interop，否则可能出现严重性能问题，或导致游戏无法启动。","Windows 下的 AMD GPU 相比其他 GPU 更容易出现着色器问题；Linux 下的情况则完全相反。","第 6 代及更新的 Intel GPU 在安装最新驱动后可以运行 DXVK，但部分 iGPU 使用高于 1.10.1 的 DXVK 版本时会失效。","Intel GPU 驱动是否支持 DXVK 新缓存系统带来的平滑体验尚未确认。","HDR 使用说明","HDR-Mod 是由 Lilium（EndlesslyFlowering）和 Wall_SoGB 制作的 DXVK 修改版，用于为 D3D9 游戏加入 HDR 功能。","DXVK 本身不执行 HDR 色调映射，因此还需要使用 Pumbo's ReShade AutoHDR 或 Special K 完成色调映射；Special K 仅适用于 Nvidia。","已知问题与注意事项","《辐射：新维加斯》存在一些已知的着色器问题。这些问题不一定发生，并且随着 DXVK 更新已越来越少见。","透明度多重采样会使用抖动，因为 Vulkan 处理 alpha to coverage 的方式与显卡驱动不同。","使用 AMD GPU 和 RADV 驱动的 Linux 用户，可设置环境变量 RADV_DEBUG=noatocdithering 关闭上述抖动行为。","血迹贴花可能发生颜色溢出并变成白色，可使用 Blood Decal Flashing Fix 修复。Nvidia D3D9 驱动已包含相应补丁，因此不会出现此问题。","HDR 模式下，游戏原本按 8 位生成的截图和存档图片会因缺少颜色转换而失真；这只是显示问题，不影响实际游玩。","存档图片可使用 HDR Save Image Patch 和 New Vegas Reloaded 修复。","截图建议使用 Game Bar、Steam 或当前使用的色调映射工具完成。"]
descriptionSourceUrl: "https://mod.3dmgame.com/mod/261824"
images: {"screenshots":["../../assets/mods/mod-fallout-new-vegas-261824/shot-1.webp"],"screenshotAlts":["辐射：新维加斯模组《【转载】辐射：新维加斯 预配置图形接口转换与HDR性能优化》截图 1"]}
---
