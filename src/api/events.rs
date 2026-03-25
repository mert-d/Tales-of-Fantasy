// api/events.rs
use std::ffi::CString;
use std::cell::RefCell;

// C function pointer for emitting events back to the native engine
pub type EventCallback = extern "C" fn(
    event_type: *const std::ffi::c_char,
    json_payload: *const std::ffi::c_char,
);

thread_local! {
    static EVENT_BUFFER: RefCell<Vec<(String, String)>> = RefCell::new(Vec::new());
}

pub fn push_event(event_type: &str, payload: &serde_json::Value) {
    EVENT_BUFFER.with(|buf| {
        let json_str = payload.to_string();
        buf.borrow_mut().push((event_type.to_string(), json_str));
    });
}

pub fn flush_events(cb: Option<EventCallback>) {
    if let Some(callback) = cb {
        EVENT_BUFFER.with(|buf| {
            let mut b = buf.borrow_mut();
            for (etype, epayload) in b.drain(..) {
                if let Ok(c_type) = CString::new(etype) {
                    if let Ok(c_payload) = CString::new(epayload) {
                        callback(c_type.as_ptr(), c_payload.as_ptr());
                    }
                }
            }
        });
    } else {
        EVENT_BUFFER.with(|buf| {
            buf.borrow_mut().clear();
        });
    }
}

pub fn emit_event(cb: Option<EventCallback>, event_type: &str, payload: &serde_json::Value) {
    // For single-threaded calls, just directly emit to avoid thread_local overhead
    if let Some(callback) = cb {
        if let Ok(c_type) = CString::new(event_type) {
            let json_str = payload.to_string();
            if let Ok(c_payload) = CString::new(json_str) {
                callback(c_type.as_ptr(), c_payload.as_ptr());
            }
        }
    }
}
