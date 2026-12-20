---
title: Edge-Vision Aim Lab
ascii:
  text: AIM LAB
  font: slim
  shadow: rounded
  effect: type
  color: ["#7dcfff", "#bb9af7", "#7aa2f7"]
---

# 末期项目 · Edge-Vision Aim Lab

> 基于 **ESP32-CAM（AI-Thinker，OV2640）端侧视觉** + **LOLIN S2 Mini（原生 USB HID 鼠标）** 的低延迟硬件闭环自动瞄准打靶系统。

摄像头在片上完成屏幕四角定位与目标球质心解算，通过 SoftAP UDP 无线推送极简坐标遥测包（~54 字节/帧）给 S2 Mini；由 S2 Mini 作为真实 USB 鼠标完成透视反解、PID 闭环控制与接近连点，同时支持 PC 端实时调试预览和离线基准评测。

```ts live
term.stats([
  { label: 'UDP 遥测包', value: '~54 B', hint: '极简坐标直推' },
  { label: '屏幕定位', value: '80×60', hint: '自适应阈值 + IRLS' },
  { label: '透视修正', value: '5 次迭代', hint: '牛顿反双线性映射' },
  { label: '硬件架构', value: '双板闭环', hint: 'ESP32-CAM + S2 Mini' },
]);
```

## 系统架构

```text open
显示器 (纯白+黑球 / Aim Lab 荧光绿球)
   │
   ▼
ESP32-CAM (SoftAP UDP 热点, 192.168.4.1:5005)
   ├─ 端侧 RGB565 直出，跳过 JPEG 编码与 PC 重推理
   ├─ 屏幕定位：自适应直方图阈值 + 80×60 最大连通域
   │           + RANSAC-lite/IRLS 亚像素四边拟合 + 5 帧中值/EMA 平滑
   ├─ 目标识别：黑球（黑度加权质心）/ 荧光绿多球（绿显著度 BFS 聚类，优先距中心最近）
   └─ UDP 双通道分发：
        ├─ SUB_META ──► LOLIN S2 Mini（纯遥测满速，不堵图传）
        └─ HELLO    ──► PC corner_viewer_udp.py（可选画面+画框预览）
                              │
                              ▼
LOLIN S2 Mini (原生 USB HID Mouse)
   ├─ 5 次牛顿迭代反双线性映射（修正斜拍透视）
   ├─ 速度自适应滤波 + PID 控制 + 亚像素累积 + 死区防抖
   └─ 接近目标即连续左键点击（板载 GPIO 0 按键为安全总开关）
```

## 核心模块与工具

| 模块 | 说明 |
| :--- | :--- |
| `esp32cam_smoke_test.cpp` | ESP32-CAM 摄像头与 PSRAM 冒烟测试 |
| `esp32cam_corners.cpp` | 串口版（`921600`）屏幕四角定位 |
| `esp32cam_corners_udp.cpp` | SoftAP UDP 主调试固件：自适应白屏四角定位 + 黑球标靶追踪 |
| `esp32cam_aimlab_udp.cpp` | SoftAP UDP 固件：Aim Lab 荧光绿多球追踪（QVGA/QQVGA 在线切换 + NVS 存四角） |
| `esp32s3_udp_mouse.cpp` | S2 Mini / S3 通用 UDP → 原生 USB HID 鼠标控制端（含 LED 指示与串口调参） |
| `corner_viewer_udp.py` | PC 端 UDP 验收预览（右半屏白屏/黑球校准、帧率统计、保存原始无叠加图） |
| `eval_white_screen.py` | 本地离线白屏四角 / 黑球基准测试脚本 |
| `aimlab_sim.html` | Three.js 独立打靶测试页（灰白靶场 + 发光绿球，无手/枪模型） |

## 交互与安全设计

- **安全总开关**：上电默认**关闭**鼠标接管，需按板载 `GPIO 0（BOOT）` 键或串口发 `e` 手动开启/关闭。
- **LED 状态指示**：快闪（连 Wi-Fi）、慢闪（等待 CAM 数据）、单短闪（待机无目标）、双短闪（待机已见目标）、中速闪（已开瞄找目标）、常亮（已开瞄锁定跟踪）。
- **在线调参（串口 `115200`）**：支持 `e` 开关瞄准、`t` 画方块测试、`c` 开关接近连点、实时调整 `Kp / Ki / Kd` 与连点半径，`s / ?` 打印状态。
- **PC 预览快捷键**：`w / t` 开关白屏/黑球测试窗，`m` 切换纯遥测测真实 FPS，`s` 保存原图，`a` 锁曝光，`l / u` 锁/解锁四角，`z` 切换 QVGA/QQVGA。

## 硬件与 3D 支架

使用 **FreeCAD** 设计的 AI-Thinker ESP32-CAM 可调俯仰免支撑支架（导出 `.FCStd` / `.step` / `.stl`）：
- **底座**（`esp32cam_base.stl`）：平放免支撑打印；
- **卡座**（`esp32cam_cradle.stl`）：背面全敞开留出排针与散热，侧放免支撑打印；
- **紧固件**：`1× M3×30/35` 螺丝 + `1× M3` 六角螺母。

```ts live
term.cards([
  {
    title: '返回项目总览',
    tag: 'md',
    desc: '查看全部项目入口',
    cmd: 'cat ~/projects/overview.md',
  },
]);
```
