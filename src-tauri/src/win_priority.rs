//! Keep the visible floating ball responsive without scanning or reprioritizing
//! other processes. The visibility watcher owns the timer; WebView2 stays on its STA.
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{mpsc, OnceLock};
use std::time::{Duration, Instant};

use tauri::{Emitter, WebviewWindow};
use windows_sys::Win32::{
    Foundation::{HWND, LPARAM, LRESULT, WPARAM},
    System::Threading::{
        GetCurrentProcess, GetCurrentThread, ProcessPowerThrottling, SetPriorityClass,
        SetProcessInformation, SetThreadPriority, ABOVE_NORMAL_PRIORITY_CLASS,
        PROCESS_POWER_THROTTLING_CURRENT_VERSION, PROCESS_POWER_THROTTLING_EXECUTION_SPEED,
        PROCESS_POWER_THROTTLING_STATE, THREAD_PRIORITY_ABOVE_NORMAL,
    },
    UI::{
        Shell::{DefSubclassProc, RemoveWindowSubclass, SetWindowSubclass},
        WindowsAndMessaging::{
            PBT_APMRESUMEAUTOMATIC, WM_LBUTTONDOWN, WM_MOUSEACTIVATE, WM_NCDESTROY,
            WM_PARENTNOTIFY, WM_POINTERACTIVATE, WM_POINTERDOWN, WM_POWERBROADCAST,
        },
    },
};

pub fn boost_self() {
    unsafe {
        let process = GetCurrentProcess();
        SetPriorityClass(process, ABOVE_NORMAL_PRIORITY_CLASS);
        SetThreadPriority(GetCurrentThread(), THREAD_PRIORITY_ABOVE_NORMAL);
        let throttling = PROCESS_POWER_THROTTLING_STATE {
            Version: PROCESS_POWER_THROTTLING_CURRENT_VERSION,
            ControlMask: PROCESS_POWER_THROTTLING_EXECUTION_SPEED,
            StateMask: 0,
        };
        SetProcessInformation(
            process,
            ProcessPowerThrottling,
            std::ptr::from_ref(&throttling).cast(),
            std::mem::size_of_val(&throttling) as u32,
        );
    }
}

// The top-level window can receive activation before a frozen child processes
// pointer events. Only signal the watcher; never consume input or synthesize a click.
static WAKE: OnceLock<mpsc::SyncSender<()>> = OnceLock::new();

pub fn listen_for_input(hwnd: HWND) -> Option<mpsc::Receiver<()>> {
    let (tx, rx) = mpsc::sync_channel(1);
    WAKE.set(tx).ok()?;
    // If subclassing fails, visibility events and the periodic check still work.
    unsafe {
        SetWindowSubclass(hwnd, Some(input_message), 1, 0);
    }
    Some(rx)
}

pub fn request_check() {
    if active() {
        if let Some(wake) = WAKE.get() {
            let _ = wake.try_send(());
        }
    }
}

unsafe extern "system" fn input_message(
    hwnd: HWND,
    msg: u32,
    wp: WPARAM,
    lp: LPARAM,
    id: usize,
    _: usize,
) -> LRESULT {
    if msg == WM_NCDESTROY {
        RemoveWindowSubclass(hwnd, Some(input_message), id);
    } else if matches!(msg, WM_MOUSEACTIVATE | WM_POINTERACTIVATE)
        || (msg == WM_PARENTNOTIFY && matches!(wp as u32 & 0xffff, WM_LBUTTONDOWN | WM_POINTERDOWN))
        || (msg == WM_POWERBROADCAST && wp as u32 == PBT_APMRESUMEAUTOMATIC)
    {
        request_check();
    }
    DefSubclassProc(hwnd, msg, wp, lp)
}

const INTERVAL: Duration = Duration::from_secs(2);
const TIMEOUT: Duration = Duration::from_millis(900);
const FAST_TIMEOUT: Duration = Duration::from_millis(120);
const POLL: Duration = Duration::from_millis(500);
const RETRY: Duration = Duration::from_secs(5);
static PENDING: AtomicU64 = AtomicU64::new(0);
static RECOVERY_QUEUED: AtomicBool = AtomicBool::new(false);

pub fn acknowledge(sequence: u64) {
    let _ = PENDING.compare_exchange(sequence, 0, Ordering::AcqRel, Ordering::Relaxed);
}

fn active() -> bool {
    crate::MAIN_IS_BALL.load(Ordering::Acquire) && !crate::QUITTING.load(Ordering::Acquire)
}

// Merely setting true on an already visible controller can leave a frozen
// document hidden: JS timers restart but rAF never runs. Reassert the transition
// on WebView2's UI thread only after a missed frame. Don't hide the native window.
fn recover(main: &WebviewWindow, handle: isize, sequence: u64) {
    RECOVERY_QUEUED.store(true, Ordering::Release);
    let result = main.with_webview(move |view| {
        if PENDING
            .compare_exchange(sequence, 0, Ordering::AcqRel, Ordering::Relaxed)
            .is_ok()
            && active()
            && crate::is_window_visible_iconic(handle as HWND) == (true, false)
            && crate::TOUCH_DRAG.lock().is_ok_and(|drag| drag.is_none())
        {
            let controller = view.controller();
            unsafe {
                let _ = controller.SetIsVisible(false);
                let _ = controller.SetIsVisible(true);
            }
        }
        RECOVERY_QUEUED.store(false, Ordering::Release);
    });
    if result.is_err() {
        acknowledge(sequence);
        RECOVERY_QUEUED.store(false, Ordering::Release);
    }
}

#[derive(Default)]
pub struct FrameWatch {
    sequence: u64,
    next_probe: Option<Instant>,
    deadline: Option<Instant>,
    retry_after: Option<Instant>,
}

#[derive(Debug, PartialEq, Eq)]
enum Step {
    Wait,
    Probe(u64),
    Recover(u64),
}

impl FrameWatch {
    fn step(&mut self, now: Instant, pending: bool, urgent: bool) -> Step {
        // An input signal shortens an existing deadline, never replaces the
        // pending sequence. A normal click can finish before any recovery.
        if pending {
            if let Some(deadline) = &mut self.deadline {
                if urgent {
                    *deadline = (*deadline).min(now + FAST_TIMEOUT);
                }
                if let Some(retry) = self.retry_after {
                    *deadline = (*deadline).max(retry);
                }
                if now >= *deadline {
                    self.deadline = None;
                    // Verify recovery at the next poll, before the next idle interval.
                    self.next_probe = None;
                    self.retry_after = Some(now + RETRY);
                    return Step::Recover(self.sequence);
                }
            }
            return Step::Wait;
        }
        if self.deadline.take().is_some() {
            // A matching frame arrived; consecutive failure throttling can end.
            self.retry_after = None;
        }
        if !urgent && self.next_probe.is_some_and(|at| now < at) {
            return Step::Wait;
        }
        self.sequence += 1;
        self.next_probe = Some(now + INTERVAL);
        self.deadline = Some(now + if urgent { FAST_TIMEOUT } else { TIMEOUT });
        Step::Probe(self.sequence)
    }

    pub fn check(
        &mut self,
        main: &WebviewWindow,
        handle: isize,
        visible: bool,
        urgent: bool,
    ) -> Duration {
        if !visible || !active() {
            self.next_probe = None;
            self.deadline = None;
            self.retry_after = None;
            PENDING.store(0, Ordering::Release);
            return POLL;
        }
        // The watcher is the sole producer. Even across mode changes, wait for
        // the UI thread to discard or finish the old request before sending more.
        if RECOVERY_QUEUED.load(Ordering::Acquire) {
            return POLL;
        }
        let now = Instant::now();
        match self.step(now, PENDING.load(Ordering::Acquire) != 0, urgent) {
            Step::Wait => {}
            Step::Probe(sequence) => {
                PENDING.store(sequence, Ordering::Release);
                if main
                    .emit_to("main", "compass-frame-probe", sequence)
                    .is_err()
                {
                    acknowledge(sequence);
                }
            }
            Step::Recover(sequence) => recover(main, handle, sequence),
        }
        self.deadline
            .map_or(POLL, |at| POLL.min(at.saturating_duration_since(now)))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn stale_reply_cannot_cancel_the_current_probe() {
        PENDING.store(42, Ordering::Release);
        acknowledge(41);
        assert_eq!(PENDING.load(Ordering::Acquire), 42);
        acknowledge(42);
        assert_eq!(PENDING.load(Ordering::Acquire), 0);
    }

    #[test]
    fn responsive_click_never_refreshes_the_controller() {
        let mut watch = FrameWatch::default();
        let t = Instant::now();
        assert_eq!(watch.step(t, false, false), Step::Probe(1));
        let click = t + Duration::from_millis(350);
        assert_eq!(watch.step(click, false, true), Step::Probe(2));
        assert_eq!(watch.step(click + FAST_TIMEOUT, false, false), Step::Wait);
        assert_eq!(watch.step(click + INTERVAL, false, false), Step::Probe(3));
    }

    #[test]
    fn repeated_input_accelerates_a_stuck_probe_without_postponing_it() {
        let mut watch = FrameWatch::default();
        let t = Instant::now();
        assert_eq!(watch.step(t, false, false), Step::Probe(1));
        let input = t + Duration::from_millis(20);
        assert_eq!(watch.step(input, true, true), Step::Wait);
        assert_eq!(watch.step(input + FAST_TIMEOUT / 2, true, true), Step::Wait);
        assert_eq!(
            watch.step(input + FAST_TIMEOUT, true, false),
            Step::Recover(1)
        );
    }

    #[test]
    fn consecutive_timeouts_are_limited_until_a_frame_arrives() {
        let mut watch = FrameWatch::default();
        let t = Instant::now();
        assert_eq!(watch.step(t, false, false), Step::Probe(1));
        assert_eq!(watch.step(t + TIMEOUT, true, false), Step::Recover(1));
        let retry = t + TIMEOUT + RETRY;
        assert_eq!(watch.step(t + INTERVAL, false, false), Step::Probe(2));
        assert_eq!(watch.step(t + INTERVAL + TIMEOUT, true, false), Step::Wait);
        assert_eq!(watch.step(retry, true, false), Step::Recover(2));
        assert_eq!(watch.step(retry, false, true), Step::Probe(3));
        assert_eq!(watch.step(retry + FAST_TIMEOUT, false, false), Step::Wait);
        assert_eq!(watch.step(retry + INTERVAL, false, false), Step::Probe(4));
        assert_eq!(
            watch.step(retry + INTERVAL + TIMEOUT, true, false),
            Step::Recover(4)
        );
    }
}
