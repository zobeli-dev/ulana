//! JNI bindings to the Ulana runtime, so Android (Kotlin, through the React
//! Native package `@zobeli/ulana-react-native-local`) can run views on the
//! device. Each call goes through the C interface in `ulana-ffi`, so the
//! answers are the same JSON envelopes Swift gets:
//!
//! ```text
//! {"ok": <value>}
//! {"error": {"kind": "...", "message": "..."}}
//! ```
//!
//! The Kotlin side is `dev.zobeli.ulana.local.UlanaNative`. A view is not
//! thread-safe: call it from one thread at a time.

use std::ffi::{c_char, CStr, CString};
use std::ptr;

use jni::objects::{JClass, JObjectArray, JString};
use jni::sys::{jlong, jstring};
use jni::JNIEnv;
use ulana_ffi::{
    ulana_string_free, ulana_view_event, ulana_view_free, ulana_view_new, ulana_view_reload,
    ulana_view_render, ulana_view_state, ulana_view_take_logs, UlanaView,
};

const NO_ANSWER: &str = r#"{"error":{"kind":"internal","message":"the runtime gave no answer"}}"#;
const NUL: &str =
    r#"{"error":{"kind":"argument","message":"text must not contain a NUL character"}}"#;
const UNREADABLE: &str =
    r#"{"error":{"kind":"argument","message":"a string from Java could not be read"}}"#;

// The calls below take and return Rust strings, so they can be tested
// without a JVM. The `Java_…` functions only convert strings.

fn c_string(text: Option<String>) -> Result<Option<CString>, String> {
    text.map(CString::new)
        .transpose()
        .map_err(|_| NUL.to_owned())
}

fn ptr_of(text: &Option<CString>) -> *const c_char {
    text.as_ref().map_or(ptr::null(), |t| t.as_ptr())
}

/// Read and free a string the runtime returned.
unsafe fn take(p: *mut c_char) -> String {
    if p.is_null() {
        return NO_ANSWER.to_owned();
    }
    let text = CStr::from_ptr(p).to_string_lossy().into_owned();
    ulana_string_free(p);
    text
}

/// Load a script. On failure, the error envelope.
fn new_view(
    source: Option<String>,
    host: Option<String>,
    state: Option<String>,
) -> Result<*mut UlanaView, String> {
    let (source, host, state) = (c_string(source)?, c_string(host)?, c_string(state)?);
    let mut error = ptr::null_mut();
    let view =
        unsafe { ulana_view_new(ptr_of(&source), ptr_of(&host), ptr_of(&state), &mut error) };
    if view.is_null() {
        Err(unsafe { take(error) })
    } else {
        Ok(view)
    }
}

/// Run `f` with a C copy of `text`, and read its answer.
fn with_text(text: Option<String>, f: impl FnOnce(*const c_char) -> *mut c_char) -> String {
    match c_string(text) {
        Ok(text) => unsafe { take(f(ptr_of(&text))) },
        Err(e) => e,
    }
}

fn handle(view: jlong) -> *mut UlanaView {
    view as usize as *mut UlanaView
}

fn read(env: &mut JNIEnv, text: &JString) -> Result<Option<String>, String> {
    if text.is_null() {
        return Ok(None);
    }
    env.get_string(text)
        .map(|s| Some(s.into()))
        .map_err(|_| UNREADABLE.to_owned())
}

fn answer(env: &mut JNIEnv, text: String) -> jstring {
    env.new_string(text)
        .map_or(ptr::null_mut(), |s| s.into_raw())
}

/// `viewNew(source, host, state, errorOut): Long`. Returns 0 on failure and
/// puts the error envelope in `errorOut[0]`.
#[no_mangle]
pub extern "system" fn Java_dev_zobeli_ulana_local_UlanaNative_viewNew<'l>(
    mut env: JNIEnv<'l>,
    _class: JClass<'l>,
    source: JString<'l>,
    host: JString<'l>,
    state: JString<'l>,
    error_out: JObjectArray<'l>,
) -> jlong {
    let result = (|| {
        let source = read(&mut env, &source)?;
        let host = read(&mut env, &host)?;
        let state = read(&mut env, &state)?;
        new_view(source, host, state)
    })();
    match result {
        Ok(view) => view as usize as jlong,
        Err(e) => {
            if !error_out.is_null() {
                if let Ok(e) = env.new_string(e) {
                    let _ = env.set_object_array_element(&error_out, 0, e);
                }
            }
            0
        }
    }
}

/// `viewRender(view, data): String`, `{"ok": <frame>}`.
#[no_mangle]
pub extern "system" fn Java_dev_zobeli_ulana_local_UlanaNative_viewRender<'l>(
    mut env: JNIEnv<'l>,
    _class: JClass<'l>,
    view: jlong,
    data: JString<'l>,
) -> jstring {
    let text = match read(&mut env, &data) {
        Ok(data) => with_text(data, |d| unsafe { ulana_view_render(handle(view), d) }),
        Err(e) => e,
    };
    answer(&mut env, text)
}

/// `viewEvent(view, version, id, value): String`, `{"ok": null}`.
#[no_mangle]
pub extern "system" fn Java_dev_zobeli_ulana_local_UlanaNative_viewEvent<'l>(
    mut env: JNIEnv<'l>,
    _class: JClass<'l>,
    view: jlong,
    version: jlong,
    id: JString<'l>,
    value: JString<'l>,
) -> jstring {
    let text = match (read(&mut env, &id), read(&mut env, &value)) {
        (Ok(id), Ok(value)) => match c_string(id) {
            Ok(id) => with_text(value, |v| unsafe {
                ulana_view_event(handle(view), version as u64, ptr_of(&id), v)
            }),
            Err(e) => e,
        },
        (Err(e), _) | (_, Err(e)) => e,
    };
    answer(&mut env, text)
}

/// `viewReload(view, source): String`, `{"ok": null}`.
#[no_mangle]
pub extern "system" fn Java_dev_zobeli_ulana_local_UlanaNative_viewReload<'l>(
    mut env: JNIEnv<'l>,
    _class: JClass<'l>,
    view: jlong,
    source: JString<'l>,
) -> jstring {
    let text = match read(&mut env, &source) {
        Ok(source) => with_text(source, |s| unsafe { ulana_view_reload(handle(view), s) }),
        Err(e) => e,
    };
    answer(&mut env, text)
}

/// `viewState(view): String`, `{"ok": <state object>}`.
#[no_mangle]
pub extern "system" fn Java_dev_zobeli_ulana_local_UlanaNative_viewState<'l>(
    mut env: JNIEnv<'l>,
    _class: JClass<'l>,
    view: jlong,
) -> jstring {
    let text = unsafe { take(ulana_view_state(handle(view))) };
    answer(&mut env, text)
}

/// `viewTakeLogs(view): String`, `{"ok": ["printed line", ...]}`.
#[no_mangle]
pub extern "system" fn Java_dev_zobeli_ulana_local_UlanaNative_viewTakeLogs<'l>(
    mut env: JNIEnv<'l>,
    _class: JClass<'l>,
    view: jlong,
) -> jstring {
    let text = unsafe { take(ulana_view_take_logs(handle(view))) };
    answer(&mut env, text)
}

/// `viewFree(view)`. The handle must not be used afterwards; 0 is ignored.
#[no_mangle]
pub extern "system" fn Java_dev_zobeli_ulana_local_UlanaNative_viewFree<'l>(
    _env: JNIEnv<'l>,
    _class: JClass<'l>,
    view: jlong,
) {
    unsafe { ulana_view_free(handle(view)) }
}

#[cfg(test)]
mod tests {
    use super::*;

    const COUNTER: &str = r#"
        return function(data)
            local n = ui.state("n", 0)
            return ui.stack{ ui.text("n=" .. n:get()),
                ui.button{ "+", on_press = function() n:set(n:get() + 1) end } }
        end
    "#;

    fn s(text: &str) -> Option<String> {
        Some(text.to_owned())
    }

    #[test]
    fn the_calls_kotlin_makes_answer_with_envelopes() {
        let view = new_view(s(COUNTER), None, s(r#"{"n":4}"#)).unwrap();
        let frame = with_text(None, |d| unsafe { ulana_view_render(view, d) });
        assert!(frame.contains(r#""text":"n=4""#), "{frame}");

        let id = c_string(s("h1")).unwrap();
        let ok = with_text(None, |v| unsafe {
            ulana_view_event(view, 1, ptr_of(&id), v)
        });
        assert_eq!(ok, r#"{"ok":null}"#);
        let state = unsafe { take(ulana_view_state(view)) };
        assert_eq!(state, r#"{"ok":{"n":5}}"#);

        let bad = with_text(s("return function( end"), |t| unsafe {
            ulana_view_reload(view, t)
        });
        assert!(bad.contains(r#""kind":"syntax""#), "{bad}");
        let nul = with_text(s("a\0b"), |t| unsafe { ulana_view_reload(view, t) });
        assert_eq!(nul, NUL);

        assert_eq!(handle(view as usize as jlong), view);
        unsafe { ulana_view_free(view) };
    }

    #[test]
    fn a_script_that_does_not_load_gives_its_error() {
        let e = new_view(s("return 1 +"), None, None).unwrap_err();
        assert!(e.contains(r#""kind":"syntax""#), "{e}");
        let e = new_view(None, None, None).unwrap_err();
        assert!(e.contains("source is required"), "{e}");
        let e = new_view(s(COUNTER), s("{nope"), None).unwrap_err();
        assert!(e.contains(r#""kind":"argument""#), "{e}");
    }
}
