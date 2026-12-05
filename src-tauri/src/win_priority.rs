//! Windows 优先级提升 + 防冻结心跳。
//!
//! 目标设备（小内存）久置后 WebView2 渲染进程会被系统降级/冻结（EcoQoS、后台节流），
//! 导致点击、拖动无响应且交互后需数秒才恢复。这里的做法是：
//! 1. 主进程 HIGH、主线程 HIGHEST，并显式关闭本进程的 EcoQoS 限速；
//! 2. 枚举本进程全部子孙进程，把 `msedgewebview2*` 统一提到 HIGH；
//! 3. 启动后 30 秒内每 1.5 秒重复一次，覆盖延迟创建的 renderer / GPU 进程；
//! 4. 之后每 5 秒对 main WebView 做一次极轻量 eval 心跳，保持渲染器活跃。
//!
//! 所有系统调用均做静默失败处理：拿不到权限就跳过，绝不影响主流程。
#![cfg(target_os = "windows")]

use std::collections::HashMap;
use std::ffi::c_void;
use std::sync::atomic::Ordering;
use std::thread;
use std::time::Duration;

use tauri::Manager;
use windows_sys::Win32::Foundation::{CloseHandle, INVALID_HANDLE_VALUE};
use windows_sys::Win32::System::Diagnostics::ToolHelp::{
    CreateToolhelp32Snapshot, Process32FirstW, Process32NextW, PROCESSENTRY32W, TH32CS_SNAPPROCESS,
};
use windows_sys::Win32::System::Threading::{
    GetCurrentProcess, GetCurrentProcessId, GetCurrentThread, OpenProcess, SetPriorityClass,
    SetProcessInformation, SetThreadPriority, ProcessPowerThrottling, HIGH_PRIORITY_CLASS,
    PROCESS_POWER_THROTTLING_CURRENT_VERSION, PROCESS_POWER_THROTTLING_EXECUTION_SPEED,
    PROCESS_POWER_THROTTLING_STATE, PROCESS_QUERY_LIMITED_INFORMATION, PROCESS_SET_INFORMATION,
    THREAD_PRIORITY_HIGHEST,
};

/// 提升自身进程/主线程优先级，并关闭 EcoQoS（能效节流）。
/// 必须在主线程调用（setup 内），这样 GetCurrentThread 才是 UI 线程。
pub fn boost_self() {
    unsafe {
        let process = GetCurrentProcess();
        SetPriorityClass(process, HIGH_PRIORITY_CLASS);
        SetThreadPriority(GetCurrentThread(), THREAD_PRIORITY_HIGHEST);
        let throttling = PROCESS_POWER_THROTTLING_STATE {
            Version: PROCESS_POWER_THROTTLING_CURRENT_VERSION,
            ControlMask: PROCESS_POWER_THROTTLING_EXECUTION_SPEED,
            StateMask: 0,
        };
        SetProcessInformation(
            process,
            ProcessPowerThrottling,
            &throttling as *const _ as *const c_void,
            std::mem::size_of::<PROCESS_POWER_THROTTLING_STATE>() as u32,
        );
    }
}

fn exe_name_lower(entry: &PROCESSENTRY32W) -> String {
    let len = entry
        .szExeFile
        .iter()
        .position(|&c| c == 0)
        .unwrap_or(entry.szExeFile.len());
    String::from_utf16_lossy(&entry.szExeFile[..len]).to_ascii_lowercase()
}

/// 枚举本进程的所有子孙进程，把 `msedgewebview2*` 相关进程提到 HIGH。
pub fn boost_tree() {
    unsafe {
        let snapshot = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0);
        if snapshot.is_null() || snapshot == INVALID_HANDLE_VALUE {
            return;
        }

        let mut entry: PROCESSENTRY32W = std::mem::zeroed();
        entry.dwSize = std::mem::size_of::<PROCESSENTRY32W>() as u32;

        let mut children: HashMap<u32, Vec<u32>> = HashMap::new();
        let mut names: HashMap<u32, String> = HashMap::new();

        if Process32FirstW(snapshot, &mut entry) != 0 {
            loop {
                let pid = entry.th32ProcessID;
                names.insert(pid, exe_name_lower(&entry));
                children.entry(entry.th32ParentProcessID).or_default().push(pid);
                if Process32NextW(snapshot, &mut entry) == 0 {
                    break;
                }
            }
        }
        CloseHandle(snapshot);

        // 广度优先收集整棵子树（跳过自身）
        let mut queue: Vec<u32> = children
            .get(&GetCurrentProcessId())
            .cloned()
            .unwrap_or_default();
        let mut visited: Vec<u32> = Vec::with_capacity(queue.len());
        while let Some(pid) = queue.pop() {
            if visited.contains(&pid) {
                continue;
            }
            visited.push(pid);
            if let Some(kids) = children.get(&pid) {
                queue.extend_from_slice(kids);
            }
        }

        for pid in visited {
            let is_webview = names
                .get(&pid)
                .map(|name| name.starts_with("msedgewebview2"))
                .unwrap_or(false);
            if !is_webview {
                continue;
            }
            let handle = OpenProcess(
                PROCESS_SET_INFORMATION | PROCESS_QUERY_LIMITED_INFORMATION,
                0,
                pid,
            );
            if handle.is_null() {
                continue;
            }
            SetPriorityClass(handle, HIGH_PRIORITY_CLASS);
            CloseHandle(handle);
        }
    }
}

/// 极轻量心跳：只做一次自增，不改 DOM、不触发重排，目的是让 renderer 保持活跃。
fn pulse(app: &tauri::AppHandle) {
    let app = app.clone();
    // Tauri 的 eval 需要主线程调度，用 run_on_main_thread 排队，避免在后台线程直接调用。
    let _ = app.clone().run_on_main_thread(move || {
        if let Some(window) = app.get_webview_window("main") {
            let _ = window.eval("window.__cyreneCompassPulse=(window.__cyreneCompassPulse||0)+1");
        }
    });
}

/// 启动：立即提升自身；后台线程 30 秒内每 1.5 秒补 boost 子树；之后每 5 秒心跳。
pub fn install(app: &tauri::AppHandle) {
    boost_self();
    boost_tree();

    let app = app.clone();
    thread::spawn(move || {
        for _ in 0..20 {
            if crate::QUITTING.load(Ordering::Acquire) {
                return;
            }
            boost_self();
            boost_tree();
            thread::sleep(Duration::from_millis(1500));
        }

        let mut tick: u32 = 0;
        loop {
            if crate::QUITTING.load(Ordering::Acquire) {
                return;
            }
            if tick % 3 == 0 {
                // 每 15 秒补一次：崩溃恢复后新建的 renderer/GPU 进程也会被覆盖。
                boost_tree();
            }
            pulse(&app);
            tick = tick.wrapping_add(1);
            thread::sleep(Duration::from_secs(5));
        }
    });
}
