---
title: "自定义升频 - DLSS 5 FSR XeSS FG 全 ENB 支持（更新）"
deck: "又一个《辐射4》的升频器。DLSS SR/FG/NR，FidelityFX SR/FG，并支持完整的ENB。"
desk: 'mods'
kicker: '模组'
byline: ['yuangames-mods']
date: '2026-12-07'
hero: '../../assets/mods/mod-fallout-4-258760/cover.webp'
heroAlt: "辐射4模组《自定义升频 - DLSS 5 FSR XeSS FG 全 ENB 支持（更新）》封面图"
heroCredit: "封面来源：3DM MOD站"
heroFocus: 'center'
format: 'brief'
featured: false
game: "game-fallout-4"
steamAppid: 377160
modAuthor: "jarari"
sourceName: "3DM MOD站"
sourceUrl: "https://mod.3dmgame.com/mod/258760"
modVersion: "1.8.1"
sourceUpdatedAt: "2026-12-07"
downloadLinks: [{"type":"page","label":"本地下载","url":"https://dmod.3dmgame.com/static/upload/resource2/202612/22944021_cb6f3dec17a339570467afdc7e705321.7z","size":"263.46MB","version":"1.8.1"},{"type":"page","label":"本地下载","url":"https://dmod.3dmgame.com/static/upload/resource2/202610/_20261010100101_71134.7z","size":"191.11MB","version":"1.72"},{"type":"page","label":"本地下载","url":"https://dmod.3dmgame.com/static/upload/resource2/202609/_20260923115131_70613.7z","size":"191.05MB","version":"1.7"},{"type":"page","label":"本地下载","url":"https://dmod.3dmgame.com/static/upload/resource2/202609/_20260917213545_38748.7z","size":"155.25MB","version":"1.65"},{"type":"page","label":"本地下载","url":"https://dmod.3dmgame.com/static/upload/resource2/202609/_20260912095048_60619.7z","size":"153.63MB","version":"1.63"},{"type":"page","label":"本地下载","url":"https://dmod.3dmgame.com/static/upload/resource2/202609/_20260911122906_44196.7z","size":"153.73MB","version":"1.62"},{"type":"page","label":"本地下载","url":"https://dmod.3dmgame.com/static/upload/resource2/202609/_20260910093929_33932.7z","size":"153.68MB","version":"1.61"},{"type":"page","label":"本地下载","url":"https://dmod.3dmgame.com/static/upload/resource2/202609/_20260909104610_75078.7z","size":"153.68MB","version":"1.6"}]
descriptionParagraphs: ["前置：","Fallout 4 Script Extender (F4SE)：https://www.nexusmods.com/fallout4/mods/42147?tab=files Address Library for F4SE Plugins：https://www.nexusmods.com/fallout4/mods/47327?tab=files F4SE Menu Framework：https://www.nexusmods.com/fallout4/mods/105090?tab=files Motion Vector Fixes：https://www.nexusmods.com/fallout4/mods/98544?tab=files Flutter Flicker Fixer For Foliage：https://www.nexusmods.com/fallout4/mods/79853?tab=files This Made My Spline Stiff：https://www.nexusmods.com/fallout4/mods/98935?tab=files","11月23号更新： 版本 1.8.1 修复了低显存设备不稳定的问题 已将NR更新至最新版RenoDX（10月）","版本 1.8.0 新增菜单中禁用NR 性能优化 更改 FG 方法不再需要重启 在高显存压力下SR/NR稳定性有所提升","10月9号更新： 版本 1.72 DLSS NR 多通通过时增加了每通预设/强度设置 尝试修复使用XeSS FG时可能的设备崩溃 修复了失败的 NR 尝试，禁用了该功能","版本 1.71 尝试修复加载画面后帧率下降的问题 OSD现在能正确显示XeLL的延迟 添加了一些日志以追踪NR失败的原因","9月20号更新1.7版本","9月14号更新： 版本 1.65 ReShade 支持回退至 v1.53 逻辑 RenoDX兼容性 更好的VRAM备用逻辑","版本 1.64 修复了 ReShade 中 HDR 着色器无法正常工作的问题","9月12号更新： 版本 1.63 修复了使用一些插件导致的ReShade崩溃 固定光标卡在地图的一小部分，手柄也没问题 修复了DLSS有点模糊的问题 修复了激活神经渲染时的一些卡顿 升级版流线型SDK","9月11号更新： 版本 1.62 Cobalt1修复了Pipboy界面的一些bug，并增加了对NG的支持。 感谢Cobalt1的公关。","9月10号更新： 版本 1.61 修复外观菜单崩溃 工作坊、Pipboy等有固定的物品预览，除了工作台用ENB低分辨率渲染 现在先涂ReShade再放大 在SR之前/SR之后添加到神经渲染中","这是我（原作者jarari，下同）定制的doodlum升频版本。没有他的版主和帮助，这一切都不可能实现。","免责声明：","我是“氛围编码”。","要求","任何支持 DirectX 12 的显卡（但 NVIDIA 技术仅限于 RTX 系列显卡） DLSS 神经渲染需要 NVIDIA 驱动 616.56+ 帧生成需要硬件加速的GPU调度 F4SE 插件地址库 F4SE 菜单框架","修复游戏漏洞的必需品：","运动矢量修正 Flutter Flicker Fixer 用于植被 这让花键变硬了","变化","ENB的DLSS/FSR全面支持。它已经无法在原生抗锯齿上运行了。 DLSS帧生成 DLSS 多帧生成（支持 RTX 40 系列支持 RTX40MFG-解锁） DLSS 神经渲染，也就是 DLSS 5（通过 RenoDX Discord 补丁的 dll 支持所有 RTX20/30/40/50 显卡） NVIDIA Reflex FidelityFX 升级至 4.0 用于fps/延迟/显存使用跟踪的屏幕显示 与SideAim 1.61兼容性的小修补，高帧率物理修复的加载画面未加密","鸣谢：","F4SE团队提供《辐射4》脚本扩展器（F4SE）;","Fudgyduff提供地址库和CommonLibF4","libxse团队，亲爱的《辐射4》模组团队，CommonLibF4维护","，原始模组Upscaling的涂鸦，授权我随意处理",";RenoDX修复后的DLSS NR dll","dashdogy 用于RTX40MFG-Unlock","源代码"]
descriptionSourceUrl: "https://mod.3dmgame.com/mod/258760"
images: {"screenshots":["../../assets/mods/mod-fallout-4-258760/shot-1.webp","../../assets/mods/mod-fallout-4-258760/shot-2.webp","../../assets/mods/mod-fallout-4-258760/shot-3.webp"],"screenshotAlts":["辐射4模组《自定义升频 - DLSS 5 FSR XeSS FG 全 ENB 支持（更新）》截图 1","辐射4模组《自定义升频 - DLSS 5 FSR XeSS FG 全 ENB 支持（更新）》截图 2","辐射4模组《自定义升频 - DLSS 5 FSR XeSS FG 全 ENB 支持（更新）》截图 3"]}
---
